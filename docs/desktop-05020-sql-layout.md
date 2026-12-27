# Desktop 0.502.0 SQL의 Reformat Code

Ctrl+Alt+L이 SQL을 원본과 같은 모양으로 정리한다. 방언 열을 알고, Editor › Code Style › SQL의 설정을 따른다. 문장마다 따로 정리하므로 읽지 못하는 문장이 있어도 나머지는 정리된다.

우리 표본 파일 14,348개의 문장 146,201개 가운데 원본과 글자 하나까지 같은 것은 96.7 %다. 표본에는 일부러 깨뜨린 문장이 많다. 정리는 빈칸과 줄바꿈만 바꾼다. 대소문자와 따옴표는 그것을 바꾸라는 설정이 있을 때만 바꾼다.

0.501.0까지는 `src/db/sql-format.js`가 MySQL과 MariaDB만 알았다. 줄을 나누는 모양은 Rocketbrain이 정한 것 하나였고, 모르는 문장이 하나라도 있으면 파일 전체의 정리가 실패했다. 그 파일은 없앴다.

앞쪽은 프로그램에서 어디에 쓰이는지, 설정, 전체의 결과다. "부분마다"부터는 문장의 종류마다 하는 일과 잰 결과, 남은 것이다.

## 쓰이는 곳

`src/db/sql-code-style.js`가 정리기를 프로그램에 잇는다. 문서의 방언, 설정, 들여쓰기를 모아 정리기에 넘기고, 바꿀 곳만 돌려준다. 바꿀 곳이 작은 조각으로 나뉘므로 캐럿, 접힌 곳, 책갈피가 제 코드에 남는다. 되돌리기는 한 번이다.

- **Reformat Code, Format Document, Format Selection**: 언어 `sql`, `rocketbrain-sqlite`, `duckdb-sql`, `rocketbrain-jdbc`에서 된다. 고른 것이 있으면 그 부분만 바꾼다.
- **Reformat File 창**(Ctrl+Alt+Shift+L): SQL 파일에서 Do not keep line breaks를 쓸 수 있다. 창이 고른 것을 기억한다. 다른 언어에서는 전처럼 꺼져 있다.
- **폴더와 프로젝트의 Reformat Code**: SQL 파일도 같은 정리기를 쓴다. 들여쓰기는 `editor.indentSize`가 수이면 그것을 따른다.
- **Inline…**: 바꾼 문장을 정리한다.
- **Table alias…**: 문장을 정리하고, 넣은 별칭이 골라진 채로 남는다.
- **라이브 템플릿**: Reformat according to style이 켜진 SQL 템플릿은 끝날 때 넣은 줄을 정리한다.
- **Auto-Indent Lines**: 줄을 나누거나 잇지 않고 줄의 처음 빈칸만 바꾼다. 이제 모든 방언에서 된다. 읽지 못한 문장의 줄은 그대로다.
- **Complete Current Statement**: 마무리한 문장을 정리한다.
- **붙여 넣기**: Smart Keys의 `Reformat on paste`에서 `Reformat block`을 고르면(`editor.formatOnPaste`) 붙인 부분을 정리한다. 원본의 네 선택 가운데 `None`과 `Indent block`은 아직 고를 수 없다.
- **테이블 만들기와 바꾸기 창**: Code Generation 탭의 이름 틀로 기본 키, 외래 키, 인덱스의 이름을 짓는다.

### 방언을 정하는 순서

1. 언어가 정해 주는 것: `rocketbrain-sqlite`는 SQLite, `duckdb-sql`은 DuckDB.
2. 연결된 콘솔이면 그 서버의 방언.
3. 데이터 소스의 콘솔이나 데이터베이스에서 연 파일이면 그 데이터 소스의 방언.
4. SQL Dialects에서 파일에 정한 것.
5. 지금 연결의 방언.
6. 아무것도 없으면 글에서 짐작한다. MySQL의 `DELIMITER`, SQL Server의 `GO`, psql의 `\c`처럼 한 클라이언트만 아는 줄이 있으면 그 방언이다. 없으면 generic, MySQL, PostgreSQL, Oracle, SQL Server, SQLite 가운데 글을 모두 읽는 첫 번째 것이고, 모두 읽는 것이 없으면 가장 많이 읽는 것이다.

방언을 짐작했을 때는 문장마다 한 번 더 본다(`doubts.js`). 정리한 글을 다른 방언이 다른 낱말로 읽게 되면(`#` 주석, 역따옴표 이름, `$$` 사이의 글) 그 문장은 쓰인 그대로 두고, SQL Dialects에서 파일의 방언을 정하라고 말한다. 설정이 시킨 일은 이 비교에서 뺀다. 낱말의 대소문자, 넣거나 뺀 AS, 주석의 반대쪽으로 간 쉼표가 그렇다. 이름에 따옴표를 두르는 설정(Quote)만은 방언을 정할 때까지 기다린다. MySQL에서는 큰따옴표가 문자열이기 때문이다.

MySQL과 MariaDB에서는 서버의 `ANSI_QUOTES`와 `NO_BACKSLASH_ESCAPES`도 따른다. 스키마를 아직 읽지 않았어도 서버의 모드를 알면 쓴다.

### 그대로 둔 문장이 있을 때

상태 표시줄에 8초 동안 말한다. 하나면 몇째 줄의 문장인지, 여럿이면 몇 개이고 첫 번째가 몇째 줄인지 적는다. 닫히지 않은 따옴표나 주석이 있으면 몇째 줄부터 그대로 두었는지 적는다. 아무것도 바꾸지 못했을 때만 오류로 알린다. 편집기 뒤에서 정리하는 파일(프로젝트의 정리)은 말하지 않는다. 4 MiB(약 4백만 자)가 넘는 글은 정리하지 않는다. 그 크기에서 4초쯤과 1 GB쯤의 메모리가 들기 때문이다.

## Editor › Code Style › SQL › General

- 탭은 Case, Queries, DDL, Code, Expressions, Tabs and Indents, Wrapping, Code Generation이다. 줄의 이름, 묶음, 순서, 선택지, 평소 값은 원본과 같다. 표의 줄은 모두 150개다.
- 표의 150줄 가운데 143줄은 값을 바꿀 수 있고 정리에 듣는다.
- 회색으로 남긴 줄은 일곱이다. Case의 Aliases와 Use original case, Queries의 Keep section elements under section header, DDL의 Align altering instructions와 Align altered items, Expressions의 Place comma to begin(Cortege 묶음)과 Keep new line after THEN, ELSE다. 우리가 물은 글에서는 원본에서도 값을 바꾸어 달라지는 것이 없었다. 그래서 우리도 아무것도 하지 않는다.
- Disable formatting을 켜면 SQL을 정리하지 않는다.
- 미리보기는 진짜 정리기가 지금 탭의 보기 글을 정리한 것이다. Preview dialect로 방언을 바꾼다(DuckDB, MariaDB, Microsoft SQL Server, MySQL, Oracle, PostgreSQL, SQL2016, SQLite). 고른 방언은 저장하지 않는다. 보기 글은 우리가 지었다(`src/db/sql-code-style-preview.js`). 확장이 대답하지 않으면 정해 둔 글을 보인다. 값을 바꿀 수 있는 줄 143개 가운데 133개는 그 줄 하나만 바꾸어도 미리보기가 달라진다. 아홉은 다른 줄과 함께 바꾸어야 달라지고, 하나(Cortege의 Add space before `(`)는 H2의 `MERGE … KEY`에서만 듣는다.
- Tabs and Indents의 Use tab character, Tab size, Indent는 네 SQL 언어의 `editor.insertSpaces`, `editor.tabSize`, `editor.indentSize`를 쓴다. Smart tabs, Continuation indent, Keep indents on empty lines는 회색이다. 정리기에 그 기능이 없다.
- Wrapping에는 Line breaks와 Comment at first column이 있다.
- Code Generation의 이름 틀 셋은 테이블 만들기 창이 쓴다. `{table}`, `{columns}`, `{ref_table}`, `{ref_columns}`, `{unique?u:}`를 안다.
- 톱니 단추(Show Scheme Actions)의 메뉴는 다른 곳을 누르거나 Escape를 누르면 닫힌다. Restore Defaults는 모든 줄과 네 SQL 언어의 들여쓰기를 평소 값으로 돌린다. Import Scheme은 코드 스타일 파일을 읽어 SQL의 값을 줄에 채운다. 둘 다 Apply를 눌러야 저장된다. Duplicate…와 Export는 회색이다.
- Scheme 콤보와 Set from…은 전처럼 회색이다. Rocketbrain은 스킴 하나만 둔다.
- Tab size를 바꾸었다가 처음 값으로 되돌리면 바뀐 것이 없는 것으로 본다. 가져왔다는 알림은 다른 탭으로 가면 사라진다.
- Apply, Revert changes, 검색은 다른 페이지와 같다. 검색은 줄, 묶음, 탭의 이름으로 이 페이지를 찾는다. Space는 고른 줄의 상자를 켜고 끈다.
- 긴 줄 이름은 원본에서 잰 너비에서 잘린다. 마우스를 올리면 전체 이름이 보인다.
- 방언 페이지(SQL › MySQL 등)는 General의 값을 회색으로 보이고, 미리보기는 그 방언으로 정리한 글이다.

## 설정

- 값은 `rocketbrain.sql.codeStyle` 객체 하나에 있다. 이름은 원본의 설정 파일에 나오는 이름이고, 평소와 다른 것만 적는다. 모르는 이름과 맞지 않는 값은 저장된 채로 두고 쓰지 않는다.

  ```json
  "rocketbrain.sql.codeStyle": { "KEYWORD_CASE": 2, "QUERY_EL_COMMA": 1 }
  ```

- 옛 설정 `rocketbrain.sql.formatting.keywordCase`와 `rocketbrain.sql.formatting.style`은 한 번 옮기고 지운다. `lower`와 `upper`는 KEYWORD_CASE 1과 2가 되고, `compact`는 짧은 문장을 한 줄에 두는 설정(QUERY_IN_ONE_STRING 3)이 된다. 사용자 설정과 작업 영역 설정을 저마다 제자리에서 옮긴다. 새 설정에 같은 줄이 있으면 새 설정이 이긴다. 설정 파일에 잘못이 있어 옮기지 못하면 옛 설정이 계속 듣는다.

### 코드 스타일 파일 가져오기

- 설정 가져오기 창과 SQL 페이지의 Import Scheme이 IDE의 코드 스타일 파일을 읽는다. IDE의 설정 폴더에 있는 스킴, 내보낸 XML, 프로젝트의 `.idea/codeStyles/Project.xml`이다. 열린 프로젝트에 그 파일이 있으면 가져오기 창의 목록에 "Project 이름"으로 나온다.
- SqlCodeStyleSettings의 설정, SQL 언어의 공통 설정(줄바꿈 지키기, 첫 열의 주석), SQL의 들여쓰기를 가져온다.
- 스타일은 통째로 바꾸고, 언어의 들여쓰기는 이미 있는 언어 설정에 더한다.
- 방언만의 설정(MySQLCodeStyleSettings 등)과 EditorConfig의 `ij_sql_*`는 읽지 않는다.

## 정리기 (src/db/sql-layout)

### 하는 일

- `layout(text, { dialect, options, indent, from, to })`는 `{ text, edits, skipped }`를 준다. 방언은 SQLite, MySQL, MariaDB, PostgreSQL, Oracle, SQL Server, H2, HSQLDB, Derby, generic이다. DuckDB와 CockroachDB는 PostgreSQL과 가깝게 읽는다. 이 둘은 원본과 견주지 않았다. 검사가 쓰는 읽개 `src/db/syntax`가 문장을 읽는다.
- 문장마다 따로 정리한다. 읽지 못한 문장은 아는 데까지 정리하고(`broken.js`), 아무것도 알 수 없으면 그대로 둔다. 그대로 둔 문장은 `skipped`에 까닭과 함께 적힌다(`unknown` 읽지 못함, `open` 닫히지 않은 문자열이나 주석, `rule` 규칙의 잘못, `tokens` 낱말이 달라짐, `doubt` 다른 방언에서는 뜻이 다름, `long` 너무 긴 글).
- 문장마다 정리한 뒤의 낱말과 주석을 정리하기 전과 하나씩 견준다. 하나라도 다르면 그 문장은 처음 그대로 둔다.
- `from`과 `to`를 주면 그 사이만 바꾼다. `\r\n`은 그대로 둔다.
- 줄의 너비는 원본처럼 120칸이다. 원본의 SQL 페이지에는 이 수를 바꾸는 줄이 없다.
- `@formatter:off`부터 `@formatter:on`까지는 그대로 둔다.

