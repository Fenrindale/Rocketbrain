# Desktop 0.456.0: Find, Build, TODO 창의 메뉴와 탭 고정

Find, Build, TODO 도구 창의 제목, Options(⋮) 버튼, 탭에서 여는 메뉴를 IntelliJ IDEA, DataGrip과 같은 행과 순서로 맞췄다. 탭을 고정할 수 있고, View Options에서 고른 것은 다음에 켤 때도 남는다.

## 원본에서 본 것

IntelliJ IDEA 2026.3(ps-observe의 Dates.java)과 DataGrip 2026.3(grid-observe)에서 2026-12-22에 보았다. Find, TODO, Problems, Notifications의 메뉴는 두 제품이 같았다.

### Find

- Options 메뉴: View Options ▸ (Navigate with Single Click, Sort Members Alphabetically, Open Results in New Tab), Speed Search, Close All, 탭이 둘 이상이면 Group Tabs, 그리고 모든 도구 창에 있는 행. 세 선택 항목은 처음에 꺼져 있다. 항목을 눌러도 메뉴는 열려 있다.
- 탭 메뉴: Close Tab, Close All Tabs, Close Other Tabs, Pin Tab, Select Next Tab, Select Previous Tab, 탭이 둘 이상이면 Show List of Tabs, 그 아래에 Options 메뉴의 행. 고정된 탭에서는 Pin Tab 자리에 체크 표시가 붙은 Unpin Tab이 나온다.
- 탭을 오른쪽 버튼으로 눌러도 선택된 탭은 바뀌지 않는다. 메뉴는 누른 탭에 관한 것이다.
- 고정된 탭에는 X 대신 핀이 있다. 핀을 누르면 고정이 풀리고 X가 돌아온다.
- 다음 검색은 선택된 탭의 결과를 바꾼다. 선택된 탭이 고정되어 있으면 다른 탭이 고정되어 있지 않아도 오른쪽에 새 탭을 연다.
- Close Other Tabs는 고정된 탭도 닫는다.
- Sort Members Alphabetically를 켜면 한 클래스 안의 메서드가 바로 이름 순서로 선다. 줄과 클래스의 순서는 그대로다.
- Open Results in New Tab은 Find Usages에만 듣는다. Find in Files 창의 같은 이름 확인란과는 따로다.

### Build

- Find와 같은 탭 메뉴다. View Options와 Help가 없다.

### TODO

- Options 메뉴: View Options ▸ (Navigate with Single Click, "Group By" 아래 Modules, Packages, 한 칸 들어간 Flatten View), Speed Search, Group Tabs, 모든 도구 창에 있는 행, Help.
- Navigate with Single Click은 세 탭이 함께 쓴다. Group By는 탭마다 따로다. Project 탭은 처음에 Packages가 켜져 있고 나머지 탭은 모두 꺼져 있다. Flatten View는 Packages가 켜져 있을 때만 고를 수 있다.

## 바뀐 것

- desktop/workbench/rocketbrainToolWindowLayouts.ts: 세 창과 Problems, Notifications의 메뉴 표. DataGrip 모드에는 Find, TODO, Notifications의 메뉴가 없었다.
- desktop/workbench/rocketbrainFindWindow.ts, rocketbrainFindConnect.ts: 탭 고정, View Options의 세 항목, 다음 결과가 들어갈 탭.
- desktop/workbench/rocketbrainBuildWindow.ts: 탭 메뉴의 명령. 고정된 탭의 핀은 이제 X 자리에 있고, 누르면 고정이 풀린다.
- desktop/workbench/rocketbrainGitDialogs.ts: 탭 메뉴를 연 탭을 기억하는 `createTabAim`.
- src/java/usage-results-view.js: Find Usages가 결과를 어느 탭에 넣을지 Find 창에 묻는다.
- src/db/todo-vscode.js, src/db/todo-webview.js: 탭마다 따로인 Group By와 Speed Search. 예전에 저장된 선택은 Project 탭의 것이 된다.
- Notifications 메뉴의 Clear All Notifications가 동작한다.

## 0.454.0 설치본에서 고친 것

- 내용이 긴 문서 창의 스크롤 막대가 밝은 색의 기본 모양이고 More 버튼을 가렸다. 이제 가늘고 어두운 막대이고 More 버튼 위에서 끝난다.
- 탭이 하나이거나 없는 도구 창에 포커스가 있을 때 Alt+왼쪽·오른쪽 화살표가 편집기 탭을 바꾸었다. 이제 원본처럼 아무 일도 하지 않는다. 탭이 둘 이상이면 전과 같이 그 도구 창의 탭을 바꾼다.
- 도구 창의 문서 페이지에서 모듈과 패키지의 표시를 네모에서 폴더 모양으로 바꾸었다.

## 0.455.0 설치본에서 고친 것

- Java에서 클래스, 필드, 메서드의 이름 앞에 있는 예약어(`class`, `enum`, `record`, `private`, `int` 등)에서도 Ctrl+Q와 마우스 문서 창이 그 선언의 문서를 보여 준다. 전에는 메서드 앞의 `public`이나 `static` 같은 말에서만 되었다. `package`는 그 패키지의 문서를 보여 준다. 매개변수, 레코드 구성 요소, 지역 변수의 자료형과 `return`, `import` 등에서는 뜨지 않는다. 원본(Dates.java, Flow3.java)에서 2026-12-22에 본 것과 같다.
- SQLite 콘솔에서 Ctrl+Q로 연 문서 창이 포커스를 받는다. DataGrip(console_17)과 같다. Escape를 누르면 편집기로 돌아가고, 창 안에서 Ctrl+Q를 누르면 도구 창에 열린다.

