# Desktop 0.480.0: 쿼리 콘솔의 Quick Evaluate Expression

쿼리 콘솔에서 Ctrl+Alt+F8을 누르면 원본 DataGrip처럼 캐럿 자리의 식을 바로 돌려, 답을 캐럿 아래 작은 팝업으로 보인다. Evaluate 창(Alt+F8)도 원본처럼 50행까지만 읽고, 나머지는 "50+ rows"를 눌러 센다.

## 원본에서 본 것

DataGrip 2026.3, 2026-12-22, console_17 [second.sqlite](SQLite). 표를 읽지 않는 식에서만 눌렀다. 콘솔 글과 캐럿은 원래대로 돌려놓았다.

- 돌리는 식은 Alt+F8 창의 칸에 처음 들어가는 글과 같다(docs/desktop-04780-evaluate-expression.md). 그 글자리가 회색으로 칠해지고, 빈 줄에서는 아무 일도 없다.
- 팝업은 캐럿 바로 아래에 열린다. 문장과 결과는 Database Output에도 써진다.
  - 값 하나: 회색 형식과 값. `{integer} 1`, `{text} ABC`, `{numeric} null`. 줄바꿈은 `\n`으로 보인다.
  - 긴 값(148자): 앞 117자와 `...`, 링크 `… View`. 링크는 글 전체를 700×496 읽기 전용 창에 보인다.
  - 행: 표. 머리는 `a: integer`, `b: text`. 10행까지는 표만 있다. 11행부터는 위에 `Rows: 11`, 아래에 링크 `More…`가 붙고 10행만 보인다. 120행이면 `Rows: 50+`이고 50+가 링크다.
  - `More…`를 누르면 팝업 크기는 그대로인 채 읽어 둔 행이 모두 이어진다. `50+`를 누르면 `SELECT COUNT(*) FROM (…)`를 돌려 `Rows: 120`이 된다. Output에는 `completed in 1 ms`로 남는다.
  - 오류: 붉은 바탕에 아이콘과 메시지.
- 오른쪽 화살표로 캐럿을 옮기거나 편집기를 누르거나 Escape를 누르면 닫힌다.
- Evaluate 창에서도 120행의 답은 `result (50+ rows)`이고, `(50+ rows)`를 누르면 `(120 rows)`가 된다. 오류는 붉은 칸 테두리와 함께 나무 자리에 아이콘과 메시지 한 줄이다. 형식 이름은 `integer`, `float`(1.5), `text`, `numeric`(null)이다.

## 0.478.0 설치본에서 고친 것

- Evaluate의 문장이 Database Output에 써질 때 오른쪽 위가 "No client"이고 다른 콘솔의 글과 섞여 보였다. 이제 원본처럼 그 콘솔을 보인다(src/results.js).
- Evaluate 창의 `(2 rows)`, `{a, b}`가 이름에 붙은 흰 글자였다. 원본처럼 간격을 둔 회색이다. 오류 줄은 붉은 글자이고 골라지지 않는다.

## 바뀐 것

- src/db/sql-evaluate.js: 돌릴 글과 그 자리(`evaluationAt`), 팝업에 보일 답(`quickEvaluation`), 원본의 형식 이름과 50+.
- src/db/sql-evaluate-vscode.js: `rocketbrain.sql.quickEvaluateExpression`과 행을 세는 `rocketbrain.sql.evaluateCount`. 팝업이 열린 동안 돌린 글자리를 칠한다.
- src/database-workbench.js: Evaluate는 50행까지 읽는다(전에는 500행). `countInConsole`이 같은 세션에서 행을 센다.
- desktop/workbench/rocketbrainDebugDialogs.ts: 팝업(`showSqlQuickEvaluate`)과 Evaluate 창의 50+ 링크.
- desktop/workbench/rocketbrainDebugTree.ts: 누를 수 있는 회색 글(`link`).
- desktop/workbench/rocketbrainRefactoring.ts: 팝업을 편집기 캐럿에 여는 `rocketbrain.desktop.sqlQuickEvaluate`.
- desktop/workbench/rocketbrainDatabaseDialogs.ts, desktop/workbench/rocketbrainWorkbench.css: 창과 팝업을 잇는 부분과 모양.
- desktop/keyboard-defaults.cjs: 쿼리 콘솔의 Ctrl+Alt+F8. 디버거가 멈춰 있을 때는 Java와 Oracle 디버거의 것이 그대로다.

