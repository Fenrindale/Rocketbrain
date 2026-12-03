# DataGrip 연결 계약: P2 일곱 공급자 (2026-12-03)

[공급자 연결 원장](datagrip-provider-connection-contracts-20261203.json)에 P2 일곱 공급자의 공식 DataGrip 2026.3 연결 유형 **14개와 검수 질문 70개**를 기록했다. 각 공급자에는 default와 URL only가 있다. 다음 내용은 문서 근거이며 설치본에서 같은 화면·동작을 확인한 결과가 아니다.

| 공급자 | default 입력·인증·URL | 별도 조건과 검수할 차이 |
| --- | --- | --- |
| [Apache Cassandra](https://www.jetbrains.com/help/datagrip/2026.3/apache-cassandra.html) | Host·Port(문서값 9042)·Keyspace·URL, User & Password·No auth, `jdbc:cassandra://` | URL 매개변수 `requesttimeout`·`connecttimeout`·`localdatacenter` 등이 문서화됐다. 별도 [SSL 절차](https://www.jetbrains.com/help/datagrip/2026.3/how-to-connect-to-cassandra-with-ssl.html)는 드라이버 1.3 이상, Advanced의 truststore·keystore VM 옵션과 `sslenabled=true`를 요구한다. SSL을 새 Connection type으로 세지 않았다. |
| [Apache Hive](https://www.jetbrains.com/help/datagrip/2026.3/apache-hive.html) | Host·Port(문서값 10000)·Schema·URL, User & Password·No auth, `jdbc:hive2://` | Database 대신 Schema가 입력 이름이다. URL only의 User·Password 입력 지시와 ‘URL만 사용’이라는 소개가 함께 있어 실제 표시를 확인해야 한다. |
| [ClickHouse](https://www.jetbrains.com/help/datagrip/2026.3/clickhouse.html) | Host·Port(문서값 8123)·Database·URL, User & Password·No auth, `jdbc:clickhouse://` | URL only의 User·Password 실제 표시를 확인한다. 같은 문서의 projection DDL·탐색은 연결 유형과 별개 기능이다. |
| [CockroachDB](https://www.jetbrains.com/help/datagrip/2026.3/cockroachdb.html) | Host·Port(문서값 26257)·Database·URL, pgpass·User & Password·No auth | 같은 페이지의 Serverless 절차는 Advanced `options`에 클러스터 이름을 넣는다. 새 Connection type은 아니다. 문서는 정확한 JDBC URL 템플릿을 제시하지 않는다. Serverless 자격 증명 창은 다시 열면 비밀번호가 없다고 설명한다. |
| [Couchbase Query Service](https://www.jetbrains.com/help/datagrip/2026.3/couchbase-query.html) | Host·Port(문서값 11210)·Default bucket·URL, User & Password·No auth, `jdbc:couchbase:` | Port는 생략 가능하다고 적혀 있다. URL 예시는 경로를 `database_name`이라고 부르지만 입력은 Default bucket이다. Query Service만 해당하며 Analytics는 대상이 아니다. 문서는 데이터 편집 미지원을 명시한다. |
| [Exasol](https://www.jetbrains.com/help/datagrip/2026.3/exasol.html) | Host·Port·URL, User & Password·No auth, `jdbc:exa:` | 문서 URL 예시에 8563이 나오지만 기본 포트라고 명시하지 않았다. default 유형에 Database 입력도 열거하지 않는다. |
| [Greenplum](https://www.jetbrains.com/help/datagrip/2026.3/greenplum.html) | Host·Port(문서값 5432)·Database·URL, pgpass·User & Password·No auth, `jdbc:postgresql://` | 같은 페이지의 Kerberos 절차는 티켓과 Advanced의 JAAS VM 옵션·`gsslib=sspi` 설정을 설명한다. 인증 메뉴의 별도 항목으로 적혀 있지는 않다. |

일곱 공급자의 URL only는 문서에서 직접 입력한 URL이 설정·로그에 평문으로 남을 수 있다고 설명한다. 각 모드에 메뉴·필드, 인증, URL 편집, Test·Apply·OK·Cancel·Escape, 오류·성공·재시작의 다섯 질문을 뒀다. 문서에 명시된 Test Connection, Schemas 선택, OK 후 Database Explorer 표시와 설치본에서 실제 눌렀을 때의 결과를 분리했다. 원본과 Rocketbrain의 동일 조건 비교는 수행하지 않았으며 각 질문은 `installedOriginalResult=not-observed`, `installedRocketbrainResult=not-compared`다.
