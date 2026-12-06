# Data Sources Apply/OK 후 연결 경로 — 소스 범위

기준: 0.150 소스. PostgreSQL·Microsoft SQL Server·Oracle·ClickHouse 중앙 Data Sources 대화창에서 저장한 데이터 소스는 `Apply` 또는 `OK` 직후 같은 공급자의 카탈로그 연결을 시도한다. 연결이 성공하면 공급자 탐색기의 객체 목록을 갱신한다. 이 경로가 실제 원본 DataGrip 화면과 일치하는지는 설치본 대조 전까지 확정하지 않는다.

| 단계 | 구현 범위 |
| --- | --- |
| Test Connection | 기존처럼 저장하지 않고 임시 연결을 검사한다. 저장 후 자동 연결을 이 단계에서 실행하지 않는다. |
| Apply/OK | 새로 만들거나 수정한 **마지막 저장 소스**의 ID와 revision을 확인하고 자동 연결한다. 공급자 어댑터의 카탈로그 조회가 첫 객체 탐색에 해당한다. 여러 소스를 한 번에 저장하면 모두 저장하지만 마지막 저장 소스만 자동 연결한다. |
| PostgreSQL | 승인된 JDBC 프로필을 새 revision으로 확인하고, 대화창에서 입력한 일회성 비밀번호 또는 기존 저장 정책의 비밀번호로 카탈로그를 연다. |
| SQL Server·Oracle·ClickHouse | 대화창에서 입력한 비밀번호를 저장 직후 해당 공급자의 `openSaved`로 전달한다. ClickHouse `No auth`는 빈 비밀번호로 연결한다. 비밀번호는 반환 상태·프로필에 넣지 않는다. |
| 연결 오류 | 저장 성공과 연결 실패를 분리해 표시한다. 대화창을 열어 두고 `Apply`나 `OK`로 연결만 재시도한다. 저장을 반복하지 않으며, 프로필 revision이 바뀌면 재연결을 거부한다. |
| Cancel | 적용하지 않은 초안은 버리고 대화창을 닫는다. 이미 적용된 데이터 소스는 유지한다. |

MySQL·MariaDB와 다른 공급자의 기존 Apply 동작은 이 변경의 대상이 아니다. 이 변경은 네 공급자의 인증·SSH/SSL·Schemas·Advanced 항목을 확장하지 않는다. 특히 SQL Server·Oracle의 실제 서버 연결, ClickHouse 실제 서버, 원본 DataGrip 및 Rocketbrain 설치본 입력은 이번 소스 시험에 포함되지 않았다. PostgreSQL에 대해서도 이 변경의 자동 연결 경로는 실제 서버로 재검증하지 않았다.

헤드리스 검증은 저장 전 Test/Cancel의 비영속성, 네 공급자의 저장 후 연결, 연결 실패 시 같은 소스 재시도, 저장 revision 변경 거부, PostgreSQL 중앙 명령 연결, 응답에 비밀번호가 없는지 확인한다. 관련 기존 대화창·공급자 시험과 빌드도 실행한다.
