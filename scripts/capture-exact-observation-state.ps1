#Requires -Version 7.2
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$RequestPath,
    [ValidateSet('Before','After')][string]$Phase = 'Before',
    [switch]$ValidateOnly,
    [switch]$CompileOnly
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
if ($ValidateOnly -and $CompileOnly) { throw 'Choose one validation mode.' }
$request = Get-Content -Raw -Encoding UTF8 -LiteralPath (Resolve-Path -LiteralPath $RequestPath).Path | ConvertFrom-Json
function Field([string]$name) {
    $value = $request.PSObject.Properties[$name]
    if ($null -eq $value -or $null -eq $value.Value) { throw "Missing field: $name" }
    return $value.Value
}
function Utc-Ticks($value) {
    if ($value -is [DateTime]) { return $value.ToUniversalTime().Ticks }
    return [DateTimeOffset]::Parse([string]$value).UtcDateTime.Ticks
}
if ((Field 'schemaVersion') -ne 1) { throw 'Unsupported capture request schema.' }
$product = [string](Field 'product')
$names = @{ idea='idea64.exe'; datagrip='datagrip64.exe'; rocketbrain='Rocketbrain.exe' }
if (-not $names.ContainsKey($product)) { throw 'Unknown product.' }
$channel = [string](Field 'channel')
if ($channel -cne $(if ($product -eq 'rocketbrain') { 'rocketbrainInstalled' } else { 'referenceInstalled' })) {
    throw 'Single-product capture channel is inconsistent.'
}
$version = [string](Field 'version')
$mode = [string](Field 'mode')
$fixtureId = [string](Field 'fixtureId')
$requirementId = [string](Field 'requirementId')
$gate = [string](Field 'gate')
$recordPath = [string](Field 'recordPath')
if ($mode -cnotin @('java','database') -or
    $fixtureId -cnotmatch '^[a-zA-Z0-9][a-zA-Z0-9._-]{2,99}$' -or
    $requirementId -cnotmatch '^[A-Z][A-Z0-9-]{3,79}$' -or
    $gate -cnotin @('entryPoint','enabledConditions','dialogOrPopup','inputAndCancel',
        'errorOutcome','successOutcome','restartOrPersistence') -or
    $recordPath -cnotmatch '^docs/[a-zA-Z0-9._/-]+\.md$' -or $recordPath.Contains('..')) {
    throw 'Mode, fixture, gate, or public review path is invalid.'
}
$expectedPath = [string](Field 'expectedProcessPath')
if (-not [IO.Path]::IsPathFullyQualified($expectedPath)) { throw 'Expected process path must be absolute.' }
$expectedPath = [IO.Path]::GetFullPath($expectedPath)
if ([IO.Path]::GetFileName($expectedPath) -cne $names[$product]) {
    throw 'Expected process name differs from the selected product.'
}
$pidExpected = [int](Field 'expectedPid')
$hwndExpected = [long](Field 'expectedWindowHandle')
$titleExpected = [string](Field 'expectedWindowTitle')
$classExpected = [string](Field 'expectedWindowClass')
$rawNotBefore = Field 'notBeforeUtc'
$notBefore = if ($rawNotBefore -is [DateTime]) { $rawNotBefore.ToUniversalTime() } else {
    [DateTimeOffset]::Parse([string]$rawNotBefore).UtcDateTime
}
$rawStart = Field 'expectedProcessStartUtc'
$expectedStart = if ($rawStart -is [DateTime]) { $rawStart.ToUniversalTime() } else {
    [DateTimeOffset]::Parse([string]$rawStart).UtcDateTime
}
$rect = Field 'expectedWindowRect'
$rx = [int]$rect.x; $ry = [int]$rect.y; $rw = [int]$rect.width; $rh = [int]$rect.height
$action = Field 'action'
$kind = [string]$action.kind
$requireHover = $kind -eq 'click' -and
    $null -ne $action.PSObject.Properties['requireHover'] -and $action.requireHover -eq $true
