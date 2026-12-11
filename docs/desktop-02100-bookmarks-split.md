# Desktop 0.210.0 Bookmarks를 왼쪽 아래 절반에

0.210.0에서는 Bookmarks를 열면 원본 IntelliJ IDEA와 DataGrip처럼 왼쪽 아래 절반에 열린다. 위 절반에는 Project 또는 Database Explorer가 남는다. Bookmarks는 자기 머리글에 제목, 단추, Options, Hide를 갖는다.

## 원본 기록

2026-12-12에 원본에서 Bookmarks를 열어 도구 창 영역을 읽었다.

- DataGrip 2026.3(`orig-dg/bookmarks-split-0210.png`): Bookmarks를 열기 전 Database Explorer는 12,40 456×590이다. 연 뒤에는 Database Explorer가 12,40 456×295, Bookmarks가 12,335 456×295로 반씩 나뉜다. Shift+Esc로 Bookmarks를 닫으면 Database Explorer가 다시 456×590이 된다.
- IntelliJ IDEA 2026.3: Project는 46,40 456×457, Bookmarks는 46,497 456×457로 반씩 나뉜다. Structure도 같은 왼쪽 아래 묶음이라 같은 자리에 열린다(`orig-idea/structure-split-0210.png`).
- 왼쪽 도구 창 막대에서 Structure와 Bookmarks는 구분선 아래의 두 번째 묶음에 있다. 원본은 이 묶음을 왼쪽 아래(Left Bottom)로 둔다.
- Bookmarks 머리글은 제목 `Bookmarks`, `Create Bookmark List…`, `Rename Bookmark List…`, `Expand All`, `Collapse All`, `Options`, `Hide` 순서다.

## 0.209.0까지

Bookmarks는 자기 도구 창 묶음에 있었다. 그래서 열면 Project나 Database Explorer 자리를 대신해 왼쪽 전체를 차지했다.

## 바꾼 것

| 부분 | 0.209.0 | 0.210.0 |
| --- | --- | --- |
| 여는 자리 | 왼쪽 전체(Project, Database Explorer 대신) | 왼쪽에 Project(IntelliJ IDEA 모드)나 Database Explorer(DataGrip 모드)가 열려 있으면 그 아래 두 번째 칸. 처음 나뉠 때 반씩 나눈다 |
| 왼쪽이 닫혀 있을 때 | 왼쪽 전체 | 그대로 왼쪽 전체 |
| 머리글 | 왼쪽 전체 머리글 | Bookmarks 칸의 머리글에 제목, 목록 단추, Options, Hide. 머리글을 눌러도 칸이 접히지 않는다 |
| Options, 머리글 우클릭 | 원본 행 | 칸 머리글에서 같은 원본 행 |
| Hide, Shift+Esc | 왼쪽 전체가 닫힘 | Bookmarks만 닫히고 위 도구 창이 왼쪽을 다시 다 쓴다. Bookmarks는 자기 묶음으로 돌아간다 |
| Alt+2(IntelliJ IDEA 모드) | Bookmarks 묶음으로 바꿔 엶 | 도구 창 단추와 같은 길로 아래 칸에 엶 |

Switcher의 `B`, More 목록, View › Tool Windows도 같은 길로 연다. 나뉜 동안 Project 단추 줄은 머리글 아래 한 줄로 내려간다.

## 시험

- `test/desktop-workbench-bookmarks-tool.test.js`
  - 두 모드에서 Switcher의 `B`가 Bookmarks를 위 도구 창 묶음으로 옮겨 열고, 위 도구 창은 그대로 열려 있다.
  - Bookmarks 칸 머리글에 Options와 Hide가 붙는다. Options는 원본 Options 행을, 머리글 우클릭은 원본 머리글 행을 연다. Options를 눌러도 칸이 접히지 않는다.
  - Hide를 누르면 Bookmarks만 닫히고 자기 묶음으로 돌아간다.
  - Shift+Esc도 Bookmarks만 닫는다. 왼쪽이 닫혀 있으면 Bookmarks는 옮기지 않고 혼자 연다. Alt+2 명령도 아래 칸으로 연다.
  - 나누는 목록을 비우면 이 시험 5개 중 4개가 실패한다.
