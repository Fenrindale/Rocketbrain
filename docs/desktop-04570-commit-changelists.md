# Desktop 0.457.0: Commit 창의 변경 목록

Commit 도구 창의 변경 파일을 변경 목록(changelist)으로 나누어 담는다. 목록을 만들고, 고치고, 지우고, 파일을 옮기고, 활성 목록을 바꿀 수 있다. 파일 행의 메뉴와 단축키도 IntelliJ IDEA, DataGrip과 같은 행과 순서로 맞췄다.

## 원본에서 본 것

IntelliJ IDEA 2026.3(ps-observe)과 DataGrip 2026.3(grid-observe)에서 2026-12-22에 보았다. 시험용 목록은 지우고 파일은 원래대로 돌려놓았다.

### 트리

- 변경 목록이 트리의 묶음이다. 활성 목록이 굵은 글씨로 맨 앞에 있고 Unversioned Files가 맨 뒤에 있다. 이름 옆에 흐린 글씨로 파일 수가 나온다.
- 빈 목록에는 확인란, 화살표, 파일 수가 없다.
- 새로 생긴 변경은 활성 목록에 들어간다.

### 창

- New Changelist: Name(처음 값은 `New changelist`, 다음은 `New changelist-2`), Comment, Set active. 이름이 비었거나 이미 있으면 OK가 꺼진다.
- Edit Changelist: 같은 칸에 지금 값이 들어 있다. 활성 목록의 Set active는 켜진 채 바꿀 수 없다.
- Move to Another Changelist: Name에서 다른 목록을 고르거나 새 이름을 적는다. 새 이름에는 New 표시가 붙고, OK를 누르면 그 이름의 목록이 생긴다.
- Delete Changelist: 파일이 든 목록은 물어보고 지우며 파일은 활성 목록으로 간다. 활성 목록이면 파일을 받을 목록을 고르게 한다. 빈 목록은 묻지 않고 지운다.
- Shelve Changes…에 Changelist 목록이 있고, 메시지의 처음 값은 그 목록의 설명이다. Rollback Changes는 파일을 목록 이름 아래에 보여 준다.

### 메뉴와 단축키

- 파일, 목록, 빈 목록, Unversioned Files의 메뉴가 서로 다르다. DataGrip에는 Show Local Changes as UML이 더 있고 실행 행이 없다.
- F2 Edit Changelist, Ctrl+Space Set Active Changelist, Alt+Shift+M Move to Another Changelist, Ctrl+Alt+Z Rollback, Ctrl+D Show Diff, F4 Jump to Source, Delete, Ctrl+Alt+A Add to VCS, Ctrl+Shift+H Shelve Silently, Ctrl+Alt+U Unshelve Silently, Alt+M Amend, Ctrl+Alt+K Commit and Push.
- 메뉴의 Commit File…과 트리에서 누른 Ctrl+K는 고른 파일만 표시한다. 편집기에서 누른 Ctrl+K는 활성 목록의 파일만 표시한다.
- 적던 커밋 메시지는 활성 목록의 설명으로 남는다. Amend를 켜면 마지막 커밋의 메시지가 나오고, 끄면 활성 목록의 설명이 돌아온다.
- Shelve Silently는 창을 열지 않고 목록 이름으로 보관한다.

## 바뀐 것

- src/vcs/git-changelists.js: 변경 목록. 저장소의 Git 폴더 안 `rocketbrain-changelists.json`에 이름, 설명, 활성 여부, 파일 경로를 둔다. 목록이 처음의 Changes 하나뿐이면 파일을 만들지 않는다.
- src/vcs/git-window-vscode.js: 변경을 읽을 때 목록도 함께 준다. 목록을 만들고 고치고 지우고 파일을 옮기는 요청을 받는다. Unshelve와 Apply Patch는 받을 목록을 받는다.
- desktop/workbench/rocketbrainGitChangelists.ts: 목록 창 네 개와 행의 메뉴.
- desktop/workbench/rocketbrainGitBranches.ts: 목록별 묶음, 메뉴와 단축키, 메시지와 활성 목록의 연결, Shelve Silently, Select Opened File in Changes View, Create Patch from Local Changes….
- desktop/workbench/rocketbrainGitShelf.ts: Shelve Changes, Unshelve Changes, Apply Patch의 목록 고르기와 Unshelve Silently.
- desktop/workbench/rocketbrainGitMenus.ts, rocketbrainGitDialogs.ts: Undo Commit이 되돌린 변경을 고른 목록에 넣고, Rollback Changes가 목록별로 보여 준다.

## 원본과 다른 점과 내가 정한 것

