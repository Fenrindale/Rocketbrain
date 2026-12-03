# Java Ctrl+클릭 사용자 프로필 조사 (0.49 소스 후보)

2026-12-03. Windows 잠금 해제 알림 전의 읽기 전용 조사다. 화면 입력과 사용자 프로젝트의 재현 시험은 하지 않았다.

## 확인된 사실

- Windows 등록 설치본은 Rocketbrain Desktop **0.38.0**, 내장 확장은 **0.192.0**이다. 조사 시 실행 중인 Rocketbrain 프로세스는 없었다. 0.48 설치 후보와는 버전이 다르다.
- 사용자 전역 설정에는 Java 활성화와 JDK/JDT 경로가 있다. `editor.multiCursorModifier`의 전역 재정의는 없다. 최근 `workspaceStorage`의 세 항목 모두 `workspace.json`이 없고, 저장된 편집기 항목도 없다. 따라서 그 세 빈 창에서 특정 Java 파일이 활성화됐다는 증거는 없다. **실패가 있었던 프로젝트의 워크스페이스 설정과 당시 유효 입력 설정은 이 자료만으로 확인할 수 없다.**
- 보존된 `Rocketbrain Java.log` 11개에서 `definition ...; count ...` 진단 행은 **0개**다. 2026-12-02 09:28 세션은 JDT LS가 준비됐지만 JDT 내부 기록에 workspace folder/root URI가 없었다. 이는 해당 세션의 상태일 뿐, 사용자가 말한 모든 Ctrl+클릭 실패의 원인이라고 판정하지 않는다.
- [설치본 Ctrl+클릭 시험](../test/java-ctrl-click-installed.cjs)은 별도 프로필, 미리 지정한 엔진, 신뢰 경고를 끈 합성 Maven/Gradle 파일을 사용한다. 그 시험의 통과는 사용자의 0.38 프로필에서 입력이 전달됐다는 증거가 아니다.

## 잠금 해제 후 같은 프로필에서 확인할 것

1. 기존 0.38 설치본의 **사용자 프로필**에서 실패하던 프로젝트와 Java 파일을 연다. 활성 편집기의 언어·프로젝트 폴더 수, 프로젝트 신뢰, Java/Database 모드, 엔진 상태, 유효 `editor.multiCursorModifier`와 워크스페이스 재정의를 기록한다. 비공개 경로·소스 내용은 공개 원장에 남기지 않는다.
2. 같은 메서드 호출에서 Ctrl+호버 링크, 한 번의 Ctrl+클릭, Ctrl+B, 뒤로 가기를 입력한다. 바로 전후의 Java 로그에서 `request`, `unavailable`, `forwarded`, `jdt-request-abandoned`, `jdt-empty`, `jdt-result` 중 실제 나온 단계만 확인한다. **로그가 없으면 입력 미전달로 단정하지 않고**, 로그 파일·실행 프로필·확장 활성화를 먼저 확인한다.
3. 같은 프로젝트를 0.48 설치 후보의 격리 프로필에서 열고 같은 입력과 대상 선언 탭을 비교한다. 독립 JDT 정의 결과가 있어도 클릭 후 선언 탭이 열리지 않으면 에디터 입력/팝업 경로를 조사한다. 정의 결과 자체가 비어 있으면 프로젝트 모델·소스 루트·인덱싱을 조사한다.
4. 원본 IntelliJ에서 동일 파일·호출·프로젝트 상태를 Craft Anything **CLI `--clean-room`**으로 관찰한다. 원본 바이너리·내부 코드는 읽지 않는다.

[격리 설치본 시험](../test/java-ctrl-click-installed.cjs)은 이제 활성 언어·폴더 수·신뢰·유효 modifier와 함께, 해당 격리 프로필의 Java 로그에서 **정의 단계 행만** `definitionTrace`에 넣는다. [추출기](../test/helpers/java-navigation-log.cjs)는 파일 경로·URL·그 밖의 로그 메시지를 결과 JSON에 싣지 않는다. 이 변경은 재현 정보를 늘린 것이며 Ctrl+클릭 자체를 고쳤거나 설치본 동등성을 검증한 결과가 아니다.
