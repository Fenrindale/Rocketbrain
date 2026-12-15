# Desktop 0.311.0 Database Explorer의 트리와 DataGrip 콘솔

Database Explorer가 모든 엔진에서 DataGrip과 같은 묶음으로 나온다. 0.310.0 설치본에서 찾은 콘솔의 차이도 고쳤다.

## 원본 기록

DataGrip 2026.3의 SQLite 소스에서 봤다. 기록은 `orig-dg/pages-0311/`에 있다.

- 소스 아래에 스키마, Server Objects, Query Files가 있다. 스키마 아래는 tables, virtual tables, views, 테이블 아래는 columns, keys, foreign keys, indexes, checks, triggers다. 묶음 이름 뒤에 개수가 붙고, 빈 묶음은 나오지 않는다.
- 잎은 정의를 흐린 글로 보인다: 열의 형식과 기본값, 키의 열, 외래 키의 대상, 인덱스의 조건, 검사의 식, 트리거의 시점.
- 눈 모양 단추의 View Options는 한 목록이다: Filter, View in Groups, Show Elements, Node Details.
- 콘솔에서 실행한 문장은 줄 번호 옆에 체크나 붉은 느낌표, 줄 끝에 걸린 시간이 남고, 마지막 문장에 테두리가 생긴다. 오류는 편집기 아래의 붉은 줄에 나온다.
- Tx가 Manual이면 바로 뒤에 Commit과 Roll back이 나온다. 트랜잭션이 열려 있는 동안 Tx는 꺼진다.
- 상태 표시줄의 왼쪽에 `Database Consoles › 소스 › 콘솔`이 나온다.

## 바꾼 것

- 트리
  - 모든 엔진이 같은 코드로 그려진다(`src/db/source-tree.js`, `engine-tree.js`). 엔진별 트리 파일 여덟 개를 지웠다.
  - SQLite는 파일의 정의를 직접 읽어 생성된 열, 검사, 트리거, 가상 테이블까지 보인다. MySQL과 MariaDB는 키, 인덱스, 검사, 트리거를, JDBC 소스는 드라이버가 알려 주는 키와 인덱스를 보인다.
  - 소스에 붙인 SQL 파일이 Query Files에 나온다.
- View Options가 원본의 순서와 제목을 따른다. Filter는 그 자리에서 종류를 고르는 목록을 연다.
- MySQL과 MariaDB의 콘솔이 쓰기까지 실행한다. 소스의 Read-only를 켰을 때만 막는다. `DELIMITER`와 프로시저 본문을 한 문장으로 다루고, CALL이 준 결과 집합마다 탭을 만든다.
- 매개변수의 값은 적은 그대로 SQL에 들어간다. 이름 옆에는 자리의 문맥(`label = _`)이 보이고, 빈 값이 있으면 Execute가 꺼진다. 콘솔은 앞에 넣은 값을 기억한다.
- 도구 막대: Commit과 Roll back이 Tx 바로 뒤에 있다. SQLite의 Tx 목록에 격리 수준이 없다.
- Output
  - 문장에 색이 있고, 끝의 세미콜론이 빠진다. DDL에 `completed in`, 트랜잭션에 `transaction committed`와 `transaction rolled back`, 모드를 바꾸면 `Manual transaction mode ON`이 나온다.
  - 서버의 오류를 코드와 함께 그대로 쓴다. 예: `[1] [SQLITE_ERROR] SQL logic error (no such table: nowhere)`.
  - Output 탭의 막대에도 Tx, Commit, Roll back이 있다. 머리 줄에 마지막 문장의 시간이 나온다.
- 결과 집합이 없는 문장은 탭을 만들지 않는다. 한 테이블의 결과는 탭 이름이 `main.crate` 꼴이다. 다음 문장이 실패해도 앞 결과의 탭이 남는다.
- 편집기에 실행한 문장의 체크, 오류 표시, 시간, 테두리, 실행 중의 초록 바탕이 있다. 오류는 알림 대신 편집기 아래의 붉은 줄에 나온다.
- 상태 표시줄의 경로가 두 모드에서 나온다. 콘솔과 테이블 데이터는 자기 소스 아래의 자리를 보인다. 왼쪽 아래의 "Rocketbrain · …" 글을 뺐다.
- 소스 메뉴의 New › Query File…, Data Source Templates, Workspace Data Source, Data Source from File/Folder, Data Source from URL, Driver와 Navigation › Jump to Query Console…을 켰다.
- SQLite 데이터 소스 창에서 원본에 없는 안내문을 뺐다.

