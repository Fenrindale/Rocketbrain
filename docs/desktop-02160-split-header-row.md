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

- Navigate with Single Click은 아직 누를 수 없고 체크도 없다. 원본은 켜져 있다. Code OSS Outline은 한 번 눌러 이동하므로 동작은 켜진 쪽과 같다.
- Code OSS Outline의 Filter on Type은 원본 목록에 없는 기능이라 넣지 않았다.
