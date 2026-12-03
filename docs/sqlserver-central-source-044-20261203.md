# Microsoft SQL Server 중앙 연결: 0.44 소스 구현 범위

기준: codex/sqlserver-central-044 작업 트리. 이 기록은 [SQL Server·Oracle 착수 감사](oracle-sqlserver-provider-044-audit-20261203.md)의 DG-PROV-CONNECT-019 중 SQL Server의 좁은 분기만 갱신한다. 공식 [DataGrip SQL Server 연결 문서](https://www.jetbrains.com/help/datagrip/2026.3/microsoft-sql-server.html)와 [Microsoft JDBC URL 문서](https://learn.microsoft.com/en-us/sql/connect/jdbc/building-the-connection-url?view=sql-server-ver17)를 요구사항 근거로 사용했다. 원본 제품 코드는 사용하지 않았다.

| 항목 | 이번 소스 상태 | 검증 |
| --- | --- | --- |
| 공급자 선택 | 중앙 Data Sources and Drivers에서 Microsoft SQL Server 선택 후 초안 생성 | DOM 모의 시험 |
| General | Default TCP Host·Port(1433)·Database, User & Password, 계산된 읽기 전용 URL | DOM·세션 시험 |
| Driver | 로컬 Microsoft JDBC JAR 선택, SQLServerDriver 클래스 검사, SHA-256 승인, 접속 때 동일 바이트 재검사 | 모의 어댑터·기존 JDBC 실행기 소스 |
| Test·Apply·Cancel | Test에 일회성 암호 전달, Apply에 이름·주소·사용자·JAR 승인 메타데이터 저장, Cancel에 미적용 초안 폐기 | 모의 어댑터·세션·DOM 시험 |
| Explorer | 저장된 프로필의 첫 노드와 중앙 설정 재진입 | 트리 단위 시험 |
| 암호와 전송 | 암호 저장 정책 Never만 허용; URL·프로필 상태에 암호를 넣지 않음. JDBC URL에 encrypt=true;trustServerCertificate=false 고정 | 단위 시험 및 소스 검사 |

지원하지 않는 SQL Server 분기는 URL only, Instance, Kerberos, No auth, Domain/Windows credentials, jTds, LocalDB, Azure SQL Database, SSH, 사용자 정의 신뢰 저장소, 스키마 선택, SQL 콘솔 및 결과 그리드다. 기존 PostgreSQL·SQLite·MySQL/MariaDB 경로는 별도 회귀 시험을 통과해야 한다. 이름과 기본 연결 형식이 구현되었다고 이 분기들을 완료로 세지 않는다.

현재 실서버 접속, 원본 SQL Server 설정 화면과의 동일 조건 비교, 잠금 해제 뒤 Rocketbrain 설치본 입력은 수행하지 않았다. 따라서 공급자별 7관문 완료나 51개 공급자 지원 숫자를 올리지 않는다. 소유한 일회용 SQL Server와 공식 JDBC JAR이 준비되면 잘못된 주소·인증·인증서 오류, Test 성공, Apply/Cancel/재시작 및 Explorer 노드를 같은 fixture ID로 검사한다.
