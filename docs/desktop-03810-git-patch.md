# Desktop 0.381.0 Git ▸ Patch

## 원본 기록

2026-12-19에 IntelliJ IDEA 2026.3(ps-observe, lib/tools.jar 하나가 바뀐 상태)에서 Git ▸ Patch를 열어 보았다. 파일은 하나도 쓰지 않았고 HEAD도 그대로다.

- Git ▸ Patch에는 Create Patch from Local Changes…, Apply Patch…, Apply Patch from Clipboard…가 있다. 앞의 둘은 켜져 있었고 Apply Patch from Clipboard…는 꺼져 있었다.
- Create Patch from Local Changes…는 "Create Patch" 창(1124x700)을 연다. 생김새는 Shelve Changes 창과 같다.
  - 도구 줄: Show Diff, Rollback…, Refresh, Group By, 오른쪽에 Expand All, Collapse All, 꺼진 "Changelist:" 목록("Changes").
  - 체크 상자 나무(모두 체크), 그 아래 "1 modified".
  - "Commit Message" 제목 줄과 Commit Message History. 메시지 칸에는 마지막으로 쓴 메시지("Probe shelf")가 들어 있고 글자가 골라져 있었다.
  - 열린 Diff 부분.
  - 아래쪽: (?) 도움말, "Create Patch…"(기본 단추), Cancel.
- Create Patch…를 누르면 "Patch File Settings" 창(509x292)이 뜬다.
  - "To file:" 라디오(골라짐)와 파일 칸. 처음 값은 프로젝트 폴더 아래 메시지로 만든 이름(Probe_shelf.patch)이고, 칸 안쪽 오른쪽에 찾아보기 단추가 있다.
  - "To clipboard" 라디오.
  - "Base path:" 칸(프로젝트 폴더)과 찾아보기 단추.
  - "Reverse patch" 체크 상자(꺼짐), "Encoding:" 목록(UTF-8).
  - 아래쪽: (?) 도움말, OK, Cancel.
  - 여기서 Cancel만 눌렀다. 파일은 생기지 않았다.
- Apply Patch…는 Windows 파일 고르기 창 "Select Path"를 연다. 취소만 눌렀다.
- 그래서 patch 파일을 직접 만들어(_local의 격리 프로젝트 안, resources/app.properties에 한 줄을 붙이는 patch) Project 창에서 그 파일의 오른쪽 클릭 메뉴를 열었다. Paste 다음에 "Apply Patch…"가 있었고, 그것을 누르니 고르기 창 없이 "Apply Patch" 창(704x732)이 떴다.
  - 맨 위 "Patch file name:" 이름표와 그 아래 파일 칸(오른쪽에 폴더 단추).
  - 도구 줄: Show Difference, Change Directory Paths, Refresh, Group By, 오른쪽에 Expand All, Collapse All.
  - 체크 상자 나무: 모듈 > 폴더 > 파일과 회색 "Modified".
  - "Name:" 변경 목록 칸("Changes", 포커스), "Comment:" 칸("Probe shelf"), "Set active"(꺼짐).
  - 아래쪽: (?) 도움말, OK(기본 단추), Import to Shelf, Cancel.
  - 여기서도 Cancel만 눌렀다. 만든 patch 파일은 지웠다.
- patch 파일을 편집기에서 열면 원본은 그 파일을 비교 보기로 보여 주고 아래에 Diff | Text 탭이 있었다. 이 보기는 이번 판에 넣지 않았다.

## 바뀐 것

- Git ▸ Patch ▸ Create Patch from Local Changes…가 Git이 아는 바뀜이 있을 때 켜진다. Shelve Changes 창과 같은 창이 "Create Patch" 이름과 "Create Patch…" 단추로 뜬다. 메시지는 비워 둘 수 있다.
- Create Patch…를 누르면 Log의 Create Patch…가 쓰던 Patch File Settings 창이 뜬다. 파일 칸의 처음 값은 저장소 폴더 아래 메시지로 만든 이름이다(메시지가 비면 changes.patch).
- OK를 누르면 체크한 바뀜의 patch(HEAD와의 차이)를 그 파일에 쓰고 "Patch created" 알림을 띄운다. Reverse patch는 거꾸로 된 patch를 쓴다. To clipboard는 patch 글을 클립보드에 넣는다.
- Git ▸ Patch ▸ Apply Patch…는 늘 켜져 있다. 파일 고르기 창 "Select Path" 다음에 원본 순서의 Apply Patch 창이 뜬다.
  - 파일 칸을 바꾸거나 폴더 단추로 고르거나 Refresh를 누르면 patch를 다시 읽는다.
  - Show Difference(나무에서 두 번 누르기도 같다)는 지금 파일과 patch를 붙인 파일을 비교 창에 나란히 놓는다. 제목은 "Apply Patch: 이름"이다.
  - OK는 체크한 파일의 바뀜을 작업 트리에 붙인다.
  - Import to Shelf는 작업 트리를 건드리지 않고 체크한 파일로 shelf를 만들고, Commit 창의 Shelf 탭에서 그 shelf를 고른다. shelf 이름은 Comment 칸의 글이다.
