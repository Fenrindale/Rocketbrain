# 0.571.0 자바 디버거: 값을 보는 방법과 Debugger 설정

IntelliJ IDEA 2026.3처럼 멈춘 자바 프로그램의 값을 어떻게 보일지 고른다. 지금까지 흐리게만 있던 `Settings > Build, Execution, Deployment > Debugger`의 칸들과 Debug 창의 줄들이 움직인다.

## Settings > Debugger

| 칸 | 처음 값 | 하는 일 |
| --- | --- | --- |
| Hide debug window on process termination | 끔 | 창 안의 마지막 프로그램이 끝나면 Debug 창을 접는다. Run 창은 그대로다 |
| Scroll execution point to center | 끔 | 멈춘 줄이 이미 보여도 편집기 가운데로 옮긴다 |
| Click line number to perform run to cursor | 켬 | 멈춰 있을 때 줄 번호를 누르면 그 줄까지 실행한다 |
| Confirm removal of conditional or logging breakpoints | 끔 | 조건이나 기록할 식이 있는 중단점을 지우기 전에 묻는다 |

- 줄 번호를 눌러 실행하는 것은 편집기의 `Breakpoints Over Line Numbers`가 꺼져 있을 때만 된다. 켜져 있으면(처음 값) 번호는 중단점의 자리다.
- 지우기 전의 물음은 여백을 누를 때와 `Ctrl+F8`에 나온다. `Don't ask again`을 켜고 지우면 이 칸이 꺼진다. Breakpoints 창에서 지울 때는 묻지 않는다.

`Data Views`에서는 `Sort values alphabetically`, `Show value tooltip`과 그 지연 시간(처음 값 700ms)이 움직인다. 툴팁을 끄면 `Alt`를 누르고 있는 동안에만 값이 나온다. 이 칸들은 DataGrip 모드의 `Tools > Debugger`에도 있다.

## Data Views > Java

| 칸 | 처음 값 | 하는 일 |
| --- | --- | --- |
| Declared type | 끔 | `total: int  = 0`처럼 선언한 타입을 이름 뒤에 적는다 |
| Object id | 켬 | 끄면 `{Integer@21}`이 `{Integer}`가 된다 |
| Fully qualified names | 끔 | 타입을 `java.lang.Integer`처럼 적는다 |
| Static fields, Static final fields | 끔 | 객체 아래 맨 앞에 정적 필드를 보인다. 둘째 칸은 첫째 칸이 켜져 있어야 한다 |
| Synthetic fields | 켬 | 끄면 컴파일러가 만든 필드(`this$0` 등)가 빠진다 |
| $val fields as local variables | 켬 | 익명 클래스가 붙잡은 값을 `val$` 없는 이름의 변수로 보인다 |
| Show hex value for primitives | 끔 | `12 (0xC)`, 문자는 `'x' (0x78)` |
| Hide null elements in arrays and collections | 켬 | `null`인 원소를 빼고 맨 위에 `Not showing null elements`를 적는다 |
| Enable alternative view for Collections classes | 켬 | 끄면 목록과 맵을 날 필드로 보인다 |
| Enable 'toString()' object view | 켬 | 모든 클래스, 또는 목록에 적은 클래스와 패턴에만 `toString()`의 글을 붙인다 |

필드는 이제 이름 차례가 아니라 선언한 차례로 나오고, 부모 클래스의 필드가 뒤에 온다. 바꾼 칸은 프로그램이 멈춰 있어도 바로 보인다.

## Java Type Renderers

클래스마다 객체의 글과 그 아래 줄을 정한다. 식은 그 클래스 안에서 쓰듯 적는다(`price * 2`). `private` 필드도 된다.

- 객체 옆의 글: 기본, 또는 식의 값. 타입과 번호는 따로 끈다.
- 펼쳤을 때: 기본, 식 하나의 내용, 또는 이름을 붙인 식의 목록. 목록 뒤에 본래의 줄을 이어 보일 수 있다.
- 하위 클래스의 객체에도 쓰인다. 맞는 것이 여럿이면 목록의 위에 있는 것을 쓴다.

## Debug 창의 줄

