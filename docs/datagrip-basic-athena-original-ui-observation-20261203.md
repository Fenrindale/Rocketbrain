# DataGrip Basic Athena 원본 화면의 관찰 경계

2026-12-03, Craft Anything CLI 0.6.1 `--clean-room --allow-run native-window-capture`와 대상 PID·시작 시각·설치 실행 파일 경로·창 HWND 소유를 확인한 PowerShell CLI 입력·촬영을 사용했다. 입력·촬영 보조는 `scripts/input-exact-datagrip-window.ps1`와 `scripts/read-exact-datagrip-window.ps1`이다. 원본 프로그램 코드·바이너리·내부 자산, 사용자 DB·계정·자격값은 읽지 않았다. 새 소스는 저장하지 않았고 Test Connection·Download·Apply·OK를 누르지 않았다. 원시 PNG는 Git에서 제외된 `research/captures/datagrip-basic-original-ui-20261203/athena/`에만 둔다.

## 실행 조건과 확인 화면

처음 준비한 새 분리 프로필의 Home 아래에는 **Manage Licenses** 모달이 열렸다. 동일 실행 파일의 새 PID와 `SunAwtDialog` HWND를 확인한 뒤 읽기 전용으로 촬영했다. 창에는 Free Non-commercial use, Paid license, Start trial, Subscription, Log In to JetBrains Account, Quit DataGrip이 보였다. 계정 로그인·무료 사용·시험판을 선택하지 않았다. 모달 PNG SHA-256은 `63eef70fc7649eec1556c3a2f16be080e546b9cfd2f7cec07162c60037df7471`이다. 이 새 프로필에서는 공급자 선택을 진행하지 않았다.

이후 기존에 원본 DataGrip 시험에 사용한 **분리된 `default` 프로필**을 재사용했다. 그 프로필에는 기존 시험 소스가 있었지만 이를 열거나 수정하지 않았다. Craft가 시작한 정확한 `datagrip64.exe` PID `227664`의 `SunAwtFrame` 주 창에서 중앙 **New Data Source**를 선택해 242×774 `All Data Sources` 팝업을 열었다. 초기 팝업 PNG SHA-256은 `87f37be6b13e03c93e75f071fc5de602d480aa3aa1a547e23e50d56974ada2fa`다.

같은 팝업에 `PageDown` 두 번과 `End`를 보낸 뒤 `Other`가 강조된 화면을 촬영했다(SHA-256 `0ea51dd1776133df32fe72f31c56df3f822b557748499e4f90394d07d4e92874`). `Right` 뒤 같은 PID의 별도 174×589 `Basic Support` 하위 창을 촬영했다. 첫 행 **Amazon Athena**가 강조됐고, 두 번째 **Apache Ignite**, 아래쪽 **Trino**도 보였다(SHA-256 `08ac20bb8e8d9d9c8ae622190837471e5420059fa2a2ba75b93db73e04c22f56`). 이 세 화면의 해시는 [앞선 메뉴 관찰](datagrip-other-submenu-cli-observation-20261203.md)과 일치한다. 선택 행을 확인한 뒤 Athena에 `Enter` 메시지를 게시했지만, 그 뒤 **Data Sources and Drivers** 연결창을 촬영하지 못했다. 키 게시나 메뉴가 닫힌 사실을 연결창 진입 성공으로 계산하지 않는다.

마지막 재시도에서는 다른 프로그램이 전경일 때 검증된 DataGrip 창 활성화가 거부됐다. 대상이 전경으로 전환되지 않아 추가 키 입력을 중단했다. 모든 Craft 실행이 끝난 뒤 `datagrip64` 시험 프로세스가 0개임을 확인했다.

## 일곱 관문 판정

| 관문 | 이번 원본 설치본 판정 | 남은 확인 |
| --- | --- | --- |
| `entryPoint` | **blocked**: 중앙 New Data Source → All Data Sources → Other → Basic Support → Athena 강조까지 확인 | Athena 연결창 전환과 File·Explorer·Drivers의 다른 진입 경로 |
| `enabledConditions` | 미관찰 | 실제 Driver 가용성·비활성 컨트롤·필수 조건 |
| `dialogOrPopup` | **blocked**: 선택 메뉴는 확인했지만 연결창은 확보하지 못함 | General과 다른 탭, Driver·Connection type·Authentication·URL, 기본값과 조건부 창 |
| `inputAndCancel` | 미관찰 | URL·비밀값 없는 초안, 실제 Cancel과 재열기·Escape 결과 |
| `errorOutcome` | 미관찰 | 연결 시도 없이 표시되는 로컬 오류가 있는지; 실서버 오류는 별도 일회용 fixture 필요 |
| `successOutcome` | 미관찰 | 허가된 일회용 DB fixture와 성공 결과 |
| `restartOrPersistence` | 미관찰 | 저장하지 않은 초안과 저장된 연결의 서로 다른 보존 결과 |

[관찰 오버레이](requirements-observations-20261202.json)에는 실제로 시도한 Athena `entryPoint`·`dialogOrPopup` 두 칸만 `referenceInstalled=blocked`로 기록했다. Ignite·Trino는 이번에 **연결창을 선택·관찰하지 않았다**. Basic 메뉴에 이름이 보인 근거는 공급자별 연결 계약과 구분한다. 원본과 Rocketbrain 설치본의 동일 조건 완료는 **0/357**이며 완전히 지정된 공급자 계약도 **0/51**이다. 연결된 일회용 테이블이 없었으므로 중앙 data editor의 더블클릭·`F4` 배치도 이번에는 관찰하지 않았다.
