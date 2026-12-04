#Requires -Version 7.2
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$RequestPath,
    [switch]$ValidateOnly,
    [switch]$CompileOnly,
    [switch]$AllowInput
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
if ($ValidateOnly -and $CompileOnly -or $ValidateOnly -and $AllowInput -or
    $CompileOnly -and $AllowInput) {
    throw 'CompileOnly, ValidateOnly, and AllowInput are separate modes.'
}
$request = Get-Content -Raw -Encoding UTF8 -LiteralPath (Resolve-Path -LiteralPath $RequestPath).Path | ConvertFrom-Json
function Field([string]$name) {
    $value = $request.PSObject.Properties[$name]
    if ($null -eq $value -or $null -eq $value.Value) { throw "Missing field: $name" }
    return $value.Value
}
if ((Field 'schemaVersion') -ne 1) { throw 'Unsupported input request schema.' }
$product = [string](Field 'product')
$executables = @{ idea='idea64.exe'; datagrip='datagrip64.exe'; rocketbrain='Rocketbrain.exe' }
if (-not $executables.ContainsKey($product)) { throw 'Unknown product.' }
$expectedPath = [string](Field 'expectedProcessPath')
if (-not [IO.Path]::IsPathFullyQualified($expectedPath)) { throw 'Executable path must be absolute.' }
$expectedPath = [IO.Path]::GetFullPath($expectedPath)
if ([IO.Path]::GetFileName($expectedPath) -cne $executables[$product]) {
    throw 'Executable name does not match the selected product.'
}
$expectedPid = [int](Field 'expectedPid')
$expectedHwnd = [long](Field 'expectedWindowHandle')
$expectedTitle = [string](Field 'expectedWindowTitle')
$expectedClass = [string](Field 'expectedWindowClass')
$rawNotBefore = Field 'notBeforeUtc'
$notBefore = if ($rawNotBefore -is [DateTime]) { $rawNotBefore.ToUniversalTime() } else {
    [DateTimeOffset]::Parse([string]$rawNotBefore).UtcDateTime
}
$rect = Field 'expectedWindowRect'
$x = [int]$rect.x; $y = [int]$rect.y; $width = [int]$rect.width; $height = [int]$rect.height
$action = Field 'action'
$kind = [string]$action.kind
if ([string]::IsNullOrWhiteSpace([string]$action.intent)) { throw 'Action intent is required.' }
$modifiers = @($action.modifiers)
if ($kind -cnotin @('keyChord','move','click') -or
    $modifiers.Count -ne @($modifiers | Select-Object -Unique).Count -or
    @($modifiers | Where-Object { $_ -cnotin @('Control','Alt','Shift') }).Count -gt 0 -or
    $kind -eq 'move' -and $modifiers.Count -gt 0) {
    throw 'Action or modifiers are unsupported.'
}
$keys = @{ Enter=0x0D; Escape=0x1B; Tab=0x09; F1=0x70; F2=0x71; F4=0x73;
    F5=0x74; F7=0x76; F10=0x79; F12=0x7B; Down=0x28; Up=0x26;
    Left=0x25; Right=0x27; Space=0x20 }
if ($kind -eq 'keyChord') {
    $keyName = [string]$action.key
    if ($keyName -cmatch '^[A-Z0-9]$') { $code = [int][char]$keyName }
    elseif ($keys.ContainsKey($keyName)) { $code = [int]$keys[$keyName] }
    else { throw 'Choose a supported key.' }
} else {
    $pointX = [int]$action.screenX
    $pointY = [int]$action.screenY
    if ($pointX -lt $x -or $pointX -ge $x + $width -or
        $pointY -lt $y -or $pointY -ge $y + $height) {
        throw 'Pointer target is outside the observed window.'
    }
}
$invalid = @()
if ($expectedPid -le 0) { $invalid += 'pid' }
if ($expectedHwnd -le 0) { $invalid += 'hwnd' }
if ([string]::IsNullOrWhiteSpace($expectedTitle)) { $invalid += 'title' }
if ([string]::IsNullOrWhiteSpace($expectedClass)) { $invalid += 'class' }
if ($width -lt 50 -or $height -lt 50 -or $width -gt 10000 -or $height -gt 10000) {
    $invalid += 'bounds'
}
if ($notBefore -gt [DateTime]::UtcNow.AddSeconds(5) -or
    $notBefore -lt [DateTime]::UtcNow.AddMinutes(-10)) { $invalid += 'start threshold' }
