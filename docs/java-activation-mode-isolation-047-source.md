# Java 탐색 활성화 경로 · 0.47 소스 후보

사용자는 설치된 Rocketbrain에서 Java 메서드를 포함한 모든 Ctrl+클릭이 반응하지 않는다고 신고했다. 이번 조사는 원본 제품과 설치본에 새 입력을 보내지 않은 소스 감사다. 사용자가 Windows 잠금 해제를 알린 뒤 같은 프로젝트와 프로필에서 원인을 확인해야 한다.

확장 manifest에는 `onStartupFinished`, `onLanguage:java`가 있고 Code OSS의 Ctrl+클릭 정의 동작을 사용한다. 기본 `editor.multiCursorModifier`는 `alt`이므로 Ctrl+클릭이 정의 이동 제스처다. Java 공급자는 `registerJavaFeatures`에서 등록되지만, 이전에는 `registerWorkspaceMode`가 여러 DB·Java·기타 도구 등록 뒤 마지막에 호출됐다. Java의 `javaEngineAllowed`는 Desktop에서 아직 모드를 받지 못하면 모든 정의 요청을 거절했다. 따라서 중간 등록 오류가 나면 정의 공급자가 등록되어 있어도 JDT 시작/정의 조회에 도달하지 않는 실패 경로가 있었다. 현재 사용자 세션에서 그 오류가 났다는 증거는 아직 없다.

이 후보에서는 Java 공급자 등록 직후 작업공간 모드를 초기화한다. 모드 복원이 아직 진행 중이어도 로컬 Java 문서가 열려 있다면 엔진이 시작될 수 있다. 이후 DB 초기화 또는 다른 도구 등록에 오류가 나도 확장 활성화를 완료하고 Java 엔진·정의 공급자를 남기며 Startup 출력에 오류를 표시한다. Java/DB 모드 전환의 기존 콜백은 후속 도구가 등록되면 그대로 실행된다.

실패 주입 테스트는 Java→모드→DB 순서를 확인하고 DB 초기화 실패와 후속 도구 등록 실패에서 `activate()`가 Java API를 반환하는지 검사한다. Java 자동 시작·준비 대기·정의 전달 테스트도 통과했다. 이 테스트는 실제 클릭 이벤트, JDT 서버 시작, 프로젝트 가져오기, 원본 IntelliJ와의 팝업 비교를 대신하지 않는다. 설치본에서는 확장 활성화 로그, 편집기 언어/URI, Ctrl+호버 링크, Ctrl+클릭 뒤 Java 출력의 `definition request`·`jdt-request`·`jdt-result`, 선언 탭과 뒤로 가기를 같은 실행에서 확인해야 한다.
