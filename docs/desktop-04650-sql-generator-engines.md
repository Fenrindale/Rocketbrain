# Desktop 0.465.0: MySQL, MariaDB와 JDBC 엔진의 SQL Generator

0.464.0의 SQL Generator 도구 창이 이제 SQLite 말고도 지금 연결한 MySQL·MariaDB 데이터베이스와 JDBC 드라이버로 여는 엔진(PostgreSQL, SQL Server, Oracle 등)의 스키마, tables·views 폴더, 표, 뷰에서 열린다. 전에는 MySQL과 MariaDB가 따로 된 빠른 선택 목록을 썼고, JDBC 엔진에서는 행이 꺼져 있었다.

## 원본에서 본 것

도구 창의 배치, 옵션, 누름 단추는 DataGrip 2026.3에서 SQLite로 본 것이다(docs/desktop-04640-sql-generator.md). 원본의 MySQL·MariaDB 데이터 소스(fixture.maria)에서는 SQL Generator를 열지 않았다. 그 데이터 소스는 비밀번호가 주소에 들어 있어 건드리지 않는다. 그래서 MySQL과 JDBC 엔진에서 나오는 글은 아래처럼 Rocketbrain에 이미 있는 글을 쓴다.

## 바뀐 것

- src/db/tree-objects-vscode.js: SQL Generator…가 MySQL·MariaDB와 JDBC 엔진의 줄에서도 도구 창을 연다. Creation script completely는 Generate DDL과 같은 글, Definitions 'as is'는 서버가 SHOW CREATE로 주는 글(MySQL·MariaDB만), Truncate table은 Truncate… 창의 `truncate table` 문, Drop objects는 Drop… 창의 문이다. Drop objects는 뷰, 다른 표를 참조하는 표, 참조되는 표, 루틴 순서로 쓴다. Truncate table도 참조하는 표를 먼저 비운다.
- src/db/managed-table-definition.js, src/db/tree-objects-vscode.js: Qualify objects with schema names가 MySQL과 JDBC 엔진의 글에도 듣는다. Auto는 Generate DDL과 같다. 표 하나는 스키마를 붙이고 스키마나 폴더의 개체에는 붙이지 않는다.
- src/db/sql-generator-window-vscode.js, src/db/sql-generator-webview.js: 창이 엔진마다 할 수 있는 것만 켠다. MySQL·MariaDB와 JDBC 엔진에서는 Use DROP CASCADE syntax가 동작하고 Place constraints는 꺼진다. JDBC 엔진에서는 Definitions 'as is'가 꺼진다. 고른 옵션은 그대로 저장해 두고, 그 엔진이 못 하는 것만 이번 글에서 첫 선택으로 바꾼다.
- desktop/workbench/rocketbrainDatabaseTreeMenu.ts, desktop/keyboard-defaults.cjs: SQL Scripts ▸ SQL Generator…와 Ctrl+Alt+G가 MySQL·MariaDB의 스키마와 폴더, JDBC 엔진의 줄에서도 켜진다. 연결한 것이 아닌 다른 스키마의 줄에서는 꺼진 채다. 전의 빠른 선택 목록으로 가던 Ctrl+Alt+G는 지웠다.
- desktop/workbench/rocketbrainTitlebar.ts: Find Action의 SQL Generator가 Database Explorer에서 고른 줄의 도구 창을 연다.

## 원본과 다른 점과 내가 정한 것

