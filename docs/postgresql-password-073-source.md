# PostgreSQL 저장 비밀번호: 소스 후보

2026-12-04. 기존 PostgreSQL 중앙 Data Sources and Drivers 창의 `Save` 선택에 `Never`와 `Forever`를 연결했다. `Forever`로 Apply/OK 하면 PostgreSQL 비밀번호를 VS Code SecretStorage에 저장하고, 작업 공간 상태에는 임의 범위 ID와 프로필 ID만 기록한다. 비밀번호 자체는 JDBC 프로필 JSON에 넣지 않는다. Test Connection은 초안을 저장하지 않고, 연결을 다시 열 때 저장된 비밀번호를 재사용한다. `Never`로 바꿔 적용하거나 프로필을 삭제하면 저장 비밀번호를 지운다. 취소는 기존 프로필과 비밀번호를 유지한다.

저장 비밀번호가 실제 OS 비밀 저장소에서 사라졌다면 다음 조회에서 오래된 표시를 지우고 다시 입력받는다. 이전 버전에서 만든 PostgreSQL 프로필에는 저장 비밀번호 표시가 없으므로 `Never`로 열린다. `For session`과 `Until restart`는 아직 제공하지 않는다. 다른 DB 공급자의 비밀번호 정책은 이 변경 범위가 아니다.

`test/postgresql-password-store.test.js`와 `test/postgresql-password-adapter.test.js`에서 저장·재시작·Test/Apply·취소·재연결·Never·삭제·실패 롤백을 확인했다. PostgreSQL 다이얼로그·Workbench 포함 당시 집중 시험 211건과 `node scripts/build.js`가 통과했다. 후속 [PostgreSQL 17.12 실서버 검증](postgresql-password-074-live.md)은 Test→Forever 저장→실제 재연결→Never 삭제 **1/1**을 확인했다. Rocketbrain 설치본과 원본 DataGrip의 같은 입력 비교는 아직 수행하지 않았다. 화면 수락 **0/315**, DB 공급자 연결 수락 **0/357**은 그대로다.
