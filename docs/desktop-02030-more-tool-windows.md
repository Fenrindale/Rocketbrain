# Desktop 0.203.0 More Tool Windows 목록

0.203.0에서는 DataGrip 모드 상단 도구 창 막대의 `⋯`(More Tool Windows)를 누르면 원본 DataGrip처럼 단추 바로 아래에 도구 창 목록이 열린다. 전에는 화면 위쪽 빠른 선택 상자에 도구 창 세 개만 나왔다.

## 원본 기록

DataGrip 2026.3, 격리한 설정, 1400×992 창에서 관찰했다.

- 상단 막대는 Database Explorer, Database Output, Files, Agent Sessions, `⋯` 순서다. `⋯`는 726,0 40×40이다.
- `⋯`를 누르면 단추 왼쪽 끝에서 2px 오른쪽, 머리글 바로 아래(728,40)에 230×496 목록이 열린다(`orig-dg/more-popup-0203.png`).
- 행은 20개이고 순서는 Commit, Database Explorer, Agent Sessions, Find, Files, Debug, Problems, Structure, Database Output, Version Control, Bookmarks, Coverage, Database Changes, Hierarchy, Learn, Notifications, Run, Services, Terminal, TODO다. View › Tool Windows 메뉴에서 Backup and Sync History와 Big Data Tools를 뺀 순서와 같다.
- 각 행은 아이콘, 이름, 단축키(Alt+0~Alt+9, Terminal은 Alt+F12)를 보인다.
- 막대에 있는 도구 창의 행에는 오른쪽 끝에 핀이 늘 보인다. 선택한 행에도 핀이 보인다.
- 처음에는 첫 행 Commit이 선택된다. 아래 화살표를 누르면 다음 행으로 간다(`orig-dg/more-down-0203.png`).
- Commit 행의 핀을 누르면 목록은 열린 채이고, 상단 막대에 Commit 단추가 Database Explorer 다음에 생긴다(`orig-dg/more-pinned-popup-0203.png`). 핀을 다시 눌러 원래대로 돌렸다.
- 상단 막대 단추를 우클릭하면 Unpin과 Move to가 나온다(`orig-dg/stripe-context-0203.png`).

관찰을 마친 뒤 막대를 원래 네 단추로 돌리고 Escape로 목록을 닫았다.

## 바꾼 것

| 부분 | 0.202.0 | 0.203.0 |
| --- | --- | --- |
| `⋯`를 누르면 | 화면 위쪽 빠른 선택 상자 | 단추 바로 아래 목록 |
| 행 | Database Explorer, Database Output, Files | 원본의 20행. Rocketbrain에 없는 도구 창(Agent Sessions, Bookmarks, Coverage, Database Changes, Hierarchy, Learn, Run)은 비활성 |
| 단축키 | 없음 | 원본과 같은 단축키 표시 |
| 핀 | 행마다 핀 단추 | 막대에 있는 행과 선택한 행에 핀. 누르면 막대에서 빼거나 넣고 목록은 열린 채 |
| 키보드 | 빠른 선택 상자 | 위·아래 화살표로 선택(비활성 행은 건너뜀), Enter로 열기, Escape로 닫기 |

## 시험

- `test/desktop-workbench-more-tool-windows.test.js`: 행 순서와 단축키, 목록 위치, 첫 행 선택, 비활성 행, 핀 표시, 핀으로 빼고 넣기와 목록 유지, 행을 눌러 도구 창 열기, 화살표와 Escape.
- `test/desktop-workbench.test.js`: 상단 막대 시험이 새 목록의 핀으로 Database Output을 다시 막대에 넣는다.

## 남은 차이

- 핀은 Database Explorer, Database Output, Files에만 있다. 원본은 모든 행을 막대에 넣을 수 있다.
- 원본 목록은 글자를 치면 행을 찾는다(speed search). Rocketbrain 목록에는 아직 없다.
- 원본에서 행을 눌러 도구 창을 여는 동작은 이번에 다시 누르지 않았다.
- IntelliJ IDEA 모드의 `⋯`는 아직 빠른 선택 상자다.
