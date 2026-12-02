# Data Sources and Drivers 백엔드 범위 (2026-12-02)

DataGrip 2026.3의 [Data Sources and Drivers 창](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html)과 [데이터 소스 관리](https://www.jetbrains.com/help/datagrip/2026.3/managing-data-sources.html)를 기준으로 중앙 창의 **상태 모델**을 추가했다. 이 변경은 화면 자체의 구현이나 원본·Rocketbrain 설치본의 클릭 검증이 아니다. [원본 수용 기준](datagrip-datasource-dialog-contract-20261202.md)

모델은 왼쪽 Data Sources/Drivers, 선택한 소스의 General·Options·SSH/SSL·Schemas·Advanced 탭, 변경 초안과 Test·Apply·OK·Cancel을 구분한다. MySQL·MariaDB 프로필에서 새로 만들기·복제·수정·삭제 대기와 연결 검사를 기존 프로필 관리자로 전달한다. Cancel은 저장 전 초안을 폐기한다. 여러 변경을 적용하다 중간에 실패하면 이미 반영된 변경 수와 시도 수를 표시한다. 자격 증명은 화면 상태 응답에 포함하지 않는다. [세션 모델](../src/db/data-source-dialog-session.js) · [명령 연결](../src/db/connection-profiles-vscode.js)

공식 공급자 51종을 표시하는 [목록](../src/db/data-source-provider-catalog.js)은 원본의 Complete 29종·Basic 22종과 Rocketbrain의 **실제 어댑터 상태**를 별개로 기록한다. 중앙 창 어댑터는 현재 MySQL·MariaDB만 지원한다. PostgreSQL·SQLite·DuckDB·MongoDB는 기존의 분리된 화면 경로가 있고, 다른 공급자는 이 창에서 연결 가능한 것으로 표시하지 않는다. 범용 JDBC 읽기 경로도 공급자별 전체 기능 지원으로 세지 않는다.

세션 모델 집중 테스트 10건, 관련 DB 테스트 33건과 전체 오프라인 회귀 2,876건의 실패 0건을 확인했다. 중앙 대화창 UI와 51종 공급자의 연결·탐색·질의·그리드 동등성은 미구현 또는 미검증이다. `For session`과 `Until restart` 암호 수명도 현재 모델이 지원하지 않아 해당 선택은 명시적으로 거부한다.

이후 [일회용 실서버 시험](../test/data-source-dialog-live.integration.test.js)을 MySQL과 MariaDB 각각 한 번씩 실행해 Test Connection, 비밀번호 저장을 포함한 Apply, 저장된 연결로 다시 Test, Apply 이후 초안 Cancel을 확인했다. 두 서버의 하위 시험과 상위 시험 **3/3 통과**. 첫 실행의 실패는 Apply 뒤 Cancel의 의미를 시험 코드가 잘못 기대한 것이어서 기대값을 고친 뒤 같은 서버별 흐름을 다시 통과시켰다. 이 검사는 화면 버튼 위치·팝업과 다른 공급자 동등성을 확인하지 않는다.
