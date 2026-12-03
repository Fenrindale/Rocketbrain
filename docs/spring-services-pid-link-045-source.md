# Spring Services 프로세스 연결 소스 후보

0.45 분리 브랜치는 기존 Java Services 화면의 실행 구성과 Run/Debug 세션을 유지하면서, 관리형 Spring Boot 실행을 별도로 표시한다. Java 디버그 어댑터가 보고한 실행 PID와 로컬 Actuator 주소의 Windows TCP 수신 포트를 소유한 PID가 같고 유일할 때만 해당 세션에 Beans·Mappings·Environment 관찰을 붙인다. Health는 선택한 세션에서 기존 Actuator Health 화면으로 연다. Services의 Connect·Refresh 버튼은 기존 Spring runtime 명령으로 연결한다. 콘솔, Stop, Rerun은 기존 Java 실행 세션에만 적용된다.

다른 앱의 Actuator나 같은 포트의 소유권이 모호한 결과는 세션 아래에 표시하지 않는다. Actuator가 연결되어도 어댑터의 PID 이벤트가 없거나 포트 소유 PID를 확인할 수 없으면 연결되지 않은 상태로 남는다. 이는 Windows의 로컬 개발 실행에 한정된다. Bean 선언·Mapping 소스 이동, 여러 Actuator 연결, 다른 OS와 컨테이너·프록시의 프로세스 식별, 원본 IntelliJ의 Services 트리·도킹·팝업 배치까지 일치시키는 작업은 남아 있다.

`node --test test/java-run-tools.test.js test/java-spring-services.test.js`의 7건은 소스 모의 검증이다. 별도의 CLI 소유 TCP 서버를 띄워 실제 Windows `netstat`에서 서버 PID와 읽힌 PID가 같음을 확인했다. 원본 IntelliJ와 Rocketbrain 설치본에서 같은 Spring 프로젝트로 화면·입력·결과를 비교하지 못했으므로 `P0-SCREEN-021`의 설치본 완료 관문은 올리지 않는다.
