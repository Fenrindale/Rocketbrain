# Desktop 0.486.0: Smart Keys

Java와 SQL 편집기에서 Enter, Backspace, Tab, End와 괄호·따옴표 입력이 원본과 같은 글을 만든다. 여는 중괄호 뒤 Enter가 닫는 중괄호를 넣고, 문자열 안의 Enter가 문자열을 둘로 이어 주고, `/**` 뒤 Enter가 문서 주석의 틀을 만든다. 0.485.0에서는 원본과 비교한 Java 86가지 중 55가지, SQL 70가지 중 41가지가 달랐다.

## 원본에서 본 것

2026-12-23. IntelliJ IDEA 2026.3의 ps-observe에서 Java 184가지, DataGrip 2026.3의 grid-observe에서 SQLite 콘솔 125가지와 MySQL 파일 13가지를 봤다. 우리가 쓴 짧은 글을 넣고 커서를 둔 뒤 키를 누르고, 바뀐 글과 커서 자리를 읽었다. 시험 파일과 콘솔의 글은 되돌렸다. 본 것은 모두 `test/fixtures/smart-keys.json`에 있다.

### Java

- `{` 뒤 Enter: 닫는 `}`가 모자라면 넣고 커서는 한 단계 안에 선다. `{|}`이면 세 줄이 된다. 람다와 익명 클래스는 뒤에 있던 `);`가 새 `}` 뒤로 간다. 같은 줄에 코드가 있으면 그 코드가 블록 안으로 들어간다.
- 문자열 안 Enter: `"one" +` 다음 줄에 두 단계(8칸) 들여 `" two"`. 문자열 뒤에 `.`이 있으면 전체를 괄호로 묶는다.
- 주석: 줄 주석의 가운데에서는 다음 줄이 `// `로 시작한다. `/*`와 `/**`는 닫는 `*/`를 넣는다. 문서 주석의 줄은 ` * `로 이어지고, `@param 이름` 뒤에서는 설명 글 아래에 맞춘다.
- `/**` 뒤 Enter: 아래 선언의 `@param`, `@return`, `@param <T>`, `@throws`를 차례로 쓴다. 클래스는 타입 인자, 레코드는 구성 요소를 쓴다.
- 들여쓰기: 이어지는 줄은 8칸, 메서드의 매개변수와 for의 각 부분은 첫 부분 아래, 중괄호 없는 if와 else 뒤는 4칸, case의 본문은 case보다 4칸 안이다.
- 입력: `{`는 `=`이나 `->` 뒤에서만 짝이 생긴다. 타입 이름 뒤의 `<`는 `>`를 데려온다. 이미 있는 닫는 괄호와 따옴표는 덮어쓴다. 호출 안에서 친 `;`는 닫는 괄호 뒤로 간다. 따옴표 셋은 텍스트 블록을 연다. 문장을 선택하고 `{`를 치면 여러 줄 블록이 된다.
- Backspace: 첫 글자 앞에서 제자리 깊이까지 한 번에 가고, 거기서 다시 누르면 윗줄 끝으로 붙는다. 윗줄이 비었으면 그 줄이 사라진다.
- Tab: 함께 생긴 닫는 괄호나 따옴표 앞이면 그 뒤로 나간다. End: 빈 줄에서는 제자리 깊이까지 간다.

### SQL

- 문자열 안 Enter: `'one' ||` 다음 줄에 여는 따옴표 자리를 맞춰 `' two'`. MySQL은 문자열을 그대로 두고 줄만 나눈다.
- 주석: `--`와 `#`은 다음 줄도 주석이고, `/*`는 닫는 `*/`를 넣는다.
- 절: `from`은 `select` 자리, `where`·`group by`·`order by`는 앞 절의 자리에 선다. `and`와 `or`는 `where`의 오른쪽 끝에 맞춘다. 쉼표 뒤는 목록의 첫 항목 아래다. `join`과 `on`은 4칸이다.
- 저장 프로그램의 `begin` 뒤에는 `end;`, `if … then` 뒤에는 `end if;`를 넣는다.

## 바뀐 것

- desktop/workbench/rocketbrainSmartKeysJava.ts, rocketbrainSmartKeysSql.ts: 글과 커서를 받아 바뀔 글을 돌려주는 규칙.
- desktop/workbench/rocketbrainSmartKeys.ts: 편집기와의 연결. 탭을 쓰는 파일은 탭으로 들여 쓰고, 줄 끝은 파일의 것을 따른다. Split Line(Ctrl+Enter)도 같은 규칙을 쓴다. 1MB가 넘는 글, 커서가 여럿일 때, 자동 완성 목록이나 템플릿이 열려 있을 때, 한글을 조합하는 동안은 편집기의 기본 동작이다.
- desktop/keyboard-defaults.cjs: Java와 SQL의 Enter, Backspace, Tab, End.
- src/typed-pairs.js, desktop/extension-profile.cjs: 함께 생기는 짝과, 닫는 짝을 덮어쓰고 함께 지우는 설정.
- Settings > Editor > General > Smart Keys: End on blank line, Jump outside closing bracket/quote with Tab, Smart indent, Insert pair '}', Close block comment, Insert documentation comment stub, Unindent on Backspace가 동작한다. SQL 페이지의 Insert string concatenation on Enter와 Close code blocks on Enter도 동작한다.
- src/db/sql-refactoring-vscode.js: 커서가 있는 파일의 방언을 편집기에 알린다.

