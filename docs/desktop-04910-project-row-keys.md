# Desktop 0.491.0: Project 트리의 줄에서 바로 쓰는 단축키

Project 트리에서 파일이나 폴더를 고른 채로, 열지 않고 IntelliJ IDEA의 단축키를 쓸 수 있다. 클래스 하나가 든 Java 파일은 확장자 없이 클래스 이름으로 나온다.

## 원본에서 본 것

IntelliJ IDEA 2026.3의 Project 트리에서 줄을 고르고 키를 눌러 봤다(2026-12-23). 뜬 창은 읽고 Escape나 Cancel로 닫았다.

- Alt+F1 "Select In": 번호가 붙은 줄 11개. 그 파일에 바뀐 것이 있을 때만 Commit을 고를 수 있다. File Structure는 파일을 열고 Structure로, Commit은 Commit 창으로, Navigation Bar는 탐색 막대로 간다. 편집기에서 눌러도 같은 목록이 커서 아래에 열린다.
- Ctrl+Q: 클래스는 문서, 패키지는 그 안의 클래스 목록, 다른 파일은 경로와 크기·종류·바뀐 때·만든 때가 나온다. 소스 폴더와 보통 폴더는 문서가 없다고 나온다.
- Ctrl+Shift+I: 클래스의 코드나 파일의 내용이 줄 아래 창에 나온다. 패키지에서는 아무 일도 없다.
- Ctrl+Alt+F7과 Ctrl+Alt+Shift+F7: 사용처 창과 Find Usages 창.
- Ctrl+H, Ctrl+Alt+H, Ctrl+F6: 클래스에서만 된다. 계층 창 두 가지와 Change Signature이다.
- Ctrl+Alt+Home: 테스트가 하나인 클래스에서는 그 테스트가 바로 열린다. 여러 클래스가 든 파일에서는 아무 일도 없다.
- Ctrl+Alt+Shift+T "Refactor This": 클래스, 여러 클래스가 든 파일, 다른 파일, 패키지, 폴더마다 줄이 다르다. 열째 줄까지만 번호가 있다.
- Ctrl+Alt+Enter: 보기, 동작, 모양, 정렬을 고르는 목록. 줄마다 번호가 있고 열한째는 A이다.
- Ctrl+F11 "Add Mnemonic Bookmark": 숫자와 글자 판, 설명 칸. 글자를 치거나 두 번 누르면 바로 정해진다. F11과 Ctrl+Shift+숫자도 줄에서 된다.
- Ctrl+Alt+Shift+H: 그 파일의 강조 수준 목록.
- Ctrl+Enter는 파일을 열고 초점은 트리에 둔다. Shift+F4는 새 창에서 연다. Ctrl+Alt+A는 폴더를 Git에 넣는다. Ctrl+Shift+F4는 Project 창을 감춘다. Ctrl+-는 모두 접는다.
- 클래스 하나가 든 파일의 이름에는 Project, Project Files, Production 보기 모두에서 확장자가 없다.

## 바뀐 것

- src/java/row-keys-vscode.js: 줄에서 부르는 명령. src/java/row-subject.js: 줄이 클래스인지 파일인지 패키지인지 가린다.
- desktop/workbench/rocketbrainTreeKeys.ts: 보기와 옵션 목록, 니모닉 북마크 판. 다른 창(Refactor This, 정의, 문서, 사용처, 관련 파일, 강조 수준)은 줄 아래에서도 열리고, 닫으면 트리로 초점이 돌아간다.
- src/java/class-names.js: 트리에 나오는 클래스 이름. 파일이 바뀌면 다시 읽는다.
- src/bookmarks-vscode.js: 북마크에 설명을 붙일 수 있고, Bookmarks 창에서 이름 옆에 나온다.
- 편집기의 Alt+F1과 Navigate ▸ Select In…도 같은 목록을 연다. 앞서는 줄이 세 개인 목록이었다.
- 단축키는 desktop/keyboard-defaults.cjs에 있다.

## 정한 것

