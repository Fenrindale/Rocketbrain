# Desktop 0.378.0 Changes tool window and the History tab toolbar

## 원본 기록

IntelliJ IDEA 2026.3(ps-observe, src/demo/Dates.java)에서 History for Selection 행 메뉴의 Show All Affected Files를 두 커밋에 눌러 보았다. Git ▸ Current File ▸ Show History로 연 History 탭의 도구 줄과 View Options도 보았다. DataGrip 2026.3(grid-observe, notes.sql)에서도 History for Selection의 Show All Affected Files를 눌러 보았다. 연 탭과 창은 모두 닫았고, 두 저장소의 HEAD가 그대로인 것을 확인했다. 행 메뉴의 Copy Revision Number와 파일 메뉴의 행은 누르지 않았다.

- Show All Affected Files는 "Changes" 도구 창을 연다.
  - IntelliJ IDEA: 왼쪽 막대의 Commit 바로 아래에 Changes 단추가 생긴다. DataGrip: 단추 없이 Database Explorer가 있던 왼쪽 자리에 열린다.
  - 내용 탭은 하나이고 이름은 "Changes in <8자 해시>"이며 ×가 있다. 머리에는 Options(⋮)와 Hide가 있다. 초점은 파일 트리에 간다. History for Selection 창은 열린 채로 남는다.
  - 도구 줄: Show Diff, Revert Selected Changes, History Up to Here, Group By(눈 모양), 오른쪽 끝에 Expand All, Collapse All.
  - 트리는 그 커밋의 모든 파일이다. IDEA는 모듈 > 폴더 > 파일, DataGrip은 이름 없는 묶음("3 files") > 폴더 > 파일이다. 기록을 연 파일이 골라져 있다.
  - 트리 아래에는 커밋 메시지만 보통 글꼴로 있다.
  - Group By 팝업: 제목 "Group By", Directory Ctrl+Alt+P, Module Ctrl+Alt+M(IDEA).
  - Options(⋮): Speed Search Ctrl+F | Close All | View Mode ▸, Move to ▸, Resize ▸ | Remove from Sidebar. Help는 없다.
  - 파일 오른쪽 클릭 메뉴: Show Diff Ctrl+D, Show Diff in a New Tab, Compare with Local, Compare Before with Local, Edit Source F4, Open Repository Version | Revert Selected Changes, Cherry-Pick Selected Changes, Create Patch…, Get from Revision, History Up to Here, Copy Revision Number Ctrl+Alt+Shift+C.
  - 파일을 두 번 누르면 부모와 그 커밋의 파일을 비교하는 탭이 열린다.
  - 다른 커밋에서 다시 누르면 같은 탭 자리에 새 탭이 온다. 탭은 늘 하나다.
  - 마지막 탭을 닫으면 창이 닫히고 막대의 단추도 없어진다.
- History 탭(Git 도구 창의 "History: Dates.java")
  - 도구 줄: "Branch: HEAD ×", Refresh, Show Diff, Show All Affected Files, View Options. 목록 오른쪽 끝에 Show in Git Log가 있다.
  - View Options 목록: "Show" Commit Timestamp | "Columns" ✓ Author, Hash, ✓ Date, GPG Signature | "Layout" Show Details, ✓ Show Diff Preview, Diff Preview Location ▸(Bottom, ✓ Right).
  - 오른쪽에는 고른 커밋과 부모의 비교 미리보기가 있다(Unified, 바뀌지 않은 부분 접힘).
  - 도구 줄의 Show All Affected Files는 같은 Changes 창에 "Paths Affected by Commit <8자 해시>" 탭을 연다. 트리 아래에는 굵은 메시지, "해시 작성자 <메일> on 날짜 at 시각", 참조 표시, "In N branches: … Show all"이 있다.

## 바뀐 것

- Changes 도구 창이 생긴다.
  - Java 모드에서는 왼쪽 막대의 Commit 아래에 단추가 탭이 있는 동안만 선다. Database 모드에서는 단추 없이 Database Explorer 자리에 열린다.
  - 탭은 하나이고, 새로 열면 그 자리를 대신한다. ×나 Options의 Close All로 닫으면 창이 닫히고 단추도 없어진다.
  - 내용은 Git 창 Log의 파일 트리와 같은 도구 줄과 트리다. 눈 단추는 Group By 팝업(Directory, Java 모드의 Module)이다. 기록의 파일이 골라지고 트리가 초점을 받는다.
  - "Changes in" 탭은 메시지만, "Paths Affected by Commit" 탭은 Log와 같은 상세(메시지, 작성자와 시각, 참조, 들어 있는 브랜치)를 보인다.
  - 파일 메뉴는 원본의 행 순서다. Edit Source와 F4는 파일을 편집기에 연다. Copy Revision Number는 해시를 클립보드에 넣는다. History Up to Here는 Git 창을 보이고 History 탭을 연다.
- History for Selection 행 메뉴의 Show All Affected Files와 Alt+Shift+A가 켜진다. 주 창이 초점을 받고 "Changes in" 탭이 열린다.
- History 탭 도구 줄에 Show All Affected Files, View Options, 오른쪽 끝의 Show in Git Log가 생긴다.
  - View Options의 Commit Timestamp, Author, Hash, Date가 History 탭의 칸을 바꾸고, 선택은 Git 창 설정과 함께 남는다.
  - Show in Git Log는 Log 탭에서 그 커밋을 고른다.

## 원본과 다른 점과 내가 정한 것

