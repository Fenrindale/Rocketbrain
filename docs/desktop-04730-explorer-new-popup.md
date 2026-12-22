# Desktop 0.473.0: Database Explorer의 New 팝업(Alt+Insert, + 단추)

Database Explorer에서 Alt+Insert를 누르면 원본 DataGrip처럼 제목 "New" 목록 팝업이 고른 줄 아래에 열린다. 그 줄에서 File ▸ New에 보이는 줄이 같은 차례와 구분선으로 나오고, Folder는 "Create a New Folder"로 나온다. 도구 모음의 + 단추(New)는 같은 모양의 팝업으로 Query Console, Query File…, 데이터 소스 줄, Folder, Driver를 연다. 0.472.0까지는 둘 다 "Choose an object to create" 입력란이 있는 Code OSS 빠른 선택이었고 Query Console, Data Source, Import from Clipboard, Workspace Data Source, JDBC Driver만 있었다.

## 원본에서 본 것

DataGrip 2026.3, 2026-12-22, 프로젝트 grid-observe. 줄을 눌러 고르고 Alt+Insert나 + 단추를 눌러 목록을 읽고 Escape로 닫았다. 아무것도 만들지 않았다. 끝나면 second.sqlite를 다시 골랐다.

- Alt+Insert, second.sqlite(데이터 소스): Project…, 구분선, SQL File, 구분선, New Scratch File, Query Console, Query File…, 구분선, Virtual View, 구분선, Data Source ▸, Data Source from Cloud Provider ▸, Data Source Templates, Workspace Data Source, Data Source from File/Folder, Data Source from URL, DDL Data Source, 구분선, Create a New Folder, Driver. 줄마다 아이콘이 있고 단축키가 오른쪽에 있다.
- Alt+Insert, 데이터 소스 폴더 `rbq`: Project…, SQL File, New Scratch File, 데이터 소스 줄들, Create a New Folder, Driver. Query Console과 Query File…은 없다.
- Alt+Insert, 스키마 `main`: Query File… 다음에 Table, View, Virtual View. Create a New Folder는 없다.
- Alt+Insert, Server Objects: Query Console, Query File… 다음에 바로 데이터 소스 줄들.
- + 단추, second.sqlite, 스키마 `main`, Server Objects: Query Console, Query File…, 구분선, 데이터 소스 줄들, 구분선, Folder, Driver. 스키마에서도 Table, View는 없다.
- + 단추, `rbq`: 데이터 소스 줄들, Folder, Driver.
- 원본 키맵에서 Alt+Insert는 New(NewElement)와 Generate 둘이다. 나무에서는 New가 열린다.

## 바뀐 것

- desktop/workbench/rocketbrainDatabaseTreeMenu.ts: File ▸ New의 줄에서 팝업의 줄을 만드는 `databaseNewList`. 메뉴에서 그 줄이 보이는지와 켜지는지를 그대로 따른다. 명령이 없는 줄은 꺼진 채 남는다. 하위 줄(Data Source ▸의 엔진들)은 한 단계로 들어간다.
- desktop/workbench/rocketbrainMenuCommands.ts: `rocketbrain.desktop.databaseNew`(Alt+Insert)와 `rocketbrain.desktop.databaseToolbarNew`(+ 단추). 고른 줄의 명령을 메뉴와 같은 인자로 부른다. + 단추의 팝업은 단추 아래에 열린다.
- desktop/workbench/rocketbrainTitlebar.ts: 도구 모음의 New가 새 명령을 부른다.
- desktop/keyboard-defaults.cjs: Database Explorer의 Alt+Insert가 새 명령을 부른다.
- desktop/workbench/rocketbrainTitlebarMenu.ts: File ▸ New에서 Query File… 다음, 객체 줄 앞에 구분선을 넣었다. 원본 팝업에 그 자리 구분선이 있다.

## 원본과 다른 점과 내가 정한 것

- 원본 팝업은 꺼진 줄을 보이지 않는 것으로 보인다. 여기서는 동작이 없는 줄(Project…, Virtual View, DDL Data Source, 데이터 소스에서의 Create a New Folder, + 단추의 Folder)을 꺼진 채 보인다.
- + 단추의 Folder는 데이터 소스 폴더에서만 켜진다. 원본에서 다른 줄에서 누르면 무엇을 하는지는 보지 않았다.
- 아이콘은 Code OSS 아이콘으로 골랐다.

## 시험

- test/desktop-new-from-explorer.test.js: Alt+Insert 팝업의 줄과 구분선(데이터 소스, 폴더, 스키마, 객체 없는 줄), + 단추 팝업의 줄(편집기에 포커스가 있던 뒤에도), 고른 줄이 부르는 명령과 인자, 하위 줄이 한 단계인 것.

## 설치본 결과

0.473.0 설치본을 받아 설치하고 눌러 봤다(2026-12-22).

- Database Explorer에서 줄을 누르고 Alt+Insert를 누르자 제목 "New" 팝업이 그 줄 아래에 열렸다. 줄과 구분선은 원본에서 본 것과 같았다.
  - second.sqlite: Project…(꺼짐), SQL File, New Scratch File, Query Console, Query File…, Virtual View(꺼짐), 데이터 소스 줄들(DDL Data Source 꺼짐), Create a New Folder(꺼짐), Driver.
  - 데이터 소스 폴더 `QA 0.166`: Query Console과 Query File… 없이 데이터 소스 줄들, Create a New Folder(켜짐), Driver.
  - 스키마 `main`: Query File… 다음에 Table, View, Virtual View(꺼짐). Create a New Folder는 없다.
  - Server Objects: Query Console, Query File… 다음에 바로 데이터 소스 줄들.
- `main`의 팝업에서 Table을 고르자 Create 창(`table_name`, Preview `create table table_name;`)이 열렸다. Escape에서 Warning 창이 떴고(원본과 같다), 그 OK로 아무것도 만들지 않고 닫았다.
- 도구 모음 + 단추: `main`을 고른 뒤에는 Query Console, Query File…, 데이터 소스 줄들, Folder(꺼짐), Driver였고 Table과 View는 없었다. `QA 0.166`을 고른 뒤에는 데이터 소스 줄들, Folder(켜짐), Driver였다. 팝업은 단추 아래에 열렸다.
- 주 메뉴의 켜진 행은 Java 425개(꺼짐 102), Database 258개(꺼짐 60)다. 두 모드를 합친 켜진 행은 679개로, 원본 메뉴 행 841개의 80.7%다.
