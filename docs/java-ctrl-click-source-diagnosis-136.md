# Java Ctrl+클릭: 0.135 설치 후보의 입력 경로 진단

2026-12-06. 사용자에게서 Windows 잠금 해제 완료 통지를 받지 않아 IntelliJ IDEA나 Rocketbrain에 입력하지 않았다. 이 문서는 Rocketbrain 소스와 격리 설치 파일을 읽기 전용으로 확인한 결과다. **모든 클릭이 무반응인 원인은 아직 확정되지 않았고, 이번에 제스처 코드를 수정하지 않았다.**

## 현재 확인된 경로

| 단계 | 확인한 소스·설치 근거 | 같은 창에서 확인할 값 |
| --- | --- | --- |
| 실행 파일 | Windows 등록 앱은 Desktop **0.59.0**, `D:\Rocketbrain-CodeOSS\qa-install-0590-candidate\`에 있다. 격리 설치 후보는 `D:\Rocketbrain-CodeOSS\qa-install-01350-source\Rocketbrain.exe`, 내장 확장 **0.286.0**이다. 두 실행 파일을 섞어 결과를 판정할 수 없다. | `list-exact-app-windows.ps1`의 실행 파일 경로·PID·시작 시각·HWND와 실제 클릭 창. |
| 마우스 제스처 | [패치](../desktop/patch-workbench.cjs)의 `ClickLinkGesture`는 Windows Java 모델에서 Ctrl+클릭을 정의 이동 입력으로 유지하고 모델·언어·설정 변경 시 갱신한다. 격리 0.135 Workbench에는 컴파일된 제스처와 정의 실패 메시지 패치가 들어 있고 Workbench SHA-256은 `d4457c8a401eb02eb828d00078df7199befaf50c6f31a2477b0a41af33c52e4b`다. [제스처 시험](../test/desktop-java-definition-gesture.test.js)은 mouseDown/up과 Java·SQL·설정 전환을 다룬다. | Ctrl 호버 링크, 클릭 좌표, 누른 키, 텍스트 위 단일 왼쪽 클릭 여부. |
| 클릭 허용 조건 | 고정 Code OSS의 `goToDefinitionAtPosition.ts` `GotoDefinitionAtPositionEditorContribution.isEnabled`는 `CONTENT_TEXT`에서 Ctrl+왼쪽 단일 클릭이고 **활성 모델에 정의 제공자가 등록돼 있을 때만** 실행한다. 제공자가 없으면 정의 요청 자체 없이 클릭이 끝날 수 있다. 메시지 패치는 이 앞단을 바꾸지 않는다. | 활성 파일의 `file` URI·`java` 언어와 정의 제공자 등록 여부. |
| Java 제공자 | [시작 제공자](../src/java/startup.js)의 `javaDocumentSelector`는 `file:java`와 `jdt:java`를 받는다. [등록 경로](../src/java/index.js)는 시작 제공자를 먼저 등록하고, JDT 기능이 준비되면 `textDocument/definition`으로 전달한다. [시험](../test/java-definition-ready-lsp.test.js)은 준비 전 첫 요청과 준비 후 요청을 나눠 확인한다. | 확장 활성화, Java 모드, 작업공간 신뢰, JDK/JDT 경로, Java 상태와 정의 단계 로그. |
| 선언 결과 | [JDT 미들웨어](../src/java/index.js)는 `ServiceReady` 뒤 정의 결과를 `jdt-result`, 빈 결과를 `jdt-empty`, 대기 만료를 `jdt-indexing-timeout`으로 기록한다. [로그 추출기](../test/helpers/java-navigation-log.cjs)는 경로·서버 주소를 출력하지 않고 단계만 반환한다. | Ctrl+B 결과, `Greeter.java` 대상 탭, 뒤로 가기, 오류·빈 결과와 프로젝트 모델. |

등록 0.59.0에는 Java 전용 Windows 제스처 패치가 없다는 [과거 정적 감사](java-ctrl-click-01300-source-route-audit.md)가 있다. 이 차이가 사용자의 모든 클릭 실패를 일으켰다고 단정할 수 없다. 현재 실패한 창이 어느 실행 파일인지와 해당 작업공간의 유효 설정이 확인되지 않았다.

## 잠금 해제 통지 뒤 같은 창에서 확인할 순서

1. 공개 Maven 표본 `test/fixtures/java/maven`을 `research/captures/paired` 아래 제품별 복사본으로 준비하고, 같은 `App.java`의 `greeter.greet` 호출을 연다. 실행 파일·프로필·프로젝트를 먼저 고정한다. 등록 0.59.0은 사용자 실패 재현용, 격리 0.135.0은 수정 후보 검사용으로 각각 기록한다. 원본 IDEA도 같은 소스·화면 크기·입력을 사용한다. 개인정보나 Enterprise 화면은 캡처하지 않는다.
2. 각 창을 전면에 둔 다음 [정확한 창 목록 명령](../scripts/list-exact-app-windows.ps1)을 제품별 실제 실행 경로로 호출한다. 반환된 PID·시작 시각·HWND·크기·전면 여부가 하나로 확정되지 않으면 입력하지 않는다. 요청 JSON의 전체 필드와 공개 fixture 조건은 [Craft CLI 쌍 관찰 절차](clean-room-cli-paired-observation.md)를 따른다.
3. 제품별로 **새 출력 폴더를 쓰는 별도 요청**에서 정지 화면(`kind: "none"`), Ctrl 호버(`kind: "controlHover"`), Ctrl+클릭(`kind: "click", modifiers: ["Control"], requireHover: true`), Ctrl+B, 뒤로 가기를 순서대로 기록한다. 각 요청마다 다음 세 명령을 실행한다. 입력 명령만 `-AllowInput`을 사용하며 내부의 `craft-anything-cli.exe --clean-room runtime-ui-read`가 지정 PID/HWND의 UIA를 읽는다. 클릭 직전과 직후의 PNG·UIA·활성 탭을 사람이 비교한다.

   ```powershell
   pwsh -NoProfile -File scripts/capture-exact-observation-state.ps1 -RequestPath .\research\captures\paired\java-nav-request.json -Phase Before
   pwsh -NoProfile -File scripts/invoke-exact-window-input.ps1 -RequestPath .\research\captures\paired\java-nav-request.json -AllowInput
   pwsh -NoProfile -File scripts/capture-exact-observation-state.ps1 -RequestPath .\research\captures\paired\java-nav-request.json -Phase After
   ```

4. 같은 프로필의 이번 실행 세션 로그에서 아래 추출기를 클릭 전·후에 각각 실행한다. 로그 루트는 실제 `--user-data-dir`의 `logs`를 지정한다. 단계 수 차이만으로 클릭 도달을 단정하지 않는다. Ctrl 호버 요청이 클릭 뒤 완료될 수 있다. Java 상태와 활성 문서 언어·URI·신뢰·유효 `editor.multiCursorModifier`도 그 창에서 따로 기록한다.

   ```powershell
   $rbSessionLogRoot = Join-Path '<이번 창의 정확한 --user-data-dir>' 'logs'
   node -e "const {collectDefinitionPhases}=require('./test/helpers/java-navigation-log.cjs'); console.log(JSON.stringify(collectDefinitionPhases(process.argv[1])))" $rbSessionLogRoot
   ```

5. `pair-installed-observations.mjs`로 원본과 0.135 후보의 같은 fixture·viewport·입력을 결합한 뒤 사람이 링크·팝업·목적지·뒤로 가기를 검토한다. 결합기의 `unreviewed` 출력만으로 `P0-SCREEN-046`을 완료 처리하지 않는다. 기존 `test/java-ctrl-click-installed.cjs`는 **새 격리 프로필을 여는 별도 시험**이므로 사용자가 보고한 현재 창의 실패 원인 판정에 대신 쓰지 않는다.

## 결과에 따른 다음 조사

| 관찰 결과 | 다음 확인 대상 |
| --- | --- |
| 등록 0.59.0만 실패하고 0.135.0은 같은 입력에서 이동 | 등록본의 실행 파일·유효 멀티커서 설정·제스처 차이. 사용자 창에 0.135 후보를 적용하기 전에는 원인 확정이나 완료 판정 없음. |
| 활성 파일이 `java`가 아니거나 확장 활성화·제공자 등록이 없음 | 언어 선택·확장 활성화 오류와 Code OSS `isEnabled` 관문. Ctrl 클릭 뒤 로그가 0건인 것만으로 제공자 부재를 확정하지 않는다. |
| 로그가 `unavailable`, `startup-error`, `provider-missing` | 순서대로 모드·신뢰·Java 설정, JDK/JDT 시작 오류, 제공자 등록 경로를 확인한다. |
| `jdt-indexing-timeout` 또는 `jdt-empty` | Gradle/Maven 가져오기, 소스 루트·클래스패스, JDT 프로젝트 모델과 같은 호출의 직접 정의 결과를 확인한다. |
| Ctrl+B는 선언으로 가지만 Ctrl 호버·클릭만 실패 | 활성 편집기 모델, 제스처 키·좌표·mouseDown/up과 `isEnabled` 조건을 같은 창에서 계측한다. |
| `jdt-result`가 있고 링크도 보이는데 클릭 뒤 탭이 이동하지 않음 | Code OSS `DefinitionAction`, 반환 URI, 대상 편집기 열기와 뒤로 가기 상태를 확인한다. |

이 순서에서 원본과 0.135 설치본의 같은 입력·같은 결과를 확인하기 전까지 선언 이동 수락은 **0건**이다.
