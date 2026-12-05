#Requires -Version 7.2
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$LeasePath,
    [Parameter(Mandatory)][string]$Token,
    [switch]$SelfTest
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
. (Join-Path $PSScriptRoot 'private-observation-path.ps1')
if (-not [IO.Path]::IsPathFullyQualified($LeasePath) -or
    [IO.Path]::GetFileName($LeasePath) -cne 'control-hover-lease.json' -or
    $Token -cnotmatch '^[a-f0-9]{32}$') {
    throw 'Watchdog lease identity is invalid.'
}
$directory = Assert-PrivateObservationDirectory -Directory ([IO.Path]::GetDirectoryName($LeasePath)) -MustExist
$leasePathExact = Join-Path $directory 'control-hover-lease.json'
if (-not (Test-Path -LiteralPath $leasePathExact -PathType Leaf) -or
    ((Get-Item -LiteralPath $leasePathExact -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
    throw 'Watchdog lease must be a private regular file.'
}
$lease = Get-Content -Raw -Encoding UTF8 -LiteralPath $leasePathExact | ConvertFrom-Json
if ($lease.schemaVersion -ne 1 -or $lease.token -cne $Token -or
    $lease.ownerPid -le 0 -or $lease.expectedPid -le 0 -or
    $lease.expectedWindowHandle -le 0 -or
    -not [IO.Path]::IsPathFullyQualified([string]$lease.expectedProcessPath)) {
    throw 'Watchdog lease contents are invalid.'
}
$deadline = if ($lease.deadlineUtc -is [DateTime]) {
    $lease.deadlineUtc.ToUniversalTime()
} else { [DateTimeOffset]::Parse([string]$lease.deadlineUtc).UtcDateTime }
$started = [DateTime]::UtcNow
if ($deadline -le $started -or $deadline -gt $started.AddSeconds(10)) {
    throw 'Watchdog deadline is not a short, fresh interval.'
}
$ownerStart = if ($lease.ownerStartUtc -is [DateTime]) {
    $lease.ownerStartUtc.ToUniversalTime()
} else { [DateTimeOffset]::Parse([string]$lease.ownerStartUtc).UtcDateTime }
$targetStart = if ($lease.expectedProcessStartUtc -is [DateTime]) {
    $lease.expectedProcessStartUtc.ToUniversalTime()
} else { [DateTimeOffset]::Parse([string]$lease.expectedProcessStartUtc).UtcDateTime }

Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class ControlHoverWatchdog {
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
    [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
    [DllImport("user32.dll", SetLastError=true)] static extern uint SendInput(
        uint count, Input[] inputs, int size);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
    public static bool ControlDown() { return (GetAsyncKeyState(0x11) & 0x8000)!=0; }
    public static int ReleaseControl() {
        var input=new Input { Type=1, Value=new Value { Key=new Key { VKey=0x11, Flags=2 } } };
        return (int)SendInput(1,new[] { input },Marshal.SizeOf<Input>());
    }
    public static uint ForegroundPid() {
        uint pid=0; var hwnd=GetForegroundWindow();
        if (hwnd!=IntPtr.Zero) GetWindowThreadProcessId(hwnd,out pid);
        return pid;
    }
    public static uint WindowOwnerPid(long handle) {
        uint pid=0; GetWindowThreadProcessId(new IntPtr(handle),out pid); return pid;
    }
}
'@

function Owner-Alive {
    try {
        $owner = Get-Process -Id ([int]$lease.ownerPid) -ErrorAction Stop
        return $owner.StartTime.ToUniversalTime().Ticks -eq $ownerStart.Ticks
    } catch { return $false }
}
function Exact-Target-Alive {
    try {
        $target = Get-Process -Id ([int]$lease.expectedPid) -ErrorAction Stop
        return $target.StartTime.ToUniversalTime().Ticks -eq $targetStart.Ticks -and
            [string]::Equals([IO.Path]::GetFullPath($target.MainModule.FileName),
                [IO.Path]::GetFullPath([string]$lease.expectedProcessPath),
                [StringComparison]::OrdinalIgnoreCase) -and
            [ControlHoverWatchdog]::WindowOwnerPid([long]$lease.expectedWindowHandle) -eq
                [uint32]$lease.expectedPid
    } catch { return $false }
}
function Write-PrivateJson([string]$file, [object]$record) {
    $null = Assert-PrivateObservationDirectory -Directory $directory -MustExist
    $bytes = [Text.UTF8Encoding]::new($false).GetBytes(
        ($record | ConvertTo-Json -Compress -Depth 6) + [Environment]::NewLine)
    $stream = [IO.FileStream]::new((Join-Path $directory $file),
        [IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
    try { $stream.Write($bytes,0,$bytes.Length) } finally { $stream.Dispose() }
}

Write-PrivateJson 'control-hover-watchdog.ready' ([pscustomobject]@{
    schemaVersion=1; watchdogPid=$PID; readyUtc=[DateTime]::UtcNow.ToString('o')
})
$done = Join-Path $directory 'control-hover.done'
$armedFile = Join-Path $directory 'control-hover.armed'
$reason = 'deadline'
$completed = $false
$recoverySent = 0
$recoveryExpected = 0
$foregroundPid = 0
$targetMatched = $false
$armed = $false
try {
    while ([DateTime]::UtcNow -lt $deadline) {
        if (Test-Path -LiteralPath $done -PathType Leaf) {
            $reason = 'completed'
            $completed = $true
            break
        }
        if (-not (Owner-Alive)) {
            $reason = 'owner-exited'
            break
        }
        Start-Sleep -Milliseconds 50
    }
} finally {
    if (-not $completed -and -not $SelfTest) {
        $foregroundPid = [ControlHoverWatchdog]::ForegroundPid()
        $targetMatched = Exact-Target-Alive
        $armed = Test-Path -LiteralPath $armedFile -PathType Leaf
        if ($armed -and [ControlHoverWatchdog]::ControlDown()) {
            $recoveryExpected = 1
            $recoverySent = [ControlHoverWatchdog]::ReleaseControl()
        }
    }
    Write-PrivateJson 'control-hover-watchdog.json' ([pscustomobject]@{
        schemaVersion=1; simulated=[bool]$SelfTest; fired=(-not $completed)
        reason=$reason; deadlineUtc=$deadline.ToString('o')
        foregroundPid=$foregroundPid; recoverySent=$recoverySent
        recoveryExpected=$recoveryExpected; targetMatched=$targetMatched; armed=$armed
        completedUtc=[DateTime]::UtcNow.ToString('o')
    })
}
