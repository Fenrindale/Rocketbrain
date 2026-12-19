# Desktop 0.377.0 Git History for Selection

## 원본 기록

IntelliJ IDEA 2026.3(ps-observe)에서 src/demo/Dates.java의 두 줄을 고르고 Git ▸ Current File ▸ Show History for Selection…을 열어 보았다. 커서만 둔 경우도 보았다. 행 메뉴의 Compare, Compare with Local, Show All Affected Files, Show in Git Log를 눌러 본 뒤 연 탭과 창을 모두 닫았다. Copy Revision Number는 누르지 않았다. 커밋은 하지 않았고 HEAD가 그대로인 것을 확인했다. DataGrip 2026.3에도 같은 이름의 행이 주 메뉴와 편집기 Git 메뉴에 있다.

- 1200x792 크기의 별도 창 "History for Selection"이 열리고, 초점은 아래 표에 있다.
- 위쪽은 비교 화면이다.
  - 도구 줄: Previous Difference, Next Difference, Jump to Source(꺼짐), Collapse Unchanged Fragments. 오른쪽에 차이 개수("1 difference", "No differences"), Side-by-side와 Unified 한 쌍, Settings 톱니가 있다. 톱니 메뉴는 다른 비교 화면의 설정과 같다.
  - 양쪽 제목은 "Revision <전체 해시>"이고, 편집기 쪽은 "Revision Local Changes"다.
  - 고른 줄만 보이고, 줄 번호는 파일 안의 번호다.
  - 양쪽이 같으면 "Contents are identical" 띠와 Hide 링크가 나온다.
  - 파일의 첫 커밋은 한쪽만 초록으로 보이고 화살표와 개수가 없다.
- 행은 그 커밋의 부모와 비교한다. Changes only 목록에 없는 부모라도 그렇다(ece65b64 옆에 목록에 없는 7d182a64). Local Changes는 파일의 가장 새 커밋과 비교한다.
- 아래쪽은 커밋 표다.
  - "Changes only" 체크 상자가 처음에 켜져 있다. 켜져 있으면 고른 줄을 바꾼 커밋만 보인다.
  - 표의 칸은 Version(8자 해시), Date, Author, Commit Message다. 최근 것이 위에 오고 첫 행이 골라져 있다.
  - 끄면 맨 위에 "Local Changes" 행(날짜는 파일의 수정 시각, 작성자 없음, 메시지 "[Current]")이 오고 파일의 모든 커밋이 나온다. 골랐던 행은 그대로 골라져 있다.
  - 표 아래에 "Commit Message:"와 읽기 전용 칸이 있고, 고른 행의 메시지 전체가 들어간다.
- 행 오른쪽 클릭 메뉴는 Compare Ctrl+D, Compare with Local, Show All Affected Files Alt+Shift+A, Copy Revision Number Ctrl+Alt+Shift+C, Show in Git Log다.
  - Compare: 주 창에 비교 탭이 열린다. 부모 커밋의 파일 전체와 그 커밋의 파일 전체다.
  - Compare with Local: 같은 비교 탭에서 그 커밋과 지금 파일을 비교한다.
  - Show All Affected Files: 왼쪽 도구 창 자리에 "Changes in <해시>" 탭이 열려 그 커밋의 파일 트리와 메시지를 보인다.
  - Show in Git Log: Git 도구 창의 Log 탭이 열리고 그 커밋이 골라진다.
- 줄을 고르지 않으면 커서가 있는 줄을 쓴다. Escape가 창을 닫는다.

## 바뀐 것

- Git ▸ Current File ▸ Show History for Selection…과 편집기 오른쪽 클릭 Git ▸ Show History for Selection…이 켜진다. 두 모드 모두 Git이 추적하는 파일에서 켜진다.
- 원본과 같은 크기의 별도 창이 열린다. 위에는 Local History 창과 같은 비교 화면과 도구 줄, 가운데에 끌 수 있는 경계, 아래에 Changes only, 커밋 표, 메시지 칸이 있다.
  - 고른 줄이 지금 HEAD의 어느 줄인지 먼저 맞추고, Git의 줄 추적(log -L)으로 그 줄을 바꾼 커밋과 바뀌기 전후의 줄을 읽는다. 이름이 바뀐 파일도 따라간다.
  - 비교 화면은 고른 줄만 보이고 파일 안의 줄 번호를 쓴다. 행마다 부모 커밋과 비교하고, 첫 커밋은 한쪽만 보인다. 같으면 "Contents are identical" 띠가 나온다.
  - Changes only를 끄면 Local Changes와 파일의 모든 커밋이 나온다. 줄을 바꾸지 않은 커밋의 줄은 더 오래된 커밋이 남긴 줄이고, 그 위치는 행을 고를 때 그 커밋의 파일에서 찾는다.
  - 표의 날짜는 Git 창의 다른 날짜와 같은 형식이다.
- 행 메뉴의 Compare와 Ctrl+D는 부모와 그 커밋의 파일 전체를 주 창의 비교 탭에 연다. Compare with Local은 그 커밋과 지금 파일을, Show in Git Log는 Git 창 Log 탭에서 그 커밋을 고른다. Copy Revision Number는 해시를 클립보드에 넣는다.
- F7과 Shift+F7이 다음과 이전 차이로 가고, Escape가 창을 닫는다. Changes only와 비교 화면 설정은 IDE가 켜져 있는 동안 남는다.
- Commit 창의 Ignored Files가 안의 파일이 모두 무시되지만 패턴에 이름이 없는 폴더를 한 행으로 보인다. 0.376.0 설치본은 Git이 그 폴더와 파일을 함께 주는 대로 폴더 묶음과 폴더 행으로 두 번 보였다.

