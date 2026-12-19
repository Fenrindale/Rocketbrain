# Desktop 0.408.0: Run '<file>' on an SQL file in Files

DataGrip 모드 Files 창에서 .sql 파일 메뉴의 실행 줄이 "Run '<파일 이름>'"으로 나오고, 그 줄과 More Run/Debug는 .sql 파일에서만 나온다.

## 원본에서 본 것

2026-12-19에 DataGrip 2026.3 격리 프로젝트 grid-observe에서 보았다.

- notes.sql 메뉴: Exclude from Project 다음 구분선 아래에 초록 실행 아이콘과 함께 "Run 'notes.sql'"(Ctrl+Shift+F10), 그 아래 More Run/Debug ▸, 구분선, Attach Data Source가 있었다.
- .gitignore 메뉴: Delete…, Override File Type, Exclude from Project 다음 구분선 아래가 바로 Open in Right Split이었다. Run 줄, More Run/Debug, Attach Data Source가 없었다(Reformat Code와 Change Dialect도 없었다).

## 바뀐 것

- desktop/workbench/rocketbrainTitlebarMenu.ts: Files 창 파일 메뉴의 Run Current File과 More Run/Debug에 `rocketbrain.files.sqlFile` 조건을 달고, Files 창 메뉴의 Run Current File 이름을 그 파일 이름으로 바꾼다.
- desktop/workbench/rocketbrainTitlebar.ts: Files 창 포커스가 .sql 파일 줄일 때 그 파일 이름을 줄 이름에 준다.

## 원본과 다른 점과 내가 정한 것

- 누르면 하는 일은 그대로다(전과 같이 그 파일을 실행 구성으로 실행한다).
- .gitignore 외의 다른 파일 종류에서 원본이 무엇을 보이는지는 보지 않았다. .sql이 아닌 파일에서는 모두 숨긴다.
- Reformat Code는 .gitignore에서 원본에 없었지만, 다른 형식 파일에서는 보지 않아 그대로 둔다.

## 시험

- test/db-files-run-rows.test.js: 두 줄의 조건, 작업대가 .sql 파일 줄에서 "Run '<파일>'"을 보이고 .gitignore에서는 숨기는 것.

## 설치본 결과

0.408.0은 DataGrip 모드 Files 창에서 SQL 파일의 실행 줄이 그 파일 이름을 보이게 한 판이다.

- 시험 폴더는 qa-0403/dg(DataGrip 모드)다.
- Files 창 notes.sql 메뉴의 Exclude from Project 다음 구분선 아래에 "Run 'notes.sql'"(Ctrl+Shift+F10)과 More Run/Debug ▸가 있었다.
- readme.txt 메뉴에는 두 줄이 없고 Exclude from Project 다음 구분선 아래가 바로 Open in Right Split이었다.
- "Run 'notes.sql'"을 누르자 전처럼 notes.sql의 "Edit Configuration" 창이 열렸다. 데이터 소스가 정해지지 않아 "Choose a data source to run the SQL on." 오류가 보였고, Cancel로 닫았다.
- 원본 notes.sql 메뉴에서 More Run/Debug 다음에 있던 Attach Data Source는 아직 없다(뒤 판에서 더한다).
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다.
