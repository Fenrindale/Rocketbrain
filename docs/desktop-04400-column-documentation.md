# Desktop 0.440.0: 열의 Quick Documentation

DataGrip 모드 Database Explorer에서 SQLite 테이블의 열 행을 고르고 Ctrl+Q를 누르면, 그 행 바로 아래에 열 설명 창이 뜬다. 0.439.0의 테이블 설명 창과 같은 창에 열이 있는 곳과 그 열을 더하는 문장을 보인다.

## 원본에서 본 것

원본 DataGrip 2026.3에서 observe.sqlite ▸ main ▸ tables ▸ people ▸ columns의 name과 id를 고르고 Ctrl+Q를 눌렀다 (orig-dg/pages-0439/qc0.png, qc1.png, 공개하지 않음).

- 창은 고른 열 행 바로 아래에, 행의 아이콘에 왼쪽을 맞춰 뜬다.
- 위에서부터 Data Source, Schema, Table, Column 줄(이름은 굵다), 빈 줄, 코드 상자가 온다. 코드 상자에는 그 열을 테이블에 더하는 문장이 있다. Show table preview는 없다. 오른쪽 아래에 More 단추가 있다.
- name 열은 `alter table people` 다음 줄에 들여 써서 `add name text not null;`이었다.
- 기본 키인 id 열은 `add id integer;`였다. 테이블 정의에서 열 아래 줄에 쓰는 primary key는 들어가지 않았다.

## 바뀐 것

- src/db/live/sqlite-definition.js: 테이블 정의의 열 목록을 따로 읽는 함수로 나누고, 한 열을 더하는 문장을 만든다. 문장의 열 부분은 그 열이 테이블 정의에서 가지는 첫 줄이다.
- src/db/live/sqlite-worker.js, sqlite-connection.js: 그 문장을 묻는 요청을 둔다.
- src/db/sqlite-profile-tree.js: 테이블의 열 행에 열 설명을 보일 수 있다는 표시를 붙이고, 열 설명을 만든다. 뷰의 열에는 붙이지 않는다.
- src/db/connection-profiles-vscode.js: 고른 행이 SQLite 테이블의 열이면 위로 올라가 테이블을 찾고 그 설명을 돌려준다.
- 키 바인딩은 바꾸지 않았다. 0.439.0부터 Ctrl+Q는 Database Explorer의 모든 행에서 창의 명령을 부르고, 확장이 포커스된 행을 설명한다.

## 원본과 다른 점과 내가 정한 것

- 열 부분은 테이블 정의에서 그 열의 첫 줄로 정했다. 원본에서 본 두 열(not null이 붙은 열, 기본 키 열)이 이 규칙과 맞는다. 기본값과 collate는 첫 줄에 있으므로 들어가고, 열 아래 줄에 쓰는 references는 primary key처럼 빠진다. 기본값, collate, references가 있는 열은 원본에서 보지 않았다.
- 뷰의 열에서는 띄우지 않는다. 원본에서 보지 않았다.
- 테이블 이름 앞에 스키마를 붙이지 않는다. 원본이 `alter table people`이었다.

## 시험

- test/source-documentation.test.js: 실제 SQLite 파일에서 기본 키, not null, 기본값, references, 따옴표가 필요한 이름과 collate가 있는 열의 문장, 없는 열과 뷰에서의 오류, 워커로 읽은 문장, 열 설명의 줄, 테이블의 열 행에만 표시가 붙는 것.

## 설치본 결과

설치본 확인 전.
