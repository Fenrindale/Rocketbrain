# Desktop 0.284.0 TODO scopes

0.283.0 설치본에서 찾은 TODO 도구 창의 차이를 고쳤다. Scope Based 목록을 원본의 범위 목록으로 바꾸고, IntelliJ IDEA 모드에도 설정 창의 Scopes 페이지를 넣었다.

## 원본 기록

- `orig-idea/todo-scope-combo-0283.json`, `orig-dg/todo-scope-combo-0283.json`: Scope Based 고르기 상자의 항목. 두 원본 모두 All Places가 처음 값이다.
  - IntelliJ IDEA: All Places, Project Files, Project and Libraries, Project Production Files, Project Test Files, Scratches and Consoles, Recently Viewed Files, Recently Changed Files, 프로젝트 루트마다 Module '이름', Current File, Class Hierarchy, Only changes uncommitted to VCS in all files, 열린 파일이 있으면 Only changes uncommitted to VCS in file …\(프로젝트 안 경로).
  - DataGrip: All Places, Project Files, Attached Directories, Scratches and Consoles, Recently Viewed Files, Recently Changed Files, Current File, uncommitted 두 줄(파일 줄은 프로젝트 밖 파일이라 전체 경로), Context Data Sources, Connected Data Sources, Cached Database Sources, All Data Sources, 데이터 소스 이름들.
- `orig-idea/todo-scope-dots-0283.png`: IntelliJ IDEA의 ... 단추(34×34, 고르기 상자에 바로 붙음)는 따로 된 Scopes 창을 연다. Escape로 닫았다.
- `orig-idea/settings-scopes-0283.png`, `orig-idea/settings-scopes-0284.png`: IntelliJ IDEA의 설정 창 Appearance & Behavior › Scopes는 DataGrip과 같은 페이지다(Add Scope, Delete, Copy Configuration, Save As, 빈 목록, 오른쪽 안내 글). 목록 칸은 128px로 DataGrip(134px)보다 좁다.
- `orig-idea/settings-scopes-add-popup-only-0284.png`: IntelliJ IDEA의 Add Scope는 Local과 Shared를 연다. DataGrip은 Local만 있다.
- `orig-idea/settings-scopes-add-new-0284.png`: Local을 누르면 Add New Scope 창(Name: Unnamed, OK, Cancel)이 열린다. DataGrip과 같다. Cancel로 닫았고 범위는 생기지 않았다. 설정 창은 Escape로 닫았다.
- 머리글 글 자리(IntelliJ IDEA): 제목 TODO가 94에서 끝나고 첫 탭 상자가 115에서 시작한다.

## 바꾼 것

- TODO 도구 창(0.283.0 설치본의 차이)
  - 웹 보기 본문의 여백을 없앴다. Code OSS가 웹 보기 본문에 좌우 20px 여백을 주어 안쪽 전체가 20px 오른쪽에 있었다.
  - Scope 줄: 이름 상자를 36px로 두고 6px 뒤에서 고르기 상자를 시작한다. 글꼴이 달라도 상자 자리가 같다. ... 단추는 34×34로 상자에 바로 붙는다.
  - 머리글 탭: 첫 상자가 제목 글 끝에서 21px 뒤에 온다. 13px 앞에서 시작했었다.
- Scope Based 목록
  - 모드마다 원본 순서의 항목을 두고 All Places를 처음 값으로 한다. 저장된 이름 있는 범위는 그 뒤에 온다.
  - Rocketbrain이 훑을 수 있는 범위
    - All Places: 프로젝트 루트와 스크래치 파일, 데이터베이스 콘솔
    - Project Files: 프로젝트 루트(DataGrip은 붙인 폴더 포함)
    - Attached Directories(DataGrip): 붙인 폴더만
    - Scratches and Consoles: 스크래치 파일과 데이터베이스 콘솔만
    - Module '이름'(IntelliJ IDEA): 그 루트만
    - Current File: 열린 파일만. 다른 편집기로 옮기면 다시 훑는다.
  - 나머지(Project and Libraries, Project Production Files, Project Test Files, Recently Viewed Files, Recently Changed Files, Class Hierarchy, uncommitted 두 줄, DataGrip의 데이터 소스 범위와 데이터 소스 이름들)는 자리를 지키고 꺼져 있다.
  - 0.283.0에서 고른 루트가 저장되어 있으면 All Places로 돌아간다.
