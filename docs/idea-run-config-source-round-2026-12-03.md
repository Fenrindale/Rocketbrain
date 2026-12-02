# Java Run/Debug Configurations 소스 대조 (2026-12-03)

기준: IntelliJ IDEA 2026.3 공식 문서의 [실행 구성 관리](https://www.jetbrains.com/help/idea/run-debug-configuration.html), [Application 구성](https://www.jetbrains.com/help/idea/run-debug-configuration-java-application.html), [Spring Boot 구성](https://www.jetbrains.com/help/idea/run-debug-configuration-spring-boot.html), [JUnit 구성](https://www.jetbrains.com/help/idea/run-debug-configuration-junit.html), [TestNG 구성](https://www.jetbrains.com/help/idea/run-debug-configuration-testng.html). 원본 설치본을 직접 관찰한 결과가 아닌 공식 문서와 현재 소스의 대조다.

| 원본 흐름 | 이번 소스 연결 | 아직 남은 차이 |
| --- | --- | --- |
| `Run > Edit Configurations…` 왼쪽 `+` 또는 `Alt+Insert`로 구성 종류 선택 | 중앙 화면에서 Application·Spring Boot 선택 메뉴를 열고 같은 저장 엔진에 연결 | JUnit·TestNG·Maven·Gradle 종류는 목록에 미지원으로 표시. 종류별 전용 편집 화면은 없음 |
| Spring Boot 실행 구성 | 새 Spring Boot 구성에서 관찰된 Java main class, JRE, 인자와 활성 프로필 전달 방식을 입력·저장 | 중앙 화면의 Spring 속성 값 편집, 다른 Spring Boot 전용 옵션, 프로필 없는 실행은 없음 |
| 소스의 main 실행으로 임시 구성이 생기고 영구 구성으로 저장 | Java main 위 CodeLens의 Run·Debug 또는 기존 컨텍스트 명령에서 JDT가 확인한 main의 실행 요청을 디버그 API가 수락하면 최대 5개를 메모리에 기록. 중앙 화면 Temporary 항목의 Save configuration이 현재 Java 엔진으로 재검증한 뒤 저장 | 실제 클릭 가능한 gutter 아이콘이 아니라 CodeLens. 임시 구성은 앱 재시작 시 사라지고 중앙 화면의 수정·재실행은 미지원. 실행 요청 수락은 프로세스 시작 완료 보장이 아님. 다중 모듈의 프로젝트 판별은 저장 시 거절될 수 있음 |

테스트는 모델·명령·모의 DOM과 빌드만 확인했다. 실제 Rocketbrain 설치본에서 클릭하거나 IntelliJ 설치본과 나란히 비교하지 않았다. Java 런타임 설정이 필요한 JDT/DAP 실물 테스트 2건도 이번 실행에서는 건너뛰었다. [기존 중앙 화면 기록](run-config-dialog-ui-round-20261202.md)의 당시 범위 표기는 이 문서의 신규 연결을 포함하지 않는다.
