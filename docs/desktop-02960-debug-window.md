# Desktop 0.296.0 Debug 창과 Run 창

디버그와 실행을 보이던 웹 화면을 원본의 Debug 창과 Run 창으로 다시 만들었다. 실행마다 탭이 생기고, 스레드와 프레임, 변수, 감시식, 콘솔, 스레드 덤프가 그 안에 있다. Evaluate와 Breakpoints 창, 편집기 줄 끝의 값, 제목줄의 실행 단추도 함께 만들었다. 0.295.0의 Git 창에서 찾은 다섯 가지를 고쳤다.

## 원본 기록

IntelliJ IDEA 2026.3을 숨긴 데스크톱에서 시험 프로젝트로 관찰했다. 그림과 요소 트리는 `orig-idea/pages-0296`에 있다.

창의 구성

- 머리글에는 창 이름과 실행마다 탭 하나가 있다. 도는 실행의 아이콘에는 초록 점이 있다. 새 실행은 끝난 실행의 탭을 대신한다.
- Debug의 도구줄(높이 36): Rerun, Stop, Resume, Pause, Step Over, Step Into, Step Out, View Breakpoints…, Mute Breakpoints, More. 같은 줄에 Threads & Variables와 Console 탭이 이어지고 오른쪽 끝에 Layout Settings가 있다.
- Run의 도구줄: Rerun, Stop, Dump Threads, Exit, More. 아래는 콘솔이다. 덤프를 뜨면 그때 탭이 생긴다.
- 왼쪽(폭 260)은 스레드 고르기와 프레임 목록, 오른쪽은 식 칸과 변수 트리다. 줄 높이는 24다.

변수와 식

- 순서는 감시식, 정적 멤버, this, 매개변수, 지역 변수, 그 줄에서 쓰는 필드다. 지난 멈춤에서 값이 바뀐 줄은 이름이 파랗다.
- 식 칸에서 Enter는 결과를 맨 위에 보이고 Ctrl+Shift+Enter는 감시식을 만든다. F2는 그 줄에서 값을 바꾼다.
- 줄 끝의 값은 흐리고, 바뀐 값은 노랗다. 필드는 그 메서드에서 마지막으로 쓰는 줄에만 나온다.

콘솔

- 첫 줄은 실행 명령이다. Debug에서는 접혀 있고 누르면 펼쳐진다. 입력한 글은 초록, 표준 오류는 빨강이다.
- 스택의 줄을 누르면 그 소스로 간다. 예외 옆에는 중단점을 만드는 단추가 있다.

창과 물음

- 도는 탭을 닫으면 Terminate, Disconnect, Cancel을 묻는다. 다른 창에서 도는 구성을 다시 시작하면 Stop and Rerun을 묻는다.
- 두 개 이상이 돌면 제목줄의 Stop에 숫자가 붙고, 누르면 고를 수 있다.

## 바꾼 것

- `desktop/workbench/rocketbrainDebugWindow.ts`, `rocketbrainDebugTree.ts`, `rocketbrainDebugConsole.ts`, `rocketbrainDebugDialogs.ts`, `rocketbrainDebugText.ts`, `rocketbrainDebugConnect.ts`: 두 창의 화면, 변수 트리, 콘솔, 대화 상자, 줄 끝의 값, Code OSS 디버거와의 연결.
- `runtime/java-debug/DebugWindowRequests.java`: 스레드의 묶음과 상태, 스레드 덤프, 프레임의 클래스와 줄, 값 돌려주기(Force Return), 예외 던지기를 디버그 엔진에 더했다.
- `src/java/debug-console.js`, `src/java/debug-process.js`: 실행 명령, 입력과 출력, 프로세스의 끝.
- `src/java/debug-window.js`: 다시 실행, 예외 클래스, 소스 찾기.
- 같은 구성을 다시 시작하면 앞의 실행을 끝내고 시작한다. 서로 다른 구성은 나란히 돈다. 편집기 왼쪽의 실행 메뉴로 시작한 프로그램도 같다.
- 시작하기 전에 바뀐 파일을 모두 저장한다.
- 제목줄의 Run, Debug, Stop 단추와 도구 창 단추의 초록 점이 도는 실행을 따라간다.
- Ctrl+F5는 다시 실행, Ctrl+F2는 중지, Ctrl+Shift+F8은 Breakpoints 창이다. 주 메뉴의 Run과 View 메뉴도 새 창을 연다.
- 옛 Run과 Debug 웹 화면, 떼어 낸 Run 창의 따로 만든 화면을 없앴다. 떼어 낸 창에도 같은 Run 창이 들어간다. Services 창은 그대로다.

