# Desktop 0.493.0: 점 두 개로 부르는 명령, 클래스 서명 바꾸기

Java 코드 뒤에 점을 두 번 찍으면 그 자리에서 할 수 있는 일이 자동 완성 목록에 나온다. IntelliJ IDEA의 명령 완성이다. 클래스 이름에서 Ctrl+F6을 누르면 타입 매개변수를 바꾸는 Change Class Signature 창이 열린다.

## 원본에서 본 것

IntelliJ IDEA 2026.3에서 시험용 파일에 직접 쳐 보고 적었다(2026-12-23). 파일은 메모리에서만 바꾸고 매번 되돌렸다.

- `..`을 치면 명령 목록이 바로 열린다. `.` 하나만 치면 멤버 뒤에 "Commands"라는 머리글과 함께 섞여 나온다. 멤버가 없는 자리(빈 줄, 닫는 중괄호 뒤, 이름을 짓는 자리)에서는 점 하나로도 열린다.
- 점 뒤에 친 글자로 거른다. `..ren`이면 Rename이 남는다. 명령의 다른 이름으로도 찾고, 그때는 줄에 `Tag: 'File Structure'`처럼 찾은 이름이 붙는다.
- 줄에는 전구, 이름, 회색 괄호에 든 단축키가 있다. 목록 옆 창에는 명령이 다룰 코드나 만들 코드가 나온다.
- 순서는 고치기와 의도, 주석, Generate, Reformat code, Rename, Surround with, Change signature, Go to declaration, 그리고 나머지다. 마지막에 접미사 템플릿이 온다. 어떤 명령이 나오는지는 커서 앞의 코드에 따라 다르다. 스물네 자리에서 목록을 적었다.
- 마지막 매개변수의 타입 뒤에서 점 두 개를 치면 첫 줄에 `.`과 "(varargs)"가 나오고, 고르면 점 세 개가 된다.
- Enter를 누르면 점과 거른 글자가 사라지고 명령이 그 자리에서 실행된다. 주석은 커서 앞의 이름, 문장, 블록을 감싼다. `Surround with 'if'`는 `if () {`를 만들고 커서를 괄호 안에 둔다. Generate의 All-Args와 No-Args Constructor는 창 없이 바로 쓰고, 나머지는 Alt+Insert와 같은 창을 연다.
- 클래스 이름의 Ctrl+F6: "Change Class Signature" 창. 타입 매개변수의 이름과 Extends를 적는 표가 있고, 새 줄을 넣으면 Default Value 칸이 생긴다.
- F11은 숫자가 붙은 북마크도 지운다.
- Alt+Home과 Select In의 Navigation Bar는 열려 있는 파일의 칸으로 가고, 그 칸의 목록이 함께 열린다. Escape 한 번에 목록이, 두 번째에 막대가 닫힌다.
- Structure 창에서도 Alt+F1이 Select In 목록을 연다.
- 디스크에서 읽기 전용인 파일에 점을 치면 목록 대신 "Clear Read-Only Status" 창이 뜬다. 라이브러리 소스처럼 바꿀 수 없는 파일에서는 글이 바뀌지 않고, 커서 자리에 작은 입력 칸이 생기며 머리글 없는 목록에 탐색 명령만 나온다(Show usages, Go to declaration, Go to super method, Parameter info, Copy reference, Add Logpoint).
- 0.493을 만든 뒤 56자리를 더 쳐 보고 목록을 적었다(선언하는 이름, 타입 낱말, 화살표 case, 문장 끝 뒤의 템플릿, Delete element가 가져가는 범위). 고른 것은 없다. Rocketbrain과 다른 자리는 "남은 것"에 있다.

## 바뀐 것

