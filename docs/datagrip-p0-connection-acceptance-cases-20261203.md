# DataGrip 우선 연결 분기 검수표 (2026-12-03)

[공급자 연결 계약](datagrip-provider-connection-contracts-20261203.json)의 우선 7종을 **19개 Connection type 분기**로 나눴다. 각 분기에 공식 문서가 적은 선택 이름, General 입력 이름, 인증 선택지, URL 처리 방식을 연결했다. 분기마다 메뉴·필드, 인증·조건부 필드, 필드 편집 뒤 URL, Test·Apply·OK·Cancel·Escape, 오류·성공·재시작의 5개 확인 항목을 둔다. 이는 검수 대상 95칸이며 제품 전체 기능 수나 완료율의 분모가 아니다. 기존 공급자 51종 × 7개 수용 관문 357칸은 그대로 유지하고, 원본과 Rocketbrain 설치본의 같은 조건 완료는 **0/357**이다.

| 공급자 | 공식 문서의 연결 유형 | 원본 설치본에서 직접 본 범위 |
| --- | --- | --- |
| [MariaDB](https://www.jetbrains.com/help/datagrip/2026.3/mariadb.html) | Default, Unix Socket, URL only | 기본 General 화면 한 장. MariaDB 드라이버 미다운로드, localhost:3306, 빈 User·Database, User & Password, Save Forever, `jdbc:mariadb://localhost:3306`, 하단 버튼 표시. 유형 선택·편집·버튼 결과는 미관찰. |
| [Microsoft SQL Server](https://www.jetbrains.com/help/datagrip/2026.3/microsoft-sql-server.html) | Default, URL only | 연결창 미관찰. Microsoft/JTDS 드라이버·인증의 실제 조건도 미관찰. |
| [Microsoft SQL Server LocalDB](https://www.jetbrains.com/help/datagrip/2026.3/connecting-to-sql-server-express-localdb.html) | Default, URL only | 연결창 미관찰. Instance 목록·Windows credentials의 실제 결과도 미관찰. |
| [MySQL](https://www.jetbrains.com/help/datagrip/2026.3/mysql.html) | Default, Unix Socket, URL only | 기본 General 화면 한 장. MySQL 드라이버, localhost:3306, 빈 User·Database, User & Password, Save Forever, `jdbc:mysql://localhost:3306`, 하단 버튼 표시. 유형 선택·편집·버튼 결과는 미관찰. |
| [Oracle](https://www.jetbrains.com/help/datagrip/2026.3/oracle.html) | SID, Service name, TNS, Long, URL only | 연결창 미관찰. TNS 파일·OCI 라이브러리·권한 분기 결과도 미관찰. |
| [PostgreSQL](https://www.jetbrains.com/help/datagrip/2026.3/postgresql.html) | Default, URL only | 기본 General 화면 한 장과 제목 표시줄 닫기 뒤 빈 Home. localhost:5432, Database postgres, User & Password, `jdbc:postgresql://localhost:5432/postgres`를 봤다. 유형·인증 목록 내부, Test·Apply·Cancel 결과는 미관찰. |
| [SQLite](https://www.jetbrains.com/help/datagrip/2026.3/sqlite.html) | Default, URL only | 연결창 미관찰. 공식 전용 문서에 인증 목록이 열거되지 않아 실제 표시 여부도 미확정. |

각 공식 페이지의 캐시된 HTML SHA-256을 [공식 주제 원장](datagrip-official-topic-census-20261202.json)과 대조해 계약에 기록했다. `node scripts/check-requirements-coverage-census.mjs --official-cache <dg-pages 경로>`는 7개 HTML의 해시와 19개 분기의 요구 필드·인증·검수 상태를 확인한다. 원본 초기 화면의 출처는 [MySQL·MariaDB CLI 기록](datagrip-mysql-mariadb-default-dialog-cli-observation-20261203.md)과 [PostgreSQL CLI 기록](datagrip-postgresql-data-source-dialog-observation-20261203.md)이다. 초기 화면만 본 경우 유형 선택 성공이나 Test·Apply·Cancel 성공으로 계산하지 않는다.

다음 직접 관찰은 각 공급자의 연결 유형을 선택한 **뒤** 표시되는 필드·인증·URL을 기록하는 것이다. 서버·파일·드라이버·운영체제 조건이 필요한 분기는 실제 적용 가능성을 먼저 판정한다. 원본의 입력·취소·오류·저장 결과가 확보되면 같은 버전의 Rocketbrain 설치본에 동일 조건을 재현한다. 문서가 열거하지 않은 컨트롤은 부재라고 단정하지 않는다.

SQLite의 기존 로컬 파일 Default 경로에 대한 격리된 다음 버전 구현 후보와 코드 검증은 [별도 기록](datagrip-sqlite-central-candidate-044.md)에 둔다. 원본 설치본과 같은 조건 비교가 없어 0/357 판정은 바꾸지 않는다.
