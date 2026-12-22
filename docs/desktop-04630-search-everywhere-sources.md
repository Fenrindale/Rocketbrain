# Desktop 0.463.0: Search Everywhere가 데이터 소스, 색인, 제약, 트리거를 찾는다

DataGrip 모드의 Search Everywhere가 데이터 소스 이름과 저장한 SQLite 파일의 색인, 제약, 트리거도 찾는다. Database 탭 Filter의 Data Sources 행이 동작한다.

## 원본에서 본 것

DataGrip 2026.3(grid-observe)에서 2026-12-22에 보았다. 다 본 뒤 Indexes, Constraints, Other objects의 체크를 풀고, Preview를 끄고, 빈 입력란과 All 탭으로 돌려놓았다. Enter로 열린 탭은 닫았고 cte.sql의 캐럿은 24 그대로다. DataGrip은 Enter로 고른 마지막 글(`box_`)을 기억하고, 최근 목록 맨 위에 `box_touch`가 남았다.

- Database 탭에서 `second`: `second.sqlite` 한 줄. 데이터 소스 줄은 이름뿐이다. Preview는 정의가 없다는 두 줄이고, Enter는 그 데이터 소스의 콘솔 `console [second.sqlite]`를 열었다.
- Filter에서 Indexes와 Other objects를 체크하고 `box_`: 트리거 `box_touch main.box [second.sqlite]`, 색인 `box_shelf main.box`, `box_price main.box`, SQLite가 키로 만든 `sqlite_autoindex_box_1`, `sqlite_autoindex_box_2`(고유 색인 모양)가 나왔다.
- 트리거 줄의 Preview는 파일에 있는 `CREATE TRIGGER` 글, 색인 줄은 `create index box_shelf` / `on box (shelf_id);`, 키 색인 줄은 `create unique index sqlite_autoindex_box_1` / `on box (id, part);`이다. 표시는 없다.
- 색인 줄에서 Enter: 표의 데이터 탭 `box [second.sqlite]`가 열렸다.
- 트리거 줄에서 Enter: 트리거의 소스 편집기 `box_touch [second.sqlite]`가 열리고 캐럿이 이름에 있었다.
- Filter에서 Constraints를 체크하고 `box_`: 키 `box_label main.box [second.sqlite]`, `box_pk main.box [second.sqlite]`. Preview는 정의가 없다는 두 줄이고, `box_pk`에서 Enter는 표의 데이터 탭 `box [second.sqlite]`를 열었다.
- 입력란을 비우고 창을 닫아도, 다시 열면 앞서 고른 글이 그대로 있었다.

## 바뀐 것

- src/db/sqlite-profile-tree.js: 저장한 파일의 색인(키 색인 포함), 제약(키, 이름이 있는 외래 키와 검사), 트리거를 이름으로 찾고, 그 글을 읽는다. 색인은 스키마 없이 쓴다. 제약에는 글이 없다.
- src/db/live/sqlite-definition.js: 색인 글을 스키마 없이 쓰는 `bare` 옵션.
- src/db/connection-profiles-vscode.js: 모든 엔진의 저장한 데이터 소스를 이름으로 찾는다.
- src/navigation.js: 데이터 소스 줄은 기본 콘솔을, 트리거 줄은 소스 편집기를, 색인과 제약 줄은 표의 데이터를 연다.
- src/db/object-source-vscode.js, src/db/unified-search-vscode.js, src/navigation.js: 지금 연결한 MySQL/MariaDB 데이터베이스에서 찾은 줄도 Preview에 그 개체의 글을 보인다. 열이나 색인 줄은 그것이 속한 표의 글을 보인다. 표와 뷰는 SQLite처럼 글 전체를 표시한다. 0.462.0 문서에 적은 "실시간 MySQL/MariaDB 줄에는 Preview가 없다"를 채운 것이다.
- desktop/workbench/rocketbrainSearchEverywhere.ts: Filter의 Data Sources 행과 `/db.data-sources`가 동작한다. 빈 입력란으로 닫아도 앞서 기억한 글을 지우지 않는다.

## 0.459.0 설치본에서 고친 것

- 0.459.0 설치본에서 Java 서버가 준비되기 전에 Ctrl+N으로 연 Classes 탭은 글을 바꿀 때까지 비어 있었다. 이제 Classes와 Symbols 탭은 찾은 클래스나 심볼이 없고 Java 서버가 아직 시작 중이거나 색인 중이면 2초 뒤에 다시 찾는다(src/navigation.js, desktop/workbench/rocketbrainSearchEverywhere.ts). 원본에서 색인 중에 창을 열어 보지는 않았다. 다시 찾는 간격과 방법은 내가 정한 것이다.