- 설정 창
  - Scopes 페이지가 IntelliJ IDEA 모드에도 있다(트리에서 System Settings 묶음 다음, 원본 순서대로). 목록 칸은 129px(목록 128px과 나눔선)이다. 범위는 두 모드에서 같은 프로젝트 저장소에 저장된다.
  - IntelliJ IDEA 모드의 Add Scope는 Local 아래에 Shared를 둔다. Rocketbrain은 공유 범위가 없어 Shared는 꺼져 있다.
  - TODO 페이지 표: 설정 창이 페이지를 비우고 다시 그려도 초점이 표에 남는다. Add/Edit Pattern 창을 닫거나 줄을 지운 뒤 다음 키가 표에 듣는다.
  - TODO 페이지: 바꾼 내용이 저장된 설정과 같아지면 Apply가 꺼진다. 같은 패턴을 더했다 지워도 켜져 있었다.

## 시험

- `test/desktop-todo-window-layout.test.js`: 시험 페이지에 Code OSS의 기본 웹 보기 여백(`body { padding: 0 20px; }`)을 먼저 넣고, 안쪽이 원본 자리에 있는 것을 잰다. Scope 줄의 고르기 상자 왼쪽 89, ... 단추 389와 34px 폭도 잰다.
- `test/desktop-todo-header.test.js`: 첫 탭 상자가 제목 글 끝에서 21px 뒤에 있다.
- `test/desktop-todo-settings-table.test.js`: 다시 그리기를 설정 창처럼 페이지를 비운 뒤 그리게 바꿨다. 고치기 전 코드에서는 실패한다.
- `test/desktop-workbench.test.js`
  - 같은 패턴을 더했다 지우면 Apply가 꺼지고 OK가 아무것도 쓰지 않는다(고치기 전 코드에서는 실패).
  - IntelliJ IDEA 모드에서 Scopes 페이지가 열리고, Add Scope가 Local과 꺼진 Shared를 보이고, Local로 더한 범위가 Apply로 저장된다.
- `test/datagrip-todo-vscode.test.js`
  - DataGrip 목록의 순서와 꺼진 항목, 열린 파일 줄, 데이터 소스 이름, 꺼진 항목은 고를 수 없는 것, Attached Directories가 붙인 폴더만 훑는 것
  - IntelliJ IDEA 목록의 순서와 꺼진 항목, All Places가 스크래치를 더하는 것, Scratches and Consoles, Module, Current File과 편집기를 옮기면 다시 훑는 것(고치기 전 코드에서는 실패)
- `test/datagrip-scopes.test.js`: IntelliJ IDEA 모드에서도 범위를 저장하고, 다른 모드에서는 저장하지 않는다.
- `test/desktop-settings-catalog.test.js`: IntelliJ IDEA 트리 순서에 Scopes가 Updates 다음에 온다.

## 설치본 결과

CI 실행 49169363743의 설치 파일(SHA-256 f296cf74a60e9036c325d636d76f90a7a1e6e8ac63e5c7952fa16184c0732d11)을 따로 떨어진 폴더에 설치해 검사했다. 제품 0.284.0, 확장 0.305.143이다. TODO와 FIXME 주석이 든 파일 두 개짜리 시험 폴더를 열었다.

