# Desktop 0.484.0: Dump to DDL Data Source

데이터베이스의 구조를 SQL 파일로 쓴다. Database Explorer에서 데이터 소스, 스키마, 표, 뷰를 오른쪽 클릭하고 Import/Export ▸ Dump to DDL Data Source를 누르면, 이름이 "second.sqlite (DDL)"인 새 DDL Data Source로 Data Sources and Drivers 창이 열린다. 디렉터리를 넣고 OK를 누르면 객체마다 SQL 파일 하나가 써지고, 그 파일들이 DDL Data Source로 Database Explorer에 나온다.

## 원본에서 본 것

DataGrip 2026.3, 2026-12-23, 프로젝트 grid-observe. second.sqlite를 오른쪽 클릭하고 Import/Export ▸ Dump to DDL Data Source를 눌러 창만 읽고 Cancel로 닫았다. 파일은 쓰지 않았다.

- Data Sources and Drivers 창이 새 DDL Data Source "second.sqlite (DDL)"를 고른 채 열린다. Dialect는 SQLite이고, 경고는 "Incomplete configuration: No DDL files specified"다.
- New File Layout 탭: Layout은 File per object by schema and database, File per object by schema and type, File per object by schema(처음 값), File per object with order, File per object. Qualify objects with schema names는 Auto, Never, Always. Place constraints는 Inside column, Inside table, After table. Code style은 Default 하나. 방언이 SQLite이면 Use surrogate (auto-generated) names(꺼짐)가 Regenerate database-provided code(꺼짐)와 Reformat generated code(켜짐) 앞에 있다.
- 각 Layout의 파일 이름은 원본에 설정으로 들어 있는 레이아웃 스크립트를 읽어 알았다. 글은 옮기지 않았다.

