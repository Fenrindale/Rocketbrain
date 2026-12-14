# Desktop 0.299.0 SQL Intentions와 콘솔 검사

SQL에서 Alt+Enter를 누르면 DataGrip처럼 문장을 고치는 동작이 나온다. 데이터 소스 콘솔의 SQL도 그 콘솔이 보는 테이블로 검사한다. 0.298.0 설치본에서 찾은 문제도 고쳤다.

## 원본 기록

DataGrip 2026.3을 숨긴 데스크톱에서 관찰했다. SQL 문장 249개에서 커서를 놓고 Alt+Enter의 줄과 결과를 읽었다. 기록은 `orig-dg/pages-0299`에 있다(`where.json`, `does.json`, `notes.txt`).

- 순서는 Expand column list, Qualify, Quote나 Unquote, Unqualify, Preview update나 delete, Run query in console, Convert to subquery, Add 'x' column to SELECT list, Extract subquery as CTE, Introduce나 Inline table alias, Inline CTE, Flip, Replace, Merge, Remove column, Split 순이다.
- Expand column list는 항목이 일곱 이하이고 줄이 120자를 넘지 않으면 한 줄로, 아니면 별표 자리에 맞춰 한 줄에 하나씩 쓴다.
- 이름이 여러 테이블에 있으면 Qualify identifier가 "Qualify With…" 목록을 연다.
- Convert to subquery, Introduce table alias, Extract subquery as CTE는 이름을 만들어 주고 바로 고쳐 쓸 수 있게 골라 둔다. 같은 이름이 쓰인 곳도 함께 바뀐다.
- Preview update는 바뀔 줄을 SELECT로 보인다. 바뀌는 열 옆에 새 값이 "new 열이름"으로 나온다. Preview delete는 지워질 줄을 보인다. 데이터는 바뀌지 않는다.
- Split string literal은 두 조각 사이에 커서를 둔다.
- 문장 끝의 세미콜론 뒤와 주석 안에서는 줄이 없다.

Run/Debug Configurations에서 Copy Configuration을 두 번 누르면 "Echo (1)", "Echo (2)"가 된다.

## 바꾼 것

- `src/db/sql-tree.js`: SQL 문장의 구조를 읽는다. 모르는 문장은 건드리지 않는다.
- `src/db/sql-names.js`: 데이터베이스마다 다른 이름의 따옴표 규칙.
- `src/db/sql-intentions.js`: 커서 자리에서 할 수 있는 동작과 고친 글.
- `src/db/sql-intentions-vscode.js`: Alt+Enter 목록. SQL 파일과 MySQL, MariaDB 콘솔은 테이블 정보를 쓴다. SQLite, DuckDB, JDBC, SQL Server, Oracle, ClickHouse 콘솔에서는 글만 보고 할 수 있는 동작이 나온다.
- `src/db/sql-vscode.js`, `src/database-workbench.js`: 데이터 소스 콘솔의 검사. 테이블 정보는 콘솔과 다른 연결로 읽어서 실행 중인 쿼리를 막지 않는다. 콘솔에서 테이블을 만들거나 고치면 다시 읽고, 다른 곳에서 바꾼 것은 2분 뒤에 본다.
- `desktop/workbench/rocketbrainIntentionsPage.ts`: Settings › Editor › Intentions의 SQL 항목 33개를 끌 수 있고, 저마다 설명과 앞뒤 예시가 있다.

0.298.0 설치본에서 찾은 문제

- Window로 떼어 낸 Run 창 안에서 ⋮와 탭의 메뉴가 열리지 않았다.
- 두 프로그램의 Stop 목록이 Stop 단추 아래가 아닌 곳에 열렸다.
- 프로그램이 도는 동안 편집기 메뉴의 Run과 Debug가 흐렸다.
- 폭 1400에서 프로젝트 이름이 잘렸다.
- 제목 표시줄의 Rerun 아이콘이 바탕과 같은 초록이었다.
- Run/Debug Configurations 창이 임시 구성을 잘못 설명했고, 복사한 구성의 이름이 모두 같았다.

## 원본과 다른 점

원본이 올바르지 않은 SQL을 만드는 곳에서는 올바른 SQL을 쓴다.

- Extract subquery as CTE는 `in (subquery)`를 `in (select * from 이름)`으로 바꾼다. 원본은 `in 이름`으로 쓴다.
- NATURAL JOIN과 USING을 ON으로 바꿀 때 별칭이 있으면 별칭을 쓴다. 원본은 테이블 이름을 쓴다.
- Inline CTE는 괄호 안에 넣고 이름을 남긴다. 두 번 쓰인 CTE나 열 이름을 따로 적은 CTE에는 나오지 않는다.
- 바깥 열을 쓰는 하위 쿼리에는 Extract subquery as CTE가 나오지 않는다.
- `in`과 `is`의 Flip, `select *`의 GROUP BY 바꾸기, 열이 하나뿐인 INSERT의 열 지우기는 없다.
- USING과 NATURAL JOIN의 열은 데이터베이스가 보이는 순서로 편다.
- 고치지 않는 부분의 줄바꿈과 들여쓰기는 그대로 둔다. 원본은 문장의 일부를 다시 서식한다.
- CREATE와 ALTER의 참조, CALL, SET, 여러 테이블을 고치는 UPDATE에는 줄이 없다.
- Store table relation, Inject by Type, 검사 줄의 "Disable option"과 "Edit inspection profile setting"은 아직 없다.

## 시험

- `test/sql-tree.test.js`: 문장의 구조, 연산자의 순서, 데이터베이스마다 다른 문자열과 이름, 모르는 문장.
- `test/sql-intentions.test.js`: 기록한 줄의 순서와 동작마다의 결과. 네 스크립트의 모든 커서 자리에서 고친 글이 다시 읽히는지도 본다.
- `test/sql-intentions-vscode.test.js`: 파일과 콘솔의 테이블 정보, 이름 고쳐 쓰기, Qualify With…, Preview, 콘솔 검사의 다시 읽기와 닫기.
- `test/desktop-intentions-page.test.js`: 설정 페이지의 예시가 실제 결과와 같은지.
- `test/desktop-debug-window.test.js`, `test/java-run-config-dialog.test.js`, `test/java-context-launch.test.js`: 고친 문제.

## 설치본 결과

설치본을 확인한 뒤 적는다.
