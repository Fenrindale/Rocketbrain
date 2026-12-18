# Desktop 0.337.0 New Project와 New Module 창

File ▸ New ▸ Project…와 Module…이 원본처럼 왼쪽에 종류 목록, 오른쪽에 칸이 있는 한 창으로 열린다. 이전의 New Project 창과 확인 단계, New Module의 입력 상자 몇 개를 이어서 묻던 흐름은 없앴다.

## 원본 기록

IntelliJ IDEA 2026.3에서 File ▸ New ▸ Project…와 Module…을 열어 창의 크기, 칸의 자리, 종류마다 바뀌는 칸, JDK 목록, 잘못된 이름에 뜨는 말풍선을 적었다. Create와 Next는 파일을 만들기 때문에 누르지 않았다. 격리본에는 Ultimate 라이선스가 없어서 Spring Boot 창은 JetBrains의 공개 도움말 그림에서 칸의 배치만 보았다. 기록은 `_local/qa-0337/observed.md`에 있다.

## 바뀐 것

| 자리 | 동작 |
| --- | --- |
| 창 | 784x709 창이다. 왼쪽 240 폭에 찾기 칸, "New Project"(Java, Kotlin, Groovy, Empty Project), "Generators", 저장한 템플릿이 있으면 "Templates"가 있다. 찾기에 글을 넣으면 맞는 줄만 남고 첫 줄이 골라진다. 아래에 More via plugins…가 있다 |
| Java, Kotlin, Groovy | Name, Location과 그 아래 "Project will be created in: …", Create Git repository, Build system(IntelliJ, Maven, Gradle), JDK, Gradle이면 Gradle DSL, Groovy면 Groovy SDK, Add sample code, Kotlin이면 Use compact project structure, 접힌 Advanced Settings |
| Advanced Settings | IntelliJ는 Module name, Content root, Module file location. Maven은 GroupId, ArtifactId. Gradle은 Gradle distribution, Gradle version과 Auto-select, Use these settings for future projects, GroupId, ArtifactId |
| JDK 목록 | "Registered JDKs" 아래 JDK들, 선, Download JDK…, Add JDK from Disk…. New Module에서는 맨 위가 "Project JDK"다 |
| 말풍선 | 빈 칸은 빨간 테두리와 "Field must be set", 폴더 이름이 될 수 없는 이름도 빨간 말풍선이다. Maven과 Gradle에서는 라틴 글자, 숫자, '_', '-', '.'만 된다. 이미 파일이 있는 폴더는 노란 말풍선이고 그래도 만들 수 있다. Create 단추는 늘 켜져 있고, 누르면 첫 잘못된 칸으로 간다 |
| Empty Project | 설명 한 줄, Name, Location, Git |
| Spring Boot | 첫 쪽은 Server URL, Name, Location, Git, Language, Type, Group, Artifact, Package name, JDK, Java, Packaging, Configuration이고 단추는 Next다. 둘째 쪽은 Spring Boot 판, 묶음별 의존성 나무, 고른 것의 설명, Added dependencies 목록이다. 이 쪽을 처음 열 때에만 Server URL의 서비스에 묻는다 |
| Create | 고른 폴더에 파일을 쓰고 이미 있는 파일은 건드리지 않는다. Gradle 프로젝트에는 앱에 들어 있는 Gradle 9.9.4 wrapper(gradlew, gradlew.bat, gradle-wrapper.jar)가 복사된다. 열린 프로젝트가 있으면 이 창과 새 창 중 어디에서 열지 묻는다 |
| New Module | 같은 창에서 Git 상자와 Empty Project가 빠진다. 프로젝트 창에서 고른 폴더 아래에서 시작하고, Maven 부모의 `<modules>`, Gradle 빌드의 settings 파일, 또는 `.idea/modules.xml`에 새 모듈을 적는다. 부모 파일이 편집기에 열려 있으면 편집기에서 바꾸고 저장하므로 되돌리기가 된다 |

