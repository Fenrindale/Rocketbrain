# Desktop 0.413.0: SQL 방언 안내 줄

DataGrip 모드에서 프로젝트의 SQL 파일에 방언도 데이터 소스도 없으면 편집기 위에 "SQL dialect is not configured." 안내 줄이 선다. "Change dialect to…"는 SQL Dialects 창을 열어 그 파일과 방언이 있는 파일들의 방언을 고르게 하고, Cancel은 창이 열려 있는 동안 그 파일의 안내 줄을 치운다. 오른쪽 끝 톱니는 원본 자리의 목록을 연다.

## 원본에서 본 것

DataGrip 2026.3의 격리 프로젝트 grid-observe에서 2026-12-20에 보았다. 원본 사진에는 프로젝트 경로가 보여 싣지 않는다.

- 방언도 데이터 소스도 없는 cte.sql을 Files 창에서 열자 편집기 도구 모음 위에 노란 안내 줄이 섰다. 왼쪽부터 경고 아이콘, "SQL dialect is not configured.", 링크 "Change dialect to…"와 "Cancel", 오른쪽 끝에 톱니가 있었다. 방언이 있는 notes.sql과 observe.sql, 데이터 소스가 붙은 intent.sql에는 없었다.
- Change dialect to…는 "SQL Dialects" 창을 열었다. Global SQL Dialect와 Project SQL Dialect 콤보가 모두 <None>이었고, 그 아래 Add, Remove, Edit 단추와 Path | SQL Dialect 표가 있었다. 표 맨 위에는 안내 줄의 파일이 방언 없이도 Generic SQL로 들어 있었고, 그 아래 방언이 있는 파일들이 경로 순으로 "...\파일 이름" 꼴로 있었다. 고른 줄은 없었다. 표 아래 세 줄 설명은 경로를 넣고 드롭다운에서 방언을 고르라고 했다. 아래에 도움말, OK, Cancel이 있었다. Cancel로 닫았고 .idea 아래 파일은 바뀌지 않았다.
- 톱니는 그 아래로 목록을 열었고, 목록의 오른쪽 끝이 톱니의 오른쪽 끝과 맞았다. Edit inspection profile setting(톱니 아이콘, 골라져 있음), Run inspection on…, Disable highlighting, keep fix, Disable inspection(× 아이콘), Suppress for file, Suppress for statement 여섯 줄이었다. Escape로 닫았다.
- Cancel을 누르자 안내 줄이 사라지고 편집기 오른쪽 위의 경고 1이 초록 확인 표시로 바뀌었다. .idea와 설정 폴더의 어떤 파일도 바뀌지 않았다. 탭을 닫고 다시 열어도 안내 줄은 나오지 않았다.

## 바뀐 것

- desktop/workbench/rocketbrainEditorBanner.ts: 안내 줄이 링크 여러 개와 오른쪽 끝 톱니를 가질 수 있다. SQL 방언 안내 줄, 톱니 아래 목록(showBannerOptions), SQL Dialects 창(showSqlDialectsDialog)을 더했다.
- desktop/workbench/rocketbrainTitlebar.ts: 확장이 보내는 파일 목록(rocketbrain.db.dialectBannerFiles)에 든 파일의 편집기 위에 DataGrip 모드에서만 안내 줄을 세운다. Git 충돌과 JDK 안내 줄이 먼저다. Cancel한 파일은 창이 열려 있는 동안 다시 세우지 않는다. 확장이 부르는 rocketbrain.desktop.sqlDialectsDialog가 창을 그린다.
- src/db/sql-dialects-vscode.js: 보이는 편집기의 파일 가운데 프로젝트 폴더 안의 .sql 파일이면서 방언(파일 자신, 그 위 폴더, 프로젝트 전체)도 데이터 소스도 없는 파일의 경로를 보낸다. 편집기, sqldialects.xml, 파일의 데이터 소스가 바뀌면 다시 보낸다. rocketbrain.db.sqlDialects.dialog가 SQL Dialects를 열고, 방언이 바뀐 줄을 Change Dialect와 같은 꼴로 sqldialects.xml에 쓴다.
- src/extension.js: 방언 모듈에 데이터베이스 작업대를 넘긴다.
- desktop/workbench/rocketbrainWorkbench.css: 톱니, 목록, 창의 모양.

## 원본과 다른 점과 내가 정한 것

