# Maven 가져오기 JDK 독립 구현 조건

2026-12-06. IntelliJ IDEA 2026.3의 [Maven Importing 설정](https://www.jetbrains.com/help/idea/2026.3/maven-importing.html)은 `JDK for importer`에서 내부 JRE, 등록된 프로젝트 JDK, `JAVA_HOME`을 선택한다. Maven 목표 실행의 Runner JRE와는 다른 설정이다.

## 현재 소스 판정

Rocketbrain의 Java 서버는 [`src/java/index.js`](../src/java/index.js)의 `startNow`에서 하나의 JDT LS를 띄운다. [`src/java/runtime.js`](../src/java/runtime.js)는 그 프로세스의 실행 파일과 `JAVA_HOME`을 같은 엔진 JDK로 정한다. Maven user settings와 local repository는 JDT 설정으로 전달되고, Runner JRE는 [`src/java/workbench-tasks.js`](../src/java/workbench-tasks.js)의 명시적 Maven 목표 실행에만 사용된다.

공개 [JDT LS MavenProjectImporter](https://github.com/eclipse-jdtls/eclipse.jdt.ls/blob/main/org.eclipse.jdt.ls.core/src/org/eclipse/jdt/ls/core/internal/managers/MavenProjectImporter.java)는 서버 안에서 m2e의 `MavenPlugin.getMavenModelManager()`와 `IProjectConfigurationManager.importProjects()`를 호출한다. [m2e 유지관리자 설명](https://github.com/eclipse-m2e/m2e-core/issues/1913)은 기본/증분 빌드가 fork되지 않아 Eclipse 프로세스 JRE를 쓴다고 명시한다. 공개 [vscode-java 설정 명세](https://github.com/redhat-developer/vscode-java/blob/main/package.json)에는 Gradle 가져오기용 별도 JDK 설정이 있지만 Maven importer JVM 선택 키는 확인되지 않는다. 이 근거로 현재 Rocketbrain의 JDT/m2e 가져오기에 별도 JVM을 지정하는 검증된 경로는 없다.

따라서 Runner JRE 또는 별도의 Maven CLI 사전 실행을 `JDK for importer`로 표시하지 않는다. CLI 사전 실행은 JDT가 실제 사용하는 Maven 모델과 클래스패스를 바꾼다는 증거가 없다.

## 2026-12-06 중간 구현

`Build Tools > Maven > Importing` 페이지는 JDK 출처와 VM 옵션을 Stage/Apply/Cancel 흐름에 연결한다. Apply 전에 설정값을 검증하며, 선택한 JDK와 제한된 JVM 옵션은 실제 JDT LS 실행 인자에 전달된다. JDT의 m2e importer가 그 JVM 안에서 Maven 모델을 구성하므로 Maven Runner JRE와 프로젝트 JDK 선택과는 분리된다. 지원되지 않는 JDK(이 JDT 배포본의 경우 25 미만)나 VM 옵션은 거부한다. 공개 다섯 모듈 Maven 리액터를 선택한 인자로 실행한 실제 JDT에서 프로젝트 탐색과 선언 이동을 검증했다.

이 단계는 **부분 구현**이다. 선택한 JVM은 언어 서버와 importer가 공유하며, IDEA와 같은 importer 전용 프로세스는 없다. Windows 설치본의 Apply/Cancel/재시작과 원본 IDEA 동일 입력 비교는 수행하지 않았다. 기존 `IMPX-138-015`의 완전 수락 및 후속 별도 프로세스 설계는 여전히 열려 있다.

## 독립 구현에 필요한 구조

1. 선택한 JDK의 별도 프로세스에서 Maven 모델을 해석한다. 실행 파일·`JAVA_HOME`·프로세스 JDK 버전을 기록하고 프로젝트의 부모/BOM, 활성 프로필, 모듈, 의존성, 소스/생성 소스, 컴파일 수준, 설정 파일 및 로컬 저장소 결과를 반환한다.
2. JDT가 그 결과를 편집·탐색·디버깅에 실제 사용하는 프로젝트 모델로 받게 한다. 후보 구조는 기존 m2e 가져오기를 해당 프로젝트에서 끄고 검증된 모델로 Eclipse 프로젝트/클래스패스를 별도 저장소에 구성하거나, JDT용 독립 프로젝트 importer를 개발하는 것이다. 둘 다 **설계 후보**이며 현재 동작하거나 원본과 동등하다는 뜻은 아니다. 원본 프로젝트에 `.project`/`.classpath`를 임의로 쓰지 않아야 한다.
3. POM·설정·JDK가 바뀌면 이전 모델을 무효화하고 취소·실패 시 기존 편집 모델을 보존한다. 여러 모듈, 프로필, 생성 소스, 사용자 확장과 긴 경로에서도 모델 출처 및 오류를 표시한다.

## 수락 시험

- 서로 다른 두 JDK에서 활성화되는 Maven 프로필을 가진 소유 합성 프로젝트로 각각의 별도 importer 프로세스 JDK, 의존성 및 소스 루트 차이를 확인한다. JDT 프로젝트 모델의 클래스패스와 Ctrl+클릭 선언 이동이 선택 결과를 따라야 한다.
- 내부 JRE·등록 프로젝트 JDK·`JAVA_HOME` 선택, 잘못된 경로, Apply·Cancel·재가져오기·재시작을 검사한다. Runner JRE와 언어 서버 JDK는 선택 전후 그대로인지 별도 확인한다.
- 다중 모듈 Spring 프로젝트에서 부모/BOM, 생성 소스, 설정 변경 후 재가져오기와 오류 복구를 검사한 뒤 Windows 원본 IDEA와 Rocketbrain 설치본을 같은 입력으로 대조한다.

이 문서는 공개 문서·소스와 Rocketbrain 소스의 계약 조사다. 원본 JetBrains 바이너리·리소스 분석이나 Windows 설치본 입력 시험은 수행하지 않았다.
