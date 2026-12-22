# Desktop 0.467.0: Extract Routine

MySQL·MariaDB 파일과 콘솔에서 식을 골라 Ctrl+Alt+M(Refactor ▸ Extract/Introduce ▸ Routine...)을 누르면 그 식을 돌려주는 함수를 문장 위에 만들고, 식 자리에는 그 함수 부르기를 넣는다. 이름과 매개변수는 Extract Routine 창에서 정한다.

## 원본에서 본 것

DataGrip 2026.3, 2026-12-22. 데이터 소스가 없는 notes.sql(방언 MySQL)에서 시험 줄 `select <식> from (select 2 as n, 'a' as s) t;`를 두고 식마다 눌러 봤다. 거의 모두 Cancel로 닫았고, OK는 세 번 눌러 결과를 본 뒤 되돌렸다.

- 식을 고르고 누르면 "Extract Routine" 창(540x547)이 뜬다. 위에서부터 "Name:"과 이름 칸 [my_function](글자가 골라져 있고 포커스가 있다), "Parameters" 구분선, Up·Down 단추가 있는 목록, "Signature Preview" 구분선, 고칠 수 없는 SQL 편집기, OK·Cancel이다. Help 단추는 없다.
- 매개변수 목록은 줄마다 체크 상자만 있다. 줄을 고르면 그 줄에 "Name:" 칸(포커스를 받는다)과 오른쪽에 "Type:" 칸(150 너비, 고칠 수 없다)이 나온다. 매개변수가 없으면 "Nothing to show"라고 쓴다. Up은 첫 줄에서, Down은 마지막 줄에서 꺼진다. 줄을 고르기 전에는 둘 다 꺼져 있다.
- 미리보기는 `create function my_function(n int, s varchar) returns int`처럼 쓴다. 이름이나 매개변수 이름을 바꾸거나 Up으로 순서를 바꾸면 바로 따라 바뀐다. 체크를 풀어도 미리보기와 결과는 그대로였다(OK를 눌러도 두 매개변수가 다 들어갔다).
- 이름을 비우면 미리보기가 `create function ``(...)`이 되고 OK가 꺼진다. 말은 없다. `my fn`, `select`는 백틱으로 감싸 `` `my fn` ``, `` `select` ``로 쓴다.
- OK를 누르면 문장 바로 위에 `create function f2(s varchar, n int) returns int` / `begin` / `    return n + length(s);` / `end;`와 빈 줄을 넣고, 식 자리를 `f2(s, n)`으로 바꾼다. 부르기가 골라지고 캐럿은 그 앞에 있다. 원본은 이때 문장 모양도 다시 맞췄다(쉼표 뒤 공백을 지우고 부르기 앞에서 줄을 바꿨다).
- 같은 열을 여러 번 쓰면 매개변수는 하나다(`n + n` → `(n int)`). `t.n + 1`도 매개변수 `n`이다. 어느 표에도 없는 열 `price`는 매개변수가 되지 않는다(`price * 2` → `() returns int`).
- 돌려주는 형: `'a'` varchar, `1.5` decimal, `3` int, `true` tinyint, `null`은 형 없이 `returns `로 끝난다. 더하기·빼기·곱하기·나누기는 왼쪽 값의 형을 따른다(`n + 0.5` int, `0.5 + n` decimal, `'a' + 1` int). 비교·`not`·`is`·`in`·`between`·`like`·`exists`는 tinyint, `<<`·`&`·`|`·`^`는 int, `cast(n as char(10))`은 `char(10)`이다. 함수 127개의 형을 따로 적어 두었다(`concat` varchar, `count` int, `avg` decimal, `curdate` date, `curtime` time, `json_object` json, `max`·`min`·`sum`은 인자의 형, `coalesce`·`ifnull`·`if`·`greatest`·`least`·`nullif`는 인자가 수이면 decimal, 아니면 그 형).
- 고른 것이 식이 아니면 빨간 풍선 "Selected fragment must be a valid expression"이 고른 곳 위에 뜬다(문장 전체, `s regexp 'a'`, `s rlike 'a'`, `date '2020-01-01'`). `case`, `cast(n as signed|unsigned)`, `n div 2`, `n mod 2`, `(select 1)`, `binary s`, `n and 1`, `n xor 1`, `~n`, `s collate …`, `sysdate()`, `json_extract(…)`에는 "Only expressions of primitive types are supported"가 뜬다.
- 아무것도 고르지 않고 누르면 캐럿을 둘러싼 식들을 작은 것부터 늘어놓은 "Expressions" 목록이 뜬다(`n`, `n * 2`, `n * 2 + 1`). 고른 줄의 식이 편집기에 표시되고 Enter로 창이 열린다.
- SQLite 콘솔에서는 "Extract Function is not supported for SQLite", 방언을 정하지 않은 파일(Generic SQL)에서는 "Extract Function is not supported for Generic SQL" 풍선이 뜬다.