원본처럼 New Project의 Spring Boot를 뺀 Generators 줄(Maven Archetype, JavaFX, Quarkus, Micronaut, Jakarta EE, Ktor, HTML, React, Express, Angular CLI, Vue.js, Vite, Nuxt)은 자리는 있지만 흐리게 꺼져 있다.

## 스스로 정한 것

원본에서 보지 못했거나 Rocketbrain에 맞춰 정한 동작이다.

- Generators 목록은 공개 도움말의 Ultimate 순서를 따랐다. 격리본의 목록은 설치된 플러그인에 따라 다섯 줄뿐이었다.
- 저장한 프로젝트 템플릿은 목록 끝의 "Templates" 묶음에 나온다. 고르면 Name과 Location만 묻는다.
- Kotlin과 Groovy에서는 IntelliJ 빌드 단추가 꺼지고 Maven으로 바뀐다. 이 둘의 IntelliJ 빌드는 아직 쓰지 못한다.
- New Module의 Parent 칸은 Advanced Settings 안에 두었다. 격리본 프로젝트에는 Maven이나 Gradle 모듈이 없어서 원본의 자리를 보지 못했다. 부모를 고르면 Location이 그 폴더로 바뀐다(직접 고친 Location은 그대로 둔다).
- New Project의 Content root와 Module file location은 Location을 따라가고 꺼져 있다.
- Gradle distribution은 Wrapper뿐이다. Gradle version을 고르면 다음 프로젝트에도 그 판이 나온다.
- New Project로 만든 프로젝트는 묻지 않고 신뢰한다. 열 창을 묻는 질문은 설정 `rocketbrain.java.openProjectIn`이 ask일 때만 나온다.
- 만들면서 고른 JDK는 그 폴더에 기억되었다가 새 창이 프로젝트를 열 때 프로젝트 JDK가 된다.
- IntelliJ 빌드 모듈에는 자바 엔진이 읽는 `.project`와 `.classpath`를 함께 쓴다. 모듈이 생기는 프로젝트 폴더에도 같은 두 파일을 쓴다(빌드 파일이 없을 때만).
- 모듈을 만든 뒤 창은 바로 닫히고, 자바 엔진은 그 뒤에 부모를 다시 읽는다. 읽지 못하면 경고로 알린다.
- Kotlin 멀티플랫폼 안내 글은 넣지 않았다.
- Spring Boot 창의 칸과 문구는 공개 도움말 그림의 배치만 따랐고, 설명은 Rocketbrain의 말이다.
- 만드는 동안 창은 입력을 받지 않는다. Escape를 누르면 만들기를 멈추고 이미 쓴 파일을 지운다.

## 원본과 다른 점

- Maven Archetype, JavaFX와 다른 Generators 줄은 아직 쓸 수 없다.
- 원본의 Create는 누르지 않았기 때문에, 만든 뒤에 원본이 여는 창과 알림은 비교하지 못했다.
- 샘플 코드와 빌드 파일의 글은 Rocketbrain의 것이다. 원본이 넣는 JUnit, Kotlin, Groovy 판과 다를 수 있다.
- 원본의 Gradle version 목록은 9.8.0을 보였다. Rocketbrain은 앱에 넣은 9.9.4 wrapper를 쓴다.

## 시험

- `test/desktop-project-wizard.test.js`: 브라우저에서 창의 목록, 칸, JDK 목록, 말풍선, Create가 넘기는 값, New Module의 Project JDK와 Parent, Spring Boot 두 쪽.
- `src/java/new-project-core.test.js`: 종류와 빌드 시스템마다 쓰는 파일, 이미 있는 파일을 남기는 것, 실패하거나 멈추면 쓴 것만 지우는 것, Git.
- `src/java/new-project-vscode.test.js`: 창이 여는 값, 폴더 확인, Add JDK from Disk, Spring Boot 메타데이터, Create와 Cancel, 기억한 JDK.
- `test/new-module-core.test.js`, `test/new-module-vscode.test.js`: Maven `<modules>`, Gradle settings, `.idea/modules.xml`, 바뀐 부모 파일, 편집기에 열린 부모 파일, 엔진이 다시 읽는 것.
- `test/bundled-java-engine.test.js`: 앱에 넣는 Gradle wrapper 파일의 고정 해시와 줄 끝.

