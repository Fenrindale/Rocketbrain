# Desktop 0.450.0: DataGrip 모드 Documentation 도구 창의 탭과 메뉴

DataGrip 모드의 Documentation 도구 창을 원본의 탭과 메뉴에 맞췄다.

- 머리줄 단추는 Back과 Forward만 남겼다. 그 옆에는 전처럼 Options(⋮)와 Hide가 있다.
- 도구 창 안의 첫 줄에는 탭만 있다. 따라가는 탭은 `* crate`처럼 이름 앞에 `*`가 붙는다. 고정한 탭은 `*` 없이 그 앞에 선다.
- Options 메뉴, 머리줄 메뉴, 탭 메뉴가 원본의 행을 원본 순서대로 보여 준다. 탭이 몇 개인지, 어느 탭을 골랐는지에 따라 행이 나타나고 사라지거나 꺼진다.
- Auto-Update from Source는 원본처럼 처음부터 켜져 있다.

전에는 도구 창 안 첫 줄에 ←, →, Keep, Source, Auto-update from Source: Off, Close All 단추가 글자로 있었다. 머리줄에도 Back, Forward, Keep, Auto-update, Source, Close All 아이콘이 있었다. 원본에는 둘 다 없다.

## 원본에서 본 것

DataGrip 2026.3의 console_17에서 crate에 캐럿을 두고 Ctrl+Q를 두 번 눌렀다.

- Documentation 도구 창이 오른쪽에 열렸고 탭 이름은 `* crate`였다. 앞서 데이터 표에서 연 `* [1x2..2x2]` 탭은 없어지고 이 탭으로 바뀌었다.
- 머리줄은 마우스를 올려야 단추가 보인다. Back, Forward(둘 다 꺼짐), Options, Hide 순이다. 뒤에 열린 `* label`(열 이름)에서는 Options 앞에 Jump to Source도 있었다. `crate`에는 없었다.
- 탭 메뉴에서 Keep This Documentation을 누르자 `* crate`가 `crate`로 바뀌었다. `*` 탭은 남지 않았다.
- 그 뒤 label에서 Ctrl+Q를 두 번 누르자 `crate` 뒤에 `* label` 탭이 새로 생겼다.
- 탭 메뉴(탭에서 오른쪽 단추)
  - `*` 탭에서만 맨 위에 Keep This Documentation과 구분선이 있다.
  - 이어서 Close Tab(Ctrl+Shift+F4), Close All Tabs, Close Other Tabs, 구분선, Select Next Tab(Alt+Right), Select Previous Tab(Alt+Left), 구분선이 온다. 탭이 하나면 Close Other Tabs와 두 Select 행이 꺼진다. 탭이 둘이면 Select Previous Tab 뒤에 Show List of Tabs(Alt+Down)가 있다.
  - 이어서 Show Documentation Popup First(✓), Show on Mouse Move(✓), Auto-Update from Source(✓), 구분선이 온다.
  - 탭이 둘이면 그 뒤에 Close All, Group Tabs가 있다.
  - 끝으로 View Mode ▸, Move to ▸, Resize ▸, 구분선, Remove from Sidebar, 구분선, Hide(Shift+Escape), 구분선, Help가 온다.
- 머리줄 메뉴(탭이 아닌 머리줄에서 오른쪽 단추)
  - 고른 탭이 `*` 탭이면 맨 위에 Keep This Documentation이 있다.
  - 이어서 세 체크 행, 구분선, Close All이 온다. 탭이 둘이면 Group Tabs가 뒤따른다.
  - 끝으로 View Mode ▸, Move to ▸, Resize ▸, 구분선, Remove from Sidebar, 구분선, Hide, 구분선, Help가 온다.
- Options 메뉴
  - 세 체크 행, Adjust Font Size…, 구분선, Close All이 온다. 탭이 둘이면 Group Tabs가 뒤따른다.
  - 끝으로 View Mode ▸, Move to ▸, Resize ▸, 구분선, Remove from Sidebar, 구분선, Help가 온다.
  - IntelliJ IDEA 2026.3의 Documentation 도구 창(Dates.java, 탭 하나)에서도 같은 행이었다.
