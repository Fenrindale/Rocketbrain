# DataGrip 공급자 구현 범위 재대조

2026-12-05, Desktop 0.108.0 소스 기준. [DataGrip 2026.3의 전용 공급자](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html) 29종과 [Basic Support 공급자](https://www.jetbrains.com/help/datagrip/2026.3/other-databases.html) 22종을 [현재 공급자 카탈로그](../src/db/data-source-provider-catalog.js), 중앙 창 어댑터, 실제 연결 경로와 대조했다. 공급자 이름이 메뉴에 보이는 것, 범용 JDBC 드라이버를 추가할 수 있는 것, 해당 공급자의 연결과 편집 기능을 구현한 것은 각각 다른 상태다.

| 상태 | 공급자 | 현재 확인된 범위 |
| --- | --- | --- |
| 중앙 연결 경로 2 | MySQL, MariaDB | 중앙 Test/Apply, Explorer, SQL 콘솔, 지원 테이블의 그리드 편집·커밋. 과거 소유 MySQL 8.4.13·MariaDB 11.4.8 설치본 시험 기록은 [기존 감사](datagrip-provider-coverage-audit-20261203.md)에 있다. |
| 중앙 연결 경로 1 | PostgreSQL | 승인한 로컬 JDBC JAR, 단일 스키마 카탈로그, 읽기 질의, 조건부 단일 셀 수정. 과거 소유 PostgreSQL 17.12·pgJDBC 42.7.15 백엔드 시험은 [기존 감사](datagrip-provider-depth-audit-099.md)에 있다. |
| 중앙 연결 경로 2 | SQLite, DuckDB | 기존 로컬 파일을 골라 제한된 스냅샷 또는 CLI 세션을 연다. SQLite는 조건부 단일 셀 수정, DuckDB는 읽기 결과만 제공한다. 새 파일·메모리 모드 등은 별개다. [기존 소스 원장](datagrip-provider-source-matrix-101.json) |
| 중앙 연결 경로 2 | Microsoft SQL Server, Oracle | 승인한 JDBC JAR과 제한된 기본 연결·객체 조회·읽기 전용 SQL 결과. SQL Server는 이번 소스에서 Default의 선택적 Instance 이름을 연결 주소에 반영한다. 두 공급자의 실서버 접속·설치본 화면 수락은 없다. [SQL Server](../src/db/sqlserver-dialog-adapter.js) · [Oracle](../src/db/oracle-dialog-adapter.js) |
| 중앙 연결 경로 4 | H2, HSQLDB, Apache Derby, CockroachDB | 각각 문서에 한정된 파일 또는 네트워크 모드와 읽기 전용 결과가 있다. Derby 기존 Embedded와 CockroachDB 기본 연결은 소유 fixture에서 백엔드를 확인했다. [Derby 범위](datagrip-derby-provider-101.md) · [CockroachDB 범위](datagrip-cockroach-102.md) |
| 별도 경로 1 | MongoDB | 중앙 Data Sources 창 밖에서 서버·인증·TLS, Find/Aggregation JSON과 문서 미리보기를 제공한다. 중앙 창·관계형 SQL 콘솔 경로가 아니다. [기존 소스 원장](datagrip-provider-source-matrix-101.json) |
| 전용 경로 없음 39 | 아래 목록 | 공급자 메뉴에는 표시될 수 있으나 해당 공급자의 연결 Test/Apply, 탐색, SQL/문서 콘솔과 결과까지 이어지는 전용 어댑터가 없다. 범용 JDBC 경로도 이 39종의 전용 구현으로 세지 않는다. |

전용 경로가 없는 **Complete Support 17종**: Amazon DocumentDB, Amazon DynamoDB, Amazon Redshift, Apache Cassandra, Apache Hive, Azure SQL Database, ClickHouse, Couchbase Query Service, Exasol, Google BigQuery, Greenplum, IBM Db2 LUW, Microsoft SQL Server LocalDB, Redis, Snowflake, Sybase ASE, Vertica.

전용 경로가 없는 **Basic Support 22종**: Amazon Athena, Apache Ignite, Apache Phoenix, Apache Spark, Databricks, Denodo, Elasticsearch, Firebird, Google Cloud Spanner, IBM Informix, InterSystems IRIS, Mimer SQL, OpenEdge, Presto, SAP HANA, SingleStore, Tarantool, Teradata Vantage, TiDB, TmaxTibero, Trino, YugabyteDB.

## 이번 SQL Server 분기의 실제 범위

[DataGrip SQL Server 문서](https://www.jetbrains.com/help/datagrip/2026.3/microsoft-sql-server.html)는 Default 연결에 Instance 선택을 두고 `host\\instance:port` 주소 예시를 제시한다. [Microsoft JDBC 연결 주소 문서](https://learn.microsoft.com/en-us/sql/connect/jdbc/building-the-connection-url?view=sql-server-ver17)는 인스턴스와 포트를 함께 지정하면 포트가 우선되어 인스턴스가 무시된다고 설명한다. Rocketbrain은 중앙 창에 `Instance` 입력을 놓고 영숫자·밑줄·하이픈으로 된 이름만 받는다. 이름이 있으면 기본 Port 1433을 **주소에 넣지 않고** `host\\instance`로 인스턴스 검색을 요청한다. 사용자가 다른 포트를 입력하면서 이름도 남기면 명시적으로 거부하고, 이름을 지우면 `host:port`로 연결한다. 기본 포트 1433을 사용자가 직접 다시 입력한 경우와 초기값은 구별하지 못한다. 인증·TLS와 비밀번호 비저장 정책은 현행 범위 그대로다. Test → Apply → 재열기와 두 주소 선택·비밀번호 저장 거부는 소스 시험을 통과했다. 실제 SQL Server 인스턴스 연결, DataGrip이 인스턴스와 포트를 조합하는 정확한 동작, 원본·Rocketbrain 화면의 동일 입력, LocalDB·URL only·Kerberos·Domain credentials·스키마 다중 선택·쓰기 결과는 확인하지 않았다.

이번 기준의 **11개 중앙 경로 + 1개 별도 경로 + 39개 전용 경로 없음 = 51개**는 코드 경로 분류다. 공식 요구사항 [51×7 공급자 연결 관문](datagrip-provider-connection-contracts-20261203.json)의 원본·설치본 동일 조건 수락은 **0/357**로 그대로다. 사용자 Windows 잠금 해제 완료 통보 전 앱 입력과 Craft Anything CLI의 원본 화면 관찰은 하지 않았다.
