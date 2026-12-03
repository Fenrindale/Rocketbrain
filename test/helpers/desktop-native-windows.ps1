#Requires -Version 7.2
param(
    [Parameter(Mandatory)][int]$ExpectedPid,
    [Parameter(Mandatory)][string]$ExpectedProcessPath,
    [Parameter(Mandatory)][DateTime]$NotBeforeUtc
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$target = Get-Process -Id $ExpectedPid -ErrorAction Stop
$path = [IO.Path]::GetFullPath($target.MainModule.FileName)
$expected = [IO.Path]::GetFullPath($ExpectedProcessPath)
if (-not [string]::Equals($path, $expected, [StringComparison]::OrdinalIgnoreCase) -or
    [IO.Path]::GetFileName($path) -ine 'Rocketbrain.exe' -or
    $target.StartTime.ToUniversalTime() -lt $NotBeforeUtc.ToUniversalTime()) {
    throw 'The requested PID is not the new installed Rocketbrain process.'
}
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class RocketbrainWindowCensus {
  public delegate bool EnumWindowsProc(IntPtr window, IntPtr state);
  [StructLayout(LayoutKind.Sequential)] public struct Rect { public int Left, Top, Right, Bottom; }
  [StructLayout(LayoutKind.Sequential)] public struct Point { public int X, Y; }
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc callback, IntPtr state);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr window, out uint processId);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr window);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr window, StringBuilder text, int length);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr window, StringBuilder text, int length);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr window, out Rect rect);
  [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr window, out Rect rect);
  [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr window, ref Point point);
  [DllImport("user32.dll")] public static extern IntPtr GetWindowLongPtr(IntPtr window, int index);
  [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr window, uint command);
}
'@
$script:ownerPid = [uint32]$ExpectedPid
$script:found = [Collections.Generic.List[object]]::new()
$callback = [RocketbrainWindowCensus+EnumWindowsProc]{
    param([IntPtr]$window, [IntPtr]$state)
    [uint32]$owner = 0
    [void][RocketbrainWindowCensus]::GetWindowThreadProcessId($window, [ref]$owner)
    if ($owner -eq $script:ownerPid -and [RocketbrainWindowCensus]::IsWindowVisible($window)) {
        $rect = New-Object RocketbrainWindowCensus+Rect
        if (-not [RocketbrainWindowCensus]::GetWindowRect($window, [ref]$rect)) { return $true }
        $width = $rect.Right - $rect.Left
        $height = $rect.Bottom - $rect.Top
        if ($width -lt 200 -or $height -lt 200) { return $true }
        $title = New-Object System.Text.StringBuilder 512
        $class = New-Object System.Text.StringBuilder 128
        [void][RocketbrainWindowCensus]::GetWindowText($window, $title, $title.Capacity)
        [void][RocketbrainWindowCensus]::GetClassName($window, $class, $class.Capacity)
        $style = [RocketbrainWindowCensus]::GetWindowLongPtr($window, -16).ToInt64()
        $clientRect = New-Object RocketbrainWindowCensus+Rect
        $clientOrigin = New-Object RocketbrainWindowCensus+Point
        [void][RocketbrainWindowCensus]::GetClientRect($window, [ref]$clientRect)
        [void][RocketbrainWindowCensus]::ClientToScreen($window, [ref]$clientOrigin)
        $script:found.Add([pscustomobject]@{
            hwnd = $window.ToInt64(); title = $title.ToString(); class = $class.ToString()
            x = $rect.Left; y = $rect.Top; width = $width; height = $height
            hasNativeCaption = (($style -band 0x00C00000) -eq 0x00C00000)
            clientTopInset = $clientOrigin.Y - $rect.Top
            clientLeftInset = $clientOrigin.X - $rect.Left
            clientWidth = $clientRect.Right - $clientRect.Left
            clientHeight = $clientRect.Bottom - $clientRect.Top
            ownerHwnd = [RocketbrainWindowCensus]::GetWindow($window, 4).ToInt64()
        })
    }
    return $true
}
[void][RocketbrainWindowCensus]::EnumWindows($callback, [IntPtr]::Zero)
if ($script:found.Count -eq 0) {
    throw "No visible windows were enumerated for the verified Rocketbrain PID; main handle $($target.MainWindowHandle)."
}
ConvertTo-Json -InputObject $script:found.ToArray() -Depth 4 -Compress
