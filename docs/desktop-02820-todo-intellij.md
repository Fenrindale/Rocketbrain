# Desktop 0.282.0 TODO in IntelliJ IDEA mode

IntelliJ IDEA 모드에도 TODO 도구 창과 설정 창의 Editor › TODO 페이지를 넣었다. 지금까지는 DataGrip 모드에만 있었다.

설정 페이지는 원본 배치대로 다시 만들었다. 두 모드에서 안쪽 배치가 같다.

## 원본 기록

- `orig-idea/settings-todo-0281.png`, `.json`과 `orig-dg/settings-todo-0281.png`, `.json`
  - 설정 창 트리에서 Editor › TODO로 옮겨 기록했다. 두 원본 모두 TextMate Bundles 다음에 있다.
  - 페이지는 IntelliJ IDEA에서 x 265(폭 611px), DataGrip에서 x 259(폭 617px)에서 시작하고 안쪽은 같다.
- `orig-idea/settings-todo-selected-0281.png`, `.json`: 패턴 줄 하나를 고른 상태. 고르기 전에는 Add만 켜져 있고, 고르면 Remove와 Edit도 켜진다.
- `orig-idea/todo-add-pattern-0281.png`, `.json`, `orig-idea/todo-add-filter-0281.png`, `.json`
  - Add 단추로 연 자식 창. 어느 칸도 바꾸지 않고 Cancel로 닫았다.
- `orig-idea/todo-toolwindow-0281.png`, `orig-idea/todo-toolwindow-hidden-0281.png`
  - View › Tool Windows › TODO로 연 도구 창과, 닫은 뒤의 화면.
  - 한 번 연 뒤에는 왼쪽 아래 도구 막대 묶음 맨 위(Run 위)에 TODO 단추가 남는다. 처음 화면의 막대에는 없었다.
- 배치
  - 맨 위에 상자 하나(켜짐): Treat indented text on the following lines as part of the same TODO
  - Patterns: 이름 아래 테두리 친 표. 위에 Add, Remove, Edit 도구가 있고, 열은 Icon(37px), Case Sensitive(96px), Pattern이다. 줄 높이는 28px이고 Case Sensitive는 줄 안의 상자다.
  - Filters: 이름 아래 같은 도구가 있는 표. 열은 Name(133px), Patterns다. 처음에는 비어 있어서 표 가운데에 글이 있다.

## 바꾼 것

- TODO 도구 창
  - IntelliJ IDEA 모드에서도 열린다. View › Tool Windows의 TODO와 도구 막대의 More 목록이 이 창을 연다.
  - 한 번 열면 원본처럼 왼쪽 아래 막대 묶음 맨 위에 TODO 단추가 생기고, 프로젝트마다 기억한다. 그 뒤에는 More 목록에서 빠진다.
  - IntelliJ IDEA 모드는 열린 프로젝트만 훑는다. DataGrip 모드는 지금처럼 기본 프로젝트에 붙인 폴더도 훑는다.
  - Ctrl+Tab의 Switcher에도 원본처럼 맨 끝에 TODO(T)가 나온다. 목록에는 원래 있었지만 열 수 있는 창이 없어서 빠져 있었다.
- Editor › TODO 설정 페이지
  - 두 모드 모두 트리에서 TextMate Bundles 다음에 있다. IntelliJ IDEA 모드에는 없던 페이지다.
  - 이전 페이지는 Rocketbrain만의 목록과 글 단추였다. 원본 자리에 상자, 이름 둘, 테두리 친 표 둘을 두는 공통 줄 부품으로 바꿨다.
  - 상자는 `rocketbrain.database.todoMultiline`이다. 이름은 원본과 같게 고쳤다.
  - Patterns 표는 Apply 전의 패턴 목록이다. 아이콘, Case Sensitive 상자, 패턴을 보인다. 상자는 그 줄에서 바로 바뀐다.
  - Filters 표는 Apply 전의 필터 목록이다. 필터 이름과 그 필터가 고른 패턴들을 보인다. 비어 있으면 Rocketbrain의 말로 비었다고 적는다.
  - 처음에는 고른 줄이 없어서 Add만 켜져 있다. 줄을 누르면 Remove와 Edit이 켜진다.
  - 두 번 누르거나 Edit, Enter로 그 줄을 고치는 자식 창이 열린다. Add나 Alt+Insert는 새 줄을 더하고, Remove나 Alt+Delete는 고른 줄을 뺀다. 위아래 화살표로 고른 줄을 옮긴다.
  - 패턴을 빼면 그 패턴을 고른 필터에서도 빠지고, 고른 패턴이 하나도 남지 않은 필터는 지운다.
  - Apply와 실패했을 때 두 설정을 이전 값으로 되돌리는 동작은 그대로다.
- 공통 줄 부품
  - 표가 첫 칸에 아이콘을 그리고, 상자를 원하는 칸 자리에 둘 수 있다. 그 칸의 상자는 원본처럼 16px이다.
  - Rocketbrain이 고치는 표는 줄 고르기, 열기, 상자 바꾸기, 도구 단추와 키를 받는다. 이런 표와 그 위의 이름은 흐리지 않게 그린다.
- 레이아웃 시험에서 한 페이지의 두 번째 표가 머리글과 첫 줄 위치를 따로 이름 붙여 잰다.

## 시험

