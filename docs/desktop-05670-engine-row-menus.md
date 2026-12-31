# 0.567.0 PostgreSQL·Oracle·SQL Server·H2의 행 메뉴

Database Explorer에서 이 네 엔진의 행을 오른쪽 단추로 누르면 DataGrip 2026.3과 같은 메뉴가 나온다. 지금까지는 어느 엔진이든 SQLite의 메뉴를 썼다. `Alt+Insert`와 `File > New`의 목록도 같다.

## 엔진마다 다른 것

| 엔진 | `New`에 더 있는 것 | 그 밖에 |
| --- | --- | --- |
| PostgreSQL | Materialized View, Operator, Sequence, Collation, Schema, Language, Database, Role, User | `Refresh Materialized View`, `Disable triggers/constraints`, `pg_dump`·`pg_restore`, `Introspection Level` |
| Oracle | Materialized View, Sequence, User | 스키마에는 `Modify Schema…`가 없다 |
| SQL Server | Sequence, Schema, Database Principal, Database, Server Principal | 뷰의 `New`에 Index가 있다 |
| H2 | Sequence, Constant, Schema, Role, User | 루틴에는 `Run`이 없다 |

- PostgreSQL과 Oracle의 materialized view는 뷰와 다른 메뉴를 쓴다.
- 항목이 하나뿐인 묶음에는 그 항목의 `Modify …`가 있고, `Export Data to Files`는 `Export Data to File`이 된다.
- 루틴, 시퀀스, 타입과 그 묶음에도 메뉴가 생겼다. 전에는 `Quick Documentation` 하나였다.

## 새로 되는 것

- **Refresh Materialized View** (PostgreSQL): 뷰 하나, 묶음 전체, 스키마 전체를 새로 읽는다. 창에서 스키마 이름을 붙일지, `WITH NO DATA`를 붙일지 고르고 문장을 미리 본다.
- **Rename…** (`Shift+F6`): 표와 열 말고도 아래 것의 이름을 바꾼다. 새 이름을 적는 동안 문장이 보인다.

| | 뷰 | 인덱스 | 트리거 | 키·외래 키·체크 |
| --- | --- | --- | --- | --- |
| PostgreSQL | O | O | O | O |
| H2 | O | O | – | O |
| Oracle | – | O | O | O |
| SQL Server | O | O | O | O |

- **Drop…** (`Delete`): 열, 키, 외래 키, 체크와 그 묶음에서도 된다. 스키마는 아직 지우지 않는다.
- 문장에서 연결이 지금 일하는 스키마의 이름은 뺀다. 전에는 데이터 소스에 스키마를 적지 않으면 `PUBLIC.`처럼 늘 붙었다.
- 루틴, 시퀀스, 타입의 행: `Query Console`(`Ctrl+Shift+Q`), `Query File…`, `Copy Reference`(`Ctrl+Alt+Shift+C`), `Refresh`, `Quick Documentation`, `Run SQL Script…`

## 행을 누른 직후의 키

설치본에서 찾아 고친 것이다.

- 행 하나를 누를 때마다 보이는 모든 행의 전체 메뉴를 새로 만들어서 창이 몇 초씩 멈췄다. 이제 메뉴는 열 때만 만들고, 행에는 그 행의 단추만 둔다. 같은 H2 행을 한 번씩 재 보니 누르고 6.8초 뒤에 답하던 것이 0.2초가 됐다.
- 콘솔을 연 직후 다른 행을 누르고 `Shift+F6`이나 `Delete`를 누르면 아무 일도 없을 때가 있었다. 트리를 다시 읽는 동안에는 고른 행이 잠깐 없는 것으로 보이고, 앞에 고른 행의 소식이 늦게 도착하기도 했다. 이제 키는 화면에서 고른 행을 따르고, 그 행이 다시 읽힐 때까지 3초까지 기다린다.
- 이름을 바꾸거나 지운 뒤 펼쳐 둔 표의 열·인덱스·트리거 묶음이 접히던 것을 고쳤다.

## 있지만 꺼져 있는 것

