# Desktop 0.412.0: Attach Data Source on an SQL file in Files

DataGrip 모드 Files 창에서 SQL 파일 메뉴에 Attach Data Source가 생긴다. 고른 데이터 소스가 그 파일의 데이터 소스가 되고, 파일은 그 뒤로 그 데이터 소스의 콘솔처럼 실행된다.

## 원본에서 본 것

DataGrip 2026.3 격리 프로젝트 grid-observe에서 2026-12-19와 2026-12-20에 보았다.

- notes.sql(데이터 소스 없음) 메뉴: Run 'notes.sql', More Run/Debug 다음 구분선 아래에 Attach Data Source가 있고, 그 아래 구분선 다음이 Open in Right Split이다. .gitignore(SQL 파일이 아닌 파일) 메뉴에는 이 줄이 없다.
- Attach Data Source를 누르면 "Data Sources" 목록 팝업(너비 251)이 뜬다. 첫 줄은 Database Explorer에서 골라 둔 데이터 소스 fixture.maria(열릴 때 골라져 있음), 둘째 줄은 "All ›"이다.
- All에서 오른쪽 화살표를 누르면 옆에 제목 없는 목록(124×97)이 열린다. second.sqlite(골라져 있음), fixture.maria, 빈 칸, observe.sqlite가 있었다. Escape 두 번으로 닫았고 아무것도 고르지 않았다(고르면 .idea/data_source_mapping.xml이 바뀐다).
- 이미 observe.sqlite에 붙은 intent.sql: Files 줄에 데이터 소스 아이콘과 이름 뒤 회색 "[observe.sqlite]"가 붙는다. 편집기 탭은 "intent.sql [observe.sqlite]", 창 제목도 같다. Database Explorer의 observe.sqlite 아래에 Query Files (1)이 있다. 편집기 위 도구 막대는 콘솔과 같다(Run, 스키마 "main ▾", 데이터 소스 "observe.sqlite ▾").
- DataGrip은 붙인 것을 .idea/data_source_mapping.xml의 DataSourcePerFileMappings에 파일 주소와 데이터 소스 uuid로 적는다.

## 바뀐 것

- desktop/workbench/rocketbrainNewElement.ts: 목록 팝업의 줄이 자기 목록(rows)을 가질 수 있다. 그런 줄은 오른쪽에 화살표가 있고, 오른쪽 화살표, Enter, 클릭, 마우스 올림으로 옆에 제목 없는 목록을 연다. 그 목록에서 위아래로 고르고 Enter나 클릭으로 끝내며, 왼쪽 화살표와 Escape는 그 목록만 닫는다.
- src/db/attach-data-source-vscode.js: 명령 rocketbrain.db.files.attachDataSource. "Data Sources"에 지금 초점이 있는 데이터 소스(Database Explorer에서 고른 것, 없으면 앞 편집기의 것)와 All(모든 데이터 소스)을 보이고, 고른 데이터 소스를 파일에 붙인다.
- src/database-workbench.js:
  - attachSqlFile: 파일과 데이터 소스를 이어 둔다(이미 있던 SQL 파일 데이터 소스 저장소). 파일에 다른 데이터 소스의 세션이 있었으면 닫는다. 다른 편집기와 함께 쓰는 세션이면 이 파일만 떼어 낸다. 트랜잭션이 열려 있거나 실행 중이면 거절한다.
  - 붙인 SQL 파일은 콘솔처럼 처음 실행할 때 그 데이터 소스에 연결하고, 커서 위치 문장 실행, Execute to File, Explain Plan의 문장 고르기, 매개변수, 트랜잭션 설정을 콘솔과 같은 길로 한다.
- src/db/datagrip-files-vscode.js: 붙인 SQL 파일 줄은 이름 뒤에 "[데이터 소스 이름]"을 보이고 데이터베이스 아이콘을 쓴다. 붙인 것이 바뀌면 Files를 다시 그린다.
- 메뉴(desktop/workbench/rocketbrainTitlebarMenu.ts): DataGrip Files 파일 메뉴의 More Run/Debug 다음에 구분선, Attach Data Source(SQL 파일에서만), 구분선.
- package.json: 명령 선언.

