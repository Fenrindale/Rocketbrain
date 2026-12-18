# Desktop 0.363.0 Git 프로젝트의 Git 주 메뉴

## 원본 기록

Git 저장소인 내 시험 프로젝트를 연 IntelliJ IDEA 2026.3과 DataGrip 2026.3에서 주 메뉴의 Git을 열고 하위 메뉴에 마우스를 올려 읽었다. 버전 관리가 없는 프로젝트의 VCS 메뉴는 2026-12-10에 기록했고, Git 저장소가 있으면 그 자리에 이 메뉴가 나온다.

- IDEA는 일곱 무리다. Commit…, Push…, Update Project..., Pull…, Fetch / Merge…, Rebase… / Branches…, New Branch…, New Tag…, Reset HEAD… / New Worktree…, Worktrees… / Show Git Log, Patch, Uncommitted Changes, Current File / GitLab, GitHub, Manage Remotes…, Clone… / VCS Operations Popup….
- DataGrip은 GitLab과 GitHub가 없고 나머지는 같다. 원격 저장소가 없는 프로젝트라 Fetch가 꺼져 있었다.
- Patch에는 Create Patch from Local Changes…, Apply Patch…, Apply Patch from Clipboard…가 있다.
- Uncommitted Changes에는 Shelve Changes…, Show Shelf, Stash Changes…, Unstash Changes…, Rollback…이 있다. DataGrip은 끝에 Show Local Changes as UML이 더 있다.
- Current File에는 Commit File…, Add, Add to .gitignore, 구분선, Show Diff, Compare with Revision…, Compare with Branch or Tag…, Show History, Show History for Selection…이 있다. DataGrip에서는 콘솔을 연 채로 보아서 Add to .gitignore가 없고 모든 행이 꺼져 있었다.
- GitLab과 GitHub에는 Share Project on …, Clone Repository…, 구분선, Manage Accounts…가 있다.
- New Worktree…는 New Worktree 대화 상자를 연다. 취소로 닫았다. Worktrees…는 Git 도구 창의 Worktrees 탭을 연다.
- 다른 행은 눌러 보지 않았다. Add to .gitignore의 하위 행은 열리지 않아 읽지 못했다.

## 바뀐 것

Git 저장소가 열린 프로젝트의 Git 메뉴가 두 모드에서 원본의 행과 순서, 구분선, 단축키 표시를 따른다. 이전에는 Commit…, Show Git Log, New Tag…, Clone…, Resolve Conflicts…, Enable Version Control Integration…만 있었다.

- Commit…은 IDEA 모드에서 Commit 창을, DataGrip 모드에서 Ctrl+K와 같은 커밋을 연다.
- Push…, Update Project..., Fetch, Branches…, New Branch…, New Tag…, New Worktree…, Show Git Log, Manage Remotes…는 Git 창과 브랜치 팝업이 이미 하던 동작을 그대로 부른다.
- Clone…, VCS Operations Popup…, GitHub의 Share Project on GitHub는 VCS 메뉴의 같은 행과 같은 동작이다.
- 동작이 아직 없는 행은 자리를 지키고 꺼져 있다. Pull…, Merge…, Rebase…, Reset HEAD…, Worktrees…, Patch와 Uncommitted Changes와 Current File의 모든 행, GitLab의 행, GitHub의 Clone Repository…와 Manage Accounts…다.

0.362.0 설치본에서 찾은 차이도 고쳤다. 두 모드의 탭 메뉴에서 Split Down이 꺼져 있었다. Code OSS의 탭 메뉴는 분할 방향 설정을 따르는 명령 하나로 Split Right와 Split Down을 만들고, 설정과 다른 쪽 행을 숨긴다. 기록한 행은 그 숨김 조건 때문에 꺼졌다. 이제 Split Right는 오른쪽으로, Split Down은 아래로 설정과 상관없이 나눈다.

## 원본과 다른 점과 내가 정한 것

- Resolve Conflicts…와 Enable Version Control Integration…는 원본 Git 메뉴에 없어서 이 메뉴에서 뺐다. Resolve Conflicts…는 Commit 창 머리와 충돌 알림에 그대로 있다.
- Add to .gitignore는 하위 행을 읽지 못해서 꺼진 행으로 두었다. 원본은 하위 메뉴다.
- DataGrip의 Current File은 콘솔을 연 채로 본 것이다. 프로젝트 파일을 연 채로는 보지 않았다.
- Fetch는 원격 저장소가 없어도 켜져 있다. 원본은 원격 저장소가 없으면 끈다.

## 시험

- `test/desktop-workbench.test.js`: 두 모드의 Git 메뉴 행, 구분선, 하위 메뉴, 꺼진 행, 켜진 행이 부르는 명령, 저장소가 없을 때 Git 메뉴가 숨는 것. 탭 메뉴의 Split Right와 Split Down이 Code OSS처럼 방향 설정에 따라 숨는 행이 있어도 켜져 있고 제 방향 명령을 부르는 것.

## 설치본 결과

설치한 0.363.0(커밋 0844fb69)을 Git 저장소인 시험 프로젝트로 열어 확인했다.

- Database 모드의 주 메뉴에 Git이 Run과 Window 사이에 나왔다. 행, 무리, 단축키가 DataGrip 기록과 같았다. Pull…, Merge…, Rebase…, Reset HEAD…, Worktrees…와 Patch, Uncommitted Changes, Current File의 하위 행은 꺼져 있었다. Uncommitted Changes 끝에는 Show Local Changes as UML이 있었다.
- 누른 행: Branches…는 Branches 팝업을, New Branch…는 Create New Branch를, New Tag…는 현재 커밋에 태그를 붙이는 대화상자를, Manage Remotes…는 Git Remotes를, VCS Operations Popup…은 VCS Operations 팝업을 열었다. 모두 Escape로 닫았다. Fetch는 원격이 없는 저장소에서 Fetch finished를 알렸다. Show Git Log는 Git 창의 Log 탭을 열었다.
- Java 모드의 Git 메뉴에는 Manage Remotes… 위에 GitLab과 GitHub 하위 메뉴가 있었다. GitHub의 Share Project on GitHub만 켜져 있었다. Commit…은 Commit 창을 열었고 New Worktree…는 New Worktree 대화상자를 열었다(Escape로 닫음).
- 탭 메뉴의 Split Down이 두 모드에서 켜져 있었다. 누르니 그 탭을 아래 새 분할에 열었다.
- 원본과 다른 점: Git 프로젝트에서 VCS Operations 팝업은 원본에서 Git 무리의 번호 붙은 행(Commit…, Commit File…, Rollback…, Branches…, Push…, Stash Changes… 들)을 보인다. Rocketbrain은 아직 버전 관리가 없는 프로젝트의 행을 보인다. 다음 단위에서 고친다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다. Git 메뉴는 Git 저장소가 열린 프로젝트에만 나오므로 이 집계(Git이 없는 시험 프로젝트)에는 들지 않는다.