- 톱니 목록의 여섯 줄은 이 검사가 생긴 0.496.0부터 움직인다. 무엇을 하는지는 아래 "톱니 목록의 줄"에 있다. 그 전에는 모두 꺼져 있었다.
- 원본에서는 Cancel 뒤 편집기의 경고 수도 바뀌었다. Rocketbrain은 이 검사가 찾은 것을 편집기에 표시로 남기지 않고 안내 줄로만 알리므로 안내 줄만 사라진다. 원본도 파일을 쓰지 않았으므로 Cancel은 창이 열려 있는 동안만 기억한다. 원본을 다시 시작한 뒤에도 기억하는지는 보지 않았다.
- SQL Dialects의 Global SQL Dialect, Project SQL Dialect, Add, Remove는 Rocketbrain에 그 기능이 없어 꺼 두었다. 도움말 단추도 꺼져 있다.
- 방언은 표의 방언 칸을 누르거나, 줄을 고른 뒤 Edit, Space, F2로 여는 목록에서 고른다. 원본 설명이 드롭다운에서 고른다고 했지만 원본에서 그 목록을 열어 보지는 않았다. 목록은 Change SQL Dialect와 같은 35개 방언이다.
- OK는 처음과 다른 방언이 된 줄만 쓴다. 안내 줄의 파일을 Generic SQL 그대로 두면 아무것도 쓰지 않는다. 원본 OK는 설정 창이라 누르지 않았다.
- 경로는 원본처럼 "..." 뒤에 프로젝트 폴더 안의 경로를 붙인다. 하위 폴더 파일의 표시는 원본에서 보지 않았다.
- sqldialects.xml에 프로젝트 전체 줄(url="PROJECT")이 있으면 모든 파일에 방언이 있는 것으로 본다. 원본에서 이 줄을 쓰게 해 보지는 않았다.
- 안내 줄은 프로젝트 폴더 안의 .sql 파일에만 선다. 프로젝트 밖 파일은 원본에서 보지 않았다.
- 방언이나 데이터 소스가 없는 SQL 파일의 도구 모음(Generic SQL, <data source> 고르기)은 이번 범위가 아니다.

## 톱니 목록의 줄 (0.496.0)

이 목록은 SqlDialectInspection 검사의 것이다. 줄을 누르거나 Enter로 고르면 목록이 닫히고 그 일을 한다.

| 줄 | 하는 일 |
| --- | --- |
| Edit inspection profile setting | 설정의 Editor > Inspections를 이 검사가 골라진 채로 연다. |
| Run inspection on… | 이 검사 하나를 돌릴 범위를 묻는 창을 연다. 결과는 Problems 창의 탭에 나온다. |
| Disable highlighting, keep fix | 프로필에서 이 검사의 심각도를 표시 없음으로 바꾼다. 안내 줄이 사라진다. |
| Disable inspection | 프로필에서 이 검사를 끈다. 모든 파일의 안내 줄이 사라진다. |
| Suppress for file | 파일 맨 위에 `-- noinspection SqlDialectInspectionForFile`을 넣는다. 안내 줄이 사라진다. |
| Suppress for statement | 꺼 두었다. 원본에서도 이 검사에는 효과가 없는 줄이다. |

- 꺼진 줄은 Enter와 클릭에 아무것도 하지 않고 목록도 그대로 있다.
- 설정 창이나 검사 범위 창을 연 줄은 포커스를 그 창에 두고, 나머지 줄 뒤에는 편집기가 포커스를 받는다.
- Run inspection on…이 여는 창은 원본의 이 목록에서 눌러 보지 않았다. Alt+Enter 목록의 같은 줄과 같은 창으로 정했다.

## 시험

- test/db-sql-dialect-banner.test.js: 작업대에서 이름이 온 파일에만 안내 줄이 서고 링크 둘과 톱니가 순서대로 있는 것, Change dialect to…가 그 파일로 창을 여는 것, Cancel 뒤 같은 목록이 와도 다시 서지 않는 것, IntelliJ IDEA 모드에는 없는 것. 브라우저에서 링크와 톱니의 자리, 톱니 목록의 여섯 줄과 자리와 키와 클릭, 각 줄이 안내 줄의 파일로 부르는 명령과 그 뒤의 포커스, SQL Dialects의 모양과 고르기와 OK, Cancel. 확장에서 보낼 파일을 고르는 규칙(파일과 폴더와 프로젝트 전체 방언, 데이터 소스, 다른 종류 파일)과 창에서 고른 방언을 쓰는 것, 거절되는 경우.
- test/db-change-sql-dialect.test.js: 방언 모듈 등록 줄에 데이터베이스 작업대가 들어간 것.

