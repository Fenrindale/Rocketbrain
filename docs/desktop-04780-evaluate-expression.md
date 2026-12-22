# Desktop 0.478.0: 쿼리 콘솔의 Evaluate Expression…

쿼리 콘솔에서 Alt+F8이나 편집기 메뉴의 Evaluate Expression…을 누르면 원본 DataGrip처럼 "Evaluate" 창이 열린다. Expression 칸은 캐럿 자리의 식으로 시작하고, Evaluate를 누르면 그 식을 콘솔의 세션에서 돌려 Result에 답을 나무로 보인다.

## 원본에서 본 것

DataGrip 2026.3, 2026-12-22, console_17 [second.sqlite](SQLite). 글을 넣고 캐럿을 둔 뒤 Alt+F8로 창을 열어 칸의 글을 읽고 Close로 닫았다. Evaluate는 값만 쓰는 두 식(`SELECT 1`, `select 1 as a, 'x' as b union all select 2, 'y'`)에서만 눌렀다. 콘솔 글과 캐럿은 원래대로 돌려놓았다.

- 창: 제목 "Evaluate", 500×350. "Expression:" 아래 한 줄 칸(SQL 강조, 오른쪽에 펼치기 단추와 지난 식 목록 화살표, 왼쪽에 전구), "Result:" 아래 나무(처음에는 "Nothing to show"), 아래에 ?, Evaluate(기본 단추), Close.
- 칸에 처음 들어간 글은 캐럿 86곳에서 읽었다(모두 test/sql-evaluate.test.js에 있다). 캐럿 바로 뒤의 글자가 무엇인지로 정해진다.

| 캐럿 자리 | Expression |
| --- | --- |
| 데이터 소스의 열(`label`, `c.id`의 `id`, `main.crate.id`의 `id`) | `SELECT t.label FROM crate t LIMIT 51` |
| 데이터 소스의 표나 뷰, FROM에서 표에 준 별칭 | `SELECT t.* FROM crate t LIMIT 51` (지금 스키마 `main`은 쓰지 않는다) |
| 수, 문자열, `null`, 부호, 연산자, AND, NOT, IN, 값 묶음, EXISTS, 함수와 CAST | `SELECT` 뒤에 그 자리의 가장 작은 식(`SELECT 1`, `SELECT c.id > 1`, `SELECT (1, 2)`) |
| 괄호 `(1 + 2)` | `SELECT 1 + 2` (괄호는 빠진다) |
| 키워드, `*`, `c.id`의 `c`, 데이터 소스에 없는 이름, CASE, BETWEEN | 둘러싼 식이 있으면 그 식, 없으면 가장 안쪽 질의 |
| UNION의 한쪽 `select` / `union`이나 ORDER BY | 그쪽 질의 / 전체 질의 |
| `with` / WITH 안의 `select` / WITH 뒤의 `select` | 전체 / 그 안의 질의 / WITH를 뺀 뒤쪽 질의 |
| `;` 앞과 뒤, 문장이 끝난 곳, 주석, 빈 글 | 빈 칸 |
| `1 + 2`를 고름 / 질의 하나를 통째로 고름 | `SELECT 1 + 2` / 고른 글 그대로 |

- 답: 값 하나는 `result = {integer} 1` 한 줄이다. 여러 행은 표 아이콘의 `result` 옆에 회색 `(2 rows)`가 붙고 펼쳐져 있다. 그 아래 `columns {a, b}`(안에 열 아이콘의 `a {integer}`, `b {text}`), `1 {1, x}`(안에 `a = {integer} 1`, `b = {text} x`), `2 {2, y}`가 접혀 있다.
- Evaluate를 누르면 콘솔의 Database Output에 `main> SELECT 1`과 `1 row retrieved starting from 1 in 9 ms (…)`가 써졌다.
- 편집기 메뉴: console_17에서는 Generate… 다음에 Evaluate Expression…, 그 다음에 Explain Plan이 있었다. 같은 때 연결되어 있던 observe.sqlite에 붙은 파일 intent.sql의 메뉴에는 없었고, 데이터 소스가 없는 cte.sql에도 없었다.
- 키: Alt+F8(키맵의 EvaluateExpression "Evaluate Expression…").

