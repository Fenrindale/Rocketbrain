# Desktop 0.458.0: SQL의 Find Usages와 Show Usages, DataGrip의 알림 종

SQL 편집기와 Database Explorer에서 표, 뷰, 열, 별칭, WITH의 쿼리 이름이 쓰인 곳을 찾는다. Alt+F7은 Find 창에, Ctrl+Alt+F7은 캐럿 아래의 작은 창에 보여 준다. Ctrl+Alt+Shift+F7은 찾기 전에 고를 것을 묻는 창을 연다. 줄은 그 줄이 든 문장 아래에 서고, 읽는지 쓰는지에 따라 화살표가 붙는다.

Database 모드 상태 표시줄의 종은 오른쪽의 Notifications 도구 창을 열고 닫는다.

## 원본에서 본 것

DataGrip 2026.3(grid-observe)에서 2026-12-22에 보았다. 콘솔에 시험용 문장을 넣어 보고 원래 글과 캐럿으로 돌려놓았다. 찾기 창의 탭은 닫았다.

### Find 창

- 표에서 Alt+F7을 누르면 탭 이름이 `main.crate in Project Files`이다. 맨 위에 `Table`이 있고 그 아래에 `crate`와 흐린 글씨의 `main [second.sqlite]`가 있다. 열은 `main.crate.label in Project Files`, 맨 위가 `Column`이다.
- 프로젝트 파일의 사용처는 `Value read`와 `Value write` 아래에 폴더, 파일, 문장, 줄 순서로 선다. 콘솔의 사용처는 읽기와 쓰기를 나누지 않고 모두 `Usage in Database Consoles` 하나 아래에 있다. 그래도 줄에는 읽기, 쓰기 표시가 붙는다. 콘솔 위에는 그 콘솔이 든 폴더의 전체 경로가 있다.
- 문장 행은 공백을 한 칸으로 줄인 문장이다. 길면 가운데를 줄인다. 뷰를 만드는 문장은 뷰 이름과 뷰 아이콘으로 나온다.
- SELECT, JOIN, DELETE의 표, CREATE VIEW 안에서 읽는 표, ALTER와 DROP의 표는 읽기다. INSERT INTO와 UPDATE의 표, INSERT의 열 목록과 SET의 열은 쓰기다. `select *`의 `*`는 모든 열을 읽는 곳이다. `crate.id`의 `crate`도 표가 쓰인 곳이다.
- 한 줄에 여러 번 나오면 결과는 하나로 세고 이름은 모두 굵게 나온다. 찾기를 시작한 파일도 결과에 들어간다.
- 처음에는 첫 사용처로 가는 묶음만 열려 있고 그 줄이 골라져 미리보기에 나온다. 다른 묶음은 닫혀 있다.
- 별칭, 결과 열 이름, WITH의 쿼리 이름은 `box in All Places`처럼 나온다. 맨 위는 `Alias`이고 사용처는 `Unclassified`(콘솔이면 `Usage in Database Consoles`) 아래에 있으며 읽기, 쓰기 표시가 없다. 이름을 정한 곳은 결과에 없다.
- 도구 막대: Rerun, Previous Occurrence, Next Occurrence, Settings…, Group By, Show Read Access, Show Write Access, Show Usages in Comments, Expand All, Collapse All, Preview Source.
- 키워드나 데이터 소스에 없는 이름에서는 캐럿 위에 빨간 글이 뜬다: "Cannot search for usages from this location." / "Place the caret on the element to find usages for and try again." Find 창은 그대로다.
- CREATE VIEW의 새 뷰 이름에서는 Find 버튼 옆에 "Usages of boxes / Nothing found in 'Project Files'"와 Find Options… 링크가 뜬다.
- Database Explorer의 표 행에서 누른 Alt+F7은 편집기에서와 같은 결과를 낸다.

### Show Usages와 옵션 창

- Ctrl+Alt+F7: 캐럿 아래에 폭 390의 창이 뜬다. 첫 줄은 `Table main.people main [observe.sqlite]`, 사용처 수, Open in Find Tool Window 버튼이다. 다음 줄은 Merge Usages from the Same Line, Show Read Access, Show Write Access, Show Usages in Comments, Show Options, Preview Source, 범위 목록, "Usages"와 설정 버튼이다. 행마다 파일 아이콘, 파일 이름, 줄 번호, 읽기·쓰기 표시, 이름이 굵은 줄이 있고 캐럿이 있는 사용처에는 Current가 붙는다.
- 상태 표시줄의 종: 누르면 오른쪽에 Notifications 도구 창이 열리고 종이 눌린 모양이 된다. 다시 누르면 창이 닫힌다. 툴팁은 "No new notifications"이다.
- Ctrl+Alt+Shift+F7: 표에서는 374x310 창에 "Table **crate**", Text occurrences, Skip results tab with one usage, Scope 목록, Open results in new tab(찾기 탭이 없으면 흐림), Find, Cancel이 있다. 별칭에서는 236x222 창에 Skip results tab with one usage와 Open results in new tab만 있다.

