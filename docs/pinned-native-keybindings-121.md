# Code OSS 기본 키 소스 대조

2026-12-06 갱신. Rocketbrain이 고정한 Code OSS `1.143.1` 커밋 `e646868227c3e3a9e3f24277c8c7220be42c0be7`의 Git 객체와 VSCodium `1.143.17232` 배포 ZIP(SHA-256 `a1090868af8ac0ac04c22d79fdd02246fa115a78daf38a741d8db06df1753c1d`)을 확인했다. 패치 전 Workbench 번들 SHA-256도 잠금값 `8d84032a329de378286c48b1524a126eb080b96b45ef5cf300c62f85884a1fd5`와 일치했다. [재현 스크립트](../scripts/audit-pinned-native-keybindings-121.mjs)는 편집기 핵심·단어 이동·클립보드·완성·검색 명령의 고정 소스를 읽고, 컴파일된 기본 키 숫자와 대조한 뒤 Rocketbrain의 기본 키 필터에 각 native 후보를 넣는다. [62행 근거](pinned-native-keybindings-121.json)에 소스 줄과 조건을 남겼다.

| 종전 보존 규칙만 확인한 62행 | 현재 정적 판정 |
| --- | ---: |
| 실제 기본 키 선언과 명령·키가 일치 | 58 |
| 원장 명령과 해당 키의 native 기본 명령이 다름 | 4 |
| 기본 키 할당 조사 대기 | 0 |

이번에 대조한 18행은 두 제품에 공통인 다음 9개 명령이다. 표의 숫자는 패치 전 Workbench의 기본 키 등록 숫자이며 [Code OSS 키 코드](pinned-native-keybindings-121.json)의 비트 계산과 일치한다. `FIND_IDS` 이름은 고정 `findModel.ts`의 실제 명령 문자열까지 확인했다.

| 키 | 등록 소스 | 컴파일된 기본 키 | 기본 가중치와 조건 |
| --- | --- | ---: | --- |
| `Ctrl+X` | `clipboard.ts:42` | 2102 | 100, native 데스크톱 |
| `Ctrl+C` | `clipboard.ts:79` | 2081 | 100, native 데스크톱 |
| `Ctrl+V` | `clipboard.ts:119` | 2100 | 100, native 데스크톱 |
| `Ctrl+Z` | `editorExtensions.ts:647` | 2104 | 0, 전역 |
| `Ctrl+A` | `editorExtensions.ts:703` | 2079 | 0, 전역 |
| `Ctrl+Space` | `suggestController.ts:802` | 2058 | 100, 편집기 입력·쓰기 가능·완성 제공자·팝업 숨김 |
| `F3` | `findController.ts:778` | 61 | 100, 편집기 초점 |
| `Shift+F3` | `findController.ts:799` | 1085 | 100, 편집기 초점 |
| `Ctrl+F3` | `findController.ts:968` | 2109 | 100, 편집기 초점 |

`Ctrl+X/C`의 Rocketbrain 클립보드 기록 래퍼는 실제 native 클립보드 명령을 호출한다. 이 두 래퍼는 종전 가중치 0으로 native 100에 밀렸으므로 Windows의 IDEA·DataGrip 편집기 문맥에서만 101로 높였다. Java `Ctrl+Space` 완성 주기는 native 기본 완성 100과 팝업 상세 명령 190에 밀렸으므로 IDEA의 신뢰된 Java 파일 편집기에만 191로 높였다. 두 제품의 다른 입력에서는 고정 native 명령이 남는다. [키패치 소스](../desktop/keyboard-defaults.cjs)와 [집중 테스트](../test/desktop-keyboard-defaults.test.js)가 이 조건과 우선순위를 검사한다.

일치한 나머지 행은 편집기 초점 등의 조건 아래 기본 키가 등록된다. `Tab`과 `Shift+Tab`은 편집 가능하고 Tab이 초점을 이동하지 않는 조건이 추가된다. 단어 이동 기본 키는 Windows 접근성 모드에서 비활성화된다. 현재 Rocketbrain 소스는 아래 네 물리 키에 각각 한 개의 제품 모드·편집기 전용 바인딩을 추가한다. 고정 Code OSS 기본 키는 일반 입력 필드와 반대 제품 모드에 남는다. Code OSS 내부의 다른 문맥, 추가 확장, 사용자 키맵의 최종 우선순위는 아직 판정하지 않았다.

| 행 | 원장 명령·동작 | 고정 Code OSS의 해당 키 기본 명령·동작 |
| --- | --- | --- |
| I043 `Ctrl+Left` | `cursorWordStartLeft`·`WordStart` | `cursorWordLeft`·`WordStartFast` |
| I061 `Ctrl+Shift+Left` | `cursorWordStartLeftSelect`·`WordStart` | `cursorWordLeftSelect`·`WordStartFast` |
| D041 `Ctrl+Right` | `cursorWordRight`·`WordEnd` | `cursorWordEndRight`·`WordEnd` |
| D059 `Ctrl+Shift+Right` | `cursorWordRightSelect`·`WordEnd` | `cursorWordEndRightSelect`·`WordEnd` |

첫 두 행의 `WordStartFast`는 한 글자 구분자를 건너뛸 수 있어 `WordStart`와 실제 커서 위치가 달라질 수 있다. 뒤의 두 행은 명령 ID가 다르지만 고정 소스에서 모두 `WordEnd`를 사용한다. 원본 제품의 단어 이동과 같은지는 같은 텍스트·설정·입력으로 비교해야 한다. 이번 검사는 GUI를 열거나 키를 누르지 않았고, 원본·현행 설치본의 같은 조건 수락은 계속 **0/400**이다.

[Desktop 키 소스](../desktop/keyboard-defaults.cjs)는 IntelliJ 편집기의 두 왼쪽 키를 `cursorWordStartLeft` 계열에, DataGrip 편집기의 두 오른쪽 키를 `cursorWordRight` 계열에 연결했다. 네 바인딩의 선언 가중치 101은 고정 Code OSS `EditorContrib` 100보다 높고, Windows 접근성 모드에서는 비활성화된다. [현재 소스 대조](keymap-source-snapshot-086.json)는 53행을 native 기본 키, 5행을 제품 문맥의 상위 바인딩, 4행을 기존 단어 이동 상위 바인딩으로 분류한다. 남은 `native-command-retained-key-unverified` 행은 18→0이다. 실제 설치본의 입력·결과와 원본 제품의 동작을 대조하기 전에는 동등성으로 세지 않는다.

재현: `node scripts/audit-pinned-native-keybindings-121.mjs --source-git <Code OSS 커밋이 있는 Git 저장소> --archive <고정 VSCodium ZIP> --bundle <패치 전 Workbench JS> --check`. 이어 `node scripts/audit-current-keymap-086.mjs --check`로 400행 분류를 확인한다.
