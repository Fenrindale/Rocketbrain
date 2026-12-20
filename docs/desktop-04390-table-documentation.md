# Desktop 0.439.0: 테이블과 뷰의 Quick Documentation

DataGrip 모드 Database Explorer에서 SQLite 데이터 소스의 테이블이나 뷰 행을 고르고 Ctrl+Q를 누르면, 그 행 바로 아래에 설명 창이 뜬다. 0.438.0의 데이터 소스 설명 창과 같은 창에 그 객체가 있는 곳과 정의를 보이고, Show table preview로 앞쪽 행을 읽는다.

## 원본에서 본 것

원본 DataGrip 2026.3에서 observe.sqlite ▸ main ▸ tables의 people과 big을 고르고 Ctrl+Q를 눌렀다 (orig-dg/pages-0439/qt0.png부터 qt5.png, 공개하지 않음).

- 창은 고른 행 바로 아래에, 행의 아이콘에 왼쪽을 맞춰 뜬다. 창이 떠 있는 동안 포커스는 트리에 있다.
- 위에서부터 Data Source, Schema, Table 줄(이름은 굵다), 빈 줄, 코드 상자 안의 테이블 정의, Show table preview 링크가 온다. 오른쪽 아래에 More 단추가 있고, 메뉴는 데이터 소스 창의 것과 같다.
- 정의는 DDL 편집기가 보이는 것과 같은 모양이다. 열 이름을 가장 긴 이름에 맞춰 띄우고, 한 열의 primary key는 다음 줄에 더 들여 쓰며, 선언한 타입은 대소문자를 그대로 둔다.
- Show table preview를 누르면 링크 자리에 "Rows: ?"와 click to count(*) 링크, 빈 줄, "First N rows:", 열 이름을 머리로 한 표가 온다. 3행인 people은 First 3 rows, 1200행인 big은 First 10 rows였다.
- click to count(*)를 누르면 ? 자리에 행 수(1200)가 들어가고 링크가 click to refresh로 바뀐다.
- 창은 내용이 늘면 아래로 길어지다가 500 높이에서 멈추고 스크롤된다. 위치는 그대로였다.
- Escape를 한 번 누르면 More 메뉴가 닫히고, 한 번 더 누르면 창이 닫히며, 포커스는 트리에 남는다.
- second.sqlite의 뷰 ab_view에서는 세 번째 줄이 View였고, 코드 상자에는 뷰를 만든 글이 주석까지 그대로 있었다. 그 아래에도 Show table preview가 있었다 (qv0.png).

## 바뀐 것

- src/db/sqlite-profile-tree.js: 테이블과 뷰의 설명(데이터 소스, 스키마, 테이블이나 뷰, 정의)을 만들고, 앞쪽 10행을 읽거나 행 수를 센다. 정의는 DDL 편집기와 같은 것을 쓰고, 뷰는 만든 글 그대로다.
- src/db/connection-profiles-vscode.js: 고른 행이 SQLite 테이블이나 뷰면 그 설명을 돌려주고, Show table preview와 행 수 줄이 묻는 명령을 둔다.
- desktop/workbench: 설명 창이 정의를 코드 상자로 보이고, Show table preview, click to count(*), click to refresh를 누를 수 있다. 내용이 늘면 창을 다시 놓는다.
- desktop/keyboard-defaults.cjs: Database Explorer의 SQLite 객체 행에서도 Ctrl+Q. 테이블과 뷰가 아닌 객체에서는 아무것도 띄우지 않는다.

## 원본과 다른 점과 내가 정한 것

- SQLite 테이블과 뷰에서만 띄운다. 열, 인덱스 같은 다른 객체의 설명 창은 원본에서 보지 않았다.
- SQLite 파일의 트리는 main 스키마만 읽으므로 Schema 줄은 늘 main이다.
- 정의에 색은 입히지 않는다.
- 표의 NULL 칸은 흐리게 null로 쓰고, 긴 값은 200자에서 자른다. 원본에서 NULL이나 긴 값은 보지 않았다.
- Open in Documentation Tool Window는 표를 빼고 설명과 정의만 옮긴다.
- 창 안의 단추나 링크를 눌러 포커스가 창으로 가면, 창이 닫힐 때 포커스를 트리로 돌려준다. 0.438.0의 데이터 소스 창도 같다.

## 시험