- src/java/command-completion.js와 command-completion-vscode.js: 점을 찾아 그 자리가 어떤 코드인지 가리고, 명령을 고르고 거른다. 주석, 삭제, 감싸기, Generate는 여기서 편집을 만들고, 나머지는 이미 있는 Rocketbrain 명령을 커서나 선택을 맞춘 뒤 부른다. 명령은 점과 거른 글자가 지워진 뒤에 실행된다.
- src/inspections/java-live.js: 새 명령 `rocketbrain.java.placeOffers`가 점을 뺀 글을 기준으로 그 자리의 고치기와 의도를 준다. 목록의 맨 앞에 온다.
- src/java/generate-windows.js: All-Args Constructor와 No-Args Constructor는 창 없이 바로 쓴다. src/java/postfix-templates.js: 접미사 템플릿은 명령 뒤에 온다. 새 템플릿 `field`는 앞의 식으로 필드를 만든다(Introduce Field). 목록 없이 `.field` 뒤에서 Tab을 눌러도 시작된다. 템플릿 `try`는 세미콜론 앞의 호출에는 나오지 않고 문장이 끝나는 자리에만 나온다.
- 신뢰하지 않은 작업 공간, Database 모드, 커서가 여러 개이거나 선택이 있을 때, 512 KiB가 넘는 파일에서는 명령이 나오지 않는다. 디스크에서 읽기 전용인 파일도 편집기가 입력을 받으면 다른 파일과 같다.
- desktop/command-completion-list.cjs: Code OSS 1.143.1의 자동 완성 목록 소스 다섯 개를 고친다(파일마다 SHA-256을 고정했다). 명령은 일반 줄 뒤, 접미사 템플릿 앞에 정해진 순서로 선다. 첫 명령 위에 "Commands" 머리글이 있고, 줄에는 전구 아이콘과 오른쪽의 회색 단축키가 있다. 명령을 고르면 옆 창이 저절로 열려 줄 번호와 함께 코드를 보이고, 일반 줄로 가면 닫힌다. 옆 창은 코드를 보일 때 300픽셀, 설명을 보일 때 320픽셀부터이고 코드가 길면 넓어진다. "Add Logpoint" 줄에는 원본처럼 옆 창이 없다.
- desktop/workbench/rocketbrainCompletionKeys.ts: 빈칸이나 기호를 쳐도 명령은 실행되지 않는다. 두 번째 점은 고른 멤버를 넣지 않는다. Ctrl+Shift+Enter는 명령만 실행한다.
- src/java/class-signature.js와 class-signature-window.js: Change Class Signature. 클래스 머리, 클래스 안에서 바뀐 이름, 주석의 `@param <T>`, 프로젝트 전체에서 그 클래스를 쓴 자리의 타입 인수를 한 번에 고친다. Ctrl+Z 한 번이면 모두 되돌아간다. Project 뷰의 클래스 줄에서도 열린다.
- desktop/workbench/rocketbrainNavigationList.ts: 탐색 막대의 목록. Alt+Home은 열린 파일의 칸으로 가고 그 폴더의 파일 목록을 연다.
- src/bookmarks-vscode.js: F11이 숫자나 글자가 붙은 북마크도 지운다. 다른 숫자를 누르면 숫자가 바뀐다.
- Structure 창의 Alt+F1. 고른 줄 아래에 Select In 목록이 열리고 Escape를 누르면 그 줄로 돌아온다.
- 설정 두 개가 동작한다. Code Completion의 "Enable command completion"과 Postfix Completion의 "Show postfix completions as command completions". 주 메뉴의 Code > Code Completion > Enable Command Completion도 같은 설정을 켜고 끈다.
- 탐색 막대에 클래스와 멤버 칸이 나온다. 막대가 확장만 쓸 수 있는 명령으로 기호를 묻고 있어서, 설치본에서는 이 칸이 한 번도 나올 수 없었다. 테스트가 바로 그 명령을 대역으로 바꿔 놓아 놓쳤다. 이제 desktop/workbench에서 그런 명령을 쓰면 테스트가 실패한다.

## 0.492.0 설치본에서 고친 것

