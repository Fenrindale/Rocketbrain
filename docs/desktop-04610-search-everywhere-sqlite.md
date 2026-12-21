# Desktop 0.461.0: Search Everywhere가 SQLite 표와 뷰를 찾는다

DataGrip 모드의 Search Everywhere가 데이터 소스로 저장한 SQLite 파일의 표와 뷰를 찾는다. Database 탭의 Filter는 DataGrip의 행과 첫 표시를 따른다.

## 원본에서 본 것

DataGrip 2026.3(grid-observe)에서 2026-12-22에 보았다. 다 본 뒤 All 탭과 빈 입력란으로 돌려놓았다. `crate` 표의 데이터 탭이 한 번 열렸다 닫혔고, DataGrip의 최근 목록과 검색 기록에 `crate`가 남았다.

- All 탭에서 `crate`를 치면 `crate main [second.sqlite]` 줄이 나온다. 이름, 흐린 스키마, 대괄호 안의 데이터 소스다.
- 그 줄에서 Enter를 누르면 `crate [second.sqlite]` 데이터 탭이 열리고 표의 행이 보인다. Database Explorer의 선택은 그대로였다.
- Database 탭에서 `crate`는 표 한 줄, `main`은 두 데이터 소스의 스키마 두 줄(`main second.sqlite [second.sqlite]`)이었다. 열 이름 `label`은 아무것도 나오지 않았다.
- Database 탭의 Filter는 254x200 목록이다. Data Sources, Databases, Schemas…, Tables, Views…, Routines, Packages…, Types, Synonyms는 체크되어 있고 User, Roles…, Columns, Indexes, Constraints, Servers, Other objects는 비어 있다. 아래에 All, None, Invert가 있다.

## 바뀐 것

- src/db/sqlite-profile-tree.js: 저장한 파일마다 읽어 둔 구조에서 이름에 글이 든 표와 뷰를 찾는다. 시스템 표는 뺀다.
- src/db/connection-profiles-vscode.js: `rocketbrain.db.searchSavedObjects` 명령.
- src/navigation.js: Database 탭과 DataGrip 모드의 All 탭이 위 명령의 결과를 낸다. 줄은 `crate main [second.sqlite]`이고, 고르면 `rocketbrain.sqlite.openSavedObject`로 표의 데이터를 연다. 살아 있는 MySQL, MariaDB 검색은 그 뒤에 이어진다.
- desktop/workbench/rocketbrainSearchEverywhere.ts: Database 탭의 Filter를 DataGrip의 12행과 첫 표시로 바꿨다. Rocketbrain이 찾지 못하는 종류(Data Sources, Types, Synonyms, User, Roles…, Servers)는 표시를 지킨 채 바꿀 수 없다.

## 원본과 다른 점과 내가 정한 것

- SQLite 파일에서는 표와 뷰만 찾는다. 스키마, 열, 색인, 제약, 트리거는 찾지 않는다.
- 이름 안 어디에 글이 있어도 찾는다. 원본의 순서와 낱말 맞추기는 따르지 않았다.
- Filter의 Other objects는 트리거, 이벤트, 시퀀스이고 Routines, Packages…는 프로시저, 함수, 패키지다. 이 나눔은 내가 정했다.
- `/db.tables`, `/db`도 저장한 SQLite 파일의 표와 뷰를 찾는다.

## 시험

- test/sqlite-profile-tree.test.js: 이름에 글이 든 표와 뷰, 묻는 종류, 빈 글과 시스템 표, 읽지 못하는 파일.
- test/search-everywhere-popup.test.js: Database 탭이 저장한 파일의 표를 `crate main [second.sqlite]`로 내고, 고르면 그 표를 연다.
- test/desktop-workbench-search-everywhere.test.js: Database 탭 Filter의 12행과 첫 표시, 종류를 바꾸면 검색이 바뀐다.

## 설치본 결과

설치본 확인 전.
