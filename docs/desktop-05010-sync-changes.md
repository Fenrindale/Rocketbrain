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

## SQL 완성

- **다른 스키마의 이름.** 데이터 소스에 스키마가 여럿이면 테이블 자리와 값 자리의 목록에 그 이름들도 나온다. `다른스키마.`까지 치면 그 스키마의 테이블과 뷰가 나오고, 그 테이블의 별칭 뒤에서는 그 테이블의 컬럼이 나온다. 이름이 같은 테이블이 지금 스키마에 있어도 섞이지 않는다.
- **두 번째 `Ctrl+Space`.** 목록이 열린 채로 한 번 더 누르면 다른 스키마의 테이블까지 넓어진다. 고르면 `스키마.테이블`로 쓴다.
- **내가 만든 함수와 프로시저.** MySQL과 MariaDB에서는 값 자리에 함수가, `CALL` 뒤에 프로시저가 나온다.
- **이름이 겹치는 열.** 두 테이블에 같은 이름의 열이 있으면 `o.id`처럼 테이블까지 쓴다. 소스가 없는 파일에서 여러 스키마에 같은 이름의 테이블이 있으면 `스키마.테이블`로 쓴다.
- **JOIN 조건.** 조건까지 붙인 줄을 고르면 `main.part p on c.id = p.crate_id`처럼 스키마도 함께 쓴다. 전에는 스키마를 뺐다.
- **SQLite의 함수.** 인자 수마다 한 줄씩 나온다. `sqlite_master`와 그 컬럼, 가상 테이블 모듈(`fts5`, `rtree` 같은 것)도 나온다.

Settings의 Editor > General > Code Completion > Popup에서 SQL 줄들이 이제 듣는다.

- Suggest objects from: 지금 스키마만, 지금 범위(처음 값, 다른 스키마는 이름만), 모든 스키마.
- Qualify object with/in: 이름 앞에 스키마, 테이블, 별칭을 언제 쓸지. Schema, Table/View, Table/view alias와 Basic completion, JOIN completion이 듣는다.
- JOIN: 별칭 쓰기, 조건의 두 쪽 바꾸기, 이름이 같은 열로 잇기.
- 별칭: 테이블을 고를 때 함께 넣기, 테이블 뒤에서 제안하기.
- Sort suggestions alphabetically, Insert parentheses automatically when applicable.

MySQL과 MariaDB는 Database Explorer가 이미 읽어 둔 것으로 답하므로 서버에 묻지 않는다. Explorer에 보이는 스키마만 나온다. PostgreSQL 같은 다른 엔진은 콘솔이 스키마 이름을 한 번, 문장에 나온 스키마의 내용을 한 번 읽어 두고 쓴다. 1.5초 안에 답이 없으면 기다리지 않고, 다음 목록에 넣는다.

## 원본에서 확인한 것

- 막대에 있는 두 줄과 그 순서, 이름, 키는 IntelliJ IDEA 2026.3에서 읽었다.
- 막대가 고친 파일만이 아니라 프로젝트의 모든 편집기에 뜨는 것, 단추의 이름에 도구의 이름이 들어가는 것은 공개된 IntelliJ Community 소스에서 읽었다. 설정 두 가지의 뜻은 JetBrains 도움말에서 읽었다.
- 막대의 자리와 모양, 숨긴 막대가 언제 돌아오는지, 저절로 읽기까지의 시간은 원본에서 보지 못했다.

- SQLite 함수의 줄 모양, 모듈과 `sqlite_master`의 자리는 DataGrip 2026.3의 SQLite 콘솔에서 적어 둔 목록과 맞췄다. 우리 함수 이름 가운데 그 목록에 없는 것은 `json_array_insert`와 `jsonb_array_insert`뿐이다. 우리 SQLite가 더 새것이라 있다.
- 설정의 이름, 자리, 처음 값은 전에 DataGrip 2026.3에서 적어 둔 것이고, 뜻은 JetBrains 도움말에서 읽었다. `join` 줄이 스키마까지 쓰는 것은 원본에서 보았다. 두 번째 `Ctrl+Space`가 무엇을 하는지는 도움말에 없고, 원본에서도 보지 못했다.

## 스스로 정한 것

- 저절로 읽는 것은 바깥에서 고친 뒤 1초, 편집기에서 고친 뒤 3초 동안 아무것도 바뀌지 않았을 때다.
- 단추를 누른 것이 허락이다. Maven 창의 Reload처럼 다시 묻지 않는다. 신뢰하지 않은 폴더에서는 막대가 뜨지 않는다.
- Gradle은 고친 모듈이 아니라 그 빌드 전체를 읽는다.

- 열린 목록에서 `Ctrl+Space`를 다시 누르면 다른 스키마의 테이블까지 넓어지게 했다. 넓어진 목록에서 다른 스키마의 테이블은 맨 뒤에 선다. 서버가 자기 일에 쓰는 스키마(`information_schema`, `pg_catalog` 같은 것)는 이름을 직접 쳤을 때만 내용을 보여 준다. 한 번에 읽는 스키마는 12개까지다.
- "The current scope"는 원본에서 `pg_catalog` 같은 시스템 스키마의 것도 넣는다. 여기서는 이름을 칠 때만 넣는다.
- 이름 앞에 무엇을 쓸지는 With의 값과 In의 값 가운데 약한 쪽을 따른다. 도움말에 둘의 관계가 없어 이렇게 정했다.
- SQLite의 `percentile` 함수들과 `geopoly`는 우리 엔진에 있지만 목록에서 뺐다. 원본 목록에 없고, `pid`나 `x` 같은 이름을 치고 Enter를 누르면 그 함수로 바뀌었다.
- 원본의 드라이버에만 있는 함수(`charindex`, `padl` 등)는 넣지 않았다. 우리 콘솔에서 실행되지 않는다.

