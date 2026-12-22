# Desktop 0.485.0: 편집기의 키와 Type Info

원본 키맵에 있는 키를 하나씩 우리 앱의 실제 상태와 대조했다. 편집기에서 아무 일도 하지 않던 키와, Code OSS의 다른 기능이 남아 있던 키를 원본대로 바꿨다. Type Info(Ctrl+Shift+P)는 Java와 SQL 모두 원본과 같은 모양으로 새로 만들었다.

## 대조한 방법

IntelliJ IDEA 2026.3의 키 578개와 DataGrip 2026.3의 키 594개를 원본에서 읽어 두었다. 설치한 0.484.0에서 묶인 키 775개와, Java 편집기·SQL 콘솔·Project·Database Explorer에 초점이 있을 때의 컨텍스트 값을 읽어, 키마다 실제로 실행될 명령을 계산했다. 원본 주 메뉴에서 켜져 있고 키가 적힌 줄(Java 149, Database 86)도 같은 방법으로 맞춰 봤다.

- 원본에 없는 키는 우리 쪽에 남아 있지 않다.
- 어느 화면에도 묶이지 않은 원본 키는 IntelliJ 30개, DataGrip 32개다. 커밋 창과 결과 표처럼 창이 직접 받는 키가 여기에 들어 있다. 다이어그램, 이미지, AI, XPath, Kotlin 전용 키는 세지 않았다.
- Project와 Database Explorer의 줄에서 듣는 키는 고른 줄에 따라 달라서 이 버전에서 다루지 않았다.

## 원본에서 본 것

2026-12-23, IntelliJ IDEA의 ps-observe와 DataGrip의 grid-observe에서 눌렀다.

| 키 | 원본 | 0.484.0 |
| --- | --- | --- |
| Ctrl+Up, Ctrl+Down | 화면만 한 줄 움직인다. 커서는 화면 밖으로 나가도 그대로다 | 아무 일도 없다 |
| Ctrl+M | 커서가 있는 줄을 화면 위에서 3분의 1 자리에 놓는다 | Tab 키의 뜻이 바뀐다 |
| Ctrl+L | 다음 찾기(F3과 같다) | 줄을 선택한다 |
| Ctrl+Enter(Split Line) | Enter를 친 것과 같고 커서는 있던 자리에 남는다 | 아무 일도 없다 |
| F4 | 커서 자리 이름의 선언으로 간다. 선언 위에서는 그대로다 | 아무 일도 없다 |
| Ctrl+Shift+F8 | 중단점이 없는 줄에서는 Breakpoints 창이 열린다 | 아무 일도 없다 |
| Alt+Page Up | 주 도구 모음의 프로젝트 단추로 간다. 화살표와 Tab으로 옮기고 Escape로 편집기에 돌아온다 | 아무 일도 없다 |
| Alt+Page Down | 상태 표시줄의 커서 위치로 간다. 화살표는 끝에서 처음으로 돈다 | 아무 일도 없다 |
| Shift+Alt+G | 선택이 없으면 커서가 줄 끝으로 간다 | 아무 일도 없다 |
| Ctrl+Shift+\ | Search Everywhere가 `/url `로 열린다 | 아무 일도 없다 |
| DataGrip Ctrl+Shift+S(콘솔) | Copy 창. 이름은 console_17.sql, 디렉터리는 사용자 홈 | 아무 일도 없다 |
| DataGrip Ctrl+Alt+Shift+S(콘솔) | Data Sources and Drivers가 콘솔의 데이터 소스를 고른 채 열린다 | 아무 일도 없다 |
| DataGrip Ctrl+Shift+F10(콘솔) | 그 데이터 소스의 콘솔 목록 | 아무 일도 없다 |

DataGrip의 Ctrl+Shift+Q(Query Console)와 Ctrl+Alt+Shift+Q(Query File…)는 파일을 만들기 때문에 누르지 않았다. 콘솔이 앞에 있을 때 File ▸ New에서 켜져 있고 이 키가 적혀 있다. Alt+2는 Agent Sessions가 없는 IntelliJ IDEA에서 View ▸ Tool Windows ▸ Bookmarks의 키다. 0.216.0에서 Agent Sessions의 키로 보고 뺀 것을 되돌렸다.

### Type Info

