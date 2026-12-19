# Desktop 0.385.0: 리베이스가 멈춘 동안

리베이스가 충돌에서 멈춘 동안의 제목 줄, Git 메뉴, 브랜치 팝업, Commit 창을 원본처럼 맞췄다.

## 원본에서 본 것

IntelliJ IDEA 2026.3의 격리 프로젝트 ps-observe에서 명령줄로 main을 long 위에 다시 쌓아(rebase) 첫 커밋에서 충돌로 멈추게 했다. 원본은 디스크에서 다시 읽게 하고 화면을 읽기만 했다. 원본의 행과 버튼은 누르지 않았다. 관찰 뒤 리베이스를 그만두게 하고 HEAD, git status, 파일 체크섬이 관찰 전과 같음을 확인했다.

- 제목 줄의 브랜치 위젯은 경고 표시와 "Rebasing main"을 보였다. 그 뒤에 초록 >> 버튼과 빨간 × 버튼이 섰고, 풍선 도움말은 Continue Rebase와 Abort Rebase였다.
- 충돌난 파일 위에는 합치기 때와 같은 띠("File has unresolved merge conflicts", Resolve conflicts…)가 섰다.
- 주 메뉴 Git: Merge…가 꺼지고, Rebase… 자리에 하위 메뉴 Rebase(Abort Rebase, Continue Rebase, Skip Commit)가 서고, 그 아래 Resolve Conflicts…가 섰다. Abort Merge는 없었다.
- 편집기 오른쪽 클릭 ▸ Git: Rollback… 다음에 Resolve Conflicts…가 구분선과 함께 서고, Merge…가 꺼지고, Rebase…가 하위 메뉴 Rebase로 바뀌었다.
- 브랜치 팝업: Update Project…, Commit…, Push… 다음 묶음의 맨 앞에 Abort Rebase, Continue Rebase, Skip Commit이 서고 그 뒤에 New Branch…, New Worktree…, Checkout Tag or Revision…이 이어졌다.
- 같은 방법으로 합치기를 멈추게 하고 본 브랜치 팝업에는 같은 자리에 Abort Merge 한 줄이 섰다.
- Commit 창: Changes 아래 Merge Conflicts와 Resolve, 충돌난 파일이 서고, 메시지 칸에는 리베이스가 적용하던 커밋의 메시지와 "# Conflicts:" 줄이 들어 있었다.

## 바뀐 것

- Git 창의 확장이 리베이스 중인지와 리베이스하는 브랜치 이름을 상태 값으로 알린다. Git이 리베이스를 위해 남기는 head-name 파일에서 읽는다.
- 제목 줄: 리베이스 중에는 위젯이 "Rebasing <브랜치>"와 경고 표시를 보이고, 그 뒤에 Continue Rebase와 Abort Rebase 버튼이 선다. 리베이스 중에는 HEAD가 브랜치를 떠나 있어도 위젯을 끄지 않는다.
- 두 모드의 주 메뉴 Git과 Git 오른쪽 클릭 하위 메뉴 여덟 곳: 리베이스 중에는 Merge…가 꺼지고 Rebase… 대신 하위 메뉴 Rebase(Abort Rebase, Continue Rebase, Skip Commit)가 선다.
- 브랜치 팝업: 리베이스 중에는 Abort Rebase, Continue Rebase, Skip Commit이, 합치는 동안에는 Abort Merge가 New Branch… 앞에 선다.
- Commit 창: 리베이스가 멈춘 동안에도 Git이 남긴 메시지로 빈 메시지 칸을 채운다. 커밋은 합치기 때처럼 체크한 파일을 Git이 이미 넣어 둔 것과 함께 통째로 커밋하고, 합쳐지지 않은 파일이 있으면 거절한다.
- Continue Rebase는 git rebase --continue, Skip Commit은 git rebase --skip, Abort Rebase는 git rebase --abort를 부른다.

## 원본과 다른 점과 내가 정한 것

- 원본의 Continue Rebase, Skip Commit, Abort Rebase는 누르지 않았다. 다시 멈추면 "Rebase stopped" 알림(Resolve…, Continue, Abort), 끝나면 "Rebase successful" 알림을 띄우는 것과 Abort Rebase 앞에 묻는 창을 여는 것은 내가 정했다. 묻는 창의 글도 내가 썼다.
- 원본의 Commit 창에서 리베이스 중에 커밋하지 않았다. Git이 리베이스 중에는 파일 일부만 커밋하지 못하므로 합치기 때와 같이 통째로 커밋하게 했다.
- 브랜치 팝업의 합치기 행은 이번에 처음 보았다. 합치기 상태의 다른 화면은 docs/desktop-03830-git-merge-state.md에 있다.
- DataGrip과 Project 창, 폴더, Changes 창의 Git 메뉴는 리베이스 중에 보지 않았다. 같은 Git 메뉴 묶음이라 같은 행을 넣었다.
- 원본 위젯의 "main" 옆 초록 화살표(아직 올리지 않은 커밋)는 이번 단위에서 다루지 않았다.

