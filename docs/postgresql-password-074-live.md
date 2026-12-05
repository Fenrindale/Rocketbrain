# PostgreSQL 저장 비밀번호 실서버 점검

2026-12-04. [`postgresql-password-live.test.js`](../test/postgresql-password-live.test.js)를 소유 일회용 PostgreSQL 17.12 서버와 pgJDBC 42.7.15에서 실행해 **1/1 통과**했다. PostgreSQL Windows 바이너리 ZIP과 드라이버 JAR의 SHA-256은 [기존 검증 기록](postgresql-explorer-result-source-046.md)의 게시 값과 다시 일치했다. 시험은 새 데이터 폴더·임의 포트·전용 계정을 사용하고 서버 종료 뒤 소유 폴더가 사라졌는지 확인했다.

중앙 PostgreSQL 초안의 Test Connection은 프로필과 비밀번호를 저장하지 않았다. `Forever` Apply는 비밀번호를 SecretStorage에 저장하고 프로필 작업 공간 상태에는 평문을 남기지 않았다. 확장 어댑터를 다시 만든 뒤 저장 비밀번호로 실제 서버의 Test와 재연결에 성공했고, `Never` Apply는 저장 비밀번호를 제거했다. 실제 서버 시험은 이 경로에 한정된다. 원본 DataGrip과 Rocketbrain 설치본의 같은 입력·팝업·재시작 화면 대조는 포함되지 않아 현재 화면 **0/322**, 공급자 연결 **0/357** 수락은 그대로다.
