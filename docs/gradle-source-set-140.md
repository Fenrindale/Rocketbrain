# Gradle 소스셋 모델 실연결 검증

`IMPX-138-024`의 모델 결과를 공개 표본으로 분리 검사했다. [IntelliJ의 Gradle 가져오기 과정](https://www.jetbrains.com/help/idea/2026.3/importing-process.html)은 가져온 모듈, 소스셋, 언어 수준과 의존성 결과를 요구한다.

`test/java-gradle-source-set.integration.test.js`는 외부 플러그인이나 저장소 다운로드 없이 Gradle 기본 Java 플러그인으로 `app`과 `core`를 만든다. app은 Java 21, core는 Java 17이다. 두 모듈에 각각 main/test Java 루트가 있고 app은 core를 의존한다. 관리형 Temurin 25, Gradle 9.7.1, JDT LS 1.63.0을 사용한 Windows 실측에서 다음을 확인했다.

- JDT는 Gradle 모듈 2개와 main/test 소스 루트 4개를 보고했다.
- Rocketbrain 프로젝트 모델의 언어 수준은 app 21, core 17이었다.
- app의 관찰된 classpath가 core 프로젝트 출력에 연결됐고, `Api.answer()` 정의 요청은 core의 `Api.java`로 이동했다.
- 명시적 Gradle 재동기화와 JDT 프로세스 재시작 후에도 소스 범위, 언어 수준, 의존성 연결이 유지됐다.

실행 명령은 `ROCKETBRAIN_JAVA_TEST_CONFIG`에 로컬 JDK/JDT 경로 JSON, `ROCKETBRAIN_GRADLE_HOME`에 로컬 Gradle 디렉터리를 넣고 `node --test test/java-gradle-source-set.integration.test.js`를 실행하는 것이다. 실제 실연결 시험은 **1/1 통과**했다. 런타임을 주입하지 않는 CI에서는 이 시험을 건너뛴다.

기존 Spring Gradle 표본 시험은 오프라인 캐시에 Spring Boot 플러그인이 없어 Gradle 설정 단계에서 실패했다. 이는 이번 독립 Gradle 표본의 성공으로 대체하거나 Spring 프로젝트 성공으로 기록하지 않는다. 원본 IntelliJ와 Rocketbrain 설치본에서 프로젝트 구조 화면·탐색 입력을 같은 조건으로 누른 수락은 **0건**이므로 `IMPX-138-024`의 화면·전체 동등성은 부분 상태다.
