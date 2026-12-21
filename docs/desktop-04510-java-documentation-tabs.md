# Desktop 0.451.0: Java 모드 Documentation 도구 창의 탭과 메뉴

Java 모드의 Documentation 도구 창도 DataGrip 모드처럼 원본의 탭과 메뉴를 갖게 했다.

- 머리줄 단추는 Back과 Forward다. 그 옆에는 Options(⋮)와 Hide가 있다.
- 도구 창 안의 첫 줄에는 탭만 있다. 따라가는 탭은 `* first`처럼 이름 앞에 `*`가 붙는다. 고정한 탭은 `*` 없이 그 앞에 선다.
- Options 메뉴, 머리줄 메뉴, 탭 메뉴가 0.450.0의 DataGrip 모드와 같은 행을 같은 조건으로 보여 준다.
- Auto-Update from Source는 처음부터 켜져 있다. 켜져 있으면 도구 창이 보이는 동안 캐럿을 따라 `*` 탭의 내용이 바뀐다.

전에는 Java 모드 Documentation 도구 창에 페이지 하나만 있었다. 탭도, 기록도, Back과 Forward도 없었다. 메뉴는 원본 기록이 없는 Rocketbrain 메뉴였다. 소스를 고치면 페이지가 지워졌다.

## 원본에서 본 것

0.450.0을 만들 때 IntelliJ IDEA 2026.3에서 본 것이다. 자세한 행과 순서는 [desktop-04500-documentation-window-menus.md](desktop-04500-documentation-window-menus.md)에 있다.

- Dates.java의 `first`에 캐럿을 두고 Ctrl+Q를 두 번 누르자 오른쪽 Documentation 도구 창에 `* first` 탭이 열렸다.
- 탭 메뉴의 Keep This Documentation을 누르자 `* first`가 `first`로 바뀌었다.
- `second`에서 Ctrl+Q를 두 번 누르자 `first` 뒤에 `* second` 탭이 새로 생겼다.
- 탭 하나일 때와 둘일 때 Options, 머리줄, 탭 메뉴의 행이 DataGrip 2026.3과 같았다.
- `* second`의 Close All Tabs를 누르자 두 탭이 닫히고 Documentation 도구 창이 사라졌다.

## 바뀐 것

- src/documentation-tabs.js (새 파일)
  - 0.450.0에서 src/db/sql-documentation-vscode.js 안에 있던 탭 모델을 떼어 냈다. 두 모드가 같이 쓴다.
  - 고정한 탭과 따라가는 탭, 따라가는 탭의 기록, Keep, Close Tab, Close Other Tabs, Close All, Select Next Tab, Select Previous Tab, 탭 메뉴 요청, 컨텍스트 키 알림, 마지막 탭이 닫힐 때 도구 창 닫기가 들어 있다.
  - 탭 줄의 HTML, 스타일, 스크립트도 여기 있다. 컨텍스트 키 이름의 앞부분은 쓰는 쪽이 정한다.
- src/db/sql-documentation-vscode.js
  - 위 모듈을 쓰게 바꿨다. 동작은 0.450.0과 같다.
  - 탭 이름은 캐럿이 걸친 낱말 전체다. 전에는 캐럿 뒤쪽만 잘라 `people` 가운데에 캐럿이 있으면 `* eople`이 됐다.
- src/java/code-information.js
  - 정보 페이지를 스타일, 본문, 전체 HTML로 나눴다. Documentation 도구 창이 스타일과 본문을 다시 쓴다. Signatures 창의 HTML은 그대로다.
- src/java/code-information-vscode.js
  - Ctrl+Q 두 번으로 연 페이지가 탭이 된다. 탭 이름은 캐럿이 걸친 낱말이다.
  - Back, Forward, Keep This Documentation, Close Tab, Close All Tabs, Close Other Tabs, Select Next Tab, Select Previous Tab, Auto-Update from Source 명령을 더했다.
  - Auto-Update from Source가 켜져 있고 도구 창이 보이면, 캐럿이 멈춘 곳의 문서를 JDT에 물어 `*` 탭에 넣는다.
  - 소스를 고쳐도 열린 페이지는 남는다.
  - 뷰는 탭 줄 스크립트 하나만 실행한다. 스크립트는 페이지마다 새 nonce를 쓴다. 문서 본문은 전처럼 이스케이프한 글자다.
