param(
    [Parameter(Mandatory = $true)][int]$ExpectedPid,
    [Parameter(Mandatory = $true)][string]$ExpectedProcessPath,
    [Parameter(Mandatory = $true)][DateTime]$NotBeforeUtc,
    [Parameter(Mandatory = $true)][ValidateSet('list', 'key', 'click')][string]$Action,
    [AllowEmptyString()][string]$WindowTitle,
    [string]$WindowClass,
    [long]$ExpectedWindowHandle = 0,
    [switch]$ActivateTarget,
    [ValidateSet('Tab', 'Enter', 'Escape', 'Down', 'Up', 'Left', 'Right', 'Home', 'End', 'PageDown', 'PageUp')][string]$Key,
    [int]$ScreenX = -1,
    [int]$ScreenY = -1
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

if (-not [IO.Path]::IsPathRooted($ExpectedProcessPath) -or
    [IO.Path]::GetFileName($ExpectedProcessPath) -cne 'datagrip64.exe' -or
    -not (Test-Path -LiteralPath $ExpectedProcessPath -PathType Leaf)) {
    throw 'An exact absolute DataGrip executable path is required.'
}
if ([DateTime]::UtcNow - $NotBeforeUtc.ToUniversalTime() -gt [TimeSpan]::FromMinutes(10)) {
    throw 'The new-process start threshold is stale; no input.'
}
$target = Get-Process -Id $ExpectedPid -ErrorAction Stop
$actualPath = [IO.Path]::GetFullPath($target.MainModule.FileName)
$expectedPath = [IO.Path]::GetFullPath($ExpectedProcessPath)
if (-not [string]::Equals($actualPath, $expectedPath, [StringComparison]::OrdinalIgnoreCase) -or
    $target.StartTime.ToUniversalTime() -lt $NotBeforeUtc.ToUniversalTime()) {
    throw 'Process path or start time differs from the isolated target; no input.'
}

Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class ExactDataGripInput {
    public delegate bool EnumWindowsProc(IntPtr window, IntPtr state);
    [StructLayout(LayoutKind.Sequential)] public struct Rect { public int Left, Top, Right, Bottom; }
    [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc callback, IntPtr state);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr window, out uint processId);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr window, StringBuilder text, int length);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr window, StringBuilder text, int length);
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr window, out Rect rect);
    [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr window);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr window);
    [DllImport("user32.dll", SetLastError=true)] public static extern bool PostMessage(IntPtr window, uint message, IntPtr wParam, IntPtr lParam);
}
'@

