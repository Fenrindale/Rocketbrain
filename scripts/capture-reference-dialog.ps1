param(
    [Parameter(Mandatory = $true)][string]$RequestPath
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$taskRequest = Get-Content -LiteralPath (Resolve-Path -LiteralPath $RequestPath).Path -Raw -Encoding UTF8 | ConvertFrom-Json
$taskExpectedPath = [System.IO.Path]::GetFullPath([string]$taskRequest.expected_process_path)
$taskExpectedTitle = [string]$taskRequest.expected_main_window_title
$taskDialogTitle = [string]$taskRequest.dialog_window_title
$taskOutputPath = [System.IO.Path]::GetFullPath([string]$taskRequest.output_png)
$taskVirtualKey = [int]$taskRequest.virtual_key_code
$taskNotBefore = [DateTimeOffset]::Parse([string]$taskRequest.not_before_utc).UtcDateTime
$taskWaitSeconds = [int]$taskRequest.wait_secs
$taskModifiers = @($taskRequest.modifier_virtual_key_codes | ForEach-Object { [int]$_ })

if (-not [System.IO.Path]::IsPathRooted([string]$taskRequest.expected_process_path)) { throw 'Expected process path must be absolute.' }
if (-not [System.IO.Path]::IsPathRooted([string]$taskRequest.output_png)) { throw 'Output PNG path must be absolute.' }
if (-not (Test-Path -LiteralPath $taskExpectedPath -PathType Leaf)) { throw 'Expected executable does not exist.' }
if (-not $taskExpectedTitle -or -not $taskDialogTitle) { throw 'Exact main and dialog titles are required.' }
if ($taskVirtualKey -lt 1 -or $taskVirtualKey -gt 255) { throw 'Virtual key code is out of range.' }
if ($taskWaitSeconds -lt 1 -or $taskWaitSeconds -gt 120) { throw 'Wait seconds must be 1..120.' }
if (-not (Test-Path -LiteralPath ([System.IO.Path]::GetDirectoryName($taskOutputPath)) -PathType Container)) { throw 'Output directory does not exist.' }
if (Test-Path -LiteralPath $taskOutputPath) { throw 'Output PNG already exists.' }
foreach ($taskModifier in $taskModifiers) {
    if ($taskModifier -notin @(0x10, 0x11, 0x12)) { throw 'Only Shift, Control, and Alt modifiers are allowed.' }
}
if ($taskModifiers.Count -gt 0) {
    throw 'Modified key chords did not work reliably in IntelliJ; this helper accepts only a single unmodified key.'
}

Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;

public static class ReferenceDialogNative {
    public delegate bool EnumWindowsProc(IntPtr window, IntPtr state);
    [StructLayout(LayoutKind.Sequential)]
    public struct Rect { public int Left; public int Top; public int Right; public int Bottom; }
    [DllImport("user32.dll")]
    public static extern bool EnumWindows(EnumWindowsProc callback, IntPtr state);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    public static extern int GetWindowText(IntPtr window, StringBuilder text, int maxCount);
    [DllImport("user32.dll")]
    public static extern uint GetWindowThreadProcessId(IntPtr window, out uint processId);
    [DllImport("user32.dll")]
    public static extern bool GetWindowRect(IntPtr window, out Rect rect);
    [DllImport("user32.dll")]
    public static extern bool PrintWindow(IntPtr window, IntPtr targetDC, uint flags);
    [DllImport("user32.dll")]
    public static extern bool IsWindow(IntPtr window);
    [DllImport("user32.dll", SetLastError = true)]
    public static extern bool PostMessage(IntPtr window, uint message, IntPtr wParam, IntPtr lParam);
}
'@

$taskDeadline = (Get-Date).AddSeconds($taskWaitSeconds)
$taskProcess = $null
$taskProcessName = [System.IO.Path]::GetFileNameWithoutExtension($taskExpectedPath)
while (-not $taskProcess -and (Get-Date) -lt $taskDeadline) {
    $taskMatches = @(
        Get-Process -Name $taskProcessName -ErrorAction SilentlyContinue | Where-Object {
            try {
                $taskActualPath = [System.IO.Path]::GetFullPath($_.MainModule.FileName)
                $taskActualStart = $_.StartTime.ToUniversalTime()
                [string]::Equals($taskActualPath, $taskExpectedPath, [StringComparison]::OrdinalIgnoreCase) -and
                    $taskActualStart -ge $taskNotBefore -and
                    $_.MainWindowTitle -ceq $taskExpectedTitle -and
                    $_.MainWindowHandle -ne [IntPtr]::Zero
            } catch { $false }
        }
    )
    if ($taskMatches.Count -gt 1) { throw 'Multiple exact new target windows found; no input was sent.' }
    if ($taskMatches.Count -eq 1) { $taskProcess = $taskMatches[0] }
    if (-not $taskProcess) { Start-Sleep -Milliseconds 150 }
}
if (-not $taskProcess) { throw 'Exact newly launched target window was not found; no input was sent.' }

$taskMainHandle = $taskProcess.MainWindowHandle
[uint32]$taskOwnerPid = 0
[void][ReferenceDialogNative]::GetWindowThreadProcessId($taskMainHandle, [ref]$taskOwnerPid)
if ($taskOwnerPid -ne $taskProcess.Id -or -not [ReferenceDialogNative]::IsWindow($taskMainHandle)) {
    throw 'Main window handle is not owned by the expected process; no input was sent.'
}

if (-not [ReferenceDialogNative]::PostMessage($taskMainHandle, 0x0100, [IntPtr]$taskVirtualKey, [IntPtr]::Zero)) {
    throw 'Could not post key down to the verified window.'
}
if (-not [ReferenceDialogNative]::PostMessage($taskMainHandle, 0x0101, [IntPtr]$taskVirtualKey, [IntPtr]::Zero)) {
    throw 'Could not post key up to the verified window.'
}

$script:taskDialogHandles = @()
$script:taskDialogPid = [uint32]$taskProcess.Id
$script:taskDialogExactTitle = $taskDialogTitle
while ((Get-Date) -lt $taskDeadline) {
    $script:taskDialogHandles = @()
    $taskCallback = [ReferenceDialogNative+EnumWindowsProc]{
        param([IntPtr]$window, [IntPtr]$state)
        [uint32]$taskCandidatePid = 0
        [void][ReferenceDialogNative]::GetWindowThreadProcessId($window, [ref]$taskCandidatePid)
        if ($taskCandidatePid -eq $script:taskDialogPid) {
            $taskTitle = New-Object System.Text.StringBuilder 512
            [void][ReferenceDialogNative]::GetWindowText($window, $taskTitle, $taskTitle.Capacity)
            if ($taskTitle.ToString() -ceq $script:taskDialogExactTitle) {
                $script:taskDialogHandles += $window
            }
        }
        return $true
    }
    [void][ReferenceDialogNative]::EnumWindows($taskCallback, [IntPtr]::Zero)
    if ($script:taskDialogHandles.Count -gt 1) { throw 'Multiple exact dialog windows found; no capture was made.' }
    if ($script:taskDialogHandles.Count -eq 1) { break }
    Start-Sleep -Milliseconds 150
}
if ($script:taskDialogHandles.Count -ne 1) { throw 'Exact dialog did not appear; no capture was made.' }
$taskDialogHandle = $script:taskDialogHandles[0]
Start-Sleep -Milliseconds 350
if (-not [ReferenceDialogNative]::IsWindow($taskDialogHandle)) { throw 'Dialog closed before capture.' }

$taskRect = New-Object ReferenceDialogNative+Rect
if (-not [ReferenceDialogNative]::GetWindowRect($taskDialogHandle, [ref]$taskRect)) { throw 'Could not read dialog bounds.' }
$taskWidth = $taskRect.Right - $taskRect.Left
$taskHeight = $taskRect.Bottom - $taskRect.Top
if ($taskWidth -lt 1 -or $taskHeight -lt 1 -or $taskWidth -gt 10000 -or $taskHeight -gt 10000) {
    throw 'Dialog dimensions are outside capture bounds.'
}

$taskBitmap = New-Object System.Drawing.Bitmap($taskWidth, $taskHeight)
$taskGraphics = [System.Drawing.Graphics]::FromImage($taskBitmap)
try {
    $taskDC = $taskGraphics.GetHdc()
    try {
        if (-not [ReferenceDialogNative]::PrintWindow($taskDialogHandle, $taskDC, 2)) {
            throw 'PrintWindow could not render the verified dialog.'
        }
    } finally {
        $taskGraphics.ReleaseHdc($taskDC)
    }
    $taskBitmap.Save($taskOutputPath, [System.Drawing.Imaging.ImageFormat]::Png)
} finally {
    $taskGraphics.Dispose()
    $taskBitmap.Dispose()
}

$taskHasher = [System.Security.Cryptography.SHA256]::Create()
try {
    $taskHash = [BitConverter]::ToString($taskHasher.ComputeHash([System.IO.File]::ReadAllBytes($taskOutputPath))).Replace('-', '').ToLowerInvariant()
} finally {
    $taskHasher.Dispose()
}

[pscustomobject]@{
    process_id = $taskProcess.Id
    main_window_handle = $taskMainHandle.ToInt64()
    dialog_window_handle = $taskDialogHandle.ToInt64()
    dialog_title = $taskDialogTitle
    width = $taskWidth
    height = $taskHeight
    output_png = $taskOutputPath
    sha256 = $taskHash
} | ConvertTo-Json -Compress
