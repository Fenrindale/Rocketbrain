# Run/Debug Configurations 상태 모델 (2026-12-02)

IntelliJ IDEA 2026.3의 [Run/Debug Configurations](https://www.jetbrains.com/help/idea/2026.3/run-debug-configuration.html)와 [Application 구성](https://www.jetbrains.com/help/idea/2026.3/run-debug-configuration-java-application.html)을 기준으로 **대화창 백엔드 상태 모델**을 추가했다. 기존 Rocketbrain의 Java 실행 구성 저장·실행 엔진에 연결하되 중앙 대화창 UI는 아직 없다. [모델](../src/java/run-configuration-dialog.js) · [명령 연결](../src/java/run-configuration-dialog-vscode.js)

영구 Application 구성의 추가·선택·편집·복제·삭제, Apply·OK·Cancel·Run/Debug, 비밀 환경변수와 관찰된 사전 빌드 작업 1개를 다룬다. 값을 바꿔도 Apply 전에는 저장되지 않으며, 오류가 나면 부분 적용 수와 남은 초안을 보존한다. 화면 상태 응답은 환경변수 **키**만 포함하고 값은 넣지 않는다. 현재 엔진에 없는 임시 구성, 템플릿 기본값, 여러 Before Launch 작업, 원격 대상, 임의 작업 디렉터리·클래스패스·폴더는 미지원으로 표시한다. Spring Boot 구성은 기존 별도 경로를 사용한다.

집중 테스트 10건과 관련 Java 테스트 **34/34**가 통과했고 빌드가 성공했다. 대화창의 실제 버튼·팝업과 원본 제품과의 동등성은 미검증이다. 다음 단계는 상단 실행 구성 위젯·Run > Edit Configurations·gutter·키 입력을 같은 중앙 화면에 연결하는 것이다. [화면 계약](p0-screen-contracts-provider-audit-20261202.md)