$script:ownerPid = [uint32]$ExpectedPid
$script:windows = @()
$callback = [ExactDataGripInput+EnumWindowsProc]{
    param([IntPtr]$window, [IntPtr]$state)
    [uint32]$owner = 0
    [void][ExactDataGripInput]::GetWindowThreadProcessId($window, [ref]$owner)
    if ($owner -eq $script:ownerPid -and [ExactDataGripInput]::IsWindowVisible($window)) {
        $title = New-Object System.Text.StringBuilder 512
        $class = New-Object System.Text.StringBuilder 128
        $rect = New-Object ExactDataGripInput+Rect
        [void][ExactDataGripInput]::GetWindowText($window, $title, $title.Capacity)
        [void][ExactDataGripInput]::GetClassName($window, $class, $class.Capacity)
        if ([ExactDataGripInput]::GetWindowRect($window, [ref]$rect)) {
            $script:windows += [pscustomobject]@{
                hwnd = $window
                title = $title.ToString()
                class = $class.ToString()
                x = $rect.Left
                y = $rect.Top
                width = $rect.Right - $rect.Left
                height = $rect.Bottom - $rect.Top
            }
        }
    }
    return $true
}
[void][ExactDataGripInput]::EnumWindows($callback, [IntPtr]::Zero)
$foreground = [ExactDataGripInput]::GetForegroundWindow()
[uint32]$foregroundOwner = 0
if ($foreground -ne [IntPtr]::Zero) {
    [void][ExactDataGripInput]::GetWindowThreadProcessId($foreground, [ref]$foregroundOwner)
}
if ($Action -ceq 'list') {
    [pscustomobject]@{
        processId = $ExpectedPid
        foregroundOwnerPid = $foregroundOwner
        windows = @($script:windows | ForEach-Object {
            [pscustomobject]@{
                hwnd = $_.hwnd.ToInt64(); title = $_.title; class = $_.class
                x = $_.x; y = $_.y; width = $_.width; height = $_.height
            }
        })
    } | ConvertTo-Json -Depth 4 -Compress
    exit 0
}
# PostMessage is addressed to the verified HWND, so a CLI window may be foreground.
# Keep the foreground owner in the result; never redirect input to it.
if ([string]::IsNullOrWhiteSpace($WindowClass)) {
    throw 'An exact window class is required for input.'
}
if ($ExpectedWindowHandle -le 0) {
    throw 'An exact target HWND is required for input.'
}
$matches = @($script:windows | Where-Object {
    $_.title -ceq $WindowTitle -and $_.class -ceq $WindowClass -and
    $_.hwnd.ToInt64() -eq $ExpectedWindowHandle
})
if ($matches.Count -ne 1) { throw 'Exact target window is absent or ambiguous; no input.' }
$window = $matches[0].hwnd
if (-not [ExactDataGripInput]::IsWindow($window)) { throw 'Target HWND vanished; no input.' }
if ($ActivateTarget -and $foregroundOwner -ne $ExpectedPid) {
    $activated = [ExactDataGripInput]::SetForegroundWindow($window)
    if (-not $activated) {
        $activated = (New-Object -ComObject WScript.Shell).AppActivate($ExpectedPid)
    }
    if (-not $activated) { throw 'Could not foreground the exact target; no input.' }
    Start-Sleep -Milliseconds 180
    $foreground = [ExactDataGripInput]::GetForegroundWindow()
    [uint32]$foregroundOwner = 0
    [void][ExactDataGripInput]::GetWindowThreadProcessId($foreground, [ref]$foregroundOwner)
    if ($foregroundOwner -ne $ExpectedPid) { throw 'Exact target is still not foreground; no input.' }
}
if ($Action -ceq 'key') {
    $codes = @{
        Tab=0x09; Enter=0x0D; Escape=0x1B; Down=0x28; Up=0x26
        Left=0x25; Right=0x27; Home=0x24; End=0x23; PageDown=0x22; PageUp=0x21
    }
    if (-not $codes.ContainsKey($Key)) { throw 'An allowed unmodified key is required.' }
    $code = [int]$codes[$Key]
    $down = [ExactDataGripInput]::PostMessage($window, 0x0100, [IntPtr]$code, [IntPtr]1)
    $up = [ExactDataGripInput]::PostMessage($window, 0x0101, [IntPtr]$code,
        [IntPtr]::new(-1073676287))
    if (-not $down -or -not $up) { throw 'Key posting failed.' }
} else {
    # The captured JetBrains AWT frame used these screen point values in the posted mouse message.
    # A new layout requires a new capture and point selection before using this helper.
    if ($ScreenX -lt $matches[0].x -or $ScreenY -lt $matches[0].y -or
        $ScreenX -ge ($matches[0].x + $matches[0].width) -or
        $ScreenY -ge ($matches[0].y + $matches[0].height)) {
        throw 'Click point is outside the exact target window.'
    }
    $point = ($ScreenY -shl 16) -bor ($ScreenX -band 0xffff)
    $move = [ExactDataGripInput]::PostMessage($window, 0x0200, [IntPtr]::Zero, [IntPtr]$point)
    $down = [ExactDataGripInput]::PostMessage($window, 0x0201, [IntPtr]1, [IntPtr]$point)
    $up = [ExactDataGripInput]::PostMessage($window, 0x0202, [IntPtr]::Zero, [IntPtr]$point)
    if (-not $move -or -not $down -or -not $up) { throw 'Click posting failed.' }
}
[pscustomobject]@{
    processId = $ExpectedPid
    windowHandle = $window.ToInt64()
    windowTitle = $WindowTitle
    windowClass = $WindowClass
    foregroundOwnerPid = $foregroundOwner
    action = $Action
    key = if ($Action -ceq 'key') { $Key } else { $null }
    screenX = if ($Action -ceq 'click') { $ScreenX } else { $null }
    screenY = if ($Action -ceq 'click') { $ScreenY } else { $null }
    posted = $true
} | ConvertTo-Json -Compress
