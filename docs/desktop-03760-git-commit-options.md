# Desktop 0.376.0 Commit 창의 View Options, 메뉴, 메시지 기록과 Commit Options

## 원본 기록

IntelliJ IDEA 2026.3(ps-observe)과 DataGrip 2026.3(grid-observe)의 Commit 도구 창에서 보았다. 보기 설정은 켜 본 뒤 모두 원래대로 껐고, Amend와 메시지 칸도 비워 두었다. 커밋은 하지 않았고 두 저장소의 HEAD가 그대로인 것을 확인했다.

- View Options(눈 단추)는 단추 아래에 목록으로 열린다. "Group By" 제목 아래 Directory(Ctrl+Alt+P)와 Module(Ctrl+Alt+M), "Show" 제목 아래 Ignored Files가 있다. 행을 누르면 표시가 바뀌고 목록은 닫히지 않는다. DataGrip에는 Module이 없다.
  - Directory: Changes > lib "1 file" > tools.jar.
  - Module: Changes > ps-observe "1 file ps-observe" > tools.jar "lib". 둘 다 켜면 모듈 아래에 폴더가 온다.
  - 프로젝트 맨 위에 파일이 있으면 Directory로 묶을 때 그 노드의 파일 전체가 이름 없는 폴더 행 하나 아래로 들어간다("62 files"). 그 아래 폴더들은 접혀 있다.
  - Ignored Files: 세 번째 노드 "Ignored Files 2 directories"가 체크 상자 없이 접힌 채 나온다. 펼치면 .idea와 out 폴더가 프로젝트 이름과 함께 있다.
- 묶지 않은 목록은 파일 이름순(대소문자 무시)이다. 회색 글은 폴더(src\demo)이고, 맨 위 파일은 프로젝트 이름이다.
- Amend 줄의 "last commit ▾"는 Amend를 켜지 않아도 열린다. 링크 바로 아래에 "✓ last commit" 행 하나가 있고, 고르면 Amend가 켜진다.
- Commit Message History(시계 단추)는 메시지 칸 왼쪽 위에 붙어 열린다. 예전 메시지 행이 있고, 고르면 그 메시지가 칸에 들어간다(Amend는 그대로). DataGrip은 아직 메시지가 없어 꺼져 있었다.
- Show Commit Options(톱니)는 단추 위에, 단추의 왼쪽 끝에 맞춰 열린다.
  - Git: Author 칸, Sign-off commit(풍선 도움말이 메시지 끝에 붙는 줄을 보여 준다).
  - Commit Checks: IntelliJ IDEA는 Reformat code, Rearrange code, Optimize imports, Cleanup(Choose profile), Check malicious dependencies, Update copyright. DataGrip은 Reformat code, Cleanup(Choose profile). 모두 꺼져 있다.
  - Advanced Commit Checks: Analyze code ✓(Choose profile), Check TODO ✓(Configure), Run Configuration(Choose configuration), 선 아래 Run advanced checks after a commit is done ✓와 그 아래 설명.
  - DataGrip은 맨 아래에 AI 메시지 생성 칸이 더 있다.
  - 처음 초점은 Sign-off commit에 있다.
- 머리의 Options(⋮) 메뉴는 두 원본이 같다. Show on Double-Click ▸ (✓ Diff, Source), Configure Local Changes ▸ ("Display as" 아래 Staging Area, ✓ Changelists) | Speed Search Ctrl+F | View Mode ▸, Move to ▸, Resize ▸ | Remove from Sidebar | Help. 제목 오른쪽 클릭 메뉴는 Remove from Sidebar 뒤에 Hide Shift+Escape가 더 있다.

## 바뀐 것

- View Options 단추가 켜진다. 원본의 행과 제목, 단축키가 있고, 행을 눌러도 목록이 닫히지 않는다. Database 모드에는 Module이 없다.
  - Group By Directory와 Module이 Changes, Unversioned Files, Ignored Files의 행을 폴더와 모듈로 묶는다. 하나의 폴더만 품은 폴더는 이어 붙인다(src\demo).
  - 트리에서 Ctrl+Alt+P와 Ctrl+Alt+M이 두 행을 켜고 끈다.
  - Show Ignored Files가 Git이 무시하는 파일과 폴더를 Ignored Files 노드에 보인다. 이 노드와 그 행에는 체크 상자가 없다.
  - 세 설정과 Show on Double-Click은 Git 도구 창의 다른 보기 설정과 함께 남는다.
- 묶지 않은 목록을 파일 이름순으로 그린다. 프로젝트 맨 위 파일의 회색 글은 프로젝트 이름이다. 0.375.0은 Unversioned Files를 Git이 준 순서로 그리고 맨 위 파일에 아무것도 쓰지 않았다.
- "last commit ▾"가 켜진다. 행 하나를 보이고, 고르면 Amend를 켠다.
- Commit Message History가 이 창에서 커밋한 메시지를 최근 것부터 보인다. 메시지 칸에 붙어 열리고, 글자를 치면 거른다. Enter나 누르기로 메시지를 칸에 넣는다. 메시지가 없으면 꺼져 있다.
- Show Commit Options가 원본의 배치로 열린다. Author에 쓴 사람이 커밋의 작성자가 되고, Sign-off commit은 메시지 끝에 서명 줄을 붙인다. 나머지 검사 항목은 원본의 표시대로 보이고 꺼져 있다.
- 머리의 Options 메뉴와 제목 오른쪽 클릭 메뉴가 원본의 행을 따른다. Show on Double-Click의 Diff와 Source가 동작한다. Source면 파일 행 두 번 누르기와 Enter가 편집기에서 파일을 연다. Configure Local Changes는 Changelists가 표시되어 있고 Staging Area는 꺼져 있다.

