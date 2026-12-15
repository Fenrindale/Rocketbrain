# Desktop 0.309.0 데이터 소스를 만드는 창과 메뉴 정리

Database 모드의 File › New에서 데이터 소스를 만드는 창을 원본처럼 넣었다. 0.308.0 설치본에서 찾은 차이 열 가지를 고쳤고, 이미 있던 Java 기능을 원본의 메뉴 자리에 연결했다.

## 원본 기록

IntelliJ IDEA와 DataGrip 2026.3에서 창을 열고 닫으며 남겼다. 기록은 `orig-dg/pages-0309/`와 `orig-idea/pages-0309/`에 있다.

- New Data Source from URL(398x179), New Data Source(경로, 369x179), Select Database Location(Windows 파일 창), New Query File(440x194).
- New › Driver, Data Source Templates는 Data Sources and Drivers 창의 그 자리를 연다.
- Explain Plan의 결과는 Database Output의 Query Plan 탭에만 나온다.
- Copy Path/Reference…는 편집기에서도 Copy 창을 연다. 줄 번호와 저장소 기준 경로가 있다.
- 고정한 탭에서 메뉴 행의 이름은 Unpin Tab이다. Expand All to Level 1은 커서가 있는 메서드도 접는다.

## 바꾼 것

- `desktop/workbench/rocketbrainDatabaseDialogs.ts`, `src/db/data-source-url.js`, `src/db/database-files.js`: 네 창과 그 뒤의 일.
  - URL에서 엔진, 호스트, 포트, 데이터베이스, 사용자를 읽는다. 비밀번호가 들어 있는 URL은 비밀번호를 버리고 나머지만 쓴다.
  - 파일의 첫 바이트로 SQLite, DuckDB, H2, HSQLDB, Apache Derby를 알아낸다.
  - 데이터 소스는 Data Sources and Drivers 창에 초안으로 들어간다. 거기서 OK나 Apply를 눌러야 저장된다.
- 편집기의 Copy 창: Absolute Path, File Name, Path with Line Number, Path from Content Root, Path from Source Root, Path From Repository Root, Copy Reference.
- Java 모드에 연결한 행: Search Structurally, Replace Structurally, Endpoint, Code Cleanup, Analyze Code의 Dependencies·Data Flow to Here·Data Flow from Here·Vulnerable Dependencies, Find and Replace Code Duplicates, Pull Members Up, Push Members Down, Compile and Reload Modified Files, Method Breakpoint.
- 0.308.0에서 찾은 차이
  - Recent Files에 파일 아이콘이 나오고 드라이브 문자를 대문자로 쓴다.
  - 데이터 소스가 없는 Database Explorer도 포커스를 받는다. Shift+Escape가 그 창을 닫는다.
  - 고정한 탭의 행이 Unpin Tab으로 바뀐다.
  - Presentation Assistant가 메뉴 행과 편집기 동작의 이름을 쓰고, 글자가 잘리지 않는다.
  - Expand All to Level N이 커서가 있는 메서드도 접는다.
  - Project를 오른쪽으로 옮겨도 왼쪽에 Code OSS의 Explorer가 나오지 않는다.
  - Project 보기의 Alt+↓, Alt+←, Alt+→가 보기를 바꾼다.
  - Save All이 이름 없는 문서의 이름을 묻지 않는다.

## 원본과 다른 점

- 새로 연결한 Java 행은 원본의 대화상자 대신 지금까지의 선택 목록과 입력 줄을 쓴다. Data Flow의 두 행은 같은 목록을 연다.
- Copy 창에 Toolbox URL이 없다.
- New › DDL Data Source, Data Source from Cloud Provider, Virtual View는 꺼져 있다.
- MySQL과 MariaDB가 아닌 데이터 소스의 콘솔은 SELECT만 실행하고, 파일로 남지 않으며, 콘솔 도구 막대가 없다. New › Query Console도 그 소스를 알지 못한다. 0.310.0에서 고친다.

## 시험

- `test/desktop-database-dialogs.test.js`: 네 창의 배치, 키, 오류 글, 명령.
- `test/data-source-url.test.js`: URL 읽기, 파일 종류, 새 쿼리 파일.
- `test/desktop-menu-commands.test.js`, `test/project-files.test.js`, `test/desktop-project-dialogs.test.js`, `test/project-window.test.js`, `test/desktop-keyboard-defaults.test.js`: 고친 차이와 Copy 창.

## 설치본 결과

2026-12-15에 빌드 49531382574를 새로 설치해 Maven 시험 프로젝트에서 눌렀다.

된 것

- Data Source from URL: PostgreSQL 주소를 넣으면 드라이버가 바뀌고, Data Sources and Drivers에 호스트, 포트, 사용자, 데이터베이스가 채워진 초안이 생긴다. 비밀번호는 버려지고 그렇다는 글이 나온다.
- Data Source in Path: 드라이버를 고르지 않으면 고르라고 한다. SQLite 파일로 초안을 만들고 OK로 저장했다.
- New Query File이 편집기의 파일이 있는 폴더에 Query.sql을 만든다. Driver와 Data Source Templates는 그 자리를 연다.
- Recent Files의 아이콘과 대문자 드라이브, 고정한 탭의 Unpin Tab, Presentation Assistant의 이름, Expand All to Level 1, 이름을 묻지 않는 Save All, Database Explorer의 Shift+Escape, 편집기의 Copy 창.
- Project를 오른쪽으로 옮겨도 왼쪽에 Code OSS의 Explorer가 나오지 않는다.
- 새로 연결한 Java 행은 눌렀을 때 저마다의 목록이나 결과가 나왔다.
- 주 메뉴에서 켜진 행은 Java 모드 333개(꺼진 행 187개), Database 모드 223개(96개)다. 0.308.0은 318개(199개), 216개(103개)였다.

다른 것 (0.310.0부터 고친다)

- Project 보기에서 Alt+←와 Alt+→는 보기가 아니라 편집기 탭을 바꾼다. Alt+↓는 보기 목록을 연다.
- 오른쪽으로 옮긴 Project의 단추가 왼쪽 막대에 남고, 창 머리에 도구 단추가 없다.
- Method Breakpoint를 다시 눌러도 지워지지 않고, 표시가 마름모가 아니라 원이다.
- 새 창들의 Driver 칸에 펼침 화살표가 없다. New Query File의 위치가 소문자 드라이브로 시작한다.
- 소스 루트에 있는 SQL 파일의 Copy 창에 Path from Source Root가 없다.
- Pull Members Up과 Push Members Down은 같은 패키지의 바로 위나 아래 클래스만 된다. Code Cleanup은 범위를 묻지 않고 지금 파일만 고친다.

누르지 않은 것: Data Source from File/Folder(Windows 파일 창), Vulnerable Dependencies, Compile and Reload Modified Files, 데이터 소스가 하나도 없는 Database Explorer의 포커스, 클립보드에 쓰는 행.
