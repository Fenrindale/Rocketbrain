# P0 도구창 View Mode·Main Toolbar 수용 계약 (0.71)

대상은 IntelliJ IDEA의 Project·Run 도구창, DataGrip의 Database Explorer, IntelliJ Main Toolbar다. 각 흐름의 **진입·활성·팝업·취소·오류·결과·재시작**을 같은 프로젝트와 설정에서 원본과 Rocketbrain 설치본에 입력해 비교한다. 아래 기준은 구현 완료 판정이 아니다. 원본 전체 흐름과 Rocketbrain 설치본 동등성은 현재 모두 0건이다([기존 7관문 원장](idea-view-settings-seven-gate-20261203.md)). Windows 잠금 해제 통보 전에는 화면 입력을 하지 않는다.

## 근거와 관찰 경계

| 흐름 | 공식 기준·원본 직접 관찰 | Rocketbrain 작업 트리의 정적 근거와 남은 범위 |
| --- | --- | --- |
| Project View Mode | [도구창 보기 방식](https://www.jetbrains.com/help/idea/2026.3/viewing-modes.html)·[Project 도구창](https://www.jetbrains.com/help/idea/2026.3/project-tool-window.html). 격리 IntelliJ의 Project 헤더 `…` → View Mode에서 Dock Pinned, Dock Unpinned, Undock, Float, Window와 Esc 종료를 확인했다([관찰 기록](idea-view-settings-cli-followup-20261203.md)); 선택 후 창·포커스 결과와 Window 메뉴 경로는 미관찰이다. | [Workbench 소스](../desktop/workbench/rocketbrainTitlebar.ts)의 `projectToolWindowViewModes`, `projectToolWindowViewModeStorageKey`, Project 전용 헤더 메뉴와 전환 처리. 설치본 입력·원본 결과 대조 없음. |
| Run View Mode | [도구창 보기 방식](https://www.jetbrains.com/help/idea/2026.3/viewing-modes.html)·[도구창](https://www.jetbrains.com/help/idea/2026.3/tool-windows.html). Run 헤더와 모드 전환의 원본 직접 관찰 없음. | [Workbench 소스](../desktop/workbench/rocketbrainTitlebar.ts)는 Run 헤더와 Window 메뉴의 다섯 모드, 확장 호스트 상태에 연결된 Undock/Float/Window, 열림·창 크기 복원과 실패 시 도킹 복귀를 연결한다. 웹뷰를 재부착하지 않고 세션·출력·Stop/Rerun을 같은 확장 상태에서 읽는다([소스 후보](run-view-mode-detached-074-source.md)). 원본·설치본 화면 대조 없음. |
| Database Explorer View Mode | [DataGrip Database Explorer](https://www.jetbrains.com/help/datagrip/database-explorer.html)·[도구창 보기 방식](https://www.jetbrains.com/help/idea/2026.3/viewing-modes.html). DataGrip Explorer의 헤더·다섯 모드·전환 결과는 원본 직접 관찰 없음. | [Workbench 소스](../desktop/workbench/rocketbrainTitlebar.ts)는 Explorer 헤더와 Window 메뉴의 다섯 모드, 실제 트리 재배치, 별도 창의 크기·열림 상태 저장, 재시작 복원·실패 롤백을 연결한다. 원본·설치본 화면 대조 없음. |
| Main Toolbar 편집 | [메뉴·도구모음 사용자 지정](https://www.jetbrains.com/help/idea/2026.3/customize-actions-menus-and-toolbars.html)·[설정 페이지](https://www.jetbrains.com/help/idea/2026.3/menus-and-toolbars-appearance-settings.html). 원본 상단 톱니 팝업의 `Customize Main Toolbar` 행만 직접 확인했다([관찰 기록](idea-settings-cli-observation-20261203.md)); 설정 페이지의 추가·저장 결과는 미관찰이다. | [Workbench 소스](../desktop/workbench/rocketbrainTitlebar.ts)의 상단 오른쪽 클릭과 Settings 진입, `toolbarActions`/`normalizeToolbarState`에 연결된다. Add Action의 명시적 IDE 카탈로그는 Java 27·DB 24·공통 9개이고 검색과 범주 표시가 있다. 추가·제거·이동·아이콘·복원은 기존 설정 저장 경로를 사용하며, 저장된 외부 액션은 제거한다. `desktop-workbench.test.js`에서 초안·적용·모드별 재시작·복원·버튼 명령을 headless 검사했다. 원본 전체 액션 트리·팝업 배치·설치본 결과 대조 없음. |

상단 톱니 `View Mode…`와 **도구창 헤더의 View Mode는 별도 경로**로 기록한다. 둘의 관계는 원본에서 아직 확정하지 못했다([후속 관찰 16행](idea-view-settings-cli-followup-20261203.md)). 공식 설명은 기대 동작의 출처이며, 팝업 위치·활성 조건·실패 표시·재시작 상태를 직접 본 증거로 대체하지 않는다.

## 동일 입력 7관문

| 관문 | Project | Run | Database Explorer | Main Toolbar |
| --- | --- | --- | --- | --- |
| 진입 | Java 프로젝트에서 Project 사이드 버튼 → 헤더 Options → View Mode; Window → Active Tool Window의 경로도 따로 기록 | Java 실행으로 Run 창을 연 뒤 사이드 버튼·헤더 Options·Window 메뉴 경로를 각각 기록 | Database 모드에서 Explorer 버튼·헤더 Options의 경로를 기록; 연결 전후를 구분 | 상단 도구모음 오른쪽 클릭 → Customize Toolbar, 상단 톱니 → Customize Main Toolbar, Settings → Appearance & Behavior → Menus and Toolbars를 각각 기록 |
| 활성 | Project가 열린 상태·숨긴 상태·에디터 포커스에서 항목의 활성 여부와 현재 선택 표시를 기록 | 실행 중·종료 후·Run 창 숨김에서 항목의 활성 여부를 기록; 실행 프로세스와 창 상태를 구별 | 데이터 소스 미등록·등록·연결됨, Java/Database 모드 전환에서 항목의 활성 여부를 기록 | Java/DB 모드와 프로젝트 유무에 따라 Add 후보·비활성 액션·선택 항목별 편집 버튼의 활성 상태를 기록 |
| 팝업 | 헤더와 Window 경로의 메뉴 위치·계층, 다섯 항목 순서·체크·키보드 포커스를 기록 | Run 헤더 팝업에서 모드 항목·체크·포커스를 직접 관찰하고 Project와 차이가 있으면 별도 계약으로 수정 | Explorer 헤더 팝업에서 View Mode와 기존 View Options·데이터 소스 노드 메뉴의 위치·계층을 분리해 기록 | Add Action·구분선·아이콘·순서·Restore 팝업의 트리, 선택, 뒤로 가기, 닫기 버튼을 원본과 같은 위치에서 기록 |
| 취소 | Esc·바깥 클릭 뒤 선택 모드·도킹·포커스가 유지되는지 확인 | Esc·바깥 클릭 뒤 실행·출력·Run 창 위치가 유지되는지 확인 | Esc·바깥 클릭 뒤 선택 노드·연결 상태·창 위치가 유지되는지 확인 | Add 팝업 Cancel과 Settings Cancel을 별도 입력; 변경 전 버튼 배열·아이콘·메뉴가 유지되는지 확인 |
| 오류 | 별도 창 생성·복귀 실패 시 원본 표시를 관찰; Rocketbrain은 이전 모드와 Project 내용을 잃지 않아야 함 | 전환 실패 시 원본 표시를 관찰; Rocketbrain은 실행 프로세스·출력을 잃지 않아야 함 | 전환 실패 시 원본 표시를 관찰; Rocketbrain은 연결·선택 노드를 잃지 않아야 함 | 존재하지 않거나 실행 불가한 액션·저장 실패의 원본 표시를 관찰; Rocketbrain은 실제 버튼 상태를 바꾸지 않고 수정 초안을 보존해야 함 |
| 결과 | 다섯 모드를 순서대로 선택해 에디터 덮기, 도킹 해제, 독립 창, 포커스와 다른 도구창 열기 결과를 화면으로 비교 | 각 모드에서 Run 출력의 가시성·스크롤·실행·중지 버튼·포커스와 다른 도구창 열기를 비교 | 각 모드에서 트리·연결 상태·노드 메뉴·에디터와의 배치·포커스를 비교 | Add/Remove·Move Up/Down·Edit Icon·Restore를 적용하고 상단 **실제 위치**, 버튼 클릭 동작, 모드별 배열, Settings의 Apply 유지·OK 닫힘을 비교 |
| 재시작 | 같은 격리 프로필·프로젝트로 다시 열어 모드·창 위치·크기·선택 표시를 비교하고 기준값으로 복원 | 같은 프로필·프로젝트에서 Run 창의 모드·위치·크기만 비교; 이전 실행 프로세스의 생존은 요구하지 않음 | 같은 프로필·프로젝트에서 Explorer 모드·위치·크기·트리 상태를 비교; 자동 연결 여부는 별도 기록 | 같은 프로필에서 Java·DB 양쪽을 다시 열어 순서·아이콘·구분선·실행을 확인하고 Restore 기본값까지 비교 |

판정은 각 행마다 **원본 화면/입력 결과, Rocketbrain 설치본 화면/입력 결과, 차이, 증거 경로**를 채운 뒤에만 한다. 현재 Project의 메뉴 목록·Esc와 Main Toolbar의 상단 톱니 진입 일부만 원본에서 보았으며, Run·Database Explorer 모드 및 Toolbar 편집 결과는 미관찰이다. Craft Anything CLI 관찰 시 사용자 기본 설정과 프로젝트를 건드리지 않는 격리 프로필을 사용하고, 원시 캡처는 저장소에 올리지 않는다.
