#Requires -Version 7.2
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$SourceCheckoutPath,
    [Parameter(Mandatory)][string]$SourceBuildPath
)

$ErrorActionPreference = 'Stop'
$repository = Split-Path -Parent $PSScriptRoot
$lock = Get-Content -Raw -LiteralPath (Join-Path $repository 'desktop/windows-x64.json') | ConvertFrom-Json
$checkout = (Resolve-Path -LiteralPath $SourceCheckoutPath).Path
$build = (Resolve-Path -LiteralPath $SourceBuildPath).Path
if (!(Test-Path -LiteralPath $checkout -PathType Container) -or
    !(Test-Path -LiteralPath $build -PathType Container) -or
    (Get-Item -LiteralPath $build).Attributes.HasFlag([IO.FileAttributes]::ReparsePoint)) {
    throw 'Use real Code OSS checkout and built output directories.'
}
$head = & git -C $checkout rev-parse HEAD 2>$null
if ($LASTEXITCODE -ne 0 -or [string]$head -cne $lock.source.codeOssCommit) {
    throw 'The source checkout is not the pinned Code OSS commit.'
}
$entry = Join-Path $checkout 'src/vs/workbench/workbench.desktop.main.ts'
$checkoutModule = Join-Path $checkout 'src/vs/workbench/browser/rocketbrainTitlebar.ts'
$rocketbrainModule = Join-Path $repository 'desktop/workbench/rocketbrainTitlebar.ts'
$sourcePatch = Join-Path $repository 'desktop/patch-workbench.cjs'
$workbench = Join-Path $build 'resources/app/out/vs/workbench/workbench.desktop.main.js'
foreach ($file in @($entry, $checkoutModule, $rocketbrainModule, $sourcePatch, $workbench,
        (Join-Path $build 'Code - OSS.exe'),
        (Join-Path $build 'Code - OSS.VisualElementsManifest.xml'),
        (Join-Path $build 'bin/code-oss'),
        (Join-Path $build 'bin/code-oss.cmd'),
        (Join-Path $build 'resources/app/product.json'))) {
    if (!(Test-Path -LiteralPath $file -PathType Leaf)) { throw "The source build is missing $file." }
}
if (!(Get-Content -Raw -LiteralPath $entry).Contains("import './browser/rocketbrainTitlebar.js';")) {
    throw 'The Rocketbrain Workbench source contribution was not patched into Code OSS.'
}
$moduleHash = (Get-FileHash -LiteralPath $rocketbrainModule).Hash.ToLowerInvariant()
if ((Get-FileHash -LiteralPath $checkoutModule).Hash -ine $moduleHash) {
    throw 'The built source checkout does not contain this Rocketbrain Workbench source.'
}
if (!(Get-Content -Raw -LiteralPath $workbench).Contains('rocketbrain.desktop.quickSwitchViewMode')) {
    throw 'The built Workbench does not contain the Rocketbrain source contribution.'
}
$marker = Join-Path $build 'rocketbrain-source-build.json'
if (Test-Path -LiteralPath $marker) { throw 'A source build attestation already exists; use a fresh build output.' }
[ordered]@{
    schemaVersion = 1
    kind = 'code-oss-source-build'
    codeOssTag = $lock.source.codeOssTag
    codeOssCommit = $head
    sourceEntrySha256 = (Get-FileHash -LiteralPath $entry).Hash.ToLowerInvariant()
    rocketbrainWorkbenchSourceSha256 = $moduleHash
    sourcePatchSha256 = (Get-FileHash -LiteralPath $sourcePatch).Hash.ToLowerInvariant()
    workbenchSha256 = (Get-FileHash -LiteralPath $workbench).Hash.ToLowerInvariant()
} | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath $marker -Encoding utf8NoBOM
Get-Content -Raw -LiteralPath $marker