- 컬럼의 정의 창이 열리지 않던 문제. SQLite와 MariaDB 모두 컬럼을 만드는 문장이 나온다.
- MariaDB 콘솔에서 테이블의 정의를 볼 때 나던 URI 오류. 데이터 소스 이름이 비어 있을 때 생겼다.
- 콘솔에서 뷰의 컬럼 이름으로 정의를 열면 "There is no table …"이 나오던 문제. 뷰의 문장이 나온다.
- SQLite의 sqlite_master와 가상 테이블의 컬럼 줄에서 "There is no table"이 나오던 문제. 다른 컬럼처럼 컬럼을 더하는 문장이 나온다.
- JDBC 데이터 소스의 콘솔에서 컬럼이 없다고 하거나 빈 테이블을 쓰던 문제. 테이블은 Database Explorer가 읽어 둔 줄에서 찾는다. 콘솔이 일하는 스키마(SQL Server, ClickHouse, MySQL, MariaDB는 데이터베이스) 안에서만 찾고, 읽지 않은 테이블은 빈 괄호 대신 Refresh하라는 말이 나온다.
- MySQL과 MariaDB에서 일반 인덱스로 묶인 자동 증가 컬럼의 문장에 auto_increment가 빠지던 문제.
- 2만 줄짜리 클래스에서 멤버를 읽는 데 2.4~9.2초가 걸리던 문제. Structure와 리팩터링 창, Surround with가 그만큼 늦었다. 6~21밀리초가 됐고 결과는 그대로다(저장소의 Java 파일 597개와 그 망가뜨린 사본에서 비교했다).
- 클래스 본문에 `= 1;`처럼 선언이 아닌 줄이 있으면 클래스를 읽다가 오류가 나던 문제. 그런 줄은 이름 없는 멤버로 읽는다.
- Windows 줄 끝을 쓰는 파일에서 문장 뒤에 줄 주석이 있으면 문장 템플릿(sout 등)이 나오지 않던 문제.

## 정한 것

원본에서 보지 못해 스스로 정한 것이다.

