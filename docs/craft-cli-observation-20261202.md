# Craft Anything CLI의 원본 화면 관찰 범위

2026-12-02 Windows에서 설치 상태와 CLI 명령을 다시 확인했다. 이 문서는 원본 프로그램을 조작한 결과가 아니라, 현재 세션에서 전수 UI 관찰이 가능한지 판단한 기록이다.

## 확인한 사실

| 항목 | 확인 결과 |
| --- | --- |
| CLI | `C:\Program Files\Craft Anything\craft-anything-cli.exe --version` → `craft-anything-cli 0.6.1` |
| 원본 설치 폴더 | `C:\Program Files\JetBrains\IntelliJ IDEA 2026.3`, `C:\Program Files\JetBrains\DataGrip 2026.3` |
| 현재 원본 프로세스 | `idea64`, `datagrip64` 실행 프로세스 없음 |
| 세션 단서 | `LockApp` 실행 중. `query user`는 console 세션을 Active로 표시하므로, 이것만으로 원본 창을 조작할 수 있다고 판단하지 않는다. |
| 클린룸 기능 | `--clean-room capabilities`에서 `native_window_capture`, `runtime_ui_read`, `runtime_ui_walkthrough_record`가 사용 가능으로 표시됨 |

`native-window-capture --help`에 따르면 이 명령은 **새 프로그램을 실행하고** 주 창 PNG와 선택적 UI 트리를 저장한 후 종료한다. `runtime-ui-read --help`는 **실행 중인 PID**의 Windows UI Automation 트리를 읽는다. 이 명령의 스크린샷 옵션은 macOS에만 설명되어 있다. `runtime-ui-walkthrough-record --help`는 실행 중인 PID의 접근성 요소를 이름 또는 식별자로 찾아 조작하며 전후 트리를 기록한다.

현재 IntelliJ·DataGrip 실행 PID가 없고, 잠금 화면 상태에서 새로 실행한 원본 창의 전경 입력을 보장할 수 없다. 따라서 이번 점검에서는 두 프로그램을 시작하거나 입력을 보내지 않았다. **새 원본 화면·팝업·흐름 관찰 0건**이다. 이전에 따로 확인한 첫 실행 및 Home 화면 증거는 [기존 관찰 기록](reference-product-requirements-20261201.md)에 남아 있으며, 원본 내부 대화창 관찰 실패 범위는 [대화창 시험 기록](craft-dialog-observation-method-20261201.md)에 적혀 있다.

`--clean-room --project <기존 IntelliJ 관찰 프로젝트> core-evidence-show --detail summary`로 저장 증거를 다시 확인했다. 기록은 IntelliJ Home 주 창 캡처 한 건(635×504)이며, 메뉴·설정·팝업의 입력 기록은 없다. 이 캡처를 전체 UI 관찰로 계산하지 않는다.

2026-12-03에 `--clean-room core-targets-list`를 다시 실행한 결과 `active: null`, `targets:` 비어 있음으로 확인했다. 같은 시점에 IntelliJ·DataGrip·Rocketbrain 프로세스는 없고 `LockApp`만 실행 중이다. 이번 회차의 원본·설치본 새 화면 입력 관찰은 여전히 0건이다.

이후 Desktop 0.34.0 수정 후보를 격리 실행한 상태에서 같은 CLI의 `--clean-room --allow-run runtime-ui-read`가 Rocketbrain 창의 접근성 요소 14개를 읽었다. 읽힌 요소는 창·캡션 버튼·컨테이너 수준이었고 내부 기능 버튼은 드러나지 않았다. 잠금 상태의 읽기 결과이며 원본 제품이나 설치본의 기능 입력·팝업·위치 대조로 계산하지 않는다. [패키지 검사](desktop-0340-package-verification-20261203.md)

네 번째 격리 후보에서도 새 사용자 데이터로 실행한 뒤 같은 CLI 명령이 창 수준 요소 14개를 읽었다. 앱 시작 오류는 없었지만 내부 기능 버튼은 접근성 트리에 나타나지 않았으므로 직접 입력 검증 건수는 0개다.

## 전수 관찰에 필요한 다음 증거

사용자가 세션을 사용할 수 있는 상태에서 독립 시험 프로필로 원본을 열고, 각 기능에 대해 진입 위치 → 입력 → 팝업 → 확인/취소 결과 → 상태 변화의 다섯 단계를 기록해야 한다. Craft의 접근성 트리에 JetBrains 내부 컨트롤이 노출되지 않는 기능은 주 창 캡처만으로 완료로 판정할 수 없다. 이 제한은 공식 설명서 기반 요구사항과 실제 원본 UI 재생 결과를 원장에서 구분해야 하는 이유다.
