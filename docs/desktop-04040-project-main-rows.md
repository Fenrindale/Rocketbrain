# Desktop 0.404.0: Project 창에서 main 클래스 파일의 실행 줄

IntelliJ IDEA 모드의 Project 창에서 main 메서드가 있는 Java 파일의 메뉴에 Run, Debug, More Run/Debug 줄이 생긴다. 지금까지 Project 창의 실행 줄은 테스트가 든 파일과 폴더에만 있었다.

## 원본에서 본 것

IntelliJ IDEA 2026.3의 격리 프로젝트 ps-observe에서 2026-12-19에 보았다.

- 소스 폴더의 demo/App.java는 main 메서드가 있는 클래스다. 프로젝트의 .run 폴더에는 demo.App을 실행하는 Application 설정 Kilo, Lima, Mike, November, Oscar, Papa가 있다.
- App.java 줄의 메뉴: Override File Type 다음에 구분선, Run 'Kilo'(Ctrl+Shift+F10), Debug 'Kilo', More Run/Debug 하위 메뉴, 구분선, Open in Right Split…이 이어졌다.
- More Run/Debug 하위 메뉴: Run 'Kilo' with Coverage, Modify Run Configuration….
- Modify Run Configuration…은 "Edit Run Configuration: 'Kilo'" 창을 열었다. 이름 칸에 Kilo, SDK, -cp ps-observe, 메인 클래스 demo.App, 프로그램 인수, 작업 폴더, 환경 변수, OK, Cancel, Apply. Cancel로 닫았고 프로젝트 파일은 바뀌지 않았다.

## 바뀐 것

- src/java/project-mains-vscode.js(새 파일): 프로젝트가 열리면 작업 폴더의 .java 파일을 읽어 main 메서드가 있는 파일을 찾고, 각 파일의 줄 이름을 워크벤치에 보낸다. 이름은 그 클래스를 실행하는 Application 설정 중 이름순 첫째다. 저장한 설정이 없으면 클래스를 실행해서 생긴 임시 설정의 이름, 그것도 없으면 `<클래스>.main()`이다. 파일이 바뀌거나 설정이 바뀌면 다시 보낸다. 테스트 클래스는 지금처럼 테스트 줄을 보이므로 이 표에 넣지 않는다.
- src/java/context-launch-vscode.js: 편집기의 Run이 쓰던 "main 클래스와 그 설정을 찾아 실행" 부분을 함수로 떼어, 새 명령 넷이 함께 쓴다. `rocketbrain.java.runRowMain`, `debugRowMain`, `coverRowMain`, `modifyRowMain`은 메뉴를 연 줄의 파일을, 단축키에서는 Project 창에서 포커스가 있는 줄의 파일을 Java 엔진에 물어 main 클래스를 정한다. 파일 이름과 같은 클래스를 먼저 고른다. 파일을 편집기에 열지 않는다. 실행 전에 바뀐 파일을 저장하고, Modify는 저장하지 않는다.
- 워크벤치(desktop/workbench/rocketbrainTitlebar.ts): 표를 받는 `rocketbrain.desktop.projectMains` 명령과, 포커스가 있는 줄이 표에 있을 때 켜지는 문맥 키 `rocketbrain.project.main`.
- 메뉴(desktop/workbench/rocketbrainTitlebarMenu.ts): Project 창 파일 메뉴의 테스트 줄 다음에 Run 'Main'(Ctrl+Shift+F10), Debug 'Main'이 있고, More Run/Debug에 Run 'Main' with Coverage와 Modify Run Configuration…이 더해진다. 'Main'은 표의 이름으로 바뀐다. 테스트가 든 파일에서는 테스트 줄만 보인다.
- 단축키(desktop/keyboard-defaults.cjs): Project 창에서 main 클래스 파일 줄에 포커스가 있을 때 Ctrl+Shift+F10이 Run 줄을 실행한다.

## 원본과 다른 점과 내가 정한 것

