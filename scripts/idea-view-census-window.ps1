param(
  [Parameter(Mandatory = $true)][int]$TargetPid,
  [Parameter(Mandatory = $true)][datetime]$NotBeforeUtc,
  [Parameter(Mandatory = $true)][ValidateSet('Snapshot', 'Move', 'Click', 'ClickSequence', 'ClickTriple', 'TypePath', 'CtrlHover', 'CtrlClick', 'ProjectSpace', 'CtrlAltS', 'AltF4', 'Escape', 'Enter')][string]$Action,
  [Parameter(Mandatory = $true)][string]$ExpectedClass,
  [AllowEmptyString()][string]$ExpectedTitle = '',
  [long]$WindowHandle = 0,
  [int]$ExpectedWindowX = -1,
  [int]$ExpectedWindowY = -1,
  [int]$ClientX = -1,
  [int]$ClientY = -1,
  [int]$SecondClientX = -1,
  [int]$SecondClientY = -1,
  [int]$ThirdClientX = -1,
  [int]$ThirdClientY = -1,
  [string]$InputText = '',
  [Parameter(Mandatory = $true)][string]$EvidenceDirectory,
  [string]$EvidenceRoot = 'D:\Workspace\Rocketbrain-idea-view-census-041\research\captures\idea-view-settings-20261203\evidence'
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$privateEvidenceRoot = [IO.Path]::GetFullPath($EvidenceRoot)
$repositoryCaptureRoot = [IO.Path]::GetFullPath((Join-Path (Split-Path -Parent $PSScriptRoot) 'research\captures'))
$legacyEvidenceRoot = [IO.Path]::GetFullPath('D:\Workspace\Rocketbrain-idea-view-census-041\research\captures\idea-view-settings-20261203\evidence')
if (-not $privateEvidenceRoot.StartsWith($repositoryCaptureRoot + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase) -and
    -not [string]::Equals($privateEvidenceRoot, $legacyEvidenceRoot, [StringComparison]::OrdinalIgnoreCase)) {
  throw 'Evidence root must stay under this worktree or the legacy isolated observation directory.'
}
$evidencePath = [IO.Path]::GetFullPath($EvidenceDirectory)
if (-not $evidencePath.StartsWith($privateEvidenceRoot + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
  throw 'Evidence stage must be inside the ignored census evidence directory.'
}
if ($Action -eq 'ProjectSpace' -and
    ($ExpectedClass -cne 'SunAwtFrame' -or [string]::IsNullOrWhiteSpace($ExpectedTitle) -or
     $WindowHandle -le 0 -or $ClientX -lt 0 -or $ClientY -lt 0)) {
  throw 'Project Space input requires the exact IntelliJ main frame class, nonempty title, HWND and Project-row client coordinates.'
}

$expectedExe = 'C:\Program Files\JetBrains\IntelliJ IDEA 2026.3\bin\idea64.exe'
$craftExe = 'C:\Program Files\Craft Anything\craft-anything-cli.exe'
$process = Get-Process -Id $TargetPid -ErrorAction Stop
if (-not [string]::Equals([IO.Path]::GetFullPath($process.Path), $expectedExe, [StringComparison]::OrdinalIgnoreCase)) {
  throw 'Target is not the exact installed IntelliJ IDEA 2026.3 executable.'
}
if ($process.StartTime.ToUniversalTime() -lt $NotBeforeUtc.ToUniversalTime()) {
  throw 'Target process predates this observation session.'
}
if (Test-Path -LiteralPath $evidencePath) { throw 'Evidence stage already exists.' }
New-Item -ItemType Directory -Path $evidencePath | Out-Null
$EvidenceDirectory = $evidencePath

Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class IdeaViewCensusNative {
  public delegate bool EnumWindowsProc(IntPtr hwnd, IntPtr state);
  [StructLayout(LayoutKind.Sequential)] public struct Rect { public int Left, Top, Right, Bottom; }
  [StructLayout(LayoutKind.Sequential)] public struct Point { public int X, Y; }
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc callback, IntPtr state);
  [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr parent, EnumWindowsProc callback, IntPtr state);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr hwnd, StringBuilder text, int maxCount);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr hwnd, StringBuilder text, int maxCount);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
  [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr hwnd);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hwnd);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint source, uint target, bool attach);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hwnd);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr hwnd);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hwnd, out Rect rect);
  [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr hwnd, out Rect rect);
  [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr hwnd, ref Point point);
  [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(Point point);
  [DllImport("user32.dll")] public static extern bool IsChild(IntPtr parent, IntPtr child);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint flags, uint dx, uint dy, uint data, UIntPtr extra);
  [DllImport("user32.dll")] public static extern void keybd_event(byte key, byte scan, uint flags, UIntPtr extra);
}
'@

