# Desktop 0.498.0: 이름을 바꾸면 Lombok이 만든 이름도 함께 바뀐다

`@Builder`나 `@With`가 붙은 필드의 이름을 바꾸면 지금까지는 필드와 getter, setter만 바뀌었다. `Crate.builder().owner("a")`나 `crate.withOwner("b")`는 옛 이름으로 남아 빌드가 깨졌고, 우리는 바꾼 뒤에 "남은 이름이 있다"고만 말했다. 이제 그 이름을 쓰는 자리도 한 번에 바뀐다. 확실하지 않은 자리는 바꾸기 전에 창으로 보여 준다.

Lombok과 함께 도는 엔진에서만 일어나는 일이다. Lombok jar는 아직 설치본에 없으므로([앞 문서](desktop-04970-lombok.md)) 설정에 jar를 적은 사람에게만 보인다. Lombok이 없는 엔진의 이름 바꾸기는 그대로다.

## 함께 바뀌는 것

| 바꾸는 것 | 함께 바뀌는 이름 |
| --- | --- |
| `@Builder`, `@SuperBuilder` 클래스의 필드 | builder의 메서드 `owner(..)`, `setterPrefix`가 있으면 `withOwner(..)` |
| `@Singular` 필드 | `labels(..)`, 하나짜리 `label(..)`, `clearLabels()` |
| `@With`, `@Wither`, `@WithBy` 필드 | `withOwner(..)`, `withOwnerBy(..)` |
| `@Accessors`의 `prefix`, `fluent`, `chain` | `mSize`에서 나온 `getSize()`, `size()`, `size(3)`, `withSize(..)` |
| `boolean isOpen` | getter `isOpen()`, `setOpen(..)`, `withOpen(..)`, builder의 `isOpen(true)`. 엔진은 builder의 것을 getter로 잘못 알았다 |
| `@Getter(lazy = true)` 필드와 그 값에 나오는 이름 | getter, 그리고 값 안의 `owner("q")`나 `withOwner(..)` |
| `@FieldNameConstants` 클래스의 필드 | `Crate.Fields.owner`, 대문자 설정이면 `OWNER`, enum과 static import도 |
| `@Builder`가 붙은 생성자나 메서드의 매개변수 | builder의 메서드 |
| `record`의 구성 요소 | builder의 메서드, `withMark(..)` |
| `@Builder`, `@SuperBuilder` 클래스 | `CrateBuilder`, `CrateBuilderImpl`. 그 클래스를 답하는 메서드가 만드는 builder도 |

`lombok.config`의 접두사, `fluent`, `capitalization`, `noIsPrefix`, builder 클래스의 이름, 상수의 대문자 설정을 읽는다. `import`와 `clear`, `stopBubbling`도 따른다. 이름을 만드는 규칙은 실제 Lombok 1.18.48로 클래스를 만들어 `javap`로 읽은 이름과 견주었다.

필드의 이름과 같은 매개변수나 변수가 있는 자리에서는 `this.`를 붙인다. 손으로 쓴 builder의 `this.owner = owner`에서 앞의 것만 바뀐다. 이름이 한 글자인 필드(`x`), `isOpen(true /* 메모 */)`처럼 괄호 안에 주석이 있는 자리, `yCoord`에서 나온 `getYCoord()`도 함께 바뀐다.

아래 클래스의 builder에서 `@Override`를 붙여 다시 쓴 메서드도 따라 바뀐다.

손으로 쓴 builder의 일부(`CrateBuilder` 클래스 안에 적은 메서드와 필드)도 따라 바뀐다. 그대로 두면 Lombok이 새 이름의 메서드를 하나 더 만들고, 손으로 쓴 것은 조용히 쓰이지 않게 되기 때문이다.

클래스를 이름으로 부르지 않는 파일도 찾는다. `order.buyer().withOwner(..)`처럼 부르는 자리다. 클래스의 이름을 바꿀 때 builder의 이름도 그렇게 찾는다. 빌드가 만든 폴더는 빼지만, 이름이 `build`나 `out`인 패키지는 본다. 프로젝트의 Java 파일을 4초까지 훑고, 그 안에 끝나지 않으면 다 찾지 못한 것으로 친다.

