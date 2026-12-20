# Desktop 0.416.0: 데이터 소스가 없는 SQL 파일의 Execute

DataGrip 모드에서 데이터 소스가 없는 프로젝트 SQL 파일의 Execute(도구 모음 단추와 Ctrl+Enter)가 캐럿 아래에 "Data Sources" 목록을 연다. 목록에는 파일의 방언에 맞는 데이터 소스와 All이 있고, 맞는 것이 없으면 모든 데이터 소스가 있다. 데이터 소스 줄은 Use Default Schema와 Choose Schema를 연다. 고르면 그 데이터 소스가 파일에 붙고 캐럿의 문장이 그 위에서 실행된다.

## 원본에서 본 것

DataGrip 2026.3의 격리 프로젝트 grid-observe에서 2026-12-20에 보았다. 목록은 열어 보기만 하고 Escape로 닫았다. 원본 프로젝트의 .idea 아래 파일은 바뀌지 않았다.

- 방언이 MySQL이고 데이터 소스가 없는 notes.sql에서 도구 모음의 Execute를 누르자 캐럿 줄 아래, 캐럿 가까이에 "Data Sources" 목록(152×104)이 열렸다. "fixture.maria ›"(골라져 있음)와 "All ›"이었다.
- fixture.maria에서 오른쪽 화살표를 누르자 "Use Default Schema"와 "Choose Schema" 두 줄의 목록(161×73)이 열렸다.
- All의 목록은 fixture.maria, observe.sqlite, second.sqlite였다. 이름순이다.
- 방언이 없는(Generic SQL) cte.sql에서 Execute를 누르자 "Data Sources"(157×119)에 fixture.maria ›, observe.sqlite ›, second.sqlite ›가 이름순으로 있었고 All은 없었다. fixture.maria의 목록은 notes.sql 때와 같았다.

## 바뀐 것

- src/db/attach-data-source-vscode.js: 새 명령 rocketbrain.db.sqlFileToolbar.execute. 앞에 있는 프로젝트 SQL 파일에 데이터 소스가 없으면 위의 목록을 캐럿 아래에 열고, 고른 데이터 소스를 Attach Data Source처럼 붙인 뒤 rocketbrain.runQuery로 캐럿의 문장을 실행한다. 이미 데이터 소스가 있으면 목록 없이 바로 실행한다.
- src/db/sql-dialects-vscode.js: 앞에 있는 편집기가 데이터 소스 없는 프로젝트 SQL 파일인지를 rocketbrain.db.sqlFileToolbarActive로 보낸다.
- desktop/keyboard-defaults.cjs: 그 파일에서 Ctrl+Enter는 새 명령으로 가고, 다른 SQL 편집기에서는 전처럼 rocketbrain.runQuery로 간다.
- desktop/workbench/rocketbrainSqlConsoleToolbar.ts: 0.414.0에서 꺼 두었던 파일 도구 모음의 Execute를 켰다. 신뢰하지 않은 폴더에서는 꺼진다.
- desktop/workbench/rocketbrainNewElement.ts, desktop/workbench/rocketbrainTitlebar.ts: 목록 팝업이 caret을 받으면 앞에 있는 편집기의 캐럿 아래에 연다. 쿼리 콘솔이 문장을 고르게 할 때 쓰던 캐럿 위치 계산을 함께 쓴다.

## 원본과 다른 점과 내가 정한 것

- 원본에서 목록의 줄을 고르지 않았다(고르면 원본 프로젝트의 data_source_mapping.xml이 바뀐다). 고른 뒤 데이터 소스를 붙이고 문장을 실행하는 것은 Execute와 Use Default Schema라는 이름을 보고 정했다.
- Choose Schema는 스키마를 고르는 일을 아직 만들지 않아 꺼 두었다.
- All의 목록에서 데이터 소스를 고르면 Use Default Schema와 같이 한다. 원본 All 목록의 줄에 다시 목록이 달렸는지는 보지 못했다. 우리 목록 팝업은 두 단계까지만 연다.
- 방언에 맞는 데이터 소스가 둘 이상일 때의 순서는 보지 못했다. All과 맞는 것이 없을 때의 목록이 이름순이었으므로 이름순으로 둔다. 도구 모음의 데이터 소스 목록(0.414.0)과 Files 창의 Attach Data Source(0.412.0)는 그대로 Database Explorer 순서다.
- 목록의 폭은 우리 목록 팝업의 가장 작은 폭인 160이다.
- 원본에서 Ctrl+Enter는 누르지 않았다. Execute 단추에 Ctrl+Enter가 적혀 있어 같은 동작으로 두었다.
- 편집기 메뉴와 주 메뉴의 Execute 줄은 바꾸지 않았다.

