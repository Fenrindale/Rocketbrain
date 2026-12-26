# 0.501.0: 빌드 파일을 고친 뒤의 Sync Changes, SQL 완성

## Sync Changes

`pom.xml`이나 `build.gradle`을 고치면 프로젝트를 다시 읽어야 새 의존성을 쓸 수 있다. 지금까지는 Maven 창의 Reload를 찾아 눌러야 했고, 고친 것이 아직 읽히지 않았다는 표시도 없었다.

이제 빌드 파일이 마지막으로 읽은 것과 달라지면 모든 편집기의 오른쪽 위에 작은 막대가 뜬다.

- 왼쪽 단추는 Sync Maven Changes(Gradle이면 Sync Gradle Changes)다. `Ctrl+Shift+O`도 같은 일을 한다. 저장하지 않은 파일을 먼저 저장하고, 바뀐 빌드 파일의 프로젝트만 다시 읽는다.
- 오른쪽 단추 Hide This Notification은 막대를 치운다. 빌드 파일이 또 바뀌면 다시 뜬다.
- 저장하기 전, 글자를 고치는 동안에도 뜬다. 고친 것을 되돌리면 사라진다. 빈칸과 주석만 바뀐 것은 치지 않는다.
- 다 읽으면 사라지고, 읽지 못하면 이유를 알리고 남는다. Maven 창의 Reload로 읽어도 사라진다.

보는 파일은 Maven의 `pom.xml`과 Gradle의 `build.gradle`, `settings.gradle`(둘 다 `.kts` 포함), `gradle.properties`, `gradle/libs.versions.toml`, `gradle/wrapper/gradle-wrapper.properties`다.

Settings의 Build, Execution, Deployment > Build Tools에 있는 "Sync project after changes in the build scripts"가 이제 듣는다.

- External changes(처음 값): Git이나 다른 프로그램이 고친 것은 누르지 않아도 읽는다. 편집기에서 고친 것이 함께 있으면 누를 때까지 기다린다.
- Any changes: 편집기에서 고친 것도 읽는다.
- 표시를 지우면 단추를 누를 때만 읽는다.

빌드나 다른 읽기가 돌고 있으면 끝난 뒤에 읽는다.

## 원본에서 확인한 것

- 막대에 있는 두 줄과 그 순서, 이름, 키는 IntelliJ IDEA 2026.3에서 읽었다.
- 막대가 고친 파일만이 아니라 프로젝트의 모든 편집기에 뜨는 것, 단추의 이름에 도구의 이름이 들어가는 것은 공개된 IntelliJ Community 소스에서 읽었다. 설정 두 가지의 뜻은 JetBrains 도움말에서 읽었다.
- 막대의 자리와 모양, 숨긴 막대가 언제 돌아오는지, 저절로 읽기까지의 시간은 원본에서 보지 못했다.

## 스스로 정한 것

- 저절로 읽는 것은 바깥에서 고친 뒤 1초, 편집기에서 고친 뒤 3초 동안 아무것도 바뀌지 않았을 때다.
- 단추를 누른 것이 허락이다. Maven 창의 Reload처럼 다시 묻지 않는다. 신뢰하지 않은 폴더에서는 막대가 뜨지 않는다.
- Gradle은 고친 모듈이 아니라 그 빌드 전체를 읽는다.

## 아직 아닌 것

- Database 모드에는 막대가 없다. 그 모드는 Maven과 Gradle 프로젝트를 읽지 않는다.
- `buildSrc`, `.mvn` 폴더, `apply from`으로 부른 다른 스크립트가 바뀐 것은 알리지 않는다.

## 검증

- `test/sync-changes.test.js`: 막대가 뜨고 사라지는 때, 저절로 읽는 때와 기다리는 때. `test/java-build-tool-windows.test.js`: 묻지 않고 읽는 것과 실패. `test/sync-changes-bar.test.js`: 편집기 위의 막대.

## 0.500.0 설치본에서 고친 것

- **Project 창의 Rename이 사용처 사이에 낀 주석을 빠뜨렸다.** Java 엔진은 한 파일의 변경을 첫 자리부터 마지막 자리까지 한 덩어리로 주기도 한다. 그러면 "Search in comments and strings"를 켜도 그 사이의 주석과 문자열은 그대로 남았고, 미리 보기도 그 파일을 한 줄로만 보여 줬다. 이제 덩어리를 낱말로 나눈다. 미리 보기에서 한 자리만 뺄 수도 있다. 편집기에서 하는 Rename은 전부터 그랬다.

## 설치본 결과

설치본 확인 전.
