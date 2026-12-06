# IntelliJ 프로젝트 창 전환: 소스 경로

2026-12-06. [IntelliJ IDEA 2026.3 공식 문서](https://www.jetbrains.com/help/idea/2026.3/open-close-and-move-projects.html#switch-between-projects)는 여러 프로젝트 창이 열렸을 때 **Window | Next Project Window** (`Ctrl+Alt+]`), **Window | Previous Project Window** (`Ctrl+Alt+[`), Window 메뉴에서 프로젝트 직접 선택을 설명한다.

Rocketbrain Java 모드의 Window 메뉴와 Windows 키에 다음·이전 명령을 연결했다. Code OSS 네이티브 창 목록에서 실제 작업공간이 있는 주 창만 고르고, 목록 순서대로 순환하며 해당 창에 포커스를 옮긴다. Home처럼 현재 창이 프로젝트 창이 아니면 방향에 따라 첫 번째 또는 마지막 열린 프로젝트를 선택한다. 창 선택 명령은 같은 목록을 보여 주고 취소하거나 현재 창을 선택하면 포커스를 바꾸지 않는다. DataGrip 모드에서는 이 Java 명령을 실행하지 않는다.

현재 Window 메뉴의 **Switch Project Window…**는 프로젝트 선택 목록을 연다. 공식 문서에 나온 프로젝트별 Window 메뉴 직접 항목은 아직 구현되지 않았다. 창 순환 순서와 메뉴의 정확한 배치·표현은 원본 IntelliJ 및 Rocketbrain 설치본에서 같은 입력으로 대조하지 않았다. `test/desktop-workbench.test.js`의 소스 시험은 메뉴·키 등록, 프로젝트 창 필터, 양방향 순환, 창 선택·취소·모드 가드를 확인한다. P0-SCREEN-044의 원본·설치본 쌍 수락 수는 그대로 **0건**이다.
