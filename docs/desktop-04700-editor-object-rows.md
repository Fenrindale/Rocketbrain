# Desktop 0.470.0: 편집기의 Refactor This 목록, Edit Data(F4), File ▸ New 줄

Database 모드 SQL 편집기의 Refactor This(Ctrl+Alt+Shift+T)가 원본 DataGrip처럼 "Refactor This" 제목에 번호가 붙은 목록을 연다. 이름 바꾸기 줄, "Extract/Introduce" 묶음, 구분선, Copy File… 순서다. 0.359.0부터 0.469.0까지는 번호 없는 "Refactor" 목록이었고 Modify Table…/Modify Column…, Subquery as CTE, Move File…도 들어 있었다.

같은 편집기에서 캐럿이 데이터 소스의 표, 뷰, 열에 있으면 Navigate 메뉴에 Edit Data(F4)가 나오고, F4로 그 표나 뷰의 데이터 탭이 열린다. 열에서는 첫 줄의 그 열 칸이 골라진다. File ▸ New에는 그 자리에서 Column, Index, Table, View 줄이 생겨 Modify 창이나 Create 창을 연다.

## 원본에서 본 것

DataGrip 2026.3, 2026-12-22. 0.359.0 때는 RefactoringMenu 동작을 직접 불러 편집기 Refactor 메뉴를 목록으로 띄운 것을 Refactor This로 잘못 알았다. 이번에는 편집기에 포커스를 두고 Ctrl+Alt+Shift+T를 눌렀다. console_17 [second.sqlite]에 시험 글을 두고 캐럿을 열두 곳에 놓았고, 목록은 Escape로 닫았다. 끝나면 console_17의 글과 캐럿을 되돌렸다.

- 제목은 "Refactor This"이고 줄마다 번호(1, 2, 3…, 밑줄)와 오른쪽에 단축키가 있다. 첫 줄이 골라져 있다.
- notes.sql(방언 MySQL, 데이터 소스 없음)의 끝에서: "Extract/Introduce" 묶음 이름 아래 1 Introduce Variable… Ctrl+Alt+V, 2 Extract Routine... Ctrl+Alt+M, 구분선, 3 Copy File… F5.
- console_17에서 열 `id`, 표 `crate`, 뷰 `ab_view`, 열 별칭 `tag`, 하위 쿼리 안의 열: 1 Rename… Shift+F6, "Extract/Introduce" 아래 2 Extract Routine..., 구분선, 3 Copy File….
- 표 별칭 `c`(FROM과 `c.id` 양쪽)와 CTE 이름 `w`: Rename…, Extract Routine..., 같은 묶음에 Inline… Ctrl+Alt+N, 구분선, Copy File….
- 키워드 `select`, 함수 `count`, 스키마 `main`, 빈 줄: Extract Routine..., Copy File…만.
- 어디서도 Modify Table…/Modify Column…/Modify View…, Subquery as CTE, Table alias..., Move File…은 없었다. SQLite 콘솔에는 Introduce Variable…도 없었다.

### Edit Data(F4)

console_17에 시험 글을 두고 F4를 눌렀다. 열린 데이터 탭은 Ctrl+F4로 닫고 console_17로 돌아왔다. 주 메뉴 Navigate는 File 메뉴를 열고 방향키로 옮겨 가 줄만 읽고 Escape로 닫았다.

- 표 `crate`에서 F4: `crate [second.sqlite]` 데이터 탭이 열리고 칸은 골라지지 않았다.
- 열 `id`에서 F4: 같은 탭이 열리고 첫 줄의 `id` 칸이 골라졌다.
- 뷰 `ab_view`에서 F4: `ab_view [second.sqlite]` 데이터 탭.
- 키워드 `select`에서 F4: 아무 일도 없었다. 메시지도 없었다.
- Navigate 메뉴의 Edit Data F4 줄(Scroll from Editor 다음)은 표, 열, 뷰에서만 있었다. 키워드, 별칭 `c`, 스키마 `main`, 함수 `count`, 빈 줄에서는 줄 자체가 없었다.

### File ▸ New

console_17에서 캐럿을 옮기고 File 메뉴를 열어 New의 줄을 읽었다. 줄을 눌러 연 창은 Escape로 닫았고, 원본이 "You're about to lose your changes" 경고를 띄워 그 경고의 OK로 바뀐 것 없이 닫았다. 데이터 소스에는 아무것도 쓰지 않았다.

