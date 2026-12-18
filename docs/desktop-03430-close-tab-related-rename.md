# Desktop 0.343.0 Close Active Tab, Related Symbol and DataGrip Rename

원본에서는 켜져 있는데 Rocketbrain에서는 꺼져 있던 주 메뉴 행 넷을 켰다. Window ▸ Active Tool Window ▸ Close Active Tab은 편집기에 포커스가 있을 때 마지막으로 쓴 도구 창에 작용하고, Hide Active Tool Window도 같은 창을 숨긴다. IntelliJ 모드의 Navigate ▸ Related Symbol…은 테스트에서 그 테스트가 다루는 클래스로 간다. DataGrip 모드의 Edit ▸ Refactor ▸ Rename…은 SQL 편집기에서 이름 바꾸기를 연다. 0.342.0 설치본에서 자동 import 힌트가 Alt+Enter를 받지 못한 문제도 고쳤다.

## 원본 기록

IntelliJ IDEA 2026.3 격리본의 관찰용 프로젝트에서 보았다. 기록은 `_local/qa-0343/observed.md`, 그림은 `orig-idea/pages-0340/cat*`, `rel*`, `rfu*`이다.

- 앞서 주 메뉴를 마우스만 올려 읽었을 때(편집기에 포커스, 도구 창 하나가 보임) Window ▸ Active Tool Window에서 Close Active Tab과 Hide Active Tool Window는 켜져 있고 Maximize Tool Window, Select Next Tab, View Mode, Move to 등은 꺼져 있었다. DataGrip도 같았다.
- 클래스 하나에서 Find Usages를 실행해 Find 창에 탭이 하나 생긴 뒤 편집기를 누르고 Close Active Tab을 실행하니 그 탭이 닫히고 Find 창이 사라졌다. 포커스는 편집기에 남았다.
- Project 창을 연 뒤 편집기를 누르고 Close Active Tab을 실행하니 Project 창이 숨었다. Project 창의 내용은 닫을 수 있는 탭이 아니다.
- 보이는 도구 창이 없을 때는 Close Active Tab과 Hide Active Tool Window가 꺼져 있었다.
- Project 창에 포커스가 있을 때 Close Active Tab은 아무것도 바꾸지 않았다. Find 창의 트리에 포커스가 있을 때는 탭을 닫았다.
- Project 창을 쓰고 편집기를 누른 뒤 Hide Active Tool Window를 실행하니 Project 창이 숨었다.
- Related Symbol…(Ctrl+Alt+Home)은 테스트가 아닌 클래스에서 캐럿 위에 빨간 "No related symbols" 알림을 띄웠다. 테스트 클래스에서는 Go to Test와 같은 클래스로 바로 갔다(테스트 안에서 그 클래스를 쓰지 않아도 이름으로 찾았다). 다룰 클래스가 셋인 테스트에서는 캐럿 아래에 "Choose Target" 목록이 열리고 회색 제목 "Tested classes" 아래에 "이름 (파일 이름)" 줄이 길이가 긴 이름부터 있었다. Find 단추는 없었다.
- DataGrip 2026.3에서 SQL 콘솔이 앞에 있을 때 Edit ▸ Refactor ▸ Rename…이 켜져 있었다(주 메뉴 기록 `_local/qa-0333/origmenu-dg.json`).

## 바뀐 것

| 자리 | 동작 |
| --- | --- |
| Window ▸ Active Tool Window ▸ Close Active Tab, Ctrl+Shift+F4 | 편집기에 포커스가 있으면 마지막으로 쓴 도구 창이 보이는 동안 켜진다. 그 창에서 고른 탭에 닫기 단추가 있으면 닫고, 없으면 창을 숨긴다. 도구 창에 포커스가 있을 때는 이전처럼 그 창의 탭을 닫는다 |
| Window ▸ Active Tool Window ▸ Hide Active Tool Window, Shift+Escape | 편집기에 포커스가 있으면 마지막으로 쓴 도구 창을 숨긴다. 편집기에 찾기 막대, 자동 완성, 매개변수 정보 같은 창이 떠 있으면 Shift+Escape는 그 창이 받는다 |
| Navigate ▸ Related Symbol…, 편집기 오른쪽 메뉴 Go To ▸ Related Symbol…, Ctrl+Alt+Home | Java 테스트에서 Go to Test와 같은 규칙으로 다루는 클래스를 찾는다. 하나면 바로 열고, 여럿이면 Choose Target 목록을 연다. 없거나 테스트가 아니면 캐럿에 "No related symbols"를 띄운다 |
| DataGrip Edit ▸ Refactor ▸ Rename… | SQL 편집기의 Shift+F6과 같은 이름 바꾸기를 연다. 이름을 바꿀 수 있는 편집기에서 켜진다 |

## 0.342.0 설치본에서 고친 것

0.342.0 설치본에서 힌트는 제자리에 떴지만, Query.sql을 먼저 보여 준 편집기에서 Imports.java로 바꾼 뒤 Alt+Enter를 누르니 Code OSS의 "No code actions available"이 떴다. Code OSS는 같은 편집기에서 파일이 바뀔 때마다 편집기 노드를 새로 그리는데, 힌트는 처음 만난 노드에서만 키를 들었다. Escape도 같았다. 이제 파일이 바뀔 때와 힌트를 다시 찾을 때마다 지금 보이는 노드에서 키를 듣는다.

## 원본과 다른 점과 내가 정한 것