## 0.485.0 설치본에서 고친 것

- 콘솔의 Save As… 창이 원본 파일이 아니라 복사될 자리의 경로를 보였다(src/db/datagrip-files-vscode.js, desktop/workbench/rocketbrainProjectDialogs.ts).

## 정한 것

- MySQL에서 `-- one| two`를 나누면 원본은 ` two`를 주석 밖에 남겨 문장이 깨진다. 우리는 주석으로 잇는다.
- SQL의 열 목록 끝(`id int|`)에서 원본은 15칸으로 간다. 이유를 알 수 없어 목록의 첫 항목 자리에 둔다.
- 짝이 맞지 않는 중괄호가 파일 어딘가에 있으면 `{` 뒤 Enter가 `}`를 넣는다. 원본도 파일 전체의 짝을 센다.

## 남은 것

- Reformat block on typing '}', CamelHumps, Reformat on paste, JavaDoc의 닫는 태그, Kotlin 줄은 아직 동작하지 않는다. 0.494.0에서 Reformat block on typing '}'를 넣었다. 줄에 혼자 선 `}`를 치면 그 블록이 정리되고, case 뒤의 `:`는 switch 안으로 한 칸 들어간다(docs/desktop-04940-surround-marks-folds-keys.md).
- XML, JSON, YAML 같은 다른 언어의 Enter는 편집기의 기본 동작이다.
- Code Style의 정렬 설정(이어지는 줄의 폭, 매개변수 정렬)은 원본의 처음 값으로만 따른다.

## 설치본 결과

0.486.0 설치본을 받아 설치하고 눌러 봤다(2026-12-23).

- 원본에서 본 경우를 설치본에 그대로 입력해 견줬다. Java는 184가지 가운데 172가지, SQLite는 125가지 가운데 124가지, MariaDB 콘솔은 13가지 가운데 11가지가 같았다. 0.485.0에서는 먼저 본 Java 86가지 가운데 31가지, SQL 70가지 가운데 29가지였다.
- SQL의 다른 세 가지는 위에 적은 우리 결정이다.
- Java에서 다른 것: 줄의 첫 글자 앞에서 Enter를 누르면 원본은 윗줄에 들여쓰기를 남기고 우리는 지운다. 낱말 바로 뒤에서 친 큰따옴표가 닫히지 않는다. 문자열 안에서 친 여는 괄호가 닫힌다. 0.487.0에서 고친다.
- 배열이나 람다의 `{`, 제네릭의 `<`를 치면 커서는 괄호 사이에 있는데 확장에는 한 칸 뒤로 알려진다. 다음 글자는 제자리에 들어간다. 0.487.0에서 고친다.
- 닫히지 않은 텍스트 블록과 선택한 글 위의 Enter는 들여쓰기가 다르고, `}`를 칠 때 블록을 다시 맞추는 일은 아직 없다.
- 되돌리기는 Enter 하나를 한 번에 되돌렸다. 이름 바꾸기 칸의 Enter, 문자열 안의 Split Line, 친 괄호 밖으로 나가는 Tab도 맞게 움직였다.
- 설정의 Smart Keys에서 `}` 넣기, 블록 주석 닫기, 괄호 밖으로 나가는 Tab을 끄고 OK를 누르자 셋 다 멈췄고, 다시 켜자 돌아왔다.
- 콘솔의 Save As… 창은 복사할 콘솔 파일의 경로를 보인다.
- 확인하다가 더 큰 문제를 찾았다. Java 편집기에서 완성 목록의 항목이 Enter나 Tab으로 들어가지 않는다. 0.485.0도 같았다. 2026-12-05에 넣은 우리 수정(desktop/java-completion-acceptance.cjs)이 고른 항목의 자리를 잘못 읽어 오류가 났고, 시험도 같은 잘못된 모양을 쓰고 있어 드러나지 않았다. SQL의 완성은 괜찮다. 0.487.0에서 고친다.
- 주 메뉴의 켜진 행은 Java 425개(꺼짐 102), Database 253개(꺼짐 68)다. 두 모드를 합친 켜진 행은 674개로, 원본 메뉴 행 841개의 80.1%다.
