# Desktop 0.314.0 만들기와 고치기의 창

테이블과 뷰를 만들고 고치는 창이 DataGrip의 창과 같은 배치다. MySQL, MariaDB, SQLite에서 쓴다. 위쪽 도구 막대의 오른쪽 클릭 메뉴도 원본의 줄을 모두 갖는다.

## 원본 기록

DataGrip 2026.3에서 MariaDB 테이블, SQLite 테이블, 두 엔진의 뷰로 봤다. 바꾼 것을 서버에 보내지는 않았다. 기록은 `_local/qa-0314/`에, 그림은 `orig-dg/pages-0313/`에 있다.

- 창 하나가 테이블 전체를 다룬다. 왼쪽에 열, 키, 외래 키, 인덱스, 검사, 트리거의 트리가, 오른쪽에 고른 것의 칸이, 아래에 문장이 있다.
- 열이나 인덱스에서 Ctrl+F6을 누르면 그 테이블의 창이 그 부분을 고른 채 열린다. New > Column은 새 열이 있는 채로 연다.
- 새로 만든 것은 초록, 바꾼 것은 파랑이다.
- 이름을 정하지 않은 키와 인덱스는 테이블과 열을 따라 이름이 바뀐다.
- 창이 떠 있어도 뒤의 창을 쓸 수 있다. 바꾼 것이 있으면 닫기 전에 묻는다.
- 위쪽 도구 막대의 메뉴에는 Customize Toolbar…, Add Action to Main Toolbar, Main Menu, 프로젝트 색과 아이콘의 줄이 있다.

## 바꾼 것

- 테이블의 창(`desktop/workbench/rocketbrainTableEditor.ts`)
  - 트리 위의 단추: New, Delete, Duplicate, 위, 아래, Edit On Selection, Back, Forward.
  - 폴더를 고르면 그 안의 것이 표로 나온다.
  - 열을 지우면 그 열만 쓰던 키와 인덱스도 함께 빠진다.
  - Settings에서 스키마 이름을 붙일지, 테이블을 다시 만들어도 되는지, 줄을 나눌지 고른다.
  - Open query in console은 창을 닫고 문장을 새 콘솔에 쓴다.
  - OK가 실패하면 창이 남고 서버의 글을 보인다. 중간에 멈추면 남은 문장을 콘솔에 쓴다. SQLite는 하나라도 실패하면 모두 되돌린다.
- 뷰의 창: Name, Definer, Source Text와 문장.
- 문장은 창의 앞뒤 구조를 견줘 만든다(`src/db/mysql-table-model.js`, `src/db/sqlite-table-model.js`, `src/db/view-model.js`). SQLite에서 `alter table`로 안 되는 것은 테이블을 새로 만들어 행을 옮기고 인덱스와 트리거를 다시 만든다.
- New의 Column, Unique Key, Foreign Key, Index, Check, Trigger, Table, View와 Modify가 SQLite에서도 켜진다. 앞의 MySQL 전용 창은 쓰지 않는다.
- 위쪽 도구 막대의 메뉴가 원본의 줄과 순서다. Add Action은 Back, Forward, Update Project, Push, Commit, Build, Save All을 막대에 놓는다.
- 이름을 바꾼 뒤에도 트리에서 그 행이 골라져 있다.
- 창은 제목을 잡아 옮길 수 있다. Git과 데이터베이스의 다른 창도 같다.

## 원본과 다른 점

- JDBC 엔진(PostgreSQL, Oracle, SQL Server, H2 등)에서는 New와 Modify가 꺼져 있다.
- 폴더의 표에 거르는 칸이 없다. Preview에 색과 문제 수가 없다.
- 이름 옆의 ⋮은 꺼져 있다. 원본에서도 눌러서 열리는 것을 보지 못했다.
- Settings에서 되는 것은 세 가지뿐이고 나머지는 꺼져 있다. 가상 열과 가상 외래 키, 뷰의 Grants 탭이 없다.
- SQLite에서 테이블을 다시 만들 때의 임시 이름은 `_tmp`로 끝난다. 원본은 `_dg_tmp`다.
- MariaDB 인덱스의 종류(`using hash`)와 파티션은 그대로 남긴다. 원본이 쓰는 정의에는 이 둘이 빠진다.
- SQLite 뷰의 이름을 바꾸면 새 이름으로 만든다. 원본은 앞 이름의 문장을 쓴다.
- 도구 막대의 메뉴에서 Show History…, Rollback…, Change Project Color, Set Custom Project Icon…, Show Project Gradient는 꺼져 있다.
- 0.313.0의 문서에 적은 차이 중 스키마 지우기, 트리에서 파일로 내보내기, Copy Table to…, Run SQL Script…, 뷰의 정의를 고쳐 Submit하기가 남아 있다.

