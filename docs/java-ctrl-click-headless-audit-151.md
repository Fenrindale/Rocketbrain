# Java Ctrl+클릭: 등록 0.59와 격리 0.147의 정적 비교

2026-12-06. Windows 잠금 해제 통지 전 조사다. 실행 중인 IntelliJ IDEA나 Rocketbrain에 입력하지 않았다. 설치본의 Ctrl+클릭 성공 여부와 사용자가 겪은 전면 실패의 원인은 아직 확인되지 않았다.

| 설치본 | 내장 확장 | Workbench SHA-256 | 정의 링크 제스처 |
| --- | --- | --- | --- |
| Windows 등록본 `D:\Rocketbrain-CodeOSS\qa-install-0590-candidate` | 0.210.0 | `b95bacd1de9380ae8ee8af9d290075d289ad3c8ec9796f908fff4e74aec76b0b` | `ClickLinkGesture`가 `editor.multiCursorModifier` 값만 읽는다. Java 전용 분기와 탐색 단계 기록기가 없다. |
| 격리 후보 `D:\Rocketbrain-CodeOSS\qa-install-01470-integration-r2` | 0.297.0 | `8bf4ba897760a61ae88e17d4f47f6f58ece4e03f6a7bd9957273cd934cdf2638` | Java 모델에서 Windows 정의 링크 modifier를 Ctrl로 고정하는 분기와 탐색 단계 기록기가 있다. |

Windows 제거 프로그램 레지스트리의 `Rocketbrain Desktop 0.59.0` 설치 경로가 첫 행과 일치한다. 두 파일 모두 `resources/app/out/vs/workbench/workbench.desktop.main.js`를 읽고 해시를 계산했다. 등록본의 옵션식은 `this._opts=CJo(this._editor.getOption(86),this._editor.getOption(87))`이고 격리 후보는 첫 인자에 `getLanguageId()==="java"&&!vt?"altKey":...`를 둔다. 두 내장 확장 모두 `onStartupFinished`와 `onLanguage:java` 활성화 선언이 있다. 선언의 존재가 해당 작업공간에서 확장이 정상 활성화됐다는 증거는 아니다.

현재 소스의 경로는 다음과 같다.

1. [`patchJavaDefinitionGesture`](../desktop/patch-workbench.cjs)는 Java 모델의 Ctrl 링크 입력을 만들고, [`patchJavaNavigationGestureTrace`](../desktop/patch-workbench.cjs)는 마우스 단계만 기록한다. [`patchJavaNavigationActionTrace`](../desktop/patch-workbench.cjs)는 Code OSS의 정의 제공자 관문, 정의 결과, 편집기 열기를 기록한다. 이 패치들은 등록 0.59의 Workbench에 없다.
2. [`registerJavaDefinitionStartup`](../src/java/startup.js)는 `file:java`와 `jdt:java` 정의 제공자를 등록한다. 정의 요청 시 취소, Java 모드, 신뢰, 사용 설정, 엔진 경로를 확인한 뒤 JDT 제공자로 넘긴다. Code OSS 관문에서 제공자 부재로 요청이 막히면 이 함수의 Java 출력 로그는 발생하지 않는다.
3. [`registerJavaFeatures`](../src/java/index.js)는 JDT의 `ServiceReady`를 기다린 뒤 `textDocument/definition` 결과를 전달한다. 따라서 제스처가 수신돼도 프로젝트 인덱싱, 언어 서버 시작, 반환 URI 또는 편집기 열기 단계에서 이동이 실패할 수 있다.

등록 0.59에서 해당 작업공간의 유효 `editor.multiCursorModifier`가 `ctrlCmd`였다면 Code OSS의 정의 링크 입력은 Alt+클릭으로 바뀔 수 있다. 이는 **가능한 조건**이며 모든 Ctrl+클릭 실패의 확인된 원인이 아니다. 전역 사용자 설정에는 이 값의 재정의가 없지만, 실패한 작업공간의 유효 값은 측정하지 않았다. 격리 0.147 후보의 패치 존재도 실제 클릭 수락을 증명하지 않는다.

잠금 해제 뒤 같은 실패 창에서 실행 파일·PID·프로필·활성 파일의 `java` 언어 ID·유효 modifier·작업공간 신뢰·정의 제공자 등록을 먼저 고정한다. 같은 메서드 호출에 Ctrl 호버, Ctrl+클릭, Ctrl+B를 입력하고 목적지와 진단 단계를 비교한다. 이어 동일 공개 표본으로 격리 후보와 원본 IntelliJ IDEA를 [쌍 관찰 절차](clean-room-cli-paired-observation.md)에 따라 따로 기록한다. `P0-SCREEN-046`은 설치본 입력과 목적지 확인 전까지 열린 상태다.