### 만든 방법

- 규칙(`queries.js`, `expressions.js`, `changes.js`, `definitions.js`, `routines-heads.js`, `routines-blocks.js`, `script.js` 등)은 문장의 나무를 블록의 나무로 바꾼다. 블록은 앞에 올 빈칸, 줄을 나눌 수 있는지, 들여쓰기, 같은 열에 설 이웃을 말한다. 줄을 실제로 나누는 것은 `engine.js` 하나다.
- 규칙은 낱말을 차례로 내주는 커서만 쓰므로 낱말을 잃거나 두 번 쓸 수 없다.
- 원본의 모양은 원본에 우리가 쓴 SQL을 정리하게 하고 답을 보아 찾았다. 원본의 프로그램은 열어 보지 않았다. 시험에는 우리가 지은 SQL만 있다.
- `options.js`에 설정 페이지의 줄이 원본의 순서대로 있다. 줄마다 이름, 원본의 필드, 선택지와 그 수, 평소 값을 적었다. 어느 필드인지와 수는 원본에서 하나씩 바꾸어 보아 찾았다. 페이지의 표가 이것과 같은지 시험이 견준다.

### 원본과 견준 결과 (2026-12-27)

표본 파일 14,348개를 모두 정리해 문장마다 견주었다. 원본과 글자 하나까지 같은 비율이다. 표본에는 일부러 깨뜨린 문장이 많다.

| 표본의 모양 | 문장 | 모든 문장이 같은 파일 |
|---|---|---|
| 쓰인 그대로 | 96.7 % (141,351 / 146,201) | 76.6 % (10,995 / 14,347) |
| 한 줄로 이은 것 | 96.8 % (140,013 / 144,622) | 79.7 % (11,432 / 14,348) |
| 빈칸마다 줄을 바꾼 것 | 91.8 % (126,136 / 137,383) | 65.6 % (9,399 / 14,324) |

| 종류 | 쓰인 그대로 | 한 줄로 이은 것 | 빈칸마다 줄을 바꾼 것 |
|---|---|---|---|
| SELECT | 98.0 % (68,767 / 70,161) | 98.0 % | 94.5 % |
| UNION, EXCEPT, INTERSECT | 96.2 % (1,245 / 1,294) | 96.2 % | 92.4 % |
| VALUES | 79.2 % (38 / 48) | 79.2 % | 64.6 % |
| INSERT | 97.4 % (7,708 / 7,912) | 97.6 % | 94.1 % |
| UPDATE | 97.7 % (6,906 / 7,071) | 97.8 % | 93.3 % |
| DELETE | 96.0 % (2,473 / 2,577) | 96.3 % | 84.4 % |
| MERGE | 86.7 % (475 / 548) | 88.8 % | 85.9 % |
| CREATE TABLE | 98.6 % (27,114 / 27,511) | 98.8 % | 98.3 % |
| ALTER TABLE | 94.0 % (3,125 / 3,325) | 94.3 % | 84.9 % |
| CREATE VIEW | 97.9 % (1,965 / 2,008) | 97.8 % | 96.1 % |
| CREATE INDEX | 100 % (754 / 754) | 100 % | 88.2 % |
| CREATE TYPE | 99.4 % (658 / 662) | 99.4 % | 95.3 % |
| DROP, TRUNCATE, RENAME | 100 % (1,133 / 1,133) | 100 % | 87.7 % |
| 프로시저, 함수 | 94.8 % (4,086 / 4,312) | 94.9 % | 92.0 % |
| 트리거 | 96.6 % (881 / 912) | 96.7 % | 85.0 % |
| 패키지 | 84.5 % (715 / 846) | 85.8 % | 82.4 % |
| 이름 없는 블록과 DO | 90.6 % (589 / 650) | 93.1 % | 87.1 % |
| CALL, EXEC | 99.7 % (1,538 / 1,542) | 99.7 % | 94.9 % |
| SET, DECLARE, IF, PRINT | 99.6 % (1,280 / 1,285) | 99.4 % | 94.5 % |
| 트랜잭션, EXPLAIN | 87.7 % (762 / 869) | 90.7 % | 87.8 % |
| 다른 문장 | 92.7 % (2,345 / 2,531) | 92.0 % | 84.7 % |
| 읽개가 모르는 문장 | 80.9 % (6,161 / 7,615) | 82.5 % | 54.0 % |
| 문장 사이의 빈칸과 줄 | 98.4 % (143,835 / 146,201) | 98.6 % | 98.5 % |

| 방언 | 쓰인 그대로 | 한 줄로 이은 것 | 빈칸마다 줄을 바꾼 것 |
|---|---|---|---|
| PostgreSQL | 98.3 % (25,497 / 25,943) | 98.5 % | 95.2 % |
| Oracle | 95.0 % (23,151 / 24,381) | 95.2 % | 88.1 % |
| MySQL | 97.3 % (20,947 / 21,525) | 97.6 % | 92.2 % |
| SQL Server | 94.6 % (18,887 / 19,974) | 93.7 % | 89.9 % |
| H2 | 96.8 % (17,932 / 18,519) | 97.2 % | 92.3 % |
| MariaDB | 98.1 % (17,817 / 18,167) | 98.0 % | 93.3 % |
| SQLite | 96.8 % (16,845 / 17,407) | 97.4 % | 91.8 % |
| generic | 96.5 % (275 / 285) | 96.5 % | 94.0 % |

- 설정을 줄마다 다른 선택지로 바꾸고 짧은 글 63개를 정리해 견주었다. 원본의 답이 달라진 1,248번 가운데 1,228번이 같다.
- 평소 설정에서 원본과 같은 문장 600개(PostgreSQL, Oracle, MySQL, SQL Server에서 150개씩)를 선택지 하나씩으로 정리한 163,800번 가운데 228번이 달랐다. 원본의 답이 달라진 것은 6,304번이다. 그 뒤에 고친 것이 있어 지금은 더 적다. 부분마다 다른 글로 잰 수는 아래에 있다.
- 정리한 글을 다시 정리하면 14,348개 가운데 54개가 또 바뀐다. 그 가운데 6개는 원본도 바뀐다. 나머지는 거의 깨진 문장이다. 낱말이나 주석을 잃은 파일은 없다.
- 아무렇게나 바꾸거나 망가뜨린 글을 설정도 아무렇게나 골라 23,388번 정리했다. 글자가 없어지거나 바뀐 일은 없고 예외도 없다.
- 5,000줄 파일은 이 컴퓨터에서 0.25-0.38초, 값이 50,000줄인 INSERT는 0.5-1.2초 걸린다. 한 줄에 쓴 문장 40,000개는 0.5초다. 3,000번 겹치거나 이은 글도 0.3초 안에 끝난다.

## 우리가 정한 것

- 원본은 읽지 못한 글도 어떻게든 정리한다. 우리는 뜻이 달라질 수 있는 곳을 그대로 둔다. 어디가 그런지는 부분마다 적었다.
- 읽개는 한 문장에서 2,000개가 넘게 이어진 AND나 깊이 90이 넘는 괄호를 읽지 않는다. 그런 문장은 그대로 남고, 그렇다고 말한다.
- 원본이 모르는 옵션에서 하는 이상한 모양(MySQL 테이블 옵션 COMMENT가 앞줄에 붙는 것 등)은 자주 나오는 것만 따랐다. MySQL의 `limit 5 lock in share mode`를 원본은 낱말마다 줄을 나누고, 우리는 LOCK부터 한 줄에 둔다.
- 라이브 템플릿이 한 줄짜리여도 정리한다. 원본은 템플릿을 펼치자마자 정리하고(`del`이 바로 `where;`가 된다), 우리는 마지막 칸을 채운 뒤에 정리한다. 원본에서 sel, ins, upd, del, tab, view를 펼쳐 보았다.
- 들여쓰기는 설정 페이지에서 네 SQL 언어에 같이 쓴다. 원본에는 SQL이 하나뿐이다.
- 방언이 모르는 글자는 뜻이 달라지지 않게 쓰인 그대로 둔다. MySQL의 `\G`, `%%lockres%%`, `$$`를 모르는 방언의 `$$ … $$`, 붙여 쓴 `*=`, `=*`, `//`, Oracle의 `AND COMPILE JAVA SOURCE` 본문이 그렇다. H2의 겹친 주석은 원본이 아니라 서버가 읽는 대로 읽는다.
- 클라이언트의 명령(psql의 `\d`, MySQL의 `system ls  -l`, sqlcmd의 `:r`)은 문장 뒤에 있어도 한 글자도 바꾸지 않는다. sqlcmd의 줄은 줄바꿈을 지키지 않는 설정에서도 제 줄에 남는다.
- 고른 부분만 정리할 때는 그 밖을 바꾸지 않는다. 원본은 별칭에 AS를 넣는 설정에서 고르지 않은 곳에도 AS를 쓴다.
- PostgreSQL의 RETURN QUERY, FOR … IN, 커서 뒤에 있는 INSERT, UPDATE, DELETE도 정리한다. 원본은 그대로 둔다. Oracle의 CREATE SCHEMA 안의 GRANT도 그렇다.
- Case 설정에서 독일어의 ß는 그대로 둔다. 대문자로 바꾸면 SS가 되어 다른 이름이 된다.
- Case의 Custom types만 바꾸면 원본은 아무것도 바꾸지 않는다(다른 Case 줄을 함께 바꾸어야 듣는다). 우리는 그 줄 하나로도 바꾼다.
- FROM의 Align table aliases에서 원본은 별칭이 없는 테이블의 이름까지 별칭의 열로 보낸다(`a.     shelf`). 따르지 않았다.
- 신뢰하지 않은 폴더에서는 옛 설정을 새 설정으로 옮겨 적지 않는다. 신뢰하면 그때 옮긴다.
- 우리 창이 만드는 SQL(변경 미리보기, 이주 스크립트, DDL 보기)은 지금 모양대로 둔다. 원본이 어디에서 스타일로 정리하는지 기록이 없다. 원본의 창 가운데 하나에 Reformat generated code라는 상자가 있다는 것만 안다.
- Auto-Indent Lines에서 앞줄 가운데에 있는 여는 괄호 뒤의 줄은 그 괄호가 아니라 줄의 처음에서 센다(`create table t (` 아래의 줄은 4칸). 원본에서 보지는 못했다.
- 미리보기의 보기 글과, Preview dialect에 우리 읽개가 가르는 방언만 둔 것도 우리가 정했다.

## 남은 것

- 스킴 여러 개, Set from…, Duplicate…, Export.
- Reformat on paste의 나머지 두 선택과 정리하지 않을 파일은 다른 일(R121, R136)에 있다.
- Smart tabs, Continuation indent, Keep indents on empty lines.
- 방언 페이지에서 방언마다 다른 스타일을 정하는 것. 가져올 때 방언만의 설정을 읽는 것.
- 탭을 쓰면 원본은 한 번 더 정리할 때 또 바뀐다(이웃 아래에 맞춘 빈칸이 두 번째에는 탭이 된다). 우리는 첫 번째도 두 번째도 원본과 같다.
- 원본도 두 번째에 바뀌는 설정이 있다. INSERT의 쉼표를 앞에 두는 것, Align multi-row VALUES, CREATE TABLE의 Collapse when short, Query section의 쉼표를 앞에 두는 것과 Align section elements, INTO와 괄호를 새 줄에 두는 것, Place subquery다. 우리도 같이 바뀐다.
- 한 설정에서만 다른 드문 자리: Collapse when short에서 열의 이름과 타입 사이에 줄바꿈이 있는 것(타입이 한두 칸 다르게 선다), 반복문의 Collapse when short에서 안의 문장이 여러 줄인 것, Subquery의 Spaces within parentheses에서 겹친 괄호, 인자의 Place elements에서 이름과 타입 사이의 줄바꿈, 세미콜론을 새 줄에 두는 설정에서 데이터베이스의 트리거와 객체 타입, Cortege의 Space within parentheses에서 RECORD와 `이름(10)`인 인덱스의 열.
- Keywords To upper에서 다른 것: SQL Server의 `returns table as return`(원본은 소문자로 둔다), PostgreSQL의 `#variable_conflict`, 원본이 모르는 함수(`json_arrayagg`, `gen_random_uuid`).
- Case 탭의 Quotation에서 Quote를 고르면 짐작한 이름, 변수, GOTO의 라벨에는 따옴표를 두르지 않는다. 원본은 `:new`를 `:"new"`로 써서 트리거를 깨뜨린다.
- Oracle에서 너비 120에 꼭 걸린 WITH 안의 긴 목록 하나(표본의 `ora3-reports.sql`)는 두 번 정리해야 원본의 모양이 된다.
- 앞에 적은 이름 틀의 필드 이름은 공개된 EditorConfig 속성 이름에서 짐작했다. 원본이 저장한 파일로 확인하지 못했다.

