# Desktop 0.497.0: SQL 파일의 구조와 새 SQL 파일의 이름

DataGrip 2026.3에서 `x.pks`를 만들고 File Structure를 열어 본 기록에 맞추었다.

## 새 SQL 파일의 이름

New > SQL File(Files, Project)과 New > Query File은 이름에 확장자가 있으면 그대로 두고, 없으면 `.sql`을 붙인다. 전에는 New > SQL File이 언제나 `.sql`을 붙여 `x.pks.sql`이 되었다. Database Explorer의 New > Query File은 이미 확장자를 그대로 두었지만 한글 확장자는 알아보지 못했다.

| 적은 이름 | 생기는 파일 |
| --- | --- |
| `x.pks` | `x.pks` |
| `y.txt` | `y.txt` (글 파일로 열린다) |
| `orders` | `orders.sql` |
| `주문 목록` | `주문 목록.sql` |
| `1. orders` | `1. orders.sql` |
| `a/b/x.pkb` | 폴더 `a/b`와 `x.pkb` |

규칙은 `src/desktop-new-resource.js`의 `withSqlEnding` 하나이고 세 곳이 같이 쓴다. 이미 있는 이름과 쓸 수 없는 이름은 전처럼 창에서 알린다. New > Query File은 `con`, `nul`처럼 Windows가 장치로 쓰는 이름을 파일 이름으로 받았는데, 이제 New > SQL File처럼 거절한다.

## File Structure (Ctrl+F12)

전에는 문장마다 "SQL statement · Line 2" 같은 줄이 있는 고르기 목록이었다. 이제 다른 파일과 같은 모양의 팝업이고 SQL의 것이 더 있다.

- 제목은 파일 이름이다.
- 체크 상자가 두 줄에 둘씩 있다: DDL statements (Ctrl+D), DML statements (Ctrl+M), Select statements (Ctrl+S), Other (Ctrl+O). 처음에는 DDL만 켜져 있다.
- 패키지와 본문 아래에 상수, 변수, 타입, 함수, 프로시저가 있다. 함수는 `price_of(number): number`처럼 매개변수의 타입과 돌려주는 타입을 보이고, 그 아래에 `return number`가 있다. 테이블 아래에는 열이 있다. 타입은 이름 뒤에 회색으로 나온다.
- 첫 단계는 펼쳐져 있고 그 아래는 접혀 있다. 커서가 있는 곳의 줄을 고른 채로 열고, 그 줄까지는 펼친다.
- Enter나 두 번 클릭은 그 이름으로 간다. Escape는 닫는다. 화살표를 빨리 두 번 눌러 접었다 펴는 것은 두 번 클릭으로 치지 않는다.
- 글자를 치면 맞는 줄로 좁혀진다. 한글도 조합하는 동안 바로 좁혀진다. PageUp과 PageDown은 한 화면씩 옮긴다.
- 스크롤한 목록에서 줄을 눌러도 목록이 제자리에 있다. 전에는 누를 때 목록이 튀어서 두 번 클릭이 다른 줄로 갔다. JSON, XML, HTML 파일의 팝업에서도 그랬고 함께 고쳤다.
- 긴 글을 읽는 사이에 다른 파일로 옮겼으면 열지 않는다.

아이콘은 직접 그렸고 색은 테마를 따른다.

문장은 `src/db/syntax`가 읽은 나무에서 뽑는다(`src/db/sql-structure.js`). 나무가 없는 문장, 곧 아직 다 쓰지 않은 문장은 낱말만 보고 이름과 멤버를 찾는다. 그래서 고치는 동안에도 줄이 남는다.

무엇을 만드는 문장인지는 CREATE와 종류 사이의 낱말로 정한다. 사이에 모르는 낱말이 있으면 뒤에 어떤 종류가 나와도 다른 것을 만드는 문장이다. 그래서 `create extension pgcrypto with schema public`은 스키마로, `create publication p for table t`는 테이블로 나오지 않는다. 이름 없는 `create index on t (a)`도 DDL이다.

SQL이 아닌 것이 섞인 글은 그 부분을 빈칸으로 두고 읽는다. 자리는 바뀌지 않는다.

- `pg_dump`가 만든 글의 `COPY ... FROM stdin;`부터 `\.` 줄까지. 그 안에 작은따옴표가 하나 있으면 뒤의 문장이 모두 사라졌다.
- Firebird의 `SET TERM ^ ;`. 이 줄이 정한 기호를 문장의 끝으로 본다.

방언은 다음 차례로 정한다: SQLite와 DuckDB 콘솔의 언어, 콘솔의 데이터 소스, SQL Dialects의 설정, 그 밖에는 Generic SQL. `DELIMITER` 줄이 있는 파일은 MySQL로 읽는다.

## Structure 창

