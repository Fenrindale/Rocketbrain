# Desktop 0.335.0 자바 코드를 바꾸는 Alt+Enter 동작

0.334.0의 Alt+Enter 목록은 문제를 고치는 항목이 중심이었다. 이 판은 문제가 없는 자리에서 코드를 다른 모양으로 바꾸는 동작을 넣었다. 설정의 Intentions 페이지에 있는 자바 동작 150개 가운데 95개가 실제로 움직인다. 앞 판은 15개였다.

## 원본 기록

IntelliJ IDEA 2026.3에서 직접 만든 클래스 일곱 개를 열고 약 260곳의 목록을 적었다. 그 가운데 150곳 남짓은 미리보기 창으로 동작이 쓰는 코드까지 보았다. 원본의 글은 바꾸지 않았다. 기록은 `_local/qa-0335/observed.md`에 있다.

## 바뀐 것

| 묶음 | 동작 |
| --- | --- |
| 조건 | 비교와 `&&`, `\|\|`, `?:` 뒤집기와 부정, 드모르간, 괄호 넣기, `?:`과 `if` 바꾸기, `equals` 사슬을 Set으로 |
| if와 switch | 조건 뒤집기, 나누기와 합치기, 중괄호 넣고 빼기, 앞뒤 문장 옮기기, `if`와 `switch` 바꾸기, switch 식과 문 바꾸기, case 나누기와 합치기 |
| 반복문 | for-each와 색인 for, iterator, while 바꾸기, 방향 뒤집기, 펼치기, 반복문과 stream 바꾸기, 비슷한 문장을 반복문으로 모으기 |
| 식과 글 | 사칙연산과 시프트 바꾸기, `+=`와 `=` 바꾸기, 괄호 풀기, 상수 계산, 문자열 나누고 합치기, `+`를 `formatted`·StringBuilder·MessageFormat으로, 텍스트 블록, 주석 종류 바꾸기 |
| try | 자원을 나누고 합치기, `finally`에서 닫는 모양으로 바꾸기, 예외마다 catch를 따로 쓰기, catch 대신 throws로 넘기기 |
| 람다 | 본문 펼치기, 매개변수 타입 쓰기, 익명 클래스와 메서드 참조로 바꾸기, 메서드로 빼내기 |
| 선언 | 선언과 대입 나누기, 초기화를 생성자로 옮기기, 매개변수를 필드에 넣기, 기본값 오버로드 만들기, throws 넣고 나누기, record와 class 바꾸기, 접근 제한 바꾸기, atomic과 ThreadLocal로 바꾸기 |
| import | 정적 import 넣기, 와일드카드 import와 하나씩 쓰기 바꾸기 |

글은 엔진의 문법 분석기로 읽고, 커서 자리에서 할 수 있는 것만 나온다. 만든 코드는 파일의 들여쓰기와 줄바꿈을 따르고, 필요한 import를 함께 넣는다. 이름이 겹치면 다른 이름을 쓴다.

목록의 순서도 원본에 맞췄다. 지역 변수 만들기가 먼저, 나머지는 이름 순서, 잘 쓰지 않는 것(Add Javadoc, Convert to atomic 등)은 맨 뒤다. 자바 엔진이 덧붙이던 항목 가운데 원본에 없는 것(Generate Getters, Inline Method, Make 'x' 'final' 등)과 겹치는 것은 뺐다. 보일 것이 없으면 원본처럼 아무것도 열리지 않는다.

같은 줄의 다른 곳에 오류가 있으면 그 오류를 고치는 항목도 나온다. 경고는 커서가 그 위에 있을 때만 나온다.

Change access modifier는 커서 자리에 public, protected, package-private, private 목록을 연다. 위아래로 움직이면 글이 바로 바뀌어 보이고, Esc를 누르면 처음대로 돌아간다. 고를 수 있는 것이 하나뿐이면 Make 'Box' package-private처럼 바로 바꾸는 항목이 나온다.

Introduce local variable은 값이 있는 문장과 return의 어디에서나 나오고, Ctrl+Alt+V와 같이 편집기에서 이름을 정한다. Add Javadoc은 메서드와 클래스에 더해 필드와 enum 상수, record에서도 나온다.

다른 변수를 그대로 옮겨 담기만 한 지역 변수도 이제 문제로 찾는다. Inline variable로 없앤다. 람다를 메서드 참조로 바꾸는 문제와 하나씩 더하는 반복문 문제는 표시 자리와 항목 이름을 원본에 맞췄다.

