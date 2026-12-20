# Desktop 0.438.0: 데이터 소스의 Quick Documentation

DataGrip 모드 Database Explorer에서 SQLite 데이터 소스 행을 고르고 Ctrl+Q를 누르면, 그 행 바로 아래에 데이터 소스 설명 창이 뜬다. 지금까지는 Ctrl+Q가 테이블과 열에서만 움직였고, 데이터 소스 메뉴의 Quick Documentation 행은 SQLite에서 꺼져 있었다.

## 원본에서 본 것

원본 DataGrip 2026.3에서 SQLite 파일 데이터 소스 행을 고르고 Ctrl+Q를 눌렀다 (orig-dg/pages-0438/qd0.png, qd1.png, 공개하지 않음).

- 창은 고른 행 바로 아래에 뜨고, 왼쪽 끝이 행의 아이콘에 맞는다.
- 위에서부터 Dialect, 빈 줄, DBMS(제품 이름과 버전), Case sensitivity, Driver(드라이버 이름과 버전), 빈 줄, Contents: 아래 점 목록이 온다. 이름은 굵다.
- 목록은 개수와 종류다. 그 파일에서는 schema, tables, views, modules, routines, virtual table, collations 순이었다. 하나면 단수, 여럿이면 복수다.
- 오른쪽 아래에 세로 점 세 개의 More 단추가 있다. 누르면 Open in Documentation Tool Window(Ctrl+Q), 체크된 Show Documentation Popup First, 체크된 Show on Mouse Move, Adjust Font Size…, 구분선, Back(Ctrl+Alt+Left, 꺼짐), Forward(Ctrl+Alt+Right, 꺼짐)가 있는 메뉴가 열린다.
- More 메뉴와 창은 Escape로 닫혔다.

## 바뀐 것

- src/db/live/sqlite-worker.js, sqlite-connection.js: SQLite 버전과 node:sqlite를 돌리는 Node.js 버전을 묻는 요청을 둔다.
- src/db/source-documentation.js: 설명 창의 줄과 목록을 만든다. 목록은 트리가 읽은 개요에서 센다.
- src/db/sqlite-profile-tree.js: 저장된 SQLite 파일의 설명을 만든다. 트리가 이미 읽은 개요를 다시 쓴다.
- src/db/connection-profiles-vscode.js: 고른 Database Explorer 행이 SQLite 데이터 소스면 그 설명을 돌려주는 명령을 둔다.
- src/db/sql-documentation-vscode.js: 창이 만든 글을 Documentation 도구 창에 여는 명령을 둔다.
- desktop/workbench: 고른 행 아래에 설명 창을 띄우고 More 메뉴를 붙인다. 창이 떠 있을 때 같은 행에서 Ctrl+Q를 다시 누르면 Documentation 도구 창에 연다. Escape나 다른 곳을 누르면 닫힌다.
- desktop/keyboard-defaults.cjs: Database Explorer의 SQLite 데이터 소스 행에서 Ctrl+Q.
- 데이터 소스 메뉴의 Quick Documentation 행은 SQLite 데이터 소스에서 켜지고 같은 창을 띄운다.

## 원본과 다른 점과 내가 정한 것

- SQLite 데이터 소스에서만 띄운다. 다른 DBMS의 설명 창은 원본에서 보지 않았다.
- Driver 줄은 Rocketbrain이 실제로 쓰는 node:sqlite와 Node.js 버전을 적는다. 원본은 JDBC 드라이버를 적는다.
- Case sensitivity 줄은 원본이 SQLite 파일에 보인 값을 그대로 쓴다.
- 목록 순서는 원본에서 본 순서를 따르고, 원본에서 보지 않은 종류는 그 뒤에 둔다.
- More 메뉴에서 움직이는 것은 Open in Documentation Tool Window뿐이다. 나머지 행은 표시만 하고 꺼 둔다.
- 마우스를 올렸을 때 띄우는 것은 하지 않는다.
- 창이 떠도 포커스는 트리에 둔다. 원본에서 포커스가 어디 있었는지는 확인하지 않았다.

## 시험

- test/source-documentation.test.js: 줄과 목록 순서, 단수와 복수, 없는 종류를 빼는 것, 저장된 SQLite 파일의 설명과 개요 재사용, 워커가 알려 주는 버전, 고른 행 아래에 뜨는 창과 More 메뉴의 행, Documentation 도구 창에 여는 것, Ctrl+Q를 다시 눌렀을 때.

## 설치본 결과

설치본 확인 전.
