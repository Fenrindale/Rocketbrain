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

## 0.439.0 설치본에서 고친 것

- 0.439.0 설치본에서 local.sqlite에 Ctrl+Q를 눌러 뜬 창을 Escape로 닫고, 같은 행의 메뉴에서 Quick Documentation을 누르자 창 대신 Documentation 도구 창이 열렸다. 창이 Escape나 바깥 누름으로 닫혀도 창은 그 행의 창이 떠 있는 줄로 알고, 창이 떠 있을 때의 두 번째 누름처럼 도구 창을 열었다. 원본에서는 닫힌 뒤 Ctrl+Q를 누르면 창이 다시 뜬다.
- 이제 창이 어떻게 닫히든 그 사실을 잊고, 다음 누름에 창을 다시 띄운다.
- 같은 설치본에서 lamp 테이블 창의 Show table preview와 click to count(*)를 누른 뒤 Escape로 닫자 포커스가 트리로 돌아가지 않았다. 링크가 눌릴 때 포커스를 가져갔고, 눌린 링크가 다른 링크로 바뀌면서 포커스가 문서 바깥으로 빠졌다. 원본에서는 창이 떠 있는 동안 포커스가 트리에 있다. 이제 링크는 포커스를 가져가지 않는다.
- test/source-documentation.test.js: Escape와 바깥 누름으로 닫은 뒤 같은 행의 Ctrl+Q가 창을 다시 띄우고 도구 창을 열지 않는 것, 창의 링크가 포커스를 가져가지 않는 것.

## 설치본 결과

Windows 설치본 0.440.0(커밋 9ac48761)을 프로필 s160으로 띄워 DataGrip 모드에서 SQLite 열의 Quick Documentation과, 0.439.0 설치본에서 고친 창 다시 띄우기와 링크의 포커스를 확인했다.

- DataGrip 모드(qa-0403/dg): local.sqlite ▸ main ▸ tables ▸ lamp ▸ columns의 id와 room에서 Ctrl+Q를 누르자 0.2초 안에 창이 행 바로 아래(79,235와 79,257)에 300×209로 떴다. Data Source: local.sqlite, Schema: main, Table: lamp, Column 줄 다음 코드 상자에 id는 alter table lamp와 add id integer;, room은 add room text;가 있었다. 기본 키인 id에 primary key가 붙지 않은 것은 원본에서 본 대로다.
- 0.439.0 설치본에서 고친 것: local.sqlite에서 Ctrl+Q로 띄운 창을 Escape로 닫고 같은 행의 메뉴에서 Quick Documentation을 누르자 창이 다시 떴고, Documentation 도구 창은 열리지 않았다. 다시 닫고 Ctrl+Q를 눌러도 창이 떴다.
- lamp 테이블 창에서 Show table preview와 click to count(*)를 누르는 동안 포커스는 트리에 있었다. Escape로 닫은 뒤 아래 화살표를 누르자 트리에서 다음 행(columns)으로 옮겨 갔다.
- 주 메뉴의 켜진 행은 Java 425개(꺼짐 102), Database 256개(꺼짐 64)다. 두 모드를 합친 켜진 행은 677개로, 원본 메뉴 행 841개의 80.5%다.
