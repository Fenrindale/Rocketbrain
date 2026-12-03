# DataGrip 공급자 51계열: 0.62 소스 경로 점검

[기계 원장](datagrip-provider-source-matrix-062.json)의 51계열 중 **8계열**에 제한된 중앙 *연결* 경로가 있다: MySQL, MariaDB, PostgreSQL, SQLite, Microsoft SQL Server, Oracle, H2, DuckDB. **MongoDB 1계열**은 별도 연결 경로만 있다. **42계열**에는 공급자별 연결 경로가 없다. 따라서 9계열의 일부 소스 경로를 51계열 전체 지원으로 읽으면 안 된다. `Other JDBC` 입력 경로는 특정 공급자 계열로 배정하지 않았다.

이번 DuckDB 경로는 Data Sources and Drivers에서 기존 로컬 파일과 설치된 CLI를 선택해 Test·Apply·Cancel을 거친 뒤, 저장한 연결로 읽기 전용 쿼리 편집기를 연다. 저장된 연결은 Database Explorer의 한 단계 항목에서도 열 수 있다. 기존 CLI가 `-readonly`로 파일을 열고 한 개의 제한된 SELECT를 실행한다. 중앙의 스키마·테이블 계층과 공용 결과 그리드는 아직 연결되지 않았다. 테이블 탐색은 별도 Quick Pick, 결과는 읽기 전용 HTML 표다. In-memory, URL only, 쓰기, 셀 편집도 범위 밖이다. 이 제한은 [DataGrip의 DuckDB 기본·In-memory·URL only 구성](https://www.jetbrains.com/datagrip/whatsnew/) 및 [DuckDB CLI 읽기 전용 옵션](https://duckdb.org/docs/current/clients/cli/overview)을 기준으로 구분했다.

소스 테스트는 중앙 프로필의 Test·Apply·재열기, 취소·오래된 revision 차단, 저장된 연결에서 SQL 편집기로 이어지는 경로, 다른 연결을 연 뒤 오래된 편집기의 실행·완성·호버 거부를 확인했다. [공식 DuckDB 1.5.6 Windows CLI](https://duckdb.org/docs/current/installation)의 ZIP SHA-256 `798eae475d07c645ff3b914f7b0e676d06502b5412dd7552638fafed81f9e916`를 대조한 다음 D 드라이브 격리 시험 폴더에서 실제 파일로 Test→Apply→재열기→SELECT를 실행했다. BIGINT와 DECIMAL 결과를 대조했고 fixture의 전후 SHA-256이 같았다. Windows 잠금 해제 통보 전이므로 설치본에서 원본 DataGrip과 나란히 누르는 검증은 수행하지 않았다. 설치본 짝지은 공급자 관문은 **0/357** 그대로다.

다음 절편은 DuckDB 저장 프로필을 Database Explorer 계층형 트리와 공용 결과 그리드에 연결하고, 설치본에서 원본 DataGrip의 같은 파일·같은 쿼리 결과를 대조하는 것이다. 추가 공급자 중 PostgreSQL은 이미 제한된 중앙 경로가 있으므로 신규 대상이 아니다.
