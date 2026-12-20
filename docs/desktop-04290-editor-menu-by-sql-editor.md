# Desktop 0.429.0: SQL 편집기 종류를 따르는 편집기 메뉴

DataGrip 모드에서 SQL 편집기를 오른쪽 클릭하면 나오는 메뉴가 편집기 종류를 따른다. 데이터 소스가 없는 프로젝트 SQL 파일, 데이터 소스가 붙은 프로젝트 SQL 파일, 쿼리 콘솔이 서로 다른 줄을 가진다.

## 원본에서 본 것

DataGrip 2026.3의 격리 프로젝트 grid-observe에서 2026-12-20에 보았다. 고른 것 없이 편집기를 오른쪽 클릭해 메뉴를 읽고 Escape로 닫았다. Change Dialect, Attach Data Source, Switch Data Source는 눌러서 뜬 목록만 보고 Escape로 닫았다. 아무것도 고르거나 실행하지 않았다.

- 데이터 소스가 없는 파일(cte.sql은 Generic SQL, notes.sql은 MySQL): Show Context Actions, 구분선, Paste, Copy / Paste Special, Add to Agent Context, Column Selection Mode, 구분선, Find Usages, Go To, 구분선, Folding, Save as Live Template…(꺼짐), Reformat Code, 구분선, Change Dialect (Generic SQL) to…(notes.sql은 Change Dialect (MySQL) to…), 구분선, Rename…(꺼짐), Refactor, Generate…, 구분선, Run 'cte.sql', More Run/Debug, 구분선, Attach Data Source, 구분선, Execute, 구분선, Open In, 구분선, Local History, Git, 구분선, Compare with Clipboard, Diagrams.
- 데이터 소스가 붙은 파일(intent.sql, observe.sqlite): Change Dialect 줄과 그 구분선이 없다. More Run/Debug 다음은 Switch Data Source, 구분선, Explain Plan, Execute, Execute to File, 구분선, Open In, 구분선, Local History, Git, 구분선, Compare with Clipboard, Diagrams, Send to Workspace Console(New 표시)이었다. Run 'intent.sql'은 켜져 있었다.
- 쿼리 콘솔(console_5, MariaDB 데이터 소스): Reformat Code 다음에 구분선과 Duplicate, 구분선이 있고, Run 줄, More Run/Debug, Git이 없었다. Explain Plan은 하위 메뉴(Explain Plan, Explain Analyse)였다.
- Change Dialect (Generic SQL) to…는 제목이 "Change SQL Dialect"인 목록(305×340, 스크롤)을 열었다. 맨 위가 MySQL(골라져 있음), 구분선, 이름 순 방언들, 구분선, SQL Dialects…였다.
- 편집기의 Attach Data Source는 툴바의 데이터 소스 단추처럼 제목이 "Data Sources"인 목록(305×128)을 열었다. Switch Data Source(intent.sql)는 Detach Data Source(골라져 있음), second.sqlite, 구분선, All ›이 있는 같은 제목의 목록을 열었다.
- 원본 창이 숨은 데스크톱에 있어 목록이 화면 왼쪽 끝에 떴다. 목록이 캐럿 옆에 뜨는지는 읽을 수 없었다.

## 바뀐 것

- desktop/workbench/rocketbrainTitlebarMenu.ts: DataGrip 편집기 메뉴 줄의 조건을 편집기 종류로 나눈다. 데이터 소스가 없는 파일(rocketbrain.db.sqlFileToolbarActive)에는 Change Dialect (…) to…, Attach Data Source, 데이터 소스를 묻는 Execute만 있다. 데이터 소스가 붙은 파일(rocketbrain.sqlToolbarDataSource)에는 Switch Data Source가 있다. 쿼리 콘솔에는 Duplicate가 있고 Run, More Run/Debug, Git이 없다. MySQL과 MariaDB 편집기(rocketbrain.sqlToolbarAnalysable)의 Explain Plan은 Explain Plan과 Explain Analyse가 있는 하위 메뉴다. 편집기 메뉴의 Change Dialect 줄은 앞에 있는 파일의 방언 이름을 단다. 줄 조건이 !rocketbrain.으로 시작해도 Code OSS 조건으로 읽는다.
- desktop/workbench/rocketbrainTitlebar.ts: 편집기의 Change Dialect 줄 이름을 SQL 파일 툴바가 받는 방언 이름에서 읽는다.
- src/db/sql-dialects-vscode.js: Change Dialect가 편집기 메뉴에서 파일을 받으면 "Change SQL Dialect" 목록을 원본 크기(305×340)로 캐럿 아래에 연다.
- src/db/datagrip-files-vscode.js: Duplicate Query Console이 편집기 메뉴에서 그 편집기의 파일을 받으면 앞에 있는 콘솔을 복사한다.
- src/db/attach-data-source-vscode.js: 툴바의 데이터 소스 명령이 편집기 메뉴에서 파일을 받으면 "Data Sources" 목록을 305 너비로 캐럿 아래에 연다. 줄은 툴바 목록과 같다.