## 0.412.0 설치본에서 고친 것

- 0.412.0 설치본에서 DataGrip 모드 Files의 New ▸ Data Source in Path에 아직 없는 파일 이름(local.sqlite)을 적고 SQLite로 OK를 누르면, Data Sources and Drivers의 OK가 "ENOENT … realpath" 오류로 막혔다. 원본은 이 창의 경로 칸에 "new_file"을 먼저 넣어 두므로 새 파일을 만드는 쓰임이 기본이다.
- src/db/sqlite-new-file.js: 파일이 없고 그 폴더는 있을 때만 빈 SQLite 데이터베이스 한 쪽(파일 머리 100바이트와 빈 sqlite_schema 쪽)을 쓴다. 이미 무언가 있으면 건드리지 않는다.
- src/db/sqlite-dialog-adapter.js: Test Connection과 OK·Apply가 파일을 열기 전에 위를 부른다. DataGrip의 SQLite 드라이버가 처음 연결할 때 파일을 만드는 것에 맞춘 내 결정이다. 원본에서 데이터 소스를 새로 만들어 보지는 않았다(관찰용 DataGrip 프로젝트의 데이터 소스는 늘리지 않는다).
- 폴더가 없으면 지금처럼 열 수 없다는 오류가 난다.
- test/sqlite-dialog-adapter.test.js: 없는 파일로 저장하면 빈 데이터베이스가 생기고 무결성 검사가 통과하며, 있는 파일은 그대로이고 없는 폴더는 만들지 않는다. 실패하는 Test 경우는 없는 폴더 안의 파일로 바꿨다.

## 설치본 결과

Windows 설치본 0.413.0(커밋 09954c78)을 프로필 s160으로 띄워 DataGrip 모드에서 확인했다.

- 시험 폴더는 qa-0403/dg(DataGrip 모드)다. cte.sql에는 방언도 데이터 소스도 없고, notes.sql은 MySQL이며 local.sqlite가 붙어 있다.
- Files에서 cte.sql을 열자 편집기 탭 아래에 노란 안내 줄이 섰다. 왼쪽부터 경고 아이콘, "SQL dialect is not configured.", 링크 "Change dialect to…"와 "Cancel", 오른쪽 끝 톱니 순서였다. notes.sql 탭에는 안내 줄이 없었다.
- Change dialect to…는 SQL Dialects 창을 열었다. Global SQL Dialect와 Project SQL Dialect는 <None>이고, Path | SQL Dialect 표에 "...\cte.sql Generic SQL"과 "...\notes.sql MySQL"이 있었다. Cancel로 닫았다.
- 톱니는 그 아래로 여섯 줄 목록을 열었고, 첫 줄 Edit inspection profile setting이 골라진 채 모든 줄이 꺼져 있었다. Escape로 닫았다.
- 안내 줄의 Cancel을 누르자 안내 줄이 사라졌다. 탭을 닫고 Files에서 다시 열어도 다시 서지 않았다.
- 0.412.0에서 고친 것: reports 폴더의 New ▸ Data Source in Path에 없는 파일 이름 spare.sqlite를 적고 Driver를 SQLite로 골라 OK를 누르자 Data Sources and Drivers가 이름 spare.sqlite, 파일 reports\spare.sqlite로 열렸다. 그 창의 OK가 막히지 않고 닫혔고, reports\spare.sqlite가 4096바이트 빈 데이터베이스로 생겼다(무결성 검사 ok, 표 0개). Database Explorer에 local.sqlite와 spare.sqlite가 함께 섰다.
- 주 메뉴 세기: Window ▸ Active Tool Window의 줄은 메뉴를 셀 때 어느 도구 창이 활성인지에 따라 켜지고 꺼진다. 이번에는 Java 모드 Window 메뉴의 켜진 줄이 0.412.0보다 8개 많았는데 기능이 바뀐 것이 아니다. 원본에서 켜져 있고 우리 것이 꺼진 줄은 IntelliJ IDEA 38개, DataGrip 27개로 0.412.0과 같다.
- 주 메뉴의 켜진 행은 Java 430개(꺼짐 99), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 681개로, 원본 메뉴 행 841개의 81.0%다.
