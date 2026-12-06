# DataGrip 공급자 소스 경로 재대조 (0.135)

2026-12-06. [공식 Data Sources and Drivers](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html)의 Complete 29계열과 [Basic 22계열](https://www.jetbrains.com/help/datagrip/2026.3/other-databases.html)을 현재 Rocketbrain 소스의 연결 진입과 대조했다. 원본·설치본 동일 입력 공급자 관문은 **0/357**이다. 메뉴 표시는 연결·탐색·SQL·그리드 성공 근거가 아니다.

- 전용 중앙 진입 **12계열**. 이 수치는 각 계열의 제한된 소스 경로만 뜻한다.
- 별도 설정 진입 **1계열**(MongoDB). 중앙 Test/Apply 흐름과 분리돼 있다.
- Basic 공급자의 로컬 사용자 JDBC 설정 진입 **21계열**. JAR·Class·URL을 사용하며 해당 공급자의 전용 어댑터나 완전 지원을 뜻하지 않는다.
- 이름별 설정 경로가 없는 Complete 공급자 **17계열**. 이 가운데 P0인 Microsoft SQL Server LocalDB가 포함된다.

Data Sources and Drivers의 Add 목록에서 Basic 공급자를 선택하는 경로는 0.135 소스에서 활성화했다. 사용자 드라이버가 없는 경우 이 경로는 설정 준비에 그치며 연결 성공으로 세지 않는다. 각 행의 소스 파일과 다음 설치본 입력은 [JSON 원장](datagrip-provider-depth-recheck-135.json)에 있다.

| 계약 | 공급자 | 원본 등급 | 현재 소스 경로 | 쌍 수락 |
| --- | --- | --- | --- | --- |
| DG-PROV-CONNECT-001 | Amazon DocumentDB | complete | named-setup-unavailable | 0/7 |
| DG-PROV-CONNECT-002 | Amazon DynamoDB | complete | named-setup-unavailable | 0/7 |
| DG-PROV-CONNECT-003 | Amazon Redshift | complete | named-setup-unavailable | 0/7 |
| DG-PROV-CONNECT-004 | Apache Cassandra | complete | named-setup-unavailable | 0/7 |
| DG-PROV-CONNECT-005 | Apache Derby | complete | bounded-central | 0/7 |
| DG-PROV-CONNECT-006 | Apache Hive | complete | named-setup-unavailable | 0/7 |
| DG-PROV-CONNECT-007 | Azure SQL Database | complete | named-setup-unavailable | 0/7 |
| DG-PROV-CONNECT-008 | ClickHouse | complete | named-setup-unavailable | 0/7 |
| DG-PROV-CONNECT-009 | CockroachDB | complete | bounded-central | 0/7 |
| DG-PROV-CONNECT-010 | Couchbase Query Service | complete | named-setup-unavailable | 0/7 |
| DG-PROV-CONNECT-011 | DuckDB | complete | bounded-central | 0/7 |
| DG-PROV-CONNECT-012 | Exasol | complete | named-setup-unavailable | 0/7 |
| DG-PROV-CONNECT-013 | Google BigQuery | complete | named-setup-unavailable | 0/7 |
| DG-PROV-CONNECT-014 | Greenplum | complete | named-setup-unavailable | 0/7 |
| DG-PROV-CONNECT-015 | H2 | complete | bounded-central | 0/7 |
| DG-PROV-CONNECT-016 | HSQLDB | complete | bounded-central | 0/7 |
| DG-PROV-CONNECT-017 | IBM Db2 LUW | complete | named-setup-unavailable | 0/7 |
| DG-PROV-CONNECT-018 | MariaDB | complete | bounded-central | 0/7 |
| DG-PROV-CONNECT-019 | Microsoft SQL Server | complete | bounded-central | 0/7 |
| DG-PROV-CONNECT-020 | Microsoft SQL Server LocalDB | complete | named-setup-unavailable | 0/7 |
| DG-PROV-CONNECT-021 | MongoDB | complete | separate-only | 0/7 |
| DG-PROV-CONNECT-022 | MySQL | complete | bounded-central | 0/7 |
| DG-PROV-CONNECT-023 | Oracle | complete | bounded-central | 0/7 |
| DG-PROV-CONNECT-024 | PostgreSQL | complete | bounded-central | 0/7 |
| DG-PROV-CONNECT-025 | Redis | complete | named-setup-unavailable | 0/7 |
| DG-PROV-CONNECT-026 | Snowflake | complete | named-setup-unavailable | 0/7 |
| DG-PROV-CONNECT-027 | SQLite | complete | bounded-central | 0/7 |
| DG-PROV-CONNECT-028 | Sybase ASE | complete | named-setup-unavailable | 0/7 |
| DG-PROV-CONNECT-029 | Vertica | complete | named-setup-unavailable | 0/7 |
| DG-PROV-CONNECT-030 | Amazon Athena | basic | generic-user-jdbc-entry | 0/7 |
| DG-PROV-CONNECT-031 | Apache Ignite | basic | generic-user-jdbc-entry | 0/7 |
| DG-PROV-CONNECT-032 | Apache Phoenix | basic | generic-user-jdbc-entry | 0/7 |
| DG-PROV-CONNECT-033 | Apache Spark | basic | generic-user-jdbc-entry | 0/7 |
| DG-PROV-CONNECT-034 | Databricks | basic | generic-user-jdbc-entry | 0/7 |
| DG-PROV-CONNECT-035 | Denodo | basic | generic-user-jdbc-entry | 0/7 |
| DG-PROV-CONNECT-036 | Elasticsearch | basic | generic-user-jdbc-entry | 0/7 |
| DG-PROV-CONNECT-037 | Firebird | basic | bounded-central | 0/7 |
| DG-PROV-CONNECT-038 | Google Cloud Spanner | basic | generic-user-jdbc-entry | 0/7 |
| DG-PROV-CONNECT-039 | IBM Informix | basic | generic-user-jdbc-entry | 0/7 |
| DG-PROV-CONNECT-040 | InterSystems IRIS | basic | generic-user-jdbc-entry | 0/7 |
| DG-PROV-CONNECT-041 | Mimer SQL | basic | generic-user-jdbc-entry | 0/7 |
| DG-PROV-CONNECT-042 | OpenEdge | basic | generic-user-jdbc-entry | 0/7 |
| DG-PROV-CONNECT-043 | Presto | basic | generic-user-jdbc-entry | 0/7 |
| DG-PROV-CONNECT-044 | SAP HANA | basic | generic-user-jdbc-entry | 0/7 |
| DG-PROV-CONNECT-045 | SingleStore | basic | generic-user-jdbc-entry | 0/7 |
| DG-PROV-CONNECT-046 | Tarantool | basic | generic-user-jdbc-entry | 0/7 |
| DG-PROV-CONNECT-047 | Teradata Vantage | basic | generic-user-jdbc-entry | 0/7 |
| DG-PROV-CONNECT-048 | TiDB | basic | generic-user-jdbc-entry | 0/7 |
| DG-PROV-CONNECT-049 | TmaxTibero | basic | generic-user-jdbc-entry | 0/7 |
| DG-PROV-CONNECT-050 | Trino | basic | generic-user-jdbc-entry | 0/7 |
| DG-PROV-CONNECT-051 | YugabyteDB | basic | generic-user-jdbc-entry | 0/7 |

다음 우선순위는 MySQL·MariaDB의 기존 전용 흐름을 원본과 설치본에서 같은 입력으로 검사하고, P0 LocalDB의 부재를 별도 구현 요구사항으로 다루는 것이다. Basic 21계열의 사용자 JDBC 진입은 각 공급자의 필드·인증·드라이버·SQL·탐색·그리드 계약을 대체하지 않는다.