## 원본과 다른 점과 내가 정한 것

- 목록이 캐럿 아래에 뜨는 것은 내가 정했다. 원본에서 목록 자리를 읽지 못했고, 툴바 목록이 단추 아래에 뜨듯 편집기 목록은 캐럿 아래에 둔다.
- 원본에서 Duplicate는 누르지 않았다(콘솔이 하나 더 생긴다). Files 창의 Duplicate Query Console과 같은 동작을 달았다. 앞에 있는 콘솔 파일을 이름 뒤에 _copy를 붙여 복사하고 연다. 파일이 없는 콘솔에서는 꺼진다.
- 데이터 소스가 붙은 파일의 Run 줄은 전처럼 꺼져 있다. 원본에서는 켜져 있었다. 붙은 파일을 Run 설정으로 실행하는 것은 원본에서 눌러 보지 않아 이번 단계에서 바꾸지 않았다.
- Cut, Copy, Find in Files, Edit as Table..., Execute Selection as Single Statement, Search with Google은 전처럼 선택이 있을 때만 보인다. 이번에 원본은 선택 없이 보았다.
- SQLite 콘솔의 메뉴는 보지 못했다. SQLite 편집기의 Explain Plan은 intent.sql처럼 하위 메뉴 없는 한 줄로 둔다.

## 시험

- test/datagrip-files-vscode.test.js: 편집기 메뉴의 Duplicate가 앞에 있는 콘솔을 복사하는 것.
- test/editor-menu-by-sql-editor.test.js: 세 종류 편집기의 메뉴 줄과 구분선 순서, 콘솔의 Explain Plan 하위 메뉴와 Duplicate, 데이터 소스가 없는 파일의 줄이 단 명령, Change Dialect와 Attach Data Source·Switch Data Source가 편집기에서 받은 파일로 여는 목록의 제목, 크기, 자리.

## 설치본 결과

Windows 설치본 0.429.0(커밋 ac586e2d)을 프로필 s160으로 띄워 DataGrip 모드에서 세 종류의 SQL 편집기 메뉴와 그 목록을 확인했다.

- DataGrip 모드(qa-0403/dg): 데이터 소스가 없는 cte.sql 편집기 메뉴는 Show Context Actions, 구분선, Paste, Copy / Paste Special, Add to Agent Context(꺼짐), Column Selection Mode, 구분선, Find Usages, Go To, 구분선, Folding, Save as Live Template…(꺼짐), Reformat Code, 구분선, Change Dialect (Generic SQL) to…, 구분선, Rename…, Refactor, Generate…, 구분선, Run 'cte.sql', More Run/Debug, 구분선, Attach Data Source, 구분선, Execute, 구분선, Open In, 구분선, Local History, 구분선, Compare with Clipboard(꺼짐), Diagrams…였다. 원본 기록과 같은 순서다. 이 폴더는 Git 저장소가 아니라 Git 줄은 없었다. Rename…은 원본에서 꺼져 있었는데 우리 것은 켜져 있었다.
- local.sqlite가 붙은 notes.sql은 Change Dialect 줄과 그 구분선이 없고, More Run/Debug 다음에 Switch Data Source, 구분선, Explain Plan(꺼짐), Execute, Execute to File이 왔다. Run 'notes.sql'은 문서대로 꺼져 있었다. 맨 끝은 Compare with Clipboard(꺼짐), Diagrams, Send to Workspace Console(꺼짐)이었다.
- 쿼리 콘솔 console [local.sqlite]는 Reformat Code 다음에 구분선, Duplicate, 구분선이 있고, Run 줄과 More Run/Debug가 없었다. Explain Plan은 하위 메뉴 없는 한 줄이었다(SQLite 콘솔).
- cte.sql 메뉴의 Change Dialect (Generic SQL) to…는 "Change SQL Dialect" 목록을 캐럿 아래에 305 너비로 열었다. 다만 맨 위가 Amazon DynamoDB였고(원본은 MySQL과 구분선) 전체 높이가 387이었다(원본 340). 0.430.0에서 고친다. Escape로 닫았다.
- cte.sql 메뉴의 Attach Data Source는 "Data Sources" 목록(local.sqlite, spare.sqlite)을 캐럿 아래에 305 너비로 열었다. Escape로 닫았다.
- 주 메뉴 세기는 IntelliJ IDEA 424/102, DataGrip 255/64다(합계 675). 0.428.0처럼 Window ▸ Active Tool Window의 Close Active Tab과 Hide Bottom Tool Windows가 꺼진 줄로 세어졌다. 원본에서 켜져 있고 우리 것이 꺼진 줄은 IntelliJ IDEA 36개, DataGrip 27개다.
- 주 메뉴의 켜진 행은 Java 424개(꺼짐 102), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 675개로, 원본 메뉴 행 841개의 80.3%다.