메뉴의 자리는 원본과 같고, 아직 만들지 않은 것은 흐리게 보인다.

- `New`의 표·뷰·열 같은 객체와 `Modify …`. 이 창은 MySQL, MariaDB, SQLite의 문장만 쓴다.
- `Disable triggers/constraints`, `Modify Comment…`, `Modify Grants…`, `pg_dump`·`pg_restore`, `Hide Schemas`
- PostgreSQL의 `Introspection Level`
- 루틴의 `Run Procedure…`·`Run Function…`, 루틴·시퀀스·타입의 `Go to DDL`과 `Drop…`. 드라이버가 이름만 알려 준다.
- 스키마, 표와 뷰, 그 묶음 말고 다른 행의 `SQL Generator…`. 원본은 모든 행에서 켜져 있다.

## 원본과 다르거나 확인하지 못한 것

- PostgreSQL과 H2의 메뉴는 연결된 원본에서 기록했다. Oracle과 SQL Server는 서버가 없어서 원본의 DDL 데이터 소스에서 기록했다. 연결해야 나오는 `Query Console`, `Edit Data`, `Import/Export` 같은 행은 다른 엔진과 같다고 보고 넣었다. 두 엔진의 `Modify Comment…`는 보지 못해서 넣지 않았다.
- Rename, Drop, Refresh의 문장은 실제 PostgreSQL과 H2에서 확인했다. Oracle과 SQL Server의 Rename은 설명서대로 썼고 서버에서 돌려 보지 못했다.
- H2의 뷰와 제약 조건은 이름을 바꿔도 그것을 쓰는 다른 뷰의 원문은 바꾸지 않는다. SQL 파일 안의 이름도 바꾸지 않는다.
- PostgreSQL의 규칙과 기본값, Oracle의 패키지와 동의어, H2의 상수, 서버의 역할과 사용자는 아직 트리에 없다.
- HSQLDB, Derby, Firebird, ClickHouse, DuckDB, CockroachDB는 전처럼 SQLite의 메뉴를 쓴다. 원본의 메뉴를 보지 못했다.
- SQLite의 외래 키는 SQLite 3.54.0부터 Drop으로 지울 수 있다. 그보다 옛 SQLite는 외래 키를 지우는 문장을 받지 않으므로 실행하지 않고 `Modify Table…`에서 빼라고 알린다. 그 창은 표를 다시 만든다. 데스크톱 앱에는 Node.js와 함께 온 SQLite가 들어 있으며, 0.438.0에서 읽은 버전은 3.53.4였다.

## 설치본 확인

[Windows x64 빌드 52930517903](https://github.com/Fenrindale/Rocketbrain/actions/runs/52930517903)의 격리 설치본에서 H2 42건, 일회용 PostgreSQL 18.7 43건, 모두 **85건**을 확인했다. 기록한 메뉴와 같은 줄과 순서, 이름 바꾸기와 지우기의 문장과 결과, Refresh Materialized View, 이름만 아는 줄의 메뉴와 키를 검사했다. Oracle과 SQL Server는 서버가 없어 설치본에서 확인하지 못했다.

함께 묶어 공개하는 0.563.0부터 0.566.0까지 더하면 **176건**이다. 앞서 만든 빌드의 설치 시험에서 결함을 찾아 고친 뒤 다시 빌드했다. 트리의 줄을 누를 때마다 보이는 모든 줄의 메뉴를 새로 만들어 몇 초씩 멈췄고, 누른 바로 뒤의 키가 다른 줄로 갔으며, Gradle 프로젝트를 모두 빌드해도 한 모듈만 컴파일됐고, 폴더 이름에 이 PC의 코드 페이지에 없는 글자가 있으면 받은 JDK를 풀지 못했다. 위의 건수는 모두 마지막 빌드에서 확인한 것이다.

주 메뉴의 순서, 이름, 단축키와 활성 상태는 0.562.0과 일치했다. Java는 활성 429행·비활성 98행, Database는 활성 260행·비활성 66행이다. 화면에서 도달할 수 없었던 Java의 **Convert Java to Kotlin**은 비활성으로 기록했다.