- Shelf 탭 행 메뉴의 Create Patch…와 Import Patches…가 켜졌다.
  - Create Patch…: Patch File Settings 다음에 고른 shelf(또는 고른 파일)의 patch를 파일에 쓴다. 처음 이름은 shelf 이름으로 만든다.
  - Import Patches…: 파일 하나를 고르면 그 patch로 shelf를 만든다. shelf 이름은 파일 이름(확장자 빼고)이다.

## 원본과 다른 점과 내가 정한 것

- Rocketbrain에는 변경 목록이 "Changes" 하나라서 Apply Patch의 Name 칸과 Set active는 꺼져 있다. Change Directory Paths와 Group By도 꺼져 있다.
- Comment 칸의 처음 값: 원본에서는 마지막으로 쓴 메시지가 들어 있었다. 그 값이 어디서 오는지 확인하지 못해서, Rocketbrain은 git format-patch로 만든 patch의 Subject를 넣고 없으면 비워 둔다.
- Create Patch 창 메시지의 처음 값은 Commit 창의 Commit Message History 맨 위 메시지다.
- Apply Patch는 작업 트리만 바꾼다. patch가 만든 새 파일은 Git에 더하지 않는다. 원본은 "When files are created" 설정에 따라 묻는데, 그 동작은 보지 못했다.
- 파일이 patch를 만든 뒤 바뀌었으면 Git의 3-way 병합으로 붙인다. 충돌이 나면 알림을 띄우고 충돌 표시가 파일에 남는다. 원본의 병합 창은 열지 않는다.
- Import to Shelf와 Import Patches…는 patch가 HEAD에 그대로 붙어야 한다. 붙지 않으면 알림으로 거절한다.
- Base path와 Encoding은 꺼져 있다. patch의 경로는 저장소 폴더 기준이고 파일 바이트는 그대로 쓴다.
- Show Difference는 글 파일만 비교한다.
- Apply Patch from Clipboard…와 patch 파일의 비교 보기, Project 창의 Apply Patch… 행은 이번 판에 넣지 않았다.
- 클립보드를 쓰는 To clipboard는 시험하지 않는다.

## 시험

- test/git-patch.test.js: patch 머리 읽기(hunk 안의 비슷한 줄, 이진 patch, rename, 평범한 unified diff, Subject), Create Patch(고른 파일만, 거꾸로, 빈 patch 거절), Apply Patch(전체, 일부, 3-way 병합, 충돌 거절), Show Difference 글, Import to Shelf(전체, 일부, HEAD에 안 붙는 patch 거절), shelf의 Create Patch(파일, 거꾸로).
- test/desktop-git-window.test.js: Create Patch 창과 Patch File Settings로 파일 쓰기, Apply Patch 창의 칸·도구 줄·단추·Show Difference, OK로 붙이기, Import to Shelf.
- test/desktop-workbench.test.js: Git ▸ Patch 행의 켜짐 조건과 작업 이름.

## 설치본 결과

Windows 설치본 0.381.0(커밋 98009034)을 프로필 s160으로 띄워 시험 저장소 _local/qa-0364/work에서 눌러 보았다.

- 주 메뉴 Git ▸ Patch 하위 메뉴가 Create Patch from Local Changes…, Apply Patch…, Apply Patch from Clipboard…(꺼짐) 순서로 열렸다.
- Create Patch from Local Changes…는 Create Patch 창(체크 나무, "2 modified", Commit Message, Diff, Create Patch…와 Cancel)을 열었다. Create Patch…를 누르자 Patch File Settings 창(To file, To clipboard, Base path, Reverse patch, Encoding)이 떴고, OK로 시험 저장소에 Keep_loose7.patch가 쓰였다. 파일에는 바뀐 두 파일의 diff가 들어 있었다. To clipboard는 고르지 않았다.
- Apply Patch…는 파일 고르기 창 "Select Path"를 열었다. 방금 만든 패치를 고르자 Apply Patch 창(Patch file name, 파일 나무의 두 파일 Modified, Name, Comment, Set active, OK, Import to Shelf, Cancel)이 떴다. Import to Shelf를 누르자 Shelf 탭에 "Keep_loose7 2 files"가 생겼다.
- Shelf 행 메뉴의 Create Patch…와 Import Patches…가 켜져 있었다. Create Patch…는 Patch File Settings 창을 열었고 OK로 패치 파일을 다시 썼다. 같은 이름의 파일이 있어도 묻지 않고 덮어썼다(원본은 이 경우를 보지 않았다).
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다.
