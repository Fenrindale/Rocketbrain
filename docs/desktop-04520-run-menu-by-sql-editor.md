# Desktop 0.452.0: SQL 편집기를 따르는 Run 메뉴

DataGrip 모드의 Run 메뉴가 앞에 있는 SQL 편집기를 따른다. 데이터 소스가 없는 SQL 파일에서는 Execute to File, Explain Plan, Full-Text Search…가 빠지고, 데이터 소스가 붙은 파일과 쿼리 콘솔에는 Import Data from File(s)…가 맨 아래에 생긴다. Execute to File은 캐럿이 문장 위에 있을 때만 나온다. SQL 편집기의 오른쪽 클릭 메뉴에서도 같다.

0.450.0 설치본에서 찾은 Documentation 도구 창의 두 문제도 고친다. SQLite 콘솔에서 캐럿을 따라가지 않던 것과, 탭 단축키가 듣지 않던 것이다.

## 원본에서 본 것

DataGrip 2026.3의 격리 프로젝트 grid-observe에서 2026-12-21에 보았다. 메뉴는 마우스를 올려 열어 읽기만 했다. 행을 누른 것은 Import Data from File(s)… 한 번뿐이고, 뜬 파일 창은 취소했다.

- 데이터 소스가 없는 파일(Generic SQL인 cte.sql, 방언이 MySQL인 notes.sql): Execute, 구분선, Run '파일', Edit Configurations…, 구분선, Compare Schema Structure(꺼짐), 구분선, Compare Data. 꺼진 행으로 남지 않고 빠진다.
- 데이터 소스가 붙은 파일(intent.sql, observe.sqlite): Execute, Execute to File, 구분선, Explain Plan, 구분선, Run '파일', Edit Configurations…, 구분선, Compare Schema Structure(꺼짐), 구분선, Compare Data, Full-Text Search…, 구분선, Import Data from File(s)….
- 쿼리 콘솔(second.sqlite의 console_17): 위와 같지만 Run '파일'이 없다. 캐럿이 문장 밖에 있으면 Execute to File도 없다.
- 콘솔의 글은 `select id, label from crate`, 다음 줄의 `;`, 빈 줄들이었다. 캐럿이 문장의 처음과 끝(27번째 글자 뒤)까지에 있으면 Execute to File이 나왔고, `;` 앞과 그 뒤의 빈 줄에서는 나오지 않았다. 글 전체를 고르고 캐럿이 처음에 있을 때도 나왔다.
- 콘솔의 오른쪽 클릭 메뉴도 문장 위에서는 Explain Plan, Execute, Execute to File이었고, 빈 줄에서는 Execute to File이 없었다.
- Import Data from File(s)…는 "Select Path"라는 제목의 Windows 파일 창을 열었다. 원본의 파일 창은 취소만 하기로 했기 때문에, 파일을 고른 다음 어디로 가져오는지는 보지 않았다.

## 바뀐 것

- desktop/workbench/rocketbrainTitlebarMenu.ts: DataGrip Run 메뉴에서 Execute to File, Explain Plan, Full-Text Search…는 데이터 소스가 없는 SQL 파일(rocketbrain.db.sqlFileToolbarActive)에서 숨는다. Run '파일'은 쿼리 콘솔에서 숨는다. 맨 아래에 구분선과 Import Data from File(s)…가 생겼고 데이터 소스가 붙은 파일과 쿼리 콘솔에서 보인다. Execute to File은 Run 메뉴와 편집기 메뉴에서 캐럿이 문장 위에 있어야 보인다.
- src/db/query-execution-settings.js: 캐럿이 문장 위에 있는지 알려 주는 caretOnStatement를 더했다. 문장의 첫 코드부터 마지막 코드까지이고, 끝의 `;`와 빈 줄은 들지 않는다.
- src/db/sql-refactoring-vscode.js: 캐럿이 움직일 때와 편집기를 오른쪽 클릭할 때 rocketbrain.sql.statementAtCaret 키를 함께 정한다.
- src/db/tree-objects-vscode.js, package.json: rocketbrain.db.tree.importIntoEditor 명령. "Select Path" 파일 창에서 고른 파일들을 Database Explorer의 Import Data from File(s)…와 같은 가져오기 창으로 넘긴다.

## 원본과 다른 점과 내가 정한 것