## 0.462.0 설치본에서 고친 것

- 0.462.0 설치본에서 Database 탭의 Filter는 창을 열 때마다 처음 표시로 돌아갔다. DataGrip 2026.3에서 Columns를 체크하고 창을 닫았다 다시 열자 Columns는 체크된 채였다(2026-12-22, 본 뒤 체크를 풀었다). 이제 체크한 행을 저장해 두고 창을 다시 열 때 그대로 쓴다(desktop/workbench/rocketbrainSearchEverywhere.ts). Files, Code, All 탭의 Filter는 원본에서 보지 않아 그대로 둔다.

## 원본과 다른 점과 내가 정한 것

- 데이터 소스 줄의 Preview 글은 Rocketbrain의 말이다.
- 색인과 트리거의 Preview에는 `-- auto-generated definition` 줄이 없다.
- 원본은 Enter로 고른 글을 기억하는 것으로 보인다. Rocketbrain은 닫을 때 입력란에 글이 있으면 그 글을 기억한다.
- 이름이 없는 외래 키와 검사는 찾지 않는다. 원본에서 그런 줄은 보지 않았다.
- 원본의 MySQL/MariaDB 데이터 소스에서는 검색 창 Preview를 보지 않았다. 표와 뷰의 Preview가 그 글 전체를 표시하는 것은 SQLite에서 본 것을 따랐다. 열과 색인 줄이 표의 글을 보이는 것은 내가 정한 것이다. SQLite에서 원본은 열에 `alter table … add …`, 색인에 `create index …`를 보였다.

## 시험

- test/sqlite-profile-tree.test.js: 색인, 키 색인, 제약, 트리거 찾기와 그 글.
- test/search-everywhere-popup.test.js: 데이터 소스 줄은 이름뿐이고 콘솔을 연다. 트리거 줄은 소스를 연다.
- test/desktop-workbench-search-everywhere.test.js: Filter의 Data Sources 행이 동작하고, 체크한 행은 창을 다시 열어도 남는다. 빈 입력란으로 닫아도 앞서 기억한 글이 남는다. Java 서버가 준비되지 않았다는 답이 오면 2초 뒤에 다시 찾는다.
- test/search-everywhere-popup.test.js: Java 서버가 색인 중이면 Classes 탭의 답에 그 표시가 있고, Files 탭에는 없다. 실시간 연결의 표 줄 Preview는 그 표의 글이고 전체가 표시된다.
- test/unified-search.test.js: Preview는 지금 검색의 줄만 읽고, 연결이 바뀌면 읽지 않는다.

## 설치본 결과

0.463.0 설치본을 받아 설치하고 눌러 봤다(2026-12-22).

- Database 모드 Shift 두 번, Database 탭에서 `second`: Filter의 Data Sources가 체크되어 있는데도 "Nothing found."였다. `/db.data-sources sec`도 같았다. 차이로 적고 0.464.0에서 고쳤다(창이 보낸 Filter 종류를 거르는 목록에 data-source가 없었다).
- `ab_`에서 Filter의 Indexes, Constraints, Other objects를 체크: 표 줄 사이에 `sqlite_autoindex_ab_child_1 main.ab_child [second.sqlite]`, `ab_ix main.ab_child [second.sqlite]`, `ab_seen main.ab_child [second.sqlite]`가 나왔다.
- 창을 닫고 다시 열어 Database 탭의 Filter를 열자 세 행이 체크된 채였다. 0.462.0의 차이가 고쳐졌다. 본 뒤 세 행의 체크를 풀었다.
- 색인 `ab_ix` 줄에서 Enter: `main.ab_child [second.sqlite]` 데이터 탭이 열렸다. 트리거 `ab_seen` 줄에서 Enter: `ab_seen [second.sqlite]` 소스 편집기가 열리고 캐럿이 트리거 이름에 갔다.
- MariaDB 11.4 QA를 Refresh로 연결하고 `order`: `order rocketbrain_fixture` 한 줄. Preview를 켜자 SHOW CREATE 글 다섯 줄이 모두 표시됐다. 다시 꺼 두었다.
- 다른 점: 연결한 MariaDB의 줄에는 SQLite 줄과 달리 데이터 소스 이름(`[MariaDB 11.4 QA]`)이 없었다. 0.464.0에서 붙였다.
- 주 메뉴의 켜진 행은 Java 425개(꺼짐 102), Database 256개(꺼짐 61)다. 두 모드를 합친 켜진 행은 677개로, 원본 메뉴 행 841개의 80.5%다.
