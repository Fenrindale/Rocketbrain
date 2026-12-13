# Desktop 0.283.0 TODO tool window

TODO 도구 창의 안쪽을 원본 배치대로 다시 만들었다. 두 모드에서 같다. 0.282.0 설치본에서 찾은 설정 페이지 표의 차이 셋도 고쳤다.

## 원본 기록

- `orig-idea/todo-toolwindow-0281.png`, `orig-idea/todo-toolwindow-now-0282.png`, `orig-dg/todo-toolwindow-0282.png`
  - 머리글 줄: 제목 TODO 뒤에 Project, Current File, Scope Based 탭. 오른쪽 끝에 Options(⋮)와 Hide.
  - 왼쪽 세로 도구 줄(x 56, 24×26): Previous TODO, Next TODO, Filter TODO Items, Navigate with Single Click, Expand All, Collapse All, 눈 모양 단추, Preview Source(켜짐).
  - 가운데 나무: 첫 줄 "Found 0 TODO items in 0 files"가 골라져 있다.
  - 오른쪽 미리 보기 칸(x 719부터): 고른 줄이 항목이 아니면 칸 가운데, 위에서 1/3쯤에 안내 글이 있다.
- `orig-idea/todo-current-file-0282.png`, `orig-idea/todo-item-preview-0282.png`
  - 원본의 시험 프로젝트에 TODO와 FIXME 주석이 든 파일을 하나 더해 기록했다.
  - Current File: 파일 줄(접기 화살표, 아이콘, 이름, 회색 "2 items") 아래에 항목 줄. 항목 줄은 회색 줄 번호와 앞 공백을 뺀 원본 줄이고, TODO 부분이 강조된다. 처음에는 고른 줄이 없다. 이 탭에는 눈 모양 단추가 없다.
  - 항목을 고르면 미리 보기 칸이 그 파일을 줄 번호와 함께 보이고 그 줄의 TODO를 강조한다. Next TODO가 켜진다.
- `orig-idea/todo-scope-based-0282.png`: Scope Based는 나무 위에 Scope: 이름, 300×34 고르기 상자(All Places), ... 단추가 있다.
- `orig-idea/todo-filter-popup-0282.png`: Filter TODO Items는 단추 바로 아래에 Show All(골라짐)과 Edit Filters를 연다.
- `orig-idea/todo-options-menu-0282.png`, `orig-idea/todo-view-options-0282.png`
  - Options(⋮) › View Options: Navigate with Single Click, Group By 아래 Modules(Ctrl+Alt+M), Packages(Ctrl+Alt+P, 켜짐), 들여 쓴 Flatten View(Ctrl+Alt+C).
- `orig-idea/todo-item-context-0282.png`: 항목 줄의 오른쪽 클릭 메뉴는 Jump to Source(F4), Expand All(Ctrl+NumPad +), Collapse All(Ctrl+NumPad -), Local History ▸이다.
- 기록하지 못한 것
  - 눈 모양 단추는 관찰 도구가 누를 수 없었다(단추 자체에 마우스 처리가 없다). 같은 이름의 View Options 메뉴 내용을 따랐다.
  - 두 원본 모두 숨은 화면에서는 Project 탭이 디스크에 더한 파일을 세지 않아서(Current File은 셌다), Project 탭에 항목이 있는 모습과 Group By에 따른 나무 모양은 보지 못했다.
- 모든 메뉴는 Escape로 닫았고 어떤 항목도 누르지 않았다.

## 바꾼 것

- 머리글
  - Project, Current File, Scope Based 탭을 도구 창 머리글의 제목 뒤에 둔다. 상자 사이는 8px, 이름은 상자 안 9px에서 시작한다.
  - 고른 탭은 확장이 `rocketbrain.todo.tab` 상황 키로 알리고, 탭을 누르면 `rocketbrain.todo.tab` 명령으로 바꾼다.
- 왼쪽 도구 줄
  - 원본 순서와 자리(왼쪽 7px, 위 5px, 26px 간격)의 아이콘 단추 여덟 개. 아이콘은 Rocketbrain이 그린 것이다.
  - Previous TODO와 Next TODO는 고른 줄 앞뒤에 항목이 없으면 꺼진다. 누르면 그 항목을 고르고, 접혀 있으면 펼치고, 편집기에서 초점을 옮기지 않고 보인다.
  - Filter TODO Items는 단추 아래에 Show All, 저장된 필터들, Edit Filters(설정 창의 Editor › TODO)를 연다.
  - Navigate with Single Click을 켜면 항목을 누르기만 해도 편집기에 보인다.
  - View Options는 Project와 Scope Based에만 있고 Navigate with Single Click과 Group By(Modules, Packages, Flatten View)를 연다.
  - Preview Source는 처음에 켜져 있다. 끄면 나무가 창 전체를 쓴다.
  - 단추 상태와 Group By는 프로젝트마다 기억한다.