- 탭에서 오른쪽 단추를 눌러도 그 탭이 골라지지는 않았다. 메뉴의 Close Tab은 누른 탭을 닫았다.
- IntelliJ IDEA 2026.3(Dates.java의 first와 second)에서도 같은 순서로 눌러 보았다. Keep, 새 `*` 탭, 탭 하나와 둘일 때의 세 메뉴가 DataGrip과 같았다. 마지막에 `* second`의 Close All Tabs를 누르자 두 탭이 닫히고 Documentation 도구 창이 사라졌다. 오른쪽은 Endpoints가 다 차지했다.
- 값 창의 More 메뉴에서 Adjust Font Size…를 눌렀을 때는 `Font size:` 막대가 있는 작은 창이 열렸다. 값은 바꾸지 않고 Escape로 닫았다. 도구 창 Options의 같은 행은 누르지 않았다.
- 확인한 뒤 `* label` 탭을 Close Tab으로 닫고, Hide 단추로 도구 창을 닫았다. console_17의 캐럿과 열린 편집기도 원래대로 돌려놓았다.

## 바뀐 것

- src/db/sql-documentation-vscode.js
  - 도구 창 안의 단추 줄을 탭 줄로 바꿨다. 고정한 탭(`이름`, ×로 닫음)이 먼저 서고, 따라가는 탭(`* 이름`)이 끝에 선다.
  - 내용 위에 따로 쓰던 이름 줄은 뺐다. 이름은 탭에 있다.
  - Keep This Documentation은 따라가는 탭을 고정한 탭으로 바꾼다. 따라가는 탭의 기록은 비운다. 다음 페이지는 새 `*` 탭으로 열린다.
  - Close Tab, Close Other Tabs, Select Next Tab, Select Previous Tab 명령을 더했다. 탭을 닫으면 남은 탭 가운데 마지막 것이 보인다.
  - 탭에서 오른쪽 단추를 누르면 그 탭을 고르고 작업대에 탭 메뉴를 그 자리에서 열어 달라고 한다.
  - 마지막 탭이 닫히면(Close Tab, Close All Tabs, Close All, ×) 도구 창을 닫는다.
  - 메뉴 행의 체크, 켜짐, 보임을 정하는 컨텍스트 키를 알린다. Auto-Update from Source, Back과 Forward를 누를 수 있는지, Keep을 누를 수 있는지, 탭이 있는지, 탭이 둘 이상인지다.
  - Auto-Update from Source는 처음부터 켜져 있다. 사용자가 끈 값은 그대로 지킨다.
  - 도구 창 안에서 F4를 누르면 전처럼 소스로 간다.
- desktop/workbench/rocketbrainToolWindowLayouts.ts
  - DataGrip 모드 Documentation 도구 창의 머리줄, Options, 탭 메뉴를 원본 행으로 적었다. 행마다 명령, 체크 키, 켜짐 키를 이었다.
  - 컨텍스트 키가 참일 때만 행을 보이는 장치를 새로 넣었다. 메뉴의 행 목록마다 따로 정한다.
  - 행을 켜고 끄는 키도 새로 넣은 장치다.
- desktop/workbench/rocketbrainTitlebar.ts
  - 뷰가 자리를 주고 여는 도구 창 메뉴가 Documentation의 탭 메뉴도 열 수 있다. 전에는 Database Output의 Options 메뉴만 열었다.
  - 뷰가 자기 도구 창을 닫는 명령이 Documentation도 닫을 수 있다. 전에는 Database Output만 닫았다.
- package.json
  - 머리줄 단추는 Back과 Forward만 남겼다. 갈 곳이 없으면 꺼진다.
  - 새 명령 네 개를 더했다.
  - `rocketbrain.database.documentationAutoUpdate` 기본값을 true로 바꿨다.

## 원본과 다른 점과 내가 정한 것

- 원본은 탭을 머리줄 안에 그린다. 우리는 머리줄 바로 아래, 도구 창 안의 첫 줄에 그린다.
- 우리 탭 줄에서 오른쪽 단추를 누르면 그 탭이 먼저 골라진다. 원본은 고르지 않는다. 메뉴가 누른 탭에 작용하게 하려고 이렇게 정했다.
- Jump to Source 단추는 넣지 않았다. 원본에서 어떤 페이지에 나타나는지 아직 다 보지 못했다. F4는 전처럼 동작한다.
- Show Documentation Popup First, Show on Mouse Move, Adjust Font Size…, Show List of Tabs, Group Tabs, Help는 동작이 없어 꺼 둔 채 보인다. 체크 표시도 없다.
- 원본 메뉴에 보이던 단축키(Ctrl+Shift+F4, Alt+Right, Alt+Left, Alt+Down, Shift+Escape)는 우리 메뉴에도 보인다. 도구 창 메뉴의 공통 단축키 표에서 온다. 그러나 앞의 네 키는 이 창의 탭에 잇지 않았다.
- 탭이 좁아 넘칠 때 원본에 나타나는 Show Hidden Tabs 단추는 없다. 우리 탭 줄은 다음 줄로 넘어간다.
- Back과 Forward는 따라가는 탭의 기록만 오간다.
- Java 모드의 Documentation 도구 창은 이번에 바꾸지 않았다. 탭, 기록, 메뉴가 없고 Rocketbrain 메뉴를 쓴다.

