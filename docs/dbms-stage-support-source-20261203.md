# DataGrip 공급자별 Rocketbrain 소스 지원 대조 (2026-12-03)

이 문서는 0.191.0 당시의 보존 기록이다. 현재 공급자별 소스 경로는 [0.50 원장](datagrip-provider-source-matrix-050.md)을 참조한다.

대상은 현재 확장 소스 0.191.0과 [51종 적용성 원장](requirements-coverage-ledger-20261202.md)이다. 원장의 204칸 중 공식 문서에서 적용 가능한 것으로 확인한 138칸은 **DataGrip의 문서 계약**이다. 이 수치를 Rocketbrain의 연결 가능 공급자 수나 검증률로 사용하지 않는다. 아래 판정은 소스 경로와 테스트 코드만 확인했으며, 현재 설치본에서 공급자별 버튼·서버·결과를 대조하지 않았다.

## 전용 연결 경로

| 공급자 | 연결 진입 | 탐색 | 질의 | 결과·편집 | 근거 |
| --- | --- | --- | --- | --- | --- |
| MySQL, MariaDB | 중앙 Data Sources and Drivers 초안·Test·Apply | 연결 프로필 아래 스키마·객체·열 트리 | 콘솔의 읽기·검토형 쓰기·트랜잭션 | 결과 그리드와 제출·커밋 경로 | `src/db/data-source-provider-catalog.js`, `src/db/data-source-dialog-session.js`, `src/db/database-explorer-tree.js`, `src/database-workbench.js`, `test/mysql.test.js`, `test/table-editor-ui.test.js` |
| PostgreSQL | 중앙 Data Sources and Drivers의 제한적 Test·Apply·Cancel과 별도 승인된 JDBC JAR 설정 | JDBC 프로필 아래 한 스키마의 객체·열 트리 | 읽기 전용 JDBC 질의와 제한된 실행 계획 | 질의 결과 표시; 별도 승인 시 지정 스키마 일반 테이블의 단일 셀 검토·수정 | `src/db/data-source-dialog-session.js`, `src/db/jdbc-vscode.js`, `src/db/jdbc-profiles.js`, `src/db/postgresql-grid.js`, `test/postgresql-dialog-adapter.test.js` |
| SQLite | 별도 로컬 파일 스냅샷 | Browse 명령·선택 목록; 통합 Explorer 계층 아님 | 검토 후 읽기 전용 쿼리 | 결과 패널; 지정 Node 22 런타임을 별도 승인한 단일 셀 수정은 독립 흐름 | `src/db/sqlite-file-vscode.js`, `src/db/sqlite-edit-vscode.js`, `test/sqlite-file.test.js`, `test/sqlite-cell-edit.test.js` |
| DuckDB | 별도 설치된 DuckDB CLI와 로컬 파일 선택 | Browse 명령·선택 목록; 통합 Explorer 계층 아님 | 읽기 전용 쿼리 | 별도 Webview 표본; 셀 편집 없음 | `src/db/duckdb-vscode.js`, `src/db/duckdb-cli.js`, `test/duckdb.test.js` |
| MongoDB | 별도 서버·인증·TLS 입력 | 데이터베이스·컬렉션 Quick Pick; 통합 Explorer 계층 아님 | 제한된 Find·Aggregation JSON | JSON 문서 미리보기; 별도 승인한 한 필드 검토·수정, 관계형 결과 그리드 없음 | `src/db/mongodb-vscode.js`, `test/mongodb.test.js`, `test/mongodb-host.js` |

이 다섯 행은 **공급자 6종**이다. 중앙 대화창의 소스 어댑터는 MySQL·MariaDB·PostgreSQL **3종**, 별도 제한적 흐름은 SQLite·DuckDB·MongoDB **3종**이다. PostgreSQL 중앙 경로는 [범위 문서](postgresql-central-data-source-source-20261203.md)의 JAR 승인·단일 스키마·비밀번호 비저장 제한을 따른다. 나머지 공급자를 중앙 창에서 선택하면 드라이버 목록과 “중앙 어댑터 없음” 설명으로 이동한다(`src/db/data-source-dialog-session.js`의 `providerProblem`·`add`). 선택 메뉴에 공급자 이름이 있는 사실은 연결 지원이 아니다.

## 나머지 45종

전용 연결 어댑터와 연결 명령이 없는 공급자는 다음과 같다(`src/db/data-source-provider-catalog.js`). Amazon DocumentDB, Amazon DynamoDB, Amazon Redshift, Apache Cassandra, Apache Derby, Apache Hive, Azure SQL Database, ClickHouse, CockroachDB, Couchbase Query Service, Exasol, Google BigQuery, Greenplum, H2, HSQLDB, IBM Db2 LUW, Microsoft SQL Server, Microsoft SQL Server LocalDB, Oracle, Redis, Snowflake, Sybase ASE, Vertica, Amazon Athena, Apache Ignite, Apache Phoenix, Apache Spark, Databricks, Denodo, Elasticsearch, Firebird, Google Cloud Spanner, IBM Informix, InterSystems IRIS, Mimer SQL, OpenEdge, Presto, SAP HANA, SingleStore, Tarantool, Teradata Vantage, TiDB, TmaxTibero, Trino, YugabyteDB.

별도의 **Other JDBC driver** 흐름은 사용자가 로컬 JAR·클래스·접속 URL을 승인하면 임의의 JDBC 드라이버로 카탈로그·열 정보를 보고 읽기 전용 단일 질의(최대 500행)를 시도한다(`src/db/jdbc-vscode.js`, `src/db/jdbc.js`). 성공 여부와 SQL 의미·객체 종류·인증·타입·그리드 기능은 각 제품과 드라이버별로 검증되지 않았다. 따라서 이 범용 경로로 위 45종을 “지원” 처리하지 않는다. Oracle의 선택적 프로시저 디버그 프로브(`src/db/oracle-debug/probe-workbench.js`)도 Oracle 데이터 소스·탐색기·일반 SQL 그리드 구현을 의미하지 않는다.

## 검증 경계와 다음 작업

MySQL·MariaDB는 기존 실제 서버 시험 기록이 있지만 이번 문서는 새로운 실서버 또는 설치본 입력 시험을 수행하지 않았다. PostgreSQL 그리드 실서버 테스트는 바이너리·JAR·JDK 환경 변수 없으면 건너뛰고, DuckDB 실파일 테스트도 공식 CLI가 없으면 건너뛴다. MongoDB 호스트 테스트는 별도 실행 경로가 있으나 이 소스 점검에서 서버를 실행하지 않았다. 테스트 존재와 현재 설치본 동작은 분리한다.

다음 검증은 PostgreSQL 실서버·새 설치본의 중앙 창 Test·Apply·Cancel과 기존 JDBC Explorer/콘솔·그리드 진입을 확인하는 것이다. 그 뒤 Oracle 및 Microsoft SQL Server의 공급자별 연결·탐색·질의·그리드를 독립 요구사항으로 설계한다. 공급자 이름만 추가하거나 범용 JDBC 성공을 근거로 51종 완료라고 표시하지 않는다.
