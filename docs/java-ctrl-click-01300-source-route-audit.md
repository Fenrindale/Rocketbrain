# Java Ctrl+click: 0.130 설치 후보의 정적 경로 점검

2026-12-06. Windows 잠금 해제 완료 통지가 없어 원본 IntelliJ, 등록 Rocketbrain, 격리 후보에 입력을 보내지 않았다. 이 기록은 소스, 격리 설치 번들, 공개 Maven 표본만 사용한다. 사용자가 보고한 "모든 클릭 무반응"의 원인은 아직 확인되지 않았다.

## 확인한 경로

| 단계 | 현재 확인된 내용 | 실제 입력에서 남은 질문 |
| --- | --- | --- |
| 설치된 편집기 | `D:\Rocketbrain-CodeOSS\qa-install-01300-source`의 Desktop은 0.130.0, 내장 확장은 0.281.0이다. 설치된 `workbench.desktop.main.js`에 Java 전용 Windows 제스처 조건이 4곳, Java 정의 실패 알림 조건이 1곳 있다. | 사용자가 클릭한 창의 실행 파일이 이 후보인지 알 수 없다. |
| Ctrl+호버와 클릭 | 고정 Code OSS의 `ClickLinkGesture`는 Java 모델에서 `altKey` 멀티커서 옵션을 사용한다. Windows의 해당 옵션은 링크 트리거를 Ctrl로 정한다. 마우스 down과 up이 같은 줄이고, 왼쪽 단일 클릭이며, `CONTENT_TEXT` 위에 있을 때 실행 이벤트가 발생한다. | 실제 클릭 좌표가 Java 코드 텍스트인지, Ctrl가 down부터 up까지 유지됐는지, 링크 장식이 나타났는지 알 수 없다. |
| 정의 요청 | `GotoDefinitionAtPositionEditorContribution.isEnabled`는 정의 제공자가 등록돼 있어야 한다. 실행 시 `DefinitionAction`이 새 정의 요청을 보낸다. Java에서 결과가 비면 기본 "No definition found" 메시지를 표시하도록 패치돼 있다. | 현재 창에서 제공자가 등록됐는지, 실행 이벤트가 이 단계에 도달했는지 알 수 없다. |
| 확장 활성화 | 설치된 내장 확장은 `onStartupFinished`와 `onLanguage:java`를 선언하고, `dist/extension.js`가 존재하며 Node 구문 검사를 통과했다. 소스의 활성화 경로는 `registerCoreWorkbenches`에서 Java 기능을 먼저 등록한다. | 실제 확장 호스트 활성화 성공, 활성 편집기 언어, 신뢰, Java 모드, 엔진 설정은 미관찰이다. |
| 정의 제공자와 JDT | Java 파일 및 `jdt` 문서용 시작 제공자를 다른 선택 도구보다 먼저 등록한다. 준비된 JDT 제공자가 있으면 그 제공자가 답하고, 없으면 시작·준비를 기다려 첫 요청을 전달한다. JDT 미들웨어는 `ServiceReady` 뒤 `textDocument/definition`을 실행하며 결과 또는 빈 결과를 기록한다. | 실제 프로젝트 모델 가져오기, JDT 준비, 특정 호출의 결과 URI는 미관찰이다. |
| 대상 열기 | Code OSS `DefinitionAction`이 반환된 위치를 편집기에서 열거나 다중 결과 설정에 따라 peek으로 연다. | 결과는 있는데 탭만 열리지 않는 경우인지 알 수 없다. |

등록된 Desktop 0.59.0의 Workbench에는 같은 Java 제스처 조건이 **0곳**이다. 이는 등록본이 0.130 후보보다 오래된 입력 처리 경로라는 뜻이다. 등록본의 유효 `editor.multiCursorModifier`, 클릭한 창과 편집기 상태를 모르므로 이 차이만으로 모든 클릭 실패를 설명하지 않는다.

