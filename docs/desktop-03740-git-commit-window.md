# Desktop 0.374.0 Git의 Commit 도구 창

## 원본 기록

IntelliJ IDEA 2026.3의 시험 프로젝트(Git 저장소, 바뀐 파일 lib/tools.jar 하나와 추적하지 않는 파일 62개)에서 Commit 도구 창을 열어 보았다. 커밋은 하지 않았고, 누른 뒤마다 HEAD가 그대로인 것을 확인했다.

- 왼쪽 도구 창 막대의 맨 위가 Commit이고 그 아래가 Project다.
- 창 제목 자리에 Commit과 Stash 탭이 있고, 오른쪽에 Options(⋮)와 Hide(—)가 있다.
- 도구 막대: Refresh, Rollback…, Show Diff, Shelve Silently, View Options | Select Opened File in Changes View(꺼짐), Expand All, Collapse All.
- 체크 상자가 달린 트리: "Changes 1 file" 아래에 "tools.jar lib"(파일 이름과 폴더), 그 아래에 접힌 "Unversioned Files 62 files". 막대 단추로 열면 아무것도 체크되어 있지 않다.
- 트리 아래에 선이 있고 그 아래로 Amend 체크 상자, "last commit ▾" 링크, Commit Message History(시계, 처음엔 꺼짐)가 있다. 그 아래에 "Commit Message"가 흐리게 적힌 메시지 칸, 맨 아래에 Commit(기본), Commit and Push…, 오른쪽 끝에 Show Commit Options(톱니)가 있다.
- Commit File…을 누르면 이 창이 열리고 그 파일(과 Changes)이 체크되며 메시지 칸에 커서가 간다. Amend 줄 오른쪽 끝에 링크 색으로 "1 modified"가 생긴다.
- Commit…(Ctrl+K)은 창을 열고 Changes 아래를 모두 체크한다. Unversioned Files는 체크하지 않는다. 메시지 칸에 커서가 간다.
- Amend를 체크하면 빈 메시지 칸에 마지막 커밋의 메시지가 골라진 채 들어오고, 그 아래에 "By <작성자>"(작성자는 링크 색)가 생기며, 단추가 Amend Commit과 Amend Commit and Push…로 바뀐다. 체크를 풀면 메시지 칸이 비고 단추가 돌아온다.
- 아무것도 체크하지 않고 메시지도 없이 Commit을 누르면 메시지 칸 아래에 빨간 오류 표시와 "Select files to commit and specify commit message"가 나온다. 파일을 체크하고 메시지 없이 누르면 "Specify commit message"가 나온다. 체크를 바꾸면 이 줄이 사라진다.

## 바뀐 것

- Commit 도구 창을 원본의 배치로 새로 그렸다. 전에는 Repository 선택, Staged와 Unstaged 목록, Stage와 Unstage 단추가 있는 Rocketbrain만의 화면이었다.
  - 제목 자리에 Commit과 Stash 탭이 있다. Stash 탭은 아직 꺼져 있다.
  - 도구 막대는 원본의 순서다. Refresh는 변경을 다시 읽고, Rollback…은 고른 파일(고른 것이 없으면 모든 변경)의 Rollback Changes 창을 연다. Show Diff는 고른 파일의 비교를 연다. Expand All과 Collapse All은 트리를 펼치고 접는다. Shelve Silently, View Options, Select Opened File in Changes View는 꺼져 있다.
  - 트리는 Changes(HEAD와 다른 파일, 인덱스에만 추가된 파일 포함)와 접힌 Unversioned Files(Git이 모르는 파일, .gitignore에 걸린 것 빼고)다. 위의 행을 체크하거나 풀면 그 아래가 따라가고, 아래가 모두 체크되면 위도 체크된다. 파일 행을 두 번 누르면 비교가 열린다.
  - Amend, last commit(꺼짐), Commit Message History(꺼짐), 체크한 파일의 종류별 개수, 메시지 칸, 작성자 줄, 오류 줄, Commit, Commit and Push…, Show Commit Options(꺼짐)가 원본의 자리에 있다.
