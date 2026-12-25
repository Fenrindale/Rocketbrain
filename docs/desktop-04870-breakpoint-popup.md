# Desktop 0.487.0: 중단점 팝업과 Java 완성

중단점을 오른쪽 클릭하거나 그 줄에서 Ctrl+Shift+F8을 누르면, IntelliJ IDEA처럼 중단점 아이콘 아래에 작은 창이 열린다. 여기서 켜고 끄기, 멈출지, 조건, 기록할 것을 바꾼다. 앞서는 Code OSS의 메뉴와 편집 칸이 나왔다.

## 원본에서 본 것

IntelliJ IDEA 2026.3, 2026-12-23, ps-observe의 Dates.java 12행에 중단점을 두었다가 지웠다.

- 오른쪽 클릭과 Ctrl+Shift+F8이 같은 창을 연다. 아이콘 아래에 화살표가 붙고, 폭은 426이다. 제목 Line breakpoint, Enabled, Suspend: All/Thread, Condition:, 왼쪽 아래 More (Ctrl+Shift+F8), 오른쪽 아래 Done이 있고, 초점은 Condition에 있다.
- Suspend를 끄면 All과 Thread가 흐려지고 Log: "Breakpoint hit" message, Stack trace, Evaluate and log:, Remove once hit이 아래로 나온다. Suspend를 다시 켜도 남는다. 아이콘은 노란색이 된다.
- 바꾼 것은 바로 적용된다. Condition에서 Enter를 누르면 Done과 같고 커서가 편집기로 돌아온다. Escape나 바깥을 누르면 닫힌다.
- More나 Ctrl+Shift+F8을 한 번 더 누르면 Breakpoints 창이 열린다.
- 조건이 있는 중단점도 클릭하면 묻지 않고 지워진다. 같은 줄에 다시 두면 제목 옆에 Restore previous breakpoint가 나온다.

## 바뀐 것

- desktop/workbench/rocketbrainDebugDialogs.ts `showDebugPointPopup`: 창과 그 규칙. 저장은 Breakpoints 창과 같은 길을 쓴다.
- desktop/workbench/rocketbrainDebugConnect.ts: 여백의 중단점 오른쪽 클릭, Ctrl+Shift+F8, 조건이 있는 중단점을 클릭해 지우기, 지운 중단점 기억하기(앱을 켜 둔 동안).
- desktop/workbench/rocketbrainWorkbench.css: 모양.

## 정한 것

- 디버거는 기록을 남긴 중단점에서 멈추지 않는다. 그래서 Suspend를 끄면 "Breakpoint hit" message가 켜지고, 기록할 것이 없으면 Suspend가 켜진다. Breakpoints 창과 같다.
- All과 Thread는 고를 수 없다. Stack trace도 표시만 한다. 늘 모든 스레드가 멈춘다고 적었는데 틀렸다. 나중에 재어 보니 걸린 스레드만 멈췄다. 0.496.0부터 고를 수 있다.
- Restore previous breakpoint는 조건, 횟수, 기록할 것을 되돌린다.

## 남은 것

- 조건이 있는 중단점과 멈추지 않는 중단점의 아이콘은 Code OSS의 것이다.
- Oracle 디버거의 중단점은 앞의 방법 그대로다.

## 0.486.0 설치본에서 고친 것

