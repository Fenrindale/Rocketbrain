# Desktop 0.464.0: SQLite의 SQL Generator 도구 창

DataGrip 모드의 Database Explorer에서 저장한 SQLite 파일의 스키마, tables·views·virtual tables 폴더, 표, 뷰를 고르고 SQL Scripts ▸ SQL Generator…(Ctrl+Alt+G)를 누르면 아래쪽에 SQL Generator 도구 창이 열리고, 고른 것을 만드는 SQL이 나온다.

## 원본에서 본 것

DataGrip 2026.3(grid-observe, second.sqlite)에서 2026-12-22에 보았다. 다 본 뒤 옵션을 처음 값으로 돌리고, 창을 숨기고, 트리를 접어 second.sqlite를 고른 상태로 두었다. Dump, Save into File, Open in Console, Copy to Clipboard는 누르지 않았다.

- SQL Scripts ▸ SQL Generator…(Ctrl+Alt+G)는 스키마 main, tables·views·virtual tables 폴더, 표, 뷰에서 켜져 있고 데이터 소스 줄에서는 꺼져 있다.
- 아래쪽에 "SQL Generator" 도구 창이 열린다. 머리줄에 Options(⋮)와 Hide가 있다. 왼쪽에 아이콘 탭 두 개(옵션, Dump), 그 옆에 옵션, 가운데에 줄 번호가 있는 편집기, 오른쪽에 세로로 Copy to Clipboard, Save into File, Open in Console이 있다. 창이 열리면 편집기에 캐럿이 간다.
- 옵션 탭: "Generate:" [Creation script completely, Definitions 'as is', Truncate table, Drop objects], "Qualify objects with schema names:" [Auto, Never, Always], "Place constraints:" [Inside column, Inside table, After table], 체크 상자 "Use surrogate (auto-generated) names"(빈), "Regenerate database-provided code"(빈), "Reformat generated code"(체크).
- Truncate table은 Generate 행 하나만 남고, Drop objects는 Generate, Qualify와 "Use IF EXISTS syntax", "Use DROP CASCADE syntax", "Reformat generated code"를 보인다.
- Dump 탭: "Path:" 입력란과 폴더 단추, "Layout:" 콤보(`<unknown>`)와 톱니 단추, "Dump" 단추.
- crate: `create table crate` 다음에 괄호 안의 열. `-- auto-generated definition` 줄은 없다. box: 표, 색인 두 개, 트리거 순서. Definitions 'as is'는 트리거를 뺀다. Truncate table은 `delete` / `from box;`, Drop objects는 `drop table box;`.
- Qualify Always: `create table main.box`, `references main.shelf`, `create index main.box_price` / `on main.box (price desc)`. 트리거 글은 그대로다. Auto는 스키마를 쓰지 않았다.
- Place constraints Inside table: 열 아래의 `references`가 빠지고 키 목록 끝에 `foreign key (shelf_id) references shelf` / `on delete cascade`가 온다. After table: 열만 있는 표, 색인, 키마다 SQLite가 할 수 없다는 주석 한 줄, 외래 키를 더하는 `alter table`, 트리거 순서.
- Use surrogate names는 box에서 글을 바꾸지 않았다. Regenerate database-provided code는 트리거를 원본 글 대신 머리와 빈 본문으로 다시 썼다. Reformat을 끄자 탭 들여쓰기에 열 맞춤이 없어졌다.
- 뷰 ab_view는 파일에 있는 글 그대로다. views 폴더는 두 뷰 다음에 뷰의 트리거가 온다. 스키마 main은 모든 표가 참조 순서로 나온다.
- 도구 창은 트리에서 다른 줄을 골라도 따라가지 않는다. 다른 줄에서 Ctrl+Alt+G를 다시 누르면 글이 바뀐다.
- 한 번 연 뒤에는 도구 창 목록(머리줄의 ⋯)에 Services와 Terminal 사이로 SQL Generator가 생긴다.

## 바뀐 것

