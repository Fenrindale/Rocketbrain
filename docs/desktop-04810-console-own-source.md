# Desktop 0.481.0: MySQL/MariaDB 콘솔은 자기 데이터 소스에서 일한다

MySQL이나 MariaDB 콘솔에서 Rename…, Modify…, File ▸ New의 객체 줄, Edit Data는 이제 콘솔 자신의 연결로 읽고 바꾼다. Database Explorer가 연결되어 있지 않거나 다른 서버를 보이고 있어도 된다. 0.476.0까지는 Database Explorer에 연결된 서버에서 일했고, 0.477.0부터 0.480.0까지는 콘솔의 데이터 소스가 연결되어 있지 않으면 "Connect the data source of this table first."로 거절했다.

## 원본에서 본 것

원본 DataGrip의 console_17 [second.sqlite](SQLite)에서 Rename…과 Modify… 창은 그 콘솔의 데이터 소스에 있는 표와 열로 열렸다(docs/desktop-04690-editor-modify-rows.md, docs/desktop-04760-console-rename.md). 데이터 소스를 둘 놓고 견주어 보거나, MySQL과 MariaDB 콘솔에서 눌러 보지는 않았다.

## 바뀐 것

- src/database-workbench.js: `consoleObjects`. 콘솔의 메타데이터 연결로 읽고, 콘솔의 서비스에 새 세션을 열어 문장을 돌린다. 콘솔의 연결이 바뀌면 멈춘다. 콘솔이 아직 연결되지 않았으면 먼저 연결한다.
- src/db/object-source-vscode.js: 표와 뷰의 정의를 읽는 부분이 어느 연결로 읽을지 받는다(`consoleReaders`).
- src/db/tree-objects-vscode.js: 네 명령이 콘솔의 데이터 소스를 쓴다. Database Explorer가 그 데이터 소스에 연결되어 있으면 전처럼 그 연결을 쓴다.

## 내가 정한 것과 남은 것

- 콘솔에 끝나지 않은 트랜잭션이 있으면 표를 바꾸지 않고 "Commit or roll back the transaction of this console before changing database objects."라고 알린다. 다른 세션의 ALTER가 그 트랜잭션을 기다리며 멈추기 때문이다.
- 읽기 전용 데이터 소스의 콘솔에서는 Edit Data만 된다.
- 표나 열의 이름을 바꿀 때 프로젝트 SQL 파일의 이름도 함께 바꾸는 일은 Database Explorer에 연결된 데이터 소스에서만 한다. 다른 서버의 표 때문에 파일을 고치지 않는다.
- PostgreSQL, Oracle 같은 다른 엔진의 콘솔에서는 여전히 Edit Data만 된다.

## 시험

- test/console-own-source.integration.test.js: MariaDB 서버 두 대에 같은 이름의 표를 두고, Database Explorer는 한 대에, 콘솔은 다른 한 대에 연결한다. 콘솔에서 열과 표의 이름을 바꾸면 콘솔의 서버만 바뀌고 다른 서버의 표는 그대로다. Modify…와 New ▸ Column은 콘솔 서버의 표로 열리고, Edit Data는 그 행을 보이며, 트랜잭션 중인 콘솔과 읽기 전용 콘솔은 거절된다. ROCKETBRAIN_CONSOLE_SOURCE_LIVE=1로 돌린다(2026-12-22 통과).
- test/tree-objects.test.js: 콘솔의 연결만 쓰고 Database Explorer의 연결을 부르지 않는 것, 읽기 전용과 연결되지 않은 콘솔.

## 0.480.0 설치본에서 고친 것

- Quick Evaluate Expression의 팝업에서 `More…`를 누르면 밝은 스크롤 막대가 생기고 가로로도 넘쳤다. 이제 어두운 얇은 막대이고 세로로만 움직인다(desktop/workbench/rocketbrainDebugDialogs.ts, desktop/workbench/rocketbrainWorkbench.css). 시험은 test/sql-evaluate.test.js에 있다.
- MySQL과 MariaDB 콘솔에서 Evaluate 창과 팝업이 열의 형식을 `3`, `253` 같은 번호로 보였다(0.478.0부터). 이제 `int`, `varchar`로 보인다(src/db/sql-evaluate.js). 원본의 MySQL 콘솔은 보지 않았으므로 이름은 서버의 형식 이름을 따랐다. 시험은 test/sql-evaluate.test.js와, 실제 MariaDB의 열 15종을 보는 test/console-own-source.integration.test.js에 있다.

## 설치본 결과

0.481.0 설치본을 받아 설치하고 눌러 봤다(2026-12-22).

- Database Explorer에 MariaDB 데이터 소스를 연결하지 않은 채 콘솔(console_5 [MariaDB 11.4 QA])에서 임시 표로 확인했다.
  - 열 `label`에서 Shift+F6을 누르고 이름을 `title`로 바꾸자 Preview가 `alter table rb_qa481` / `    rename column label to title;`이 되었고, Refactor 뒤에 서버의 열 이름이 바뀌었다. 바로 이어서 표 이름에서 누른 Shift+F6도 창을 열었다.
  - Ctrl+F6은 그 표의 Modify 창을, File ▸ New ▸ Column은 새 열 `column_name`이 든 Modify 창을 열었다. 서버의 열, 키, 인덱스가 보였다. Escape와 Warning의 OK로 닫았고 서버는 그대로였다.
  - F4는 표의 데이터 탭을 열어 행을 보였다.
  - Ctrl+Alt+F8 팝업의 머리는 `id: int`, `title: varchar`였다.
- 팝업의 `More…`는 어두운 얇은 스크롤 막대로 세로로만 움직였다.
- 서버 두 대를 놓고 한 확인과 트랜잭션 중의 거절은 설치본이 아니라 test/console-own-source.integration.test.js에서 했다.
- 주 메뉴의 켜진 행은 Java 425개(꺼짐 102), Database 253개(꺼짐 69)다. 두 모드를 합친 켜진 행은 674개로, 원본 메뉴 행 841개의 80.1%다.
