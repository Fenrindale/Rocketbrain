# Desktop 0.328.0 커버리지 실행

Java 프로그램과 테스트를 커버리지와 함께 실행한다. 어느 줄이 실행됐는지를 편집기, Project 창, 새 Coverage 창에서 본다. 측정은 설치본에 들어 있는 JaCoCo 0.8.16이 한다.

## 원본 기록

IntelliJ IDEA 2026.3에서 시험용 클래스를 커버리지와 함께 두 번 실행하고 창, 메뉴, 설정, 실행 구성, 편집기의 줄 표시를 적었다. 기록은 `_local/qa-0328/observed.md`, 그림은 `orig-idea/pages-0328`에 있다. 보고서 창의 Save와 기록 창의 Remove, Delete는 누르지 않았다. 테스트는 원본에서 실행하지 않아서 실행 뒤의 아이콘 모양은 모른다.

## 바꾼 것

| 자리 | 하는 일 |
| --- | --- |
| Run > Run '…' with Coverage | 고른 실행 구성을 커버리지와 함께 실행한다. 편집기 메뉴와 Project 메뉴의 More Run/Debug, 실행 아이콘 메뉴, 실행 구성 창의 Run 옆 목록에도 있다. |
| Cover 창 | 커버리지 실행의 출력과 테스트 결과가 나온다. Run 창과 따로 열리고 다시 실행해도 커버리지로 돈다. |
| Coverage 창 | 패키지와 클래스마다 클래스, 메서드, 줄, 분기의 비율을 보여 준다. 열 머리를 누르면 정렬한다. 묶음 펼치기, 한 번 클릭으로 열기, 편집기 따라가기, 보고서 만들기와 가져오기, 거르기 단추가 있다. |
| 편집기 | 줄 번호 옆에 초록, 노랑, 빨강 띠가 선다. 누르면 그 줄의 결과와 분기 수가 나오고, 화살표로 다음 구간에 간다. |
| Project 창 | 폴더와 클래스 옆에 비율을 적는다. |
| Run > Manage Coverage Reports… (Ctrl+Alt+F6) | 남아 있는 결과를 골라 보이거나 지우고, `.exec` 파일을 더한다. |
| Run > Generate Coverage Report…, Hide Coverage | HTML 보고서를 만든다. 표시를 모두 거둔다. 결과가 보일 때만 메뉴에 있다. |
| Settings > Build, Execution, Deployment > Coverage | 새 결과가 나왔을 때 물을지, 바꿀지, 더할지를 정한다. 창 열기, Project 창 표시, 테스트 폴더 측정도 여기서 고른다. |
| 실행 구성의 Code Coverage | 측정할 클래스와 패키지, 뺄 클래스와 패키지를 적는다. `.run` 파일의 값도 읽고 쓴다. |

### 테스트의 실행 아이콘

- 테스트 클래스에는 겹화살표가, 테스트 메서드에는 화살표가 처음부터 나온다. 전에는 테스트를 한 번 찾은 뒤에야 나왔고, 누르면 Code OSS의 메뉴가 열렸다.
- `main`이 있는 클래스는 클래스 이름 줄에도 화살표가 있다.
- 화살표 메뉴는 Run, Debug, Run with Coverage, Modify Run Configuration… 네 행이다.
- 테스트 파일의 오른쪽 클릭 메뉴에 Run, Debug, More Run/Debug가 나온다. 이름은 캐럿이 있는 테스트나 클래스를 따른다.

## 스스로 정한 것

- 보이는 결과가 하나뿐이고 같은 구성을 다시 실행했으면 묻지 않고 새 결과로 바꾼다.
- 띠 메뉴의 ↑ ↓는 앞이나 뒤 구간의 첫 줄로 간다. 편집한 줄의 띠는 글과 함께 움직이기만 한다. 다시 실행해야 결과가 바뀐다.
- 한 줄을 여러 클래스가 함께 쓰면 마지막 클래스의 결과를 보인다.
- 실행 구성 창의 Run 단추는 마지막에 실행한 방법을 따른다. 앱을 닫으면 잊는다.
- 바뀐 클래스만 보기는 원격의 기본 브랜치와 견준다. 그런 브랜치가 없거나 프로젝트 폴더를 저장소가 빼 두었으면 꺼져 있다.
- 실행한 테스트의 화살표에는 마지막 결과를 작은 점으로 붙인다. 통과는 초록, 실패는 빨강이다.
- 빼기 목록을 `.run` 파일에 적는 모양은 원본에서 보지 못해서 넣기 목록과 같은 모양으로 정했다.
- 사용자 폴더 이름에 영문이 아닌 글자가 있으면 JaCoCo가 그 경로에 쓰지 못한다. 그때는 `ProgramData\Rocketbrain\coverage`에 쓰고 실행이 끝나면 옮긴다.

## 원본과 다른 점

- 측정하는 줄 수가 조금 다를 수 있다. 원본은 javac, 여기서는 Eclipse 컴파일러가 만든 클래스를 잰다. 시험용 클래스에서 원본은 36줄, 여기서는 35줄이었다. 나머지 수와 줄 색은 같았다.
- JAR, Gradle, Maven, Shell 구성은 커버리지로 실행하지 않는다.
- 가져오기는 JaCoCo의 `.exec`만 된다. 실행기는 JaCoCo 하나다.
- Coverage 창의 클래스 이름에는 Git 상태 색이 없다.
- 클래스에만 `@Test`를 붙인 TestNG 클래스와 `@Suite` 클래스에는 화살표가 없다.
- 주 도구 모음의 단추는 Run과 Debug만 있다. Modify Run Configuration…은 아직 꺼져 있다.

## 시험

- `test/java-coverage.test.js`: 측정 결과 읽기, 묻기와 더하기, 저장과 지우기, 브랜치와 견주기. 마지막 시험은 설치본의 엔진과 JaCoCo로 실제 클래스를 잰다.
- `test/desktop-coverage-window.test.js`: 표, 거르기, 질문, 결과 고르기, 보고서 창, 편집기의 띠.
- `test/java-test-marks.test.js`, `test/java-context-launch.test.js`, `test/desktop-run-widget.test.js`: 테스트의 화살표와 메뉴 이름.
- `test/desktop-menu-dynamic-rows.test.js`, `test/desktop-recorded-pages.test.js`: Run 메뉴의 행과 설정 페이지.

## 설치본 결과

설치본 확인 전.
