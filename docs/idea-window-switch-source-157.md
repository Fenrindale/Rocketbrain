# IntelliJ 프로젝트 창 전환: 소스 경로

2026-12-06. [IntelliJ IDEA 2026.3 공식 문서](https://www.jetbrains.com/help/idea/2026.3/open-close-and-move-projects.html#switch-between-projects)는 여러 프로젝트 창이 열렸을 때 **Window | Next Project Window** (`Ctrl+Alt+]`), **Window | Previous Project Window** (`Ctrl+Alt+[`), Window 메뉴에서 프로젝트 직접 선택을 설명한다.

Rocketbrain Java 모드의 Window 메뉴와 Windows 키에 다음·이전 명령을 연결했다. Code OSS 네이티브 창 목록에서 작업공간이 있는 주 창을 찾고, 창마다 실행 중인 Rocketbrain이 응답한 현재 모드가 Java인 경우에만 전환 대상으로 삼는다. Java 창은 목록 순서대로 순환한다. Home처럼 현재 창이 프로젝트 창이 아니면 방향에 따라 첫 번째 또는 마지막 열린 Java 프로젝트를 선택한다. 선택 목록에서도 같은 모드 확인을 적용하고, 포커스를 옮기기 직전에 대상 창의 존재와 모드를 다시 확인한다. 취소하거나 현재 창을 선택하면 포커스를 바꾸지 않는다. DataGrip 모드에서는 이 Java 명령을 실행하지 않는다.

다른 창의 모드 확인에는 `rocketbrain.project-window-mode.v1` 채널에 매번 새 요청을 보내는 방식을 사용한다. 응답이 없거나 오래된 요청의 응답만 있는 창은 목록에서 제외한다. 다른 출처·세션의 창에서 이 채널이 통하지 않으면 그 창에도 전환하지 않는다. 현재 Window 메뉴의 **Switch Project Window…**는 프로젝트 선택 목록을 연다. 공식 문서에 나온 프로젝트별 Window 메뉴 직접 항목은 아직 구현되지 않았다. 창 순환 순서와 메뉴의 정확한 배치·표현은 원본 IntelliJ 및 Rocketbrain 설치본에서 같은 입력으로 대조하지 않았다. `test/desktop-workbench.test.js`의 소스 시험은 메뉴·키 등록, Java/DataGrip 혼합 창, 무응답·오래된 응답, 양방향 순환, 창 선택·취소, 선택 후 모드 변경을 확인한다. P0-SCREEN-044의 원본·설치본 쌍 수락 수는 그대로 **0건**이다.