- `test/desktop-workbench-editor-pages.test.js`
  - 두 모드에서 상자, 열 이름, 표의 줄과 아이콘, 고르기 전과 뒤의 도구 상태, 위 화살표, 줄 안의 Case Sensitive 상자, Apply로 쓰이는 값, 빈 Filters 표의 글
- `test/settings-editor-general-layout.test.js`
  - 두 모드에서 상자, 이름 둘, 표 둘의 테두리, 도구, 머리글, 열 시작점, 첫 줄, Case Sensitive 상자, 빈 표의 글 위치를 원본 기록과 1.5px 안에서 맞춘다.
- `test/desktop-workbench.test.js`의 TODO 설정 시험 둘은 새 도구 단추로 패턴과 필터를 더한다.
- `test/datagrip-todo-vscode.test.js`: IntelliJ IDEA 모드에서 열린 프로젝트만 훑고 DataGrip의 붙인 폴더는 읽지 않는 것, DataGrip 모드로 바꾸면 붙인 폴더도 훑는 것
- 트리 순서 시험, IntelliJ IDEA 아래 도구 막대 순서 시험, Switcher 목록 시험에 TODO를 더했다.
- `test/desktop-workbench.test.js`: IntelliJ IDEA 모드에서 View › Tool Windows의 TODO가 창을 열고, 그 뒤 막대에 단추가 남는 것

## 설치본 결과

CI 실행 49155163324의 설치 파일(SHA-256 bef9bbf13eef192d011066fd62ad1b38737c3e6aacde814cbfef8fa29dc99b1c)을 따로 떨어진 폴더에 설치해 검사했다. 제품 0.282.0, 확장 0.305.141이다. TODO와 FIXME 주석이 든 파일 두 개짜리 시험 폴더를 열었다.

- 설정 창의 위치
  - 레이아웃 시험과 같은 방법으로 재어 원본 기록과 비교했다.
  - IntelliJ IDEA 모드 27/28, DataGrip 모드 27/28이 1.5px 안이다.
  - 맞지 않은 하나는 두 모드 모두 첫 Case Sensitive 상자의 왼쪽 끝이다(102, 원본 100). 상자는 16px이지만 Code OSS의 상자 규칙에서 온 오른쪽 여백 8px 때문에 칸 가운데에서 2px 오른쪽에 놓인다.
- 트리: 두 모드 모두 Editor 아래 TextMate Bundles 바로 다음에 TODO가 있다.
- 표
  - 처음에는 Add만 켜져 있다. Pattern 칸을 누르면 그 줄이 골라지고 Remove와 Edit이 켜진다. 아래와 위 화살표가 고른 줄을 옮긴다.
  - 고른 줄의 Case Sensitive 상자를 켜고 Apply하자 `rocketbrain.database.todoPatterns`의 TODO 패턴에 `caseSensitive: true`가 쓰였다.
  - Add가 Add Pattern 창을 열고 Pattern 칸에 초점이 있다. `\bNOTE\b.*`를 쓰고 Enter를 누르자 셋째 줄로 더해지고 골라졌다.
  - 그 줄을 두 번 누르자 같은 값이 든 Edit Pattern 창이 열렸고, 값을 바꿔 Enter를 누르자 줄이 바뀌었다.
  - 줄을 누르고 Alt+Delete를 누르자 지워지고 다음 줄이 골라졌다.
  - Case Sensitive를 다시 끄고 Apply해 패턴 둘이 모두 `caseSensitive: false`인 처음 값으로 돌아왔다.
- 도구 창(IntelliJ IDEA 모드)
  - Main Menu › View › Tool Windows에 TODO가 있고, 누르면 아래 패널에 열린다. 열린 프로젝트의 항목 3개를 찾았다.
  - TODO 단추가 왼쪽 아래 막대 맨 위(Services 위)에 생기고, 창을 숨겨도 남는다.
  - More 목록에는 TODO가 없다.
  - Ctrl+Tab Switcher의 도구 창 목록 끝에 T TODO가 있다.
- 차이
  - 첫 Case Sensitive 상자가 2px 오른쪽에 있다(위).
  - Add/Edit Pattern 창을 닫거나 Remove로 줄을 지우면 초점이 표를 떠나 페이지 본문으로 간다. 그래서 바로 이어서 Alt+Delete나 화살표를 누르면 아무 일도 없다. 원본은 표에 초점이 남는다.
  - 고르지 않은 줄의 Case Sensitive 상자를 누르면 줄만 골라지고 상자는 바뀌지 않는다. 한 번 더 눌러야 바뀐다. 원본은 한 번에 줄을 고르고 상자를 바꾼다.
  - 세 차이는 다음 판에서 고친다.

## 남은 차이

- TODO 도구 창의 안쪽은 아직 원본 배치가 아니다.
  - 원본: 머리글 줄에 Project, Current File, Scope Based 탭, 왼쪽에 세로 도구 줄, 가운데에 "찾은 개수" 줄로 시작하는 나무, 오른쪽에 미리 보기 칸.
  - Rocketbrain: 위쪽 가로 줄에 글 단추와 고르기 상자가 있는 목록.
  - 다음 판에서 원본 기록을 더 모아 다시 만든다.
- Add/Edit Pattern 자식 창에는 원본의 색 설정 칸(Use color scheme TODO default colors와 그 아래 칸들)이 없다.
