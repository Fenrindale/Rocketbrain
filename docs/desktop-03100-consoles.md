# Desktop 0.310.0 모든 엔진의 쿼리 콘솔

지금까지 MySQL과 MariaDB가 아닌 데이터 소스의 콘솔은 SELECT만 실행했고 파일로 남지 않았다. 이제 DataGrip처럼 모든 소스의 콘솔이 파일이고, 저마다 자기 연결을 가지며, 어떤 SQL이든 실행한다. 0.309.0 설치본에서 찾은 차이도 고쳤다.

## 원본 기록

DataGrip 2026.3과 IntelliJ IDEA 2026.3에서 봤다. 기록은 `orig-dg/pages-0309/`와 `orig-idea/pages-0310/`에 있다.

- File › New › Query Console은 묻지 않고 포커스가 있는 소스의 다음 콘솔(console, console_1…)을 만든다. 콘솔을 만드는 것만으로는 소스에 연결하지 않는다.
- 콘솔의 도구 막대: Execute, Explain Plan, 기록, 매개변수, 설정, In-Editor Results, Tx, Stop, Playground, 오른쪽 끝의 스키마.
- IntelliJ IDEA에서 도구 창을 오른쪽으로 옮기면 버튼이 오른쪽 줄의 맨 아래(알림 다음)로 간다. 아래로 옮기면 아래 묶음의 맨 위에, 다시 왼쪽으로 옮기면 왼쪽 묶음의 끝에 온다.

## 바꾼 것

- `src/db/live/`: 콘솔의 연결.
  - 대상은 Oracle, SQL Server, PostgreSQL, H2, HSQLDB, Apache Derby, CockroachDB, Firebird, ClickHouse, 그 밖의 JDBC 드라이버, SQLite다.
  - 실행하면 그때 연결한다. Tx: Auto와 Manual, 커밋과 롤백, Stop, 매개변수, 실행 기록을 MySQL 콘솔과 같은 자리에서 쓴다.
  - SQLite는 사본이 아니라 파일에 바로 쓴다. 파일 하나를 한 프로세스만 열 수 있는 H2, HSQLDB, Derby에서는 Database Explorer와 콘솔이 한 프로세스를 나눠 쓴다.
  - 읽기 전용 소스에서는 쓰는 문장이 실행되지 않는다.
- 콘솔 파일은 Scratches and Consoles와 DataGrip Files에 나오고, 앱을 다시 열어도 남는다. 앞 버전에서 만든 콘솔 파일은 자기 소스를 찾아간다.
- 코드 완성이 연결된 소스의 스키마, 테이블, 뷰, 열을 내놓는다. 이름은 엔진의 따옴표 규칙을 따른다.
- Database Explorer
  - 소스의 오른쪽 클릭 메뉴가 엔진과 상관없이 같다. 전에는 Query Console, Refresh, Deactivate, Duplicate, Remove가 MySQL과 MariaDB에서만 됐다.
  - 원본에 없는 "New Query Console", "Run Current Query", "Disconnect" 줄과 줄 끝의 단추를 뺐다.
  - Delete와 Ctrl+F5, 도구 막대의 Edit Data, New 목록의 Query Console이 모든 엔진에서 된다.
- IntelliJ IDEA에서처럼 Java 모드의 콘솔에도 도구 막대가 있다.
- 0.309.0에서 찾은 차이
  - 새 데이터 소스 창의 Driver에 목록 화살표가 있다.
  - New Query File의 Location이 대문자 드라이브를 쓴다.
  - Project 보기의 Alt+←와 Alt+→가 보기를 바꾼다.
  - 메서드 중단점을 한 번 더 누르면 없어진다.
  - 도구 창을 옮기면 버튼이 그쪽 줄로 간다. 오른쪽 창의 머리글에 도구 버튼이 모두 나온다.
  - Copy 창이 소스 루트 안의 모든 파일에 Path from Source Root를 보인다.

## 원본과 다른 점

- MySQL과 MariaDB가 아닌 엔진의 Database Explorer는 테이블과 열만 보인다. 스키마와 종류별 묶음, 키, 인덱스는 다음 버전에서 넣는다.
- DuckDB와 DynamoDB의 콘솔은 아직 파일이 아니다.
- 콘솔의 Explain Plan은 MySQL과 MariaDB에서만 된다. 다른 엔진의 콘솔에서는 단추가 꺼져 있다.
- 메서드 중단점의 표시는 원본의 마름모가 아니라 동그라미다.
- 아래 도구 창은 왼쪽과 오른쪽으로 나뉘지 않는다. Bottom Left와 Bottom Right가 같은 자리다.