## 시험

- 정리기: `test/sql-layout*.test.js`. 원본에서 본 모양을 우리가 지은 SQL로 적었다. 글자를 잃지 않는지, 다시 정리해도 같은지도 본다. `test/sql-layout-safety.test.js`는 뜻이 달라질 뻔한 글, `test/sql-layout-again.test.js`는 두 번째 정리와 드문 설정이다.
- 읽개: `test/sql-syntax*.test.js`, `test/sql-lexis*.test.js`.
- 잇는 곳: `test/sql-code-style.test.js`(방언, 들여쓰기, 옛 설정, 두 번의 변경을 하나로 합치기, 미리보기), `test/sql-editing.test.js`, `test/sql-shortcut-edit.test.js`, `test/desktop-reindent-lines.test.js`, `test/sql-refactor-this.test.js`, `test/desktop-refactoring-window.test.js`, `test/desktop-live-templates.test.js`, `test/desktop-workbench-actions.test.js`.
- 설정 페이지: `test/desktop-workbench-sql-code-style.test.js`, `test/desktop-code-style-language-pages.test.js`. 이름 틀: `test/desktop-table-editor.test.js`, `test/tree-objects.test.js`.
- 가져오기: `test/jetbrains-settings-profiles.test.js`, `test/jetbrains-code-style-import.test.js`.
- `test/sql-format-script-host.js`와 `test/sql-editing-host.js`는 편집기 안에서 도는 시험이라 여기서는 돌리지 않았다. 기대하는 글은 새 모양으로 고쳤다.

# 부분마다

아래의 표와 수는 부분을 만들 때(2026-12-26) 그 부분의 표본으로 잰 것이다. 맨 앞의 표가 마지막에 모든 표본으로 잰 것이다.

## PostgreSQL과 Oracle의 루틴

### 하는 일

- PostgreSQL은 PL/pgSQL과 `LANGUAGE sql`의 본문(`$$ … $$`, `$이름$ … $이름$`), `BEGIN ATOMIC`, DO, 트리거를 정리한다. Oracle은 프로시저, 함수, 패키지와 그 본문, 객체 타입과 그 본문, 트리거(여러 구역인 것도), 이름 없는 블록, `WITH FUNCTION`을 정리한다.
- 안에 든 것은 선언(타입과 `:=`이 각각 한 열), 커서, PRAGMA, 안긴 루틴, IF, CASE, 반복문, FOREACH, FORALL, 예외, 라벨, RAISE, EXECUTE, OPEN … FOR, BULK COLLECT, RETURN QUERY다.
- 달러 따옴표 안의 PL/pgSQL과 SQL은 정리한다. LANGUAGE가 아직 없는 반쯤 쓴 함수는 본문을 보고 언어를 정한다. 작은따옴표로 쓴 본문과 다른 언어(PL/Python, PL/Perl 등)의 본문은 한 글자도 건드리지 않는다. 원본이 그렇다.
- 한 줄에 같이 쓰인 문장은 들어가는 동안 같은 줄에 남고, 여러 줄이 되는 문장은 새 줄에서 시작한다. 블록 안의 CREATE TABLE과 CREATE TYPE 같은 정의문도 그렇다.
- 한 줄로 쓴 IF, CASE, 반복문이 120자를 넘으면 가지마다 줄이 나뉘고, 그 안의 긴 문장도 들어갈 자리에서 끊긴다.
- 인자는 줄에 들어가면 한 줄이고, 넘치면 첫 인자 아래에 하나씩 선다. 첫 인자는 아무리 길어도 괄호 옆에 남는다. 짧은 목록(72자까지)은 줄이 넘쳐도 나누지 않는다. 목록 안에 줄바꿈이 있으면 나눈다.
- 파일은 `routines-heads.js`(머리와 인자), `routines-declarations.js`(선언), `routines-blocks.js`(블록과 문장의 줄), `routines-statements.js`(두 방언이 같이 쓰는 문장), `routines-postgres.js`, `routines-oracle.js`, `routines-lines.js`(줄과 주석)이다.
- 읽개도 고쳤다. `a[1:f(b)]`, `a[1:n - 1]`, `a[1:b.c]`, PostgreSQL의 함수 `is(a, 1)`, Oracle의 `m('a')(1).x := …`, `into m(1)(2)`를 이제 읽는다.

### 설정 (Code 탭과 루틴의 인자)

- 문장마다 줄 바꾸기, 코드의 빈 줄 수, DECLARE의 줄과 열, IF, 반복문, CASE, AS의 줄, `$$` 앞뒤의 줄, 인자의 괄호와 쉼표가 모두 듣는다.
- 직접 쓴 파일 71개(둘 다 되는 64개)를 설정 45가지로 하나씩 바꾸어 견주면 2,880번 가운데 2,869번(99.6 %)이 같다. 두 설정을 함께 바꾸어 견주면 100쌍에서 6,400번 가운데 6,348번(99.2 %)이 같다.
- 인자의 여는 괄호, 내용 자리, 닫는 괄호를 모두 짝지으면 PostgreSQL 900번, Oracle 750번이 모두 같다. 쉼표와 줄바꿈까지 짝지으면 2,880번 가운데 2,866번이 같다. 다른 것은 긴 목록에서 쉼표 하나만 줄 앞에 선 때다.
- 줄바꿈을 지키지 않는 설정에서도 문장 사이의 줄바꿈과 인자 사이의 줄바꿈은 남는다. 원본이 그렇다.

### 원본과 견준 결과 (2026-12-26)

문장마다 원본과 글자 하나까지 같은 비율이다.

| 종류 | 쓰인 그대로 | 한 줄로 이은 것 | 빈칸마다 줄을 바꾼 것 |
|---|---|---|---|
| PostgreSQL 모두 | 98.6 % (1,854 / 1,881) | 98.3 % | 97.5 % |
| Oracle 모두 | 89.8 % (2,821 / 3,141) | 90.7 % | 88.0 % |
| 프로시저, 함수 | 94.6 % (2,330 / 2,462) | 94.9 % | 93.7 % |
| 패키지 | 84.7 % (714 / 843) | 86.0 % | 82.7 % |
| 객체 타입 | 99.4 % (612 / 616) | 99.4 % | 98.2 % |
| 이름 없는 블록 | 89.7 % (504 / 562) | 92.2 % | 86.5 % |
| 트리거 | 95.0 % (459 / 483) | 95.2 % | 93.2 % |
| DO | 100 % (56 / 56) | 100 % | 96.4 % |

- Oracle의 표본에는 일부러 망가뜨린 글이 많다(낱말을 지우거나 겹친 것, 반만 쓴 문장, 예약어를 이름으로 쓴 것). 다른 파일 902개 가운데 608개에 잘못된 문장이 있고, 나머지도 거의 세미콜론이 빠졌거나 `$if`가 든 글이다.
- 표본이 아닌 새 글로도 재었다. 보고서, 이관 스크립트, 패키지, 트리거, 오래된 코드처럼 사람이 쓰는 모양으로 쓴 파일 75개다. 쓰인 그대로 68개, CRLF 68개, 탭 68개, 한 줄로 이은 것 65개, 빈칸마다 줄을 바꾼 것 55개, 아무 데서나 줄을 바꾼 것 50개가 파일 전체로 같다. 다른 파일도 거의 한두 곳만 다르다.
- 고른 줄만 정리하면 200번 가운데 181번에서 188번이 같다.
- 정리해도 빈칸과 줄바꿈 말고는 한 글자도 바뀌지 않았다. 정리한 글을 다시 정리하면 표본 2,086개 가운데 5개가 한 번 더 바뀐다. 둘은 원본도 똑같이 바뀌고, 하나는 깨진 글이고, 둘은 긴 질의다. 원본도 한 번 더 바뀌는 것은 PL/pgSQL의 UPDATE에서 한 줄로 쓴 SET 목록, 기본값이 있는 필드를 한 줄에 쓴 Oracle의 RECORD다. 두 번째 모양까지 원본과 같다.
- 5,104줄 패키지는 0.13초, 한 줄에 쓴 문장 5,000개는 0.22초, 3,000번 안긴 IF와 반복문은 0.1초쯤 걸린다.

### 우리가 정한 것

- 원본은 `BEGIN ATOMIC` 뒤의 DELETE가 길면 `atomicdelete`로 붙여 버린다. 문장이 깨지므로 따르지 않았다.
- 원본은 `:parent.id`를 `: parent.id`로, `$if … $end`를 `$ if … $ end`로 띄운다. 뜻이 달라지므로 쓰인 그대로 둔다. `$if` 안의 문장은 둘레와 같은 열에 선다.
- 한 줄에 나란히 쓴 두 변수 사이에 여러 줄짜리 값이나 커서가 있으면 원본은 타입 앞에 빈칸을 40개에서 100개까지 넣는다. 우리는 그런 선언에는 열을 맞추지 않는다.
- 한 줄로 이은 긴 문장들 뒤에서 원본은 드물게 `a := 1;log('…')`처럼 빈칸을 지운다. 우리는 새 줄에서 시작한다.
- 줄바꿈을 지키지 않는 설정에서 원본은 `( select`처럼 괄호 안에 빈칸을 남긴다. 따르지 않았다.
- `a[1 : 2]`는 빈칸을 그대로 둔다. 원본은 지운다.

### 남은 것

모두 드문 것이다.

- Oracle: `for r in (질의)`의 닫는 괄호가 꼭 121번째 글자일 때(원본은 한 줄에 둔다), 본문까지 한 줄로 쓴 중첩 테이블의 트리거, `IF`와 `SQLCODE` 사이나 `DEFAULT`와 `SYSDATE` 사이의 줄바꿈, `varchar2`와 `(200)` 사이의 줄바꿈, 커서의 인자 안의 줄바꿈, 예약어를 이름으로 쓴 것, 타입 밖의 `RETURN SELF AS RESULT`.
- PostgreSQL: `deferrable`과 `initially` 사이의 줄바꿈, THEN 옆에 쓴 `create temp table … as select`, 한 줄로 쓴 SQL 본문이 CREATE로 시작할 때, `create table … as execute q(1)`, plpgsql_check의 주석.
- 두 방언: 앞에 선 쉼표 바로 앞의 주석, `<<라벨>> -- 주석` 뒤의 반복문, 예외 처리 앞에 나란히 선 주석 둘, 짧은 WHEN의 세미콜론 앞 주석.

## MySQL, MariaDB, SQL Server, H2의 루틴

### 하는 일

- 파일은 `routines-parts.js`(문장의 줄과 자리), `routines-comments.js`(주석), `routines-mysql.js`(머리와 블록), `routines-mysql-branches.js`(라벨, IF, CASE, 반복문), `routines-mysql-events.js`, `routines-server.js`, `routines-server-heads.js`, `routines-h2.js`다. 시험은 `test/sql-layout-routines-mysql`, `-server`, `-comments`, `-blocks`, `-settings`와 `test/sql-syntax-routines`에 있다.
- 프로시저, 함수, 트리거, 이벤트, MariaDB의 패키지, SQL Server의 배치와 블록을 정리한다. DECLARE, IF, CASE, 반복문, 핸들러, 커서, TRY와 CATCH, 라벨, 안긴 블록, 인자, EXEC, PRINT, RAISERROR, THROW, 트랜잭션이 여기에 든다.
- 한 줄에 같이 쓰인 문장은 들어가는 동안 같은 줄에 남는다. 여러 줄인 문장은 줄을 나누어 쓰지 않는다. 트랜잭션 바로 뒤의 문장은 트랜잭션 앞의 문장이 여러 줄일 때도 새 줄로 간다.
- MySQL의 IF는 가지마다 문장이 하나이고 줄에 들어가면 한 줄로 둔다. SQL Server의 IF는 언제나 조건 아래에 문장이 온다. 조건 뒤에 새 줄로 온 CREATE와 ALTER는 원본처럼 IF와 같은 열에 선다.
- 블록 안의 SELECT, INSERT, UPDATE, DELETE는 짧으면 한 줄에 둔다. 제자리에서 줄을 넘으면 절마다 줄을 바꾸고, 글자가 120을 넘거나 열이 여덟 개 이상인 긴 목록이 있으면 자리가 남아도 여러 줄로 나눈다. 짧은 낱말과 부호가 많은 문장은 원본의 세는 법 때문에 120칸보다 일찍 나뉜다.
- CASE의 WHEN 뒤에 오는 문장들은 WHEN이 아니라 첫 문장의 자리에 맞춘다. 문장이 하나뿐이면 그 안의 줄은 WHEN에서 센다. 트랜잭션은 WHEN의 자리에 선다.
- SQL Server의 DECLARE는 배치에 그것 하나만 있을 때와 뒤에 문장이 더 있을 때 모양이 다르다. 원본이 그렇다.
- MySQL 덤프의 `/*!50003 CREATE*/ … */;;`는 표시를 그대로 두고 그 안의 루틴을 정리한다.
- H2의 트리거는 CALL을 새 줄에 둔다. 읽개가 H2의 `QUEUE 10`, `NOWAIT`, `AS $$ … $$`를 알게 했다.