- desktop/workbench/rocketbrainToolWindowLayouts.ts
  - Documentation 메뉴 세 개를 접두어를 받아 만드는 함수로 바꿨다. Java 모드에 `rocketbrain.java.documentation`으로, DataGrip 모드에 `rocketbrain.sql.documentation`으로 넣었다.
  - 행이 부르는 명령, 체크 키, 켜짐 키, 보임 키를 행 목록마다 붙일 수 있게 했다. 도구 창 이름마다 두던 Documentation의 표는 뺐다.
- desktop/workbench/rocketbrainTitlebar.ts
  - 뷰가 여는 탭 메뉴와 뷰가 자기 도구 창을 닫는 명령이 지금 모드의 Documentation 도구 창을 고른다. 전에는 DataGrip 모드 것만 골랐다.
- package.json
  - Java 모드 명령 아홉 개, 머리줄의 Back과 Forward, `rocketbrain.java.documentationAutoUpdate` 설정(기본값 true)을 더했다.

## 원본과 다른 점과 내가 정한 것

- 0.450.0 문서의 "원본과 다른 점과 내가 정한 것"이 Java 모드에도 그대로 맞는다. 탭을 도구 창 안 첫 줄에 그리는 것, 오른쪽 단추가 탭을 먼저 고르는 것, 꺼 둔 행들, 단축키를 적지 않은 것, Show Hidden Tabs가 없는 것이다.
- 원본의 탭 이름은 해석한 요소의 이름이다. 우리는 캐럿이 걸친 낱말을 쓴다. 메서드 호출이나 필드 이름에서는 같다.
- Auto-Update from Source는 캐럿이 400ms 멈춘 뒤에 문서를 묻는다. 이 시간은 내가 정했다. 원본에서 잰 값이 아니다.
- 소스를 고쳐도 페이지를 남기는 것은 DataGrip 모드와 맞춘 것이다. IntelliJ IDEA에서 고친 뒤의 모습은 따로 보지 않았다.
- Java 모드에는 F4로 소스로 가는 동작이 없다. 전에도 없었다.

## 0.449.0 설치본에서 고친 것

- 0.448.0까지 쓰던 프로필에 사용자 배치가 저장돼 있으면 Documentation 도구 창이 여전히 아래 패널에 열렸다. 저장된 배치를 되살릴 때는 Documentation을 오른쪽으로 옮기는 단계를 거치지 않았기 때문이다. 이제 이 코드로 처음 시작할 때 두 모드의 저장된 배치에서 Documentation 자리를 한 번 오른쪽으로 바꾼다. 그 뒤에 사용자가 옮긴 자리는 그대로 둔다. (desktop/workbench/rocketbrainToolWindowLayouts.ts, rocketbrainTitlebar.ts)
- Java 모드에서 두 번째 Ctrl+Q가 Documentation 도구 창을 열지 못하고 값 창을 다시 띄웠다. 편집기는 Ctrl+Q가 눌리는 순간 값 창을 닫는다. 키를 풀이할 때는 `editorHoverVisible`이 이미 거짓이어서 첫 번째 Ctrl+Q 명령이 다시 불렸다. 이제 작업대가 키가 내려가는 순간 값 창이 떠 있었는지를 `rocketbrain.hoverOnKey`에 잠깐 적어 두고, 키 바인딩이 이 키를 함께 본다. DataGrip 모드 SQL 편집기의 값 창도 같은 길을 쓰므로 같이 바꿨다. (desktop/workbench/rocketbrainTitlebar.ts, desktop/keyboard-defaults.cjs)

## 시험

