# SQL Server LocalDB 설정 진입 소스 상태

2026-12-06. P0 `DG-PROV-CONNECT-020`은 중앙 Data Sources and Drivers의 Add 목록에서 별도 **LocalDB 설정 초안**으로 열린다. 일반 SQL Server TCP 프로필을 재사용하지 않는다. Default와 URL only, 로컬 Instance, Database, 다섯 인증 선택과 별도 User/Domain/URL 입력 위치를 표시한다. Windows의 `SqlLocalDB.exe info`를 읽기 전용으로 실행해 인스턴스 목록을 가져오며, 실행 파일이 없거나 출력 인코딩을 판독할 수 없으면 이유를 표시한다. 명령은 5초·32 KiB로 제한한다.

**연결은 아직 지원하지 않는다.** Microsoft JDBC 드라이버의 TCP 경로는 LocalDB 명명된 파이프에 맞지 않는다. 검토된 jTDS 드라이버·동적 파이프 토큰·Windows 인증 네이티브 라이브러리 계약이 없으므로 Test와 Apply, 저장, 탐색기·SQL·그리드를 비활성화했다. Default URL은 연결 가능한 주소처럼 보이지 않도록 비워 둔다. URL only에 자격 증명을 넣은 초안은 정규화 시 거부하며, 암호는 입력받거나 저장하지 않는다. LocalDB 초안이 남아 있으면 같은 Apply에서 다른 프로필까지 부분 저장하지 않는다. Cancel은 초안을 버린다.

설정 모델과 명령 경로는 [`localdb-setup.js`](../src/db/localdb-setup.js), [중앙 세션](../src/db/data-source-dialog-session.js), [확장 연결](../src/db/connection-profiles-vscode.js), [Workbench 설정 창](../desktop/workbench/rocketbrainTitlebar.ts)에 있다. [집중 시험](../test/localdb-setup.test.js)은 발견 명령, UTF-8 오류, 출력 한도·타임아웃, 다른 프로필과 섞인 Apply의 선차단을 확인한다. 이 컴퓨터에서는 `SqlLocalDB.exe`가 발견되지 않아 실제 LocalDB 서버 연결 시험을 하지 않았다.

공급자 51계열 소스 분류는 제한된 중앙 연결 **12**, 별도 연결 **1**, Basic 사용자 JDBC 진입 **21**, LocalDB 설정 초안 전용 **1**, 이름별 진입 없음 **16**이다. 원본 DataGrip과 설치본의 동일 입력 연결 관문 수락은 계속 **0/357**이고, 이 소스 경로는 7개 관문 중 어느 것도 완료로 세지 않는다. [DataGrip LocalDB 절차](https://www.jetbrains.com/help/datagrip/2026.3/connecting-to-sql-server-express-localdb.html), [Microsoft LocalDB 유틸리티](https://learn.microsoft.com/en-us/sql/tools/sqllocaldb-utility), [Microsoft JDBC LocalDB 제한](https://github.com/microsoft/mssql-jdbc/issues/769)을 요구사항과 구현 경계의 근거로 사용했다.