- 기록하지 않은 자리에는 가장 가까운 기록된 자리의 명령을 보인다(부른 이름, 선언한 이름, 코드 속 타입 이름, 클래스의 끝 등).
- 점 하나 뒤에서는 고치기와 의도를 0.1초까지만 기다려 멤버 목록이 늦지 않게 한다. 다른 자리에서는 0.6초까지 기다린다. 늦게 온 것은 다음 글자에서 나온다. 기다리는 동안 같은 점 뒤에 글자를 더 쳐도 목록은 끊기지 않는다. 점을 더 치거나 지우거나 다른 곳을 고치면 새로 묻는다.
- 거르는 글자는 명령이나 다른 이름의 낱말 첫머리에 맞아야 한다. 멤버는 전처럼 글자만 차례로 있으면 남는다.
- 옆 창의 설명 문장은 Rocketbrain의 말로 썼다. 코드를 바꾸거나 만드는 명령은 그 코드를 60줄까지 보인다.
- try / catch는 늘 Exception을 쓴다. Type info는 Rocketbrain의 Type Info처럼 식을 선택해 둔다(원본은 커서만 둔다).
- 명령에서 Ctrl+Q를 누르면 그 목록에서만 옆 창이 닫힌다. 옆 창을 모든 줄에서 켜 둔 사용자에게는 다른 줄에서처럼 꺼지고, 다시 누르면 켜진다. 점 두 개 뒤의 Ctrl+Space는 아무것도 바로 쓰지 않는다.
- 옆 창은 500픽셀보다 넓어지지 않는다(기록한 것 중 가장 넓은 것이 496이다). 화면 낭독기는 명령 줄을 옆 창의 내용과 함께 읽는다.
- 머리글 "Commands"를 누르면 아무 일도 없다. 명령이 있는 목록의 너비는 542픽셀이다.
- 클래스 서명 창은 잘못된 곳을 창 안의 오류 줄에 바로 적고, 고칠 때까지 Refactor와 Preview를 끈다.
- 새 매개변수의 기본값은 클래스 자신 안에서 쓴 자리에도 들어간다. 원시 타입과 `?` 하나만으로는 기본값이 될 수 없다. instanceof, case, 레코드 패턴의 타입에는 기본값 대신 `?`를 쓴다(기본값을 쓰면 컴파일되지 않는다). `Box<?>[]::new`는 `new Box<?>[n]`처럼 인수를 잃는다.
- 기본값이나 Extends에 적은 클래스의 짧은 이름을 그 파일이 이미 다른 뜻으로 쓰고 있으면 import를 더하지 않고 전체 이름을 쓴다.
- 쉼표 뒤에서 줄을 끝내는 주석은 쉼표 앞의 것에 딸린 것으로 보고 함께 옮기거나 지운다. 이름과 extends 사이의 주석은 Extends를 바꾸거나 비워도 남는다.
- 이름을 바꿀 때 `T.member`, `T::method`, `T[]::method`도 바꾼다. 그 자리에서 같은 이름의 변수(둘러싼 클래스의 필드나 열거 상수, 레코드 구성요소, 같은 멤버 안의 선언)가 보이면 바꾸지 않는다.
- 타입 인수 없이 쓴 자리, `<>`, 클래스 리터럴, 인수 개수가 맞지 않는 깨진 코드는 그대로 둔다.
- 지우는 매개변수를 아직 쓰고 있거나 새 이름이 다른 이름을 가리면 먼저 묻는다.
- 열거형, 애너테이션, 라이브러리의 클래스에서는 창 대신 안내가 나온다.
- 탐색 막대의 목록에서 폴더를 고르면 Project 뷰에서 그 폴더를 보인다. 테이블과 뷰를 고르면 데이터가, 정의를 보고 있었다면 정의가 열린다.
- `this`, `Type.this`, `String.class` 같은 클래스 리터럴은 값으로 본다. case X: 뒤의 마지막 문장이 블록, if, switch이면 그 블록의 명령을 보인다.
- Surround with 'Runnable'은 그 문장이 읽는 매개변수와 둘러싼 블록의 지역 선언 앞에만 final을 쓴다.
- 커서 뒤의 닫는 중괄호는 코드에 닫는 중괄호가 하나 남을 때만(편집기가 넣어 준 것) 점과 함께 지운다.
- 뷰의 컬럼은 뷰의 문장을 보인다. DataGrip이 뷰의 컬럼에서 무엇을 보이는지는 적어 두지 못했다.
- Delete element는 메서드나 필드 바로 위에 붙은 주석을 함께 가져간다. 문서 주석, 줄 주석(여러 줄도), 블록 주석이 모두 그렇다. 빈 줄로 떨어진 주석과 멤버 뒤에 붙은 주석은 남는다. 옆 창도 같은 범위를 보인다. 원본에서 본 것은 옆 창이 표시하는 범위(문서 주석과 줄 주석)이고, 블록 주석은 같은 규칙으로 정했다.
- 수신 매개변수(`Crate this`) 뒤에는 원본에서 적은 줄이 나온다: Comment with block comment, Reformat code, Change signature, Move, Type info, Extract method, Go to members. 생성자에서는 다른 매개변수처럼 Move가 없다.
- 커서 뒤에 주석이 있어도 주석이 없는 줄과 같은 명령과 템플릿이 나온다(`label.trim()..| // note`). 주석만 있는 줄에는 목록이 없다.
- 대문자로 쳐도 `field`, `var`, 문장 뒤의 `try`가 다른 템플릿처럼 걸러진다. Tab으로 펼칠 때는 적힌 그대로여야 한다.
- Surround with가 쓰는 블록은 그 문장 둘레 줄의 들여쓰기 폭을 따른다. 줄 가운데에 있는 문장은 줄을 시작하는 바깥 문장이나 멤버를 기준으로 한다. 줄이 알려 주지 않거나 탭과 빈칸이 섞여 있으면 편집기의 탭 크기를 쓴다.
- 편집기가 괄호나 따옴표를 닫지 않게 돼 있으면(Smart Keys에서 끄거나 설정이 `never`) 점 뒤의 닫는 중괄호와 따옴표는 코드의 것으로 보고 남긴다.
- 명령 줄을 고르면 점과 친 글자, 그 사이 편집기가 닫아 준 따옴표가 한 번에 지워진다. 닫힌 따옴표가 있든 없든 Ctrl+Z 횟수가 같다. 원본에서 이 경우의 되돌리기 횟수는 적어 두지 못했다.
- Type Migration, Use Interface Where Possible, Change Class Signature는 파일이 같은 짧은 이름을 이미 쓰고 있으면 import를 더하지 않고 전체 이름을 쓴다. 바뀌는 타입 자리만 그 이름을 쓰고 있어도 그렇다.
- 연결이 바뀐 뒤에 남아 있던 Database Explorer 줄에서는 정의를 쓰는 동작(Quick Definition, DDL 생성, Go to DDL, SQL Generator, Dump to DDL Data Source, 열려 있는 정의 탭의 새로 고침)이 "Database Explorer has not read the table …. Refresh Database Explorer."라고 답한다. 직접 등록한 JDBC 드라이버의 데이터 소스는 같은 소스가 다시 연결됐을 때도 그렇다. SQL Scripts의 Insert rows into a table은 정의가 아니어서 거절하지 않는다.
- 스키마 아래에 보이게 한 키, 외래 키, 인덱스, 체크 줄에서 Go to DDL(F4, Ctrl+B)은 테이블 아래에서처럼 테이블의 정의를 열고 그 부분에 커서를 둔다. Insert rows into a table도 그 줄에서 테이블의 컬럼을 적는다(JDBC, SQLite).

