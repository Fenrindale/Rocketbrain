# Desktop 0.466.0: 검색 창의 열 줄에서 Enter로 그 열의 첫 칸을 고른다

Search Everywhere의 Database 탭에서 열(column) 줄을 Enter로 고르면 그 열이 든 표의 데이터 탭이 열리고, 첫 줄의 그 열 칸이 골라져 있다. 데이터 탭 제목도 원본처럼 스키마 없이 `표 [데이터 소스]`로 쓴다.

## 원본에서 본 것

DataGrip 2026.3, 2026-12-22, SQLite 데이터 소스 second.sqlite.

- Search Everywhere의 Database 탭에서 Filter의 Columns를 켜고 `label`을 찾으면 `label main.crate [second.sqlite]` 줄이 나온다. 이 줄에서 Enter를 누르면 `crate [second.sqlite]` 데이터 탭이 열리고 첫 줄의 `label` 칸이 골라져 있다.
- Database Explorer에서 second.sqlite ▸ main ▸ tables ▸ crate를 두 번 눌러도 같은 `crate [second.sqlite]` 탭이 열린다. 창 제목은 `grid-observe – crate [second.sqlite]`이다. 탭 제목에 스키마 `main`은 붙지 않는다.

## 바뀐 것

- src/db/connection-profiles-vscode.js: SQLite 데이터 소스에서 찾은 열 줄을 열 때 그 열 이름을 함께 넘긴다.
- src/db/live/live-consoles.js, src/live-table.js: 표를 열 때 열 이름을 받으면 그 탭에 고를 열을 적어 둔다. 이미 열린 탭이면 그 탭을 앞으로 내고 다시 그 열을 고른다.
- src/ui/results.js: 줄을 그린 뒤 적힌 열이 있으면 첫 줄의 그 칸을 고르고 포커스를 준다. 한 번 요청에 한 번만 고르고, 그 뒤 사용자가 고른 칸은 줄을 다시 그려도 그대로 둔다. 표에 없는 열 이름이면 아무 칸도 고르지 않는다.
- src/results.js: 데이터 탭 제목을 `main.crate [second.sqlite]`에서 `crate [second.sqlite]`로 바꿨다.

## 원본과 다른 점과 내가 정한 것

- 탭 제목은 SQLite에서만 봤다. MySQL·MariaDB와 JDBC 엔진의 데이터 탭도 같은 꼴로 쓴다. 앞서 원본 MariaDB에서 본 정의 탭 제목도 `departments (DDL) [RB Maria Page 01566]`처럼 스키마가 없었다(docs/datagrip-ddl-navigation-presentation-163.md).
- 다른 스키마에 이름이 같은 표가 있으면 두 탭의 제목이 같아진다. 원본에서 이 경우는 보지 않았다.
- 지금 연결한 MySQL·MariaDB의 검색 줄은 Enter로 여전히 정의 편집기를 연다. 원본의 MariaDB 데이터 소스(fixture.maria)는 주소에 비밀번호가 있어 그 줄들에서 Enter를 누르지 않았으므로 바꾸지 않았다.

## 시험

- test/live-table.test.js: 'a table opened for a column chooses the first cell of that column once, as from Search Everywhere' — 열 이름으로 열면 첫 줄의 그 칸이 골라지고 포커스를 받는다. 다른 칸을 누른 뒤 다시 그려도 그 칸이 남는다. 다시 다른 열로 열면 그 열이 골라진다. 없는 열은 아무것도 바꾸지 않는다. 탭 제목은 `big [grid.sqlite]`.
- test/sqlite-dialog-adapter.test.js: `rocketbrain.sqlite.openSavedObject`가 열 이름을 표 열기 요청에 넘긴다.

## 설치본 결과

0.466.0 설치본을 받아 설치하고 눌러 봤다(2026-12-22).

- Database 모드에서 Shift 두 번으로 검색 창을 열고 Database 탭의 Filter에서 Columns를 켠 뒤 `label`을 쳤다. `label main.aa_parent [second.sqlite]`부터 `label main.qh_script [second.sqlite]`까지 다섯 줄이 나왔다.
- `label main.crate [second.sqlite]`에서 Enter: `crate [second.sqlite]` 탭이 열리고 1행의 `label` 칸(`changed`)이 골라져 있었다. 탭 제목에 스키마 `main`은 붙지 않았다.
- 같은 표의 `id main.crate [second.sqlite]`에서 Enter: 이미 열린 그 탭으로 가서 1행의 `id` 칸이 골라졌다.
- Database Explorer에서 second.sqlite ▸ main ▸ tables ▸ crate를 두 번 눌러도 탭 제목은 `crate [second.sqlite]`였다.
- Filter의 Columns는 다시 껐다. 메뉴 행 수는 0.465.0과 같다.
- 주 메뉴의 켜진 행은 Java 425개(꺼짐 102), Database 257개(꺼짐 61)다. 두 모드를 합친 켜진 행은 678개로, 원본 메뉴 행 841개의 80.6%다.
