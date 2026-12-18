# Desktop 0.344.0 Tool window keys from the editor, the Find window and Tested classes

0.343.0 설치본에서 원본과 다르게 동작한 것을 고쳤다. 새로 켠 메뉴 행은 없다.

## 0.343.0 설치본에서 찾은 것

- Java 모드에서 Find 트리를 누른 뒤 편집기를 누르고 Ctrl+Shift+F4를 누르니 Find 탭이 닫히지 않았다. 같은 순서로 메뉴의 Close Active Tab은 탭을 닫았다.
- Database Output의 내용을 누른 뒤 편집기에서 Shift+Escape를 누르니 아무 일도 없었다.
- 원본은 마지막 Find 탭이 닫히면 Find 창이 사라졌는데, Rocketbrain에는 빈 Find 창이 남았다.
- 도구 창을 누른 뒤 편집기를 누르고 Window ▸ Active Tool Window를 열면 Maximize Tool Window, Select Next Tab, Select Previous Tab이 켜져 있었다. 원본에서는 편집기에 포커스가 있을 때 꺼져 있었다.
- CartShelfTest의 Related Symbol 목록이 Shelf, Cart 순서였다.

## 원인과 바뀐 것

- 도구 창 행과 키의 조건은 마우스를 누르는 순간과 Alt를 누를 때 다시 계산했다. 편집기를 누르는 순간에는 포커스가 아직 도구 창 안에 있어서 "도구 창이 활성"으로 남았고, 포커스가 편집기로 넘어간 뒤에는 다시 계산하지 않았다. 그래서 편집기의 Ctrl+Shift+F4와 Shift+Escape는 조건이 맞지 않았고, 메뉴는 그 상태로 미리 만들어 둔 행을 보여 주었다. 이제 포커스가 옮겨질 때마다 다시 계산한다. 내용에 포커스가 들어가지 않는 창(Hierarchy 등)에서는 전에도 맞았다.
- Database Output 같은 웹뷰의 내용은 자기 프레임 안에서 눌리므로, 바깥 화면은 포커스를 잃었다는 것만 안다. 이제 그때 포커스가 웹뷰 프레임에 있으면 그 프레임 아래에 있는 도구 창을 마지막으로 쓴 창으로 기록한다. 편집기 안의 웹뷰(결과 표, 도표)는 편집기로 기록한다.
- Find 창의 마지막 탭이 닫히면, 탭의 닫기 단추든 Close Active Tab이든 Cancel 같은 아래 단추든, Find 창을 숨긴다. 창이 이미 보이지 않으면 건드리지 않는다.
- 테스트 이름에서 찾은 클래스는 낱말이 많은 이름이 먼저, 낱말 수가 같으면 이름 순서로 놓는다. Go to Test의 Choose Test Subject와 Related Symbol의 Tested classes가 이 순서를 쓴다.

## 원본과 다른 점과 내가 정한 것

- 편집기에 포커스가 있을 때 View Mode, Move to, Resize는 여전히 켜져 있다. 하위 메뉴 행은 Code OSS에서 늘 켜져 있고, 원본에서는 안의 행이 모두 꺼지면 그 행도 꺼졌다. 이번에는 고치지 않았다.
- 목록 순서는 원본에서 본 두 예(CalcFixesTest에서 CalcFixes, Calc, Fixes, SumsCalcChecks에서 Calc, Sums)에 맞는 규칙으로 정했다. 낱말 수가 같고 길이가 다른 여러 이름이 함께 나오는 경우는 원본에서 보지 않았다.
- Find 창은 원본처럼 줄무늬 단추까지 사라지지는 않는다. View ▸ Tool Windows ▸ Find는 그대로 남는다.
- 원본에서 마지막 탭을 닫았을 때 사라지는 것을 본 창은 Find뿐이다. 다른 창은 그대로 두었다.

## 시험

- `test/desktop-menu-commands.test.js`: 편집기를 누른 뒤 포커스가 편집기로 오면 도구 창 키의 조건이 "마지막으로 쓴 창"으로 바뀜.
- `test/desktop-find-window.test.js`: 마지막 탭을 닫기 단추나 Cancel로 닫으면 Find 창을 숨김, 탭이 남으면 숨기지 않음.
- `test/java-create-test.test.js`: 테스트 이름 안의 이름 순서(CalcFixesTest, SumsCalcChecks, HTTPClientIT).
- `test/support/desktop-workbench-harness.js`: 한 창 이벤트에 듣는 함수가 둘이면 둘 다 부름(Alt 표시와 웹뷰 기록이 모두 blur를 들음).

## 설치본 결과

설치한 0.344.0(커밋 39bca176)에서 시험용 프로젝트로 확인했다.

- Java 모드에서 Shape에 Find Usages를 써서 Find 탭을 만들고, Find 트리의 행을 누른 뒤 편집기를 누르고 Ctrl+Shift+F4를 누르니 Find 탭이 닫히고 Find 창이 사라졌다. 두 번 해서 두 번 다 그랬다.
- 다른 점: 그 전 첫 시도 한 번은 탭이 닫히지 않았다. 그때 누른 자리가 트리의 행이었는지 빈 곳이었는지는 그림으로 가리지 못했다. 다시 나오지 않아 원인은 찾지 못했다.
- 같은 상태에서 Window ▸ Active Tool Window를 여니 Close Active Tab은 켜져 있고, Maximize Tool Window, Select Next Tab, Select Previous Tab, Group Tabs는 꺼져 있었다.
- DataGrip 모드에서 Database Output의 내용을 누른 뒤 Shift+Escape를 누르니 Database Output이 숨었다.
- CartShelfTest에서 Related Symbol(Ctrl+Alt+Home)을 누르니 Tested classes 목록이 Cart, Shelf 순서로 열렸다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 254개(꺼짐 65)로 0.343.0과 같다. 이번 판은 행을 늘리지 않았다. 앱을 켠 직후 편집도 아래 도구 창도 없을 때 한 번 걸으니 Java에서 Hide Bottom Tool Windows와 Last Edit Location이 꺼져 420개였다. 둘 다 상태에 따라 켜지는 행이라, 파일을 고쳤다가 되돌리고 Terminal을 연 뒤 다시 걸은 값을 적었다.
- 두 모드를 합친 켜진 행은 672개로, 원본 메뉴 행 841개의 79.9%다.
