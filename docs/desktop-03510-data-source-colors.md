# Desktop 0.351.0 데이터 소스 Set Color

DataGrip 모드의 Database Explorer에서 데이터 소스 행 메뉴의 Set Color가 동작한다. 색을 고르면 그 데이터 소스 행과 그 아래 행, 그 데이터 소스 콘솔의 탭, 콘솔 도구 막대가 그 색을 띤다. 지금 색이 붙은 행에는 "(Current)"가 붙는다. Settings ▸ Database ▸ Database Explorer의 Colors 상자로 색이 보이는 곳을 고른다.

## 원본 기록

DataGrip 2026.3 격리본(grid-observe 프로젝트, `_local/qa-0351/observed.md`):

- second.sqlite 행 메뉴의 Set Color(`orig-dg/pages-0338/c0.png`)는 이렇게 생겼다.
  - No Color (Current), Blue, Teal, Green, Yellow, Orange, Red, Purple, Gray, Custom
  - 구분선 뒤 Share through VCS, Apply to Children. 둘 다 체크가 없었다.
  - 구분선 뒤 Settings…
- Blue를 고르니(`c1.png`~`c3.png`) 다음이 바뀌었다.
  - Database Explorer에서 second.sqlite 행과 그 아래 행(main, Server Objects)이 행 폭 전체에 걸쳐 어두운 파란 띠를 띠었다. 다른 데이터 소스는 그대로였다.
  - 콘솔 console_17 [second.sqlite]의 탭 머리(열린 탭)가 푸른 기를 띠었다. 다른 탭은 그대로였다.
  - 콘솔 도구 막대 줄(실행, Tx: Auto, main)이 트리 행과 같은 파란색이 됐다.
  - 편집기 글자 바탕은 그대로였다. Settings에서 "Editor backgrounds"가 꺼져 있다.
- 색을 붙인 뒤 메뉴는 "No Color", "Blue (Current)"로 읽혔다(`c4.png`).
- No Color로 되돌리니 행, 도구 막대, 탭이 원래 색으로 돌아왔다(`c6.png`). 두 번 해 보고 두 번 다 되돌렸다.
- Custom은 "Set Custom Hue" 창(540x400)을 열었다(`c5.png`). 색상 막대(0~360), Hue 칸, 미리 보기(Folder, Data Source, Selected Data Source), Recent, OK, Apply, Cancel이 있었다. Cancel로 닫았다.
- Settings…는 Settings의 Database ▸ Database Explorer를 열었다. Colors 아래 "Show database colors"와 그 아래 Database Explorer, Editor tab headers, Editor backgrounds, Editor toolbars 상자가 있었다(Editor backgrounds만 꺼짐). Escape로 닫았다.

## 바뀐 것

- Set Color의 No Color와 여덟 색 행이 동작한다. 고른 색은 이 프로젝트에만 남는다(원본도 Share through VCS를 켜지 않으면 프로젝트 밖으로 나가지 않는다).
- 색이 붙은 데이터 소스는 이렇게 보인다.
  - Database Explorer: 그 데이터 소스 행과 그 아래 모든 행. 선택된 행은 선택 색을 지킨다.
  - 그 데이터 소스 콘솔의 편집기 탭: 트리보다 옅은 색.
  - 그 데이터 소스 콘솔의 도구 막대 줄: 트리와 같은 색.
- 메뉴를 연 데이터 소스의 색 행에 "(Current)"가 붙는다. 색이 없으면 No Color에 붙는다.
- Set Color ▸ Settings…는 Settings의 Database ▸ Database Explorer를 연다.
- 그 페이지의 Show database colors, Database Explorer, Editor tab headers, Editor toolbars가 설정이 됐다(`rocketbrain.database.colors.*`, 기본값은 모두 켜짐). 끄면 그 자리의 색이 사라진다. Show database colors를 끄면 모든 자리에서 사라진다.

## 원본과 다른 점과 내가 정한 것

