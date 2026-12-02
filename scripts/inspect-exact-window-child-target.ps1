param(
    [Parameter(Mandatory = $true)][string]$ExpectedProcessPath,
    [Parameter(Mandatory = $true)][string]$ExpectedWindowTitle,
    [Parameter(Mandatory = $true)][DateTime]$NotBeforeUtc,
    [Parameter(Mandatory = $true)][int]$ClientX,
    [Parameter(Mandatory = $true)][int]$ClientY,
    [Parameter(Mandatory = $true)][string]$OutputJson
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

if (-not [IO.Path]::IsPathRooted($ExpectedProcessPath) -or
    -not (Test-Path -LiteralPath $ExpectedProcessPath -PathType Leaf) -or
    -not [IO.Path]::IsPathRooted($OutputJson) -or
    (Test-Path -LiteralPath $OutputJson) -or
    [string]::IsNullOrWhiteSpace($ExpectedWindowTitle) -or
    $ClientX -lt 0 -or $ClientY -lt 0) {
    throw 'An exact executable, title, point and unused absolute output path are required.'
}

Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;

public static class ExactWindowReadOnlyNative {
    public delegate bool EnumWindowsProc(IntPtr window, IntPtr state);
    [StructLayout(LayoutKind.Sequential)] public struct Point { public int X, Y; }
    [StructLayout(LayoutKind.Sequential)] public struct Rect { public int Left, Top, Right, Bottom; }
    [StructLayout(LayoutKind.Sequential)] public struct GuiThreadInfo {
        public uint Size, Flags;
        public IntPtr Active, Focus, Capture, MenuOwner, MoveSize, Caret;
        public Rect CaretRect;
    }
    [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr parent, EnumWindowsProc callback, IntPtr state);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr window, out uint pid);
    [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr window, out Rect rect);
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr window, out Rect rect);
    [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr window, ref Point point);
    [DllImport("user32.dll")] public static extern int GetClassName(IntPtr window, StringBuilder text, int length);
    [DllImport("user32.dll")] public static extern IntPtr GetParent(IntPtr window);
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr window);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")] public static extern bool IsWindowEnabled(IntPtr window);
    [DllImport("user32.dll", SetLastError = true)] public static extern bool GetGUIThreadInfo(uint threadId, ref GuiThreadInfo info);
}
'@

$canonicalPath = [IO.Path]::GetFullPath($ExpectedProcessPath)
$processName = [IO.Path]::GetFileNameWithoutExtension($canonicalPath)
$threshold = $NotBeforeUtc.ToUniversalTime()
$matches = @(Get-Process -Name $processName -ErrorAction SilentlyContinue | Where-Object {
    try {
        [string]::Equals([IO.Path]::GetFullPath($_.MainModule.FileName), $canonicalPath,
            [StringComparison]::OrdinalIgnoreCase) -and
        $_.StartTime.ToUniversalTime() -ge $threshold -and
        $_.MainWindowTitle -ceq $ExpectedWindowTitle -and
        $_.MainWindowHandle -ne [IntPtr]::Zero
    } catch { $false }
})
if ($matches.Count -ne 1) { throw 'Expected exactly one newly launched target process; no inspection was recorded.' }
$target = $matches[0]
$main = $target.MainWindowHandle
[uint32]$ownerPid = 0
$mainThread = [ExactWindowReadOnlyNative]::GetWindowThreadProcessId($main, [ref]$ownerPid)
if ($ownerPid -ne $target.Id -or -not [ExactWindowReadOnlyNative]::IsWindow($main)) {
    throw 'Main window ownership changed; no inspection was recorded.'
}
$client = New-Object ExactWindowReadOnlyNative+Rect
if (-not [ExactWindowReadOnlyNative]::GetClientRect($main, [ref]$client) -or
    $ClientX -ge ($client.Right - $client.Left) -or
    $ClientY -ge ($client.Bottom - $client.Top)) {
    throw 'Requested point is outside the exact target client area.'
}
$point = New-Object ExactWindowReadOnlyNative+Point
$point.X = $ClientX
$point.Y = $ClientY
if (-not [ExactWindowReadOnlyNative]::ClientToScreen($main, [ref]$point)) {
    throw 'Could not map the point into screen coordinates.'
}

$foreground = [ExactWindowReadOnlyNative]::GetForegroundWindow()
[uint32]$foregroundOwner = 0
if ($foreground -ne [IntPtr]::Zero) {
    [void][ExactWindowReadOnlyNative]::GetWindowThreadProcessId($foreground, [ref]$foregroundOwner)
}
$gui = New-Object ExactWindowReadOnlyNative+GuiThreadInfo
$gui.Size = [Runtime.InteropServices.Marshal]::SizeOf([type][ExactWindowReadOnlyNative+GuiThreadInfo])
$hasGuiInfo = [ExactWindowReadOnlyNative]::GetGUIThreadInfo($mainThread, [ref]$gui)

$script:children = New-Object System.Collections.Generic.List[object]
$screenX = $point.X
$screenY = $point.Y
$callback = [ExactWindowReadOnlyNative+EnumWindowsProc]{
    param([IntPtr]$window, [IntPtr]$state)
    if ($script:children.Count -ge 512) { return $false }
    $bounds = New-Object ExactWindowReadOnlyNative+Rect
    if (-not [ExactWindowReadOnlyNative]::GetWindowRect($window, [ref]$bounds)) { return $true }
    [uint32]$childOwnerPid = 0
    [void][ExactWindowReadOnlyNative]::GetWindowThreadProcessId($window, [ref]$childOwnerPid)
    $class = New-Object System.Text.StringBuilder 128
    [void][ExactWindowReadOnlyNative]::GetClassName($window, $class, $class.Capacity)
    $script:children.Add([ordered]@{
        hwnd = $window.ToInt64()
        parentHwnd = [ExactWindowReadOnlyNative]::GetParent($window).ToInt64()
        class = $class.ToString()
        ownerPid = $childOwnerPid
        left = $bounds.Left; top = $bounds.Top; right = $bounds.Right; bottom = $bounds.Bottom
        visible = [ExactWindowReadOnlyNative]::IsWindowVisible($window)
        enabled = [ExactWindowReadOnlyNative]::IsWindowEnabled($window)
        containsPoint = $screenX -ge $bounds.Left -and $screenX -lt $bounds.Right -and
            $screenY -ge $bounds.Top -and $screenY -lt $bounds.Bottom
    })
    return $true
}
[void][ExactWindowReadOnlyNative]::EnumChildWindows($main, $callback, [IntPtr]::Zero)

[ordered]@{
    targetPid = $target.Id
    targetHwnd = $main.ToInt64()
    targetThreadId = $mainThread
    foregroundOwnerPid = $foregroundOwner
    foregroundMatchesTarget = $foregroundOwner -eq $target.Id
    clientPoint = @{ x = $ClientX; y = $ClientY }
    screenPoint = @{ x = $screenX; y = $screenY }
    hasGuiThreadInfo = $hasGuiInfo
    focusedHwnd = if ($hasGuiInfo) { $gui.Focus.ToInt64() } else { $null }
    childCount = $script:children.Count
    children = $script:children.ToArray()
} | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $OutputJson -Encoding utf8
