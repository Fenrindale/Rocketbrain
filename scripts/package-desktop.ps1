#Requires -Version 7.2
[CmdletBinding(DefaultParameterSetName = 'Archive')]
param(
    [Parameter(Mandatory, ParameterSetName = 'Archive')][string]$BaseArchive,
    [Parameter(Mandatory, ParameterSetName = 'SourceBuild')][string]$SourceBuildPath,
    [Parameter(Mandatory, ParameterSetName = 'SourceBuild')][string]$SourceCheckoutPath,
    [Parameter(Mandatory)][string]$ExtensionVsix,
    [Parameter(Mandatory)][string]$JavaEnginePath,
    [Parameter(Mandatory)][string]$Compiler,
    [Parameter(Mandatory)][string]$OutputDirectory
)

$ErrorActionPreference = 'Stop'
$repository = Split-Path -Parent $PSScriptRoot
$desktop = Join-Path $repository 'desktop'
$lock = Get-Content -Raw -LiteralPath (Join-Path $desktop 'windows-x64.json') | ConvertFrom-Json
if ($lock.version -cnotmatch '^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$' -or
    $lock.installerFileVersion -cne "$($lock.version).0" -or $lock.updateChannel -cnotin @('development', 'stable')) {
    throw 'The desktop package lock requires a three-part version and a recognized update channel.'
}
$sourceBuild = $PSCmdlet.ParameterSetName -eq 'SourceBuild'
$basePath = if ($sourceBuild) { (Resolve-Path -LiteralPath $SourceBuildPath).Path }
    else { (Resolve-Path -LiteralPath $BaseArchive).Path }
