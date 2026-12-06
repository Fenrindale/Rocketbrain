# Java 선언 이동: 다음 설치본 동일 입력 검사

2026-12-06. 이 문서는 입력 전 준비 기록이다. 잠금 해제 완료 통지를 받기 전까지 IntelliJ IDEA·Rocketbrain 창에 보낸 새 입력은 **0건**이다.

| 대상 | 실행 파일 | 판정 범위 |
| --- | --- | --- |
| 원본 IntelliJ IDEA 2026.3 | `C:\Program Files\JetBrains\IntelliJ IDEA 2026.3\bin\idea64.exe` | Ctrl 호버 링크·미리보기·선언·뒤로 가기 기준 |
| Windows 등록 Rocketbrain 0.59.0 | `D:\Rocketbrain-CodeOSS\qa-install-0590-candidate\Rocketbrain.exe` | 사용자가 보고한 기존 실패의 별도 재현 |
| 0.146 격리 설치 후보 | `D:\Rocketbrain-CodeOSS\qa-install-01460-source-final\Rocketbrain.exe` | 최신 후보의 원본 대비 동일 입력 판정과 제한된 단계 진단 |

공개 Maven 표본 `test/fixtures/java/maven`을 Git에 제외된 `research/captures/paired/java-navigation-01450/idea-project`와 `rocketbrain-project`에 복사했다. 각각 6파일이고 상대 경로·SHA-256이 전부 같다. 두 `App.java`의 SHA-256은 `CD4EFA6EBCBF87D0307D8ABD36ECFB877549068A89E1073F7F73DAFF3843794B`다. 등록 0.59.0의 실패 재현은 격리 후보와 프로필을 섞지 않고 별도 실행·기록으로 취급한다.

잠금 해제 통지 뒤 [정확한 창·입력·캡처 절차](clean-room-cli-paired-observation.md)로 각 실행 파일·PID·프로필·HWND·창 위치·Java 엔진 상태를 먼저 고정한다. 원본과 0.146 후보에서 같은 `App.java`의 `greet` 호출을 Ctrl 호버 700ms, Ctrl+클릭, Ctrl+B, Ctrl+Alt+Left 순서로 각각 독립 요청에서 실행한다. 원본 좌표를 후보에서도 누른 결과와 후보의 실제 기호 좌표를 누른 진단 결과를 구분한다. 0.146 후보에서는 `Help: Show Java Navigation Diagnostics`의 단계 기록도 같은 세션에 귀속한다. Craft Anything은 `--clean-room runtime-ui-read`를 CLI에서 사용하고, 편집기 내부는 정확한 창 PNG·탭·캐럿으로 직접 판정한다. 비교 파일은 공개 표본만 찍고 사용자·기업 프로젝트와 자격 값은 촬영하지 않는다.

입력 API 성공이나 JDT 정의 응답만으로 `P0-SCREEN-046`을 수락하지 않는다. 링크·팝업 위치, 선언 파일·행, 뒤로 가기, 실패 메시지, 취소/재시작을 원본과 후보에 같은 조건으로 확인한 뒤 [관찰 원장](requirements-observations-20261202.json)에 기록한다. 현재 수락은 **0/7**이다.