## 시험

- test/desktop-git-rebase-state.test.js:
  - 리베이스 중 제목 줄의 "Rebasing main", 경고 표시, 두 버튼의 자리와 할 일. 브랜치를 떠난 HEAD에서도 위젯이 꺼지지 않는지.
  - 두 모드의 주 메뉴 Git과 편집기 탭 Git 하위 메뉴의 리베이스 중 행, Rebase 하위 메뉴의 세 행과 할 일.
  - 실제 저장소에서 멈춘 리베이스의 브랜치 이름, Commit 창 메시지, 합쳐지지 않은 파일이 있을 때의 커밋 거절, Skip Commit.
  - 브라우저에서 브랜치 팝업의 리베이스 행, 충돌이 남은 채 Continue Rebase, Commit 창의 Merge Conflicts와 메시지, 손으로 푼 뒤 커밋과 Continue Rebase, 묻는 창을 거친 Abort Rebase.
  - 합치는 동안 브랜치 팝업의 Abort Merge 행.
- test/desktop-workbench.test.js: 주 메뉴 Git의 행 목록에 Rebase 하위 메뉴가 들어 있는지.

## 설치본 결과

Windows 설치본 0.385.0(커밋 4d2c0ebd)을 프로필 s160으로 띄워 리베이스가 멈춘 시험 저장소 _local/qa-0382/conf에서 눌러 보았다.

- 시험 저장소 _local/qa-0382/conf에서 main에 "Main three"를 더하고 명령줄로 side2 위에 리베이스해, "Main two"를 적용하다 notes.txt와 src/demo/Dates.java의 충돌로 멈추게 한 뒤 이 저장소를 열었다(Database 모드).
- 제목 줄은 경고 표시와 "Rebasing main"을 보였고, 그 뒤에 초록 >(Continue Rebase)와 빨간 ×(Abort Rebase)가 섰다.
- Commit 창은 Merge Conflicts 묶음과 Resolve 링크를 보였고, 메시지 칸에는 "Main two"와 "# Conflicts:" 아래 두 파일이 들어 있었다.
- 주 메뉴 Git: Merge…가 꺼지고, Rebase ▸(Abort Rebase, Continue Rebase, Skip Commit)와 Resolve Conflicts…가 섰으며 Abort Merge는 없었다. 편집기 오른쪽 클릭 ▸ Git도 Resolve Conflicts…, 꺼진 Merge…, Rebase ▸였다.
- 위젯을 누른 Branches 팝업은 Commit…, Push… 다음 묶음에 Abort Rebase, Continue Rebase, Skip Commit, New Branch…를 보였다.
- 충돌을 둔 채 팝업의 Continue Rebase를 누르자 "Rebase stopped"와 "Conflicts in notes.txt, src/demo/Dates.java" 알림이 Resolve…, Continue, Abort 링크와 함께 나왔고 리베이스는 그대로 멈춰 있었다.
- 제목 줄의 ×는 묻는 창("Abort the rebase? The branch goes back to where it was before the rebase.", Abort, Cancel)을 열었고, Abort를 누르자 "Aborted the rebase" 알림과 함께 main이 "Main three"로 돌아갔다. 제목 줄과 편집기 위 띠는 몇 초 뒤에 "main"으로 돌아갔다.
- 다시 멈춘 리베이스에서 Git ▸ Rebase ▸ Skip Commit은 "Main two"를 건너뛰고 "Main three"를 적용해 "Rebase successful"을 알렸다.
- 다시 멈춘 리베이스에서 Resolve로 Conflicts 창을 열어 notes.txt는 Yours 열의 Accept, Dates.java는 Theirs 열의 Accept로 풀자 창이 닫혔다. Commit 창에서 커밋하자 "Main two"가 Solo로 만들어졌고, 제목 줄의 >를 누르자 "Main three"까지 적용되어 "Rebase successful"이 나오고 제목 줄이 "main"이 되었다.
- 리베이스 중 Yours 열의 Accept는 git의 --ours(리베이스의 바탕인 side2)를 받았다. 같은 날 원본(ps-observe에서 명령줄로 main을 long 위에 리베이스해 멈춘 뒤 Conflicts 창만 열고 닫음)은 열 이름을 "Yours (main)"과 "Theirs (long)"으로 보였고, 표 위에 "Rebasing branch main onto branch long, revision …. Current commit … made by …:"과 그 커밋 제목을 보였다. 원본의 Yours는 다시 적용하는 커밋 쪽이므로 우리 앱은 반대였다. 0.386.0에서 고친다.
- 상태 줄 왼쪽에 Code OSS의 Source Control 항목이 남아 있었다(리베이스 중 "372a5d3c! (Rebasing)", 끝난 뒤 "main*"과 동기화 단추). 원본에는 없다. 0.386.0에서 숨긴다.
- Commit 창과 Conflicts 창의 Dates.java는 아직 일반 파일 아이콘이었다. 0.386.0에서 고친다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다.