$script:candidates = @()
$script:targetPid = [uint32]$TargetPid
$script:expectedClass = $ExpectedClass
$script:expectedTitle = $ExpectedTitle
$script:expectedWindowX = $ExpectedWindowX
$script:expectedWindowY = $ExpectedWindowY
$callback = [IdeaViewCensusNative+EnumWindowsProc]{
  param([IntPtr]$hwnd, [IntPtr]$state)
  [uint32]$owner = 0
  [void][IdeaViewCensusNative]::GetWindowThreadProcessId($hwnd, [ref]$owner)
  if ($owner -eq $script:targetPid -and [IdeaViewCensusNative]::IsWindowVisible($hwnd)) {
    $name = New-Object System.Text.StringBuilder 512
    $class = New-Object System.Text.StringBuilder 128
    [void][IdeaViewCensusNative]::GetWindowText($hwnd, $name, $name.Capacity)
    [void][IdeaViewCensusNative]::GetClassName($hwnd, $class, $class.Capacity)
    if ($name.ToString() -ceq $script:expectedTitle -and $class.ToString() -ceq $script:expectedClass) {
	  $rect = New-Object IdeaViewCensusNative+Rect
	  if ([IdeaViewCensusNative]::GetWindowRect($hwnd, [ref]$rect) -and
	      ($script:expectedWindowX -lt 0 -or $rect.Left -eq $script:expectedWindowX) -and
	      ($script:expectedWindowY -lt 0 -or $rect.Top -eq $script:expectedWindowY)) {
	    $script:candidates += $hwnd
	  }
    }
  }
  return $true
}
[void][IdeaViewCensusNative]::EnumWindows($callback, [IntPtr]::Zero)
if ($process.MainWindowHandle -ne [IntPtr]::Zero) {
  [void][IdeaViewCensusNative]::EnumChildWindows($process.MainWindowHandle, $callback, [IntPtr]::Zero)
}
$script:candidates = @($script:candidates | Select-Object -Unique)
if ($WindowHandle -ne 0) {
  $handle = [IntPtr]$WindowHandle
  if (-not [IdeaViewCensusNative]::IsWindow($handle)) { throw 'Specified window handle no longer exists.' }
  $matches = @($script:candidates | Where-Object { $_ -eq $handle })
} else {
  $matches = @($script:candidates)
}
if ($matches.Count -ne 1) { throw "Exact class/title/PID window match count: $($matches.Count)" }
$handle = [IntPtr]$matches[0]

& $craftExe --clean-room --allow-run runtime-ui-read --pid $TargetPid --max-nodes 500 |
  Set-Content -LiteralPath (Join-Path $EvidenceDirectory 'before-ui.json') -Encoding utf8
if ($LASTEXITCODE -ne 0) { throw 'Craft Anything before-read failed.' }

$priorForeground = [IdeaViewCensusNative]::GetForegroundWindow()
[uint32]$priorForegroundPid = 0
$priorThread = [IdeaViewCensusNative]::GetWindowThreadProcessId($priorForeground, [ref]$priorForegroundPid)
$selfThread = [IdeaViewCensusNative]::GetCurrentThreadId()
$attached = $false
if ($priorThread -ne 0 -and $priorThread -ne $selfThread) {
  $attached = [IdeaViewCensusNative]::AttachThreadInput($selfThread, $priorThread, $true)
}
try {
  [void][IdeaViewCensusNative]::BringWindowToTop($handle)
  [void][IdeaViewCensusNative]::SetForegroundWindow($handle)
} finally {
  if ($attached) { [void][IdeaViewCensusNative]::AttachThreadInput($selfThread, $priorThread, $false) }
}
Start-Sleep -Milliseconds 250
[uint32]$foregroundPid = 0
$foregroundHandle = [IdeaViewCensusNative]::GetForegroundWindow()
[void][IdeaViewCensusNative]::GetWindowThreadProcessId($foregroundHandle, [ref]$foregroundPid)
if ($foregroundPid -ne $TargetPid) { throw "IntelliJ IDEA is not foreground; no input sent (PID $foregroundPid)." }
if ($ExpectedClass -ne 'SunAwtWindow' -and $foregroundHandle -ne $handle) {
  throw "The exact IntelliJ window is not foreground; no input sent (HWND $($foregroundHandle.ToInt64()))."
}

