# Desktop 0.442.0: 트리거, 루틴, 뷰 열의 Quick Documentation

DataGrip 모드 Database Explorer에서 SQLite 데이터 소스의 뷰 열, 테이블의 트리거, Server Objects 아래의 콜레이션, 모듈, 루틴 행에 Ctrl+Q를 누르면 행 바로 아래에 설명 창이 뜬다. 0.438.0부터 쓰는 같은 창이다.

## 원본에서 본 것

원본 DataGrip 2026.3에서 second.sqlite의 다음 행을 고르고 Ctrl+Q를 눌렀다 (orig-dg/pages-0441의 qvc0, qtr0, qcol0, qmod0, qr0, 공개하지 않음).

- 뷰 ab_view의 열 one: Data Source, Schema, View, Column 줄, 빈 줄, 코드 상자. 코드 상자에는 원본 글이 없다는 주석 한 줄이 있다.
- 테이블 log의 트리거 log_upd: Data Source, Schema, Table, Trigger 줄, 빈 줄, 코드 상자. 코드 상자에는 파일에 있는 트리거 문장이 끝의 쌍반점과 함께 한 줄로 있다. 줄이 길어 창 너비가 878이 되었다.
- 콜레이션 NOCASE: Data Source, Collation 두 줄만 있다. Schema 줄이 없다.
- 모듈 fts3: 내용 없이 오른쪽 아래 More 단추만 있는 314×53 창이 떴다.
- 루틴 abs: Data Source, Routine 줄(이름만, 인자 없이), 빈 줄, 뷰 열과 같은 주석 한 줄의 코드 상자.
- 창은 모두 고른 행 바로 아래에, 행의 왼쪽에 맞춰 떴다.

## 바뀐 것

- src/db/sqlite-profile-tree.js: 뷰 열, 트리거, 콜레이션, 모듈, 루틴 설명을 만든다. 트리거 문장은 DDL 편집기가 트리거에 쓰는 것과 같이 파일에 있는 문장 그대로다.
- desktop/workbench/rocketbrainWorkbench.css: 긴 줄이 있으면 창이 900픽셀까지 넓어진다. 창 바깥으로는 나가지 않는다.

## 원본과 다른 점과 내가 정한 것

- 뷰 열과 루틴의 코드 상자 글은 Rocketbrain의 말로 썼다: SQLite가 그 정의를 저장하지 않는다는 주석이다.
- 창 너비의 끝은 900픽셀로 정했다. 원본에서는 95자 줄에 878이 되었고, 더 긴 줄은 보지 않았다.
- 뷰의 트리거는 원본에서 보지 않아서 띄우지 않는다.
- 코드 상자에 색을 입히지 않는다. 0.439.0의 테이블 정의와 같다.

## 시험

- test/source-documentation.test.js: SQLite 파일의 모든 행을 돌며 뷰 열, 트리거, 콜레이션, 모듈, 루틴의 설명, 그리고 Server Objects와 그 아래 폴더에는 설명이 없는 것.

## 설치본 결과

Windows 설치본 0.442.0(커밋 06e08564)을 프로필 s160으로 띄워 DataGrip 모드에서 SQLite 뷰 열, 트리거, 콜레이션, 모듈, 루틴의 Quick Documentation을 확인했다.

- DataGrip 모드(qa-0403/dg): 확인하려고 spare.sqlite에 뷰 crate_names(crate의 id, shelf_id)와 stamp의 트리거 stamp_touch를 더하고 새로 읽었다. 이 파일은 QA가 끝나면 되돌린다.
- 뷰 crate_names ▸ columns ▸ shelf_id에서 Ctrl+Q를 누르자 Data Source, Schema, View: crate_names, Column: shelf_id 줄과, SQLite가 정의를 저장하지 않는다는 주석 한 줄의 코드 상자가 떴다.
- stamp ▸ triggers ▸ stamp_touch에서는 Table: stamp, Trigger: stamp_touch 줄 다음에 파일에 있는 트리거 문장이 끝의 쌍반점과 함께 한 줄로 나왔다. 창은 그 줄에 맞춰 700픽셀로 넓어졌다.
- Server Objects ▸ collations ▸ NOCASE에서는 Data Source와 Collation 두 줄, modules ▸ dbstat에서는 내용 없이 More 단추만 있는 창(300×44), routines의 첫 행(->)에서는 Data Source, Routine 줄과 같은 주석의 코드 상자가 떴다. 원본에서 본 것과 같다.
- 확인하는 동안 따로 찾은 것: 처음에 없는 열을 부르는 뷰를 더했더니, 파일 전체가 SQL logic error 한 행으로만 보였다. 뷰를 고치자 다시 보였다. 원본이 깨진 뷰를 어떻게 보이는지는 아직 보지 않았다.
- 주 메뉴의 켜진 행은 Java 425개(꺼짐 102), Database 256개(꺼짐 64)다. 두 모드를 합친 켜진 행은 677개로, 원본 메뉴 행 841개의 80.5%다.
