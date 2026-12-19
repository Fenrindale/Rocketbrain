# Desktop 0.380.0 Shelve Changes and the Shelf tab

## 원본 기록

2026-12-19에 IntelliJ IDEA 2026.3(ps-observe)에서 resources/app.properties에 한 줄을 붙여 Shelve와 Unshelve를 한 번씩 해 보았다(_local/qa-0351/observed.md). 파일은 그 뒤 되돌렸고, 만든 shelf "Probe shelf"는 지우지 않고 원본 프로젝트에 남겼다.

- Git ▸ Uncommitted Changes에는 Shelve Changes…, Show Shelf, Stash Changes…, Unstash Changes…, Rollback…이 있다. 그 프로젝트(바뀐 파일 하나, shelf 하나, stash 없음)에서 Shelve Changes…와 Show Shelf는 켜져 있었다. DataGrip도 같은 행이 있다.
- Shelve Changes 창(1124x700, 처음 포커스는 메시지):
  - 도구 줄: Show Diff, Rollback…, Refresh, Group By(눈), 오른쪽에 Expand All, Collapse All, 꺼진 "Changelist:" 목록("Changes").
  - 체크 상자가 있는 나무. 처음에는 바뀐 파일이 모두 체크되어 있다. 모듈 > 폴더 > 파일 꼴이고, 버전 관리 밖 파일은 없다.
  - 나무 아래 링크 색 "2 modified". 체크를 풀면 "1 modified"가 된다.
  - "Commit Message" 제목 줄과 그 오른쪽 Commit Message History(시계), 그 아래 메시지 칸.
  - 열린 채로 있는 "Diff" 부분. 고른 파일의 비교가 보이고 "1/2 files"처럼 파일 수가 있다.
  - 아래쪽: 왼쪽 (?) 도움말, Shelve Changes(기본 단추), Cancel.
- Shelve Changes를 누른 뒤: 체크한 바뀜이 작업 트리에서 빠졌다. Commit 창 이름 자리에 "Commit | Shelf" 탭이 서고 Shelf가 골라지며, 포커스는 shelf 나무에 있다.
  - Shelf 도구 줄: Unshelve Silently, View Options(눈), Expand All, Collapse All.
  - 나무: "Probe shelf"와 회색 "1 file, Moments ago"(처음에는 접힘), 그 아래 "app.properties"와 회색 "resources". 끝에 "Recently Deleted"(비어 있으면 수도 화살표도 없음).
  - 행 메뉴(shelf 행과 파일 행이 같음): Unshelve… Ctrl+Shift+U, Restore(꺼짐), Show Diff Ctrl+D, Show Diff in a New Tab, Compare with Local, Create Patch…, Copy as Patch to Clipboard, Import Patches…, 구분선, Rename… F2, Delete… Delete.
  - View Options: "Group By" Directory Ctrl+Alt+P, Module Ctrl+Alt+M(둘 다 꺼짐), "Show" Already Unshelved.
- Unshelve Changes 창(1180x622, shelf 행에서 Ctrl+Shift+U):
  - 도구 줄: Show Difference, Change Directory Paths, Group By, 오른쪽에 Expand All, Collapse All.
  - 체크 상자 나무: 모듈 > 폴더 > 파일과 회색 "Modified".
  - "Name:" 바꿀 수 있는 변경 목록 칸("Changes", 포커스, 글자 골라짐), "Comment:"에 shelf 메시지, "Set active"(꺼짐).
  - 아래쪽: (?) 도움말, "Remove successfully applied files from the shelf"(꺼짐), Unshelve Changes(기본 단추), Cancel.
- 그 상자를 끈 채 Unshelve하면 바뀜이 돌아오고 shelf는 그대로 남았다("1 file, A minute ago").

## 바뀐 것

- Git ▸ Uncommitted Changes ▸ Shelve Changes…가 Git이 아는 바뀜이 있을 때 켜진다. Show Shelf는 늘 켜져 있고 Commit 창의 Shelf 탭을 연다. IntelliJ IDEA와 DataGrip 모두 같다.
- Shelve Changes 창은 원본 기록의 순서다.
  - 나무는 Git이 아는 바뀜만 보이고 처음에는 모두 체크되어 있다. 아래 수는 Rollback 창과 같은 말("1 modified, 1 added")로 센다.
  - Show Diff와 두 번 누르기는 HEAD와 지금 파일의 비교를 편집기에 연다. Refresh는 바뀜을 다시 읽고 체크를 이어 간다.
  - Commit Message History는 Commit 창에서 커밋한 메시지를 보인다.
  - Diff 부분은 고른 파일(없으면 체크된 첫 파일)을 HEAD와 지금 파일로 비교한다. 도구 줄은 이전과 다음 차이, Jump to Source, 이전과 다음 파일, 파일 수, Side-by-side와 Unified이다. 제목 줄을 누르면 접히고 펴진다.
  - 메시지가 비었거나 체크된 파일이 없으면 Shelve Changes가 꺼진다.