- test/code-information-popup.test.js
  - Ctrl+Q 두 번으로 `* void` 탭이 열리고, Keep 뒤에 `void`가 되고, 다음 요청이 `* call` 탭을 새로 여는 것을 본다.
  - Select Previous Tab, 탭 고르기, Auto-Update로 `* Item`이 되는 것, Back, Auto-Update를 끈 뒤 따라가지 않는 것, Close Other Tabs, 마지막 Close Tab이 도구 창을 닫는 것을 본다.
  - 스크립트가 nonce를 쓴 탭 줄 하나뿐이고 문서가 이스케이프된 것을 본다. 소스를 고쳐도 페이지가 남는 것을 본다.
  - Auto-Update 설정을 끈 채 시작하면 꺼져 있는 것을 본다.
- test/desktop-documentation-window-menus.test.js
  - Java 모드에서 탭이 둘일 때의 탭 메뉴 행과 순서, Close All Tabs가 Java 명령을 부르는 것, Java 모드 도구 창이 닫히는 것을 본다.
  - Java 머리줄이 Back과 Forward뿐인 것, 명령 제목, Auto-Update 기본값을 본다.
  - Documentation을 아래에 둔 채 저장된 배치가 한 번 오른쪽으로 옮겨지고, 그 뒤 사용자가 아래로 옮긴 자리는 남는 것을 본다.
  - 값 창이 떠 있을 때 Ctrl+Q가 내려가면 `rocketbrain.hoverOnKey`가 잠깐 참이 되는 것과, 네 Ctrl+Q 바인딩이 이 키를 보는 것을 본다.
- test/desktop-keyboard-defaults.test.js: DataGrip 모드 SQL Ctrl+Q 바인딩이 `rocketbrain.hoverOnKey`를 보는 것으로 고쳤다.
- test/sql-documentation.test.js: 탭 이름이 낱말 전체(`* people`)인 것으로 고쳤다. 나머지는 0.450.0과 같다.

## 설치본 결과

0.451.0 설치본을 받아 설치하고 눌러 봤다(2026-12-21).

- Java 모드(qa-0306/again의 Calc.java): add에서 첫 Ctrl+Q는 값 창을 띄웠고, 두 번째 Ctrl+Q는 오른쪽에 Documentation 도구 창과 `* add` 탭을 열었다. 0.449.0 설치본에서 듣지 않던 두 번째 Ctrl+Q가 고쳐졌다.
- twice와 String을 차례로 누르자 `*` 탭이 `* twice`, `* String`으로 따라왔고, Back을 누르자 `* twice`로 돌아갔다.
- 탭 메뉴와 Options 메뉴의 행과 순서는 탭 하나일 때 기록한 원본과 같았다. Keep This Documentation은 `* add`를 `add`로 바꿨다. twice에서 Ctrl+Q를 두 번 누르면 `add` 뒤에 `* twice`가 있었다. ×는 그 탭만 닫았고, Close All은 탭을 닫고 도구 창을 숨겼다.
- 저장된 배치: 도구 창을 Move to로 아래 패널에 옮기고 옮김 표시를 지운 뒤 다시 시작했다. Documentation이 오른쪽 막대로 돌아왔다. 예전 버전이 저장한 배치를 흉내 낸 것이다.
- 원본과 다른 점: Keep This Documentation 뒤에 캐럿만 옮겨도 새 `*` 탭이 열렸다. IntelliJ IDEA 2026.3에서 다시 보니, 남겨 둔 탭만 있을 때는 캐럿을 옮겨도 새 탭이 열리지 않고 Ctrl+Q를 두 번 눌러야 열린다. 0.452.0에서 고친다.
- 원본과 다른 점: `*` 탭이 보일 때 Ctrl+Q를 누르면 원본은 값 창 없이 포커스를 도구 창으로 옮긴다. 우리는 값 창을 다시 띄운다. 0.453.0에서 고친다.
- 원본과 다른 점: 페이지의 글이 값 창과 다르다. 값 창은 `Calc`와 선언을 보여 주지만, 도구 창에는 `int demo.Calc.add(int a, int b)`와 `Source: *mvn-tests*`처럼 서식 기호가 그대로 나온다. String의 문서에도 백틱이 그대로 보인다. 다음 버전들에서 값 창과 같게 한다.
- 주 메뉴의 켜진 행은 Java 425개(꺼짐 102), Database 257개(꺼짐 63)다. 두 모드를 합친 켜진 행은 678개로, 원본 메뉴 행 841개의 80.6%다.
