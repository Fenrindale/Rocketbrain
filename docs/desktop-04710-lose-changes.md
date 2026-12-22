# Desktop 0.471.0: Create 창도 닫기 전에 묻고, Don't ask again으로 그만 묻는다

Database 모드의 Create 창(새 표, 새 뷰)은 아무것도 고치지 않았어도 Escape나 Cancel로 닫을 때 Warning 창으로 먼저 묻는다. 그 Warning 창에 Don't ask again 상자가 생겼고, 켜고 OK를 누르면 그 뒤로는 표와 뷰의 창이 묻지 않고 닫힌다. 0.470.0까지는 고친 것이 있을 때만 물었고 상자가 없었다.

SQLite의 새 표 창 Preview는 열이 없을 때 원본처럼 `create table table_name;` 한 줄이다.

## 원본에서 본 것

DataGrip 2026.3, 2026-12-22, console_17 [second.sqlite]. 창은 모두 닫았고 데이터 소스에는 아무것도 쓰지 않았다. Don't ask again 상자는 켜지 않았다(원본 설정에 남는다).

- File ▸ New ▸ Table로 연 Create 창(기본 이름 `table_name`)에서 아무것도 치지 않고 Escape를 누르니 Warning 창이 떴다. 경고 아이콘, 굵은 "Warning", 한 줄 메시지, Don't ask again 상자(꺼짐), OK(기본)와 Cancel. OK로 Create 창이 닫혔다.
- File ▸ New ▸ View의 Create 창, File ▸ New ▸ Column과 Index로 연 Modify 창(새 열이나 새 인덱스가 들어 있다)도 Escape에서 같은 Warning 창을 띄웠다.
- 그 Create 창의 Preview는 `create table table_name;` 한 줄이었고, 오른쪽 위에 오류 1개 표시가 있었다.
- 표 `crate`에서 Ctrl+F6으로 연 Modify 창은 고치지 않고 Escape를 눌러도, Cancel 단추를 눌러도 묻지 않고 닫혔다.

## 바뀐 것

- desktop/workbench/rocketbrainTableEditor.ts: 새 표 창(모델 없이 열린 창)과 제목이 Create인 뷰 창은 처음부터 바뀐 것이 있는 창으로 본다. 닫기 전 질문에 Don't ask again 상자를 두고, 켠 채 OK를 누르면 `rocketbrain.workbench.tableEditor.loseChanges.v1`에 적어 둔다. 적혀 있으면 묻지 않는다.
- desktop/workbench/rocketbrainTitlebar.ts: 그 값을 창 배치와 같은 저장소에 둔다.
- src/db/sqlite-table-model.js: 열도 키도 제약도 없는 새 표는 `create table 이름;`(임시 표면 `create temporary table 이름;`)으로 쓴다. SQLite가 받지 않는 문장이라 OK를 누르면 전처럼 오류가 창에 남는다.

## 원본과 다른 점과 내가 정한 것

- 메시지는 Rocketbrain의 말("The changes in this window were not applied. Close the window and lose them?")을 그대로 둔다.
- 원본에서 Don't ask again을 켠 뒤의 동작과 그 설정을 되돌리는 곳은 보지 않았다. 여기서는 되돌리는 곳이 아직 없다.
- 원본의 오류 표시(Preview 오른쪽 위의 개수)는 여기 없다. 여기서는 OK를 눌렀을 때 SQLite의 오류가 창 아래에 나온다.

## 시험

- test/table-model.test.js: 열이 없는 새 SQLite 표와 임시 표가 한 줄로 쓰이는 것.
- test/desktop-table-editor.test.js: 새 표 창이 아무것도 고치지 않아도 Escape에서 묻고, Cancel로 창에 돌아오고, Don't ask again을 켜고 OK를 누르면 저장소에 적히고 다음 창은 묻지 않고 닫히는 것. 새 뷰 창도 묻는 것.

## 설치본 결과

0.471.0 설치본을 받아 설치하고 눌러 봤다(2026-12-22).

- second.sqlite의 스키마 `main`에서 오른쪽 클릭 ▸ New ▸ Table로 제목 "Create" 창을 열었다. Preview는 `create table table_name;` 한 줄이었다. 원본과 같다.
- 아무것도 바꾸지 않고 Escape를 누르자 Warning 창("The changes in this window were not applied. Close the window and lose them?", Don't ask again 칸, OK, Cancel)이 떴다. Cancel을 누르면 Create 창으로 돌아갔다.
- 다시 Escape를 누르고 Don't ask again을 켠 뒤 OK를 누르자 창이 닫혔다. 그다음 New ▸ View로 연 Create 창은 Escape 한 번에 묻지 않고 닫혔다.
- 이 고름은 앱에 저장된다. 확인 뒤 저장된 값을 지웠고, 다시 연 Create 창에서 Escape를 누르자 Warning 창이 다시 떴다. 그 OK로 아무것도 만들지 않고 닫았다.
- 주 메뉴의 켜진 행은 Java 425개(꺼짐 102), Database 258개(꺼짐 60)다. 두 모드를 합친 켜진 행은 679개로, 원본 메뉴 행 841개의 80.7%다.