### 주석과 빈 줄

- 주석은 다른 낱말로 옮겨 가지 않고 없어지지 않는다. 줄 끝까지 가는 주석이 `;`, THEN, AS, DO 앞에 있으면 그 낱말은 다음 줄에 온다.
- BEGIN, THEN, ELSE, DO, LOOP 뒤의 첫 주석은 그 낱말 옆에 남는다. 그다음 주석은 BEGIN 뒤에서는 한 걸음 오른쪽에, 다른 낱말 뒤에서는 그 낱말의 열에 선다.
- `;` 옆의 주석 바로 아래에 CREATE VIEW, PROCEDURE, FUNCTION, TRIGGER, PACKAGE가 오면 주석은 그 정의의 것이 되어 새 줄로 간다. 사이에 빈 줄이 있거나 다른 문장이 오면 `;` 옆에 남는다.
- 주석 바로 아래의 ALTER VIEW, FUNCTION, TRIGGER, PACKAGE는 첫 줄이 한 걸음 오른쪽에서 시작한다. 이상해 보이지만 원본이 언제나 그렇게 한다.
- 조건, 값, 인자, RETURNS, 커서의 질의 앞에 있는 빈 줄은 없앤다. 문장 사이와 절 사이의 빈 줄은 설정이 정한 수까지 남긴다.
- GO 뒤의 빈칸은 지운다.

### 고른 부분만 정리하기

- 고른 줄만 바꾸고 다른 줄은 한 글자도 바꾸지 않는다. 고르지 않은 줄은 열을 맞출 때도 세지 않는다.
- 고른 문장, DECLARE, 주석, WHEN은 같은 블록의 첫 문장이 지금 서 있는 열에 맞춘다. 두 칸이나 탭으로 들여 쓴 파일에서 문장 하나만 정리해도 옆 문장과 줄이 맞는다. 첫 문장을 골랐으면 블록을 여는 줄에서 한 걸음 들어간다.
- 스크립트의 문장은 스크립트(SQL Server에서는 GO로 나뉜 배치)의 첫 줄에 맞춘다.
- 실제 글 31개에서 고른 120곳 가운데 116곳이 원본과 같다.

### 설정 (Code 탭)

- 문장마다 줄 바꾸기, 코드의 빈 줄 수, IF의 줄(THEN, ELSE, 안의 문장, END IF, 한 줄로 두기), 반복문의 줄, DECLARE의 줄, 괄호 없는 인자의 줄이 모두 듣는다.
- 글 61개에서 선택지 하나를 바꾸어 원본의 모양이 달라진 385번 가운데 377번이 원본과 같다. 두 선택지를 함께 바꾼 8,519번 가운데 8,441번이 같다. 다른 것은 거의 모두 인자의 괄호와 요소를 놓는 자리(ROUTINE_ARG)를 둘씩 바꾼 것이다.
- 줄바꿈을 지키지 않는 설정(KEEP_LINE_BREAKS 끄기)에서도 문장 사이의 줄바꿈과 인자 사이의 줄바꿈은 남는다. 원본이 그렇다.

### 원본과 견준 결과 (2026-12-26)

문장마다 원본과 글자 하나까지 같은 비율이다.

| 종류 | 쓰인 그대로 | 한 줄로 이은 것 | 빈칸마다 줄을 바꾼 것 |
|---|---|---|---|
| MySQL, MariaDB 프로시저, 함수, 이벤트 | 96.6 % (1,131 / 1,171) | 97.1 % | 91.9 % |
| MySQL, MariaDB 트리거 | 99.5 % (207 / 208) | 99.5 % | 98.6 % |
| MySQL, MariaDB의 CALL과 SET | 99.2 % (510 / 514) | 99.2 % | 98.6 % |
| SQL Server 프로시저, 함수 | 95.5 % (621 / 650) | 94.6 % | 89.7 % |
| SQL Server 트리거 | 97.3 % (110 / 113) | 97.3 % | 98.2 % |
| SQL Server의 IF, WHILE, TRY, EXEC, SET | 100 % (1,185 / 1,185) | 100 % | 98.9 % |
| SQL Server DECLARE | 99.3 % (289 / 291) | 99.3 % | 95.9 % |
| H2 트리거 | 84.6 % (11 / 13) | 84.6 % | 69.2 % |

- 표본에서 다른 것은 거의 쓰다 만 문장과 원본이 모르는 문장이다. 그래서 이 표를 만들 때 쓰지 않은 글로 한 번 더 견주었다.
  - 사람이 쓰는 모양으로 새로 쓴 긴 글 31개(급여, 정산, 이관, 덤프, 300줄 프로시저): 28개가 통째로 같고, 줄바꿈과 빈칸 4,896곳 가운데 4,885곳이 같다. 탭과 CRLF로 바꾼 글도 같다.
  - 문장을 마구 섞고 주석을 끼운 루틴: 마지막에 만든 240개(약 26,000줄) 가운데 239개가 통째로 같고, 다른 줄은 2줄쯤이다.
  - 루틴 세 개의 낱말 사이 228곳에 하나씩 넣어 보면 `/* c */`는 228곳, 한 줄 주석은 223곳, 줄바꿈은 222곳, 빈 줄은 219곳이 원본과 같다.
- 글자는 한 번도 없어지거나 바뀌지 않았다. 정리한 글을 다시 정리하면 표본 7,057개 가운데 41개가 또 바뀐다. 거의 깨진 문장이고, 2개는 원본도 바뀐다. 섞어 만든 루틴 120개에서 또 바뀐 5개는 모두 원본도 바뀌는 것이다.
- 5,200줄짜리 스크립트는 0.3초 안에 끝난다. 3,000번 안긴 블록과 3,000개 이어진 ELSE IF도 0.4초 안에 끝난다.

### 우리가 정한 것

- 원본은 MariaDB의 패키지를 모르고 거의 쓰인 그대로 둔다. 우리는 Oracle의 패키지처럼 안의 것마다 줄을 준다. 읽개는 MariaDB 문법으로 쓴 루틴이 든 패키지와 AS가 없는 패키지도 읽는다.
- 원본은 H2의 CREATE PROCEDURE, CREATE FUNCTION, CREATE OR REPLACE를 모르고 낱말마다 줄을 바꾼다. 따르지 않았다(표본 23개).
- 원본은 `GO 5`의 5를 다음 줄로 보낸다. 그러면 배치를 다섯 번 돌리라는 뜻이 없어지므로 한 줄에 둔다.
- 원본은 `WITH x AS (…) MERGE …`를 잘못 읽는다. 우리는 MERGE로 정리한다.
- 원본은 한 줄에 있던 두 문장 가운데 뒤의 것이 넘치면 `set a = 1;insert into …`처럼 붙여 쓴다. 우리는 줄을 바꾼다.
- SQL Server에서 BEGIN 없이 1,000번 넘게 안긴 IF나 WHILE은 읽지 않는다. 650번쯤부터는 읽지만 쓰인 그대로 둔다.

### 남은 것

- WHEN 뒤 두 번째 문장이 줄을 넘을 때, 그 CASE가 다른 WHEN의 두 번째 문장 안에 있으면 원본은 마지막 AND에서만 줄을 바꾼다. 우리는 절마다 바꾼다. 마구 섞은 글 100개에 한두 번 나온다.
- 블록 안에서 FROM이 없는 SELECT가 글자로는 120을 넘고 자리에는 들어갈 때 원본은 목록을 나눈다.
- MariaDB: 질의를 도는 FOR, `<<이름>>` 라벨, SONAME, `declare r row (…)`, 모든 문장의 줄을 바꾸는 설정에서의 `BEGIN NOT ATOMIC`.
- MySQL: 라벨의 콜론이 다른 줄에 있는 것, 한 줄 주석 뒤에 온 `;`와 UPDATE의 표 이름이 WHEN 안에 있을 때의 열.
- SQL Server: `with execute as …`가 붙은 `external name`, CREATE AGGREGATE, 다른 줄에 온 세미콜론 앞의 WHILE, BEGIN이 없는 `CREATE TRIGGER … ON DATABASE`에서 스크립트 설정, 줄 앞에 온 힌트 여러 개, `declare @a table (…), @b int`.
- SQL Server의 BEGIN TRY가 100번 넘게 안기면 읽지 못한 문장으로 정리한다. 이때는 한 번 더 정리하면 또 바뀐다.
- H2: 값이 질의인 SET.
- 들여 쓴 스크립트에서 정의와 그 주석을 함께 골라 정리하면 주석은 첫 열로 간다.

## 정의문 (CREATE, ALTER, DROP, GRANT, COMMENT)

### 하는 일

- `definitions.js`, `definitions-parts.js`, `definitions-options.js`는 CREATE TABLE을 정리한다. 타입, 기본값, NOT NULL이 각각 한 열에 서고, 괄호 뒤의 옵션과 파티션, AS SELECT, 외부 테이블, MySQL 덤프의 `/*!50001 …*/`도 맞춘다. 데이터베이스마다 다른 것도 따른다. 타입이 없는 계산 열은 AS나 GENERATED가 타입 자리에 서고, NULL을 열로 맞추지 않는 데이터베이스에서는 그 뒤의 것도 맞추지 않는다. 줄에 들어가지 않는 옵션은 다음 줄에서 시작한다. Oracle의 TABLESPACE는 두 번째 것부터 새 줄에 선다.
- `definitions-alter.js`는 ALTER TABLE이다. 한 번에 하나만 바꾸는 데이터베이스(H2, SQLite, Derby, HSQLDB)에서는 쉼표 뒤의 것이 같은 줄에 남는다. 더한 열에서 NOT NULL은 늘 열을 맞추고, DEFAULT는 NOT NULL보다 앞에 있을 때만 맞춘다. MySQL의 `add partition (…)`과 `reorganize partition … into (…)`도 다룬다.
- `definitions-views.js`와 `definitions-types.js`는 뷰, 구체화된 뷰, 인덱스, 타입, 도메인이다. 뷰의 열 이름 사이에 줄 바꿈이 있으면 이름과 AS가 새 줄에 선다. MySQL과 SQL Server의 ALTER VIEW에서는 괄호가 쓰인 자리에 남는다. `clauses.js`와 `clause-parts.js`는 절로 된 나머지 문장(시퀀스, 스키마, 사용자, 권한, 설명, 데이터베이스, 세션 등)이다. 방언마다 어떤 낱말이 새 절을 여는지는 표에 적었다.
- `definitions-conditions.js`는 PostgreSQL의 정책, 도메인, 규칙 안에 있는 조건과 문장을 정리할 때만 읽는다. 읽개의 나무는 그대로라서 검사는 달라지지 않는다.
- `definitions-signs.js`는 PostgreSQL 옵션의 `=` 앞뒤 빈칸이다. 원본은 자기가 아는 낱말 뒤에만 빈칸을 넣는다. `fillfactor=70`은 ALTER TABLE에서 `fillfactor =70`이 되고, 뷰의 `security_barrier=true`는 그대로 남는다.
- `definitions-things.js`는 그 데이터베이스가 모르는 것을 만드는 문장(MySQL의 `create synonym`)이다. 원본처럼 동사만 한 줄에 둔다.
- 쉼표와 괄호 옆의 빈칸은 정의문의 옵션에서는 쓰인 그대로 두고, 권한의 쉼표 뒤에는 늘 빈칸을 둔다. 원본이 그렇게 한다. 문장에 따라 쉼표 뒤에 늘 빈칸이 오는 곳(SQL Server의 파일과 외부 테이블, PostgreSQL의 `alter server`, Oracle 옵션 안의 함수 호출 등)은 `definitions-blanks.js`의 표에 적었다.
- ALTER TABLE에서 다음 변경 앞에 쓴 쉼표는 앞줄 끝으로 간다. SQL Server에서는 쓰인 자리에 남는다.
- 줄 끝의 주석은 테이블의 괄호 안에서 모두 한 열에 선다. 안쪽 괄호에 있는 것과 여는 괄호 뒤의 것도 같은 열이다.
- 범위를 골라 정리하면 범위 밖의 줄은 그대로 있고, 열을 맞출 때도 세지 않는다. 범위 밖에 있는 탭은 편집기가 보이는 너비로 센다.