- Shelve Changes를 누르면:
  - 체크한 파일의 바뀜을 HEAD와 비교한 패치로 저장하고, 비교 보기를 위해 그 파일들의 지금 모습도 따로 둔다.
  - 그 파일들은 HEAD의 모습으로 돌아간다. 새로 더한 파일은 작업 트리에서 빠진다.
  - Commit 창이 Shelf 탭으로 열리고 새 shelf가 골라지며 포커스가 shelf 나무로 간다.
- Commit 창 이름 자리의 탭은 Commit, Shelf, Stash 순서다. shelf도 stash도 없으면 이름만 있다.
- Shelf 탭:
  - 나무: shelf 메시지와 "N file(s), 시각", 그 아래 파일과 폴더. shelf는 처음에 접혀 있다. 끝에 Recently Deleted가 있다.
  - View Options의 Directory(Ctrl+Alt+P)와 Module(Ctrl+Alt+M, IntelliJ IDEA만)이 묶음을 바꾸고, Git 창 설정과 함께 남는다. Already Unshelved는 꺼진 행이다.
  - 행 메뉴는 원본 순서다. Unshelve…(Ctrl+Shift+U), Show Diff(Ctrl+D), Show Diff in a New Tab, Compare with Local, Copy as Patch to Clipboard가 움직인다. Restore, Create Patch…, Import Patches…, Rename…, Delete…는 꺼진 행이다.
  - Show Diff는 shelf를 만든 커밋의 파일과 shelf에 둔 파일을 비교한다. Compare with Local은 shelf에 둔 파일과 지금 파일을 비교한다.
  - Unshelve Silently는 창 없이 고른 shelf(또는 고른 파일)를 돌려놓는다.
- Unshelve Changes 창:
  - 나무에 shelf의 파일과 회색 상태 글("Modified", "Added", "Deleted", "Renamed")이 있고 처음에는 모두(파일 행에서 열었으면 고른 파일만) 체크되어 있다.
  - Name은 "Changes"로 꺼져 있다. Comment는 shelf 메시지를 보이며 고칠 수 없다. Set active는 꺼진 상자다.
  - "Remove successfully applied files from the shelf"를 켜면 돌려놓은 파일이 shelf에서 빠진다. 파일이 하나도 남지 않은 shelf는 Recently Deleted로 간다.
  - 돌려놓을 때 그 뒤에 파일이 바뀌었으면 Git이 세 갈래로 합쳐 본다. 겹치는 바뀜이 있으면 Git의 말로 실패를 알리고 shelf는 그대로 둔다.

## 원본과 다른 점과 내가 정한 것

- 원본은 shelf를 프로젝트의 .idea/shelf에 둔다. Rocketbrain은 저장소의 Git 폴더 안 rocketbrain-shelf에 둔다. 작업 트리와 커밋에 섞이지 않게 하려는 것이다.
- Rocketbrain에는 변경 목록이 "Changes" 하나뿐이다. 그래서 Shelve Changes의 Changelist 목록, Unshelve Changes의 Name과 Set active는 꺼져 있다.
- Unshelve Changes의 "Remove successfully applied files from the shelf"와 Settings ▸ Version Control ▸ Shelf의 같은 이름 상자는 하나의 설정(rocketbrain.vcs.shelf.removeApplied)이다. 창에서 바꾸면 설정도 바뀐다. Unshelve Silently도 이 설정을 따른다.
- Recently Deleted는 모든 파일이 돌아간 shelf만 담는다. 원본에서 Delete…를 누르지 않았으므로 지우는 기능은 없다.
- 원본의 Show Diff는 shelf의 모든 파일을 한 비교 창에서 넘겨 본다. Rocketbrain은 고른 첫 파일만 비교 편집기에 연다.
- 원본에서 누르지 않은 행(Restore, Create Patch…, Import Patches…, Rename…, Delete…)과 도구 단추(Shelve 창의 Rollback…과 Group By, Unshelve 창의 Change Directory Paths와 Group By)는 꺼진 채로 둔다. Commit 창의 Shelve Silently도 그대로 꺼져 있다.
- Copy as Patch to Clipboard는 클립보드를 바꾸므로 원본에서도 Rocketbrain에서도 눌러 보지 않았다. 행은 shelf(또는 고른 파일)의 패치를 클립보드에 쓴다.
- Show Shelf는 shelf가 없을 때도 켜 둔다. 그때는 Commit 창이 Commit 탭으로 열린다. 원본에서 shelf가 없을 때의 이 행은 보지 않았다.
- Shelve Changes는 HEAD가 있어야 한다. 커밋이 없는 저장소에서는 실패를 알린다.
- 예전 명령 "Shelve Git Worktree Hunks"와 "Manage Git Shelf"(변경 조각을 작업 공간 상태에 두는 것)는 이번에 건드리지 않았다. 두 shelf는 서로를 보지 않는다.

