# DataGrip 2026.3 공급자별 연결 계약 보완 제안

기준: [51종 공급자 적용성 원장](requirements-coverage-ledger-20261202.md), [DataGrip 공식 Data Sources and Drivers](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html), [Basic Support 설명](https://www.jetbrains.com/help/datagrip/2026.3/other-databases.html). 이 문서의 51개 ID는 [별도 공급자 연결 계약 섹션](datagrip-provider-connection-contracts-20261203.json)으로 채택됐다. 427개 이종 요구사항에는 더하지 않았고, 원본 설치본의 모든 공급자를 직접 조작한 결과도 아니다. 기존 51×4=204칸은 연결·탐색·질의·그리드 단계의 **적용 가능성**만 추적한다. 새 51×7 수용 칸은 아직 공급자별 모든 필드·인증 분기·드라이버 다운로드·오류·보존의 상세 근거가 채워진 상태가 아니다. P0 일곱 공급자의 공식 문서 분기는 [별도 상세 요구사항](datagrip-p0-connection-branches-20261203.md)에 정리했다. 이 공급자들도 설치본 동일 조건 비교를 통과한 것으로 세지 않는다.

[P1 열한 공급자 연결 분기](datagrip-p1-connection-branches-20261203.md)는 Amazon DocumentDB·DynamoDB·Redshift·Apache Derby·Azure SQL Database·DuckDB·Google BigQuery·H2·MongoDB·Redis·Snowflake의 공식 연결 유형 31개와 검수 질문 155개를 구조화했다. [P2 Cassandra](datagrip-p2-connection-branches-20261203.md)의 2개 모드·10개 질문과 P0 19개 모드를 합치면 상세 문서 범위는 **19/51 공급자·52개 모드**다. 원본 설치본과 Rocketbrain 설치본 비교는 아직 0건이다.

## 계약 단위와 근거 수준

각 공급자는 안정적인 `DG-PROV-CONNECT-001`~`051` ID를 갖고, 정확히 다음 일곱 관문을 가져야 한다. `진입`은 File > New, Explorer의 New, 중앙 Data Sources and Drivers의 Add 및 Basic Support의 Other/Drivers 경로다. `활성 조건`은 설치된 드라이버, 서버·파일·계정, OS·플러그인과 필요한 권한이다. `창·팝업`은 공급자별 Driver·Connection type·Authentication·General/Options/SSH/SSL/Schemas/Advanced 필드와 기본값이다. `입력·취소`는 URL/개별 필드 전환, 비밀번호 정책, Test, Apply, OK, Cancel, 드라이버 다운로드와 로그인 중단이다. `실패`는 드라이버 없음, 잘못된 URL·인증·TLS·SSH·권한·접속 실패에서 남는 상태다. `성공`은 저장된 소스와 Explorer 노드, 기본 콘솔·스키마 선택의 진입 결과다. `재시작·보존`은 프로젝트/전역 범위, 드라이버와 비밀정보 정책, 재연결이다. 각 관문에 **공식 문서 설명**, **원본 설치본 관찰**, **Rocketbrain 설치본 관찰**, **동일 조건 비교**를 별도로 둔다. 한 공급자나 한 인증 방식의 통과를 다른 공급자·방식으로 복사하지 않는다.

공통 창 문서는 `URL only`의 URL이 그대로 저장되고 로그와 데이터 소스 정보에도 남을 수 있다고 밝힌다. 호스트·사용자·비밀번호를 개별 필드로 입력하는 경로, 비밀번호 보관의 Never/Until restart/For session/Forever, Driver Files의 다운로드 또는 사용자 JAR, SSH 구성·SSL 인증서, Test Connection, OK/Apply를 각각 검수해야 한다. [공통 창](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html) · [SSH/SSL](https://www.jetbrains.com/help/datagrip/2026.3/configuring-ssh-and-ssl.html) · [JDBC 드라이버](https://www.jetbrains.com/help/datagrip/2026.3/jdbc-drivers.html). 원본 화면은 PostgreSQL 빠른 진입·창과 All Data Sources 메뉴만 제한적으로 [관찰](datagrip-postgresql-data-source-dialog-observation-20261203.md)했고, 나머지 공급자의 실제 기본값과 결과는 `not-observed`다.

## 별도 분기가 공식 문서에서 확인된 사례

아래는 각 공급자 전체 계약의 **일부 문서 근거**다. 같은 행에 속한 다른 모드나 오류 결과를 확인했다는 뜻이 아니다.

| 제안 ID | 공급자·분기 | 수용 시 분리할 입력·화면 | 공식 근거 |
| --- | --- | --- | --- |
| 022, 018 | MySQL·MariaDB | 기본 TCP, Unix Socket, URL only. MySQL은 별도 Windows named pipe 설정 경로도 있다. | [MySQL](https://www.jetbrains.com/help/datagrip/2026.3/mysql.html), [MariaDB](https://www.jetbrains.com/help/datagrip/2026.3/mariadb.html), [named pipes](https://www.jetbrains.com/help/datagrip/2026.3/how-to-connect-to-mysql-with-named-pipes.html) |
| 024 | PostgreSQL | 기본 Host/Port/Database와 URL only, 드라이버 준비, SSH/SSL, Schema 범위. Rocketbrain 현재 URL only는 보안상 단일 endpoint의 제한적 형식이므로 원본 URL 자유 입력과 별개로 판정한다. | [PostgreSQL](https://www.jetbrains.com/help/datagrip/2026.3/postgresql.html), [공통 창](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html) |
| 023 | Oracle | Driver 선택, SID/Service name/TNS/Long/URL only. TNS는 `tnsnames.ora` 디렉터리와 TNS 이름 입력을 별도로 수용한다. | [Oracle](https://www.jetbrains.com/help/datagrip/2026.3/oracle.html) |
| 019, 020, 007 | Microsoft SQL Server·LocalDB·Azure SQL Database | 서버 인스턴스와 Domain credentials/Kerberos, LocalDB의 로컬 인스턴스·Windows credentials, Azure SQL의 Microsoft Entra 대화형/통합 인증과 추가 라이브러리를 다른 분기로 둔다. | [SQL Server](https://www.jetbrains.com/help/datagrip/2026.3/microsoft-sql-server.html), [LocalDB](https://www.jetbrains.com/help/datagrip/2026.3/connecting-to-sql-server-express-localdb.html), [Azure SQL](https://www.jetbrains.com/help/datagrip/2026.3/azure-sql-database.html) |
| 005, 015, 016, 011, 027 | Apache Derby·H2·HSQLDB·DuckDB·SQLite | 파일/폴더와 메모리 모드는 Host/Port 연결과 다르다. Derby/HSQLDB에는 로컬·원격 Driver 분기, H2에는 Remote/In-memory/Embedded, DuckDB에는 파일/In-memory가 있다. | [Derby](https://www.jetbrains.com/help/datagrip/2026.3/apache-derby.html), [H2](https://www.jetbrains.com/help/datagrip/2026.3/h2.html), [HSQLDB](https://www.jetbrains.com/help/datagrip/2026.3/hsqldb.html), [DuckDB](https://www.jetbrains.com/help/datagrip/2026.3/duckdb.html), [SQLite](https://www.jetbrains.com/help/datagrip/2026.3/sqlite.html) |
| 002, 003 | Amazon DynamoDB·Redshift | DynamoDB의 Region·AWS Profile·로컬 엔드포인트와 Redshift의 AWS 관련 인증은 별개다. AWS 계정 탐색(Clouds) 흐름도 일반 JDBC 설정과 구분한다. | [DynamoDB](https://www.jetbrains.com/help/datagrip/2026.3/dynamodb.html), [Redshift](https://www.jetbrains.com/help/datagrip/2026.3/amazon-redshift.html), [Clouds](https://www.jetbrains.com/help/datagrip/2026.3/clouds.html) |
| 013 | Google BigQuery | Google service account의 키 파일, 사용자 계정의 브라우저 승인, application default credentials, access/refresh token의 사전 조건과 취소를 분리한다. | [BigQuery](https://www.jetbrains.com/help/datagrip/2026.3/bigquery.html), [인증 방식별 절차](https://www.jetbrains.com/help/datagrip/2026.3/connect-to-bigquery.html) |
| 021, 001 | MongoDB·Amazon DocumentDB | MongoDB의 SCRAM/AWS IAM/x.509/Kerberos/LDAP/OIDC, SRV/replica set, DocumentDB의 `retryWrites=false` 기본 제약은 별도 조건이다. | [MongoDB](https://www.jetbrains.com/help/datagrip/2026.3/mongodb.html), [DocumentDB](https://www.jetbrains.com/help/datagrip/2026.3/documentdb.html) |
| 026 | Snowflake | User & Password와 Authenticator, 외부 브라우저 SSO, warehouse/schema, key pair 인증서·암호 문구가 다른 입력 경로다. | [Snowflake](https://www.jetbrains.com/help/datagrip/2026.3/snowflake.html), [key pair](https://www.jetbrains.com/help/datagrip/2026.3/create-snowflake-data-source-with-key-pair-authentication.html) |
| 025 | Redis | 단일 엔드포인트와 cluster URL의 여러 노드·SSH 입력, 기본 key filter를 구분한다. | [Redis](https://www.jetbrains.com/help/datagrip/2026.3/redis.html) |
| 004, 010 | Apache Cassandra·Couchbase Query Service | Cassandra의 Keyspace·No auth, Couchbase의 Default bucket은 일반 Database 칸으로 대체하지 않는다. | [Cassandra](https://www.jetbrains.com/help/datagrip/2026.3/apache-cassandra.html), [Couchbase](https://www.jetbrains.com/help/datagrip/2026.3/couchbase-query.html) |
| 030–051 | Basic Support 22종 | `Other` 하위 메뉴 또는 Drivers에서 사용자 JAR·Class·URL을 지정한다. JDBC metadata 기반 탐색과 SQL 2016 하이라이트의 범위를 확인한다. 이 22종의 공급자별 Authentication·URL 템플릿·기본 필드는 공통 문서만으로 확정할 수 없다. | [Basic Support](https://www.jetbrains.com/help/datagrip/2026.3/other-databases.html) |

## 51개 연결 계약 ID의 고정 대응표

아래 `문서`는 연결 절차의 **출발점**이다. 29개 전용 문서의 존재만으로 그 문서 안의 모든 인증 분기를 조사했다는 뜻이 아니다. 22개 Basic Support는 동일 공통 문서가 공급자별 차이를 설명하지 않아 `provider-fields-unknown`으로 둔다.

| ID (`DG-PROV-CONNECT-…`) | 공급자 | 근거 문서 |
| --- | --- | --- |
| 001 | Amazon DocumentDB | [전용](https://www.jetbrains.com/help/datagrip/2026.3/documentdb.html) |
| 002 | Amazon DynamoDB | [전용](https://www.jetbrains.com/help/datagrip/2026.3/dynamodb.html) |
| 003 | Amazon Redshift | [전용](https://www.jetbrains.com/help/datagrip/2026.3/amazon-redshift.html) |
| 004 | Apache Cassandra | [전용](https://www.jetbrains.com/help/datagrip/2026.3/apache-cassandra.html) |
| 005 | Apache Derby | [전용](https://www.jetbrains.com/help/datagrip/2026.3/apache-derby.html) |
| 006 | Apache Hive | [전용](https://www.jetbrains.com/help/datagrip/2026.3/apache-hive.html) |
| 007 | Azure SQL Database | [전용](https://www.jetbrains.com/help/datagrip/2026.3/azure-sql-database.html) |
| 008 | ClickHouse | [전용](https://www.jetbrains.com/help/datagrip/2026.3/clickhouse.html) |
| 009 | CockroachDB | [전용](https://www.jetbrains.com/help/datagrip/2026.3/cockroachdb.html) |
| 010 | Couchbase Query Service | [전용](https://www.jetbrains.com/help/datagrip/2026.3/couchbase-query.html) |
| 011 | DuckDB | [전용](https://www.jetbrains.com/help/datagrip/2026.3/duckdb.html) |
| 012 | Exasol | [전용](https://www.jetbrains.com/help/datagrip/2026.3/exasol.html) |
| 013 | Google BigQuery | [전용](https://www.jetbrains.com/help/datagrip/2026.3/bigquery.html) |
| 014 | Greenplum | [전용](https://www.jetbrains.com/help/datagrip/2026.3/greenplum.html) |
| 015 | H2 | [전용](https://www.jetbrains.com/help/datagrip/2026.3/h2.html) |
| 016 | HSQLDB | [전용](https://www.jetbrains.com/help/datagrip/2026.3/hsqldb.html) |
| 017 | IBM Db2 LUW | [전용](https://www.jetbrains.com/help/datagrip/2026.3/ibm-db2-luw.html) |
| 018 | MariaDB | [전용](https://www.jetbrains.com/help/datagrip/2026.3/mariadb.html) |
| 019 | Microsoft SQL Server | [전용](https://www.jetbrains.com/help/datagrip/2026.3/microsoft-sql-server.html) |
| 020 | Microsoft SQL Server LocalDB | [전용](https://www.jetbrains.com/help/datagrip/2026.3/connecting-to-sql-server-express-localdb.html) |
| 021 | MongoDB | [전용](https://www.jetbrains.com/help/datagrip/2026.3/mongodb.html) |
| 022 | MySQL | [전용](https://www.jetbrains.com/help/datagrip/2026.3/mysql.html) |
| 023 | Oracle | [전용](https://www.jetbrains.com/help/datagrip/2026.3/oracle.html) |
| 024 | PostgreSQL | [전용](https://www.jetbrains.com/help/datagrip/2026.3/postgresql.html) |
| 025 | Redis | [전용](https://www.jetbrains.com/help/datagrip/2026.3/redis.html) |
| 026 | Snowflake | [전용](https://www.jetbrains.com/help/datagrip/2026.3/snowflake.html) |
| 027 | SQLite | [전용](https://www.jetbrains.com/help/datagrip/2026.3/sqlite.html) |
| 028 | Sybase ASE | [전용](https://www.jetbrains.com/help/datagrip/2026.3/sybase-ase.html) |
| 029 | Vertica | [전용](https://www.jetbrains.com/help/datagrip/2026.3/vertica.html) |
| 030 | Amazon Athena | [Basic](https://www.jetbrains.com/help/datagrip/2026.3/other-databases.html) |
| 031 | Apache Ignite | [Basic](https://www.jetbrains.com/help/datagrip/2026.3/other-databases.html) |
| 032 | Apache Phoenix | [Basic](https://www.jetbrains.com/help/datagrip/2026.3/other-databases.html) |
| 033 | Apache Spark | [Basic](https://www.jetbrains.com/help/datagrip/2026.3/other-databases.html) |
| 034 | Databricks | [Basic](https://www.jetbrains.com/help/datagrip/2026.3/other-databases.html) |
| 035 | Denodo | [Basic](https://www.jetbrains.com/help/datagrip/2026.3/other-databases.html) |
| 036 | Elasticsearch | [Basic](https://www.jetbrains.com/help/datagrip/2026.3/other-databases.html) |
| 037 | Firebird | [Basic](https://www.jetbrains.com/help/datagrip/2026.3/other-databases.html) |
| 038 | Google Cloud Spanner | [Basic](https://www.jetbrains.com/help/datagrip/2026.3/other-databases.html) |
| 039 | IBM Informix | [Basic](https://www.jetbrains.com/help/datagrip/2026.3/other-databases.html) |
| 040 | InterSystems IRIS | [Basic](https://www.jetbrains.com/help/datagrip/2026.3/other-databases.html) |
| 041 | Mimer SQL | [Basic](https://www.jetbrains.com/help/datagrip/2026.3/other-databases.html) |
| 042 | OpenEdge | [Basic](https://www.jetbrains.com/help/datagrip/2026.3/other-databases.html) |
| 043 | Presto | [Basic](https://www.jetbrains.com/help/datagrip/2026.3/other-databases.html) |
| 044 | SAP HANA | [Basic](https://www.jetbrains.com/help/datagrip/2026.3/other-databases.html) |
| 045 | SingleStore | [Basic](https://www.jetbrains.com/help/datagrip/2026.3/other-databases.html) |
| 046 | Tarantool | [Basic](https://www.jetbrains.com/help/datagrip/2026.3/other-databases.html) |
| 047 | Teradata Vantage | [Basic](https://www.jetbrains.com/help/datagrip/2026.3/other-databases.html) |
| 048 | TiDB | [Basic](https://www.jetbrains.com/help/datagrip/2026.3/other-databases.html) |
| 049 | TmaxTibero | [Basic](https://www.jetbrains.com/help/datagrip/2026.3/other-databases.html) |
| 050 | Trino | [Basic](https://www.jetbrains.com/help/datagrip/2026.3/other-databases.html) |
| 051 | YugabyteDB | [Basic](https://www.jetbrains.com/help/datagrip/2026.3/other-databases.html) |

## 원장에 편입한 스키마와 미확인 작업

우선순위는 **관찰·구현 순서**이며 1.0 대상에서 공급자를 제외하는 판정이 아니다. P0은 `018, 019, 020, 022, 023, 024, 027`(MySQL/MariaDB, SQL Server/LocalDB, Oracle, PostgreSQL, SQLite)이다. 현재 Rocketbrain에 전용 경로가 있거나 대표적인 기업 연결·Windows 인증·파일 경로가 갈리는 항목부터 원본 UI와 설치본을 비교한다. P1은 `001, 002, 003, 005, 007, 011, 013, 015, 016, 021, 025, 026, 030, 034, 038, 050`으로 클라우드 계정·문서 DB·메모리 DB·Basic Support의 대표 분기를 포함한다. 나머지 **28개는 P2**로 두되, 연결 방식이 중복임을 실제 화면에서 확인하기 전에는 하나의 테스트 성공으로 묶지 않는다. 우선순위 변경의 근거와 날짜도 각 정식 계약에 남긴다.

`providerConnectionContracts` 섹션은 기존 `providerApplicability`와 **별개**이며, 검사기는 51개 ID와 공급자명의 1:1 대응을 확인한다. `documentedVariantKeys`는 공식 문서에서 파악된 일부 분기의 시작 목록일 뿐 전체 분기 목록이 아니다. 일곱 `gates`에는 수용 질문과 문서화 상태를 넣고, 원본·Rocketbrain·동일 조건 관찰은 각각 `currentVerification`에 둔다. 예시 구조:

```json
{
  "id": "DG-PROV-CONNECT-024",
  "provider": "PostgreSQL",
  "referenceArticle": "https://www.jetbrains.com/help/datagrip/2026.3/postgresql.html",
  "documentedVariantKeys": ["default", "url-only"],
  "gates": {
    "entryPoint": { "requirement": "...", "documentationState": "provider-article-entry-only" },
    "enabledConditions": { "requirement": "...", "documentationState": "provider-specific-conditions-pending" },
    "dialogOrPopup": { "requirement": "...", "documentationState": "full-provider-field-layout-pending" },
    "inputAndCancel": { "requirement": "...", "documentationState": "provider-specific-input-outcomes-pending" },
    "errorOutcome": { "requirement": "...", "documentationState": "provider-specific-error-outcomes-pending" },
    "successOutcome": { "requirement": "...", "documentationState": "provider-specific-live-success-pending" },
    "restartOrPersistence": { "requirement": "...", "documentationState": "provider-specific-persistence-pending" }
  },
  "currentVerification": "not-observed"
}
```

관문별 공식 근거의 문장·페이지 위치와 원본 기본값은 아직 51종 전체에 대해 작성되지 않았다. 원본 설치본에서 51종 × 전형 인증 분기를 차례로 열어 **창·필드·활성 조건·취소**를 Craft Anything CLI로 확인하고, 가능한 각 공급자에 안전한 일회용 시험 서버/파일/계정을 준비해 Test·Apply·재시작 결과를 비교해야 한다. 계정이나 서버가 없는 공급자는 `blocked-no-fixture`와 필요한 조건을 기록하며 성공으로 계산하지 않는다. 공개 원장에는 자격 증명·사설 호스트·원본 바이너리 내용을 넣지 않는다.

현재 Rocketbrain의 중앙 데이터 소스 어댑터는 MySQL·MariaDB·PostgreSQL 세 종류뿐이다. SQLite·DuckDB·MongoDB는 별도 제한 흐름이며, 나머지 45종은 전용 연결 경로가 없다([소스 판정](dbms-stage-support-source-20261203.md)). **51개 공급자 이름·204개 적용성 칸·51개 연결 계약 ID 중 어느 것도 51종 연결 기능 완료율이 아니다.**
