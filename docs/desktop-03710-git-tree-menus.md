# Desktop 0.371.0 Project 창과 Files 창 메뉴의 Git

## 원본 기록

IntelliJ IDEA 2026.3의 Project 창과 DataGrip 2026.3의 Files 창에서 Git 저장소인 프로젝트의 행을 오른쪽 클릭하고 Git ▸를 펼쳐 보았다. 아무 행도 누르지 않고 Escape로 닫았다.

- 두 원본 모두 Local History ▸ 바로 아래에 Git ▸가 있고, 그 아래에 Repair IDE on File과 Reload from Disk가 온다.
- Git이 추적하는 파일(IntelliJ IDEA의 App, DataGrip의 notes.sql): Commit File…(꺼짐), Add(꺼짐), 구분선, Annotate with Git Blame, Show Diff, Compare with Revision…, Compare with Branch or Tag…, Show History, Show Current Revision, Rollback…, 구분선, Push…, Pull…, Fetch, 구분선, Merge…, Rebase…, 구분선, Branches…, New Branch…, New Tag…, Reset HEAD…, 구분선, Stash Changes…, Unstash Changes…, 구분선, GitHub ▸(IntelliJ IDEA만), Manage Remotes…, Clone…. 탭 메뉴의 Git ▸와 같다.
- 추적하지 않는 파일(Flow3, cte.sql): Commit File…, Add, Add to .gitignore ▸가 켜지고 Annotate는 없다. Show Diff, Compare with Revision…, Show History, Show Current Revision은 꺼지고 Compare with Branch or Tag…는 켜져 있다.
- 폴더(IntelliJ IDEA의 패키지 demo, DataGrip의 reports): 첫 행이 Commit Directory…이고, 폴더 안이 모두 추적되어 있어도 Add와 Add to .gitignore ▸가 켜져 있다. Show Diff와 Show Current Revision은 꺼지고, Compare with Revision…, Compare with Branch or Tag…, Show History는 켜져 있다.
- DataGrip에도 추적하지 않는 파일에 Add to .gitignore ▸가 있다.
- 탭 메뉴와 편집기 메뉴의 기록을 다시 보니, Annotate with Git Blame은 첫 구분선 아래, Show Diff 바로 위에 있다.

## 바뀐 것

- Git 저장소가 열린 프로젝트에서 IntelliJ IDEA 모드의 Project 창과 Database 모드의 Files 창 오른쪽 클릭 메뉴에 Local History 아래로 Git ▸가 생긴다.
- 파일 행의 Git ▸는 탭 메뉴와 같은 행을 그 행의 파일에 대해 보인다. 추적하는 파일이면 Annotate with Git Blame, Show Diff, Compare with Revision…, Compare with Branch or Tag…, Show History가 켜지고, 추적하지 않는 파일이면 Annotate 대신 Add to .gitignore가 보인다. Annotate with Git Blame은 그 파일을 열고 주석을 보인다.
- 폴더 행의 Git ▸는 Commit Directory…로 시작하고 Add to .gitignore가 늘 보인다. 파일 하나를 다루는 행은 꺼져 있다.
- Git 저장소가 없는 프로젝트에서는 전처럼 IntelliJ IDEA 모드에 Git 행이 없고, Database 모드 폴더 메뉴에는 꺼진 Git 행이 있다.
- 탭 메뉴와 편집기 메뉴에서 Annotate with Git Blame을 첫 구분선 아래로 옮겼고, Database 모드에도 Add to .gitignore를 보인다.

## 원본과 다른 점과 내가 정한 것

- 트리 행이 추적되는지는 그 행이 저장소 안에 있고 Git이 추적하지 않는 파일 목록에 없는지로 정한다. .gitignore로 빠진 파일도 추적하는 파일로 본다.
- 트리는 메뉴를 만들기 전에 오른쪽 클릭한 행으로 초점을 옮긴다. 그 초점의 파일을 Git 행이 다룬다.
- 폴더의 Compare with Revision…, Compare with Branch or Tag…, Show History는 원본에서 켜져 있지만, 무엇을 보이는지 보지 않아 꺼 두었다. Add, Add to .gitignore, Commit File…, Commit Directory…, Show Current Revision, Rollback…도 아직 꺼져 있다.
- 추적하지 않는 파일의 Compare with Branch or Tag…와 Rollback…은 원본에서 켜져 있지만 여기서는 꺼져 있다.
- Project 창의 Annotate with Git Blame이 파일을 연다는 것은 원본에서 누르지 않고 정했다.

## 시험

- `test/desktop-workbench.test.js`: 두 모드의 트리 메뉴에서 추적하는 파일, 추적하지 않는 파일, 저장소 밖 파일, 폴더의 Git ▸ 행과 그 순서. 트리의 초점이 옮겨진 행의 파일이 Show History에 넘어가는 것. 저장소가 없을 때의 Git 행. 탭 메뉴와 편집기 메뉴에서 Annotate의 새 자리와 Database 모드의 Add to .gitignore.
- `test/desktop-git-widget.test.js`: 저장소 뿌리와 추적하지 않는 파일 목록을 바뀔 때만 보내는 것.
- 관련 시험 18개 파일 568개가 통과했다.

## 설치본 결과

설치한 0.371.0(커밋 39b13281)을 시험 저장소 qa-0364/work로 열어 확인했다.

- Java 모드 Project 창에서 Git이 추적하는 first.sql을 오른쪽 클릭하자 Local History 바로 아래에 Git ▸가 있고 그 아래에 Repair IDE on File, Reload from Disk가 왔다. Git ▸에는 Commit File…(꺼짐), Add(꺼짐), 구분선, Annotate with Git Blame, Show Diff, Compare with Revision…, Compare with Branch or Tag…, Show History가 켜져 있고 Show Current Revision과 Rollback…은 꺼져 있었다.
- 그 Git ▸의 Show History를 누르자 Git 도구 창에 "History: first.sql" 탭이 열려 그 파일의 커밋을 보였다.
- 추적하지 않는 loose3.sql의 Git ▸에는 Add to .gitignore가 있고 Annotate는 없었다. 폴더 work의 Git ▸는 Commit Directory…로 시작했다.
- Database 모드 Files 창에서 first.sql과 loose3.sql의 Git ▸도 같은 행이었고 GitHub는 없었다. 열려 있지 않은 side.sql의 Git ▸ Annotate with Git Blame을 누르자 side.sql이 새 탭으로 열리고 줄 옆에 "Today Solo"가 나왔다.
- 탭 메뉴의 Git ▸에서 Annotate with Git Blame은 첫 구분선 아래, Show Diff 바로 위에 있었다.
- 다른 점: 이 버전의 Add와 Add to .gitignore는 아직 꺼져 있다(0.372.0에서 켠다). Files 창 맨 위의 프로젝트 폴더 행은 Attach Directory to Project…만 있는 다른 메뉴라 폴더의 Git ▸는 Java 모드에서만 보았다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다.