고정 제스처, 정의 제공자 등록 순서, 실제 `vscode-languageclient` 정의 기능, Java 실패 피드백을 대상으로 한 소스 시험은 **9/9 통과**했다. 이는 현재 소스 경로의 계약 확인이며 설치본 입력 수락 결과가 아니다. 이번 조사에서 재현된 소스 또는 패키징 결함은 없다.

## 잠금 해제 완료 통지 뒤의 입력 수락 순서

공개 표본 `test/fixtures/java/maven`의 `App.java`에서 `greeter.greet`를 클릭하고 `Greeter.java`의 `greet` 선언으로 이동하는지 확인한다. 원본과 Rocketbrain의 파일 내용·화면 배율·호출 위치를 맞춘다. 먼저 `scripts/list-exact-app-windows.ps1`로 실행 파일 경로, PID, 시작 시각, HWND와 전경을 확정한다. 등록 0.59.0은 역사적 비교 대상으로 별도 기록하고, 격리 0.130.0 후보를 현재 수정 검증 대상으로 기록한다. 원본 관찰과 화면 입력은 [Craft Anything CLI 절차](clean-room-cli-paired-observation.md)를 따른다.

1. IntelliJ 원본에서 동일한 호출의 Ctrl+호버, Ctrl+클릭, 뒤로 가기를 관찰한다. 원본 코드를 읽지 않고 Craft UIA와 화면 캡처로 커서·링크·열린 위치를 기록한다.
2. Rocketbrain 창에서는 `activeLanguage=java`, 활성 파일 URI, 작업 공간 신뢰, Java 모드·엔진 상태, 유효 멀티커서 설정을 별도 기록한다. Ctrl+호버 때 링크 장식과 포인터를 확인한다. Ctrl+클릭 뒤 실제 활성 탭과 커서 위치를 확인한다. Ctrl+B, F12, 뒤로 가기는 독립 입력으로 시험한다.
3. 격리 0.130.0 후보는 `RB_CTRL_CLICK_DIAGNOSTIC=1`로 `test/java-ctrl-click-installed.cjs`를 실행한다. 이 모드는 호버·클릭 구간에 자동 정의 요청을 보내지 않고, 클릭 뒤에야 `vscode.executeDefinitionProvider`를 요청한다. `diagnostic.json`의 단계별 `definition` 로그, 링크 장식, 클릭 뒤 활성 파일, 직접 요청의 대상 URI를 함께 본다. 로그 개수만으로 클릭 이벤트를 단정하지 않는다. 호버 요청 완료가 클릭 뒤로 밀릴 수 있기 때문이다.
4. 직접 제공자도 결과가 없으면 확장 활성화와 `definition request`의 유무부터 확인한다. `unavailable`이면 모드·신뢰·설정, `startup-*`이면 엔진 시작, `jdt-indexing-timeout`이면 가져오기·인덱싱, `jdt-empty`이면 JDT 프로젝트 모델과 소스 루트를 조사한다. 직접 제공자는 대상을 반환하는데 Ctrl+호버에 링크가 없다면 편집기 언어·좌표·제스처·제공자 등록 시점을 본다. 링크는 있고 클릭 뒤 정의 로그가 새로 생기지 않으면 mouse down/up과 실행 이벤트를 편집기 측에서 계측한다. 정의 결과가 있고 활성 탭만 이동하지 않으면 `DefinitionAction`과 대상 URI 열기를 계측한다.
5. 성공 수락은 **같은 호출의 원본과 후보**에서 링크 표시, Ctrl+클릭 대상, 뒤로 가기가 각각 맞을 때만 한다. 실패 단계가 특정되기 전에는 추정 수정이나 기능표 완료 처리를 하지 않는다.

`test/java-ctrl-click-installed.cjs`는 별도 프로필과 공개 Maven 복사본을 만들지만 설치된 Java 엔진의 로컬 설정 경로를 읽는다. 실행 전에 경로 존재와 비밀 정보가 화면·로그에 섞이지 않는지 확인하고, 증거는 공개 전에 검토한다. 현재 이 설치본 시험은 **미실행**이다.
