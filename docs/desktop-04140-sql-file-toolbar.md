# Desktop 0.414.0: 데이터 소스가 없는 SQL 파일의 도구 모음

DataGrip 모드에서 프로젝트의 SQL 파일에 데이터 소스가 없으면 편집기 위에 도구 모음이 선다. 왼쪽에 Execute, 실행 설정, Script, AI 단추가 있고 오른쪽에 파일의 방언과 "<data source>" 단추가 있다. 방언 단추는 방언 목록을 열어 고른 방언을 파일에 쓰고, 맨 끝의 SQL Dialects…는 SQL Dialects 창을 연다. "<data source>" 단추는 데이터 소스 목록을 열어 고른 것을 파일에 붙인다.

## 원본에서 본 것

DataGrip 2026.3의 격리 프로젝트 grid-observe에서 2026-12-20에 보았다. 원본 사진에는 프로젝트 경로가 보여 싣지 않는다.

- 방언도 데이터 소스도 없는 cte.sql과 방언이 MySQL인 notes.sql 위에 같은 도구 모음이 있었다. 왼쪽부터 Execute, 구분선, Open Query Execution Settings…, 구분선, "Script ▾", AI 단추였고, 오른쪽 끝에 방언 단추("Generic SQL ▾", notes.sql에서는 "MySQL ▾")와 데이터베이스 아이콘이 붙은 "<data source> ▾"가 있었다. 모두 켜져 있었다. cte.sql에서는 방언 안내 줄이 이 도구 모음 위에 있었다.
- 데이터 소스가 붙은 intent.sql의 도구 모음은 쿼리 콘솔의 것과 같았고 오른쪽에 스키마와 데이터 소스 이름이 있었다. 방언 단추는 없었다.
- 방언 단추는 단추 바로 아래, 왼쪽 끝을 맞춰 제목 없는 목록(160×340)을 열었다. 방언 35개가 이름순으로 있고, 첫 줄(Amazon DynamoDB) 다음과 맨 끝 "SQL Dialects…" 앞에 구분선이 있었다. cte.sql에서 열자 첫 줄이 골라져 있었다. notes.sql에서도 같은 36줄이었다. Escape로 닫았다.
- "SQL Dialects…"는 방언 안내 줄의 Change dialect to…와 같은 "SQL Dialects" 창(468×390)을 열었다. 표에는 cte.sql(Generic SQL), intent.sql, notes.sql, observe.sql이 있었다. Cancel로 닫았다.
- "<data source>" 단추는 단추 아래에 "Data Sources" 제목의 목록을 열었다. cte.sql에서는 데이터 소스 셋이 한 목록에 있었고 All 줄은 없었다(124×128). 나중에 Database Explorer에 fixture.maria가 포커스된 뒤 notes.sql에서 열자 fixture.maria와 "All ›" 두 줄이었다(119×104). 둘 다 Escape로 닫았다.
- notes.sql에서 Execute를 누르자 캐럿 아래에 "Data Sources" 목록(포커스 데이터 소스 ›, All ›)이 먼저 열렸다. Escape로 닫았다.
- 어느 경우에도 .idea 아래 파일은 바뀌지 않았다.

## 바뀐 것

- desktop/workbench/rocketbrainSqlConsoleToolbar.ts: 확장이 이름을 보낸 파일이 열려 있으면 쿼리 콘솔 도구 모음이 서는 줄에 SQL 파일 도구 모음을 세운다. 방언 단추와 데이터 소스 단추는 단추의 왼쪽 아래 점을 확장에 넘겨 목록을 연다. 이 도구 모음이 서면 제목 표시줄의 Run SQL 단추는 콘솔에서처럼 숨는다.
- desktop/workbench/rocketbrainNewElement.ts: 목록 팝업이 주어진 점에 열 수 있고(at), 제목 줄 없이 열 수 있다(untitled). 제목 없는 목록도 글자를 치면 친 글자가 위에 보인다.
- desktop/workbench/rocketbrainTitlebar.ts: 확장이 보내는 파일 목록이 바뀌면 도구 모음을 다시 그린다.
- src/db/sql-dialects-vscode.js: 보이는 편집기의 프로젝트 SQL 파일 가운데 데이터 소스가 없는 것을 방언 이름과 함께 보낸다. 방언은 파일 자신의 것, 위 폴더의 것, 프로젝트 전체의 것 순으로 찾고 없으면 Generic SQL이다. rocketbrain.db.sqlFileToolbar.dialect가 방언 목록을 열고 고른 방언을 Change Dialect처럼 sqldialects.xml에 쓰며, SQL Dialects…는 SQL Dialects 창을 연다.
- src/db/attach-data-source-vscode.js: rocketbrain.db.sqlFileToolbar.dataSource가 데이터 소스 목록을 열고 고른 것을 Attach Data Source처럼 붙인다. 포커스된 데이터 소스가 있으면 Attach Data Source와 같은 두 줄(그 데이터 소스, All)이고, 없으면 모든 데이터 소스가 한 목록에 있다.
- desktop/workbench/rocketbrainWorkbench.css: 글자와 펼침 표시가 있는 단추의 모양.

