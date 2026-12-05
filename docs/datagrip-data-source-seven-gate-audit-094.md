# DataGrip 데이터 소스 흐름 7관문 감사

2026-12-05. 기준 소스 `a9551f7e`, Desktop 0.93.0. 이번에는 기존 Craft Anything CLI 화면 기록, [DataGrip 2026.3의 Data Sources and Drivers](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html)·[Database Explorer](https://www.jetbrains.com/help/datagrip/2026.3/database-explorer.html) 공식 문서, Rocketbrain 소스와 실서버 시험을 각각 다른 증거로 대조했다. Windows 잠금 해제 통보 전 원본이나 설치본에 새 GUI 입력을 보내지 않았다.

| 관문 | 원본에서 직접 관찰한 범위 | Rocketbrain 0.93 소스·시험 | 남은 같은 조건 검사 |
| --- | --- | --- | --- |
| 진입 위치 | 빈 Home의 PostgreSQL 빠른 행에서 설정창, All Data Sources 행에서 공급자 팝업을 열었다. | Explorer 빠른 행·헤더 New, 중앙 New Data Source, File > Data Sources, `Ctrl+Alt+Shift+S`가 중앙 세션 또는 공급자 메뉴로 이어진다. | 각 진입점의 클릭·선택 상태와 복귀 초점을 원본·설치본에서 같은 입력으로 대조한다. |
| 활성 조건 | 빈 격리 프로필만 관찰했다. | 신뢰 상태, 선택된 소스, 공급자 어댑터에 따라 명령을 제어한다. | 기존 소스·미신뢰·드라이버 부재·연결 단절의 실제 활성 상태를 비교한다. |
| 창·팝업 | PostgreSQL은 별도 996×757 Data Sources and Drivers 창, 공급자 목록은 별도 팝업이었다. | 별도 Code OSS 보조 창에 왼쪽 Data Sources/Drivers, 오른쪽 탭, 아래 Test·OK·Cancel·Apply를 배치한다. 공급자 메뉴는 31개 관찰된 Complete 행과 Other 하위 메뉴를 표시한다. | 창 위치·크기·포커스·Alt+Tab·실제 공급자 선택 결과를 비교한다. 보조 창은 OS native modal로 확인되지 않았다. |
| 입력·취소 | PostgreSQL 창 제목 표시줄 Close 뒤 빈 Home으로 돌아왔다. Cancel·Apply·OK 클릭 결과는 관찰하지 않았다. | 중앙 세션에서 Test와 Apply를 분리하며 Cancel은 미적용 초안을 버린다. MySQL·MariaDB 실서버 시험은 Test→Apply→수정 초안 Cancel→재열기를 통과했다. | 원본·설치본에서 같은 공급자·필드·비밀번호 정책과 각 버튼의 화면 결과를 비교한다. |
| 오류 | 원본의 Test 실패나 드라이버 오류를 재현하지 않았다. | 세션은 오류를 Problems와 상태에 표시하고 적용되지 않은 초안을 유지한다. | 인증·드라이버·TLS·URL·서버 거부 오류의 위치와 재시도를 대조한다. |
| 성공 | 원본에서는 서버 연결을 실행하지 않았다. | 소유 MySQL 8.4.13·MariaDB 11.4.8에서 중앙 세션의 Test·Apply·재열기 시험이 통과했다. | 설치본 버튼 입력부터 Explorer·콘솔·그리드까지 동일 서버와 조건으로 비교한다. |
| 재시작 | 원본 프로필 복원은 관찰하지 않았다. | 소스에는 프로필·비밀번호 정책 저장 경로가 있다. 실서버 시험은 세션 재열기까지 확인했으며 앱 재시작은 확인하지 않았다. | 프로젝트/전역 범위, 암호 수명, 드라이버·스키마, 재시작 후 표시를 비교한다. |

[51개 공급자 연결 원장](datagrip-provider-connection-contracts-20261203.json)은 7관문씩 **357개**이며 원본·Rocketbrain 설치본 동일 조건 수락은 **0/357**이다. 공식 지원 계열은 Complete 29·Basic 22다. Rocketbrain 소스의 공급자별 중앙 연결 경로는 MySQL·MariaDB·PostgreSQL·SQLite·DuckDB·Microsoft SQL Server·Oracle·H2·HSQLDB의 **9개 제한된 경로**이고 MongoDB는 별도 경로다. 나머지 **41개 계열은 전용 연결 경로가 없다**. 메뉴의 이름이나 일반 JDBC 드라이버 입력만으로 해당 계열의 Test·탐색·SQL·그리드 지원을 세지 않는다. 프로젝트/전역 소스 전환, 왼쪽 Back/Forward와 공급자별 조건부 입력도 아직 원본 흐름과 맞춰 검증하지 못했다.

검증: `NODE_PATH=<현재 작업 공간 node_modules> node --test --test-reporter=dot test/data-source-dialog-live.integration.test.js`가 일회용 MySQL·MariaDB 서버에서 통과했다. 시험은 중앙 세션 모델과 실제 연결을 확인한다. 설치본의 창 위치·마우스·키 입력 결과를 확인하는 시험은 아니다. 기존 직접 관찰 근거는 [PostgreSQL 설정창](datagrip-postgresql-data-source-dialog-observation-20261203.md), [공급자 메뉴](datagrip-provider-menu-cli-observation-20261203.md), [MySQL·MariaDB 기본 화면](datagrip-mysql-mariadb-default-dialog-cli-observation-20261203.md)에 있다.
