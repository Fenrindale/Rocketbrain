# DataGrip Basic Support 연결 공통 절차: 22개 공급자

[DataGrip 2026.3 Basic Support 공식 문서](https://www.jetbrains.com/help/datagrip/2026.3/other-databases.html)는 아래 22개 공급자를 지원 목록에 올리고, 같은 공통 데이터 소스 생성 절차를 설명한다. 이들의 개별 Connection type, 필드·기본값, Authentication 메뉴, JDBC URL 형식·포트, 드라이버 Class·파일 버전은 이 문서에 없다. 따라서 [공급자 연결 원장](datagrip-provider-connection-contracts-20261203.json)의 22개 계약에는 공통 절차와 각각 다섯 검수 질문만 기록했다. 이를 **공급자별 연결 모드**나 완전 지정 계약으로 세지 않는다.

| 공급자·우선순위 | 문서가 확인하는 공통 경로 | 공급자별 미확정 내용 |
| --- | --- | --- |
| Amazon Athena · P1 | Data Sources > Add > Other, Drivers > 해당 드라이버 > Create Data Source, 또는 Data Source from URL에서 드라이버 선택. | 실제 드라이버·Class·파일, 필드·인증·URL·포트, 계정 조건과 결과. |
| Apache Ignite · P2 | 위와 같은 Basic Support 절차. | 실제 드라이버·Class·파일, 필드·인증·URL·포트, 서버 조건과 결과. |
| Apache Phoenix · P2 | 위와 같은 Basic Support 절차. | 실제 드라이버·Class·파일, 필드·인증·URL·포트, 접속 조건과 결과. |
| Apache Spark · P2 | 위와 같은 Basic Support JDBC 데이터 소스 절차. | 실제 드라이버·Class·파일, 필드·인증·URL·포트, 접속 조건과 결과. |
| Databricks · P1 | 위와 같은 Basic Support 절차. | 실제 드라이버·Class·파일, 필드·인증·URL·포트, 접속 조건과 결과. |
| Denodo · P2 | 위와 같은 Basic Support 절차. | 실제 드라이버·Class·파일, 필드·인증·URL·포트, 접속 조건과 결과. |
| Elasticsearch · P2 | 위와 같은 Basic Support 절차. | 실제 드라이버·Class·파일, 필드·인증·URL·포트, 접속 조건과 결과. |
| Firebird · P2 | 위와 같은 Basic Support 절차. | 실제 드라이버·Class·파일, 필드·인증·URL·포트, 접속 조건과 결과. |
| Google Cloud Spanner · P1 | 위와 같은 Basic Support 절차. | 실제 드라이버·Class·파일, 필드·인증·URL·포트, 접속 조건과 결과. |
| IBM Informix · P2 | 위와 같은 Basic Support 절차. | 실제 드라이버·Class·파일, 필드·인증·URL·포트, 접속 조건과 결과. |
| InterSystems IRIS · P2 | 위와 같은 Basic Support 절차. | 실제 드라이버·Class·파일, 필드·인증·URL·포트, 접속 조건과 결과. |
| Mimer SQL · P2 | 위와 같은 Basic Support 절차. | 실제 드라이버·Class·파일, 필드·인증·URL·포트, 접속 조건과 결과. |
| OpenEdge · P2 | 위와 같은 Basic Support 절차. | 실제 드라이버·Class·파일, 필드·인증·URL·포트, 접속 조건과 결과. |
| Presto · P2 | 위와 같은 Basic Support 절차. | 실제 드라이버·Class·파일, 필드·인증·URL·포트, 접속 조건과 결과. |
| SAP HANA · P2 | 위와 같은 Basic Support 절차. | 실제 드라이버·Class·파일, 필드·인증·URL·포트, 접속 조건과 결과. |
| SingleStore · P2 | 위와 같은 Basic Support 절차. | 실제 드라이버·Class·파일, 필드·인증·URL·포트, 접속 조건과 결과. |
| Tarantool · P2 | 위와 같은 Basic Support 절차. | 실제 드라이버·Class·파일, 필드·인증·URL·포트, 접속 조건과 결과. |
| Teradata Vantage · P2 | 위와 같은 Basic Support 절차. | 실제 드라이버·Class·파일, 필드·인증·URL·포트, 접속 조건과 결과. |
| TiDB · P2 | 위와 같은 Basic Support 절차. | 실제 드라이버·Class·파일, 필드·인증·URL·포트, 접속 조건과 결과. |
| TmaxTibero · P2 | 위와 같은 Basic Support 절차. | 실제 드라이버·Class·파일, 필드·인증·URL·포트, 접속 조건과 결과. |
| Trino · P1 | 위와 같은 Basic Support 절차. | 실제 드라이버·Class·파일, 필드·인증·URL·포트, 접속 조건과 결과. |
| YugabyteDB · P2 | 위와 같은 Basic Support 절차. | 실제 드라이버·Class·파일, 필드·인증·URL·포트, 접속 조건과 결과. |

공통 문서는 필요한 JDBC 드라이버 다운로드 또는 사용자 정의 드라이버의 Name·Custom JARs·Class·Apply·Create Data Source, 드라이버에 따라 필요한 Native Library Path, 연결 정보 또는 URL 입력, 자격 정보 입력, Test Connection, OK 후 Database Explorer 표시를 설명한다. Basic Support의 탐색은 JDBC metadata를 사용하고 SQL 2016 하이라이트를 제공한다. 이 일반 절차가 각 공급자의 특정 인증이나 그리드 편집을 보장하지 않는다. [JDBC 드라이버 문서](https://www.jetbrains.com/help/datagrip/2026.3/jdbc-drivers.html)는 드라이버 교체·사용자 JAR·Advanced 속성의 공통 설정 근거다.

각 공급자별로 원장에 다음 다섯 질문을 따로 둔다.

1. Other·Drivers·Data Source from URL 진입에서 실제로 어떤 드라이버가 선택되는가?
2. 어떤 드라이버 파일·Class·선택적 네이티브 라이브러리가 필요하며 누락 시 어떻게 표시되는가?
3. Connection type·필드·Authentication·URL 형식은 실제로 무엇이며 필드 편집이 URL에 어떻게 반영되는가?
4. 드라이버나 URL을 편집한 뒤 Test·Apply·OK·Cancel·Escape가 각각 무엇을 보존하는가?
5. 드라이버·URL·인증 오류, 성공한 Explorer 범위와 재시작 후 설정 보존은 어떻게 나타나는가?

위 질문은 설치본 결과가 아니다. 22개 공급자의 원장 질문 모두 `installedOriginalResult=not-observed`, `installedRocketbrainResult=not-compared`다. 원본과 Rocketbrain 동일 조건 비교는 **0/357**을 유지한다.
