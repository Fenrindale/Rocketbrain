# Java 계층 키의 소스 연결

2026-12-03. [IntelliJ IDEA 2026.3 공식 계층 설명](https://www.jetbrains.com/help/idea/2026.3/viewing-structure-and-hierarchy-of-the-source-code.html?keymap=primary_default_for_windows)은 Type Hierarchy를 `Ctrl+H`, Call Hierarchy를 `Ctrl+Alt+H`로 열고 Project 선택이나 편집기 커서를 시작점으로 사용한다고 설명한다.

Rocketbrain에는 `rocketbrain.java.typeHierarchy`와 `rocketbrain.java.callHierarchy` 명령이 이미 있었다. 0.50 소스에서는 두 키를 IntelliJ 모드의 신뢰된 프로젝트에서 포커스된 로컬 Java 편집기에 연결했다. `Ctrl+H`는 이 문맥에서만 해당 명령으로 가며, DataGrip SQL 편집기의 `Ctrl+R` Replace와 DB 탐색기의 키는 바꾸지 않는다. 키 가드는 `desktop/keyboard-defaults.cjs`, 실행 경로는 `src/java/navigation-vscode.js`에 있다.

`node --test test/desktop-keyboard-defaults.test.js`에서 두 키의 모드·언어·포커스·신뢰·프로젝트 조건과 DataGrip Replace 분리를 확인했다. `node scripts/build-keymap-context-gap-20261203.mjs --check`는 공식 후보 원장과 실제 소스 키의 연결을 확인한다.

이 연결은 원본의 Hierarchy 도구창 위치·탭·범위·Project 트리 선택을 구현하거나 검증한 결과가 아니다. 현재 명령은 계층 선택을 Quick Pick으로 표시할 수 있다. 실제 IntelliJ와 Rocketbrain 설치본에서 동일 파일·선택으로 키 입력과 화면 결과를 대조한 수는 0건이다.