- Commit은 체크한 파일만 커밋한다. 체크한 Unversioned Files는 먼저 Git에 추가한다. 인덱스에 따로 올려 둔 다른 파일은 커밋에 들어가지 않는다. Commit and Push…는 커밋한 뒤 Push 창을 연다.
- Amend를 체크하면 원본처럼 마지막 커밋의 메시지와 작성자가 나오고 단추 이름이 바뀐다. Amend Commit은 마지막 커밋을 고쳐 쓴다. 파일을 체크하지 않으면 메시지만 바뀐다.
- 메시지나 파일이 없을 때 원본의 문장으로 오류 줄을 보인다. 체크나 메시지를 바꾸면 사라진다.
- Settings > Version Control > Commit의 Limit body line과 Limit subject line을 켜면, 넘는 줄을 메시지 칸 아래에 알린다(0.269.0의 동작을 새 창으로 옮겼다).
- Commit…(Ctrl+K)은 창을 열고 Changes 아래를 모두 체크한다. Git 창의 Undo Commit 같은 동작이 넘기는 메시지는 메시지 칸에 들어간다.
- Java 모드에서 Git ▸ Current File, 탭 메뉴, 편집기 메뉴, Project 창 메뉴의 Commit File…이 바뀐 파일, 추가된 파일, 추적하지 않는 파일에 켜진다. 누르면 창을 열고 그 파일만 체크한다. VCS Operations의 Commit File…도 같다.
- Project 창 폴더 행의 Commit Directory…가 켜진다. 누르면 그 폴더 아래의 변경과 추적하지 않는 파일을 체크한다.
- Java 모드 왼쪽 도구 창 막대에서 Commit을 맨 위로 옮겼다. Git 저장소가 있으면 보인다. 전에는 Git이 저장소 수를 글자로 알려 주어 단추가 늘 숨어 있었다.

## 원본과 다른 점과 내가 정한 것

- Database 모드는 아직 Commit…(Ctrl+K)이 Code OSS의 커밋을 쓰고, Commit File…과 Commit Directory…가 꺼져 있다. DataGrip의 Commit 창은 다음에 맞춘다.
- 파일을 체크하지 않고 메시지만 있을 때의 문장("Select files to commit")은 원본에서 보지 못해 내가 정했다.
- 커밋한 뒤 "2 files committed: <메시지 첫 줄>"을, Amend Commit만 했을 때 "Commit amended: <메시지 첫 줄>"을 알린다. 원본의 알림은 아직 기록하지 않았다. 커밋한 뒤에는 메시지와 체크를 비운다.
- 종류별 개수에서 체크한 추적하지 않는 파일은 "1 unversioned"로 센다. 개수는 링크 색이지만 누를 수 없다.
- Amend를 풀 때 메시지를 고치지 않았으면 Amend 전의 메시지로 돌아간다. 고쳤으면 그대로 둔다.
- Commit File…은 그 파일만 남기고 다른 체크를 푼다. Commit Directory…도 그 폴더 아래만 체크한다.
- Changes가 비어 있어도 Changes 행을 보인다. Unversioned Files는 그런 파일이 있을 때만 보인다. Unversioned Files는 5000개까지 읽는다.
- 파일 행을 두 번 눌러 비교를 여는 것과, 도구 막대 Rollback…이 고른 파일을 쓰는 것은 내가 정했다.
- 작업 트리가 바뀌면 Git 확장이 알려 줄 때 창이 변경을 다시 읽는다.
- 마지막 커밋이 없는 저장소에서는 Amend가 꺼진다.

## 시험

- 확장이 Commit…의 메시지를 창에 넘기고, Refresh와 Directory Mappings를 알리는 것. 빈 보기만 두는 것.
- 브라우저 시험: 탭과 도구 막대, 처음 트리(Changes 2 files, Unversioned Files 2 files, 체크 없음), 두 가지 오류 문장과 체크하면 사라지는 것, Limit body line 알림, Amend의 메시지와 작성자와 단추 이름, 바뀐 파일과 추적하지 않는 파일만 커밋되고 지운 파일은 남는 것, Commit Directory…·Commit File…·Commit…의 체크, Commit and Push…가 Push 창을 여는 것, 파일 없는 Amend Commit이 부모를 바꾸지 않는 것.
- 메뉴 시험: Commit File…과 Commit Directory…가 켜지는 조건과 넘기는 파일, VCS Operations의 Commit File…, 왼쪽 막대의 순서와 Git 저장소 수가 글자일 때의 Commit 단추.
- 지난 버전의 Commit 창 시험(Stage, Unstage, 웹뷰 메시지 제한)은 새 창의 시험으로 바꾸었다.
- 관련 시험 19개 파일(18개에 git-tool-windows.test.js를 더함) 576개가 통과했다.

## 설치본 결과

설치본 확인 전.
