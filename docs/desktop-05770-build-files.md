# 0.577.0 빌드 파일: 완성, Generate, 문제 표시, 모르는 클래스의 의존성 더하기

IntelliJ IDEA 2026.3처럼 `pom.xml`과 `build.gradle`(`.kts`)을 쓸 때 태그와 좌표를 완성하고, 자바 파일의 모르는 클래스에서 바로 의존성을 더한다. 좌표는 모두 이 컴퓨터에 있는 것에서 온다. 완성과 검사와 찾기는 네트워크를 쓰지 않고 Maven이나 Gradle을 켜지 않는다.

## pom.xml

`Ctrl+Space`나 쓰는 동안 저절로 열린다. 끝나지 않은 파일에서도 된다.

- **태그.** 그 자리에 쓸 수 있는 태그만 나오고 이미 있는 것은 빠진다. 닫는 태그까지 들어간다. `dependency`, `plugin`, `parent` 등은 `groupId`와 `artifactId`가 함께 들어가고 다음 목록이 바로 열린다. `<` 없이 이름부터 써도 된다.
- **좌표.** `groupId`, `artifactId`, `version`에 로컬 저장소, 이 프로젝트의 모듈, `dependencyManagement`가 정한 것이 나온다. 고르면 빠진 좌표를 채운다. 이미 적은 것은 바꾸지 않고, 버전이 다른 곳에서 정해져 있으면 버전을 쓰지 않는다.
- **짧은 길.** 빈 `<dependency>` 안에 `guava`처럼 낱말만 쓰고 고르면 좌표 전체가 들어간다.
- **값.** `scope`, `type`, `packaging`, `phase`, 참과 거짓, 플러그인의 `goal`(그 플러그인의 JAR에서 읽는다), 아직 적지 않은 `module` 폴더.
- **속성.** `${`를 쓰면 이 파일과 부모의 속성, `project.*`가 값과 함께 나온다.

### Generate (`Alt+Insert`)

`Code > Generate…`와 편집기 메뉴의 `Generate…`도 같다. 커서가 있는 목록에 넣고, 목록이 없으면 만든다. `Ctrl+Z` 한 번으로 되돌린다.

| 줄 | 하는 일 |
| --- | --- |
| Dependency | Maven Artifact Search 창에서 골라 넣는다 |
| Managed Dependency | `dependencyManagement`가 정한 것 가운데 골라 버전 없이 넣는다. 남은 것이 없으면 흐리다 |
| Dependency Template, Plugin Template, Repository Template | 빈 틀을 넣고 첫 칸에 커서를 둔다 |
| Parent | 프로젝트의 다른 `pom` 모듈을 부모로 적는다. 이미 부모가 있거나 고를 것이 없으면 흐리다 |

### Maven Artifact Search

`Search for artifact`는 좌표의 낱말로, `Search for class`는 JAR에 든 클래스 이름으로 찾는다. 쓰는 동안 `↑`, `↓`로 고르고 `Enter`로 넣는다. `*List`처럼 별표를 쓸 수 있다.

### 표시하는 문제

- 버전이 없고 아무도 정하지 않은 의존성
- 정해지지 않은 속성 `${…}`
- 같은 의존성이 한 목록에 두 번 있는 것(경고)
- `pom.xml`이 없는 `module`

부모나 가져온 버전 목록을 읽지 못했으면 거기에 있을 수 있는 것은 문제라고 하지 않는다.

## build.gradle, build.gradle.kts

- 스크립트의 블록과 그 안의 이름, `repositories`, 의존성 설정(`implementation` 등). 설정은 적용한 플러그인, `configurations`, `sourceSets`를 보고 고른다.
- 의존성 문자열 안의 좌표. Gradle 캐시와 Maven 로컬 저장소에서 온다. `group:`, `name:`, `version:`으로 나눠 쓴 것도 된다.
- `project('…')`의 모듈 이름, Gradle에 든 플러그인 id와 전에 받은 플러그인 id(버전과 함께).

스크립트는 글로만 읽고 실행하지 않는다.

## 모르는 클래스 (`Alt+Enter`)

| 줄 | 나오는 때 |
| --- | --- |
| `Add dependency on module '…'` | 다른 모듈의 소스에 그 public 클래스가 있을 때 |
| `Add '…' to classpath` | 다른 모듈이 쓰는 라이브러리에 있을 때 |
| `Add Maven dependency…`, `Add Gradle dependency…` | 늘. 클래스 이름으로 찾는 창이 열린다 |

