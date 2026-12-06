# `IMP-025` Maven 설정 화면별 계약 정정

2026-12-05 기준. 기존 `IMP-025` 한 분기와 `P0-SCREEN-026`의 일곱 수용 관문은 유지한다. 이 문서는 서로 다른 IntelliJ 화면에 있는 조절 항목을 구분한다. 근거는 공개 제품 설명, 공개 Maven/JDT 설정 명세, 현재 Rocketbrain 소스다. 이번 조사에서는 원본 IntelliJ와 Rocketbrain 설치본에 입력하지 않았다.

| 화면 | 공식 문서의 진입·항목 | Rocketbrain 소스 상태 | 원본·설치본 비교 |
| --- | --- | --- | --- |
| 첫 Maven 프로젝트 열기 전 선택적 `Maven Settings` 창 | `File > New Projects Setup > Settings for New Projects > Build Tools > Maven`에서 `Show settings dialog for new Maven projects`를 켠다. 이후 처음 여는 기존 Maven 프로젝트에서 **Local repository**와 **User settings file**을 지정한다. [IntelliJ Maven 도움말](https://www.jetbrains.com/help/idea/2026.3/maven-support.html) | 선택적 창에서 사용자 설정 파일과 로컬 저장소를 받는다. 별도 저장소에만 있는 합성 JAR이 JDT 프로젝트 클래스패스에 포함되고 해당 선언으로 이동하는 실측을 통과했다. | 미관찰 |
| 일반 Maven 설정 | `Settings > Build, Execution, Deployment > Build Tools > Maven`의 **Maven home path**에서 별도 설치 배포판 또는 프로젝트 **Maven wrapper**를 고른다. [IntelliJ Maven 도움말](https://www.jetbrains.com/help/idea/2026.3/maven-support.html) | `rocketbrain.java.mavenDistribution`에서 로컬 배포판 또는 프로젝트 wrapper를 선택해 명시적 빌드 작업에 사용한다. JDT 가져오기에는 선택이 전달되지 않는다. | 미관찰 |
| Maven Runner 설정 | `Settings > Build, Execution, Deployment > Build Tools > Maven > Runner`의 **JRE**에서 Maven 목표 실행용 JDK를 고른다. 기본값은 프로젝트 JDK다. [IntelliJ Maven 도움말](https://www.jetbrains.com/help/idea/2026.3/maven-support.html) | `rocketbrain.java.mavenRunnerJavaHome`이 Java Projects의 Maven 목표 실행 JVM과 `JAVA_HOME`에 연결된다. 빈 값은 프로젝트 JDK를 사용한다. [소스 범위](idea-maven-runner-jre-source-126.md) | 미관찰 |
| Maven 가져오기 상세 설정 | `Settings > Build, Execution, Deployment > Build Tools > Maven > Importing`의 **JDK for importer**는 내부 JRE, 프로젝트 JDK 버전, `JAVA_HOME` 선택을 제공한다. [IntelliJ Maven Importing](https://www.jetbrains.com/help/idea/2026.3/maven-importing.html) | JDT LS 실행 JDK와 프로젝트 JDK 목록은 있으나 Maven 가져오기 전용 JDK 선택은 없다. | 미관찰 |

## 구현 경계

- `src/java/build-import-settings.js`의 Maven 경로는 `maven.userSettings`와 `maven.localRepository`를 경로 검증 후 반환한다. `src/java/project-import-vscode.js`는 두 값을 최종 승인 전까지 보류한다. `src/java/maven-import-settings.js`는 선택한 로컬 저장소를 Maven 설정 XML에 합성하고, `src/java/index.js`·`src/java/runtime.js`가 승인 뒤 JDT LS 설정에 투영한다. `desktop/workbench/rocketbrainTitlebar.ts`의 선택적 창과 Maven 설정 화면도 두 값을 노출한다.
- `src/java/workbench-tasks.js`의 Maven 배포판 선택은 **명시적 빌드 작업**에 한정된다. 이 경로가 JDT LS의 Maven 모델 가져오기 배포판을 선택한다는 근거는 없다.
- [Red Hat Java 확장의 공개 설정 목록](https://github.com/redhat-developer/vscode-java/blob/main/package.json)은 Maven user/global settings 파일을 명시하지만 Maven 가져오기용 별도 home, wrapper, importer JDK, local repository 키를 공개하지 않는다. 이 목록만으로 JDT LS 내부에서 해당 선택이 절대 불가능하다고 단정하지는 않는다. 미확인 키를 서버 설정에 추가해 기능으로 계산하지 않는다.
- [Apache Maven 설정 명세](https://maven.apache.org/settings.html)는 사용자 `settings.xml`의 `<localRepository>`를 규정한다. 소유 JDK 25/JDT LS 1.63.0에서 별도 저장소만 가진 합성 의존성의 프로젝트 클래스패스 편입과 선언 이동을 실측했다. 고정 외부 부모 POM·BOM의 정적 검토는 설정 파일의 저장소가 선택한 물리 저장소와 같은 경우 허용한다. [별도 소스 범위](idea-maven-external-repository-source-20261206.md)는 JDT 가져오기 전체의 동일성을 뜻하지 않는다.

## 다음 증거와 수용 기준

1. **원본 관찰:** 합성 Maven 프로젝트로 세 화면 각각의 진입, 사용 가능 조건, 항목 순서, 취소, 잘못된 경로, 동기화 결과, 재열기를 Craft Anything CLI로 기록한다. 첫 가져오기 창에 별도 Maven home 또는 importer JDK가 실제로 보이는지도 확인한다.
2. **남은 백엔드 실험:** Maven 배포판·wrapper와 importer JDK는 공개 JDT/m2e 계약을 먼저 확인하고, 실제 가져오기 프로세스가 선택한 버전/JDK를 사용한다는 로그 또는 관측값을 확보한다. 사용자 정의 로컬 저장소를 쓰는 외부 Maven 모델 분석도 별도로 검증한다.
3. **설치본 대조:** 같은 합성 프로젝트와 설정으로 Rocketbrain의 해당 화면을 직접 조작한다. 각 화면의 일곱 관문을 원본 결과와 대조하기 전에는 `IMP-025`를 완료로 올리지 않는다. 현재 `IMP-025`는 `source-partial`, 원본 관찰 0, 설치본 동일 조건 관찰 0이다.

이번 정정은 분기를 늘리지 않는다. 가져오기 원장 **26개 분기**, P0 화면 원장 **322개 관문**의 집계는 그대로다.

## 2026-12-06 가져오기 JDK 재감사

[별도 Maven 가져오기 JDK 경로 감사](idea-maven-importer-jdk-gap-127.md)는 현재 JDT LS/m2e 설정과 Rocketbrain 실행 경로에서 Runner JRE 또는 언어 서버 JDK를 가져오기 전용 JDK로 간주할 수 없음을 확인했다. `IMP-025`의 원본·설치본 같은 입력 수락은 여전히 0이다.
