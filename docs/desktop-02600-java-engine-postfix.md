# Desktop 0.260.0 Java 엔진 후위 완성이 Postfix Completion을 따름

0.258.0 설치본에서 Postfix Completion 페이지와 상관없이 나오던 Java 엔진(JDT LS)의 후위 완성 후보가 이제 페이지 설정을 따른다. 엔진이 하는 템플릿에 해당하는 줄도 페이지에서 켜고 끌 수 있게 됐다.

## 원인

- Java 완성 목록에는 두 곳에서 후위 템플릿이 들어온다. Rocketbrain 템플릿(`src/java/live-templates.js`)은 `.if`, `.nn`, `.null`, `.for`, `.var`, `.not` 여섯 개이고, 0.258.0부터 페이지 설정을 따랐다.
- Java 엔진도 자기 후위 템플릿을 낸다. 0.258.0 설치본에서 `ready.` 뒤에 `assert`, `cast`, `else`, `if`, `not`, `par`, `var`, `while`이 나왔다. 이 후보는 어떤 설정도 따르지 않았고, `if`, `not`, `var`는 Rocketbrain 템플릿과 겹쳐 두 번 나왔다.
- 0.259.0 설치본에서 `ready.` 뒤 완성 후보를 읽었다. 엔진 후보는 Snippet 종류이고 이름은 `assert`, `if`, `while`처럼 점이 없다. 거르는 글자는 `ready.if`이고, 바꾸는 범위는 `ready.` 전체다. 엔진의 `var`는 형을 알아 `boolean ready2 = ready;`를 넣는다.

## 바꾼 것

- 엔진 후보를 완성 목록으로 넘기기 전에 `src/java/jdt-postfix-filter.js`가 거른다. 식과 점 바로 뒤(점 뒤에 치는 낱말까지)에서 나온, 엔진 템플릿 이름을 가진 Snippet 후보만 대상이다.
- 엔진 템플릿 이름은 페이지의 줄 이름에 맞춘다.
  - `sysout`은 `sout`, `sysouf`는 `souf`, `sysoutv`는 `soutv`, `syserr`는 `serr`, `nnull`은 `nn` 줄을 따른다.
  - 나머지(`assert`, `cast`, `else`, `fori`, `forr`, `format`, `opt`, `par`, `throw`, `while` 등)는 이름이 같다.
- Enable postfix completion을 끄면 엔진 후위 후보도 모두 빠진다. 페이지에서 끈 줄에 해당하는 엔진 후보도 빠진다.
- `if`, `nn`, `null`, `for`, `var`, `not`은 Rocketbrain 템플릿이 이미 내므로 엔진 후보는 빼서 한 번씩만 나온다.
- 페이지에서 켜고 끌 수 있는 Java 줄은 여섯 개에서 스무 개가 됐다. `assert`, `cast`, `else`, `fori`, `forr`, `format`, `opt`, `par`, `serr`, `souf`, `sout`, `soutv`, `throw`, `while`이 늘었다. `rocketbrain.java.postfixDisabled`가 받는 값도 같이 늘었다.

## 시험

- `test/jdt-postfix-filter.test.js`:
  - 엔진 후보 중 Rocketbrain 템플릿과 겹치는 것이 빠진다.
  - 페이지에서 끈 줄이 해당 엔진 후보를 뺀다.
  - Enable postfix completion을 끄면 후위 후보만 모두 빠진다.
  - 점 뒤가 아닌 Snippet, 메서드 후보, 식 없는 점은 건드리지 않는다.
  - 엔진 줄이 모두 설정 값 목록에 있다.
- `test/desktop-workbench-postfix-completion.test.js`: IntelliJ IDEA 모드에서 바꿀 수 있는 Java 줄이 스무 개다.

- 오프라인 시험 전체: 4,976개 중 4,636개 통과, 338개 건너뜀, 2개 실패. 실패 둘은 전부터 있던 Project Space 관찰 시험이다.

## 남은 차이

- 엔진 후보는 엔진 이름(`sysout` 등) 그대로 목록에 보인다. 원본 목록이 템플릿을 어떤 이름과 모양으로 보이는지는 원본 프로젝트에 JDK가 없어 관찰하지 못했다.
- Rocketbrain 템플릿은 식의 형을 보지 않아 boolean 뒤에도 `.for`를 낸다. 엔진 템플릿은 형에 맞는 것만 낸다.

## 설치본 결과

CI 실행 49072465295(커밋 2025435b)의 산출물을 `_local/candidates-260/qa-install-02600`에 설치했다(설치 파일 SHA-256 cf8cddf3…1951, 제품 0.260.0, 확장 0.305.119). 프로필 s111에 시험용 Java 엔진 경로만 넣고 확인했다.

- `Postfix.java`에서 `ready.`를 치니 완성 목록이 `.for`, `.if`, `.nn`, `.not`, `.null`, `.var`, `assert`, `cast`, `else`, `par`, `while`이었다. 0.258.0에서 겹쳐 나오던 엔진의 `if`, `not`, `var`가 빠졌다.
- Postfix Completion 페이지에서 바꿀 수 있는 Java 줄은 스무 개였다. else 상자를 눌러 끄고 OK를 누르니 `"rocketbrain.java.postfixDisabled": ["else"]`가 들어갔고, `ready.` 뒤에서 `else`가 빠졌다.
- Enable postfix completion을 끄고 OK를 누르니 `ready.` 뒤에 완성 목록이 뜨지 않았다. Ctrl+Space로 부른 목록에도 후위 후보는 없었다.
