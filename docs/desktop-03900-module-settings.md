# Desktop 0.390.0: 폴더 메뉴의 Open Module Settings

Project 창에서 모듈의 폴더나 그 안의 소스·테스트·리소스 루트를 오른쪽 클릭하면 Mark Directory As 위에 Open Module Settings(F4)와 Load/Unload Modules…가 선다. Open Module Settings와 F4는 Project Structure를 그 모듈의 Sources 탭으로 연다.

## 원본에서 본 것

IntelliJ IDEA 2026.3의 격리 프로젝트 ps-observe(모듈 ps-observe와 web)에서 폴더 메뉴를 열어 읽었다. Open Module Settings를 눌러 열린 Project Structure는 Cancel로 닫았고 설정은 바꾸지 않았다.

- src(소스 루트), test(테스트 루트), resources(리소스 루트)의 메뉴: Compare With… 다음 구분선 뒤에 Open Module Settings(F4), Load/Unload Modules…, Mark Directory As, Diagrams가 이 순서로 있다.
- 모듈의 폴더(프로젝트 루트 ps-observe와 모듈 web의 폴더 web)에도 같은 두 줄이 있다. 이 폴더들의 메뉴에는 Delete… 자리에 Remove Module(Delete), 그 뒤에 Build Module '<이름>'과 Rebuild Module '<이름>'이 있다.
- lib(보통 폴더), out(제외 폴더), .idea에는 두 줄이 없다.
- src에서 Open Module Settings를 누르면 Project Structure가 Modules 쪽에서 ps-observe 모듈을 고른 채 Sources 탭으로 열렸다. web에서 누르면 web 모듈이 골라져 있었다. 가운데 폴더 트리에서는 아무 폴더도 골라져 있지 않았다.
- Project 창에서 src를 고르고 F4를 누르면 같은 창이 ps-observe 모듈로 열렸다. lib를 고르고 F4를 누르면 아무것도 열리지 않았다.

## 바뀐 것

- Project 창의 폴더 줄은 모듈의 폴더일 때 0.388.0의 역할 표시 뒤에 ".content"를 더 가진다.
- 폴더 메뉴의 Compare With… 다음 묶음, Mark Directory As 앞에 Open Module Settings(F4)와 Load/Unload Modules…가 선다. 모듈의 폴더와 소스, 테스트, 리소스, 테스트 리소스 루트에서만 보인다.
- Open Module Settings는 그 폴더를 가진 가장 안쪽 모듈로 Project Structure를 열어 Modules 쪽에서 그 모듈을 고르고 Sources 탭을 보인다.
- Project 창에서 폴더를 고르고 F4를 누르면 같은 일을 한다. 그런 폴더가 아니면 아무 일도 없다.

## 0.389.0 설치본에서 찾아 고친 것

- 시험용 저장소에서 멈춘 체리픽의 충돌을 Conflicts 창의 Accept로 풀고 Commit 창을 열자, Refresh를 누르기 전까지 파일이 Merge Conflicts 밑에 남아 있었다.
- 원인: 다른 도구 창이 같은 자리를 차지하는 동안 Commit 창은 페이지 밖에 있어 바뀐 것을 "다시 읽을 것"으로만 적어 두었다. 같은 자리로 다시 보일 때는 아무것도 하지 않고 돌아가서 다시 읽지 않았다.
- 이제 같은 자리로 다시 보일 때도 적어 둔 것이 있으면 다시 읽는다(desktop/workbench/rocketbrainGitBranches.ts).

## 원본과 다른 점과 내가 정한 것

- Load/Unload Modules…는 원본에서 누르지 않았다. 줄만 꺼진 채 둔다.
- Remove Module, Build Module, Rebuild Module 줄과 소스 루트의 Rebuild '<패키지>' 줄은 이번에 다루지 않는다.
- 생성된 소스 루트는 원본에서 보지 않았지만 소스 루트와 같이 두 줄을 보인다.
- Java 모듈이 없는 프로젝트에서는 폴더에 역할이 없어 두 줄이 없다. 원본에서 모듈이 없는 프로젝트는 보지 않았다.
- Project 창의 파일에서 F4를 누르는 동작은 이번에 다루지 않는다.
- 메뉴에서 맞지 않는 폴더로 명령이 오면(메뉴가 열린 뒤 폴더가 바뀐 경우) "Choose the folder of a module or a root of it." 알림을 보인다. 이 글은 내가 정했다.

## 시험

- test/desktop-module-settings.test.js: 폴더 종류별로 Compare With…부터 Mark Directory As까지의 줄, 줄이 그 폴더를 Java 확장의 명령에 넘기는 것, F4 키.
- test/java-project-structure.test.js: 모듈의 폴더와 소스 루트에서 Project Structure를 그 모듈로 여는 것, F4로 누른 다른 폴더에서는 아무 일도 없는 것, 메뉴에서 온 맞지 않는 폴더의 알림.
- test/desktop-project-structure.test.js: 이름을 받은 모듈의 Sources 탭으로 열리는 Project Structure.
- test/desktop-mark-directory.test.js: 모듈의 폴더에 붙는 content 표시.
- test/desktop-git-commit-shown-again.test.js: 페이지 밖에 있는 동안 바뀐 것을 같은 자리로 다시 보일 때 읽는 Commit 창.

## 설치본 결과

설치본 확인 전.