- 고른 파일은 앞에 있는 SQL 편집기의 데이터 소스로, 그 편집기가 일하는 스키마(SQLite는 main)로 간다. 원본에서 확인한 것이 아니라 내가 정했다. 가져오기 창에서 다른 곳으로 바꿀 수 있다.
- 파일을 여러 개 고를 수 있다. Database Explorer의 같은 행과 맞췄다.
- MySQL과 MariaDB 편집기에서 연결되지 않은 데이터 소스면 연결하라는 알림이 나온다. 그 밖의 엔진은 Database Explorer에서처럼 지원하지 않는다고 알린다.
- 문장 앞의 주석 위에서는 Execute to File이 나오지 않게 했다. 닫히지 않은 따옴표나 주석이 있으면 그 앞에 글이 있을 때 쓰고 있는 문장 위로 본다. 원본에서 확인하지 않았다.
- SQL이 아닌 편집기가 앞에 있을 때의 행은 이전 그대로 두었다. MySQL과 MariaDB 콘솔의 Run 메뉴는 원본에서 읽지 않았고 SQLite 콘솔과 같게 했다.

## 0.450.0 설치본에서 고친 것

- SQLite 콘솔에서 Auto-Update from Source가 켜져 있어도 Documentation 도구 창이 캐럿을 따라가지 않았다. 따라가는 코드는 연결 없이 알 수 있는 이름만 봤는데, SQLite의 이름은 데이터 소스에 물어봐야 한다. 이제 Ctrl+Q 창과 같은 명령에 물어서 같은 글을 보여 준다(src/db/sql-documentation-vscode.js).
  - 원본(DataGrip 2026.3, second.sqlite의 console_17, 2026-12-21)에서 확인했다. Documentation 도구 창에 `* crate`가 있을 때 화살표 키로 캐럿을 label로 옮기자 0.6초 안에 `* label`로 바뀌었다. 이름이 없는 줄로 옮기면 `* label`이 그대로 남았다.
  - 캐럿이 0.4초 머물면 묻는다. 이 시간은 내가 정했다. 답이 오기 전에 캐럿이나 글이 바뀌면 그 답은 버린다.
  - 이름이 아닌 곳에서는 보던 페이지를 그대로 둔다.
- 탭 메뉴에 보이는 Alt+Right, Alt+Left, Alt+Down, Ctrl+Shift+F4가 Documentation 도구 창의 탭에 듣지 않았다. 이 창의 탭은 웹 페이지 안에 그려져서 도구 창 탭 명령이 세지 못했다. 이제 도구 창이 탭 수를 알려 주고, 명령은 그 창의 탭 명령을 부른다. Java 모드와 DataGrip 모드가 같다. Window ▸ Active Tool Window의 탭 행도 함께 켜진다.
  - 원본(IntelliJ IDEA 2026.3, ps-observe의 Dates.java, 2026-12-21)에서 탭 셋을 두고 보았다. 도구 창에 포커스가 있을 때 Alt+Left와 Alt+Right는 탭을 돌아가며 골랐다. Alt+Down은 탭 이름이 든 목록을 첫 탭 바로 아래에 띄웠고, 보고 있는 탭이 골라져 있었다. DataGrip 2026.3에서 탭이 하나일 때는 Alt+Down이 목록을 띄우지 않았다.
  - 도구 창에서 누른 Ctrl+Shift+F4는 보고 있는 탭을 닫았다. 편집기에서 눌러도 보고 있는 탭을 닫았고, 마지막 탭이 닫히자 도구 창이 숨었다.
  - 탭 메뉴의 Show List of Tabs도 이 목록을 연다. 원본 목록은 이름 앞에 아이콘이 있지만 우리 목록은 보고 있는 탭에 체크 표시를 한다.

## 0.451.0 설치본에서 고친 것

- Keep This Documentation을 누른 뒤 캐럿만 옮겨도 새 `*` 탭이 열렸다. 원본(IntelliJ IDEA 2026.3, Dates.java, 2026-12-21)에서는 남겨 둔 탭만 있을 때 화살표 키로 캐럿을 옮겨도 새 탭이 열리지 않았고, Ctrl+Q를 두 번 누르면 열렸다. 이제 `*` 탭이 있을 때만 캐럿을 따라간다. 두 모드가 같다.

## 시험

