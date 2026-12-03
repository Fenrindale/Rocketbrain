# DataGrip 중앙 연결 0.44 소스 후보

0.44 작업 브랜치는 0.43 통합 소스를 바탕으로 중앙 **Data Sources and Drivers** 창에 SQLite, Microsoft SQL Server, Oracle의 제한된 연결 분기를 추가했다. 원본 화면의 관찰 범위와 미구현 항목은 [SQLite 기록](datagrip-sqlite-central-candidate-044.md), [SQL Server 기록](sqlserver-central-source-044-20261203.md), [Oracle 기록](oracle-central-044-implementation.md), [착수 감사](oracle-sqlserver-provider-044-audit-20261203.md)에 나눠 기록했다. 0.44 설치본은 아직 만들거나 입력 검사하지 않았다.

| 공급자 | 소스에서 연결한 분기 | 남은 범위 |
| --- | --- | --- |
| SQLite | 기존 로컬 스냅샷 백엔드에 기존 파일 선택, Test, Apply/Cancel, 저장 프로필과 탐색기 첫 노드 연결 | 새 파일, WAL, 추가 스키마, 원본과 같은 중앙 데이터 편집기 동작 |
| Microsoft SQL Server | Default의 Host·Port·Database, User & Password, 로컬 Microsoft JDBC JAR 승인, Test, 저장 프로필과 탐색기 첫 노드 연결 | 저장 프로필 노드에서 실제 연결·콘솔·그리드, URL only·Instance·SSO·SSH/SSL·실서버 검사 |
| Oracle | SID·Service name, User & Password, 로컬 Oracle JDBC JAR 승인, Test, 저장 프로필과 탐색기 첫 노드 연결 | TNS·OCI·관리자 권한·SSH/SSL·콘솔·그리드·실서버 검사 |

SQL Server 저장 프로필의 탐색기 등록은 작업대 API의 `attachSqlServerSource`가 빠져 화면에 나타나지 않던 경로를 보완했다. 등록된 탐색기 제공자까지 거치는 회귀 검사를 추가했다. SQL Server의 로컬 드라이버 조건이 UNC·장치 경로를 받던 문제도 차단하고 Windows 드라이브 절대 경로만 허용하는 검사를 추가했다. 이 수정은 소스 검사 결과이며 설치본 클릭 근거는 아니다.

명시한 데이터 소스 ID가 없어졌을 때 다른 저장 프로필을 자동 선택하던 회귀를 고쳤다. 새 공급자 노드에서 MySQL/MariaDB 전용 콘솔 도구막대가 보이지 않도록 선택 상태별 조건을 분리했고, 편집 도구막대는 해당 노드의 중앙 설정창을 연다. 지원하지 않는 공급자 ID로 콘솔 명령을 직접 호출하면 오류를 표시한다. 선택한 노드의 버튼 위치와 결과는 설치본에서 다시 눌러 확인해야 한다.

기준 기능표 216행, 독립 작업 흐름 181개, P0 화면 30개, 공급자 51종과 연결 관문 357칸의 분모는 그대로다. 0.43 원본·Rocketbrain 동일 조건 관문과 공급자 연결 완주 관문은 현재 0이다. 이 후보의 제한된 연결 초안을 전체 공급자 지원이나 동일 화면·결과 달성으로 집계하지 않는다. Windows 잠금이 풀리고 사용자가 알려준 뒤 원본·격리 설치본에서 동일한 프로젝트·파일·서버 조건으로 진입, 입력, 취소, 실패, 성공, 재시작을 대조한다.
