# Desktop 0.204.0 옆 막대의 More 목록

0.204.0에서는 IntelliJ IDEA 모드 왼쪽 도구 창 막대의 `⋯`(More)를 누르면 원본 IntelliJ IDEA처럼 단추 오른쪽에 목록이 열린다. 목록에는 막대에 없는 도구 창만 나온다. 전에는 화면 위쪽 빠른 선택 상자에 모든 도구 창이 나왔다. DataGrip 모드에서 상단 막대 대신 옆 막대를 쓸 때의 `⋯`도 같은 목록을 연다.

## 원본 기록

IntelliJ IDEA 2026.3, 격리한 설정, Maven 프로젝트 `menu-observe`, 1400×992 창에서 관찰했다.

- 왼쪽 막대 위쪽은 Project, Agent Sessions, Structure, More 순서다. More는 8,172 37×40이다.
- More를 누르면 단추 오른쪽(46,172)에 300×256 목록이 열린다. 목록 위쪽은 단추 위쪽과 같다(`orig-idea/more-popup-0203.png`).
- 행은 Commit(Alt+0), Find(Alt+3), Run(Alt+4), Debug(Alt+5), Bookmarks, Coverage, Endpoints, Hierarchy, Learn, TODO다. 막대에 있는 Project, Agent Sessions, Structure, Services, Terminal, Problems, Version Control, Notifications, Maven은 없다. 핀은 없다.
- Project 머리글을 우클릭해 Remove from Sidebar를 누르면 Project 단추가 막대에서 사라지고, More 목록 두 번째 행에 `Project Alt+1`이 생긴다(11행, 300×280, `orig-idea/more-after-remove-0204.png`). Alt+1을 누르면 Project 단추가 막대 맨 위로 돌아온다.
- 막대 단추를 우클릭하면 Hide, Move to, Show Tool Window Names가 나온다. Remove from Sidebar는 도구 창 머리글 메뉴에만 있다.

관찰을 마친 뒤 Alt+1로 Project를 되돌리고 편집기를 눌러 포커스를 돌려놓았다.

## 바꾼 것

| 부분 | 0.203.0 | 0.204.0 |
| --- | --- | --- |
| 옆 막대 `⋯`를 누르면 | 화면 위쪽 빠른 선택 상자 | 단추 오른쪽 목록, 위쪽을 단추에 맞춤 |
| 행 | Rocketbrain 도구 창 전부 | View › Tool Windows 순서에서 막대에 보이는 도구 창을 뺀 것. IntelliJ IDEA 모드는 원본 목록에 없는 Agent Sessions, Backup and Sync History, Build, Gradle, Maven, Merge Requests, Pull Requests, TypeScript도 뺀다 |
| 단축키 | 없음 | 원본과 같은 단축키 표시 |
| Remove from Sidebar로 뺀 Project | 목록에서도 숨김 | 목록에 `Project Alt+1`로 나옴 |
| 핀 | 없음 | 없음 |

Rocketbrain에 없는 도구 창(Coverage, Endpoints, Hierarchy, Learn, TODO 등)은 행은 있고 비활성이다.

## 시험

- `test/desktop-workbench-more-tool-windows.test.js`: IntelliJ IDEA 모드 목록의 행과 단축키, 위치(단추 오른쪽, 위쪽 맞춤), 핀 없음, 비활성 행, Bookmarks 행으로 도구 창 열기.
- `test/desktop-workbench.test.js`: 도구 창을 쓴 뒤의 IntelliJ IDEA 모드 목록과 DataGrip 옆 막대 목록, Remove from Sidebar로 뺀 Project가 목록에 `Project Alt+1`로 나오는 것.

## 남은 차이

- DataGrip 옆 막대의 More 목록은 원본을 기록하지 않았다. 상단 막대 목록에서 막대에 있는 행을 뺀 것으로 맞췄다.
- 목록에서 글자를 쳐 행을 찾는 기능(speed search)은 아직 없다.
- Ctrl+Tab 전환기는 뺀 Project를 여전히 숨긴다. 원본에서 Project를 뺀 채 Switcher를 연 기록은 아직 없다. 0.205.0의 Switcher도 이 동작을 이어받았다([desktop-02050-switcher.md](desktop-02050-switcher.md)).

## 설치본 결과

빌드 48810938047(커밋 7c079fed)의 설치본을 1400×850 새 상태로 띄워 IntelliJ IDEA 모드로 두었다. setup SHA-256은 `5552687eeba8dbbf558f64e2097e615c9302964faf099d42714d38565569b23a`이다.

| 확인 | 결과 |
| --- | --- |
| 왼쪽 막대 `⋯`(9,123 34×34) 누르기 | 44,123 300×250 목록이 단추 오른쪽에 열리고 위쪽이 단추와 같다 |
| 행 | Commit Alt+0, Find Alt+3, Run Alt+4, Debug Alt+5, Bookmarks, Coverage, Endpoints, Hierarchy, Learn, TODO. 원본과 같다. Coverage 이하 다섯 행은 비활성, 핀은 없다 |
| Project 머리글 Options › Remove from Sidebar | Project 단추가 왼쪽 막대에서 빠진다 |
| 다시 `⋯` | 두 번째 행에 `Project Alt+1`이 생겨 11행이 된다 |
| Project 행 누르기 | Project 단추가 막대 맨 위로 돌아오고 Project 창이 열린다 |

화면은 `s47-java/shots/side-more-0204.png`, `project-restored-0204.png`에 남겼다.

이 확인 중에 Project 머리글 Options(⋮) 메뉴에 Hide가 없는 것을 봤다. 원본 IntelliJ IDEA의 Options(⋮) 메뉴도 Behavior부터 Remove from Sidebar, Help까지이고 Hide가 없어 같다. Hide는 원본과 Rocketbrain 모두 머리글을 우클릭한 메뉴에 있다.
