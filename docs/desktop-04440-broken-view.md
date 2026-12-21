# Desktop 0.444.0: 없는 열을 부르는 뷰가 있는 SQLite 파일

SQLite 파일에 테이블에 없는 열을 부르는 뷰가 있어도, DataGrip 모드 Database Explorer는 그 파일의 객체를 평소처럼 보인다. 그 뷰는 아래에 아무것도 없이 목록에 남는다.

## 0.442.0 설치본에서 찾은 것

0.442.0을 확인하려고 QA 파일 spare.sqlite에 뷰를 더했는데, 그 뷰가 crate에 없는 열 label을 불렀다. SQLite는 이런 뷰를 만들게 둔다. 그러자 Database Explorer가 spare.sqlite 아래에 SQL logic error 한 행만 보였고, 테이블도 Server Objects도 보이지 않았다. 파일의 구조를 읽을 때 뷰의 열을 묻는 PRAGMA table_xinfo가 실패하면, 파일 전체를 읽지 못한 것으로 다뤘기 때문이다.

## 원본에서 본 것

원본 DataGrip 2026.3에서 second.sqlite에 log 테이블에 없는 열을 부르는 뷰 ghost_view를 더하고, 트리에서 Ctrl+F5로 새로 읽었다 (orig-dg/pages-0441의 gv0, 공개하지 않음). 확인한 뒤 뷰를 지우고 다시 읽어 트리를 원래대로 두었다.

- 알림이나 오류 창은 뜨지 않았다.
- views 3 아래에 ab_view, ghost_view, wide_shelf가 평소처럼 있었다. 테이블과 Server Objects도 그대로였다.
- ghost_view를 펼쳐도 아래에 아무것도 없었다. columns 폴더도 없었다.
- ghost_view에서 Ctrl+Q를 누르면 Data Source, Schema, View 줄, 뷰가 저장한 문장, Show table preview가 떴다. 다른 뷰와 같다.

## 바뀐 것

- src/db/live/sqlite-outline.js: 뷰의 열을 읽지 못하면 그 뷰를 열 없이 둔다. 테이블의 열을 읽지 못한 것은 지금처럼 오류로 둔다.
- 열이 없는 뷰는 columns 폴더 없이 보인다. 빈 폴더를 보이는 설정을 켜지 않았을 때 다른 빈 폴더도 그렇다.

## 원본과 다른 점과 내가 정한 것

- 테이블의 열을 읽지 못하는 경우는 원본에서 만들어 보지 못해서 그대로 오류로 둔다.

## 시험

- test/source-documentation.test.js: 없는 열을 부르는 뷰가 있는 메모리 속 SQLite 데이터베이스의 구조를 읽어, 테이블과 다른 뷰는 열과 함께, 그 뷰는 열 없이 나오는 것. 이 시험은 고치기 전 코드에서 실패한다.

## 설치본 결과

설치본 확인 전.
