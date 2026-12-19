# Desktop 0.407.0: Change Dialect (…) to… on an SQL file

DataGrip 모드 Files 창에서 .sql 파일 메뉴의 Delete… 다음 줄에 Change Dialect (…) to…가 나온다. 괄호 안은 그 파일의 SQL 사투리이고, 정해진 것이 없으면 Generic SQL이다. 누르면 "Change SQL Dialect" 목록이 열리고, 고른 사투리는 프로젝트의 `.idea/sqldialects.xml`에 DataGrip과 같은 꼴로 적힌다.

## 원본에서 본 것

2026-12-19에 DataGrip 2026.3 격리 프로젝트 grid-observe에서 보았다.

- Files 창 notes.sql 메뉴: Reformat Code, Delete…, Change Dialect (Generic SQL) to…, Override File Type, Exclude from Project 순서였다.
- 누르자 Files 창 위에 "Change SQL Dialect" 목록 팝업(251×340)이 열렸다. 사투리 35개가 이름순으로 있고, 맨 끝에 구분선과 "SQL Dialects..."가 있었다. 처음 열 때는 첫 줄(Amazon DynamoDB)이 골라져 있었다.
- MySQL을 고르자 같은 줄이 "Change Dialect (MySQL) to…"로 바뀌었다. 다시 열자 맨 위에 MySQL이 골라진 채 있고, 구분선 아래에 35개 목록이 이어졌다.
- 프로젝트의 `.idea/sqldialects.xml`은 `<component name="SqlDialectMappings">` 안에 파일마다 `<file url="file://$PROJECT_DIR$/<경로>" dialect="<이름>" />` 한 줄을 두고 있었다(intent.sql은 SQLite). 사투리 이름 값은 DataGrip 사투리 모듈의 설명 파일에서 언어 이름만 읽어 맞췄다.
- 고른 뒤에도 파일은 IDE가 설정을 저장할 때 쓰므로, 저장된 줄의 자리는 보지 못했다.

## 바뀐 것

- src/db/sql-dialect-mappings.js (새 파일): 사투리 35개의 이름과 파일에 적는 값, `.idea/sqldialects.xml` 읽기와 쓰기.
- src/db/sql-dialects-vscode.js (새 파일): `rocketbrain.db.files.changeDialect`. 목록 팝업을 열고, 고른 사투리를 적고, 파일이 바뀌면 다시 읽어 작업대에 파일별 사투리 이름을 보낸다.
- src/extension.js, package.json: 명령 등록과 선언(DataGrip 모드, 믿는 작업 영역에서만).
- desktop/workbench/rocketbrainTitlebar.ts: `rocketbrain.files.sqlFile` 키(Files 창 포커스가 .sql 파일 줄일 때 참)와 `rocketbrain.desktop.sqlDialects`(파일별 사투리 이름).
- desktop/workbench/rocketbrainTitlebarMenu.ts: Files 창 파일 메뉴의 Delete… 다음 줄과, 그 줄 이름을 파일의 사투리로 바꾸는 부분.

## 원본과 다른 점과 내가 정한 것

- 새 줄은 다른 파일 줄 사이에 경로 순서로 넣는다. 원본 파일에서 intent.sql이 observe.sql보다 앞에 있었던 것을 따른 것이고, 원본이 새 줄을 어디에 두는지는 보지 못했다. 이미 있는 파일 줄은 그 자리에서 값만 바꾼다. 다른 줄과 줄바꿈 꼴은 그대로 둔다.
- 다시 열 때 맨 위 줄은 그 파일의 사투리다. 원본에서 본 것은 한 번 고른 뒤의 모습뿐이라, 맨 위 줄이 "최근에 고른 것"인지 "파일의 것"인지는 가르지 못했다.
- "SQL Dialects..."는 Settings의 Database > SQL Dialects 쪽을 연다. 그 쪽의 표는 아직 파일의 사투리를 보이지 않는다.
- 고른 사투리는 아직 Rocketbrain이 파일을 읽는 방식(문법 검사, 실행)에 쓰이지 않는다. 원본의 편집기 사투리 표시("Generic SQL ▾")와 "SQL dialect is not configured." 띠와 함께 다음에 한다.
- 다른 사투리 이름을 가진 줄(우리 목록에 없는 값)은 읽기만 하고 메뉴 이름에는 쓰지 않는다.

## 시험

- test/db-change-sql-dialect.test.js: 사투리 35개의 순서와 값, 파일 읽기(다른 컴포넌트와 프로젝트 밖 경로 무시), 쓰기(제자리 바꾸기, 경로 순 추가, 새 파일, Windows 줄바꿈, 컴포넌트 없는 파일, 빈 컴포넌트), 팝업 줄 순서, 명령이 파일을 쓰고 이름을 보내는 것, SQL Dialects..., 다른 파일·다른 모드·믿지 않는 작업 영역 거절, 이미 있는 DataGrip 프로젝트의 사투리, 메뉴 자리와 선언, 작업대 키와 줄 이름.

## 설치본 결과

0.407.0은 DataGrip 모드 Files 창에서 SQL 파일의 방언을 바꾸는 Change Dialect 줄을 더한 판이다.

- 시험 폴더는 qa-0403/dg(DataGrip 모드)다. 시작할 때 이 폴더에는 .idea가 없었다.
- Files 창 notes.sql 메뉴의 Delete… 다음에 "Change Dialect (Generic SQL) to…"가 있었다. 누르자 notes.sql 줄 아래에 "Change SQL Dialect" 목록이 열렸고, 첫 줄 Amazon DynamoDB부터 방언이 이름순으로 있었다.
- mysql을 치자 목록이 MySQL 한 줄로 줄었고 위에 친 글자가 보였다. Enter를 누르자 .idea/sqldialects.xml이 생기고 notes.sql의 방언이 MySQL로 적혔다.
- .idea 폴더가 Files 창에 나타나 줄이 한 칸씩 밀렸다. 다시 연 notes.sql 메뉴의 줄은 "Change Dialect (MySQL) to…"였다. data.csv 메뉴에는 이 줄이 없었다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다.