읽개(`src/db/syntax`)가 읽지 못하던 문장도 읽는다. 테이블이나 뷰가 든 CREATE SCHEMA, SQL Server의 `drop index a on t, b on u`와 공간 인덱스, PostgreSQL의 열 옵션과 `unique nulls not distinct`와 열 제약 뒤의 `with (…)`, 괄호 없는 H2의 `check a > 2`, MySQL의 RENAME USER, Derby의 RENAME, MariaDB의 `alter online table`과 `wait 5`, MySQL의 `alter ignore table`, Oracle의 `create materialized view log on t`다. SQLite에서 `default 'x' collate nocase`의 COLLATE는 기본값이 아니라 열에 붙는다.

### 설정 (DDL 탭)

문장 1,101개를 DDL 탭의 모든 선택지로 하나씩 원본과 견주었다. 46,242번 가운데 46,076번(99.6 %)이 같고, 글자가 없어진 것은 없다. 두 개를 함께 바꾼 것은 스키마의 빈 줄을 뺀 574쌍 모두를 문장 454개로 견주어 260,596번 가운데 259,954번(99.8 %)이 같다. 괄호의 세 설정(Place the opening parenthesis, Place elements, Place the closing parenthesis)은 120가지 조합을 문장 870개로 모두 견주어 99.6 %가 같다. 다른 탭의 설정과 섞은 60쌍에서는 99.5 %가 같다.

- 가장 약한 것은 Collapse when short다(98.5 %, Wrap KEY/CHECK와 함께면 93.8 %). 이름이 있는 제약이 든 테이블을 원본은 반만 접고, 다시 정리하면 원본도 또 바뀐다.
- 여는 괄호를 Indented로 두면 자리를 따로 정하지 않은 것(원래 자리에 두는 닫는 괄호, Unindented로 둔 원소)도 여는 괄호에서부터 센다.
- 새 테이블의 AS SELECT는 뷰의 설정(Wrap AS, Indent query)도 따른다. 원본이 그렇게 한다.

### 원본과 견준 결과 (2026-12-26)

문장마다 원본과 글자 하나까지 같은 비율이다.

| 종류 | 쓰인 그대로 | 한 줄로 이은 것 | 빈칸마다 줄을 바꾼 것 |
|---|---|---|---|
| CREATE TABLE | 98.6 % (27,112 / 27,509) | 98.8 % | 98.3 % |
| ALTER TABLE | 94.0 % (3,125 / 3,325) | 94.3 % | 84.8 % |
| CREATE VIEW | 97.5 % (1,957 / 2,008) | 97.1 % | 96.0 % |
| CREATE INDEX | 100 % (754 / 754) | 100 % | 88.2 % |
| CREATE TYPE | 99.4 % (658 / 662) | 99.4 % | 95.3 % |
| DROP | 100 % (979 / 979) | 100 % | 90.0 % |
| TRUNCATE | 100 % (132 / 132) | 100 % | 69.3 % |
| RENAME, CREATE SCHEMA | 100 % (27 / 27) | 100 % | 100 % |
| 그 밖의 문장 | 92.1 % (2,354 / 2,555) | 91.5 % | 84.3 % |

이 표본에서 다른 것은 거의 모두 끝나지 않은 문장에 정의문이 붙은 것이거나 그 데이터베이스가 모르는 문장이다. 그래서 덤프, 이주 파일, 손으로 쓴 문장으로 된 표본을 따로 지었다(문장 1,101개, 열 방언).

| 모양 | 같은 비율 |
|---|---|
| 쓰인 그대로, 탭으로 들인 것, 줄 끝이 CRLF인 것 | 99.7 % |
| 한 줄로 이은 것 | 99.5 % |
| 블록 주석을 아무 데나 넣은 것 | 98.8-98.9 % |
| 줄 주석을 아무 데나 넣은 것 | 97.2-98.4 % |
| 이름을 8, 18, 30자로 늘인 것 | 99.5 %, 99.1 %, 97.8 % |
| 쉼표를 모두 줄 앞에 둔 것, 쉼표마다 줄을 바꾼 것 | 97.6 %, 98.4 % |
| 쉼표, 괄호, `=` 옆에 빈칸이 없는 것 | 97.9 % |
| 쉼표와 괄호의 양쪽에 빈칸을 둔 것 | 94.6 % |
| 아무 데서나 줄을 바꾼 것 | 95.4-96.8 % |
| 빈칸마다 줄을 바꾼 것 | 89.3 % |
| 아무 범위나 고른 것 (1,151번) | 97.7 % |

- 절마다 줄을 바꿔 쓴 문장 200개(여덟 방언)를 새로 물었다. 규칙 셋(PostgreSQL의 ALTER SEQUENCE와 CREATE STATISTICS, Oracle의 구체화된 뷰 로그)을 고친 뒤 198개가 같다.
- 빈칸 없이 붙여 쓴 문장 321개(PostgreSQL, MySQL, MariaDB, SQL Server, Oracle)를 따로 물었다. 298개(92.8 %)가 같다.
- 글자가 없어진 것, 예외로 끝난 것은 없다. 낱말마다 뒤를 잘라 낸 끝나지 않은 문장도 예외 없이 정리한다.
- 우리가 지은 글을 다시 정리하면 2,607번 가운데 바뀐 것이 없다.
- 열이 5,000개인 테이블은 0.2-0.3초, 바뀌는 것이 3,000개인 ALTER TABLE은 0.1초 걸린다. 조건을 2,000개 넘게 이은 CHECK는 읽개의 한도를 넘어서 그대로 남는다.

### 우리가 정한 것

- Oracle의 속성 그래프나 MySQL의 자원 그룹처럼 새 버전에 있는 것을 원본은 몰라서 낱말마다 줄을 바꾼다. 우리는 한 줄에 둔다.
- SQL*Plus의 `whenever … rollback`, MariaDB 클라이언트 명령, HSQLDB와 Derby의 ALTER SEQUENCE에서 원본이 만드는 끊긴 줄은 따르지 않았다.
- 그 데이터베이스가 모르는 문장에서 원본은 쓰인 빈칸을 두 칸이든 한 칸이든 그대로 둔다. 우리는 한 단계로 들인다.
- MySQL에서 빈칸이 없는 `--name`은 연산자 둘이지만 주석으로 두고 옮기지 않는다.

### 남은 것

- 낱말마다 줄을 바꾼 글: PostgreSQL의 `set x =⏎'5min'`, 뷰 뒤의 `with⏎check⏎option`, H2의 RENAME TO와 AFTER, SQL Server의 `[int]⏎NOT⏎NULL`과 STATISTICS와 ALTER DATABASE, MySQL의 함수 인덱스 키와 파티션의 `engine⏎=⏎innodb`, Oracle의 `using index (create …)`.
- 빈칸 없이 쓴 글: SQL Server의 `drop constraint a,column b`(원소가 둘일 때만 원본은 빈칸을 넣는다), `history_table=dbo.h`의 `=` 뒤, MariaDB의 `check (…),wait 5`, PostgreSQL의 연산자 클래스와 범위 타입의 옵션.
- 여는 괄호 안에 빈칸을 둔 글: MySQL과 H2의 `enum ( 'a', 'b' )`, 함수가 든 인덱스 키 `on t ( lower( a ), b )`.
- 그 데이터베이스에서 길이를 받지 않는 타입 뒤의 괄호(PostgreSQL의 `int (5)`)는 원본이 쓰인 그대로 두지만 우리는 빈칸을 없앤다.
- Keep line breaks를 끄면 주석이 든 뷰의 열 이름과 쉼표를 따로 쓴 Oracle의 `add (…)`가 다르다.
- Change item을 새 줄에 두면(TABLE_ALTER_ITEM_WRAP=1) MariaDB의 `add system versioning`과 PostgreSQL의 텍스트 검색 설정이 다르다.
- 오른쪽 끝 가까이에서 시작하는 IN 목록은 원본보다 일찍 줄을 바꾼다.
- SQL Server의 끝나지 않은 ALTER TABLE은 다시 정리하면 바뀌는 것이 있다.

## 행을 바꾸는 문장과 스크립트의 틀 (INSERT, UPDATE, DELETE, MERGE, SET, COPY, 문장 사이, 주석, 깨진 문장, Case 탭)

### 하는 일

- `changes.js`, `changes-parts.js`, `changes-tables.js`는 INSERT, UPDATE, DELETE, MERGE, REPLACE, INSERT ALL이다. ON DUPLICATE KEY, ON CONFLICT, RETURNING, OUTPUT, LIMIT, 파티션, H2의 MERGE KEY, `insert … exec`도 안다. 그 방언이 모르는 절은 원본처럼 절의 첫 낱말에서만 줄을 바꾼다.
- `changes-inner.js`는 WITH 안에 있는 INSERT, UPDATE, DELETE, MERGE다(PostgreSQL). 쓰인 줄을 그대로 두고, 새 줄에 오는 절만 그 절이 딸린 곳에서 한 단 오른쪽에 둔다. 한 줄이 너무 길면 AS부터 다음 줄로 간다.
- 루틴 안의 ON CONFLICT와 ON DUPLICATE KEY 뒤 SET은 한 줄에 쓰였고 들어가면 한 줄에 둔다. MySQL의 `update a,b`와 `delete a,b from`은 쉼표를 쓰인 대로 둔다.
- 문장 뒤의 세미콜론과 같은 줄의 주석도 줄의 너비 120에 넣는다. SQL Server에서 MERGE의 세미콜론만 넣지 않는다.
- MERGE의 ON과 WHEN 조건 안에 있는 질의는 짧아도 절마다 줄을 바꾼다. 루틴 안에서는 그러지 않는다.
- `matrix.js`는 VALUES 뒤의 행이다. 표처럼 맞추기, 이름 줄까지 맞추기, 짧은 행 모으기를 한다. 다른 값보다 훨씬 넓은 값은 열의 너비에 넣지 않는다.
- `changes-returning.js`는 RETURNING과 OUTPUT이다. OUTPUT만 값마다 줄을 준다.
- `statements.js`는 SET, COPY, LOAD DATA, CALL, PREPARE, EXPLAIN, VACUUM처럼 행을 묻지도 바꾸지도 않는 문장이다.
- `script.js`는 문장 사이다. 빈 줄은 세미콜론이나 GO 뒤에 셋까지, 다른 곳에는 둘까지 남는다. 세미콜론, GO, 빗금 줄, DELIMITER, 문장 뒤와 앞의 주석을 다룬다.
- `broken.js`는 읽개가 모르는 문장이다. 빠진 이름이나 값, 닫는 괄호를 있다고 치거나 남는 낱말을 빼고 다시 읽는다. 짐작한 것은 글에 들어가지 않는다. 뺀 낱말과 그 뒤에서 뜻을 알 수 없는 곳은 쓰인 그대로 두고, FROM이나 WHERE처럼 절을 여는 낱말에서만 줄을 바꾼다. 닫지 않은 괄호 안에서는 줄을 바꾸지 않는다. 한 문장에 짐작은 16번까지, 스크립트 전체에 토큰 400,000개까지만 읽는다.
- 첫 낱말을 모르는 문장(`selct a from t`)은 그 방언에서 문장을 여는 낱말이 나올 때까지 빈칸과 들여쓰기까지 그대로 둔다.
- 주석은 어느 자리에 있든 그 자리에 남는다. 자기 줄에 있는 주석은 절 앞, JOIN 앞, 쉼표와 원소 앞, 괄호 안, AND 앞에서 저마다 원본과 같은 열에 선다. 첫 열에 있는 주석은 첫 열에 남는다.
- 따옴표나 주석이 닫히지 않은 글은 그 문장 앞까지만 정리한다. 더 앞에서 따옴표가 빠졌을 수 있으므로, 읽지 못하는 문장이나 여러 줄에 걸친 문자열이나 낱말에 붙은 문자열이 있는 문장부터는 바꾸지 않는다.
- 패키지에서 떼어 낸 Oracle 루틴(`procedure p is begin … end;`)은 CREATE가 없어도 한 문장으로 정리한다. 원본처럼 줄의 처음에 있을 때만 그렇게 한다.
- `words.js`와 `words-known.js`는 Case 탭이다. 낱말을 키워드, 이름, 따옴표로 묶은 이름, 타입, 사용자 타입, 내장 함수로 나누고 저마다 대소문자와 따옴표를 바꾼다. 읽개가 낱말만 넘겨주는 문장(GRANT, COPY 등)에서는 키워드 목록으로 나눈다.
- 매개 변수 `?`, `:name`, `$1`, `${name}`, `#{name}`, sqlcmd의 `$(name)`은 한 낱말이다. `t_${year}`처럼 이름과 붙은 것도 한 낱말이라 빈칸이 들어가지 않는다. PostgreSQL에서 `a=?`처럼 기호에 붙은 물음표는 원본처럼 붙은 채로 둔다. 연산자의 일부일 수 있어서다.
- SQL*Plus의 `&name`, `&&name`, 파이썬 드라이버의 `%s`, `%(name)s`, 템플릿의 `<%= x %>`에는 빈칸을 넣지 않는다. 깨진 문장에서도 값 하나로 읽는다.
- `COPY … FROM STDIN;` 뒤의 데이터 줄은 `\.`까지 그대로 둔다. `\.`가 없으면 글의 끝까지다.
- SQL*Plus의 줄(PROMPT, SPOOL, DEFINE, EXEC 등)과 sqlcmd, sqlite3, psql의 명령 줄은 빈칸과 대소문자까지 그대로 둔다. PROMPT 뒤의 글은 화면에 찍히는 글이다.
- `@formatter:off`부터 `@formatter:on`까지의 줄과 Disable formatting을 켠 글은 바뀌지 않는다. 표시 주석은 그 줄의 끝에 있어야 한다.
- 고른 부분만 정리할 때는 그 부분에 닿는 빈칸만 바꾼다.

