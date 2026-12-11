# Desktop 0.207.0 Ctrl+Tab Switcher 모양, 터미널의 Ctrl+Tab, DataGrip Bookmarks

0.207.0에서는 Ctrl+Tab으로 연 Switcher가 원본처럼 도구 창 단축키와 Recent Locations 행 없이 열리고, 도구 창을 고르면 아래쪽에 `Activate tool window: 이름`이 나온다. DataGrip 모드에서도 Switcher와 More 목록에서 Bookmarks 도구 창을 연다. 터미널에 초점이 있을 때도 Ctrl+Tab이 Switcher를 연다.

## 원본 기록

DataGrip 2026.3(`orig-dg`):

- Ctrl+Tab으로 연 Switcher는 500×419이다. 도구 창 행은 바로가기 글자, 아이콘, 이름뿐이고 단축키가 없다. 목록 아래 Recent Locations 행도 없다(`orig-dg/switcher-up-0207.png`).
- 메뉴 동작으로 연 Switcher는 500×443이고 도구 창 행에 단축키, 목록 아래 `Recent Locations Ctrl+Shift+E` 행이 있다(`orig-dg/switcher-0205.png`). 0.205.0은 이 모양을 Ctrl+Tab에 썼다.
- 도구 창 행을 고르면 아래쪽에 `Activate tool window: Terminal`처럼 나온다. ↑는 Terminal에서 TODO로 돈다(`switcher-up2-0207.png`).
- Ctrl을 떼면 고른 항목이 열린다. TODO 행을 고른 채 Ctrl을 떼자 TODO 도구 창이 열렸다(`after-switcher-0207.png`).
- Switcher의 B 행과 View › Tool Windows › Bookmarks는 Bookmarks 도구 창을 왼쪽 Database Explorer 아래에 나눠 연다(`bookmarks-0207.png`).

IntelliJ IDEA 2026.3 터미널에서 Ctrl+Tab으로 연 Switcher도 500×395로, 메뉴 동작으로 연 500×419보다 Recent Locations 행만큼 낮고 도구 창 목록이 좁다.

## 바꾼 것

| 부분 | 0.205.0 | 0.207.0 |
| --- | --- | --- |
| Ctrl+Tab 도구 창 행 | 바로가기, 아이콘, 이름, 단축키 | 바로가기, 아이콘, 이름 |
| Ctrl+Tab Recent Locations 행 | 있음 | 없음 |
| 도구 창 행을 골랐을 때 아래쪽 | 비어 있음 | `Activate tool window: 이름` |
| 도구 창 목록 너비 | 195px 고정 | 내용에 맞춤(150–240px) |
| DataGrip 모드 Bookmarks | Switcher에 없고 More 목록에서 비활성 | Switcher `B Bookmarks`, More 목록에서 열림 |

## 터미널에서 Ctrl+Tab

0.206.0은 Switcher 명령을 터미널 건너뛰기 목록에 넣었지만, 설치본에서 터미널에 초점을 두고 Ctrl+Tab을 누르면 여전히 셸로 갔다. Ctrl+Tab 키 바인딩의 조건에 `!terminalFocus`가 있어 터미널에서는 키가 명령으로 정해지지 않았기 때문이다. 0.207.0에서는 `terminalFocus`일 때의 Ctrl+Tab 바인딩을 따로 더했다. Ctrl+E와 Ctrl+Shift+E는 원본처럼 셸로 간다.

`rocketbrain.desktop.switchEditorOrTool` 명령에 `{ pinned: true }`를 주면 메뉴 동작 모양(단축키와 Recent Locations 행, Ctrl을 떼도 닫히지 않음)으로 연다. 이 모양을 여는 메뉴나 Find Action 항목은 아직 없다.

## 시험

- `test/desktop-workbench-switcher.test.js`: Ctrl+Tab 모양의 DataGrip 도구 창 행(Bookmarks 포함), 단축키와 Recent Locations 행 없음, `Activate tool window` 아래쪽 글자와 목록 돌기, 고정 모양의 단축키와 Recent Locations 행, 고정 모양에서 Ctrl을 떼도 닫히지 않음, 바로가기 `B`로 Bookmarks 열기.
- `test/desktop-workbench-more-tool-windows.test.js`: DataGrip More 목록의 Bookmarks 행이 활성.
- `test/desktop-workbench.test.js`: IntelliJ IDEA 모드 Ctrl+Tab 모양의 도구 창 행.
- `test/desktop-keyboard-defaults.test.js`: 터미널에 초점이 있을 때 Ctrl+Tab은 Switcher, Ctrl+E는 Recent Files가 아님.

## 남은 차이

- Rocketbrain은 Bookmarks를 왼쪽 옆 막대 자리에 열어 Database Explorer(IntelliJ IDEA 모드에서는 Project)를 가린다. 원본은 그 아래로 나눠 연다.
- 원본에 있는 Agent Sessions, Coverage, Database Changes 행은 Rocketbrain에 그 도구 창이 없어 Switcher에 없다.
- 파일 행의 오른쪽 분할 아이콘과 파일 종류별 아이콘은 아직 없다. 오른쪽 분할 단추는 0.211.0에서 넣었다([desktop-02110-switcher-split.md](desktop-02110-switcher-split.md)).

## 설치본 결과

빌드 48834903364(커밋 e962f5d6)의 설치본을 1400×850 새 상태로 띄워 DataGrip 모드로 두고 `observe.sql`, `md-probe.md`를 열었다. setup SHA-256은 `9561544462eec4cdc229926e963950c9a2f3c6b861dec17a2fee1f39b2a9f8f0`이다.

| 확인 | 결과 |
| --- | --- |
| 편집기에서 Ctrl을 누른 채 Tab | 450,253 500×348 Switcher. 도구 창 행은 `0 Terminal`, `1 Database Explorer`, `4 Files`, `6 Problems`, `7 Structure`, `8 Database Output`, `9 Version Control`, `B Bookmarks`, `N Notifications`, `S Services`, `T TODO`로 단축키가 없고 Recent Locations 행이 없다. 이전 파일이 선택된다 |
| ← 뒤 ↓ | 아래쪽이 `Activate tool window: Database Explorer`, `… Files`, … `… Bookmarks`, `… Notifications`로 바뀐다 |
| 바로가기 `b` | 왼쪽에 Bookmarks 도구 창이 열린다 |
| 터미널(Alt+F12)에 초점을 두고 Ctrl을 누른 채 Tab | Switcher가 열린다. 같은 행과 파일 목록, 현재 파일이 선택된다. Escape로 닫았다 |
| 바로가기 `1` | Database Explorer가 돌아온다 |

화면은 `s50-db/shots/switcher-quick-0207.png`, `switcher-terminal-0207.png`, `bookmarks-db-0207.png`에 남겼다. 확장 호스트는 1초 만에 떴다.

설치본에서 본 것: Bookmarks 도구 창 머리글의 동작이 `Create Bookmarks List`, `Set Default Bookmarks List` 글자 단추로 보인다. 원본 DataGrip Bookmarks 머리글은 아이콘 단추다.
