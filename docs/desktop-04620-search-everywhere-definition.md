# Desktop 0.462.0: Search Everywhere가 SQLite의 스키마와 열을 찾고, Preview가 정의를 보인다

DataGrip 모드의 Search Everywhere가 저장한 SQLite 파일의 스키마와 열도 찾는다. Preview를 켜고 표, 뷰, 스키마, 열 줄을 고르면 목록 아래 편집기에 그 정의가 나온다.

## 원본에서 본 것

DataGrip 2026.3(grid-observe)에서 2026-12-22에 보았다. 다 본 뒤 Columns 체크를 풀고, Preview를 끄고, 빈 입력란과 All 탭으로 돌려놓았다. Enter로 열린 탭은 닫았고 cte.sql의 캐럿은 24 그대로다. DataGrip의 최근 목록 맨 위에 `console [second.sqlite]`가 남았다.

- Database 탭에서 `main`: `main second.sqlite [second.sqlite]`, `main observe.sqlite [observe.sqlite]` 두 줄. 스키마 이름, 흐린 데이터 소스 이름, 대괄호 안의 데이터 소스다.
- 스키마 줄의 Preview는 `-- auto-generated definition`과 소스 글이 없다는 한 줄이고 표시가 없다.
- 표 `crate` 줄의 Preview는 `-- auto-generated definition`부터 DDL이고, 1~8줄이 편집기 폭 전체로 초록 바탕이다. 그 아래 빈 9번째 줄은 표시가 없다.
- 스키마 줄에서 Enter: 그 데이터 소스의 콘솔 `console [second.sqlite]`가 열렸다. Database Explorer는 그대로였다.
- Filter에서 Columns를 체크하고 `label`: `label main.crate [second.sqlite]`처럼 열 이름, 흐린 `스키마.표`, 데이터 소스. Preview는 `alter table rel_box` / `add label text;`이고 표시가 없다.
- 열 줄에서 Enter: 표의 데이터 탭 `crate [second.sqlite]`가 열리고 label 열의 첫 칸이 골라졌다.

## 바뀐 것

- src/db/sqlite-profile-tree.js: 저장한 파일의 스키마와 열도 이름으로 찾는다. 찾은 줄의 정의 글을 읽는다. 표와 뷰는 DDL 편집기의 글, 열은 열을 더하는 문장, 스키마는 `-- SQLite stores no definition for it`이다. 찾은 뒤 데이터 소스를 다시 저장했으면 그렇다고 말한다.
- src/db/connection-profiles-vscode.js: `rocketbrain.db.searchSavedObjects`의 줄마다 정의를 읽는 주소(`rocketbrain-search-definition:`)를 붙이고, 그 주소의 글을 내어 준다.
- src/navigation.js: 이 주소가 있는 줄의 미리 보기는 글 전체이고, 표와 뷰만 표시가 있다. 스키마 줄은 데이터 소스의 기본 콘솔을, 열 줄은 그 표의 데이터를 연다.
- desktop/workbench/rocketbrainSearchEverywhere.ts: 글 전체를 표시하는 자리는 줄 전체 폭으로 칠하고, 끝의 빈 줄은 칠하지 않으며, 맨 위부터 보인다.
- desktop/workbench/rocketbrainWorkbench.css: 고른 줄의 찾은 글자에 바탕을 깔았다. 0.460.0 설치본에서 고른 줄의 파란 바탕 위 파란 글자가 잘 보이지 않았다.

## 0.461.0 설치본에서 고친 것

