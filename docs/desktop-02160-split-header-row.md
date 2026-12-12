# Desktop 0.216.0 나뉜 동안의 Project 머리글, Alt+2, Structure 선택 따라가기

0.216.0에서는 세 가지를 원본에 맞췄다.

- Structure나 Bookmarks가 아래에 나뉘어 열려 있을 때도 Project 단추(Choose Project View, Project View Options, Refresh, More Actions)가 `Project ⌄` 머리글 줄에 있다. 0.215.0까지는 머리글 아래 둘째 줄에 있었다.
- Alt+2가 Bookmarks를 열지 않는다.
- Structure Options의 `Always Select Opened Element`가 켜지고 꺼진다. 켜면 편집기 커서가 있는 요소를 Structure에서 골라 둔다.

## 원본 기록

- IntelliJ IDEA 2026.3에서 Project와 Structure가 반씩 나뉘면(`orig-idea/structure-split-0210.png`) Project 머리글은 혼자일 때와 같은 한 줄이다. 제목 다음 오른쪽에 단추가 있고, 그 아래는 바로 Project 나무다.
- 원본 2026.3의 Alt+2는 Agent Sessions를 연다. Bookmarks에는 단축키가 없다(`desktop-02050-switcher.md`의 Switcher 기록: `2 Agent Sessions Alt+2`, `B Bookmarks`).

- 2026-12-12 IntelliJ IDEA 2026.3 Structure Options 목록(`orig-idea/structure-options-0217.png`): Expand All `Ctrl+NumPad +`, Collapse All `Ctrl+NumPad -`, 구분선, ✓Navigate with Single Click, Always Select Opened Element(꺼짐), 구분선, Speed Search, 구분선, View Mode, Move to, Resize, 구분선, Remove from Sidebar. 같은 때 읽은 화면 구조에서 Structure가 초점을 가진 동안 위 Project 머리글은 제목만 보이고 단추 자리 너비가 0이었다. 단추는 머리글 줄에만 있다.

## 바꾼 것

| 부분 | 0.215.0 | 0.216.0 |
| --- | --- | --- |
| 나뉜 동안 Project 칸 | 위 머리글(`Project ⌄`, Options) 아래에 단추만 있는 둘째 줄 | 둘째 줄이 없다. 단추는 위 머리글의 Options 앞으로 간다. Project 나무가 그만큼 위에서 시작한다 |
| 나뉜 동안 DataGrip Files 칸 | 같은 둘째 줄 | 둘째 줄이 없다. Files 단추는 원래 위 머리글에 있다 |
| 나뉜 상태가 끝날 때 | 해당 없음 | 단추는 Project 칸으로 돌아간다. Project가 혼자면 Code OSS가 그 단추를 위 머리글에 보인다 |
| Structure Options의 Always Select Opened Element | 누를 수 없는 줄 | 체크 줄. 누르면 Code OSS Outline의 Follow Cursor를 켜거나 끈다. 체크는 Outline 상태를 따른다. 처음에는 꺼져 있다 |
| Alt+2(IntelliJ IDEA 모드) | Bookmarks를 Project 아래에 연다 | 아무 일도 하지 않는다. Bookmarks는 막대 단추, View > Tool Windows, Switcher의 B로 연다 |

Code OSS는 한 묶음에 칸이 둘 이상이면 칸마다 머리글을 보인다. 위 칸 머리글만 숨기고(Code OSS의 `headerVisible`) 그 단추 줄을 위 머리글로 옮긴다. 칸이 묶음에 들어오거나 나갈 때 Code OSS가 머리글을 다시 보이므로 그때마다 다시 숨긴다.

## 시험

- `test/desktop-workbench-split-top.test.js`: Project 아래에 Structure가 나뉘면 Project 칸 머리글만 숨고 Structure 머리글은 남는다. Project 단추 줄은 위 머리글의 Options 앞에 있다. Structure를 닫으면 단추 줄이 Project 칸 머리글로 돌아간다.
- `test/desktop-workbench-structure-view-options.test.js`: Structure Options의 Always Select Opened Element는 체크 줄이고, 누르면 `outline.followCursor`를 부른다. Outline 상태가 켜져 있으면 체크가 보인다.
- `test/desktop-keyboard-defaults.test.js`: Alt+2에 묶인 명령이 없다.
- `test/desktop-workbench-bookmarks-tool.test.js`: Bookmarks 명령은 도구 창 단추와 같은 길로 연다(이름만 바꿨다).

## 남은 차이

- Navigate with Single Click은 아직 누를 수 없고 체크도 없다. 원본은 켜져 있어 Structure 줄을 한 번 누르면 편집기가 그 자리로 간다. Rocketbrain은 나무를 두 번 눌러 여는 설정(0.201.0)을 Structure도 따르므로 두 번 눌러야 이동한다.
- Code OSS Outline의 Filter on Type은 원본 목록에 없는 기능이라 넣지 않았다.

## 설치본 결과

빌드 48899912962(커밋 c68105ca)의 설치본을 1400×850 새 상태로 띄웠다. setup SHA-256은 `530ac5bf039a3fd8bba58f88e0fa03b46605569af9be82ad1aa90c8885303738`이다. `sort-probe.sql`을 열었다.

| 확인 | 결과 |
| --- | --- |
| IntelliJ IDEA 모드 Alt+7 | Project 49,75 437×368, Structure 49,443 437×369. Project 칸 머리글은 숨고 Project 나무가 75에서 바로 시작한다. 위 머리글(49,43 438×32)에 Project view 고르기, Choose Project View(358,48), Project View Options(380,48), Refresh(402,48), More Actions(424,48), Options for Project(450,46)가 한 줄로 있다 |
| Project 단추로 숨긴 뒤 다시 누름 | Structure만 737로 남았다가 다시 나뉘고, 다시 나뉜 뒤에도 Project 칸 머리글은 숨어 있다 |
| Alt+2 | 아무 일도 일어나지 않는다 |
| Structure 단추로 닫음 | Project가 737로 혼자 남고 단추는 Code OSS가 위 머리글에 보인다. 다시 열면 한 줄 머리글이다 |
| Database 모드 Alt+7 | Files 1055,75 339×368, Structure 1055,443 339×369. Files 칸 머리글은 숨고 위 머리글에 Attach Directory to Project, Select Opened File, Expand All, Collapse All, Options for Files, Hide Files만 있다. 0.215.0의 둘째 줄(새 파일, 터미널, 폴더 단추)은 없다 |
| Structure Options(1348,457) | 1212,467 261×289 목록. Always Select Opened Element는 체크 줄이고 처음엔 꺼져 있다 |
| 그 줄을 누른 뒤 3행을 누름 | Structure에서 alpha 아래 id가 골라진다. Options를 다시 열면 체크가 있다 |
| 다시 눌러 끈 뒤 1행을 누름 | Structure 선택은 alpha 아래 id에 그대로 있다 |
| Structure의 mid 줄을 한 번 누름 | 줄만 골라지고 편집기는 1행에 있다. alpha 줄을 두 번 누르면 3행으로 간다 |
