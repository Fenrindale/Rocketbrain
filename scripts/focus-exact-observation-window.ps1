#Requires -Version 7.2
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$RequestPath,
    [switch]$AllowFocus
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
if (-not $AllowFocus) { throw 'Focusing the target requires -AllowFocus.' }
$request = Get-Content -Raw -Encoding UTF8 -LiteralPath (Resolve-Path -LiteralPath $RequestPath).Path |
    ConvertFrom-Json
$expectedPath = [IO.Path]::GetFullPath([string]$request.expectedProcessPath)
$expectedPid = [int]$request.expectedPid
$expectedHandle = [long]$request.expectedWindowHandle
$expectedStart = if ($request.expectedProcessStartUtc -is [DateTime]) {
    $request.expectedProcessStartUtc.ToUniversalTime()
} else {
    [DateTimeOffset]::Parse([string]$request.expectedProcessStartUtc).UtcDateTime
}
if ($expectedPid -le 0 -or $expectedHandle -le 0 -or
    -not (Test-Path -LiteralPath $expectedPath -PathType Leaf)) {
    throw 'The exact target is missing.'
}
$process = Get-Process -Id $expectedPid -ErrorAction Stop
if (-not [string]::Equals([IO.Path]::GetFullPath($process.MainModule.FileName), $expectedPath,
        [StringComparison]::OrdinalIgnoreCase) -or
    $process.StartTime.ToUniversalTime().Ticks -ne $expectedStart.Ticks) {
    throw 'The target process path or start time changed.'
}

Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class ExactObservationFocus {
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr window, out uint pid);
    [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr window);
    [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
    [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint source, uint target, bool attach);
    [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr window);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr window);
}
'@
$handle = [IntPtr]$expectedHandle
[uint32]$owner = 0
if (-not [ExactObservationFocus]::IsWindow($handle)) { throw 'The target window disappeared.' }
$targetThread = [ExactObservationFocus]::GetWindowThreadProcessId($handle, [ref]$owner)
if ($targetThread -eq 0 -or $owner -ne $expectedPid) { throw 'The window owner changed.' }
[uint32]$priorOwner = 0
$priorThread = [ExactObservationFocus]::GetWindowThreadProcessId(
    [ExactObservationFocus]::GetForegroundWindow(), [ref]$priorOwner)
$selfThread = [ExactObservationFocus]::GetCurrentThreadId()
$attached = $false
if ($priorThread -ne 0 -and $priorThread -ne $selfThread) {
    $attached = [ExactObservationFocus]::AttachThreadInput($selfThread, $priorThread, $true)
}
try {
    [void][ExactObservationFocus]::BringWindowToTop($handle)
    [void][ExactObservationFocus]::SetForegroundWindow($handle)
} finally {
    if ($attached) {
        [void][ExactObservationFocus]::AttachThreadInput($selfThread, $priorThread, $false)
    }
}
Start-Sleep -Milliseconds 250
[uint32]$finalOwner = 0
$foreground = [ExactObservationFocus]::GetForegroundWindow()
[void][ExactObservationFocus]::GetWindowThreadProcessId($foreground, [ref]$finalOwner)
if ($finalOwner -ne $expectedPid -or $foreground -ne $handle) {
    throw 'Could not focus the exact target window.'
}
[pscustomobject]@{ focused=$true; pid=$expectedPid; windowHandle=$expectedHandle } |
    ConvertTo-Json -Compress
