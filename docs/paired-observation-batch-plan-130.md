# P0 화면 동일 입력 관찰 대기열

2026-12-06. Craft Anything CLI **0.6.1**의 `runtime-ui-read --help`를 다시 확인했다. Windows에서는 실행 중인 PID/HWND의 UI Automation 트리를 읽지만, 이 명령의 스크린샷 옵션은 macOS용이다. 기존 원본 Swing 창의 내부 버튼이 UIA 트리에 노출되지 않은 관찰이 있으므로, Windows 화면 픽셀은 [정확한 창 입력·캡처 절차](clean-room-cli-paired-observation.md)의 HWND PNG와 함께 기록해야 한다. 이번 작업은 CLI 도움말과 공개 원장만 읽었고 앱에 입력하거나 원본 코드·바이너리·리소스를 읽지 않았다.

`node scripts/plan-paired-screen-gates.js --summary`는 현재 정식 P0 화면 **46개·관문 322개**, 원본·Rocketbrain 설치본과 동일 조건으로 수락된 관문 **0개**를 반환한다. 원장 샤드의 크기·SHA-256·일곱 관문 키를 확인해 오래된 조각이나 빠진 관문을 거부한다. 반환 상태는 [관찰 오버레이](requirements-observations-20261202.json)에서 읽으며, 소스 시험과 과거 단독 화면 사진을 수락으로 계산하지 않는다.

```powershell
node scripts/plan-paired-screen-gates.js --screen P0-SCREEN-046 --format md
node scripts/plan-paired-screen-gates.js --product datagrip --all > .\research\captures\paired\datagrip-screen-queue.json
```

첫 명령은 Java Ctrl+클릭·Ctrl+B 화면의 진입, 활성 조건, 팝업, 입력·취소, 오류, 성공, 재시작 관문을 보여 준다. `--product idea|datagrip`, `--screen`, `--gate`, `--limit`, `--all`, `--summary`, `--format json|md`로 범위를 좁힌다. 기본 출력은 첫 20개 관문과 전체 선택 범위의 집계를 함께 보여 준다. `--all`은 선택 범위의 모든 관문을 내보낸다. 출력은 계획일 뿐 요청 JSON, 사용자 화면, 실제 입력·수락 기록이 아니다.

잠금 해제 완료 후에는 각 행의 조건을 공개 시험 자료에 맞춘다. [창 목록](../scripts/list-exact-app-windows.ps1)의 실행 파일·PID·시작 시각·HWND·전경을 확인하고, 각 원본/후보의 단일 동작 요청을 작성해 [입력과 캡처 절차](clean-room-cli-paired-observation.md)로 기록한다. [쌍 결합기](../scripts/pair-installed-observations.mjs)는 두 결과를 `unreviewed`로 묶는다. 실제 위치·팝업·취소·오류·결과를 검토한 뒤에만 관찰 오버레이에 상태를 반영한다. 공급자 357관문, 선정 키맵 400쌍, 별도 팝업 14관문, Data Editor 후보 238관문은 이 P0 화면 대기열과 별개의 원장이다.
