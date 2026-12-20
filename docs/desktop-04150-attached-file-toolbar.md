# Desktop 0.415.0: 데이터 소스가 붙은 SQL 파일의 도구 모음

DataGrip 모드에서 프로젝트의 SQL 파일에 데이터 소스가 붙어 있으면 편집기 위에 쿼리 콘솔과 같은 도구 모음이 서고, 오른쪽 끝에 그 데이터 소스의 이름을 단 단추가 더해진다. 단추는 "Data Sources" 목록을 연다. 맨 위가 Detach Data Source, 그다음이 파일의 방언에 맞는 다른 데이터 소스, 구분선 아래가 All이다. 데이터 소스 목록(이 단추, 0.414.0의 "<data source>" 단추, 0.412.0의 Files 창 Attach Data Source)은 이제 Database Explorer의 포커스가 아니라 파일의 방언을 따른다.

## 원본에서 본 것

DataGrip 2026.3의 격리 프로젝트 grid-observe에서 2026-12-20에 보았다. 원본 사진에는 프로젝트 경로가 보여 싣지 않는다. 목록은 모두 Escape로 닫았고 아무것도 고르지 않았다.

- 데이터 소스 observe.sqlite가 붙은 intent.sql(방언 SQLite) 위의 도구 모음은 쿼리 콘솔의 것과 같았다. 왼쪽부터 Execute, Explain Plan, 구분선, Browse Query History, View Parameters, Open Query Execution Settings…, 구분선, In-Editor Results, 구분선, 그다음은 접힘 단추(›) 안에 있었다. 접힘 단추를 누르자 "Tx: Auto ▾", Cancel(꺼짐), "Playground ▾", AI 단추가 보였다. 오른쪽에는 스키마 "main ▾"와 데이터 소스 "observe.sqlite ▾"가 있었다.
- 데이터 소스 단추는 단추 아래에 "Data Sources" 목록(160×128)을 열었다. "✕ Detach Data Source"(골라져 있음), second.sqlite, 구분선, "All ›" 순이었다. 그때 Database Explorer에서는 fixture.maria가 골라져 있었는데 목록에 없었다.
- 같은 때 방언이 없는(Generic SQL) cte.sql의 "<data source>" 목록은 앞서(포커스가 없을 때) 본 것과 같이 데이터 소스 셋이 한 목록에 있었다: second.sqlite, fixture.maria, 틈, observe.sqlite.
- 방언이 MySQL인 notes.sql의 목록은 fixture.maria(MariaDB)와 "All ›"였다(0.412.0, 0.414.0 때 본 것). 높이로 보아 둘 사이에 구분선이 있다.
- 스키마 단추 "main"의 목록은 "Nothing to show"였다.
- 쿼리 콘솔 console_17(second.sqlite)의 도구 모음 오른쪽에는 스키마 "main ▾"만 있고 데이터 소스 단추는 없었다.

이것으로 보아 목록의 윗줄은 포커스된 데이터 소스가 아니라 파일의 방언에 맞는 데이터 소스다. SQLite 파일에는 다른 SQLite 데이터 소스가, MySQL 파일에는 MariaDB 데이터 소스가 나왔다. 0.412.0과 0.414.0에서는 notes.sql을 볼 때 fixture.maria가 마침 포커스되어 있어 포커스 규칙으로 잘못 읽었다.

## 바뀐 것

- src/database-workbench.js: 앞에 있는 편집기가 데이터 소스가 붙은 SQL 파일이면 그 데이터 소스의 이름을 도구 모음 문맥 `rocketbrain.sqlToolbarDataSource`로 보낸다. 쿼리 콘솔과 데이터 소스가 없는 파일에서는 비어 있다.
- desktop/workbench/rocketbrainSqlConsoleToolbar.ts: Database 모드에서 그 이름이 있으면 쿼리 콘솔 도구 모음을 세우고, 스키마 단추 뒤 오른쪽 끝에 데이터 소스 단추를 보인다. 단추는 왼쪽 아래 점을 확장에 넘겨 목록을 연다. 쿼리 콘솔에서는 이 단추가 숨는다.
- src/db/attach-data-source-vscode.js: 목록의 윗줄을 파일의 방언에 맞는 데이터 소스로 고른다. 데이터 소스가 붙은 파일은 Detach Data Source를 맨 위에 두고, 지금 붙은 데이터 소스는 윗줄에서 뺀다. Detach Data Source를 고르면 파일에서 데이터 소스를 떼고 더 묻지 않는다. 다른 데이터 소스를 고르면 0.412.0의 Attach Data Source처럼 붙인다. All 앞에는 위에 줄이 있을 때 구분선이 있다.
- src/db/datagrip-files-vscode.js: 데이터 소스 줄에 엔진(mysql, mariadb, sqlite, postgresql 등)을 더한다.
- src/db/sql-dialects-vscode.js: 파일이 쓰는 방언(파일, 위 폴더, 프로젝트 순)을 다른 모듈이 물을 수 있게 한다.
- src/extension.js: Attach Data Source에 포커스 대신 파일의 방언을 넘긴다.
- desktop/workbench/rocketbrainTitlebar.ts, desktop/workbench/rocketbrainWorkbench.css: 새 문맥이 바뀌면 도구 모음을 다시 그리고, 목록이 열린 단추를 눌린 모양으로 그린다.

## 원본과 다른 점과 내가 정한 것

