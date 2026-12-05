# 선택한 Windows 키맵 400행 현재 소스 대조

2026-12-05. [과거 400행 원장](windows-keymap-audit.json)의 IDEA 206행과 DataGrip 194행을 **모두** `desktop/keyboard-defaults.cjs`, `desktop/editor-input.cjs`, `desktop/patch-workbench.cjs` 및 현재 `package.json`에 대조했다. [재현 스크립트](../scripts/audit-current-keymap-086.mjs)는 0.83 기준 커밋과 Extract Constant 키가 추가된 현재 소스에서 각각 400행을 다시 계산한다. 행별 결과는 [0.83 스냅샷](keymap-source-snapshot-083.json)과 [현재 소스 스냅샷](keymap-source-snapshot-086.json)에 있다.

| 정적 분류 | 0.83 기준 | 현재 소스 | 해석 |
| --- | ---: | ---: | --- |
| Desktop에서 같은 키·명령 선언 확인 | 318 | 318 | 현재 조건 문자열의 해당 제품 경로를 찾음 |
| Desktop 숫자 0–9 키 계열 선언 | 4 | 4 | 각 행의 열 개 키·명령을 확인 |
| Desktop 더블 Ctrl 제스처 조건 선언 | 4 | 4 | 입력 패치·문맥 가드 존재, 실제 입력 결과 미확인 |
| 확장 키 선언을 Desktop 필터가 보존 | 4 | 4 | 실제 manifest 항목을 필터에 통과시킴 |
| 마우스 제스처 입력 패치 존재 | 8 | 8 | 설치본 포인터 결과 미확인 |
| Code OSS 기본 명령 보존 규칙 확인 | 62 | 62 | **그 명령에 해당 키가 실제 할당·우선 적용되는지는 미확인** |
| **합계** | **400** | **400** | 선택 원장 분모이며 전체 기본 키맵 분모가 아님 |

원장의 옛 명령명을 현재 키의 동작 경로로 바꿔 확인한 행은 **15개**다. [앞선 9행 목록](keymap-source-drift-084.md)에 추가로 I126 `Alt+3`(Find 도구창), I138 `Ctrl+Alt+Shift+N`(Symbols 검색), I172 `Alt+5`(Debug 도구창), I183 `Ctrl+K`(Commit), I189 `Alt+9`(VCS Log), I190 `Alt+0`(Commit 도구창)을 찾았다. 변경된 명령명은 스냅샷 행의 `ledgerCommand`와 `expectedCurrentCommands`에 나란히 남겼다. 0.83→현재 소스에서 추가된 `Ctrl+Alt+C` Extract Constant는 이 선택 400행 밖이어서 두 열의 수가 같다.

15행을 [공식 IDEA Windows 키맵](https://www.jetbrains.com/help/idea/reference-keymap-win-default.html?keymap=primary_default_for_windows)과 [공식 DataGrip Windows 키맵](https://www.jetbrains.com/help/datagrip/reference-keymap-win-default.html?keymap=primary_default_for_windows)의 작업명으로 다시 확인했다. 현재 Desktop 키 선언은 모두 원장의 작업에 해당하는 명령 또는 도구창을 가리킨다. Desktop 명령은 `desktop/workbench/rocketbrainTitlebar.ts`, VCS 명령은 `src/vcs/git-tool-windows-vscode.js`, 도구창은 `package.json`의 기여 항목에서 소스 등록을 확인했다. 따라서 이 15개는 **끊어진 키가 아니라 원장의 오래된 명령 ID**다. 이번 감사에서 이 키들의 바인딩은 변경하지 않았다.

같은 `rocketbrain.desktop.searchEverywhereDialog` 명령을 쓰는 I136·D132 `Ctrl+Shift+N`과 I138 `Ctrl+Alt+Shift+N`은 명령 ID만 같으면 서로 바뀐 화면을 놓칠 수 있다. 현재 감사는 `commandArgs.tab`까지 비교해 각각 `files`·`symbols`를 요구한다. 기본·컴파일된 키 프로필도 두 인자를 시험한다. 이 역시 소스 경로 검사이며 실제 검색 결과나 원본과 같은 팝업 동작의 검증은 아니다.

**현재 설치본에서 400행의 키 입력·화면·결과를 다시 확인한 수는 0/400, 원본 제품과 같은 조건으로 대조한 수는 0/400이다.** 원장의 과거 `linked: 400`과 `windowsVerified: 400`은 현재 설치본 검증률이 아니다. 정적 스냅샷은 문맥의 상호 배타성, 기본 Code OSS 키의 최종 우선순위, 명령 실행 후 화면과 결과를 보증하지 않는다. 전체 IntelliJ/DataGrip 기본 Keymap 항목 수 역시 아직 열거되지 않았다.

재생성: `node scripts/audit-current-keymap-086.mjs --baseline`과 `node scripts/audit-current-keymap-086.mjs`. 변경 확인: 두 명령에 각각 `--check`를 더한다. 이 명령들은 앱을 실행하거나 키를 누르지 않는다.
