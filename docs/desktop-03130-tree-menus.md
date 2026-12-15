# Desktop 0.313.0 트리의 메뉴, 관계 이동, 문제 수

Database Explorer의 스키마, 묶음, 테이블, 열, 키, 인덱스, 트리거, 뷰가 DataGrip의 오른쪽 클릭 메뉴를 갖는다. MySQL과 MariaDB의 테이블 데이터 탭이 다른 엔진과 같아졌고, 값에서 관계된 행으로 간다. 편집기의 오른쪽 위에 문제의 수가 나온다. 0.312.0 설치본에서 찾은 차이도 고쳤다.

## 원본 기록

DataGrip과 IntelliJ IDEA 2026.3에서 봤다. 그림은 `orig-dg/pages-0312/`, `orig-dg/pages-0313/`, `orig-idea/pages-0313/`에 있고, 창의 글과 만든 문장은 `_local/qa-0313/`에 있다.

- 트리의 메뉴는 행의 종류마다 다르다. SQLite와 MariaDB의 행마다 적었다.
- Confirm Drop은 문장을 보이고, 종류에 따라 "Generate 'if exists'"와 "Cascade" 같은 칸이 있다. Confirm Truncate Table과 Rename도 문장을 보인다. 세 창 모두 문장을 콘솔로 보낼 수 있다.
- DDL 탭의 글은 서버가 준 글이 아니라 DataGrip이 읽은 구조로 다시 쓴 글이다.
- F4는 값이 가리키는 행이나 그 값을 가리키는 행으로 간다. 길이 여럿이면 목록이 나온다.
- 편집기 오른쪽 위에는 오류, 경고, 약한 경고의 아이콘과 수가 있고 그 옆에 위, 아래 화살표가 있다. 문제가 없으면 체크만 있다. 마우스를 올리면 요약이 나오고, 거기서 강조 수준(None, Syntax, All Problems)을 바꾼다. 누르면 Problems 창이 열리고 다시 누르면 닫힌다.
- F2는 가장 심한 문제들 사이를 돌고, 문제의 설명과 첫 번째 고치기를 아래에 띄운다.
- 두 제품 모두 편집기에 미니맵이 없다.

## 바꾼 것

- 트리의 메뉴(`desktop/workbench/rocketbrainDatabaseTreeMenu.ts`)
  - 스키마, 묶음 폴더, 테이블, 뷰, 열, 키, 외래 키, 인덱스, 검사, 트리거, 루틴의 행이 원본의 순서와 단축키로 나온다. 할 일이 없는 행은 꺼져 있다.
  - Edit Data, Go to DDL, Generate DDL to Query Console, Request and Copy Original DDL, SQL Scripts의 select, insert, update와 정의 줄, Copy Reference, Refresh가 된다.
  - Drop…, Truncate…, Rename…은 원본의 창을 연다. 문장을 만드는 코드는 `src/db/tree-objects.js`에 있다. SQLite, MySQL, MariaDB와 JDBC 엔진의 문장을 만든다.
  - 이름을 바꾸면 프로젝트의 SQL 파일에 있는 이름도 함께 바꾼다(지금 연결된 MySQL 스키마의 테이블과 열).
  - 앞의 "Confirm Drop" 창과 검토 단계를 지웠다.
- 바꾼 뒤에도 트리가 접히지 않는다. 새 구조를 다 읽을 때까지 앞의 행이 남는다.
- 도구 막대의 Edit Data와 DDL이 열과 키와 인덱스 행에서도 된다. DDL 단추의 이름이 잘리던 것을 고쳤다.
- MySQL과 MariaDB의 테이블 데이터 탭이 SQLite, JDBC와 같은 탭이다. WHERE, ORDER BY, Tx, Commit, Roll Back, Submit을 쓴다.
- 관계 이동(`src/live-relations.js`): 표에서 F4는 관계된 행을 연다. 여러 칸을 골라도 된다.
- MySQL과 MariaDB의 정의를 원본의 줄 나눔으로 다시 쓴다(`src/db/mysql-ddl.js`). MariaDB 11.4의 객체 33개 중 27개가 원본과 글자까지 같다. JDBC 엔진의 테이블에도 DDL 탭이 생겼다(`src/db/jdbc-ddl.js`).
- 문제 수(`desktop/workbench/rocketbrainInspectionWidget.ts`)
  - 편집기마다 오른쪽 위에 수와 화살표가 있다. 요약, 강조 수준, ⋮ 메뉴, 스크롤 막대의 오른쪽 클릭 메뉴가 있다.
  - Configure Current File Analysis…(Ctrl+Alt+Shift+H)가 수준 목록을 연다. 수준은 파일마다 기억한다.
  - F2와 Shift+F2가 본문에 상자를 끼워 넣지 않고 커서를 옮긴다. 'Next Error' Action Goes Through에서 모든 문제를 돌게 할 수 있다.
  - 문제의 설명 창에는 글과 첫 번째 고치기(Alt+Shift+Enter), More actions…(Alt+Enter)만 있다(`desktop/problem-tooltip.cjs`).
