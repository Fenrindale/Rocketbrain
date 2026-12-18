# Desktop 0.339.0 SQLite Explain Plan

SQLite 콘솔에서 Explain Plan을 누르면 원본처럼 Database Output에 Query Plan 탭이 열리고, SQLite가 세운 계획이 Operation, Params, Raw Desc 세 칸의 나무로 나온다. 이전에는 MySQL과 MariaDB에서만 되고 SQLite 콘솔에서는 "MySQL and MariaDB" 안내만 나왔다.

## 원본 기록

DataGrip 2026.3 격리본에서 SQLite 파일에 새 콘솔을 열고 SELECT 여러 개를 Explain Plan으로만 돌려 보았다. 문장은 실행하지 않았다. 표 하나 찾기, 조인과 ORDER BY, GROUP BY, IN 하위 쿼리와 스칼라 하위 쿼리, MATERIALIZED WITH와 DISTINCT, UNION에서 나무의 이름, 아이콘, Params, Raw Desc, 오른쪽 Property 칸, Raw 화면, 하위 쿼리 안에 커서가 있을 때 먼저 뜨는 Statements 창을 적었다.

## 바뀐 것

| 자리 | 동작 |
| --- | --- |
| 나무 | 맨 위는 Select(INSERT는 Insert, UPDATE는 Update, DELETE는 Delete)이고 그 아래에 SQLite의 EXPLAIN QUERY PLAN 줄이 부모 번호대로 놓인다 |
| 이름 | `SCAN 표`는 Full Scan, 색인이나 기본 키를 쓰는 `SEARCH`는 Index Scan, USING이 없는 `SEARCH`는 Full Scan, 임시 B-tree는 Group By, Order By, Unique, `LIST SUBQUERY`와 `SCALAR SUBQUERY`는 Subquery, UNION 같은 묶음은 Union이다. 그 밖의 줄은 `Operation (CREATE BLOOM FILTER)`처럼 앞의 대문자 낱말을 괄호에 넣는다 |
| Params | 표가 있는 줄은 `table: 별칭;`, 스칼라 하위 쿼리는 `Scalar;` |
| Raw Desc | SQLite가 쓴 글 그대로 |
| 칸 | Rows와 Actual Rows 칸이 없다. Operation, Params, Raw Desc만 있다 |
| Property | 고른 줄의 `Operation | full scan`, `Table | r`, 그리고 SQLite의 글이 값 없이 나온다. 위의 굵은 제목은 없다 |
| UNION | SQLite의 COMPOUND QUERY와 MERGE 줄은 Union 하나가 되고 양쪽 쿼리가 그 아래에 놓인다 |
| Raw | 왼쪽 Raw를 누르면 눌린 채로 남고 아래에 Operations Tree와 Raw 탭이 생긴다. Raw에는 SQLite EXPLAIN의 addr, opcode, p1~p5, comment가 줄마다 나오고 빈 값은 `<null>`이다. 이전에는 이 단추가 Show Tree로 이름이 바뀌었다. MySQL과 MariaDB도 같다 |
| 왼쪽 단추 | Copy Original Query Plan과 Flame Graph는 원본처럼 꺼져 있고, Flame Graph의 설명은 "Flame Graph (No suitable columns)"다 |
| Explain 단추 | SQLite 콘솔 도구 막대의 Explain 단추가 켜진다. 그 메뉴의 Explain Analyse는 문장을 실행하므로 SQLite에서는 꺼져 있다 |
| Statements | 커서가 하위 쿼리나 UNION의 한쪽 안에 있으면 Execute처럼 Statements 창이 먼저 떠서 계획을 볼 쿼리를 고른다. Escape로 닫으면 아무것도 하지 않는다. MySQL과 MariaDB 콘솔도 같다 |

### 0.338.0 설치본에서 찾은 것

- Database Explorer에서 데이터 소스 줄의 Tools ▸ Full-Text Search…가 꺼져 있었다. 그 행에 명령이 없었다. 이제 스키마나 표 줄에서처럼 Full-text Search 창을 연다.

## 스스로 정한 것

- 계획은 데이터 소스의 메타데이터 연결에서 `EXPLAIN QUERY PLAN`과 `EXPLAIN`으로 읽는다. 둘 다 문장을 실행하지 않는다. 콘솔의 트랜잭션에는 들어가지 않는다.
- SELECT, WITH, VALUES, INSERT, REPLACE, UPDATE, DELETE 문장 하나만 받는다. PRAGMA나 CREATE처럼 다른 문장, 또는 세미콜론으로 이어진 여러 문장은 안내를 띄운다. 원본이 이런 문장에서 무엇을 하는지는 보지 못했다.
- 원본에서 보지 못한 SQLite 줄의 이름은 정했다. `CORRELATED`가 붙은 하위 쿼리는 Params에 `Correlated;`를, INTERSECT와 EXCEPT는 Intersect와 Except를, `USE TEMP B-TREE FOR RIGHT PART OF ORDER BY`도 Order By를 쓴다.
- INSERT, UPDATE, DELETE의 맨 위 이름(Insert, Update, Delete)은 정했다. 원본에서 고치는 문장의 계획은 보지 않았다.
- 나무는 400줄까지 보여 준다. Raw는 5000줄까지다.

