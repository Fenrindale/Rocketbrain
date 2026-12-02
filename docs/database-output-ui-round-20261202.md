# Database Output 화면 연결 (2026-12-02)

DataGrip 2026.3의 [Database Output 도구창](https://www.jetbrains.com/help/datagrip/2026.3/database-output-tool-window.html)과 [Output and Results 설정](https://www.jetbrains.com/help/datagrip/2026.3/output-and-results.html)을 대조했다. 원본의 하단 도구창은 Output, Result, Query Plan 탭과 오른쪽 session client 선택을 한 헤더에 둔다. 원본 설치본의 이 화면을 직접 누른 기록은 아직 없다.

Rocketbrain의 하단 결과 웹뷰 헤더를 Output → Result → Query Plan 순서로 배치했다. 기존 SQL 실행 로그와 결과 그리드를 유지하면서, 기존 EXPLAIN/EXPLAIN ANALYSE가 캡처한 계획을 Query Plan 탭에도 보낸다. 연산자 목록·서버 원문 전환·원문 복사를 제공한다. client 선택의 `Manage Sessions…`는 기존 세션 관리 명령을 호출한다. SQL 편집기를 전환하면 해당 편집기의 계획과 로그를 선택하며 계획은 최근 8개만 메모리에 둔다. 기존의 별도 계획 웹뷰도 아직 열린다.

`test/results.test.js`의 실제 브라우저 DOM에서 탭 전환, 계획의 HTML 유사 텍스트 처리, Raw·복사, 세션 관리 진입을 확인했다. `test/database-output.test.js`는 계획의 편집기 연결과 보관 상한을 검사한다. 이 검증은 모의 계획·결과를 사용한 소스/DOM 검사이며 MySQL·MariaDB의 이번 화면 입력이나 원본 제품과의 동등성 판정이 아니다.

[DataGrip의 Query results 문서](https://www.jetbrains.com/help/datagrip/viewing-query-results.html)와 [Query Execution 설정](https://www.jetbrains.com/help/datagrip/query-execution.html)에 따라 `Open results in new tab` 설정을 추가했다. 기본값을 끄면 같은 SQL 편집기·세션의 완료된 일반 SELECT 결과가 이전의 고정되지 않은 결과 탭을 교체한다. 고정 탭, 테이블 편집·초안, 스크립트에서 보관한 결과, 다른 편집기·세션의 결과는 유지한다. 설정을 켜면 매번 새 탭을 연다. 실행 로그는 결과 탭 교체와 별개로 남는다. `test/results.test.js`에서 교체·고정·세션 분리·설정 전환을 검사했다. 설정은 현재 `Ctrl+Alt+S`의 설정 검색으로 접근하며, 원본의 `Database | Query Execution` 계층 화면은 아직 없다.

남은 차이는 여러 계획의 개별 탭, 원본과 같은 계획 트리·그래프·도구막대, `Open in Editor Tab`, Services의 실제 session client 계층, 결과 위치를 Editor/Services/Database Output으로 바꾸는 설정과 그 재시작 보존이다. 원본과 현재 설치본에서 같은 SQL을 실행하고 이 화면의 입력·취소·오류·성공·재시작을 직접 비교해야 한다.