- 미니맵을 껐다.
- SQL 편집기가 상태를 알리려고 달던 표시("A virtual schema object with this name already exists." 같은 것)를 문제에서 뺐다.
- 스키마 읽기: MariaDB 11.4의 시험 스키마에서 5초를 넘겨 끊기던 읽기가 0.05초 안에 끝난다.
- 0.312.0의 차이를 고쳤다: 행이 없는 결과의 "starting from 1", 왼쪽에 붙던 SQLite의 수, 틀린 WHERE의 Details.

## 원본과 다른 점

- New와 Modify의 창은 아직 앞 버전의 MySQL 창이고 다른 엔진에서는 꺼져 있다. 원본은 모든 객체에 창 하나를 쓴다.
- 스키마는 지울 수 없다. 표를 파일로 내보내기, Copy Table to…, Run SQL Script…는 꺼져 있다.
- SQLite의 DDL에는 실행할 수 없는 글(`references main.box`처럼 스키마가 붙은 외래 키)을 쓰지 않는다. MySQL의 열 이름은 `rename column`으로 바꾼다. 원본은 `change`를 쓴다.
- Rename 창의 검색 칸과 Preview는 꺼져 있다.
- 뷰의 정의를 고쳐 Submit할 수 없다. JDBC 엔진의 DDL은 원본을 보지 못해 줄 나눔이 다를 수 있고 뷰가 없다.
- 관계가 선언되지 않은 열은 이름으로 짐작하지 않는다.
- 문제 수에 맞춤법과 디버거 제안이 없다. Compact View와 Show Auto-Import Tooltip은 꺼져 있다. 수준 목록은 고르면 닫힌다.
- 0.311.0의 문서에 적은 차이 중 "1 of N" 스키마 목록, MySQL의 Server Objects, 다른 엔진의 Explain Plan, DuckDB와 DynamoDB의 콘솔이 남아 있다.

## 시험

- `test/database-tree-menu.test.js`: 기록한 메뉴와 행마다 같은지.
- `test/tree-objects.test.js`: Drop, Truncate, Rename의 문장.
- `test/desktop-database-dialogs.test.js`: 세 창을 실제 브라우저에서.
- `test/managed-table-definition.test.js`: MariaDB에서 적어 둔 구조로 만든 정의.
- `test/live-relations.test.js`, `test/live-table.test.js`: 관계 이동과 테이블 탭.
- `test/inspection-widget.test.js`, `test/desktop-inspection-problems.test.js`: 문제 수와 강조 수준.
- 개발용 앱에서 MariaDB 11.4와 SQLite의 이름 바꾸기, 비우기, 지우기, DDL을 실제로 실행했다. 이때 새 창은 시험용 답으로 대신했다.
- PostgreSQL, Oracle, SQL Server, H2 같은 엔진은 서버나 드라이버가 이 컴퓨터에 없어 문장의 글만 시험했다.

## 설치본 결과

처음 빌드한 설치본은 시작하다가 멈췄다. 트리 메뉴의 조건이 펼쳐지며 너무 커진 탓이다. 이것과 아래의 다섯 가지를 고쳐 다시 빌드했고(커밋 e1058a39), 다시 빌드한 설치본을 Maven 시험 프로젝트, SQLite 파일 하나, MariaDB 11.4로 눌러 봤다. 첫 빌드는 공개하지 않았다.

다시 빌드하며 고친 것

- 트리 메뉴의 하위 메뉴가 행마다 맞게 나온다. 앞 빌드에서는 서로 섞였다.
- 문제 설명의 첫 번째 고치기가 Alt+Shift+Enter로 된다.
- 창의 빈 곳을 누른 뒤에도 Escape로 닫힌다.
- 위쪽 도구 막대의 가장자리를 오른쪽 클릭해도 그 막대의 메뉴가 나온다.
- 행이 없는 표를 눌러도 주황 테두리가 생기지 않는다.

된 것

- 테이블의 New, Object Actions, SQL Scripts, Diagrams, Import/Export 하위 메뉴가 기록한 순서로 나온다.
- Truncate Table 창이 문장을 보이고, OK를 누르면 시험용 테이블이 비워졌다. Delete 키는 Drop 창을 연다.
- Generate DDL to Query Console은 새 콘솔에 정의를 쓴다. Ctrl+B는 DDL 탭을 열고, F4는 테이블 데이터를 연다.
- F2는 오류로 가서 설명을 띄운다. 편집기 오른쪽 위에 오류 1, 경고 1이 나왔고, 고친 뒤에는 경고만 남았다. Power Save Mode에서는 그 자리에 배터리 모양이 나온다.
- 주 메뉴의 켜진 행은 앞 버전과 같다: Java 333개(꺼짐 187), Database 226개(꺼짐 93, MariaDB에 연결했을 때). 이 버전은 트리의 메뉴를 늘렸고 그 행은 이 수에 들어 있지 않다.

다른 점

- 이름을 바꾸면 트리의 선택이 풀려 도구 막대의 단추가 꺼진다.
- 위쪽 도구 막대의 메뉴에는 두 줄뿐이다. 원본에는 주 메뉴의 자리와 프로젝트 색을 고르는 줄이 더 있다.

둘 다 다음 버전에서 고친다. 폴더째 지우기는 설치본에서 누르지 않았다.
