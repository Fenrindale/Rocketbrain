# Maven wrapper 명시적 빌드 작업

2026-12-06 소스 작업. 일반 Maven 설정에 **Build task distribution**을 추가했다. `Specified location`은 기존 `rocketbrain.java.mavenHome`을 사용하고, `Project Maven wrapper`는 선택한 프로젝트의 `mvnw.cmd`(Windows) 또는 `mvnw`와 `.mvn/wrapper/maven-wrapper.properties`를 확인한 뒤 **명시적 빌드 작업**에 사용한다. 기존 기본값은 `Specified location`으로 유지한다.

Windows에서는 프로젝트 경로에 공백·한글·`&`가 있어도 wrapper에 인수를 정확하게 넘기기 위해 입력 경로와 목표를 UTF-8 JSON으로 인코딩해 Windows PowerShell의 고정된 명령으로 전달한다. 선택한 프로젝트 JDK는 `JAVA_HOME`으로 전달한다. `BuildTasks`의 기존 명시적 프로젝트 실행 승인과 작업명 검증을 따른다. [Apache Maven Wrapper 사용법](https://maven.apache.org/tools/mavenwrapper.html)은 `mvnw.cmd`와 wrapper 속성 파일의 역할을 설명한다.

헤드리스 시험은 실제 임시 `mvnw.cmd` 실행으로 목표와 JDK 환경 전달을 확인했다. 원본 IntelliJ와 설치본의 화면·입력 비교는 하지 않았다. 이 설정은 **JDT 프로젝트 가져오기**의 Maven 배포판이나 별도 importer JDK를 바꾸지 않는다.
