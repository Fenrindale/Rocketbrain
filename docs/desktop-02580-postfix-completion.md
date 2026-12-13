# Desktop 0.258.0 Editor › General › Postfix Completion

설정 창 두 모드에 원본의 Editor › General › Postfix Completion 페이지를 넣었다. 위에 상자와 목록이 있고, 그 아래를 템플릿 트리와 설명·코드 칸이 반씩 나눈다. Enable postfix completion은 Rocketbrain의 Java 후위 완성을 켜고 끈다. 트리에서 Rocketbrain이 제공하는 Java 템플릿 여섯 개는 하나씩 끌 수 있다.

## 원본 기록

- IntelliJ IDEA: `orig-idea/settings-postfix-0257.png`, `.json`. 트리 전체 줄은 스크롤하며 모아 `orig-idea/settings-postfix-allrows-0257.json`에 두었다.
  - Enable postfix completion(켜짐), 그 아래 24px 들여 Show postfix completions as command completions(켜짐), Expand templates with 목록(Tab, Space, Enter 중 Tab).
  - 트리 묶음은 TypeScript(1), Java(46), JavaScript(28), Kotlin(32), Groovy(27)이고 모든 줄이 켜져 있다. 줄마다 상자, 키, 회색 예시가 있다.
  - 트리 위 도구는 Add, Remove, Edit, Duplicate이고 처음에는 Add만 쓸 수 있다.
  - 오른쪽에 설명, 구분선, Before:와 After: 코드 칸이 있다.
- DataGrip: `orig-dg/settings-postfix-0257.png`, `.json`, 트리 줄 `-rows-0257.json`. Show postfix completions as command completions 줄이 없고, 트리는 SQL 묶음 하나에 afrom, cast, cfrom, from, join 다섯 줄이다.
- DataGrip에서 from 줄을 눌렀다(`orig-dg/settings-postfix-from-0257.png`, `.json`). 설명과 Before, After 코드가 그 템플릿 것으로 바뀌고 Edit와 Duplicate가 켜진다.
- IntelliJ IDEA에서 Enable postfix completion을 눌러 끄고 다시 켠 뒤 Escape로 닫았다(`orig-idea/settings-postfix-off-0257.png`, `.json`). 끄면 그 아래 상자와 Expand templates with 목록이 비활성이 되고 트리는 그대로 쓸 수 있다.
- 자리(제목 띠 아래 기준): 첫 상자 59.5, IntelliJ IDEA 둘째 상자 88.5, Expand templates with 123.5(DataGrip 94.5). 트리와 코드 칸은 그 아래 143(DataGrip 114)부터 585까지이고, 첫 상자보다 4px 오른쪽에서 시작해 20px 간격으로 반씩 나뉜다.
  - 트리 칸은 테두리 안에 25px 도구 줄, 24px 줄이다. 묶음 상자는 칸 왼쪽에서 36px, 템플릿 상자는 55px 들어가 있다.
  - 오른쪽은 위 4분의 1(최소 114px)이 설명이고 6px 아래에서 시작한다. 선 아래에 Before:와 After:가 12px 간격으로 같은 높이를 나눈다. 각 이름은 6px 아래 17px이고 그 밑이 코드 칸이다.

## 바꾼 것

- 트리에서 두 모드 모두 Gutter Icons 다음(DataGrip은 Output Console 다음), Smart Keys 앞에 있다.
- Enable postfix completion: IntelliJ IDEA 모드에서 `rocketbrain.java.postfixCompletion`. 끄면 그 아래 상자와 목록이 비활성이 되고 트리는 그대로다. DataGrip 모드에는 Rocketbrain SQL 템플릿이 없어 기록된 표시로 비활성이다.
- Show postfix completions as command completions와 Expand templates with는 동작이 없어 기록된 값으로 비활성이다. Expand templates with 이름 뒤에는 원본처럼 쌍점이 없다.
- 트리
  - Java 묶음의 if, nn, null, for, var, not은 Rocketbrain Java 후위 완성 템플릿이라 상자를 쓸 수 있다. 끈 템플릿은 새 설정 `rocketbrain.java.postfixDisabled`에 들어가고 완성 목록에서 빠진다. 하나라도 끄면 Java 묶음 상자가 섞인 표시가 된다.
  - 나머지 줄과 묶음 상자, 도구 네 개는 기록된 표시로 비활성이다.
  - 줄을 누르거나 위아래 화살표로 고르면 오른쪽에 그 템플릿의 설명과 Before, After 코드가 나온다. 왼쪽 화살표는 묶음으로 가서 접고 오른쪽 화살표는 편다. 묶음 화살표를 눌러도 접고 편다. Space는 고른 줄의 상자를 바꾼다.
  - 페이지를 다시 그려도 고른 줄, 접은 묶음, 트리 스크롤 자리가 남는다.
- 설명과 코드는 Rocketbrain 문장이다. 템플릿을 고르지 않았을 때와 고른 템플릿의 설명을 원본 문장 대신 새로 썼고, 코드는 키와 예시로 만든다.