## 남은 것

- 원본에 있고 Rocketbrain에 없는 의도는 이 목록에도 없다. Create switch statement, Move up into 'if' statement branches, Create field for parameter가 그렇다.
- Inline, Rename, Move, Safe delete는 라이브러리의 이름에서도 나오고, 안 된다는 말은 실행할 때 나온다.
- 명령을 실행한 뒤 Ctrl+Z는 점이 없는 코드로 돌아간다. 한 번 더 누르면 점이 돌아온다.
- 옆 창에서 여러 줄의 회색 바탕 모양이 원본과 다르다. 바뀐 부분만 파랗게 칠하는 표시와 "Check option:" 창은 없다. 목록 아래 줄에 원본의 팁과 점 세 개 메뉴가 없다.
- "Show command completion as a separate group"은 원본에서 무엇이 달라지는지 보지 못해 아직 바꿀 수 없다. "Enable command completion for read-only files"도 바꿀 수 없다. 잠금을 눌러 읽기 전용이 된 편집기에서는 점을 칠 수 없어 목록이 열리지 않고, 원본의 입력 칸과 탐색 명령 목록은 아직 없다.
- 클래스 서명 창에는 원본의 도움말 단추가 없다. 다른 창도 같다.
- 탐색 막대의 프로젝트 이름 앞에 모듈 아이콘이 없다.
- Java 파일을 연 채로 켜면, 엔진이 준비되고 커서를 옮기거나 Alt+Home을 누를 때까지 클래스 이름 대신 파일 이름이 나온다.
- 만든 뒤에 적은 56자리 가운데 목록이 원본과 다른 곳. 0.494에서 맞춘다.
  - 선언하는 이름: 지역 변수와 for 변수에 Type info와 Introduce constant / field / parameter가 없다. for-each 변수, 타입을 적은 람다 매개변수, catch 매개변수, try 자원, 패턴 변수에는 Type info가 없고 원본에 없는 Safe delete가 있다. 레코드 구성요소와 열거 상수에는 Delete element, Move, Quick documentation, Type info가 없다.
  - 타입 낱말: 필드의 타입에 Generate 'Getter' / 'Setter' 줄과 Safe delete가 없고, 원본에 없는 Copy reference가 있다. `List<String>`이나 `String[]`처럼 `>`, `]`로 끝나는 타입 뒤에서는 목록이 열리지 않는다. 매개변수의 원시 타입 뒤에서는 원본에 목록이 없는데 Rocketbrain은 연다. 마지막이 아닌 매개변수의 타입 뒤에는 "(varargs)" 줄이 없다.
  - 화살표 case: 문장 뒤에 Delete element가 없고(원본은 규칙 전체를 지운다), `case 1 -> size++` 같은 값 뒤에서는 목록이 열리지 않는다.
  - `this`와 클래스 리터럴 뒤에 Introduce constant / field / parameter가 없다. return하는 식 끝의 이름에는 Surround with와 Quick documentation이 없고 원본에 없는 Introduce variable이 있다.
  - 템플릿 `try`가 return, throw, break 뒤에도 나온다. 원본은 그 뒤에 템플릿을 보이지 않는다.
