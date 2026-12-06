# Java Ctrl+클릭: 등록본과 0.144 격리본의 확인된 차이

2026-12-06. Windows 잠금 해제 완료 통지 전의 **읽기 전용** 조사다. 원본 IntelliJ IDEA나 Rocketbrain에 마우스·키보드 입력을 보내지 않았다. 사용자가 겪은 모든 Ctrl+클릭 실패의 원인은 아직 확인되지 않았다.

| 대상 | 현재 확인한 상태 |
| --- | --- |
| Windows 등록 Rocketbrain | Desktop **0.59.0**, `D:\Rocketbrain-CodeOSS\qa-install-0590-candidate\`, 내장 확장 **0.210.0**. 설치된 Workbench SHA-256 `b95bacd1de9380ae8ee8af9d290075d289ad3c8ec9796f908fff4e74aec76b0b`. |
| 0.144 격리 설치 후보 | `D:\Rocketbrain-CodeOSS\qa-install-01440-source-final\`, 내장 확장 **0.294.0**. 설치된 Workbench SHA-256 `bf3a542d5ed59119e4e894857e03f2b63d78802f2dec004015a627f8f91cf9c8`. 등록 앱은 이 후보로 교체되지 않았다. |
| Java 전용 클릭 제스처 | 등록 0.59 Workbench에는 `editor.multiCursorModifier` 설정과 무관하게 Java Ctrl+클릭을 유지하는 [패치](../desktop/patch-workbench.cjs)가 없다. 0.144 설치 바이너리에는 `ClickLinkGesture`의 Java 조건과 모델·언어 변경 갱신 코드가 있다. [고정 제스처 시험](../test/desktop-java-definition-gesture.test.js)은 소스 분기만 확인한다. |
| 사용자 프로필 | 전역 `editor.multiCursorModifier` 재정의는 없고 Java 사용 및 JDK·언어 서버 경로 설정은 존재한다. **실패한 작업공간의 유효 설정**은 확인되지 않았다. 조사 당시 실행 중인 `Rocketbrain.exe`가 없었다. 12월 2일 기본 Rocketbrain 프로필의 최근 Java 로그는 각 창에서 `stopped` 한 줄만 기록한다. 같은 시각의 확장 호스트 로그는 0.33 격리 실행 경로도 가리키므로, 이 로그를 등록 0.59의 클릭 기록으로 귀속할 수 없다. 사용자가 그 세션에서 Java 파일을 클릭했는지도 알 수 없다. |

Code OSS의 Windows 기본 제스처는 유효한 `editor.multiCursorModifier`가 `ctrlCmd`이면 정의 이동을 **Alt+클릭**으로 바꾼다. 등록 0.59에서 실패한 작업공간에 해당 설정이 적용됐다면 Ctrl+클릭이 반응하지 않을 수 있다. 전역 설정에 재정의가 없다는 사실만으로 이 조건을 배제하거나 실패 원인으로 확정할 수는 없다. 0.144에 패치가 들어 있다는 사실도 **실제 설치본 입력 성공**의 증거가 아니다.

현재 0.144 소스의 경로는 `ClickLinkGesture` → Code OSS의 `GotoDefinitionAtPositionEditorContribution` 제공자 관문 → [`registerJavaDefinitionStartup`](../src/java/startup.js) → JDT 정의 공급자 → 편집기 열기다. 제공자 관문 앞에서 클릭이 종료되면 Java 로그의 정의 단계도 남지 않을 수 있다. [이전 소스 진단](java-ctrl-click-source-diagnosis-136.md)은 각 관문의 검사 값을 정리했다.

잠금 해제 통지를 받은 뒤 **실패를 겪은 정확한 창**에서 실행 파일·PID·프로필·프로젝트·활성 Java 언어·유효 modifier·작업공간 신뢰·정의 공급자 결과를 먼저 고정한다. 등록 0.59에서 같은 메서드의 Ctrl 호버, Ctrl+클릭, Ctrl+B와 이동 결과를 기록한다. 그다음 공개 Maven 표본과 동일 입력을 원본 IntelliJ IDEA와 0.144 격리 설치본에 적용해 링크·팝업·목적지·뒤로 가기를 비교한다. 입력과 캡처는 [Craft Anything CLI 쌍 관찰 절차](clean-room-cli-paired-observation.md)의 정확한 실행 파일·HWND 확인을 거친다. 제품별 결과를 섞지 않는다.

이 조사에서 실제 설치본 Ctrl+클릭 수락은 **0건**이며 P0-SCREEN-046은 열린 상태다. 관찰 결과가 제스처, 제공자 등록, 엔진 준비 또는 편집기 열기 중 어느 단계에서 실패하는지 보여줄 때 그 단계의 코드를 수정한다.

## 0.145·0.146 읽기 전용 후속 확인

0.145 격리 설치 후보의 내장 확장 0.295.0, 시작 활성화 선언, Java 전용 Ctrl 제스처와 빈 정의 결과 메시지 패치, Workbench 해시가 패키징 영수증과 일치한다. 이 후보에 귀속 가능한 User Data 경로와 실제 실행 로그는 확인하지 못했다. 등록 0.59의 JDK·JDT 경로는 설정과 실제 파일이 일치하지만, 발견한 Java 로그를 실패한 등록 창의 클릭으로 귀속할 수 없다. 등록본에 Java 전용 제스처 패치가 없다는 것은 확인됐으나, **전면 실패의 원인**은 여전히 미확정이다.

0.146 격리 설치 후보에는 [고정 단계 진단](../src/java/navigation-diagnostics.js)이 들어 있다. 잠금 해제 후 이 후보의 `Help: Show Java Navigation Diagnostics` 출력에서 제스처 수신부터 정의 결과·편집기 열기까지 어느 단계에 도달했는지 확인한다. 입력·기록은 아직 실행하지 않았다.
