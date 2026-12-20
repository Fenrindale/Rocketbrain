# Desktop 0.419.0: Run은 색인이 끝나기를 기다린다

IntelliJ IDEA 모드에서 앱을 띄운 직후 Java 엔진이 아직 프로젝트를 읽고 있을 때 Run을 누르면, 실패하지 않고 읽기가 끝나기를 기다렸다가 실행한다. 기다리는 동안 진행 알림에 "Waiting for indexing to finish…"가 보인다.

## 0.405.0 설치본에서 본 것

- 앱을 띄운 지 1분쯤에 Project 창에서 누른 Run이 "The code navigation provider timed out"으로 실행되지 않았다. 20초 뒤 다시 누르자 실행되었다. Java 엔진이 아직 프로젝트를 읽고 있었고, 실행할 main 메서드를 묻는 요청이 40초를 넘겼다.

## 바뀐 것

- src/java/index.js: Java 엔진이 프로젝트를 다 읽었는지 기다리는 whenIndexed. 엔진이 기다리는 시간(3분)까지 기다리고, 취소하면 곧 끝난다.
- src/java/context-launch-vscode.js: 편집기의 Run/Debug/Run with Coverage/Modify Run Configuration…, Project 창 파일의 Run 줄들이 엔진을 시작한 뒤 다 읽기를 기다린 다음 main 메서드를 묻는다. 거터의 실행 화살표도 읽기가 끝난 뒤에 찾는다.

## 원본과 다른 점과 내가 정한 것

- 원본 IntelliJ IDEA가 색인 중에 Run을 어떻게 다루는지는 보지 않았다. 실패 대신 기다리는 것은 내가 정했다.
- 기다리는 동안의 문구 "Waiting for indexing to finish…"는 우리 말이다. 엔진이 3분 안에 다 읽지 못하면 "Java project indexing has not finished. Try again when it is done."을 보이고 아무것도 실행하지 않는다. 진행 알림에서 취소하면 아무 말 없이 끝난다.

## 시험

- test/java-context-launch.test.js: 엔진이 읽는 동안 Run이 엔진에 묻지 않고 기다린다고 알리고, 다 읽으면 실행하는 것. 이미 읽었으면 기다리지 않는 것. 엔진이 끝내 다 읽지 못하면 그렇게 알리고 실행하지 않는 것, 취소한 기다림은 조용히 끝나는 것, 그동안 거터 화살표가 없는 것.

## 0.418.0 설치본에서 고친 것

- 설치본 0.418.0에서 콘솔 툴바의 Playground 단추로 "File Resolve Mode" 목록을 열자 어느 줄에도 포커스가 없었다. 포커스는 편집기에 남아 있었고, 아래 화살표를 눌러야 Script 줄로 갔다. Explain 목록도 같았다. 단추를 누른 클릭이 편집기 그룹까지 올라가며 편집기가 포커스를 다시 가져간 것이다. Tx 목록은 데이터를 기다린 뒤 줄에 포커스를 주어 괜찮았다.
- desktop/workbench/rocketbrainSqlConsoleToolbar.ts: 두 목록이 클릭이 끝난 다음에 첫 줄에 포커스를 준다.
- test/sql-toolbar-menu-focus.test.js: 편집기 그룹이 클릭에서 포커스를 가져가는 화면에서 두 목록이 포커스를 갖는 것. 고치기 전에는 실패한다.

## 설치본 결과

Windows 설치본 0.419.0(커밋 fd85da04)을 프로필 s160으로 띄워 Java 모드와 DataGrip 모드에서 확인했다.

- Java 모드: qa-0404/ps를 새 폴더(qa-0419/ps)에 복사해 처음 여는 프로젝트로 띄웠다. 창이 뜬 지 13초쯤에 Kilo.java를 열고 Ctrl+Shift+F10을 눌렀다. 진행 알림 "Find Current Java Run Target"이 보였고, 3초 안에 Run 창에 "Process finished with exit code 0"이 나왔다. 이 프로젝트는 Java 엔진이 이미 다 읽은 뒤라 "Waiting for indexing to finish…"는 볼 수 없었다. 기다리는 길은 시험으로만 확인했다.
- 원래의 qa-0404/ps에서도 다시 띄운 직후 Ctrl+Shift+F10으로 Kilo가 바로 실행되어 "kilo ready 5"가 나왔다.
- DataGrip 모드(qa-0403/dg): local.sqlite 콘솔에서 Playground 단추를 누르자 "File Resolve Mode" 목록이 열리고 포커스가 Script 줄에 있었다(0.418.0에서는 편집기에 남았다). 아래 화살표로 Playground 줄에 갔다. Explain 단추의 목록도 Explain Plan 줄에 포커스가 있었다. Escape로 닫자 포커스는 단추로 돌아왔다.
- 주 메뉴 세기는 IntelliJ IDEA 422/104, DataGrip 256/63이다(합계 674). 걸을 때 Database Explorer가 닫혀 있어 Window ▸ Active Tool Window 줄이 다시 꺼졌다. 원본에서 켜져 있고 우리 것이 꺼진 줄은 IntelliJ IDEA 38개, DataGrip 26개로 그대로다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 256개(꺼짐 63)다. 두 모드를 합친 켜진 행은 674개로, 원본 메뉴 행 841개의 80.1%다.
