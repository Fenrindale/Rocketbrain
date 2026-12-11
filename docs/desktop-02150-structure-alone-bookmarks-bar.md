# Desktop 0.215.0 혼자 남은 Structure 머리글과 Bookmarks 막대 단추

0.215.0에서는 두 가지를 원본에 맞췄다.

- 위 도구 창을 숨겨 혼자 남은 Structure의 머리글도 나뉜 칸 머리글처럼 View Options, Options를 가진다. Code OSS Outline 단추는 숨긴다.
- IntelliJ IDEA 모드에서 Bookmarks를 한 번 열면 왼쪽 막대 Structure 아래에 Bookmarks 단추가 생긴다.

## 원본 기록

- 0.174.0 기록(`desktop-01740-tool-window-bar.md`): 새 프로필의 IntelliJ IDEA 2026.3 왼쪽 위 막대는 Project, Agent Sessions, Structure, More였다. Bookmarks 단추는 없었다.
- 2026-12-12 같은 원본에서 Bookmarks를 연 뒤 읽은 막대(`orig-idea/tree-structure-0213.json`): Project 8,41, Agent Sessions 8,81, 구분선 8,121, Structure 8,132, Bookmarks 8,172, More 8,212. Bookmarks는 연 뒤부터 Structure 아래에 남는다.
- 혼자 남은 Structure의 원본 머리글은 나뉜 때와 같은 Structure 머리글이다(0.214.0 기록: View Options, Options, Hide).

## 바꾼 것

| 부분 | 0.214.0 | 0.215.0 |
| --- | --- | --- |
| 혼자 남은 Structure 머리글 | Code OSS Collapse All, More Actions..., Rocketbrain Options | View Options, Options. View Options는 나뉜 칸과 같은 목록을 연다. Project나 Files가 다시 위에 오면 View Options 단추는 숨는다 |
| IntelliJ IDEA 왼쪽 막대 | Project, Structure, (Git 프로젝트면) Commit | Bookmarks를 연 적이 있는 프로젝트에서는 Structure 다음에 Bookmarks. 열지 않았으면 이전과 같다 |
| Bookmarks 막대 단추 누르기 | 해당 없음 | 열려 있으면 Bookmarks만 닫는다(Project는 그대로). 닫혀 있으면 Project 아래 절반에 연다 |

Bookmarks를 연 적이 있는지는 Run, Debug, Find처럼 프로젝트마다 저장한다.

## 시험

- `test/desktop-workbench-structure-view-options.test.js`: Project를 숨겨 Structure가 혼자 남으면 위 머리글의 Options 바로 앞에 View Options가 보이고, 누르면 같은 목록이 열린다. 왼쪽 영역에 `rb-structure-alone`이 붙어 Code OSS 단추가 숨는다. Project를 다시 열면 View Options가 숨고 표시도 빠진다.
- `test/desktop-workbench-split-top.test.js`: 처음 막대는 Project, Structure이고, Alt+2로 Bookmarks를 열면 Project, Structure, Bookmarks가 된다. Bookmarks 단추를 다시 누르면 Bookmarks만 닫히고 단추는 남는다.
- `test/desktop-workbench.test.js`: 막대 순서가 Project, Structure, Bookmarks, Commit이다.

## 남은 차이

- Agent Sessions 단추와 막대 구분선은 없다(0.174.0부터의 차이).
- Commit 단추가 Bookmarks 아래에 있다. 원본에서 Git 프로젝트의 Commit 자리는 기록하지 않았다.
- DataGrip 모드 막대에는 Bookmarks 단추를 두지 않았다.

## 설치본 결과

빌드 48893812755(커밋 b7b089e6)의 설치본을 1400×850 새 상태로 띄웠다. setup SHA-256은 `a023d6c29d28526557ba9a58fae085960d4580de80a4d6c4a455d80d5aeac993`이다.

| 확인 | 결과 |
| --- | --- |
| IntelliJ IDEA 모드, `sort-probe.sql`을 열고 Alt+7 뒤 Project 단추 | Structure가 49,75 437×737로 혼자 남는다. 위 머리글은 `Structure`, View Options(420,46 28×26), Options for Structure(450,46)다. 왼쪽 영역에 `rb-structure-alone`이 붙고 Code OSS 단추는 보이지 않는다 |
| 그 머리글의 View Options | 420,74 180×263에 SQL 목록(Sort: Alphabetically / Show: ✓DDL statements, ✓DML statements, ✓Other, ✓Select statements / Group: Group by type)이 열린다 |
| Project 단추를 다시 누름 | Project 368, Structure 369로 다시 나뉜다. 위 머리글 단추는 Project view 고르기와 Options for Project뿐이다 |
| 처음 막대 | Project 9,49, Structure 9,85. Bookmarks 단추는 없다 |
| Alt+2 | Project 368, Bookmarks 369로 나뉘고 막대에 Bookmarks 단추가 9,121에 생겨 눌린 상태다 |
| Bookmarks 단추 | Bookmarks만 닫혀 Project가 737이 되고 단추는 남는다. 다시 누르면 다시 나뉜다 |
| Database 모드, Alt+7 뒤 Files 단추 | Structure가 1055,75 339×737로 혼자 남고, 위 머리글은 View Options(1165,46), Options for Structure(1195,46)다 |

혼자 남은 Structure 머리글에는 원본의 Hide 단추가 없다. Project 같은 다른 도구 창 머리글도 아직 Hide가 없다.
