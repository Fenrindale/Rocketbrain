# Desktop 0.353.0 데이터 소스 Move와 폴더

DataGrip 모드의 Database Explorer에서 데이터 소스 행 메뉴의 Move ▸ Up, Down, To Top Level, To Folder…가 동작한다. 데이터 소스를 폴더에 넣고 꺼내고, 같은 단계 안에서 순서를 바꾼다. 폴더 행이 생겼다.

## 원본 기록

DataGrip 2026.3 격리본(grid-observe 프로젝트, `_local/qa-0351/observed.md`의 "Move of a data source", 그림 `orig-dg/pages-0352`):

- 처음 맨 위 단계: observe.sqlite, second.sqlite, fixture.maria. 폴더는 없었다.
- second.sqlite의 Move: Up [Alt+Shift+Up], Down [Alt+Shift+Down], 구분선, To Top Level(꺼짐), To Folder… [F6].
- 폴더가 없을 때 To Folder…는 "New Folder" 팝업을 열었다. Name 칸 하나와, 슬래시가 폴더를 겹친다는 회색 설명 두 줄이 있었다.
- 데이터 소스 행 메뉴의 New ▸ Folder는 꺼져 있었다.
- 이름을 쓰고 Enter를 누르니 그 이름의 폴더 행이 맨 위(데이터 소스보다 앞)에 펼쳐진 채 생기고, second.sqlite가 그 안에 선택된 채 들어갔다.
- 폴더 안의 하나뿐인 데이터 소스: Up, Down 꺼짐, To Top Level 켜짐.
- 폴더 행 메뉴: New, Copy/Paste(꺼짐), Rename…, Set Color, Quick Documentation(꺼짐), Compare Schema Structure(꺼짐), Drop…. Move는 없었다.
- To Top Level: second.sqlite가 맨 위 단계의 끝(fixture.maria 뒤)으로 나왔다. 빈 폴더는 남았다.
- 맨 끝 데이터 소스는 Down이 꺼지고, Up은 한 칸 올렸다(선택 유지). 폴더 바로 뒤의 첫 데이터 소스는 Up이 꺼졌다.
- 폴더가 있을 때 To Folder…는 "Move to Folder" 목록 팝업을 열었다. New Folder(선택됨), 구분선, 폴더 이름이 폴더 아이콘과 함께 있었다. Escape로 닫았다.
- 시험 뒤 순서는 처음대로 되돌렸다. 빈 폴더 rbq는 지우지 않았다(원본에서 지우는 동작은 하지 않는다).

## 바뀐 것

- Database Explorer 맨 위 단계는 폴더 행이 먼저, 데이터 소스가 다음이다. 폴더 안도 같다.
- 데이터 소스의 폴더와 순서는 이 프로젝트에 남는다. 엔진이 달라도 한 줄로 순서를 정한다.
- Move ▸ Up과 Down(Alt+Shift+Up, Alt+Shift+Down)은 같은 단계의 데이터 소스 사이에서 한 칸 옮긴다. 첫째는 Up이, 마지막은 Down이 꺼진다.
- To Top Level은 폴더 안의 데이터 소스를 맨 위 단계의 끝으로 꺼낸다. 맨 위 단계에서는 꺼진다.
- To Folder…(F6)는 폴더가 없으면 New Folder 팝업을, 있으면 Move to Folder 목록을 연다. 목록에서 New Folder를 고르면 New Folder 팝업이 뜬다. "/"를 넣은 이름은 폴더 안의 폴더를 만든다. 옮긴 데이터 소스는 그 폴더의 끝에 들어가고 선택된 채 남는다.
- 예전 Rocketbrain에서 MySQL 계열 데이터 소스에 적은 그룹은 그 이름의 폴더로 보인다. Move로 옮기면 그때부터 옮긴 자리가 남는다.
- 폴더 행 메뉴는 원본 행을 원본 순서로 보인다. 동작이 아직 없어 모두 꺼져 있다.
- 폴더 안 데이터 소스와 그 아래 행도 Set Color의 색을 받는다.
- 0.351.0 설치본에서 칠해지지 않던 콘솔 도구 막대가 이제 데이터 소스 색을 받는다. 도구 막대가 놓인 줄뿐 아니라 도구 막대 자체도 칠한다.

## 원본과 다른 점과 내가 정한 것

