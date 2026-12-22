# Desktop 0.475.0: 새 뷰의 Source Text

Database 모드에서 새 뷰를 만드는 Create 창(File ▸ New ▸ View, Database Explorer의 New ▸ View)의 Source Text가 원본 DataGrip처럼 `select * from my_table`로 시작한다. 0.474.0까지는 `select 1`이었다. Preview는 `create view view_name as` / `select * from my_table;`이다.

## 원본에서 본 것

DataGrip 2026.3, 2026-12-22, console_17 [second.sqlite]에서 캐럿을 표 `crate`에 두고 File ▸ New ▸ View를 눌렀다. 창은 Escape로 닫고 Warning 창의 OK로 아무것도 만들지 않았다.

- 제목 "Create", Name `view_name`, Source Text `select * from my_table` 한 줄, Preview `create view view_name as` / `select * from my_table;`.
- 같은 날 Modify 창에 새 열을 넣었을 때 Preview는 `alter table crate` / `    add column_name integer;` 두 줄이었다. 여기와 같다. 0.470.0 기록에서 이것을 한 줄로 적은 것은 창의 글을 줄바꿈 없이 읽은 잘못이었고, 그 기록을 고쳤다.
- Modify 창 Preview의 설정(톱니)에는 Qualify objects with schema names(Auto), Place constraints(Inside column), Allow object recreation(켜짐), Use surrogate (auto-generated) names, Ignore modification of the identifier case, Ignore order, Regenerate database-provided code(꺼짐), Reformat generated code(켜짐)가 있다.

## 바뀐 것

- src/db/table-editor-vscode.js: 새 뷰의 처음 글.

## 내가 정한 것

- MySQL과 MariaDB의 새 뷰는 원본에서 보지 않았다. SQLite와 같은 글로 시작한다.

## 시험

- test/desktop-table-editor.test.js: 새 뷰 창의 Preview가 `create view view_name as` / `select * from my_table;`이다.

## 설치본 결과

설치본 확인 전.
