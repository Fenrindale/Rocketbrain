# IntelliJ Project `Space` 관찰 입력 준비

`P0-SCREEN-001`의 Project 파일 미리보기는 원본에서 파일 행을 선택해 `Space`를 누른 결과를 Rocketbrain 설치본과 같은 합성 프로젝트로 대조해야 한다. 이 문서는 입력 도구만 준비한 기록이다. 원본 화면과 설치본의 같은 입력은 아직 수행하지 않았다.

`scripts/idea-view-census-window.ps1 -Action ProjectSpace`는 IDEA 2026.3의 정확한 `idea64.exe`, 이번 관찰 이후 시작한 PID, `SunAwtFrame` 클래스, 빈 문자열이 아닌 정확한 창 제목, 명시적인 HWND, Project 파일 행의 클라이언트 좌표를 요구한다. Craft Anything CLI의 전·후 UI 읽기와 단계별 PNG를 Git에서 제외되는 증거 폴더에 보관한다. 행 위치가 창 밖이거나 다른 창이 그 좌표를 덮으면 입력을 거부한다. 행을 한 번 클릭한 뒤에도 같은 IDEA 프레임이 전경인지 다시 확인하고 `Space`를 보낸다.

Windows 잠금 해제 연락을 받은 다음, [격리 프로필 준비 절차](idea-view-settings-seven-gate-20261203.md)의 합성 프로젝트와 새 IDEA 프로세스를 사용한다. 먼저 Craft Anything CLI `--clean-room --allow-run runtime-ui-read --pid <PID> --max-nodes 500`와 `Snapshot` 단계에서 창 속성·파일 행 위치를 확인한다. 각 단계는 새 증거 폴더를 써야 한다.

```powershell
$evidenceRoot = Join-Path (Get-Location) 'research\captures\idea-project-space-077\evidence'
& .\scripts\idea-view-census-window.ps1 `
  -TargetPid $ideaProcessId -NotBeforeUtc $startedAfterUtc `
  -Action ProjectSpace -ExpectedClass 'SunAwtFrame' `
  -ExpectedTitle '<방금 확인한 정확한 창 제목>' -WindowHandle <방금 확인한 HWND> `
  -ClientX <Project 파일 행의 클라이언트 X> -ClientY <Project 파일 행의 클라이언트 Y> `
  -EvidenceRoot $evidenceRoot -EvidenceDirectory (Join-Path $evidenceRoot '02-space')
```

입력 성공은 미리보기 동작 성공이나 화면 동등성을 뜻하지 않는다. 입력 뒤 팝업의 위치·크기·내용·포커스, Esc·바깥 클릭·Open in Editor, 재시작 결과를 원본과 Desktop 0.72.0 격리 설치에서 각각 기록한다. 파일이나 계정의 원문을 공개 원장에 복사하지 않는다.
