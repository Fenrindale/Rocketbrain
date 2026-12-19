# Desktop 0.402.0: Project 창 파일의 Refactor 하위 메뉴

IntelliJ IDEA 모드의 Project 창에서 파일 메뉴의 Refactor 하위 메뉴가 파일 종류를 따른다. 소스 폴더의 Java 클래스 파일은 지금까지처럼 클래스 줄을 보이고, 그 밖의 파일은 원본이 텍스트 파일에서 보인 줄만 보인다.

## 원본에서 본 것

IntelliJ IDEA 2026.3의 격리 프로젝트 ps-observe에서 2026-12-19에 보았다.

- 소스 폴더의 클래스 파일 App.java: Rename…(Shift+F6), Rename File…, Change Signature…(Ctrl+F6), 구분선, Introduce Parameter Object…, 구분선, Extract Delegate…, Extract Interface…, Extract Superclass…, Inline…(Ctrl+Alt+N), 구분선, Move Class…(F6), Copy Class…(F5), Safe Delete…(Alt+Delete), 구분선, Pull Members Up…, Push Members Down…, 구분선, Type Migration…, Make Static…, Convert To Instance Method…, 구분선, Use Interface Where Possible…, Replace Inheritance with Delegation…, 구분선, Encapsulate Fields…, Migrate Packages and Classes, 구분선, Invert Boolean…. 우리 메뉴 기록이 이 줄들이다.
- 프로젝트 폴더의 텍스트 파일 chars.txt: Rename…(Shift+F6), 구분선, Inline…(Ctrl+Alt+N, 꺼짐), 구분선, Move File…(F6), Copy File…(F5), Safe Delete…(Alt+Delete), 구분선, Migrate Packages and Classes(꺼짐).
- chars.txt의 Move File…은 "Move" 창을 열었다. 첫 줄 "Move file"과 파일 경로, To directory 콤보와 찾아보기 단추, 경로 완성 안내, Search for references(켜짐), 도움말 단추, Open in editor(꺼짐), Refactor, Cancel. Cancel로 닫았다.

## 바뀐 것

- 메뉴(desktop/workbench/rocketbrainTitlebarMenu.ts): Project 창 파일 메뉴의 Refactor 하위 메뉴에서 클래스에만 있는 줄은 줄 종류가 ".java.source"로 끝날 때(0.399.0, 소스 폴더의 .java 파일)만 보인다. 그 밖의 파일에서는 Move Class…와 Copy Class… 자리에 Move File…(F6)과 Copy File…(F5)이 보이고, 둘은 지금의 Project 창 이동과 복사를 연다.
- Rename…, Inline…, Safe Delete…, Migrate Packages and Classes는 두 경우 모두 있다.

## 원본과 다른 점과 내가 정한 것

- 소스 폴더 밖의 .java 파일, package-info.java와 module-info.java, 제외된 Java 파일의 하위 메뉴는 원본에서 보지 않았다. 앞의 것은 파일 줄로, 소스 폴더 안의 두 파일과 제외된 파일은 클래스 줄로 둔다.
- 원본은 텍스트 파일의 Migrate Packages and Classes 하위 메뉴를 끈다. 우리는 그 하위 메뉴를 지금처럼 둔다.
- 우리 Move 창의 모양은 이번에 바꾸지 않았다. 설치본에서 원본의 Move 창과 비교한다.

## 시험

- test/desktop-file-refactor-rows.test.js: 텍스트 파일, 소스 폴더의 텍스트 파일, 소스 폴더 밖 파일의 줄과 구분선, 클래스 파일의 줄, Move File…과 Copy File…이 여는 명령.

## 0.401.0 설치본에서 고친 것

- 설치본 0.401.0의 Project 창 query.txt 메뉴에서 Mark File As ▸ Excluded를 누르자 모듈 파일은 그대로이고 "Choose a file of the project." 오류가 떴다. 인자를 가진 메뉴 줄은 전달 명령을 거치는데, 그 명령이 트리의 줄을 함께 넘기는 명령 목록에 rocketbrain.java.markFile이 없어 파일 없이 불렸다.
- desktop/workbench/rocketbrainTitlebar.ts: 그 목록에 rocketbrain.java.markFile을 넣는다.
- test/java-mark-file-excluded.test.js: Excluded와 Cancel Exclusion이 메뉴를 연 줄을 받는 것.

## 설치본 결과

Windows 설치본 0.402.0(커밋 6124c478)을 프로필 s160으로 띄워 시험 프로젝트 qa-0402/ps의 IntelliJ IDEA 모드에서 확인했다.

- 시험 프로젝트 qa-0402/ps는 0.401.0의 시험 프로젝트를 그대로 복사한 것이다.
- 프로젝트 폴더의 텍스트 파일 query.txt에서 Refactor 하위 메뉴는 Rename…(Shift+F6), 구분선, Inline…(Ctrl+Alt+N, 꺼짐), 구분선, Move File…(F6), Copy File…(F5), Safe Delete…(Alt+Delete), 구분선, Migrate Packages and Classes 순서였다. 소스 폴더 안의 텍스트 파일 notes.txt도 같았다.
- 소스 폴더의 클래스 파일 Calc.java에서는 지금까지처럼 클래스 줄이 보였다(Rename…, Rename File…, Change Signature…, Introduce Parameter Object…, Extract Delegate…부터 Invert Boolean…까지).
- 다른 점: 원본은 파일의 Migrate Packages and Classes를 꺼 두었는데 우리는 켜져 있다. 0.411.0에서 맞춘다. 원본 클래스 파일에서 켜져 있던 Change Signature…와 Inline…은 우리에서 꺼져 있다.
- 0.401.0에서 메뉴가 파일을 넘기지 않던 Mark File As를 다시 눌렀다. Excluded가 모듈 파일에 query.txt 줄을 썼고, Cancel Exclusion이 그 줄을 지워 모듈 파일이 처음 바이트(md5 1417e2ce)로 돌아왔다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다.
