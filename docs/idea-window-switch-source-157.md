# IntelliJ 프로젝트 창 전환: 소스 경로

2026-12-06. [IntelliJ IDEA 2026.3 공식 문서](https://www.jetbrains.com/help/idea/2026.3/open-close-and-move-projects.html#switch-between-projects)는 여러 프로젝트 창이 열렸을 때 **Window | Next Project Window** (`Ctrl+Alt+]`), **Window | Previous Project Window** (`Ctrl+Alt+[`), Window 메뉴에서 프로젝트 직접 선택을 설명한다.

Rocketbrain Java 모드의 Window 메뉴와 Windows 키에 다음·이전 명령을 연결했다. Code OSS 네이티브 창 목록에서 작업공간이 있는 주 창을 찾고, 창마다 실행 중인 Rocketbrain이 응답한 현재 모드가 Java인 경우에만 전환 대상으로 삼는다. Java 창은 목록 순서대로 순환한다. Home처럼 현재 창이 프로젝트 창이 아니면 방향에 따라 첫 번째 또는 마지막 열린 Java 프로젝트를 선택한다. 선택 목록에서도 같은 모드 확인을 적용하고, 포커스를 옮기기 직전에 대상 창의 존재와 모드를 다시 확인한다. 취소하거나 현재 창을 선택하면 포커스를 바꾸지 않는다. DataGrip 모드에서는 이 Java 명령을 실행하지 않는다.

다른 창의 모드 확인에는 `rocketbrain.project-window-mode.v1` 채널에 매번 새 요청을 보내는 방식을 사용한다. 응답이 없거나 오래된 요청의 응답만 있는 창은 목록에서 제외한다. 다른 출처·세션의 창에서 이 채널이 통하지 않으면 그 창에도 전환하지 않는다. Window 메뉴에는 확인된 Java 프로젝트 창 이름을 직접 표시하고 현재 창에 체크 표시를 둔다. 메뉴를 열 때, 창 열림·포커스·모드·작업공간 변경 시 목록을 다시 확인한다. 항목을 누를 때 대상 창의 존재와 모드를 재확인한다. 기존 **Switch Project Window…** 임시 행은 메뉴에서 제거했으며 내부 선택 명령은 유지했다.

확인이 비동기식이므로 처음 여는 메뉴는 확인된 항목이 채워질 때까지 잠시 비어 있을 수 있다. 이후에는 마지막으로 확인한 항목을 보여 주면서 목록을 갱신하고, 현재 창이 DataGrip 모드로 바뀌면 즉시 비운다. 창이 비정상 종료되어 변경 신호가 오지 않아도 다음 메뉴 조회 시 재확인하며, 오래된 항목을 눌러도 포커스를 옮기기 전에 재검증한다. 창 순환 순서와 메뉴의 정확한 배치·표현은 원본 IntelliJ 및 Rocketbrain 설치본에서 같은 입력으로 대조하지 않았다. `test/desktop-workbench.test.js`의 소스 시험은 메뉴·키 등록, Java/DataGrip 혼합 창, 무응답·오래된 응답, 양방향 순환, 직접 항목 표시·클릭, 열림·닫힘·모드 변경 후 갱신을 확인한다. P0-SCREEN-044의 원본·설치본 쌍 수락 수는 그대로 **0건**이다.
