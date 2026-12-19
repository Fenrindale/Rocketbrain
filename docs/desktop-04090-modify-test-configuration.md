# Desktop 0.409.0: Modify Run Configuration… on a test class in the Project view

IntelliJ 모드 Project 창에서 테스트 클래스 파일 메뉴의 More Run/Debug ▸ Modify Run Configuration…이 동작한다. 그 클래스의 실행 구성이 없으면 "Create Run Configuration: '<클래스>'" 창이 JUnit 양식만으로 열리고, OK를 눌러야 구성이 생긴다.

## 원본에서 본 것

2026-12-20에 IntelliJ IDEA 2026.3 격리 프로젝트 ps-observe에서 보았다.

- test/demo/CalcTest 메뉴: Override File Type 다음 구분선 아래에 Run 'CalcTest'(Ctrl+Shift+F10), Debug 'CalcTest', More Run/Debug ▸가 있었다. More Run/Debug에는 Run 'CalcTest' with Coverage와 Modify Run Configuration…이 있었다.
- Modify Run Configuration…을 누르니 "Create Run Configuration: 'CalcTest'" 창이 열렸다. 왼쪽 구성 나무 없이 양식만 있었고, 이름 칸에 CalcTest가 선택되어 있었다. 양식에는 Store as project file, Modify options(Alt+M), 모듈 SDK, -cp ps-observe, VM 옵션 -ea, Class와 demo.CalcTest, Working directory $MODULE_WORKING_DIR$, Environment variables, 칩 세 개(Open run/debug tool window when started, Search for tests: In single module, Print async stack trace for exceptions)가 있었고, 아래에 OK, Cancel, Apply가 있었다.
- Cancel로 닫은 뒤 실행 구성 목록에 CalcTest는 없었다(.run 폴더도 그대로).
- test/demo 패키지 메뉴에는 실행 줄이 없었다(Rebuild 'demo'만 있었다).

## 바뀐 것

- src/java/project-tests-vscode.js: `rocketbrain.java.modifyProjectTests` 명령. 줄이 가리키는 테스트 클래스를 찾고, 같은 클래스를 가리키는 JUnit/TestNG 구성이 있으면 그것을 "Edit Run Configuration: '<이름>'"으로 열고, 없으면 새 구성을 만들기 창으로 넘긴다. 모듈은 그 파일을 가진 Java 프로젝트다(메인 클래스와 같은 방식).
- src/java/independent-tools-vscode.js: 위 명령에 저장된 구성 목록과 Java 프로젝트 목록을 준다.
- desktop/workbench/rocketbrainRunConfigurations.ts: 실행 구성 창의 `create` 옵션. 그 종류의 템플릿 값에 받은 값을 얹은 새 초안 하나를 양식만으로 보이고, 제목은 "Create Run Configuration: '<이름>'"이다. Cancel이면 아무것도 만들지 않는다.
- desktop/workbench/rocketbrainTitlebarMenu.ts: Project 창 파일 메뉴의 테스트용 Modify Run Configuration… 줄에 명령을 단다.
- package.json: 명령과 활성화 이벤트.

## 원본과 다른 점과 내가 정한 것

- 원본에서 OK는 누르지 않았다. OK를 누르면 다른 새 구성처럼 저장되고 실행 위젯에서 선택된다고 정했다.
- 원본 양식의 칩 세 개 중 우리 JUnit 양식에 없는 것은 이번에 더하지 않았다. 양식은 우리 실행 구성 창의 JUnit 양식 그대로다.
- 원본에서 이미 구성이 있는 테스트 클래스는 보지 않았다. 메인 클래스처럼 그 구성을 "Edit Run Configuration"으로 연다고 정했다.
- 폴더 메뉴의 Modify Run Configuration… 줄은 원본에서 동작을 보지 못해 표시를 두고 꺼 둔다.
- 첫 탐색 전에 소스에서 읽은 테스트 클래스는 패키지와 파일 이름으로 클래스 이름을 정한다.

## 시험

- test/java-project-tests-vscode.test.js: 구성이 없으면 create 옵션으로, 있으면 그 구성으로 창을 여는 것, 포커스 줄을 쓰는 것, 폴더에서는 오류.
- test/desktop-run-configurations.test.js: "Create Run Configuration: 'TillTest'" 제목, 나무 없는 양식, OK/Cancel/Apply, Cancel이면 Apply가 없고 OK면 JUnit 구성 하나가 생기는 것.

## 설치본 결과

Windows 설치본 0.409.0(커밋 618b0551)을 프로필 s160으로 띄워 IntelliJ 모드에서 확인했다.

- 시험 폴더는 qa-0404/ps(IntelliJ 모드, test 폴더가 모듈 파일의 테스트 루트)와 이번에 만든 qa-0409/mv(빌드 파일 없이 src/main/java와 src/test/java만 있는 폴더)다.
- 다른 점: qa-0404/ps의 test/demo/CalcTest.java 메뉴에는 Run 'CalcTest', Debug 'CalcTest', More Run/Debug가 없었다. Java 엔진 준비가 끝나고 테스트 탐색을 돌린 뒤에도 같았다. 우리는 테스트 클래스를 src/test 아래 소스와 테스트 탐색 결과로만 알고, 모듈 파일의 테스트 루트는 읽지 않는다. 원본 ps-observe에서는 같은 배치의 CalcTest에 세 줄이 있었다. 뒤 판에서 고친다.
- qa-0409/mv의 src/test/java/demo/TillTest.java 메뉴에는 Override File Type 다음 구분선 아래에 Run 'TillTest', Debug 'TillTest', More Run/Debug가 있었고, More Run/Debug에는 Run 'TillTest' with Coverage와 Modify Run Configuration…이 있었다.
- 다른 점: Modify Run Configuration…을 누르자 창 대신 "Rocketbrain Java: Java test projects must be inside an open local workspace."가 떴다. 명령이 창을 열기 전에 테스트 탐색을 돌렸고, 빌드 파일이 없는 이 폴더에서는 탐색이 실패한다. 0.410.0에서 소스로 아는 클래스는 탐색 없이 창을 열게 고쳤다.
- Run 'TillTest'도 같은 오류로 끝났다. 빌드 파일이 없는 폴더의 테스트 실행은 이번 판 전부터 되지 않는다. 뒤 판에서 다룬다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다.
