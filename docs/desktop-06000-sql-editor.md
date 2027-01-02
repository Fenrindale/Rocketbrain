# 0.600.0 SQL 편집기

SQL 자동 완성의 설정이 일하고, 조인과 함수 호출에 힌트가 나오고, 데이터 소스가 없는 SQL 파일도 검사한다. SQL Generator와 DDL 데이터 소스도 더 많은 것을 쓰고 읽는다. 따로 적지 않은 것은 데이터베이스 모드의 이야기다.

## 자동 완성

`Settings > Editor > General > Code Completion`의 SQL 부분이다.

| 줄 | 설정 이름 | 처음 값 |
| --- | --- | --- |
| Custom aliases | `rocketbrain.sql.completion.customAliases` | 비어 있음 |
| Additional characters to accept completion | `rocketbrain.sql.completion.acceptCharacters` | 비어 있음 |
| Drag-n-Drop | `rocketbrain.sql.completion.dragDrop` | On collisions |
| Parameter info popup delay | `rocketbrain.sql.parameterInfoDelay` | 1000 ms |

- **Custom aliases**: 테이블 이름과 별명을 표에 적는다. `book`에 `bk`를 적으면 `JOIN` 제안도 `book bk on …`이 된다. 문장에서 이미 쓰고 있는 별명이면 `bk2`처럼 번호를 붙인다. DataGrip은 같은 별명을 한 번 더 써서 서버가 거절한다.
- **Additional characters**: 적은 글자를 누르면 고른 제안이 들어가고 그 글자가 뒤에 붙는다.
- `Ctrl+.`: 고른 제안과 점을 쓰고, 그 안에 있는 것의 목록을 연다. Java에서도 된다.
- 열린 목록에서 `Ctrl+Space`: 다른 스키마의 이름까지 넣어 목록을 다시 연다.
- `JOIN` 뒤에서는 외래 키로 잇는 제안이 테이블 이름보다 앞에, 열 이름만 같은 제안은 뒤에 온다. `ON` 뒤에서는 키 조건이 맨 위다.
- **Generate** (`Alt+Insert`): 목록이 방언마다 다르다. 예를 들어 PostgreSQL에는 `Security Policy`, `Event Trigger`, `Foreign Table`이 있다. 고르면 문장이 들어가고 이름이 차례로 골라져 있다. Firebird와 DuckDB에는 전처럼 공통 목록이 나온다.

꺼 둔 줄은 `Match case`, `Database`, `Refactoring`, `Live templates`, 기계 학습의 네 줄, 전체 메서드 시그니처다. SQL에서 바꿀 것이 없거나 뒤에 기능이 없다.

## 힌트

`Settings > Editor > Inlay Hints`에서 하나씩 끌 수 있다.

- `INSERT … VALUES`와 `INSERT … SELECT`의 값 앞에 열 이름. 이름이 열과 같으면 나오지 않는다.
- 내가 만든 함수와 프로시저를 부를 때 값 앞에 인수 이름. 서버의 함수에는 나오지 않는다.
- 외래 키로 잇는 `JOIN`의 `on` 앞에 두 테이블의 관계. `1..n<->1:`은 왼쪽의 여러 행이 오른쪽의 한 행과 만난다는 뜻이다. `on`이 외래 키 하나와 정확히 같을 때만 나온다.

Derby, Firebird, Oracle, SQL Server, CockroachDB에서는 조인의 힌트가 나오지 않는다. 이 엔진들의 키를 아직 읽지 않는다.

## WHERE가 없는 UPDATE와 DELETE

콘솔에서는 창 대신 편집기 아래에 노란 줄이 나온다. `Execute`는 그대로 실행하고, `Execute and Suppress`는 문장 위에 `-- noinspection SqlWithoutWhere`를 적고 실행한다. 글을 고치면 줄이 사라진다. DataGrip의 줄은 남아 있는데, 그러면 바뀐 문장을 확인 없이 보낼 수 있어서 다르게 했다. 콘솔이 아닌 곳에서는 전처럼 창이 묻는다.

## 검사와 고침