읽개(`src/db/syntax`)가 읽지 못하던 문장도 읽는다. SQL Server의 `from (delete … output …) as d`, MySQL의 `drop user 'a'@'%'`, Oracle의 `call p(1) into :x`, 괄호로 시작하는 목록(`a in ((select 1), 2)`), H2의 SCRIPT, RUNSCRIPT, HELP다. SQL Server에서는 읽지 못하는 UPDATE의 다음 줄에 온 SET을 그 UPDATE에 넣는다.

### 설정

- INSERT와 UPDATE 묶음, 세미콜론, 빈 줄, Case 탭의 모든 선택지를 PostgreSQL, MySQL, Oracle, SQL Server, SQLite의 글 32-103개씩으로 견주었다.
- 새로 쓴 스크립트의 문장에 설정 하나를 아무렇게나 바꾸면 640번 가운데 636번이 같다. 다른 넷 가운데 하나는 일부러 다르게 했다(MySQL의 `"x"`에서 따옴표를 벗기지 않는 것).
- 설정 둘을 한꺼번에 바꾸면 여섯 방언에서 1,800번 가운데 1,774번(98.6 %)이 같다. 앞서 잰 다른 글로는 PostgreSQL 897/900, SQL Server 569/575, MySQL 370/372, Oracle 378/383이다.
- 표처럼 맞추기, 이름 줄, 줄 바꾸기를 함께 바꾼 144가지와 160가지는 모두 같다. 여는 괄호와 닫는 괄호의 선택지는 138/140, 내용과 닫는 괄호는 169/175다.
- INSERT, SET, 공통, 세미콜론 설정 하나를 바꾸면 일곱 방언에서 4,041번 가운데 4,027번(99.7 %)이 같다.
- 아무 설정이나 둘을 바꾸면 마지막으로 잰 글에서 2,390번 가운데 2,366번(99.0 %)이 같다.
- MySQL의 `value (…)`, `values row(…)`, 빈 괄호, `as new`가 있는 글에서는 여는 괄호 24/32, 닫는 괄호 26/40, 줄 바꾸기 29/32다.
- SET의 값을 아래 줄에 두면(SET_EL_LINE) ON CONFLICT와 ON DUPLICATE KEY의 값은 SET이나 UPDATE라는 낱말에서 한 단 오른쪽에 선다. 값이 하나면 줄에서 한 단이다. 줄 바꾸기가 '길면 나누기'여도 저마다 한 줄을 받는다.
- SET의 줄 바꾸기를 '쓰인 대로'로 두어도 너비를 넘는 줄은 쉼표 뒤에서 나눈다. OUTPUT의 값도 같다. INSERT의 목록은 이 설정에서 나누지 않는다.
- `OUTPUT … INTO t (a, b)`의 이름은 일반 목록의 설정을 따른다.
- VALUES 아래에 행을 두는 설정과 괄호를 새 줄에 두는 설정은 INSERT ALL, H2의 MERGE KEY, 괄호 안의 VALUES에도 듣는다. H2의 MERGE KEY에서 이름의 괄호는 INSERT가 아니라 일반 목록의 설정을 따른다.
- 줄 바꿈을 남기지 않는 설정에서도 INSERT의 괄호 안 쉼표 옆 줄 바꿈은 남는다.
- 이름에 따옴표를 붙이는 설정과 이름의 대소문자 설정을 함께 켜면, 따옴표를 받는 이름은 대소문자를 바꾸지 않는다. 따옴표 안에서는 대소문자가 뜻을 바꾸기 때문이다. 따옴표를 떼는 이름은 보통 이름의 설정을 따른다.
- `SET(a, b)`와 `VALUES(1)`에는 빈칸을 넣고, `RETURNING(a)`와 `INSERT INTO t(a)`는 붙은 대로 둔다.
- OUTPUT의 값은 SELECT가 아니라 SET의 설정을 따른다. SQL Server에서 MERGE의 세미콜론은 문장의 일부라 세미콜론 설정이 듣지 않는다.
- Case 탭을 문장 2,272개로 다시 재면 Keywords To upper는 2,196개가 같다. 문장 1,200개로 재면 Identifiers To upper 1,143개, Built-in types To upper 1,173개, Built-in functions To upper 1,193개가 같다. PL/pgSQL의 PERFORM과 RAISE의 낱말, 예외의 이름(OTHERS), 커서의 `%NOTFOUND`, Oracle 트리거의 INSERTING도 키워드로 본다.
- 부분을 만들 때 잰 Keywords는 PostgreSQL 89개 가운데 85개, MySQL 103개 가운데 98개, Oracle 72개 가운데 71개, SQL Server 91개 가운데 90개, SQLite 39개 모두 같다. 표본 파일의 낱말로 세면 대소문자를 바꾼 낱말의 97.5-99.0 %가 같다.

### 원본과 견준 결과 (2026-12-26)

일부러 자르거나 망가뜨린 폴더를 뺀 표본 7,683개에서 문장마다 원본과 글자 하나까지 같은 비율이다.

| 종류 | 쓰인 그대로 | 한 줄로 이은 것 | 빈칸마다 줄을 바꾼 것 |
|---|---|---|---|
| INSERT | 98.3 % (7,134 / 7,257) | 98.3 % | 95.9 % |
| INSERT ALL | 100 % (25 / 25) | 100 % | 96.0 % |
| UPDATE | 98.4 % (6,477 / 6,580) | 98.4 % | 95.1 % |
| DELETE | 98.4 % (2,058 / 2,091) | 98.3 % | 84.0 % |
| MERGE | 91.4 % (469 / 513) | 91.4 % | 90.6 % |
| CALL | 99.0 % (399 / 403) | 99.0 % | 93.8 % |
| EXEC | 100 % (790 / 790) | 100 % | 98.7 % |
| SET | 99.3 % (448 / 451) | 99.3 % | 91.8 % |
| LOAD DATA | 100 % (156 / 156) | 100 % | 88.5 % |
| TRUNCATE | 100 % (51 / 51) | 100 % | 92.2 % |
| 트랜잭션 | 94.1 % (112 / 119) | 95.8 % | 91.8 % |
| EXPLAIN | 90.2 % (46 / 51) | 90.2 % | 78.4 % |
| VALUES로 시작하는 문장 | 79.2 % (38 / 48) | 79.2 % | 64.6 % |
| 읽개가 모르는 문장 | 73.7 % (2,126 / 2,885) | 73.8 % | 36.2 % |
| 문장 사이의 빈칸과 줄 | 99.2 % (114,611 / 115,487) | 99.2 % | 99.3 % |
| 모든 문장 | 97.4 % (112,433 / 115,487) | 97.3 % | 92.6 % |
| 모든 문장이 같은 파일 | 85.7 % | 85.6 % | 73.0 % |

- MERGE가 있는 방언만 세면 MERGE는 482개 가운데 469개(97.3 %)다. 나머지는 MySQL, MariaDB, SQLite의 글이다.
- SQL Server의 INSERT와 UPDATE에서 다른 것은 대부분 열 이름이 `begin`인 파일 셋에서 나온다. 원본은 그 이름을 블록의 시작으로 읽고 그 뒤를 모두 들여 쓴다.
- 표본에 없던 글을 새로 써서 견주었다. 이주 스크립트, pg_dump와 mysqldump와 SSMS의 덤프, liquibase, 앞 쉼표를 쓰는 사람의 글, 100-380줄 프로시저까지 30개다. 25개가 끝까지 같고, 세 개는 아래의 "우리가 정한 것"에서만 다르고, 둘은 문장마다 틀린 글에 닫지 않은 따옴표가 있어 손대지 않는다.
- 문법에 맞게 아무렇게나 만든 스크립트에서는 문장의 99.4 %, 99.1 %, 98.5 %가 같다. 앞의 표와 같은 순서다.
- 주석을 낱말 사이마다 넣은 글은 PostgreSQL에서 98.7 %, 자기 줄에 넣은 것은 MySQL 98.1 %, SQL Server 95.2 % 같다.
- 고른 부분만 정리하면 새 스크립트에서 줄을 고른 것 98번 가운데 93번, 문장을 고른 것 94번 모두, 아무 자리나 고른 것 100번 가운데 84번 같다. 고른 부분 밖의 글자가 바뀐 일은 없다.
- 잘못 친 글 92개는 PostgreSQL 81개, MySQL 80개, Oracle 79개, SQL Server 74개가 같다.
- 표본 4,783개에서 예외, 잃은 낱말, 규칙이 거절한 문장, 1초를 넘은 글은 없다. 정리한 글을 다시 정리하면 쓰인 그대로는 25개, 빈칸마다 줄을 바꾼 것은 84개가 또 바뀐다. 모두 깨진 문장이나 루틴의 열이다.
- 표본에서 따옴표를 하나씩 빼면 4,500번 가운데 2,400번은 앞쪽이 정리되고, 원래 문자열이던 글이 바뀐 일은 없다.
- 5,000줄은 0.1-0.4초, 행이 30,000개인 INSERT는 0.6-1.9초다. 깊이 3,000으로 겹치거나 이은 글은 0.3초를 넘지 않는다. 읽개의 한도(깊이 90, 이어진 조건 2,000개)를 넘은 문장은 쓰인 그대로 남는다.

### 우리가 정한 것