## 시험

- test/db-execute-asks-data-source.test.js: 브라우저에서 파일 도구 모음의 Execute가 켜져 있고 새 명령을 부르는 것, 신뢰하지 않은 폴더에서 꺼지는 것. 목록 팝업에서 데이터 소스 줄이 Use Default Schema와 꺼진 Choose Schema를 여는 것과 caret 값의 검사. 확장에서 방언에 맞는 데이터 소스와 All, 맞는 것이 없을 때 모든 데이터 소스, 이름순, Escape면 아무것도 하지 않는 것, 고르면 붙이고 실행하는 것, 데이터 소스가 있는 파일은 바로 실행하는 것, DataGrip 모드 밖, 신뢰하지 않은 폴더, 앞에 없는 파일, 프로젝트 밖 파일에서는 묻지 않는 것. 앞에 있는 편집기를 알리는 문맥 값과 Ctrl+Enter의 두 규칙.
- test/db-sql-file-toolbar.test.js: Execute가 켜진 도구 모음.

## 0.415.0 설치본에서 고친 것

- 데이터 소스 단추는 창 오른쪽 끝에 있어서, 그 목록의 All을 열면 하위 목록이 창 안으로 밀려 들어와 All 줄을 덮었다. 이제 줄 오른쪽에 자리가 없으면 하위 목록이 목록 왼쪽에 열린다. 원본에서 이 자리의 하위 목록은 보지 못했고, 왼쪽에 여는 것은 내가 정했다(desktop/workbench/rocketbrainNewElement.ts, test/desktop-new-element.test.js).

## 설치본 결과

Windows 설치본 0.416.0(커밋 2fbcc469)을 프로필 s160으로 띄워 DataGrip 모드에서 확인했다.

- 시험 폴더는 qa-0403/dg(DataGrip 모드)다. cte.sql은 0.415.0 확인에서 데이터 소스를 뗀 채였다(방언 없음, Generic SQL). 데이터 소스는 local.sqlite와 spare.sqlite 둘이다.
- cte.sql 도구 모음의 Execute가 켜져 있었다. 2행에 캐럿을 두고 누르자 캐럿 줄 아래에 "Data Sources" 목록이 열렸다. local.sqlite ›(골라져 있음), spare.sqlite › 순이고 All은 없었다(방언이 없는 파일이라 모든 데이터 소스가 한 목록에 있다).
- spare.sqlite에서 오른쪽 화살표를 누르자 Use Default Schema(골라져 있음)와 Choose Schema(꺼짐)가 든 목록이 옆에 열렸다.
- Use Default Schema에서 Enter를 누르자 탭이 "cte.sql [spare.sqlite]"가 되고, 도구 모음이 데이터 소스가 붙은 파일의 것으로 바뀌고, 캐럿이 있던 문장이 실행되었다(거터 ✓, "1 ms"). Database Output의 Result 1에 열 two, 1행이 나왔다. 연결된 뒤 스키마 단추는 main을 보였다.
- 목록의 Detach Data Source로 다시 떼고 1행에서 Ctrl+Enter를 누르자 같은 목록이 1행 아래에 열렸다. Escape로 닫았다. 뗀 뒤에도 앞선 실행의 ✓와 문장 테두리가 편집기에 남아 있었다. 원본에서 이 경우는 보지 못했다.
- 0.415.0에서 고친 것: notes.sql(local.sqlite)의 데이터 소스 단추 목록에서 All에 마우스를 올리자 local.sqlite와 spare.sqlite가 든 하위 목록이 목록 왼쪽에 열렸다. All 줄을 덮지 않았다.
- 주 메뉴 세기는 IntelliJ IDEA 422/104, DataGrip 255/64로 0.415.0과 같다(합계 673). 원본에서 켜져 있고 우리 것이 꺼진 줄은 IntelliJ IDEA 38개, DataGrip 27개로 그대로다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다.
