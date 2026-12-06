# 관리형 SQL 콘솔 실서버 검증

2026-12-06. 소스 테스트 `test/managed-console-live.test.js`를 MariaDB와 MySQL에 각각 실행했다. 테스트가 소유한 임시 서버와 데이터 소스를 만들고, 두 엔진 모두 콘솔을 오른쪽 편집기 그룹에 미리보기로 연 뒤 저장된 SQL 파일에서 `SELECT`를 실행했다. Workbench 서비스를 다시 만든 다음 같은 파일과 데이터 소스 연결로 콘솔을 다시 열어 쿼리 결과와 세션 연결을 확인했다.

| 서버 | 결과 | 범위 |
| --- | --- | --- |
| MariaDB | 1/1 통과 | 관리형 콘솔 열기·쿼리·재시작 후 다시 열기 |
| MySQL | 1/1 통과 | 관리형 콘솔 열기·쿼리·재시작 후 다시 열기 |

재현 명령은 `ROCKETBRAIN_MANAGED_CONSOLE_LIVE=1`을 설정하고 `node --test --test-name-pattern=mariadb test/managed-console-live.test.js` 및 `node --test --test-name-pattern=mysql test/managed-console-live.test.js`를 각각 실행하는 것이다. 서버 데이터·접속 정보는 테스트 자체의 임시 자원이며 완료 후 서버를 정지하고 임시 폴더를 지운다.

이 결과는 SQL 콘솔 서비스와 실제 두 DBMS의 통합 시험이다. Project 트리의 원본/설치본 클릭, Spring 프로젝트의 Java 탐색, Enterprise Clone 화면과 Ctrl+클릭은 검증하지 않았다. 화면의 위치·팝업·키 입력에 대한 원본 대비 수락도 0건이다.