if ($kind -cnotin @('none','keyChord','move','click','controlHover','controlHoverClick') -or
    [string]::IsNullOrWhiteSpace([string]$action.intent) -or
    $pidExpected -le 0 -or $hwndExpected -le 0 -or
    [string]::IsNullOrWhiteSpace($titleExpected) -or
    [string]::IsNullOrWhiteSpace($classExpected) -or
    $rw -lt 100 -or $rh -lt 100 -or $rw -gt 10000 -or $rh -gt 10000 -or
    $notBefore -gt [DateTime]::UtcNow.AddSeconds(5) -or
    $notBefore -lt [DateTime]::UtcNow.AddMinutes(-10) -or
    $expectedStart -gt $notBefore.AddSeconds(5) -or
    $expectedStart -gt [DateTime]::UtcNow.AddSeconds(5)) {
    throw 'Expected window identity, action, or fresh start threshold is invalid.'
}
. (Join-Path $PSScriptRoot 'private-observation-path.ps1')
. (Join-Path $PSScriptRoot 'exact-observation-window-matcher.ps1')
$outputDirectory = Assert-PrivateObservationDirectory -Directory ([string](Field 'outputDirectory'))
$fixtureConfirmation = Field 'publicFixtureConfirmed'
if ($fixtureConfirmation -isnot [bool] -or -not $fixtureConfirmation) {
    throw 'Capture requires an explicitly confirmed public test fixture.'
}
$fixturePath = Assert-PrivateObservationDirectory -Directory ([string](Field 'fixturePath')) -MustExist
if (-not [string]::Equals([IO.Path]::GetFileName([IO.Path]::GetDirectoryName($fixturePath)),
        $fixtureId, [StringComparison]::OrdinalIgnoreCase)) {
    throw 'Fixture path must be inside its named private fixture directory.'
}
if ($ValidateOnly) {
    [pscustomobject]@{ valid=$true; product=$product; channel=$channel; phase=$Phase;
        requirementId=$requirementId; gate=$gate; capturePerformed=$false } | ConvertTo-Json -Compress
    return
}
if (-not $CompileOnly -and -not (Test-Path -LiteralPath $expectedPath -PathType Leaf)) {
    throw 'Expected executable is missing.'
}

Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public static class ExactObservationCapture {
    public delegate bool EnumProc(IntPtr hwnd, IntPtr state);
    [StructLayout(LayoutKind.Sequential)] public struct Rect { public int Left, Top, Right, Bottom; }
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
    [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr hwnd, IntPtr dc, uint flags);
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
}
'@
if ($CompileOnly) {
    [pscustomobject]@{ compiled=$true; product=$product; capturePerformed=$false } | ConvertTo-Json -Compress
    return
}

