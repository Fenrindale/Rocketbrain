# Desktop 0.498.0 디버그로 돌린 테스트와 Run Recent Tests

Debug로 시작한 Java 테스트도 Run과 같은 테스트 트리, 진행 막대, 콘솔, Test History를 Debug 창 안에서 보인다. 최근에 돌린 테스트를 다시 고르는 목록 Run Recent Tests(Ctrl+Shift+;)가 생겼다.

## 원본에서 확인한 것

- 최근 테스트 동작의 이름은 "Recent Tests", 키는 Ctrl+Shift+;다. 팝업 제목은 "Run Recent Tests", 비어 있으면 가운데에 "Nothing to show", 아래 줄은 "Debug with Shift, navigate with F4", 크기는 256×330이다.
- 테스트 러너의 단추, 트리, 상태 줄은 `docs/desktop-03030-test-runner.md`, Debug 창은 `docs/desktop-02960-debug-window.md`의 기록을 따른다.
- 원본에서 테스트를 디버그로 돌린 화면, 내용이 있는 최근 테스트 목록, JUnit 5 이름이 있는 트리는 아직 아무도 기록하지 않았다. 그 부분은 아래 "스스로 정한 것"에 적었다.

## 하는 일

디버그로 돌린 테스트

- 디버그 세션이 테스트 실행의 이름과 표시를 갖는다. Debug 창의 탭은 실행 이름("CartTest")이고, Console 탭에 테스트 트리와 상태 줄, 진행 막대, 테스트별 콘솔이 있다.
- 테스트 안의 중단점에서 멈춰도 트리는 남고, 돌던 테스트가 도는 것으로 보인다.
- Stop은 디버그 세션과 테스트 JVM, 테스트 실행을 함께 끝낸다.
- Debug 창의 Rerun과 Rerun Failed Tests는 다시 디버그로, Run 창의 것은 Run으로 시작한다.
- 테스트가 돌거나 중단점에 서 있을 때 Rerun을 누르면 그 실행을 끝내고 다시 시작한다. 프로그램의 Rerun과 같다.
- 실행 구성으로 시작한 테스트는 Rerun Failed Tests에서도 그 구성의 VM 옵션, 환경 변수, 작업 폴더로 돈다. 구성은 다시 돌릴 때 읽으므로 그사이에 고친 것도 따른다.
- Stop으로 끊긴 테스트는 무시한 테스트가 아니라 돌지 않은 테스트로 남는다. 그래서 Include Non-Started Tests in Rerun Failed가 켜져 있으면 함께 다시 돈다. 매개변수 테스트는 첫 경우가 시작되기 전에 끊겨도 그렇다.
- 한 번에 두 프로젝트의 테스트를 돌리면 콘솔의 글이 저마다 자기 프로젝트 아래에 선다.
- 끝난 디버그 실행도 Test History에 남는다.
- 콘솔에 "Connected to the target VM…", "Disconnected from the target VM…"과 로그 중단점의 글이 나온다. JVM이 직접 쓰는 "Listening for transport…" 줄은 같은 주소를 두 번 말하므로 뺀다.

테스트 이름

- 중첩 클래스를 돌리면 바깥 클래스가 트리의 뿌리다.
- 매개변수와 반복이 있는 테스트의 경우, 동적 테스트, `@DisplayName`은 자기 이름("[1] one = …", "repetition 1 of 3")으로 나온다. 이름이 `add(1, 2)`처럼 부르는 모양이어도 그대로 나온다. 보통 메서드는 전처럼 메서드 이름이다.
- 경우 하나만 있는 TestNG 테스트는 한 줄이다.
- 실패한 경우를 다시 돌릴 때 그 경우를 더는 알 수 없으면(경우는 도는 동안에만 알려진다) 그 테스트 전체를 돌린다.

Run Recent Tests

- 마지막에 실패한 테스트가 먼저, 그다음 실패가 있는 실행, 나머지 실행이 나온다. 각각 새것이 위다. 나중에 통과한 테스트는 실패 목록에서 빠진다.
- Enter는 돌리고, Shift+Enter는 디버그하고, F4는 소스로 간다.
- 실행 구성으로 시작한 실행은 그 구성을 다시 돌린다. 창을 다시 연 뒤에도 그렇다. Test History 파일이 구성의 번호를 기억한다. 번호뿐이고 구성의 값은 파일에 쓰지 않는다. 내보낸 파일에는 번호가 없고, 가져온 파일의 번호는 쓰지 않는다.
- 끝까지 돌지 못한 실행은 통과가 아니라 중단으로 나온다.
- F4는 실패한 테스트에서는 실패한 줄로, 실행에서는 그 클래스나 메서드로 간다. 이름이 `build`나 `out`인 패키지도 찾는다.
- 다른 테스트가 도는 동안 고르면 "Wait for the tests to end, or stop them."이라고 말한다.
- 창을 다시 연 뒤에는 Test History 파일에서 읽는다. 읽을 수 없는 파일은 뺀다. 신뢰하지 않은 폴더에서는 아무것도 읽거나 돌리지 않는다.

