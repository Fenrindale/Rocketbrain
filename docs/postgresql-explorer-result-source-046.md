# PostgreSQL 탐색기 데이터 결과 연결 (0.46 소스 후보)

승인한 PostgreSQL 프로필을 중앙 Data Sources and Drivers 창에서 Apply/OK로 저장하면 Database Explorer에 프로필이 나타난다. 기존 경로대로 프로필을 연결하고 펼친 뒤 테이블·뷰·구체화 뷰를 클릭하면 현재 카탈로그의 이름을 확인하고 `SELECT * FROM "schema"."object" LIMIT 500`을 읽기 전용 JDBC 작업으로 실행한다. 결과는 기존 하단 결과 패널에 표시한다. 탐색기 행의 Open Data 메뉴도 같은 경로를 쓰며, 별도 쓰기 승인을 받은 일반 테이블에는 제한된 단일 셀 편집 진입 버튼을 표시한다. 객체 이름은 PostgreSQL 식별자로 인용하고, 저장 프로필·스키마·데이터베이스·객체 스냅샷이 현재 연결과 다르면 실행을 거부한다.

기존 `rocketbrain-jdbc` 콘솔의 Ctrl+Enter와 최대 500행 결과 표시, 별도 승인에 묶인 PostgreSQL 셀 편집은 유지한다. 새 테이블 클릭 경로는 조회 전용이다. 원본 DataGrip의 데이터 탭 배치, 다중 데이터 소스 콘솔, 편집 가능한 일반 결과 그리드, pgpass·No auth·SSH·다중 스키마·드라이버 자동 내려받기, URL의 임의 옵션은 남아 있다. 공급자 51종의 다른 계약으로 범위를 늘리지 않는다.

소스 검증: `node --test --test-reporter=dot test/postgresql-object-data.test.js test/postgresql-dialog-adapter.test.js test/postgresql-jdbc.test.js test/postgresql-grid.test.js test/data-source-dialog-session.test.js`, `node scripts/build.js`. 소유 PostgreSQL 서버/JAR 환경변수와 로컬 설치 실행 파일을 찾지 못했으므로 이 변경의 실제 서버·설치본·원본 동일 조건 결과는 아직 없다. 실서버 옵션 시험 `test/postgresql-jdbc-host.js`에는 탐색기 선택→하단 결과 검사를 추가했지만 해당 fixture를 실행하지 못했다. Windows 잠금 해제 알림 전에는 GUI 입력을 하지 않았다.
