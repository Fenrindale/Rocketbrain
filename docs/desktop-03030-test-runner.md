# Desktop 0.303.0 Run 창의 테스트 러너

Java 테스트 실행 결과를 따로 떨어진 Test Results 웹뷰가 아니라 Run 창의 탭에 보인다. IntelliJ IDEA처럼 실행마다 Run 탭이 생기고, 그 안에 테스트 트리, 상태 줄, 콘솔이 있다.

## 원본 기록

IntelliJ IDEA 2026.3에서 `_local/qa-0302/ps-tests`(JUnit 4, CalcTest와 LabelTest)를 실행해 기록했다. 기록은 `orig-idea/pages-0302`다(`notes.txt`, `run-calc.png`, `run-tree.json`, 메뉴와 팝업 그림).

- 탭 이름은 실행한 대상에서 온다. 패키지는 "demo in ps-tests", 클래스는 "CalcTest", 메서드는 "CalcTest.doublesANumber".
- 도구 막대: Rerun, Rerun Failed Tests, Rerun Automatically, Stop | Show Passed, Show Ignored | Sorting Options, Scroll to Running Test | Import Tests from File…, Test History | Dump Threads, Exit, More.
- 왼쪽 트리(폭 260)는 아이콘, 이름, 오른쪽 회색 시간. 테스트는 메서드 이름만 쓴다. 오른쪽 위 34px 상태 줄, 그 밑 3px 막대(실패가 있으면 빨강), 그리고 콘솔.
- 실패한 테스트의 콘솔: 예외 이름, "Expected :8", "Actual   :12", "<Click to see difference>" 링크, 그다음 스택. 예외 이름 뒤에 Create breakpoint 칩은 없다.
- 행 메뉴: View assertEquals Difference | Run, Debug, More Run/Debug ▸ | Jump to Source.
- More: Expand All, Collapse All | Previous/Next Failed Test, Export Test Results… | Test Runner Settings ▸, Modify Run Configuration….

## 바꾼 것

- `desktop/workbench/rocketbrainTestRunner.ts`(새 파일): 트리, 상태 줄, 진행 막대, 테스트별 콘솔, 단추와 메뉴, Sorting Options와 Test History 목록, 키(화살표, Home/End, F4, Ctrl+D, Ctrl+Alt+위/아래, Ctrl+NumPad +/-). 설정은 `rocketbrain.testRunner.options.v1`에 남는다.
- `desktop/workbench/rocketbrainDebugWindow.ts`: 테스트 실행의 Run 탭은 콘솔 자리에 테스트 러너를 보이고, 러너의 단추를 Run 창 막대 사이에 끼운다. 탭 아이콘은 끝난 뒤 성공·실패를 보인다. 구성 없이 시작한 테스트의 Rerun은 같은 테스트를 다시 돌린다.
- `desktop/workbench/rocketbrainDebugConnect.ts`, `desktop/patch-workbench.cjs`: 확장이 실행의 변화를 알리는 명령 `rocketbrain.desktop.debug.testRunner`, 모듈 등록.
- `desktop/workbench/rocketbrainDebugText.ts`, `rocketbrainDebugConsole.ts`: "<Click to see difference>" 줄은 비교 창을 여는 링크다. 테스트 콘솔에는 Create breakpoint 칩이 없다.
- `src/java/test-runner-vscode.js`(새 파일): 테스트 실행이 시작되면 Run 창 탭을 열고, Stop은 테스트를 멈춘다. 상태 조회와 동작(Jump to Source, 비교, Rerun, Rerun Failed Tests, 행의 Run/Debug, Test History로 예전 실행 열기)을 맡는다.
- `src/java/test-results-model.js`, `src/java/testing-vscode.js`, `src/java/run-configuration-runner.js`: 실행 이름을 IntelliJ처럼 짓고, 실행을 시작한 구성과 디버그 여부를 기억한다.
- 예전 Test Results 웹뷰(`src/java/test-results-vscode.js`)와 그 뷰 등록을 뺐다.

## 원본과 다른 점

