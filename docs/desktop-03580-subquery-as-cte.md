# Desktop 0.358.0 Subquery as CTE

SQL 편집기의 Refactor ▸ Subquery as CTE가 원본 DataGrip처럼 동작한다. 커서가 괄호 안 SELECT에 있을 때만 켜지고, 누르면 창 없이 곧바로 글을 바꾼 뒤 새 이름을 그 자리에서 고칠 수 있게 한다. 0.357.0까지는 FROM·JOIN 뒤 별칭 있는 하위 쿼리 하나만 받았고, 이름 입력 상자를 거쳐 "extracted_cte"라는 이름으로 만들었으며, 문장이 둘 이상인 파일에서는 동작하지 않았다.

0.357.0 설치본에서 찾은 차이 두 가지도 고쳤다.

## 원본 기록

DataGrip 2026.3 격리본(grid-observe 프로젝트, `_local/qa-0351/observed.md`의 "Subquery as CTE", 2026-12-18). console_17 [second.sqlite](SQLite 방언)에 관찰 도구로 내 시험 글을 넣고 확인한 뒤 원래 글로 되돌렸다. 아무것도 실행하지 않았다.

- 편집기 오른쪽 클릭 Refactor: Rename…, 구분선, Introduce Variable…, Extract Routine..., 구분선, Subquery as CTE, Inline…, 구분선, Move File…, Copy File…, Safe Delete…. Subquery as CTE는 커서나 선택이 괄호 안 SELECT에 있을 때만 켜진다. 방언이 정해지지 않은 파일(Generic SQL)에서는 꺼져 있었다.
- 누르면 창 없이 곧바로 글이 바뀐다. 이어서 새 이름을 그 자리에서 고치는 상태가 된다. WITH 절의 이름이 선택되고, 그 아래 목록에 이름 하나와 "Press Enter or Tab to replace"가 보인다. 이름을 치면 CTE 정의, 하위 쿼리가 있던 자리, 예전 별칭을 쓰던 한정자(tray.total 같은)가 함께 바뀐다. Escape는 이름을 그대로 둔다.
- 새 글은 "with 이름 as (하위 쿼리 원문)"과 줄바꿈이다. 하위 쿼리를 품은 쿼리의 SELECT 앞에 들어간다. 겹친 하위 쿼리는 바깥 괄호 안의 SELECT 앞에 들어간다. 그 쿼리에 이미 WITH가 있으면 마지막 CTE 뒤 같은 줄에 ", 이름 as (…)"로 붙는다. 대문자 쿼리에서도 "with"와 "as"는 소문자였다.
- 하위 쿼리 자리는 이름으로 바뀐다. FROM·JOIN의 "(…) 별칭"은 "이름", IN의 "(…)"은 "이름", EXISTS의 "(…)"은 "(이름)", 선택 목록의 "(…) as 별칭"은 "이름", 비교 "= (…)"은 "= 이름"이 된다.
- 이름은 별칭이 있으면 별칭이다(표 이름과 같아도). 없으면 머리글자다. 결과 열이 하나면 FROM 항목마다(별칭이 있으면 별칭) 머리글자를 쓰고 열 이름의 머리글자를 붙인다. 열 이름은 열 별칭, 참조의 마지막 부분, 함수 이름 순으로 정하고, 값 하나(1 같은)는 글자를 내지 않는다. 결과 열이 여럿이면 열 이름의 머리글자만 쓴다. 이름은 밑줄과 소문자에서 대문자로 바뀌는 곳에서 나누고 각 머리글자의 대소문자를 그대로 둔다.
- Refactor This(Ctrl+Alt+Shift+T)는 하위 쿼리에서 "Refactor" 목록에 Subquery as CTE를 보였다.

## 바뀐 것

