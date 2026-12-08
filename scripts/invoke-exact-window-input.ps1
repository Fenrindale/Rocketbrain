#Requires -Version 7.2
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$RequestPath,
    [switch]$ValidateOnly,
    [switch]$CompileOnly,
    [switch]$SelfTestRecovery,
    [switch]$AllowInput
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$modeCount = [int][bool]$ValidateOnly + [int][bool]$CompileOnly +
    [int][bool]$SelfTestRecovery + [int][bool]$AllowInput
if ($modeCount -gt 1) {
    throw 'Validation, recovery self-test, and input are separate modes.'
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
$rawStart = Field 'expectedProcessStartUtc'
$expectedStart = if ($rawStart -is [DateTime]) { $rawStart.ToUniversalTime() } else {
    [DateTimeOffset]::Parse([string]$rawStart).UtcDateTime
}
$rect = Field 'expectedWindowRect'
$x = [int]$rect.x; $y = [int]$rect.y; $width = [int]$rect.width; $height = [int]$rect.height
$action = Field 'action'
$kind = [string]$action.kind
if ([string]::IsNullOrWhiteSpace([string]$action.intent)) { throw 'Action intent is required.' }
. (Join-Path $PSScriptRoot 'private-observation-path.ps1')
$outputDirectory = Assert-PrivateObservationDirectory -Directory ([string](Field 'outputDirectory'))
$fixtureConfirmation = Field 'publicFixtureConfirmed'
if ($fixtureConfirmation -isnot [bool] -or -not $fixtureConfirmation) {
    throw 'Input requires an explicitly confirmed public test fixture.'
}
$fixturePath = Assert-PrivateObservationDirectory -Directory ([string](Field 'fixturePath')) -MustExist
$fixtureId = [string](Field 'fixtureId')
if (-not [string]::Equals([IO.Path]::GetFileName([IO.Path]::GetDirectoryName($fixturePath)),
        $fixtureId, [StringComparison]::OrdinalIgnoreCase)) {
    throw 'Fixture path must be inside its named private fixture directory.'
}
$modifiers = @($action.modifiers)
if ($kind -cnotin @('keyChord','move','click','controlHover','controlHoverClick') -or
    $modifiers.Count -ne @($modifiers | Select-Object -Unique).Count -or
    @($modifiers | Where-Object { $_ -cnotin @('Control','Alt','Shift') }).Count -gt 0 -or
    $kind -eq 'move' -and $modifiers.Count -gt 0 -or
    $kind -in @('controlHover','controlHoverClick') -and
        ($modifiers.Count -ne 1 -or $modifiers[0] -cne 'Control')) {
    throw 'Action or modifiers are unsupported.'
}
$hoverMillis = 0
if ($kind -in @('controlHover','controlHoverClick')) {
    if ($null -eq $action.PSObject.Properties['hoverMillis'] -or
        $action.hoverMillis -isnot [long] -and $action.hoverMillis -isnot [int]) {
        throw 'Control hover requires an integer hoverMillis.'
    }
    $hoverMillis = [int]$action.hoverMillis
    if ($hoverMillis -lt 500 -or $hoverMillis -gt 1000) {
        throw 'Control hover duration must be between 500 and 1000 ms.'
    }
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
    $notBefore -lt [DateTime]::UtcNow.AddMinutes(-10) -or
    $expectedStart -gt $notBefore.AddSeconds(5) -or
    $expectedStart -gt [DateTime]::UtcNow.AddSeconds(5)) { $invalid += 'start threshold' }
if ($invalid.Count) { throw ('Invalid exact target: ' + ($invalid -join ', ')) }
if ($ValidateOnly) {
    [pscustomobject]@{ valid=$true; product=$product; kind=$kind; inputEventsSent=0 } | ConvertTo-Json -Compress
    return
}
if (-not $AllowInput -and -not $CompileOnly -and -not $SelfTestRecovery) {
    throw 'Input requires the explicit -AllowInput switch.'
}
if (-not $CompileOnly -and -not $SelfTestRecovery -and
    -not (Test-Path -LiteralPath $expectedPath -PathType Leaf)) {
    throw 'Expected executable is missing.'
}
if ($AllowInput -and -not (Test-Path -LiteralPath $outputDirectory -PathType Container)) {
    throw 'Before capture must create the private observation directory first.'
}
if ($AllowInput -and (Test-Path -LiteralPath (Join-Path $outputDirectory 'input.json'))) {
    throw 'Input log already exists; choose a fresh observation.'
}
if ($AllowInput) {
    $beforeStatePath = Join-Path $outputDirectory 'before-state.json'
    if (-not (Test-Path -LiteralPath $beforeStatePath -PathType Leaf)) {
        throw 'Input requires an exact Before capture.'
    }
    $beforeState = Get-Content -Raw -Encoding UTF8 -LiteralPath $beforeStatePath | ConvertFrom-Json
    if ($beforeState.pid -ne $expectedPid -or $beforeState.hwnd -ne $expectedHwnd -or
        $beforeState.product -cne $product -or
        $beforeState.processStartUtc.ToUniversalTime().Ticks -ne $expectedStart.Ticks -or
        $beforeState.fixtureId -cne $fixtureId -or $beforeState.fixturePath -cne $fixturePath -or
        ($beforeState.action | ConvertTo-Json -Compress -Depth 8) -cne
            ($action | ConvertTo-Json -Compress -Depth 8)) {
        throw 'Before capture does not describe this exact input.'
    }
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
    public static bool VisibleRectangleOwnedBy(uint pid, int x, int y, int width, int height) {
        foreach (var fx in new[] { 0.05, 0.5, 0.95 })
        foreach (var fy in new[] { 0.05, 0.5, 0.95 }) {
            var hit=WindowFromPoint(new Point {
                X=x+(int)Math.Round((width-1)*fx), Y=y+(int)Math.Round((height-1)*fy) });
            uint owner=0;
            if (hit==IntPtr.Zero || GetWindowThreadProcessId(hit,out owner)==0 || owner!=pid)
                return false;
        }
        return true;
    }
    public static bool CursorIs(int x, int y) {
        Point point; return GetCursorPos(out point) && Math.Abs(point.X-x) <= 2 && Math.Abs(point.Y-y) <= 2;
    }
    public static bool OtherInputDown() {
        for (int key=1; key<=0xFE; key++)
            // VK_HANGUL and VK_HANJA can remain reported as active by the Korean IME.
            // Neither indicates a held modifier or mouse button in this observation.
            if (key != 0x15 && key != 0x19 && (GetAsyncKeyState(key) & 0x8000) != 0) return true;
        return false;
    }
    public static bool ControlDown() { return (GetAsyncKeyState(0x11) & 0x8000)!=0; }
    public static bool LeftButtonDown() { return (GetAsyncKeyState(0x01) & 0x8000)!=0; }
    public static bool OtherInputDownExceptControl() {
        for (int key=1; key<=0xFE; key++)
            if (key != 0x11 && key != 0xA2 && key != 0xA3 &&
                key != 0x15 && key != 0x19 &&
                (GetAsyncKeyState(key) & 0x8000) != 0) return true;
        return false;
    }
    public static uint ForegroundOwnerPid() {
        uint pid=0;
        var foreground=GetForegroundWindow();
        if (foreground != IntPtr.Zero) GetWindowThreadProcessId(foreground, out pid);
        return pid;
    }
    public static bool ExactWindowMatches(long handle, uint pid, string title, string className,
        int x, int y, int width, int height) {
        var hwnd=new IntPtr(handle);
        if (!IsWindow(hwnd) || !IsWindowVisible(hwnd)) return false;
        uint owner; GetWindowThreadProcessId(hwnd, out owner);
        if (owner != pid) return false;
        Rect bounds; if (!GetWindowRect(hwnd, out bounds)) return false;
        var currentTitle=new StringBuilder(512); var currentClass=new StringBuilder(128);
        GetWindowText(hwnd, currentTitle, currentTitle.Capacity);
        GetClassName(hwnd, currentClass, currentClass.Capacity);
        return currentTitle.ToString()==title && currentClass.ToString()==className &&
            bounds.Left==x && bounds.Top==y &&
            bounds.Right-bounds.Left==width && bounds.Bottom-bounds.Top==height;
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
    public static List<Input> ChordPlan(ushort key, bool control, bool alt, bool shift) {
        var inputs=new List<Input>();
        Modifiers(inputs, control, alt, shift, false);
        inputs.Add(KeyEvent(key, false)); inputs.Add(KeyEvent(key, true));
        Modifiers(inputs, control, alt, shift, true);
        return inputs;
    }
    public static List<Input> MovePlan(int x, int y) {
        return new List<Input> { Position(x, y) };
    }
    public static List<Input> ControlHoverPlan(int x, int y) {
        return new List<Input> { KeyEvent(0x11, false), Position(x, y) };
    }
    public static int ReleaseControl() {
        return Submit(new List<Input> { KeyEvent(0x11, true) });
    }
    public static int ReleaseLeftButton() {
        return Submit(new List<Input> { MouseEvent(0, 0, 0x0004) });
    }
    static Input Position(int x, int y) {
        int left=GetSystemMetrics(76), top=GetSystemMetrics(77);
        int width=GetSystemMetrics(78), height=GetSystemMetrics(79);
        if (width < 2 || height < 2 || x < left || x >= left+width || y < top || y >= top+height)
            throw new InvalidOperationException("Pointer target is outside the virtual desktop.");
        int px=(int)Math.Round((x-left)*65535.0/(width-1));
        int py=(int)Math.Round((y-top)*65535.0/(height-1));
        return MouseEvent(px, py, 0x8000|0x4000|0x0001);
    }
    public static List<Input> ClickPlan(int x, int y, bool control, bool alt, bool shift,
        bool requireHover) {
        var inputs=new List<Input>();
        if (!requireHover) inputs.Add(Position(x, y));
        Modifiers(inputs, control, alt, shift, false);
        inputs.Add(MouseEvent(0, 0, 0x0002));
        inputs.Add(MouseEvent(0, 0, 0x0004));
        Modifiers(inputs, control, alt, shift, true);
        return inputs;
    }
    public static List<Input> HeldControlClickPlan() {
        return new List<Input> { MouseEvent(0, 0, 0x0002), MouseEvent(0, 0, 0x0004) };
    }
    public static List<Input> RecoveryForPrefix(IList<Input> plan, int accepted) {
        var heldKeys=new List<ushort>(); bool leftDown=false;
        for (int i=0; i<Math.Min(accepted, plan.Count); i++) {
            var item=plan[i];
            if (item.Type==1) {
                var key=item.Value.Key.VKey;
                if ((item.Value.Key.Flags & 2)!=0) heldKeys.Remove(key);
                else if (!heldKeys.Contains(key)) heldKeys.Add(key);
            } else if (item.Type==0) {
                if ((item.Value.Mouse.Flags & 0x0002)!=0) leftDown=true;
                if ((item.Value.Mouse.Flags & 0x0004)!=0) leftDown=false;
            }
        }
        var cleanup=new List<Input>();
        if (leftDown) cleanup.Add(MouseEvent(0, 0, 0x0004));
        for (int i=heldKeys.Count-1; i>=0; i--) cleanup.Add(KeyEvent(heldKeys[i], true));
        return cleanup;
    }
    public sealed class DispatchResult {
        public int Sent, Expected, RecoverySent, RecoveryExpected;
        public uint ForegroundPidAfter;
        public bool TargetMatchedBefore;
    }
    public static DispatchResult Dispatch(List<Input> plan, long handle, uint pid, string title,
        string className, int x, int y, int width, int height) {
        var result=new DispatchResult { Expected=plan.Count };
        result.TargetMatchedBefore=ExactWindowMatches(handle,pid,title,className,x,y,width,height) &&
            ForegroundIs(handle);
        if (!result.TargetMatchedBefore) return result;
        result.Sent=Submit(plan);
        if (result.Sent != result.Expected) {
            var cleanup=RecoveryForPrefix(plan,result.Sent);
            result.RecoveryExpected=cleanup.Count;
            if (cleanup.Count>0) result.RecoverySent=Submit(cleanup);
        }
        result.ForegroundPidAfter=ForegroundOwnerPid();
        return result;
    }
    public static string RecoverySelfTest() {
        if (IntPtr.Size!=8 || Marshal.SizeOf<Input>()!=40 ||
            Marshal.SizeOf<Mouse>()!=32 || Marshal.SizeOf<Key>()!=24)
            throw new InvalidOperationException("Unexpected Win32 SendInput layout.");
        var plans=new[] {
            ChordPlan(0x53,true,true,false),
            ClickPlan(0,0,true,false,false,true),
            ClickPlan(0,0,true,true,true,true),
            new List<Input> { KeyEvent(0x11,false), MouseEvent(0,0,0x8000|0x4000|0x0001) },
            HeldControlClickPlan()
        };
        var heldClick=HeldControlClickPlan();
        if (heldClick.Count!=2 || heldClick[0].Type!=0 || heldClick[1].Type!=0 ||
            (heldClick[0].Value.Mouse.Flags & 0x0002)==0 ||
            (heldClick[1].Value.Mouse.Flags & 0x0004)==0)
            throw new InvalidOperationException("Held click must contain only mouse down and up.");
        int prefixes=0, nonempty=0;
        foreach (var plan in plans) {
            for (int accepted=0; accepted<=plan.Count; accepted++) {
                var recovery=RecoveryForPrefix(plan,accepted);
                if (recovery.Count>0) nonempty++;
                var combined=new List<Input>();
                for (int i=0;i<accepted;i++) combined.Add(plan[i]);
                combined.AddRange(recovery);
                if (RecoveryForPrefix(combined,combined.Count).Count!=0)
                    throw new InvalidOperationException("Recovery leaves an injected key or button down.");
                prefixes++;
            }
        }
        return plans.Length+":"+prefixes+":"+nonempty;
    }
}
'@

if ($CompileOnly) {
    [pscustomobject]@{ compiled=$true; product=$product; inputEventsSent=0 } | ConvertTo-Json -Compress
    return
}
if ($SelfTestRecovery) {
    $probePlan = [ExactObservationInput]::ChordPlan([ushort]0x53, $true, $true, $false)
    if ($probePlan.GetType().FullName -notlike 'System.Collections.Generic.List*') {
        throw 'PowerShell did not retain the exact input event plan type.'
    }
    $refusal = [ExactObservationInput]::Dispatch($probePlan, [long]0, [uint32]0,
        '', '', 0, 0, 100, 100)
    if ($refusal.TargetMatchedBefore -or $refusal.Sent -ne 0) {
        throw 'A nonexistent exact window unexpectedly accepted input.'
    }
    [pscustomobject]@{ recoverySelfTest=[ExactObservationInput]::RecoverySelfTest();
        noTargetRefused=$true; inputEventsSent=0 } | ConvertTo-Json -Compress
    return
}
$process = Get-Process -Id $expectedPid -ErrorAction Stop
if (-not [string]::Equals([IO.Path]::GetFullPath($process.MainModule.FileName), $expectedPath,
        [StringComparison]::OrdinalIgnoreCase) -or
    $process.StartTime.ToUniversalTime().Ticks -ne $expectedStart.Ticks) {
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
$priorHoverEvidence = $null
if ($requireHover) {
    . (Join-Path $PSScriptRoot 'verify-prior-control-hover.ps1')
    $priorHoverEvidence = Assert-PriorControlHoverEvidence -ClickRequest $request -ClickBeforeState $beforeState
}
$control = $modifiers -ccontains 'Control'
$alt = $modifiers -ccontains 'Alt'
$shift = $modifiers -ccontains 'Shift'
if ($kind -in @('controlHover','controlHoverClick')) {
    Add-Type -AssemblyName System.Drawing
    function Exact-HoverTarget {
        return [ExactObservationInput]::ExactWindowMatches($expectedHwnd,
            [uint32]$expectedPid, $expectedTitle, $expectedClass,
            $x, $y, $width, $height) -and
            [ExactObservationInput]::ForegroundIs($expectedHwnd)
    }
    function Save-HoverJson([string]$name, [object]$value) {
        $null = Assert-PrivateObservationDirectory -Directory $outputDirectory -MustExist
        $bytes = [Text.UTF8Encoding]::new($false).GetBytes(
            ($value | ConvertTo-Json -Compress -Depth 10) + [Environment]::NewLine)
        $stream = [IO.FileStream]::new((Join-Path $outputDirectory $name),
            [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::None)
        try { $stream.Write($bytes,0,$bytes.Length) } finally { $stream.Dispose() }
    }
    function Take-HoverPixels {
        if (-not (Exact-HoverTarget) -or
            -not [ExactObservationInput]::VisibleRectangleOwnedBy([uint32]$expectedPid,
                $x,$y,$width,$height)) {
            throw 'Exact hover target or visible window region changed before screenshot.'
        }
        $bitmap = [Drawing.Bitmap]::new($width,$height)
        $graphics = [Drawing.Graphics]::FromImage($bitmap)
        try {
            $graphics.CopyFromScreen($x,$y,0,0,$bitmap.Size)
            if (-not (Exact-HoverTarget) -or
                -not [ExactObservationInput]::VisibleRectangleOwnedBy([uint32]$expectedPid,
                    $x,$y,$width,$height)) {
                throw 'Exact hover target or visible window region changed during screenshot.'
            }
            $null = Assert-PrivateObservationDirectory -Directory $outputDirectory -MustExist
            $file = Join-Path $outputDirectory 'hover.png'
            $stream = [IO.FileStream]::new($file,
                [IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
            try { $bitmap.Save($stream,[Drawing.Imaging.ImageFormat]::Png) }
            finally { $stream.Dispose() }
            return [pscustomobject]@{ path='hover.png';
                sha256=(Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant()
                width=$width; height=$height }
        } finally { $graphics.Dispose(); $bitmap.Dispose() }
    }
    function Take-HoverCraftUi {
        if (-not (Exact-HoverTarget)) { throw 'Exact hover target changed before Craft read.' }
        $craft = 'C:\Program Files\Craft Anything\craft-anything-cli.exe'
        if (-not (Test-Path -LiteralPath $craft -PathType Leaf)) {
            throw 'Craft Anything CLI is unavailable.'
        }
        $info = [Diagnostics.ProcessStartInfo]::new($craft)
        $info.UseShellExecute = $false
        $info.CreateNoWindow = $true
        $info.RedirectStandardOutput = $true
        $info.RedirectStandardError = $true
        foreach ($arg in @('--clean-room','--allow-run','runtime-ui-read','--pid',[string]$expectedPid,
                '--window-id',[string]$expectedHwnd,'--max-nodes','2000','--output-format','json')) {
            [void]$info.ArgumentList.Add($arg)
        }
        $reader = [Diagnostics.Process]::Start($info)
        try {
            $stdoutTask = $reader.StandardOutput.ReadToEndAsync()
            $stderrTask = $reader.StandardError.ReadToEndAsync()
            if (-not $reader.WaitForExit(3500)) {
                $reader.Kill($true)
                throw 'Craft hover UI read exceeded 3.5 seconds.'
            }
            $json = $stdoutTask.GetAwaiter().GetResult()
            $null = $stderrTask.GetAwaiter().GetResult()
            if ($reader.ExitCode -ne 0 -or [string]::IsNullOrWhiteSpace($json)) {
                throw 'Craft hover UI read failed.'
            }
            if (-not (Exact-HoverTarget)) { throw 'Exact hover target changed during Craft read.' }
            $null = Assert-PrivateObservationDirectory -Directory $outputDirectory -MustExist
            $file = Join-Path $outputDirectory 'hover-craft-ui.json'
            $bytes = [Text.UTF8Encoding]::new($false).GetBytes($json)
            $stream = [IO.FileStream]::new($file,
                [IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
            try { $stream.Write($bytes,0,$bytes.Length) } finally { $stream.Dispose() }
            return [pscustomobject]@{ path='hover-craft-ui.json';
                sha256=(Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant() }
        } finally { $reader.Dispose() }
    }

    $token = [Convert]::ToHexString(
        [Security.Cryptography.RandomNumberGenerator]::GetBytes(16)).ToLowerInvariant()
    $leaseFile = Join-Path $outputDirectory 'control-hover-lease.json'
    $lease = [pscustomobject]@{ schemaVersion=1; token=$token; ownerPid=$PID
        ownerStartUtc=(Get-Process -Id $PID).StartTime.ToUniversalTime().ToString('o')
        expectedPid=$expectedPid; expectedWindowHandle=$expectedHwnd
        expectedProcessPath=$expectedPath; expectedProcessStartUtc=$expectedStart.ToString('o')
        deadlineUtc=[DateTime]::UtcNow.AddSeconds(10).ToString('o') }
    $watchdog = $null
    $hoverStart = $null
    $heldClick = $null
    $hoverImage = $null
    $hoverTree = $null
    $watchdogReport = $null
    $releaseSent = 0
    $controlAttempted = $false
    $controlReleased = $true
    $leftReleased = $true
    $leftRecoverySent = 0
    $clickAttempted = $false
    $controlHeldThroughClick = $false
    $exactMaintained = $true
    $failureReason = ''
    try {
        foreach ($name in @('hover.png','hover-craft-ui.json','control-hover-lease.json',
                'control-hover-watchdog.ready','control-hover-watchdog.json',
                'control-hover.armed','control-hover.done')) {
            if (Test-Path -LiteralPath (Join-Path $outputDirectory $name)) {
                throw 'Control hover evidence already exists; choose a fresh observation.'
            }
        }
        Save-HoverJson 'control-hover-lease.json' $lease
        $watchdogScript = Join-Path $PSScriptRoot 'control-hover-watchdog.ps1'
        $watchInfo = [Diagnostics.ProcessStartInfo]::new((Get-Command pwsh).Source)
        $watchInfo.UseShellExecute = $false
        $watchInfo.CreateNoWindow = $true
        $watchInfo.WindowStyle = [Diagnostics.ProcessWindowStyle]::Hidden
        foreach ($arg in @('-NoProfile','-File',$watchdogScript,
                '-LeasePath',$leaseFile,'-Token',$token)) {
            [void]$watchInfo.ArgumentList.Add($arg)
        }
        $watchdog = [Diagnostics.Process]::Start($watchInfo)
        $readyFile = Join-Path $outputDirectory 'control-hover-watchdog.ready'
        $readyUntil = [DateTime]::UtcNow.AddSeconds(5)
        $leaseDeadlineUtc = [DateTimeOffset]::Parse([string]$lease.deadlineUtc).UtcDateTime
        while (-not (Test-Path -LiteralPath $readyFile -PathType Leaf) -and
            [DateTime]::UtcNow -lt $readyUntil -and -not $watchdog.HasExited) {
            Start-Sleep -Milliseconds 30
        }
        if (-not (Test-Path -LiteralPath $readyFile -PathType Leaf) -or
            $watchdog.HasExited -or
            [DateTime]::UtcNow -gt $leaseDeadlineUtc.AddSeconds(-5)) {
            throw 'External Control release watchdog was not ready in time.'
        }
        if (-not (Exact-HoverTarget) -or [ExactObservationInput]::OtherInputDown()) {
            throw 'Exact hover target or idle input state changed before Control down.'
        }
        Save-HoverJson 'control-hover.armed' ([pscustomobject]@{
            schemaVersion=1; armedUtc=[DateTime]::UtcNow.ToString('o') })
        $controlAttempted = $true
        $plan = [ExactObservationInput]::ControlHoverPlan($pointX,$pointY)
        $hoverStart = [ExactObservationInput]::Dispatch($plan,$expectedHwnd,
            [uint32]$expectedPid,$expectedTitle,$expectedClass,$x,$y,$width,$height)
        if ($hoverStart.Sent -ne 2 -or -not $hoverStart.TargetMatchedBefore -or
            $hoverStart.ForegroundPidAfter -ne $expectedPid -or
            $hoverStart.RecoverySent -ne $hoverStart.RecoveryExpected) {
            throw 'Control hover start was incomplete.'
        }
        Start-Sleep -Milliseconds $hoverMillis
        if (-not (Exact-HoverTarget) -or
            -not [ExactObservationInput]::CursorIs($pointX,$pointY) -or
            -not [ExactObservationInput]::ControlDown()) {
            throw 'Exact target, pointer, or Control state changed during hover.'
        }
        $hoverImage = Take-HoverPixels
        # A continuous gesture must click before the watchdog deadline. Craft UI
        # reads can take several seconds; Before and After already seal those
        # trees, while the Control-held pixels seal the link state here.
        if ($kind -eq 'controlHover') { $hoverTree = Take-HoverCraftUi }
        if ($kind -eq 'controlHoverClick') {
            if ([DateTime]::UtcNow -gt $leaseDeadlineUtc.AddSeconds(-2) -or
                -not (Exact-HoverTarget) -or
                -not [ExactObservationInput]::PointIs($expectedHwnd,$pointX,$pointY) -or
                -not [ExactObservationInput]::CursorIs($pointX,$pointY) -or
                -not [ExactObservationInput]::ControlDown() -or
                [ExactObservationInput]::OtherInputDownExceptControl()) {
                throw 'Exact target, idle input, Control state, or watchdog time changed before held click.'
            }
            $clickPlan = [ExactObservationInput]::HeldControlClickPlan()
            $clickAttempted = $true
            $heldClick = [ExactObservationInput]::Dispatch($clickPlan,$expectedHwnd,
                [uint32]$expectedPid,$expectedTitle,$expectedClass,$x,$y,$width,$height)
            $controlHeldThroughClick = [ExactObservationInput]::ControlDown()
            if ($heldClick.Sent -ne 2 -or -not $heldClick.TargetMatchedBefore -or
                $heldClick.ForegroundPidAfter -ne $expectedPid -or
                $heldClick.RecoverySent -ne $heldClick.RecoveryExpected -or
                -not $controlHeldThroughClick) {
                throw 'Click while Control was held was incomplete.'
            }
        }
    } catch {
        $failureReason = $_.Exception.Message
        $exactMaintained = $false
    } finally {
        if ($clickAttempted -and [ExactObservationInput]::LeftButtonDown()) {
            $leftRecoverySent = [ExactObservationInput]::ReleaseLeftButton()
            Start-Sleep -Milliseconds 20
        }
        $leftReleased = -not [ExactObservationInput]::LeftButtonDown()
        if ($controlAttempted -and [ExactObservationInput]::ControlDown()) {
            $releaseSent = [ExactObservationInput]::ReleaseControl()
            Start-Sleep -Milliseconds 20
            if ([ExactObservationInput]::ControlDown()) {
                $releaseSent += [ExactObservationInput]::ReleaseControl()
                Start-Sleep -Milliseconds 20
            }
        }
        $controlReleased = -not [ExactObservationInput]::ControlDown()
        if ($null -ne $watchdog) {
            if ($controlReleased -or -not $controlAttempted) {
                try { Save-HoverJson 'control-hover.done' ([pscustomobject]@{
                    schemaVersion=1; doneUtc=[DateTime]::UtcNow.ToString('o') }) }
                catch { $exactMaintained = $false }
            }
            [void]$watchdog.WaitForExit(1200)
            $watchdog.Dispose()
        }
    }
    $watchdogStatusFile = Join-Path $outputDirectory 'control-hover-watchdog.json'
    if (Test-Path -LiteralPath $watchdogStatusFile -PathType Leaf) {
        $watchdogReport = Get-Content -Raw -Encoding UTF8 -LiteralPath $watchdogStatusFile |
            ConvertFrom-Json
    }
    if ($kind -eq 'controlHover' -and -not (Exact-HoverTarget)) {
        $exactMaintained = $false
    }
    $successful = $exactMaintained -and $null -ne $hoverImage -and
        ($kind -eq 'controlHoverClick' -or $null -ne $hoverTree) -and
        $null -ne $hoverStart -and $hoverStart.Sent -eq 2 -and $releaseSent -eq 1 -and
        $controlReleased -and $leftReleased -and $leftRecoverySent -eq 0 -and
        ($kind -eq 'controlHover' -or
            ($null -ne $heldClick -and $heldClick.Sent -eq 2 -and
                $heldClick.TargetMatchedBefore -and $controlHeldThroughClick)) -and
        [ExactObservationInput]::ForegroundOwnerPid() -eq $expectedPid -and
        $null -ne $watchdogReport -and $watchdogReport.fired -eq $false
    if (-not $successful) {
        foreach ($name in @('hover.png','hover-craft-ui.json')) {
            $candidate = Join-Path $outputDirectory $name
            if (Test-Path -LiteralPath $candidate -PathType Leaf) {
                Remove-Item -LiteralPath $candidate -Force
            }
        }
        $hoverImage = $null
        $hoverTree = $null
    }
    $sent = $(if ($null -ne $hoverStart) { [int]$hoverStart.Sent } else { 0 }) +
        $(if ($null -ne $heldClick) { [int]$heldClick.Sent } else { 0 }) + $releaseSent
    $record = [pscustomobject]@{
        schemaVersion=1; product=$product; expectedProcessPath=$expectedPath
        expectedPid=$expectedPid; expectedProcessStartUtc=$expectedStart.ToString('o')
        fixtureId=$fixtureId; fixturePath=$fixturePath
        expectedWindowHandle=$expectedHwnd; kind=$kind; action=$action; modifiers=$modifiers
        inputEventsSent=$sent; inputEventsExpected=$(if ($kind -eq 'controlHoverClick') { 5 } else { 3 })
        recoveryEventsSent=$(if ($null -ne $hoverStart) { $hoverStart.RecoverySent } else { 0 }) +
            $(if ($null -ne $heldClick) { $heldClick.RecoverySent } else { 0 }) + $leftRecoverySent
        recoveryEventsExpected=$(if ($null -ne $hoverStart) { $hoverStart.RecoveryExpected } else { 0 }) +
            $(if ($null -ne $heldClick) { $heldClick.RecoveryExpected } else { 0 }) +
            $(if ($leftRecoverySent -gt 0) { 1 } else { 0 })
        targetMatchedImmediatelyBefore=$(if ($null -ne $hoverStart) { $hoverStart.TargetMatchedBefore } else { $false })
        clickTargetMatchedImmediatelyBefore=$(if ($null -ne $heldClick) { $heldClick.TargetMatchedBefore } else { $false })
        controlHeldThroughClick=$controlHeldThroughClick
        foregroundPidAfter=[ExactObservationInput]::ForegroundOwnerPid()
        exactTargetMaintained=$exactMaintained
        controlReleased=$controlReleased
        leftReleased=$leftReleased
        watchdogFired=$(if ($null -ne $watchdogReport) { $watchdogReport.fired } else { $null })
        hoverCapture=[pscustomobject]@{ image=$hoverImage; craftUi=$hoverTree }
        failureReason=$failureReason
        actionOutcome=$(if ($successful) { 'unreviewed' } else { 'unknown' })
        completedAtUtc=[DateTime]::UtcNow.ToString('o')
    }
    Save-HoverJson 'input.json' $record
    $record | ConvertTo-Json -Compress -Depth 10
    if (-not $successful) {
        throw 'Control hover or held click is unknown; inspect private input and watchdog records.'
    }
    return
}
if ($kind -eq 'keyChord') {
    $plan = [ExactObservationInput]::ChordPlan([ushort]$code, $control, $alt, $shift)
} elseif ($kind -eq 'move') {
    $plan = [ExactObservationInput]::MovePlan($pointX, $pointY)
} else {
    $plan = [ExactObservationInput]::ClickPlan($pointX, $pointY, $control, $alt, $shift, $requireHover)
}
$result = [ExactObservationInput]::Dispatch($plan, $expectedHwnd, [uint32]$expectedPid,
    $expectedTitle, $expectedClass, $x, $y, $width, $height)
$fullySent = $result.Sent -eq $result.Expected -and $result.TargetMatchedBefore
$stayedInProduct = $result.ForegroundPidAfter -eq $expectedPid
$recoveryComplete = $result.RecoverySent -eq $result.RecoveryExpected
$outcome = if ($fullySent -and $stayedInProduct) { 'unreviewed' } else { 'unknown' }
$record = [pscustomobject]@{ schemaVersion=1; product=$product; expectedProcessPath=$expectedPath;
    expectedPid=$expectedPid; expectedProcessStartUtc=$expectedStart.ToString('o')
    fixtureId=$fixtureId; fixturePath=$fixturePath
    expectedWindowHandle=$expectedHwnd; kind=$kind; action=$action; modifiers=$modifiers
    inputEventsSent=$result.Sent; inputEventsExpected=$result.Expected
    recoveryEventsSent=$result.RecoverySent; recoveryEventsExpected=$result.RecoveryExpected
    targetMatchedImmediatelyBefore=$result.TargetMatchedBefore
    foregroundPidAfter=$result.ForegroundPidAfter; actionOutcome=$outcome }
if ($requireHover) {
    $record | Add-Member -NotePropertyName priorHoverEvidence -NotePropertyValue $priorHoverEvidence
}
$null = Assert-PrivateObservationDirectory -Directory $outputDirectory -MustExist
$inputLog = Join-Path $outputDirectory 'input.json'
$bytes = [Text.UTF8Encoding]::new($false).GetBytes(($record | ConvertTo-Json -Compress -Depth 8) + [Environment]::NewLine)
$stream = [IO.FileStream]::new($inputLog, [IO.FileMode]::CreateNew,
    [IO.FileAccess]::Write, [IO.FileShare]::None)
try { $stream.Write($bytes, 0, $bytes.Length) } finally { $stream.Dispose() }
$record | ConvertTo-Json -Compress -Depth 8
if (-not $fullySent -or -not $stayedInProduct -or -not $recoveryComplete) {
    throw "Input delivery is unknown; accepted $($result.Sent)/$($result.Expected), cleanup $($result.RecoverySent)/$($result.RecoveryExpected), foreground PID $($result.ForegroundPidAfter)."
}
