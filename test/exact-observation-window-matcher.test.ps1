#Requires -Version 7.2
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
. (Join-Path $PSScriptRoot '..\scripts\exact-observation-window-matcher.ps1')

$before = [pscustomobject]@{ Handle=42L; ClassName='SyntheticFrame';
    Title='Before.java'; X=10; Y=20; Width=1200; Height=900 }
$changed = [pscustomobject]@{ Handle=42L; ClassName='SyntheticFrame';
    Title='After.java'; X=15; Y=25; Width=1100; Height=850 }
if (-not (Test-ExactObservationWindow $before $before $false) -or
    (Test-ExactObservationWindow $before $changed $false) -or
    -not (Test-ExactObservationWindow $before $changed $true)) {
    throw 'Before state must be exact and After state may change.'
}
foreach ($invalid in @(
    [pscustomobject]@{ Handle=43L; ClassName='SyntheticFrame'; Title='After.java';
        X=15; Y=25; Width=1100; Height=850 },
    [pscustomobject]@{ Handle=42L; ClassName='OtherFrame'; Title='After.java';
        X=15; Y=25; Width=1100; Height=850 },
    [pscustomobject]@{ Handle=42L; ClassName='SyntheticFrame'; Title='';
        X=15; Y=25; Width=1100; Height=850 },
    [pscustomobject]@{ Handle=42L; ClassName='SyntheticFrame'; Title='After.java';
        X=15; Y=25; Width=0; Height=850 }
)) {
    if (Test-ExactObservationWindow $before $invalid $true) {
        throw 'After target must keep HWND, class, title, and sane bounds.'
    }
}
Write-Output 'Synthetic exact window matching passed without UI input.'
