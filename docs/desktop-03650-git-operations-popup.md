# Desktop 0.365.0 Git 프로젝트의 VCS Operations 팝업

## 원본 기록

Git 저장소인 내 시험 프로젝트에서 주 메뉴 Git ▸ VCS Operations Popup…을 눌러 읽었다. 아무 행도 누르지 않고 Escape로 닫았다.

- IntelliJ IDEA 2026.3(Java 파일을 연 채): 창 가운데에 "VCS Operations" 제목의 작은 목록이 뜬다. 검색 칸은 없다. 첫 줄은 "Git" 무리 이름이다. 행 앞에 아이콘 자리와 밑줄 친 번호가 있고, 단축키는 오른쪽에 있다.
  - 1 Commit… Ctrl+K, 2 Commit File…, 3 Rollback… Ctrl+Alt+Z, 4 Show History(꺼짐), 5 Annotate(꺼짐), 6 Show Diff Ctrl+D(꺼짐)
  - 구분선, 7 Branches… Ctrl+Shift+`, 8 Push… Ctrl+Shift+K, 9 Stash Changes…, 0 Unstash Changes…(꺼짐)
  - 구분선, Worktrees…, Add to VCS Ctrl+Alt+A, Copy Branch Name
  - 구분선, Show Local History…
- DataGrip 2026.3(콘솔을 연 채): 같은 무리와 번호다. Commit File…과 Rollback…도 꺼져 있고, Worktrees… 옆에 New 표시가 있으며, Add to VCS와 Copy Branch Name이 없다.
- DataGrip에서 원격 저장소가 없는 Git 프로젝트의 Pull…을 열었다. 원격 콤보에는 기울어진 None이, 브랜치 콤보에는 빈 칸과 "Specify branch" 안내가 있다. Pull은 누르지 않았다.

## 바뀐 것

- Git 저장소가 열린 프로젝트에서 VCS Operations 팝업(Alt+` 과 Git 메뉴의 VCS Operations Popup…)이 원본의 Git 무리를 보인다. 이전에는 버전 관리가 없는 프로젝트의 행과 검색 칸을 그대로 보였다.
- 1부터 0까지 번호 키가 처음 열 행을 부른다. 위아래 화살표, Enter, Escape가 목록에서 동작한다.
- 켜진 행: Commit…(Git 메뉴의 Commit…과 같음), Branches…, Push…, Stash Changes…(0.364.0의 Stash 대화상자), Show Local History…(File ▸ Local History ▸ Show History…와 같음).
- 동작이 아직 없는 행은 자리를 지키고 꺼져 있다: Commit File…, Rollback…, Show History, Annotate, Show Diff, Unstash Changes…, Worktrees…, Add to VCS, Copy Branch Name.
- Pull…: 원격 저장소가 없으면 원격 칸에 None을 보이고, 따라가는 원격 브랜치가 없으면 브랜치 칸을 비우고 "Specify branch"를 안내한다.

## 원본과 다른 점과 내가 정한 것

- Add to VCS와 Copy Branch Name은 Java 모드에서만 보인다. 원본에서는 IDEA에서 파일을 연 채로만 보았고 DataGrip에서는 콘솔을 연 채로만 보았다.
- DataGrip의 Worktrees… 옆 New 표시는 넣지 않았다.
- 원본 목록에서 글자를 쳤을 때의 동작은 보지 않았다. Rocketbrain의 Git 목록은 글자를 받지 않는다.
- Copy Branch Name은 클립보드를 쓰는 행이라 원본에서도 누르지 않았다. 꺼진 행으로 둔다.
- 원격 저장소가 없을 때 원본의 Pull 버튼은 켜진 모양이었지만 누르지 않았다. Rocketbrain은 None이면 Pull을 끈다.
- 버전 관리가 없는 프로젝트의 팝업은 아직 원본과 대조하지 않았다. 이 단위에서 바꾸지 않았다.

## 시험

- `test/desktop-workbench.test.js`: 두 모드의 Git 무리 행, 번호, 단축키, 구분선, 꺼진 행. 번호 9가 Stash를 부르고 팝업을 닫는 것. 꺼진 행의 번호는 아무것도 하지 않는 것. Escape로 닫는 것. Show Local History…가 Local History를 부르는 것. Commit…이 제품별 커밋을 부르는 것.
- `test/desktop-git-window.test.js`: 원격이 없는 저장소의 Pull 대화상자가 None과 "Specify branch"를 보이고 Pull을 끄는 것. 0.364.0 대화상자 시험에서 대화상자가 닫힌 뒤 Git이 끝나기를 기다리게 했다.

## 설치본 결과

설치한 0.365.0(커밋 2c9c5fff)으로 확인했다.

- 원격이 있는 시험 저장소를 Database 모드로 열고 Alt+` 를 누르자 "VCS Operations" 팝업이 열렸다. 첫 줄은 Git 무리 이름이고, 1 Commit… Ctrl+K부터 0 Unstash Changes…까지 번호가 붙어 있었다. Commit File…, Rollback…, Show History, Annotate, Show Diff, Unstash Changes…, Worktrees…는 꺼져 있었고 검색 칸은 없었다. DataGrip에서 본 행과 같다.
- 그 팝업에서 9를 누르자 Stash 대화상자가 열렸다(Escape로 닫음).
- Java 모드의 같은 팝업에는 Worktrees… 다음에 Add to VCS Ctrl+Alt+A와 Copy Branch Name이 꺼진 채 더 있었다. 아래 화살표는 꺼진 행을 건너 Branches…, Push… 순으로 옮겨 갔다. Copy Branch Name은 클립보드를 쓰는 행이라 누르지 않았다.
- 원격이 없는 저장소에서 Git ▸ Pull…을 열자 "Pull to trunk"가 떴다. 원격 칸은 기울어진 None, 브랜치 칸은 비어 있고 "Specify branch" 안내가 보였다. Pull은 꺼져 있었다(내가 정한 것).
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다.
