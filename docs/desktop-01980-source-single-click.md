# Desktop 0.198.0 데이터 소스 한 번 클릭

0.198.0에서는 Database Explorer에서 연결되지 않은 데이터 소스를 한 번 눌러도 연결하지 않고 선택만 한다. 원본 DataGrip과 같다. 연결은 더블클릭으로 한다.

## 원본 기록

DataGrip 2026.3의 Database Explorer에서 접힌 `sqlite_master` 행의 글자를 한 번 눌렀다. 행이 선택되고 아래 경로 표시줄이 `Database › observe.sqlite › main › tables › sqlite_master`로 바뀌었지만 행은 펼쳐지지 않았다. 그림은 `_local/qa-0165-claude/orig-dg/explorer-single-click-0197.png`에 있다.

## 0.197.0까지의 동작

0.196.0 설치본에서 연결되지 않은 `observe@localhost` 행을 한 번 누르자 연결이 시작되어 `Database password · not saved by Connect` 입력 창이 열렸다. MySQL, PostgreSQL 같은 기본 데이터 소스와 JDBC, H2, HSQLDB, Derby, CockroachDB, Firebird, ClickHouse, DynamoDB Local, SQL Server 데이터 소스가 모두 행에 Connect 클릭 명령을 달고 있었다.

## 바꾼 것

| 부분 | 0.197.0 | 0.198.0 |
| --- | --- | --- |
| 연결되지 않은 데이터 소스를 한 번 누르기 | 연결을 시작한다. 비밀번호가 없으면 입력 창이 열린다 | 선택만 한다 |
| 더블클릭 | 따로 처리하지 않았다. 첫 클릭이 연결을 시작한다 | 연결한다 |
| 연결된 데이터 소스 | 펼치기 단추가 있고 한 번 누르면 펼쳐진다 | 같다. 아래 남은 차이를 본다 |
| 오른쪽 클릭 메뉴의 Connect | 있다 | 같다 |

Database Explorer 트리는 각 데이터 소스 제공자의 행을 그대로 보여 주는데, 이제 행의 Connect 클릭 명령을 떼어 두었다가 더블클릭 때 쓴다. 워크벤치는 Database Explorer에서 선택된 데이터베이스 행 중 펼치기 단추가 없는 행의 더블클릭을 `rocketbrain.db.explorer.connectSelected`로 넘긴다.

## 남은 차이

- 펼칠 수 있는 행은 Code OSS 기본값대로 한 번 누르면 펼쳐지고, 더블클릭으로는 펼쳐지지 않는다. 원본 DataGrip은 `Server Objects`를 한 번 누르면 선택만 하고 더블클릭하면 펼친다(`orig-dg/explorer-dbl-folder-0198.png`). 원본 IntelliJ IDEA의 Project 트리도 `.idea`를 한 번 누르면 선택만 하고 더블클릭하면 펼친다(`orig-idea/project-single-0198.png`, `project-dbl-0198.png`). 다음 버전에서 고친다.

- 원본에서 `observe.sqlite`를 선택하고 Ctrl+F2로 연결을 끊어도 행은 펼쳐진 채로 남고, 전에 읽은 `main › tables` 자식과 펼치기 단추도 그대로 있다. 도구 모음의 Disconnect 단추만 흐려진다(`orig-dg/explorer-disconnected-0198.png`). Refresh를 누르면 다시 연결하고 목록을 새로 읽는다(`orig-dg/explorer-refreshed-0198.png`). Rocketbrain의 연결되지 않은 데이터 소스는 자식을 기억하지 않아 펼치기 단추가 없다.
- 원본에서 연결되지 않은 데이터 소스를 더블클릭한 화면은 아직 기록하지 않았다.

## 시험

- `test/database-explorer-context.test.js`: Database Explorer가 보여 주는 연결되지 않은 데이터 소스 행에는 클릭 명령이 없고 Connect는 `connectCommand`에 남는다. 연결된 데이터 소스에는 둘 다 없다.
- `test/desktop-workbench-database-explorer-clicks.test.js`: 선택된 연결되지 않은 데이터베이스 행을 더블클릭하면 `rocketbrain.db.explorer.connectSelected`를 부른다. 펼치기 단추가 있는 행, 표 행, 선택되지 않은 행, 오른쪽 단추, 다른 뷰에서는 부르지 않는다. 펼치기 단추 검사를 빼면 실패한다.

## 설치본 결과

빌드 48770577256(커밋 f696a538)의 설치본을 새 상태로 띄워 DataGrip 모드로 바꾸고 MySQL 데이터 소스를 추가했다. setup SHA-256은 `b84014d5da131df8c8fde9f44fbc948acf11cb5b1832d7e4433a7b6641251bc5`이다.

| 확인 | 결과 |
| --- | --- |
| 연결되지 않은 `observe@localhost`를 한 번 누르기 | 행만 선택된다. 입력 창이 열리지 않는다 |
| 같은 행 더블클릭 | `observe@localhost` 제목의 `Database password · not saved by Connect` 입력 창이 한 번 열린다. Escape로 닫으면 다른 창은 없다 |
| 연결된 `MySQL 8.4 QA`를 한 번 누르기 | 선택되고 펼쳐져 `rocketbrain_fixture`가 보인다. 입력 창은 없다 |
| 펼쳐진 `MySQL 8.4 QA`를 더블클릭 | 첫 클릭에 접히고 둘째 클릭은 아무 일도 하지 않는다 |