- `test/desktop-keyboard-defaults.test.js`: Alt+2가 `rocketbrain.desktop.focusBookmarksToolWindow`를 부른다.

## 남은 차이

- Structure는 아직 오른쪽(보조 막대)에 열린다. 원본처럼 아래 칸으로 옮기는 일은 0.212.0에서 했다([desktop-02120-structure-split.md](desktop-02120-structure-split.md)).
- 위 도구 창 단추(Project, Database Explorer)를 눌러 닫으면 왼쪽 전체가 닫혀 Bookmarks도 함께 숨는다. 원본은 Bookmarks가 왼쪽 전체로 커진다.
- 나뉜 동안 Project 단추 줄이 머리글 오른쪽이 아니라 머리글 아래 줄에 있다.
- Bookmarks 칸 머리글 높이는 Code OSS 칸 머리글 높이(설치본 28px)다. 원본 머리글은 41px이다.
- Bookmarks는 왼쪽 막대에 단추가 없다. 원본은 Structure와 같은 아래 묶음에 단추를 둔다. 0.215.0에서 연 뒤부터 Structure 아래에 단추를 두었다([desktop-02150-structure-alone-bookmarks-bar.md](desktop-02150-structure-alone-bookmarks-bar.md)).
- 나뉜 동안 위 도구 창 머리글에 Code OSS의 `Views and More Actions...`(⋯) 단추가 하나 더 보인다. 원본에는 없다. 0.211.0에서 숨겼다([desktop-02110-switcher-split.md](desktop-02110-switcher-split.md)).
- 원본 2026.3의 Alt+2는 Agent Sessions를 연다. Bookmarks에는 단축키가 없다. Rocketbrain은 Agent Sessions가 없어 IntelliJ IDEA 모드 Alt+2로 Bookmarks를 연다.

## 설치본 결과

빌드 48856127560(커밋 39a05b7e)의 설치본을 1400×850 새 상태로 띄웠다. setup SHA-256은 `9e23c3de929024491635b3c945f8f4da91e10f59dca12467109b9036094dcd78`이다.

| 확인 | 결과 |
| --- | --- |
| IntelliJ IDEA 모드, Project가 열린 채 Alt+2 | 왼쪽 머리글은 `Project` 그대로다. Project 칸이 49,75 437×368, Bookmarks 칸이 49,443 437×369로 반씩 나뉜다. Project 단추(Choose Project View, Project View Options, Refresh, More Actions)는 머리글 아래 줄에 있다 |
| Bookmarks 칸 머리글 | 제목 `Bookmarks`, 그 오른쪽에 `Create Bookmark List…`(333), `Rename Bookmark List…`(357), `Expand All`(381), `Collapse All`(405), Options(430), Hide(454) |
| 칸 머리글의 Options, 우클릭 | 원본 Options 행 16줄과 머리글 행 14줄 |
| 칸 머리글 제목 누르기 | 두 칸 크기가 그대로다. 칸이 접히지 않는다 |
| 칸 머리글 Hide | Bookmarks만 닫히고 Project 칸이 49,75 437×737로 왼쪽을 다 쓴다 |
| DataGrip 모드, Database Explorer가 열린 채 Ctrl+Tab, `b` | Database Explorer 칸 5,75 460×368(위에 Database Explorer 단추 줄), Bookmarks 칸 5,443 460×369. 머리글 단추, 두 메뉴, 제목 누르기, Hide 결과는 IntelliJ IDEA 모드와 같다. Hide 뒤 Database Explorer가 460×737이 된다 |

DataGrip 모드로 바꾼 직후에는 첫 실행 화면이 떠서 Ctrl+Tab이 Switcher를 열지 않았다. 그 화면을 닫은 뒤 다시 확인했다. 화면은 `s53-java/shots/bookmarks-split-0210.png`, `bookmarks-split-db-0210.png`에 남겼다. 나뉜 동안 위 머리글에 Code OSS의 `Views and More Actions...` 단추가 더 보이는 것을 이 확인에서 찾았다.
