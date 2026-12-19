# Desktop 0.389.0: 체리픽이 멈춘 동안

체리픽이 충돌로 멈추면 제목 줄, Git 메뉴, Branches 팝업, Commit 창, Conflicts 창이 원본처럼 그 상태를 보인다. 지금까지는 "Cherry-pick stopped" 알림만 나오고, 제목 줄과 메뉴는 아무 일 없는 것처럼 보였으며 Commit 창은 멈춘 체리픽의 파일을 일부만 커밋하려다 Git에 거절당했다.

## 원본에서 본 것

IntelliJ IDEA 2026.3의 격리 프로젝트 ps-observe에서 명령줄로 다른 브랜치의 커밋 하나를 체리픽해 같은 파일을 두 쪽이 모두 만든 충돌로 멈추게 했다. 원본의 줄은 누르지 않고 읽기만 했고, 끝난 뒤 명령줄로 체리픽을 그만두어 HEAD, 작업 트리 상태, 파일 해시가 처음과 같은 것을 확인했다.

- 제목 줄의 위젯은 경고 표시와 "Cherry-picking in main"을 보였고, 원격보다 앞선 커밋의 초록 화살표는 그대로였다. 그 뒤에 초록 >>(풍선 도움말 "Resolve Conflicts…")와 빨간 ×(풍선 도움말 "Abort Cherry-Pick")가 섰다.
- 편집기 위에는 합칠 때와 같은 "File has unresolved merge conflicts" 띠와 "Resolve conflicts…" 링크가 있었다.
- 주 메뉴 Git: Merge…와 Rebase…가 꺼지고(Rebase…는 하위 메뉴가 아닌 보통 줄), Resolve Conflicts…가 섰다. 맨 끝 VCS Operations Popup… 다음 묶음에 "Abort Cherry-Pick"이 있었다.
- 위젯을 누른 Branches 팝업: Update Project…, Commit…, Push… 다음 묶음의 첫 줄이 "Abort Cherry-Pick"이고 New Branch…, New Worktree…, Checkout Tag or Revision…이 뒤따랐다.
- Commit 창: Changes 아래 Merge Conflicts 묶음과 Resolve 링크, 메시지 칸에는 체리픽한 커밋의 제목과 그 아래 "# Conflicts:"와 파일 줄.
- Conflicts 창(주 메뉴 동작 Git.ResolveConflicts로 열고 Close로 닫음): 맨 위에 "Conflicts during cherry-picking commit <커밋 앞 8자리> made by <작성자>"(끝에 쌍점 없음), 그 아래 줄에 커밋 제목. 열 이름은 "Yours (main)"과 "Theirs (cherry-pick)".
- 명령줄로 체리픽을 그만둔 뒤 제목 줄의 두 단추는 몇 초 뒤에 사라졌다.

## 바뀐 것

- Git 확장이 저장소에 CHERRY_PICK_HEAD가 있는지 보고 rocketbrain.git.cherryPicking을 알린다.
- 제목 줄의 위젯은 체리픽이 멈춘 동안 경고 표시와 "Cherry-picking in <브랜치>"를 보이고, 화살표는 남긴다. 그 뒤에 Resolve Conflicts…(>)와 Abort Cherry-Pick(×) 단추가 선다.
- 주 메뉴 Git에서 Merge…와 Rebase…가 꺼지고, VCS Operations Popup… 다음 묶음에 Abort Cherry-Pick이 선다. 편집기, 탭, Project 창의 Git 하위 메뉴에서도 Merge…와 Rebase…가 꺼진다.
- Branches 팝업은 New Branch… 묶음 맨 앞에 Abort Cherry-Pick을 보인다.
- Commit 창은 Git이 남긴 체리픽 메시지로 빈 칸을 채우고, 커밋할 때 합칠 때처럼 체크한 파일을 Git이 이미 인덱스에 둔 것과 함께 모두 커밋한다. 풀리지 않은 파일이 있으면 아무것도 더하지 않고 "Committing is not possible because you have unmerged files."로 거절한다.
- Conflicts 창의 맨 위 줄과 열 이름은 원본과 같은 짜임이다. Yours는 지금 브랜치(Git의 --ours), Theirs는 체리픽한 커밋(Git의 --theirs)이다.
- Abort Cherry-Pick은 먼저 묻고("Abort the cherry-pick? The changes it brought are lost.", Abort, Cancel), Abort를 누르면 git cherry-pick --abort를 한다.
- 0.388.0 설치본에서 찾은 것: Git 프로젝트에서 Commit 창을 연 채 끝낸 뒤 Git이 없는 프로젝트를 열면 "The changes could not be read" 오류 알림이 떴다. 이제 Git 저장소가 없으면 Commit 창은 아무것도 읽지 않고 알리지도 않는다.