- 0.461.0 설치본에서 검색 창의 줄을 Enter로 골라도 아무것도 열리지 않았다. 창이 닫히면서 확장에 검색이 끝났다고 먼저 알려, 확장이 찾은 줄들을 지운 뒤에 그 줄을 열라는 요청이 갔다. 0.459.0부터 그랬다. 이제 창은 고른 줄이 열린 뒤에 검색을 끝낸다(desktop/workbench/rocketbrainSearchEverywhere.ts). 같은 설치본에서 `rocketbrain.searchEverywhere.collect`와 `openResult`를 직접 부르면 `main.crate [second.sqlite]` 탭이 열렸다.
- Database 탭의 Filter에서 체크 상자를 누른 뒤 Escape를 누르면 Filter가 닫히지 않았다. Filter는 창 밖에 붙어 있어 창이 키를 받지 못했다. 이제 Filter와 다른 목록 팝업은 Escape로 저만 닫히고 입력란이 다시 키를 받는다. DataGrip에서도 Escape는 Filter만 닫았다.

## 원본과 다른 점과 내가 정한 것

- 열 줄에서 Enter는 표의 데이터를 열지만 그 열의 칸을 고르지는 않는다.
- 열의 Preview에는 `-- auto-generated definition` 줄이 없다. 열의 Quick Documentation과 같은 글이다.
- 스키마의 Preview 글은 Rocketbrain의 말이다.
- SQLite 파일의 색인, 제약, 트리거는 아직 찾지 않는다. 살아 있는 MySQL, MariaDB 객체 줄은 아직 `There is no preview for the selected item`이다.
- 긴 정의는 맨 위부터 보인다. 원본에서 화면보다 긴 DDL은 보지 않았다.
- 표시 색은 0.460.0과 같이 Code OSS의 찾기 결과 색이다.

## 시험

- test/sqlite-profile-tree.test.js: 스키마와 열 찾기, 찾은 줄의 정의 글, 다시 저장한 데이터 소스의 줄.
- test/search-everywhere-popup.test.js: 표 줄은 미리 보기로 정의 전체를 표시하고, 스키마와 열 줄은 표시가 없다. 스키마 줄은 기본 콘솔을, 열 줄은 표를 연다.
- test/desktop-workbench-search-everywhere.test.js: Enter로 고른 줄은 검색이 끝나기 전에 열린다. Filter 안의 Escape는 Filter만 닫는다.

## 설치본 결과

0.462.0 설치본을 받아 설치하고 눌러 봤다(2026-12-22).

- Database 모드 Shift 두 번, Database 탭에서 `crate`: `crate main [second.sqlite]` 한 줄. 고른 줄의 찾은 글자가 굵고 밝아 잘 보였다.
- Preview를 켜자 목록 아래에 `-- auto-generated definition`부터 crate의 DDL이 나왔고, 1~8줄이 편집기 폭 전체로 표시됐다. 빈 9번째 줄은 표시가 없다. 다시 꺼 두었다.
- 깔때기를 눌러 Filter를 열고 Escape를 누르자 Filter만 닫히고 검색 창은 남았다.
- `crate` 줄에서 Enter: `main.crate [second.sqlite]` 데이터 탭이 열렸다. 0.459.0~0.461.0에서 열리지 않던 것이 고쳐졌다.
- `main`: `main Demo SQLite [Demo SQLite]`와 `main second.sqlite [second.sqlite]` 두 줄. 두 번째 줄에서 Enter: `console [second.sqlite]`가 열렸다.
- Filter에서 Columns를 체크하고 `label`: `label main.aa_parent [second.sqlite]`부터 다섯 줄. 열 줄의 Preview는 `alter table aa_parent` / `add label varchar(20);` 두 줄이고 표시가 없다. `label main.crate` 줄에서 Enter: crate 데이터 탭이 열렸다. 본 뒤 Columns 체크를 풀었다.
- Java 모드에서 `Calc.java`를 찾아 Enter: Calc.java가 열렸다.
- 다른 점: Filter의 체크가 창을 다시 열면 처음 표시로 돌아갔다. DataGrip 2026.3은 창을 닫았다 열어도 체크가 남는다(2026-12-22에 원본에서 보았다). 0.463.0에서 고쳤다.
- 주 메뉴의 켜진 행은 Java 425개(꺼짐 102), Database 256개(꺼짐 61)다. 두 모드를 합친 켜진 행은 677개로, 원본 메뉴 행 841개의 80.5%다.
