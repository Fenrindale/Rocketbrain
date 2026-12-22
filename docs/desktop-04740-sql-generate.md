# Desktop 0.474.0: SQL 편집기의 Generate(Alt+Insert)

Database 모드의 SQL 편집기에서 Alt+Insert나 Edit ▸ Generate…를 누르면 원본 DataGrip처럼 캐럿 자리에 제목 "Generate" 목록이 열린다. 목록은 파일의 SQL 방언이 만들 수 있는 객체이고, 캐럿이 문장 안에 있으면 "Nothing here" 한 줄이다. 줄을 고르면 그 문장이 캐럿 자리에 써지고 이름들이 차례로 고쳐 쓸 칸이 된다. 0.473.0까지는 "Table SQL Draft", "Columns, Indexes and Keys" 같은 줄이 있는 Code OSS 빠른 선택이었고, 고른 초안은 새 편집기에 열렸다.

## 원본에서 본 것

DataGrip 2026.3, 2026-12-22, 프로젝트 grid-observe. console_17 [second.sqlite](SQLite), notes.sql(MySQL 방언), cte.sql(Generic SQL)에서 Alt+Insert를 눌렀다. 줄을 고른 뒤에는 글을 원래대로 되돌리고 캐럿도 돌려놓았다.

- 제목 "Generate" 목록이 캐럿 자리에 열린다. 아이콘은 없다.
- SQLite: Table, Index, Trigger, View, Virtual Table.
- MySQL: Function, Procedure, Table, Trigger, View, Schema, User, Role, Event.
- Generic SQL: Function, Procedure, Table, Index, Trigger, View, Schema, Database, Sequence.
- 줄을 고르면 그 문장이 캐럿 자리에 들어가고 첫 이름이 골라진 채, 다른 이름들은 상자로 표시된다. 예: SQLite Table은 `create table table_name` / `(` / `    column_name integer` / `);`이고 `table_name`, `column_name`, `integer`가 칸이다. MySQL Table은 `column_name int null`, Role은 `create role user_name;`, Generic SQL Database는 `create` 다음 줄에 `database database_name;`이다.
- 목록이 나온 자리와 "Nothing here"가 나온 자리(SQLite 콘솔, 25곳):
  - 목록: 글 끝, 빈 문서, `;` 바로 앞, `;` 뒤의 공백과 빈 줄, 맨 앞의 빈 줄, 주석 안과 주석 앞, `select 1`처럼 `;` 없이 끝난 글의 맨 끝.
  - Nothing here: 낱말 안과 낱말 앞(문장 첫 낱말 포함), 문장 안의 공백, `;` 없이 끝난 문장 뒤의 빈 줄(글 끝이 아니면).

## 바뀐 것

- src/db/sql-generate.js: 방언별 줄과 문장(`generateRows`), 캐럿 자리에서 목록을 보일지(`canGenerateAt`), 문장을 편집기 스니펫으로 바꾸기(`snippetOf`).
- src/db/desktop-db-keymap-vscode.js: SQL 편집기의 `rocketbrain.database.generate`가 Refactor This와 같은 번호 없는 목록 팝업을 열고, 고른 문장을 스니펫으로 캐럿 자리에 쓴다. Database Explorer와 다른 보기의 Generate는 그대로다.
- src/extension.js: 파일의 방언을 Refactor This와 같은 방법(콘솔의 데이터 소스, SQL Dialects)으로 넘긴다.

## 원본과 다른 점과 내가 정한 것

- MariaDB 방언은 원본에서 보지 않았다. MySQL의 줄을 쓴다.
- SQLite, MySQL, MariaDB가 아닌 방언(PostgreSQL 등)도 원본에서 보지 않았다. Generic SQL의 줄을 쓴다.
- 칸은 Code OSS 스니펫이다. Tab으로 다음 칸, Escape로 끝낸다. 원본의 상자 모양과 색은 다르다.
- 문장 안인지는 낱말과 공백, 주석, 따옴표, `;`만 보고 정한다. 원본에서 본 25곳은 모두 같게 나온다. `begin … end` 몸체 안의 `;` 뒤는 문장 밖으로 본다.

## 시험

- test/sql-generate.test.js: 방언별 줄과 차례, 원본에서 본 25곳의 결과, 따옴표 안의 `;`, 스니펫 칸의 차례와 이스케이프.
- test/desktop-db-keymap.test.js: Code ▸ Generate와 Alt+Insert가 목록을 열고 고른 줄을 캐럿 자리에 쓰는 것, 문장 안의 Nothing here, MariaDB의 줄, SQL이 아닌 편집기의 메시지.

## 설치본 결과

설치본 확인 전.
