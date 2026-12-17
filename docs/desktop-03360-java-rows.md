# Desktop 0.336.0 정의 보기, 테스트 만들기, 테스트 기록, Javadoc 생성

자바 메뉴에서 VS Code의 창이 뜨거나 꺼져 있던 줄을 원본의 창으로 바꾸었다. 정의 보기(Ctrl+Shift+I), 구현으로 가기(Ctrl+Alt+B), 테스트로 가기(Ctrl+Shift+T)와 Create Test, 테스트 실행 기록과 내보내기, Javadoc 생성이다.

## 원본 기록

IntelliJ IDEA 2026.3에서 직접 만든 클래스로 창의 크기, 줄, 글쇠, 순서를 적었다. Create Test의 OK와 Fix, Export Test Results의 OK, Generate JavaDoc의 Generate는 파일을 만들기 때문에 누르지 않았다. 누른 뒤의 동작은 공개 도움말과 아래 "스스로 정한 것"을 따른다. 기록은 `_local/qa-0336/observed.md`에 있다.

## 바뀐 것

| 줄 | 동작 |
| --- | --- |
| Quick Definition (Ctrl+Shift+I) | 커서 자리에 정의만 담은 창이 뜬다. 인터페이스의 메서드는 선언 다음에 구현들이, 타입 이름은 하위 타입들이 이어진다. 좌우 화살표로 넘기고 F4로 소스에 간다 |
| Quick Type Definition, Show Siblings | 같은 창에 값의 타입, 또는 같은 메서드를 가진 클래스들을 보인다 |
| Implementation(s) (Ctrl+Alt+B) | 구현이 하나면 바로 가고, 여럿이면 이름 순서의 목록이 뜬다. 없으면 커서 자리에 안내가 나온다 |
| Test (Ctrl+Shift+T) | 이름에 클래스 이름이 들어 있는 테스트 클래스를 프로젝트 전체에서 찾는다. 테스트에서 누르면 대상 클래스로 간다. 목록에서 Ctrl+Shift+F10을 누르면 고른 테스트를 실행한다 |
| Create Test | 라이브러리, 클래스 이름, 상위 클래스, 패키지, setUp과 tearDown, 테스트할 메서드를 고르는 창이다. 라이브러리가 모듈에 없으면 Fix가 빌드 파일에 넣는다. Alt+Enter의 Create test와 Generate의 Test…도 이 창을 연다 |
| Test History | 끝난 테스트 실행을 파일로 남긴다. 앱을 다시 켜도 최근 10번까지 열 수 있고, 거기서 전체나 실패한 것만 다시 실행한다 |
| Import Tests from File… | 내보낸 XML을 연다. IntelliJ IDEA가 내보낸 파일도 읽는다 |
| Export Test Results… | HTML, XML, 또는 XSL 틀을 거친 파일로 내보낸다 |
| Generate Javadoc… | 범위와 옵션을 고르는 창이다. 프로젝트 JDK의 javadoc이 문서를 쓰고 출력은 Run 창에 나온다 |

기록에서 연 테스트 실행에는 원본처럼 Rerun Automatically, Dump Threads, Exit가 없고 상태 줄에 전체 수와 시간이 붙지 않는다.

Create Test의 예전 창과 명령은 없앴다.

## 스스로 정한 것

원본에서 보지 못해서 정한 동작이다.

- Quick Definition에 나오는 구현의 순서는 자바 엔진이 찾은 순서다. 창의 오른쪽 아래를 끌어 크기를 바꾸면 다음에도 그 크기로 뜬다.
- Implementation(s) 목록은 500개까지 보인다.
- Create Test가 쓰는 클래스의 내용은 Rocketbrain의 것이다. 테스트 메서드의 몸통은 비어 있고 커서는 첫 메서드 안에 놓인다.
- Fix는 pom.xml이나 build.gradle에 의존성을 쓰고 바로 모듈을 다시 읽는다. 넣는 판은 JUnit 4.13.2, JUnit Jupiter 5.13.4와 6.0.3, TestNG 7.11.0이다.
- 같은 이름의 클래스가 이미 있으면 알리고 창으로 돌아간다.
- 실행되지 않고 끝난 테스트는 XML에 skipped로 적는다.
- 내보낼 파일이 이미 있으면 바꿀지 묻는다. HTML 페이지의 모양은 Rocketbrain의 것이고 스크립트가 없다.
- XSL 틀은 이 컴퓨터의 파일만 읽을 수 있고 자바 코드를 부르지 못한다.
- 출력 폴더가 없으면 Javadoc을 만들기 전에 물어본다. 문서는 javadoc이 오류 없이 끝났을 때만 브라우저에서 열린다. 창의 값은 프로젝트마다 기억한다.
- 소스 폴더에 module-info.java가 있으면 그 폴더는 소스 경로 대신 컴파일된 클래스로 넘긴다. 문서는 모듈이 아니라 패키지 단위로 만들어진다.