## 원본과 다른 점과 내가 정한 것

- Find와 TODO의 Navigate with Single Click은 이름대로 만들었다. 한 번 누르면 편집기가 그 자리를 보여 주고 포커스는 트리에 남는다. 원본의 Find에서는 숨은 화면에서 보낸 클릭으로 차이를 보지 못했다.
- TODO의 Speed Search 상자는 트리의 위쪽 끝에 겹쳐 뜬다. Find와 Build에서는 트리 바로 위에 뜬다.
- 원본 IntelliJ IDEA의 TODO에는 Changes 탭이 하나 더 있다. 아직 없다.
- Group Tabs, View Mode, Remove from Sidebar, Help, Mark All Notifications as Read, Notifications의 Find…, Problems의 Options에 있는 세 선택 항목은 꺼져 있다.
- Clear All Notifications는 알림이 없을 때도 켜져 있다. 원본에서 확인하지 않았다.
- 원본은 메서드 호출의 괄호 안, 이름이 아닌 자리에서 Ctrl+Q를 누르면 불린 메서드의 문서를 보여 준다. 아직 없다.
- `package a.b;`처럼 이름이 여러 마디일 때 `package`에서 전체 이름의 문서를 보여 준다. 원본에서는 한 마디인 패키지만 보았다.

## 시험

- test/desktop-tool-window-menus.test.js: 두 모드에서 다섯 창의 행, 순서, 표시, 누를 때의 명령.
- test/desktop-find-window.test.js, test/desktop-build-window.test.js: 고정, 누른 탭과 선택된 탭, 다음 결과가 들어가는 탭, 정렬, 한 번 누르기.
- test/java-usage-results-view.test.js: Find Usages의 결과가 들어가는 탭.
- test/datagrip-todo-vscode.test.js, test/desktop-todo-window-layout.test.js: 탭마다 따로인 Group By, 예전 선택, Speed Search.
- test/desktop-menu-commands.test.js, test/desktop-keyboard-defaults.test.js: 고정된 탭 닫기, Alt+왼쪽·오른쪽 화살표.
- test/desktop-java-documentation.test.js: 긴 문서 창의 스크롤 막대와 More 버튼.
- test/java-documentation-page.test.js, test/code-information-popup.test.js: 예약어가 가리키는 선언.
- test/source-documentation.test.js: 콘솔의 문서 창이 받는 포커스.

## 설치본 결과

0.456.0 설치본을 받아 설치하고 눌러 봤다(2026-12-22).

- Java 모드(qa-0306/again의 Calc.java): Alt+F7로 연 Find 창에서 Options와 탭 메뉴의 행과 순서가 원본 기록과 같았다. 탭이 하나면 Show List of Tabs와 Group Tabs가 없고, 둘이면 있었다. View Options에서 하나를 눌러도 메뉴는 열려 있었다.
- `label`의 탭을 고정하고 `add`를 찾자 오른쪽에 새 탭이 생겼다. 고정된 탭에는 X 대신 핀이 있었고, 핀을 누르자 X로 돌아왔다. 선택되지 않은 탭을 오른쪽 버튼으로 눌러도 선택된 탭은 그대로였다. 그 메뉴의 Close Other Tabs는 누른 탭만 남겼다.
- Open Results in New Tab을 켜자 다음 Find Usages가 둘째 탭에 열렸다. Navigate with Single Click을 켜고 결과를 한 번 누르자 편집기에 Figure.java의 그 줄이 나왔고 포커스는 트리에 남았다.
- 탭이 둘일 때 Alt+왼쪽·오른쪽 화살표가 Find 창의 탭을 바꾸었다. 탭이 하나인 Find 창과 Problems 창에서는 아무 일도 없었고 편집기 탭도 그대로였다.
- Ctrl+F9로 빌드한 뒤 Build Output 탭에서도 고정, 핀 누르기, Close Tab이 되었다.
- TODO: Current File 탭에서 Modules를 켜도 Project 탭의 표시는 Packages 그대로였다. Speed Search에 `sw`를 치자 글자가 든 줄로 갔다. 한 번 눌러 이동하기도 되었다.
- `class`와 메서드 앞의 `int`, `public`에서 Ctrl+Q가 그 선언의 문서를, `package`에서 패키지의 문서를 보여 주었다. `return`에서는 뜨지 않았다. String의 긴 문서에서는 가는 스크롤 막대가 More 버튼 위에서 끝났다.
- DataGrip 모드(qa-0403/dg): console [local.sqlite]의 `lamp`에서 Ctrl+Q를 누르자 포커스가 문서 창으로 갔고, Escape를 누르자 편집기로 돌아왔다. 창에서 Ctrl+Q를 한 번 더 누르자 Documentation 도구 창에 열렸다. TODO와 Find 창의 메뉴도 기록과 같았다.
- Sort Members Alphabetically는 켜지는 것만 보았다. 순서가 바뀌는 것은 시험에서 확인했다.
- 원본과 다른 점: DataGrip 모드의 SQL 편집기에서 Alt+F7이 Find 창을 열지 않는다. 편집기 안의 작은 창에 결과를 보여 주고, 콘솔에 한 번만 나오는 표에서는 "No references found"라고 한다. 원본은 Find 창에 연다. 0.458.0에서 만든다.
- 원본과 다른 점: DataGrip 모드에서 상태 표시줄의 종을 누르면 Notifications 도구 창이 아니라 오른쪽 아래의 작은 목록이 열린다.
- 주 메뉴의 켜진 행은 Java 425개(꺼짐 102), Database 255개(꺼짐 62)다. 두 모드를 합친 켜진 행은 676개로, 원본 메뉴 행 841개의 80.4%다.