- 방언과 데이터 소스 엔진의 짝은 이렇게 정했다: MySQL과 MariaDB 방언은 mysql과 mariadb 데이터 소스, SQLite는 sqlite, PostgreSQL은 postgresql, Microsoft SQL Server는 sqlserver, Oracle과 Oracle SQL*Plus는 oracle, H2, HSQLDB, Apache Derby, CockroachDB, ClickHouse, DuckDB는 같은 이름의 엔진. 원본에서 본 짝은 SQLite→SQLite, MySQL→MariaDB 둘뿐이다.
- 방언이 없는 파일에 데이터 소스가 붙어 있으면 그 데이터 소스의 방언을 쓴다. intent.sql은 방언(SQLite)도 있었으므로 이 경우는 원본에서 보지 않았다.
- 방언에 맞는 데이터 소스가 없으면 도구 모음 목록은 cte.sql처럼 모든 데이터 소스를 한 목록으로 보인다. Files 창의 Attach Data Source는 0.412.0처럼 All 한 줄이다. 둘 다 원본에서 보지 않았다.
- 원본의 한 목록에는 observe.sqlite 앞에 틈이 있었는데 까닭을 알 수 없었다. 우리 목록에는 틈이 없고 순서는 Database Explorer의 것이다.
- Detach Data Source와 All 아래 목록은 원본에서 누르지 않았다(원본 프로젝트의 data_source_mapping.xml이 바뀐다). Detach는 줄 이름대로 데이터 소스를 떼고, All 아래에는 모든 데이터 소스를 둔다.
- File Resolve Mode(Playground/Script)는 쿼리 콘솔에만 있다. 데이터 소스가 붙은 파일의 문장은 지금도 Playground처럼 하나씩 풀리므로 단추는 Playground를 보이고 꺼 둔다.
- 원본은 도구 모음이 좁으면 Tx 이후를 접힘 단추에 넣는다. 우리 도구 모음은 접지 않는다(쿼리 콘솔과 같다).
- Execute는 쿼리 콘솔처럼 데이터 소스의 세션으로 실행한다. 이 동작은 0.412.0부터 있었다.

## 시험

- test/db-attached-file-toolbar.test.js: 브라우저에서 데이터 소스가 붙은 파일 위의 도구 모음 단추 순서와 오른쪽 끝의 데이터 소스 단추, 쿼리 콘솔에서 단추가 없는 것, IntelliJ IDEA 모드에서 서지 않는 것, 신뢰하지 않은 폴더에서 꺼지는 것, 단추가 넘기는 명령과 점. 확장에서 Detach, 같은 방언의 다른 데이터 소스, All 순의 목록, Detach가 더 묻지 않고 떼는 것, 파일 자신의 방언이 데이터 소스보다 앞서는 것, 데이터 소스가 없는 파일에는 Detach가 없는 것. 데이터베이스 작업대가 붙이고 뗄 때 문맥을 보내고 지우는 것.
- test/db-attach-data-source.test.js, test/db-sql-file-toolbar.test.js: 포커스 대신 방언으로 고른 윗줄과 All 앞 구분선.
- test/desktop-workbench.test.js: 쿼리 콘솔 도구 모음에서 데이터 소스 단추가 숨어 있는 것.

## 설치본 결과

Windows 설치본 0.415.0(커밋 516e7e62)을 프로필 s160으로 띄워 DataGrip 모드에서 확인했다.

- 시험 폴더는 qa-0403/dg(DataGrip 모드)다. cte.sql에는 spare.sqlite가, 방언이 MySQL인 notes.sql에는 local.sqlite가 붙어 있었다. 데이터 소스는 local.sqlite와 spare.sqlite 둘이다.
- cte.sql 위에 쿼리 콘솔과 같은 도구 모음이 섰다. 왼쪽부터 Execute, Explain Plan, 구분선, 기록, 매개 변수, 실행 설정, 구분선, In-Editor Results, 구분선, Tx: Auto ▾, Cancel, 구분선, Playground(꺼짐), AI 단추, 오른쪽 끝에 "<schema>"와 "spare.sqlite"였다. 아직 연결하지 않아 스키마 단추는 "<schema>"였다. 원본에서는 연결된 데이터 소스에서 "main"을 보았고, 연결 전 모습은 보지 못했다.
- 편집기가 좁을 때(양옆 도구 창이 열려 있을 때) 도구 모음은 접히지 않고 오른쪽 단추 이름이 말줄임표로 줄었다. 문서에 적은 대로 원본은 접힘 단추를 쓴다.
- spare.sqlite 단추는 "Data Sources" 목록을 열었다. "✕ Detach Data Source"(골라져 있음, 폭 160이라 이름이 잘림), local.sqlite, 구분선, "All ›" 순이었다. 같은 방언(SQLite)의 다른 데이터 소스가 윗줄에 왔다.
- All에 마우스를 올리자 local.sqlite와 spare.sqlite가 든 하위 목록이 열렸는데, 단추가 창 오른쪽 끝에 있어 하위 목록이 창 안으로 밀려 All 줄을 덮었다. 0.416.0에서 고친다.
- notes.sql의 목록은 Detach Data Source, 구분선, All이었다. MySQL에 맞는 데이터 소스가 없어서다.
- cte.sql 목록에서 Detach Data Source를 고르자 탭이 "cte.sql"이 되고, 도구 모음이 데이터 소스 없는 파일의 것(Generic SQL ▾, <data source> ▾)으로 바뀌고 방언 안내 줄이 다시 섰다. 더 묻지 않았다. cte.sql은 0.416.0 확인을 위해 뗀 채로 둔다.
- 주 메뉴 세기는 IntelliJ IDEA 422/104, DataGrip 255/64로 합계 673이다. 0.414.0보다 8줄 적은데, 모두 Window ▸ Active Tool Window 줄이다. 세기를 돌릴 때 활성 도구 창이 없었다(앞서 모든 도구 창을 숨겼다). 원본에서 켜져 있고 우리 것이 꺼진 줄은 IntelliJ IDEA 38개, DataGrip 27개로 그대로다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다.