$holdControl = $false
try {
if ($Action -eq 'TypePath') {
  if ($ExpectedClass -ne '#32770' -or $ExpectedTitle -ne 'Open File or Project') { throw 'Typing is restricted to the observed IntelliJ file chooser.' }
  $allowedInputRoot = [IO.Path]::GetFullPath((Join-Path (Split-Path -Parent $PSScriptRoot) 'research\captures'))
  $resolvedInput = [IO.Path]::GetFullPath($InputText)
  if (-not $resolvedInput.StartsWith($allowedInputRoot + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase) -or
      $InputText -match '[\{\}\(\)\+\^%~]') { throw 'Input must be a simple path to this worktree synthetic fixture.' }
}
if ($Action -in @('Move', 'Click', 'ClickSequence', 'ClickTriple', 'CtrlHover', 'CtrlClick', 'ProjectSpace')) {
  $bounds = New-Object IdeaViewCensusNative+Rect
  if (-not [IdeaViewCensusNative]::GetClientRect($handle, [ref]$bounds)) { throw 'Client bounds unavailable.' }
  $points = @([pscustomobject]@{ X = $ClientX; Y = $ClientY })
  if ($Action -in @('ClickSequence', 'ClickTriple')) {
    $points += [pscustomobject]@{ X = $SecondClientX; Y = $SecondClientY }
  }
  if ($Action -eq 'ClickTriple') { $points += [pscustomobject]@{ X = $ThirdClientX; Y = $ThirdClientY } }
  foreach ($pointSpec in $points) {
    if ($pointSpec.X -lt 0 -or $pointSpec.Y -lt 0 -or $pointSpec.X -ge $bounds.Right -or $pointSpec.Y -ge $bounds.Bottom) {
      throw "Click ($($pointSpec.X),$($pointSpec.Y)) lies outside the exact target window client area ($($bounds.Right)x$($bounds.Bottom))."
    }
  }
  if ($Action -in @('CtrlHover', 'CtrlClick')) {
    [IdeaViewCensusNative]::keybd_event(0x11, 0, 0, [UIntPtr]::Zero)
    $holdControl = $true
  }
  foreach ($pointSpec in $points) {
    $point = New-Object IdeaViewCensusNative+Point
    $point.X = $pointSpec.X
    $point.Y = $pointSpec.Y
    if (-not [IdeaViewCensusNative]::ClientToScreen($handle, [ref]$point)) { throw 'Client-to-screen conversion failed.' }
    if ($ExpectedClass -eq 'SunAwtWindow' -or $Action -eq 'ProjectSpace') {
      $hit = [IdeaViewCensusNative]::WindowFromPoint($point)
      if ($hit -ne $handle -and -not [IdeaViewCensusNative]::IsChild($handle, $hit)) {
        throw 'The exact IntelliJ window is not under the proposed click; no input sent.'
      }
    }
    if (-not [IdeaViewCensusNative]::SetCursorPos($point.X, $point.Y)) { throw 'Cursor placement failed.' }
    if ($Action -eq 'Move' -or $Action -eq 'CtrlHover') {
      Start-Sleep -Milliseconds 700
    } else {
      Start-Sleep -Milliseconds 120
      [IdeaViewCensusNative]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero)
      Start-Sleep -Milliseconds 90
      [IdeaViewCensusNative]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero)
      Start-Sleep -Milliseconds 320
    }
  }
  if ($Action -eq 'CtrlClick') {
    [IdeaViewCensusNative]::keybd_event(0x11, 0, 2, [UIntPtr]::Zero)
    $holdControl = $false
  }
  if ($Action -eq 'ProjectSpace') {
    [uint32]$spaceForegroundPid = 0
    $spaceForegroundHandle = [IdeaViewCensusNative]::GetForegroundWindow()
    [void][IdeaViewCensusNative]::GetWindowThreadProcessId($spaceForegroundHandle, [ref]$spaceForegroundPid)
    if ($spaceForegroundPid -ne $TargetPid -or $spaceForegroundHandle -ne $handle) {
      throw 'The exact IntelliJ Project frame lost foreground after row selection; Space not sent.'
    }
    [IdeaViewCensusNative]::keybd_event(0x20, 0, 0, [UIntPtr]::Zero)
    try { Start-Sleep -Milliseconds 90 }
    finally { [IdeaViewCensusNative]::keybd_event(0x20, 0, 2, [UIntPtr]::Zero) }
  }
} elseif ($Action -eq 'TypePath') {
  Add-Type -AssemblyName System.Windows.Forms
  [System.Windows.Forms.SendKeys]::SendWait('%n')
  Start-Sleep -Milliseconds 150
  [System.Windows.Forms.SendKeys]::SendWait($InputText)
} elseif ($Action -eq 'CtrlAltS') {
  [IdeaViewCensusNative]::keybd_event(0x11, 0, 0, [UIntPtr]::Zero)
  [IdeaViewCensusNative]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero)
  [IdeaViewCensusNative]::keybd_event(0x53, 0, 0, [UIntPtr]::Zero)
  [IdeaViewCensusNative]::keybd_event(0x53, 0, 2, [UIntPtr]::Zero)
  [IdeaViewCensusNative]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero)
  [IdeaViewCensusNative]::keybd_event(0x11, 0, 2, [UIntPtr]::Zero)
} elseif ($Action -eq 'AltF4') {
  [IdeaViewCensusNative]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero)
  [IdeaViewCensusNative]::keybd_event(0x73, 0, 0, [UIntPtr]::Zero)
  [IdeaViewCensusNative]::keybd_event(0x73, 0, 2, [UIntPtr]::Zero)
  [IdeaViewCensusNative]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero)
} elseif ($Action -eq 'Escape' -or $Action -eq 'Enter') {
  [byte]$key = if ($Action -eq 'Escape') { 0x1B } else { 0x0D }
  [IdeaViewCensusNative]::keybd_event($key, 0, 0, [UIntPtr]::Zero)
  [IdeaViewCensusNative]::keybd_event($key, 0, 2, [UIntPtr]::Zero)
}

