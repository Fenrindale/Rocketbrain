# 선택한 Windows 키맵 400행 현재 소스 대조

2026-12-06 현재 소스 재대조. [과거 400행 원장](windows-keymap-audit.json)의 IDEA 206행과 DataGrip 194행을 `desktop/keyboard-defaults.cjs`, `desktop/editor-input.cjs`, `desktop/patch-workbench.cjs` 및 현재 `package.json`에 대조했다. 기본 Code OSS 입력 44행은 [고정 1.143.1 소스·배포 ZIP 검사](pinned-native-keybindings-121.md)를 추가했다. [재현 스크립트](../scripts/audit-current-keymap-086.mjs)는 0.83 기준 커밋과 현재 소스에서 각각 400행을 다시 계산한다. 행별 결과는 [0.83 스냅샷](keymap-source-snapshot-083.json)과 [현재 소스 스냅샷](keymap-source-snapshot-086.json)에 있다.

| 정적 분류 | 0.83 기준 | 현재 소스 | 해석 |
| --- | ---: | ---: | --- |
| Desktop에서 같은 키·명령 선언 확인 | 318 | 318 | 현재 조건 문자열의 해당 제품 경로를 찾음 |
| Desktop 숫자 0–9 키 계열 선언 | 4 | 4 | 각 행의 열 개 키·명령을 확인 |
| Desktop 더블 Ctrl 제스처 조건 선언 | 4 | 4 | 입력 패치·문맥 가드 존재, 실제 입력 결과 미확인 |
| 확장 키 선언을 Desktop 필터가 보존 | 4 | 4 | 실제 manifest 항목을 필터에 통과시킴 |
| 마우스 제스처 입력 패치 존재 | 8 | 8 | 설치본 포인터 결과 미확인 |
| Code OSS 기본 명령 보존 규칙만 확인 | 62 | 18 | 실제 기본 키 할당·우선순위 미확인 |
| 고정 Code OSS 소스에서 조건부 기본 키 선언 확인 | 0 | 40 | 편집기 초점 등 조건이 충족되어야 함; 실제 입력·최종 우선순위 미확인 |
| 고정 Code OSS 소스에서 원장 명령과 기본 키 등록 차이 확인 | 0 | 4 | 같은 키는 다른 native 명령에 선언됨; 현행 결과는 미확인 |
| **합계** | **400** | **400** | 선택 원장 분모이며 전체 기본 키맵 분모가 아님 |

원장의 옛 명령명과 현재 키 경로가 다른 행은 **18개**다. 이전 15행에 I100 `Ctrl+Q`의 문서 팝업 명령, I133 `Ctrl+Shift+F`와 I134 `Ctrl+Shift+R`의 IntelliJ 모드 검색·바꾸기 대화상자 명령이 더해졌다. 변경된 명령명은 스냅샷 행의 `ledgerCommand`와 `expectedCurrentCommands`에 나란히 남겼다. 0.83→현재 소스에서 추가된 `Ctrl+Alt+C` Extract Constant는 이 선택 400행 밖이다.

현재 Desktop의 18행 명령 경로는 원장의 작업 이름과 대응한다. 다만 명령 선언과 내부 호출은 팝업 위치·초점·결과까지 보증하지 않는다. 이 감사에서 바인딩을 변경하지 않았다.

같은 `rocketbrain.desktop.searchEverywhereDialog` 명령을 쓰는 I136·D132 `Ctrl+Shift+N`과 I138 `Ctrl+Alt+Shift+N`은 명령 ID만 같으면 서로 바뀐 화면을 놓칠 수 있다. 현재 감사는 `commandArgs.tab`까지 비교해 각각 `files`·`symbols`를 요구한다. 기본·컴파일된 키 프로필도 두 인자를 시험한다. 이 역시 소스 경로 검사이며 실제 검색 결과나 원본과 같은 팝업 동작의 검증은 아니다.

**현재 설치본에서 400행의 키 입력·화면·결과를 다시 확인한 수는 0/400, 원본 제품과 같은 조건으로 대조한 수는 0/400이다.** 원장의 과거 `linked: 400`과 `windowsVerified: 400`은 현재 설치본 검증률이 아니다. 고정 Code OSS 소스에서 40행의 기본 키 등록과 Rocketbrain의 같은 키 주입 부재를 확인했지만, 다른 native·확장 문맥의 최종 우선순위는 미확인이다. 네 행은 원장 명령과 실제 native 기본 키 명령이 달라 별도 명령 연결 또는 의미 검토가 필요하다. 전체 IntelliJ/DataGrip 기본 Keymap 항목 수 역시 아직 열거되지 않았다.

재생성: `node scripts/audit-current-keymap-086.mjs --baseline`과 `node scripts/audit-current-keymap-086.mjs`. 변경 확인: 두 명령에 각각 `--check`를 더한다. 이 명령들은 앱을 실행하거나 키를 누르지 않는다.
