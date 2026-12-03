# Project 도구창 View Mode 구현 범위 (0.41 소스)

2026-12-03 격리 IntelliJ IDEA 2026.3 직접 관찰에서는 Project 헤더 `Options > View Mode`에 `Dock Pinned`, `Dock Unpinned`, `Undock`, `Float`, `Window`가 이 순서로 나타났고 `Dock Pinned`가 선택돼 있었다. 선택 후 배치·포커스·재시작 결과는 직접 관찰하지 않았다. 원시 화면과 UI 트리는 Git 제외 경로 `research/captures/idea-view-settings-20261203/evidence/27-project-view-mode-submenu/`에 있다. [관찰 기록](idea-view-settings-cli-followup-20261203.md)은 통합 브랜치에 포함돼 있다.

[IntelliJ IDEA 공식 View Mode 설명](https://www.jetbrains.com/help/idea/2026.3/viewing-modes.html)은 Project 도구창 헤더 Options와 `Window | Active Tool Window` 진입 경로, 다섯 모드의 의미, 레이아웃 저장을 정의한다. [공식 Project 도구창 설명](https://www.jetbrains.com/help/idea/2026.3/project-tool-window.html)은 헤더 메뉴에서 View Mode가 Move to 앞에 있음을 명시한다. 상단 톱니의 별도 `View Mode…` 행은 Project 도구창 명령과 같은 기능인지 아직 확인되지 않아 연결하지 않았다.

이번 소스에서는 Project 헤더 Options의 `View Mode` 하위 메뉴를 Move to 앞에 추가했다. `Dock Pinned`는 기존 도킹 동작이고 `Dock Unpinned`는 Project에서 편집기로 포커스가 이동할 때 도구창을 닫되 도구창 버튼을 유지한다. 선택 상태는 프로젝트 화면의 레이아웃 스냅샷과 프로필 저장소에 보관하며 재시작 뒤 읽는다. 기본 레이아웃 복원은 Dock Pinned로 돌아간다. `Undock`, `Float`, `Window`는 메뉴에서 위치와 이름을 볼 수 있지만 현재 Code OSS 도구창 호스트가 독립 창이나 편집기 위 오버레이를 제공하지 않아 비활성화했다. 선택 상태만 바꾸는 방식으로 완료를 표시하지 않는다.

`test/desktop-workbench.test.js`의 Project 메뉴 모의 테스트는 다섯 항목의 순서, 두 도킹 모드의 선택·포커스·재시작·기본 복원을 검사한다. 이 소스 검사는 원본 각 모드의 실제 클릭 결과 또는 Rocketbrain 설치본 검증을 대신하지 않는다. 설치본에서는 Project를 열고 헤더 Options 버튼을 직접 눌러 각 연결 동작을 확인해야 한다.
