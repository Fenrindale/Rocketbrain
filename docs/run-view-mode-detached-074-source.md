# Run 도구창 분리 모드: 소스 후보 (0.74)

IntelliJ IDEA 공식 [Tool window view modes](https://www.jetbrains.com/help/idea/2026.3/viewing-modes.html)은 Dock Pinned, Dock Unpinned, Undock, Float, Window를 구분한다. 원본 Run 창의 실제 전환 결과는 아직 직접 관찰하지 못했다. 아래 구현은 [일곱 관문 계약](p0-viewmode-toolbar-contract-071.md)의 소스 후보이며 원본·설치본 동등성 완료가 아니다.

Run 실행 기록과 출력의 소유자는 확장 호스트의 `src/java/run-tools.js`다. 분리 창은 기존 웹뷰 iframe을 다른 문서로 옮기지 않는다. 확장 호스트가 `rocketbrain.java.runTool.snapshot`으로 수정 번호가 붙은 현재 실행 상태를 제공하고 `rocketbrain.java.runTool.action`으로 선택한 세션의 Stop/Rerun을 받는다. Workbench의 별도 DOM 창이 상태를 주기적으로 읽어 출력과 버튼을 갱신한다. 모든 Stop/Rerun은 기존 세션 소유권·실행 구성 검사를 거친다. 새 Java 실행이 시작되면 `rocketbrain.desktop.focusRunToolWindow`가 현재 분리 창을 활성화하며 도킹 웹뷰를 다시 드러내지 않는다.

- Undock: Run 도구창 버튼이 있는 가장자리에 겹치는 창을 열고 에디터 입력 시 숨긴다. 버튼으로 다시 연다.
- Float/Window: Code OSS 보조 창에 Run 세션 목록·실시간 출력·Stop/Rerun·Console 포커스를 놓는다. Float는 프레임 없는 상단 창, Window는 독립 제목 표시줄을 사용한다.
- 전환 실패: 활성 세션이나 출력을 변경하지 않고 이전 모드로 복구하며, 그 복구도 실패하면 도킹 창으로 복귀한다. 저장된 분리 창의 시작 복원에 실패해도 도킹 창을 연다.
- 상태 저장: 보기 방식, 열림 여부, Float/Window의 마지막 크기와 위치를 저장한다. Java↔Database 모드 전환 시 Java의 분리 Run 창을 닫고 Java로 돌아오면 열림 상태에 따라 다시 연다. 사용자가 닫은 창은 재시작 때 자동으로 열지 않는다.

검사: `node --test test/desktop-workbench.test.js test/java-run-tools.test.js` 202/202 통과, `node scripts/build.js` 통과, `git diff --check` 통과. 이 검사는 합성 DOM과 확장 호스트 상태 전송을 확인한다. Windows 잠금 해제 통보가 없어 Craft Anything CLI나 설치본에서 창을 직접 조작하지 않았으며, 원본과의 같은 입력 대조도 수행하지 않았다. Float의 메인 창 최소화 연동, 다른 모니터 이동, 키보드 포커스 및 실제 확장 활성화 순서는 설치본 검수가 필요하다.