Git 창

- 창 안의 스크롤 막대가 테마의 색을 쓴다.
- Options 메뉴가 창 안에 들어온다.
- 자세히는 창 높이의 절반까지만 커진다.
- 초점이 있는 도구 창의 키를 다시 누르면 그 창이 닫힌다(Alt+1, 3~9).
- Branches 팝업은 알고 있는 내용으로 바로 뜨고, 새로 읽은 내용은 뒤에 채운다.

## 원본과 다른 점

- 흐린 줄: Memory, Overhead, Show Tab Labels / Step Out of Code Block / Customize Threads View…, Add Stepping Filter… / New Class Level Watch…, Show Referring Objects…, Show Instances, Show PSI Structure…, View as, Mute Renderers, Customize Data Views… / Fold Lines Like This.
- 편집기 왼쪽의 중단점을 눌렀을 때 나오는 풍선은 Code OSS의 입력 칸이다.
- JavaScript와 Kotlin 중단점 종류는 흐리다.
- 시험 실행의 창은 아직 원본과 비교하지 않았다.
- DataGrip 모드의 Oracle 디버거도 같은 창을 쓴다. 원본 DataGrip의 화면과는 비교하지 않았다.

## 시험

- `test/desktop-debug-window.test.js`: 실제 브라우저에서 대역 디버거로 크기, 탭, 프레임, 변수, 식, 감시식, 콘솔, 메뉴, 덤프, 대화 상자.
- `test/java-debug-window.test.js`: 다시 실행, 소스 찾기, 예외 클래스, 다른 창에서 도는 구성의 물음.
- `test/java-debug-console.test.js`, `test/java-debug-window-engine.test.js`: 실행 명령과 출력, 실제 엔진의 스레드 묶음, 값 돌려주기, 예외 던지기.
- `test/java-run-tools.test.js`, `test/desktop-workbench.test.js`: Services 창, 떼어 낸 Run 창.

## 설치본 결과

CI 실행 49347899293(커밋 f29e7f91)의 설치본을 새 프로필로 띄우고, 프로그램 두 개와 Git 시험 저장소에서 눌러 보았다.

- 줄 번호 옆의 화살표와 그 메뉴, Shift+F10과 Shift+F9, 제목줄 단추로 실행하고 디버그했다. 저장하지 않은 파일은 저장된 뒤 실행된다.
- 중단점에서 멈추면 프레임과 변수가 나오고, 편집기의 줄 끝에 값이 나온다. 변수 트리의 아이콘과 View Text도 된다.
- 서로 다른 프로그램 둘이 나란히 돈다. Stop 단추에 2가 나오고, 메뉴에서 하나씩 또는 모두 끝낸다.
- 도는 프로그램을 디버그하면 "Process 'Waiting' Is Running"을 묻는다. Stop and Rerun을 누르면 앞의 실행이 끝나고 Debug 창에서 다시 시작한다.
- 다시 실행하면 콘솔이 비워진다. Exit 단추가 프로그램을 끝낸다. 콘솔 메뉴와 Run 메뉴의 줄은 프로그램이 돌 때와 아닐 때가 다르다.
- Run 창을 Undock, Window, Dock Pinned로 바꿔 보았다.
- Git 로그에서 커밋 둘을 Interactively Rebase from Here…로 합쳤다.
- Database 모드로 바꾸면 Run과 Debug 창 단추가 사라지고 화면은 전과 같다.

찾은 문제는 0.297.0에서 고친다.

- 파일을 고치는 동안 줄 번호 옆의 실행 화살표가 사라진다. 저장하면 돌아온다.
- Undock 창을 다시 열면 높이가 작아진다.
- 떼어 낸 창에서 Shift+Escape를 누르면 창을 닫을지 묻는다.
- 편집기에 커서가 없을 때 Shift+F10을 누르면 현재 파일을 실행하지 않고 실행 구성을 고르게 한다.

남은 차이: Services 창은 아직 원본과 다른 단순한 화면이고, 끝낸 프로그램을 Failed로 적는다. 콘솔의 Print… 단추는 Run 창에서 흐리다.
