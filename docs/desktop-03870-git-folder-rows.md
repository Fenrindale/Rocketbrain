# Desktop 0.387.0: 폴더의 Git 메뉴 줄

Project 창(IntelliJ 모드)과 Files 창(Database 모드)에서 폴더를 오른쪽 클릭했을 때 Git 하위 메뉴의 Add, Compare with Revision…, Compare with Branch or Tag…, Show History, Rollback…이 동작한다. 지금까지 이 줄들은 명령 없이 꺼져 있었다. 0.386.0 설치본에서 찾은 Commit 창의 메시지 칸도 바로잡는다.

## 원본에서 본 것

IntelliJ IDEA 2026.3의 격리 프로젝트 ps-observe에서 폴더 src/demo(추적하지 않는 파일만 있음), lib(lib/tools.jar가 바뀜), src/chain(추적하지 않는 폴더), resources를 오른쪽 클릭했다.

- Git 하위 메뉴는 네 폴더 모두 같았다. Commit Directory…, Add(Ctrl+Alt+A), Add to .gitignore ▸, 구분선, Show Diff(Ctrl+D, 꺼짐), Compare with Revision…, Compare with Branch or Tag…, Show History, Show Current Revision(꺼짐), Rollback…(Ctrl+Alt+Z), 그다음 Push…부터 Clone…까지 저장소 줄이다.
- Add는 바뀐 것이 없는 lib에서도 켜져 있었다. 누르지는 않았다.
- Add to .gitignore는 켜져 보였지만 마우스를 올려도 하위 메뉴가 열리지 않았다.
- Show History는 Git 도구 창에 새 Log 탭 "Log: on HEAD for demo"를 열었다. 탭의 Branch 거르기는 HEAD, Paths 거르기는 src\demo\였고 그 폴더를 바꾼 커밋만 나왔다.
- Compare with Revision…은 파일 때와 같은 "File Revisions" 팝업을 열었다. 줄은 그 폴더를 바꾼 커밋이었다. 한 줄을 고르자 Changes 도구 창이 탭 "Difference Between 53d6f97b and Local Versions in demo"로 열렸다. 도구 모음은 Refresh, Show Diff, Get(꺼짐), Group By, Expand All, Collapse All이었고, 파일은 모듈 줄과 폴더 줄 아래에 놓였다.
- Compare with Branch or Tag…는 "Select Branch to Compare" 팝업을 열었다. feature/login을 고르자 같은 창에 탭 "Difference Between feature/login and main (Local) Versions in de…"(글이 잘림)가 열렸다.
- Rollback…은 Rollback Changes 창을 열었다. 목록에는 저장소의 모든 변경(lib/tools.jar 하나)이 있었고, 그 폴더 아래의 변경만 체크되어 있었다. src/demo에서는 아무것도 체크되지 않아 Rollback 단추가 꺼져 있었고 변경 수 줄도 없었다. lib에서는 tools.jar가 체크되어 있었고 "1 modified"가 보였다. 두 번 다 Close로 닫았다.

## 바뀐 것

- 폴더의 Git 하위 메뉴(두 모드)에서 Add, Compare with Revision…, Compare with Branch or Tag…, Show History, Rollback…이 명령을 갖는다. Show Diff와 Show Current Revision은 원본처럼 꺼진 채다.
- Add는 그 폴더 아래에서 Git이 모르는 파일을 인덱스에 넣는다. Git이 무시하는 파일과 이미 추적하는 파일의 변경은 건드리지 않는다. 프로젝트 맨 위 폴더는 저장소 전체다.
- Show History는 Git 창에 HEAD와 그 폴더로 거른 새 Log 탭을 열고 "Log: on HEAD for <폴더 이름>"이라고 이름 붙인다.
- Compare with Revision…은 그 폴더를 바꾼 커밋의 File Revisions 팝업을 열고, Compare with Branch or Tag…는 Select Branch to Compare 팝업을 연다. 고르면 Changes 도구 창에 그 리비전과 작업 트리가 다른, 폴더 아래 파일의 탭이 열린다. 탭 이름은 "Difference Between <커밋 앞 8자리> and Local Versions in <폴더>", 브랜치나 태그면 "Difference Between <이름> and <현재 브랜치> (Local) Versions in <폴더>"다.
- 그 탭의 도구 모음은 Refresh, Show Diff, Get, Group By, Expand All, Collapse All이다. 줄을 두 번 누르거나 Ctrl+D를 누르면 리비전과 디스크의 파일을 비교한다. Get은 고른 파일을 그 리비전의 것으로 바꾼다.
- Rollback…은 저장소의 모든 변경을 보이고 그 폴더 아래 변경만 체크한다. Rollback Changes 창의 변경 수 줄은 이제 체크된 변경만 센다.
- 리베이스가 다시 멈추면 Commit 창의 메시지 칸에 다음 커밋의 메시지(Git이 그때 남긴 것)가 들어간다. 칸이 아직 앞서 멈춘 커밋의 메시지 그대로일 때만 바꾸고, 사용자가 고친 글은 그대로 둔다. 0.386.0 설치본에서는 두 번째로 멈춘 뒤에도 첫 커밋의 "Main one" 메시지가 남아 있었다. Continue Rebase는 Git이 남긴 메시지로 커밋하므로 커밋 내용은 맞았다.

