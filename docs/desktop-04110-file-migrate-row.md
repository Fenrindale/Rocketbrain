# Desktop 0.411.0: Migrate Packages and Classes off on a Project view file

IntelliJ IDEA 모드 Project 창 파일 메뉴의 Refactor ▸ Migrate Packages and Classes가 꺼진 줄로 보인다. 원본은 클래스 파일과 텍스트 파일 모두에서 이 줄을 껐다.

## 원본에서 본 것

IntelliJ IDEA 2026.3 격리 프로젝트 ps-observe에서 보았다.

- 2026-12-19, 텍스트 파일 chars.txt의 Refactor: Migrate Packages and Classes가 꺼져 있었다(docs/desktop-04020-file-refactor-rows.md).
- 2026-12-20, 클래스 파일 App의 Refactor: Rename…, Rename File…, Change Signature…, Introduce Parameter Object…(꺼짐), Extract Delegate…, Extract Interface…, Extract Superclass…, Inline…, Move Class…, Copy Class…, Safe Delete…, Pull Members Up…, Push Members Down…, Type Migration…(꺼짐), Make Static…(꺼짐), Convert To Instance Method…(꺼짐), Use Interface Where Possible…, Replace Inheritance with Delegation…, Encapsulate Fields…, Migrate Packages and Classes(꺼짐), Invert Boolean…(꺼짐).

## 바뀐 것

- desktop/workbench/rocketbrainTitlebarMenu.ts: Project 창 파일 메뉴 Refactor의 Migrate Packages and Classes에서 하위 줄을 빼, 꺼진 줄로 보이게 한다. 편집기 메뉴와 주 메뉴의 같은 줄은 그대로다.

## 원본과 다른 점과 내가 정한 것

- 원본의 꺼진 줄에는 오른쪽 화살표가 남지만, 우리 꺼진 줄에는 화살표가 없다. 주 메뉴의 다른 꺼진 하위 메뉴(New ▸ Data Source ▸ Other 등)와 같은 모양이다.
- 클래스 파일에서 꺼져 있던 Introduce Parameter Object…, Type Migration…, Make Static…, Convert To Instance Method…, Invert Boolean…은 우리도 이미 꺼져 있다. 켜져 있던 Change Signature…(Change Class Signature 창)와 Inline…(Inline to Anonymous Class 창)은 아직 동작이 없어 꺼 둔다.

## 시험

- test/desktop-file-refactor-rows.test.js: 텍스트 파일과 클래스 파일에서 Migrate Packages and Classes가 하위 메뉴 없이 꺼져 있는 것.

## 설치본 결과

Windows 설치본 0.411.0(커밋 791fe949)을 프로필 s160으로 띄워 IntelliJ 모드에서 확인했다.

- 시험 폴더는 qa-0404/ps(IntelliJ 모드)다.
- 텍스트 파일 query.txt 메뉴의 Refactor ▸: Rename…(Shift+F6), Inline…(Ctrl+Alt+N, 꺼짐), 구분선, Move File…(F6), Copy File…(F5), Safe Delete…(Alt+Delete), 구분선, Migrate Packages and Classes(꺼짐, 하위 메뉴 없음).
- 클래스 파일 Kilo.java와 Calc.java 메뉴의 Refactor ▸: Rename…, Rename File…, Change Signature…(꺼짐), Introduce Parameter Object…(꺼짐), Extract Delegate…, Extract Interface…, Extract Superclass…, Inline…(꺼짐), Move Class…, Copy Class…, Safe Delete…, Pull Members Up…, Push Members Down…, Type Migration…(꺼짐), Make Static…(꺼짐), Convert To Instance Method…(꺼짐), Use Interface Where Possible…, Replace Inheritance with Delegation…, Encapsulate Fields…, Migrate Packages and Classes(꺼짐), Invert Boolean…(꺼짐).
- 원본과 다른 점은 0.411.0 문서에 적은 그대로다. 원본은 클래스 파일에서 Change Signature…(Change Class Signature 창)와 Inline…(Inline to Anonymous Class 창)을 켰지만 우리는 꺼 둔다.
- 주 메뉴의 켜진 행은 Java 422개(꺼짐 104), Database 255개(꺼짐 64)다. 두 모드를 합친 켜진 행은 673개로, 원본 메뉴 행 841개의 80.0%다.
