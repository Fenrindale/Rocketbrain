# Desktop 0.421.0: Alt+F7 in the Project view

IntelliJ IDEA 모드 Project 창에서 Java 파일이나 소스 폴더 안의 폴더 줄에 포커스를 두고 Alt+F7을 누르면, 그 줄 메뉴의 Find Usages와 같은 검색을 한다. 0.399.0에서 메뉴 줄만 움직였고 키는 이어지지 않았다.

## 원본에서 본 것

IntelliJ IDEA 2026.3의 격리 프로젝트 ps-observe에서 2026-12-19에 보았다(docs/desktop-03990-find-usages-row.md).

- Project 창 파일과 폴더 메뉴의 Find Usages에는 Alt+F7이 붙어 있다. IntelliJ IDEA 키맵에서 Alt+F7은 Find Usages다.

## 바뀐 것

- desktop/workbench/rocketbrainTitlebar.ts: Project 창 포커스 줄이 Find Usages 줄이 켜지는 줄(소스 폴더의 Java 파일, 소스 폴더 안의 폴더)이면 `rocketbrain.project.usages` 문맥 키를 켠다.
- desktop/keyboard-defaults.cjs: Project 창에 포커스가 있고 그 키가 켜져 있으면 Alt+F7이 `rocketbrain.java.findRowUsages`를 부른다.
- src/java/navigation-vscode.js: 줄을 받지 않고 불리면 Project 창의 포커스 줄을 찾는다.

## 원본과 다른 점과 내가 정한 것

- Project 창에서 Alt+F7을 누르는 모습은 원본에서 따로 보지 않았다. 메뉴 줄에 붙은 키를 따라, 그 줄과 같은 일을 한다고 정했다.
- 메뉴 줄이 꺼진 줄(Java가 아닌 파일, 소스 폴더 밖의 폴더)에서는 Alt+F7이 아무것도 하지 않는다. 원본은 일반 파일에서 "Nothing found" 안내를 띄우지만 우리는 그런 참조를 찾지 못한다.

## 시험

- test/java-find-usages-row.test.js: Alt+F7 키의 조건, 포커스 줄의 종류에 따라 `rocketbrain.project.usages`가 켜지고 꺼지는 것, 줄 없이 불린 명령이 포커스 줄을 찾는 것.

## 설치본 결과

Windows 설치본 0.421.0(커밋 b8af97b5)을 프로필 s160으로 띄워 IntelliJ IDEA 모드에서 확인했다.

- IntelliJ IDEA 모드(qa-0404/ps): Project 창에서 src ▸ demo ▸ Calc.java 줄에 포커스를 두고 Alt+F7을 누르자 Find 창에 "demo.Calc in Project Files" 탭이 열리고 CalcTest의 addsTwoNumbers() 안 `Calc.add(2, 3)` 등 쓰임이 나왔다. 줄 메뉴의 Find Usages와 같은 결과다.
- 같은 창에서 소스 폴더 안의 demo 폴더 줄에 포커스를 두고 Alt+F7을 누르자 "demo in Project Files" 탭에 각 파일의 `package demo;`가 나왔다.
- Java가 아닌 notes.txt 줄에서 Alt+F7을 누르자 아무 일도 없었고, Find 창은 앞 결과를 그대로 보였다. 0.494.0부터는 찾은 것이 없다는 알림이 뜬다.
- 주 메뉴 세기는 IntelliJ IDEA 423/103, DataGrip 256/63이다(합계 675). 원본에서 켜져 있고 우리 것이 꺼진 줄은 IntelliJ IDEA 37개, DataGrip 26개로 그대로다.
- 주 메뉴의 켜진 행은 Java 423개(꺼짐 103), Database 256개(꺼짐 63)다. 두 모드를 합친 켜진 행은 675개로, 원본 메뉴 행 841개의 80.3%다.
