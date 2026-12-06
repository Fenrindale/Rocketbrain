# DataGrip 공급자 51종: 연결 원장과 0.114 소스 경로 대조

## 2026-12-06 사용자 JDBC 진입 갱신

공식 DataGrip Basic 계열 중 Firebird를 제외한 **21계열**을 메뉴에서 사용자 JDBC 드라이버 설정으로 열 수 있게 했다. 이 경로는 기존의 로컬 JAR·드라이버 Class 승인, JDBC URL·사용자명·임시 비밀번호 입력, Test/Apply, 범용 JDBC 탐색기·읽기 콘솔을 재사용한다. 공급자별 드라이버 다운로드, URL 기본값, 인증 변형, SQL 방언, 쓰기 그리드는 추가하지 않았다. 저장된 데이터 소스도 `custom-jdbc`로 표시하며 TiDB 같은 공급자 전용 어댑터로 표시하지 않는다.

| 현재 진입 경로 | 계열 수 | 범위 |
| --- | ---: | --- |
| 중앙 창의 제한된 전용 경로 | 12 | MySQL, MariaDB, PostgreSQL, SQLite, DuckDB, Microsoft SQL Server, Oracle, H2, HSQLDB, Apache Derby, CockroachDB, Firebird |
| 중앙 창 밖의 제한된 경로 | 1 | MongoDB |
| 중앙 메뉴 → 사용자 JDBC 경로 | 21 | Firebird를 제외한 공식 Basic 계열. 승인된 로컬 드라이버와 올바른 URL은 사용자가 제공해야 함 |
| 이름만 표시되며 중앙 진입 불가 | 17 | 전용 경로가 없는 Complete 계열 |

