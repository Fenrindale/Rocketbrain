# Desktop 0.476.0: 콘솔에서 표·뷰·열의 Rename…

Database 모드의 SQL 편집기에서 캐럿이 데이터 소스의 표, 뷰, 열에 있을 때 Refactor This(Ctrl+Alt+Shift+T)의 첫 줄이 원본 DataGrip처럼 1 Rename… Shift+F6이다. 그 줄이나 Shift+F6은 제목 "Rename" 창("Rename table 'crate' and its usages to:")을 열고, Refactor를 누르면 그 객체의 이름이 데이터 소스에서 바뀐다. 0.475.0까지는 SQLite와 MariaDB 콘솔의 표·뷰·열에 Rename… 줄이 없었고, Shift+F6은 "Only the alias of a table and the name of a query in WITH can be changed here."라고만 했다. 별칭과 WITH의 이름에서는 전처럼 글 안에서 이름을 바꾼다.

## 원본에서 본 것

DataGrip 2026.3, 2026-12-22, console_17 [second.sqlite]. 창은 Cancel이나 Escape로 닫았고 Refactor는 누르지 않았다. 콘솔 글과 캐럿은 원래대로 돌려놓았다.

- `crate`에서 Shift+F6: 제목 "Rename", "Rename table 'crate' and its usages to:", 이름 칸(`crate`가 골라진 콤보), Search in loaded sources(꺼짐), Search for text occurrences(켜짐), Search in comments and strings(켜짐), Scope: Project Files와 `…` 단추, 접히는 Preview와 그 설정 단추, 빨간 "Nothing to rename", ?, Refactor(꺼짐), Preview(꺼짐), Cancel.
- 이름을 `crate2`로 바꾸자 "Nothing to rename"이 없어지고 Refactor와 Preview가 켜졌다. Preview의 글은 `alter table crate`와 `rename to crate2;`였다(칸이 낮아 첫 줄만 보였다).
- 열 `label`에서는 "Rename column 'label' and its usages to:", 뷰 `ab_view`에서는 "Rename view 'ab_view' and its usages to:".
- Refactor This의 첫 줄 1 Rename… Shift+F6은 0.470.0 때 표, 열, 뷰에서 보았다(docs/desktop-04700-editor-object-rows.md).
- Edit ▸ Refactor ▸ Rename…(Shift+F6)는 `crate`, 열 `id`, 별칭 `c`, WITH의 이름 `q`, `main.crate`에서 켜져 있고, `select`, 수 `12`, `count`, 빈 줄에서는 꺼져 있었다(메뉴만 열고 Escape).

## 바뀐 것

- src/db/sql-refactoring-vscode.js: 캐럿의 표·뷰·열(Modify 줄과 같은 판단)에서 Refactor This 첫 줄 Rename…, 명령 `rocketbrain.sql.renameAtCaret`. 다른 곳에서는 글 안의 이름 바꾸기로 간다.
- src/db/tree-objects-vscode.js: `rocketbrain.db.tree.renameNamed`. 편집기의 SQLite 데이터 소스, 또는 연결된 MySQL/MariaDB 카탈로그에서 그 객체를 Database Explorer의 Rename과 같은 창과 문장으로 바꾼다.
- desktop/keyboard-defaults.cjs: SQL 편집기에서 캐럿이 표·뷰·열에 있을 때 Shift+F6이 이 명령을 부른다.
- desktop/workbench/rocketbrainTitlebarMenu.ts: DataGrip 메뉴의 Rename… 줄 셋(Edit ▸ Refactor, 편집기 오른쪽 클릭의 Rename…와 Refactor ▸ Rename…)도 이 명령을 부른다. SQL 편집기가 아니면 전처럼 이름 바꾸기로 간다.

## 원본과 다른 점과 내가 정한 것

- 창은 Database Explorer의 Rename 창을 그대로 쓴다. Search 칸 셋과 Scope는 보이기만 하고 꺼져 있다. 원본에서는 켜져 있다. 여기서는 MySQL/MariaDB 표와 열만 프로젝트 SQL 파일의 이름을 함께 바꾸고, 콘솔 글은 바꾸지 않는다.
- 이름을 바꾼 뒤 원본이 콘솔 글을 어떻게 하는지는 Refactor를 누르지 않아 보지 않았다.
- 뷰의 열 이름 바꾸기는 원본에서 보지 않았고, 여기서도 따로 다루지 않았다.
- `select`, 수, 함수 이름에서 원본의 Rename… 줄은 꺼져 있지만, 여기서는 전처럼 켜져 있고, 누르면 별칭과 WITH의 이름만 바꿀 수 있다고 알린다.

## 시험

- test/sql-refactor-this.test.js: 표, 열, 뷰에서 Refactor This 첫 줄 Rename… Shift+F6과 그 명령의 인자, `select`에서는 줄이 없고 Shift+F6이 글 안의 이름 바꾸기로 가는 것, SQL이 아닌 편집기에서는 전의 이름 바꾸기로 가는 것.
- test/tree-objects.test.js: SQLite 콘솔이 부른 Rename의 문장(열, 표, 뷰)과 바뀐 이름, 취소, 캐럿이 객체에 없을 때와 데이터 소스가 없을 때의 메시지.
- test/desktop-keyboard-defaults.test.js: Shift+F6의 두 줄 차례와 조건.

## 설치본 결과

설치본 확인 전.
