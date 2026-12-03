#Requires -Version 7.2
param(
    [Parameter(Mandatory)][int]$ExpectedPid,
    [Parameter(Mandatory)][string]$ExpectedProcessPath,
    [Parameter(Mandatory)][DateTime]$NotBeforeUtc,
    [Parameter(Mandatory)][ValidateSet('Open File or Project', 'Select Directory to Import')][string]$ExpectedTitle,
    [Parameter(Mandatory)][ValidateSet('Inspect', 'Cancel', 'Select')][string]$Action,
    [long]$WindowHandle = 0,
    [string]$SelectedPath = ''
)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$target = Get-Process -Id $ExpectedPid -ErrorAction Stop
$path = [IO.Path]::GetFullPath($target.MainModule.FileName)
$expected = [IO.Path]::GetFullPath($ExpectedProcessPath)
if (-not [string]::Equals($path, $expected, [StringComparison]::OrdinalIgnoreCase) -or
    [IO.Path]::GetFileName($path) -ine 'Rocketbrain.exe' -or
    $target.StartTime.ToUniversalTime() -lt $NotBeforeUtc.ToUniversalTime() -or
    -not (Test-Path -LiteralPath (Join-Path (Split-Path -Parent $path) '.rocketbrain-isolated') -PathType Leaf)) {
    throw 'The requested PID is not the new isolated Rocketbrain process.'
}
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class RocketbrainImportDialog {
  public delegate bool EnumProc(IntPtr handle, IntPtr context);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc callback, IntPtr context);
  [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr handle, EnumProc callback, IntPtr context);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr handle, out uint pid);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr handle);
  [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr handle);
  [DllImport("user32.dll")] public static extern bool IsChild(IntPtr parent, IntPtr child);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr handle, StringBuilder text, int length);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr handle, StringBuilder text, int length);
  [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr handle, uint message, IntPtr wParam, IntPtr lParam);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr handle);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr handle);
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint source, uint target, bool attach);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
}
'@
function Get-Text([IntPtr]$handle, [bool]$className = $false) {
    $buffer = [Text.StringBuilder]::new(512)
    if ($className) { [void][RocketbrainImportDialog]::GetClassName($handle, $buffer, $buffer.Capacity) }
    else { [void][RocketbrainImportDialog]::GetWindowText($handle, $buffer, $buffer.Capacity) }
    return $buffer.ToString()
}
$script:matches = [Collections.Generic.List[object]]::new()
$callback = [RocketbrainImportDialog+EnumProc]{
    param([IntPtr]$handle, [IntPtr]$state)
    [uint32]$owner = 0
    [void][RocketbrainImportDialog]::GetWindowThreadProcessId($handle, [ref]$owner)
    if ($owner -ne [uint32]$ExpectedPid -or -not [RocketbrainImportDialog]::IsWindowVisible($handle) -or
        (Get-Text $handle $true) -ne '#32770' -or (Get-Text $handle) -ne $ExpectedTitle) { return $true }
    $buttons = [Collections.Generic.List[object]]::new()
    $childCallback = [RocketbrainImportDialog+EnumProc]{
        param([IntPtr]$child, [IntPtr]$unused)
        if ((Get-Text $child $true) -eq 'Button') {
            $buttons.Add([pscustomobject]@{ hwnd = $child.ToInt64(); text = (Get-Text $child) })
        }
        return $true
    }
    [void][RocketbrainImportDialog]::EnumChildWindows($handle, $childCallback, [IntPtr]::Zero)
    $script:matches.Add([pscustomobject]@{ hwnd = $handle.ToInt64(); title = (Get-Text $handle);
        buttons = @($buttons.ToArray()) })
    return $true
}
[void][RocketbrainImportDialog]::EnumWindows($callback, [IntPtr]::Zero)
if ($script:matches.Count -gt 1) { throw 'More than one matching dialog belongs to the isolated process.' }
$dialog = if ($script:matches.Count -eq 1) { $script:matches[0] } else { $null }
if ($Action -eq 'Inspect') {
    [pscustomobject]@{ found = [bool]$dialog; dialog = $dialog } | ConvertTo-Json -Depth 5 -Compress
    return
}
if (-not $dialog -or $WindowHandle -ne $dialog.hwnd -or
    -not [RocketbrainImportDialog]::IsWindow([IntPtr]$WindowHandle)) {
    throw 'The expected native chooser and exact HWND were not found.'
}
function Get-Button([string[]]$labels) {
    $buttons = @($dialog.buttons | Where-Object {
        $name = $_.text.Replace('&', '').Trim()
        $labels -contains $name
    })
    if ($buttons.Count -ne 1) { throw "Expected one native chooser button from: $($labels -join ', ')." }
    $button = $buttons[0]
    [uint32]$buttonPid = 0
    if (-not [RocketbrainImportDialog]::IsWindow([IntPtr]$button.hwnd) -or
        -not [RocketbrainImportDialog]::IsChild([IntPtr]$WindowHandle, [IntPtr]$button.hwnd) -or
        [RocketbrainImportDialog]::GetWindowThreadProcessId([IntPtr]$button.hwnd, [ref]$buttonPid) -eq 0 -or
        $buttonPid -ne [uint32]$ExpectedPid) {
        throw 'The chooser button HWND no longer belongs to the verified dialog and process.'
    }
    return $button
}
if ($Action -eq 'Cancel') {
    $button = Get-Button @('Cancel', '취소')
    [void][RocketbrainImportDialog]::SendMessage([IntPtr]$button.hwnd, 0xF5, [IntPtr]::Zero, [IntPtr]::Zero)
    [pscustomobject]@{ action = 'Cancel'; hwnd = $WindowHandle; button = $button.text } |
        ConvertTo-Json -Compress
    return
}
if ($ExpectedTitle -ne 'Select Directory to Import' -or
    -not [IO.Path]::IsPathFullyQualified($SelectedPath) -or
    -not (Test-Path -LiteralPath $SelectedPath -PathType Container) -or
    $SelectedPath -notmatch '^[A-Za-z]:\\[A-Za-z0-9_\\.\-]+$') {
    throw 'Select requires an existing ASCII-only local fixture directory in the import chooser.'
}
$handle = [IntPtr]$WindowHandle
$before = [RocketbrainImportDialog]::GetForegroundWindow()
[uint32]$beforePid = 0
$beforeThread = [RocketbrainImportDialog]::GetWindowThreadProcessId($before, [ref]$beforePid)
[uint32]$dialogPid = 0
$dialogThread = [RocketbrainImportDialog]::GetWindowThreadProcessId($handle, [ref]$dialogPid)
$selfThread = [RocketbrainImportDialog]::GetCurrentThreadId()
$attachedBefore = $false
$attachedDialog = $false
if ($beforeThread -ne 0 -and $beforeThread -ne $selfThread) {
    $attachedBefore = [RocketbrainImportDialog]::AttachThreadInput($selfThread, $beforeThread, $true)
}
if ($dialogThread -ne 0 -and $dialogThread -ne $selfThread -and $dialogThread -ne $beforeThread) {
    $attachedDialog = [RocketbrainImportDialog]::AttachThreadInput($selfThread, $dialogThread, $true)
}
try {
    [void][RocketbrainImportDialog]::BringWindowToTop($handle)
    [void][RocketbrainImportDialog]::SetForegroundWindow($handle)
} finally {
    if ($attachedDialog) { [void][RocketbrainImportDialog]::AttachThreadInput($selfThread, $dialogThread, $false) }
    if ($attachedBefore) { [void][RocketbrainImportDialog]::AttachThreadInput($selfThread, $beforeThread, $false) }
}
Start-Sleep -Milliseconds 180
if ([RocketbrainImportDialog]::GetForegroundWindow() -ne $handle -or $dialogPid -ne [uint32]$ExpectedPid) {
    throw 'The exact chooser did not become foreground; no path was entered.'
}
[System.Windows.Forms.SendKeys]::SendWait('^l')
if ([RocketbrainImportDialog]::GetForegroundWindow() -ne $handle) {
    throw 'The chooser lost foreground after Ctrl+L; no path was entered.'
}
[System.Windows.Forms.SendKeys]::SendWait($SelectedPath)
[System.Windows.Forms.SendKeys]::SendWait('{ENTER}')
Start-Sleep -Milliseconds 350
if (-not [RocketbrainImportDialog]::IsWindow($handle) -or
    [RocketbrainImportDialog]::GetForegroundWindow() -ne $handle) {
    throw 'The chooser changed while navigating to the fixture; no confirmation was clicked.'
}
$button = Get-Button @('OK', '확인')
[void][RocketbrainImportDialog]::SendMessage([IntPtr]$button.hwnd, 0xF5, [IntPtr]::Zero, [IntPtr]::Zero)
[pscustomobject]@{ action = 'Select'; hwnd = $WindowHandle; button = $button.text;
    path = $SelectedPath } | ConvertTo-Json -Compress
