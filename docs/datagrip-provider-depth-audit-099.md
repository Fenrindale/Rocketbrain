# DataGrip 공급자 경로 소스 감사 (Desktop 0.99.0)

2026-12-05. [공급자 소스 원장](datagrip-provider-source-matrix-082.json)과 현행 [카탈로그](../src/db/data-source-provider-catalog.js)를 다시 읽었다. 원본 DataGrip 2026.3에서 문서화한 51계열 중 MySQL, MariaDB, PostgreSQL, SQLite, SQL Server, Oracle, DuckDB, H2, HSQLDB의 **9계열만 제한된 중앙 연결 경로**가 있다. MongoDB **1계열은 별도 경로**이며 **41계열에는 공급자별 전용 경로가 없다**. 이름이 메뉴에 있거나 범용 JDBC를 받을 수 있다는 사실을 공급자별 완료로 세지 않는다. 중앙 경로 9계열 역시 화면·기능 동등성 수락이 아니다. 원본과 현행 설치본의 같은 입력 공급자 연결 수락은 **0/357**이다.

| 공급자 | 현행 소스에서 확인되는 범위 | 실서버 및 설치본 근거 |
| --- | --- | --- |
| PostgreSQL | 승인한 로컬 JDBC JAR, 프로필 Test/Apply, 객체 조회, 제한된 단일 셀 편집 | 과거 소유 PostgreSQL 17.12·pgJDBC 42.7.15의 조회·그리드 시험과 [비밀번호 저장·재연결](postgresql-password-074-live.md)이 통과했다. 현행 0.99.0 원본·설치본 대조는 없다. |
| SQL Server | 기본 TCP/User+Password, 승인한 Microsoft JAR, 객체 탐색, 500행 이하 단일 SELECT, 읽기 전용 결과 | [소스 범위](sqlserver-catalog-source-047-20261203.md)의 모의 서버 시험이다. 실 SQL Server 접속과 기본 콘솔 F4 화면은 확인되지 않았다. |
| Oracle | SID/Service 입력, 승인한 JAR, 객체명 탐색, 관찰된 일반 테이블의 제한된 SELECT/500행 읽기 | [소스 범위](oracle-readonly-console-source-050.md)의 모의 JDBC 중심이다. 실 Oracle 서버 접속과 설치본 입력은 확인되지 않았다. |

잠금 해제 후 Craft Anything CLI로 원본과 격리 0.99.0 설치본에 같은 프로젝트·연결 조건을 주고 PostgreSQL 연결·탐색·SQL·그리드·메타데이터·오류·재시작 관문을 비교한다. 그다음 SQL Server의 기본 콘솔 F4와 Oracle 연결 분기를 원본에서 관찰해 필요한 소스 경로를 구현한다. 이번 감사는 소스와 기존 기록만 읽었고 새 서버 연결이나 GUI 입력은 하지 않았다.
