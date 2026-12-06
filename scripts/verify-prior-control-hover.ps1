#Requires -Version 7.2
. (Join-Path $PSScriptRoot 'private-observation-path.ps1')

function Assert-PriorControlHoverEvidence {
    [CmdletBinding()]
    param([Parameter(Mandatory)][object]$ClickRequest,
        [Parameter(Mandatory)][object]$ClickBeforeState)

    $action = $ClickRequest.action
    if ($action.kind -cne 'click' -or $action.requireHover -ne $true -or
        @($action.modifiers) -cnotcontains 'Control' -or
        $null -eq $action.PSObject.Properties['priorHoverObservationPath']) {
        throw 'Click request does not identify a prior Control hover observation.'
    }
    $rawPath = [string]$action.priorHoverObservationPath
    if (-not [IO.Path]::IsPathFullyQualified($rawPath) -or
        [IO.Path]::GetFileName($rawPath) -cne 'observation.json') {
        throw 'Prior hover must name an absolute observation.json path.'
    }
    $manifestPath = [IO.Path]::GetFullPath($rawPath)
    $hoverDirectory = Assert-PrivateObservationDirectory -Directory ([IO.Path]::GetDirectoryName($manifestPath)) -MustExist
    if ([string]::Equals($hoverDirectory,
            [IO.Path]::GetFullPath([string]$ClickRequest.outputDirectory),
            [StringComparison]::OrdinalIgnoreCase)) {
        throw 'Prior hover must be a separate, already sealed observation.'
    }
    function Evidence-File([string]$name) {
        if ($name -cnotmatch '^[a-zA-Z0-9._-]+$') {
            throw 'Prior hover artifact name is invalid.'
        }
        $file = Join-Path $hoverDirectory $name
        if (-not (Test-Path -LiteralPath $file -PathType Leaf)) {
            throw 'Prior hover artifact is missing.'
        }
        $item = Get-Item -LiteralPath $file -Force
        if (($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) {
            throw 'Prior hover artifact is a reparse point.'
        }
        return $file
    }
    function Same-Json([object]$left, [object]$right) {
        return ($left | ConvertTo-Json -Compress -Depth 10) -ceq
            ($right | ConvertTo-Json -Compress -Depth 10)
    }
    function Utc-Date([object]$value) {
        if ($value -is [DateTime]) { return $value.ToUniversalTime() }
        return [DateTimeOffset]::Parse([string]$value).UtcDateTime
    }
    function Verify-Hash([string]$name, [string]$expectedHash) {
        if ($expectedHash -cnotmatch '^[a-f0-9]{64}$' -or
            (Get-FileHash -LiteralPath (Evidence-File $name) -Algorithm SHA256).Hash.ToLowerInvariant() -cne
                $expectedHash) {
            throw "Prior hover artifact hash differs: $name"
        }
    }
    function Verify-Part([object]$part, [string]$name) {
        if ($null -eq $part -or $part.path -cne $name) {
            throw "Prior hover artifact reference differs: $name"
        }
        Verify-Hash $name ([string]$part.sha256)
    }

    $null = Evidence-File 'observation.json'
    $manifest = Get-Content -Raw -Encoding UTF8 -LiteralPath $manifestPath | ConvertFrom-Json
    $inputPath = Evidence-File 'input.json'
    $input = Get-Content -Raw -Encoding UTF8 -LiteralPath $inputPath | ConvertFrom-Json
    $beforePath = Evidence-File 'before-state.json'
    $before = Get-Content -Raw -Encoding UTF8 -LiteralPath $beforePath | ConvertFrom-Json
    $clickWindow = [pscustomobject]@{
        hwnd=[long]$ClickRequest.expectedWindowHandle
        title=[string]$ClickRequest.expectedWindowTitle
        class=[string]$ClickRequest.expectedWindowClass
        rect=$ClickRequest.expectedWindowRect
    }
    if ($ClickBeforeState.pid -ne $ClickRequest.expectedPid -or
        $ClickBeforeState.hwnd -ne $ClickRequest.expectedWindowHandle -or
        $ClickBeforeState.fixtureId -cne $ClickRequest.fixtureId -or
        $ClickBeforeState.fixturePath -cne $ClickRequest.fixturePath -or
        -not (Same-Json $ClickBeforeState.beforeWindow $clickWindow)) {
        throw 'Click Before state differs from its exact requested window and fixture.'
    }
    if ($manifest.schemaVersion -ne 1 -or $manifest.assessment -cne 'unreviewed' -or
        $manifest.action.kind -cne 'controlHover' -or
        $manifest.product -cne $ClickRequest.product -or
        $manifest.channel -cne $ClickRequest.channel -or
        $manifest.version -cne $ClickRequest.version -or
        $manifest.mode -cne $ClickRequest.mode -or
        $manifest.fixtureId -cne $ClickRequest.fixtureId -or
        $manifest.fixturePath -cne $ClickRequest.fixturePath -or
        $manifest.publicFixtureConfirmed -ne $true -or
        -not (Same-Json $manifest.beforeWindow $clickWindow) -or
        $manifest.action.screenX -ne $action.screenX -or
        $manifest.action.screenY -ne $action.screenY -or
        $manifest.action.modifiers.Count -ne 1 -or
        $manifest.action.modifiers[0] -cne 'Control' -or
        $manifest.inputEventsSent -ne 3 -or $manifest.inputEventsExpected -ne 3 -or
        $manifest.viewport.width -ne $clickWindow.rect.width -or
        $manifest.viewport.height -ne $clickWindow.rect.height) {
        throw 'Prior hover manifest does not match this click window, fixture, or coordinate.'
    }
    if ($input.schemaVersion -ne 1 -or $input.actionOutcome -cne 'unreviewed' -or
        $input.kind -cne 'controlHover' -or $input.product -cne $ClickRequest.product -or
        $input.expectedPid -ne $ClickRequest.expectedPid -or
        $input.expectedWindowHandle -ne $ClickRequest.expectedWindowHandle -or
        -not [string]::Equals([string]$input.expectedProcessPath,
            [string]$ClickRequest.expectedProcessPath, [StringComparison]::OrdinalIgnoreCase) -or
        (Utc-Date $input.expectedProcessStartUtc) -ne
            (Utc-Date $ClickRequest.expectedProcessStartUtc) -or
        $input.fixtureId -cne $ClickRequest.fixtureId -or
        $input.fixturePath -cne $ClickRequest.fixturePath -or
        $input.inputEventsSent -ne 3 -or $input.inputEventsExpected -ne 3 -or
        $input.recoveryEventsSent -ne $input.recoveryEventsExpected -or
        $input.foregroundPidAfter -ne $ClickRequest.expectedPid -or
        $input.targetMatchedImmediatelyBefore -ne $true -or
        $input.exactTargetMaintained -ne $true -or
        $input.controlReleased -ne $true -or $input.watchdogFired -ne $false -or
        -not (Same-Json $input.action $manifest.action)) {
        throw 'Prior Control hover input did not finish on the exact target.'
    }
    if ($before.pid -ne $ClickRequest.expectedPid -or
        $before.hwnd -ne $ClickRequest.expectedWindowHandle -or
        $before.product -cne $ClickRequest.product -or
        $before.fixtureId -cne $ClickRequest.fixtureId -or
        $before.fixturePath -cne $ClickRequest.fixturePath -or
        -not (Same-Json $before.beforeWindow $clickWindow) -or
        -not (Same-Json $before.action $manifest.action) -or
        (Utc-Date $before.processStartUtc) -ne
            (Utc-Date $ClickRequest.expectedProcessStartUtc)) {
        throw 'Prior Control hover Before state differs from the click target.'
    }
    Verify-Hash 'before-state.json' ([string]$manifest.beforeStateSha256)
    Verify-Hash 'input.json' ([string]$manifest.inputLogSha256)
    foreach ($item in @(
        @($manifest.capture.before, 'before.png'),
        @($manifest.capture.after, 'after.png'),
        @($manifest.craftUi.before, 'before-craft-ui.json'),
        @($manifest.craftUi.after, 'after-craft-ui.json'),
        @($manifest.hoverCapture.image, 'hover.png'),
        @($manifest.hoverCapture.craftUi, 'hover-craft-ui.json')
    )) {
        Verify-Part $item[0] ([string]$item[1])
    }
    if (-not (Same-Json $input.hoverCapture $manifest.hoverCapture)) {
        throw 'Prior Control hover input and sealed capture references differ.'
    }
    $now = [DateTime]::UtcNow
    $completed = Utc-Date $input.completedAtUtc
    $recorded = Utc-Date $manifest.recordedAtUtc
    $clickBefore = Utc-Date $ClickBeforeState.capturedAtUtc
    if ($completed -gt $recorded -or $recorded -gt $clickBefore -or
        $clickBefore -gt $now.AddSeconds(5) -or
        $now - $completed -gt [TimeSpan]::FromMinutes(2) -or
        $now - $recorded -gt [TimeSpan]::FromMinutes(2)) {
        throw 'Prior Control hover is not the recent observation before this click.'
    }
    return [pscustomobject]@{
        path=$manifestPath
        sha256=(Get-FileHash -LiteralPath $manifestPath -Algorithm SHA256).Hash.ToLowerInvariant()
        completedAtUtc=$completed.ToString('o')
        recordedAtUtc=$recorded.ToString('o')
    }
}