## 원본과 다른 점과 내가 정한 것

- Ignored Files 노드의 개수는 파일과 폴더를 따로 센다("1 file, 1 directory"). 파일과 폴더가 섞인 경우는 원본에서 보지 못했다.
- 무시되는 파일은 Git이 통째로 무시하는 폴더를 한 행으로 보인다. 5000개까지 읽는다. 무시되는 행을 두 번 눌러도 아무것도 열지 않는다.
- 묶은 트리에서 폴더 행이 처음 접혀 있는지: Changes 아래는 펼치고 Unversioned Files와 Ignored Files 아래 폴더는 접는다. 이름 없는 폴더와 모듈 행은 펼친다.
- 메시지 기록은 이 창에서 커밋한 메시지만 남긴다. 20개까지 남기고 같은 메시지는 하나로 줄인다. 원본이 어떤 메시지를 남기는지는 다 보지 못했다(Amend로 불러온 메시지가 남아 있었다).
- 기록 행에는 메시지의 첫 줄만 보이고, 고르면 전체가 들어간다. 거르는 칸은 글자를 친 뒤에만 보인다.
- Author와 Sign-off commit은 창이 열려 있는 동안 남고 커밋 뒤에도 지우지 않는다. 원본이 커밋 뒤에 이 값을 어떻게 하는지는 보지 못했다(커밋하지 않았다).
- Sign-off commit의 풍선 도움말은 내 말로 썼고 이름과 메일을 보이지 않는다.
- Commit Checks와 Advanced Commit Checks의 항목, Choose profile, Configure, Choose configuration은 꺼져 있다. 원본처럼 동작하지 않기 때문이다.
- DataGrip Commit Options의 AI 메시지 생성 칸은 넣지 않았다.
- Configure Local Changes의 Staging Area는 꺼져 있다. Changelists는 표시만 있고 눌러도 바뀌지 않는다.
- Help는 꺼져 있다(바깥 링크).

## 시험

- 브라우저 시험: 이름순 목록과 맨 위 파일의 프로젝트 이름, View Options의 제목과 행과 표시, 행을 눌러도 열려 있는 목록, Directory와 이름 없는 폴더, Module, Ignored Files의 개수와 체크 상자가 없는 것, Ctrl+Alt+P와 Ctrl+Alt+M, 저장되는 설정, last commit 행이 Amend를 켜는 것, Commit Options의 항목과 표시와 초점과 위치, Author와 Sign-off commit이 커밋에 들어가는 것, 메시지 기록의 위치와 거르기와 Enter, Show on Double-Click Source가 편집기를 여는 것.
- 메뉴 시험: Commit 창의 Options 메뉴와 제목 메뉴의 행, Show on Double-Click과 Configure Local Changes의 행과 표시, Source를 누르면 그 명령이 도는 것. 이 시험은 desktop-workbench.test.js가 1 MiB를 넘지 않도록 새 파일 desktop-commit-window-menus.test.js에 두었다.
- 관련 시험 21개 파일(지난 20개에 desktop-commit-window-menus.test.js를 더함) 583개가 통과했다.

## 설치본 결과

Windows 설치본 0.376.0(커밋 ed7da393)을 깨끗한 프로필 s160으로 띄워 시험 저장소 _local/qa-0364/work에서 눌러 보았다.

- View Options(눈 단추)는 단추 아래에 "Group By" 아래 Directory Ctrl+Alt+P와 Module Ctrl+Alt+M, "Show" 아래 Ignored Files로 열렸고, 행을 눌러도 닫히지 않았다. Database 모드에는 Module이 없었다.
- Module을 켜자 Unversioned Files 아래에 저장소 이름 행("work 1 file work")이 생겼다. 트리에서 Ctrl+Alt+M을 누르자 다시 풀렸다.
- 시험 저장소에 무시되는 파일과 폴더를 두고 Ignored Files를 켜자 체크 상자 없는 "Ignored Files" 노드가 나왔다. 그런데 안의 파일이 모두 무시되고 폴더 자체는 패턴에 없는 폴더(build-out)가 폴더 묶음과 폴더 행으로 두 번 나왔고, 개수도 "2 files, 1 directory"였다. Git이 이런 폴더를 폴더와 그 파일로 함께 주기 때문이다. 다음 버전에서 고친다.
- "last commit ▾"는 "✓ last commit" 행 하나를 보였고, 고르자 Amend가 켜지며 마지막 커밋 메시지가 들어갔다. Amend를 끄자 칸이 비었다.
- Show Commit Options는 톱니 위에 단추 왼쪽 끝에 맞춰 열렸고, 처음 초점은 Sign-off commit에 있었다. 시험 저장소에서 Author에 다른 사람을 쓰고 Sign-off commit을 켠 채 파일 하나를 커밋하자, 커밋의 작성자가 그 사람이 되고 메시지 끝에 서명 줄이 붙었다.
- 커밋 뒤 Commit Message History가 켜졌다. 메시지 칸 위에 붙어 열린 목록에서 방금 메시지를 Enter로 고르자 칸에 들어갔다.
- 머리의 Options(⋮) 메뉴와 제목 오른쪽 클릭 메뉴(Hide Shift+Escape가 더 있음)가 기록대로였다. Show on Double-Click ▸ Source를 고른 뒤 바뀐 파일을 두 번 누르자 편집기에서 파일이 열렸다. Diff로 되돌려 두었다.
- 메뉴를 하나씩 눌러 센 결과는 지난 버전과 같았다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다.
