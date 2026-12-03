# PostgreSQL 탐색기 중앙 데이터 탭 (0.46 통합 소스 후보)

[DataGrip 공식 데이터 보기 안내](https://www.jetbrains.com/help/datagrip/tables-view-data.html)와 [Data Editor 안내](https://www.jetbrains.com/help/datagrip/data-editor-and-viewer.html)는 Database Explorer의 테이블·뷰를 두 번 클릭하거나 F4를 눌러 중앙 데이터 편집기 탭에서 여는 흐름을 설명한다. 이 문서의 UI 계약은 공개 문서에 근거하며, 이번 작업에서 원본 실행 파일의 코드·자산에 접근하지 않았다.

Rocketbrain의 PostgreSQL 탐색기에서 현재 연결된 테이블·뷰·구체화 뷰를 선택하고 두 번 클릭하거나 F4를 누르면 읽기 전용 중앙 데이터 탭을 연다. 단일 클릭은 선택만 한다. 기존 `SELECT * FROM "schema"."object" LIMIT 500`과 프로필·카탈로그 검사를 유지한다. 탭은 결과 그리드의 보기·복사·내보내기·새로고침을 재사용하고, 쓰기 버튼은 표시하지 않는다. 같은 연결·객체를 다시 열면 같은 탭으로 돌아가며, 탭을 닫으면 기록을 정리한다. 연결을 해제하고 같은 프로필에 다시 연결하면 이전 탭의 새로고침은 거부된다. JDBC 콘솔의 SQL 결과는 기존 Database Output에 남는다.

소스 시험에서 탐색기 선택·두 번 클릭·F4 명령 분기, 중앙 탭 생성·재사용·닫기, 오류 표시·Retry, 브라우저 그리드의 읽기 전용 버튼·새로고침·Ctrl+F5, 기존 결과 패널과 PostgreSQL 계약 회귀를 확인했다. `node scripts/build.js`도 통과했다. 0.46의 [소유 PostgreSQL 실서버 시험](postgresql-explorer-result-source-046.md)은 쿼리와 카탈로그 경로의 별도 근거다. 이번 변경의 중앙 탭은 실서버가 연결된 설치본에서 다시 누르지 않았고, 원본과 설치본의 같은 조건 화면 대조도 진행하지 않았다. 사용자 잠금 해제 알림 전에는 원본과 설치본에 GUI 입력을 하지 않는다. 설치본 화면 관문과 전체 완료 수는 올리지 않는다.
