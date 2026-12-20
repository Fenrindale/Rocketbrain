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

설치본 확인 전.
