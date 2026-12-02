# Java 정의 이동 저장소 경로 재점검 (2026-12-03)

Rocketbrain의 Java 정의 요청은 엔진을 자동으로 시작한다. 시작 시 작업공간 인덱스 경로는 `ExtensionContext.storageUri` 또는 `globalStorageUri`의 `fsPath`를 파일 스킴 검사 없이 사용했다. Code OSS가 비파일 스킴을 돌려주고 레거시 로컬 경로만 제공하면, 실제 디스크가 아닌 URI 경로로 JDT LS를 시작하거나 경로가 없을 때 예외가 날 수 있다. 같은 계열의 저장소 선택 오류는 이번 격리 설치본에서 DB 콘솔 활성화 실패로 관찰됐다. 이것이 사용자가 신고한 모든 Ctrl+클릭 실패의 원인인지는 확인되지 않았다.

확장 활성화 순서에서도 독립된 실패 경로를 확인했다. 첫 번째 0.34.0 격리 패키지의 `src/extension.js`는 `registerDatabaseWorkbench()`를 기다린 뒤에 `registerJavaFeatures()`를 호출했다. 확장 호스트 로그에는 앞 단계의 `Local application storage is required for query consoles` 예외가 기록됐으므로, 해당 실행에서는 Java 정의 공급자 등록에 도달하지 않았다. 두 번째 패키지에서는 이 예외가 로그에 다시 나타나지 않았지만, Java 프로젝트를 열어 Ctrl+클릭한 시험은 아니다. 첫 패키지의 결함을 사용자 환경의 신고 원인으로 단정하지 않는다.

Java 엔진·작업공간 인덱스·리팩터링 경로가 파일 URI 또는 절대 로컬 경로만 사용하도록 선별했다. 비파일 URI일 때 `globalStoragePath`와 `storagePath`로 대체하고 둘 다 없으면 명시적으로 중단한다. 또한 Java 코어를 DB workbench보다 먼저 등록하고, DB 초기화가 실패할 경우 오류를 출력한 뒤 Java 모드를 활성화한 상태로 확장 시작을 마친다. 실패 주입 `extension.activate()` 시험에서 Java→DB 순서와 Java 모드 유지를 확인했다. 저장소·Java 시작·정의 요청 시험 14개와 편집기 입력·workbench를 포함한 집중 시험 101개가 통과했고 확장 빌드도 통과했다.

이 검사는 사용자 프로젝트의 편집기에서 Ctrl을 누른 채 메서드를 클릭한 결과가 아니다. 최신 소스로 패키징한 설치본의 Java 상태 로그와 입력 기록, 원본 IntelliJ의 같은 프로젝트 동선을 확인해야 이 결함과 신고 사이의 관계를 판정할 수 있다.