- 식 안의 `var`는 목록에서 고르면 Introduce Variable을 시작하지만, 목록 없이 Tab으로는 펼쳐지지 않는다.
- 클래스 서명: 상위 클래스에서 물려받은 필드가 타입 매개변수와 이름이 같으면 `T.x`를 잘못 바꾼다. 바꿀 이름을 그 클래스의 필드가 이미 쓰고 있어도 묻지 않는다. case의 when 뒤에 있는 캐스트는 클래스가 첫 매개변수를 얻을 때 인수 없이 남는다.
- 정의: PostgreSQL과 직접 등록한 JDBC 드라이버의 컬럼 줄, 키 줄은 "The JDBC driver gives no definition of this object."라고 답한다. 콘솔에서 다른 스키마 이름을 붙여 쓴 테이블은 정의를 찾지 못한다. SQL Server에서 한 데이터베이스의 두 스키마에 같은 이름의 테이블이 있으면 "More than one schema of this data source has a table …"이 나온다. 실제 서버와 설치본에서는 아직 확인하지 않았다.
- 수신 매개변수 뒤에 원본이 보이는 템플릿(arg, cast, field, opt, par, reqnonnull, var)이 없다. 본문도 세미콜론도 없는 쓰다 만 머리에서는 값의 줄이 나온다.
- `delete`로 걸렀을 때 원본은 그 줄을 머리글 위에 `Delete element Tag: 'delete'`로 보인다. Rocketbrain에는 그 태그가 없다.
- Java에서는 점 뒤에 친 `{`를 편집기가 닫지 않으므로 바로 뒤의 `}`는 늘 코드의 것이다. 그런데 파일에 닫는 중괄호가 하나 남아 있을 때 `}` 바로 앞에서 `..{`를 치고 명령을 고르면 그 `}`가 함께 지워진다. 0.494에서 고친다.
- 블록 주석(`/* */`) 뒤에서는 문장 전체의 템플릿(sout, try 등)이 나오지 않는다. 줄 주석 뒤에서는 나온다.
- MySQL과 MariaDB에서 키, 인덱스, 외래 키, 체크, 트리거 줄의 Insert rows into a table은 컬럼 목록이 비어 있다(0.493 이전부터).
- 스키마 아래에 보이는 뷰의 부분(예: SQL Server 뷰의 인덱스)에서 Go to DDL과 Quick Definition은 "… is not among the tables Database Explorer shows of this data source."라고 답하고, Refresh해도 같다.
- 한 클래스의 모든 멤버에 대해 쓰임을 묻는 창(Push Down 등)은 멤버가 수천 개이면 아직 0.6~1.5초가 걸린다.

## 0.494.0에서 바뀐 것