엔진이 스스로 바꾼 자리는 그대로 받아들인다. 낱말마다 나누어 보고, Lombok 때문에 잘못 바뀐 낱말만 뺀다. 그래서 Javadoc의 링크와 한 파일에 1,000번 넘게 나오는 이름도 빠지지 않는다.

이름만 보고 바꾸지 않는다. 자리마다 엔진에 선언이 어디인지 묻고, 바뀌는 클래스의 그 어노테이션을 가리키는 것만 바꾼다. 다른 클래스의 `owner(..)`, 주석, 문자열은 그대로다.

## 만든 이름의 자리에서 바꾸기

`.owner("a")`, `crate.getOwner()`, `withOwner`, `clearLabels`, `CrateBuilder`, `Fields.owner`에서 Shift+F6을 누르면 그 이름이 나온 필드나 클래스의 Rename 창이 열린다. 전에는 "This name can't be changed here."나 엔진의 거절하는 말만 나왔다. 창에는 필드의 지금 이름이 들어 있다. `log`, `builder()`처럼 다른 이름에서 나오지 않은 것은 전처럼 바꿀 수 없다고 말한다.

## 바꾸기 전에 보여 주는 것

바꾼 뒤에 깨질 수 있는 자리가 있으면 아무것도 쓰기 전에 Conflicts Detected 창이 뜬다. 편집기에서 바꿀 때도, Project 창에서 클래스나 그 파일의 이름을 바꿀 때도 같다. Cancel이면 아무것도 바뀌지 않고, Refactor Anyway이면 나머지를 바꾼다. 이런 때다.

- 새 이름에서는 Lombok이 그 이름을 더 만들지 않는다. `prefix = "m"`인데 `mSize`를 `width`로 바꾸거나, `@Singular`가 새 이름의 하나짜리를 찾지 못할 때다.
- 엔진이 그 자리의 이름이 무엇인지 모른다.
- getter가 인터페이스나 위 클래스의 메서드를 채우고 있다. 필드의 이름이 바뀌면 `getName()`이 사라진다. 거꾸로 인터페이스의 `getName()`을 바꾸면 Lombok이 만든 쪽이 옛 이름으로 남는다. 아래 클래스에서 손으로 덮어쓴 메서드와, 아래 클래스가 채우는 인터페이스의 메서드도 같다.
- 새 getter의 이름이 위나 아래 클래스에 이미 있는 메서드와 같다. `owner`를 `cause`로 바꾸면 `getCause()`가 위 클래스의 것을 덮는 때다.
- builder가 채우는 인터페이스의 메서드, 아래 클래스의 builder에서 `@Override` 없이 다시 쓴 메서드.
- 새 이름의 변수가 그 자리에 이미 있어서 필드를 가리킬 수 없다.
- 새 이름을 이미 다른 필드나 손으로 쓴 메서드, 클래스가 갖고 있다. 그러면 Lombok은 말없이 만들지 않는다.
- `@ToString(of = "owner")`나 `@Synchronized("lock")`처럼 필드의 이름이 글로 적혀 있다. 글은 바꾸지 않는다.
- `toBuilder = true`가 필드와 매개변수를 이름으로 짝짓는다.
- 손으로 쓴 `HandBuilder`의 이름만 바꾼다. Lombok이 그 이름의 클래스를 다시 만든다.

엔진이 아직 켜지는 중이면 기다리지 않고 Rename 창을 연다. 이름을 바꾸는 일은 엔진이 켜진 뒤에 한다.

모두 찾지 못한 채 시간이 다 되면 바꾸기는 그대로 하고, 전처럼 "Names that Lombok makes are not changed everywhere. Build the project to find the rest."라고 말한다. 끝까지 찾았으면 이 말은 나오지 않는다.

편집기의 이름 바꾸기가 1초를 넘기면 "Renaming 'owner'"라는 알림이 나온다. 거기서 멈추면 아무것도 쓰지 않고, 엔진도 하던 일을 그만두라는 말을 듣는다. Lombok이 없는 큰 프로젝트에서도 같다.

## 어떻게 해 보았나

Lombok은 내려받지 않았다. 이 컴퓨터의 Maven 저장소에 이미 있던 1.18.48을 읽기만 해서 복사했다.

