# Desktop 0.384.0 합치는 동안의 Git 오른쪽 클릭 메뉴

## 원본 기록

2026-12-19에 IntelliJ IDEA 2026.3(ps-observe)에서 명령줄로 브랜치 long을 main에 합쳐 src/demo/Dates.java에 충돌을 만들고 오른쪽 클릭 메뉴의 Git 하위 메뉴를 읽었다. 메뉴 행에 마우스를 올려 읽기만 했고 아무 행도 누르지 않았다. 관찰 뒤 git merge --abort로 돌렸고 HEAD, 파일 내용, git status가 관찰 전과 같았다.

- 충돌난 Dates.java의 편집기 오른쪽 클릭 ▸ Git:
  - Commit File…, Add
  - Annotate with Git Blame, Show Diff, Compare with Revision…, Compare with Branch or Tag…, Show History, Show History for Selection…, Show Current Revision, Rollback…
  - Resolve Conflicts…
  - Push…, Pull…, Fetch
  - Abort Merge, Rebase…(꺼짐)
  - Branches…, New Branch…, New Tag…, Reset HEAD…
  - Stash Changes…, Unstash Changes…(stash가 없어 꺼짐)
  - GitHub ▸, Manage Remotes…, Clone…
- Project 창에서 충돌이 없는 Git 밖 파일의 오른쪽 클릭 ▸ Git도 같은 자리에 Resolve Conflicts…, Abort Merge, 꺼진 Rebase…를 보였다. Resolve Conflicts…는 고른 파일과 상관없이 켜져 있었다.
- 합치지 않을 때는 Rollback… 다음 구분선 뒤에 바로 Push…가 오고, Abort Merge 자리에 Merge…가 있다(docs/desktop-03690-git-tab-editor-menus.md).

## 바뀐 것

- 두 모드의 Git 오른쪽 클릭 하위 메뉴 여덟 곳(편집기 탭과 편집기, Project 창의 파일, Changes 창과 Commit 창의 파일 줄, 폴더)에서:
  - 합쳐지지 않은 파일이 있으면 Rollback… 다음에 Resolve Conflicts…가 앞뒤 구분선과 함께 선다. 주 메뉴의 행과 같이 Conflicts 창을 연다.
  - 합치는 동안 Merge… 자리에 Abort Merge가 서고 Rebase…가 꺼진다. Abort Merge는 주 메뉴의 행과 같이 먼저 묻고 합치기를 그만둔다.
  - 모든 파일이 풀렸지만 합치기를 아직 커밋하지 않았으면 Resolve Conflicts…는 사라지고 Abort Merge는 남는다.
- 0.383.0 설치본에서 찾은 것을 고쳤다.
  - 충돌난 파일의 편집기에 Code OSS가 칠하던 Current Change와 Incoming Change 색과 그 위의 받기 링크를 껐다. 원본처럼 Git이 넣은 표시 줄이 그대로 보인다.
  - 편집기 오른쪽 아래에 뜨던 Code OSS의 "Resolve in Merge Editor" 버튼을 없앴다. Code OSS가 편집기 위에 띄우는 버튼 메뉴에서 Rocketbrain의 것만 남긴다.
  - 합치는 동안 브랜치 위젯이 "Merging main"을 자르지 않도록 폭을 넓혔다.

## 원본과 다른 점과 내가 정한 것

- 원본에서 본 것은 편집기와 Project 창의 파일 메뉴다. 폴더 메뉴와 Changes 창, Commit 창의 파일 줄 메뉴, DataGrip은 보지 않았다. 같은 Git 메뉴 묶음이라 같은 행을 넣었다.
- 모든 파일이 풀린 뒤의 원본 메뉴는 보지 않았다. 주 메뉴와 같이 합쳐지지 않은 파일이 있을 때만 Resolve Conflicts…를 보인다.

## 시험

- test/desktop-git-merge-state.test.js: 두 모드의 편집기 탭 Git 하위 메뉴에서 합치지 않을 때, 충돌이 있는 합치기 중, 모두 풀린 합치기 중의 행 순서와 꺼짐 표시. Resolve Conflicts…와 Abort Merge가 Git 창의 conflicts와 abortMerge를 부르는지. 편집기 위에 떠 있는 버튼 메뉴에 Code OSS의 Resolve in Merge Editor가 남지 않는지.
- test/desktop-workbench.test.js: 기본 설정에 충돌 색칠과 받기 링크를 끄는 값이 들어 있는지.

## 설치본 결과

설치본 확인 전.
