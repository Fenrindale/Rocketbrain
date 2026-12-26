# Desktop 0.359.0 DataGrip Refactor This 목록과 Inline…

Database 모드 SQL 편집기의 Refactor This(Ctrl+Alt+Shift+T)가 원본 DataGrip처럼 커서 옆에 "Refactor" 목록을 연다. 0.358.0까지는 화면 위쪽 명령 목록 모양의 "Refactor This" 선택 상자였고, 단축키와 묶음 구분선이 없었다. 편집기 Refactor ▸ Inline…(Ctrl+Alt+N)도 표 별칭과 CTE에서 동작한다. 0.358.0까지는 꺼진 행이었다.

## 원본 기록

DataGrip 2026.3 격리본, console_17 [second.sqlite](SQLite 방언)에 내 시험 글 세 줄을 넣고 커서를 일곱 곳에 둔 채 RefactoringMenu를 불렀다(2026-12-18, 그림 `_local/qa-0165-claude/orig-dg/pages-0357/rt-*.png`). 목록은 Escape로 닫았고 아무것도 실행하지 않았다. 시험 뒤 console_17은 원래 글로 되돌렸다.

- 제목 "Refactor"가 가운데 있는 목록 창이 커서 옆에 열린다. 줄마다 오른쪽에 단축키가 있고 번호는 없다. 첫 행이 골라져 있다. 너비 203.
- 켜진 행만 보인다. 묶음 사이에 구분선이 있다. 묶음은 편집기 Refactor 메뉴와 같다: 이름 바꾸기와 고치기, 추출과 도입, 하위 쿼리와 인라인, 파일.
- 열 이름(shelf.id): Rename… Shift+F6, Modify Column… Ctrl+F6 | Extract Routine... Ctrl+Alt+M | Move File… F6, Copy File… F5.
- 열 별칭(tag): Rename… | Extract Routine... | Move File…, Copy File….
- 표 이름(crate): Rename…, Modify Table… Ctrl+F6 | Extract Routine... | Move File…, Copy File….
- 표 별칭 정의(shelf): Rename…, Modify Table… | Extract Routine... | Inline… Ctrl+Alt+N | Move File…, Copy File….
- 하위 쿼리 안 키워드, 하위 쿼리 안 표 이름, 하위 쿼리 안 선택한 식: Extract Routine... | Subquery as CTE | Move File…, Copy File….
- 다른 시험 글에서: CTE 이름(정의, 참조, 한정자)은 Rename…, Modify Table… | Extract Routine... | Inline… | Move File…, Copy File…. 실제 표의 별칭(정의와 한정자)은 Rename… | Extract Routine... | Inline… | …. CTE의 별칭과 숫자 별칭은 Rename… | Extract Routine... | …. 매개변수(:pattern)와 값은 Extract Routine... | Move File…, Copy File….

- Inline…은 창 없이 곧바로 글을 바꾼다(console_17에서 글만 바꾸고 되돌렸다).
  - 실제 표의 별칭(정의 또는 한정자): 별칭이 빠지고 한정자가 표 이름이 된다. "join crate c on c.id = b.id"는 "join crate on crate.id = b.id"가 되었다.
  - CTE(정의, 사용처, 한정자 어디서나): 한 번만 쓰인 CTE는 WITH 항목이 빠지고 쓰인 자리가 "(하위 쿼리) 별칭"이 된다. 별칭이 없으면 CTE 이름이 별칭이 된다. CTE 이름으로 된 한정자는 그 자리의 별칭으로 바뀐다. CTE가 하나뿐이면 WITH가 통째로 빠진다. 여럿이면 그 항목과 쉼표만 빠진다.
  - 한 표의 열만 고르는 CTE(select id from crate)는 그것만 읽는 쿼리에 합쳐진다. "with box as (select id from crate) select box.id from box;"는 "select id from crate;"가 되었다.
  - 두 번 쓰인 CTE에서는 아무것도 바뀌지 않았다.
  - 바뀐 문장은 원본의 서식 규칙으로 다시 정리되었다(FROM과 WHERE 앞 줄바꿈, JOIN 들여쓰기).

## 바뀐 것

- Refactor This가 커서 옆에 "Refactor" 목록을 번호 없이 연다. 행 오른쪽에 단축키가 보이고 묶음 사이에 구분선이 있다.
- 행과 묶음: Rename…(Shift+F6), Change Signature… 또는 Modify Table…/Modify Column…(Ctrl+F6) | Introduce Variable…(Ctrl+Alt+V), Introduce Parameter…, Extract Routine...(Ctrl+Alt+M) | Subquery as CTE, Inline…(Ctrl+Alt+N) | Move File…(F6), Copy File…(F5). 그 자리에서 할 수 있는 행만 넣는다. Ctrl+F6은 Rocketbrain에서도 SQL 편집기의 Change Signature…이므로, 루틴 시그니처를 바꿀 수 있는 곳에서는 그 행이 Modify … 자리에 온다.
- Rename…, Change Signature…, Introduce Variable…, Introduce Parameter…, Subquery as CTE, Inline…, Move File…, Copy File…은 고르면 동작한다. Modify Table…/Modify Column…과 Extract Routine...은 아직 동작이 없어 꺼진 채 보인다.
- 편집기 오른쪽 클릭 Refactor ▸ Inline…과 Ctrl+Alt+N이 위 규칙대로 표 별칭과 CTE를 인라인한다. 행은 그럴 수 있는 곳에서만 켜진다. 바꾼 것은 실행 취소 한 번으로 되돌아간다.
- SQL 편집기 글을 오른쪽 클릭해 커서가 옮겨지면, 메뉴는 옮긴 자리에서 Subquery as CTE와 Inline…을 켤지 정한 뒤 열린다. 0.358.0 설치본에서는 옮기기 전 자리 기준이라 하위 쿼리 안을 눌러도 Subquery as CTE가 꺼져 보였다. 확장이 답하지 않으면 0.3초 뒤에 그대로 연다.