- 표 `crate`와 열 `id`에서: Query File… 다음에 Column, Index, Table, View, Virtual Column, Virtual Foreign Key, Virtual View.
- 뷰 `ab_view`에서: View, Table, Virtual Column, Virtual Foreign Key, Virtual View.
- 표나 뷰가 아닌 곳(문장 뒤 빈 줄)에서: Virtual View만. 데이터 소스가 없는 cte.sql에서는 이 줄들이 하나도 없다(앞서 기록한 메뉴).
- Table: 제목 "Create" 창, 왼쪽 나무에 `table_name main [second.sqlite]`와 columns, keys, foreign keys, indexes, checks, virtual columns, virtual foreign keys 폴더, Preview `create table table_name;`.
- Column: 제목 "Modify" 창, `crate main [second.sqlite]`의 columns에 새 `column_name integer`가 골라져 있고 Preview `alter table crate` / `    add column_name integer;`(두 줄). 열 `id`에서 눌러도 같다. 처음에는 창의 글을 줄바꿈 없이 읽어 한 줄로 적었는데, 2026-12-22에 그림으로 다시 보니 두 줄이었다.
- Index: 제목 "Modify" 창, indexes에 새 `crate_id_index (id)`가 골라져 있고 Preview `create index crate_id_index on crate (id);`.
- View: 제목 "Create" 창, Name `view_name`, Source Text `select * from my_table`.
- Edit ▸ Generate…는 편집기에서 XML Tag…, Implement Methods…, Generate Table Of Contents(모두 꺼짐)뿐이었다. 앞서 기록한 Table, Index, Trigger, View, Virtual Table 줄은 Database Explorer에 포커스가 있을 때의 것으로 보인다. 편집기의 Alt+Insert는 아무것도 띄우지 않았다.

## 바뀐 것

- src/db/sql-refactoring-vscode.js: `rocketbrain.sql.editDataAtCaret`가 캐럿의 표, 뷰, 열(0.469.0의 Modify 줄과 같은 판단)로 데이터 탭을 연다. 그 밖에서는 아무것도 하지 않는다.
- src/db/tree-objects-vscode.js: `editDataNamed`가 편집기 파일의 SQLite 데이터 소스면 그 소스의 표를, 아니면 연결한 MySQL·MariaDB의 표를 연다. src/database-workbench.js: MySQL 데이터 탭도 열 이름을 받아 그 열의 첫 칸을 고른다.
- src/db/sql-refactoring-vscode.js: `rocketbrain.sql.newAtCaret`가 캐럿의 표, 뷰, 열을 찾아 Column과 Index는 그 표의 Modify 창에 새 열이나 인덱스를, Table과 View는 그 스키마의 Create 창을 연다. src/db/tree-objects-vscode.js: `newNamed`가 Database Explorer의 New 줄과 같은 창을 편집기의 데이터 소스(SQLite 파일 또는 연결한 MySQL·MariaDB)로 연다.
- desktop/workbench/rocketbrainTitlebarMenu.ts: File ▸ New에서 Query File… 다음에 표와 열에서는 Column, Index, Table, View를, 뷰에서는 View, Table을 둔다. Virtual Column, Virtual Foreign Key(표, 뷰, 열에서)와 Virtual View(데이터 소스가 붙은 편집기에서)는 동작이 없어 꺼진 줄로 둔다.
- desktop/workbench/rocketbrainTitlebarMenu.ts: Navigate에 Edit Data F4 줄을 Scroll from Editor 다음에 두고, 캐럿이 표, 뷰, 열에 있을 때만 보인다. desktop/keyboard-defaults.cjs: 그때만 F4가 Edit Data다. 그 밖의 표 이름에서는 전처럼 연결한 MySQL 카탈로그로 표를 연다.
- src/db/sql-refactoring-vscode.js: Refactor This가 제목 "Refactor This"로 번호 있는 목록을 부른다. 묶음은 이름 바꾸기(Rename…, 루틴의 Change Signature…), "Extract/Introduce"(Introduce Variable…, Introduce Parameter…, Extract Routine..., Inline…), Copy File… 셋이다. 둘째 묶음부터 앞에 구분선을 두고, Extract/Introduce 묶음 위에 그 이름을 쓴다. Modify, Subquery as CTE, Move File… 줄을 뺐다. VS Code 모드의 선택 상자 제목도 Refactor This다.

## 원본과 다른 점과 내가 정한 것

- 원본은 MySQL 파일의 끝처럼 루틴 밖에서도 Introduce Variable…을 보였다. 여기서는 전처럼 변수를 넣을 수 있는 자리에서만 보인다. 원본에서 그 자리의 Introduce Variable…을 눌러 보지 않았다.
- 루틴의 Change Signature…와 Introduce Parameter…는 이번에 원본의 이 목록에서 보지 못했지만, 전처럼 그 자리에서 할 수 있으면 넣는다.