시험을 한꺼번에 돌렸을 때(커밋 bb9e5181) 6,314개 가운데 5,813개가 통과하고 498개는 조건이 맞지 않아 건너뛰었다. 실패한 둘과 멈춘 하나는 모두 Git 창 시험이 시간을 넘긴 것이고, 그 파일만 다시 돌리면 11개가 다 통과한다.

## 설치본 결과

설치한 0.337.0(커밋 bb9e5181)에서 시험용 프로젝트로 확인했다.

- File ▸ New 아래에 Module…이 생겼고, Project…와 Module…이 새 창을 열었다. 창은 784x709이고 마지막에 고른 종류가 골라진 채 열렸다.
- JDK 목록은 칸 바로 아래에 Registered JDKs, JDK, 선, Download JDK…, Add JDK from Disk… 순서로 열렸다. 찾기 칸에 gr을 넣으니 Groovy만 남고 골라졌다.
- Name을 비우니 빨간 말풍선 "Field must be set"이, a?b를 넣으니 폴더 이름이 될 수 없다는 말풍선이 나왔다. 파일이 있는 폴더를 고르니 노란 말풍선 "Directory again is not empty in this location"이 나왔다.
- `_local`의 빈 폴더에 IntelliJ 빌드 Java 프로젝트, Gradle(Kotlin DSL) Java 프로젝트, Empty Project를 만들었다. Gradle 프로젝트에는 gradlew, CRLF로 된 gradlew.bat, 고정한 해시와 같은 gradle-wrapper.jar와 9.9.4를 가리키는 wrapper 속성이 들어갔다. 만든 뒤 열 창을 묻는 질문은 Cancel로 닫아서 프로젝트를 열지 않았다.
- New Module로 시험 프로젝트에 IntelliJ 빌드 모듈을 만들었다. 모듈 폴더에 .iml, `.project`, `.classpath`, src/Main.java가 생기고 `.idea/modules.xml`에 한 줄이 생겼다. 자바 엔진이 곧바로 Main을 컴파일했다. 시험 뒤 모듈과 modules.xml은 프로젝트 밖으로 옮겼다.
- Spring Boot는 Server URL을 이 컴퓨터의 시험 서버로 바꾸어 열었다. 메타데이터를 받지 못했다는 안내와 Retry가 나왔다. 바깥 서비스에는 묻지 않았다.
- 주 메뉴의 켜진 행은 Java 416개(꺼짐 110), Database 247개(꺼짐 72)다. Test History 아래의 실행 다섯 줄을 한 행으로 세면 841행 가운데 659행, 78.4%다. 새로 켜진 행은 File ▸ New ▸ Module…이다.

누르지 않은 것: Download JDK…, Add JDK from Disk…의 폴더 고르기 창, 실제 Spring Initializr와 Spring Boot 둘째 쪽, Maven과 Gradle 모듈(의존성을 내려받기 때문이다), 만든 프로젝트를 이 창이나 새 창에서 여는 것.

설치본에서 찾은 다른 점은 다음 판에서 고친다.

- Advanced Settings의 Module name, Content root, Module file location, ArtifactId가 Name을 따라 바뀌지 않았다. 만든 파일의 이름은 맞았다.
- New Module의 JDK 칸이 프로젝트 JDK를 찾지 못하고 늘 `<No SDK>`로 나왔다. 확장이 넘긴 값의 모양이 창이 읽는 것과 달랐다.
- Advanced Settings의 ? 표시가 칸 뒤에 있었다. 원본은 이름 바로 뒤에 두고 칸을 그만큼 앞에서 시작한다.
