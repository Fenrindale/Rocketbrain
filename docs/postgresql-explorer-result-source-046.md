# PostgreSQL 탐색기 데이터 결과 연결 (0.46 소스 후보)

승인한 PostgreSQL 프로필을 중앙 Data Sources and Drivers 창에서 Apply/OK로 저장하면 Database Explorer에 프로필이 나타난다. 기존 경로대로 프로필을 연결하고 펼친 뒤 테이블·뷰·구체화 뷰를 클릭하면 현재 카탈로그의 이름을 확인하고 `SELECT * FROM "schema"."object" LIMIT 500`을 읽기 전용 JDBC 작업으로 실행한다. 결과는 기존 하단 결과 패널에 표시한다. 탐색기 행의 Open Data 메뉴도 같은 경로를 쓰며, 별도 쓰기 승인을 받은 일반 테이블에는 제한된 단일 셀 편집 진입 버튼을 표시한다. 객체 이름은 PostgreSQL 식별자로 인용하고, 저장 프로필·스키마·데이터베이스·객체 스냅샷이 현재 연결과 다르면 실행을 거부한다.

기존 `rocketbrain-jdbc` 콘솔의 Ctrl+Enter와 최대 500행 결과 표시, 별도 승인에 묶인 PostgreSQL 셀 편집은 유지한다. 새 테이블 클릭 경로는 조회 전용이다. 원본 DataGrip의 데이터 탭 배치, 다중 데이터 소스 콘솔, 편집 가능한 일반 결과 그리드, pgpass·No auth·SSH·다중 스키마·드라이버 자동 내려받기, URL의 임의 옵션은 남아 있다. 공급자 51종의 다른 계약으로 범위를 늘리지 않는다.

소스 검증: `node --test --test-reporter=dot test/postgresql-object-data.test.js test/postgresql-dialog-adapter.test.js test/postgresql-jdbc.test.js test/postgresql-grid.test.js test/data-source-dialog-session.test.js test/database-explorer-context.test.js test/provider-toolbar-availability.test.js`, Data Sources/PostgreSQL 대상 `test/desktop-workbench.test.js`, `node scripts/build.js`가 통과했다.

실서버 검증: [PostgreSQL Windows ZIP 안내](https://www.postgresql.org/download/windows/)가 연결한 [EDB 바이너리 페이지](https://www.enterprisedb.com/download-postgresql-binaries)의 17.12-2 Windows x64 ZIP(386,262,342바이트)을 별도 임시 폴더에 내려받고, [게시 SHA-256](https://get.enterprisedb.com/postgresql/postgresql-17.12-2-windows-x64-binaries.zip.sha256) `520c8c6f19abb3b31fa83ec5e486e2f769eedd7593d94e60a7cda8a5bfb4df91`과 대조했다. [pgJDBC 공식 다운로드](https://jdbc.postgresql.org/download/)의 42.7.15 JAR은 Maven Central의 같은 릴리스 바이트와 SHA-256 `9776fca62dfc84f312d5c1aff9791f6f3cf56d518a8eca4a3a8dca7a95ef8881`로 일치했다. `test/postgresql-explorer-live.test.js`는 소유 임시 서버의 초기화·기동 후 중앙 Test(비저장)→Apply(프로필 저장)→탐색기 연결→콘솔 `SELECT 1`→`pilot.events` 선택→`SELECT * FROM "pilot"."events" LIMIT 500`→결과 두 행을 확인했다. 종료 시 서버 프로세스를 중지하고 시험의 데이터 폴더를 삭제했다. `test/postgresql-grid.test.js`의 실서버 경로도 별도 쓰기 승인, 단일 셀 커밋, 오래된 행·열 차단, 충돌 잠금 및 오류 롤백을 통과했다.

`test/postgresql-jdbc-host.js`의 설치본 명령 경로 검사와 원본·Rocketbrain 설치본의 동일 조건 화면·입력 검수는 수행하지 않았다. Windows 잠금 해제 알림 전에는 GUI 입력을 하지 않았다.
