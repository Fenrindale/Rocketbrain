# Desktop 0.346.0 Diagram tabs, Files window file menu and data source rows

도표는 원본처럼 대상마다 탭을 따로 연다. DataGrip 모드의 Files 창에서 프로젝트 파일의 오른쪽 클릭 메뉴와 키가 동작하고, 데이터 소스 메뉴의 세 행을 켰다.

## 원본 기록

- 도표: DataGrip 2026.3 격리본에서 crate 표의 도표와 second.sqlite 전체 도표가 각각 "crate", "second.sqlite" 탭으로 열려 둘 다 남았다(`_local/qa-0344/observed.md`).
- Files 창 파일 메뉴의 행과 순서는 2026-12-10 기록(`docs/original-context-menus-20261210.md`)을 따른다. 원본에서 파일을 지우거나 옮기는 동작은 누르지 않았다.

## 바뀐 것

- 도표 탭: 표 하나, 데이터 소스 전체마다 탭이 따로 열린다. 같은 대상을 다시 열면 그 탭으로 간다. 연결된 MySQL, MariaDB 카탈로그가 바뀌면 그 카탈로그의 탭들이 모두 "다시 열기" 상태가 되고, 한 탭에서 새로 고치면 같은 카탈로그의 탭이 모두 다시 그려진다. 논리 관계를 더하거나 지우면 같은 연결의 다른 탭에도 보인다.
- Database Explorer: SQLite, PostgreSQL, JDBC 데이터 소스의 스키마, 표, 뷰 행에서도 Diagrams ▸ Show Diagram…, Show Diagram Popup…이 켜진다(0.345.0에서는 데이터 소스 행에서만 켜졌다).
- 데이터 소스 메뉴: Copy/Paste ▸ Copy Data Source, Diagnostics ▸ Generate Introspector Diagnostic Files, Diagnostics ▸ Force Refresh가 기존 동작에 이어진다. 뒤의 둘은 MySQL, MariaDB가 연결되어 있을 때만 켜진다.
- Files 창 파일 메뉴: New ▸ Query Console, New ▸ Query File…, Cut, Copy, Copy Path/Reference…, Paste, Rename…, Refactor ▸ Rename…, Move File…, Safe Delete…, Delete…, Open In ▸ Explorer, Open in Associated Application, Path Popup, Terminal, Reload from Disk가 동작한다.
- Files 창 키: 프로젝트 안의 파일이나 폴더를 고르면 Shift+F6, Delete, F6, Ctrl+X, Ctrl+C, Ctrl+V, Ctrl+Alt+F12가 위 동작을 한다. F5는 전처럼 Files 창의 Copy File…이다.

## 원본과 다른 점과 내가 정한 것

- 원본에서 같은 대상의 도표를 다시 열었을 때 기존 탭으로 가는지는 보지 않았다. 편집기 파일처럼 기존 탭으로 가게 했다.
- Files 창의 Rename, Move, Delete, Safe Delete, Copy Path/Reference 창은 IntelliJ IDEA 모드의 Project 창과 같은 창을 쓴다. 원본 DataGrip에서 이 창들은 열어 보지 않았다. Database 모드에는 Java 엔진이 없으므로 .java 파일도 그냥 파일로 이름을 바꾸고 옮기며, 사용처를 찾지 않는다.
- Files 창의 Find Usages, Inspect Code…, Reformat Code, Override File Type, Run Current File, Compare With…, Diagrams 행은 아직 꺼져 있다.

## 시험

- `test/schema-erd.test.js`: 대상마다 따로 열리는 탭, 같은 대상의 탭 재사용, 카탈로그 변경 뒤의 상태와 새로 고침, 닫은 탭 다시 열기.
- `test/database-tree-menu.test.js`: 모든 엔진의 스키마, 표, 뷰 행에서 켜진 Diagrams.
- `test/project-files.test.js`: Files 창 행으로 하는 이름 바꾸기(엔진 없이), 폴더 지우기, 프로젝트 폴더 제외, 잘라서 붙이기, Terminal, Reload from Disk.
- `test/desktop-keyboard-defaults.test.js`: Files 창의 파일 키.

## 설치본 결과

설치한 0.346.0(커밋 6dc50dcc)에서 시험용 프로젝트로 확인했다.

- DataGrip 모드의 second.sqlite 콘솔에서 캐럿을 aa_child에 두고 Ctrl+Alt+Shift+U를 누른 뒤, 캐럿을 SELECT에 두고 다시 누르니 "aa_child"와 "second.sqlite" 탭이 둘 다 남았다.
- Database Explorer의 SQLite 표 crate 행에서 Diagrams ▸ Show Diagram…을 누르니 "crate" 탭이 따로 열렸다. 세 도표 탭이 함께 남았다.
- Files 창에서 시험용으로 만든 notes-0346.txt를 고르고 Shift+F6을 누르니 Rename 창이 열렸고, notes-0346b.txt로 바꾸니 디스크의 파일 이름도 바뀌었다.
- 같은 파일에서 F6을 누르니 Move 창이 열렸고, 대상 폴더를 docs로 바꾸고 Refactor를 누르니 docs 아래로 옮겨졌다.
- Ctrl+Alt+F12를 누르니 그 파일에서 드라이브까지의 Path Popup이 열렸다. 행은 고르지 않고 Escape로 닫았다(행을 고르면 탐색기가 열린다).
- Delete를 누르니 "Delete file "notes-0346b.txt"?" 창이 열렸고 OK를 누르니 파일이 지워졌다. 내가 만든 시험용 파일이다.
- notes.txt의 Open In ▸ Terminal을 누르니 프로젝트 폴더에서 새 터미널 탭이 열렸다. Open In ▸ Explorer와 Open in Associated Application, Cut, Copy, Paste는 누르지 않았다.
- 다른 점: 이번 실행에서는 MariaDB 데이터 소스가 연결되지 않아 Diagnostics ▸ Force Refresh와 Generate Introspector Diagnostic Files가 꺼진 채였다. 연결되지 않으면 꺼지는 것은 의도한 대로지만, 연결된 상태에서 누르는 것은 이번에 확인하지 못했다.
- 다른 점: 터미널에 포커스가 있을 때 Alt+1을 누르니 Database Explorer로 가지 않고 터미널의 셸이 그 키를 받았다. 원본 터미널에서 Alt+1이 어떻게 되는지는 보지 않았다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다. 이번 판은 오른쪽 클릭 메뉴의 행을 이은 판이라 주 메뉴 수는 그대로다.