- 빈 폴더는 원본처럼 남지만, 창을 다시 열면 사라진다. 원본에서 빈 폴더가 언제 사라지는지는 보지 않았다. Rocketbrain에는 아직 폴더를 지우는 동작(Drop…)이 없어서, 빈 폴더가 계속 쌓이지 않게 이렇게 정했다.
- 폴더끼리는 이름순이다. 원본에서는 폴더 하나만 보았다.
- Move to Folder 목록에는 폴더를 "Work/Reports"처럼 경로로 적는다. 원본에서는 겹친 폴더를 보지 않았다. 지금 있는 폴더를 고르면 아무것도 바뀌지 않는다.
- View Options에서 데이터 소스를 이름순으로 보이게 하면 Up과 Down이 꺼진다. 원본에서 확인하지 않았다.
- 새 폴더 이름이 비어 있으면 Enter에 "Enter a folder name."을 보인다. 원본에서 빈 이름은 시험하지 않았다.
- New Folder 팝업의 설명은 Rocketbrain 말로 한 줄에 썼다.
- 폴더 행 메뉴의 New, Rename…, Set Color, Drop…은 원본에서 켜져 있지만 Rocketbrain은 아직 동작이 없어 꺼 두었다. 데이터 소스 행 메뉴의 New ▸ Folder도 원본처럼 꺼져 있다.
- 여러 데이터 소스를 한꺼번에 옮기는 것은 보지 않았다. 지금은 포커스 행 하나만 옮긴다.

## 시험

- `test/data-source-places.test.js`
  - 폴더 이름의 "/"와 빈 칸 처리.
  - 폴더가 데이터 소스보다 앞에 서고, 예전 MySQL 그룹이 폴더가 된다. Up과 Down은 같은 단계 안에서만 옮기고, 순서가 프로젝트에 남는다.
  - To Folder가 겹친 폴더를 만들고, 옮긴 소스는 끝에 들어간다. To Top Level은 맨 위 단계 끝으로 꺼낸다. 이름순 보기에서는 Up과 Down이 꺼진다.
  - 확장 명령: Up, Down, To Top Level이 행의 소스를 옮기고 그 행을 다시 선택한다. To Folder…는 폴더가 있으면 목록을, New Folder를 고르면 이름을 묻는다. 메뉴 켜짐 상태 문맥 값을 적는다.
  - Move 행이 명령과 켜짐 조건을 갖고, 폴더 행 메뉴가 기록한 행을 모두 꺼진 채로 보인다.
  - 브라우저에서 Move to Folder 목록이 New Folder를 먼저 고르고, 아래 화살표와 Enter로 폴더를 고른다.
- `test/database-tree-menu.test.js`: 폴더 메뉴가 다른 트리 행 메뉴와 겹치지 않는다.
- `test/desktop-data-source-colors.test.js`: 브라우저에서 콘솔 도구 막대 요소도 데이터 소스 색을 띤다.

## 설치본 결과

설치한 0.353.0(커밋 09d1d70f)에서 시험용 프로젝트로 확인했다. 처음 순서는 맨 위 단계에 폴더 QA 0.166(안에 MariaDB 11.4 QA), Demo SQLite, second.sqlite였다.

- second.sqlite 행 메뉴의 Move에 Up [Alt+Shift+Up], Down [Alt+Shift+Down], 구분선, To Top Level, To Folder… [F6]이 원본 순서로 있었다.
- 다른 행(MariaDB 11.4 QA)이 선택된 채로 second.sqlite를 처음 오른쪽 클릭했을 때 Up이 꺼져 있었다. 같은 행을 다시 오른쪽 클릭하니 Up이 켜졌다. 원본은 처음 오른쪽 클릭한 행의 상태를 보인다. 메뉴가 열린 뒤에야 그 행의 켜짐 상태가 도착해서 생긴 차이로, 0.355.0에서 고친다.
- Up을 누르니 second.sqlite가 Demo SQLite 앞으로 올라가고 선택된 채 남았다. 그 자리에서 Up은 꺼지고 Down이 켜졌다. Down으로 처음 순서로 되돌렸다.
- To Folder…는 "Move to Folder" 목록을 행 아래에 열었다. New Folder, 구분선, QA 0.166 순서였다. QA 0.166을 고르니 second.sqlite가 그 폴더의 MariaDB 11.4 QA 다음에 선택된 채 들어갔다.
- 폴더 안에서 Up과 To Top Level이 켜지고 Down이 꺼졌다. To Top Level을 누르니 맨 위 단계 끝(Demo SQLite 다음)으로 나와 처음 순서가 되었다.
- second.sqlite를 Blue로 칠하고 F4로 콘솔을 여니, 콘솔 도구 막대가 #26324d로 칠해졌다. 0.351.0 설치본에서 칠해지지 않던 부분이다. No Color로 되돌리고 콘솔 탭을 닫았다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다.