## 원본과 다른 점과 내가 정한 것

- 원본의 Abort Cherry-Pick과 Resolve Conflicts… 단추는 누르지 않았다. 묻는 창과 그 글은 Abort Merge와 Abort Rebase처럼 내가 정했다.
- 편집기, 탭, Project 창의 Git 하위 메뉴는 원본에서 체리픽 중에 열어 보지 않았다. Merge…와 Rebase…는 주 메뉴와 같은 조건을 쓰므로 거기서도 꺼지고, Abort Cherry-Pick은 본 곳인 주 메뉴에만 둔다.
- 충돌을 모두 푼 뒤(커밋 전) 원본의 초록 단추가 무엇이 되는지는 보지 않았다. 합칠 때처럼 Resolve Conflicts…로 둔다.
- 되돌리기(revert)가 멈춘 상태는 원본에서 보지 않아 이번에 다루지 않는다.

## 시험

- test/desktop-git-commit-no-repo.test.js: Git이 없는 프로젝트에서 Commit 창이 알림을 띄우지 않는 것.
- test/desktop-git-cherry-pick-state.test.js: 제목 줄의 글, 화살표, 두 단추와 그 명령. 주 메뉴와 편집기 탭 Git 하위 메뉴의 줄. 실제 저장소에서 멈춘 체리픽의 상태, 열 이름과 멈춘 커밋, Commit 창 메시지, 풀리지 않은 파일이 있을 때 커밋 거절과 푼 뒤의 커밋, Abort Cherry-Pick. 브라우저에서 Conflicts 창의 맨 위 줄과 열 이름, Branches 팝업의 줄과 그 Abort Cherry-Pick.

## 설치본 결과

Windows 설치본 0.389.0(커밋 fb1ac11f)을 프로필 s160으로 띄워 멈춘 체리픽이 있는 시험용 저장소와 Git이 없는 프로젝트에서 확인했다.

- 시험용 저장소 _local/qa-0389/pick(Solo 이름)에서 side의 커밋 "Side two"를 main에 체리픽해 src/demo/Dates.java 충돌로 멈추게 하고 설치본을 띄웠다.
- 제목 줄은 경고 아이콘과 "Cherry-picking in main", 초록 단추(도움말 Resolve Conflicts…), 빨간 단추(도움말 Abort Cherry-Pick)를 보였다. Commit 창은 Merge Conflicts 밑에 Dates.java와 Resolve 링크를, 메시지 칸에 "Side two"와 충돌 줄을 보였다.
- 메인 메뉴의 Git은 Merge…와 Rebase…를 끄고 Resolve Conflicts…를 켜 두었으며 맨 끝 구분선 뒤에 Abort Cherry-Pick이 있었다. 제목 줄의 Branches 팝업은 New Branch 묶음 맨 앞에 Abort Cherry-Pick을 보였다.
- 초록 단추로 연 Conflicts 창은 "Conflicts during cherry-picking commit d95348fe made by Solo"와 "Side two", 열 이름 Yours (main)과 Theirs (cherry-pick)을 보였다. Theirs의 Accept로 파일을 풀었다.
- 원본과 다른 점(0.390.0에서 고침): 그 뒤 연 Commit 창은 Refresh를 누르기 전까지 Dates.java를 Merge Conflicts 밑에 두었다. Refresh 뒤 Changes를 골라 Commit하자 "1 file committed: Side two" 알림과 함께 체리픽이 끝났고 제목 줄이 "Git Branch: main"으로 돌아왔다.
- 다시 멈추게 한 체리픽에서 빨간 단추를 누르자 "Abort Cherry-Pick" 확인 창이 떴고, Abort를 누르자 HEAD가 "Main three", 파일이 원래 내용으로 돌아왔고 CHERRY_PICK_HEAD가 없어졌다.
- Commit 창을 열어 둔 채 끝낸 뒤 Git이 없는 프로젝트 _local/qa-0388/ps로 띄우자 오류 알림이 뜨지 않았다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다.
