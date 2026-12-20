# Desktop 0.430.0: 좁은 SQL 툴바의 ">"

DataGrip 모드 SQL 편집기 위의 툴바가 좁아 왼쪽 단추들이 다 들어가지 않으면, 들어가지 않는 끝쪽 단추들을 숨기고 왼쪽 부분 오른쪽 끝에 ">"를 둔다. ">"를 누르면 왼쪽 부분의 단추 전부가 한 줄로 든 창이 열린다. 쿼리 콘솔과 데이터 소스가 붙은 파일의 툴바, 데이터 소스가 없는 파일의 툴바가 모두 그렇다.

## 원본에서 본 것

DataGrip 2026.3의 격리 프로젝트 grid-observe에서 2026-12-20에 보았다.

- observe.sqlite가 붙은 intent.sql 위 툴바의 왼쪽 부분 오른쪽 끝에 ">"가 있었다. 누르자 407×34 창에 왼쪽 부분의 단추 전부가 한 줄로 들어 있었다. Execute, Explain Plan, 구분선, Browse Query History, View Parameters, Open Query Execution Settings…, 구분선, In-Editor Results, 구분선, Tx: Auto, 구분선, Cancel(꺼짐), 구분선, Playground, AI 순이었다.
- 창 밖으로 마우스를 옮기고 편집기에서 Escape를 눌러 닫았다. 창 안의 단추는 누르지 않았다.
- 원본 창이 숨은 데스크톱에 있어 ">" 창이 툴바의 어디에 붙는지는 재지 못했다.

## 바뀐 것

- desktop/workbench/rocketbrainSqlConsoleToolbar.ts: 툴바마다 숨은 ">" 단추를 왼쪽 부분 끝에 둔다. 툴바 너비가 바뀌거나 단추 글자가 바뀔 때 다 들어가는지 재고, 들어가지 않으면 끝에서부터 단추를 숨기고 ">"를 보인다. 숨긴 뒤 끝에 남는 구분선도 숨긴다. ">"는 왼쪽 부분의 단추를 모두 새 줄로 옮겨 툴바 아래에 열고, Escape나 줄 밖 클릭, 목록을 열지 않는 단추를 누르면 단추를 툴바로 되돌리며 닫힌다.
- desktop/workbench/rocketbrainWorkbench.css: 툴바 단추가 줄어들지 않고, 툴바가 제 행을 다 차지한다. 왼쪽 단추를 다 숨겨도 모자라면 그때 오른쪽의 스키마·데이터 소스·방언 단추가 줄어든다. ">" 줄의 모양.

## 원본과 다른 점과 내가 정한 것

- ">" 창은 툴바 바로 아래, 툴바 왼쪽 끝에 연다. 원본의 자리를 재지 못해 내가 정했다.
- 단추를 창으로 옮기므로, 창이 열린 동안 툴바의 왼쪽 부분은 비어 보인다. 원본에서 창이 열린 동안 툴바가 어떻게 보이는지는 보지 못했다. 단추를 옮기는 것은 Explain, Tx, Playground의 목록이 창 안 단추 아래에 열리게 하려는 것이다.
- 창 안 단추를 누른 뒤 창이 닫히는지는 원본에서 보지 않았다. 목록을 여는 단추는 창을 둔 채 목록을 열고, 다른 단추는 실행하고 창을 닫는다.
- IntelliJ IDEA 모드의 쿼리 콘솔 툴바도 같은 툴바라 같이 접힌다. IntelliJ IDEA에서 이 툴바가 좁을 때는 보지 않았다.
- 0.415.0 설치본에서는 좁은 툴바에서 스키마와 데이터 소스 이름이 먼저 잘렸다. 이제는 왼쪽 단추가 먼저 ">" 뒤로 들어간다. 원본에서 오른쪽 단추가 언제 줄어드는지는 보지 못했다.

## 시험

- test/sql-toolbar-overflow.test.js: 넓은 콘솔 툴바에는 ">"가 없는 것, 좁은 콘솔 툴바가 끝 단추를 숨기고 ">" 앞에 구분선을 두지 않는 것, ">" 창의 단추와 자리, Escape와 줄 밖 클릭으로 닫히는 것, 단추를 누르면 실행하고 닫히는 것과 목록 단추는 창을 두는 것, 데이터 소스가 없는 파일의 툴바가 같이 접히고 넓히면 돌아오는 것.
- test/db-sql-file-toolbar.test.js: 숨은 ">"를 빼고 툴바를 읽는다.

## 0.429.0 설치본에서 고친 것

0.429.0 설치본에서 cte.sql 편집기 메뉴의 Change Dialect (Generic SQL) to…를 누르자 "Change SQL Dialect" 목록이 캐럿 아래에 305 너비로 열렸다. 원본과 다른 점이 둘 있었다.

