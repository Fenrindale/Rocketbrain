# Desktop 0.399.0: Find Usages in the Project view menu

IntelliJ IDEA 모드의 Project 창에서 Java 파일과 패키지 폴더의 메뉴에 있는 Find Usages가 움직인다. 파일이면 그 파일 이름의 클래스, 폴더면 그 패키지의 사용처를 찾아 Find 창에 보인다.

## 원본에서 본 것

IntelliJ IDEA 2026.3의 격리 프로젝트 ps-observe에서 2026-12-19에 보았다.

- 파일과 폴더의 메뉴에서 Find Usages는 Cut, Copy, Copy Path/Reference…, Paste 다음 구분선 아래 첫 줄이고 Alt+F7이 붙어 있다. 그 아래가 Analyze ▸이다.
- src/demo/App.java(클래스 App)의 Find Usages: 창 없이 바로 찾았다. Find 창에 "demo.App in All Places" 탭이 열리고, 위에 "Class" 아래 "App of demo", 그 아래 "Usages, implementing classes, or derived interfaces in All Places 6 results"가 있었다. 편집기에서 클래스 이름에 Alt+F7을 누른 것과 같은 모양이다.
- 패키지 폴더 demo의 Find Usages: 역시 바로 찾았다. "demo in All Places" 탭에 "Package" 아래 "demo demo", 그 아래 "Usages in All Places 40 results"가 있었다(.run의 실행 구성 XML 6곳, 각 Java 파일의 package 문 33곳 등).
- chars.txt(일반 텍스트 파일)의 Find Usages: Find 창은 열리지 않고 왼쪽 도구 막대 Project 단추 옆에 "Usages of chars.txt", "Nothing found in 'All Places'", "Find Options… (Ctrl+Alt+Shift+F7)" 안내가 떴다.

## 바뀐 것

- src/java/usage-target.js의 rowPlace: Java 파일에서 파일 이름과 같은 최상위 형식의 이름 자리, 또는 package 문의 이름 자리를 찾는다.
- src/java/usage-vscode.js의 searchRow: 그 자리에서 편집기의 Find Usages(Alt+F7)와 같은 검색을 한다. 지난번에 고른 검색 상자와 범위를 그대로 쓴다. 폴더는 그 안의 Java 파일(이름순 처음 40개) 가운데 package 문이 있는 첫 파일로 패키지를 정한다.
- src/java/navigation-vscode.js: 명령 rocketbrain.java.findRowUsages.
- src/project-tree.js: 소스 폴더 안의 Java 파일 줄은 종류 끝에 ".java"를 붙인다.
- 메뉴(desktop/workbench/rocketbrainTitlebarMenu.ts): IntelliJ IDEA Project 창 파일 메뉴의 Find Usages는 ".java.source"인 줄에서, 폴더 메뉴의 Find Usages는 소스 폴더 안의 폴더(".mark-inside … .source")에서 켜진다.

## 원본과 다른 점과 내가 정한 것

- Java 파일이 아닌 파일, 소스 폴더 밖의 폴더, 소스 루트 자체의 Find Usages는 꺼 둔다. 원본은 파일과 폴더를 가리키는 참조를 찾지만, 우리에게는 그런 참조를 찾는 수단이 아직 없다.
- 하위 패키지만 있고 Java 파일이 없는 폴더(예: chain)는 패키지를 정할 수 없어 오류 알림을 띄운다.
- Project 창에서 Alt+F7을 누르는 것은 아직 이 명령에 이어지지 않는다. 메뉴의 단축키 표시는 원본대로 둔다.
- DataGrip Files 창의 Find Usages는 그대로 꺼 둔다.

## 시험

- test/java-find-usages-row.test.js: rowPlace가 찾는 자리, 소스 폴더 안 Java 파일 줄의 ".java", 줄 종류에 따라 Find Usages가 켜지고 꺼지는 것.

## 0.398.0 설치본에서 고친 것

- 설치본 0.398.0의 Choose File Type 목록에 Code OSS의 채팅 파일 형식(Agent, Instructions, Prompt, Skill), Search Result, Code Snippets와 Rocketbrain이 자기 창에 쓰는 언어(Rocketbrain JDBC SQL 등)가 있었고, SQL은 Code OSS의 첫 별칭인 "MS SQL"로 나왔다. 원본 목록의 이름은 SQL이다.
- desktop/workbench/rocketbrainFileTypes.ts: 그 언어들을 목록에서 빼고, SQL을 "SQL"로 부른다.
- test/file-type-overrides.test.js: 빠지는 언어와 SQL의 이름.

## 설치본 결과

Windows 설치본 0.399.0(커밋 70d3778c)을 프로필 s160으로 띄워 시험 프로젝트 qa-0399/ps의 IntelliJ IDEA 모드에서 확인했다.

- 시험 프로젝트 qa-0399/ps는 0.398.0의 시험 프로젝트를 그대로 복사한 것이다(소스 폴더 src와 test, 패키지 demo).
- IntelliJ IDEA 모드 Project 창 Calc.java 메뉴에서 Find Usages가 Cut, Copy, Copy Path/Reference…, Paste, Add to Agent Context 다음 구분선 아래 첫 줄에 Alt+F7과 함께 켜져 있었고, 그 아래가 Analyze였다.
- 누르자 창 없이 바로 찾아 Find 창에 "demo.Calc in Project Files" 탭이 열렸다. 위에 Class, "Calc of demo", 그 아래 "Usages in Project Files 10 results"였고, CalcTest의 addsTwoNumbers() 안 Calc.add(2, 3)가 미리보기에 보였다.
- query.txt(일반 텍스트) 메뉴의 Find Usages는 꺼져 있었다.
- 패키지 폴더 demo 메뉴의 Find Usages도 켜져 있었다. 누르자 Find 창 대신 왼쪽 도구 막대에 "Usages of demo / Nothing found in 'Project Files' / Find Options… (Ctrl+Alt+Shift+F7)"가 떴다.
- 다른 점: 원본은 패키지 demo에서 각 Java 파일의 package 문을 사용처로 셌다. 우리 Java 엔진은 import와 정규화된 이름만 알려 주어, demo를 import하는 파일이 없는 이 프로젝트에서는 아무것도 나오지 않았다. 0.400.0에서 고쳤다(커밋 dd6a2298).
- 0.398.0에서 고친 Choose File Type: query.txt의 Override File Type에서 "SQL"을 치자 DuckDB SQL, SQL, SQLite SQL만 남았다(MS SQL과 Rocketbrain JDBC SQL은 없었다). "Ag"는 Git Commit Message와 Git Rebase Message, "Pro"는 Properties만 남아 Agent와 Prompt도 목록에 없었다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다.