- `test/java-lombok-rename.integration.test.js`는 실제 Java 엔진과 실제 Lombok으로 이름을 바꾸고, 결과를 Lombok을 붙인 `javac`로 컴파일한다. 열 가지 바꾸기가 오류 없이 컴파일되고 창에 보일 것도 없다. 깨지는 것을 아는 세 가지는 창에 보인다. 같은 파일의 다른 시험은 여덟 종류의 클래스를 설정 두 벌로 만들어 이름을 견준다. 환경 변수 `ROCKETBRAIN_ENGINE_EXTENSION`과 `ROCKETBRAIN_LOMBOK_TEST_JAR`가 있어야 돈다. 엔진이 Maven 프로젝트를 읽으므로, 홈의 Maven 저장소에 기본 플러그인이 있어야 한다.
- 엔진 없이 도는 시험은 `test/java-lombok-rename.test.js`(엔진 흉내), `test/java-lombok-made.test.js`(이름), `test/java-refactoring-windows.test.js`(창)이다.
- 걸리는 시간: 작은 프로젝트에서 0.3~3초다. 파일이 2,000개이고 `owner(..)`를 300개 파일에서 쓰는 프로젝트에서는 18~19초였다. 그중 4초는 전부터 엔진이 혼자 쓰던 시간이다. 다른 일도 함께 돌던 컴퓨터에서 쟀다. 쓰는 자리가 적은 필드는 같은 프로젝트에서 2~8초였다.

## 우리가 정한 것

원본에서 Lombok 프로젝트의 이름을 바꾸는 것은 아직 보지 못했다. 그래서 아래는 모두 우리가 정했다.

- 쓰는 자리를 묻지 않고 함께 바꾼다. 확실하지 않은 자리만 창에 보인다. 창의 제목과 버튼은 이미 있는 Conflicts Detected와 같고, 줄의 글은 우리 말이다. 그 창은 미리보기보다 먼저 나오고, Open in Find Window는 없다. 500곳까지만 보이고 더 있으면 그렇게 말한다.
- 만든 이름의 자리에서는 그 자리에 바로 쓰지 않고 Rename 창을 연다. 바뀌는 이름이 커서 밑의 이름과 다르기 때문이다.
- 어노테이션에 글로 적은 이름은 바꾸지 않고 보여 준다.
- 오래 걸릴 때의 알림과 그 글.
- 한 번에 묻는 자리는 400곳, 찾는 시간은 20초, 클래스를 이름으로 부르지 않는 파일을 찾는 시간은 4초까지다.

## 남은 것

- 원본에서 볼 것: 이런 필드에서 Shift+F6을 눌렀을 때와 만든 메서드의 자리에서 눌렀을 때 무엇이 나오는지, 미리보기와 Conflicts Detected가 어떻게 말하는지.
- 편집기 자체의 이름 바꾸기(다른 확장이 부르는 것)는 Conflicts Detected 없이 쓴다.
- Project 창의 이름 바꾸기에는 오래 걸릴 때의 알림과 Cancel이 없다.
- `fluent`인 인터페이스 메서드 `name()`을 바꿀 때는 Lombok이 만든 쪽을 살피지 않는다. 빌드에서 오류로 보인다.
- `@Delegate`로 넘겨받은 메서드, Kotlin과 Groovy 소스, 그리고 Inline, Change Signature, Move는 그대로다.
- 엔진의 색인이 파일 하나를 잃는 것을 보았다. Lombok과 함께 도는 엔진이 파일 600개가 넘는 프로젝트를 처음 읽을 때, 메서드 참조(`Crate::getOwner`)가 있는 파일 하나가 색인에서 빠졌다. 그러면 Find Usages와 엔진의 이름 바꾸기가 그 파일을 모른다. Lombok이 만들지 않은 평범한 클래스의 이름도 그렇다. 그 파일을 고쳐 저장하면 돌아온다. 같은 예제에서는 되풀이해서 일어났지만, Lombok과 함께 다르게 만든 프로젝트로 다섯 번 해 본 것은 모두 온전했다. 까닭은 아직 모른다. 이름 바꾸기의 이 부분이 아니라 엔진에서 따로 고칠 일이다.