## 원본과 다른 점

- Create Test의 Groovy JUnit과 Spock은 목록에 있지만 고를 수 없다. 상위 클래스와 패키지 옆의 … 단추는 꺼져 있다.
- 코드 스타일에서 정한 테스트 클래스의 접두사와 접미사는 아직 쓰지 않는다.
- Implementation(s)에서 추상 클래스의 아이콘이 따로 없다. 본문이 있는 enum 상수는 "A in E"로 적는다. JDK 타입의 구현 수는 원본과 하나둘 다를 수 있다.
- 이름이 같은 테스트가 여러 패키지에 있으면 같은 패키지의 것이 앞에 온다.
- 자동으로 다시 실행(Rerun Automatically)은 아직 없다.
- Link to JDK documentation은 꺼져 있다. JDK 문서의 주소를 정하는 자리가 아직 없다. JDK 9부터는 JDK 소스의 폴더 모양이 달라서 "Include JDK and library sources"가 라이브러리 소스만 넘긴다.
- SQL의 Quick Definition은 아직 VS Code의 창이다.

## 시험

- `test/quick-definition-vscode.test.js`, `test/desktop-definition-popup.test.js`: 정의에 들어가는 글, 넘기는 순서, 창의 글쇠.
- `test/go-to-implementation.test.js`, `test/desktop-target-list.test.js`: 구현 찾기와 목록.
- `test/java-test-navigation.test.js`, `test/java-create-test.test.js`: 테스트와 대상 찾기, Create Test가 쓰는 클래스와 빌드 파일.
- `test/java-test-result-file.test.js`: 원본 모양의 XML을 읽고 쓴 결과가 같은지, 기록을 10개까지 남기는지, HTML 페이지.
- `test/java-test-runner-vscode.test.js`: 다시 켠 뒤 기록을 열고 실행하는 것, 내보내기와 가져오기.
- `test/markup-engines.test.js`: XSL 틀을 실제 JDK로 돌린다.
- `test/java-javadoc-reference.test.js`: 실제 JDK의 javadoc으로 문서를 만든다.
- `test/desktop-debug-window.test.js`, `test/desktop-inspection-windows.test.js`: 내보내기 창과 Generate JavaDoc 창.

## 설치본 결과

설치한 0.336.0(커밋 d811953d)에서 시험용 프로젝트로 확인했다.

- 인터페이스 이름에서 Ctrl+Shift+I를 누르니 정의 창이 1/3으로 열렸다. Ctrl+Alt+B는 "Choose Implementation of Shape (2 found)" 목록에 두 클래스를 보였다.
- View의 Show Siblings는 인터페이스 메서드를 구현한 메서드에서 창을 1/2로 열었다. 클래스 이름과 처음 선언한 메서드에서는 원본처럼 아무것도 열리지 않았다. Quick Type Definition은 `new Circle`에서 그 클래스를 보였다.
- Ctrl+Shift+T는 테스트가 있는 클래스에서 "Choose Test for Calc (1 found)"와 Create New Test…를, 없는 클래스에서 "(0 found)"와 Create New Test…를 보였다. Generate의 Test… 행은 Create Test 창을 열었다(취소).
- CalcTest를 돌린 뒤 실행 창의 Test History 단추가 앞선 실행 넷을 보였다. 앱을 다시 켜기 전의 기록도 들어 있었다. Run 메뉴의 Test History에는 다섯 줄이 있었다. More의 Export Test Results…는 창을 열었다(취소).
- Tools의 Generate Javadoc… 창은 마지막 줄까지 보였고, 브라우저로 여는 칸을 끈 채 모듈 문서를 만들었다(종료 코드 0). Javadoc 탭의 Rerun을 누르니 문서를 다시 만들었다. 밝은 테마에서도 창을 보았다.
- 주 메뉴의 켜진 행은 Java 415개(꺼짐 111), Database 247개(꺼짐 72)다. Test History 아래의 실행 다섯 줄을 한 행으로 세면 841행 가운데 658행, 78.2%다.

누르지 않은 것: Import Tests from File…의 파일 고르기 창, 코드 위의 테스트 목록, 정의 창의 크기 손잡이, 내보내기 창의 OK.

시험을 한꺼번에 돌렸을 때(커밋 40018b83) 6,177개 가운데 5,659개가 통과하고 498개는 조건이 맞지 않아 건너뛰었다. 실패한 19개 가운데 17개는 리팩터링 창 시험이 쓰는 가짜 편집기에 빠진 것이 있어서였고 cd52c7d3에서 고쳤다. 나머지 둘은 Git 창 시험이 시간을 넘긴 것이고, 그 파일만 다시 돌리면 11개가 다 통과한다.
