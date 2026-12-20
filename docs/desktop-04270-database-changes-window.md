# Desktop 0.427.0: Database Changes 도구 창

DataGrip 모드에서 View ▸ Tool Windows ▸ Database Changes가 켜지고, 아래 영역에 Database Changes 도구 창이 열린다. 원본이 보인 빈 창처럼 왼쪽에 세로 도구 막대가 있고, 목록 자리에 "No differences"가 있다.

## 원본에서 본 것

DataGrip 2026.3의 격리 프로젝트 grid-observe에서 2026-12-20에 두 번 열어 보았다. 원본 사진에는 프로젝트 경로가 보여 싣지 않는다.

- View ▸ Tool Windows ▸ Database Changes를 누르자 편집기 줄 아래 아래 영역에 창이 가로 전체로 열렸다. 위쪽 도구 창 막대(Database Explorer, Database Output, Files, Agent Sessions, More)에는 단추가 더해지지 않았다. 창을 숨긴 뒤에도 같았다.
- 머리글은 이름 Database Changes, Options(⋮), Hide였다. Options 목록은 Speed Search(Ctrl+F or any symbol), 구분선, View Mode ▸, Move to ▸, Resize ▸, 구분선, Remove from Sidebar였고 Help는 없었다.
- 왼쪽 세로 도구 막대는 Show Diff(Ctrl+D, 꺼짐), 구분선, Group By(눈 모양), 구분선, Expand All(Ctrl+NumPad +, 꺼짐), Collapse All(Ctrl+NumPad -, 꺼짐)이었다.
- Group By는 제목 "Group By" 아래 표시된 줄 하나 Directory(Ctrl+Alt+P)를 보였다. 고르지 않고 Escape로 닫았다.
- 목록(Changes)은 비어 있고 가운데에 "No differences"가 있었다. 창을 열면 포커스가 목록으로 갔다.

## 바뀐 것

- desktop/workbench/rocketbrainDatabaseChangesWindow.ts(새 파일): 세로 도구 막대, Group By 목록, 빈 목록을 그린다.
- desktop/workbench/rocketbrainTitlebar.ts: DataGrip 모드의 아래 영역 도구 창 Database Changes를 더한다. 위쪽 막대에는 단추를 두지 않고, View ▸ Tool Windows와 More 목록에서 연다. 열면 목록에 포커스를 준다.
- desktop/workbench/rocketbrainToolWindowLayouts.ts: Database Changes의 Options 목록(Speed Search와 공통 줄, Help 없음).
- desktop/extension-profile.cjs: 아래 영역 컨테이너 rocketbrain-database-changes와 보기 rocketbrain.databaseChanges. IntelliJ IDEA 모드에는 없다.
- desktop/patch-workbench.cjs: 새 파일을 빌드에 넣는다.
- scripts/source-patch-manifest.cjs, scripts/verify-source-contributions.cjs, test/verify-source-contributions.test.cjs: 빌드가 확인하는 복사 파일 목록에 새 파일을 넣는다.
- desktop/workbench/rocketbrainWorkbench.css: 창의 모양.

## 원본과 다른 점과 내가 정한 것

- 원본에서 이 창에 무엇이 오르는지는 보지 못했다. Rocketbrain은 표에서 고친 값을 Submit 전까지 그 표에만 두므로 이 창은 늘 비어 있고 "No differences"를 보인다.
- Show Diff, Expand All, Collapse All은 원본처럼 꺼져 있다. 빈 목록이라 할 일이 없다.
- Group By의 Directory는 누르면 표시가 바뀌고 그 값을 기억한다. 목록이 비어 있어 보이는 것은 바뀌지 않는다. 원본에서는 누르지 않았다.
- Options의 Speed Search는 다른 창과 같이 Rocketbrain의 공통 처리를 따른다.

## 시험

- test/desktop-database-changes-window.test.js: 도구 막대의 네 단추와 꺼진 단추, 구분선, 빈 목록 문구, 막대와 목록의 자리, Group By 줄과 기억, 포커스.
- test/desktop-workbench-more-tool-windows.test.js: DataGrip More 목록의 Database Changes가 켜져 있고 아래 영역 창을 열며, 위쪽 막대에 단추가 더해지지 않는 것.
- test/desktop-workbench-switcher.test.js: DataGrip Switcher에 Database Changes가 D 키로 오는 것.
- test/desktop-extension-profile.test.js: 아래 영역 컨테이너와 보기의 조건.

## 설치본 결과

설치본 확인 전.