- F4를 원본은 EditSource(Jump to Source) 키로 쓴다. 여기서는 SQL 편집기의 표, 뷰, 열에서만 F4를 Edit Data에 묶었다. 원본에서 다른 것(루틴, 별칭)에 F4를 눌러 보지 않았다.
- 원본은 데이터 소스가 없는 cte.sql에서 Navigate의 Jump to Query Console…, Browse Query History 줄을 숨긴다. 여기서는 아직 편집기가 있으면 보인다. 이번에 고치지 않았다.

- 원본은 Escape로 Create·Modify 창을 닫을 때 바뀐 것이 없어도 경고를 띄웠다. 여기 창은 전처럼 Escape로 바로 닫힌다.
- Virtual Column, Virtual Foreign Key, Virtual View 창은 원본에서 열어 보지 않았고 여기에는 가상 객체가 없다.

## 시험

- test/sql-refactor-this.test.js: 하위 쿼리 안에서 제목, 묶음 이름, 구분선과 두 줄, Extract Routine...의 풍선과 Copy File…. 열에서 Rename… 다음에 Modify Column…이 없는 것. 표 별칭에서 Inline…이 Extract/Introduce 묶음에 있는 것.
- test/sql-routine-refactoring.test.js: VS Code 모드의 선택 상자 제목과 줄.
- test/sql-refactor-this.test.js: Edit Data가 표, 열(열 이름과 함께), 뷰에서 데이터 탭을 열고, 키워드와 별칭에서는 아무것도 열지 않는 것.
- test/tree-objects.test.js: SQLite 소스 파일에서 표와 뷰의 데이터 탭이 열 이름과 함께 열리는 것. File ▸ New의 네 창이 main [shop.sqlite]로 열리는 것.
- test/sql-refactor-this.test.js: File ▸ New 네 줄이 캐럿의 표를 넘기고, 표가 아닌 곳에서는 이유를 말하는 것.

## 설치본 결과

0.470.0 설치본을 받아 설치하고 눌러 봤다(2026-12-22).

- second.sqlite 콘솔(console_7)에 `select id, label from crate;`와 `select * from ab_view;`를 두고 Ctrl+Alt+Shift+T를 눌렀다. 제목 "Refactor This" 아래 "Extract/Introduce" 묶음 이름, 1 Extract Routine... Ctrl+Alt+M, 구분선, 2 Copy File… F5가 번호와 함께 나왔다. 키워드 `select`에서는 원본과 같다.
- 차이: 표 `crate`, 열 `id`, 뷰 `ab_view`에서 원본은 맨 앞에 1 Rename… Shift+F6이 있는데 여기는 없다. 여기서는 콘솔에서 SQLite 표·열·뷰의 이름을 바꾸지 못한다(Shift+F6을 누르면 "Only the alias of a table and the name of a query in WITH can be changed here."). MariaDB 콘솔의 표 `departments`에서도 Rename… 줄이 없었다.
- F4: `crate`에서 `crate [second.sqlite]` 데이터 탭이 열리고 칸은 골라지지 않았다. `id`에서는 같은 탭에 첫 줄의 `id` 칸이 골라졌다. `ab_view`에서는 `ab_view [second.sqlite]` 탭이 열렸다. `select`에서는 아무 일도 없었고 메시지도 없었다. MariaDB 콘솔의 `departments`에서 F4로 `departments [MariaDB 11.4 QA]` 탭이 열렸다.
- 주 메뉴 Navigate의 Edit Data F4 줄은 `crate`, `id`, `ab_view`에서 Scroll from Editor 다음에 있었고 `select`에서는 없었다.
- File ▸ New: `crate`와 `id`에서 Column, Index, Table, View, Virtual Column, Virtual Foreign Key, Virtual View(뒤 셋은 꺼짐), `ab_view`에서 View, Table, Virtual Column, Virtual Foreign Key, Virtual View, `select`에서 Virtual View만 있었다. 원본과 같다.
- File ▸ New ▸ Table은 제목 "Create" 창(`table_name main [second.sqlite]`)을, Column은 `crate`의 Modify 창에 새 열 `column_name integer`를 넣어, View는 `view_name`의 Create 창을 열었다. 창은 모두 Escape나 Cancel로 닫았다. 새 열이 들어간 Modify 창은 Warning 창을 띄웠고 그 OK로 아무것도 쓰지 않고 닫았다.
- 새 열의 Preview는 두 줄로 원본과 같다. 이 기록을 처음 쓸 때는 원본을 한 줄로 잘못 읽어 차이로 적었다.
- 차이: 새 뷰 창의 Source Text가 원본은 `select * from my_table`인데 여기는 `select 1`이다. 새 표 창의 Preview와 Create 창을 닫을 때의 질문은 0.471.0에서 고친다.
- 주 메뉴의 켜진 행은 Java 425개(꺼짐 102), Database 258개(꺼짐 60)다. 두 모드를 합친 켜진 행은 679개로, 원본 메뉴 행 841개의 80.7%다.