- 커서를 둘러싼 식이 둘 이상이면 "Expressions" 목록이 작은 식부터 나온다. 고르면 그 식이 선택되고 위에 타입이 나온다. 식이 하나면 바로 나온다. 선택한 것이 식 하나와 꼭 맞으면 목록 없이 그 타입이 나온다.
- 목록은 식의 첫 줄을 100자까지 보이고, 남은 것이 있으면 ` ...`을 붙인다.
- 이름이나 닫는 괄호 바로 뒤의 커서는 그 식에 있는 것으로 친다.
- 식이 없으면 Java는 "No expression found", SQL은 "No SQL expression found"가 빨갛게 나온다.
- Java: `Stream<String>`처럼 짧은 이름과 타입 인자를 쓴다. 람다와 메서드 참조는 `Predicate<String>`처럼 함수형 인터페이스, 클래스 이름은 `<unknown>`, 값이 없는 호출은 `void`, `List<?>`의 값은 `List<capture of ?>`다. 이름 없는 클래스 안에서는 바깥 식까지 목록에 든다. 40자리쯤에서 봤다.
- SQL: 표와 질의는 `(id:integer, label:text)`, 별칭이 있으면 `c(id:integer, label:text)`, 없는 표는 `nowhere()`, 모르는 것은 `unknown`, NULL은 `<null>`이다. `from … where …`도 목록에 든다. 산술은 왼쪽 값의 타입, 비교는 SQLite에서 integer, MySQL에서 tinyint이고, AND와 CASE는 unknown이다. SQLite 콘솔에서 식과 함수 170개쯤, MySQL 파일에서 32개를 봤다.

## 바뀐 것

- desktop/keyboard-defaults.cjs: 위 키들. Code OSS의 줄 선택(Ctrl+L), Tab 초점 이동(Ctrl+M), 접근성 도움말(Alt+F1), 들여쓰기(Ctrl+[와 Ctrl+]), 문맥 메뉴(Shift+F10), 열 선택(Ctrl+Alt+Shift+화살표)은 키에서 뺐다.
- desktop/workbench/rocketbrainMenuCommands.ts: Scroll to Center, Split Line, 주 도구 모음과 상태 표시줄의 초점과 화살표 이동, Endpoint….
- desktop/workbench/rocketbrainSearchEverywhere.ts, src/navigation.js, src/java/spring.js: `/url`이 프로젝트의 엔드포인트를 찾는다. `/system `처럼 빈칸까지 친 명령은 그 명령의 줄만 보인다.
- desktop/workbench/rocketbrainDebugConnect.ts: 줄에 중단점이 있으면 고치고, 없으면 Breakpoints 창을 연다.
- src/declaration-or-usages.js: 편집기의 Jump to Source.
- runtime/java-inspections/Types.java, Inspector.java, src/inspections/java-inspector.js, java-live.js: Java 식의 타입. 검사기가 이미 읽는 구문 트리에서 구한다.
- src/db/sql-type-hint.js: SQL 식의 목록과 타입. 열은 콘솔이나 연결의 카탈로그에서, 데이터 소스가 없는 파일은 DDL Data Source에서 읽는다.
- src/type-info.js, desktop/workbench/rocketbrainUsagesPopup.ts, rocketbrainWorkbench.css: 두 언어가 함께 쓰는 목록, 선택, 말풍선. 앞서 있던 SQL 설명 팝업(src/db/sql-type-info.js)은 지웠다.
- src/db/datagrip-files-vscode.js, src/db/connection-profiles-vscode.js, src/database-workbench.js: 편집기에서 만드는 콘솔, 콘솔 목록, Data Sources and Drivers가 Database Explorer에서 고른 것이 아니라 편집기의 데이터 소스를 따른다. 콘솔의 Save As….
- desktop/workbench/rocketbrainTitlebarMenu.ts: Type Info, Endpoint…, Query Console, Jump to Query Console… 줄이 같은 명령을 쓴다.

## 정한 것

- 원본에 라이선스가 없어 `/url`의 결과 줄을 볼 수 없었다. 우리 줄은 심볼과 같은 모양이고, 낱말이 없으면 모두 보인다.
- 원본에서 눌러 본 것은 SQLite와 MySQL이다. 다른 방언은 정수(`integer`)만 Generic SQL에서 봤고, 소수는 numeric, 글자는 varchar, 참거짓은 boolean으로 적는다. 목록에 없는 함수는 unknown이다.
- MySQL의 `cast(1 as signed)`는 원본에서 빈 말풍선이 나온다. 우리는 signed라고 적는다.
- 원본은 식을 고른 뒤에도 커서가 식 가운데에 남는다. 이 편집기는 선택의 끝에만 커서를 둘 수 있어, 가까운 끝에 둔다.