OK를 누른 뒤의 일은 보지 않고 [JetBrains 문서](https://www.jetbrains.com/help/datagrip/ddl-data-sources.html)를 따랐다: 고른 디렉터리에 파일이 써지고, 같은 데이터 소스에서 만든 DDL Data Source가 있으면 거기에 쓸지 새로 만들지 고른다.

## 바뀐 것

- src/db/ddl-dump.js: Layout마다의 파일 이름과 차례, 이미 있는 파일과의 비교, 쓰기.
- src/db/tree-objects-vscode.js: 고른 줄의 데이터 소스와 그 안의 객체(`dumpOf`). 글은 SQL Generator가 쓰는 것과 같다.
- src/db/managed-table-definition.js, src/db/object-source-vscode.js: MySQL과 MariaDB 스키마의 표, 뷰, 시퀀스, 프로시저, 함수, 트리거, 이벤트 목록.
- src/db/ddl-sources.js, src/db/connection-profiles-vscode.js, src/extension.js: 창의 세션, 이전에 만든 DDL Data Source 고르기, 진행 표시와 알림.
- desktop/workbench/rocketbrainDatabaseDialogs.ts, desktop/workbench/rocketbrainWorkbench.css: New File Layout 탭.
- desktop/workbench/rocketbrainDatabaseTreeMenu.ts, desktop/workbench/rocketbrainTitlebarMenu.ts: 메뉴의 Dump to DDL Data Source 줄을 켠다.
- src/db/ddl-files.js: 인덱스나 트리거가 표보다 먼저 읽히는 파일에 있어도 그 표에 붙인다.

## 0.483.0 설치본에서 고친 것

- MySQL이나 MariaDB를 연결하면 데이터 소스가 없는 SQL 파일에서 DDL Data Source의 표에 "Table … is not in the visible catalog."라는 경고가 잘못 붙었다(src/db/sql-vscode.js).
- 도구 모음의 Data Sources…가 고른 데이터 소스로 열리지 않았다(src/db/connection-profiles-vscode.js).
- `create view … as select c.label`의 열에서 정의로 가지 않았다(src/db/ddl-sources.js).

## 내가 정한 것과 남은 것

- 이미 있는 파일의 글이 다르면 "N files in … will be replaced."라고 묻고, Replace를 눌러야 바꾼다. 글이 같은 파일은 건드리지 않는다.
- 데이터베이스에서 없어진 객체의 파일은 지우지 않는다. 그래서 두 번째로 쓴 뒤에는 없어진 표가 DDL Data Source에 남아 있을 수 있다.
- SQLite의 인덱스와 트리거는 표의 파일에 함께 쓴다. MySQL과 MariaDB의 트리거와 이벤트는 파일이 따로다.
- PostgreSQL, Oracle처럼 JDBC로 연결하는 데이터 소스는 표만 쓴다. 뷰의 수는 알림에 적는다.
- MySQL과 MariaDB의 데이터 소스는 Database Explorer에 연결되어 있어야 하고, 트리에 보이는 스키마만 쓴다.
- Auto는 SQLite에서 스키마 이름을 쓰지 않고, MySQL과 MariaDB에서는 쓴다.
- Place constraints는 SQLite에서만 켜진다. After table을 고르면 SQLite가 나중에 더할 수 없는 기본 키는 주석으로 남는다.
- 파일 이름에 쓸 수 없는 글자는 `_`로 바꾼다. 이름이 겹치면 뒤에 번호를 붙인다.
- Code style, 세 확인란, Default schemas/databases는 보이기만 한다. DDL Mappings와 Files Scope는 아직 없다.

## 시험

- test/ddl-dump.test.js: Layout마다의 파일 이름과 차례, 안전한 이름, 실제 SQLite 파일을 쓴 뒤 다시 읽어 데이터베이스와 견주기, 두 번째 쓰기와 바뀐 파일, 표 하나만 쓰기, 디렉터리가 없을 때.
- test/ddl-dump.integration.test.js: 실제 MariaDB 스키마를 쓴 뒤 다시 읽어 표, 열, 키, 외래 키, 인덱스, 트리거, 뷰를 서버와 견준다. ROCKETBRAIN_DDL_DUMP_LIVE=1로 돌린다(2026-12-23 통과).
- test/ddl-data-source.test.js: New File Layout의 고를 것들과 처음 값, 뷰의 질의에 든 열, 연결된 데이터베이스에 없는 표를 아는 것, 표보다 먼저 나온 인덱스.

## 설치본 결과

0.484.0 설치본을 받아 설치하고 눌러 봤다(2026-12-23).

- second.sqlite를 오른쪽 클릭하고 Import/Export ▸ Dump to DDL Data Source를 누르자 "second.sqlite (DDL)"를 고른 창이 열렸다. Dialect는 SQLite, 경고는 "Incomplete configuration: No DDL files specified"로 원본에서 본 것과 같다. New File Layout 탭의 차례와 처음 값도 같았다.
- 폴더를 넣고 OK를 누르자 표 여덟과 뷰 하나가 `main/crate.sql` 같은 파일 아홉으로 써지고, "9 files of second.sqlite are in …"라는 알림과 함께 `second.sqlite (DDL)`이 Database Explorer에 나왔다.
- 같은 데이터 소스에서 다시 누르자 "second.sqlite (DDL)"과 "New DDL Data Source…"를 고르는 목록이 나왔다. 내가 고친 파일 하나가 있을 때는 "1 file in … will be replaced."라고 물었고, Cancel은 파일을 그대로 두고 Replace는 바꿨다.
- 연결한 MariaDB 11.4를 File per object by schema and type으로 쓰자 표 일곱, 뷰, 프로시저, 트리거가 `rocketbrain_fixture/table/people.sql`처럼 종류별 폴더에 파일 열로 써졌다. `MariaDB 11.4 QA (DDL)`의 `people`에는 열 열과 키 둘이 있었다.
- MariaDB를 연결한 채 데이터 소스가 없는 SQL 파일을 열자, DDL Data Source에 있는 `crate`에는 경고가 없고 없는 표에는 있었다. `create view … as select c.label`의 `label`에서 `crate.sql`의 그 열로 갔다.
- 도구 모음의 Data Sources…는 고른 second.sqlite로 열렸다.
- 메뉴 줄 수는 0.483.0과 같다. Dump to DDL Data Source는 오른쪽 클릭 메뉴의 줄이라 주 메뉴의 수에 들지 않는다.
- PostgreSQL이나 Oracle 데이터 소스는 설치본에서 눌러 보지 않았다.
- 주 메뉴의 켜진 행은 Java 425개(꺼짐 102), Database 254개(꺼짐 68)다. 두 모드를 합친 켜진 행은 675개로, 원본 메뉴 행 841개의 80.3%다.
