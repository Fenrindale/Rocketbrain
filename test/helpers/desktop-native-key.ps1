#Requires -Version 7.2
param(
    [Parameter(Mandatory)][int]$ExpectedPid,
    [Parameter(Mandatory)][string]$ExpectedProcessPath,
    [Parameter(Mandatory)][DateTime]$NotBeforeUtc,
    [Parameter(Mandatory)][long]$WindowHandle,
    [Parameter(Mandatory)][ValidateSet('AltF4')][string]$Key
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$process = Get-Process -Id $ExpectedPid -ErrorAction Stop
$path = [IO.Path]::GetFullPath($process.MainModule.FileName)
$expected = [IO.Path]::GetFullPath($ExpectedProcessPath)
if (-not [string]::Equals($path, $expected, [StringComparison]::OrdinalIgnoreCase) -or
    [IO.Path]::GetFileName($path) -ine 'Rocketbrain.exe' -or
    $process.StartTime.ToUniversalTime() -lt $NotBeforeUtc.ToUniversalTime() -or
    -not (Test-Path -LiteralPath (Join-Path (Split-Path -Parent $path) '.rocketbrain-isolated') -PathType Leaf)) {
    throw 'The requested PID is not the new isolated Rocketbrain process.'
}
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class RocketbrainNativeKey {
  [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr window);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr window);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr window, out uint processId);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr window);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr window);
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint source, uint target, bool attach);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] public static extern void keybd_event(byte key, byte scan, uint flags, UIntPtr extra);
}
'@
$handle = [IntPtr]$WindowHandle
[uint32]$owner = 0
if (-not [RocketbrainNativeKey]::IsWindow($handle) -or -not [RocketbrainNativeKey]::IsWindowVisible($handle)) {
    throw 'The requested window is not visible.'
}
[void][RocketbrainNativeKey]::GetWindowThreadProcessId($handle, [ref]$owner)
if ($owner -ne [uint32]$ExpectedPid) { throw 'The requested window belongs to another process.' }
$before = [RocketbrainNativeKey]::GetForegroundWindow()
[uint32]$beforePid = 0
$beforeThread = [RocketbrainNativeKey]::GetWindowThreadProcessId($before, [ref]$beforePid)
$targetThread = [RocketbrainNativeKey]::GetWindowThreadProcessId($handle, [ref]$owner)
$selfThread = [RocketbrainNativeKey]::GetCurrentThreadId()
$attachedForeground = $false
$attachedTarget = $false
if ($beforeThread -ne 0 -and $beforeThread -ne $selfThread) {
    $attachedForeground = [RocketbrainNativeKey]::AttachThreadInput($selfThread, $beforeThread, $true)
}
if ($targetThread -ne 0 -and $targetThread -ne $selfThread -and $targetThread -ne $beforeThread) {
    $attachedTarget = [RocketbrainNativeKey]::AttachThreadInput($selfThread, $targetThread, $true)
}
try {
    [void][RocketbrainNativeKey]::BringWindowToTop($handle)
    [void][RocketbrainNativeKey]::SetForegroundWindow($handle)
} finally {
    if ($attachedTarget) { [void][RocketbrainNativeKey]::AttachThreadInput($selfThread, $targetThread, $false) }
    if ($attachedForeground) { [void][RocketbrainNativeKey]::AttachThreadInput($selfThread, $beforeThread, $false) }
}
Start-Sleep -Milliseconds 180
if ([RocketbrainNativeKey]::GetForegroundWindow() -ne $handle) {
    throw 'The exact auxiliary window did not become foreground; no key was sent.'
}
if ($Key -eq 'AltF4') {
    [RocketbrainNativeKey]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero)
    [RocketbrainNativeKey]::keybd_event(0x73, 0, 0, [UIntPtr]::Zero)
    Start-Sleep -Milliseconds 100
    [RocketbrainNativeKey]::keybd_event(0x73, 0, 2, [UIntPtr]::Zero)
    [RocketbrainNativeKey]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero)
}
[pscustomobject]@{
    pid = $ExpectedPid
    hwnd = $WindowHandle
    foregroundBefore = $before.ToInt64()
    foregroundDuring = $WindowHandle
    key = $Key
} | ConvertTo-Json -Compress
