# Desktop 0.347.0 Editor, tab and gutter menu rows

편집기, 편집기 탭, 줄 번호 칸의 오른쪽 클릭 메뉴에서 꺼져 있던 행 중 주 메뉴에 이미 있는 동작을 이었다. 줄 번호 칸의 Configure Soft Wraps…는 원본처럼 Settings를 "Soft Wraps"로 찾은 상태로 연다.

## 원본 기록

- 행의 자리와 순서는 2026-12-10 기록(`docs/original-context-menus-20261210.md`)을 따른다.
- IntelliJ IDEA 2026.3 격리본에서 줄 번호 칸의 Configure Soft Wraps…를 누르니 Settings가 열렸다. 검색 칸에 "Soft Wraps"가 들어 있고 포커스도 그 칸에 있었다. Editor ▸ General이 골라져 있고, 그 쪽의 Soft Wraps 묶음 이름에 표시가 둘러져 있었다. 왼쪽 목록은 그 낱말이 들어 있는 쪽만 남았다(`_local/qa-0165-claude/orig-idea/pages-0340/g2.png`).
- 같은 자리의 Configure Gutter Icons…는 Editor ▸ General ▸ Gutter Icons 쪽을 검색 없이 열고, 포커스는 왼쪽 목록에 있었다(`g3.png`).
- 편집기 탭의 Configure Editor Tabs…는 Editor ▸ General ▸ Editor Tabs 쪽을 열었다(`g4.png`). 세 창 모두 Escape로 닫았다.

## 바뀐 것

- 편집기(두 모드): Show Context Actions, Folding ▸ Expand to Level ▸ 1~5, Folding ▸ Expand All to Level ▸ 1~5, Folding ▸ Expand Doc Comments, Open In ▸ Terminal이 동작한다.
- DataGrip 모드 편집기: Go To ▸ Navigation Bar, Explain Plan도 동작한다.
- 편집기 탭(두 모드): Open In ▸ Path Popup, Open In ▸ Terminal, Configure Editor Tabs…가 동작한다.
- 주 메뉴(두 모드): Window ▸ Editor Tabs ▸ Configure Editor Tabs…가 동작한다. 편집기 제목줄의 더보기 메뉴에 이미 있던 동작이다.
- 줄 번호 칸(두 모드): Configure Soft Wraps…, Appearance ▸ Show Line Numbers, Appearance ▸ Show Indent Guides, Configure Gutter Icons…가 동작한다.
- Settings를 열 때 검색할 낱말을 줄 수 있다. 그 낱말과 같은 묶음 이름이 쪽에 있으면 표시를 두르고 그 자리로 옮기며, 포커스는 검색 칸에 둔다.

## 원본과 다른 점과 내가 정한 것

- 묶음 이름의 표시는 둘레 선 하나로 했다. 원본의 색과 둥근 정도는 맞추지 않았다.
- 원본은 검색 낱말이 들어 있는 다른 칸의 글자에도 표시를 했는지 그림으로 가리지 못했다. Rocketbrain은 묶음 이름에만 둘렀다.
- 원본에서 이번에 이은 다른 행(접기 수준, Terminal, Path Popup, Navigation Bar, Explain Plan)은 주 메뉴에서 같은 이름의 행을 누른 기록을 따랐고, 오른쪽 클릭 메뉴에서 따로 누르지는 않았다.
- 아직 꺼져 있는 행: 편집기의 Copy as Plain Text, Implementation(s), Super Method, Edit as Table..., Extract Routine..., Subquery as CTE, Inline…, Safe Delete…, Run Current File, Modify Run Configuration…, Open in Associated Application, Compare with Clipboard, Send to Workspace Console, 탭의 Shorten Tab Titles, Override File Type, 줄 번호 칸의 Breakpoints Over Line Numbers와 Breadcrumbs 행들.

## 시험

- `test/desktop-workbench.test.js`: 줄 번호 칸의 두 Configure 행이 여는 Settings 쪽과 검색, Show Line Numbers, Show Indent Guides, 편집기의 Show Context Actions, Expand to Level, Open In ▸ Terminal, 탭의 Path Popup과 Configure Editor Tabs….
- `test/desktop-workbench-editor-general.test.js`: Soft Wraps로 찾아 연 Settings의 검색 칸, 포커스, 묶음 이름 표시.

## 설치본 결과

설치한 0.347.0(커밋 0e429627)에서 시험용 프로젝트의 Shape.java와 console_5로 확인했다.

- 줄 번호 칸의 Configure Soft Wraps…를 누르니 Settings가 Editor › General로 열렸다. 검색 칸에 "Soft Wraps"가 들어 있고 포커스도 그 칸에 있었으며, 왼쪽 목록은 Editor › General › Console만 남았다. Soft Wraps 묶음 이름에 표시도 둘러졌다.
- 다른 점: 쪽이 그 묶음 이름을 맨 위로 올리도록 움직여, 표시된 이름이 위의 제목 띠 아래에 가려졌다. 원본은 쪽을 움직이지 않고 둘째 묶음인 Soft Wraps를 그대로 보였다. 다음 판에서 이름이 보이지 않을 때만 쪽을 움직이고, 움직여도 제목 띠 아래에 서도록 고친다.
- Configure Gutter Icons…는 Editor › General › Gutter Icons 쪽을 검색 없이 열었고, 포커스는 왼쪽 목록에 있었다.
- Appearance ▸ Show Line Numbers는 줄 번호를 껐다. 줄 번호가 꺼진 뒤에는 그 칸이 없어져, 같은 메뉴를 중단점 칸에서 열어 다시 켰다. Show Indent Guides도 안내선을 껐다가 다시 켰다.
- 편집기 탭의 Configure Editor Tabs…는 Editor › General › Editor Tabs 쪽을 열었다. Open In ▸ Path Popup은 Shape.java에서 드라이브까지의 목록을 열었고 Escape로 닫았다. Open In ▸ Terminal은 그 파일의 폴더에서 새 터미널 탭을 열었다.
- 편집기의 Show Context Actions는 Alt+Enter와 같은 창("Introduce local variable")을 열었다. 동작을 계산하느라 3초쯤 걸려, 1.5초 뒤에 찍은 첫 그림에는 아직 없었다.
- Folding ▸ Expand All to Level ▸ 1은 클래스는 연 채 두 메서드 본문을 접었다. 접힌 level()은 Ctrl+NumPad +로 다시 폈다. Expand Doc Comments는 이 파일에 문서 주석이 없어 누르지 않았다.
- 편집기의 Open In ▸ Terminal도 그 파일의 폴더에서 새 터미널 탭을 열었다.
- 주 메뉴 Window ▸ Editor Tabs ▸ Configure Editor Tabs…도 Editor Tabs 쪽을 열었다.
- DataGrip 모드 console_5에서 Explain Plan을 누르니 캐럿이 UNION 안의 첫 SELECT에 있어 Statements 목록이 먼저 떴다. 문장 전체를 고르니 Database Output의 Query Plan 탭에 계획이 나왔다(질의는 실행하지 않음).
- Go To ▸ Navigation Bar는 포커스를 아래쪽 내비게이션 막대로 옮겼다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다. Configure Editor Tabs…는 이전 판에서도 켜진 행으로 세어져 있어 수가 그대로다.