원본에서 56자리를 더 적은 뒤 목록을 고쳤다. 위의 "정한 것"과 "남은 것" 가운데 아래와 다른 줄은 0.493.0의 상태다.

- 선언하는 이름은 무엇을 선언하는지에 따라 목록이 다르다. 지역 변수는 Safe delete, 타입 없는 람다 매개변수와 instanceof 뒤의 변수는 Type info, 레코드 구성 요소와 enum 상수는 Delete element와 Quick documentation을 갖는다.
- 지역 변수와 필드 앞의 타입 낱말에는 Safe delete가 있고 Copy reference가 없다. 필드의 타입에는 Generate 'Getter', Generate 'Getter' and 'Setter', Generate 'Setter'가 있고, 고르면 그 필드가 골라진 창이 열린다.
- `>`나 `]`로 끝나는 타입 뒤에는 주석, Reformat code, Go to members가 나온다. 기본 타입 매개변수 뒤에서는 목록이 열리지 않는다.
- 화살표 case의 문장 뒤는 따로 다룬다. Delete element는 그 case 전체를 가져가고 Surround 줄은 없다.
- `this`와 클래스 리터럴은 값으로 읽는다. 문장을 끝내는 값에는 Surround 줄이 있다.
- 필터 `delete`는 "Delete element Tag: 'delete'"를 첫 줄로 보이고, 이 줄은 "Commands" 머리글 위에 선다. `surround with`는 Surround 줄만 남기고 머리글이 없다.
- 세미콜론 뒤의 틀은 `try`와, 호출 문장 뒤의 `inst`, `instanceof`다. return, throw, break, continue 뒤에는 없다. 수신 매개변수에는 틀이 없다.
- `..{` 뒤에 편집기가 닫아 준 `}`는 늘 남는다.

## 설치본 결과

0.493.0 설치본을 받아 설치하고 눌러 봤다(2026-12-23).

