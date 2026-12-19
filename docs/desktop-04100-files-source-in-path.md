# Desktop 0.410.0: New > Data Source in Path in the Files window

DataGrip 모드 Files 창의 폴더와 파일 메뉴에서 New ▸ Data Source in Path가 켜지고, 누르면 New Data Source 창이 그 줄의 폴더를 기준으로 열린다. Alt+Insert New 목록의 같은 줄도 켜진다.

## 원본에서 본 것

2026-12-20에 DataGrip 2026.3 격리 프로젝트 grid-observe에서 보았다.

- Files 창 reports 폴더 메뉴의 New ▸: SQL File, 구분선, File, Scratch File(Ctrl+Alt+Shift+Insert), Directory, Markdown File, 구분선, Data Source in Path.
- Data Source in Path를 누르니 "New Data Source" 창이 열렸다. Path 칸에 new_file이 선택되어 있었고, 그 오른쪽에 … 단추와 위아래 화살표, 아래에 빈 Driver 목록, OK와 Cancel이 있었다. File ▸ New ▸ Data Source in Path로 여는 창과 같다.
- … 단추는 "Select Database Location" 파일 선택 창을 열었다. 어느 폴더에서 열리는지는 읽지 못했고, 취소로 닫았다. New Data Source 창도 Cancel로 닫았다.

## 바뀐 것

- desktop/workbench/rocketbrainTitlebarMenu.ts: Files 창 파일과 폴더 메뉴의 New ▸ Data Source in Path에 `rocketbrain.desktop.newSourceInPath`를 단다. 이 명령은 0.309.0부터 File ▸ New에 있던 것이다.
- src/project-new-elements.js: Alt+Insert New 목록의 Data Source in Path를 켜고, 고르면 같은 창을 연다.

## 원본과 다른 점과 내가 정한 것

- 창의 기준 폴더는 Files 창에서 고른 줄의 폴더다(파일이면 그 파일이 있는 폴더). File ▸ New에서 쓰는 규칙과 같다. 원본의 파일 선택 창이 어디서 열리는지는 보지 못했다.
- 파일 줄 메뉴의 같은 줄은 원본에서 따로 누르지 않았다. 폴더 줄과 같은 창을 연다고 정했다.

## 시험

- test/db-files-source-in-path.test.js: Files 창 파일과 폴더 메뉴의 New ▸ Data Source in Path가 그 명령으로 켜지는 것.
- test/project-new-elements.test.js: New 목록의 줄이 켜져 있고, 고르면 Files 줄의 폴더로 창을 여는 것.

## 0.409.0 설치본에서 고친 것

- 0.409.0에서 빌드 파일 없이 src/test/java 배치만 있는 시험 폴더(qa-0409/mv)의 TillTest.java 줄로 More Run/Debug ▸ Modify Run Configuration…을 누르자 창 대신 "Rocketbrain Java: Java test projects must be inside an open local workspace."가 떴다. 명령이 창을 열기 전에 테스트 탐색부터 돌렸고, 이 폴더에서는 탐색이 실패한다.
- src/java/project-tests-vscode.js: 소스에서 읽었거나 이미 탐색한 테스트 클래스면 탐색 없이 창을 연다. 어느 쪽에도 없는 클래스일 때만 탐색한다.
- test/java-project-tests-vscode.test.js: 탐색이 실패하는 상태에서 소스에서 읽은 클래스의 창이 열리고, 모르는 클래스는 탐색 오류를 알리는 것.

## 설치본 결과

Windows 설치본 0.410.0(커밋 8f97b2b4)을 프로필 s160으로 띄워 DataGrip 모드와 IntelliJ 모드에서 확인했다.

- 시험 폴더는 qa-0403/dg(DataGrip 모드)와 0.409.0 때 만든 qa-0409/mv(IntelliJ 모드, 빌드 파일 없이 src/main/java와 src/test/java만 있는 폴더)다.
- Files 창 reports 폴더 메뉴의 New ▸에 SQL File, 구분선, File, Scratch File(Ctrl+Alt+Shift+Insert), Directory, Markdown File, 구분선, Data Source in Path가 있었고 Data Source in Path는 켜져 있었다.
- Data Source in Path를 누르자 "New Data Source" 창이 열렸다. Path 칸에 new_file이 선택되어 있었고 … 단추와 위아래 화살표, Driver 목록, OK와 Cancel이 있었다. Cancel로 닫았고 파일은 생기지 않았다.
- notes.sql 메뉴의 New ▸에도 Data Source in Path가 켜져 있었다(Query Console, Query File… 다음).
- reports 줄에서 Alt+Insert를 누른 New 목록의 Data Source in Path도 켜져 있었고, 고르자 같은 창이 열렸다(Driver 목록: Apache Derby, DuckDB, H2, HSQLDB, SQLite). Cancel로 닫았다.
- 0.409.0에서 고친 것: qa-0409/mv의 TillTest.java 줄로 More Run/Debug ▸ Modify Run Configuration…을 누르자 "Create Run Configuration: 'TillTest'" 창이 열렸다. 이름 칸에 TillTest가 선택되어 있었고 Store as project file, Modify options(Alt+M), 모듈 SDK, -cp mv, -ea, Class와 demo.TillTest, Working directory, Environment variables, 칩 세 개, OK/Cancel/Apply가 있었다. Cancel로 닫았고 폴더에 아무것도 생기지 않았다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다.
