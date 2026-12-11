# Desktop 0.205.0 Switcher

0.205.0에서는 Ctrl+Tab을 누르면 원본 IntelliJ IDEA와 DataGrip처럼 창 가운데에 Switcher가 열린다. 왼쪽에는 도구 창이 바로가기 글자와 함께, 오른쪽에는 최근 파일이 나오고, 아래쪽에 고른 항목의 위치가 보인다. 전에는 화면 위쪽 빠른 선택 상자에 편집기와 도구 창이 한 목록으로 나왔다.

## 원본 기록

DataGrip 2026.3과 IntelliJ IDEA 2026.3을 격리한 설정, 1400×992 창에서 Switcher 동작(`/action?id=Switcher`)으로 열어 관찰했다.

DataGrip(`orig-dg/switcher-0205.png`):

- 창 가운데 500×443 팝업이다. 위쪽 42px 줄에 `Switcher` 제목이 있다.
- 왼쪽 `Tool windows` 목록(195px): 0 Terminal Alt+F12, 1 Database Explorer Alt+1, 2 Agent Sessions Alt+2, 4 Files Alt+4, 6 Problems Alt+6, 7 Structure Alt+7, 8 Database Output Alt+8, 9 Version Control Alt+9, B Bookmarks, C Coverage, D Database Changes, N Notifications, S Services, T TODO. 그 아래 `Recent Locations Ctrl+Shift+E`.
- 오른쪽 `Files` 목록(304px)이 포커스를 받는다: console [observe.sqlite](현재 편집기), people(선택), observe.sql.
- 아래쪽 31px 줄에 고른 항목의 위치 `tables in main [observe.sqlite]`가 나온다.

IntelliJ IDEA(`orig-idea/switcher-0205.png`):

- 창 가운데 500×419 팝업이다.
- 왼쪽: 0 Terminal Alt+F12, 1 Project Alt+1, 2 Agent Sessions Alt+2, 6 Problems Alt+6, 7 Structure Alt+7, 8 Services Alt+8, 9 Version Control Alt+9, B Bookmarks, C Coverage, E Endpoints, M Maven, N Notifications, T TODO, Recent Locations Ctrl+Shift+E.
- 오른쪽: pom.xml (menu-observe)(선택), App.java. 아래쪽은 고른 파일의 폴더 경로다.

두 원본 모두 Escape로 닫았다.

## 바꾼 것

| 부분 | 0.204.0 | 0.205.0 |
| --- | --- | --- |
| Ctrl+Tab | 화면 위쪽 빠른 선택 상자 | 창 가운데 500px Switcher, 제목 줄 `Switcher` |
| 도구 창 | 편집기 아래 한 목록 | 왼쪽 목록. 원본 순서와 바로가기 글자, 단축키. Rocketbrain에 없는 도구 창은 빠진다 |
| 파일 | 편집기 목록 | 오른쪽 목록, 최근 순서. 이전 파일이 선택된다. 도구 창에 포커스가 있으면 첫 파일 |
| 아래쪽 | 없음 | 고른 파일의 폴더, 또는 편집기 설명 |
| 키보드 | 빠른 선택 상자 | Ctrl+Tab으로 다음 행, Ctrl을 떼면 연다. 위·아래로 이동(끝에서 돌아감), 왼쪽·오른쪽으로 목록 바꾸기, 바로가기 글자로 도구 창 열기, Enter로 열기, Escape로 닫기 |
| Recent Locations | 없음 | 왼쪽 목록 아래 행, 누르면 Recent Locations |

## 시험

- `test/desktop-workbench-switcher.test.js`: DataGrip 도구 창 행과 바로가기·단축키, 파일 목록과 이전 파일 선택, 아래쪽 위치, 화살표 이동과 목록 바꾸기, 가운데 위치, Enter로 열기, Escape로 닫기, Recent Locations 행.
- `test/desktop-workbench.test.js`: IntelliJ IDEA 모드의 도구 창 행, Ctrl을 떼면 이전 파일 열기, Ctrl+Tab으로 다음 파일, 바로가기 `1`로 Project 열기, Remove from Sidebar로 뺀 Project가 빠지는 것.