- History 탭의 비교 미리보기는 아직 없다. View Options의 Show Details, Show Diff Preview, Diff Preview Location의 행과 GPG Signature는 꺼진 행으로 둔다. Show Diff Preview는 원본에서 켜져 있지만 꺼진 표시로 둔다.
- History 탭의 Columns 선택은 Log 탭과 따로 둔다. 원본에서 둘이 같이 바뀌는지는 보지 않았다. Hash 칸은 Log처럼 작성자와 날짜 사이에 둔다. 원본에서 Hash를 켜 보지 않았다.
- 파일 메뉴의 Create Patch…는 Log처럼 꺼진 행이다.
- Changes 창 머리의 오른쪽 클릭 메뉴와 탭 메뉴는 원본에서 보지 않았다. 머리 메뉴는 다른 기록된 도구 창처럼 Options의 행 뒤에 Hide를 둔다.
- 날짜는 Git 창의 다른 날짜와 같은 형식이다. 원본 History 탭은 날짜를 늘 날짜와 시각으로 쓴다.

## 시험

- Git 창 브라우저 시험(desktop-git-window.test.js): History 탭 도구 줄의 단추 순서, View Options의 제목과 행과 표시, Hash와 Author를 바꿀 때의 칸, 저장된 선택, Show All Affected Files 요청, Show in Git Log로 Log에서 고르기. Changes 창의 탭 이름, 도구 줄, 골라진 파일과 초점, 상세, Group By 팝업, 파일 메뉴, History Up to Here, 다른 커밋으로 탭 바꾸기와 메시지만 보이기, ×로 닫기.
- History for Selection 브라우저 시험: 행 메뉴의 Show All Affected Files가 켜지고, 메뉴와 Alt+Shift+A가 그 행을 넘긴다.
- 작업대 시험(desktop-git-changes-window.test.js): 두 모드의 Options와 머리 메뉴, Close All 명령, 단추가 탭이 있을 때만 서기, 막대 순서와 Database 모드의 열기, 확장의 빈 보기.

## 설치본 결과

Windows 설치본 0.378.0(커밋 1222dfa0)을 프로필 s160으로 띄워 시험 저장소 _local/qa-0364/work에서 눌러 보았다.

- 편집기 오른쪽 클릭 Git ▸ Show History for Selection…을 first.sql의 두 줄을 고른 채 눌렀다. 행 메뉴는 Compare, Compare with Local, Show All Affected Files, Copy Revision Number, Show in Git Log였고 Show All Affected Files가 이제 켜져 있었다. Copy Revision Number는 누르지 않았다.
- Show All Affected Files를 누르자 Java 모드 왼쪽 막대의 Commit 바로 아래에 Changes 단추가 생기고 Changes 창이 열렸다. 탭은 "Changes in 2a02c7ad"와 ×, 트리는 "work 2 files work" 아래 first.sql(골라짐)과 loose3.sql, 트리 아래에 메시지 "Change first"가 있었다.
- 파일 행 메뉴는 Show Diff, Show Diff in a New Tab, Compare with Local, Compare Before with Local, Edit Source, Open Repository Version, Revert Selected Changes, Cherry-Pick Selected Changes, Create Patch…, Get from Revision, History Up to Here, Copy Revision Number였다. History Up to Here를 누르자 아래 Git 창에 "History: first.sql (2a02c7ad)" 탭이 두 행으로 열렸다. 나머지 행은 누르지 않았다.
- History 탭 도구 줄은 Branch, Refresh, Show Diff, Show All Affected Files, View Options, 오른쪽 끝 Show in Git Log였다. Show All Affected Files를 누르자 Changes 탭이 "Paths Affected by Commit 2a02c7ad"로 바뀌고 아래에 메시지, 해시, 작성자, 날짜와 "In 2 branches: HEAD, side"가 나왔다.
- View Options는 Show의 Commit Timestamp, Columns의 Author(켜짐), Hash, Date(켜짐), GPG Signature, Layout의 Show Details, Show Diff Preview, Diff Preview Location ▸ Bottom, Right였다. Show in Git Log는 Log 탭에서 Change first를 골랐다.
- 탭의 ×를 누르자 Changes 창과 왼쪽 막대의 단추가 함께 사라졌다.
- Database 모드에서 History 탭의 Show All Affected Files를 누르자 Changes 창이 단추 없이 왼쪽 자리에 열렸고 트리는 모듈 없이 first.sql과 loose3.sql이었다. 탭 오른쪽 클릭 메뉴의 Close All로 닫혔다.
- 메뉴 걷기에서 Java의 Edit ▸ Find Usages ▸ Recent Find Usages와 Database의 Window ▸ Active Tool Window ▸ Close Active Tab이 0.377.0 때와 달리 꺼져 있었다. 앞의 것은 그 실행에서 Find Usages를 한 적이 없을 때 꺼지는 행이고, 뒤의 것은 걷기 때 고른 도구 창이 없었기 때문이다. 이번 바뀜과는 관계가 없다. 처음 걷기는 QA 뒤 Project와 Find 창이 닫힌 채로 돌아 Hide Side Tool Windows까지 꺼져 있었으므로, 두 창을 다시 열고 다시 걸은 결과를 적는다.
- 주 메뉴의 켜진 행은 Java 421개(꺼짐 105), Database 254개(꺼짐 65)다. 두 모드를 합친 켜진 행은 671개로, 원본 메뉴 행 841개의 79.8%다.
