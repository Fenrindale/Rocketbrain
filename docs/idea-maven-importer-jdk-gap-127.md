# Maven 가져오기 JDK: 별도 실행 계약 필요

2026-12-06, Rocketbrain 소스 `37ce0451` 기준. [IntelliJ IDEA 2026.3의 Maven Importing](https://www.jetbrains.com/help/idea/2026.3/maven-importing.html)은 `Settings > Build, Execution, Deployment > Build Tools > Maven > Importing`의 **JDK for importer**에서 내부 JRE, 등록된 프로젝트 JDK, `JAVA_HOME`을 선택한다. [Maven Runner JRE](https://www.jetbrains.com/help/idea/2026.3/maven-support.html)는 목표 실행용이며 별도 설정이다. 원본과 Rocketbrain 설치본에는 이번 조사에서 입력하지 않았다.

## 현재 경로

- `desktop/workbench/rocketbrainTitlebar.ts`에는 Maven 일반 설정과 Runner가 있지만 Importing 페이지가 없다. 일반 설정의 Maven user settings와 local repository는 실제 JDT 가져오기에 전달된다.
- `src/java/index.js`의 `startNow`는 `resolveLaunch`가 정한 **하나의 JDT LS 프로세스**를 `LanguageClient`로 실행한다. `src/java/runtime.js`는 독립 JDK 25 이상을 그 프로세스 실행 파일과 `JAVA_HOME`에 같이 적용한다. `serverSettings`의 Maven 설정은 user settings 파일만 전달하고, 등록 프로젝트 JDK 목록은 컴파일 런타임 선택이다.
- `src/java/workbench-tasks.js`의 `mavenRunnerJavaHome`은 Maven **목표 작업**의 JVM과 `JAVA_HOME`을 바꾸며, JDT LS의 m2e 가져오기를 바꾸지 않는다.
- 공개 [Red Hat Java 확장 설정 명세](https://github.com/redhat-developer/vscode-java/blob/main/package.json)는 JDT LS 실행 JDK와 Gradle 가져오기 JVM을 별도로 공개하지만 Maven 가져오기 JVM 선택 키는 보여 주지 않는다. 공개 [JDT LS MavenProjectImporter 소스](https://github.com/eclipse-jdtls/eclipse.jdt.ls/blob/main/org.eclipse.jdt.ls.core/src/org/eclipse/jdt/ls/core/internal/managers/MavenProjectImporter.java)는 m2e의 `MavenPlugin.getProjectConfigurationManager()`로 프로젝트를 가져온다. 이는 현재 Rocketbrain에서 별도의 Maven 가져오기 프로세스를 확인할 수 없다는 소스 근거이지, 모든 가능한 JDT 확장을 배제하는 증명은 아니다.

## 판정과 다음 계약

현재 JDT LS 실행 JDK를 바꾸는 화면을 **JDK for importer**로 표시하면 편집기 언어 서버까지 같이 바뀐다. Runner JRE를 연결하면 Maven 목표만 바뀐다. 둘 다 IntelliJ의 독립 가져오기 JDK 선택과 다르므로 이번에는 설정 키와 화면을 추가하지 않는다. `IMP-025`의 해당 항목은 **미구현**, 원본·설치본 동일 입력 수락은 **0**이다.

구현하려면 선택한 JDK에서 Maven 모델 해석이 실행되도록 별도 프로세스나 검증 가능한 JDT/m2e 확장 계약을 마련하고, JDT 작업 공간의 모듈·클래스패스 결과와 일치하는지 확인해야 한다. `Internal JRE`·프로젝트 JDK·`JAVA_HOME` 각각의 실제 프로세스 JDK, 잘못된 경로 오류, 설정 Apply·Cancel·재열기, 재가져오기 결과를 소유 합성 Maven 프로젝트에서 확인한 뒤 원본과 설치본 화면을 같은 입력으로 대조한다. 그전까지 Maven Runner JRE나 JDT 실행 JDK를 가져오기 JDK 구현으로 계산하지 않는다.
