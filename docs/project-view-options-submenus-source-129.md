# Project Options 하위 메뉴 연결

2026-12-06. [IntelliJ IDEA 2026.3 Project 도구창](https://www.jetbrains.com/help/idea/2026.3/project-tool-window.html)의 헤더 Options 구조와 [기존 View Options 갭](view-options-flow-gap-128.md)을 기준으로 한 소스 후보이다. 이번 작업에서 원본 IDEA나 Rocketbrain 설치본에 화면 입력을 보내지 않았다.

- Project 헤더 Options에서 `Behavior`, `Appearance`, `Sort By`를 같은 메뉴의 하위 메뉴로 연다. 별도 VS Code Quick Pick으로 전환하지 않는다. `Right`/`Left`로 하위 메뉴 진입·복귀, `Up`/`Down`·`Home`/`End`로 항목 이동, 첫 `Escape`로 상위 행 복귀, 다음 `Escape`로 헤더 버튼 복귀를 연결했다. 기존 `View Mode`, `Group Tabs`, `Move to` 경로는 유지한다.
- 하위 항목은 현재 Project 보기와 저장된 옵션을 확장 프로세스에서 읽는다. 첫 메뉴 열기에서도 확장 명령 활성화 이벤트를 사용하고, 확장이 응답하지 않으면 편집 가능한 값처럼 표시하지 않는다. `Behavior`에는 Preview Tab, 파일 한 번 클릭 열기, 열린 파일 선택을 표시한다. `Appearance`에는 현재 트리에 실제로 연결된 항목만 보인다. `Sort By`에는 네 정렬 방식과 `Folders Always on Top`을 둔다. Preview Tab이 켜져 한 번 클릭 열기를 끌 수 없는 경우 해당 항목은 비활성화한다.
- 체크 또는 정렬 선택은 현재 보기·이전 체크 상태를 확인한 뒤 Project 트리의 기존 저장 경로에 적용한다. 오래된 메뉴 입력과 저장 실패는 변경으로 표시하지 않으며, 저장 실패 시 트리 상태를 되돌린다. 성공 시 같은 하위 메뉴의 체크를 새 상태로 갱신한다. 명령 팔레트의 기존 Project View Options Quick Pick 명령은 그대로 유지된다.

당시 공식 문서의 `Open Directories with Single Click`, `Members`, `Visibility Icons`, `Scratches and Consoles`, `Library Contents`, `Flatten Modules`, `Abbreviate Qualified Names`, `File Nesting`, `Customize Tree Views`는 Project 트리의 동일 결과 경로가 없어 하위 메뉴에 추가하지 않았다. 이후 `Members`, `Library Contents`, `Abbreviate Qualified Names`의 트리 결과를 연결했다. 항목별 현재 상태는 [Appearance 깊이 조사](project-view-appearance-depth-source-130.md)를 참조한다. 원본과 설치본의 실제 위치·열림·취소·결과·재열기 대조는 아직 0건이다.

검증: Project 확장 시험 17/17, 전체 Workbench 시험 328/328, 최종 하위 메뉴·확장 미가용성 집중 시험 2/2, 확장 빌드와 공개 감사가 통과했다. 전체 Workbench 실행 뒤 추가된 미가용성 표시 처리는 집중 시험으로 별도 확인했다. 설치본 GUI 클릭은 Windows 잠금 해제 완료 통지 전이라 수행하지 않았다.

후속 화면 경계 수정: Project 옵션 하위 메뉴는 실제 항목 높이를 측정해 화면 아래 공간이 부족하면 위로 열고, 작은 창에서는 높이를 제한해 내부 스크롤을 사용한다. 비동기 옵션 응답과 창 크기 변경 후에도 위치를 다시 계산한다. 하단 행·작은 뷰포트 DOM 회귀 시험, 전체 Workbench 시험 331/331, 확장 빌드로 확인했으며 설치본 화면 검증은 아직 수행하지 않았다.
