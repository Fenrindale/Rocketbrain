#Requires -Version 7.2
param(
    [Parameter(Mandatory)][string]$ExpectedProcessPath,
    [Parameter(Mandatory)][string]$ExpectedProfilePath
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$exe = [IO.Path]::GetFullPath($ExpectedProcessPath)
$profile = [IO.Path]::GetFullPath($ExpectedProfilePath).TrimEnd('\')
$found = @(
    Get-CimInstance -ClassName Win32_Process -Filter "Name = 'Rocketbrain.exe'" | Where-Object {
        if (-not $_.ExecutablePath -or -not $_.CommandLine) { return $false }
        $candidate = [IO.Path]::GetFullPath($_.ExecutablePath)
        [string]::Equals($candidate, $exe, [StringComparison]::OrdinalIgnoreCase) -and
            $_.CommandLine.Contains('--user-data-dir', [StringComparison]::OrdinalIgnoreCase) -and
            $_.CommandLine.Contains($profile, [StringComparison]::OrdinalIgnoreCase)
    } | ForEach-Object { [int]$_.ProcessId }
)
ConvertTo-Json -InputObject $found -Compress
