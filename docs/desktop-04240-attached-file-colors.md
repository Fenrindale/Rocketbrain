# Desktop 0.424.0: an attached SQL file takes the color of its data source

DataGrip 모드에서 데이터 소스에 붙은 SQL 파일은 그 데이터 소스의 Set Color 색을 편집기 탭과 Files 창 줄에 띤다. 지금까지는 쿼리 콘솔의 탭만 색을 띠었다.

## 원본에서 본 것

DataGrip 2026.3의 격리 프로젝트 grid-observe에서 2026-12-20에 보았다. intent.sql은 observe.sqlite에 붙어 있다.

- observe.sqlite에 Blue를 주었을 때 Files 창의 intent.sql 줄이 파란 띠를 얻었다.
- observe.sqlite의 스키마 main에 Teal을 주었을 때 Files 창의 intent.sql 줄과 intent.sql 탭이 청록이 되었다(docs/desktop-04230-row-colors.md).
- 데이터 소스가 없는 cte.sql, notes.sql의 줄과 탭은 그대로였다.

## 바뀐 것

- src/db/sql-file-profiles.js, src/database-workbench.js: 데이터 소스에 붙은 SQL 파일 목록을 확장 안에서 꺼내 쓸 수 있게 한다.
- src/db/connection-profiles-vscode.js: 색을 보낼 때 붙은 파일의 Files 줄(줄 id가 파일 주소다)과 열린 탭을 그 데이터 소스와 함께 보낸다. 파일을 붙이거나 뗄 때 다시 보낸다.
- desktop/workbench/rocketbrainFileColors.ts, rocketbrainTitlebar.ts: Files 창 줄을 받아 그 파일의 데이터 소스 색을 칠한다.

## 원본과 다른 점과 내가 정한 것

- 원본에서 intent.sql은 스키마 main의 색을 따랐다. 우리 파일 연결에는 스키마가 없어서 데이터 소스의 색만 따른다.
- Files 줄은 탭과 같은 설정(Database Explorer 설정의 Editor tabs)을 따른다. 원본에서 이 설정을 바꿔 본 적은 없다.
- 줄 색은 Files 창에만 칠한다. 원본 Project 창은 이번에 보지 않았다.

## 시험

- test/desktop-data-source-colors.test.js: 붙은 파일의 Files 줄과 탭이 데이터 소스 색을 띠고, 다른 파일은 띠지 않는 것. 확장이 붙은 파일과 그 탭을 데이터 소스와 함께 보내는 것.

## 설치본 결과

설치본 확인 전.
