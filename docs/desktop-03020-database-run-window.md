# Desktop 0.302.0 Database 모드의 Run 창

0.301.0 설치본에서 찾은 Database Script의 차이와 0.300.0에서 남은 SQLite Alt+Enter 차이를 고쳤다.

## 원본 기록

DataGrip 2026.3의 기록은 0.301.0과 같은 `orig-dg/pages-0301`이다(`notes.txt`, `ran.png`).

- Database Script를 실행하면 아래쪽에 Run 창이 열리고 구성 이름의 탭이 생긴다. 탭에는 스크립트 아이콘이 있다.
- 콘솔 줄의 시각은 `[yyyy-MM-dd HH:mm:ss:SSS]`로 밀리초까지 나온다.
- 실행해도 편집기에는 새 탭이 생기지 않는다.

## 바꾼 것

- `desktop/workbench/rocketbrainTitlebar.ts`: Database 모드에서 실행이 시작되면 Run 창을 아래쪽에 연다. 그때부터 Database 모드의 아래 막대에 Run 단추가 TODO 다음에 나온다.
- `package.json`, `desktop/extension-profile.cjs`: Run 창은 Java 모드에 더해, Database 모드에서 한 번 실행한 뒤에도 보인다(`rocketbrain.databaseRunWindow`).
- `desktop/workbench/rocketbrainDebugWindow.ts`, `src/java/run-configuration-runner.js`: Database Script의 Run 탭은 데이터베이스 아이콘을 가진다.
- `src/db/sql-run-configurations-vscode.js`: 구성에 쓴 SQL은 이름 없는 편집기 문서가 아니라 실행하는 동안만 있는 문서에서 읽는다. 그래서 편집기 탭이 열리지 않는다. 행이 하나면 "1 row", 문장이 하나면 "1 statement"라고 쓴다. 줄의 시각은 밀리초까지다.
- `src/db/sqlite-file-vscode.js`, `src/db/sql-intentions-vscode.js`, `src/extension.js`: SQLite 파일 콘솔을 열 때 테이블과 열 이름(64개까지)을 한 번 읽어 둔다. Alt+Enter의 Qualify identifier는 이 이름으로 두 테이블에 있는 열을 찾는다.

## 원본과 다른 점

- DataGrip의 batch mode 줄과 초록 기울임의 문장 표시는 없다.
- Database 모드의 Run 창은 아래쪽에만 붙는다. View Mode의 Window로 떼어 내는 것은 Java 모드에서만 된다.
- DuckDB 콘솔은 테이블 이름을 읽어 두지 않아서 Alt+Enter에 쓰이지 않는다.

## 시험

- `test/desktop-workbench.test.js`: Database 모드의 실행이 Run 창을 열고, 아래 막대의 Run 단추가 그때 나온다.
- `test/desktop-extension-profile.test.js`: Run 창이 보이는 조건.
- `test/run-configuration-runner.test.js`: Database Script의 Run 탭 아이콘.
- `test/sql-run-configurations.test.js`: 구성의 SQL을 편집기 탭 없이 읽고, 밀리초가 붙은 시각과 "1 row"를 쓴다.
- `test/sqlite-console-binding.test.js`, `test/sql-intentions-vscode.test.js`: SQLite 콘솔이 테이블 이름을 읽어 두고, Alt+Enter가 그 이름으로 Qualify identifier를 보인다.

## 설치본 결과

CI 49451854337의 설치본을 내려받아 해시를 맞춰 보고 따로 설치했다. 0.301.0을 시험한 프로필과 ps-observe 프로젝트, 시험용 MariaDB 11.4로 눌러 보았다.

- Database 모드에서 Run/Debug Configurations의 Database Script "Unnamed"를 Run으로 실행하면 아래쪽에 Run 창이 열리고, 데이터베이스 아이콘이 붙은 "Unnamed" 탭에 연결, 두 문장, "done in 0 ms, 1 row", "2 of 2 statements ran in 2 ms"가 밀리초가 붙은 시각과 함께 나온다.
- 실행해도 편집기에 이름 없는 탭이 생기지 않는다.
- Database 모드의 아래 막대에는 TODO, Run, Notifications가 있고 Run이 눌린 상태다. 이 프로필은 DataGrip 프로필처럼 도구 창 막대를 감추고 있어서 막대는 화면에 나오지 않는다.
- Java 모드로 돌아오면 떼어 둔 Run 창에 같은 "Unnamed" 탭과 줄이 그대로 있다.
- Demo SQLite에서 F4로 연 콘솔에 `SELECT actor_id FROM actor, film_actor`를 쓰고 actor_id에서 Alt+Enter를 누르면 Qualify identifier가 맨 위에 나오고, 고르면 Qualify With… 목록에 actor와 film_actor가 커서 바로 아래에 나온다.

다른 점(다음 버전에서 다룬다)

- Database Explorer에서 Demo SQLite를 고르고 Open SQL Console 단추를 누르면 SQLite가 아니라 연결된 MariaDB의 콘솔이 열린다. DataGrip은 고른 데이터 소스의 콘솔을 연다. F4는 고른 소스의 콘솔을 연다.
- 콘솔 탭 이름이 DataGrip의 "console"이 아니라 첫 줄의 글이고, 이름 없는 문서(Untitled-1)로 표시된다.
