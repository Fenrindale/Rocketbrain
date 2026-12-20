# Desktop 0.428.0: 엔진을 따르는 데이터 소스 메뉴

DataGrip 모드 Database Explorer에서 데이터 소스를 오른쪽 클릭하면 나오는 메뉴가 데이터 소스의 엔진을 따른다. SQLite 데이터 소스에는 Introspection Level이 없다. 두 엔진 모두 Navigation 아래에 SQL Scripts와 Object Actions가 있다. SQL Scripts ▸ Run SQL Script…는 SQL 파일을 고르게 하고, 고른 파일을 그 데이터 소스에서 Run 도구 창에 실행한다.

## 원본에서 본 것

DataGrip 2026.3의 격리 프로젝트 grid-observe에서 2026-12-20에 보았다. 메뉴는 읽기만 하고 Escape로 닫았다. Run SQL Script…만 눌렀고, 뜬 파일 창은 취소로 닫았다.

- SQLite 데이터 소스(second.sqlite, observe.sqlite)의 메뉴는 Properties, 구분선, New, Copy/Paste, Refresh, Deactivate, 구분선, Rename…, Move, Set Color, 구분선, Quick Documentation, Compare Schema Structure(꺼짐), Navigation, 구분선, SQL Scripts, Object Actions, Tools, Import/Export, Diagrams, DDL Mapping, 구분선, Diagnostics, 구분선, Remove Data Source… 순이었다. 연결 여부와 관계없이 같았다.
- MariaDB 데이터 소스(fixture.maria)는 Navigation과 SQL Scripts 사이에 구분선으로 둘러싸인 Introspection Level이 더 있었다. 맨 위에는 플러그인을 권하는 "Use MariaDB" 줄과 구분선이 있었다.
- 2026-12-10에 이 메뉴를 기록할 때는 SQL Scripts와 Object Actions가 없었다. 무엇이 달라서 나타났는지는 알 수 없었다.
- SQL Scripts: SQL Generator…(Ctrl+Alt+G, 꺼짐), Generate DDL to Clipboard(Ctrl+Alt+Shift+G), 구분선, Run SQL Script…. Object Actions: Truncate… 한 줄. 두 엔진이 같았다.
- New: SQLite는 Query Console, Query File…, 구분선, Virtual View, 구분선, 데이터 소스 줄들, 구분선, Folder(꺼짐), Driver였다. MariaDB는 Query File… 다음에 Schema, User, Role과 구분선이 더 있었다.
- Import/Export: SQLite는 Import Data from File(s)…와 Dump to DDL Data Source였다. MariaDB는 Dump to DDL Data Source, 구분선, Export with 'mariadb-dump'…, Restore with 'mysql'…였다.
- Introspection Level(MariaDB): Auto select에 체크 표시가 있고, 구분선 아래 Level 1: Names only, Level 2: Skip sources, Level 3: Everything.
- second.sqlite에서 Run SQL Script…를 누르자 Windows 파일 창 "Select Path"(열기, 취소, 파일 형식)가 떴다.

## 바뀐 것

- desktop/workbench/rocketbrainTitlebarMenu.ts: DataGrip 데이터 소스 메뉴에 SQL Scripts와 Object Actions를 Tools 앞에 넣는다. Introspection Level, New의 Schema·User·Role, Import/Export의 Export와 Restore는 SQLite가 아닌 데이터 소스에만, Import Data from File(s)…는 SQLite에만 보인다. New에는 Virtual View 칸이 더해진다. 메뉴 줄에 원본에서 본 체크 표시를 남기는 x를 두고, Introspection Level의 Auto select에 쓴다.
- src/db/sql-run-configurations-vscode.js, package.json: 새 명령 rocketbrain.sql.runScriptOnSource. 데이터 소스 줄에서 SQL 파일을 고르게 하고(Run SQL Script 창), 고른 파일을 그 데이터 소스와 그 데이터 소스가 처음 쓰는 스키마에서 Run 도구 창에 실행한다. 파일 창을 취소하면 아무것도 하지 않는다.

## 원본과 다른 점과 내가 정한 것

