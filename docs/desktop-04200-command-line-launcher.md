# Desktop 0.420.0: Create Command Line Launcher…

IntelliJ IDEA 모드 주 메뉴 Tools ▸ Create Command Line Launcher…가 동작한다. Windows에서는 파일을 만들지 않고, 설치된 Rocketbrain의 bin 폴더를 Path 변수에 넣으면 명령줄에서 rocketbrain-desktop으로 폴더와 파일을 열 수 있다는 안내 창을 연다.

## 원본에서 본 것

IntelliJ IDEA 2026.3(Windows)의 격리 프로젝트 ps-observe에서 2026-12-20에 보았다. Escape로 닫았다.

- Tools ▸ Create Command Line Launcher…는 "Configuring Command-Line Launcher" 창(440×202)을 열었다. 왼쪽 위에 정보 아이콘, 굵은 제목, 그 아래 IDE 설치 폴더의 bin을 %Path%에 넣고 실행 파일로 명령을 쓰라는 글, 온라인 도움말을 가리키는 줄(링크)이 있었다. 단추는 OK 하나였고 포커스가 있었다. 오른쪽 위에 닫기(×)가 있었다.
- 파일을 만들거나 경로를 묻지 않았다.

## 바뀐 것

- src/command-line-launcher-vscode.js: 새 모듈. 앱 루트(설치 폴더의 resources\app) 옆의 bin 폴더에서 product.json의 applicationName과 같은 이름의 .cmd 파일을 찾고, 그 폴더와 이름을 담은 안내를 보인다. 없으면 이 사본에는 명령줄 스크립트가 없다고 알린다.
- desktop/workbench/rocketbrainGitDialogs.ts: 대화 상자의 표시에 정보 아이콘(info)을 더한다.
- desktop/workbench/rocketbrainTitlebar.ts: 확장이 정보 아이콘, 제목, 글, OK 하나로 된 창을 열게 하는 rocketbrain.desktop.messageAlert 명령.
- desktop/workbench/rocketbrainTitlebarMenu.ts, package.json: IntelliJ IDEA Tools 메뉴의 Create Command Line Launcher… 줄에 rocketbrain.tools.createCommandLineLauncher 명령을 단다.
- src/extension.js: 데스크톱 앱에서 위 모듈을 시작한다.

## 원본과 다른 점과 내가 정한 것

- 안내 글은 우리 말로 썼다: bin 폴더가 Path 변수에 있으면 명령줄에서 Rocketbrain이 돌고, rocketbrain-desktop 뒤에 적은 폴더와 파일을 연다는 내용이다. 원본의 온라인 도움말 줄과 링크는 두지 않았다. 바깥 사이트로 가는 링크를 만들지 않는다.
- 창 제목은 원본과 같은 "Configuring Command-Line Launcher"다.
- 설치하지 않은 개발 사본처럼 bin에 스크립트가 없으면 창 대신 오류 알림을 보인다.
- DataGrip 원본 Tools 메뉴에는 이 줄이 없어서 DataGrip 모드에는 더하지 않았다.

## 시험

- test/command-line-launcher.test.js: resources\app 옆 bin에서 applicationName.cmd를 찾는 규칙과 그렇지 않은 경우들. 명령이 bin 폴더와 이름을 담은 안내를 workbench에 보내는 것, 스크립트가 없을 때의 알림. 브라우저에서 창이 정보 아이콘, 제목, 글, OK 하나로 열리고 OK로 닫히는 것. 메뉴 줄, workbench 명령, 확장의 연결.

## 설치본 결과

Windows 설치본 0.420.0(커밋 b64792c7)을 프로필 s160으로 띄워 IntelliJ IDEA 모드에서 확인했다.

- IntelliJ IDEA 모드(qa-0404/ps): 주 메뉴 Tools에서 Create Command Line Launcher…가 Generate Javadoc… 다음 자리에 켜져 있었다. 누르자 가운데에 "Configuring Command-Line Launcher" 창이 열렸다. 왼쪽 위 정보 아이콘, 굵은 제목, 설치 폴더 qa-install-04200\bin을 Path 변수에 넣으면 명령줄에서 rocketbrain-desktop으로 폴더와 파일을 연다는 글, OK 단추 하나였다. 그 bin 폴더에 rocketbrain-desktop.cmd가 있었다. Enter(OK)로 닫자 포커스가 편집기로 돌아갔다. 파일은 아무것도 만들어지지 않았다.
- 주 메뉴 세기는 IntelliJ IDEA 423/103, DataGrip 256/63이다(합계 675). Create Command Line Launcher…가 켜져 원본에서 켜져 있고 우리 것이 꺼진 줄은 IntelliJ IDEA 37개, DataGrip 26개다.
- 주 메뉴의 켜진 행은 Java 423개(꺼짐 103), Database 256개(꺼짐 63)다. 두 모드를 합친 켜진 행은 675개로, 원본 메뉴 행 841개의 80.3%다.