## 바뀐 것

- src/db/sql-extract-routine.js(새 파일): 문장을 식 나무로 읽고, 고른 범위나 캐럿 둘레의 식을 찾고, 위에서 본 대로 형과 매개변수를 정하고, 미리보기와 편집을 만든다.
- src/db/sql-refactoring-vscode.js: `rocketbrain.sql.extractRoutine` 명령. 방언이 MySQL·MariaDB가 아니면 위 풍선을 띄운다. 캐럿만 있으면 Expressions 목록을 띄우고, 창을 연 뒤 OK면 두 편집을 한 번에 넣고 부르기를 고른다. Refactor This 목록의 Extract Routine... 줄도 켰다.
- src/extension.js: 파일의 방언(데이터 소스의 엔진, 없으면 SQL Dialects에서 정한 것)을 SQL 리팩터링에 넘긴다.
- desktop/workbench/rocketbrainRefactoring.ts, rocketbrainWorkbench.css: 매개변수 목록 `picks`(줄마다 체크 상자, 고른 줄에 Name·Type, Up·Down, "Nothing to show")와 SQL 낱말 색.
- desktop/keyboard-defaults.cjs: SQL 편집기의 Ctrl+Alt+M. desktop/workbench/rocketbrainTitlebarMenu.ts: 메인 메뉴 Refactor ▸ Extract/Introduce ▸ Routine...과 편집기 메뉴 Refactor ▸ Extract Routine... 줄에 명령을 달았다. package.json: 명령 선언.

## 원본과 다른 점과 내가 정한 것

- OK 뒤 원본은 문장 모양을 다시 맞췄지만 여기서는 식 자리만 바꾸고 나머지 글자는 그대로 둔다.
- 매개변수 이름을 바꾸면 함수 본문의 그 열은 새 이름으로 쓰고, 부르기에는 원래 쓴 열(`n`, `t.n`)을 넘긴다. 원본에서 이름을 바꾼 채 OK를 누르지는 않았다.
- 데이터 소스에 붙은 파일과 콘솔에서는 카탈로그가 아는 표의 열을 매개변수로 삼고, 형은 카탈로그에 적힌 대로(`varchar(80)`) 쓴다. 원본의 MariaDB 데이터 소스(fixture.maria)에서는 시험하지 않았다(주소에 비밀번호가 있다).
- 원본에서 보지 않은 함수는 "Only expressions of primitive types are supported"로 막는다. 원본은 모르는 함수도 받았을 수 있다.
- 저장 프로그램(`create procedure … begin … end`)의 본문 안은 풀지 않고 "Selected fragment must be a valid expression"으로 막는다. 원본에서는 보지 않았다.
- MySQL·MariaDB 말고 다른 방언에서 보지 않은 것은 SQLite·Generic SQL에서 본 말에 그 방언 이름(SQL Dialects 목록의 이름)을 넣어 띄운다.
- Desktop이 아닌 VS Code 모드의 Refactor This 목록에서는 이 줄을 꺼 둔다(창과 풍선이 Desktop의 것이다).