## 바뀐 것

- src/db/sql-usages.js: 문장을 읽어 이름마다 무엇을 가리키는지와 읽기·쓰기를 정한다. 구문 트리가 없는 ALTER, DROP 같은 문장은 낱말로 읽는다. 캐럿의 대상과 그 대상의 사용처, 문장 행의 이름을 준다.
- src/db/sql-usages-vscode.js: 명령 `rocketbrain.sql.findUsages`, `rocketbrain.sql.findUsages.settings`, `rocketbrain.sql.showUsages`. 데이터 소스의 콘솔과 그 소스에 붙은 SQL 파일을 읽는다. 데이터 소스가 없는 파일은 Database Explorer가 보여 주는 소스로 읽고 프로젝트의 다른 SQL 파일을 찾는다.
- src/database-workbench.js: 데이터 소스의 콘솔 파일 목록 `consoleFilesOf`.
- desktop/workbench/rocketbrainFindWindow.ts, rocketbrainFindConnect.ts: 파일과 줄 사이의 문장 행, 줄의 읽기·쓰기 아이콘, DataGrip 모드의 Show Read Access, Show Write Access, Show Usages in Comments, 첫 사용처까지만 연 처음 모양, 프로젝트 밖 콘솔 폴더의 전체 경로.
- desktop/workbench/rocketbrainUsagesPopup.ts: Show Usages 창과 캐럿 위의 빨간 글.
- desktop/keyboard-defaults.cjs: SQL 편집기의 Alt+F7, Ctrl+Alt+F7, Ctrl+Alt+Shift+F7과 Database Explorer의 표·뷰·열 행의 Alt+F7, Ctrl+Alt+F7.
- desktop/workbench/rocketbrainStatusWidgets.ts, rocketbrainTitlebar.ts: Database 모드의 종이 Notifications 도구 창을 열고 닫으며, 창이 열려 있는 동안 눌린 모양이다. Notifications 도구 창은 두 모드에서 오른쪽에 열린다. 전에는 Database 모드에서 아래에 열렸고 종은 Code OSS의 알림 목록을 열었다.
- DataGrip의 Edit ▸ Find Usages, 편집기 메뉴의 Find Usages, Database Explorer 행 메뉴의 Find Usages가 새 명령을 부른다. 행 메뉴의 Find Usages는 이제 모든 엔진의 표, 뷰, 열에서 켜진다.

## 원본과 다른 점과 내가 정한 것

- 문장 행을 줄이는 규칙은 원본에서 하나로 맞지 않았다. 45자까지는 그대로 두고, 더 길면 앞부분을 낱말 경계에서 자르고 `...`와 끝의 다섯 글자를 붙인다.
- WITH 쿼리 이름의 맨 위 행 이름은 원본에서 보지 못했다. `Common Table Expression`으로 두었다.
- Show Usages의 Show Options와 Preview Source는 동작이 없어 꺼 둔다.
- 데이터 소스 안의 뷰 정의에서 쓰인 곳(`Usage in Database Schema`)은 아직 찾지 않는다.
- 원본은 프로젝트 맨 위 폴더의 파일에도 이름 없는 폴더 행을 둔다. 여기서는 그런 파일이 묶음 바로 아래에 선다.
- 원본 SQLite는 별칭을 붙인 UPDATE를 오류로 보고 그 열을 찾지 않는다. 여기서는 찾는다.
- Find 창의 줄은 SQL 색 없이 이름만 굵게 그린다.
- Text occurrences는 주석 안의 같은 낱말을 `Usage in comments`로 더한다. 문자열 안의 낱말은 넣지 않는다.
- Show Usages의 범위 목록에서 고른 범위로 다시 찾아 같은 창을 연다. 원본에서 확인하지 않았다.
- 종의 툴팁은 Code OSS의 것("No Notifications", "N New Notifications")이다. 새 알림 수는 Notifications 창을 열어도 줄지 않는다.
- Database 모드 왼쪽 아래 막대의 Notifications 버튼은 그대로 두었다. 원본은 이 프로필에서 도구 창 막대를 보여 주지 않아 버튼 자리를 보지 못했다.
- 데이터 소스가 없는 SQL 파일은 이 앱의 완성과 검사처럼 Database Explorer가 보여 주는 소스로 이름을 읽는다. 원본의 cte.sql(데이터 소스 없음)에서는 이름이 풀리지 않아 빨간 글이 떴다.
- 0.496.0부터 Database Explorer의 줄에서 찾으면 그 줄의 데이터 소스에서만 찾는다. 연결되지 않았으면 그렇다고 말한다. 연결된 서버의 다른 스키마에 있는 테이블에서는 "Cannot search for usages from this location."이 나온다.