## 원본과 다른 점과 내가 정한 것

- 원본에서 데이터 소스를 실제로 고르지는 않았다(시험 프로젝트 설정이 바뀌므로). 고른 뒤의 모습은 이미 붙어 있던 intent.sql에서 본 것을 따랐다.
- 붙인 것은 .idea/data_source_mapping.xml이 아니라 Rocketbrain 작업 공간 상태에 둔다. Rocketbrain 데이터 소스는 DataGrip 프로젝트의 데이터 소스 uuid와 같지 않아 그 파일의 값을 쓸 수 없다.
- All 목록은 Database Explorer 순서로 보인다. 원본 목록에 있던 빈 칸이 무엇을 나누는지는 알지 못해 넣지 않았다.
- 초점이 있는 데이터 소스가 없으면 All 한 줄만 보인다(원본에서 보지 못한 경우).
- Files 줄의 아이콘은 데이터 소스 종류별 아이콘이 아니라 데이터베이스 아이콘 하나다.
- 붙인 파일의 편집기 위 도구 막대, 데이터 소스와 스키마 바꾸기 단추는 이번에 다루지 않았다.

## 시험

- test/db-attach-data-source.test.js: 메뉴 줄 자리와 조건, "Data Sources" 줄, 명령이 고른 데이터 소스를 붙이는 것(빈 선택, SQL이 아닌 파일, IntelliJ IDEA 모드는 붙이지 않음), 작업대에서 붙인 파일의 이름과 데이터 소스, 그 데이터 소스의 세션만 열리는 것, 다른 데이터 소스를 붙이면 세션이 닫히는 것.
- test/desktop-new-element.test.js: 자기 목록을 가진 줄이 옆에 목록을 열고, 왼쪽 화살표로 닫히고, 그 목록의 줄이 팝업을 끝내는 것.

## 설치본 결과

Windows 설치본 0.412.0(커밋 9b7da008)을 프로필 s160으로 띄워 DataGrip 모드에서 확인했다.

- 시험 폴더는 qa-0403/dg(DataGrip 모드)다. .idea/sqldialects.xml에서 notes.sql은 MySQL이다.
- Files의 notes.sql 메뉴: Run 'notes.sql', More Run/Debug 다음 구분선 아래에 Attach Data Source가 켜진 줄로 있고, 그 아래 구분선 다음이 Open in Right Split이다.
- 데이터 소스가 하나도 없을 때 Attach Data Source는 "Add a data source before attaching one to a SQL file." 알림만 냈다(원본에서 보지 못한 경우).
- reports 폴더에 SQLite 파일 local.sqlite를 두고 New ▸ Data Source in Path로 데이터 소스를 만든 뒤, Database Explorer에서 local.sqlite를 고르고 Attach Data Source를 눌렀다. "Data Sources"에는 All 한 줄만 있었다. notes.sql은 MySQL이라 SQLite 데이터 소스가 맞지 않기 때문이다(원본도 방언에 맞는 데이터 소스만 위에 보였다). 오른쪽 화살표로 All 옆 목록에 local.sqlite가 열렸고 Enter로 붙였다.
- 붙인 뒤 Files 줄은 데이터베이스 아이콘과 "notes.sql [local.sqlite]", 편집기 탭은 "notes.sql [local.sqlite]"가 되었고 편집기 도구 막대 맨 앞에 실행 단추가 섰다.
- 원본과 다른 점: Data Source in Path에 아직 없는 파일 이름을 적고 OK를 누르면 Data Sources and Drivers의 OK가 "ENOENT … realpath" 오류로 막혔다. 원본은 경로 칸에 new_file을 먼저 넣어 두므로 새 파일을 만드는 쓰임이 기본이다. 0.413.0에서 빈 데이터베이스 파일을 만들도록 고친다.
- 0.411.0 설치본에서 추가로 본 것: 같은 창에서 Driver를 SQLite로 고르고 OK를 누르면 Data Sources and Drivers 창이 이름 local.sqlite, 드라이버 SQLite, 파일 reports\local.sqlite로 열렸다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다.
