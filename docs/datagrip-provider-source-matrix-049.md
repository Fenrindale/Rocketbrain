# DataGrip 51개 DB 계열: Rocketbrain 0.49 소스 경로

기준은 [DataGrip 2026.3의 Data sources 목록](https://www.jetbrains.com/help/datagrip/2026.3/managing-data-sources.html)에 적힌 Complete 29계열과 Basic 22계열이다. 메뉴 행 수나 연결 유형 수와 다르다. [기계 판독 원장](datagrip-provider-source-matrix-049.json)은 51개 각각을 기존 연결 계약 ID에 맞추고, 연결·탐색기·SQL 실행·결과 그리드·내성 조회의 소스 경로를 분리한다. `node scripts/provider-source-matrix-049.mjs --check`는 계열명·등급·계약·소스 파일과 생성 결과를 검사한다.

| 공급자 계열 | 중앙 연결 창 | 별도 연결 흐름 | 소스의 실제 범위 |
| --- | ---: | ---: | --- |
| MySQL, MariaDB | 2 | 0 | 프로필·탐색기·SQL·편집 가능한 표·메타데이터의 제한된 경로 |
| PostgreSQL | 1 | 0 | 승인 JDBC·카탈로그·읽기 SQL, 조건부 단일 셀 편집 |
| SQLite | 1 | 0 | 로컬 스냅샷·카탈로그·읽기 SQL, 별도 검토한 단일 셀 파일 편집 |
| Microsoft SQL Server | 1 | 0 | Default TCP/JDBC·테이블/열·SELECT·읽기 전용 결과. LocalDB는 별도 경로 없음 |
| Oracle | 1 | 0 | SID/Service JDBC 프로필과 객체 요약만 연결. 이 프로필의 SQL 콘솔·결과 그리드는 없음 |
| DuckDB | 0 | 1 | 별도 CLI·Quick Pick 카탈로그·읽기 SQL·HTML 결과. 중앙 공급자 흐름과 셀 편집 없음 |
| MongoDB | 0 | 1 | 별도 연결·컬렉션 선택·JSON Find/Aggregation·문서 단일 필드 검토. SQL/관계형 결과 그리드 없음 |
| 나머지 43계열 | 0 | 0 | 공급자별 경로 없음. 표시 메뉴와 일반 `Other JDBC driver`는 해당 계열 구현의 근거가 아님 |

이 표의 `소스 경로`는 기능 전체, 원본과 같은 UI, 설치본 연결 성공을 뜻하지 않는다. 특히 Oracle의 연결/카탈로그를 SQL 지원으로 올리지 않고, MongoDB의 문서 편집을 DataGrip 결과 그리드 편집으로 올리지 않았다. 공통 JDBC의 사용자 제공 JAR·URL은 특정 계열의 인증·탐색·SQL 언어·결과 편집을 보장하지 않는다. 현재 이 51계열의 [동일 조건 연결 7관문](datagrip-provider-connection-contracts-20261203.json)은 **0/357 검증**이다.

다음 단계는 소유 MySQL/MariaDB 서버에서 원본과 0.49 설치본의 연결 창→실패/성공 Test→Apply/Cancel→재시작→탐색→SQL→그리드를 같은 입력으로 대조하고, PostgreSQL·SQLite·SQL Server·Oracle의 빈 경로를 하나씩 보완하는 것이다. Windows 잠금 해제 알림 전까지 원본·설치본 GUI 입력은 수행하지 않았다.
