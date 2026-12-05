# Desktop 0.127.0 소스 상태

2026-12-06. 내장 확장 0.278.0. [IntelliJ Project 도구창](https://www.jetbrains.com/help/idea/2026.3/project-tool-window.html)의 헤더 Options에 맞춰 Behavior·Appearance·Sort By를 같은 메뉴의 하위 메뉴로 연결했다. 현재 Project 보기의 옵션을 읽고 기존 트리 설정에 적용하며, 화살표·Escape 포커스와 하단/좁은 창에서 메뉴 방향·스크롤을 처리한다. 실제 결과 경로가 없는 공식 옵션은 완료 항목으로 표시하지 않는다. [소스 범위](project-view-options-submenus-source-129.md)

[DataGrip Database Explorer](https://www.jetbrains.com/help/datagrip/2026.3/database-explorer.html)의 기존 툴바 View Options 버튼에서 Filter·View in Groups·Show Elements·Node Details를 연다. MySQL/MariaDB 연결별로 지원되는 객체 종류 필터, 그룹/빈 그룹, All Namespaces, 주석과 로컬 갱신 시각을 실제 트리에 반영한다. Filter는 탐색기 클릭으로 확정하고 Escape로 취소한다. 다른 공급자와 문서의 나머지 옵션은 이번 구현 범위에 넣지 않았다. Java 모드 오른쪽에 동일 Database Explorer 버튼·창을 두고 같은 View Options 메뉴를 열도록 연결했다. 기존 기본 Java 배치는 오른쪽으로 옮기되 사용자 지정 배치는 보존한다. [DB 옵션 범위](datagrip-database-explorer-view-options-129.md) · [배치 이전](java-db-right-rail-default-migration-129.md)

[두 사용자 화면의 구조 감사](shell-screenshot-structure-gap-129.md)는 서로 다른 프로젝트·중앙 화면 상태를 구분했다. 스크린샷만으로 현재 0.127 설치본의 위치를 수락하지 않았다. 소스에서 확인한 Java 오른쪽 Database 진입점 누락을 이번 후보에서 연결했고, [View 옵션 요구사항](view-options-flow-gap-128.md)의 하위 메뉴·탐색기 버튼 경로를 부분 구현했다.

빌드와 Project·DB·Workbench 통합 회귀 **389/389**가 통과했다. 이는 모의 Workbench와 소스 시험이다. 원본·Rocketbrain 설치본의 동일 입력 수락은 P0 화면 **0/322**, 공급자 **0/357**, 선정 키맵 **0/400**, 별도 팝업 **0/14**, Data Editor 후보 **0/238**이다. 기존 216행 분류는 구현 182·부분 16·미구현 6·호스트 제공 12로 유지하며 제품 동등성 점수가 아니다. 이번 후보의 실제 MySQL/MariaDB 서버 입력 검사는 아직 없다.

Windows 잠금 해제 **완료 통지 후** [0.127 동일 입력 계획](ui-paired-next-input-plan-127.md)과 Craft Anything CLI 절차로 원본 IDEA·DataGrip, 등록 Rocketbrain 0.59.0과 격리 후보를 각각 비교한다. 그전에는 실제 화면 배치·팝업 위치·클릭 결과를 구현 완료로 세지 않는다.