- Java 편집기의 완성 목록에서 Enter와 Tab이 항목을 넣지 못했다. 2026-12-05에 넣은 우리 수정이 고른 항목을 `item.completion`에서 찾았는데 실제 자리는 `item.item.completion`이다. 오류가 나고 목록만 남았다. 시험의 가짜 편집기도 같은 잘못된 모양이어서 통과했다. 둘 다 고쳤다(desktop/java-completion-acceptance.cjs).
- 완성한 호출의 괄호에 매개변수 이름을 채워 넣지 않는다. 원본처럼 비워 두고 커서를 그 안에 둔다(src/java/runtime.js). 1초 뒤 커서가 그대로면 Parameter Info가 열린다(src/java/jdt-completion-acceptance.js).
- 문자열과 주석 안에서 친 여는 괄호는 닫히지 않는다. 원본에서 Java 30가지, SQLite 27가지를 봤다(src/typed-pairs.js).
- 낱말이나 숫자 바로 뒤에서 친 따옴표도 닫힌다. 원본은 뒤에 이름이나 괄호, 점이 이어질 때만 닫지 않는다(desktop/workbench/rocketbrainSmartKeysJava.ts `typedQuote`).
- `{`나 `<`를 친 뒤 확장에 커서가 한 칸 뒤로 알려지던 것을 고쳤다(desktop/workbench/rocketbrainSmartKeys.ts).
- 줄의 첫 글자 앞에서 Enter를 눌렀을 때 윗줄의 들여쓰기는 그대로 지운다. 원본은 남겨 두었다가 저장할 때 지우므로 저장한 파일은 같다. 고친 줄의 끝 공백을 저장할 때 지우는 일은 아직 없다.

원본에서 완성을 받아들이는 74가지를 더 봤다. 다음 버전에서 맞출 것: 후보가 하나뿐이면 Ctrl+Space가 바로 넣는다. Ctrl+Space로 연 목록에서는 `.` `,` `;` `(` `)` `=` 공백도 항목을 넣는다. Tab은 뒤의 괄호까지 바꾼다. `while`, `for`, `try`는 괄호와 블록을 함께 넣는다. 목록의 순서도 다르다.

## 설치본 결과

0.487.0 설치본을 받아 설치하고 눌러 봤다(2026-12-23).

- Java 편집기에서 `name.sub`까지 치고 목록의 항목을 Enter, Tab, 화살표와 Enter로 넣었다. 셋 다 들어갔고 커서는 빈 괄호 안에 섰다. 1초 뒤 `substring(int beginIndex)`를 보이는 Parameter Info가 열렸다. 인자가 없는 `trim()`은 괄호 뒤에 커서를 두고 창을 열지 않았다. Ctrl+Z 한 번이 넣은 것을 되돌렸다. `ArrayList`는 import도 함께 들어갔다.
- 중단점 오른쪽 클릭과 Ctrl+Shift+F8이 아이콘 아래에 같은 창을 열었다. 조건을 쓰고 Enter를 누르자 저장되고 커서가 편집기로 돌아왔다. Suspend를 끄자 Log 줄이 나오고 "Breakpoint hit" message가 켜졌고, 다시 켜자 꺼졌다. More와 두 번째 Ctrl+Shift+F8은 Breakpoints 창을 열었다.
- 조건이 있는 중단점을 Ctrl+F8로 지우고 같은 줄에 다시 두자 Restore previous breakpoint가 나왔고, 누르자 조건이 돌아왔다.
- **조건이 있는 중단점은 클릭으로 지워지지 않는다.** 우리 코드가 앞선 신호를 막아 클릭이 오지 않는다. Ctrl+F8로는 지워진다. 0.488.0에서 고친다.
- 창이 열린 채 Code OSS의 "Click to add a breakpoint" 말풍선이 뒤에 남는다. 0.488.0에서 고친다.
- 괄호와 따옴표를 원본에서 본 124가지로 견줬다. 문자열과 주석 안에서는 닫히지 않는다. 낱말 뒤의 따옴표도 닫힌다. 다른 것은 바로 앞이나 뒤에 다른 문자열이 붙어 있을 때(Java 7가지, SQL 8가지)와 `+` 앞의 `{`다.
- `{`나 `<`를 친 뒤 확장에 알려지는 커서는 아직 한 칸 뒤다. 표시를 미는 설정이 원인이 아니었다. Code OSS가 커서 자리에 넣은 글의 중간 상태만 알리고 바로잡지 않는다. 다음 글자는 제자리에 들어간다. 0.488.0에서 고친다.
- 주 메뉴의 켜진 행은 Java 425개(꺼짐 102), Database 253개(꺼짐 68)다. 두 모드를 합친 켜진 행은 674개로, 원본 메뉴 행 841개의 80.1%다.