- `GO 5`는 한 줄로 둔다. 원본은 둘로 나누어 뜻을 바꾼다. Oracle에서 `select …; /`처럼 문장 뒤에 붙은 빗금은 다음 줄로 보낸다.
- 원본이 모르지만 그 데이터베이스가 아는 것(H2의 ON DUPLICATE KEY, DELETE의 별칭)은 아는 문장처럼 정리한다. MySQL과 SQLite의 MERGE처럼 서로 모르는 것도 보통의 모양으로 둔다.
- 짐작으로 이름이라고 본 낱말(GRANT, COPY, COMMENT 등의 이름)에는 따옴표를 두르지 않는다. 틀리면 문장이 깨지기 때문이다. 그래서 Quote를 고르면 그런 문장은 원본과 다르다.
- 변수(`@rows`)와 Oracle의 `:new`는 원본처럼 Identifiers의 설정을 따르고, SQL Server의 `@@rowcount`는 Built-in functions의 설정을 따른다. 선언과 쓰는 곳이 함께 바뀐다.
- 템플릿이 만드는 이름 `t_${x}_z`와 `${a}${b}`는 떼지 않는다. 원본은 두 번째 조각을 뗀다.
- 명령 줄의 낱말은 Case 설정이 있어도 바꾸지 않는다. 원본은 PROMPT 뒤의 글을 FROM에서 나누기도 한다.
- 끝나지 않은 문장 다음 줄에 온전한 문장이 오면 그 문장은 보통의 모양으로 둔다. PostgreSQL과 H2의 원본은 앞 문장에 끌어다 붙인다.
- SQLite에서 별칭 없는 표 이름 바로 뒤의 RETURNING은 새 줄에서 시작한다. 원본은 별칭으로 읽어 그 줄에 둔다.
- `&name`, `%s`, `%(name)s`는 떼지 않는다. 원본은 `& name`, `% s`, `%(name) s`로 떼어 스크립트를 못 쓰게 만들 때가 있다.
- 닫지 않은 따옴표가 있으면 앞쪽도 조심해서만 정리한다. 원본은 모두 정리하므로, 앞에서 따옴표가 빠졌으면 문자열 안의 빈칸까지 바꾼다.
- 읽개의 한계인 깊이 90보다 깊게 겹친 문장은 그대로 둔다.

### 남은 것

- 줄을 잘게 나눈 깨진 문장. 원본이 같은 낱말을 자리마다 다르게 두는 규칙을 다 찾지 못했다. 끝나지 않은 문장과 다른 문장이 한 줄에 있으면(`select a, insert into …`) 16개 가운데 6-8개만 같다.
- SQL Server의 `from (delete … output …) as d`와 `from (merge … output …) as d`. 한 줄에 쓰면 같지만 여러 줄에 쓰면 절의 들여쓰기가 다르다. 읽개가 괄호 안을 읽지 않는다.
- MySQL의 `values row(…)`, `value (…)`, 빈 괄호의 괄호 설정. DELETE의 STRAIGHT_JOIN.
- 너비 끝에 걸린 드문 것: WITH 안의 한 줄짜리 INSERT에서 값에 함수 호출이 있는 것, 이어진 식으로 끝나는 짧은 행 뒤의 긴 주석, 세미콜론 뒤의 주석 둘.
- `values -- 주석` 뒤의 행을 아래 줄에 두는 설정, 블록 밖의 Oracle `values t_rec`, `format json`의 타입 대소문자.
- 설정이 셋 이상 겹치는 자리: 값이 하나인 괄호에 여는 괄호와 닫는 괄호를 함께 옮긴 것, OR 앞의 주석과 WHERE_EL_WRAP.
- 루틴 안에서 문장의 가운데부터 고른 부분. 원본은 고르지 않은 줄의 `=`까지 열에 넣는다.
- MySQL에서 `#{name}`은 원본처럼 주석이다. MyBatis 글은 `#` 뒤가 그대로 남고, XML의 `<if`는 원본처럼 `< if`가 된다.
- PostgreSQL에서 `a=%s`는 `=%`가 연산자라 `a =%s`가 된다.

## 질의와 식 (SELECT, WITH, UNION, FROM, WHERE, GROUP BY, ORDER BY, CASE, 함수 호출, 연산)

### 하는 일

- `queries.js`는 SELECT의 절과 WITH, UNION, INTO, LIMIT, FOR UPDATE이다. `conditions.js`는 WHERE, HAVING, GROUP BY, ORDER BY이고, `sources.js`는 FROM 안의 테이블, JOIN, 함수, 별칭, 힌트이다. `subqueries.js`는 괄호 안의 질의를 한 줄에 둘지 나눌지 정한다. `patterns.js`는 PIVOT, UNPIVOT, MATCH_RECOGNIZE, MODEL이다.
- `expressions.js`는 연산, IN, BETWEEN, CASE, 캐스트, 배열, 값으로 쓴 질의이고, `calls.js`와 `call-names.js`는 함수 호출, 창 함수(OVER, WINDOW), WITHIN GROUP, FILTER, KEEP이다. 방언마다 어느 함수 이름 뒤의 괄호를 띄우는지도 여기에 있다.
- `weight.js`는 글의 길이를 원본처럼 센다. 글자 수에 낱말 양쪽의 반 글자를 더하고 절을 여는 낱말과 괄호 안은 달리 센다. 72 이하인 식은 우리가 줄을 나누지 않는다. 69 이하인 하위 질의는 짧은 질의이고, 새 줄에 오면 한 단계 더 들어간다. 괄호 옆에 줄바꿈이 있으면 72까지가 짧은 질의이다. 120을 넘는 목록은 요소마다 한 줄이 된다. SELECT만이 아니라 INTO, OVER, 값으로 쓴 질의에서도 그렇다. 길이를 재어 본 글 173개에서 모두 맞는다.
- `clause-columns.js`는 절의 첫 낱말을 왼쪽이나 오른쪽에 맞추는 설정이다.
- 하위 질의는 글에 줄바꿈이 없고 테이블이 하나이고 짧으면 한 줄에 둔다. 줄바꿈이 있으면 절마다 한 줄이 된다. WITH의 질의가 한 줄에 들어가지 않으면 그 안의 절에서 나눈다. 넘치는 곳 앞에 나눌 자리가 없으면 AS부터 다음 줄로 보낸다.
- 줄 끝의 주석은 SELECT의 목록, FROM의 테이블, WHERE와 HAVING의 조건, GROUP BY, ORDER BY, WITH의 질의에서 각각 한 열에 선다. 문장의 마지막 주석은 맞추지 않는다. 제 줄에 있는 주석은 뒤에 오는 것 위에 선다. 둘째 JOIN부터는 한 단계만 들인다.
- 글에 있던 빈 줄은 절, 목록의 요소, AND와 OR, WHEN과 ELSE 앞에서만 남는다. 식의 안과 ON, USING, OVER, THEN 앞에서는 없앤다.
- 쉼표를 줄 앞에 둔 ORDER BY와 GROUP BY에서는 여러 줄인 요소의 뒷줄을 그 요소가 아니라 줄의 처음부터 센다. 그런 요소 뒤의 ASC와 DESC는 새 줄로 간다.
- 요소를 줄 끝까지 채우는 목록에서는(ORDER BY가 처음부터 그렇다) 글에 줄바꿈이 있던 요소가 새 줄에서 시작한다. 정리한 뒤에 그 요소가 한 줄이 되더라도 그렇다. ASC나 DESC 앞에 줄바꿈이 있으면 그렇게 하지 않는다.
- 괄호 안의 JOIN, 이름 붙은 창, `sum(x) (+)`, MySQL의 색인 힌트, SQL Server의 테이블 힌트, ODBC의 `{fn …}`와 `{d …}`, PIVOT 뒤의 JOIN, WITH ORDINALITY, 값으로 쓴 ROW도 원본의 자리에 둔다.
- 이름을 붙인 인자의 `=>` 옆 빈칸은 쓰인 그대로 두고, `:=` 옆에는 늘 빈칸을 둔다.
- LIKE의 ESCAPE 글자 뒤에 온 조건은 원본처럼 그 조건과 한 덩어리로 본다(`a like 'x' escape '!' and b = 1`). 원본이 `and`를 새 줄로 보내지 않는다.

읽개(`src/db/syntax`)에서는 다섯을 고쳤다. PostgreSQL의 `from only (t)`를 읽는다. ON 없이 JOIN만 수천 번 이어진 글에서 스택이 넘치지 않고 모르는 문장이 된다. MySQL의 색인 힌트가 쉼표로 이어진 것(`use index (a), ignore index (b)`), Oracle의 `(a - b) day to second`, 중괄호로 시작하는 ODBC 날짜와 함수를 읽는다.

### 설정 (Queries 탭의 SELECT, WITH, FROM, WHERE, ORDER BY, Subquery와 Expressions 탭)

이 묶음에 있는 줄의 모든 선택지를 글 73개(쓰인 그대로, 한 줄로 이은 것, 빈칸마다 줄을 바꾼 것)에서 원본과 견주었다. 아래의 수는 설정이 원본의 답을 바꾼 글 가운데 우리와 같은 것이다.

| 방언 | 같은 글 |
|---|---|
| PostgreSQL | 99.9 % (1,031 / 1,032) |
| Oracle | 99.9 % (1,019 / 1,020) |
| SQL Server | 99.3 % (990 / 997) |
| MySQL | 99.9 % (1,031 / 1,032) |
| H2 | 99.9 % (1,000 / 1,001) |

- PostgreSQL에서는 따로 글 11개의 빈칸 자리마다 줄을 바꾸고 선택지를 모두 바꾸어 31,200번 견주었다. 31,150번(99.84 %)이 같다. 다른 것은 `order`와 `by` 사이, `desc`와 `nulls last` 사이에 줄바꿈이 있는 글이다.
- 두 설정을 함께 바꾼 것도 견주었다. SELECT, WITH, FROM, WHERE, ORDER BY, Subquery 묶음과 Common 묶음에서 두 줄을 고르는 모든 짝 4,127개를 글 13개로 하나씩 정리했다. PostgreSQL과 SQL Server에서 저마다 53,651번 가운데 53,638번(99.98 %), Oracle에서 49,524번 가운데 49,501번(99.95 %)이 같다. 식의 설정(Binary expression, Cortege, Function call, CASE)은 묶음 안의 모든 짝이 PostgreSQL, Oracle, MySQL에서 100 %이다. 모든 묶음에서 아무렇게나 두 설정을 골라 줄바꿈이 많은 글 72개에 넣으면 방언 다섯에서 99.80 %에서 99.87 %, 셋을 고르면 99.8 %이다.
- 새 줄에 두는 설정(Place elements on: New line)은 나누는 설정과 얽힌다. SELECT와 FROM의 요소는 절이 여러 줄일 때만 새 줄로 간다(글에 줄바꿈이 있거나, JOIN이 있거나, 120을 넘을 때). 요소마다 한 줄인 설정(Chop)에서는 늘 간다. WITH, WHERE, ORDER BY는 늘 새 줄로 가고, Chop if long이면 곧바로 요소마다 나뉜다. 괄호 안의 ORDER BY는 줄바꿈이 없고 120을 넘지 않으면 제 줄에 남는다.
- 여러 줄에 걸쳐 열을 맞추는 설정(WITH의 AS, JOIN의 테이블)은 줄을 여는 것만 맞춘다. 한 줄에 둘이 있으면 뒤의 것은 그대로 둔다.
- 줄 주석이 든 글 118개를 선택지 25가지로 하나씩 정리해 견주었다. 어느 선택지에서도 110개 이상이 같다.
- SQL Server에서 다른 것은 그 데이터베이스가 모르는 LIMIT, USING, `||`가 든 글이다.
- SELECT의 Treat asterisk as a regular element는 우리가 물은 글 12개에서 원본의 모양을 바꾸지 않았다. 우리도 바꾸지 않는다.

### 원본과 견준 결과 (2026-12-26)

문장마다 원본과 글자 하나까지 같은 비율이다. 표본 파일 3,000개이고, 일부러 깨뜨린 문장도 들어 있다. 첫 표는 만들 때 쓰던 표본이고, 둘째 표는 만들 때 보지 않은 다른 3,000개이다.

| 종류 | 쓰인 그대로 | 한 줄로 이은 것 | 빈칸마다 줄을 바꾼 것 |
|---|---|---|---|
| SELECT | 98.1 % (13,904 / 14,167) | 98.2 % (13,759 / 14,017) | 94.9 % (13,089 / 13,787) |
| UNION, EXCEPT, INTERSECT | 95.6 % (280 / 293) | 95.6 % (280 / 293) | 92.8 % (272 / 293) |
| CREATE VIEW의 질의 | 97.4 % (486 / 499) | 97.3 % (477 / 490) | 95.9 % (402 / 419) |
| VALUES | 92.3 % (12 / 13) | 92.3 % (12 / 13) | 76.9 % (10 / 13) |
| TABLE | 83.3 % (5 / 6) | 83.3 % (5 / 6) | 33.3 % (2 / 6) |
| 다섯 부분의 문장 모두 | 96.9 % (28,986 / 29,912) | 97.0 % (28,573 / 29,447) | 92.0 % (25,923 / 28,177) |

