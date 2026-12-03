# DataGrip Basic Ignite·Trino 연결창 관찰 시도

2026-12-03. DataGrip 2026.3의 기존 **격리 시험 프로필** `research/captures/datagrip-main-tab-20261203/profile/idea.properties`와 Craft Anything CLI 0.6.1 `--clean-room --allow-run runtime-ui-read`를 사용했다. 별도 CLI 입력은 새 `datagrip64.exe`의 실행 경로·PID `162680`·시작 시각·`SunAwtFrame` HWND `66591482`·전경 소유를 확인했다. 사용자 프로필·기존 소스·계정·실서비스에는 접근하지 않았고 자격값 입력, Test Connection, 드라이버 다운로드, Apply·OK·저장도 없었다. 원시 PNG와 UI 트리는 Git에서 제외한 `research/captures/datagrip-basic-original-ui-20261203/ignite-trino/`에 둔다.

중앙 **New Data Source**를 클릭해 242×774 `All Data Sources` 팝업을 열었다. 첫 화면의 PNG SHA-256은 `948ec9b444d55806fde3e178fbc484cc76e3cb5868d33c1991b5e3bd1b75b32c`이다. 공급자 목록을 내리기 전 같은 PID의 `Evaluation Feedback` 대화창이 나타나 팝업이 닫혔다. 이 대화창은 읽기 전용으로만 촬영했고 설문 제출·로그인·라이선스 선택·설정 변경을 하지 않았다. 대화창 PNG SHA-256은 `454285f7d4c13c8069fd5bc430bbfe385c952f648046ef4c5dc59ad831995903`이다. 다음 입력 시점에는 대화창이 이미 없었으며 사라진 이유는 확인하지 못했다.

두 번째로 같은 중앙 버튼을 눌러 `All Data Sources`를 다시 열었다. PNG SHA-256은 `87f37be6b13e03c93e75f071fc5de602d480aa3aa1a547e23e50d56974ada2fa`이다. 정확한 팝업 HWND에 첫 `PageDown` 메시지를 게시한 기록은 있으나 다음 CLI 호출에서 팝업 HWND가 이미 없고 전경 소유가 DataGrip에서 다른 프로세스로 바뀌어 있었다. 따라서 첫 `PageDown`의 화면 결과와 `Other > Basic Support` 진입은 이번 세션에서 **확인하지 못했다**. 전경·창 확인이 실패한 뒤 추가 공급자 키 입력을 중단했다. 이전 [Basic 메뉴 관찰](datagrip-other-submenu-cli-observation-20261203.md)에 Apache Ignite·Trino 행이 보이는 것과 이번 연결창 진입 성공은 별개다.

| 공급자 | `entryPoint` | 나머지 여섯 관문 |
| --- | --- | --- |
| Apache Ignite (`DG-PROV-CONNECT-031`) | **blocked**: 공통 New Data Source 목록까지만 확인 | `enabledConditions`·`dialogOrPopup`·`inputAndCancel`·`errorOutcome`·`successOutcome`·`restartOrPersistence` 모두 미관찰 |
| Trino (`DG-PROV-CONNECT-050`) | **blocked**: 공통 New Data Source 목록까지만 확인 | 동일하게 모두 미관찰 |

원본 연결 설정창의 필드·드라이버·인증·URL, Cancel 결과는 이번에 관찰되지 않았다. 원본 시험 프로세스를 정상 종료하고 `datagrip64` 프로세스 0개를 확인했다. 공급자별 완전 계약 **0/51**, 원본·Rocketbrain 설치본 동일 조건 완료 **0/357**을 유지한다. 다음 시도는 팝업을 연 CLI 프로세스 안에서 메뉴 이동·하위 메뉴 촬영·대상 선택까지 연속 수행해 창과 전경을 각 단계에서 검증해야 한다.
