# DataGrip 결과 위치 설정 소스 범위

2026-12-05. [DataGrip 2026.3 Output and Results](https://www.jetbrains.com/help/datagrip/2026.3/output-and-results.html)의 **Show results in**은 Editor, Services tool window, Database Output tool window를 나열한다. [Query results 설명](https://www.jetbrains.com/help/datagrip/2026.3/viewing-query-results.html)에서 Editor는 쿼리 아래의 편집기 내부 결과를 뜻한다. Rocketbrain의 기존 결과 그리드는 하나의 `rocketbrain.results` 웹뷰에 있다.

Rocketbrain Settings > Database > Query Execution > Output and Results에서 Services와 Database Output을 선택할 수 있다. Apply는 결과 웹뷰를 선택한 네이티브 도구창 컨테이너로 이동하고 설정을 저장한다. Cancel은 위치를 바꾸지 않는다. 시작할 때 저장된 값을 다시 적용하며, 결과 뷰를 닫았다 열어도 선택한 위치에서 열린다. 기본값은 기존 Database Output 위치다. Services를 선택한 동안 Database Output 도구창 버튼은 빈 이전 컨테이너 대신 이동한 결과 뷰를 연다.

Editor 항목은 원본의 선택지임을 보여 주되 비활성화했다. 현재 웹뷰를 SQL 코드 편집기 내부, 쿼리 바로 아래에 넣는 렌더러가 없어 이를 Editor라고 선택하게 하면 다른 위치에 결과가 뜬다. Services 선택은 결과 탭과 실행 로그가 한 웹뷰에 있는 현재 구조를 함께 이동한다. 따라서 원본의 독립된 Database Output 로그와 완전히 같은 분리는 아직 아니다.

데스크톱 소스 시험에서 Settings 항목, Cancel/Apply, 두 방향 이동, 결과 뷰 재열기, 재시작 후 위치 복원, Editor의 비활성화를 확인했다. Windows 잠금 해제 알림 전이라 원본 DataGrip과 설치된 Rocketbrain GUI에는 새 입력을 넣지 않았으며, 화면 위치와 시각 동작의 실측 동등성은 검증하지 않았다.
