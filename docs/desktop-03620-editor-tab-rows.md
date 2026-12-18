# Desktop 0.362.0 편집기 탭 메뉴의 여러 탭 행

## 원본 기록

0.168.0의 탭 메뉴 기록은 탭이 하나뿐이고 버전 관리가 없는 프로젝트에서 한 것이었다. 이번에는 Git 저장소인 내 시험 프로젝트에 탭을 여러 개 연 IntelliJ IDEA 2026.3과 DataGrip 2026.3에서 탭을 오른쪽 클릭했다.

- 탭이 여럿이면 Close All Tabs 다음에 Close Unmodified Tabs, Close Tabs to the Left, Close Tabs to the Right가 있다.
- Split Right 다음에 Split and Move Right가, Split Down 다음에 Split and Move Down이 있다.
- Configure Editor Tabs… 아래 구분선 다음에 Reopen Closed Tab이 있다. DataGrip은 그다음에 Shorten Tab Titles가 온다.
- 첫 탭에서는 Close Tabs to the Left가 보이지 않는다.
- 탭을 모두 닫고 하나만 다시 연 IDEA에서는 Close Other Tabs가 꺼져 있다. Close Tabs to the Left와 Right, 두 Split and Move 행은 보이지 않는다. Close Unmodified Tabs와 Reopen Closed Tab은 보인다.
- 행을 눌러 보지는 않았다. 탭을 닫은 것은 Close All Tabs와 Close뿐이다.

## 바뀐 것

두 모드의 탭 메뉴에 원본 자리대로 행을 더했다.

- Close Tabs to the Left는 첫 탭이 아닐 때, Close Tabs to the Right는 마지막 탭이 아닐 때 보인다. 누른 탭의 왼쪽이나 오른쪽 탭을 닫고, 고정한 탭은 남긴다.
- Split and Move Right와 Split and Move Down은 그 무리에 탭이 둘 이상일 때 보인다. 누른 탭을 오른쪽이나 아래에 새로 만든 분할로 옮긴다. Split Right와 Split Down은 이전처럼 탭을 복사한다.
- Close Unmodified Tabs는 Git 저장소가 열려 있을 때 보인다. 버전 관리에 바뀐 것으로 나오지 않는 파일의 탭을 닫는다.
- Reopen Closed Tab은 다시 열 탭이 있을 때 보인다.
- 탭이 하나뿐이면 Close Other Tabs가 꺼진다.

## 원본과 다른 점과 내가 정한 것

- Close Tabs to the Right가 마지막 탭에서 숨는 것은 원본에서 보지 못했다. 마지막 탭이 넘쳐서 가려진 상태였기 때문이다. 첫 탭의 Close Tabs to the Left와 같게 정했다.
- Close Unmodified Tabs가 닫는 탭은 원본에서 눌러 보지 않았다. 버전 관리에서 바뀐 파일, 저장하지 않은 탭, 고정한 탭은 남기기로 정했다. 추적하지 않는 새 파일도 바뀐 것으로 본다.
- Close Tabs to the Left와 Right가 고정한 탭을 남기는 것, Split and Move가 이미 있는 분할이 아니라 새 분할로 옮기는 것도 원본에서 눌러 보지 않고 정했다.
- Reopen Closed Tab이 처음 연 창에서 숨는 것은 0.168.0 기록에 그 행이 없던 것으로 판단했다.
- Git 프로젝트의 탭 메뉴에 있는 Git 하위 메뉴와 DataGrip 콘솔 탭의 Duplicate는 아직 없다.

## 시험

- `test/desktop-workbench.test.js`: 탭이 하나일 때와 가운데 탭, 첫 탭, 마지막 탭에서 보이는 행, Close Other Tabs가 꺼지는 조건, 새 행의 명령, DataGrip의 행 순서.
- `test/support/desktop-workbench-harness.js`: 시험용 조건식이 Code OSS처럼 `>`와 `<`를 읽는다.

## 설치본 결과

설치한 0.362.0(커밋 d0c1f410)에서 내 시험 프로젝트로 확인했다.

- Java 모드에서 Shape.java, Level.java, Figure.java, Calc.java 탭을 열었다. 첫 탭 메뉴에는 Close Tabs to the Left가 없고 Close Tabs to the Right, Split and Move Right, Split and Move Down, Reopen Closed Tab이 있었다.
- 둘째 탭 Level.java의 Close Tabs to the Left가 Shape.java를 닫았다. 가운데 탭 Figure.java의 Close Tabs to the Right가 Calc.java를 닫았다. 마지막 탭이 된 Figure.java의 메뉴에는 Close Tabs to the Right가 없었다.
- Figure.java의 Split and Move Right가 그 탭을 오른쪽 새 분할로 옮겼다. 탭이 하나뿐인 그 분할의 메뉴에서는 Close Other Tabs가 꺼져 있고 Close Tabs to the Left와 Right, 두 Split and Move 행이 없었다.
- 그 메뉴의 Reopen Closed Tab이 마지막에 닫은 Calc.java를 다시 열었다. Calc.java의 Split and Move Down이 그 탭을 아래 새 분할로 옮겼다.
- Git 저장소인 시험 프로젝트를 Database 모드로 열고 커밋한 파일 셋을 탭으로 열었다. 하나는 디스크에서 바꾸었다. 탭 메뉴에 Close Unmodified Tabs가 있었고, 누르니 바꾸지 않은 두 탭을 닫고 바꾼 탭만 남겼다.
- 원본과 다른 점: 두 모드의 탭 메뉴에서 Split Down이 꺼져 있다. 0.362.0 전부터 있던 문제다. Code OSS가 분할 방향 설정에 따라 숨기는 같은 이름의 행을 집어 쓴 탓이다. 0.363.0에서 고친다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다.
