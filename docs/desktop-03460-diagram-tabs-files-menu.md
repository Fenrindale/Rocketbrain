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

설치본 확인 전.
