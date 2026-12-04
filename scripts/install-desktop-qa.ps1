#Requires -Version 7.2
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Installer,
    [Parameter(Mandatory)][string]$Destination
)

$ErrorActionPreference = 'Stop'
$source = (Resolve-Path -LiteralPath $Installer).Path
$target = [IO.Path]::GetFullPath($Destination)
if (-not (Test-Path -LiteralPath $source -PathType Leaf)) {
    throw 'Choose a Rocketbrain installer file.'
}
if ($target -eq [IO.Path]::GetPathRoot($target) -or (Test-Path -LiteralPath $target)) {
    throw 'Choose a new QA directory, not an existing installation or drive root.'
}

function Get-RegisteredRocketbrainIntegration {
    $key = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\{5EAF7389-6EC3-47A1-A502-F5A857DA42CA}_is1'
    $entry = Get-ItemProperty -LiteralPath $key -ErrorAction SilentlyContinue
    $link = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\Rocketbrain Desktop\Rocketbrain Desktop.lnk'
    $shortcutTarget = $null
    if (Test-Path -LiteralPath $link -PathType Leaf) {
        $shell = New-Object -ComObject WScript.Shell
        $shortcutTarget = $shell.CreateShortcut($link).TargetPath
    }
    return [pscustomobject]@{
        ShortcutExists = Test-Path -LiteralPath $link -PathType Leaf
        ShortcutTarget = $shortcutTarget
        Registered = $null -ne $entry
        DisplayName = $entry.DisplayName
        DisplayVersion = $entry.DisplayVersion
        InstallLocation = $entry.InstallLocation
    } | ConvertTo-Json -Compress
}

$registeredBefore = Get-RegisteredRocketbrainIntegration

$arguments = @(
    '/VERYSILENT',
    '/SUPPRESSMSGBOXES',
    '/NORESTART',
    '/RB_ISOLATED=1',
    "/DIR=$([char]34)$target$([char]34)"
)
$process = Start-Process -FilePath $source -ArgumentList $arguments -WindowStyle Hidden -Wait -PassThru
if ((Get-RegisteredRocketbrainIntegration) -ne $registeredBefore) {
    throw 'Isolated QA installation changed the registered Rocketbrain shortcut or uninstall entry.'
}
if ($process.ExitCode -ne 0) {
    throw "QA installer exited with code $($process.ExitCode)."
}
if (-not (Test-Path -LiteralPath (Join-Path $target '.rocketbrain-isolated') -PathType Leaf) -or
    -not (Test-Path -LiteralPath (Join-Path $target 'Rocketbrain.exe') -PathType Leaf)) {
    throw 'QA installation did not produce the isolation marker and executable.'
}
Write-Output $target