## 시험

- shelf 확장 시험(git-shelf-tab.test.js): 바뀐 파일, 이진 파일, 새로 더한 파일, 지운 파일을 shelf에 두고 작업 트리가 HEAD로 돌아가는지, shelf 목록과 둔 파일의 내용, 파일 하나의 패치, 일부만 돌려놓기, 상자를 켠 Unshelve와 Recently Deleted, 그 뒤에 바뀐 파일 위로 돌려놓기와 겹침 실패, 받지 않는 요청.
- Git 창 브라우저 시험(desktop-git-window.test.js): Shelve Changes 창의 나무, 수, 도구 줄, 포커스, 체크 풀기, Shelf 탭과 그 도구 줄, 시각 글, 행 메뉴, Show Diff의 두 쪽, View Options, Ctrl+Shift+U의 Unshelve Changes 창, 상자를 켠 Unshelve와 설정.
- 워크벤치 시험(desktop-workbench.test.js): Uncommitted Changes의 Shelve Changes…와 Show Shelf가 켜지는 조건과 명령.

## 설치본 결과

Windows 설치본 0.380.0(커밋 0a64cc26)을 프로필 s160으로 띄워 시험 저장소 _local/qa-0364/work에서 눌러 보았다.

- 주 메뉴 Git ▸ Uncommitted Changes ▸ Shelve Changes…가 원본 순서의 Shelve Changes 창(체크 나무, "2 modified", Commit Message, Diff 부분, Shelve Changes와 Cancel)을 열었다. 메시지가 비어 있는 동안 Shelve Changes는 꺼져 있었다.
- 파일 하나의 체크를 끄고 "Probe one"으로 shelf를 만들자 Commit 창이 Shelf 탭으로 열렸고, 체크한 side.sql만 HEAD로 돌아갔다. 체크를 끈 loose3.sql은 바뀐 채로 남았다.
- shelf 행 메뉴는 Unshelve…(Ctrl+Shift+U), Restore(꺼짐), Show Diff(Ctrl+D), Show Diff in a New Tab, Compare with Local, Create Patch…(꺼짐), Copy as Patch to Clipboard, Import Patches…(꺼짐), Rename…(꺼짐), Delete…(꺼짐) 순서였다. Copy as Patch to Clipboard는 누르지 않았다.
- Show Diff는 "Shelf: side.sql" 탭에 shelf 앞뒤를 나란히 보였다. Compare with Local은 "side.sql (Shelf) and Local" 탭을 열었다.
- shelf에서 Ctrl+Shift+U를 누르자 Unshelve Changes 창이 원본 순서(나무, Name, Comment, Set active, "Remove successfully applied files from the shelf", Unshelve Changes, Cancel)로 떴다. 상자를 끈 채 누르자 파일이 돌아오고 shelf는 남았다.
- 두 번째 shelf "Probe two"를 상자를 켠 채 Unshelve하자 파일이 돌아오고 그 shelf는 Recently Deleted 아래로 옮겨졌다.
- Shelf 탭의 View Options는 Group By ▸ Directory(Ctrl+Alt+P)와 Show ▸ Already Unshelved(꺼짐)를 보였다.
- 시험은 Database 모드에서 했다. Java 모드로 바꾸면 Commit 창은 왼쪽 띠의 도구 창으로 남는다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다.