- 클래스의 이름을 0.4초 안에 읽지 못하면 파일 이름을 먼저 보이고 나중에 바꾼다.
- 니모닉 판에서 지금 쓰는 글자를 다시 고르면 북마크는 그대로 있고 설명만 바뀐다. 원본에서는 눌러 보지 않았다.
- 관련 파일이 여럿일 때 나오는 목록은 편집기에서 쓰는 것과 같다. 원본의 트리에서는 하나인 경우만 봤다.
- 원본에서 꺼져 있던 것(메서드 계층, 테스트로 가기 등)은 트리에서도 아무 일도 하지 않는다.

## 남은 것

- Select In의 Bookmarks, Coverage, Web Browser, Maven은 고를 수 없다. 원본에서 Web Browser는 고를 수 있었고, 나머지 셋은 본 파일에서 꺼져 있었다.
- 최근 테스트 목록(Ctrl+Shift+;), 한 파일 검사(Shift+Alt+I), Java 클래스 다이어그램.
- Database Explorer의 같은 단축키는 다음 버전에서 한다.

## 0.490.0 설치본에서 고친 것

- 목록이 길면 스크롤바가 흰색으로 나왔다. 이제 테마의 색으로 나온다.
- 연결하기 전의 콘솔에서는 완성 목록의 테이블 줄에 데이터 소스의 이름이 나오지 않았다. 이제 콘솔이 속한 데이터 소스의 이름을 바로 찾는다(src/extension.js).

## 설치본 결과

0.491.0 설치본을 받아 설치하고 눌러 봤다(2026-12-23).

- Project 트리에서 클래스 하나가 든 파일은 `Shape`처럼 클래스 이름으로 나왔다.
- 클래스 줄에서 Alt+F1, Ctrl+Q, Ctrl+Shift+I, Ctrl+Alt+F7, Ctrl+Alt+Shift+F7, Ctrl+Alt+Shift+T, Ctrl+Alt+Enter, Ctrl+Alt+Shift+H, Ctrl+F11을 누르자 각각의 창이 줄 옆에 열렸다. Escape를 누르면 트리로 초점이 돌아왔다.
- 패키지, `pom.xml`, `notes.txt`, 폴더에서도 줄에 맞는 문서와 Refactor This 목록이 나왔다. 패키지에서 Ctrl+Shift+I는 아무 일도 하지 않았다.
- Ctrl+H와 Ctrl+Alt+H는 Hierarchy 창을 채웠다. `Cart`에서 Ctrl+Alt+Home을 누르니 `CartShelfTest`가 열렸다.
- F11과 Ctrl+Shift+4로 북마크를 달고 뗐다. Ctrl+F11의 판에서 7을 고르고 설명을 적으니 Bookmarks 창의 이름 옆에 설명이 나왔다.
- 편집기의 Alt+F1은 커서 아래에 같은 목록을 열었다. File Structure는 Structure 창으로, Navigation Bar는 탐색 막대로 갔다.
- 줄이 80개인 목록 창을 열자 스크롤바가 테마의 회색으로 나왔다.
- 연결하기 전의 MariaDB 콘솔에서도 테이블 줄 오른쪽에 데이터 소스의 이름이 나왔다.
- 클래스 줄의 Ctrl+F6은 Change Signature 창을 열지 않고 "Put the caret on the name of a method."를 보였다. 원본에는 클래스용 창이 있다. 0.411.0부터 남아 있는 일이다. 0.493.0에서 클래스용 창을 넣었다.
- 탐색 막대로 가면 첫 칸(프로젝트)에 초점이 놓인다. 원본에서 어느 칸인지는 적어 두지 않아서 다시 봐야 한다. 0.493.0에서 다시 보고, 열린 파일의 칸으로 가게 고쳤다.
- 주 메뉴의 켜진 행은 Java 425개(꺼짐 102), Database 253개(꺼짐 68)다. 두 모드를 합친 켜진 행은 674개로, 원본 메뉴 행 841개의 80.1%다.
