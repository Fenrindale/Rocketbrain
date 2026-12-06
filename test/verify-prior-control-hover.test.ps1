#Requires -Version 7.2
[CmdletBinding()]
param([Parameter(Mandatory)][string]$RequestPath,
    [Parameter(Mandatory)][string]$BeforePath)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
. (Join-Path $PSScriptRoot '..\scripts\verify-prior-control-hover.ps1')
$request = Get-Content -Raw -Encoding UTF8 -LiteralPath $RequestPath | ConvertFrom-Json
$before = Get-Content -Raw -Encoding UTF8 -LiteralPath $BeforePath | ConvertFrom-Json
Assert-PriorControlHoverEvidence -ClickRequest $request -ClickBeforeState $before |
    ConvertTo-Json -Compress