## 페이지 스크롤

0.257.0 설치본에서 Auto Import 페이지를 목록보다 더 내린 상태(401)로 목록 줄을 누르면 페이지가 101로 올라갔다. 줄을 누르면 페이지를 다시 그리는데, 목록이 스크롤 자리를 되살리며 줄 자리를 재는 순간 페이지가 반만 그려져 있어 스크롤이 그만큼으로 줄었다. 이제 같은 페이지를 다시 그리면 그리기 전 스크롤 자리로 돌아간다. 다른 페이지로 가면 맨 위에서 시작한다.

## 시험

- `test/desktop-workbench-postfix-completion.test.js`
  - 두 모드의 상자와 묶음, IntelliJ IDEA 134줄과 DataGrip 5줄, 쓸 수 있는 줄이 Rocketbrain Java 템플릿 여섯 개인지, 도구가 비활성인지 본다.
  - 줄을 고르면 코드가 바뀌고, 화살표로 옮기고 접고 펴며, 기록된 줄에서 Space는 아무것도 바꾸지 않는다. if를 끄면 Java 묶음이 섞인 표시가 되고 다시 켜면 Apply가 꺼진다. 첫 상자를 끄면 아래 두 줄이 비활성이고 트리는 쓸 수 있다. Apply하면 두 설정을 쓴다.
  - 끈 템플릿은 Java 후위 완성에서 빠지고, 후위 완성을 끄면 아무것도 나오지 않는다.
- `test/settings-editor-general-layout.test.js`: 두 모드의 상자, 목록, 트리와 코드 칸의 위아래, 첫 묶음 줄, 상자 가로 자리, 설명과 Before, After 자리가 원본과 1.5px 안이다.
- `test/desktop-settings-catalog.test.js`: 두 모드 트리 순서에 새 페이지가 있다.
- `test/desktop-workbench-auto-import.test.js`: 페이지를 401까지 내리고 목록 줄을 누르면, 다시 그리는 동안 페이지가 비워져도 401로 돌아온다.
- 오프라인 시험 전체: 4,965개 중 4,625개 통과, 338개 건너뜀, 2개 실패. 실패 둘은 전부터 있던 Project Space 관찰 시험이다.

## 남은 차이

- Rocketbrain 후위 완성은 Java 여섯 개뿐이다. TypeScript, JavaScript, Kotlin, Groovy, SQL 템플릿과 나머지 Java 템플릿은 동작하지 않는다.
- Add, Edit, Duplicate로 템플릿을 만들거나 고칠 수 없다. 원본은 Add를 쓸 수 있고 줄을 고르면 Edit와 Duplicate가 켜진다.
- 원본 코드 칸은 편집기이고 원본은 템플릿을 쓸 수 있는 자리를 깜박이는 사각형으로 보인다. Rocketbrain 코드 칸은 읽기 전용 줄 목록이다.
- 템플릿 확장 키는 Rocketbrain 완성 목록의 수락 키를 따른다.

## 설치본 결과

CI 실행 49063182671(커밋 720c1c43)의 산출물을 `_local/candidates-258/qa-install-02580`에 설치했다(설치 파일 SHA-256 da94ec0d…f1b, 제품 0.258.0, 확장 0.305.117). 프로필 s109에 시험용 Java 엔진 경로만 넣고 확인했다.

- IntelliJ IDEA 모드: Enable postfix completion 59.5, Show postfix completions as command completions 88.5, Expand templates with 124.5, 목록 칸 143–585이다. 쓸 수 있는 줄은 Java의 for, if, nn, not, null, var 여섯 개다.
- if 줄을 누르니 설명과 Before `expr.if`, After `if (expr)`가 나왔다. Space로 끄니 Java 묶음 상자가 반쯤 켜짐으로 바뀌었고, Apply하니 `"rocketbrain.java.postfixDisabled": ["if"]`가 들어갔다.
- `Postfix.java`에서 `ready.`를 치니 완성 목록에 Rocketbrain의 `.for`, `.nn`, `.not`, `.null`, `.var`가 있고 `.if`는 없었다.
- Enable postfix completion을 끄니 아래 두 줄이 비활성이 됐고, Apply하니 `"rocketbrain.java.postfixCompletion": false`가 들어갔다. 이때 `ready.` 뒤에 Rocketbrain 템플릿은 하나도 나오지 않았다.
- DataGrip 모드: Enable postfix completion 59.5, Expand templates with 95.5, 목록 칸 114–585, SQL 묶음 한 개와 줄 다섯 개다.
- Auto Import 페이지를 401까지 내리고 목록 줄을 누르니 그 줄이 골라지고 페이지는 401에 남았다. 0.257.0의 결함이 고쳐졌다.
- 남은 차이: Java 엔진(jdtls)이 자기 후위 완성으로 `assert`, `cast`, `else`, `if`, `not`, `par`, `var`, `while`을 따로 낸다. 이 후보는 이 페이지의 상자나 Enable postfix completion과 상관없이 나온다. 다음 단위에서 고친다.
