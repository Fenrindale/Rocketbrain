# 0.554.0 Java 완성: stream()과 채워진 인자

IntelliJ IDEA 2026.3의 완성 목록에 있고 여기에는 없던 행을 넣었다. Java 모드의 코드 완성에 해당한다.

## stream()을 거치는 제안

- `List`, `Set` 같은 컬렉션과 배열, `Optional` 뒤에서 스트림의 메서드가 바로 나온다. `names.ma`를 치면 `stream().map(…)`이 보이고, `Enter`를 누르면 `names.stream().map()`이 들어가면서 커서가 괄호 안에 선다.
- 배열은 `Arrays.stream(words).map()`으로 바뀌고 import가 함께 들어간다. `int[]`, `long[]`, `double[]`은 `IntStream` 같은 숫자 스트림의 메서드가 나온다.
- 자기 멤버 다음, `getClass()` 같은 공통 메서드 앞에 선다. 어떤 메서드가 있는지는 프로젝트의 JDK를 따른다.

## 인자를 채운 제안

- 문자열 뒤의 `toLowerCase(Locale.ROOT)`, `toUpperCase(Locale.ROOT)`, `getBytes(StandardCharsets.UTF_8)`. 같은 이름의 다른 행보다 앞에 있고, import가 함께 들어간다.
- 스트림 뒤의 `collect(Collectors.toSet())` 같은 행. `joining`, `toCollection`, `toSet`, `toUnmodifiableList`, `toUnmodifiableSet`이 있고, 스트림에 `toList()`가 없는 JDK에서는 `toList`도 나온다.
- `Set<String> all = names.stream().`처럼 받을 타입이 정해져 있으면 맞는 행이 맨 앞에 온다. 이때 줄 끝이면 세미콜론까지 들어간다.
- 지금 메서드의 매개변수를 그대로 넘기는 호출에서는 `title, amount, person`처럼 한 행으로 나온다. 이름과 타입이 모두 같고 두 개 이상일 때다.

## 함께 고친 것

- Database Explorer에서 줄을 고른 직후 누른 단축키가 버려지던 것을 고쳤다. 테이블, 열, 키처럼 데이터 소스 아래에 있는 줄에 해당한다. 데이터 소스 자체를 고른 직후에는 아직 잠깐 늦을 수 있다.
- 터미널의 줄 간격이 원본과 같은 18px이 됐다. 0.544.0부터는 17px이었다. `terminal.integrated.lineHeight`의 처음 값이 1.06이 됐고, 직접 정한 값은 그대로 쓴다.

## 원본과 다르거나 확인하지 못한 것

- 원본은 `parallelStream()` 같은 상속 멤버와 `stream()` 행을 이름순으로 섞는다. 여기서는 멤버 뒤에 모아 둔다.
- 원본은 자주 고른 것을 학습해 순서를 바꾼다. 여기서는 마지막에 고른 것이 앞에 온다.
- 새로 넣은 행에는 설명 창의 문서가 없다.
- 넘기는 매개변수의 타입은 이름이 같을 때만 맞는 것으로 본다. 원본이 하위 타입도 받는지는 확인하지 못했다.
- 커서 앞의 식이 아직 컴파일되지 않는 이름을 쓰면 이 행들은 나오지 않는다.

## 설치본 확인

이 버전은 0.557.0과 함께 묶어 공개한다. [Windows x64 빌드 52845628735](https://github.com/Fenrindale/Rocketbrain/actions/runs/52845628735)의 격리 설치본에서 IntelliJ IDEA 모드 19건, 일회용 MySQL 8.4.13과 DataGrip 모드 6건, 모두 **25건**을 확인했다. `stream()`을 거친 완성과 넣은 뒤의 커서, 필요한 import, 인자를 채운 호출, 선언한 타입에 맞는 수집기의 순서, 넘겨받은 매개변수를 한 번에 넘기는 행, 결과가 컴파일되는 것, 터미널의 줄 간격을 검사했다. Database Explorer에서는 루틴, 표, 열을 누른 바로 뒤의 단축키가 그 줄에 쓰이는 것을 검사했다.
