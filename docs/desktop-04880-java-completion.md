# Desktop 0.488.0: Java 코드 완성

Java 편집기의 완성 목록이 IntelliJ IDEA의 순서로 나오고, 고른 항목이 IntelliJ IDEA가 쓰는 글을 넣는다. 앞서는 목록 맨 위에 틀(`.for`, `.if`)이 나왔고, 엔진이 50개에서 끊어 키워드와 클래스가 빠졌다.

## 원본에서 본 것

IntelliJ IDEA 2026.3, ps-observe의 Spare.java에 우리 글을 넣고 봤다(2026-12-23). 목록 46곳, 받아들이기 74가지, 글자로 받아들이기 71가지, 키워드와 재정의 81가지, 틀 66가지다. DataGrip 2026.3의 SQLite 콘솔에서 33가지를 봤다.

- 값 뒤의 점: 얼마 전에 고른 것, 원하는 타입에 맞는 것, 나머지 멤버, 모든 객체에 있는 것(`getClass`, `notify`, `wait`), 권하지 않는 것, 틀의 순서다. 인스턴스 뒤에는 정적 멤버가 없다.
- 문장 자리: 변수, 필드와 메서드, 정적 필드, `equals` 같은 Object의 메서드, 키워드, `wait` 같은 것, 기본 타입, 클래스 순서다. 클래스는 프로젝트, java.lang, java.util, 그 밖의 순서다.
- 첫 글자는 대소문자를 가린다. `s`를 치면 `String`이 나오지 않는다.
- Ctrl+Space로 열었을 때 후보가 하나면 바로 들어간다. 그렇게 연 목록에서는 `.` `,` `;` `(` `)` `=` `[` `:` `>`와 빈칸도 고른 항목을 넣는다. 타입과 키워드에서 `(`는 넣지 않는다. 치는 동안 저절로 뜬 목록은 Enter와 Tab만 넣는다. DataGrip도 같다.
- Tab은 커서 뒤의 이름을 바꾸고 이미 있는 괄호를 쓴다. Enter는 뒤의 글을 남긴다.
- 키워드: `if`, `while`, `for`, `switch`, `synchronized`, `catch`는 괄호를, `do`, `try`, `finally`는 블록을, 나머지는 빈칸을 함께 넣는다. 돌려줄 것이 없는 메서드의 `return`과 `break`, `continue`는 세미콜론을 넣는다. 세미콜론이 이미 있으면 그것을 쓴다.
- 재정의한 메서드와 getter, setter는 본문이 선택되고 아래에 빈 줄이 생긴다.
- 틀은 식의 타입에 맞는 것만 나온다. 기본 타입 뒤에서는 글자를 쳐야 나온다. `name.sout` 뒤의 Tab은 목록 없이도 펼친다.
- 목록 아래에 "Press Enter to insert, Tab to replace"가 있다.

## 바뀐 것

- src/java/completion-order.js: 순서. src/java/completion-text.js: 키워드와 넣는 글. src/java/completion-list.js: 엔진의 목록을 그 둘로 다듬고, 고른 것을 기억한다(300개까지, 이 컴퓨터에만).
- src/java/runtime.js: 엔진이 결과를 끊지 않는다. 가장 긴 목록에서도 0.3초 안에 왔다.
- src/java/postfix-templates.js: 틀 35개. 식의 타입은 Type Info가 쓰는 컴파일러에게 묻는다(src/inspections/java-live.js). 엔진의 틀과 그것을 거르던 코드는 지웠다.
- desktop/workbench/rocketbrainCompletionKeys.ts: 하나뿐인 항목과 글자로 받아들이기. Java와 SQL에서 쓴다.
- Settings의 Code Completion ▸ Popup에서 Match case, Basic Completion, Sort suggestions alphabetically, Insert parentheses가 움직인다. Postfix Completion에서는 35개 틀을 하나씩 끌 수 있다.

## 0.487.0 설치본에서 고친 것