- 색 값은 Rocketbrain이 테마마다 따로 정했다. 어두운 테마의 Blue는 원본 화면에서 읽은 트리 색과 같게 맞췄다.
- 원본 메뉴의 색 행에는 색 동그라미 아이콘이 있다. Rocketbrain 메뉴에는 아이콘이 없다.
- Custom, Share through VCS, Apply to Children은 아직 꺼진 채로 둔다. Custom 창은 다음 단위에서 만든다. 저장 형식은 Custom 색(색상 값)도 받는다.
- Editor backgrounds와 필터 상자는 원본 값(꺼짐, 켜짐)을 보인 채 꺼져 있다. 원본에서 Editor backgrounds를 켜 본 적이 없어서다.
- Show database colors를 끄면 원본처럼 아래 상자가 흐려지는지는 확인하지 않았다. Rocketbrain은 아래 상자를 그대로 두고, 색만 모두 숨긴다.
- 원본에서는 열린 콘솔 탭만 보았다. Rocketbrain은 그 데이터 소스의 콘솔 탭이면 열린 탭이든 아니든 같은 옅은 색을 칠한다. 데이터 소스가 붙은 일반 SQL 파일의 탭은 칠하지 않는다. 원본에서 확인하지 않았다.
- 예전 Rocketbrain에서 MySQL 계열 데이터 소스에 저장한 색은 Set Color로 새 색을 고를 때까지 그대로 보인다.
- 트리 행이 어느 데이터 소스 아래인지는 Code OSS 트리가 그린 행의 부모를 따라 찾는다. 확장이 데이터 소스 행과 열린 콘솔을 데이터 소스별로 알려 준다.

## 시험

- `test/desktop-data-source-colors.test.js`
  - 색 값이 여덟 이름, none, 색상만 받는다. 프로젝트 저장소에 남고, 예전 프로필 색은 새 색을 고를 때까지 보인다.
  - 트리 행 핸들이 Code OSS가 주는 것과 같다.
  - Set Color 행이 그 색과 메뉴를 연 행으로 명령을 부르고, 포커스 행의 색에 "(Current)"가 붙는다. Custom, Share through VCS, Apply to Children은 꺼지고 Settings…는 켜진다.
  - 데이터 소스 행, 그 아래 행, 콘솔 탭이 색을 받고, Settings 상자를 끄면 그 자리에서 사라진다. No Color는 색을 없앤다.
  - Database Explorer 페이지의 상자가 설정을 쓴다.
  - 브라우저에서 트리 행과 도구 막대는 같은 색, 탭은 옅은 색, 선택된 행은 선택 색이다.
- `test/file-color-rows.test.js`: Database Explorer 행도 핸들, 뷰, 부모 행을 적고 넘긴다.
- `test/desktop-workbench-database-misc.test.js`: 색 상자 넷은 설정이 되고 Editor backgrounds와 필터는 원본 값으로 꺼져 있다.

## 설치본 결과

설치한 0.351.0(커밋 43b9c627)에서 시험용 프로젝트로 확인했다.

- Database Explorer에서 second.sqlite 행 메뉴의 Set Color는 No Color (Current), Blue부터 Gray까지 여덟 색, Custom(꺼짐), Share through VCS와 Apply to Children(꺼짐), Settings…였다. 원본과 같은 자리, 같은 순서다.
- Blue를 고르니 second.sqlite 아래 행(main, Server Objects)이 #26324d 띠를 띠었다. 다시 연 메뉴는 "No Color", "Blue (Current)"였다.
- F4로 연 console [second.sqlite] 탭 머리가 옅은 파란색(#222939)을 띠었다. 다른 탭은 그대로였다.
- Set Color ▸ Settings…는 Settings의 Database ▸ Database Explorer를 열었다. Colors 아래 Show database colors, Database Explorer, Editor tab headers, Editor backgrounds(꺼짐), Editor toolbars가 있었다. Database Explorer 상자를 끄고 Apply를 누르니 트리 색이 사라지고, 다시 켜고 OK를 누르니 돌아왔다.
- No Color를 고르니 행과 탭의 색이 사라졌다.
- MariaDB 11.4 QA 소스는 예전 Rocketbrain 프로필에 저장된 Blue가 있어서, 설치 직후부터 파란 띠를 띠고 메뉴가 "Blue (Current)"였다. 설계한 대로다. 이 색은 그대로 두었다.
- 차이: 콘솔 도구 막대 줄이 칠해지지 않았다. 도구 막대가 놓인 줄에는 색이 들어갔지만, 그 위의 도구 막대가 편집기 바탕색으로 덮었다. 다음 버전에서 도구 막대 자체도 칠한다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다.
