# View 옵션의 진입·팝업·결과 대조

2026-12-06, Rocketbrain 소스 `c997778b` 기준. IntelliJ IDEA와 DataGrip 2026.3의 **공개 도움말**과 Rocketbrain 소스, 이전 Craft Anything CLI 원본 관찰을 구분해 대조했다. 이 조사에서 원본·Rocketbrain 설치본에 새 입력을 보내지 않았다. 아래 `VIEW-128` 표기는 조사 행이며 기존 216행 기능표나 P0 수락 관문의 분모에 넣지 않는다.

## 기존 요구사항과 현재 소스

| 조사 행·기존 계약 | 원본의 진입·결과 기준 | 현 소스에서 확인한 경로 | 판정 |
| --- | --- | --- | --- |
| VIEW-128-01 · `IDEA-001`, `IDEA-TOOL-WINDOW-VIEW-MODE-041` | [Project 도구창](https://www.jetbrains.com/help/idea/2026.3/project-tool-window.html)의 헤더 Options에서 `Behavior`, `Appearance`, `Sort By`, `Group Tabs`, `View Mode`, `Move to` 등을 조작한다. 파일 세부 정보·한 번 클릭 열기·열린 파일 선택은 같은 메뉴의 하위 항목이다. | `desktop/workbench/rocketbrainTitlebar.ts`에 상위 행과 Group Tabs·View Mode가 있다. `Behavior`·`Appearance`·`Sort By`를 누르면 헤더 메뉴를 닫고 `src/project-window-vscode.js`의 **별도 Quick Pick**을 연다. `src/project-tree.js`가 선택 값을 저장하고 트리를 다시 만든다. | 일부 값과 결과 경로는 있으나 원본의 같은 위치·계층·연속 토글 팝업은 소스에서 대응하지 않는다. 이전 Craft 관찰은 상위 11행과 View Mode 다섯 항목까지이며 하위 세 메뉴와 설치본 쌍은 미확인이다. |
| VIEW-128-02 · `IDEA-001` | Project/Packages/Scope 보기 선택, `Group Tabs`에 따라 헤더 드롭다운·탭 전환, `Alt+Right`/`Alt+Left`가 이어져야 한다. [Project 도구창](https://www.jetbrains.com/help/idea/2026.3/project-tool-window.html) 참조. | `src/project-tree.js`의 네 기본 보기와 사용자 scope, `src/project-window-vscode.js`의 선택·저장, Workbench의 Group Tabs와 헤더 전환이 연결되어 있다. | 소스 연결 후보. 탭의 배치·크기·포커스와 재열기 결과는 원본·후보 동일 입력 수락 0건이다. |
| VIEW-128-03 · `IDEA-001` | [Project 도구창](https://www.jetbrains.com/help/idea/2026.3/project-tool-window.html)의 Appearance에는 Members, Visibility Icons, Scratches and Consoles, Library Contents, Flatten Modules, Abbreviate Qualified Names, File Nesting, Customize Tree Views 등의 분기도 있다. 메뉴를 선택하면 트리 내용 또는 Settings/별도 대화창이 바뀐다. | 검토한 `src/project-window-vscode.js`의 `OPTION_CHOICES`에는 Preview Tab·Single Click·Select Opened File, Modules·Excluded Files·Compact/Flatten Packages·File Details·Folders on Top과 네 정렬 방식만 있다. | 열거한 다른 분기는 **검토한 Project 옵션 경로에서 대응을 찾지 못했다**. 앱 전체 기능 부재로 단정하지 않으며 원본 설치본의 활성 조건·팝업을 먼저 확인한다. |
| VIEW-128-04 · `DG-095`, `DG-017` | [Database Explorer](https://www.jetbrains.com/help/datagrip/2026.3/database-explorer.html)의 **툴바 View Options**는 Filter, View in Groups, Show Elements, Node Details를 포함한다. Filter 선택은 탐색기 빈 공간 클릭으로 확정되고, 그룹/표시 선택은 트리에 즉시 반영된다. `All Namespaces`는 미인트로스펙션 스키마를 보이게 하는 한 분기다. | `package.json`은 `rocketbrain.databases` 뷰 툴바에 `rocketbrain.schemaCatalog.viewOptions`를 놓는다. `src/db/schema-catalog-vscode.js`는 이 명령에서 **All Namespaces 한 항목만 있는 Quick Pick**을 연다. `src/db/database-explorer-tree.js`는 이 값이 켜진 경우 회색 스키마 행을 만든다. | All Namespaces는 제한된 소스 경로가 있으나, Filter·다른 그룹/표시·Node Details의 동일 툴바 메뉴와 트리 반영은 검토한 경로에 없다. `DG-017`은 인트로스펙션 범위와 구분한다. |
| VIEW-128-05 · `DG-095-VIEW-03/10/11` | [DataGrip 도구창](https://www.jetbrains.com/help/datagrip/2026.3/tool-windows.html)의 헤더 기본 버튼, More·Pin/Unpin, `Use Single Tool Window Bar`, 측면 Tool Window Bars, 바 우클릭의 Show Tool Window Names, Explorer 헤더 Options의 Show Toolbar는 각기 다른 제어다. 측면 바를 숨긴 동안 Alt를 두 번 누르고 유지하면 일시 표시된다. | `desktop/workbench/rocketbrainTitlebar.ts`에 헤더 바·More·Pin/Unpin, 단일 바/측면 바 토글, 헤더 바 이름 표시, Explorer Show Toolbar와 로컬 저장이 있다. 검토한 경로의 이름 토글은 헤더 바 전용이고 Alt 두 번 임시 측면 바 표시 경로는 찾지 못했다. | 여러 제어가 소스 연결된 **부분 구현**이다. 측면 바의 이름 토글·Alt 일시 표시, 위치·우클릭·포커스·모드 변경·재시작은 설치본 쌍 대조가 필요하다. |
| VIEW-128-06 · `IDEA-001` | [메뉴와 툴바 설정](https://www.jetbrains.com/help/idea/2026.3/customize-actions-menus-and-toolbars.html)은 Main Toolbar/메뉴에 Add Action·Separator, 아이콘, 순서, Remove, Restore를 제공한다. 툴바 우클릭 `Add Action to Main Toolbar`와 `Customize Toolbar…`도 진입점이다. | Workbench의 `toolbarActions`·`normalizeToolbarState`, 상단 우클릭과 Settings에 저장 경로가 있다. 기존 [도구창·툴바 계약](p0-viewmode-toolbar-contract-071.md)은 명시적 액션 카탈로그와 초안·복원 소스 시험을 기록했다. | 일부 편집 경로는 있으나 전체 원본 액션 트리, 메뉴 팝업의 위치·계층, 버튼 실제 위치·동작의 설치본 비교는 없다. |

`DG-095`의 기존 15개 View 상태와 `IDEA-001`을 세분한 조사다. 소스 대응 후보를 새 기능 완료 건수로 계산하지 않는다. `DG-017`은 스키마 선택·인트로스펙션, `DG-095`는 탐색기 표시와 창 배치의 계약으로 분리한다. [이전 IDEA 관찰](idea-view-settings-cli-followup-20261203.md)에서 Project 헤더 상위 메뉴와 View Mode의 일부를 확인했지만, DataGrip Explorer View Options 전체 메뉴나 설치본 쌍의 실제 클릭은 이 조사에 없다.

## 잠금 해제 뒤 동일 입력 7관문

원본과 0.126 격리 Rocketbrain 후보를 **같은 Windows 화면 크기·언어·확대율**과 공개 Java 프로젝트 또는 일회용 MySQL/MariaDB 스키마에서 각각 시작한다. 정확한 실행 파일·PID·HWND·전경을 확인한 뒤 Craft Anything **CLI**로 원본을 기록하고 같은 동작을 후보에 재생한다. 기업 저장소 주소·계정·원시 화면은 공개 원장에 넣지 않는다. 각 관문의 원본·후보 결과와 차이, 캡처 해시를 별도 칸에 남긴다.

| 관문 | IDEA Project Options·보기 | DataGrip Explorer View Options | 도구창 바·Main Toolbar |
| --- | --- | --- | --- |
| 진입 | Project 왼쪽 버튼 → 헤더 Options와 헤더 우클릭을 각각 연다. Behavior·Appearance·Sort By·Group Tabs와 보기 선택을 기록한다. | Database Explorer 버튼 → 헤더 Options의 `Show Toolbar`와 **툴바의 View Options**를 서로 다른 팝업으로 연다. | 헤더 바·측면 바 우클릭, More, `View > Appearance`, `Ctrl+Shift+A`의 단일 바 전환, 상단 툴바 우클릭·Settings의 메뉴/툴바 편집을 각각 연다. |
| 활성 조건 | Project·Packages·Scope 보기, 디렉터리·Java 파일 선택, 미리보기 탭 켜짐에 따라 메뉴 항목의 활성·체크를 기록한다. | 연결 전후와 데이터 소스·스키마·테이블 선택에서 Filter 항목 목록, 그룹/표시 선택 및 All Namespaces의 활성·체크를 기록한다. | Java/Database 모드, 창 고정·숨김, 선택한 상단 액션에 따라 Pin/Unpin·Move·Add/Remove 등의 활성 상태를 기록한다. |
| 팝업 | 상위 행과 하위 메뉴의 순서·계층·위치, 체크, 키보드 Up/Down/Left/Right/Enter와 Escape 포커스 복귀를 기록한다. Quick Pick으로 대체되는지도 눈으로 확인한다. | Filter·View in Groups·Show Elements·Node Details의 같은 팝업 계층, 체크, 필터 표식, 하단 화면에서 팝업 방향을 기록한다. | 바 컨텍스트 메뉴·More·설정 대화창의 팝업 계층, 현재 선택 표시, Add Action 트리와 별도 아이콘 선택 창을 기록한다. |
| 입력·취소 | 항목 하나를 켜고 Esc 또는 바깥 클릭한 뒤 재열어 값과 트리를 비교한다. 설정 페이지로 가는 항목은 변경→Cancel, 별도로 Apply·OK를 시험한다. | Filter는 항목 변경 뒤 **탐색기 빈 공간 클릭**으로 확정한다. 그룹/표시 항목의 즉시 반영과 Escape/바깥 클릭, Settings 진입 항목의 Apply/Cancel을 분리한다. | Pin/Unpin·이동·바 표시 토글은 팝업 닫기와 실제 배치를 확인한다. 툴바 편집 초안은 Cancel 후 원래 버튼 배열인지 확인한다. |
| 오류 | 사용 불가 보기·Scope 삭제·옵션 저장 실패 때 화면 메시지와 기존 선택·트리 보존을 기록한다. 오류가 없다고 추정하지 않는다. | 연결 단절·권한 없는 스키마·메타데이터 갱신 실패 때 메뉴와 기존 트리 상태를 기록한다. 표시 필터와 실제 introspection 범위를 혼동하지 않는다. | 액션을 추가할 수 없거나 창 이동에 실패할 때 원본 메시지, 버튼·창 상태의 복구를 기록한다. |
| 성공 결과 | Members·File Details·Sort·Group Tabs를 선택해 **같은 Project 트리와 헤더**의 변화, 파일 열기/선택 결과를 확인한다. | 두 가지 Filter 구성과 그룹/표시 항목을 선택해 **같은 데이터 소스 트리**의 노드·순서·세부 정보가 바뀌는지 확인한다. All Namespaces의 회색 행과 인트로스펙션은 따로 본다. | 헤더↔측면 바, 숨김 뒤 Alt 두 번 임시 표시, 이름 표시, Explorer 툴바 숨김·복원과 상단 액션 위치·클릭 결과를 화면에서 확인한다. |
| 재열기·재시작 | 팝업 재열기에서 체크와 보기, 격리 프로필 재시작 후 Project/Packages·옵션·트리 결과를 확인하고 기본값으로 돌린다. | 같은 연결에서 팝업 재열기·재연결·격리 프로필 재시작 후 메뉴 체크와 트리 결과를 확인하고 기본값으로 돌린다. | Java/Database 전환, 같은 프로필 재시작 후 바 위치·고정·이름·툴바 배열과 메뉴 값을 확인하고 기본값으로 돌린다. |

이 계획은 [기존 7관문 원장](idea-view-settings-seven-gate-20261203.json), [DataGrip View 상태](datagrip-functional-inventory-20261202.json), [설치본 쌍 관찰 절차](clean-room-cli-paired-observation.md)에 연결한다. 공식 도움말의 화면 설명과 소스 검사만으로 어느 관문도 통과 처리하지 않는다. 현재 이번 조사에서 추가로 수락한 원본·Rocketbrain 설치본 동일 입력은 **0건**이다.

## VIEW-128-05 후속 소스 작업 (2026-12-06)

[DataGrip 2026.3 도구창 도움말](https://www.jetbrains.com/help/datagrip/tool-windows.html)의 측면 바 우클릭 `Show Tool Window Names`와 숨긴 측면 바에서 Alt 두 번 누르고 유지하는 경로를 `desktop/workbench/rocketbrainTitlebar.ts`의 실제 Activity Bar 레일과 Java 오른쪽 레일에 연결했다. 이름 선택은 헤더·측면 레일에 함께 적용되고 프로필에 저장된다. Alt 유지는 바의 가시성만 임시로 바꾸며 저장된 Java/Database 숨김 값과 도구창 자체의 열림 상태를 변경하지 않는다. Alt 해제, 창 포커스 상실, 다른 키 입력, 모드 전환 때 원래 가시성으로 돌아간다. 임시 레일에 포커스가 남아 있으면 이전 포커스로 돌아간다. `desktop/workbench/rocketbrainWorkbench.css`에서 고정 폭 측면 레일의 이름을 세로 방향으로 표시한다.

`node --test test/desktop-workbench.test.js`의 소스 UI 모형 테스트 **336/336 통과**. 원본·설치본의 동일 입력, Windows Alt 메뉴 가로채기 여부, 실제 화면의 측면 이름 방향·팝업 위치·키 타이밍은 이 작업에서 새로 확인하지 않았다. 따라서 위 7관문 중 설치본 쌍 수락은 여전히 **0건**이다.