- 원본에서 본 것은 저장한 설정이 있는 main 클래스 하나다. 설정이 없는 클래스의 줄 이름은 편집기 Run 줄이 쓰는 `<클래스>.main()`을 따랐다.
- 설정이 여럿일 때 원본은 이름순 첫째(Kilo)를 보였다. 편집기의 Run도 이름순 첫째를 실행하므로 그대로 두었다.
- 파일에 main 클래스가 여럿일 때와 소스 폴더 밖 파일의 줄은 원본에서 보지 않았다. 파일 이름과 같은 클래스를 먼저 고르고, 소스 폴더 밖 파일도 Java 엔진이 main을 찾으면 실행한다.
- 원본은 Modify Run Configuration… 창을 바로 연다. 우리는 지금의 Run/Debug Configurations 창을 수정 모드로 연다(편집기의 Modify와 같다).

## 시험

- test/java-project-main-rows.test.js: main 클래스와 테스트 클래스 판별, 설정 이름 고르기, 표 보내기와 파일, 설정 변화 따라가기, 줄 명령이 저장한 설정을 실행하고 Modify가 그 설정을 여는 것, 설정이 없을 때 임시 설정, 포커스 줄의 단축키 실행, 커버리지, main이 없는 파일, 메뉴 줄과 명령, 단축키 선언.

## 0.403.0 설치본에서 고친 것

- 0.403.0을 Git 저장소가 없는 폴더로 띄우자 아래쪽 Git 창이 "command 'rocketbrain.gitWindow.request' not found"를 보이고 그대로 남았다. 창이 확장의 명령보다 먼저 저장소를 물었고, 저장소가 없으면 다시 물을 일이 없었다.
- src/vcs/git-window-vscode.js: 명령을 다 등록한 뒤 Git 창에 다시 읽으라고 한 번 알린다. 이미 저장소를 읽은 창은 한 번 더 읽을 뿐이다.
- test/git-issue-links.test.js: 등록 직후 그 알림이 한 번 가는 것.

## 설치본 결과

Windows 설치본 0.404.0(커밋 726c0433)을 프로필 s160으로 띄워 시험 폴더 qa-0404/ps의 IntelliJ 모드와 Git 저장소가 없는 폴더 qa-0404/nogit에서 확인했다.

- 시험 프로젝트 qa-0404/ps는 qa-0402/ps를 out 폴더 없이 복사하고 src/demo/Kilo.java(main 메서드가 "kilo ready 5"를 찍는 클래스)를 더한 것이다. 저장한 Application 설정은 없고 JUnit 임시 설정 둘만 있다.
- IntelliJ 모드 Project 창에서 Kilo.java 줄 메뉴에 Override File Type 다음 묶음으로 Run 'Kilo.main()'(Ctrl+Shift+F10), Debug 'Kilo.main()', More Run/Debug가 있었다.
- Run 'Kilo.main()'을 누르자 Run 창에 Kilo 탭이 열리고 "kilo ready 5"와 "Process finished with exit code 0"이 찍혔다. 위쪽 실행 위젯은 Current File에서 Kilo로 바뀌었다.
- Kilo.java 줄에 포커스를 두고 Ctrl+Shift+F10을 누르자 같은 탭에서 다시 실행되어 같은 출력이 나왔다.
- Git 저장소가 없는 폴더 qa-0404/nogit으로 띄우자 아래쪽 Git 창이 "This project has no Git repository."를 보였다. 0.403.0의 "command … not found"는 나오지 않았다.
- 다른 점: Run을 누른 뒤 프로젝트에 .vscode/settings.json이 새로 생겼고, 안에 Breakpoints 창의 예외 중단점 클래스(java.lang.IllegalStateException)가 들어 있었다. 확장이 워크벤치가 넘긴 예외 클래스를 작업 공간 설정으로 저장했기 때문이다. 0.405.0에서 설정에 쓰지 않게 고친다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다.