## 시험

- `test/table-model.test.js`: 원본에서 적은 문장과 같은지, 적어 둔 MariaDB 테이블 23개가 창을 거쳐도 바뀌지 않는지.
- `test/table-model-live.integration.test.js`: 실제 MariaDB와 MySQL 서버에서 테이블을 만들고, 한 번에 여러 곳을 고치고, 뷰를 바꿔 서버가 돌려준 구조를 견줬다.
- `test/tree-objects.test.js`: 트리에서 창을 열어 실제 SQLite 파일을 고쳤다. 행, 인덱스, 트리거가 남는다.
- `test/desktop-table-editor.test.js`: 창을 실제 브라우저에서 눌렀다.

## 첫 빌드에서 찾아 고친 것

첫 0.314.0 빌드(6aa3f332)는 설치해서 써 보다가 아래 결함을 찾아 배포하지 않았다. 고친 뒤 같은 번호로 다시 빌드했다.

- 도구 막대의 Main Menu ▸ Hide under Hamburger Button을 고르면 메인 메뉴가 사라졌다. 이제 처음 켰을 때와 같은 단추 하나로 바뀐다.
- 도구 막대의 메뉴에서 긴 이름이 두 줄로 나뉘었고, 햄버거 단추가 보이는데도 Merge에 표시가 있었다.
- Show Tool Window Names를 켜고 창이 좁으면 도구 창 이름이 옆 단추를 덮었다. 이제 이름이 줄어든다.
- 만들기·고치기 창에서 문장이 거절된 뒤 Escape가 듣지 않았다.
- 열이 하나인 `UNIQUE(code)`를 표 끝에 적은 SQLite 표를 고칠 수 없었다.

## 설치본 결과

다시 빌드한 설치본(커밋 b9ba42be)을 Maven 시험 프로젝트, SQLite 파일 하나, MariaDB 11.4로 눌러 봤다.

된 것

- 트리에서 Ctrl+F6이 테이블의 창을 연다. New의 Table, Index, View, Unique Key, Foreign Key, Check, Trigger가 그 부분을 고른 채 연다. (Table부터 Trigger까지는 첫 빌드에서 눌렀다.)
- SQLite 테이블 `ab_child`의 열 형식을 바꾸고 OK를 눌렀다. 테이블이 다시 만들어졌고 행 2개, 외래 키, `unique`, 인덱스, 트리거가 남았다.
- 겹치는 열 이름으로 OK를 누르면 창이 남고 SQLite의 글이 나온다. 그 뒤의 Escape는 버릴지 묻고, 한 번 더 누르면 창으로 돌아간다.
- Hide under Hamburger Button을 고르면 두 모드에서 단추 하나가 남고, 다시 켜도 그대로다. 표시는 지금의 자리에 있다.
- Show Tool Window Names와 Merge를 함께 켜도 이름과 단추가 겹치지 않는다.
- 주 메뉴의 켜진 행은 Java 332개(꺼짐 188), Database 226개(꺼짐 93)다. Java의 한 행 차이는 Last Edit Location이고, 이 실행에서는 고친 곳이 없어서 꺼져 있었다.

다른 점

- 창이 처음 뜨는 데 3초쯤 걸린다. 그사이 키를 다시 누르면 같은 창이 둘 뜬다.
- 앱을 다시 켜고 Database 모드로 가면 Database Explorer가 아니라 Files가 앞에 나올 때가 있다.

둘 다 다음 버전에서 고친다.