- "마지막으로 쓴 도구 창"은 마지막으로 누르거나 포커스를 준 도구 창이다. 그 창이 숨겨졌으면 다른 창이 보여도 두 행은 꺼진다. 원본에서 그 경우는 보지 못했다.
- Hide Active Tool Window 행은 보이는 도구 창이 없을 때도 켜져 있다(눌러도 아무 일이 없다). 분리된 Run 창에서 Shift+Escape가 계속 되도록 그대로 두었다.
- Related Symbol…은 Java 파일에서만 켜진다. 다른 파일에서 원본이 무엇을 보여 주는지는 보지 않았다. 목록에서 고른 뒤의 동작은 Go to Test처럼 그 클래스를 연다고 보았다.
- Related Symbol의 Choose Target 목록은 Rocketbrain의 다른 목록과 같은 모양이며 너비가 원본보다 넓다.

## 시험

- `test/desktop-menu-commands.test.js`: 편집기에서의 Close Active Tab(탭 닫기, 창 숨기기, 보이는 창이 없으면 꺼짐).
- `test/desktop-keyboard-defaults.test.js`: 편집기의 Ctrl+Shift+F4와 Shift+Escape, 편집기 창들이 Shift+Escape를 먼저 받음.
- `test/java-create-test.test.js`: Related Symbol의 바로 열기, Choose Target 목록, "No related symbols".
- `test/desktop-target-list.test.js`: 목록의 회색 제목과 Find 단추 없는 머리.
- `test/desktop-import-hint.test.js`: 편집기가 새 노드로 다른 파일을 보여 준 뒤에도 Alt+Enter가 힌트의 클래스를 가져오고, 옛 노드의 키는 Code OSS가 받음.

## 설치본 결과

설치한 0.343.0(커밋 60abf5cb)에서 시험용 프로젝트로 확인했다.

- DataGrip 모드에서 Database Explorer를 누른 뒤 편집기를 누르고 Window ▸ Active Tool Window ▸ Close Active Tab을 누르니 Database Explorer가 숨었다. Hierarchy를 누른 뒤 편집기를 누르고 Ctrl+Shift+F4를 누르니 Hierarchy가 숨었다.
- Java 모드에서 Find Usages로 Find 탭을 만들고 Find 트리를 누른 뒤 편집기를 누르고 메뉴의 Close Active Tab을 누르니 Find 탭이 닫혔다.
- 다른 점: 같은 순서에서 Ctrl+Shift+F4는 Find 탭을 닫지 못했다. 편집기를 누르는 순간에는 포커스가 아직 Find 트리에 있어서 "도구 창이 활성"으로 기록되고, 포커스가 편집기로 넘어간 뒤 다시 계산하지 않아 편집기 쪽 키의 조건이 맞지 않았다. 내용에 포커스가 들어가지 않는 Hierarchy에서는 맞았다. 0.344.0에서 고친다.
- 다른 점: Database Output의 내용을 누른 뒤 편집기에서 Shift+Escape를 누르니 아무 일도 없었다. 그 내용은 웹뷰라 눌러도 마지막 도구 창으로 기록되지 않는다. 0.344.0에서 고친다.
- 다른 점: 원본은 마지막 Find 탭이 닫히면 Find 창이 사라졌는데, Rocketbrain에는 빈 Find 창이 남았다.
- 다른 점: 편집기에 포커스가 있을 때 Active Tool Window 아래의 Maximize Tool Window, Select Next Tab, Select Previous Tab, View Mode, Move to가 켜져 있었다. 원본에서는 꺼져 있었다. 0.343.0 전부터 있던 차이다.
- DataGrip 모드의 Query.sql에 `select b.id from big b;`를 쓰고 b에서 Edit ▸ Refactor ▸ Rename…을 누르니 b 위에 이름 바꾸기 칸이 열리고 두 b가 함께 표시되었다. Escape로 닫고 파일을 되돌렸다.
- Java 모드의 CalcTest에서 Ctrl+Alt+Home을 누르니 Calc.java로 갔다. Calc.java에서는 "No related symbols"가 떴다. 두 클래스를 다루는 JUnit 테스트 CartShelfTest에서는 Choose Target 목록이 "Tested classes" 머리와 함께 열렸고, Cart를 고르니 Cart.java가 열렸다.
- 다른 점: 그 목록이 Shelf, Cart 순서였다. 원본은 CalcFixesTest에서 CalcFixes, Calc, Fixes, SumsCalcChecks에서 Calc, Sums 순서였다. 낱말이 많은 이름이 먼저, 같으면 이름 순서로 보인다. Rocketbrain은 긴 이름을 먼저 두었다. Go to Test도 같은 순서를 쓴다.
- 앱을 켤 때 Query.sql을 보여 주던 편집기에서 Imports.java로 바꾼 뒤 힌트 위에서 Alt+Enter를 누르니 java.nio.file.Path가 import되었다(0.342.0에서 찾은 문제가 고쳐짐). 파일은 되돌렸다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 254개(꺼짐 65)다. 0.342.0보다 Java에서 Close Active Tab, Related Symbol…, Recent Find Usages, Last Edit Location이, Database에서 Close Active Tab, Rename…이 늘었다. 뒤의 둘은 이미 있던 기능인데 이번 확인 중에 검색과 편집을 한 뒤라 켜졌다. Test History 아래의 실행 다섯 줄을 한 행으로 세면 841행 가운데 672행, 79.9%다.
