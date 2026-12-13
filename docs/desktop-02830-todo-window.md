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

## 설치본 결과

CI 실행 49162403406의 설치 파일(SHA-256 a7929cde446435cde64107291b126ac360b2fc79fed5f2114ff40e44ca19eb11)을 따로 떨어진 폴더에 설치해 검사했다. 제품 0.283.0, 확장 0.305.142이다. TODO와 FIXME 주석이 든 파일 두 개짜리 시험 폴더를 열고, 아래 패널을 원본 높이(본문 277px 안팎)로 늘려 보았다.

- 설정 창 Editor › TODO
  - 레이아웃 시험과 같은 방법으로 재어 IntelliJ IDEA 모드 28/28, DataGrip 모드 28/28이 1.5px 안이다. 0.282.0에서 2px 어긋났던 첫 Case Sensitive 상자도 맞는다.
  - 고르지 않은 줄의 상자를 한 번 누르자 그 줄이 골라지고 상자가 켜졌다. 초점은 표에 있다.
- 도구 창(IntelliJ IDEA 모드, DataGrip 모드도 같은 배치)
  - 머리글에 TODO 다음 Project, Current File, Scope Based 탭이 있고, 누르면 탭과 안쪽이 바뀐다.
  - 나무: 첫 줄 "Found 3 TODO items in 2 files"가 골라져 있고, src › demo › Notes.java(2 items) 아래 두 항목, notes.sql(1 item) 아래 한 항목이 있다.
  - 항목을 누르면 미리 보기 칸에 그 파일이 줄 번호와 함께 나오고 그 줄과 TODO 부분이 표시된다. 편집기는 열리지 않는다.
  - Next TODO가 다음 항목을 고르고, 편집기에 그 파일을 그 줄에서 열며, 초점은 TODO에 남는다. 그 뒤 Previous TODO가 켜진다.
  - 키: 왼쪽은 파일 줄을 접고, 오른쪽은 펼치고, 아래는 다음 줄로 가고, Enter는 편집기를 열고 초점을 옮긴다.
  - Filter TODO Items는 단추 바로 아래에 Show All과 Edit Filters를 연다. View Options와 오른쪽 클릭 메뉴는 원본 항목대로다.
  - Ctrl+Alt+C는 폴더를 src/demo 한 줄로, Ctrl+Alt+M은 프로젝트 루트 줄을 더하고, 다시 누르면 돌아온다.
  - Current File은 열린 파일이 없으면 비어 있고 View Options 단추가 없다.
  - DataGrip 모드의 Scope Based ... 단추는 설정 창의 Scopes 페이지를 연다.
- 차이
  - 도구 창 안쪽 전체가 원본보다 20px 오른쪽에 있다. Code OSS가 웹 보기 본문에 좌우 20px 여백을 주기 때문이다. 이 여백을 빼면 도구 단추(왼쪽 7, 위 5부터 26px 간격), 첫 줄과 글 시작(74), 줄 높이(24, 항목 17), Scope 줄의 이름, 고르기 상자 크기와 첫 줄 위치(42)가 원본 기록과 맞는다.
  - Scope 줄의 고르기 상자는 원본보다 2px, ... 단추는 5px 오른쪽이다. 원본은 단추가 상자에 바로 붙어 있다.
  - 머리글 탭이 원본보다 13px 왼쪽에서 시작한다(첫 상자 102, 원본 115). 원본은 제목 글 끝에서 21px 뒤에 첫 상자가 있다. 고른 탭의 색은 다르다(허용).
  - Scope Based 목록에는 프로젝트 루트(와 저장된 범위)만 있다. 원본은 All Places를 처음 값으로 Project Files, Scratches and Consoles, Recently Viewed Files, Recently Changed Files, Current File 등을 둔다(`orig-idea/todo-scope-combo-0283.json`, `orig-dg/todo-scope-combo-0283.json`).
  - IntelliJ IDEA 모드의 ... 단추는 Scopes 페이지가 없어 설정 창을 마지막 페이지로 연다. 원본은 Scopes 창을 연다(`orig-idea/todo-scope-dots-0283.png`).
  - 설정 창의 TODO 표는 Add/Edit Pattern 창을 닫거나 줄을 지운 뒤에도 초점을 잃는다. 설정 창이 페이지를 다시 그리기 전에 페이지 전체를 비우기 때문이다. 0.283.0의 시험은 페이지만 다시 그려 이 경로를 보지 못했다.
  - 같은 패턴을 더했다 지워 처음과 같아져도 Apply가 켜져 있다.
  - 아래 패널 머리글 높이가 32px이다(원본 41px). TODO만이 아니라 아래 도구 창 모두의 차이다.
  - 다음 판에서 고친다.

## 남은 차이

- 머리글 Options(⋮) 메뉴는 Rocketbrain의 공통 도구 창 메뉴다. 원본의 View Options ▸, Speed Search, Group Tabs, View Mode ▸ 등은 없다.
- 오른쪽 클릭 메뉴에 Local History ▸가 없다.
- Project 탭에 항목이 있을 때의 원본 나무 모양은 위의 이유로 비교하지 못했다.
- 미리 보기는 편집기가 아니라 읽기 전용 글이다. 구문 색이 없다.