## 남은 차이

- 원본은 고른 파일 행 오른쪽 끝에 오른쪽 분할로 여는 아이콘이 있다. Rocketbrain에는 아직 없다.
- 파일 행 아이콘은 파일 종류와 상관없이 같다.
- IntelliJ IDEA 원본은 현재 편집기가 두 번째 행에 있고 첫 행이 선택되어 있었다. DataGrip 원본처럼 이전 파일을 고르는 쪽으로 맞췄다. 왜 다른지는 아직 모른다.
- 원본에서 Ctrl을 누른 채 Tab을 누르는 동작은 관찰 도구로 재현하지 못했다. Ctrl+Tab과 Ctrl 떼기는 Rocketbrain 기존 동작을 이어받았다. 0.207.0에서 원본 Ctrl+Tab을 기록했다. Ctrl+Tab으로 연 원본 Switcher는 단축키와 Recent Locations 행이 없고, Ctrl을 떼면 고른 항목을 연다([desktop-02070-switcher-quick.md](desktop-02070-switcher-quick.md)).

## 설치본 결과

빌드 48817967042(커밋 a1198630)의 설치본을 1400×850 새 상태로 띄워 DataGrip 모드로 두고 `observe.sql`, `md-probe.md`를 열었다. setup SHA-256은 `528ece030031f560115c7220dddacdebf2fde5000bc045b7655987a1af8621d8`이다.

| 확인 | 결과 |
| --- | --- |
| Ctrl을 누른 채 Tab | 450,253 500×350 Switcher가 가운데에 열린다. 제목 `Switcher`, 왼쪽에 `0 Terminal Alt+F12`, `1 Database Explorer Alt+1`, `4 Files Alt+4`, `6 Problems Alt+6`, `7 Structure Alt+7`, `8 Database Output Alt+8`, `9 Version Control Alt+9`, `N Notifications`, `S Services`, `T TODO`, `Recent Locations Ctrl+Shift+E`, 오른쪽에 두 파일, 이전 파일이 선택되고 아래쪽에 폴더 경로가 나온다 |
| Ctrl 떼기 | 고른 파일이 열리고 Switcher가 닫힌다 |
| Ctrl을 누른 채 Tab 두 번, Escape | 선택이 처음 파일로 돌아가고, Escape로 아무것도 열지 않고 닫힌다 |
| ←, ↓, ↑, → | 같은 높이의 도구 창 행으로 가고, 위아래로 움직이고 끝에서 돌고, 파일 목록으로 돌아온다 |
| 바로가기 `0` | Terminal이 열린다 |
| TODO 행에서 Enter | TODO 창이 열린다 |
| Recent Locations 행 누르기 | Recent Locations 팝업이 열린다 |

화면은 `s48-db/shots/switcher-db-0205.png`, `switcher-recent-0205.png`에 남겼다.

설치본에서 찾은 것:

- 터미널에 초점이 있으면 Ctrl+Tab이 셸로 가서 Switcher가 열리지 않는다. 원본 IntelliJ IDEA 터미널에서는 Ctrl+Tab이 Switcher를 연다(Ctrl+E와 Ctrl+Shift+E는 셸로 간다). 0.206.0에서 고친다.
- 이 설치본에서는 Agent Sessions, Bookmarks, Coverage, Database Changes 행이 없다. 이 도구 창을 여는 명령이 없는 모드에서는 행을 빼기 때문이다. 원본 DataGrip Switcher에는 이 행들이 있다.
- 새로 설치한 폴더를 처음 띄울 때 확장 호스트가 2분 41초 뒤에 떴다. 그동안 Database 모드 전환이 되지 않았다. 0.203.0 설치본에서도 32초 늦게 떴다.