## 남은 것

- 원본의 Enter는 SQL 문자열을 `||`로, 주석을 `-- `로 잇는다. 우리 Enter와 Split Line은 줄만 나눈다.
- Recent Tests(Ctrl+Shift+;), Toggle Rendered View(Ctrl+Alt+Q), Inspect Code with Editor Settings(Shift+Alt+I), Sync Changes(Ctrl+Shift+O), 바뀐 줄을 다른 체인지리스트로 옮기기(Shift+Alt+M)는 아직 없다.
- Project와 Database Explorer의 줄에서 듣는 키.
- Kotlin의 Type Info는 설명 팝업 그대로다.

## 설치본 결과

0.485.0 설치본을 받아 설치하고 눌러 봤다(2026-12-23).

- Java 편집기에서 하나씩 눌렀다. Ctrl+↓를 세 번 누르자 화면만 세 줄 움직이고 커서는 63행에 남았다. Ctrl+M은 63행을 31줄 가운데 11번째 자리에 놓았다. Ctrl+Enter는 줄을 나누고 커서를 남겼다. Shift+Alt+G는 줄 끝으로 갔다.
- `level` 위에서 F4를 누르자 선언으로 갔고, 다시 누르면 그대로였다. Ctrl+L과 Ctrl+Shift+L은 다음과 이전 결과로 갔다.
- 중단점이 없는 줄의 Ctrl+Shift+F8은 Breakpoints 창을, 있는 줄에서는 그 중단점을 고치는 칸을 열었다. 이 칸은 아직 Code OSS의 모양이다.
- Alt+Page Up은 프로젝트 단추, Alt+Page Down은 커서 위치에 초점을 뒀고, 화살표로 옮겨 가고 Escape로 편집기에 돌아왔다.
- Ctrl+Shift+\는 Search Everywhere를 `/url `로 열었다. 시험용 컨트롤러의 `GET /lamps`와 `POST /lamps/on`이 나왔고, `on`을 치자 하나만 남아 Enter로 그 메서드에 갔다.
- Alt+2는 Bookmarks를 열었다.
- Type Info: `w -> w.length() > 4` 안에서 원본과 같은 여섯 줄이 나왔고, 람다를 고르자 그 식이 선택되고 `Predicate<String>`이 나왔다. 선택한 채 다시 누르면 목록 없이 나왔다. `things`는 `List<capture of ?>`, `println`은 `void`, for의 변수 선언에서는 "No expression found"였다.
- second.sqlite 콘솔의 `select c.id, upper(label) from crate c;`에서 `c`는 `c(id:integer, label:text)`, `c.id`는 integer, `upper(label)`은 text였다.
- Database Explorer에서 Demo SQLite를 골라 둔 채 second.sqlite 콘솔에서 눌렀다. Ctrl+Shift+Q는 second.sqlite의 새 콘솔을 만들었고, Ctrl+Alt+Shift+S는 second.sqlite가 골라진 창을, Ctrl+Shift+F10은 그 콘솔 목록을, Ctrl+Alt+Shift+Q는 New Query File 창을, Alt+5는 Debug를 열었다.
- Ctrl+Shift+S는 사용자 홈을 디렉터리로 한 Copy 창을 열었다. 다만 첫 줄의 "Copy file" 뒤에 원본 파일이 아니라 복사될 자리의 경로가 나왔다. 0.486.0에서 고친다.
- 다시 센 대조표: 어디에도 묶이지 않은 원본 키는 IntelliJ 28개, DataGrip 31개다. 원본 메뉴에서 켜져 있고 키가 적힌 줄 가운데 편집기에서 비는 것은 Kotlin 변환, 원본의 XPath 검색처럼 파일 종류나 선택이 있어야 하는 것만 남았다.
- 메뉴에서 없어진 줄은 없다. View ▸ Tool Windows의 SQL Generator 줄은 그 창이 열려 있을 때만 나오고 원본에서 기록한 목록에도 없는데 지금까지 함께 셌다. 이번부터 빼서 0.484.0보다 하나 적다.
- 주 메뉴의 켜진 행은 Java 425개(꺼짐 102), Database 253개(꺼짐 68)다. 두 모드를 합친 켜진 행은 674개로, 원본 메뉴 행 841개의 80.1%다.
