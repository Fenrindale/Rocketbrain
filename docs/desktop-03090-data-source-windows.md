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

(설치본을 확인한 뒤에 쓴다.)