## 원본과 다른 점과 내가 정한 것

- 표를 읽는 식(`SELECT t.label FROM crate t LIMIT 51`)은 원본에서 눌러 보지 않았다. 같은 규칙으로 돌리고, 캐럿의 이름을 칠한다.
- 값이 120자를 넘으면 자른다. 원본에서 잘린 모습은 148자 하나만 보았다. 표의 칸에 든 긴 글은 자르지 않는다.
- 마우스 휠을 팝업 밖에서 굴려도 닫힌다. 원본에서는 보지 않았다.
- 행을 세다 실패하면 팝업에서는 링크가 남고 이유가 툴팁에, Evaluate 창에서는 링크 자리에 나온다. 원본에서는 보지 않았다.
- 질의만 돌린다. 다른 문장에는 "Only a query can be evaluated."가 팝업에 나온다.
- MySQL, MariaDB와 다른 엔진에서는 원본을 보지 않았다. 형식 이름은 데이터 소스가 알려 준 것을 소문자로 쓴다.

## 시험

- test/sql-evaluate.test.js: 원본에서 칠해진 글자리, 답의 모양과 형식 이름, 명령이 바로 돌리고 칠하고 지우는 것, 실제 SQLite 콘솔에서 50행까지 읽고 세는 것과 Output, 브라우저에서 그린 팝업의 위의 모든 경우와 닫히는 때, Evaluate 창의 50+ 링크.
- test/desktop-keyboard-defaults.test.js: Ctrl+Alt+F8 줄의 차례와 조건.

## 설치본 결과

0.480.0 설치본을 받아 설치하고 눌러 봤다(2026-12-22).

- SQLite 콘솔(console_7 [second.sqlite])에서 Ctrl+Alt+F8을 눌렀다. 팝업은 캐럿 바로 아래에 열렸고 원본에서 본 답과 같았다: `{integer} 1`, `{integer} 3`, `a: integer`와 `b: text`의 표 한 줄, `{numeric} null`, 붉은 바탕의 오류. 빈 글에서는 아무 일도 없었다. 돌린 글자리가 칠해졌다.
- 120행의 VALUES: `Rows: 50+`와 열 행, `More…`. `50+`를 누르자 `Rows: 120`이 되었고 Output에 `SELECT COUNT(*) FROM (…) t`와 `completed in 1 ms`가 남았다. `More…`를 누르자 50행까지 이어졌다.
- 148자 글은 117자와 `...`, `… View`로 보였고, View는 글 전체를 보이는 창을 열었다. Escape는 그 창만 닫았다. 오른쪽 화살표와 편집기 클릭은 팝업을 닫았다.
- 표를 읽는 식(`label` 열)과 MariaDB 콘솔의 `departments`에서도 행이 나왔다.
- Evaluate 창의 `(1 row)`, `{a, b, c}`는 간격을 둔 회색이고, Database Output 오른쪽 위에 `console_7 [second.sqlite]`가 나왔다.
- 다른 점: `More…`를 누르면 밝은 스크롤 막대가 생기고 가로로도 넘친다. 0.481.0에서 고친다.
- 다른 점: MariaDB 콘솔에서 팝업의 머리가 `id: 3`, `name: 253`처럼 형식을 번호로 보였다. 0.478.0부터 Evaluate 창에도 있던 문제다. 0.481.0에서 고친다.
- 주 메뉴의 켜진 행은 Java 425개(꺼짐 102), Database 253개(꺼짐 69)다. 두 모드를 합친 켜진 행은 674개로, 원본 메뉴 행 841개의 80.1%다.