- SQLite와 MariaDB만 보았다. 다른 엔진(PostgreSQL 등)의 데이터 소스는 전처럼 MariaDB 기록을 쓴다.
- "Use MariaDB"는 원본이 플러그인을 권할 때만 생기는 줄이라 넣지 않았다.
- Export 줄 이름은 2026-12-10 기록의 'mysqldump'를 그대로 둔다. 이번에는 'mariadb-dump'로 보였는데, 어느 쪽이 무엇을 따르는지 알 수 없었다. 이 줄은 명령이 없어 꺼져 있다.
- SQL Generator…, Generate DDL to Clipboard, Truncate…, Import Data from File(s)…, Schema, User, Role, Virtual View는 데이터 소스 줄에서 할 일이 없어 꺼 둔다. Generate DDL to Clipboard는 클립보드를 쓰는 줄이라 원본에서도 누르지 않았다. Truncate…는 데이터를 지우는 줄이라 누르지 않았다.
- 파일 창의 제목은 원본의 "Select Path"가 아니라 우리 Run SQL Script…의 것("Run SQL Script")이다. 여러 파일을 고를 수 있는지는 원본에서 보지 않았고, 우리 Run SQL Script…처럼 여러 파일을 받는다.
- Move ▸ To Top Level은 원본에서 맨 위 데이터 소스일 때 꺼져 있었다. 이번 단계에서는 바꾸지 않았다.

## 시험

- test/database-source-menu.test.js: SQLite와 MariaDB 데이터 소스 메뉴의 줄과 구분선 순서, New와 Import/Export, Introspection Level의 체크 표시, SQL Scripts와 Object Actions의 줄과 단축키와 명령.
- test/sql-run-configurations.test.js: 데이터 소스 줄의 Run SQL Script…가 데이터 소스를 묻지 않고 파일만 물어 그 데이터 소스에서 실행하는 것, 취소하면 아무것도 하지 않는 것, 없는 데이터 소스에서 알리는 것.

## 설치본 결과

Windows 설치본 0.428.0(커밋 79e2cad8)을 프로필 s160으로 띄워 DataGrip 모드에서 SQLite 데이터 소스 메뉴와 Run SQL Script…를 확인했다.

- DataGrip 모드(qa-0403/dg): Database Explorer에서 spare.sqlite 줄 메뉴는 Properties, 구분선, New, Copy/Paste, Refresh, Deactivate, 구분선, Rename…, Move, Set Color, 구분선, Quick Documentation(꺼짐), Compare Schema Structure(꺼짐), Navigation, 구분선, SQL Scripts, Object Actions, Tools, Import/Export, Diagrams, DDL Mapping, 구분선, Diagnostics, 구분선, Remove Data Source…였다. 원본 SQLite 메뉴와 같은 순서이고 Introspection Level이 없다. Quick Documentation은 원본에서 켜져 있었는데 우리 것은 전부터 꺼져 있다.
- New ▸는 Query Console, Query File…, 구분선, Virtual View(꺼짐), 구분선, 데이터 소스 줄들, DDL Data Source(꺼짐), 구분선, Folder(꺼짐), Driver였다. SQL Scripts ▸는 SQL Generator…(꺼짐), Generate DDL to Clipboard(꺼짐), 구분선, Run SQL Script…. Object Actions ▸는 Truncate…(꺼짐) 한 줄. Import/Export ▸는 Import Data from File(s)…(꺼짐)와 Dump to DDL Data Source(꺼짐)였다.
- SQL Scripts ▸ Run SQL Script…를 누르자 Windows 파일 창 "Run SQL Script"(Run, 취소)가 떴다. SELECT 한 줄만 든 실험 파일을 고르자 Run 도구 창에 그 파일 이름의 탭이 생기고 spare.sqlite (main)에 연결해 문장 하나를 실행했다(1 row). 다시 열어 취소를 누르면 창이 닫히고 아무것도 실행되지 않았다.
- 이 폴더의 데이터 소스는 SQLite 둘뿐이라 MariaDB 데이터 소스의 줄(Introspection Level, New의 Schema·User·Role, Export와 Restore)은 설치본에서 보지 않았다.
- 주 메뉴 세기는 IntelliJ IDEA 424/102, DataGrip 255/64이다(합계 675). DataGrip에서 Window ▸ Active Tool Window의 Close Active Tab과 Hide Bottom Tool Windows가 꺼진 줄로 세어졌다. 둘 다 그때 앞에 있는 도구 창과 그 탭을 따르는 줄로, 이번 단계가 바꾼 데이터 소스 메뉴와는 상관이 없다. 원본에서 켜져 있고 우리 것이 꺼진 줄은 IntelliJ IDEA 36개, DataGrip 27개다.
- 주 메뉴의 켜진 행은 Java 424개(꺼짐 102), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 675개로, 원본 메뉴 행 841개의 80.3%다.