- src/db/sql-generator-window-vscode.js, src/db/sql-generator-webview.js: SQL Generator 도구 창. 옵션은 바꿀 때마다 글을 다시 만들고, 다음에 열 때도 남는다. Copy to Clipboard는 글을 클립보드에, Save into File은 고른 .sql 파일에 쓰고, Open in Console은 그 데이터 소스의 새 콘솔에 글을 넣는다. 아무것도 실행하지 않는다.
- src/db/live/sqlite-definition.js: SQL Generator의 글. Creation script completely는 표와 색인, 뷰, 가상 표 다음에 그 트리거를 넣고, Definitions 'as is'는 트리거를 뺀다. Truncate table은 표마다 `delete` / `from`, Drop objects는 뷰 다음에 다른 표를 참조하는 표부터 `drop`. Qualify Always는 만드는 이름과 참조하는 표, 색인이 걸린 표 앞에 스키마를 쓴다. Place constraints는 세 가지 모두 한다.
- src/db/tree-objects-vscode.js: SQL Generator…가 SQLite의 스키마, 폴더, 표, 뷰에서 이 창을 연다. MySQL과 MariaDB는 전의 SQL Generator 그대로다. virtual tables 폴더의 DDL이 일반 표를 내던 것을 고쳤다(폴더가 이름을 넘기지 못했다).
- desktop/workbench/rocketbrainDatabaseTreeMenu.ts, desktop/keyboard-defaults.cjs: 메뉴 행과 Ctrl+Alt+G가 SQLite의 그 줄들에서 켜진다. JDBC 드라이버로 여는 엔진의 줄에서는 꺼진 채다.
- package.json, desktop/workbench/rocketbrainTitlebar.ts, rocketbrainTitlebarMenu.ts: 아래쪽 도구 창 SQL Generator. 한 번 연 뒤에는 View ▸ Tool Windows와 도구 창 목록에 Services 다음으로 나온다.
- src/db/connection-profiles-vscode.js: 0.462.0에서 더한 Preview 글 제공자가 그 기능이 없는 호스트에서 빈 자리를 남겨, 닫을 때 오류가 났다. test/sqlite-dialog-adapter.test.js 하나가 그 뒤로 실패하고 있었다. 실제 앱에는 그 기능이 있어 화면에는 영향이 없었다.

## 원본과 다른 점과 내가 정한 것

- Use surrogate (auto-generated) names, Regenerate database-provided code, Use DROP CASCADE syntax, Reformat generated code는 꺼진 채 보인다. 앞의 둘과 Reformat은 Rocketbrain이 아직 하지 못하고, CASCADE는 SQLite에 없다. Reformat은 체크된 채다. Rocketbrain은 늘 줄을 맞춰 쓴다.
- Dump 탭의 칸과 단추는 모두 꺼져 있다. 원본에서 Dump를 눌러 보지 않았다.
- After table에서 원본은 키마다 같은 주석 한 줄을 쓰고 외래 키 문장을 여러 줄로 끊었다. Rocketbrain은 `-- SQLite cannot add <키> after the table`이라고 어떤 키인지 쓰고, 외래 키 문장은 Inside table과 같은 줄 나눔으로 쓴다.
- 여러 표를 만들 때 트리거는 모두 맨 끝에 둔다. 트리거가 다른 표를 쓸 수 있어서다. 원본의 스키마 글 끝은 보지 않았다.
- Drop objects와 Truncate table의 스키마·폴더 순서, 뷰에 대한 Truncate(글 없음)는 원본에서 보지 않았고 내가 정했다.
- 여러 줄을 고르고 Ctrl+Alt+G를 누르는 것은 보지 않았다. 지금은 누른 줄 하나만 쓴다.
- Save into File의 저장 창 제목과 Open in Console이 여는 콘솔은 원본에서 누르지 않아 내가 정했다.
- 옵션 상자의 도움말 글은 Rocketbrain의 말이다.
- MySQL과 MariaDB의 SQL Generator는 원본의 창을 보지 않아 전의 모양 그대로다.

## 시험

- test/sql-generator-window.test.js: crate와 box의 글이 원본과 같다. 옵션마다 글, 뷰·폴더·스키마의 트리거 순서, 없는 표의 알림. 창은 고른 것의 글을 보이고 옵션을 기억하며, 목록에 없는 값은 받지 않는다. 행과 콤보가 원본 순서이고, 하지 못하는 행은 꺼져 있다. 창의 스크립트가 해석된다.
- test/tree-objects.test.js: SQLite의 표, views, tables, 스키마에서 창이 열리고, Open in Console은 새 콘솔에 글만 넣는다. 열 줄에서는 열리지 않는다.
- test/database-tree-menu.test.js: SQL Generator… 행이 SQLite의 스키마, 폴더, 표, 뷰에서 켜지고 JDBC 줄에서는 꺼진다.
- test/desktop-keyboard-defaults.test.js: Ctrl+Alt+G가 그 줄들에서 SQL Generator를 연다.

## 0.463.0 설치본에서 고친 것