if ($invalid.Count) { throw ('Invalid exact target: ' + ($invalid -join ', ')) }
if ($ValidateOnly) {
    [pscustomobject]@{ valid=$true; product=$product; kind=$kind; inputEventsSent=0 } | ConvertTo-Json -Compress
    return
}
if (-not $AllowInput -and -not $CompileOnly) { throw 'Input requires the explicit -AllowInput switch.' }
if (-not $CompileOnly -and -not (Test-Path -LiteralPath $expectedPath -PathType Leaf)) {
    throw 'Expected executable is missing.'
}

Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public static class ExactObservationInput {
    public delegate bool EnumProc(IntPtr hwnd, IntPtr state);
    [StructLayout(LayoutKind.Sequential)] public struct Rect { public int Left, Top, Right, Bottom; }
    [StructLayout(LayoutKind.Sequential)] public struct Point { public int X, Y; }
    [StructLayout(LayoutKind.Sequential)] public struct Mouse {
        public int X, Y, Data, Flags, Time; public UIntPtr Extra;
    }
    [StructLayout(LayoutKind.Sequential)] public struct Key {
        public ushort VKey, Scan; public int Flags, Time; public UIntPtr Extra;
    }
    [StructLayout(LayoutKind.Explicit)] public struct Value {
        [FieldOffset(0)] public Mouse Mouse;
        [FieldOffset(0)] public Key Key;
    }
    [StructLayout(LayoutKind.Sequential)] public struct Input {
        public int Type; public Value Value;
    }
    public sealed class Window {
        public long Handle; public string Title, ClassName;
        public int X, Y, Width, Height;
    }
    [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc callback, IntPtr state);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr hwnd, StringBuilder text, int length);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr hwnd, StringBuilder text, int length);
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hwnd, out Rect rect);
    [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr hwnd);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr hwnd, uint flags);
    [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(Point point);
    [DllImport("user32.dll")] public static extern bool GetCursorPos(out Point point);
    [DllImport("user32.dll")] public static extern short GetAsyncKeyState(int key);
    [DllImport("user32.dll")] public static extern int GetSystemMetrics(int metric);
    [DllImport("user32.dll", SetLastError=true)] static extern uint SendInput(uint count, Input[] inputs, int size);
    public static List<Window> WindowsFor(uint pid) {
        var windows=new List<Window>();
        EnumWindows((hwnd, state) => {
            uint owner; GetWindowThreadProcessId(hwnd, out owner);
            Rect rect;
            if (owner == pid && IsWindowVisible(hwnd) && GetWindowRect(hwnd, out rect)) {
                var title=new StringBuilder(512); var name=new StringBuilder(128);
                GetWindowText(hwnd, title, title.Capacity);
                GetClassName(hwnd, name, name.Capacity);
                windows.Add(new Window { Handle=hwnd.ToInt64(), Title=title.ToString(),
                    ClassName=name.ToString(), X=rect.Left, Y=rect.Top,
                    Width=rect.Right-rect.Left, Height=rect.Bottom-rect.Top });
            }
            return true;
        }, IntPtr.Zero);
        return windows;
    }
    public static bool ForegroundIs(long hwnd) {
        var foreground=GetForegroundWindow();
        return foreground != IntPtr.Zero && GetAncestor(foreground, 2).ToInt64() == hwnd;
    }
    public static bool PointIs(long hwnd, int x, int y) {
        var child=WindowFromPoint(new Point { X=x, Y=y });
        return child != IntPtr.Zero && GetAncestor(child, 2).ToInt64() == hwnd;
    }
    public static bool CursorIs(int x, int y) {
        Point point; return GetCursorPos(out point) && Math.Abs(point.X-x) <= 2 && Math.Abs(point.Y-y) <= 2;
    }
    public static bool OtherInputDown() {
        foreach (var key in new[] { 0x01, 0x02, 0x10, 0x11, 0x12, 0x5B, 0x5C })
            if ((GetAsyncKeyState(key) & 0x8000) != 0) return true;
        return false;
    }
    static Input KeyEvent(ushort key, bool release) {
        return new Input { Type=1, Value=new Value { Key=new Key {
            VKey=key, Flags=release ? 2 : 0 } } };
    }
    static Input MouseEvent(int x, int y, int flags) {
        return new Input { Type=0, Value=new Value { Mouse=new Mouse {
            X=x, Y=y, Flags=flags } } };
    }
    static void Modifiers(List<Input> inputs, bool control, bool alt, bool shift, bool release) {
        if (!release) {
            if (control) inputs.Add(KeyEvent(0x11, false));
            if (alt) inputs.Add(KeyEvent(0x12, false));
            if (shift) inputs.Add(KeyEvent(0x10, false));
        } else {
            if (shift) inputs.Add(KeyEvent(0x10, true));
            if (alt) inputs.Add(KeyEvent(0x12, true));
            if (control) inputs.Add(KeyEvent(0x11, true));
        }
    }
    static int Submit(List<Input> inputs) {
        return (int)SendInput((uint)inputs.Count, inputs.ToArray(), Marshal.SizeOf<Input>());
    }
    public static int Chord(ushort key, bool control, bool alt, bool shift) {
        var inputs=new List<Input>();
        Modifiers(inputs, control, alt, shift, false);
        inputs.Add(KeyEvent(key, false)); inputs.Add(KeyEvent(key, true));
        Modifiers(inputs, control, alt, shift, true);
        return Submit(inputs);
    }
    public static int Move(int x, int y) { return Submit(new List<Input> { Position(x, y) }); }
    static Input Position(int x, int y) {
        int left=GetSystemMetrics(76), top=GetSystemMetrics(77);
        int width=GetSystemMetrics(78), height=GetSystemMetrics(79);
        if (width < 2 || height < 2 || x < left || x >= left+width || y < top || y >= top+height)
            throw new InvalidOperationException("Pointer target is outside the virtual desktop.");
        int px=(int)Math.Round((x-left)*65535.0/(width-1));
        int py=(int)Math.Round((y-top)*65535.0/(height-1));
        return MouseEvent(px, py, 0x8000|0x4000|0x0001);
    }
    public static int Click(int x, int y, bool control, bool alt, bool shift, bool requireHover) {
        var inputs=new List<Input>();
        if (!requireHover) inputs.Add(Position(x, y));
        Modifiers(inputs, control, alt, shift, false);
        inputs.Add(MouseEvent(0, 0, 0x0002));
        inputs.Add(MouseEvent(0, 0, 0x0004));
        Modifiers(inputs, control, alt, shift, true);
        return Submit(inputs);
    }
    public static int Expected(string kind, bool control, bool alt, bool shift, bool requireHover) {
        int modifiers=2*((control ? 1 : 0)+(alt ? 1 : 0)+(shift ? 1 : 0));
        if (kind=="move") return 1;
        if (kind=="keyChord") return 2+modifiers;
        return 2+modifiers+(requireHover ? 0 : 1);
    }
}
'@