- 디버그로 돌린 테스트는 Debug 창에 남고 테스트 트리는 보이지 않는다.
- Rerun Automatically, Import Tests from File…, Export Test Results…는 표시만 하고 꺼져 있다. Test Runner Settings의 Auto-Test 항목은 기록된 표시만 있다.
- Run with Coverage는 Rocketbrain의 커버리지 실행으로 돌린다.
- 콘솔의 "<N internal lines>" 접기는 없다.

## 시험

- `test/desktop-debug-window.test.js`: 테스트 실행의 Run 탭이 단추 순서, 트리 행, 상태 줄, 실패 콘솔, 비교 링크, 행 메뉴, Jump to Source, Rerun Failed Tests, Rerun, Show Passed, Sorting Options, Test History, More를 원본처럼 보인다.
- `test/java-test-runner-vscode.test.js`: 탭 열기와 끝, Stop, 변화 알림, 디버그 실행, Test History, 비교, Jump to Source, 다시 실행할 테스트 고르기.
- `test/java-test-results-model.test.js`: 구성, 디버그 여부, 실행 이름.
- `test/run-configuration-runner.test.js`, `test/desktop-extension-profile.test.js`, `test/java-independent-tools-vscode.test.js`.

## 설치본 결과

CI 49455389634의 설치본을 내려받아 해시를 맞춰 보고 따로 설치했다. ps-tests의 테스트를 Maven 배치로 옮긴 `_local/qa-0303/mvn-tests`(JUnit 4.13.2)에서 눌러 보았다.

- CalcTest.java의 doublesANumber에서 Ctrl+Shift+F10을 누르면 Run 창에 실패 아이콘이 붙은 "CalcTest.doublesANumber" 탭이 생긴다. 왼쪽 트리, "1 test failed"와 "1 test total, 803 ms" 상태 줄, 빨간 막대, 콘솔이 나온다.
- 단추 줄은 Rerun, Rerun Failed Tests, Rerun Automatically(꺼짐), Stop, Show Passed, Show Ignored, Sorting Options, Scroll to Running Test, Import Tests from File…(꺼짐), Test History, Dump Threads, Exit, More 순서다.
- 실패한 테스트를 고르면 콘솔에 예외 이름, Expected, Actual, "<Click to see difference>" 링크, 스택이 나오고 Create breakpoint 칩은 없다.
- 행 메뉴는 View assertEquals Difference | Run 'doublesANumber()', Debug 'doublesANumber()', More Run/Debug | Jump to Source다. More와 Sorting Options 목록도 기록과 같다.
- 트리에서 F4를 누르면 CalcTest.java의 실패한 줄(16행)로 간다.

다른 점(다음 버전에서 다룬다)

- JUnit 4의 `assertEquals(8, 12)`처럼 값을 따로 주지 않는 실패에서 Expected와 Actual이 비어 있다. IntelliJ IDEA는 메시지 "expected:<8> but was:<12>"에서 8과 12를 읽는다.
- 트리 행에 시간이 없다. 엔진이 테스트마다 걸린 시간을 주지 않는다.
- 트리에 JUnit Vintage, JUnit Platform Suite, JUnit Jupiter 엔진 줄이 보인다. IntelliJ IDEA는 클래스와 테스트만 보인다.
- 실행이 끝난 뒤 Rerun Failed Tests를 누르면 다시 돌리지 않고 "Refresh Java test discovery…" 오류를 낸다. 실행이 테스트 탐색을 오래된 것으로 표시하기 때문이다.
- 루트 콘솔에 JUnit Vintage의 탐색 안내(INFO) 줄이 나온다.
- Project 보기에서 패키지를 고르고 Ctrl+Shift+F10을 눌러도 아무 일이 없고, 메뉴에도 Run 'Tests in …'이 없다.
- IntelliJ IDEA의 .iml 프로젝트(ps-tests처럼 `test/`가 테스트 루트인 배치)에서는 테스트를 찾지 못한다.
- 비교 링크와 Rerun, Test History는 위 문제 때문에 설치본에서 끝까지 눌러 보지 못했다.
