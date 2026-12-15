# Desktop 0.312.0 결과 표와 테이블 데이터의 편집

콘솔의 결과와 테이블 데이터를 그 자리에서 고친다. SQLite와 JDBC 엔진의 테이블 데이터 탭, SQLite의 DDL 편집기가 새로 생겼다. 0.311.0 설치본에서 찾은 차이도 고쳤다.

## 원본 기록

DataGrip 2026.3의 SQLite 소스에서 봤다. 기록은 `orig-dg/pages-0312/`에 있다.

- 결과의 열이 모두 한 테이블의 열이면 고칠 수 있다. 키가 없는 테이블과 `DISTINCT`도 된다. 식이 섞인 결과에는 편집 단추가 없고, 조인한 결과에서는 꺼져 있다.
- 고친 칸은 표시만 남고, Submit이 `DELETE`, `UPDATE`, `INSERT` 순서로 한 번에 보낸다. 한 문장이 한 행이 아닌 수를 건드리면 모두 되돌리고 표 아래에 붉은 줄이 나온다. 고친 것은 남는다.
- 테이블 데이터 탭은 자기 연결을 쓴다. 아래에 WHERE와 ORDER BY 칸이 있고, Tx, Commit, Roll Back, DDL 단추가 있다.
- 마지막 페이지는 테이블에서는 `SELECT COUNT(*)`를 먼저 실행하고, 콘솔에서는 같은 문장을 끝까지 읽어 `500 rows retrieved starting from -500`이라고 적는다.
- 표는 선택한 칸 없이 열린다. 다시 읽거나 정렬해도 선택한 자리는 그대로다.
- DDL 탭에는 Refresh와 데이터 편집 단추가 있고, 커서가 이름에 있다.

## 바꾼 것

- 결과 표의 편집
  - Enter나 글자로 칸을 고치고, Add Row, Delete Row, Clone Row, Revert Selected, Preview Pending Changes, Submit을 쓴다. 새 행에는 `<generated>`, `<default>`, `<null>`이 보인다.
  - 문장은 키가 있으면 키로, 없으면 모든 열로 행을 찾는다. SQLite, MySQL, MariaDB와 JDBC 엔진에서 같은 코드를 쓴다(`src/live-grid.js`, `src/db/grid-statements.js`).
  - 오류의 Details는 Query Error 창을 연다. 고친 것이 있을 때 다시 실행하면 묻는다.
- 테이블 데이터 탭(`src/live-table.js`)
  - SQLite와 JDBC 소스의 테이블과 뷰가 편집할 수 있는 탭으로 열린다. WHERE와 ORDER BY를 기억한다.
  - Tx를 Manual로 바꾸면 Commit과 Roll Back이 나온다. 트랜잭션을 연 채 탭을 닫으면 연결이 남아 다음에 이어진다.
  - 앞의 읽기 전용 SQLite 편집기를 지웠다.
- 페이지: Last Page가 모든 엔진에서 된다. Previous와 Next는 첫 행의 번호로 움직인다.
- DDL 편집기
  - SQLite 테이블과 뷰의 정의를 원본의 줄 나눔으로 보인다(`src/db/live/sqlite-definition.js`). 트리의 Ctrl+B와 DDL 단추, 테이블 데이터와 콘솔 결과의 DDL 단추가 연다.
  - MySQL과 MariaDB의 테이블도 트리와 DDL 단추에서 같은 편집기로 열린다. 전에는 도구 막대가 없는 파일이었다.
- 매개변수 창: 꺼진 Execute가 꺼진 색이고, 모든 줄이 보이고, 자리의 문맥이 잘리지 않는다.
- View Options의 Filter 목록이 길어지고, 스크롤 막대가 테마의 색을 따른다.
- SQLite 소스 여러 개가 함께 펼쳐진다. 묶음 폴더 옆의 "1 live session"을 뺐다.
- Output: 여러 줄 문장의 둘째 줄부터 28칸 들여 쓴다.
- 프로젝트 폴더가 다른 저장소 안에 있을 때 나오던 Git 알림을 뺐다.
- 탭과 파일 목록에서 이름 뒤의 숫자와 글자(오류 수, M, U)를 뺐다.
- 고침: JDBC 엔진에서 기본 키를 읽지 못해 결과를 고칠 수 없던 것. 실제 드라이버로 시험하다가 찾았다.