- 없는 이름에서 `Alt+Enter`: `Refresh schema`, `Add table to data source`, `Create table definition`, `Add column … to … table`. 마지막 것은 새 열이 든 Modify 창을 연다.
- **데이터 소스가 없는 SQL 파일**도 이름을 검사한다. 같은 방언의 모든 데이터 소스에서 이름을 찾고, 정의로 가기와 문서도 거기서 온다. 그 때문에 연결하지는 않는다. 한 곳이라도 다 읽지 못했으면 없는 테이블이라고 말하지 않는다.
- **DDL 데이터 소스의 파일**은 그 파일들에 있는 이름으로만 검사하고 완성한다. `INSERT`, `UPDATE`, `DELETE`와 함수, 시퀀스, 형식의 이름에서도 정의로 간다.
- `Current query file schema introspected` 검사를 끄면 콘솔 위의 안내 줄도 나오지 않는다.
- `GROUP BY` 고침이 `select *`에도 된다. 카탈로그의 열을 모두 적고 `*`는 그대로 둔다.

## 이동

- `Ctrl+Alt+B` (`Related Symbol`): 테이블에서는 그 테이블을 가리키는 외래 키, 외래 키 열에서는 가리키는 열, 함수에서는 언어처럼 이름과 이어진 것을 고른다.
- `Go to Type Declaration`은 DataGrip처럼 SQL에서 아무것도 하지 않는다.
- `Ctrl+Q`: `WITH`로 만든 이름과 서브쿼리의 별명에도 문서가 나온다. 그 열에서는 원래 테이블의 열을 보여 준다.
- 키워드에서 `Ctrl+F6`을 누르면 나오던 오류가 없어졌다.
- `Navigate` 메뉴의 `Jump to Query Console…`와 `Browse Query History`는 DataGrip처럼 데이터 소스가 있는 편집기에서만 나온다.

## 결과와 창

- 문장 바로 위의 주석이 결과 탭의 제목이 된다. 사이에 빈 줄이 없어야 하고 80자까지다.
- **Evaluate Expression**의 입력 칸에 색, 완성, 문제 표시와 전구가 있다. 그 칸에서는 글을 고치는 제안만 나온다.
- 실행 계획의 `Raw`는 표로 나오고, `Operations Tree`의 조인과 스캔에 아이콘이 있다.
- `Output` 기록을 인쇄할 수 있다. 세션을 고르는 목록에서 데이터 소스를 접을 수 있다(`←`, `→`, `Enter`, 클릭).
- 좁은 콘솔 도구 막대의 `>`는 마우스를 올리면 열리고, 벗어나거나 `Escape`를 누르면 닫힌다.
- SQLite의 `Explain Plan` 단추는 목록 없이 바로 실행한다.
- 도구 막대의 데이터 소스 목록은 폴더에 없는 것을 먼저 쓰고, 줄을 그은 다음 폴더에 있는 것을 쓴다.
- **Edit as Table…**: 편집기에서 고른 CSV 줄을 표로 연다. 구분자와 머리글을 먼저 묻고, 표에서 고친 값은 바로 글에 들어간다. 저장은 편집기에서 한다.
- 표로 연 CSV 파일의 내용은 그대로인데 백신 같은 다른 프로그램이 파일의 변경 시각만 바꾸면, 저장을 거절하던 것을 고쳤다. 내용이나 수정 시각이 바뀌었으면 지금처럼 거절하고 덮어쓰지 않는다.
- 고른 글의 메뉴에 `Search with Google`이 있다. 누르면 기본 브라우저가 열린다.
- `Settings > Database > Query Execution`의 `Split a script for execution in Generic and ANSI SQL dialects`가 일한다. 처음 값은 모든 부분이 아는 SQL일 때만 세미콜론 없이 이어진 문장을 나눈다.

## SQL Generator

- `Use surrogate (auto-generated) names`: 서버가 붙인 제약 이름까지 쓴다. 처음에는 꺼져 있고, 그러면 이름을 빼고 쓴다. **0.599까지는 늘 썼다.**
- `Reformat generated code`: SQL 코드 스타일로 정리한다.
- `Place constraints`를 모든 엔진에서 고를 수 있다. ClickHouse에는 없고, DuckDB에는 `After table`이 없다.
- **Dump** 탭: 폴더와 `Layout`을 고르고 `Dump`를 누르면 객체마다 파일을 하나씩 쓴다. 이름 쓰는 법과 제약 위치는 첫 탭에서 고른 대로다. 내용이 다른 파일이 이미 있으면 바꿀지 묻는다.