- 목록 맨 위가 Amazon DynamoDB였다. 원본은 notes.sql을 MySQL로 둔 프로젝트에서, 방언이 없는 cte.sql의 목록 맨 위에 MySQL을 골라진 채 두고 구분선을 그었다. 0.407.0 때는 맨 위 줄이 그 파일의 방언인지 최근에 고른 방언인지 가르지 못했는데, 이번 원본 모습은 파일의 방언만으로는 설명되지 않는다. src/db/sql-dialects-vscode.js의 목록은 이제 그 파일의 방언 다음에, 같은 프로젝트의 다른 파일들이 쓰는 방언을 한 번씩 두고 구분선을 긋는다. qa-0403/dg에서는 notes.sql이 MySQL이라 cte.sql의 목록이 MySQL로 시작한다. 프로젝트의 방언 설정을 따를지, 최근에 고른 방언을 따를지는 내가 정했다. 원본의 두 모습은 어느 쪽으로도 설명되고, 설정을 따르면 새로 기억할 것이 없다. Files 창의 Change Dialect 목록도 같은 줄을 쓴다.
- 목록 전체 높이가 387이었다. 원본은 305×340이었다. Files 창 목록은 원본 251×340에 맞춰 제목 아래 줄 부분에 306을 주는데, 편집기 목록은 줄 부분에 340을 주었다. 이제 편집기 목록도 306을 준다.
- 남은 것: cte.sql의 Rename…은 원본에서 꺼져 있었는데(캐럿이 빈 줄에 있었다) 우리 것은 켜져 있다. 이번에는 고치지 않았다.
- test/db-change-sql-dialect.test.js: 다른 파일들의 방언이 파일의 방언 다음에 한 번씩 오는 것. test/editor-menu-by-sql-editor.test.js: notes.sql이 MySQL인 프로젝트에서 cte.sql의 목록이 MySQL과 구분선으로 시작하고, 줄 부분 높이가 306인 것.

## 설치본 결과

Windows 설치본 0.430.0(커밋 508e3aa9)을 프로필 s160으로 띄워 DataGrip 모드에서 좁은 SQL 툴바의 ">"와 0.429.0에서 고친 Change SQL Dialect 목록을 확인했다.

- DataGrip 모드(qa-0403/dg): 편집기를 세 그룹으로 나눠 console [local.sqlite]의 툴바를 318 너비로 줄였다. 왼쪽 부분에 Execute, Explain, 구분선, Browse Query History, View Parameters, Query Execution Settings가 남고 그 끝에 ">"가 보였다. 나머지 단추는 숨었고, 오른쪽의 <schema>는 그대로였다.
- ">"를 누르자 471×30 줄이 툴바 아래에 열렸다. Execute, Explain, 구분선, Browse Query History, View Parameters, Query Execution Settings, 구분선, In-Editor Results, 구분선, Tx: Auto, 구분선, Cancel(꺼짐), 구분선, Playground, AI(꺼짐) 순으로, 원본 창(407×34)과 순서가 같다. 줄이 창 오른쪽 끝을 넘지 않게 툴바 왼쪽 끝보다 왼쪽으로 밀려 열렸다. 줄 안의 단추는 누르지 않았다.
- Escape로 줄이 닫히고 단추가 툴바로 돌아왔다. 그룹을 합쳐 툴바가 950 너비가 되자 단추가 모두 보이고 ">"는 숨었다.
- 0.429.0에서 고친 Change SQL Dialect: cte.sql 편집기 메뉴의 Change Dialect (Generic SQL) to…가 연 목록은 맨 위에 MySQL이 골라진 채 있고 그 아래 구분선, Amazon DynamoDB 순이었다. notes.sql이 MySQL이기 때문이다. 목록은 캐럿 아래 305×353이었다(원본 305×340). 줄 부분에 306을 주니 제목과 여백 47이 더해져 원본보다 13 높다. 0.429.0 수정 때 제목 부분을 34로 잡은 것이 틀렸다. Escape로 닫았다.
- 같은 이유로 Files 창 메뉴의 Change SQL Dialect 목록은 251×353(제목 39, 줄 부분 306, 아래 여백 8), cte.sql 툴바의 방언 단추가 연 제목 없는 목록은 160×348(줄 부분 340, 아래 여백 8)이었다. 원본은 각각 251×340, 160×340이었다. 세 목록 모두 0.431.0에서 고친다.
- 주 메뉴 세기는 IntelliJ IDEA 424/102, DataGrip 255/64다(합계 675). 원본에서 켜져 있고 우리 것이 꺼진 줄은 IntelliJ IDEA 36개, DataGrip 27개다. Window ▸ Active Tool Window의 Close Active Tab과 Hide Bottom Tool Windows는 아래 도구 창이 없는 상태라 꺼진 줄로 세어졌다.
- 주 메뉴의 켜진 행은 Java 424개(꺼짐 102), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 675개로, 원본 메뉴 행 841개의 80.3%다.