- 나무
  - Project와 Scope Based: 첫 줄이 항목과 파일 수를 세고 처음에 골라져 있다. 그 아래에 파일과 항목이 있다.
  - Group By
    - Packages(처음에 켜짐): 파일을 루트에서 그 파일까지의 폴더 아래에 둔다.
    - Flatten View: 그 폴더들을 경로 한 줄씩으로 보인다.
    - Modules: 프로젝트 루트(작업 폴더와 DataGrip의 붙인 폴더)를 파일 위에 둔다.
  - Current File: 열린 파일 줄 하나로 시작하고, 항목이 없어도 그 파일을 보인다. 처음에는 고른 줄이 없다.
  - 파일 줄: 접기 화살표, 아이콘, 이름, 회색 항목 수. 항목 줄은 17px 높이에 회색 줄 번호와 앞 공백을 뺀 원본 줄이고 TODO 부분을 강조한다.
  - 키: 위아래 화살표, Home, End, 왼쪽(접기, 부모로), 오른쪽(펼치기, 첫 자식으로), Enter와 F4(편집기로), Ctrl+NumPad +와 -(모두 펼치기와 접기), Ctrl+Alt+위와 아래(이전과 다음 TODO), Ctrl+Alt+M·P·C(Group By).
  - 두 번 누르면 항목이나 파일이 편집기에 열린다.
  - 오른쪽 클릭: Jump to Source(F4), Expand All, Collapse All.
  - 스캔이 한도에서 멈췄거나 저장된 패턴이 잘못되었으면 첫 줄 뒤에 회색으로 적는다. 원본에는 상태 줄이 없다.
  - 편집기로 갈 항목이 바뀌었거나 파일을 열 수 없으면 알림으로 알린다.
- 미리 보기
  - 고른 항목의 파일을 그 줄 앞뒤 200줄까지 줄 번호와 함께 보이고, 그 줄을 강조하고 TODO 부분을 표시하며 그 줄로 스크롤한다.
  - 열린 편집기의 저장하지 않은 내용이 있으면 그것을 쓴다.
  - 항목이 아닌 줄을 고르면 Rocketbrain의 말로 된 안내 글을 원본 자리에 보인다.
- Scope Based: 나무 위에 Scope: 이름, 300×34 고르기 상자, ... 단추(설정 창의 Scopes 페이지)를 둔다.
- 설정 창 Editor › TODO의 표(0.282.0 설치본에서 찾은 차이)
  - Case Sensitive 상자는 칸 여백 없이 96px 칸 전체의 가운데에 놓인다. 표 칸의 왼쪽 여백 8px과 상자의 오른쪽 여백 8px 때문에 2px 오른쪽에 있었다.
  - 고르지 않은 줄의 상자를 한 번 누르면 그 줄이 골라지고 상자도 바뀐다. 전에는 줄을 고르며 표를 다시 그려, 페이지에서 빠진 상자가 바뀜을 알리지 못했다.
  - 표를 다시 그려도(Remove, Alt+Delete) 초점이 표에 남는다. 표의 도구 단추는 눌러도 초점을 가져가지 않는다. Add/Edit Pattern과 Filter 창을 닫으면 초점이 그 표로 돌아간다.

## 시험

- `test/desktop-todo-window-layout.test.js`: 도구 단추, 첫 줄, 고른 줄 배경, 미리 보기 칸 경계, 빈 미리 보기 글, Current File의 파일 줄과 항목 줄, 미리 보기의 줄 번호와 코드 시작점, Scope 줄 자리를 IntelliJ IDEA 기록과 1.5px 안에서 맞춘다.
- `test/desktop-todo-settings-table.test.js`: 실제 페이지에서 상자가 칸 가운데에 있는 것(체크박스에 오른쪽 여백을 주어도), 다른 줄의 상자를 한 번 눌러 고르고 바꾸는 것, Alt+Delete와 Remove 단추 뒤와 창을 닫은 뒤에도 초점이 표에 남아 다음 키가 듣는 것
- `test/settings-editor-general-layout.test.js`: 첫 상자가 99(설치본은 이 시험보다 1px 크게 나왔다. 0.282.0에서 시험 101, 설치본 102)
- `test/desktop-todo-header.test.js`: 탭 셋의 순서와 처음 고른 탭, 상자 간격과 이름 자리, 누르면 명령이 도는 것, 다른 도구 창에서는 탭이 없는 것
- `test/datagrip-todo-vscode.test.js`
  - 폴더 묶음과 항목 수, 항목 줄의 강조 위치, 처음 고른 줄, 접기와 모두 펼치기·접기, Modules와 Packages 끄기, 기억하는 단추 상태
  - 항목 미리 보기, 끝 항목에서 꺼지는 Next TODO, 폴더 줄의 빈 미리 보기, 머리글 명령으로 바꾸는 Current File과 상황 키, ... 단추
  - 이전 시험들은 나무 줄로 바꿨다.

## 남은 차이

- 머리글 Options(⋮) 메뉴는 Rocketbrain의 공통 도구 창 메뉴다. 원본의 View Options ▸, Speed Search, Group Tabs, View Mode ▸ 등은 없다.
- 오른쪽 클릭 메뉴에 Local History ▸가 없다.
- Project 탭에 항목이 있을 때의 원본 나무 모양은 위의 이유로 비교하지 못했다.
- 미리 보기는 편집기가 아니라 읽기 전용 글이다. 구문 색이 없다.