- 같은 줄을 보인다. 여기서는 네 가지가 처음부터 모두 켜져 있다.
- View Options의 Show 네 줄이 이제 실제로 켜고 끈다. 전에는 체크만 있고 누를 수 없었다. SQLite, DuckDB, JDBC 콘솔에도 같은 줄이 있다.
- Group by type은 켰을 때의 모양을 본 적이 없어 그대로 누를 수 없다.
- 긴 문장은 앞부분과 `...`과 끝 3자로 줄인다. 여러 줄인 문장은 앞 42자이고 줄바꿈 하나를 세 글자로 센다. 전체가 보인 기록 셋이 이 규칙과 같다. 한 줄인 문장은 앞 47자다. 기록에서는 45자까지 보이고 그 뒤가 창 밖으로 나가 있어서, 47은 스크롤 막대의 길이로 어림한 수다.

Alt+Down과 Alt+Up은 이제 패키지 안의 함수와 프로시저에도 선다.

## 파일 도구 모음의 방언 목록

글자를 쳐도 목록이 줄지 않고 고른 줄도 바뀌지 않는다. Enter는 고른 줄을 쓴다. 기록한 DataGrip이 그랬다.

## 걸리는 시간

바쁜 PC에서 쟀다.

| 글 | 시간 |
| --- | --- |
| 패키지 본문 5,000줄(128 KB) 읽기 | 처음 50~75 ms, 다음부터 20~40 ms |
| 패키지 본문 514 KB 읽기 | 50~100 ms |
| 5,000줄이 넘는 패키지로 팝업 열기: 읽기와 그리기 | 약 80~110 ms와 14 ms |
| INSERT 20,000줄(2 MB) 읽기 | 220~370 ms |

긴 글은 25 ms마다 다른 일에 차례를 넘긴다. 줄이 200개를 넘으면 보이는 줄만 그린다. 그리기는 시험의 브라우저에서 잰 것이고, 설치한 앱에서는 아직 재지 않았다.

## 우리가 정한 것

기록이 없어 스스로 정했다. 원래와 다르면 고친다.

- 이름: 점 뒤에 빈칸이 없는 글자가 있으면 확장자로 본다. 그래서 `v1.2`에는 `.sql`을 붙이지 않는다.
- `COMMENT ON`, `DROP`, `TRUNCATE`, `CREATE USER`, `CREATE EXTENSION`은 DDL이다. `GRANT`, `SET`, 트랜잭션, 블록, `CALL`, `ALTER SESSION`, DuckDB의 `LOAD`는 Other다.
- 패키지를 모르는 방언에서 `CREATE PACKAGE`는 Other다.
- 뷰, 인덱스, 트리거, 이벤트, 스키마, 시퀀스, 데이터베이스 링크, 커서, 예외, 레코드와 객체 타입의 줄과 아이콘. DML과 Other의 줄은 SELECT와 같은 아이콘을 쓴다.
- 스키마가 붙은 이름은 점과 함께 보인다. 매개변수가 없으면 `f()`이다.
- 루틴 안의 지역 변수와 매개변수, 테이블의 제약과 외래 키는 줄이 없다. 기본 키인 열에만 열쇠가 붙는다.
- WITH의 이름은 전처럼 그 문장 아래에 둔다.
- 글자를 치면 맞는 줄과 그 위의 줄만 남고, 친 글자는 제목 자리에 나온다. 첫 Escape는 이것을 지운다.
- 팝업의 체크와 Structure의 체크는 따로 기억한다.
- Structure에서 끈 문장은 편집기 위의 경로에도 나오지 않는다. 둘이 같은 목록을 쓰기 때문이다.
- 다 쓰지 않은 패키지에서는 틀린 곳 뒤의 상수와 타입이 빠질 수 있다. 함수와 프로시저는 남는다.

## 남은 것

- 팝업 오른쪽 위의 톱니바퀴: 안에 무엇이 있는지 본 적이 없어 그리지 않았다.
- Group by type.
- HSQLDB의 `begin atomic ... end` 안에 문장이 여럿이면 두 번째 문장부터 따로 줄이 된다. `src/db/syntax`가 그 프로시저를 첫 세미콜론에서 끝내기 때문이다. `COPY`의 자료와 `SET TERM`도 구조에서만 처리했고 검사는 전과 같다.
- 방언이 없는 파일에서 PostgreSQL 함수의 `$$` 안 문장이 따로 줄이 된다. Generic SQL은 이 따옴표를 모른다.
- 설치한 앱에서는 아직 보지 않았다. `test/desktop-native-db-focus.cjs`는 새 팝업에 맞추었지만 돌리지 않았다.

## 시험

- `test/sql-structure.test.js`: 읽은 결과. 기록한 패키지, 네 묶음, 줄인 글, 방언, 다 쓰지 않은 글, 덤프와 Firebird의 글
- `test/sql-structure-vscode.test.js`: 확장과 창 사이, 그리고 브라우저에서 본 팝업의 자리와 키와 한글과 시간
- `test/tree-search.test.js`, `test/desktop-workbench-structure-view-options.test.js`: View Options
- `test/project-new-elements.test.js`, `test/desktop-new-resource.test.js`, `test/data-source-url.test.js`: 이름
- `test/db-sql-file-toolbar.test.js`: 방언 목록