- test/run-menu-by-sql-editor.test.js: 원본에서 확인한 캐럿 자리, 캐럿과 오른쪽 클릭을 따르는 키, 네 가지 편집기의 Run 메뉴 행.
- test/editor-menu-by-sql-editor.test.js: 편집기 메뉴의 Execute to File이 문장 위에서만 나온다.
- test/tree-objects.test.js: 가져오기가 편집기의 데이터 소스와 스키마로 간다. 데이터 소스가 없거나 연결되지 않았으면 알리고, 파일 창을 닫으면 아무것도 하지 않는다.
- test/sql-routine-refactoring.test.js, test/sql-subquery-cte.test.js: 새 컨텍스트 키를 시험 틀에 반영했다.
- test/sql-documentation.test.js: SQLite 콘솔에서 캐럿을 따라가는 것, 늦은 답을 버리는 것, Ctrl+Q 창과 같은 글을 만드는 것, 탭 수와 탭 목록.
- test/sql-documentation.test.js, test/code-information-popup.test.js: 남겨 둔 탭만 있을 때는 캐럿을 옮겨도 새 탭이 열리지 않는다.
- test/desktop-menu-commands.test.js: 도구 창 탭 명령이 Documentation 도구 창의 탭 명령을 부르고, 편집기에서 누른 Ctrl+Shift+F4가 탭이 있으면 탭을, 없으면 창을 닫는다.
- test/desktop-documentation-window-menus.test.js: 탭 메뉴의 Show List of Tabs가 켜져 있다.

## 설치본 결과

0.452.0 설치본을 받아 설치하고 눌러 봤다(2026-12-21, 2026-12-22).

- Run 메뉴(DataGrip 모드, qa-0403/dg): SQLite 콘솔에서는 Execute, Execute to File, Explain Plan, Edit Configurations…, Compare Schema Structure(꺼짐), Compare Data, Full-Text Search…, Import Data from File(s)…가 나왔다. 데이터 소스가 없는 cte.sql에서는 Execute, Run 'cte.sql', Edit Configurations…, Compare Schema Structure(꺼짐), Compare Data만 나왔다. 데이터 소스가 붙은 notes.sql에는 콘솔의 행에 Run 'notes.sql'이 더 있었다.
- 편집기의 오른쪽 클릭 메뉴는 캐럿이 문장 위에 있으면 Execute to File을 보이고, `;` 뒤에서는 숨겼다.
- Import Data from File(s)…를 누르면 "Select Path" 파일 창이 떴고, 표본 CSV를 고르자 `main [local.sqlite]`로 가져오는 창이 열렸다. 가져오기는 취소했다.
- SQLite 콘솔에서 캐럿을 lamp에서 room으로 옮기자 Documentation 도구 창이 `* lamp`에서 `* room`으로 따라왔다. Java 모드의 Calc.java에서도 `* add`가 `* twice`로 따라왔다.
- 두 모드에서 Keep This Documentation 뒤에 캐럿을 옮겨도 새 탭이 열리지 않았고, Ctrl+Q를 두 번 누르면 새 `*` 탭이 열렸다. Alt+Left, Alt+Right, Alt+Down의 탭 목록, Ctrl+Shift+F4가 도구 창의 탭에 들었다. 편집기에서 누른 Ctrl+Shift+F4는 마지막 탭을 닫고 도구 창을 숨겼다.
- 원본과 다른 점: 메인 메뉴의 Run ▸ Execute to File은 캐럿을 `;` 뒤로 옮겨도 남아 있다. 0.453.0에서 고친다.
- 원본과 다른 점: 0.449.0 이전에 저장한 배치를 쓰는 프로필에서 Java 모드의 Documentation이 도구 창 밖으로 빠져 아래쪽에 열린다. Options 버튼과 오른쪽 막대의 버튼도 없다. Move to로 오른쪽에 옮긴 뒤에 위의 Java 모드 확인을 했다. 0.453.0에서 고친다.
- 원본과 다른 점: 두 번째 Ctrl+Q 뒤에 포커스가 도구 창으로 간다. 원본은 편집기에 남는다. 아래쪽 도구 창의 Move to 메뉴는 창 밖으로 내려가고, Alt+Down의 목록은 늘 첫 탭에서 시작한다. 모두 0.453.0에서 고친다.
- 원본과 다른 점: 데이터 소스가 붙은 SQL 파일에서 Explain Plan과 Run '파일'이 꺼져 있다. 원본에서는 켜져 있다. 다음 버전들에서 다룬다.
- Java 모드 도구 창의 글은 여전히 서식 기호가 그대로 나온다. 0.454.0에서 다룬다.
- 켜진 메뉴 행은 0.451.0보다 3개 적다. 메뉴를 셀 때 앞에 둔 Query.sql은 데이터 소스가 없는 파일이라 Execute to File과 Full-Text Search…가 원본처럼 빠졌다. Close Active Tab은 시작한 뒤 도구 창을 한 번도 쓰지 않은 상태에서 세어서 꺼져 있었고, 도구 창을 쓴 뒤에는 켜진다.
- 주 메뉴의 켜진 행은 Java 425개(꺼짐 102), Database 254개(꺼짐 63)다. 두 모드를 합친 켜진 행은 675개로, 원본 메뉴 행 841개의 80.3%다.