## 원본과 다른 점과 내가 정한 것

- Show All Affected Files는 꺼져 있다. "Changes in" 탭은 아직 없다.
- Local Changes 행의 메뉴 항목은 모두 꺼져 있다. 원본에서는 이 행의 메뉴를 열어 보지 않았다.
- 편집기에서 줄을 고치고 Changes only를 켜 둔 경우는 원본에서 보지 못했다. 고른 줄이 HEAD와 다르면 Local Changes 행을 Changes only 목록에도 보인다.
- 고른 줄이 HEAD에 없는 새 줄이면 커밋 행에는 보일 줄이 없어 "Nothing to show"를 보인다.
- 커밋은 1000개, 고른 줄은 5000줄까지 읽는다. 여러 부모를 가진 커밋은 첫 부모와 비교한다.
- 톱니 메뉴의 Align Changes In Side-by-Side Diff와 Synchronize Scrolling은 Local History 창처럼 꺼진 행으로 둔다. Align Changes에는 원본처럼 표시가 없다.
- 표의 칸 너비는 고정이고 칸 끌기와 정렬은 없다. 원본에서 칸을 끌어 보지 않았다.

## 시험

- 확장 시험(git-selection-history.test.js): 임시 저장소에서 줄을 바꾼 커밋과 그대로 둔 커밋, 편집기 행, 부모, 작성자와 시각, 줄의 위치, 줄을 바꾸지 않은 커밋에서 위치 찾기, 편집기 줄이 같을 때(CRLF 포함), 이름이 바뀐 파일, Git에 없는 파일, 새로 넣은 줄, 빈 선택, log -L 출력 읽기.
- 브라우저 시험(desktop-git-selection-history.test.js): 창의 이름과 크기, Changes only의 처음 상태와 끄기, 표의 행과 고른 행, 양쪽 글과 제목, 차이 개수, 같을 때의 띠와 Hide, 첫 커밋의 한쪽 화면, 위치 찾기 요청, 행 메뉴의 행과 꺼진 행, Compare with Local과 Show in Git Log와 Ctrl+D, F7과 Shift+F7, 톱니 메뉴, Unified, Escape로 닫기.
- 메뉴 시험: 두 모드의 Current File 행과 편집기 Git 행이 켜지는 조건과 selectionHistory 작업.
- Commit 창 시험(desktop-git-window.test.js)에 파일이 모두 무시되는 폴더를 더했다. 한 행과 "1 file, 2 directories"를 본다.

## 설치본 결과

Windows 설치본 0.377.0(커밋 0a9bac6d)을 깨끗한 프로필 s160으로 띄워 시험 저장소 _local/qa-0364/work에서 눌러 보았다.

- 첫 두 빌드는 실패하거나 내가 멈췄다. 새 파일 rocketbrainGitSelectionHistory.ts를 Code OSS 소스로 옮기는 목록에 넣지 않아 빌드가 그 파일을 찾지 못했고(c6018f68에서 고침), 모든 모듈을 한 범위로 합치는 시험 묶음에서 최상위 이름 view가 Local History와 겹쳤다(0a9bac6d에서 selectionView로 고침). 세 번째 빌드가 이 설치본이다.
- 주 메뉴 Git ▸ Current File ▸ Show History for Selection…을 first.sql의 두 줄을 고른 채 누르자 "History for Selection" 별도 창이 열렸다. 위에 Revision df1954ce…와 Revision 2a02c7ad… 제목, 비교 화면과 "1 difference", 아래에 Changes only, 커밋 표(2a02c7ad Change first, f3572749 First query), 메시지 칸이 있었다.
- 첫 커밋 행을 고르자 비교 화면이 그 커밋 쪽만 보였다. Changes only를 끄자 Local Changes [Current] 행이 더해졌고, 다시 켜자 두 행으로 돌아왔다.
- 행 오른쪽 클릭 메뉴는 Compare Ctrl+D, Compare with Local, Show All Affected Files(꺼짐) Alt+Shift+A, Copy Revision Number Ctrl+Alt+Shift+C, Show in Git Log였다. Compare는 주 창에 "Repository Diff: first.sql"을, Compare with Local은 "first.sql (2a02c7ad) and Local"을 열었고, Show in Git Log는 아래 Git 창 Log에서 그 커밋을 골랐다. Copy Revision Number는 누르지 않았다.
- F7을 누른 뒤 Escape로 창이 닫혔다. 편집기 오른쪽 클릭 Git ▸ Show History for Selection…을 캐럿만 둔 채 누르자 그 줄의 기록으로 열렸다.
- 창 크기를 바꾸자 비교 화면이 새 크기로 다시 그려졌다.
- Database 모드에서 side.sql의 편집기 메뉴 Git 행으로 열자 24af93ab Side change와 df1954ce Side query 두 행이 나왔다.
- 시험 저장소에 패턴이 폴더 이름을 갖지 않는 무시 폴더(qa-ign)를 두고 Commit 창 Ignored Files를 켜자 "Ignored Files 1 directory" 아래 qa-ign 한 행만 나왔다. 0.376.0의 두 번 보이던 차이가 고쳐졌다. 폴더와 exclude는 되돌렸다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다.
