# Desktop 0.373.0 Git의 Show Current Revision과 Rollback…

## 원본 기록

IntelliJ IDEA 2026.3의 시험 프로젝트에서 Git이 추적하고 내용이 바뀐 파일(lib/tools.jar)을 Project 창에서 오른쪽 클릭하고 Git ▸를 펼쳤다. Show Current Revision은 눌러 보았고, Rollback…은 창만 열고 Close로 닫았다. 저장소는 바뀌지 않았다.

- 바뀐 파일의 Git ▸에서는 Commit File…, Add, Show Diff, Compare with Revision…, Compare with Branch or Tag…, Show History, Show Current Revision, Rollback…(Ctrl+Alt+Z)이 모두 켜져 있다. 바뀌지 않은 파일, 추적하지 않는 파일, 추가만 된 파일에서는 Show Current Revision이 꺼져 있었다. Rollback…은 바뀌지 않은 파일에서 꺼져 있고 추가만 된 파일에서 켜져 있었다.
- Show Current Revision은 IDE 창 가운데에 작은 팝업(405x110)을 띄운다. 줄마다 파일 이름, 빈 줄, 그 파일을 마지막으로 바꾼 커밋의 전체 해시, 작성자, 날짜와 시각, 제목이 나온다. Escape로 닫힌다.
- Rollback…은 IDE 창 가운데에 "Rollback Changes" 창(396x571)을 연다.
  - 위의 도구 막대: Show Diff, Group By | Expand All, Collapse All.
  - 체크 상자가 달린 트리: Changes(파일 수) 아래에 모듈(파일 수와 이름), 폴더, 파일이 있고 모두 체크되어 있다. 파일 행이 골라져 있다.
  - 트리 아래에 링크 색으로 바뀐 종류별 개수("1 modified")가 있다.
  - "Delete local copies of added files" 체크 상자는 추가된 파일이 없어 꺼져 있다.
  - 단추는 Rollback(기본)과 Close다.
- 앞서 기록한 대로 Git ▸ Uncommitted Changes ▸ Rollback…은 추적하는 변경이 있을 때 켜지고(IntelliJ IDEA), 추적하지 않는 파일만 있을 때 꺼져 있었다(DataGrip).

## 바뀐 것

- 탭 메뉴와 편집기 메뉴의 Git ▸, Project 창과 Files 창 메뉴의 Git ▸에서 Show Current Revision이 바뀐 파일에 켜진다. 누르면 창 가운데에 그 파일의 마지막 커밋을 원본과 같은 줄 순서로 보여 준다. Escape나 바깥을 누르면 닫힌다.
- 같은 메뉴들의 Rollback…이 바뀐 파일과 추가만 된 파일에 켜지고, 그 파일의 변경만 담은 Rollback Changes 창을 연다.
- Git ▸ Uncommitted Changes ▸ Rollback…이 추적하는 변경이 있을 때 켜지고, 모든 변경을 담은 Rollback Changes 창을 연다.
- Rollback Changes 창은 원본의 배치대로 도구 막대, 체크 상자 트리, 종류별 개수, Delete local copies of added files, Rollback과 Close를 갖는다. 위의 행을 체크하거나 풀면 그 아래가 모두 따라가고, 아래가 모두 체크되면 위도 체크된다. Rollback은 체크된 파일 가운데 마지막 커밋에 있는 파일은 그 내용과 인덱스로 되돌리고, 추가만 된 파일은 인덱스에서 뺀다. 체크 상자를 켜면 그 파일을 디스크에서도 지운다.
- 편집기에서 Ctrl+Alt+Z는 그 파일에 변경이 있으면 그 파일의 Rollback…을 연다. Project 창 같은 옆 창에서는 모든 변경의 Rollback…을 연다. 전에는 Code OSS의 Discard Changes였다.
- VCS Operations 팝업의 Rollback…이 켜진다. 편집기 파일에 변경이 있으면 그 파일, 아니면 모든 변경을 연다.

## 원본과 다른 점과 내가 정한 것