## 바뀐 것

- src/db/sql-evaluate.js: 캐럿 자리에서 칸에 넣을 글(`evaluateExpressionAt`)과 답의 Result 나무(`evaluationTree`).
- src/db/sql-evaluate-vscode.js: `rocketbrain.sql.evaluateExpression`이 창을 열고, 창의 Evaluate가 `rocketbrain.sql.evaluateRun`으로 콘솔에 답을 묻는다.
- src/database-workbench.js: `evaluateInConsole`이 Explain Plan처럼 콘솔의 세션을 잡아 문장을 돌린다. 행은 500개까지 읽는다.
- src/results.js: `logClient`가 그 문장과 결과를 콘솔의 Database Output에 쓴다. 결과 탭은 열지 않는다.
- src/db/sql-catalog-object.js: `main.crate.id`처럼 스키마와 표를 붙인 열도 그 열로 안다. 그래서 이 자리에서 Modify Column…과 Rename…도 켜진다. 원본에서 그 두 줄은 이 자리에서 보지 않았다.
- src/extension.js: 위 명령을 등록한다.
- desktop/workbench/rocketbrainDebugDialogs.ts: 디버거의 Evaluate 창과 같은 부품으로 콘솔의 Evaluate 창(`showSqlEvaluate`)을 만든다.
- desktop/workbench/rocketbrainDebugTree.ts: 표와 열 아이콘, 값의 SQL 형식을 `{integer}`처럼 보이는 `valueType`.
- desktop/workbench/rocketbrainDatabaseDialogs.ts, desktop/workbench/rocketbrainTitlebar.ts: `rocketbrain.desktop.sqlEvaluate` 명령과 지난 식 목록에 쓸 메뉴.
- desktop/workbench/rocketbrainWorkbench.css: 표와 열 아이콘.
- desktop/workbench/rocketbrainTitlebarMenu.ts: 편집기 메뉴의 Evaluate Expression…(Alt+F8) 줄을 쿼리 콘솔에서만 Explain Plan 앞에 둔다.
- desktop/keyboard-defaults.cjs: 쿼리 콘솔의 Alt+F8. 디버거가 멈춰 있을 때는 Java와 Oracle 디버거의 Alt+F8이 그대로다.

## 원본과 다른 점과 내가 정한 것

- Expression 칸은 SQL 편집기가 아니라 글 칸이다. 강조, 자동 완성, 전구가 없다.
- 지난 식 목록은 Rocketbrain이 켜져 있는 동안만 남는다. 원본이 이 목록을 어디에 두는지는 보지 않았다.
- 원본에서 본 곳은 SQLite 콘솔 하나다. MySQL, MariaDB와 다른 엔진의 콘솔에도 같은 규칙을 쓴다. 따옴표가 필요한 이름은 방언의 따옴표로 감싸고, 이름에 스키마가 붙어 있으면 그대로 붙인다. LIMIT이 없는 방언(Oracle, SQL Server 등)에는 LIMIT을 붙이지 않는다.
- 창 함수, JSON 연산자, UPDATE와 INSERT 안의 자리는 원본에서 보지 않았다. 위의 규칙을 그대로 쓴다.
- SQLite의 BLOB 값은 `{text}`로 보인다. 원본에서는 보지 않았다.
- 질의만 돌린다. 행을 읽지 않는 문장(UPDATE, DELETE 등)에는 "Only a query can be evaluated."를 보인다. 원본에서 쓰기 문장은 시험하지 않았다.
- 오류는 Result에 오류 아이콘과 메시지 한 줄로 보이고 칸 테두리가 붉어진다. 원본의 오류 모양은 보지 않았다.
- 콘솔이 아닌 파일(데이터 소스가 붙은 파일 포함)에는 메뉴 줄과 키가 없다. 원본의 intent.sql을 따랐다.
- Quick Evaluate Expression(Ctrl+Alt+F8)은 아직 없다.

