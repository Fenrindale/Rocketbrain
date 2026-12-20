# Desktop 0.441.0: 스키마, 키, 인덱스의 Quick Documentation

DataGrip 모드 Database Explorer에서 SQLite 데이터 소스의 스키마 행, 그리고 테이블의 키, 외래 키, 체크, 인덱스 행에 Ctrl+Q를 누르면 행 바로 아래에 설명 창이 뜬다. 0.438.0부터 쓰는 같은 창이다.

## 원본에서 본 것

원본 DataGrip 2026.3에서 observe.sqlite ▸ main, observe.sqlite ▸ main ▸ tables ▸ people ▸ keys ▸ key #1 (id), second.sqlite ▸ main ▸ tables ▸ aa_child의 foreign-key #1, sqlite_autoindex_aa_child_1 인덱스, check #1, 그리고 people ▸ keys 폴더를 고르고 Ctrl+Q를 눌렀다 (orig-dg/pages-0441, 공개하지 않음).

- 창은 모두 고른 행 바로 아래에, 행의 왼쪽에 맞춰 뜬다. 오른쪽 아래 More 메뉴는 데이터 소스 창과 같다.
- 스키마: 첫 줄은 Schema 다음에 굵은 이름이다. Schema 뒤에 쌍점이 없고 Schema는 굵지 않다. 다음 문단은 Introspected at과 그 스키마를 읽은 날짜와 시각이며, 시스템 지역 형식으로 쓴다.
- 키(key #1), 외래 키(foreign-key #1), 체크(check #1): Data Source, Schema, Table 세 줄만 있다. 그 객체 자신의 줄이나 코드 상자는 없다.
- 인덱스: 세 줄 다음에 Index 줄이 있고 인덱스 이름이 온다.
- 폴더(keys): 5초 동안 아무것도 뜨지 않았다.

## 바뀐 것

- src/db/sqlite-profile-tree.js: 스키마 설명(이름과 트리가 파일을 읽은 시각), 키·외래 키·체크·인덱스 설명(있는 곳과 인덱스 이름)을 만든다. 행 하나를 받아 그 행의 설명을 돌려주는 함수도 둔다. 데이터 소스, 테이블, 뷰, 열도 이 함수가 맡는다.
- src/db/connection-profiles-vscode.js: Quick Documentation 명령이 고른 행을 그 함수에 넘긴다.
- desktop/workbench/rocketbrainToolWindowLayouts.ts: 설명에 굵지 않은 이름표 다음 굵은 이름으로 된 첫 줄과, 그 아래 보통 글줄을 둘 수 있다.
- desktop/workbench/rocketbrainTitlebar.ts: Documentation 도구 창으로 옮길 때 그 첫 줄과 글줄도 넣는다.

## 원본과 다른 점과 내가 정한 것

- Introspected at 뒤의 시각은 트리가 그 SQLite 파일을 마지막으로 읽은 시각이다. 트리 행의 refreshed 설명과 같은 값이고, 같은 지역 형식으로 쓴다.
- 이름이 있는 키, 외래 키, 체크는 원본에서 보지 않았다. 원본에서 본 이름 없는 것처럼 세 줄만 둔다.
- 트리거, 열 폴더 같은 폴더, 뷰의 열에서는 띄우지 않는다. 트리거는 원본에서 보지 않았다.

## 시험

- test/source-documentation.test.js: SQLite 파일의 모든 행에서 데이터 소스, 스키마, 테이블, 뷰, 열, 키, 외래 키, 체크, 인덱스의 설명과, 폴더·트리거·뷰의 열·다른 트리의 행에는 설명이 없는 것. 스키마 창의 첫 줄(이름표는 보통, 이름은 굵게), 읽은 시각 줄, Documentation 도구 창에 들어가는 글.

## 설치본 결과

설치본 확인 전.
