# Desktop 0.468.0: Table alias

데이터 소스에 붙은 콘솔이나 파일에서 별칭이 없는 표 이름에 캐럿을 두고 Refactor ▸ Extract/Introduce ▸ Table alias...를 누르면, 표 이름 뒤에 그 이름의 첫 글자로 별칭을 붙이고 그 표를 가리키던 `crate.` 같은 한정자를 별칭으로 바꾼다. 그다음 별칭은 편집기 안에서 바로 고쳐 쓸 수 있고, 쓰는 대로 모든 자리가 따라 바뀐다.

## 원본에서 본 것

DataGrip 2026.3, 2026-12-22. second.sqlite에 붙은 console_17과 데이터 소스가 없는 notes.sql(방언 MySQL)에서 시험 줄을 두고 눌러 봤다. 키는 없다. 끝나면 시험 전 글과 캐럿으로 되돌렸다.

- 데이터 소스가 없는 notes.sql에서는 표 이름에 캐럿을 둬도 Extract/Introduce에 Variable…과 Routine...만 있고 Table alias... 줄이 없다.
- console_17에서 `select id, label from crate`의 `crate`에 캐럿을 두면 Extract/Introduce 맨 위에 Table alias...가 나온다. 누르면 `crate c`가 되고, 별칭 `c`가 골라진 채 편집기 안 이름 쓰기가 시작된다. 별칭 뒤에 `//` 표시가 붙고, 별칭이 쓰인 모든 자리가 표시된다. `box`를 치면 `crate box`가 되고 Enter로 끝난다. Escape로 끝내도 별칭은 남는다.
- `select crate.id, crate.label from crate where crate.id > 1 order by crate.label;`은 `select c.id, c.label from crate c` / `where c.id > 1 order by c.label;`이 된다. 한정자가 모두 별칭으로 바뀌고, 원본은 이때 문장 모양도 다시 맞춰 `where` 앞에서 줄을 바꿨다.
- `box`는 `b`가 된다. `select big.x, box.id from big b, box;`에서 `box`는 `b`가 이미 있어 `b2`가 된다. `main.crate`는 `main.crate c`가 된다.
- `select id from crate join box on box.id = crate.id;`에서 `crate`를 고르면 `crate c … box.id = c.id`, `box`를 고르면 `join box b on b.id = crate.id`가 된다.
- `select * from crate where id in (select id from crate);`에서 안쪽 `crate`는 안쪽 질의만 `crate c`가 되고, 바깥 `crate`는 안쪽 질의의 `crate`를 건드리지 않는다.
- 이미 별칭이 있는 표(`crate c`)나 열 이름에 캐럿이 있으면 줄이 없다.
- Refactor This(Ctrl+Alt+Shift+T)에는 Table alias...가 없다. 편집기 오른쪽 클릭 Refactor에는 Extract Routine... 다음에 Table alias...가 있다.

## 바뀐 것

- src/db/sql-table-alias.js(새 파일): 캐럿이 있는 문장의 FROM 항목을 읽어, 별칭 없는 표면 별칭과 바꿀 자리들을 정한다. 같은 이름의 표나 별칭을 가진 안쪽 질의는 건너뛴다. FROM 항목 읽기는 Inline…의 src/db/sql-inline.js 것을 같이 쓴다.
- src/db/sql-refactoring-vscode.js: `rocketbrain.sql.introduceTableAlias` 명령과 캐럿 문맥 `rocketbrain.sql.tableAliasAtCaret`. 표는 데이터 소스 카탈로그에 있거나, 캐럿 자리의 이름을 데이터 소스가 표로 알아볼 때만 받는다.
- desktop/workbench/rocketbrainRefactoring.ts, rocketbrainWorkbench.css: 편집기 안 이름 쓰기에 `//` 표시만 붙이는 모양과, Escape로 끝내도 이름을 남기는 선택을 더했다.
- desktop/workbench/rocketbrainTitlebarMenu.ts: 메인 메뉴 Refactor ▸ Extract/Introduce 맨 위와 편집기 메뉴 Refactor의 Extract Routine... 다음 줄. 캐럿 자리에서 쓸 수 없으면 줄을 숨긴다. package.json에 명령을 적었다.