## 시험

- test/sql-evaluate.test.js: 원본에서 본 86곳의 처음 글, 내가 정한 따옴표·다른 스키마·LIMIT, Result 나무 모양, 명령이 창을 열고 콘솔에 답을 묻고 오류를 돌려주는 것, 실제 SQLite 콘솔에서 질의만 돌고 Output에 써지는 것, 브라우저에서 그린 창의 크기와 단추, 결과 나무, 오류, 지난 식 목록.
- test/sql-catalog-object.test.js: 스키마와 표를 붙인 열.
- test/editor-menu-by-sql-editor.test.js: 쿼리 콘솔의 메뉴에 Evaluate Expression…이 Explain Plan 앞에 있고, 데이터 소스가 붙은 파일과 없는 파일에는 없다.
- test/desktop-keyboard-defaults.test.js: Alt+F8 줄의 차례와 조건.

## 0.477.0 설치본에서 고친 것

- 주 메뉴 Edit ▸ Refactor ▸ Subquery as CTE가 캐럿이 하위 쿼리 밖에 있어도 켜져 있었다. 제목줄이 같은 제목으로 등록해 둔 조건 없는 줄이 먼저 쓰였기 때문이다. 이제 줄이 제 조건을 가진다(desktop/workbench/rocketbrainTitlebarMenu.ts). 시험은 test/sql-subquery-cte.test.js와 test/desktop-workbench.test.js에 있다.

## 설치본 결과

0.478.0 설치본을 받아 설치하고 눌러 봤다(2026-12-22).

- SQLite 콘솔(console_7 [second.sqlite])에서 캐럿을 일곱 자리에 두고 Alt+F8을 눌렀다. 열, 표, `select`, `+`, `main.crate.id`의 `id`, 표의 별칭, 괄호 식 바깥에서 칸의 글이 모두 규칙대로였다. 편집기 메뉴의 Evaluate Expression…도 같은 창을 열었다.
- `SELECT 1`은 `result = {integer} 1`, 두 행짜리 질의는 `result(2 rows)` 아래에 `columns{a, b}`, `1{1, x}`, `2{2, y}`가 접힌 채 나왔다. `SELECT t.label FROM crate t LIMIT 51`은 표의 두 행을 보였다.
- 없는 함수를 부르자 칸 테두리가 붉어지고 Result에 오류 한 줄이 나왔다. `delete from crate`는 "Only a query can be evaluated."로 거절되었고 표의 행은 그대로였다. 지난 식 목록에는 넣은 식이 최근 것부터 있었다.
- MariaDB 콘솔(console_5 [MariaDB 11.4 QA])에서도 표, 열, `length(name)`, `select`에서 칸의 글이 규칙대로였고, `SELECT t.* FROM departments t LIMIT 51`이 두 행을 보였다. Database Explorer에 연결하지 않아도 된다.
- 문장과 결과가 Database Output에 써졌다.
- 주 메뉴 Edit ▸ Refactor ▸ Subquery as CTE는 하위 쿼리 안에서 켜지고 밖에서 꺼졌다.
- 다른 점: Output 오른쪽 위가 "No client"이고 두 콘솔의 글이 섞여 보인다. `(2 rows)`, `{a, b}`가 회색이 아니고 이름에 붙어 있다. 원본은 50행까지만 읽고 `(50+ rows)`로 보이는데 여기서는 500행까지 읽는다. 원본의 형식 이름은 1.5가 `float`, null이 `numeric`인데 여기서는 `real`, `null`이다. 0.480.0에서 고친다.
- 주 메뉴의 켜진 줄 수가 0.477.0보다 1 적다. 늘 켜져 있던 Subquery as CTE가 캐럿을 따라 꺼졌기 때문이다.
- 주 메뉴의 켜진 행은 Java 425개(꺼짐 102), Database 249개(꺼짐 69)다. 두 모드를 합친 켜진 행은 670개로, 원본 메뉴 행 841개의 79.7%다.
