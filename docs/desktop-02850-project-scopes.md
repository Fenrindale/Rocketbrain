# Desktop 0.285.0 Project scopes

Project 도구 창의 Edit Scopes…가 원본처럼 설정 창의 Scopes 페이지를 연다. Project 보기 목록에 원본의 보기(Production, Tests, Markdown, Scratches and Consoles)를 넣고, Scopes 페이지에서 만든 범위가 그 뒤에 보기로 붙는다. 0.284.0 설치본에서 찾은 TODO의 차이 셋도 고쳤다.

## 원본 기록

- `orig-idea/project-edit-scopes-0284.png`: Project 머리글 Options(⋮) 메뉴는 Behavior ▸, Appearance ▸, Sort By ▸, Edit Scopes…, 나눔선, Speed Search, 나눔선, Group Tabs, View Mode ▸, Move to ▸, Resize ▸, 나눔선, Remove from Sidebar, 나눔선, Help 순서다. Edit Scopes…는 설정 창을 Appearance & Behavior › Scopes에 열고, 트리는 Appearance & Behavior 묶음이 펼쳐진 채다. Escape로 닫았다.
- `orig-idea/project-view-list-0284.png`: 보기 목록은 Project, Packages, Project Files, Production, Tests, Markdown, Open Files, Scratches and Consoles 순서다.
- `orig-idea/project-view-production-0284.png`: Production은 프로젝트 루트 아래 src › main › java › demo까지 폴더를 두고 그 안의 파일만 보인다. .idea, pom.xml, External Libraries, Scratches and Consoles 줄은 없다. 머리글 이름이 Production으로 바뀐다.
- `orig-idea/project-view-tests-0284.png`, `orig-idea/project-view-markdown-0284.png`: 맞는 파일이 없는 보기는 빈 트리에 짧은 안내와 Show all project files 링크를 둔다.
- `orig-idea/project-view-show-all-0284.png`: Tests 보기에서 Show all project files를 누르자 Project 보기로 돌아왔다.
- `orig-idea/project-view-openfiles-0284.png`: Open Files는 열린 파일까지 가는 폴더를 그대로 둔다(루트 › src, pom.xml).
- `orig-idea/project-view-scratches-0284.png`: Scratches and Consoles는 Project 보기의 Scratches and Consoles 줄 아래에 있던 폴더를 맨 위에 바로 보인다.
- 기록을 마친 뒤 원본의 보기를 Project로 되돌렸다.

## 바꾼 것

- Project 도구 창
  - Options(⋮) › Edit Scopes…가 설정 창의 Appearance & Behavior › Scopes를 연다. Rocketbrain만의 따로 된 범위 편집기는 없앴다.
  - 보기 목록이 원본 순서다. 이름 있는 범위는 Scratches and Consoles 다음에 온다.
  - Production과 Tests: 가져온 프로젝트의 main/test 소스 루트 안 파일만 보인다. 가져온 프로젝트가 없으면 src/main과 src/test 아래의 보통 소스 폴더를 쓴다.
  - Markdown: .md 파일과 그 파일까지 가는 폴더만 보인다.
  - Open Files: 열린 파일까지 가는 폴더를 남긴다. 0.284.0까지는 루트 아래에 상대 경로로 늘어놓았다.
  - Scratches and Consoles: 스크래치 폴더와 데이터베이스 콘솔 폴더를 맨 위에 보인다. 이 보기에서도 열기, 미리 보기, New, 콘솔 이름 바꾸기와 지우기가 듣는다.
  - 이름 있는 범위 보기: 설정 창 Scopes의 범위 패턴에 맞는 파일과 그 파일을 담은 폴더만 보인다. 맞는 파일이 없는 폴더는 숨긴다(폴더 하나에서 2,000개 항목까지 읽어 보고, 그보다 크면 보인다).
  - 보기에 맞는 파일이 없으면 빈 트리에 Rocketbrain의 안내와 Show all project files 링크를 보인다. 링크는 Project 보기로 돌아간다.
  - 설정 창에서 범위를 더하거나 이름을 바꾸거나 지우면 보기 목록이 바로 바뀐다. 보고 있던 범위를 지우면 Project Files로 돌아간다.
  - 0.284.0까지 Project 보기에만 저장된 범위는 처음 열 때 한 번 Scopes 페이지의 범위로 옮긴다. 포함 경로마다 하나의 OR 가지를 만들고 제외 경로를 붙인다. 이름이 겹치거나 패턴으로 바꿀 수 없는 범위는 Project 상태에 그대로 남긴다.
- TODO 도구 창(0.284.0 설치본의 차이)
  - 모드를 바꾸면 보이는 TODO 창이 다시 그려져 그 모드의 Scope Based 목록이 된다.
  - 열린 파일이 스크래치여도 uncommitted 파일 줄이 있다.
  - 설정 창 Scopes의 Add Scope에서 꺼진 Shared가 흐린 색이고 마우스를 올려도 밝아지지 않는다.

## 시험

- `test/project-window.test.js`
  - 설정 창 Scopes에서 저장한 범위가 보기 목록 끝에 붙고, 트리를 거르고, 다시 열어도 남고, 지우면 Project Files로 돌아간다. 옛 저장 명령은 없다.
  - Project 보기에만 저장된 옛 범위가 Scopes 페이지로 한 번 옮겨지고, 보고 있던 범위 보기가 그대로 골라져 있다.
  - Production, Tests, Markdown이 폴더를 남기며 맞는 파일만 보이고, 빈 Tests 보기가 빈 보기 표시를 켜고, package.json의 링크 명령이 Project로 돌아간다.
  - Production과 Tests가 가져온 소스 루트를 따른다.
  - Scratches and Consoles가 스크래치와 콘솔 폴더를 맨 위에 보이고 그 보기에서 스크래치를 연다. 다른 보기로 옮기면 열지 않는다.
  - Open Files가 열린 파일까지 가는 폴더를 남긴다. 보기 순환이 Project Files 다음에 Production으로 간다.