- TODO 도구 창
  - 웹 보기 본문 여백이 0이다. 도구 단추가 왼쪽 7, 위 5부터 26px 간격이고 첫 줄 글이 74에서 시작해 원본 기록과 같다.
  - Scope 줄: 고르기 상자가 89에서 300×34, ... 단추가 389에서 34×34로 상자에 붙어 있다.
  - 머리글: 제목 글이 47.9에서 끝나고 첫 탭 상자가 68.9에서 시작한다. 원본과 같은 21px이다.
- DataGrip 모드 Scope Based
  - 목록이 원본 순서이고 All Places가 처음 값이다. 데이터 소스가 없는 프로필이라 이름 줄은 없다.
  - 고르기 상자를 열고 아래 화살표로 옮기면 꺼진 항목을 건너뛴다(Project Files에서 세 번에 Current File).
  - Current File은 열린 편집기를 따라간다. notes.sql에서 Notes.java로 옮기자 다시 훑었고, uncommitted 파일 줄도 …\src\demo\Notes.java로 바뀌었다.
  - SQL 스크래치 파일에 TODO를 적어 저장하자 All Places는 4개 항목(3개 파일, 스크래치 포함), Scratches and Consoles는 스크래치 하나를 찾았다. Project 탭은 그대로 3개다.
- IntelliJ IDEA 모드
  - Scope Based 목록이 원본 순서이고 Module 'todo-0282'가 있다. Module은 프로젝트 파일 3개 항목만 찾는다.
  - ... 단추가 설정 창의 Appearance & Behavior › Scopes를 연다. 목록 칸은 130px이다(원본 목록과 나눔선 129px).
  - Add Scope는 Local(초점)과 꺼진 Shared를 연다. Local로 Add New Scope 창(Name: Unnamed)이 열리고, Sources로 이름을 바꿔 OK, Apply하자 저장되어 Apply가 꺼졌다.
  - TODO 목록 끝에 Sources가 생겼고, 고르면 패턴(file:*.sql)에 맞는 notes.sql만 찾는다.
- 설정 창 Editor › TODO
  - Add Pattern 창에서 패턴을 넣고 Enter로 닫자 초점이 Patterns 표에 있다.
  - Alt+Delete와 Remove 단추로 그 줄을 지운 뒤에도 초점이 표에 남고, 위 화살표가 표에 듣는다.
  - 더했다 지워 처음과 같아지자 Apply가 꺼졌다.
- DataGrip 모드로 돌아오자 IntelliJ IDEA 모드에서 저장한 Sources가 목록과 Scopes 페이지에 있다. Add Scope는 Local만 연다. 목록 칸은 136px이다(원본 135px).
- 차이
  - 모드를 바꿔도 TODO 창이 다시 그려지지 않는다. Database 모드로 돌아온 뒤에도 탭을 옮길 때까지 IntelliJ IDEA의 목록(Module 'todo-0282' 골라짐)이 남아 있었다.
  - 꺼진 Shared가 Local과 같은 색으로 그려진다.
  - 열린 파일이 스크래치이면 uncommitted 파일 줄이 없다. 스크래치는 사용자 데이터 주소로 열려 파일 주소로 보지 않기 때문이다.
  - 다음 판에서 고친다.

## 남은 차이

- IntelliJ IDEA의 Scope Based ... 단추는 원본처럼 따로 된 Scopes 창이 아니라 설정 창의 Scopes 페이지를 연다.
- Project 도구 창의 Edit Scopes…는 아직 Rocketbrain의 따로 된 범위 편집기를 연다. 이 범위들은 Scopes 페이지의 범위와 다르다.
- IntelliJ IDEA 모드에는 File Colors와 Notifications 페이지가 아직 없다. 두 페이지는 DataGrip 모드에만 있는 동작에 기대고 있다.
- 머리글 Options(⋮) 메뉴, 오른쪽 클릭 메뉴의 Local History ▸, 아래 패널 머리글 높이(32px, 원본 41px)는 0.283.0과 같다.