- test/source-documentation.test.js: 테이블과 뷰 설명의 줄과 정의, 앞쪽 행과 행 수를 묻는 것, 실제 SQLite 파일에서 10행만 읽고 NULL을 그대로 두며 12행을 세는 것, 창에서 Show table preview와 click to count(*)를 눌렀을 때.

## 0.438.0 설치본에서 고친 것

- 0.438.0 설치본에서 Database Explorer의 local.sqlite 행을 고르고 Ctrl+Q를 눌러도 아무것도 뜨지 않았다. 같은 명령을 직접 부르면 창이 행 아래에 떴다. 키 바인딩이 행의 viewItem을 조건으로 썼는데, 그 값은 메뉴에서만 보이고 키 바인딩에서는 보이지 않는다.
- 이제 Ctrl+Q는 Database Explorer의 모든 행에서 창의 명령을 부르고, 창이 확장에 포커스된 행을 묻는다. 확장이 설명하지 않는 행에서는 MySQL이 연결되어 있으면 지금까지처럼 MySQL 테이블과 열의 Quick Documentation을 부른다.
- 0.438.0 설치본에서 local.sqlite의 메뉴에서 Quick Documentation을 눌러도 창이 뜨지 않았다. 메뉴 행이 불릴 때는 포커스가 메뉴에 있어서 창이 포커스된 행을 찾지 못했다. 이제 포커스가 목록 밖에 있으면 Database Explorer에서 포커스된 행, 곧 메뉴를 연 행을 쓴다.
- test/desktop-keyboard-defaults.test.js: 어떤 키 바인딩도 viewItem을 조건으로 쓰지 않는 것. test/source-documentation.test.js: 확장이 설명하지 않는 행에서 MySQL이 연결되어 있을 때만 MySQL의 Quick Documentation을 부르는 것, 포커스가 메뉴에 있을 때 Database Explorer의 포커스된 행 아래에 창을 띄우는 것.

## 설치본 결과

Windows 설치본 0.439.0(커밋 470a95ce)을 프로필 s160으로 띄워 DataGrip 모드에서 SQLite 테이블의 Quick Documentation과, 0.438.0 설치본에서 고친 Ctrl+Q와 메뉴 행을 확인했다.

- 0.438.0 설치본에서 고친 것: DataGrip 모드(qa-0403/dg)에서 local.sqlite 행을 고르고 Ctrl+Q를 누르자 0.2초 안에 데이터 소스 창이 행 아래 39,125에 떴다. spare.sqlite의 오른쪽 클릭 메뉴에서 Quick Documentation을 누르자 0.3초 안에 창이 39,279에 떴다.
- ⋮를 누르고 Escape를 두 번 누르자 More 메뉴, 창 순서로 닫히고 포커스가 트리로 돌아갔다.
- local.sqlite ▸ main ▸ tables ▸ lamp에서 Ctrl+Q를 누르자 창이 행 아래 63,191에 300×315로 떴다. Data Source, Schema, Table 줄, 코드 상자(-- auto-generated definition 다음 create table lamp와 id integer primary key, room text), Show table preview, ⋮ 순서였다.
- Show table preview를 누르자 그 자리에 Rows: ?와 click to count(*), First 2 rows:, id와 room 열의 두 행(1 hall, 2 attic)이 들어가고 창 높이가 447이 되었다. 위쪽 자리는 그대로였다. click to count(*)를 누르자 Rows: 2와 click to refresh가 되었다.
- 링크를 누른 뒤 Escape로 닫자 포커스가 트리로 돌아가지 않고 문서 바깥에 남았다. 눌린 링크가 다른 링크로 바뀌며 포커스가 빠졌다. 0.440.0에서 고친다.
- local.sqlite에서 Ctrl+Q로 띄운 창을 Escape로 닫은 뒤 같은 행의 메뉴에서 Quick Documentation을 누르자 창 대신 Documentation 도구 창이 열렸다. 닫힌 창을 떠 있는 창으로 여겼다. 0.440.0에서 고친다.
- qa-0403/dg의 SQLite 파일에는 뷰가 없어 뷰의 창은 설치본에서 보지 않았다.
- 주 메뉴의 켜진 행은 Java 425개(꺼짐 102), Database 256개(꺼짐 64)다. 두 모드를 합친 켜진 행은 677개로, 원본 메뉴 행 841개의 80.5%다.
