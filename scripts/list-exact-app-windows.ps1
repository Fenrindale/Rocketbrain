#Requires -Version 7.2
[CmdletBinding()]
param(
    [Parameter(Mandatory)][ValidateSet('idea','datagrip','rocketbrain')][string]$Product,
    [Parameter(Mandatory)][string]$ExpectedProcessPath
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$names = @{ idea='idea64.exe'; datagrip='datagrip64.exe'; rocketbrain='Rocketbrain.exe' }
if (-not [IO.Path]::IsPathFullyQualified($ExpectedProcessPath)) {
    throw 'Expected process path must be absolute.'
}
$path = [IO.Path]::GetFullPath($ExpectedProcessPath)
if ([IO.Path]::GetFileName($path) -cne $names[$Product]) {
    throw 'Expected process name differs from product.'
}
if (-not (Test-Path -LiteralPath $path -PathType Leaf)) {
    throw 'Expected executable is missing.'
}

Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public static class ExactObservationWindowList {
    public delegate bool EnumProc(IntPtr hwnd, IntPtr state);
    [StructLayout(LayoutKind.Sequential)] public struct Rect { public int Left, Top, Right, Bottom; }
    public sealed class Window {
        public long Handle; public uint Pid; public string Title, ClassName;
        public int X, Y, Width, Height; public bool Foreground;
    }
    [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc callback, IntPtr state);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr hwnd, StringBuilder text, int length);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr hwnd, StringBuilder text, int length);
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hwnd, out Rect rect);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    public static List<Window> Read() {
        var windows = new List<Window>();
        var foreground = GetForegroundWindow();
        EnumWindows((hwnd, state) => {
            if (!IsWindowVisible(hwnd)) return true;
            uint pid; GetWindowThreadProcessId(hwnd, out pid);
            Rect rect; if (!GetWindowRect(hwnd, out rect)) return true;
            var title = new StringBuilder(512); var name = new StringBuilder(128);
            GetWindowText(hwnd, title, title.Capacity); GetClassName(hwnd, name, name.Capacity);
            windows.Add(new Window {
                Handle=hwnd.ToInt64(), Pid=pid, Title=title.ToString(), ClassName=name.ToString(),
                X=rect.Left, Y=rect.Top, Width=rect.Right-rect.Left, Height=rect.Bottom-rect.Top,
                Foreground=(hwnd==foreground)
            });
            return true;
        }, IntPtr.Zero);
        return windows;
    }
}
'@

$seen = @([ExactObservationWindowList]::Read())
$records = @()
foreach ($process in @(Get-Process -Name ([IO.Path]::GetFileNameWithoutExtension($path)) -ErrorAction SilentlyContinue)) {
    try {
        $actualPath = [IO.Path]::GetFullPath($process.MainModule.FileName)
        if (-not [string]::Equals($actualPath, $path, [StringComparison]::OrdinalIgnoreCase)) { continue }
        foreach ($window in @($seen | Where-Object { $_.Pid -eq $process.Id -and
                -not [string]::IsNullOrWhiteSpace($_.Title) -and $_.Width -ge 100 -and $_.Height -ge 100 })) {
            $records += [pscustomobject]@{
                product=$Product; expectedProcessPath=$actualPath; expectedPid=$process.Id
                expectedWindowHandle=$window.Handle; expectedWindowTitle=$window.Title
                expectedWindowClass=$window.ClassName
                expectedWindowRect=[pscustomobject]@{
                    x=$window.X; y=$window.Y; width=$window.Width; height=$window.Height
                }
                notBeforeUtc=$process.StartTime.ToUniversalTime().ToString('o')
                expectedProcessStartUtc=$process.StartTime.ToUniversalTime().ToString('o')
                observedAtUtc=[DateTime]::UtcNow.ToString('o')
                foreground=$window.Foreground
            }
        }
    } catch [System.ComponentModel.Win32Exception] {
        continue
    }
}
ConvertTo-Json -InputObject @($records) -Depth 6