## 아직 아닌 것

- Database 모드에는 막대가 없다. 그 모드는 Maven과 Gradle 프로젝트를 읽지 않는다.
- `buildSrc`, `.mvn` 폴더, `apply from`으로 부른 다른 스크립트가 바뀐 것은 알리지 않는다.

- 설정 가운데 Match case, Database, Refactoring, Live templates, Drag-n-Drop, 별칭 표(Custom aliases), Additional characters는 아직 꺼져 있다.
- SQL Server에서는 다른 스키마의 이름이 나오지 않는다. 데이터 소스가 없는 SQL 파일에서도 넓어지지 않는다.
- MySQL을 비롯한 다른 엔진의 내장 함수는 인자 목록 없이 `(…)`로 나온다.
- 다른 엔진에서 만든 함수, 시퀀스, 동의어는 나오지 않는다.

## 검증

- `test/sync-changes.test.js`: 막대가 뜨고 사라지는 때, 저절로 읽는 때와 기다리는 때. `test/java-build-tool-windows.test.js`: 묻지 않고 읽는 것과 실패. `test/sync-changes-bar.test.js`: 편집기 위의 막대.
- `test/other-schemas.test.js`: 다른 스키마의 이름과 컬럼, 넓은 목록, 함수와 프로시저, 늦게 온 답. `test/sql-completion-settings.test.js`: 설정마다 목록이 달라지는 것. `test/sql-suggest.test.js`, `test/sql-completion-middle.test.js`: SQLite의 함수.

## 0.500.0 설치본에서 고친 것

- **Project 창의 Rename이 사용처 사이에 낀 주석을 빠뜨렸다.** Java 엔진은 한 파일의 변경을 첫 자리부터 마지막 자리까지 한 덩어리로 주기도 한다. 그러면 "Search in comments and strings"를 켜도 그 사이의 주석과 문자열은 그대로 남았고, 미리 보기도 그 파일을 한 줄로만 보여 줬다. 이제 덩어리를 낱말로 나눈다. 미리 보기에서 한 자리만 뺄 수도 있다. 편집기에서 하는 Rename은 전부터 그랬다.

## 0.501.0 첫 빌드에서 고친 것

첫 빌드를 설치해 눌러 보고 두 가지를 고쳐 다시 빌드했다. 첫 빌드는 릴리스하지 않았다.

- **빌드 파일에 한 글자만 쳐도 물어보지 않고 프로젝트를 읽었다.** 저장된 파일의 첫 변경은 편집기가 "고쳐진 파일"로 표시하기 전에 알려 온다. 그래서 바깥에서 바뀐 것으로 보고 저절로 읽었다. 이제 디스크의 내용과 견줘, 디스크에 없는 변경은 여기서 친 것으로 본다.
- **읽는 도중에 빌드 파일이 또 바뀌면 오류 알림이 떴다.** 잘못된 것이 아니므로 알리지 않는다. 바깥에서 바뀐 것이면 한 번 더 읽고, 친 것이면 막대가 다시 뜬다.

## 설치본 결과

0.501.0 설치본을 받아 설치하고 눌러 봤다(2026-12-27).

- 앱 네 개와 이 PC에 임시로 띄운 MariaDB 서버 두 대로 눌렀다. 첫 빌드에서 두 가지를 찾아 고치고 다시 빌드했다(위). 아래에서 Sync Changes와 메뉴는 고친 빌드로 누른 결과이고, SQL 완성과 Rename은 그 뒤로 코드가 달라지지 않아 첫 빌드로 누른 결과다.
- **Sync Changes**: `pom.xml`에 글자를 치면 막대가 바로 뜨고, 다른 파일을 열어도 남아 있다. 고친 것을 되돌리면 사라지고, 빈칸만 바꾸면 뜨지 않는다. Hide로 치우면 다음 변경 때 다시 뜬다. `Ctrl+Shift+O`를 누르면 파일이 저장되고 프로젝트를 읽는다. 컴파일러 수준을 21에서 11로 바꾸니 약 4초 뒤 엔진이 record를 오류로 표시했다. 다른 프로그램이 21로 되돌려 쓰니 저절로 읽어 약 5초 뒤 오류가 사라졌다.
- **SQL 완성(MariaDB)**: 값 자리와 테이블 자리에 다른 스키마의 이름이 나온다. 두 번째 `Ctrl+Space`에서 그 스키마의 테이블까지 나오고, `shop_test.` 뒤와 그 테이블의 별칭 뒤에서도 맞는 것이 나온다. `CALL` 뒤에는 내가 만든 프로시저가, 값 자리에는 함수가 나온다. JOIN의 조건 줄은 `shop.customers c on o.customer_id = c.id`로 쓰인다. 두 테이블에 있는 열은 `o.id`로 쓰인다.
- **SQL 완성(SQLite)**: `abs(any)`처럼 인자가 보이고, `sqlite_master`와 가상 테이블의 모듈이 나온다.
- **설정**: Code Completion > Popup에서 All available schemas를 고르면 첫 목록부터 넓다. 나머지 열두 설정은 시험으로만 확인했다.
- **Rename**: 클래스의 이름을 바꾸니 두 사용처 사이의 주석과 문자열도 바뀌었고, 미리 보기가 자리를 하나씩 보였다.
- 누르지 못한 것: Gradle 프로젝트의 막대(시험으로만 확인), "Any changes"와 표시를 지운 설정, SQL Server와 Oracle.
- 주 메뉴의 켜진 행은 Java 429개(꺼짐 98), Database 255개(꺼짐 66)다. 두 모드를 합친 켜진 행은 680개로, 원본 메뉴 행 841개의 80.9%다.