function Assert-ProcessIdentity {
    $process = Get-Process -Id $pidExpected -ErrorAction Stop
    if (-not [string]::Equals([IO.Path]::GetFullPath($process.MainModule.FileName), $expectedPath,
            [StringComparison]::OrdinalIgnoreCase) -or
        $process.StartTime.ToUniversalTime().Ticks -ne $expectedStart.Ticks) {
        throw 'Process path or start time changed; no capture.'
    }
}
function Assert-ForegroundOwner {
    $foreground = [ExactObservationCapture]::GetForegroundWindow()
    [uint32]$foregroundOwner = 0
    [void][ExactObservationCapture]::GetWindowThreadProcessId($foreground, [ref]$foregroundOwner)
    if ($foregroundOwner -ne $pidExpected) {
        throw 'Foreground window belongs to another process; no capture.'
    }
}
function Find-Window([object]$expectedWindow, [bool]$allowStateChange,
    [bool]$requireForeground = $true) {
    Assert-ProcessIdentity
    if ($requireForeground) { Assert-ForegroundOwner }
    $windows = @([ExactObservationCapture]::WindowsFor([uint32]$pidExpected))
    $matches = @($windows | Where-Object {
        Test-ExactObservationWindow $expectedWindow $_ $allowStateChange
    })
    [uint32]$owner = 0
    [void][ExactObservationCapture]::GetWindowThreadProcessId([IntPtr]$expectedWindow.Handle, [ref]$owner)
    if ($matches.Count -ne 1 -or $owner -ne $pidExpected -or
        -not [ExactObservationCapture]::IsWindow([IntPtr]$expectedWindow.Handle)) {
        throw 'Exact visible HWND/class/owner or required window state is absent; no capture.'
    }
    return $matches[0]
}
function Assert-Window([object]$expectedWindow) {
    return Find-Window $expectedWindow $false
}
function Take-Image([object]$expectedWindow, [string]$file) {
    $null = Assert-PrivateObservationDirectory -Directory $outputDirectory -MustExist
    $null = Assert-Window $expectedWindow
    $handle = [long]$expectedWindow.Handle
    [ExactObservationCapture+Rect]$bounds = New-Object ExactObservationCapture+Rect
    if (-not [ExactObservationCapture]::GetWindowRect([IntPtr]$handle, [ref]$bounds)) {
        throw 'Could not read exact capture bounds.'
    }
    $width = $bounds.Right - $bounds.Left
    $height = $bounds.Bottom - $bounds.Top
    if ($width -lt 50 -or $height -lt 50 -or $width -gt 10000 -or $height -gt 10000) {
        throw 'Capture bounds outside supported range.'
    }
    $bitmap = [System.Drawing.Bitmap]::new($width, $height)
    $graphics = [Drawing.Graphics]::FromImage($bitmap)
    try {
        $dc = $graphics.GetHdc()
        try {
            if (-not [ExactObservationCapture]::PrintWindow([IntPtr]$handle, $dc, 2)) {
                throw 'PrintWindow failed for the exact window.'
            }
        } finally { $graphics.ReleaseHdc($dc) }
        $null = Assert-Window $expectedWindow
        $bitmap.Save($file, [Drawing.Imaging.ImageFormat]::Png)
    } finally { $graphics.Dispose(); $bitmap.Dispose() }
    return [pscustomobject]@{ path=[IO.Path]::GetFileName($file);
        sha256=(Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant();
        width=$width; height=$height }
}
function Craft-Ui([string]$file) {
    $null = Assert-PrivateObservationDirectory -Directory $outputDirectory -MustExist
    $null = Find-Window $mainWindow $false $false
    $craft = 'C:\Program Files\Craft Anything\craft-anything-cli.exe'
    if (-not (Test-Path -LiteralPath $craft -PathType Leaf)) { throw 'Craft Anything CLI is unavailable.' }
    $json = & $craft --clean-room --allow-run runtime-ui-read --pid $pidExpected --window-id $hwndExpected --max-nodes 2000 --output-format json
    if ($LASTEXITCODE -ne 0) {
        # UI Automation can expose a Swing modal under its parent instead of as
        # a separately selectable window. Keep the exact HWND pixel check above,
        # then require the modal's title, class and bounds in the process tree.
        $json = & $craft --clean-room --allow-run runtime-ui-read --pid $pidExpected --max-nodes 2000 --output-format json
        if ($LASTEXITCODE -ne 0) { throw 'Craft UI read failed.' }
        $result = $json | ConvertFrom-Json
        $matched = @($result.result.nodes | Where-Object {
            $null -ne $_.PSObject.Properties['title'] -and
            $null -ne $_.PSObject.Properties['class'] -and
            $null -ne $_.PSObject.Properties['frame'] -and
            $_.title -ceq $mainWindow.Title -and $_.class -ceq $mainWindow.ClassName -and
            $_.frame.x -eq $mainWindow.X -and $_.frame.y -eq $mainWindow.Y -and
            $_.frame.w -eq $mainWindow.Width -and $_.frame.h -eq $mainWindow.Height
        })
        if ($matched.Count -ne 1) { throw 'Craft process tree does not contain the exact target window.' }
    }
    $null = Find-Window $mainWindow $false $false
    $json | Set-Content -LiteralPath $file -Encoding utf8NoBOM
    return [pscustomobject]@{ path=[IO.Path]::GetFileName($file);
        sha256=(Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant() }
}

$mainWindow = [pscustomobject]@{ Handle=$hwndExpected; Title=$titleExpected;
    ClassName=$classExpected; X=$rx; Y=$ry; Width=$rw; Height=$rh }
if ($Phase -eq 'Before') {
    $null = Assert-Window $mainWindow
    if (Test-Path -LiteralPath $outputDirectory) { throw 'Choose a fresh private output directory.' }
    $null = New-Item -ItemType Directory -Path $outputDirectory
    $image = Take-Image $mainWindow (Join-Path $outputDirectory 'before.png')
    $tree = Craft-Ui (Join-Path $outputDirectory 'before-craft-ui.json')
    $initial = [pscustomobject]@{ schemaVersion=1; pid=$pidExpected; hwnd=$hwndExpected;
        processStartUtc=$expectedStart.ToString('o')
        capturedAtUtc=[DateTime]::UtcNow.ToString('o')
        product=$product; channel=$channel; version=$version; mode=$mode;
        fixtureId=$fixtureId; fixturePath=$fixturePath
        requirementId=$requirementId; gate=$gate; recordPath=$recordPath;
        beforeWindow=[pscustomobject]@{ hwnd=$hwndExpected; title=$titleExpected;
            class=$classExpected; rect=[pscustomobject]@{ x=$rx; y=$ry; width=$rw; height=$rh } }
        viewport=[pscustomobject]@{ width=$rw; height=$rh }; action=$action;
        capture=[pscustomobject]@{ before=$image }; beforeCraftUi=$tree }
    $initial | ConvertTo-Json -Depth 10 | Set-Content -LiteralPath (Join-Path $outputDirectory 'before-state.json') -Encoding utf8NoBOM
    [pscustomobject]@{ phase='Before'; image=$image.sha256; craftUi=$tree.sha256;
        assessment='unreviewed' } | ConvertTo-Json -Compress
    return
}
if (-not (Test-Path -LiteralPath $outputDirectory -PathType Container)) {
    throw 'Before capture has not created the private output directory.'
}
$beforeFile = Join-Path $outputDirectory 'before-state.json'
if (-not (Test-Path -LiteralPath $beforeFile -PathType Leaf) -or
    (Test-Path -LiteralPath (Join-Path $outputDirectory 'observation.json'))) {
    throw 'Before state is missing or this observation is already sealed.'
}
$before = Get-Content -Raw -LiteralPath $beforeFile | ConvertFrom-Json
if ($before.pid -ne $pidExpected -or $before.hwnd -ne $hwndExpected -or
    (Utc-Ticks $before.processStartUtc) -ne $expectedStart.Ticks -or
    $before.product -cne $product -or $before.fixtureId -cne $fixtureId -or
    $before.fixturePath -cne $fixturePath -or
    $before.requirementId -cne $requirementId -or $before.gate -cne $gate -or
    $before.version -cne $version -or $before.mode -cne $mode -or
    $before.channel -cne $channel -or $before.recordPath -cne $recordPath -or
    $before.viewport.width -ne $rw -or $before.viewport.height -ne $rh -or
    ($before.action | ConvertTo-Json -Compress -Depth 8) -cne
        ($action | ConvertTo-Json -Compress -Depth 8)) {
    throw 'The after capture does not match the exact before target.'
}
$beforeImage = Join-Path $outputDirectory $before.capture.before.path
if ((Get-FileHash -LiteralPath $beforeImage -Algorithm SHA256).Hash.ToLowerInvariant() -cne $before.capture.before.sha256) {
    throw 'Before pixels changed after capture.'
}
$inputSent = 0; $inputExpected = 0
$hoverCapture = $null
if ($kind -ne 'none') {
    $inputFile = Join-Path $outputDirectory 'input.json'
    if (-not (Test-Path -LiteralPath $inputFile -PathType Leaf)) {
        throw 'Input log is missing; do not interpret the screen change as an action result.'
    }
    $input = Get-Content -Raw -LiteralPath $inputFile | ConvertFrom-Json
    if ($input.schemaVersion -ne 1 -or $input.product -cne $product -or
        -not [string]::Equals([string]$input.expectedProcessPath, $expectedPath,
            [StringComparison]::OrdinalIgnoreCase) -or
        (Utc-Ticks $input.expectedProcessStartUtc) -ne $expectedStart.Ticks -or
        $input.expectedPid -ne $pidExpected -or $input.expectedWindowHandle -ne $hwndExpected -or
        $input.fixtureId -cne $fixtureId -or $input.fixturePath -cne $fixturePath -or
        $input.kind -cne $kind -or $input.actionOutcome -cne 'unreviewed' -or
        $input.inputEventsSent -ne $input.inputEventsExpected -or
        $input.inputEventsExpected -lt 1 -or
        ($input.action | ConvertTo-Json -Compress -Depth 8) -cne
            ($action | ConvertTo-Json -Compress -Depth 8)) {
        throw 'Input log identity or dispatch is incomplete.'
    }
    $inputSent = [int]$input.inputEventsSent
    $inputExpected = [int]$input.inputEventsExpected
    if ($requireHover) {
        if ($null -eq $input.PSObject.Properties['priorHoverEvidence']) {
            throw 'Click input lacks its prior Control hover evidence link.'
        }
        $prior = $input.priorHoverEvidence
        if ($null -eq $prior -or
            $prior.path -cne [string]$action.priorHoverObservationPath -or
            $prior.sha256 -cnotmatch '^[a-f0-9]{64}$' -or
            -not (Test-Path -LiteralPath $prior.path -PathType Leaf) -or
            (Get-FileHash -LiteralPath $prior.path -Algorithm SHA256).Hash.ToLowerInvariant() -cne
                $prior.sha256) {
            throw 'Prior Control hover evidence changed after click dispatch.'
        }
    }
    if ($kind -in @('controlHover','controlHoverClick')) {
        $expectedControlEvents = if ($kind -eq 'controlHoverClick') { 5 } else { 3 }
        if ($input.watchdogFired -ne $false -or $input.exactTargetMaintained -ne $true -or
            $input.controlReleased -ne $true -or $input.leftReleased -ne $true -or
            $inputSent -ne $expectedControlEvents -or
            $input.inputEventsExpected -ne $expectedControlEvents -or
            $input.recoveryEventsSent -ne $input.recoveryEventsExpected -or
            $input.foregroundPidAfter -ne $pidExpected -or
            $kind -eq 'controlHoverClick' -and
                ($input.controlHeldThroughClick -ne $true -or
                 $input.clickTargetMatchedImmediatelyBefore -ne $true) -or
            $null -eq $input.hoverCapture.image -or
            $kind -eq 'controlHover' -and $null -eq $input.hoverCapture.craftUi -or
            $input.hoverCapture.image.width -ne $rw -or
            $input.hoverCapture.image.height -ne $rh) {
            throw 'Control hover evidence is incomplete or the watchdog fired.'
        }
        $hoverParts = @($input.hoverCapture.image)
        if ($null -ne $input.hoverCapture.craftUi) {
            $hoverParts += $input.hoverCapture.craftUi
        }
        foreach ($part in $hoverParts) {
            if ($part.path -cnotmatch '^(hover\.png|hover-craft-ui\.json)$' -or
                $part.sha256 -cnotmatch '^[a-f0-9]{64}$') {
                throw 'Control hover evidence path or hash is invalid.'
            }
            $file = Join-Path $outputDirectory $part.path
            if (-not (Test-Path -LiteralPath $file -PathType Leaf) -or
                ((Get-Item -LiteralPath $file -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) -or
                (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant() -cne $part.sha256) {
                throw 'Control hover evidence changed or disappeared.'
            }
        }
        $hoverCapture = $input.hoverCapture
    }
}
$mainWindow = Find-Window $mainWindow $true
$image = Take-Image $mainWindow (Join-Path $outputDirectory 'after.png')
$tree = Craft-Ui (Join-Path $outputDirectory 'after-craft-ui.json')
$dialogImage = $null
if ($null -ne $request.PSObject.Properties['expectedDialog']) {
    $dialog = $request.expectedDialog
    $windows = @([ExactObservationCapture]::WindowsFor([uint32]$pidExpected))
    $matches = @($windows | Where-Object {
        $_.Handle -ne $hwndExpected -and $_.Title -ceq [string]$dialog.title -and
        $_.ClassName -ceq [string]$dialog.class
    })
    if ($matches.Count -ne 1) { throw 'Exact expected dialog is absent or ambiguous.' }
    $dialogImage = Take-Image $matches[0] (Join-Path $outputDirectory 'dialog.png')
}
$sealed = [pscustomobject]@{
    schemaVersion=1; assessment='unreviewed'; pairedSameConditionsAccepted=$false
    product=$product; channel=$channel; version=$version; mode=$mode
    fixtureId=$fixtureId; fixturePath=$fixturePath; publicFixtureConfirmed=$true
    requirementId=$requirementId; gate=$gate; recordPath=$recordPath
    recordedAtUtc=[DateTime]::UtcNow.ToString('o')
    beforeCapturedAtUtc=$before.capturedAtUtc
    beforeWindow=$before.beforeWindow
    viewport=[pscustomobject]@{ width=$rw; height=$rh }; action=$action
    afterWindow=[pscustomobject]@{ hwnd=$mainWindow.Handle; title=$mainWindow.Title;
        class=$mainWindow.ClassName; rect=[pscustomobject]@{ x=$mainWindow.X;
            y=$mainWindow.Y; width=$mainWindow.Width; height=$mainWindow.Height } }
    inputEventsSent=$inputSent; inputEventsExpected=$inputExpected
    capture=[pscustomobject]@{ before=$before.capture.before; after=$image; dialog=$dialogImage }
    craftUi=[pscustomobject]@{ before=$before.beforeCraftUi; after=$tree }
    hoverCapture=$hoverCapture
    priorHoverEvidence=$(if ($requireHover) { $input.priorHoverEvidence } else { $null })
    beforeStateSha256=(Get-FileHash -LiteralPath $beforeFile -Algorithm SHA256).Hash.ToLowerInvariant()
    inputLogSha256=$(if ($kind -ne 'none') {
        (Get-FileHash -LiteralPath $inputFile -Algorithm SHA256).Hash.ToLowerInvariant()
    } else { $null })
}
$sealed | ConvertTo-Json -Depth 12 | Set-Content -LiteralPath (Join-Path $outputDirectory 'observation.json') -Encoding utf8NoBOM
[pscustomobject]@{ phase='After'; image=$image.sha256; craftUi=$tree.sha256;
    dialog=$(if ($null -ne $dialogImage) { $dialogImage.sha256 } else { $null });
    assessment='unreviewed'; inputEventsSent=$inputSent } |
    ConvertTo-Json -Compress
