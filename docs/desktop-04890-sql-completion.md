# Desktop 0.489.0: SQL 코드 완성

SQL 편집기의 완성 목록이 DataGrip처럼 커서 자리에서 쓸 수 있는 것만 보인다. 앞서는 어느 자리에서나 같은 키워드 65개와 모든 테이블이 나왔고, 함수는 없었다.

## 원본에서 본 것

DataGrip 2026.3, second.sqlite의 콘솔에서 목록 43곳과 받아들이기 89가지를 봤다(2026-12-23). 콘솔의 글은 되돌렸다.

- 문장의 첫 자리, `create`, `drop`, `alter table t`, `insert`, 테이블 뒤, 식 뒤, `order by` 식 뒤처럼 자리마다 이어질 수 있는 키워드만 나온다.
- 열은 `id (main.crate) integer`처럼 어디의 것인지와 타입을 함께 보인다. 별칭이 있으면 별칭이 먼저 나오고 열 뒤에는 별칭이 붙는다.
- 열을 모두 쓰는 `id, label`이 한 줄로 나온다. `insert into crate (`에서는 이것을 고르면 닫는 괄호 뒤로 간다.
- 테이블 뒤에서는 `c` 같은 별칭을, `join` 뒤에서는 `main.big b on c.label = b.label`처럼 조건까지 붙인 줄을 준다.
- 키워드는 친 글자의 대소문자를 따르고, 뒤에 빈칸을 넣는다. 빈칸이 이미 있으면 그것을 쓴다. `null`과 `is null` 뒤에는 넣지 않는다.
- 함수는 괄호를 함께 넣고 커서를 그 안에 둔다. 인자가 없는 함수는 괄호 뒤에 둔다. 뒤에 괄호가 있으면 이름만 바꾼다.
- 아래쪽 질의와 WITH의 이름과 열도 나온다.

## 바뀐 것

- src/db/sql-suggest.js: 커서 자리의 종류를 정하고 그 자리의 목록을 만든다. SQLite와 MySQL, MariaDB의 키워드를 따로 두고, 나머지 엔진은 함께 쓴다.
- src/db/sql-suggest-vscode.js: 데스크톱 앱의 모든 SQL 편집기가 이 목록 하나를 쓴다. 넷으로 나뉘어 있던 앞의 목록은 쉰다. 고른 것은 다음에 앞에 나온다(300개까지, 이 컴퓨터에만).
- 한 번 읽은 데이터 소스의 테이블과 열의 이름, 타입을 이 컴퓨터에 남겨 두고, 다시 연결하기 전에도 쓴다(src/db/sql-suggest-vscode.js `keptStructures`).
- src/db/sql-type-hint.js: 함수 이름을 SQLite 117개로 늘렸다.

## 정한 것과 남은 것

- 외래 키가 있으면 그 조건을, 없으면 이름이 같은 열의 조건을 준다. `id`와 기본 키는 이름만으로 잇지 않는다.
- 함수의 인자 목록, 가상 테이블 모듈(`fts5`, `rtree`), `sqlite_master`는 아직 없다.
- `crate.from`처럼 테이블 뒤에서 펼치는 틀은 없다.
- 한 번도 읽지 않은 데이터 소스의 콘솔에는 키워드와 함수만 나온다.
- 테이블 이름을 고를 때 별칭을 저절로 붙이는 설정과, 열을 언제 한정할지 정하는 설정은 아직 표시만 한다.

## 0.488.0 설치본에서 고친 것

- `name.sout`처럼 이름이 라이브 템플릿과 같은 틀은 목록 없이 Tab을 눌렀을 때 펼쳐지지 않았다. 라이브 템플릿이 Tab을 먼저 가져갔다. 점 뒤의 낱말은 라이브 템플릿으로 보지 않는다(desktop/workbench/rocketbrainLiveTemplates.ts).
- Java에서 문장이나 멤버의 첫 낱말, `new` 뒤, 이름 가운데에서는 후보가 하나여도 목록을 보인다. 원본도 그렇다. 이름이 같고 인자만 다른 메서드는 하나로 친다(desktop/workbench/rocketbrainCompletionKeys.ts).
- 목록이 열린 채 Ctrl+Shift+Enter를 누르면 고른 항목을 넣고 문장을 마무리한다.
- `import ` 뒤에서 `static`이 나온다. 엔진이 주지 않는 프로젝트가 있었다(src/java/completion-list.js).
- 중단점 창의 흐린 단추가 점만 하게 보였다(desktop/workbench/rocketbrainWorkbench.css).

## 설치본 결과

설치본 확인 전.