## 시험

- test/sql-usages.test.js: 표, 열, 별칭, WITH 이름, 결과 열 이름의 사용처와 읽기·쓰기, USING, 따옴표 이름, 스키마, 문장 행 이름, 콘솔과 파일을 읽는 확장 쪽, 옵션 창, Show Usages의 답, 빨간 글.
- test/desktop-status-widgets.test.js: 종을 누르면 창을 열고 닫고, 열린 동안 눌린 모양이며, IntelliJ IDEA 모드와 다른 키는 Code OSS에 남긴다.
- test/desktop-find-window.test.js: Find 창의 문장 행과 읽기·쓰기, 처음에 열린 묶음, Rerun, Show Usages 창의 행과 키.

## 0.457.0 설치본에서 고친 것

- Commit 창에서 변경 목록을 바꾸면 트리가 2~5초 뒤에 바뀌었다. 목록을 바꾼 뒤 창이 변경을 새로 읽고, 바뀌었다는 신호로 300ms 뒤에 또 읽는데, 새로 읽기 시작할 때마다 앞서 읽던 것을 버렸다. 이제는 화면에 있는 것보다 먼저 시작한 읽기만 버린다.
- 변경을 한 번 읽는 데 Git을 열 번 남짓 차례로 불러 1.1초쯤 걸렸다. 서로 기다릴 필요가 없는 호출(바뀐 파일, Git에 없는 파일, 마지막 커밋, 무시한 파일, 병합 상태)과 병합 상태 안의 네 호출을 함께 돌린다.

## 설치본 결과

0.458.0 설치본을 받아 설치하고 눌러 봤다(2026-12-22).

- Database 모드에서 데이터 소스(local.sqlite)를 붙인 SQL 파일의 표 이름에 캐럿을 두고 Alt+F7을 눌렀다. 아래 Find 창에 `main.lamp in Project Files` 탭이 열리고 `Table` 아래 `lamp main [local.sqlite]`, `Value read 2 results`, `Value write 2 results`가 나왔다. 첫 사용처 묶음만 열려 그 줄이 골라졌고 오른쪽 미리보기에 파일이 나왔다.
- 데이터 소스가 없는 같은 파일에서는 캐럿 위에 빨간 글 "Cannot search for usages from this location."이 떴다. 원본의 cte.sql(데이터 소스 없음)과 같다.
- Ctrl+Alt+F7: 캐럿 아래에 `Table lamp main [local.sqlite]`, `4 usages`, 도구 막대와 Project Files, 읽기·쓰기 화살표가 붙은 네 줄, 지금 줄의 `Current` 표시, 아래쪽 폴더 경로가 나왔다.
- Ctrl+Alt+Shift+F7: `Table lamp`, Text occurrences, Skip results tab with one usage, Scope, Open results in new tab, Find, Cancel이 있는 창이 떴다. Escape로 닫았다.
- Database Explorer의 lamp 행에서 Alt+F7: Find 탭을 닫은 뒤 눌러 같은 결과가 다시 열렸다.
- 상태 표시줄의 종: 누르면 오른쪽에 Notifications 창이 열리고 종이 눌린 모양이 된다. 다시 누르면 창이 닫히고 모양이 돌아온다.
- Commit 창: 처음 열 때 1초 뒤에 이미 파일이 보였다(0.457.0은 약 1초 동안 비어 있었다). 체크 상자는 2.5초 뒤에 채워졌다.
- 다른 점: 파일을 다른 목록으로 옮기고 OK를 누른 뒤 트리가 바뀌기까지 1.24초 걸렸다(0.457.0은 2~5초). 원본은 바로 바뀐다.
- 다른 점: Local History 창의 오른쪽 비교 편집기 옆에 회색 띠(약 30 px)가 있다. Code OSS 비교 편집기의 개요 눈금자이며 원본에는 없다.
- 다른 점: 처음 연 Find 창이 탭 줄과 한 줄만 보일 만큼 낮게 열렸다. 이 프로필이 앞서 기억한 높이인지 확인하지 못했다.
- 주 메뉴의 켜진 행은 Java 425개(꺼짐 102), Database 256개(꺼짐 61)다. 두 모드를 합친 켜진 행은 677개로, 원본 메뉴 행 841개의 80.5%다.
