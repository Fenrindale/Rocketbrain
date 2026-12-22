# Desktop 0.477.0: Edit ▸ Refactor의 SQL 줄이 캐럿을 따라 켜지고 꺼진다

Database 모드 주 메뉴 Edit ▸ Refactor의 Rename…, Expand Column List, Convert to Subquery, Qualify Identifier, Unqualify Identifier, Quote Identifier, Unquote Identifier, Flip Expression은 원본 DataGrip처럼 캐럿 자리에서 그 일을 할 수 있을 때만 켜진다. 0.476.0까지는 늘 켜져 있었고, 할 일이 없는 자리에서 누르면 상태 표시줄에 "nothing at the caret to change"라고만 했다. Subquery as CTE는 전부터 괄호 안의 SELECT에서만 켜졌다.

## 원본에서 본 것

DataGrip 2026.3, 2026-12-22, console_17 [second.sqlite]. 글을 넣고 캐럿을 둔 뒤 File 메뉴에서 Edit ▸ Refactor를 열어 줄의 켜짐만 읽었다. 줄은 누르지 않았고 Escape로 닫았으며, 콘솔 글과 캐럿은 원래대로 돌려놓았다.

| 글과 캐럿 | 켜진 줄 |
| --- | --- |
| `select id, label from crate;`의 `select` | Convert to Subquery |
| 같은 글의 `crate` | Rename…, Convert to Subquery, Qualify Identifier, Quote Identifier |
| 같은 글의 `id` | Rename…, Convert to Subquery, Qualify Identifier, Quote Identifier |
| `select c.id from crate c;`의 별칭 `c`(끝) | Rename…, Convert to Subquery, Quote Identifier |
| 같은 글의 `c.id`의 `c` | Rename…, Convert to Subquery, Unqualify Identifier, Quote Identifier |
| `select 12;`의 수 | Convert to Subquery |
| `select count(*) from crate;`의 `count` | Convert to Subquery, Qualify Identifier, Quote Identifier |
| `with q as (select 1) select * from q;`의 `q` | Rename…, Convert to Subquery, Quote Identifier |
| `select * from main.crate;`의 `crate` | Rename…, Convert to Subquery, Qualify Identifier, Unqualify Identifier, Quote Identifier |
| 빈 줄 | 없음 |

Expand Column List, Subquery as CTE, Unquote Identifier, Flip Expression, Inject Language or Reference, Uninject Language or Reference는 이 자리들에서 모두 꺼져 있었다. Extract/Introduce는 늘 열 수 있는 하위 메뉴였다.

같은 날 편집기 글자 위를 오른쪽 클릭해 편집기 메뉴도 읽었다(줄은 누르지 않고 Escape). 줄의 차례와 켜짐은 Rename…만 빼고 모든 자리에서 같았다. Rename…은 `crate`, `id`, 별칭 `c`(끝), WITH의 `q`(앞), `main.crate`, 뷰 `ab_view`에서 켜지고, `select` 안, `select c.id`에서 `select`와 빈칸 사이, 수 `12`, `count`에서 꺼졌다.

## 바뀐 것

- src/db/sql-intentions-vscode.js: SQL 편집기에서 캐럿이 움직이면 Alt+Enter와 같은 판단으로 캐럿에서 할 수 있는 일을 문맥 키 `rocketbrain.sql.refactorRows`에 적는다(예: `|qualify-identifier|quote-identifier|`).
- src/db/sql-refactoring-vscode.js: 캐럿이 데이터 소스의 표·뷰·열, 표의 별칭, WITH의 이름에 있으면 문맥 키 `rocketbrain.sql.canRenameAtCaret`을 켠다.
- desktop/workbench/rocketbrainTitlebarMenu.ts: 위 줄들이 그 키를 보고 켜진다. Rename… 세 줄(Edit ▸ Refactor, 편집기 오른쪽 클릭의 Rename…와 Refactor ▸ Rename…)은 SQL 편집기에서 `rocketbrain.sql.canRenameAtCaret`을 본다. SQL이 아닌 편집기에서는 전과 같다.

## 원본과 다른 점