0.310.0의 문서는 코드 완성이 글자를 칠 때 나오지 않는다고 적었다. 시험이 글자를 한꺼번에 넣어서 생긴 잘못이었다. 한 글자씩 치면 목록이 나온다.

## 원본과 다른 점

- PostgreSQL과 SQL Server 같은 JDBC 소스의 트리에는 검사와 트리거가 없다. 보일 스키마를 고르는 "1 of N" 목록도 없다.
- MySQL의 Server Objects가 없고, 현재 스키마가 아닌 스키마의 테이블은 열까지 펼쳐지지 않는다.
- View Options의 Single-Object Levels, Generated Objects, Virtual Objects, Introspection Level Icons는 꺼져 있다.
- 소스 메뉴의 New Query File은 만든 파일을 그 소스에 붙이지 않는다.
- 체크와 오류 표시가 줄 번호의 오른쪽이 아니라 왼쪽에 있다.
- 결과 표는 읽기만 한다. 원본은 콘솔의 결과에서도 행을 고치고, DDL과 Pin 단추가 있다. "N of N loaded rows" 줄은 원본에 없다.
- Explain Plan은 MySQL과 MariaDB에서만 된다. DuckDB와 DynamoDB의 콘솔은 아직 파일이 아니다.
- WHERE가 없는 UPDATE와 DELETE를 묻는 창은 원본의 모양을 보지 못했다.

## 시험

- `test/database-tree.test.js`, `test/desktop-database-explorer.test.js`: 실제 SQLite 파일의 트리, View Options, 드라이버와 MySQL의 묶음.
- `test/console-run-marks.test.js`, `test/database-output.test.js`, `test/sql-console-parameters.test.js`, `test/sql-lexis.test.js`: 실행 표시, Output의 글, 매개변수, 문장 나누기.
- `test/desktop-workbench.test.js`: 콘솔 도구 막대, 매개변수 창.
- `test/managed-console-live.test.js`, `test/managed-console-batch-live.test.js`: 실제 MySQL과 MariaDB에서 콘솔을 열고, 쓰고, 다시 연다.
- 다른 엔진의 트리와 콘솔은 드라이버가 이 컴퓨터에 없어 대역으로만 시험했다.

## 설치본 결과

Maven 시험 프로젝트, SQLite 파일 두 개, MariaDB 11.4로 눌러 봤다.

된 것

- SQLite 콘솔: UPDATE를 실행하면 체크, 시간, 테두리가 남는다. Tx를 Manual로 바꾸면 Commit과 Roll back이 나오고, 넣은 행이 Roll back으로 없어진다. 없는 테이블을 읽으면 편집기 아래에 붉은 줄이 나온다.
- 매개변수 창: 문맥이 나오고, 값이 다 찰 때까지 Execute가 눌리지 않는다. `'z'`와 `0`을 넣어 실행했고 결과 탭의 이름은 `main.crate`다.
- MariaDB 콘솔: 모드를 바꾸지 않고 INSERT가 실행된다.
- 트리: Demo SQLite와 MariaDB가 같은 묶음으로 펼쳐진다. View Options의 목록과 Filter가 열린다. 소스 메뉴의 New와 Navigation › Jump to Query Console…이 열린다.
- 상태 표시줄의 경로가 콘솔, 테이블 데이터, 파일에서 나온다. SQLite 데이터 소스 창에 안내문이 없다.
- 주 메뉴의 켜진 행: Java 333개(꺼짐 187), Database 226개(꺼짐 93).

다른 점

- 매개변수 창의 꺼진 Execute가 켜진 것처럼 보인다. 두 번째 줄이 반만 보이고, `label = _`가 `label =…`로 잘린다.
- 매개변수 창과 Filter 목록의 스크롤 막대가 흰색이다. Filter는 한 번에 여섯 줄만 보인다.
- SQLite 소스는 Refresh를 한 소스 하나만 펼쳐진다. 다른 소스를 Refresh하면 앞의 트리가 접힌다. 앱을 다시 켜면 Refresh 전까지 펼칠 수 없다.
- 소스를 묶은 폴더 옆에 원본에 없는 "1 live session"이 나온다.
- tables 같은 묶음에는 오른쪽 클릭 메뉴가 없다.

0.312.0에서 고친다. DuckDB와 DynamoDB의 콘솔, 오류 줄의 Copy, New › Query File…은 누르지 않았다.