- Java 파일에 본보기 코드 50여 가지를 넣고 점을 쳤다. `..` 뒤에는 "Commands" 머리글과 그 자리의 명령이 나왔고, `..ren`, `..if`, `..try`, `..runnable`, `..line`, `..all`, `..no-args`, `..getters`, `..constant`, `..split`, `..{`에서 Enter를 누르면 명령이 그 자리에서 실행되고 점과 거른 글자는 지워졌다.
- 명령을 실행한 뒤 Ctrl+Z를 누르면 점이 없는 코드로, 한 번 더 누르면 점이 있는 글로 돌아갔다. `..'i`처럼 편집기가 따옴표를 닫은 경우도 같았다.
- 마지막 매개변수의 타입 뒤 `..`에서는 첫 줄이 `.` (varargs)였고 Enter를 누르면 `String...`이 됐다. 수신 매개변수 뒤, 화살표 case의 문장 뒤, 주석이 뒤따르는 줄에서도 목록이 열렸다.
- Delete element를 고르면 옆 창이 멤버와 그 위의 줄 주석, 블록 주석, 문서 주석을 함께 보였다. 실행하지는 않았다.
- 대문자로 `.F`, `..T`를 쳐도 `field`와 try 줄이 남았다. `.field`는 목록 없이 Tab으로 펼쳐졌다. 명령 줄에서 빈칸을 쳐도 명령은 실행되지 않았고 Ctrl+Shift+Enter는 실행했다.
- Code > Code Completion > Enable Command Completion을 끄면 점 두 개 뒤에 멤버만 나왔고 켜면 명령이 돌아왔다. Postfix Completion에서 `field`를 끄면 그 줄이 사라졌다. "Show postfix completions as command completions"를 끄면 `..sout`에는 아무것도 없고 `.sout`에는 나왔다.
- 클래스 이름에서 Ctrl+F6을 눌러 Change Class Signature 창을 열고 타입 매개변수 K(기본값 Integer)를 더했다. 클래스 머리가 `Spare<T, K>`가 되고 다른 파일의 쓰임 두 곳이 `Spare<String, Integer>`, `Spare<Integer, Integer>`가 됐다. Ctrl+Z 한 번에 두 파일이 모두 돌아왔다. 이름이 빈 줄이 있는 동안은 "A type parameter has no name."이 나오고 Refactor와 Preview가 꺼졌다. Project 뷰의 클래스 줄에서도 Ctrl+F6으로 창이 열렸다.
- 탐색 막대에 `demo > Calc > twice`처럼 클래스와 멤버 칸이 나왔다. Alt+Home은 Calc 칸으로 가서 그 폴더의 목록을 열었고, Escape 한 번에 목록이 닫히고 두 번째에 초점이 편집기로 돌아갔다.
- Structure 창에서 줄을 고르고 Alt+F1을 누르면 Select In 목록이 열렸고 Escape를 누르면 그 줄로 돌아왔다. Ctrl+Shift+6으로 단 북마크는 Ctrl+Shift+7로 7이 됐고 F11로 지워졌다.
- second.sqlite와 MariaDB의 컬럼 줄에서 Ctrl+Shift+I와 Space는 `alter table … add …` 문장을 보였고 Ctrl+B는 테이블의 DDL 탭을 그 컬럼의 줄에서 열었다. MariaDB 콘솔에서 테이블 이름은 create table 문장을, 컬럼 이름은 컬럼을 더하는 문장을 오류 없이 보였다.
- 필터에 빈칸을 치면 목록이 닫혔다. `..surround` 뒤에 빈칸을 치면 닫히고, 이어서 글자를 보통 빠르기로 치면 다시 열리지 않는다(글자 사이를 1초쯤 띄우면 열린다). 그 자리에서 Ctrl+Space를 누르면 걸러진 목록이 나온다. 원본은 `introduce f`처럼 빈칸이 있는 필터를 받는다. 저장소의 테스트는 빈칸을 실제 목록에 쳐 보지 않아서 놓쳤다. 0.494.0에서 고친다.
- Enable Command Completion을 끄면 int 같은 기본 타입 값 뒤에서 `.fori`, `.field`가 목록에 나오지 않았다. String 값 뒤에서는 나왔고, 켜 두면 둘 다 나온다. 0.488.0부터 있던 문제다. 0.494.0에서 고친다.
- `label.trim()` 뒤에 `.var`를 치고 Escape로 목록을 닫은 다음 Tab으로 틀을 펼치면 이름이 `trim1`이 됐다. 목록에서 골라진 Introduce local variable의 옆 창은 `trim`을 보였다. 틀이 파일 안의 모든 낱말을 이미 쓰인 이름으로 세기 때문이고, 0.488.0부터 그랬다. 0.494.0에서 고친다.
- 본보기 파일을 디스크에서 지웠다가 다시 만든 뒤에 Java 엔진이 요청에 내부 오류로 답한 적이 한 번 있다. 그동안 `.field`는 "This can't become a field. Choose a whole expression that has a value."라고 답했고, 오른쪽 아래에 엔진의 오류 글이 알림으로 떴다. 앱을 다시 켜니 같은 본보기가 제대로 됐다. 엔진의 오류 글을 그대로 보이지 않게 하는 일은 0.494.0에서 한다.
- 메뉴는 앞 버전과 같은 상태에서 셌다. 편집과 Find Usages를 한 번씩 한 뒤이고(Last Edit Location, Recent Find Usages가 켜진다), MariaDB를 연결하지 않은 채다(연결하면 Run > Compare Schema Structure가 켜진다). Enable Command Completion 행이 켜져서 Java가 한 줄 늘었다.
- 주 메뉴의 켜진 행은 Java 426개(꺼짐 101), Database 253개(꺼짐 68)다. 두 모드를 합친 켜진 행은 675개로, 원본 메뉴 행 841개의 80.3%다.
