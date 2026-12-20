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

설치본 확인 전.