- 시각은 2026-12-14 6:29 PM처럼 쓴다. 원본은 컴퓨터의 언어로 썼다. 날짜는 작성자 날짜를 쓴다.
- Group By 단추는 아직 꺼져 있다. 종류별 개수는 원본처럼 링크 색이지만 누를 수는 없다.
- 개수 이름은 modified, renamed, added, deleted로 정했다. 원본에서는 modified만 보았다.
- 파일 행을 두 번 누르면 비교가 열린다. 다른 Git 창의 변경 트리와 같게 했다.
- 되돌릴 변경이 없으면 "There are no changes to roll back"을 알린다.
- 원본은 추적하지 않는 파일과 폴더에서도 Rollback…이 켜져 있었다. 그때 무엇을 하는지는 아직 보지 않아 여기서는 꺼 두었다.
- VCS Operations 팝업의 Rollback…이 어떤 변경을 고르는지와, 옆 창의 Ctrl+Alt+Z가 모든 변경을 여는 것은 내가 정했다. 결과 표에서는 Ctrl+Alt+Z가 원래대로 Revert Selected로 남도록 옆 창에서만 받는다.
- 마지막 커밋이 없는 저장소에서는 변경 목록을 읽지 못한다.

## 시험

- 메뉴 시험: 탭 메뉴, Project 창과 Files 창 메뉴에서 바뀐 파일은 Show Current Revision과 Rollback…이 켜지고, 추가된 파일은 Rollback…만 켜지며, 각 행이 그 파일을 넘기는 것. Uncommitted Changes ▸ Rollback…이 변경이 있을 때 켜지는 것.
- VCS Operations의 Rollback…이 편집기 파일, 모든 변경, 꺼짐으로 나뉘는 것.
- Ctrl+Alt+Z 두 줄과 Code OSS의 git.clean이 빠진 것.
- 확장이 바뀐 파일과 변경이 있는지를 알리는 것.
- 관련 시험 18개 파일 571개가 통과했다.
- 브라우저 시험: Show Current Revision의 줄, 파일 하나의 Rollback Changes, 모든 변경의 개수와 체크, App.java를 풀고 Rollback을 누르면 App.java는 그대로, 추가한 파일은 인덱스에서만 빠지고, 지운 파일은 돌아오는 것.

## 설치본 결과

설치한 0.373.0(커밋 a5bf9e1a)을 시험 저장소 qa-0364/work로 열어 확인했다.

- Java 모드 Project 창에서 바뀐 first.sql의 Git ▸에는 Show Current Revision과 Rollback… Ctrl+Alt+Z가 켜져 있었다. Commit File…과 Add는 꺼져 있었다.
- Show Current Revision을 누르자 창 가운데에 작은 창이 떠 파일 이름, 빈 줄, "Current version is <커밋 해시>.", "Modified by Solo", 날짜와 시각, 커밋 제목을 보였다.
- 그 Git ▸의 Rollback…을 누르자 Rollback Changes 창이 Changes > work > first.sql을 모두 체크한 채로 떴고 아래에 "1 modified"가 있었다. Delete local copies of added files는 꺼져 있었다. Rollback을 누르자 first.sql이 커밋된 내용으로 돌아갔다.
- 인덱스에 추가된 loose3.sql을 편집기에 열고 Ctrl+Alt+Z를 누르자 같은 창이 "1 added"로 떴고 Delete local copies of added files가 켜져 있었다. 그 상자를 비운 채 Rollback을 누르자 loose3.sql은 인덱스에서 빠지고 디스크에는 남았다.
- side.sql을 바꾸고 Git ▸ Uncommitted Changes ▸ Rollback… Ctrl+Alt+Z를 누르자 side.sql 하나로 같은 창이 떴다. Escape로 닫았다.
- 편집기가 추적하지 않는 파일일 때 VCS Operations의 Rollback…은 켜져 있었다(프로젝트에 바뀐 파일이 있어서).
- 시험한 변경은 확인 뒤 되돌렸다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다.
