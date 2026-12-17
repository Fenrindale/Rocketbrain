# Desktop 0.326.0 객체와 함수로 바꾸는 리팩토링

Refactor 메뉴에서 꺼져 있던 여섯 행을 켰다. 여러 매개변수를 객체 하나로 묶고, 코드 조각을 클래스나 함수로 만들고, 상속을 필드로 바꾼다. 편집기의 Refactor This와 오른쪽 클릭 메뉴에서도 쓸 수 있다.

## 원본 기록

IntelliJ IDEA 2026.3에서 여섯 창과 팝업을 열어 크기, 항목, 처음 값을 적고 Esc로 닫았다. 기록은 `_local/qa-0326/observed.md`, 그림은 `orig-idea/pages-0326`에 있다. 원본에서 Refactor는 누르지 않았다. 바뀐 코드의 모양은 원본에서 보지 못했고, 아래 규칙은 스스로 정했다.

## 바꾼 것

| 행 | 하는 일 |
| --- | --- |
| Introduce Parameter Object… | 고른 매개변수를 클래스 하나로 묶는다. 새 클래스, 안쪽 클래스, 이미 있는 클래스 가운데 고른다. 호출하는 곳과 재정의한 메서드도 함께 바뀐다. |
| Replace Method With Method Object… | 고른 코드를 안쪽 클래스나 이름 없는 클래스로 옮긴다. 결과가 여러 개면 클래스의 필드로 남긴다. |
| Introduce Functional Variable… | 고른 코드를 람다로 만들어 변수에 담는다. |
| Introduce Functional Parameter… (Ctrl+Alt+Shift+P) | 고른 코드를 매개변수로 빼고, 호출하는 곳마다 람다를 넘긴다. |
| Extract Delegate… | 고른 필드와 메서드를 새 클래스로 옮기고, 원래 클래스는 그 객체를 필드로 가진다. |
| Replace Inheritance with Delegation… | extends를 없애고 윗 클래스의 객체를 필드로 가진다. 고른 메서드는 그 객체에 넘기는 메서드로 남긴다. |

Project 창의 클래스 파일에서도 Extract Delegate…와 Replace Inheritance with Delegation…을 쓸 수 있다.

### 함께 고친 것

- 필드를 쓰는 곳을 찾을 때 그 필드의 getter를 쓰는 곳은 빠진다. getter는 Find Usages 창에서 따로 고른다.
- 한 줄에 선언한 변수 가운데 둘째부터도 이름과 형을 안다.
- 형 매개변수 안에 꺾쇠가 또 있는 메서드도 미리보기에 바르게 나온다.
- 리팩토링 창이 화면보다 클 때만 안에서 스크롤한다.
- 이름을 정한 뒤 엔진이 바뀐 글을 읽기 전에 답해 리팩토링이 멈추는 일이 없다.

## 스스로 정한 것

- 새 매개변수 클래스는 프로젝트가 Java 16 이상이면 record다.
- 맞는 함수형 인터페이스가 하나면 고르는 팝업을 띄우지 않는다. `java.util.function`, `Runnable`, `Comparator`에서 찾는다. 프로젝트에 있는 인터페이스는 나오지 않는다.
- 람다의 매개변수가 바깥 이름을 가리면 `value1`처럼 번호를 붙인다.
- Extract Delegate에서 밖에서 부르는 메서드는 원래 클래스에 남아 새 객체에 넘긴다. 클래스 안에서만 쓰던 메서드는 없애고 쓰는 곳을 바꾼다.
- 옮긴 코드가 원래 클래스의 것을 쓰면 새 클래스가 생성자로 원래 객체를 받는다. 중첩 클래스로 만들면 바깥 객체를 그대로 쓴다.
- Replace Inheritance with Delegation은 클래스가 윗 클래스의 메서드를 재정의했거나 윗 클래스가 추상일 때만 안쪽 클래스를 만든다. 재정의한 메서드는 안쪽 클래스가 다시 불러 준다.
- 바꾼 뒤 컴파일되지 않을 곳은 Problems Detected 창에 줄 번호와 함께 먼저 보인다.

## 원본과 다른 점

- 값을 세 개 넘게 받거나, 예외를 던지거나, 결과가 두 개 이상인 코드는 함수로 만들 수 없다고 알린다. 원본은 프로젝트의 인터페이스를 쓸 수 있다.
- 메서드 참조(`Cart::put`)로 쓰는 곳은 새 매개변수를 받지 못한다. 먼저 알리고 그대로 둔다.
- 다른 패키지의 protected 멤버를 쓰는 클래스는 상속을 없애면 그 멤버에 닿지 못한다. 먼저 알린다.
- 필드의 처음 값이 물려받은 멤버를 쓰고 생성자가 값을 넘겨받으면 처음 값을 옮기지 않는다. 먼저 알린다.
- Replace Inheritance with Delegation의 목록에는 extends로 물려받은 클래스만 나온다.
- 코드를 고르지 않고 Replace Method With Method Object…를 누르면 원본처럼 코드를 고르라고 알린다.
- Type Migration…, Use Interface Where Possible…, Migrate Packages and Classes는 아직 꺼져 있다.

## 시험

- `test/java-object-refactorings.test.js`: 여섯 명령이 바꾸는 줄과 창의 처음 값.
- `test/desktop-refactoring-window.test.js`: 다섯 창의 크기.
- JDT LS 1.63 엔진으로 69가지 코드를 바꾸고 JDK 20으로 컴파일했다. 53가지는 그대로 컴파일됐다. 8가지는 Problems Detected에 보인 까닭으로 컴파일되지 않았고, 8가지는 바꿀 수 없다고 알렸다.

## 설치본 결과

설치한 0.326.0(커밋 cc55e045)에서 시험용 프로젝트로 확인했다. 아래의 실행은 모두 Ctrl+Z 한 번으로 되돌아갔고, 끝난 뒤 두 클래스가 처음 글과 같았다.

- 프로젝트 트리의 Extract Delegate…와 Replace Inheritance with Delegation…이 창을 연다. Replace Inheritance는 까닭 하나를 Problems Detected에 보인 뒤 실행했다.
- Introduce Parameter Object: 새 record 파일이 생기고, 메서드와 하위 클래스와 호출이 함께 바뀐다. 되돌리면 파일도 없어진다.
- Extract Method Object와 Introduce Functional Variable을 실행했다.

처음 빌드(커밋 dd8083de)에서 본 것

- 프로젝트 트리의 두 행이 오류로 끝났고, 오류 알림을 닫을 때까지 다른 리팩토링이 시작되지 않았다. 두 가지를 고쳐 다시 빌드했다. 오류가 다른 리팩토링을 막지 않는 것은 자동 시험으로만 확인했다.
- Introduce Functional Parameter(Ctrl+Alt+Shift+P)와 Extract Delegate를 실행하고 되돌렸다.
- 주 메뉴의 켜진 행은 Java 385개(꺼짐 135), Database 247개(꺼짐 72)다. 839행 가운데 632행, 75.3%다. 0.325.0에서는 378개와 247개였다. 늘어난 일곱 가운데 여섯이 이 버전의 리팩토링이고, 하나(Last Edit Location)는 그때의 상태 때문이다. 두 번째 빌드는 메뉴를 바꾸지 않아 다시 세지 않았다.

시험 5,943개를 한꺼번에 돌렸을 때 5,441개가 통과하고 494개는 조건이 맞지 않아 건너뛰었다. 여덟은 시간이 넘어 실패하거나 취소되었고, 그 두 파일만 따로 돌리면 69개가 모두 통과한다.