- **New Class Level Watch…**: 객체 아래 첫 줄에 식을 적으면 그 클래스의 모든 객체에 나온다. `F2`로 고치고 `Delete`로 지운다. Java Type Renderers의 항목으로 저장된다.
- **Mute Renderers**: 렌더러, 컬렉션 보기, `toString()`의 글을 한꺼번에 끄고 켠다.
- **Customize Data Views…**: 설정의 `Data Views > Java`를 연다.
- **Step Out of Code Block**(도구 모음의 More): 지금 줄을 둘러싼 블록이 끝난 다음 줄까지 간다. 반복은 남은 횟수를 모두 돌고, 블록 안의 중단점에는 멈추지 않는다. 메서드 몸에서는 Step Out과 같다.
- **Add Stepping Filter…**(프레임의 메뉴): 프레임의 클래스나 고친 패턴을 `Stepping`의 `Do not step into the classes`에 넣는다.

## 원본과 다른 것

- `Customize Data Views…`는 원본에서 탭 두 개짜리 자기 창이지만 여기서는 설정 창이다.
- 원본은 줄 앞에 커서까지 실행하는 작은 화살표를 띄운다. 여기에는 없다.
- `Add Stepping Filter…`로 넣은 클래스는 다음에 시작하는 프로그램부터 건너뛴다.
- 16진수, 객체 번호, `null` 빼기 등은 Debug 창에만 쓰인다. 코드 옆의 값과 마우스를 올렸을 때의 값은 전과 같다.
- `var`로 선언한 변수, 람다의 인자, 한 선언의 둘째 이름부터는 선언한 타입이 나오지 않는다(기본형은 나온다).
- 렌더러의 식이 글자이면 따옴표 없이 적는다.
- Java Type Renderers의 식 목록은 원본보다 높게 그려 두 줄이 보인다.

## 되지 않는 것

엔진이나 앱에 뒷받침할 것이 없어 흐리게 두었다.

- Debug 창: `Show Referring Objects…`, `Show Instances`, `Memory`, `Overhead`. 디버거 엔진에 객체를 세거나 가리키는 것을 묻는 요청이 없다.
- Debugger: `Transport`, `Drag to the editor or click with middle mouse button`, `Show alternative source switcher`, `Kill the debug process immediately`, `Attach memory agent`, `Attach coroutine agent`
- Data Views: `Enable auto expressions in Variables view`, `Show value tooltip on code selection`
- Data Views > Java: `Show type for strings`(엔진이 문자열의 번호를 보내지 않는다), `Autoscroll to new local variables`, `Predict condition values…`, `Gray out blocks of code…`, `Auto populate Throwable object's stack trace`
- 클래스를 골라 넣는 `Add Class…`와 `...`. 이름이나 패턴을 적는다.
- Java Type Renderers의 `On-demand`와 `Test if a node can be expanded`

## 확인하지 못한 것

- 원본에서 진짜 마우스로 줄 번호를 눌렀을 때. 관찰 도구의 누름으로는 줄이 선택되기만 했다. 여기서는 칸의 이름대로 만들었다.
- 원본의 툴팁 지연 시간과 `Alt`의 동작, 프로그램 여럿이 돌 때 창을 접는 때
- 원본의 Java Type Renderers에서 새 항목과 복사본이 들어가는 자리, 목록이 아닌 렌더러가 있는 클래스에 Class Level Watch를 넣었을 때
- 값의 보기와 Step Out of Code Block은 앱에 든 엔진과 실제 JVM에서 돌려 보았다. 창과 설정 페이지는 브라우저에서, 툴팁은 고친 Code OSS 코드로 확인했다.

## 설치본 확인

이 버전은 0.572.0과 함께 묶어 공개한다. [Windows x64 빌드 52990003526](https://github.com/Fenrindale/Rocketbrain/actions/runs/52990003526)의 격리 설치본에서 실제 Java 프로그램을 디버그해 **23건**을 확인했다. Data Views의 선택에 따라 바뀌는 값, Java Type Renderers, Class Level Watch, Mute Renderers, Step Out of Code Block, Stepping Filter와 Debugger 페이지를 검사했다.
