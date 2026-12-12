# Desktop 0.218.0 Structure 한 번 눌러 이동하기와 도구 창 머리글 정리

0.218.0에서는 세 가지를 원본에 맞췄다.

- Structure 줄을 한 번 누르면 편집기가 그 요소로 간다. Structure Options의 Navigate with Single Click이 이 동작을 켜고 끈다.
- DataGrip 모드에서 Database Explorer가 혼자일 때도 단추들이 머리글 아래의 도구 모음 줄에 있다.
- Hide가 있는 도구 창 머리글에서 Code OSS의 X(Hide Panel)와 최대화 단추를 뺐다.

## 원본 기록

- 2026-12-12 IntelliJ IDEA 2026.3 Structure Options 목록(`orig-idea/structure-options-0217.png`)에서 Navigate with Single Click은 켜져 있다. 같은 목록의 Always Select Opened Element는 꺼져 있다.
- 0.201.0 기록: 원본 Project 나무와 DataGrip Files 나무는 파일을 한 번 누르면 고르기만 한다. Rocketbrain은 그때 `workbench.list.openMode` 기본값을 `doubleClick`으로 두었다.

- 2026-12-12 DataGrip 2026.3 창(`orig-dg/dg-now-0218.png`, `orig-dg/tree-header-0217.json`): Database Explorer 머리글은 15,43 450×41이고 제목만 있다. 그 아래 89행에 New(22,89), Data Sources…(48,89), Refresh(81,89), Deactivate(107,89), Jump to Query Console…(140,89), Edit Data(166,89), DDL, Compare Schema Structure(225,89) 같은 단추 줄이 따로 있다.

- 0.217.0 설치본 기록(`docs/desktop-02170-project-header-buttons.md`): Terminal 머리글에 Code OSS의 Hide Panel(X)이 새 Hide와 함께 보였다. 원본 Terminal 머리글은 Options와 Hide로 끝나고 X가 없다.

## 0.217.0까지

Code OSS Outline 나무도 워크벤치의 두 번 눌러 열기 설정을 따랐다. 0.216.0 설치본에서 Structure의 줄을 한 번 누르면 고르기만 하고 편집기는 그대로였다. 두 번 눌러야 그 자리로 갔다. Navigate with Single Click 줄은 누를 수 없었다.

Database Explorer는 연결한 MySQL이 없으면 묶음에 보기가 하나뿐이다. Code OSS는 그런 보기의 단추를 위 머리글에 그리므로 단추가 `Database Explorer` 제목과 같은 줄에 있었다. Schema Catalog가 함께 보일 때만 단추가 아래 줄에 있었다.

## 바꾼 것

| 부분 | 0.217.0 | 0.218.0 |
| --- | --- | --- |
| Structure 줄 한 번 누르기 | 고르기만 한다 | 편집기가 그 요소로 간다. 초점은 Structure에 남는다 |
| Structure 줄 두 번 누르기 | 그 요소로 가고 편집기에 초점 | 같다 |
| Structure Options의 Navigate with Single Click | 누를 수 없는 줄 | 체크 줄. 처음에는 켜져 있다. 끄면 두 번 눌러야 간다. 선택은 창을 다시 열어도 남는다 |
| Project, Files 같은 다른 나무 | 두 번 눌러 연다 | 같다 |
| 혼자 있는 Database Explorer의 단추 | 제목 줄 | 제목 아래 줄. 위 머리글에는 제목, Options, Hide만 있다 |
| Terminal 같은 아래 영역 머리글 | 끝이 X, Options, Hide | 끝이 Options, Hide. Hide가 없는 머리글(DataGrip Files)은 원래 단추를 둔다 |
| 그 단추 줄의 빈 곳 누르기 | (보기가 둘일 때) Database Explorer가 접힌다 | 아무 일도 없다 |

Code OSS Outline은 편집기를 바꿀 때마다 나무를 새로 만든다. 그래서 Structure 안에서 마우스 단추를 누르는 때에 그 나무의 한 번 누르기 열기 값을 Navigate with Single Click에 맞춘다.