설정의 Intentions 페이지에는 동작마다 설명과 전후 코드가 있다. 예제는 실제 동작에 넣어 얻은 결과다. 그 자리에서 끄면 목록에서 빠진다.

문자열을 클립보드에 넣는 두 동작도 있다.

## 스스로 정한 것

원본에서 보지 못해서 정한 동작이다.

- 바꾼 코드가 컴파일되지 않을 자리에서는 항목을 보이지 않는다. 원본은 몇몇 자리에서 그대로 보인다.
- Bind parameters to fields는 매개변수를 고르는 창 없이 모두 필드로 만든다.
- 오버로드의 기본값은 0, false, null이다. null만으로 어느 메서드인지 알 수 없으면 타입을 붙인다.
- atomic과 ThreadLocal은 다른 파일에서 그 필드를 쓸 수 없을 때만 나온다.
- 한 곳에서 돌려주기(single exit-point)는 if만 있는 메서드에서 나온다. 반복문이나 try 안에 return이 있으면 나오지 않는다.
- record를 class로 바꾸면 equals, hashCode, toString까지 쓴다.
- 정적 import는 파일 안의 같은 자리를 모두 바꾼다.
- 새 변수의 이름이 이미 있으면 뒤에 숫자를 붙인다.
- 클래스에 필드가 없으면 빼낸 메서드는 첫 메서드 앞에 놓인다.
- catch를 throws로 바꾸는 항목은 위 타입의 메서드가 그 예외를 허락하지 않으면 나오지 않는다. 원본이 이때 어떻게 하는지는 보지 못했다.
- Assign parameter to field는 매개변수와 이름이 같은 필드가 있을 때만 나온다.

## 원본과 다른 점

- 자바 동작 55개는 아직 없다. Convert number, 생성자를 builder와 factory로 바꾸기, 인터페이스를 class로 바꾸기, Implement interface, Seal class, 메서드 계약, Lombok과 JUnit 동작이 여기에 든다. 이들은 전처럼 꺼진 채로 보인다.
- 데이터 흐름을 알아야 하는 항목(항상 참인 조건 풀기, 상수로 알려진 변수 값 넣기)은 없다.
- 스트림을 반복문으로 바꿀 때 이름이 겹치면 원본은 `lengthed` 같은 이름을 쓰고 Rocketbrain은 `i`를 쓴다.
- Introduce local variable의 이름은 메서드 이름이나 타입에서 정한다. 원본은 넘기는 글자에서도 이름을 가져온다.
- 접근을 좁혀서 다른 파일이 깨지는지는 미리 알리지 않는다. 원본이 이때 묻는지는 보지 못했다.
- 항목 이름의 순서는 관찰한 자리에서 맞지만, 여러 문제가 겹친 자리는 다를 수 있다.

## 시험

- `test/java-intentions.test.js`: 실제 엔진으로 설정 페이지의 예제 88개를 돌려 결과가 페이지와 같은지, 코드가 깨질 자리에서 나오지 않는지, 이름이 겹치지 않는지 확인한다.
- `test/java-live-inspections.test.js`: Alt+Enter를 눌렀을 때만 찾는 것, 글이 바뀌면 버리는 것, 클립보드 동작.
- `test/desktop-intention-popup.test.js`: 목록의 순서와 겹치는 동작, 줄의 다른 곳에 있는 오류와 경고.
- `test/desktop-refactoring-window.test.js`: 고르는 동안 글이 바뀌고 돌아오는 목록.
- `test/desktop-intentions-page.test.js`: 설정 페이지의 이름과 설명.

직접 만든 클래스와 이 저장소의 자바 소스에서 나온 항목을 모두 적용하고 다시 컴파일했다. 깨지는 코드가 나온 항목은 고치거나 그 자리에서 빼냈다. 세 항목은 그대로 두었다. catch를 throws로 바꾸면 그 메서드를 부르는 자리에서 예외를 다루어야 한다. Unimplement는 그 타입을 쓰던 다른 자리를 깨뜨릴 수 있고, 이름에 changes semantics가 붙은 항목은 변수의 값을 한 번 더 넣게 될 수 있다. 뒤의 두 항목은 원본도 같다.

## 설치본 결과

설치본 확인 전.