| 다른 표본 | 쓰인 그대로 | 한 줄로 이은 것 | 빈칸마다 줄을 바꾼 것 |
|---|---|---|---|
| SELECT | 97.6 % (14,790 / 15,148) | 97.6 % (14,653 / 15,007) | 93.9 % (13,872 / 14,776) |
| UNION, EXCEPT, INTERSECT | 97.4 % (228 / 234) | 97.4 % (228 / 234) | 95.3 % (223 / 234) |
| CREATE VIEW의 질의 | 97.0 % (425 / 438) | 97.2 % (417 / 429) | 95.2 % (355 / 373) |

방언마다 보면 쓰인 그대로의 SELECT와 UNION은 MySQL, MariaDB, PostgreSQL, Oracle, H2에서 99.2 %에서 99.6 %까지 같다. SQLite는 94.8 %, SQL Server는 89.7 %이다. 그 둘의 표본에는 예약어를 이름으로 쓴 글과 그 데이터베이스가 모르는 글이 많다.

깨진 문장이 없는 글로는 다음과 같다.

| 글 | 같은 비율 |
|---|---|
| 규칙으로 지어낸 질의 4,200개, 방언 일곱 | 99.2 % (4,168 / 4,200) |
| 줄의 끝(120자)에 한 글자씩 다가가는 글 1,534개 | PostgreSQL, Oracle, MySQL 99.9 %, SQL Server 98.5 % |
| 사람이 쓰는 글로 새로 지은 문장 417개(보고서, 옮기기, 만들어 낸 스크립트), 쓰인 그대로, 한 줄로 이은 것, 탭과 CRLF로 쓴 것 | 98.8 % (412 / 417) |
| 그 문장을 사람이 나눌 만한 곳에서 여러 가지로 나눈 것 일곱 | 92.8 %에서 98.8 % |
| 그 문장의 빈칸마다 줄을 바꾼 것 | 84.1 % (361 / 429) |
| 줄바꿈이 있는 식 42개를 절마다, 쉼표를 앞과 뒤에 두고 넣은 글 | PostgreSQL 100 % (1,914 / 1,914), Oracle, MySQL, H2 100 % (576 / 576), SQL Server 97.0 %, SQLite 95.3 % |
| 공개된 PostgreSQL 스크립트 8개 | 99.3 % (939 / 946), 한 줄로 이은 것 99.5 %, 빈칸마다 줄을 바꾼 것 96.5 % (613 / 635) |
| 흔한 질의의 빈칸 자리 하나마다 줄을 바꾼 것 | 93.3 % (4,668 / 5,005) |
| 같은 자리에 빈 줄을 넣은 것 | 90.4 % (4,525 / 5,005) |
| 주석이 없을 때 원본과 같은 질의에서, 줄마다 그 뒤나 위에 주석을 단 것 | 99.9 % (4,892 / 4,896) |
| 낱말 사이의 모든 자리에 주석을 열세 가지로 넣은 것 | PostgreSQL 98.7 %, MySQL 97.6 %, SQL Server 95.0 %, Oracle 90.9 %. DISTINCT와 TOP만 모은 글에서는 84.8 %에서 94.2 % (SELECT와 DISTINCT 사이의 주석) |
| 고른 범위만 정리한 것 500번 | 문장을 고르면 96 % (161 / 167), 줄을 고르면 93 % (147 / 158), 아무 데서나 자르면 84 % (140 / 166). 범위 밖은 한 번도 바뀌지 않았다 |

- 낱말을 빼고 겹치고 바꾸고, 아무 데나 주석과 줄바꿈을 넣고, 설정을 아무렇게나 고른 글 55,000개쯤을 정리했다. 글자를 잃은 것, 예외로 끝난 것, 느린 것이 없다. 거기서 드러난 규칙의 예외 일곱은 고쳤고, 낱말 검사가 막은 글(예순 개쯤, 거의 `4 .`처럼 떨어진 점)은 쓰인 그대로 남는다.
- 정리한 글을 다시 정리하면 표본 1,595개 가운데 11개가 또 바뀐다. 거의 모두 깨진 문장이다. 낱말이나 주석을 잃은 파일은 없다.
- 5,201줄 스크립트는 이 컴퓨터에서 0.30-0.56초, 열이 5,000개인 SELECT는 0.1초 걸린다.

### 우리가 정한 것

- 연산자 옆의 빈칸을 없애는 설정에서 `a - -b`는 `a- -b`로 둔다. 원본은 `a--b`로 써서 뒤를 주석으로 만든다.
- 배열의 범위에 빈칸이 있으면(`a[1 : 2]`) 그대로 둔다. 원본은 붙이는데, 붙인 `:2`를 우리 읽개는 매개변수로 읽는다.
- 원본이 모르는 문법이지만 그 데이터베이스가 아는 것은 보통의 모양으로 둔다. H2의 WITHIN GROUP과 QUALIFY, SQL Server의 WINDOW, Oracle과 SQL Server의 IS TRUE, MySQL의 FETCH FIRST가 그렇다. 원본은 그런 글에서 줄을 엉뚱한 곳에 두거나 뒤를 한 줄로 이어 붙인다.
- MySQL의 STRAIGHT_JOIN과 SQL Server의 CONTAINS, FREETEXT는 원본이 하는 대로 했다(`where contains (a, 'b')`, STRAIGHT_JOIN 앞에서 줄을 바꾸지 않음).
- 이름으로 쓴 예약어(`where int = 1`)는 이름으로 본다. 원본은 거기서 읽기를 멈추고 뒤를 그대로 둔다.

- 따옴표를 바꾸는 설정은 변수(`@a`)를 건드리지 않고, 대소문자와 따옴표를 바꾸는 설정은 따옴표로 쓴 별칭(`as 'a'`)을 건드리지 않는다.
- 읽개의 한도를 넘는 문장은 그대로 둔다. 괄호나 하위 질의가 90겹을 넘거나, 연산이 2,000개 넘게 이어지거나, UNION이 1,000개를 넘는 문장이다.

### 남은 것

- 표본의 SELECT에서 다른 것은 거의 셋이다. 예약어를 이름으로 쓴 글, 그 방언이 모르는 글(SQL Server의 하위 질의 안 WITH, H2와 SQLite의 WITHIN GROUP, SQLite와 SQL Server의 EXTRACT), 일부러 깨뜨린 글이다.
- 낱말 한가운데에 줄바꿈이 있는 드문 글은 한두 단계 다르게 들어간다. `connect⏎by nocycle`, `fetch first⏎10`, `with⏎ordinality`, `indexed⏎by`, `cross⏎join`이 겹친 것, MATCH_RECOGNIZE의 안, XMLTABLE의 `path⏎'x'`, SQL Server의 창 틀(`rows between … ⏎and current row`)이다.
- 두 낱말 사이에 주석이 둘 있거나, `in (`와 `cast(` 뒤의 주석, `is -- c⏎null`, START WITH와 ORDER SIBLINGS BY 안의 주석, `with (` 힌트 안의 주석은 자리가 다르다.
- `{oj …}`, `the(select …)`, `table(a.b)(+)`, `rows from (…)`, TOP의 괄호 안에 든 질의, MySQL 8의 `as rank`는 원본과 모양이 다르다.
- 길이가 꼭 한도에 걸린 글 가운데 이름 붙은 창(27-36자), MATCH AGAINST(44, 45, 98-100자), DATE_ADD(69자)는 한 글자쯤 이르거나 늦게 나뉜다.
- 설정 둘이 얽힌 것 가운데 남은 것이 있다. Keep as is로 둔 절의 첫 낱말과 하위 질의의 자리, 하위 질의를 줄마다 나누는 설정과 앞에 둔 쉼표, 새 줄에 둔 요소와 쉼표를 앞에 둔 창 함수이다. WITH와 UNPIVOT, NOCYCLE, ROLLUP이 새 줄 설정을 만난 글도 몇 가지 다르다.
- WHERE의 조건을 새 줄에서 시작하는 설정에서, 여러 줄인 조건 뒤에 줄 주석이 있으면 원본은 첫 조건을 덜 들인다. 우리는 그대로 둔다.
- 한 줄로 쓴 긴 WITH의 조건은 한 번 더 정리해야 AND마다 나뉜다. 원본도 똑같다.

## 0.502.0 첫 빌드에서 고친 것

첫 빌드(커밋 91cdae50)는 설치해서 눌러 보고 릴리스하지 않았다. 세 가지를 고쳐 다시 빌드했다.

- **방언을 정하지 않은 파일에서 Case 설정을 바꾸면 아무것도 정리되지 않았다.** Keywords를 To upper로 고르면 모든 문장이 "다른 방언에서는 뜻이 다르다"는 쪽으로 갔다. 대소문자만 바뀐 낱말을 다른 낱말로 보았기 때문이다. AS를 넣는 설정과, 줄 끝 주석이 있는 목록에서 쉼표를 앞에 두는 설정도 그랬다. 이제 설정 150줄의 모든 값을 방언 없는 글에 넣어 보는 시험이 있다(`test/sql-layout-safety.test.js`).
- **앞 파일에 고른 글이 남아 있으면 다음 파일에서 첫 문장만 정리되었다.** 새 파일의 캐럿이 맨 앞에 있으면 Code OSS가 "고른 글이 있다"는 표시를 고치지 않아서, Ctrl+Alt+L이 고른 부분의 정리로 갔다. SQL만이 아니라 모든 언어에서, 이 키를 넣은 때부터 0.501.0까지 있던 결함이다. 파일이 바뀔 때도 표시를 고친다(`desktop/editor-context-keys.cjs`).
- **서버의 SQL 모드만 알고 스키마는 아직 읽지 않은 데이터 소스에서 역슬래시를 잘못 읽었다.** 콘솔의 다른 기능이 쓰는 규칙을 그대로 넘긴다.

## 설치본 결과

0.502.0 설치본을 받아 설치하고 눌러 봤다(2026-12-27).

- 앱 두 개로 눌렀다. 첫 빌드에서 세 가지를 찾아 고치고 다시 빌드했다(위). 고친 것, 콘솔, 파일, 폴더와 메뉴는 고친 빌드에서, 나머지는 첫 빌드에서 확인했다.
- **콘솔**: `Ctrl+Alt+L`이 SQLite 콘솔의 문장을 정리한다. 캐럿은 있던 낱말에 남고, `Ctrl+Z` 한 번에 모두 돌아온다. 고른 문장만 정리하면 나머지는 그대로다.
- **파일**: 방언을 정하지 않은 PostgreSQL, Oracle, SQL Server, MySQL 파일에서 함수, 프로시저와 질의가 정리기가 내놓는 글과 똑같이 정리되었다.
- **그대로 두는 것**: 닫히지 않은 따옴표 앞의 문장만 정리되고, 상태 표시줄이 몇째 줄부터 그대로 두었는지 말한다. 방언을 모르는 파일에서 Quote를 고르면 문장을 그대로 두고 방언을 정하라고 말한다.
- **Reformat File 창**: Do not keep line breaks를 켜고 Whole file로 실행하니 빈 줄까지 이어졌다. Files에서 폴더를 고르고 `Ctrl+Alt+L`을 누르면 창이 뜨고, Run을 누르면 안의 파일이 모두 정리된다.
- **설정 화면**: Keywords를 To upper로 바꾸면 미리 보기가 바뀌고 Apply가 켜진다. 저장하면 콘솔과 템플릿이 그 설정을 따르고, 처음 값으로 돌리면 저장된 것이 비워진다. 여덟 탭, Oracle 페이지, Preview dialect, 톱니 메뉴를 열어 보았다.
- **옛 설정**: `rocketbrain.sql.formatting.keywordCase`를 적어 두어도 그대로 듣는다.
- **템플릿**: sel, ins, upd, del을 채우면 넣은 줄이 정리된다. `Ctrl+Shift+Enter`로 마친 문장도 그렇다.
- 누르지 못한 것: MySQL, MariaDB, PostgreSQL 서버에 연결된 콘솔(시험으로만 확인), 프로젝트의 코드 스타일 파일 가져오기, 신뢰하지 않은 폴더에서 옛 설정 옮기기, Inline과 Table alias 뒤의 정리, 이름 틀을 바꾼 Create Table 창.
- 주 메뉴의 켜진 행은 Java 429개(꺼짐 98), Database 255개(꺼짐 66)다. 두 모드를 합친 켜진 행은 680개로, 원본 메뉴 행 841개의 80.9%다.
