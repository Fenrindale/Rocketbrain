# Desktop 0.469.0: 편집기 Refactor 메뉴의 Modify 줄

SQL 편집기를 오른쪽 단추로 눌러 연 메뉴의 Refactor에, 캐럿이 데이터 소스의 표·뷰·열 이름에 있으면 Rename… 바로 아래에 Modify Table…, Modify View…, Modify Column…(Ctrl+F6)이 나온다. 누르면 Database Explorer의 Modify 창이 그 표나 뷰로, 열이면 그 열이 골라진 채 열린다. SQLite 데이터 소스의 콘솔과 파일에서도 Ctrl+F6이 같은 창을 연다.

## 원본에서 본 것

DataGrip 2026.3, 2026-12-22. second.sqlite에 붙은 console_17의 첫 줄에 시험 글을 두고, 글자를 한 번 누른 뒤 오른쪽 단추로 눌러 Refactor 하위 메뉴를 읽었다. 메뉴는 Escape로 닫았고 끝나면 console_17의 글과 캐럿을 되돌렸다.

- `select id, label from crate;`의 `crate`: Rename… Shift+F6, Modify Table… Ctrl+F6, Introduce Variable…(꺼짐), Extract Routine..., Table alias..., Subquery as CTE(꺼짐), Inline…(꺼짐), Move File… F6, Copy File… F5, Safe Delete…(꺼짐).
- 같은 줄의 `id`: Rename… 다음 줄이 Modify Column… Ctrl+F6이고 Table alias...는 없다.
- `select * from ab_view;`의 `ab_view`: Modify View… Ctrl+F6, 그리고 Table alias...도 있다.
- `select`, `count(*)`의 `count`, `select c.id from crate c;`의 별칭 `c`(FROM과 `c.id` 양쪽), `main.crate`의 `main`: Modify 줄이 없다. `select`, `count`, `main`에서는 Rename…도 꺼져 있다.
- 주 메뉴 Edit ▸ Refactor에는 Modify 줄이 없다. Table alias를 관찰할 때 본 Refactor This(Ctrl+Alt+Shift+T) 목록에도 표 `crate`에서 Modify Table…이 없었다.

## 바뀐 것

- src/db/sql-catalog-object.js(새 파일): 캐럿이 있는 문장의 FROM 항목과 파일의 데이터 소스 카탈로그로, 캐럿이 가리키는 표·뷰·열을 찾는다. 열은 한정자(별칭이나 표 이름)의 표, 한정자가 없으면 그 열을 가진 가장 안쪽 질의의 표다.
- src/db/sql-refactoring-vscode.js: 캐럿 문맥 `rocketbrain.sql.modifyAtCaret`(table, view, column 또는 빈 값)과 `rocketbrain.sql.modifyAtCaret` 명령. Ctrl+F6은 루틴이 아니고 연결된 카탈로그도 모르는 자리에서 이 명령으로 넘어간다.
- src/db/tree-objects-vscode.js: Modify 창을 여는 `modifyNamed`가 편집기의 데이터 소스를 먼저 본다. SQLite면 그 데이터 소스의 Modify 창을, 뷰면 뷰의 창을 연다. 편집기의 이름에 스키마가 없으면 SQLite에서는 main의 표로 연다.
- desktop/workbench/rocketbrainTitlebarMenu.ts: 편집기 메뉴 Refactor의 Rename… 아래 세 줄. 캐럿 문맥에 맞는 한 줄만 보인다. package.json에 명령을 적었다.

## 원본과 다른 점과 내가 정한 것

- 한 질의에서 두 표가 같은 이름의 열을 가지면 어느 표인지 알 수 없어 줄을 내지 않는다. 원본에서 이 경우는 보지 않았다.
- 표 이름을 한정자로 쓴 `crate.id`의 `crate`는 원본에서 보지 않아 줄을 내지 않는다.
- SELECT와 WITH로 시작하는 문장만 다룬다.
- Modify 창은 MySQL·MariaDB와 SQLite만 연다. 다른 JDBC 데이터 소스에서는 Database Explorer에서처럼 그렇다는 말을 띄운다.

## 시험

- test/sql-catalog-object.test.js: 표, 뷰, 열, 스키마가 붙은 표, 대소문자, 줄이 없는 자리, 한정자와 안쪽 질의의 열, 카탈로그에 없는 이름.
- test/sql-refactor-this.test.js: 자리마다 캐럿 문맥이 table, column, view, 빈 값이 되는 것, 명령과 Ctrl+F6이 편집기 주소와 함께 Modify 창을 부르는 것.

## 설치본 결과

0.469.0 설치본을 받아 설치하고 눌러 봤다(2026-12-22).

- second.sqlite 콘솔(console_7)에 `select id, label from crate;`와 `select * from ab_view;`를 두고 편집기에서 오른쪽 클릭 ▸ Refactor를 열었다. 표 `crate`에서는 Rename… 다음에 Modify Table… Ctrl+F6, 열 `label`에서는 Modify Column… Ctrl+F6, 뷰 `ab_view`에서는 Modify View… Ctrl+F6이 있었다. 키워드 `select`에서는 Modify 줄이 없었다.
- Modify Column…을 누르니 제목 "Modify" 창이 열리고 왼쪽 나무 `crate main [second.sqlite]`의 columns에서 `label`이 골라져 있었다. 편집기 이름에 스키마가 없어도 main으로 열렸다. Escape로 바로 닫혔다.
- Modify View…는 `ab_view`의 창(Source Text `SELECT id, code FROM ab_child`)을 열었다. Escape로 닫았다.
- 캐럿을 `crate`에 두고 Ctrl+F6을 누르니 `crate`의 Modify 창이 열렸다.
- MariaDB 11.4 QA 콘솔(console_5)의 `select name from departments;`에서 `departments`에 오른쪽 클릭하니 Modify Table… Ctrl+F6이 있었고, 누르니 `departments rocketbrain_fixture [MariaDB 11.4 QA]`의 Modify 창이 열렸다. 두 콘솔의 글은 되돌렸다.
- 차이: 키워드 `select`에서 우리 Rename…은 켜져 있지만 원본에서는 꺼져 있다. 이번 변경과 상관없이 전부터 있던 차이다.
- 주 메뉴의 켜진 행은 Java 425개(꺼짐 102), Database 258개(꺼짐 60)다. 두 모드를 합친 켜진 행은 679개로, 원본 메뉴 행 841개의 80.7%다.