- Refactor ▸ Subquery as CTE(주 메뉴와 편집기 메뉴)가 위 규칙대로 동작한다. 여러 문장 파일에서는 커서가 있는 문장만 바뀐다.
- 새 이름은 편집기 스니펫 한 자리로 들어간다. 정의, 하위 쿼리 자리, 별칭 한정자가 함께 바뀌고 이름이 고를 수 있는 항목으로 보인다. Escape나 Enter로 끝낸다.
- 행은 커서나 선택이 괄호 안 SELECT에 있을 때만 켜진다.
- Refactor This 목록의 행 이름이 "Subquery as CTE"다(설명 없음).
- Files 창 Refactor ▸ Copy Directory…의 "Copy" 창 첫 줄이 "Copy directory …"이고 Open in editor가 꺼진 채 열린다. 0.357.0 설치본에서는 "Copy file …"과 켜진 Open in editor였다.
- Find in Files…와 Replace in Files…를 디렉터리에서 열면 Directory 경로가 대문자 드라이브 글자로 시작한다. 0.357.0 설치본에서는 d:\…였다.

## 원본과 다른 점과 내가 정한 것

- "with"와 "as"는 소문자로 쓴다. SQL 서식의 키워드 대소문자를 대문자로 정해 두면 대문자로 쓴다.
- 이름 목록은 편집기 스니펫의 선택 항목이라 모양이 원본 목록과 다르고 "Press Enter or Tab to replace"와 ⋮ 단추가 없다.
- 머리글자에서 글자가 하나도 나오지 않으면(값만 고르는 하위 쿼리 등) 이름을 "cte"로 한다. 원본에서 보지 못한 경우다.
- INSERT·UPDATE·DELETE 안의 하위 쿼리에서는 행이 꺼진다. 원본에서 보지 못했다.
- 원본 Refactor This는 커서 옆 목록 창이지만 Rocketbrain은 아직 명령 팔레트 모양 목록이다. 다음에 맞춘다.

## 시험

- `test/sql-subquery-cte.test.js`: 별칭, 머리글자 이름 열두 가지, IN·EXISTS·비교·선택 목록, 겹친 하위 쿼리와 기존 WITH, 여러 줄 하위 쿼리와 여러 문장, 키워드 대소문자, 새 이름이 바꾸는 자리, 꺼지는 경우를 원본 규칙대로 본다. 편집기에 넣는 스니펫 조각과 메뉴 행 연결, 켜짐 조건도 본다.
- `test/desktop-project-dialogs.test.js`: 디렉터리 복사 창 첫 줄과 꺼진 Open in editor.
- `test/datagrip-files-vscode.test.js`: 파일 복사 요청은 디렉터리가 아니라고 알린다.

## 설치본 결과

설치한 0.358.0(커밋 9c7a16b9)에서 시험용 프로젝트에 내 시험 파일 sql/cte-check.sql을 만들어 확인했다.

- Database 모드에서 FROM 뒤 하위 쿼리 안을 오른쪽 클릭하니 Refactor ▸ Subquery as CTE가 켜져 있었다. 누르니 창 없이 "with tray as (select 6 * 7 as total)"이 맨 앞에 들어가고 하위 쿼리 자리가 "from tray"가 되었다. 이름 네 곳에 커서가 생기고 이름 목록에 "tray"가 보였다. "qw"를 치니 정의, FROM, 한정자 두 곳이 함께 "qw"가 되었다.
- 하위 쿼리 밖(WHERE)을 오른쪽 클릭하니 Subquery as CTE가 꺼져 있었다.
- Refactor This(Ctrl+Alt+Shift+T)를 하위 쿼리 안에서 누르니 "Subquery as CTE" 행이 보였다.
- 차이: 커서가 하위 쿼리 밖에 있을 때 하위 쿼리 안을 오른쪽 클릭하면, 커서는 그 자리로 옮겨지지만 메뉴가 옮기기 전 자리로 Subquery as CTE를 꺼진 채 보였다. 0.359.0에서 고쳤다.
- 차이: 새 이름을 치면 이름 목록 자리에 "No suggestions."가 보였다.
- Files 창에서 디렉터리 sql/fmt의 Refactor ▸ Copy Directory…가 "Copy directory D:\…\sql\fmt" 첫 줄과 꺼진 Open in editor로 열렸다. Find in Files…는 Directory 경로를 "D:\Workspace\…"로 보였다. 0.357.0 설치본의 두 차이가 사라졌다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다.