## 원본과 다른 점과 내가 정한 것

- Execute는 꺼 두었다. 원본은 데이터 소스를 먼저 물었지만 고른 뒤의 일을 보지 않았다. Script도 원본에서 목록을 열어 보지 않아 꺼 두었다. AI 단추는 콘솔처럼 꺼져 있다.
- 원본에서는 안내 줄이 도구 모음 위에 있다. 우리는 도구 모음이 편집기 위 줄에 서고 안내 줄은 편집기 안 맨 위에 있어 순서가 반대다. 나중에 맞춘다.
- Files 창의 Attach Data Source(0.412.0)는 포커스된 데이터 소스가 없으면 All 한 줄만 보인다. 원본 Files 창에서 그 경우를 보지 않아 그대로 두었다.
- 한 목록일 때 데이터 소스의 순서는 원본에서 탐색기 순서와 달랐는데 규칙을 알 수 없었다. 우리는 Database Explorer의 순서를 쓴다. 원본 목록에서 고르면 파일에 데이터 소스가 붙을 것으로 보고 0.412.0의 Attach Data Source와 같이 붙인다. 원본에서 고르지는 않았다.
- 방언 목록에서 고른 뒤의 일은 원본에서 보지 않았다. Files 창의 Change Dialect와 같이 파일의 방언으로 쓴다.
- 원본 SQL Dialects 표에는 방언이 없는 cte.sql도 있었다. 앞서 cte.sql의 안내 줄에서 같은 창을 열었던 탓인지 알 수 없다. 우리는 단추를 누른 파일에 방언이 없을 때만 그 파일을 맨 위에 둔다.
- 데이터 소스가 붙은 파일의 도구 모음(스키마와 데이터 소스 단추)은 이번 범위가 아니다.
- 목록의 폭은 우리 목록 팝업의 가장 작은 폭인 160이다. 원본 데이터 소스 목록은 124였다.

## 시험

- test/db-sql-file-toolbar.test.js: 브라우저에서 도구 모음의 단추 순서와 자리, 꺼진 단추, 방언 이름 바뀜, 신뢰하지 않은 폴더, 다른 파일과 IntelliJ IDEA 모드와 쿼리 콘솔에서는 없는 것, 단추가 확장에 넘기는 명령과 점. 제목 없는 방언 목록의 자리와 구분선과 친 글자. 확장이 보내는 파일과 방언 이름, 방언 목록이 쓰는 것과 SQL Dialects…, 거절되는 경우, 포커스가 있을 때와 없을 때의 데이터 소스 목록과 붙이기.

## 설치본 결과

Windows 설치본 0.414.0(커밋 1be7afff)을 프로필 s160으로 띄워 DataGrip 모드에서 확인했다.

- 시험 폴더는 qa-0403/dg(DataGrip 모드)다. cte.sql에는 방언도 데이터 소스도 없고, notes.sql은 MySQL이며 local.sqlite가 붙어 있다. 데이터 소스는 local.sqlite와 spare.sqlite 둘이다.
- cte.sql을 열자 편집기 탭 아래에 도구 모음이 섰다. 왼쪽부터 Execute(꺼짐), 실행 설정 톱니, Script ▾(꺼짐), AI 단추(꺼짐), 오른쪽에 "Generic SQL ▾"와 "<data source> ▾"였다. 방언 안내 줄은 그 아래에 섰다(문서에 적은 대로 원본과 순서가 반대다).
- Generic SQL 단추는 단추 바로 아래, 왼쪽 끝을 맞춰 제목 없는 목록을 열었다. 첫 줄 Amazon DynamoDB 다음에 구분선이 있고 방언이 이름순으로 이어졌으며, 맨 끝 구분선 아래에 SQL Dialects…가 있었다. 폭이 좁아 긴 이름은 말줄임표로 잘렸다.
- SQL Dialects…는 안내 줄의 것과 같은 SQL Dialects 창을 열었다(cte.sql Generic SQL, notes.sql MySQL). Cancel로 닫았다.
- <data source> 단추는 "Data Sources" 제목 아래 local.sqlite와 spare.sqlite를 보였다. spare.sqlite를 고르자 Files 줄과 탭이 "cte.sql [spare.sqlite]"가 되고, 도구 모음과 안내 줄이 사라지고 탭 줄에 실행 단추가 섰다. 붙은 파일의 도구 모음은 0.415.0에서 다룬다.
- 주 메뉴 세기는 0.413.0과 같았다. 원본에서 켜져 있고 우리 것이 꺼진 줄은 IntelliJ IDEA 38개, DataGrip 27개다.
- 주 메뉴의 켜진 행은 Java 430개(꺼짐 99), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 681개로, 원본 메뉴 행 841개의 81.0%다.