## 시험

- test/sql-extract-routine.test.js: 원본에서 본 형과 말, 매개변수 순서와 합치기, 풀리지 않은 열, 카탈로그 열의 형, 캐럿 둘레 식 목록, 편집 결과(`seven()`, `f2(s, n)`, 이름 바꾼 매개변수, CRLF), 백틱 이름, 저장 프로그램 본문.
- test/sql-refactor-this.test.js: Refactor This 줄, 창 요청과 그 확인 명령, OK 뒤 글과 선택, Expressions 목록, SQLite·PostgreSQL·Generic SQL 풍선, 식이 아닌 선택의 풍선.
- test/desktop-refactoring-window.test.js: 창 모양(Help 없음, 이름 포커스), 체크 상자만 있는 줄, 고른 줄의 Name·Type, Up, 체크 풀기, SQL 낱말 색, "Nothing to show"와 꺼진 OK.
- test/desktop-keyboard-defaults.test.js: SQL 편집기의 Ctrl+Alt+M.

## 설치본 결과

0.467.0 설치본을 받아 설치하고 눌러 봤다(2026-12-22).

- Database 모드에서 MariaDB 11.4 QA를 Refresh로 연결하고 새 콘솔(console_5)에 `select length(name) + id from departments;`를 두었다. `length(name) + id`를 골라 Ctrl+Alt+M: "Extract Routine" 창에 Name `my_function`(글자가 골라짐), 체크 상자만 있는 매개변수 두 줄, Signature Preview `create function my_function(name varchar(80), id int(11)) returns int`가 나왔다. 형은 연결한 카탈로그의 열 형 그대로다.
- 둘째 줄을 누르니 그 줄에 Name `id`와 고칠 수 없는 Type `int(11)`이 나오고 Up이 켜졌다. OK: 문장 위에 `create function my_function(name varchar(80), id int(11)) returns int` / `begin` / `    return length(name) + id;` / `end;`와 빈 줄이 생기고, 식 자리는 `my_function(name, id)`가 되어 골라졌다. Ctrl+Z 한 번으로 돌아갔다.
- 캐럿만 `id`에 두고 Ctrl+Alt+M: "Expressions" 목록에 `id`, `length(name) + id`가 나오고, 고른 줄의 식이 편집기에 표시되었다. 둘째 줄에서 Enter로 같은 창이 열렸다(Escape로 닫음).
- 편집기 오른쪽 클릭 Refactor: Rename…, Introduce Variable…(꺼짐), Extract Routine... Ctrl+Alt+M, Subquery as CTE(꺼짐), Inline…(꺼짐), Move File…, Copy File…, Safe Delete…(꺼짐). 주 메뉴 Edit ▸ Refactor ▸ Extract/Introduce ▸ Routine...이 켜졌다.
- second.sqlite의 새 콘솔에서 `1 + 2`를 골라 Ctrl+Alt+M: 풍선 "Extract Function is not supported for SQLite". 방언이 없는 Query.sql에서는 "Extract Function is not supported for Generic SQL". Query.sql은 되돌렸다.
- 차이: 콘솔의 Refactor This(Ctrl+Alt+Shift+T) 목록이 원본과 다르다. 원본은 제목이 "Refactor This"이고 줄에 번호가 붙으며 "Extract/Introduce" 묶음 이름이 있고 Move File…이 없다. 이 기록 뒤에 원본을 다시 보니 0.359.0 때 본 것은 Refactor 메뉴 팝업이었다. 다음 버전에서 고친다.
- 주 메뉴의 켜진 행은 Java 425개(꺼짐 102), Database 258개(꺼짐 60)다. 두 모드를 합친 켜진 행은 679개로, 원본 메뉴 행 841개의 80.7%다.
