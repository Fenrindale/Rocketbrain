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

$arguments = @(
    '/VERYSILENT',
    '/SUPPRESSMSGBOXES',
    '/NORESTART',
    '/RB_ISOLATED=1',
    "/DIR=$([char]34)$target$([char]34)"
)
$process = Start-Process -FilePath $source -ArgumentList $arguments -WindowStyle Hidden -Wait -PassThru
if ($process.ExitCode -ne 0) {
    throw "QA installer exited with code $($process.ExitCode)."
}
if (-not (Test-Path -LiteralPath (Join-Path $target '.rocketbrain-isolated') -PathType Leaf) -or
    -not (Test-Path -LiteralPath (Join-Path $target 'Rocketbrain.exe') -PathType Leaf)) {
    throw 'QA installation did not produce the isolation marker and executable.'
}
Write-Output $target
