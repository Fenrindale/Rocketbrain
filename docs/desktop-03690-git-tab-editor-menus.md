# Desktop 0.369.0 탭 메뉴와 편집기 메뉴의 Git

## 원본 기록

Git 저장소인 내 시험 프로젝트에서 탭과 편집기를 오른쪽 클릭해 메뉴를 읽기만 했다. 아무 행도 누르지 않았다.

- IntelliJ IDEA 2026.3의 탭 메뉴는 Local History ▸ 바로 아래에 Git ▸가 있고, 그 아래 구분선 뒤에 Rename File…이 온다. DataGrip 2026.3도 같다.
- 탭 메뉴의 Git ▸는 Git이 추적하는 파일(IntelliJ IDEA의 App.java, DataGrip의 notes.sql)에서 다음 순서다. Commit File…(꺼짐), Add Ctrl+Alt+A(꺼짐) | Annotate with Git Blame, Show Diff Ctrl+D, Compare with Revision…, Compare with Branch or Tag…, Show History, Show Current Revision, Rollback… Ctrl+Alt+Z | Push… Ctrl+Shift+K, Pull…, Fetch | Merge…, Rebase… | Branches… Ctrl+Shift+`, New Branch… Ctrl+Alt+N, New Tag…, Reset HEAD… | Stash Changes…, Unstash Changes… | GitHub ▸, Manage Remotes…, Clone…. DataGrip에는 GitHub ▸가 없다. 원격이 없는 DataGrip 프로젝트에서는 Fetch가, 스태시가 없을 때는 Unstash Changes…가 꺼져 있었다.
- IntelliJ IDEA에서 추적하지 않는 Flow3.java의 탭 메뉴는 Annotate with Git Blame 대신 Add to .gitignore ▸가 있고, Show Diff, Compare with Revision…, Show History, Show Current Revision이 꺼져 있다.
- 다른 파일을 편집하는 중에 Flow3.java 탭을 오른쪽 클릭해도 활성 편집기는 그대로였다. 탭 메뉴는 오른쪽 클릭한 탭의 파일을 다룬다.
- 편집기 메뉴는 두 원본 모두 Local History ▸ 바로 아래에 Git ▸가 있고, 그 아래 구분선 뒤에 Compare with Clipboard가 온다. 편집기 메뉴의 Git ▸는 탭 메뉴의 행에 Show History 다음의 Show History for Selection…이 더해진 것이다.

## 바뀐 것

- Git 프로젝트에서 두 모드의 탭 메뉴와 편집기 메뉴에 Git ▸가 Local History ▸ 아래에 생긴다. 행과 구분선은 위 기록을 따른다.
- 메뉴를 연 탭이나 편집기의 파일을 Git이 추적하면 Annotate with Git Blame이 보이고 Show Diff와 Show History가 켜진다. 이 두 행은 Git ▸ Current File의 같은 행처럼 동작하되, 활성 편집기가 아니라 메뉴를 연 탭의 파일을 다룬다. 추적하지 않는 파일이면 IntelliJ 모드에서 Add to .gitignore 행이 보인다.
- 탭 메뉴의 Annotate with Git Blame은 그 탭을 앞으로 가져온 뒤 주석을 켠다.
- Push…, Pull…, Fetch, Merge…, Rebase…, Branches…, New Branch…, New Tag…, Reset HEAD…, Stash Changes…, Manage Remotes…, Clone…은 Git 메뉴의 같은 행과 같은 창을 연다. Fetch는 Git 메뉴처럼 원격이 없으면 꺼진다.
- 확장이 열린 탭 가운데 Git이 추적하는 파일의 탭을 메뉴에 알린다. 탭이 열리거나 닫힐 때와 저장소가 바뀔 때 다시 알린다.

## 원본과 다른 점과 내가 정한 것

- Commit File…, Add, Compare with Revision…, Compare with Branch or Tag…, Show Current Revision, Rollback…, Unstash Changes…, Show History for Selection…은 아직 꺼진 행이다. 추적하지 않는 파일에서 원본은 Commit File…, Add, Compare with Branch or Tag…, Rollback…을 켜지만 여기서는 꺼진 채다.
- 탭 메뉴의 GitHub ▸와 Add to .gitignore ▸는 하위 행을 기록하지 않아 꺼진 행으로 둔다.
- DataGrip에서 추적하지 않는 파일의 탭은 보지 않았다. DataGrip의 Git ▸ Current File처럼 Add to .gitignore 행을 두지 않았다.
- 원본에서 탭 메뉴의 Show History, Show Diff, Annotate with Git Blame을 다른 탭에서 눌렀을 때의 동작은 보지 않았다. Annotate with Git Blame이 그 탭을 앞으로 가져오는 것은 내가 정했다.
- 추적하는 파일인지는 저장소 안에 있고 추적하지 않는 파일 목록에 없는 것으로 본다. Git이 무시하는 파일도 추적하는 파일로 본다.

## 시험

- `test/desktop-git-widget.test.js`: 열린 탭 가운데 추적하는 파일의 탭만 알리고, 바뀔 때만 다시 알리며, 탭이 바뀌면 다시 읽는 것.
- `test/desktop-workbench.test.js`: 두 모드의 탭 메뉴와 편집기 메뉴에서 Git ▸의 위치와 행, 추적 여부와 원격에 따른 켜짐, 탭의 파일이 Git 명령에 넘어가는 것. 시험용 조건식에 `in`과 `not in`을 더했다.

## 설치본 결과

설치본 확인 전.
