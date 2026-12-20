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

## 0.426.0 설치본에서 고친 것

0.426.0 설치본은 Endpoints 창을 오른쪽 막대의 좁은 너비(약 255px)로 열었다. 그 너비에서 원본과 다른 네 가지가 보였다.

- "Add OpenAPI specifications" 링크가 둘레 글자와 같은 회색이었다. Git 창 단추들에 부모 글자색을 주는 공통 규칙이 링크 색보다 앞섰기 때문이다. desktop/workbench/rocketbrainWorkbench.css에서 링크와 거르개 단추, 아래 탭의 선택자에 .rb-gitw를 더해 제 색을 지키게 했다. 이제 링크는 아래 도움말 링크와 같은 링크 색이다.
- 아래 탭 HTTP Client가 두 줄로 꺾였다. 탭은 이제 줄을 바꾸지 않고, 자리가 모자라면 탭 줄 오른쪽 끝에서 잘린다.
- 눈 모양 단추가 오른쪽 끝에서 잘렸다. 거르개 단추가 줄어들 수 있게 해 눈 모양 단추가 늘 줄 안에 남는다.
- 아래 안내 "Select HTTP endpoints to view HTTP requests"가 왼쪽 끝에 붙었다. 이제 가운데 맞춤이고, 위의 빈 목록 안내와 함께 양옆에 여백을 둔다.
- 창의 너비는 오른쪽 막대의 공통 너비를 그대로 따른다. 원본은 이 창을 화면의 약 3분의 1 너비로 열었지만, 창마다 다른 너비를 기억하는 일은 이번에 하지 않았다.
- test/desktop-endpoints-window.test.js: 256px 너비에서 링크 색이 둘레 글자와 다르고 도움말 링크와 같은 것, 탭이 한 줄인 것, 눈 모양 단추가 줄 안에 있는 것, 아래 안내가 가운데 맞춤인 것.

## 설치본 결과

Windows 설치본 0.427.0(커밋 5db44d1e)을 프로필 s160으로 띄워 DataGrip 모드의 Database Changes 창과 IntelliJ IDEA 모드의 고친 Endpoints 창을 확인했다.

- DataGrip 모드(qa-0404/ps 폴더): View ▸ Tool Windows와 위쪽 막대의 More 목록에 Database Changes가 켜진 줄로 있었다. View ▸ Tool Windows ▸ Database Changes를 누르자 아래 영역에 창이 가로 전체로 열렸고 포커스가 목록(Changes)으로 갔다. 위쪽 도구 창 막대에는 단추가 더해지지 않았다.
- 왼쪽 세로 도구 막대는 Show Diff(Ctrl+D, 꺼짐), 구분선, Group By, 구분선, Expand All(Ctrl+NumPad +, 꺼짐), Collapse All(Ctrl+NumPad -, 꺼짐)이었고, 목록 가운데에 "No differences"가 있었다. 아래 영역이 낮아 세로 막대의 아래 두 단추는 화면 밖에 있었다.
- Group By는 제목 "Group By" 아래 표시된 Directory(Ctrl+Alt+P) 한 줄을 보였다. Escape로 닫았다.
- 머리글 Options 목록은 Speed Search(Ctrl+F or any symbol), 구분선, View Mode, Move to, Resize, 구분선, Remove from Sidebar였고 Help는 없었다. 원본과 같다.
- 0.426.0에서 고친 것: IntelliJ IDEA 모드의 Endpoints 창을 같은 좁은 너비로 다시 열었다. "Add OpenAPI specifications"가 아래 도움말 링크와 같은 링크 색이 되었고, HTTP Client 탭이 한 줄에 들어갔으며, 눈 모양 단추가 줄 안에 남았고, 아래 안내가 가운데에 왔다. 자리가 모자란 Documentation과 Examples 탭은 탭 줄 오른쪽 끝에서 잘린다.
- 주 메뉴 세기는 IntelliJ IDEA 424/102, DataGrip 256/63이다(합계 676). DataGrip에서 View ▸ Tool Windows ▸ Database Changes가 켜진 줄이 되었고, 대신 Window ▸ Active Tool Window ▸ Hide Bottom Tool Windows가 꺼진 줄로 세어졌다. 전수 확인 전에 아래 영역 창을 숨겨 둔 탓으로, 아래 영역에 창이 열려 있으면 켜지는 줄이다. 원본에서 켜져 있고 우리 것이 꺼진 줄은 IntelliJ IDEA 36개, DataGrip 26개다.
- 주 메뉴의 켜진 행은 Java 424개(꺼짐 102), Database 256개(꺼짐 63)다. 두 모드를 합친 켜진 행은 676개로, 원본 메뉴 행 841개의 80.4%다.
