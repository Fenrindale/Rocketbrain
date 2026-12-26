# 새 변수의 이름

Java에서 `.var`, Introduce variable, Surround With처럼 새 변수가 생길 때 제안하는 이름을 IntelliJ IDEA 2026.3과 맞췄다. 원본에 식 204개를 묻고 대답의 규칙을 우리 코드로 다시 썼다.

- 이름이 이미 쓰였으면 뒤에 숫자를 붙인다. `i.var`는 `int i1 = i;`, `name.var`는 `String name1 = name;`가 된다. 전에는 쓰인 이름을 버리고 타입의 이름을 썼다.
- `get`, `is`, `find`, `create`, `to`, `as`로 시작하는 메서드는 그 뒤의 말이 이름이다. `getUserName()`은 `userName`, `name`이다.
- 한 낱말인 메서드는 그 이름이 먼저 오고(`size`, `trim`), 여러 낱말인 메서드는 타입의 이름이 먼저 온다(`parseInt("1")`은 `i`).
- 배열의 한 칸은 배열 이름의 단수형이고(`numbers[0]`은 `number`), 문자열은 이름 하나로 읽힐 때만 그 글을 쓴다. `"hello world"`는 `s`다.
- 타입의 이름은 담긴 것에서도 나온다. `List<String>`은 `strings`, `stringList`, `list`이고 `Map<String, Integer>`는 `stringIntegerMap`, `integerMap`, `map`이다.

## 원본과 다른 점

- 원본은 메서드 이름의 과거형도 목록에 넣는다(`trimmed`, `parsed`). 우리는 넣지 않는다. 처음 제안하는 이름은 그 때문에 달라지지 않는다.
- 식 204개 가운데 처음 제안하는 이름이 다른 것은 `text.indexOf("x")` 하나다. 원본은 `i`, 우리는 `x`다.
- 새 필드, 상수, 메서드의 이름은 전처럼 쓰인 이름을 뺀 나머지에서 고른다. 원본에서 보지 않았다.