Database Explorer가 혼자이면 Code OSS가 숨긴 그 보기의 머리글을 다시 보이고(`headerVisible`), 위 머리글의 Code OSS 단추는 숨긴다. 보기 머리글은 이미 제목 없이 단추만 보이게 꾸며져 있었다.

## 시험

- `test/desktop-workbench-structure-view-options.test.js`: Structure 안을 누르면 나무가 한 번 누르기로 연다. Navigate with Single Click은 처음에 체크되어 있고, 누르면 체크가 빠지고 나무는 두 번 누르기로 돌아간다. Structure 밖을 누르면 나무를 건드리지 않는다.
- `test/desktop-workbench-split-top.test.js`: DataGrip 모드에서 Database Explorer가 혼자이면 그 보기 머리글이 보이고 왼쪽 영역에 `rb-database-explorer-row`가 붙는다. 단추 사이의 빈 곳을 누르면 접기가 막히고 단추는 그대로 눌린다. 다른 보기가 묶음에 들어오면 표시가 빠진다.
- `test/desktop-tool-header-ui.test.js`(브라우저): Hide가 보이는 머리글은 Code OSS의 global-actions를 숨기고 도구 창 단추는 둔다. Hide가 숨은 머리글은 global-actions를 둔다. `rb-database-explorer-row`가 붙은 영역은 위 머리글의 단추를 숨기고 Hide는 둔다.

## 남은 차이

- IntelliJ IDEA 모드 오른쪽 Database 도구 창은 아직 Code OSS 배치다.
- Terminal 머리글에 Code OSS의 Views and More Actions(…)가 Options 앞에 남아 있다.
- 원본은 초점을 가진 도구 창 머리글에만 단추를 보인다.

## 설치본 결과

빌드 48908752905(커밋 ea4eb81c)의 설치본을 1400×850 새 상태로 띄웠다. setup SHA-256은 `2ddc5e9249a4612e7e5603c42709b44fea6aee22afd0be2f11ec69aa062a6f4c`이다. `menu-observe-db-import`를 열고 `sort-probe.sql`(zeta, mid, alpha 표)을 연 뒤 Alt+7로 Structure를 Project 아래에 열었다.

| 확인 | 결과 |
| --- | --- |
| Structure의 `mid` 한 번 누르기 | 커서가 Ln 1에서 Ln 2로 간다. 초점은 왼쪽 영역에 남는다 |
| Structure의 `alpha` 한 번 누르기 | Ln 3으로 간다. 초점은 그대로 |
| Structure 머리글 Options(441,457) | 목록 430,467 261×289. Expand All, Collapse All, ✓Navigate with Single Click, Always Select Opened Element, Speed Search, View Mode, Move to, Resize, Remove from Sidebar. Navigate with Single Click 줄은 체크 줄이고 켜져 있다 |
| Navigate with Single Click을 눌러 끄기 | 다시 연 Options에서 체크가 빠져 있다 |
| 끈 뒤 `zeta` 한 번 누르기 | 커서가 Ln 3에 그대로 있다 |
| 끈 뒤 `zeta` 두 번 누르기 | Ln 1로 가고 `zeta` 줄이 골라진다 |
| Alt+F12로 연 Terminal 머리글 | powershell, New Terminal, Launch Profile…, Split Terminal, Kill Terminal, Views and More Actions…, Options for Terminal(1286,530), Hide(1316,530). Hide Panel(X)은 없다 |
| Database 모드 Database Explorer 위 머리글 | 제목, Options for Database Explorer(399,46), Hide(429,46)만 있다 |
| 그 아래 줄(y=79) | New, Open SQL Console, Open Dedicated Profile SQL Console, Refresh Connections, Show Query Results, Edit Database Connection, Search, Refresh Workspace and Schema, View Options, More Actions… |
| 그 줄의 빈 곳(350,88) 누르기 | Database Explorer가 접히지 않는다. 연결 줄이 그대로 보인다 |
| 그 줄의 View Options(213,88) | 연결한 MySQL이 없다는 안내 목록이 뜬다(전과 같음) |
