# Desktop 0.482.0: DDL Data Source

SQL 파일을 데이터 소스처럼 쓴다. File ▸ New ▸ DDL Data Source나 Database Explorer의 New 팝업에서 만들고, 파일들이 만드는 스키마, 표, 열, 키, 인덱스, 트리거, 뷰가 Database Explorer에 나온다. 표나 뷰를 누르면 그 파일의 정의로 간다.

## 원본에서 본 것

DataGrip 2026.3, 2026-12-22, 프로젝트 grid-observe. File ▸ New ▸ DDL Data Source를 눌러 창만 읽고 Cancel로 닫았다. 데이터 소스를 만들지는 않았다.

- Data Sources and Drivers 창이 열리고, 왼쪽 목록에 "DDL Data Sources" 제목과 새 줄 "DDL data source"가 골라져 있다.
- 오른쪽: Name 칸, Color, Add comment. 탭 Sources와 New File Layout.
- Sources: 도구 단추 Add, Remove, Up, Down, Configure SQL Dialect(처음에는 Add만 켜짐), 가운데 링크 "Add directories or DDL files", 켜진 Auto sync, 경고 "Incomplete configuration: No DDL files specified", "Dialect: UNKNOWN". 이 상태에서도 OK와 Apply는 켜져 있다.
- Add를 누르면 DDL Files, Files Scope ▸ 목록이 나온다.
- New File Layout: Layout(File per object by schema), Root path, Code style(Default), Qualify objects with schema names(Auto), Place constraints(Inside column), Regenerate database-provided code(꺼짐), Reformat generated code(켜짐), Default schemas/databases.
- 왼쪽 아래 DDL Mappings 구역은 비어 있으면 "No matches found"다.

만든 뒤의 동작은 원본에서 보지 않고 [JetBrains 문서](https://www.jetbrains.com/help/datagrip/ddl-data-sources.html)를 따랐다. SQL 파일의 DDL로 만든 구조이고, Database Explorer에 나오며, Auto sync가 켜져 있으면 파일이 바뀔 때 새로 읽는다. 트리의 단계와 줄을 눌렀을 때의 일은 문서에 없다.

## 바뀐 것

- src/db/ddl-files.js: SQL 파일들을 읽어 스키마와 객체로 만든다. CREATE TABLE·VIEW·INDEX·TRIGGER, ALTER TABLE의 ADD·DROP COLUMN·RENAME TO, DROP, USE, SET search_path를 안다. mysqldump의 `/*!…*/`와 DELIMITER, pg_dump의 `$$` 몸체, SQL Server의 대괄호와 GO도 읽는다. 읽지 못하는 문장은 건너뛴다.
- src/db/ddl-sources.js: 작업 공간에 저장, 디렉터리 안의 `.sql`과 `.ddl` 찾기, 트리의 줄, 파일 감시, 창의 세션.
- src/db/connection-profiles-vscode.js, src/db/database-explorer-tree.js, src/database-workbench.js: 창과 Database Explorer에 붙인다.
- desktop/workbench/rocketbrainDatabaseDialogs.ts: 창의 오른쪽 화면(`ddlSourcePage`).
- desktop/workbench/rocketbrainTitlebar.ts, desktop/workbench/rocketbrainDataSourceDialogState.ts, desktop/workbench/rocketbrainWorkbench.css: 왼쪽 목록의 "DDL Data Sources", 새 데이터 소스 목록의 DDL Data Source, 모양.
- desktop/workbench/rocketbrainTitlebarMenu.ts: File ▸ New와 Database Explorer New의 DDL Data Source 줄을 켠다.

## 원본과 다른 점과 내가 정한 것

- New File Layout 탭, Files Scope, Color, Add comment, DDL Mappings는 아직 꺼져 있거나 없다. DDL을 파일로 쓰는 일(Dump to DDL Data Source)이 아직 없기 때문이다.
- Windows의 파일 창은 파일과 디렉터리를 함께 고르지 못해, Add 목록에 DDL Files와 Directories를 따로 둔다.
- 스키마 이름이 없는 객체는 SQLite면 `main`, PostgreSQL이면 `public`, SQL Server면 `dbo`, 그 밖에는 `default` 아래에 둔다. USE와 SET search_path가 있으면 그것을 따른다.
- 함수, 프로시저, 시퀀스, 타입은 트리에 나오지 않는다. 뷰의 열은 이름만 나오고, `select *`인 뷰의 열은 나오지 않는다.
- SQL 편집기의 자동 완성과 이동은 아직 이 데이터 소스를 쓰지 않는다.
- 파일 하나는 8MB, 모두 64MB, 2000개까지 읽는다.

## 시험

- test/ddl-data-source.test.js: mysqldump, pg_dump, SQL Server 글에서 읽은 객체, SQLite가 같은 글로 만든 표·열·기본값·키와의 비교, 트리의 줄과 파일로 가기, 파일이 바뀔 때 다시 읽기, 창의 세션(초안, Apply, 이름 겹침, 복제와 지우기), 브라우저에서 그린 화면의 차례와 단추.
- test/desktop-new-from-explorer.test.js: New 팝업에서 켜진 줄.

## 설치본 결과

0.482.0 설치본을 받아 설치하고 눌러 봤다(2026-12-22~23).

- File ▸ New ▸ DDL Data Source가 Data Sources and Drivers 창을 열고, 왼쪽 "DDL Data Sources" 아래에 "DDL data source"가 골라져 있었다. 이름, 탭, 도구 단추, 링크, Auto sync, 경고, Dialect의 차례가 원본에서 본 것과 같았다.
- 링크 "Add directories or DDL files" ▸ Directories로 시험 폴더를 넣고, 이름을 `shop ddl`, 방언을 SQLite로 바꾸고 OK를 눌렀다. 잘못 넣은 폴더는 Remove로 지워졌다.
- Database Explorer의 `shop ddl` 아래에 `main`, `tables 2`(`crate`, `item`), `views 1`이 나왔다. `crate`의 열은 `id integer`(열쇠 아이콘), `label varchar(40) = 'none'`, `weight decimal(8,2)`이고 키가 하나였다.
- 표를 두 번 누르거나 Enter를 누르면 `shop.sql`의 그 표 이름으로 갔다.
- 폴더에 새 파일을 만들거나 파일의 표 이름을 바꾸자 트리가 바로 따라왔다.
- 앱을 다시 시작한 뒤에도 데이터 소스와 방언, Auto sync 설정이 남아 있었다. 창에서 지우고 OK를 누르자 트리에서 없어졌다.
- 문제: 데이터 소스를 고르고 Refresh를 누르면 다시 읽지 않고 "Select a data source, schema, table, view, or column in Database Explorer."라는 오류가 나온다. Auto sync가 꺼져 있으면 앱을 다시 시작하거나 창에서 고쳐야 새 내용이 나온다.
- 다른 점: 창의 탭 줄이 너무 높다. 데이터 소스를 고르고 도구 모음의 Data Sources…를 누르면 다른 데이터 소스가 골라진 채 열린다. 데이터 소스와 표에 오른쪽 클릭 메뉴가 없다.
- 위의 문제와 다른 점은 0.483.0에서 고친다.
- 주 메뉴의 켜진 행은 Java 425개(꺼짐 102), Database 254개(꺼짐 68)다. 두 모드를 합친 켜진 행은 675개로, 원본 메뉴 행 841개의 80.3%다.