- `count` 같은 함수 이름과 이미 스키마가 붙은 `main.crate`에서 원본은 Qualify Identifier를 켰지만, 여기서는 꺼진다. 그 자리에서 원본이 무엇으로 한정하는지는 누르지 않아 보지 않았다.
- Shift+F6은 Rename… 줄이 꺼진 자리에서도 전처럼 "Only the alias of a table and the name of a query in WITH can be changed here."라고 알린다. 원본에서 그 자리의 Shift+F6은 보지 않았다.
- 메뉴 전수 걷기는 정해진 캐럿 자리에서 줄을 세므로, 이번 판에서 Database 모드의 켜진 줄 수가 달라질 수 있다.

## 시험

- test/sql-intentions-vscode.test.js: 캐럿 자리마다 문맥 키 값을 주 메뉴 Edit ▸ Refactor 줄의 조건에 대어 켜지는 줄을 확인한다(열, 한정된 열, `*`, `=`, `select`, 수, 빈 글).
- test/sql-refactor-this.test.js: 원본에서 본 12곳에서 Rename…의 키가 원본의 켜짐과 같은지 확인한다.

## 0.476.0 설치본에서 고친 것

- Rename… 창으로 표의 이름을 바꾸면 열려 있던 콘솔이 길게는 2분 동안 옛 이름을 알고 있어, 새 이름에서 Shift+F6이 창을 열지 않았다. 이제 창이나 Database Explorer가 데이터 소스의 객체를 바꾸면 콘솔이 목록을 바로 다시 읽는다(src/database-workbench.js, src/db/live/live-consoles.js). 시험은 test/live-consoles.test.js에 있다.
- MySQL과 MariaDB 콘솔에서 Rename…, Modify…, File ▸ New의 객체 줄, Edit Data는 콘솔의 데이터 소스가 아니라 Database Explorer에 연결된 데이터 소스에서 표를 찾았다. 두 서버에 같은 이름의 표가 있으면 다른 서버의 표를 바꿀 수 있었다. 이제 콘솔의 데이터 소스가 연결된 것과 다르면 "Connect the data source of this table first."를 보이고 아무것도 하지 않는다. 스키마를 쓰지 않은 이름은 콘솔이 있는 스키마에서 찾는다(src/db/tree-objects-vscode.js). 시험은 test/tree-objects.test.js에 있다.

## 설치본 결과

0.477.0 설치본을 받아 설치하고 눌러 봤다(2026-12-22).

- SQLite 콘솔(console_7 [second.sqlite])에서 원본에서 본 열 자리에 캐럿을 두고 주 메뉴 Edit ▸ Refactor를 열었다. Rename…, Expand Column List, Convert to Subquery, Qualify·Unqualify·Quote·Unquote Identifier, Flip Expression의 켜짐은 위에 적은 차이(`count`와 `main.crate`의 Qualify Identifier)를 빼고 모두 원본과 같았다.
- 문제: Subquery as CTE는 열 자리 모두에서 켜져 있었다. 원본에서는 꺼져 있다. 편집기 메뉴의 같은 줄은 맞게 꺼져 있었다. 0.478.0에서 고친다.
- 표 이름을 `crate2`로 바꾸고 10초가 안 되어 새 이름에서 Shift+F6을 누르자 "Rename table 'crate2' and its usages to:" 창이 열렸다. 0.476.0에서는 길게는 2분을 기다려야 했다. 이름은 되돌려 놓았다.
- Database Explorer에 MariaDB 데이터 소스를 연결해 두고, 다른 데이터 소스에 속한 콘솔의 주소로 Rename…, Modify…, New ▸ Column, Edit Data 명령을 부르자 모두 "Connect the data source of this table first."를 보이고 창을 열지 않았다. 그 데이터 소스의 콘솔에서는 Shift+F6이 창을 열었다. 서버 두 대를 놓고 눌러 본 것은 아니다.
- 주 메뉴의 켜진 줄 수가 0.476.0보다 8 적다. Edit ▸ Refactor의 위 여덟 줄이 늘 켜져 있다가 이제 캐럿을 따라 켜지고, 줄을 셀 때의 자리에서는 꺼져 있기 때문이다. 없어진 기능은 없다.
- 주 메뉴의 켜진 행은 Java 425개(꺼짐 102), Database 250개(꺼짐 68)다. 두 모드를 합친 켜진 행은 671개로, 원본 메뉴 행 841개의 79.8%다.