$vsixPath = (Resolve-Path -LiteralPath $ExtensionVsix).Path
$compilerPath = (Resolve-Path -LiteralPath $Compiler).Path
if ($sourceBuild) {
    $sourceCheckout = (Resolve-Path -LiteralPath $SourceCheckoutPath).Path
    $sourceHead = & git -C $sourceCheckout rev-parse HEAD 2>$null
    if ($LASTEXITCODE -ne 0 -or [string]$sourceHead -cne $lock.source.codeOssCommit) {
        throw 'The source checkout is not the pinned Code OSS commit.'
    }
    if (!(Test-Path -LiteralPath $basePath -PathType Container) -or
        (Get-Item -LiteralPath $basePath).Attributes.HasFlag([IO.FileAttributes]::ReparsePoint)) {
        throw 'The source build path must be a real directory.'
    }
    $attestationPath = Join-Path $basePath 'rocketbrain-source-build.json'
    if (!(Test-Path -LiteralPath $attestationPath -PathType Leaf)) {
        throw 'The source build is missing its Rocketbrain build attestation.'
    }
    $attestation = Get-Content -Raw -LiteralPath $attestationPath | ConvertFrom-Json
    $sourceWorkbench = Join-Path $basePath 'resources/app/out/vs/workbench/workbench.desktop.main.js'
    $sourceModule = Join-Path $desktop 'workbench/rocketbrainTitlebar.ts'
    $sourcePatch = Join-Path $desktop 'patch-workbench.cjs'
    $contributionVerifier = Join-Path $repository 'scripts/verify-source-contributions.cjs'
    $patchVerifier = Join-Path $repository 'scripts/source-patch-manifest.cjs'
    $checkoutEntry = Join-Path $sourceCheckout 'src/vs/workbench/workbench.desktop.main.ts'
    $checkoutModule = Join-Path $sourceCheckout 'src/vs/workbench/browser/rocketbrainTitlebar.ts'
    $patchStateJson = & node $patchVerifier --verify $sourceCheckout
    if ($LASTEXITCODE -ne 0) { throw 'The Code OSS source checkout changed outside the pinned Rocketbrain patch.' }
    $patchState = $patchStateJson | ConvertFrom-Json
    $contributionJson = & node $contributionVerifier $repository $sourceCheckout
    if ($LASTEXITCODE -ne 0) { throw 'The source contribution files do not match the current Rocketbrain checkout.' }
    $contributionHash = [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData(
            [Text.Encoding]::UTF8.GetBytes([string]$contributionJson))).ToLowerInvariant()
    $attestedContributions = $attestation.sourceContributions | ConvertTo-Json -Compress -Depth 8
    $currentContributions = ($contributionJson | ConvertFrom-Json) | ConvertTo-Json -Compress -Depth 8
    if ($attestation.schemaVersion -ne 3 -or $attestation.kind -cne 'code-oss-source-build' -or
        $attestation.codeOssCommit -cne $lock.source.codeOssCommit -or
        $attestation.codeOssTag -cne $lock.source.codeOssTag -or
        !(Test-Path -LiteralPath $sourceWorkbench -PathType Leaf) -or
        !(Test-Path -LiteralPath $checkoutEntry -PathType Leaf) -or
        !(Test-Path -LiteralPath $checkoutModule -PathType Leaf) -or
        $attestation.workbenchSha256 -ine (Get-FileHash -LiteralPath $sourceWorkbench).Hash -or
        $attestation.sourceEntrySha256 -ine (Get-FileHash -LiteralPath $checkoutEntry).Hash -or
        $attestation.rocketbrainWorkbenchSourceSha256 -ine (Get-FileHash -LiteralPath $sourceModule).Hash -or
        $attestation.rocketbrainSourceCheckoutSha256 -ine (Get-FileHash -LiteralPath $checkoutModule).Hash -or
        $attestation.sourcePatchSha256 -ine (Get-FileHash -LiteralPath $sourcePatch).Hash -or
        $attestation.sourcePatchVerifierSha256 -ine (Get-FileHash -LiteralPath $patchVerifier).Hash -or
        $attestation.sourcePatchManifestSha256 -ine $patchState.sourcePatchManifestSha256 -or
        $attestation.sourceContributionsVerifierSha256 -ine (Get-FileHash -LiteralPath $contributionVerifier).Hash -or
        $attestation.sourceContributionsSha256 -ine $contributionHash -or
        $attestedContributions -cne $currentContributions) {
        throw 'The source build attestation does not match this Rocketbrain checkout and pinned Code OSS commit.'
    }
    foreach ($required in @('Code - OSS.exe', 'Code - OSS.VisualElementsManifest.xml',
            'bin/code-oss', 'bin/code-oss.cmd', 'resources/app/product.json')) {
        if (!(Test-Path -LiteralPath (Join-Path $basePath $required) -PathType Leaf)) {
            throw "The source build is missing $required."
        }
    }
} elseif ((Get-FileHash -LiteralPath $basePath).Hash -ine $lock.source.sha256) {
    throw 'The Code OSS distribution archive does not match the pinned Windows x64 SHA-256.'
}
$vsixHash = (Get-FileHash -LiteralPath $vsixPath).Hash.ToLowerInvariant()
# The Java engine that scripts/java-engine-bundle.js wrote: its JDK must be the one this repository pins.
$javaEngine = (Resolve-Path -LiteralPath $JavaEnginePath).Path
$javaEngineLock = Get-Content -Raw -LiteralPath (Join-Path $desktop 'java-engine.json') | ConvertFrom-Json
$javaEngineManifest = Join-Path $javaEngine 'engine.json'
if (!(Test-Path -LiteralPath $javaEngineManifest -PathType Leaf)) { throw 'The Java engine folder has no engine.json.' }
$javaEngineRecord = Get-Content -Raw -LiteralPath $javaEngineManifest | ConvertFrom-Json
if ($javaEngineRecord.schemaVersion -ne 1 -or $javaEngineRecord.platform -cne $lock.platform -or
    $javaEngineRecord.jdk.sha256 -cne $javaEngineLock.jdk.sha256) {
    throw 'The Java engine folder does not match the pinned engine of this checkout.'
}
if ($javaEngineRecord.lombok.sha256 -cne $javaEngineLock.lombok.sha256) {
    throw 'The Lombok of the Java engine folder is not the one that this checkout pins.'
}
foreach ($required in @('NOTICE.txt', 'jdk/bin/java.exe', 'jdk/bin/javac.exe', 'jdk/legal', $javaEngineRecord.server.path,
        $javaEngineRecord.debugger.path, $javaEngineRecord.testing.launcherJar, 'gradle-wrapper/gradlew.bat', 'gradle-wrapper/gradle-wrapper.jar')) {
    if (!(Test-Path -LiteralPath (Join-Path $javaEngine $required))) { throw "The Java engine folder is missing $required." }
}
$output = (New-Item -ItemType Directory -Path $OutputDirectory -Force).FullName
$installer = Join-Path $output "RocketbrainDesktop-$($lock.version)-win32-x64-setup.exe"
$updateMetadata = Join-Path $output "RocketbrainDesktop-$($lock.version)-win32-x64-update.json"
$packageReceipt = Join-Path $output 'desktop-package-receipt.json'
if ((Test-Path -LiteralPath $installer) -or (Test-Path -LiteralPath $updateMetadata) -or (Test-Path -LiteralPath $packageReceipt)) {
    throw 'Choose an output directory without an existing desktop release.'
}
$stage = New-Item -ItemType Directory -Path (Join-Path $output ('desktop-staging-' + [Guid]::NewGuid().ToString('N')))
try {
$payload = (New-Item -ItemType Directory -Path (Join-Path $stage.FullName 'payload')).FullName
$unpackedVsix = (New-Item -ItemType Directory -Path (Join-Path $stage.FullName 'vsix')).FullName

function Expand-PinnedArchive {
    param([string]$Archive, [string]$Destination)
    & tar.exe -xf $Archive -C $Destination
    if ($LASTEXITCODE -ne 0) { throw 'Archive extraction failed.' }
}

if ($sourceBuild) {
    Get-ChildItem -LiteralPath $basePath -Force | Where-Object Name -ne 'rocketbrain-source-build.json' |
        Copy-Item -Destination $payload -Recurse -Force
} else {
    Expand-PinnedArchive $basePath $payload
}
Expand-PinnedArchive $vsixPath $unpackedVsix
$extensionFolder = Join-Path $unpackedVsix 'extension'
$extension = Get-Content -Raw -LiteralPath (Join-Path $extensionFolder 'package.json') | ConvertFrom-Json
if ("$($extension.publisher).$($extension.name)" -cne $lock.extensionId -or $extension.version -cne $lock.extensionVersion) {
    throw 'The bundled VSIX manifest does not match the desktop package lock.'
}

$app = Join-Path $payload 'resources/app'
$builtIn = Join-Path $app 'extensions/rocketbrain'
Copy-Item -LiteralPath $extensionFolder -Destination $builtIn -Recurse
if (!(Test-Path -LiteralPath (Join-Path $builtIn 'dist/extension.js') -PathType Leaf)) { throw 'Bundling Rocketbrain failed.' }
$desktopManifestPath = Join-Path $builtIn 'package.json'
& node (Join-Path $desktop 'extension-profile.cjs') $desktopManifestPath
if ($LASTEXITCODE -ne 0) { throw 'The desktop extension profile could not be applied.' }
Copy-Item -LiteralPath $javaEngine -Destination (Join-Path $builtIn 'java-engine') -Recurse
Remove-Item -LiteralPath (Join-Path $builtIn 'dist/ide-mcp-server.js'), (Join-Path $builtIn 'themes/rocketbrain-dark.json')

$extensionAuthoring = Get-Item -LiteralPath (Join-Path $app 'extensions/extension-editing')
$bundledExtensions = (Get-Item -LiteralPath (Join-Path $app 'extensions')).FullName
$deferredAuthoring = Join-Path $stage.FullName 'deferred-extension-editing'
if ($extensionAuthoring.Parent.FullName -ne $bundledExtensions -or
    $extensionAuthoring.Attributes.HasFlag([IO.FileAttributes]::ReparsePoint) -or
    (Test-Path -LiteralPath $deferredAuthoring)) {
    throw 'The bundled extension authoring path did not match the isolated staging folder.'
}
Move-Item -LiteralPath $extensionAuthoring.FullName -Destination $deferredAuthoring
& node (Join-Path $desktop 'region-snippets.cjs') $bundledExtensions
if ($LASTEXITCODE -ne 0) { throw 'The region templates of the bundled languages could not be taken out.' }

if (!$sourceBuild) {
    & node (Join-Path $desktop 'patch-workbench.cjs') $app
    if ($LASTEXITCODE -ne 0) { throw 'The pinned Code OSS workbench patch failed.' }
}
$rocketMark = Get-Content -Raw -LiteralPath (Join-Path $repository 'media/rocketbrain.svg')
$media = Join-Path $app 'out/media'
foreach ($icon in @('code-icon.svg', 'vscode-icon.svg')) {
    Set-Content -LiteralPath (Join-Path $media $icon) -Value $rocketMark -Encoding utf8NoBOM
}
$productPath = Join-Path $app 'product.json'
$product = Get-Content -Raw -LiteralPath $productPath | ConvertFrom-Json -AsHashtable
$product['nameShort'] = 'Rocketbrain'
$product['nameLong'] = 'Rocketbrain'
$product['applicationName'] = 'rocketbrain-desktop'
$product['dataFolderName'] = '.rocketbrain-desktop'
$product['sharedDataFolderName'] = '.rocketbrain-desktop-shared'
$product['urlProtocol'] = 'rocketbrain-desktop'
$product['win32MutexName'] = 'rocketbrain-desktop'
$product['win32DirName'] = 'Rocketbrain Desktop'
$product['win32NameVersion'] = 'Rocketbrain Desktop'
$product['win32RegValueName'] = 'Rocketbrain Desktop'
$product['win32ShellNameShort'] = 'Rocketbrain'
$product['win32AppUserModelId'] = 'Rocketbrain.Desktop'
$product['target'] = 'user'
$product['reportIssueUrl'] = 'https://github.com/Fenrindale/Rocketbrain/issues'
$product['releaseNotesUrl'] = 'https://github.com/Fenrindale/Rocketbrain'
if (!$product.Contains('extensionEnabledApiProposals')) {
    $product['extensionEnabledApiProposals'] = [ordered]@{}
}
$product['extensionEnabledApiProposals'][$lock.extensionId] = @('treeViewActiveItem')
$product['rocketbrainDesktop'] = [ordered]@{
    version = $lock.version
    updateChannel = $lock.updateChannel
    platform = $lock.platform
    baseArchiveSha256 = $lock.source.sha256
    codeOssCommit = $lock.source.codeOssCommit
    extensionVersion = $extension.version
    extensionVsixSha256 = $vsixHash
}
if ($sourceBuild) {
    $product['rocketbrainDesktop'].Remove('baseArchiveSha256')
    $product['rocketbrainDesktop']['baseKind'] = 'code-oss-source-build'
    $product['rocketbrainDesktop']['sourceBuildWorkbenchSha256'] = $attestation.workbenchSha256
    $product['rocketbrainDesktop']['sourcePatchManifestSha256'] = $attestation.sourcePatchManifestSha256
    $product['rocketbrainDesktop']['sourceContributionsSha256'] = $attestation.sourceContributionsSha256
}
# The renderer reads defaultChatAgent when it initializes its account and chat services.
foreach ($hostService in @('updateUrl', 'downloadUrl', 'extensionsGallery', 'extensionRecommendations', 'extensionTips',
    'remoteExtensionTips', 'virtualWorkspaceExtensionTips', 'tipsAndTricksUrl', 'chatParticipantRegistry',
    'chatSessionRecommendations', 'configurationSync.store')) {
    $product.Remove($hostService)
}
$relativeBundle = 'vs/workbench/workbench.desktop.main.js'
$bundlePath = Join-Path (Join-Path $app 'out') $relativeBundle
$bundleHash = [System.Security.Cryptography.SHA256]::HashData([System.IO.File]::ReadAllBytes($bundlePath))
if (!$product.Contains('checksums') -or $null -eq $product['checksums']) { $product['checksums'] = [ordered]@{} }
$product['checksums'][$relativeBundle] = [Convert]::ToBase64String($bundleHash).TrimEnd('=')
$product | ConvertTo-Json -Depth 100 | Set-Content -LiteralPath $productPath -Encoding utf8NoBOM

Rename-Item -LiteralPath (Join-Path $payload $(if ($sourceBuild) { 'Code - OSS.exe' } else { 'VSCodium.exe' })) -NewName 'Rocketbrain.exe'
$visualManifest = Join-Path $payload $(if ($sourceBuild) { 'Code - OSS.VisualElementsManifest.xml' } else { 'VSCodium.VisualElementsManifest.xml' })
$visualXml = (Get-Content -Raw -LiteralPath $visualManifest).Replace('ShortDisplayName="VSCodium"', 'ShortDisplayName="Rocketbrain"').Replace('ShortDisplayName="Code - OSS"', 'ShortDisplayName="Rocketbrain"')
Set-Content -LiteralPath (Join-Path $payload 'Rocketbrain.VisualElementsManifest.xml') -Value $visualXml -Encoding utf8NoBOM
Remove-Item -LiteralPath $visualManifest
foreach ($suffix in @('', '.cmd')) {
    $old = Join-Path $payload "bin/$(if ($sourceBuild) { 'code-oss' } else { 'codium' })$suffix"
    $new = Join-Path $payload "bin/rocketbrain-desktop$suffix"
    $updated = (Get-Content -Raw -LiteralPath $old).Replace('VSCodium.exe', 'Rocketbrain.exe').Replace('Code - OSS.exe', 'Rocketbrain.exe').Replace('NAME="VSCodium"', 'NAME="Rocketbrain"').Replace('NAME="Code - OSS"', 'NAME="Rocketbrain"').Replace('APP_NAME="codium"', 'APP_NAME="rocketbrain-desktop"').Replace('APP_NAME="code-oss"', 'APP_NAME="rocketbrain-desktop"')
    [System.IO.File]::WriteAllText($new, $updated)
    Remove-Item -LiteralPath $old
}

& $compilerPath "/DPayloadPath=$payload" "/DOutputPath=$output" "/DDesktopVersion=$($lock.version)" `
    "/DInstallerFileVersion=$($lock.installerFileVersion)" (Join-Path $desktop 'windows-setup.iss')
if ($LASTEXITCODE -ne 0 -or !(Test-Path -LiteralPath $installer -PathType Leaf)) { throw 'Windows installer compilation failed.' }

$receipt = [ordered]@{
    desktopVersion = $lock.version
    platform = $lock.platform
    baseArchiveSha256 = $lock.source.sha256
    codeOssCommit = $lock.source.codeOssCommit
    workbenchSha256 = [Convert]::ToHexString($bundleHash).ToLowerInvariant()
    extensionVersion = $extension.version
    extensionVsixSha256 = $vsixHash
    javaEngineManifestSha256 = (Get-FileHash -LiteralPath $javaEngineManifest).Hash.ToLowerInvariant()
    desktopManifestSha256 = (Get-FileHash -LiteralPath $desktopManifestPath).Hash.ToLowerInvariant()
    installerFile = Split-Path -Leaf $installer
    installerSha256 = (Get-FileHash -LiteralPath $installer).Hash.ToLowerInvariant()
    installerBytes = (Get-Item -LiteralPath $installer).Length
}
if ($sourceBuild) {
    $receipt.Remove('baseArchiveSha256')
    $receipt['baseKind'] = 'code-oss-source-build'
    $receipt['sourceBuildWorkbenchSha256'] = $attestation.workbenchSha256
    $receipt['sourcePatchManifestSha256'] = $attestation.sourcePatchManifestSha256
    $receipt['sourceContributionsSha256'] = $attestation.sourceContributionsSha256
}
$signature = (Get-AuthenticodeSignature -LiteralPath $installer).Status
$authenticode = switch ($signature) {
    Valid { 'signed' }
    NotSigned {
        if ($lock.updateChannel -cne 'development') { throw 'A stable desktop release requires a signed installer.' }
        'unsigned-development'
    }
    default { throw "Unexpected installer signature state: $signature" }
}
[ordered]@{
    schemaVersion = 1
    product = 'Rocketbrain Desktop'
    version = $lock.version
    target = $lock.platform
    installer = [ordered]@{
        name = $receipt.installerFile
        size = $receipt.installerBytes
        sha256 = $receipt.installerSha256
        authenticode = $authenticode
    }
} | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $updateMetadata -Encoding utf8NoBOM
$receipt | ConvertTo-Json | Tee-Object -FilePath $packageReceipt
} finally {
    $outputPath = [IO.Path]::GetFullPath((Resolve-Path -LiteralPath $output).Path).TrimEnd([IO.Path]::DirectorySeparatorChar)
    $stagePath = [IO.Path]::GetFullPath((Resolve-Path -LiteralPath $stage.FullName).Path).TrimEnd([IO.Path]::DirectorySeparatorChar)
    if (-not [string]::Equals([IO.Path]::GetDirectoryName($stagePath), $outputPath,
            [StringComparison]::OrdinalIgnoreCase) -or
        [IO.Path]::GetFileName($stagePath) -cnotmatch '^desktop-staging-[0-9a-f]{32}$' -or
        (Get-Item -LiteralPath $stagePath).Attributes.HasFlag([IO.FileAttributes]::ReparsePoint)) {
        throw 'The desktop staging path changed outside the selected output directory.'
    }
    Remove-Item -LiteralPath $stagePath -Recurse -Force
}