- 활성 목록 다음의 목록은 이름 순서로 세운다. 원본에서는 목록이 셋 이상일 때의 순서를 보지 않았다.
- 활성이 아닌 목록은 처음에 접혀 있다.
- 커밋으로 비게 된 목록은 남는다.
- 여러 목록의 파일을 골라 Shelve Silently를 누르면 목록마다 하나씩 보관한다. Unshelve Silently는 활성 목록에 넣는다. 둘 다 원본에서 확인하지 않았다.
- Unshelve Changes와 Apply Patch의 목록은 활성 목록에서 시작한다. 이미 있는 목록을 고르면 그 목록의 설명은 바뀌지 않는다.
- 메시지는 직접 적은 것만 목록의 설명으로 남긴다.
- Git에 넣지 않은 파일을 목록으로 옮기면 Git에 추가한다. 원본에서 확인하지 않았다.
- 목록 행의 Show Diff는 첫 파일의 차이를, Jump to Source는 첫 파일을 연다.
- 목록이 하나뿐이면 Delete Changelist가 꺼져 있다. 원본에서는 켜져 있다.
- 아직 없는 것: 끌어서 옮기기, 한 파일 안의 변경을 다른 목록으로 나누기, 메뉴의 실행 행, Show Local Changes as UML, GitHub 하위 메뉴, Settings ▸ Version Control ▸ Changelists의 동작.
- Add to Agent Context는 AI 기능이라 넣지 않았다.

## 시험

- test/git-changelists.test.js: 목록의 처음 상태, 새 변경과 없어진 변경, 이동, 삭제, 이름 겹침, 망가진 파일.
- test/desktop-git-changelists.test.js: 화면에서 목록 만들기·옮기기·고치기·지우기, 고른 것에 따른 메뉴, DataGrip의 메뉴, Commit…과 메시지, Shelve Silently와 Unshelve Changes, Select Opened File, Rollback Changes, Undo Commit.
- test/desktop-git-window.test.js: 전부터 있던 Commit 창의 동작.

## 설치본 결과

0.457.0 설치본을 받아 설치하고 눌러 봤다(2026-12-22).

- Java 모드(qa-0364/work, 시험용 Git 저장소): Alt+0으로 연 Commit 창에 Commit, Shelf, Stash 탭이 있었다. 굵은 "Changes 2 files" 아래에 loose3.sql과 side.sql이, 그 아래에 "Unversioned Files 1 file"이 있었다.
- 파일 행의 메뉴는 원본 기록과 행, 순서, 단축키가 같았다. Commit File…, Rollback… Ctrl+Alt+Z, Move to Another Changelist… Alt+Shift+M, Show Diff Ctrl+D, Show Diff in a New Tab, Jump to Source F4, Copy Path/Reference…, Delete… Delete, 꺼진 Add to VCS Ctrl+Alt+A, New Changelist…, Edit Changelist… F2, Create Patch from Local Changes…, Copy as Patch to Clipboard, Shelve Changes…, Refresh, Local History ▸, Git ▸ 순서다.
- loose3.sql에서 Alt+Shift+M을 누르자 Move to Another Changelist 창이 열렸다. 이름 칸에 `Probe`를 치자 New 표시가 붙었고, OK를 누르자 loose3.sql이 새 목록 Probe로 갔다.
- Probe 행에서 Ctrl+Space를 누르자 Probe가 굵어지고 맨 위로 올라갔다. F2로 연 Edit Changelist에서는 Set active가 체크된 채 꺼져 있었다. 목록 행의 메뉴에는 Move Files to Another Changelist…와 Delete Changelist가 있었다.
- 활성 목록 Probe에서 Delete Changelist를 누르자 변경을 받을 목록을 고르는 창이 나왔다. OK를 누르자 loose3.sql이 Changes로 돌아왔고, 저장소 안의 목록 파일도 없어졌다.
- 파일 행의 Delete…와 Copy Path/Reference…는 Commit 창의 행에서도 열렸다. 둘 다 Escape로 닫았고 파일은 그대로였다. Local History ▸ Show History…는 그 파일의 Local History 창을 따로 열었다.
- 원본과 다른 점: 목록을 바꾸면 저장은 바로 되지만 트리는 2~5초 뒤에 바뀌었다. 창을 처음 열었을 때도 트리가 1초 남짓 비어 있었다. 변경을 한 번 읽는 데 1.1초쯤 걸리고, 목록을 바꾼 뒤 새로 읽을 때마다 앞서 읽던 것을 버렸기 때문이다. 0.458.0에서 고친다.
- Local History 창에서 오른쪽 차이 화면이 창 끝까지 차지 않고 회색 띠와 빈 곳이 남았다. 그림을 찍은 방법 때문일 수도 있어서 0.458.0 설치본에서 다시 본다.
- 주 메뉴의 켜진 행은 Java 425개(꺼짐 102), Database 255개(꺼짐 62)다. 두 모드를 합친 켜진 행은 676개로, 원본 메뉴 행 841개의 80.4%다.