- `test/desktop-workbench.test.js`
  - Edit Scopes…가 설정 창을 Appearance & Behavior › Scopes에 열고, 따로 된 편집기는 없다. 이름 있는 범위가 보기 목록 끝에 붙고 고르면 그 보기로 바뀐다.
  - 보기 목록과 Group Tabs 탭이 원본의 여덟 보기를 원본 순서로 보인다.
- `test/datagrip-scopes.test.js`: 이름 있는 범위가 어느 폴더에 맞는 파일을 담을 수 있는지 가린다.
- `test/datagrip-todo-vscode.test.js`: 스크래치가 열려 있을 때 uncommitted 파일 줄, 모드를 바꾸면 목록이 다시 그려지는 것.

## 설치본 결과

CI 실행 49177304113의 설치 파일(SHA-256 3c4c39b88a99763ef167895a772f58414df77528d90c1783d6d430287c022e69)을 따로 떨어진 폴더에 설치해 검사했다. 제품 0.285.0, 확장 0.305.144이다. 빌드 파일 없이 src/main/java, src/main/resources, src/test/java에 파일을 두고 Markdown 파일 두 개, 빈 폴더 하나, SQL 파일 하나를 둔 시험 폴더를 IntelliJ IDEA 모드로 열었다.

- 보기 목록: 머리글을 누르자 Project, Packages, Project Files, Production, Tests, Markdown, Open Files, Scratches and Consoles 순서로 열렸다.
- Production: src › main › java › demo › App.java, Helper.java와 src › main › resources › app.properties만 보인다. docs, notes.sql, README.md, Scratches and Consoles 줄은 없다. 머리글 이름이 Production이다.
- Tests: src › test › java › demo › AppTest.java만 보인다.
- Markdown: docs › guide.md와 README.md만 보인다. 빈 docs/empty 폴더는 숨는다.
- Open Files: 열린 파일이 없을 때 빈 보기 안내와 Show all project files가 보이고, 누르자 Project 보기로 돌아갔다. App.java를 연 뒤에는 src › main › java › demo › App.java로 폴더가 남는다.
- Scratches and Consoles: Scratch Files와 Database Consoles가 맨 위에 있다. Scratch Files를 펼쳐 스크래치를 고르고 Enter로 열었다.
- Options(⋮) 메뉴가 원본 순서이고, Edit Scopes…가 설정 창을 Appearance & Behavior › Scopes에 열었다(묶음 펼쳐짐). 따로 된 범위 편집기는 없다.
- 설정 창 Scopes
  - Add Scope의 Shared가 흐린 색이다(글자 rgb(85, 85, 85), Local은 rgb(191, 191, 191)).
  - Local로 Java Sources를 더하고 패턴을 file:src/main//*로 바꿔 Apply하자, Project 보기 목록 끝에 Java Sources가 생겼다. 고르면 src › main 아래 파일만 보이고 src/test는 없다.
  - Java Sources를 보고 있을 때 설정 창에서 지우고 Apply하자 보기가 Project Files로 돌아가고 목록에서 빠졌다.
- TODO
  - IntelliJ IDEA 모드에서 Scope Based를 열어 둔 채 Database 모드로 바꾸자, 탭을 옮기지 않아도 DataGrip 목록(Attached Directories 있음, Module 없음)으로 바뀌었다.
  - 스크래치를 열자 Scope Based 목록 끝에 스크래치의 전체 경로가 든 uncommitted 파일 줄이 있다.
- Group Tabs를 끄자 머리글에 여덟 보기가 탭으로 나왔다. 다시 켜서 되돌렸다.
- 이 프로필에는 옛 Project 범위가 없어 한 번 옮기기는 설치본에서 보지 못했다. 원본 시험으로만 확인했다.
- 차이
  - 빈 보기 안내가 보기 왼쪽 위에 있고 Show all project files가 보기 폭의 단추로 그려진다. 원본은 안내와 글자 링크를 보기 가운데에 둔다.
  - Group Tabs를 끄면 여덟 탭이 머리글 폭을 넘어 머리글 단추 뒤로 들어가고, 골라진 Scratches and Consoles 탭이 가려진다. 원본이 넘치는 탭을 어떻게 보이는지는 아직 기록하지 않았다.
  - 스크래치의 uncommitted 줄 경로가 소문자 드라이브(d:\)로 시작한다.
  - 다음 판에서 고친다.

## 남은 차이

- Production과 Tests는 Java 모듈의 소스 루트만 본다. 원본은 리소스 루트와 생성된 소스 루트도 모듈 설정대로 나눈다.
- 빈 보기의 안내 글은 Rocketbrain의 글이다.
- Scratches and Consoles 보기는 비어 있는 스크래치 종류도 보인다. 원본 기록에서는 내용이 있는 폴더 하나만 보였다.
- IntelliJ IDEA의 TODO Scope Based ... 단추는 원본처럼 따로 된 Scopes 창이 아니라 설정 창의 Scopes 페이지를 연다.
- IntelliJ IDEA 모드에는 File Colors와 Notifications 페이지가 아직 없다.
- TODO 머리글 Options(⋮) 메뉴, 오른쪽 클릭 메뉴의 Local History ▸, 아래 패널 머리글 높이(32px, 원본 41px)는 0.284.0과 같다.
