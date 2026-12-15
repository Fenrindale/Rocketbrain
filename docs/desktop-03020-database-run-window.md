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

(설치본을 확인한 뒤에 쓴다.)