## 시험

- `test/live-consoles.test.js`: SQLite 파일과 JDBC 프로세스의 실행, 트랜잭션, 취소, 읽기 전용, 메타데이터, 소스 메뉴.
- `test/live-console-completion.test.js`, `test/sql-lexis.test.js`, `test/earlier-console-files.test.js`: 코드 완성, 문장 나누기, 앞 버전의 콘솔 파일.
- `test/sqlserver-workbench-bridge.test.js`: 콘솔 파일에서 Run을 누르면 자기 소스에 연결한다.
- 엔진별 `*-provider`, `*-worker`, `*-command-bridge` 시험을 새 흐름에 맞게 고쳤다.
- 실제 서버로 시험한 엔진은 MariaDB(JDBC)와 SQLite다. Oracle, SQL Server, PostgreSQL, H2, HSQLDB, Derby, CockroachDB, Firebird, ClickHouse는 드라이버가 이 컴퓨터에 없어 대역으로만 시험했다.

## 설치본 결과

Maven 시험 프로젝트와 SQLite 파일 두 개로 눌러 봤다. MariaDB 11.4는 콘솔과 소스 메뉴만 봤다.

된 것

- File › New › Query Console이 연결하지 않은 SQLite 소스의 콘솔 파일을 만든다. 실행하면 연결한다.
- SELECT, CREATE TABLE, INSERT가 파일에 바로 실행된다. Tx를 Manual로 바꾸고 넣은 행이 롤백으로 없어진다. 매개변수 창이 열리고, Ctrl+Space가 테이블 이름을 내놓는다.
- 앱을 다시 열어도 콘솔 파일이 자기 소스를 기억하고 실행된다. Java 모드에서도 같은 도구 막대로 실행된다.
- SQLite 소스의 오른쪽 클릭 메뉴에서 Refresh, Deactivate(열린 트랜잭션이 있으면 묻는다), Properties, Delete 키의 질문까지 된다. "New Query Console"과 "Disconnect" 줄은 없다.
- 0.309.0의 차이: Driver 화살표, 대문자 드라이브, Alt+←와 Alt+→, 메서드 중단점 끄기, 오른쪽으로 옮긴 Project의 버튼과 머리글, 한 줄 메뉴, Query.sql의 Copy 창.
- 주 메뉴의 켜진 행은 0.309.0과 같다: Java 333개(꺼짐 187), Database 223개(꺼짐 96).

다른 점

- MySQL과 MariaDB의 콘솔이 읽기 전용으로 열려 INSERT와 DDL이 거절된다. 상태 표시줄에서 바꿔야 쓸 수 있다. 원본은 소스의 Read-only를 켰을 때만 막는다.
- 매개변수 값이 글자로 들어간다. 원본은 값을 SQL 그대로 넣는다. 이름 옆의 흐린 글도 "SQL"이 아니라 `label = _` 같은 자리의 문맥이다.
- 커밋과 롤백 단추가 Tx 옆이 아니라 편집기 탭 줄 끝에 있다.
- Output의 문장이 원본과 다르다. 원본은 DDL에 "completed in", 트랜잭션에 "transaction committed"와 "transaction rolled back"을 쓰고, 문장 끝의 세미콜론을 빼고, 서버의 오류 글을 그대로 보인다.
- 결과 집합이 없는 문장도 Result 탭을 만든다. 한 테이블의 결과 탭 이름은 원본에서 `main.crate`다.
- 오류가 편집기 아래의 붉은 줄이 아니라 알림으로 나온다.
- SQLite의 Tx 목록에 원본에 없는 격리 수준이 있다.
- SQLite 소스를 골라도 도구 막대의 Deactivate와 Jump to Query Console이 꺼져 있다. 소스 메뉴의 New에서 Query File과 Data Source from URL 같은 행이 꺼져 있다.
- 콘솔 파일과 테이블 데이터의 이동 경로가 내부 폴더 이름을 보인다.
- 코드 완성이 글자를 칠 때는 저절로 나오지 않는다.
- Java 모드에서 Database Output이 아주 낮은 높이로 열린다.

0.311.0에서 고친다. DuckDB와 다른 엔진의 콘솔, Remove, 클립보드를 쓰는 행은 누르지 않았다.