## 원본과 다른 점과 내가 정한 것

- Add를 원본에서 누르지 않았다. 폴더 아래의 모르는 파일만 넣는 것은 IntelliJ의 Add가 파일 하나에서 한 일에 맞춰 내가 정했다. 넣을 파일이 없으면 아무 말 없이 끝난다.
- Get을 원본에서 누르지 않았다. 고른 줄이 있을 때만 켜지고, 기존 Changes 탭의 Get from Branch와 같은 동작을 쓴다.
- Log 탭 이름은 거르기를 바꾸기 전까지만 "Log: on HEAD for …"이고, 바꾸면 다른 Log 탭처럼 거르기에서 이름을 짓는다. 원본에서 거르기를 바꿔 보지 않았다.
- 비교할 것이 없으면 탭에 "No differences"를 보인다. 원본에서 이 상태를 보지 않았다.
- 현재 브랜치가 없을 때(HEAD가 떨어져 있을 때)는 탭 이름의 "<현재 브랜치> (Local)"을 "Local"로 쓴다.
- 비교 탭은 Git이 모르는 파일을 보이지 않는다. 원본의 src/demo 비교에서도 모르는 파일은 나오지 않았다.
- 리베이스가 다시 멈췄을 때의 원본 메시지 칸은 보지 않았다. 합치는 동안 "Git이 남긴 메시지가 빈 칸을 채우고 합치기가 끝나면 사라진다"는 기존 규칙을 멈춘 커밋마다 적용했다.

## 시험

- test/desktop-git-folder-rows.test.js: 두 모드의 폴더 Git 하위 메뉴 줄과 명령, 작업의 연결과 탭 이름. Add가 폴더 아래의 모르는 파일만 넣고 무시하는 파일과 바뀐 파일은 두는지, 저장소 밖 폴더를 거절하는지. 브라우저에서 폴더의 Log 탭 이름과 커밋, File Revisions 팝업의 폴더 커밋과 루트의 모든 커밋, Select Branch to Compare의 선택, Changes 도구 창의 탭 이름·도구 모음·파일·Show Diff, Rollback…의 체크와 변경 수, Add.
- test/desktop-git-rebase-state.test.js: 리베이스가 세 번 멈출 때 두 번째 멈춤에서 메시지 칸이 Main two의 메시지로 바뀌고, 고친 글은 세 번째 멈춤에서도 남는지.

## 설치본 결과

Windows 설치본 0.387.0(커밋 37caf228)을 프로필 s160으로 띄워 시험 저장소 _local/qa-0387/fold의 폴더에서 Git 하위 메뉴를 눌러 보았고, 시험 저장소 _local/qa-0387/twice에서 명령줄로 리베이스를 두 번 멈추게 해 Commit 창의 메시지 칸을 확인했다.

- 시험 저장소 _local/qa-0387/fold(lib 아래 수정 2개와 새 파일 1개, docs 아래 수정 1개, 태그 first와 브랜치 side)를 열었다.
- Project 창에서 lib를 오른쪽 클릭한 Git 하위 메뉴는 Add, Compare with Revision…, Compare with Branch or Tag…, Show History, Rollback…이 켜져 있었다. Add to .gitignore, Show Diff, Show Current Revision, Fetch, Unstash Changes…는 꺼져 있었다.
- Add를 누르자 lib/fresh.txt만 인덱스에 들어갔고 docs와 lib의 수정은 그대로였다.
- Show History는 Git 도구 창에 "Log: on HEAD for lib" 탭을 열고 lib를 건드린 두 커밋(Change a, Start)을 보였다.
- Compare with Revision…은 File Revisions 목록을 열었고, Start를 고르자 Changes 도구 창에 "Difference Between 38b1d732 and Local Version" 탭이 lib 아래 세 파일만 보였다.
- Compare with Branch or Tag…는 Select Branch to Compare 팝업(Local, Tags)을 열었고, 태그 first를 고르자 "Difference Between first and main (Local) Version" 탭이 lib 아래 세 파일만 보였다.
- Rollback…은 Rollback Changes 창을 열고 lib 아래 세 파일만 체크했다(docs/r.txt는 체크 안 됨, "2 modified, 1 added"). Rollback을 누르자 lib만 돌아가고 fresh.txt는 추적되지 않는 파일로 남았으며 docs/r.txt의 수정은 그대로였다.
- Database 모드의 Files 창에서도 lib의 Git 하위 메뉴가 같은 줄을 보였고(GitHub 줄만 없음), Add는 lib/fresh.txt만 넣었으며, docs의 Show History는 "Log: on HEAD for docs" 탭에 Start 하나를 보였다.
- 시험 저장소 _local/qa-0387/twice에서 명령줄로 main을 long 위에 리베이스해 "Main a"에서 멈추게 했다. Commit 창의 메시지 칸은 "Main a"와 "# Conflicts:" 줄을 보였다. a.txt를 명령줄로 풀고 제목 줄의 Continue를 누르자 "Main b"가 b.txt의 충돌로 다시 멈췄고, 메시지 칸은 "Main b"와 그 "# Conflicts:" 줄로 바뀌었다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다.
