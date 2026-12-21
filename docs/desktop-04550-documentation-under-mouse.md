# Desktop 0.455.0: 마우스 아래의 문서 창, 데이터 소스가 붙은 SQL 파일의 Run

이름 위에 마우스를 잠깐 두면 Ctrl+Q와 같은 문서 창이 그 이름 아래에 뜬다. IntelliJ 모드에서는 Java 이름, DataGrip 모드에서는 SQLite 콘솔의 표와 열 이름에서 된다. 포커스는 편집기에 남아 있어 바로 이어서 쓸 수 있다.

SQL 파일에 데이터 소스를 붙이면 Run 메뉴의 Explain Plan과 Run이 꺼졌다. 이제 둘 다 쓸 수 있다.

## 원본에서 본 것

### 마우스 아래의 문서 창

IntelliJ IDEA 2026.3(ps-observe)과 DataGrip 2026.3(grid-observe의 SQLite 콘솔)에서 2026-12-22에 보았다. 둘이 같았다.

- 창의 모양과 내용은 Ctrl+Q의 창과 같다. 줄 바로 아래에 뜨고, 왼쪽 끝은 마우스에서 가장 가까운 글자 사이에 맞는다.
- 포커스는 편집기에 남는다.
- 같은 이름 안에서 움직이거나 창 안으로 들어가면 창이 그대로 있다. 다른 이름으로 가면 그 이름의 창으로 바뀐다. 이름과 창에서 멀어지면 닫힌다.
- 편집기에서 아무 키나 누르면 닫힌다. Ctrl+Q를 누르면 캐럿이 있는 이름의 창이 새로 뜨고 포커스가 그 안으로 간다.
- `select` 같은 예약어에서는 뜨지 않는다.

### 데이터 소스가 붙은 SQL 파일

DataGrip에서 intent.sql [observe.sqlite]로 보았다.

- Run 메뉴에서 Execute, Explain Plan, Run 'intent.sql'이 모두 켜져 있다.
- "Create Run Configuration: 'intent.sql'" 창은 Script files에 그 파일이 들어 있고 Target data source는 비어 있다. "Error: No configured target data sources"가 보인다. 파일에 붙은 데이터 소스를 실행 구성이 가져다 쓰지 않는다. 데이터 소스가 없는 파일과 같다.

## 바뀐 것

- desktop/workbench/rocketbrainJavaDocumentation.ts: 마우스 아래에 뜬 창을 지켜보는 `watchDocumentationMouse`. 두 모드가 함께 쓴다.
- desktop/workbench/rocketbrainDocumentation.ts: 마우스 아래의 이름에 문서가 있으면 편집기의 설명 창 대신 이 창을 띄운다. 문서가 없으면 전과 같은 설명 창이 뜬다.
- src/java/code-information-vscode.js: 마우스 아래 이름의 페이지를 주는 명령 `rocketbrain.java.documentationUnderMouse`. 마우스가 다른 곳으로 가면 앞의 물음을 그만둔다.
- src/db/sql-run-configurations-vscode.js, src/database-workbench.js: 데이터 소스가 붙은 파일도 실행 구성을 만들고 실행한다. 콘솔은 전과 같이 되지 않는다.
- package.json, desktop/workbench/rocketbrainTitlebarMenu.ts: Explain Plan, Run Current File, Modify Run Configuration…이 켜지는 조건.

## 원본과 다른 점과 내가 정한 것

- 경고나 오류가 있는 이름에서는 전과 같이 편집기의 설명 창에 문제와 설명이 함께 나온다. 원본은 한 창에 경고와 새 문서를 함께 보여 준다.
- 마우스가 창으로 가까워지는 동안에는 창을 닫지 않는다. 멀어지기 시작하고 0.2초가 지나면 닫는다. 이 시간은 내가 정했다.
- 창 안을 한 번 누르면 포커스가 창으로 가고, 그때부터는 마우스가 떠나도 닫히지 않는다. 원본에서 확인하지 않은 동작이다.
- 창 밖에서 마우스 휠을 돌리면 닫는다. 이것도 원본에서 확인하지 않았다.
- MySQL과 MariaDB 콘솔의 이름, Kotlin 이름은 아직 편집기의 설명 창을 쓴다.

## 시험

- test/desktop-documentation-options.test.js: 창의 자리, 포커스, 같은 이름과 다른 이름, 멀어질 때와 키와 휠, 창에 포커스가 있을 때, 문제가 있는 이름, SQL 콘솔.
- test/code-information-popup.test.js: 마우스 아래 이름의 페이지와 그 링크, 앞의 물음을 그만두는 것.
- test/sql-run-configurations.test.js, test/run-menu-by-sql-editor.test.js, test/db-attached-file-toolbar.test.js: 데이터 소스가 붙은 파일의 실행 구성과 메뉴 조건.

## 설치본 결과

0.455.0 설치본을 받아 설치하고 눌러 봤다(2026-12-22).

- Java 모드(qa-0306/again의 Calc.java): `add` 위에 마우스를 두자 잠시 뒤 줄 바로 아래에 문서 창이 떴다. 창의 왼쪽 끝은 마우스에서 가장 가까운 글자 사이에 맞았고, 포커스는 편집기에 남았다. 이름 안에서 움직이거나 창 안으로 들어가면 그대로 있고, 멀어지거나 화살표 키를 누르면 닫혔다. 창이 떠 있을 때 Ctrl+Q를 누르자 캐럿이 있는 이름의 창이 새로 떴고 포커스가 그 안으로 갔다.
- `return` 위에서는 뜨지 않았다. `public static int add`의 `public`에서는 add의 문서가 떴다. 원본에서 다시 확인하니 원본도 그렇다.
- DataGrip 모드(qa-0403/dg): console [local.sqlite]의 표 `lamp`와 열 `room`에서 같은 창이 떴고, 다른 이름으로 가자 그 이름의 창으로 바뀌었다. `select` 위에서는 뜨지 않았다.
- 데이터 소스가 붙은 notes.sql [local.sqlite]에서 Run 메뉴의 Explain Plan과 Run 'notes.sql'이 켜져 있었다. Explain Plan을 누르자 Database Output의 Query Plan 탭에 계획이 나왔다.
- 원본과 다른 점: `class Calc`의 `class`와 필드 앞의 `int` 같은 말에서는 문서가 뜨지 않는다. 원본은 그 클래스나 필드의 문서를 보여 준다. 0.456.0에서 고친다.
- 원본과 다른 점: SQL 콘솔에서 Ctrl+Q로 연 창이 포커스를 받지 않는다. 원본은 포커스가 창 안으로 간다. 0.456.0에서 고친다.
- 주 메뉴의 켜진 행은 Java 425개(꺼짐 102), Database 255개(꺼짐 62)다. 두 모드를 합친 켜진 행은 676개로, 원본 메뉴 행 841개의 80.4%다.
