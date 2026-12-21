# Desktop 0.443.0: SQL 콘솔에서 테이블과 열의 Quick Documentation

DataGrip 모드에서 SQLite 데이터 소스의 SQL 콘솔이나 그 데이터 소스를 붙인 SQL 파일에서, 테이블 이름이나 열 이름에 캐럿을 두고 Ctrl+Q를 누르면 캐럿이 있는 줄 바로 아래에 설명 창이 뜬다. Database Explorer의 그 테이블 행이나 열 행에서 띄우는 것과 같은 창이다.

## 원본에서 본 것

원본 DataGrip 2026.3에서 second.sqlite의 콘솔 console_17에 있는 crate 테이블을 읽는 select 문으로 시험했다 (orig-dg/pages-0441의 qe0, qe1, 공개하지 않음).

- 캐럿을 테이블 이름 crate 안에 두고 Ctrl+Q를 눌렀다: Database Explorer의 crate 행과 같은 창이 떴다. Data Source, Schema, Table 줄 다음에 테이블 정의가 있었고, 그 아래에 Show table preview가 있었다. 크기는 314×339였다.
- 캐럿을 열 이름 label 안에 두고 Ctrl+Q를 눌렀다: 열 행과 같은 창이 떴다. Column 줄 다음에 그 열을 더하는 alter table 문이 있었다. 크기는 314×283이었다.
- 두 창 모두 캐럿이 있는 줄 바로 아래에 떴고, 창의 왼쪽 끝이 캐럿의 가로 위치와 같았다. 캐럿을 12글자 옮기자 창도 글자 너비의 12배만큼 옮겨 갔다. 이름의 첫 글자가 아니라 캐럿 위치에 맞춘다.
- 창이 떠 있는 동안 원본이 알린 포커스는 설명 창 안이었다. Escape를 누르자 창이 닫히고 포커스는 편집기로 돌아왔다.

## 바뀐 것

- src/db/sqlite-profile-tree.js: 콘솔의 글과 캐럿 위치에서 캐럿 아래의 이름을 찾는다. 이름이 main의 테이블이면 그 테이블의 설명을 준다. 아니면 캐럿이 있는 문장이 부르는 테이블 가운데 그 이름의 열을 가진 테이블이 하나뿐일 때 그 열의 설명을 준다. `l.id`처럼 테이블 이름이나 별칭을 앞에 붙이면 그 테이블의 열이다. 문자열과 주석 안의 글은 건너뛴다. 따옴표로 감싼 이름은 감싼 그대로 찾는다.
- src/db/connection-profiles-vscode.js: 편집기의 파일이 어느 데이터 소스의 콘솔이나 붙인 파일인지 찾아서, 그 SQLite 파일에 위의 설명을 묻는다.
- desktop/workbench/rocketbrainTitlebar.ts: Ctrl+Q가 캐럿 위치를 확장에 보낸다. 설명이 오면 캐럿 줄 바로 아래, 캐럿의 가로 위치에 창을 띄운다. 같은 자리에서 Ctrl+Q를 다시 누르면 트리에서처럼 Documentation 도구 창에서 연다.
- desktop/keyboard-defaults.cjs: DataGrip 모드 SQL 편집기의 Ctrl+Q가 위의 명령을 먼저 부른다.

## 원본과 다른 점과 내가 정한 것

- 설명이 오지 않는 이름(SQLite 콘솔이 아닌 파일, 모르는 이름, 키워드, 문자열 안의 글)에서는 지금까지처럼 편집기 호버를 띄운다. MySQL 콘솔의 Quick Documentation도 그대로다.
- 뷰와 뷰의 열은 원본의 콘솔에서 보지 않아서 띄우지 않는다. 0.445.0에서 원본을 보고 더했다(docs/desktop-04450-view-names-in-console.md).
- 별칭과 테이블 이름을 찾는 일은 문장 안의 낱말을 보고 한다. 하위 쿼리나 CTE의 이름까지 따지지는 않는다. 두 테이블이 같은 이름의 열을 가지면, 앞에 테이블 이름이나 별칭이 없는 한 아무것도 띄우지 않는다.
- 캐럿이 이름의 바로 뒤에 있어도 그 이름으로 본다.
- 우리 창은 트리에서 띄울 때처럼 포커스를 가져가지 않는다. Escape로 닫히는 것은 원본과 같다.

## 시험

- test/source-documentation.test.js: 테이블 이름, 열 이름, 대소문자, 따옴표, 별칭, 테이블 이름을 붙인 열, 두 테이블에 같은 열이 있는 경우, 캐럿이 있는 문장만 보는 것, 문자열과 주석과 모르는 이름과 뷰에서 아무것도 주지 않는 것. 워크벤치 쪽에서는 창이 캐럿 줄 바로 아래 캐럿 위치에 뜨는 것, 같은 자리에서 다시 누르면 도구 창이 열리는 것, 설명이 없으면 호버가 뜨는 것.
- test/desktop-keyboard-defaults.test.js: DataGrip 모드 SQL 편집기의 Ctrl+Q 순서.

## 설치본 결과

Windows 설치본 0.443.0(커밋 108d463f)을 프로필 s160으로 띄워 DataGrip 모드에서 SQLite 콘솔의 테이블 이름과 열 이름에 Ctrl+Q를 눌러 확인했다.

- DataGrip 모드(qa-0403/dg): console [local.sqlite]에 select id, room from lamp를 쓰고 캐럿을 lamp 안에 두고 Ctrl+Q를 누르자, 첫 줄 바로 아래(690,116)에 캐럿의 가로 위치에 맞춰 lamp 테이블의 창이 300×315로 떴다. Data Source, Schema, Table 줄, 테이블 정의, Show table preview가 있었고, 포커스는 편집기에 남았다.
- 같은 자리에서 Ctrl+Q를 다시 누르자 창이 닫히고 Documentation 도구 창이 열렸다.
- 캐럿을 room 안에 두자 Column: room 줄과 alter table lamp / add room text;가 있는 열의 창이 캐럿 위치(613,116)에 떴다.
- 키워드 select 위에서는 창이 뜨지 않았고 호버도 보일 것이 없었다. 0.442.0까지와 같다.
- 시험한 글은 지워서 콘솔을 비운 채로 두었다.
- 주 메뉴의 켜진 행은 Java 425개(꺼짐 102), Database 256개(꺼짐 64)다. 두 모드를 합친 켜진 행은 677개로, 원본 메뉴 행 841개의 80.5%다.
