# Desktop 0.483.0: DDL Data Source의 이름을 SQL 편집기에서 쓰기

SQL 파일을 쓸 때 DDL Data Source의 표, 뷰, 열이 자동 완성에 나오고, Ctrl+B가 그 이름을 만든 파일로 간다. DDL Data Source의 줄에는 오른쪽 클릭 메뉴와 단축키가 생겼고, Refresh가 파일을 다시 읽는다.

## 원본에서 본 것

- [JetBrains 문서](https://www.jetbrains.com/help/datagrip/ddl-data-sources.html): DDL Data Source의 파일들이 만드는 표와 열을 편집기에서 쓸 수 있다. 어떤 파일에서 어느 데이터 소스의 이름을 쓰는지는 그 쪽에 없다.
- DataGrip 2026.3, 2026-12-23: Database Explorer에서 second.sqlite를 고르고 도구 모음의 Data Sources…를 누르자, Data Sources and Drivers 창이 second.sqlite를 고른 채 열렸다. 창은 Cancel로 닫았다.
- DDL Data Source 줄의 오른쪽 클릭 메뉴는 보지 않았다. 원본에 데이터 소스를 만들지 않기로 했기 때문이다.

## 바뀐 것

- src/db/ddl-sources.js: SQL 파일의 완성과 이동(`createDdlNames`), 다시 읽기, Properties, Duplicate, Remove, Go to DDL.
- src/db/ddl-files.js: 열도 파일 안의 자리를 안다. 트리의 열을 두 번 누르면 그 열로 간다.
- src/db/connection-profiles-vscode.js: 창을 고른 데이터 소스로 연다. 다른 종류의 데이터 소스도 같다. 고른 줄이 DDL Data Source의 무엇인지 문맥 키 `rocketbrain.db.ddlRow`로 알린다.
- src/db/database-explorer-actions-vscode.js, src/db/tree-objects-vscode.js: Refresh와 DDL 단추가 DDL Data Source의 줄에서도 일한다.
- desktop/workbench/rocketbrainDatabaseTreeMenu.ts, desktop/keyboard-defaults.cjs, desktop/workbench/rocketbrainTitlebar.ts: 오른쪽 클릭 메뉴, 단축키(Ctrl+F5, Ctrl+B, Ctrl+Alt+Shift+S, Ctrl+D, Delete), 도구 모음의 DDL 단추.
- src/extension.js: 파일의 SQL 방언을 넘긴다.

## 0.482.0 설치본에서 고친 것

- DDL Data Source를 고르고 Refresh를 누르면 오류가 나오고 다시 읽지 않았다.
- 도구 모음의 Data Sources…가 고른 데이터 소스가 아니라 첫 데이터 소스로 열렸다.
- 창의 탭 줄이 너무 높았다(desktop/workbench/rocketbrainWorkbench.css).
- 줄에 오른쪽 클릭 메뉴가 없었다.

## 내가 정한 것과 남은 것

- 어떤 DDL Data Source에 든 파일은 그 데이터 소스의 이름만 쓴다. 다른 SQL 파일은 모든 DDL Data Source의 이름을 쓴다. 쿼리 콘솔과 데이터 소스가 붙은 파일은 전처럼 자기 데이터 소스만 쓴다.
- 같은 이름이 여러 데이터 소스에 있으면 Ctrl+B가 모두 보인다.
- 메뉴에는 DDL Data Source에서 할 수 있는 줄만, 다른 데이터 소스의 메뉴와 같은 이름과 단축키로 둔다: Properties, New, Duplicate, Refresh, Remove Data Source…. 표, 뷰, 열에는 Refresh와 Go to DDL. 원본의 줄과 다를 수 있다.
- Remove는 데이터 소스만 지우고 SQL 파일은 그대로 둔다.
- `insert`, `update`, `references`, `create index … on` 같은 문장에서는 표 이름만 찾아간다. 열은 SELECT 문에서만 찾아간다.
- 없는 표와 열을 이 데이터 소스에 견주어 알려 주지는 않는다. New File Layout, Files Scope, DDL Mappings, Dump to DDL Data Source도 아직 없다.

## 시험

- test/ddl-data-source.test.js: 데이터 소스에 든 파일과 아닌 파일의 완성, 별칭 뒤의 열, 표·열·`references`·`insert`에서 가는 자리, 자기 데이터 소스가 있는 파일, Auto sync를 끈 뒤의 다시 읽기, 줄의 명령.
- test/database-tree-menu.test.js: 메뉴의 줄과 단축키, 다른 메뉴와 겹치지 않는 것.
- test/sqlite-dialog-adapter.test.js: 고른 줄의 데이터 소스로 열리는 창.

## 설치본 결과

0.483.0 설치본을 받아 설치하고 눌러 봤다(2026-12-23).

- 시험 폴더로 만든 DDL Data Source `shop ddl`(SQLite, Auto sync 끔)로 확인했다. 창의 탭 줄은 낮아졌다.
- 파일을 새로 만든 뒤 표에서 Ctrl+F5를 누르거나 데이터 소스를 고르고 도구 모음의 Refresh를 누르자 새 표가 나왔다.
- 데이터 소스의 오른쪽 클릭 메뉴는 Properties, New, Copy/Paste, Refresh, Remove Data Source…, 표의 메뉴는 Refresh와 Navigation이었다. 표에서 Ctrl+B는 `create table crate`로, 열을 고르고 누른 도구 모음의 DDL은 그 열의 줄로 갔다.
- Ctrl+Alt+Shift+S와 File ▸ Data Sources…는 `shop ddl`을 고른 채 창을 열었다. Delete는 "Remove shop ddl? Its SQL files stay."를 묻고, Remove 뒤에 데이터 소스만 없어지고 SQL 파일은 남았다.
- 데이터 소스에 들지 않은 SQL 파일에서 `from crate c`의 `c.` 뒤에 `id`, `label`, `weight`가, `from` 뒤에 표 여섯과 뷰 하나가 나왔다. `crate`에서 정의로 가면 `shop.sql`의 그 이름이었다. 데이터 소스에 든 파일의 `create index … on shelf`에서도 갔다.
- second.sqlite의 콘솔에는 DDL Data Source의 이름이 섞이지 않았다.
- 문제: 데이터 소스가 없는 SQL 파일을 열어 둔 채 MySQL이나 MariaDB를 연결하면, DDL Data Source의 표에 "Table crate is not in the visible catalog."라는 경고가 잘못 붙는다.
- 다른 점: 도구 모음의 Data Sources…는 여전히 첫 데이터 소스로 열린다. `create view … as select c.label`의 열에서는 정의로 가지 않는다.
- 위의 문제와 다른 점은 0.484.0에서 고친다.
- 주 메뉴의 켜진 행은 Java 425개(꺼짐 102), Database 254개(꺼짐 68)다. 두 모드를 합친 켜진 행은 675개로, 원본 메뉴 행 841개의 80.3%다.
