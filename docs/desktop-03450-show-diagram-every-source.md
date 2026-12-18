# Desktop 0.345.0 Show Diagram for every data source and from the SQL editor

DataGrip 모드의 Navigate ▸ Show Diagram…과 편집기 오른쪽 클릭 메뉴의 Diagrams ▸ Show Diagram…, Show Diagram Popup…을 켰다. Database Explorer의 Diagrams ▸ Show Diagram…은 이제 MySQL과 MariaDB뿐 아니라 SQLite, PostgreSQL, JDBC로 연결한 데이터 소스에서도 열린다.

## 원본 기록

DataGrip 2026.3 격리본의 관찰용 프로젝트에서 보았다. 기록은 `_local/qa-0344/observed.md`, 그림은 `orig-dg/pages-0338/sd*`이다.

- second.sqlite의 콘솔에서 캐럿을 표 이름 crate에 두고 Navigate ▸ Show Diagram을 실행하니 "crate"라는 편집기 탭에 crate 표의 도표가 열렸다.
- 캐럿을 select 키워드에 두니 "second.sqlite"라는 탭에 데이터 소스 전체의 도표가 열렸고 표들이 외래 키로 이어져 있었다. 앞의 탭도 그대로 남았다.
- Show Diagram Popup은 캐럿 아래에 "Visualization for crate"라는 제목의 팝업으로 열렸고 Escape로 닫혔다.

## 바뀐 것

- SQL 편집기에서 Show Diagram…(Ctrl+Alt+Shift+U)과 Show Diagram Popup…(Ctrl+Alt+U)은 캐럿에 있는 표나 별칭이 가리키는 표의 도표를 연다. 캐럿이 표가 아닌 곳에 있으면 그 콘솔이나 파일의 데이터 소스 전체 도표를 연다.
- SQLite, PostgreSQL, JDBC 데이터 소스는 Database Explorer가 연결한 뒤에 자기 연결로 표, 열, 외래 키를 읽어 도표를 그린다. 외래 키는 표 200개까지 읽는다. 이름 없는 SQLite 외래 키는 두 표 이름으로 부른다.
- 도표 탭의 제목은 원본처럼 표 이름이나 데이터 소스 이름이다. 미리보기 제목은 "Visualization for …"이다.
- 연결된 MySQL이나 MariaDB 카탈로그가 바뀌어도 다른 데이터 소스의 도표는 그대로 둔다. 그 도표에서 표를 열면 그 데이터 소스의 표가 열린다.
- Database Explorer의 Ctrl+Alt+Shift+U, Ctrl+Alt+U는 MySQL이 연결되어 있지 않아도 동작한다.

## 원본과 다른 점과 내가 정한 것

- 원본은 대상마다 탭을 따로 열었는데, Rocketbrain은 도표 탭 하나를 다시 쓴다.
- 원본의 Show Diagram Popup은 캐럿 아래에 뜨는 팝업이다. Rocketbrain은 옆 편집기에 미리보기 탭을 연다(전과 같음).
- 캐럿이 열 이름이나 별칭에 있을 때, 데이터 소스가 없는 파일에서 원본이 무엇을 하는지는 보지 않았다. 별칭은 그 표로, 열 이름은 데이터 소스 전체로 정했고, 데이터 소스가 없는 파일에서는 "Choose a data source for this file, and connect it."를 보인다.
- 다른 데이터 소스의 도표에는 논리 관계(Logical relationships)를 두지 않는다. 그 기능은 연결된 MySQL과 MariaDB 카탈로그에만 있다.
- Files 창의 파일 오른쪽 클릭 메뉴에 있는 Diagrams 행은 아직 동작하지 않는다.

## 시험

- `test/schema-erd.test.js`: 다른 데이터 소스의 외래 키(이름 없는 키, 여러 열 키, 들어오는 키 제외), Database Explorer에서 데이터 소스와 표의 도표, 중앙 카탈로그가 바뀌어도 남는 도표, 그 도표에서 표 열기, SQL 편집기의 별칭·키워드·중앙 카탈로그 파일·데이터 소스 없는 파일, 연결 안 된 데이터 소스.
- `test/desktop-keyboard-defaults.test.js`: SQL 편집기와 Database Explorer의 도표 키.

## 설치본 결과

설치본 확인 전.
