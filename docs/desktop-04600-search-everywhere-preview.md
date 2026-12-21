# Desktop 0.460.0: Search Everywhere의 Preview

Search Everywhere 창의 Preview 버튼이 동작한다. 켜면 목록 아래에 고른 줄의 파일이 편집기로 나오고, 그 자리가 가운데에 표시된다.

## 원본에서 본 것

IntelliJ IDEA 2026.3(ps-observe)과 DataGrip 2026.3(grid-observe)에서 2026-12-22에 보았다. 다 본 뒤 Preview를 다시 끄고, IDEA는 All 탭과 입력란의 글을, DataGrip은 빈 입력란을 돌려놓았다.

- Preview를 누르면 버튼이 눌린 모양이 되고, 입력란 아래가 둘로 나뉜다. 위 158 px은 목록, 1 px 선, 아래 322 px은 편집기다. 창 크기 700x600은 그대로다.
- Preview는 탭을 바꿔도 켜진 채로 남는다. All, Classes, Files, Symbols, Text 탭에 버튼이 있고 Actions 탭에는 없다. DataGrip은 Database, Code 탭에도 있다.
- 편집기는 줄 번호와 색이 있는 파일 전체다. 찾은 이름(클래스와 기호)이나 찾은 글(Text)이 초록 바탕으로 표시되고, 그 줄이 가운데에 오도록 내려간다. 파일 끝이 가까우면 끝이 아래에 붙는다(22줄짜리 파일의 19번째 줄: 8~22번째 줄이 보였다).
- 파일이 없는 줄(동작 `Check for Updates…`, DataGrip의 최근 객체 줄)을 고르면 아래 칸 가운데에 `There is no preview for the selected item`이 나온다.
- 동작 줄을 고르면 All 탭에서도 아래 줄 왼쪽에 그 동작의 설명, 오른쪽에 `Assign Shortcut Alt+Enter`가 나온다.
- 찾은 글자의 강조는 고른 줄에만 있다. 다른 줄은 글자만 보인다.
- Text 탭에서 찾은 것이 없으면 목록과 편집기 자리에 `Nothing found.`가 가운데에 나온다.
- 아래 줄의 높이는 33 px이다.
- DataGrip에서 표 줄을 고르면 그 표의 DDL(`-- auto-generated definition`으로 시작)이 전부 초록으로 표시되어 나왔다. 콘솔의 Text 줄은 그 문장이 가운데에 오도록 내려갔다.

## 바뀐 것

- desktop/workbench/rocketbrainSearchEverywhere.ts: Preview 버튼, 목록 아래의 편집기 칸, `There is no preview for the selected item`, `Nothing found.`, 동작 줄의 Assign Shortcut. 편집기는 `rocketbrain.desktop.searchEverywherePreview` 명령이 만든다. Preview를 켠 상태는 다음에 창을 열 때도 남는다.
- desktop/workbench/rocketbrainTitlebar.ts: 위 명령을 등록한다.
- desktop/workbench/rocketbrainWorkbench.css: 목록 158 px과 편집기 칸, 고른 줄에만 있는 강조, 33 px 아래 줄.
- src/navigation.js: 파일, 기호, Text 결과 줄에 그 자리(파일, 줄, 칸)를 붙인다. 파일 줄은 파일의 처음이다.

## 원본과 다른 점과 내가 정한 것

- 편집기는 Find 창의 미리 보기처럼 고칠 수 있다. 원본 편집기에 글을 쳐 보지는 않았다.
- 찾은 자리의 바탕은 Code OSS의 찾기 결과 색이다.
- 데이터베이스 객체 줄은 `There is no preview for the selected item`이다. DataGrip처럼 DDL을 보이지는 않는다.
- 동작 줄의 아래 줄 왼쪽은 비어 있다. Rocketbrain의 메뉴 행에는 설명이 없다.
- 원본은 Project Files에서 찾은 것이 없으면 범위를 All Places로 바꾸어 다시 찾았다. Rocketbrain은 바꾸지 않는다.
- `Nothing found.`는 원본의 Text 탭에서만 보았고, Rocketbrain은 모든 탭에서 같은 글을 쓴다.

## 시험

- test/desktop-workbench-search-everywhere.test.js: Search Everywhere 시험을 test/desktop-workbench.test.js에서 옮겼다(그 파일이 1 MiB를 넘었다). Preview를 켜면 편집기 칸이 서고 고른 줄의 자리를 보인다. 위아래 키로 자리가 바뀐다. 찾은 것이 없으면 `Nothing found.`만 남는다. All 탭의 동작 줄은 미리 볼 것이 없다는 글과 Assign Shortcut을 보인다. Actions 탭에는 편집기 칸이 없다. 창을 닫으면 편집기를 돌려주고, 다시 열면 Preview가 켜져 있다.
- test/search-everywhere-popup.test.js: 파일 줄의 자리는 파일의 처음이고 표시가 없다.

## 설치본 결과

0.460.0 설치본을 받아 설치하고 눌러 봤다(2026-12-22).

- Java 모드 Shift 두 번, `twice`: Preview 버튼을 누르자 목록이 위 158 px로 줄고 아래에 편집기가 섰다. 고른 줄의 파일(Calc.java)이 나오고 `twice`가 표시된 5번째 줄에 캐럿이 있었다.
- 아래 키로 다음 줄을 고르자 편집기가 Calls.java로 바뀌고 표시된 52번째 줄이 가운데에 왔다.
- Actions 탭: 편집기 칸이 없어지고, 찾은 것이 없는 `twice`에 `Nothing found.`가 가운데에 나왔다. 아래 줄에 Assign Shortcut Alt+Enter가 흐리게 있다.
- All 탭에서 `commit`: 동작 줄을 고르자 편집기 자리에 `There is no preview for the selected item`이 나오고 아래 줄 오른쪽에 Assign Shortcut Alt+Enter가 보였다.
- 찾은 글자의 강조는 고른 줄에만 있다. Preview를 다시 눌러 끄자 편집기 칸이 없어졌다.
- 다른 점: 고른 줄의 찾은 글자가 파란 바탕 위 파란 글자라 잘 보이지 않는다.
- 주 메뉴의 켜진 행은 Java 425개(꺼짐 102), Database 256개(꺼짐 61)다. 두 모드를 합친 켜진 행은 677개로, 원본 메뉴 행 841개의 80.5%다.
