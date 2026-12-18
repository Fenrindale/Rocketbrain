# Desktop 0.368.0 Git ▸ Current File의 Show History와 Show Diff

## 원본 기록

Git 저장소인 내 시험 프로젝트에서 Git이 추적하고 바뀌지 않은 파일을 편집기에 열고 읽었다. 아무것도 바꾸지 않았다.

- IntelliJ IDEA 2026.3(App.java)과 DataGrip 2026.3(notes.sql)의 Git ▸ Current File은 같은 여덟 행이다. Commit File…(꺼짐), Add Ctrl+Alt+A(꺼짐), Annotate with Git Blame, Show Diff Ctrl+D, Compare with Revision…, Compare with Branch or Tag…, Show History, Show History for Selection…. 추적하지 않는 파일에서 보이던 Add to .gitignore 행은 없고, 그 자리에 Annotate with Git Blame이 있다. 둘 사이에 구분선은 보이지 않는다.
- IntelliJ IDEA의 Show History는 Git 도구 창에 닫을 수 있는 "History: App.java" 탭을 더한다. 위에 "Branch: HEAD" 필터(× 표시)와 Refresh, Show Diff, Show All Affected Files, View Options가 있고, 목록은 작성자, 날짜, 메시지다. 오른쪽에 고른 리비전의 내용이 보인다.
- IntelliJ IDEA의 Show Diff는 편집기에 diff 아이콘이 붙은 "App.java" 탭을 연다. 바뀌지 않은 파일이라 "No differences"를 보이고 Previous Difference와 Next Difference가 꺼져 있다.
- VCS Operations 팝업(Alt+`)도 편집기의 파일을 따른다. 추적하는 파일이면 두 원본 모두 4 Show History, 5 Annotate with Git Blame, 6 Show Diff Ctrl+D가 켜지고, 그룹 셋째 줄은 Worktrees…와 Copy Branch Name이다. 추적하지 않는 파일(IntelliJ IDEA, 0.365.0 기록)에서는 5행이 "Annotate"이고 꺼져 있으며 Add to VCS가 더 보인다. DataGrip에서 콘솔을 앞에 두었을 때는 Add to VCS와 Copy Branch Name이 모두 없었다.

## 바뀐 것

- 두 모드의 Git ▸ Current File에서 Show History와 Show Diff가 Git이 추적하는 파일일 때 켜진다.
  - Show History는 Git 창에 그 파일의 "History: 이름" 탭을 열고, 필터는 "Branch: HEAD"로 시작한다.
  - Show Diff는 그 파일의 마지막 커밋과 지금 내용을 나란히 비교하는 편집기를 연다. 탭 이름은 파일 이름이다.
- 추적하는 파일에서는 Annotate with Git Blame 행이 보인다. 편집기 줄 번호 메뉴의 같은 이름 행과 같은 동작이다. IntelliJ 모드의 Add to .gitignore 행은 추적하지 않는 파일에서만 보인다.
- VCS Operations 팝업의 4, 5, 6행과 셋째 그룹이 위 원본 기록처럼 편집기의 파일을 따른다. 0.365.0은 Add to VCS와 Copy Branch Name을 Java 모드에서만 보였다.
- 확장이 편집기의 파일이 저장소 안에 있고 추적하지 않는 파일 목록에 없는지 메뉴에 알린다.

## 원본과 다른 점과 내가 정한 것

- Git이 무시하는 파일도 추적하는 파일로 본다. 원본에서는 무시하는 파일을 보지 않았다.
- 추적하는 파일의 Current File 메뉴에서 Add 다음, Show Diff 앞의 구분선이 남는다. 원본에서는 보이지 않았다.
- 편집기에 파일이 없을 때 VCS Operations 팝업에서 Add to VCS와 Copy Branch Name을 뺐다. DataGrip에서 콘솔을 앞에 두었을 때를 따랐고, IntelliJ IDEA에서 편집기를 모두 닫은 경우는 보지 않았다.
- Rollback…, Compare with Revision…, Compare with Branch or Tag…, Show History for Selection…, Unstash Changes…는 아직 꺼진 행이다.
- DataGrip에서는 행만 보았고 Show History와 Show Diff를 누르지 않았다. IntelliJ IDEA와 같은 Git 도구 창과 diff 편집기를 쓴다고 보았다.

## 시험

- `test/desktop-git-widget.test.js`: 편집기의 파일이 새 파일, 바뀐 파일, 저장소 밖 파일로 바뀔 때 추적 여부를 알리는 것.
- `test/desktop-workbench.test.js`: 두 모드의 Current File 행이 추적 여부에 따라 보이고 켜지며, Show Diff와 Show History가 Git 창의 동작을 부르는 것. VCS Operations 팝업의 행이 추적하는 파일, 추적하지 않는 파일, 프로젝트 밖 파일을 따르는 것.
- `test/desktop-git-window.test.js`: 실제 저장소에서 Show Diff가 HEAD의 파일과 지금 파일을 비교하고, Show History가 "Branch: HEAD"로 시작하는 History 탭을 여는 것.

## 설치본 결과

설치한 0.368.0(커밋 df7aca4c)을 시험 저장소 qa-0364/work로 열어 확인했다.

- Database 모드에서 Git이 추적하는 first.sql을 열자 Git ▸ Current File은 Commit File…(꺼짐), Add(꺼짐), Annotate with Git Blame, 구분선, Show Diff, Compare with Revision…(꺼짐), Compare with Branch or Tag…(꺼짐), Show History, Show History for Selection…(꺼짐)이었다.
- Show History를 누르자 Git 창에 "History: first.sql" 탭이 Branch: HEAD로 열리고 그 파일의 커밋 하나가 보였다.
- Show Diff를 누르자 "first.sql" 비교 편집기가 열렸다. 왼쪽은 HEAD, 오른쪽은 지금 파일이다.
- first.sql 편집기가 앞에 있을 때 VCS Operations 팝업의 4, 5, 6번은 Show History, Annotate with Git Blame, Show Diff로 켜졌고, 아래에 Copy Branch Name(꺼짐)이 있었다.
- 다른 점: Show Diff로 연 비교 편집기가 앞에 있을 때는 VCS Operations 팝업의 파일 행이 모두 꺼지고 Copy Branch Name이 빠졌다. 비교 편집기에는 파일 하나가 없어서다. 0.370.0에서 비교 편집기의 오른쪽 파일을 쓰도록 고쳤다.
- Java 모드에서 추적하지 않는 loose2.sql을 열자 Current File의 Commit File…, Add, Add to .gitignore와 Show Diff 아래 행이 모두 꺼졌다. VCS Operations 팝업에서는 Show History, Annotate, Show Diff가 꺼지고 Add to VCS(꺼짐)와 Copy Branch Name(꺼짐)이 보였다. 원본과 같다.
- Annotate with Git Blame은 이번에 누르지 않았다. 0.369.0 확인에서 탭 메뉴로 누른다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다.