## 원본과 다른 점과 내가 정한 것

- Extract Routine...이 꺼져 있어서 원본처럼 첫 행이 골라지지 않고 그 다음 켜진 행이 골라진다.
- Inline… 뒤에 문장을 다시 정리하지 않는다. 원본은 바뀐 문장을 서식 규칙으로 정리해 FROM이나 WHERE 앞에 줄을 바꾸고 JOIN을 들여 썼지만, Rocketbrain은 바꾼 자리 밖의 글을 그대로 둔다. 0.502.0부터는 바뀐 문장을 정리한다.
- CTE 별칭이 있는 사용처, 다른 표와 함께 읽는 사용처, 조건이 있는 CTE는 합치지 않고 "(하위 쿼리) 별칭"으로 둔다. 원본에서 합쳐진 것은 별칭 없이 그 CTE만 읽는 쿼리였다. 합치는 경계는 내가 정했다.
- 열 목록이 있는 CTE(cols(n)), 자기를 부르는 CTE, 같은 표를 두 번 읽는 FROM의 별칭, 두 번 쓰인 CTE에서는 행을 켜지 않는다. 원본은 두 번 쓰인 CTE에서 아무것도 바꾸지 않았고, 나머지는 보지 못했다.
- 서브쿼리 별칭, 열 별칭, 루틴 안의 변수 인라인은 아직 없다.
- Change Signature…와 Introduce Parameter…는 Rocketbrain의 MySQL 루틴 리팩터링이다. 원본 목록에서 아직 확인하지 않았고, 각각 Ctrl+F6 자리와 도입 묶음에 넣었다.
- 데스크톱 앱이 아닌 곳(확장만 쓸 때)에서는 같은 행을 "Refactor" 제목의 선택 상자로 보이고 꺼진 행은 뺀다.

## 시험

- `test/sql-refactor-this.test.js`: 하위 쿼리에서 보내는 목록(제목, 번호 없음, 행, 단축키, 구분선, 꺼진 행), 고른 행의 동작, 꺼진 행과 Escape, 데이터베이스 열에서 Rename…과 꺼진 Modify Column….
- `test/sql-routine-refactoring.test.js`: 선택 상자의 제목과 행.
- `test/sql-inline.test.js`: 표 별칭(AS, 스키마 붙은 이름, 안쪽 쿼리의 같은 별칭), CTE(이름, 사용처, 한정자에서), 합치기와 감싸기, WITH 항목 빼기, 켜지지 않는 곳, 메뉴 행과 Ctrl+Alt+N 연결.
- `test/sql-refactor-this.test.js`: 표 별칭에서 목록의 Inline… 행과 그 동작.
- `test/sql-subquery-cte.test.js`: 오른쪽 클릭이 옮긴 자리로 켜짐 상태를 다시 정하는 명령(앞에 있는 편집기만).

## 설치본 결과

설치한 0.359.0(커밋 89a01109)에서 시험용 프로젝트에 내 시험 파일 sql/inline-check.sql을 만들어 확인했다.

- Refactor This(Ctrl+Alt+Shift+T)가 커서 옆에 "Refactor" 제목의 목록을 번호 없이 열었다. 표 이름 위에서는 꺼진 Extract Routine...과 Move File…, Copy File…이, 표 별칭 위에서는 Rename…, Extract Routine...(꺼짐), Inline…(Ctrl+Alt+N), Move File…, Copy File…이 묶음 사이 구분선과 함께 보였다.
- 별칭에서 목록의 Inline…을 고르니 "join shelf s"가 "join shelf"가 되고 한정자 세 곳이 "shelf."가 되었다. Ctrl+Z 한 번에 되돌아가고 파일이 깨끗해졌다. Ctrl+Alt+N으로도 같았다.
- 커서를 WHERE 줄에 둔 채 CTE 사용 자리("from heavy h"의 heavy)를 오른쪽 클릭하니 커서가 그 자리로 옮겨지고 Refactor ▸ Inline…이 켜져 있었다. 고르니 WITH가 사라지고 "from (select id from tray where id > 5) h"가 되었다.
- sql/cte-check.sql에서 커서를 1줄 첫머리에 둔 채 3줄의 "(select id from shelf)" 안을 오른쪽 클릭하니 Refactor ▸ Subquery as CTE가 켜져 있었다. 0.358.0 설치본의 차이가 사라졌다.
- 차이: CTE의 별칭 위에서 Ctrl+Alt+N을 누르면 Rocketbrain은 "Place the caret on a table alias or on a CTE that is used once."를 알린다. 원본 DataGrip은 Inline을 할 수 없는 자리에서 Ctrl+Alt+N이 Git의 "Create New Branch" 창을 연다. 0.360.0에서 맞춘다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다.