## 원본과 다른 점

- 원본의 Raw는 정렬과 거르기가 되는 결과 표다. Rocketbrain은 칸을 맞춘 읽기 전용 글이다.
- 원본 왼쪽의 New AIR Session for Plan 단추는 없다. AI 기능이라 넣지 않았다.
- 원본은 줄 앞에 화살표, 열쇠, 표 아이콘을 그린다. Rocketbrain의 Query Plan 탭은 MySQL에서처럼 아이콘을 그리지 않는다.
- 원본의 SQLite 드라이버는 UNION을 `UNION USING TEMP B-TREE`로 나타냈고, Rocketbrain이 쓰는 SQLite는 같은 문장을 `MERGE (UNION)`으로 나타낼 수 있다. 어느 쪽이든 Union 하나로 보이지만 Raw Desc의 글은 SQLite가 쓴 대로다.
- Explain Analyse는 SQLite에서 아직 꺼져 있다.
- Query Plan 탭 오른쪽 위에는 원본의 "console_18 [second.sqlite] 54 ms" 대신 데이터 소스 고르기 칸(second.sqlite)이 있고, 표 위에 "Explain Plan · second.sqlite · query …" 줄이 더 있다. MySQL과 MariaDB의 계획에서도 같고 이 판에서 바꾸지 않았다.

## 시험

- `test/sqlite-plan.test.js`: 메모리 안의 SQLite로 만든 계획이 원본에서 본 이름과 Params, Raw Desc, Property가 되는지, 문장을 실행하지 않는지, 문장 하나만 받는지, 실제 SQLite 파일의 콘솔 서비스로 계획을 읽는지, Statements 창에서 고른 쿼리만 설명하고 Escape면 아무것도 하지 않는지.
- `test/sqlite-plan-ui.test.js`: 브라우저에서 Query Plan 탭이 세 칸과 Property, Raw 탭, 꺼진 단추를 보여 주는지.
- `test/database-output.test.js`: Database Output이 SQLite 계획의 Params, Raw Desc, Property, Raw 표를 그대로 넘기는지.
- `test/full-text-search-vscode.test.js`: 기록한 DataGrip 메뉴의 Full-Text Search… 행이 모두 창을 여는 명령을 갖는지.

## 설치본 결과

설치한 0.339.0(커밋 59e8d298)에서 시험용 프로젝트와 second.sqlite로 확인했다.

- second.sqlite 콘솔의 도구 막대에서 Explain 단추가 켜져 있었다. 누르니 Explain Plan은 켜져 있고 Explain Analyse는 흐리게 꺼져 있었다.
- `SELECT n FROM big UNION SELECT id FROM aa_child` 끝에 커서를 두고 Explain Plan을 누르니 Statements 창이 "SELECT n FROM big"과 전체 문장 두 줄로 떴다. 전체 문장이 골라져 있었고 Enter를 누르니 Database Output에 Query Plan 탭이 열렸다.
- 나무는 Select 아래 Union(Raw Desc "MERGE (UNION)"), 그 아래 Full Scan(`table: big;`, "SCAN big"), Full Scan(`table: aa_child;`, "SCAN aa_child"), Order By("USE TEMP B-TREE FOR ORDER BY")였다. 칸은 Operation, Params, Raw Desc 셋이었다.
- 첫 Full Scan을 고르니 오른쪽에 Operation full scan, Table big, SCAN big이 나왔다. Copy Original Query Plan과 Flame Graph는 꺼져 있었다.
- 왼쪽 Raw를 누르니 단추가 이름 그대로 눌린 모양이 되고, 아래에 Operations Tree와 Raw 탭이 생겨 addr, opcode, p1~p5, comment 줄이 나왔다. 빈 값은 `<null>`이었다. 다시 누르니 나무로 돌아왔다.
- Database Explorer의 second.sqlite 줄 오른쪽 메뉴 Tools ▸ Full-Text Search…가 켜져 있었고, 누르니 second.sqlite와 표 아홉 개를 둔 Full-text Search 창이 열렸다. Escape로 닫았다.
- 주 메뉴의 켜진 행은 Java 416개(꺼짐 110), Database 248개(꺼짐 71)다. Test History 아래의 실행 다섯 줄을 한 행으로 세면 841행 가운데 660행, 78.5%다.

누르지 않은 것: Full-text Search 창의 Search, Statements 창의 Customize.