## 원본과 다른 점

- MySQL과 MariaDB의 테이블 데이터 탭은 앞 버전의 모양 그대로다. 콘솔의 결과는 새 편집을 쓴다.
- MySQL과 MariaDB의 DDL은 생성된 열, JSON, 외래 키가 있는 테이블에서 서버가 준 글을 그대로 보인다.
- 뷰의 정의를 고쳐 Submit할 수 없다. JDBC 엔진의 DDL은 없다.
- tables 같은 묶음의 오른쪽 클릭 메뉴가 아직 없다. 원본의 줄은 적어 두었다.
- 편집기 오른쪽 위에 오류와 경고의 수가 나오지 않는다.
- 0.311.0의 문서에 적은 트리와 콘솔의 차이가 남아 있다: JDBC 소스의 검사와 트리거, "1 of N" 스키마 목록, MySQL의 Server Objects, Explain Plan의 다른 엔진, 파일이 아닌 DuckDB와 DynamoDB의 콘솔.

## 시험

- `test/grid-statements.test.js`, `test/grid-source.test.js`: 만드는 문장과 고칠 수 있는 결과.
- `test/live-grid.test.js`, `test/live-table.test.js`: 실제 SQLite 파일과 실제 브라우저에서 고치고, 보내고, 되돌린다.
- `test/live-jdbc-driver.integration.test.js`: 실제 드라이버로 페이지, 마지막 행, Submit, 트랜잭션 안과 밖의 거절. SQLite JDBC 3.51.1과 MySQL Connector/J 26.7(MariaDB 11.4)로 통과했다.
- `test/grid.integration.test.js`: 실제 MariaDB의 결과 편집.
- `test/sqlite-definition.test.js`, `test/object-source.test.js`: DDL 편집기.
- PostgreSQL, Oracle, SQL Server, H2 같은 엔진의 편집은 서버나 드라이버가 이 컴퓨터에 없어 문장의 글만 시험했다.

## 설치본 결과

Maven 시험 프로젝트, SQLite 파일 하나, MariaDB 11.4로 눌러 봤다.

된 것

- 트리에서 Ctrl+B를 누르면 `crate (DDL) [second.sqlite]` 탭이 열리고 커서가 이름에 있다. 그 탭의 단추로 테이블 데이터가 열린다.
- 테이블 데이터: 칸을 고치고 Reload를 누르면 보내지 않은 것을 잃는다고 묻는다. Preview에 `UPDATE`가 나오고, Submit 뒤에 파일의 값이 바뀌었다.
- 키가 겹치는 값을 보내면 그 행이 붉어지고 아래 줄에 Details와 Focus row가 나온다. Details는 Query Error 창을 연다. 파일은 그대로다.
- 틀린 WHERE는 행을 두고 붉은 줄을 보인다.
- 콘솔: 1,200행의 마지막 페이지가 `701-1,200 of 1,200`으로 나온다. MariaDB 콘솔의 결과도 나온다.
- 매개변수 창에 세 줄이 다 보이고 꺼진 Execute가 흐리다. Filter 목록에 아이콘이 있고 스크롤 막대가 어둡다.
- 탭에 오류 수와 M, U가 붙지 않는다. 상태 표시줄에 DDL과 테이블의 경로가 나온다.
- 주 메뉴의 켜진 행은 앞 버전과 같다: Java 333개(꺼짐 187), Database 226개(꺼짐 93, MariaDB에 연결했을 때).

다른 점

- Database Explorer 도구 막대의 DDL 단추에 단축키 글자가 겹쳐 이름이 잘린다. 눌리기는 한다.
- 틀린 WHERE의 붉은 줄에 Details가 없다.
- 행이 없는 결과의 Output에 원본에 없는 "starting from 1"이 붙는다.
- SQLite의 수가 왼쪽에 붙는다. 원본은 오른쪽에 붙인다.

0.313.0에서 고친다. JDBC 소스의 테이블 편집은 설치본에서 누르지 않았다. 드라이버가 이 컴퓨터의 앱에 없어 실제 드라이버 시험으로 대신했다.