Start-Sleep -Milliseconds 600
$processExited = -not [bool](Get-Process -Id $TargetPid -ErrorAction SilentlyContinue)
if (-not $processExited) {
  & $craftExe --clean-room --allow-run runtime-ui-read --pid $TargetPid --max-nodes 500 |
    Set-Content -LiteralPath (Join-Path $EvidenceDirectory 'after-ui.json') -Encoding utf8
  if ($LASTEXITCODE -ne 0) {
    $processExited = -not [bool](Get-Process -Id $TargetPid -ErrorAction SilentlyContinue)
    if (-not $processExited) { throw 'Craft Anything after-read failed while IntelliJ IDEA is still running.' }
    Remove-Item -LiteralPath (Join-Path $EvidenceDirectory 'after-ui.json') -ErrorAction SilentlyContinue
  }
}

$screenshot = $null
if ([IdeaViewCensusNative]::IsWindow($handle) -and [IdeaViewCensusNative]::IsWindowVisible($handle)) {
  $rect = New-Object IdeaViewCensusNative+Rect
  if ([IdeaViewCensusNative]::GetWindowRect($handle, [ref]$rect)) {
    $width = $rect.Right - $rect.Left
    $height = $rect.Bottom - $rect.Top
    if ($width -gt 0 -and $height -gt 0 -and $width -le 4096 -and $height -le 4096) {
      $bitmap = New-Object System.Drawing.Bitmap($width, $height)
      $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
      try {
        $graphics.CopyFromScreen($rect.Left, $rect.Top, 0, 0, $bitmap.Size)
        $screenshot = Join-Path $EvidenceDirectory 'window.png'
        $bitmap.Save($screenshot, [System.Drawing.Imaging.ImageFormat]::Png)
      } finally {
        $graphics.Dispose()
        $bitmap.Dispose()
      }
    }
  }
}

$before = Get-Content -LiteralPath (Join-Path $EvidenceDirectory 'before-ui.json') -Raw | ConvertFrom-Json
$after = if (-not $processExited) { Get-Content -LiteralPath (Join-Path $EvidenceDirectory 'after-ui.json') -Raw | ConvertFrom-Json } else { $null }
[ordered]@{
  targetPid = $TargetPid
  targetHandle = $handle.ToInt64()
  targetClass = $ExpectedClass
  targetTitle = $ExpectedTitle
  action = $Action
  clientX = if ($Action -in @('Move', 'Click', 'ClickSequence', 'ClickTriple', 'CtrlHover', 'CtrlClick', 'ProjectSpace')) { $ClientX } else { $null }
  clientY = if ($Action -in @('Move', 'Click', 'ClickSequence', 'ClickTriple', 'CtrlHover', 'CtrlClick', 'ProjectSpace')) { $ClientY } else { $null }
  inputText = if ($Action -eq 'TypePath') { $InputText } else { $null }
  secondClientX = if ($Action -in @('ClickSequence', 'ClickTriple')) { $SecondClientX } else { $null }
  secondClientY = if ($Action -in @('ClickSequence', 'ClickTriple')) { $SecondClientY } else { $null }
  thirdClientX = if ($Action -eq 'ClickTriple') { $ThirdClientX } else { $null }
  thirdClientY = if ($Action -eq 'ClickTriple') { $ThirdClientY } else { $null }
  processExited = $processExited
  beforeCraftEvidence = $before.id
  afterCraftEvidence = if ($after) { $after.id } else { $null }
  screenshotSha256 = if ($screenshot) { (Get-FileHash -LiteralPath $screenshot -Algorithm SHA256).Hash.ToLowerInvariant() } else { $null }
} | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath (Join-Path $EvidenceDirectory 'result.json') -Encoding utf8
Get-Content -LiteralPath (Join-Path $EvidenceDirectory 'result.json') -Raw
} finally {
  if ($holdControl) { [IdeaViewCensusNative]::keybd_event(0x11, 0, 2, [UIntPtr]::Zero) }
}