중앙 메뉴의 21개 활성 항목은 공급자별 연결 성공을 뜻하지 않는다. 원본과 설치본의 동일 입력 수락은 아직 없고, [공급자 계약 원장](datagrip-provider-connection-contracts-20261203.json)의 **0/357**과 상세 계약 **0/51**은 그대로다. 이번 변경은 잠긴 Windows 화면, 원본 앱, 설치본 또는 실제 DB 서버에서 시험하지 않았다. [DataGrip 공식 Basic 절차](https://www.jetbrains.com/help/datagrip/2026.3/other-databases.html) 역시 사용자 드라이버, 연결 URL, Test Connection, 탐색기, 콘솔 순서를 구분한다.

## 0.119 소스 갱신

Firebird Basic의 제한된 중앙 Test·Apply·탐색기·F4 콘솔·결과 경로를 추가했다. 중앙 제한 어댑터는 **12계열**, 별도 MongoDB는 **1계열**, 공급자별 전용 경로가 없는 계열은 **38계열**이다. 이 아래의 11·1·39 표와 목록은 **0.114 당시 기록**으로 유지한다. Firebird의 전체 DataGrip 연결 계약 7개 관문과 원본·설치본 동일 입력 수락은 완료되지 않았으며, 공급자 관문 전체 수락은 **0/357**이다. [범위와 실서버 근거](datagrip-firebird-basic-provider-120.md).

2026-12-05. 이 문서는 [51개 공급자 × 연결 관문 7개](datagrip-provider-connection-contracts-20261203.json)에 [Desktop 0.114.0 소스 경로](datagrip-provider-source-overlay-115.json)를 겹쳐 본 결과다. [DataGrip 2026.3의 공급자 목록](https://www.jetbrains.com/help/datagrip/2026.3/managing-data-sources.html)은 Complete Support 29종과 [Basic Support 22종](https://www.jetbrains.com/help/datagrip/2026.3/other-databases.html)을 구분한다. 여기서 51은 공급자 **계열** 수다. 메뉴 표시 행, 클라우드 변형, 사용자 추가 드라이버 수를 더하지 않았다. 이 문서는 원본·설치본 입력 결과를 새로 관찰한 기록이 아니다.

## 연결 관문과 현재 경로

기존 [요구사항 원장](datagrip-provider-connection-contracts-20261203.json)의 일곱 관문은 진입점, 활성 조건, 창·팝업, 입력·취소, 오류 결과, 성공 결과, 재시작·저장이다. 원장은 공급자별 공식 문서와 미확인 질문을 담은 **수락 기준**이다. [커버리지 집계](requirements-coverage-ledger-20261202.json)에서 상세 계약이 완성된 공급자는 **0/51**, 원본·Rocketbrain 설치본 동일 조건으로 확인한 연결 관문은 **0/357**이다. 아래의 소스 경로 수를 그 357칸의 통과 수로 바꾸면 안 된다.

| 0.114 소스 경로 | 계열 수 | 해당 공급자와 확인된 진입 |
| --- | ---: | --- |
| 중앙 Data Sources 창에 제한된 어댑터 | 11 | MySQL, MariaDB, PostgreSQL, SQLite, DuckDB, Microsoft SQL Server, Oracle, H2, HSQLDB, Apache Derby, CockroachDB |
| 중앙 창 밖의 제한된 경로 | 1 | MongoDB: 별도 연결·Find/Aggregation JSON·문서 미리보기 경로 |
| 이름만 있거나 전용 경로 없음 | 39 | Complete 17종과 Basic 22종. 아래 목록 참조 |

이 분류는 [공급자 카탈로그](../src/db/data-source-provider-catalog.js)의 `dialogAdapter`, [중앙 경로 등록](../src/db/data-source-adapter-registry.js), [실제 확장 호스트 구성](../src/db/connection-profiles-vscode.js)을 대조한 **소스 상태**다. 11개 모두가 같은 화면·인증·드라이버·SQL·그리드를 구현했다는 뜻은 아니다. 창을 여는 것은 [대화상자 세션](../src/db/data-source-dialog-session.js)의 해당 어댑터가 있을 때만 가능하다. 워크스페이스 신뢰, 설치된 확장, 로컬 드라이버와 서버 상태도 별도로 필요하다.

## 화면에서 결과까지 이어지는 범위

| 계열 | 연결 화면·드라이버 | 탐색기·SQL·결과 그리드 | 남은 주요 공백 |
| --- | --- | --- | --- |
| MySQL, MariaDB | 중앙 Test/Apply와 저장된 프로필; 자체 연결 서비스 | 스키마·객체 탐색, SQL 콘솔, 지원 테이블의 편집·커밋 경로 | 원본 대비 모든 인증·SSL/SSH·오류·취소·재시작 분기와 설치본 동일 입력 수락은 미완 |
| PostgreSQL | 승인된 로컬 JDBC JAR과 제한된 중앙 설정 | 선택한 스키마의 카탈로그, 읽기 질의, 조건부 단일 셀 편집 | 여러 스키마·인증 방식·전체 그리드/트랜잭션 동작은 미완 |
| SQLite, DuckDB | 기존 로컬 파일을 고르는 제한 경로; DuckDB는 별도 CLI 필요 | SQLite 스냅샷 조회와 조건부 단일 셀 편집; DuckDB 읽기 결과 | 원본의 파일 생성·메모리·URL 등 연결 변형과 완전한 편집/메타데이터 미완 |
| Microsoft SQL Server, Oracle | 승인된 JDBC JAR과 제한된 기본 연결 | 제한된 객체 탐색과 읽기 전용 SELECT 결과 | SQL Server LocalDB는 별개로 미구현; 두 공급자의 실서버·설치본 수락, 전체 인증/URL/객체/쓰기 미완 |
| H2, HSQLDB, Apache Derby, CockroachDB | 승인된 JDBC JAR 및 특정 파일/서버 모드 | 제한된 탐색과 읽기 전용 콘솔·결과 | H2/HSQLDB 메모리, Derby 원격/메모리, Cockroach URL only/Serverless 등 변형, 쓰기 그리드 미완 |
| MongoDB | [별도 확장 경로](../src/db/mongodb-vscode.js)의 서버·인증·TLS 입력 | 데이터베이스·컬렉션 선택, JSON Find/Aggregation, 제한된 단일 필드 수정 | 중앙 Data Sources 창, DataGrip 문서 콘솔·그리드 동작과 동일한 흐름 미완 |

이 범위는 [Explorer 분기](../src/db/database-explorer-tree.js), [결과 연결부](../src/database-workbench.js)와 [이전 상세 감사](datagrip-provider-implementation-audit-109.md)를 통해 확인했다. [CockroachDB 추가 기록](datagrip-cockroach-102.md)은 옛 [0.101 소스 매트릭스](datagrip-provider-source-matrix-101.json)의 `unavailable` 상태를 갱신한다. 따라서 옛 매트릭스의 10+1+40을 현재 수치로 인용하면 틀리다. CockroachDB의 소유 서버 백엔드 시험은 설치본 GUI 수락 시험이 아니었다.

전용 경로가 없는 **Complete 17종**은 Amazon DocumentDB, Amazon DynamoDB, Amazon Redshift, Apache Cassandra, Apache Hive, Azure SQL Database, ClickHouse, Couchbase Query Service, Exasol, Google BigQuery, Greenplum, IBM Db2 LUW, Microsoft SQL Server LocalDB, Redis, Snowflake, Sybase ASE, Vertica다.

전용 경로가 없는 **Basic 22종**은 Amazon Athena, Apache Ignite, Apache Phoenix, Apache Spark, Databricks, Denodo, Elasticsearch, Firebird, Google Cloud Spanner, IBM Informix, InterSystems IRIS, Mimer SQL, OpenEdge, Presto, SAP HANA, SingleStore, Tarantool, Teradata Vantage, TiDB, TmaxTibero, Trino, YugabyteDB다. 이 39종은 공급자별 설정·드라이버 설치·Test/Apply·Explorer·SQL·그리드가 완결되지 않는다. [공식 Basic 절차](https://www.jetbrains.com/help/datagrip/2026.3/other-databases.html)의 Driver 선택, 파일 확보, URL, Test, Explorer, 콘솔 순서는 별도로 관찰·구현해야 한다.

## 범용 JDBC와 메뉴 표시의 의미

Rocketbrain에는 [사용자 JDBC 드라이버·소스 경로](datagrip-custom-jdbc-070-source.md)가 있다. 사용자가 신뢰한 로컬 JAR, Class, 자격 정보가 없는 JDBC URL을 직접 등록하고 Test/Apply한 뒤 [JDBC 카탈로그 탐색·읽기 SELECT 결과](../src/db/jdbc-vscode.js)를 볼 수 있는 제한된 경로다. [드라이버 승인과 버전 고정](../src/db/custom-jdbc-source-adapter.js)은 임의 드라이버가 자동으로 특정 공급자에 연결된다는 보증이 아니다. 이 경로를 39종의 전용 지원 또는 원본 DataGrip과 같은 [Drivers 설정](https://www.jetbrains.com/help/datagrip/2026.3/jdbc-drivers.html)으로 계산하지 않았다.

[원본 `Other` 메뉴 관찰](datagrip-other-submenu-cli-observation-20261203.md)은 Complete 31행, Other 23행을 기록했다. Complete에는 공식 계열 외 두 클라우드 변형 행이 있고, Other에는 공식 Basic 22종 외 `InfluxDB`가 보였다. [Rocketbrain 메뉴](../desktop/workbench/rocketbrainTitlebar.ts)는 이 표시 행을 가진다. 이번 변경부터 전용 경로가 없는 공식 Basic 21개 항목은 사용자 JDBC 경로로 진입하며, 전용 경로가 없는 Complete 계열과 `InfluxDB`·클라우드 변형 행은 비활성이다. MongoDB도 중앙 메뉴에서는 비활성이고 별도 명령으로만 들어간다. 메뉴 표시와 연결 성공을 혼동하지 말아야 한다.

## 다음 수락 순서

1. Windows 입력 가능 상태가 확인된 뒤 원본과 현재 설치본에서 동일한 입력으로 중앙 연결·드라이버·탐색기·SQL·그리드를 관찰한다. MySQL/MariaDB의 기존 기능과 PostgreSQL/SQLite의 제한 분기를 먼저 시험하고, 각 공급자의 일곱 관문에 결과를 남긴다.
2. 전용 경로가 없는 Complete 계열 하나와 사용자 JDBC 진입만 있는 Basic 계열 하나를 골라 원본의 Driver 다운로드/사용자 JAR, URL·인증·Test/Apply, Explorer, 콘솔, 결과를 끝까지 관찰한다. 범용 JDBC로 통과한 항목은 전용 공급자 구현과 구분한다.
3. 이 관찰에서 확인된 화면·드라이버·탐색기·SQL·그리드 공백을 구현하고 설치본에서 재시험한다. 수락 수는 실제 비교가 끝난 관문만 갱신한다.

이번 작업은 원본 앱, Rocketbrain 설치본, DB 서버에 입력하지 않았다. 사용자 Windows 잠금 해제 통보 전 원본·설치본 대조를 했다고 주장하지 않는다.