if ($CompileOnly) {
    [pscustomobject]@{ compiled=$true; product=$product; inputEventsSent=0 } | ConvertTo-Json -Compress
    return
}
$process = Get-Process -Id $expectedPid -ErrorAction Stop
if (-not [string]::Equals([IO.Path]::GetFullPath($process.MainModule.FileName), $expectedPath,
        [StringComparison]::OrdinalIgnoreCase) -or
    $process.StartTime.ToUniversalTime() -lt $notBefore) {
    throw 'Process path or start time differs from the isolated target; no input.'
}
$windows = @([ExactObservationInput]::WindowsFor([uint32]$expectedPid))
$matches = @($windows | Where-Object {
    $_.Handle -eq $expectedHwnd -and $_.Title -ceq $expectedTitle -and
    $_.ClassName -ceq $expectedClass -and $_.X -eq $x -and $_.Y -eq $y -and
    $_.Width -eq $width -and $_.Height -eq $height
})
if ($matches.Count -ne 1 -or -not [ExactObservationInput]::IsWindow([IntPtr]$expectedHwnd)) {
    throw 'Exact visible HWND/title/class/bounds is absent; no input.'
}
[uint32]$owner = 0
[void][ExactObservationInput]::GetWindowThreadProcessId([IntPtr]$expectedHwnd, [ref]$owner)
if ($owner -ne $expectedPid -or -not [ExactObservationInput]::ForegroundIs($expectedHwnd)) {
    throw 'Window owner or foreground differs from the exact target; no input.'
}
if ($kind -ne 'keyChord' -and -not [ExactObservationInput]::PointIs($expectedHwnd, $pointX, $pointY)) {
    throw 'Pointer target is not in the exact window; no input.'
}
if ([ExactObservationInput]::OtherInputDown()) { throw 'A key or mouse button is already held; no input.' }
$requireHover = $kind -eq 'click' -and
    $null -ne $action.PSObject.Properties['requireHover'] -and $action.requireHover -eq $true
if ($requireHover -and -not [ExactObservationInput]::CursorIs($pointX, $pointY)) {
    throw 'Ctrl+click needs a prior, separately observed hover at the same pointer position.'
}
$control = $modifiers -ccontains 'Control'
$alt = $modifiers -ccontains 'Alt'
$shift = $modifiers -ccontains 'Shift'
$expected = [ExactObservationInput]::Expected($kind, $control, $alt, $shift, $requireHover)
$sent = if ($kind -eq 'keyChord') {
    [ExactObservationInput]::Chord([ushort]$code, $control, $alt, $shift)
} elseif ($kind -eq 'move') {
    [ExactObservationInput]::Move($pointX, $pointY)
} else {
    [ExactObservationInput]::Click($pointX, $pointY, $control, $alt, $shift, $requireHover)
}
if ($sent -ne $expected) {
    throw "SendInput accepted $sent of $expected events; the action outcome is unknown."
}
[pscustomobject]@{ schemaVersion=1; product=$product; expectedProcessPath=$expectedPath; expectedPid=$expectedPid;
    expectedWindowHandle=$expectedHwnd; kind=$kind; action=$action; modifiers=$modifiers;
    inputEventsSent=$sent; inputEventsExpected=$expected; actionOutcome='unreviewed' } |
    ConvertTo-Json -Compress