- 조건이 있는 중단점이 클릭으로 지워지지 않았다. 앞선 신호의 기본 동작을 막아 클릭이 오지 않았다(desktop/workbench/rocketbrainDebugConnect.ts).
- 중단점 창이 열린 동안 Code OSS의 말풍선을 숨기고, 흐린 단추에서 고른 쪽이 보인다(desktop/workbench/rocketbrainWorkbench.css).
- `{`나 `<`를 친 뒤 확장에 커서가 한 칸 뒤로 알려졌다. 편집기의 명령으로 고치게 바꿨다(desktop/workbench/rocketbrainSmartKeys.ts).
- 문자열 바로 앞에서 친 여는 괄호는 닫히지 않고, 문자열 바로 앞뒤에서 친 다른 따옴표는 닫힌다.

## 정한 것과 남은 것

- 원본은 고른 횟수와 기계 학습으로도 순서를 바꾼다. 우리는 마지막에 고른 것을 앞에 둔다.
- `toLowerCase(Locale.ROOT)`처럼 인자까지 채운 항목, `stream()`을 거친 항목, 명령 완성(Commands)은 없다.
- `new ArrayList<>()`의 커서는 늘 괄호 안에 둔다. 원본은 기대하는 타입이 없으면 `<>` 안에 둔다.
- 익명 클래스는 빈 본문을 넣는다. 원본은 구현할 메서드까지 쓴다. 0.494.0에서 기본 완성과 스마트 완성 모두 메서드까지 쓴다(docs/desktop-04940-surround-marks-folds-keys.md).
- 여러 낱말의 조건을 뒤집는 `.not`은 괄호로 묶는다. 원본은 묶은 식을 뒤집지 못했다.
- `.field`와 lombok, 날짜를 바꾸는 틀은 아직 없다. 0.493.0에서 `.field`를 넣었다.
- 빈 자리의 목록에는 엔진이 아는 클래스만 나온다. 한 글자를 치면 모두 나온다.
- 빈 자리의 목록 끝에 남던 Code OSS의 `#region` 틀 두 개는 0.494.0부터 없다.
- SQL의 순서와 넣는 글은 그대로다.

## 설치본 결과

0.488.0 설치본을 받아 설치하고 눌러 봤다(2026-12-23).

- `name.` 뒤의 목록은 얼마 전에 고른 것, 멤버, `getClass`와 `wait`, 틀의 순서로 나왔다. 정적 멤버와 엔진의 틀은 없었다. 문장 자리에서는 변수, 필드와 메서드, 키워드, 클래스 순서였다. 목록 아래에 "Press Enter to insert, Tab to replace"가 보였다.
- 글자로 받아들이기 71가지 가운데 67가지가 원본과 같았다.
- 괄호와 따옴표 90가지 가운데 86가지가 원본과 같았다. `{`나 `<`를 친 뒤 확장이 아는 커서도 맞다.
- Ctrl+Space 뒤에 Enter를 누른 155가지에서는 66가지가 같았다. 다른 것의 대부분은 후보가 하나일 때다. 우리는 바로 넣어서 Enter가 줄을 하나 더 만들었고, 원본은 문장의 첫 낱말과 `new` 뒤에서는 하나여도 목록을 보인다. 0.489.0에서 고친다. 목록에서 고른 항목이 넣는 글은 빌드 전에 같은 경우로 견줘 두었다.
- 틀 66가지를 목록 없이 Tab으로 펼쳐 45가지가 같았다. `sout`, `serr`, `fori`, `iter`, `inst`처럼 라이브 템플릿과 이름이 같은 것은 Tab으로 펼쳐지지 않았다. 목록에서 고르면 들어간다. 0.489.0에서 고친다.
- 조건이 있는 중단점이 클릭으로 지워졌고, 다시 클릭하자 조건 없이 생겼다. 중단점 창이 열린 동안 Code OSS의 말풍선은 나오지 않았다. 창의 흐린 All과 Thread 단추가 점만 하게 작아졌다. 0.489.0에서 고친다.
- 주 메뉴의 켜진 행은 Java 425개(꺼짐 102), Database 253개(꺼짐 68)다. 두 모드를 합친 켜진 행은 674개로, 원본 메뉴 행 841개의 80.1%다.