- 0.463.0 설치본에서 Database 탭 Filter의 Data Sources가 체크되어 있어도 데이터 소스 줄이 나오지 않았다. `second`도 `/db.data-sources sec`도 "Nothing found."였다. 창이 보낸 Filter의 종류를 src/navigation.js가 받을 수 있는 종류로 거를 때 data-source가 그 목록에 없었다. 목록에 넣었다. test/search-everywhere-popup.test.js는 이제 이 종류가 저장한 데이터 소스를 찾는 명령까지 가는지 본다(전의 시험은 가짜 응답이 종류를 보지 않아 이것을 놓쳤다).
- 0.463.0 설치본에서 지금 연결한 MariaDB의 줄은 `order rocketbrain_fixture`처럼 데이터 소스 이름 없이 나왔다. SQLite 파일의 줄처럼 뒤에 `[MariaDB 11.4 QA]`를 붙이고, 열과 색인 줄에는 표 이름까지 쓴다(`rocketbrain_fixture.order`). DataGrip 2026.3의 Database 탭에서 Columns를 체크하고 `label`을 찾자 MariaDB 데이터 소스의 열도 `label rocketbrain_fixture.aa_parent9 [fixture.maria]`처럼 나왔다(2026-12-22에 본 뒤 체크를 풀었다. 처음 고칠 때는 SQLite 줄의 모양을 따랐고, 그 뒤에 원본에서 확인했다). 바꾼 곳은 src/navigation.js, src/extension.js다.

## 설치본 결과

0.464.0 설치본을 받아 설치하고 눌러 봤다(2026-12-22).

- Database 모드에서 second.sqlite ▸ main ▸ tables ▸ crate를 고르고 Ctrl+Alt+G: 아래쪽에 SQL Generator 창이 열리고 `create table crate` / `(` / `id    integer` / `primary key,` / `label text` / `);`가 보였다. 옵션은 Creation script completely, Auto, Inside column, 체크 상자 빈/빈/체크(흐림).
- Generate를 Drop objects로: `drop table crate;`. Use IF EXISTS syntax를 켜면 `drop table if exists crate;`, Qualify objects with schema names를 Always로 하면 `drop table if exists main.crate;`. Use DROP CASCADE syntax는 SQLite라 꺼진 채였다. Qualify 목록은 Auto, Never, Always.
- 다른 점: Generate를 Truncate table로 바꾸자 Generate 행만 남고 `delete` / `from main.crate;`가 나왔다. 숨은 Qualify(Always)를 따랐다. 원본 DataGrip 2026.3에서 Qualify를 Always로 두고 Truncate table을 고르면 `delete` / `from crate;`였다(2026-12-22). 0.465.0에서 고쳤다.
- Open in Console: 새 콘솔 `console_6 [second.sqlite]`에 창의 글이 들어갔고 실행되지 않았다.
- 스키마 main에서 Ctrl+Alt+G: 표 전부가 참조하는 표 다음 순서로 나왔다(aa_child, aa_parent, ab_parent…). views 폴더에서는 Ctrl+Alt+G와 오른쪽 메뉴 SQL Scripts ▸ SQL Generator… 둘 다 `CREATE VIEW ab_view AS SELECT id, code FROM ab_child;`. 표 crate의 오른쪽 메뉴 SQL Scripts ▸ SQL Generator…도 그 표의 글을 열었다.
- 검색 창 Database 탭에서 `second`: `second.sqlite` 데이터 소스 줄이 나왔다(0.463.0에서 안 나오던 것). Enter로 `console [second.sqlite]` 콘솔이 앞으로 왔다.
- MariaDB 11.4 QA를 Refresh로 연결하고 `order`: `order rocketbrain_fixture [MariaDB 11.4 QA]`. Filter에서 Columns를 켜고 `department`: `department_id rocketbrain_fixture.active_people [MariaDB 11.4 QA]` 같은 열 줄과 `departments rocketbrain_fixture [MariaDB 11.4 QA]`가 나왔다. 원본의 `label rocketbrain_fixture.aa_parent9 [fixture.maria]`와 같은 꼴이다. Columns는 다시 껐다.
- 창을 쓴 뒤 주 메뉴 View ▸ Tool Windows에 SQL Generator 줄이 Services와 Terminal 사이에 생겼다. 원본 DataGrip도 SQL Generator를 쓴 뒤 같은 자리에 이 줄이 있다(2026-12-22). 그래서 Database 모드의 켜진 행이 하나 늘었다.
- 주 메뉴의 켜진 행은 Java 425개(꺼짐 102), Database 257개(꺼짐 61)다. 두 모드를 합친 켜진 행은 678개로, 원본 메뉴 행 841개의 80.6%다.