- MySQL·MariaDB와 JDBC 엔진의 글은 원본의 SQL Generator에서 보지 않았다. Generate DDL, Truncate…, Drop…의 글은 앞서 DataGrip에서 MariaDB와 SQLite로 본 모양을 따른다(src/db/tree-objects.js 첫머리).
- Place constraints는 MySQL·MariaDB와 JDBC 엔진에서 꺼 두었다. 그 글은 늘 Generate DDL처럼 키를 놓는다. 꺼진 콤보에는 Inside column이 보인다.
- Auto에서 SQLite는 원본대로 스키마를 쓰지 않는다. MySQL·MariaDB와 JDBC 엔진은 Generate DDL의 규칙을 따른다.
- 스키마 줄의 Drop objects는 `drop schema`가 아니라 그 안의 개체를 하나씩 지우는 문이다. SQLite와 같다.
- JDBC 드라이버는 개체의 원래 글을 주지 않아 Definitions 'as is'가 없다. 뷰의 정의도 주지 않아 뷰나 views 폴더의 Creation script completely는 그렇다고 알린다. Truncate table과 Drop objects는 된다.
- MySQL은 `drop table … cascade`를 받지만 아무 일도 하지 않는다. 체크 상자는 그대로 글에 쓴다.

## 시험

- test/tree-objects.test.js: MariaDB의 표, 스키마, 폴더와 PostgreSQL의 표, 스키마에서 창이 열리고, 옵션마다 글이 원하는 순서와 이름으로 나온다. JDBC 엔진의 Definitions 'as is'는 이유를 말한다.
- test/sql-generator-window.test.js: 엔진이 못 하는 선택은 첫 선택으로 바꿔 묻고 꺼진 채 보이며, 저장한 옵션은 다음 개체에 다시 쓴다.
- test/database-tree-menu.test.js, test/desktop-keyboard-defaults.test.js: 메뉴 행과 Ctrl+Alt+G가 MySQL·MariaDB와 JDBC 엔진의 그 줄들에서 켜지고, 다른 스키마의 줄에서는 꺼진다.

## 0.464.0 설치본에서 고친 것

- SQL Generator의 Truncate table이 숨은 Qualify objects with schema names를 따라, Always를 고른 뒤에는 `delete` / `from main.crate;`를 썼다. DataGrip 2026.3은 Qualify를 Always로 두고 Truncate table을 골라도 `delete` / `from crate;`를 썼다(2026-12-22). 이제 Truncate table은 Auto처럼 이름을 쓰고, 다른 Generate로 돌아가면 고른 Qualify가 다시 듣는다. src/db/sql-generator-window-vscode.js, test/sql-generator-window.test.js.

## 설치본 결과

0.465.0 설치본을 받아 설치하고 눌러 봤다(2026-12-22).

- Database 모드에서 MariaDB 11.4 QA를 Refresh로 연결하고 rocketbrain_fixture ▸ tables ▸ departments를 골라 Ctrl+Alt+G: 아래쪽 SQL Generator 창에 `create table rocketbrain_fixture.departments` / `(` / `id   int         not null` / `primary key,` / `name varchar(80) not null` / `);`가 나왔다. Place constraints는 꺼져 있었다.
- Definitions 'as is': 서버의 `CREATE TABLE \`departments\` (` … `) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;`. Truncate table: `truncate table departments;`. Drop objects: `drop table departments;`, Use IF EXISTS syntax와 Use DROP CASCADE syntax가 켜져 있었다.
- 두 체크 상자를 켜고 Qualify objects with schema names를 Always로: `drop table if exists rocketbrain_fixture.departments cascade;`. 그 상태로 Truncate table로 바꾸면 `truncate table departments;`로 스키마를 붙이지 않았다.
- 스키마 rocketbrain_fixture에서 Ctrl+Alt+G: audit_probe, departments, memberships… 표마다 스키마 없는 `create table`이 이어졌다.
- 0.464.0에서 고친 것: second.sqlite의 crate에서 Qualify를 Always로 두고 Truncate table을 고르면 이제 `delete` / `from crate;`다. Drop objects로 돌아가면 Always가 다시 들어 `drop table main.crate;`다. 옵션은 기본값으로 돌려 두었다.
- 주 메뉴의 켜진 행은 Java 425개(꺼짐 102), Database 257개(꺼짐 61)다. 두 모드를 합친 켜진 행은 678개로, 원본 메뉴 행 841개의 80.6%다.
