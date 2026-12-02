# 별도 DB 공급자 설정 경로 (2026-12-02)

DataGrip 2026.3의 [PostgreSQL 연결 안내](https://www.jetbrains.com/help/datagrip/2026.3/postgresql.html)와 [SQLite 연결 안내](https://www.jetbrains.com/help/datagrip/2026.3/sqlite.html)는 `File > New > Data Source`, `Data Sources and Drivers`, `Test Connection`, `OK`, `Database Explorer`를 한 흐름으로 설명한다.

Rocketbrain의 중앙 `Data Sources and Drivers` 창은 현재 MySQL·MariaDB 프로필만 `Test Connection`·`Apply`·`OK`·`Cancel`과 연결한다. 공급자 목록에 이미 있던 PostgreSQL, SQLite, DuckDB, MongoDB는 기존 독립 백엔드로 가는 `Open … setup` 버튼을 보이도록 연결했다. PostgreSQL 선택은 기존 JDBC 흐름에서 PostgreSQL 종류를 바로 고른다. SQLite는 로컬 파일 선택을 연다. 중앙 창에 저장하지 않은 변경이 있으면 별도 흐름 전환을 막아 초안이 조용히 사라지지 않게 했다.

이는 **진입점 연결**이다. 네 공급자의 중앙 창 편집·시험·적용·취소, 드라이버 자동 준비, 저장된 소스의 동일한 탐색기 배치와 재시작 복원은 아직 DataGrip과 같은 계약으로 구현되지 않았다. 별도 설정 버튼과 안내 문구도 이 차이를 표시한다. `node --test test/data-source-dialog-session.test.js test/desktop-workbench.test.js`에서 관련 소스 동작을 확인했다. 원본과 Rocketbrain 설치본의 직접 입력 비교는 Windows 화면 잠금 때문에 이 회차에 수행하지 못했다.