## 스스로 정한 것

- 테스트를 디버그하면 Console(트리)로 열고, 멈추면 Threads & Variables로, 끝나면 Console로 돌아온다. 사용자가 탭을 고르면 그 뒤로는 저절로 바꾸지 않는다.
- Rerun Failed Tests와 Rerun Automatically는 Debug 창의 Rerun 옆에 있다. Show Passed부터 Test History까지는 트리 위의 막대에 있다. Debug 창 막대에는 디버거 단추가 이미 있기 때문이다.
- More는 디버거의 줄 다음에 테스트 러너의 줄을 보인다.
- Test History에서 연 예전 디버그 실행은 Run 창에 나온다. 디버거가 더는 없기 때문이다.
- 프로젝트가 여럿이면 디버그 세션이 하나씩 차례로 돌고 저마다 탭을 이어받는다. 사이에 Stop이 잠깐 꺼진다.
- 최근 테스트 목록의 한 줄은 실패한 테스트 하나 또는 실행 하나다. 실패한 테스트는 20개까지다. 아이콘은 실패, 통과, 중단이고, Shift를 누르는 동안 제목이 "Debug Recent Tests"다.
- 같은 이름의 실행은 한 줄이다. 상태는 마지막 것이고, 시작하는 것은 테스트가 가장 많은 것이다. Rerun Failed Tests가 원래 실행의 이름을 쓰기 때문에, 마지막 것만 다시 돌리면 실패했던 테스트만 돈다.
- 패키지가 다르고 이름이 같은 클래스(`demo.CalcTest`, `other.CalcTest`)는 서로 다른 줄이다. 이름 뒤 괄호에 패키지를 적는다. 원본이 어떻게 구별하는지는 보지 못했다.
- 도는 테스트를 Rerun으로 끝낼 때는 묻지 않는다. 같은 구성을 Run에서 Debug로, 또는 그 반대로 바꿔 시작할 때만 프로그램처럼 묻는다.
- 디버그하는 테스트에는 Run의 3분 제한을 쓰지 않는다. 중단점에서 기다리는 것은 멈춘 것이 아니다. 테스트 프로젝트 설정(`timeoutMs`)에 제한이 있으면 그것을 지킨다.

## 남은 것

- 그냥 Run으로 돌린 테스트의 3분 제한은 그대로다.
- 원본에서 볼 것: 테스트를 디버그할 때의 탭과 단추 자리, 콘솔 첫 줄, 내용이 있는 최근 테스트 목록, 매개변수·반복·중첩 테스트의 이름, 이름이 같은 두 클래스의 줄, 중단점에 서 있을 때의 Rerun.

## 시험

- `test/java-testing-debug.test.js`: 세션의 이름과 표시, 콘솔의 글, 제한 시간.
- `test/desktop-keyboard-defaults.test.js`: Ctrl+Shift+;는 Java 프로젝트에서만 목록을 열고, 같은 키를 쓰던 Code OSS의 breadcrumbs는 그 키를 갖지 않는다.
- `test/java-test-runner-vscode.test.js`: 디버그 실행의 알림과 Test History, 다시 돌릴 경우 고르기, 최근 테스트 목록의 순서와 동작, 다시 연 뒤의 목록, 실행 구성의 값, 이름이 같은 클래스, 끊긴 실행.
- `test/java-testing-vscode.test.js`, `test/run-configuration-runner.test.js`, `test/java-test-result-file.test.js`: 끊긴 테스트의 상태, 두 프로젝트의 콘솔, 도는 실행을 끝내고 다시 시작하기, 파일에 적는 구성의 번호.
- `test/desktop-debug-window.test.js`: Debug 창의 트리와 단추, 멈춤과 끝에서의 탭, 테스트 이름, Run Recent Tests 팝업의 키.
- 앱에 든 Java 엔진으로 예제 프로젝트를 디버그했다. 매개변수 테스트와 중첩 클래스에서 멈추고, 실패한 테스트를 다시 디버그하고, 멈춘 채로 Stop을 누르는 것과 중단점에 선 채로 Rerun을 누르는 것, 최근 테스트에서 돌리기, 디버그, F4, 다시 연 뒤에 실행 구성을 다시 돌리는 것을 해 보았다. 편집기는 흉내 낸 것이고, 앱 창에서는 아직 보지 않았다.