## 0.448.0 설치본에서 고친 것

- 0.448.0 설치본의 Documentation 도구 창에서 `[1x2..2x2] *` 같은 이름 줄과 Transposed mode 링크가 브라우저 기본 세리프 글꼴로 그려졌다. 페이지 CSS가 `font:`에 글꼴 이름만 주어 무시됐기 때문이다. `font-family:`로 고쳤다. 이번에 이름 줄은 탭으로 옮겼다.

## 시험

- test/sql-documentation.test.js
  - 탭 줄과 탭 순서, 단추가 없어진 것, Keep이 탭을 바꾸는 것을 본다.
  - 탭 명령들, 탭 메뉴 요청, 컨텍스트 키, F4, 자동 갱신의 기본값도 본다.
- test/desktop-documentation-window-menus.test.js
  - 탭 하나와 둘일 때 Options, 머리줄, 탭 메뉴의 행과 순서, 체크와 꺼짐을 본다.
  - 행이 부르는 명령, 머리줄 단추가 Back과 Forward뿐인 것과 그 켜짐 조건도 본다.

## 설치본 결과

0.450.0 설치본을 받아 설치하고 눌러 봤다(2026-12-21).

- DataGrip 모드(qa-0403/dg)의 console [local.sqlite]에 `select id, room from lamp;`를 적고 확인했다.
- lamp에서 Ctrl+Q를 두 번 누르자 Documentation 도구 창이 오른쪽에 열리고 탭 `* lamp`가 생겼다. 머리줄에 마우스를 올리면 Back, Forward, Options, Hide가 나왔다.
- 탭 메뉴의 Keep This Documentation을 누르자 탭이 `lamp`로 바뀌고 × 단추가 생겼다. id에서 Ctrl+Q를 두 번 누르자 그 뒤에 `* id`가 열렸다.
- 탭 메뉴와 Options 메뉴의 행, 순서, 켜짐은 탭 하나와 둘에서 모두 기록한 원본과 같았다. 동작이 없는 행만 꺼져 있다. 탭 하나일 때 보고 탭 둘일 때 다시 봤다.
- 따라가는 탭에 id와 room 두 페이지를 만든 뒤 Back과 Forward를 누르자 `* id`와 `* room`을 오갔다. 남겨 둔 탭을 누르면 그 페이지가 나오고 Back과 Forward가 꺼졌다.
- Options ▸ Auto-Update from Source를 누르면 설정과 체크가 함께 꺼지고 켜졌다. 처음 한 번은 누른 뒤에도 체크가 남아 보였다. 같은 순서로 다시 하니 그러지 않았다.
- Options ▸ Close All을 누르자 탭이 닫히고 도구 창이 숨었다. 도구 창이 숨은 상태에서 Ctrl+Q를 두 번 눌러도 다시 열렸다.
- room에서 한 번은 Ctrl+Q를 두 번 눌러도 페이지가 바뀌지 않았다. 같은 순서로 다시 하니 바뀌었다. 원인은 찾지 못했다.
- 원본과 다른 점: Auto-Update from Source가 켜져 있어도 SQLite 콘솔에서 캐럿을 옮길 때 페이지가 따라오지 않았다. SQLite 콘솔의 페이지는 데이터 소스에 물어봐야 하는데, 따라가는 코드는 연결 없이 알 수 있는 이름만 봤다. 0.451.0에도 남아 있고 0.452.0에서 고친다.
- 원본과 다른 점: 탭 메뉴에 적힌 Alt+Right, Alt+Left, Ctrl+Shift+F4가 이 창의 탭에 듣지 않았다. Alt+Right와 Alt+Left는 편집기 탭을 옮겼고, 편집기에서 누른 Ctrl+Shift+F4는 탭 하나가 아니라 도구 창 전체를 숨겼다. 0.452.0에서 고친다.
- 주 메뉴의 켜진 행은 Java 425개(꺼짐 102), Database 257개(꺼짐 63)다. 두 모드를 합친 켜진 행은 678개로, 원본 메뉴 행 841개의 80.6%다.