`Regenerate database-provided code`는 꺼 두었다. DataGrip에서 무엇이 달라지는지 보지 못했다. 내가 만든 `Layout`을 쓰는 것도 아직 없다.

## DDL 데이터 소스

- 트리에 파일의 함수, 프로시저, 시퀀스, 형식, 패키지, 동의어가 나온다. `select *`로 만든 뷰의 열도 나온다.
- 그 줄들의 메뉴가 DataGrip의 차례를 따른다. `Generate DDL to Clipboard`는 파일에 있는 문장을 복사한다. 파일을 고치는 줄은 꺼져 있다.
- `Dump to DDL Data Source`는 드라이버로 읽는 엔진에서도 시퀀스, 형식, 함수, 트리거, 규칙을 쓴다. `Order`로 번호를 붙인 파일을 차례로 실행하면 같은 스키마가 된다.
- MySQL과 MariaDB는 연결하지 않은 데이터 소스도 덤프한다. 그때 연결된다. 보이지 않는 스키마가 있으면 보이는 것만 쓸지 모두 쓸지 묻는다.
- 객체가 없어져 남은 파일은 휴지통으로 옮길지 묻는다. 전에 덤프가 쓴 파일이고 그 뒤로 아무도 고치지 않은 것만 묻는다. 0.599까지 쓴 파일은 기록이 없어서 묻지 않는다.

## 확인한 것

- 덤프한 파일을 차례로 실행해 같은 스키마가 되는지: PostgreSQL, H2, HSQLDB, Derby, DuckDB, Firebird, MySQL, MariaDB의 실제 서버
- SQL Generator의 세 가지 제약 위치: PostgreSQL, H2, HSQLDB, Derby, Firebird, MySQL, MariaDB
- 조인과 인수의 힌트에 쓰는 키와 이름: PostgreSQL, H2, HSQLDB, DuckDB, SQLite. 인수 이름은 MySQL과 MariaDB에서도
- Generate 목록의 문장: PostgreSQL, H2, HSQLDB, Derby, MySQL, MariaDB에서 실행했다. 서버의 파일, 클래스, 권한이 있어야 하는 몇 줄(`Extension`, `Tablespace`, H2의 `Trigger`와 `Aggregate`, Derby의 `Role`, MySQL과 MariaDB의 `Schema`, `User`, `Role`)은 그 이유로 거절되는 것까지만 봤다.

Oracle, SQL Server, CockroachDB, ClickHouse는 실제 서버에서 확인하지 않았다.

## DataGrip과 다르거나 보지 못한 것

- `Edit as Table…`은 CSV 형식 창 대신 목록 두 개로 묻는다.
- 자동 완성의 차례는 SQLite에서 본 22곳 가운데 일부가 아직 다르다. 예를 들어 `left` 뒤에는 `OUTER JOIN`이 먼저 나온다.
- 콘솔 메뉴의 `Send to Workspace Console`은 꺼져 있다. 여러 데이터 소스를 한 문장에서 읽는 Workspace가 아직 없다.
- `Execute and Suppress`가 적는 주석과 `select *`의 `GROUP BY` 글은 DataGrip에서 보지 못했다.
- PostgreSQL의 실행 계획은 아직 콘솔과 다른 세션에서 읽는다. 콘솔의 임시 테이블은 보이지 않는다.
- SQL Resolution Scopes의 편집과 언어 주입은 아직 없다.

## 설치본 확인

0.602.0과 함께 공개한다. [Windows x64 빌드 53319867286](https://github.com/Fenrindale/Rocketbrain/actions/runs/53319867286)의 격리 설치본과 실제 PostgreSQL에서 **18건**을 확인했다. 조인과 함수 호출의 힌트, 직접 정한 별칭, `WHERE`가 없는 `UPDATE`의 막대, 결과의 제목, `Evaluate Expression`의 색과 완성과 오류 표시를 검사했다.
