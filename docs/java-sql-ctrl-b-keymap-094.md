# Java·SQL Ctrl+B 키맵 소스 대조

2026-12-05. 기준 소스 `4a700671`. Windows 잠금 해제 알림 전이라 IntelliJ IDEA, DataGrip 또는 Rocketbrain 설치본에 새 입력을 보내지 않았다. 원본 제품의 코드·바이너리·자산은 읽지 않았다.

## 근거와 결과

- [IntelliJ IDEA 2026.3 Windows 기본 키맵](https://www.jetbrains.com/help/idea/reference-keymap-win-default.html)은 `Ctrl+B`를 **Go to Declaration or Usages**로 지정한다. 기존 [Craft 관찰](idea-ctrl-click-observation-20261202.md)은 원본의 단일 메서드 선언 이동과 뒤로 가기만 확인한다.
- [VS Code 키보드 규칙](https://code.visualstudio.com/docs/configure/keybindings#_keyboard-rules)은 아래에서 위로 첫 번째 `key`·`when` 일치 규칙을 실행한다고 설명한다. Rocketbrain Desktop은 일반 `editor.action.revealDefinition` 뒤에 Java·SQL 전용 `rocketbrain.goToDeclarationOrUsages`를 등록한다. 두 규칙이 일치하는 Java·SQL 편집기에서는 전용 명령이 먼저 선택되도록 배열된다. DB 탐색기 `Ctrl+B`는 `listFocus && !editorTextFocus` 조건으로 편집기와 분리되어 있다. 소스 시험은 원본·컴파일된 키보드 프로필의 순서와 문맥을 확인했다.
- JetBrains 사용자 키맵에서 `GotoDeclaration`을 가져오는 경로만 일반 `editor.action.revealDefinition`에 연결돼 있었다. 사용자가 이 작업의 키를 바꾸면 새 키에서 사용처 전환 경로를 건너뛰는 기능 차이가 생긴다. 가져오기 대상을 `rocketbrain.goToDeclarationOrUsages`로 수정했다. 가져온 키는 기존 Java·SQL 전용 기본 규칙의 문맥을 사용한다.

관련 소스 시험은 키보드 프로필 **18/18**, 키맵 파서 **4/4**, 선언 이동 명령 **7/7**, Desktop Workbench 전체와 확장 빌드가 통과했다. 키맵 가져오기 이전에 사용자가 이미 일반 정의 이동 명령에 저장한 개인 단축키는 자동 변경하지 않는다. 실제 설치본에서 `Ctrl+B` 및 가져온 사용자 키를 눌러 Java 호출·선언, SQL 편집기, DB 탐색기의 선택 명령을 확인하지 않았으며, 복수 선언 후보 팝업의 UI 동등성도 [별도 감사](idea-declaration-candidate-popup-source-audit-094.md)에서 미판정으로 남긴다.