## 원본과 다른 점과 내가 정한 것

- 원본은 별칭을 넣은 뒤 문장 모양을 다시 맞췄지만 여기서는 별칭과 한정자 자리만 바꾸고 나머지 글자는 그대로 둔다. 0.502.0부터는 원본처럼 그 문장을 정리한다.
- 끝난 뒤 원본은 별칭이 골라진 채로 남았고, 여기서는 캐럿이 별칭 바로 뒤에 선다. 0.502.0부터는 원본처럼 골라진 채로 남는다.
- 별칭이 겹치는지는 문장의 다른 별칭과 별칭 없는 다른 표의 이름으로 본다. 원본에서 표 이름이 별칭과 같은 경우는 보지 못했다.
- 한 FROM에 같은 표가 별칭 없이 두 번 있으면 한정자가 어느 쪽인지 알 수 없어 줄을 내지 않는다.
- SELECT와 WITH로 시작하는 문장만 다룬다. UPDATE·DELETE의 표는 원본에서 보지 않았다.
- VS Code 모드에서는 별칭을 넣고 끝나며 편집기 안 이름 쓰기는 없다.

## 시험

- test/sql-table-alias.test.js: 첫 글자 별칭, 스키마가 붙은 표, 한정자 바꾸기, `b2`, 조인, 안쪽 질의, 줄을 내지 않는 경우, 문장 하나만 바꾸기.
- test/sql-refactor-this.test.js: 캐럿 문맥이 켜지고 꺼지는 것, 명령이 편집기 안 이름 쓰기에 넘기는 바꿈과 자리.
- test/desktop-refactoring-window.test.js: `//` 표시, 쳐서 바꾼 별칭이 Escape 뒤에도 남는 것, 한 번의 Undo로 모두 돌아가는 것.

## 설치본 결과

0.468.0 설치본을 받아 설치하고 눌러 봤다(2026-12-22).

- second.sqlite의 콘솔(console_7)에 `select crate.id, label from crate;`를 두고 캐럿을 FROM의 `crate`에 두었다. Edit ▸ Refactor ▸ Extract/Introduce의 첫 줄 Table alias...가 켜져 있었다. 누르니 `select c.id, label from crate c;`가 되고, 새 이름 `c`가 골라졌으며 그 뒤에 `//` 표시가 섰다.
- 이어서 `tag`를 치니 두 자리가 함께 `tag`가 되었고 Enter로 끝났다. Ctrl+Z 한 번에 `select crate.id, label from crate;`로 돌아갔다.
- 편집기 오른쪽 클릭 Refactor: Rename…, Introduce Variable…(꺼짐), Extract Routine..., Table alias..., Subquery as CTE(꺼짐), Inline…(꺼짐), Move File…, Copy File…, Safe Delete…(꺼짐). 여기서 Table alias...를 누르고 Escape를 누르니 `c`가 그대로 남았다.
- 별칭 `c`와 열 `label`에서는 Extract/Introduce에 Table alias...가 없었다.
- MariaDB 11.4 QA 콘솔(console_5)의 `select name from departments where departments.id > 1;`에서 `departments`에 두고 누르니 `select name from departments d where d.id > 1;`이 되었다(Escape로 끝냄). 두 콘솔의 글은 되돌렸다.
- 차이: 원본의 오른쪽 클릭 Refactor에는 Rename… 다음에 Modify Table… Ctrl+F6이 있다. 0.469.0에서 넣는다.
- 주 메뉴의 켜진 행은 Java 425개(꺼짐 102), Database 258개(꺼짐 60)다. 두 모드를 합친 켜진 행은 679개로, 원본 메뉴 행 841개의 80.7%다.