- `pom.xml`, `build.gradle`(`.kts`), 모듈 파일(`.iml`) 가운데 그 모듈의 것에 적고, `import`를 더하고, 모듈을 다시 읽는다. 테스트 소스에서는 테스트용으로 적는다.
- 같은 이름의 클래스가 여럿이면 무엇을 import할지 묻는다.
- 모듈을 다시 읽을 때는 평소의 다시 읽기와 똑같이 Maven이나 Gradle이 일한다. 그때 빠진 파일이 있으면 도구가 받으러 갈 수 있다.
- 다시 읽지 못하면 파일은 적어 두고 그렇다고 알린다.

## 신뢰하지 않은 프로젝트

프로젝트 밖은 읽지 않고 아무 파일도 쓰지 않는다. 완성에는 태그, 값, 프로젝트 안의 모듈만 나오고 Generate와 `Alt+Enter`의 세 줄은 되지 않는다.

## 원본과 다른 것

- 한 번도 받지 않은 것은 나오지 않는다. 원본은 저장소의 색인과 인터넷에서도 찾는다.
- 클래스로 찾는 창은 좌표마다 가장 새 버전의 JAR만 본다. 옛 버전에만 있는 클래스는 나오지 않는다.
- 클래스를 처음 찾을 때는 JAR의 목차를 읽느라 기다린다. 만든 컴퓨터에서 JAR 1,223개에 약 10초, 다시 찾을 때 약 0.1초였다. 찾은 것은 그동안 바로 나온다. 읽은 목차는 앱을 닫을 때까지만 기억한다.
- 클래스가 테스트용으로만 들어 있는 모듈의 본 소스에서는 `Add '…' to classpath`가 나오지 않는다. 범위는 빌드 파일에서 바꾼다.
- 엔진이 한 프로젝트로 읽는 `.iml` 모듈들은 서로의 클래스가 이미 보이므로 `Add dependency on module`이 나오지 않는다.
- `.iml` 모듈에는 좌표로 찾는 줄이 없다.

## 되지 않는 것

- `settings.gradle`, `gradle.properties`, 버전 카탈로그(`libs.versions.toml`)의 완성
- 플러그인 `configuration` 안의 완성
- Maven 설치 폴더의 `settings.xml`, `MAVEN_OPTS`, `.mvn`에 적힌 저장소 자리. 사용자의 `settings.xml`과 설정 `rocketbrain.java.maven.localRepository`, `rocketbrain.java.maven.userSettings`는 읽는다.
- `configuration`과 `reporting` 안의 모르는 속성, 널리 쓰는 플러그인이 정하는 이름은 문제로 표시하지 않는다.
- Gradle 스크립트의 문제 표시와 Generate
- 설정 파일이 계산해서 만드는 Gradle 모듈의 이름. 그때는 적지 않고 까닭을 알린다.

## 확인하지 못한 것

원본을 켜서 견주어 보지 않았다. 아래는 제품을 아는 대로 만들었다.

- Generate의 줄과 차례와 흐려지는 때, 창의 제목, `Alt+Enter` 줄의 말과 차례
- `Alt+Enter`로 더할 때 `<scope>compile</scope>`를 적는 것, 새 의존성이 들어가는 자리
- 좌표 목록의 차례와 고른 뒤 다음 목록이 열리는 때

## 설치본 확인

[Windows x64 빌드 53053559590](https://github.com/Fenrindale/Rocketbrain/actions/runs/53053559590)의 격리 설치본과 실제 Java 엔진에서 **20건**을 확인했다. `pom.xml`의 좌표 완성과 문제 표시, Generate의 줄, `build.gradle.kts`의 완성, 없는 클래스의 의존성을 더한 뒤 엔진이 그 클래스를 알아보는 것을 검사했다.

함께 묶어 공개하는 0.573.0부터 0.576.0까지 더하면 **175건**이다. 위의 건수는 모두 이 빌드에서 확인한 것이다.

주 메뉴의 순서, 이름, 단축키와 활성 상태는 0.572.0과 일치했다. Java는 활성 429행·비활성 98행, Database는 활성 260행·비활성 66행이다. 화면에서 도달할 수 없었던 Java의 **Convert Java to Kotlin**은 비활성으로 기록했다.
