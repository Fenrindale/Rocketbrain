param(
    [Parameter(Mandatory = $true)][int]$ExpectedPid,
    [Parameter(Mandatory = $true)][string]$ExpectedProcessPath,
    [Parameter(Mandatory = $true)][DateTime]$NotBeforeUtc,
    [Parameter(Mandatory = $true)][AllowEmptyString()][string]$WindowTitle,
    [Parameter(Mandatory = $true)][string]$WindowClass,
    [long]$ExpectedWindowHandle = 0,
    [Parameter(Mandatory = $true)][string]$OutputPng
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

if (-not [IO.Path]::IsPathRooted($ExpectedProcessPath) -or
    [IO.Path]::GetFileName($ExpectedProcessPath) -cne 'datagrip64.exe' -or
    -not (Test-Path -LiteralPath $ExpectedProcessPath -PathType Leaf) -or
    -not [IO.Path]::IsPathRooted($OutputPng) -or
    (Test-Path -LiteralPath $OutputPng) -or
    -not (Test-Path -LiteralPath ([IO.Path]::GetDirectoryName($OutputPng)) -PathType Container) -or
    [string]::IsNullOrWhiteSpace($WindowClass) -or
    $ExpectedWindowHandle -le 0) {
    throw 'Exact target and unused absolute output PNG are required.'
}
if ([DateTime]::UtcNow - $NotBeforeUtc.ToUniversalTime() -gt [TimeSpan]::FromMinutes(10)) {
    throw 'The new-process start threshold is stale.'
}

$target = Get-Process -Id $ExpectedPid -ErrorAction Stop
$actualPath = [IO.Path]::GetFullPath($target.MainModule.FileName)
$expectedPath = [IO.Path]::GetFullPath($ExpectedProcessPath)
if (-not [string]::Equals($actualPath, $expectedPath, [StringComparison]::OrdinalIgnoreCase) -or
    $target.StartTime.ToUniversalTime() -lt $NotBeforeUtc.ToUniversalTime()) {
    throw 'Process path or start time differs from the new isolated target.'
}

Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class ExactDataGripWindowRead {
    public delegate bool EnumWindowsProc(IntPtr window, IntPtr state);
    [StructLayout(LayoutKind.Sequential)]
    public struct Rect { public int Left, Top, Right, Bottom; }
    [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc callback, IntPtr state);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr window, out uint processId);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr window, StringBuilder text, int maxCount);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr window, StringBuilder text, int maxCount);
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr window, out Rect rect);
    [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr window, IntPtr targetDC, uint flags);
    [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr window);
}
'@

$script:targetWindows = @()
$script:targetPid = [uint32]$ExpectedPid
$script:exactTitle = $WindowTitle
$script:exactClass = $WindowClass
$script:exactHandle = $ExpectedWindowHandle
$callback = [ExactDataGripWindowRead+EnumWindowsProc]{
    param([IntPtr]$window, [IntPtr]$state)
    [uint32]$owner = 0
    [void][ExactDataGripWindowRead]::GetWindowThreadProcessId($window, [ref]$owner)
    if ($owner -eq $script:targetPid) {
        $title = New-Object System.Text.StringBuilder 512
        $class = New-Object System.Text.StringBuilder 128
        [void][ExactDataGripWindowRead]::GetWindowText($window, $title, $title.Capacity)
        [void][ExactDataGripWindowRead]::GetClassName($window, $class, $class.Capacity)
        if ($title.ToString() -ceq $script:exactTitle -and $class.ToString() -ceq $script:exactClass -and
            $window.ToInt64() -eq $script:exactHandle) {
            $script:targetWindows += $window
        }
    }
    return $true
}
[void][ExactDataGripWindowRead]::EnumWindows($callback, [IntPtr]::Zero)
if ($script:targetWindows.Count -ne 1) {
    throw "Expected exactly one $WindowClass window titled $WindowTitle in process $ExpectedPid; found $($script:targetWindows.Count)."
}
$window = $script:targetWindows[0]
if (-not [ExactDataGripWindowRead]::IsWindow($window)) { throw 'Target window disappeared.' }
$rect = New-Object ExactDataGripWindowRead+Rect
if (-not [ExactDataGripWindowRead]::GetWindowRect($window, [ref]$rect)) { throw 'Could not read window bounds.' }
$width = $rect.Right - $rect.Left
$height = $rect.Bottom - $rect.Top
if ($width -lt 50 -or $height -lt 50 -or $width -gt 10000 -or $height -gt 10000) {
    throw 'Target window size is outside capture bounds.'
}
$bitmap = New-Object System.Drawing.Bitmap($width, $height)
$graphics = [System.Drawing.Graphics]::FromImage($bitmap)
try {
    $dc = $graphics.GetHdc()
    try {
        if (-not [ExactDataGripWindowRead]::PrintWindow($window, $dc, 2)) {
            throw 'PrintWindow could not capture the exact target.'
        }
    } finally { $graphics.ReleaseHdc($dc) }
    $bitmap.Save($OutputPng, [System.Drawing.Imaging.ImageFormat]::Png)
} finally {
    $graphics.Dispose()
    $bitmap.Dispose()
}
$hash = (Get-FileHash -LiteralPath $OutputPng -Algorithm SHA256).Hash.ToLowerInvariant()
[pscustomobject]@{
    processId = $ExpectedPid
    windowHandle = $window.ToInt64()
    title = $WindowTitle
    class = $WindowClass
    width = $width
    height = $height
    sha256 = $hash
    outputPng = $OutputPng
} | ConvertTo-Json -Compress
