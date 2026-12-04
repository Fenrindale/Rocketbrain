# Database Output의 활성 SQL 에디터 전환

DataGrip 2026.3의 [Database Output 설명](https://www.jetbrains.com/help/datagrip/2026.3/database-output-tool-window.html)은 기본 위치를 하단 도구창으로 두고 Output, Result, Query Plan과 세션 클라이언트 선택을 구분한다. 활성 에디터를 바꾸면 그 콘솔의 출력을 보여 주며, 결과가 없는 콘솔에서는 Output을 표시하고 쿼리 결과가 생기면 Result를 선택한다. [Output and Results 설정](https://www.jetbrains.com/help/datagrip/2026.3/output-and-results.html)은 결과 위치, 자동 열림, 포커스 및 선택한 파일 유지 조건을 별도로 정의한다.

이번 소스 변경은 실제 SQL 에디터 전환 이벤트가 들어올 때 마지막 실행이 결과 집합을 가진 콘솔은 Result, 빈 콘솔이나 마지막 실행이 결과 집합을 만들지 않은 콘솔은 Output으로 전환한다. 결과 집합이 없는 문장의 완료도 현재 콘솔일 때 Output을 보여 준다. 수동으로 선택한 다른 클라이언트와 일반 결과 이력 탭은 이 자동 전환에서 제외했다.

`test/database-output-follow-editor-ui.test.js`는 생성된 결과 웹뷰를 로컬 Chromium에서 열어 SELECT가 있는 콘솔 → 빈 콘솔 → SELECT 실행 → 이전 콘솔 → UPDATE 완료 → 다른 콘솔을 거쳐 UPDATE 콘솔로 복귀하는 흐름의 탭 상태를 검사한다. 기존 `test/database-output.test.js`와 `test/results.test.js`도 회귀 검증 대상이다. 이 검사는 소스 웹뷰 동작이며 원본 DataGrip과 Rocketbrain 설치본의 같은 입력 비교로 계산하지 않는다.

결과 위치를 Editor/Services/Database Output 중에서 바꾸는 설정, 출력 자동 열림 옵션, Window 모드 포커스 옵션 및 원본과 설치본의 직접 입력 대조는 별도 요구사항으로 남는다.
