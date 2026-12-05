# Code OSS 기본 키 소스 대조

2026-12-05. Rocketbrain이 고정한 Code OSS `1.143.1` 커밋 `e646868227c3e3a9e3f24277c8c7220be42c0be7`의 Git 객체와 VSCodium `1.143.17232` 배포 ZIP(SHA-256 `a1090868af8ac0ac04c22d79fdd02246fa115a78daf38a741d8db06df1753c1d`)을 확인했다. 패치 전 Workbench 번들 SHA-256도 잠금값 `8d84032a329de378286c48b1524a126eb080b96b45ef5cf300c62f85884a1fd5`와 일치했다. [재현 스크립트](../scripts/audit-pinned-native-keybindings-121.mjs)는 편집기 핵심 명령·단어 이동·키 등록 정렬의 고정 소스를 읽고, 컴파일된 기본 키 숫자와 대조한 뒤 Rocketbrain의 기본 키 필터에 각 native 후보를 넣는다. [44행 근거](pinned-native-keybindings-121.json)에 소스 줄과 조건을 남겼다.

| 종전 보존 규칙만 확인한 62행 | 현재 정적 판정 |
| --- | ---: |
| 실제 기본 키 선언과 명령·키가 일치 | 40 |
| 원장 명령과 해당 키의 native 기본 명령이 다름 | 4 |
| 기본 키 할당·우선순위 조사 대기 | 18 |

일치한 40행은 편집기 초점 등의 조건 아래 기본 키가 등록된다. `Tab`과 `Shift+Tab`은 편집 가능하고 Tab이 초점을 이동하지 않는 조건이 추가된다. 단어 이동 기본 키는 Windows 접근성 모드에서 비활성화되는 조건을 갖는다. 이 40행과 불일치 4행에서 Rocketbrain이 **같은 키를 새로 주입하지 않는 것**까지 확인했다. Code OSS 내부의 다른 문맥, 추가 확장, 사용자 키맵의 최종 우선순위는 아직 판정하지 않았다.

| 행 | 원장 명령·동작 | 고정 Code OSS의 해당 키 기본 명령·동작 |
| --- | --- | --- |
| I043 `Ctrl+Left` | `cursorWordStartLeft`·`WordStart` | `cursorWordLeft`·`WordStartFast` |
| I061 `Ctrl+Shift+Left` | `cursorWordStartLeftSelect`·`WordStart` | `cursorWordLeftSelect`·`WordStartFast` |
| D041 `Ctrl+Right` | `cursorWordRight`·`WordEnd` | `cursorWordEndRight`·`WordEnd` |
| D059 `Ctrl+Shift+Right` | `cursorWordRightSelect`·`WordEnd` | `cursorWordEndRightSelect`·`WordEnd` |

첫 두 행의 `WordStartFast`는 한 글자 구분자를 건너뛸 수 있어 `WordStart`와 실제 커서 위치가 달라질 수 있다. 뒤의 두 행은 명령 ID가 다르지만 고정 소스에서 모두 `WordEnd`를 사용한다. 원본 제품의 단어 이동과 같은지는 같은 텍스트·설정·입력으로 비교해야 한다. 이번 검사는 GUI를 열거나 키를 누르지 않았고, 원본·현행 설치본의 같은 조건 수락은 계속 **0/400**이다.

원장의 `WordStart` 계약을 채택한다면 IntelliJ 편집기 문맥에만 `Ctrl+Left`와 `Ctrl+Shift+Left`를 해당 명령으로 연결하고, Code OSS `EditorContrib` 가중치 100보다 우선하도록 검토해야 한다. DataGrip의 두 `WordEnd` 행은 명령 ID와 실제 이동 결과를 분리해 검토한다. 원본 행동 수락 전에는 어느 쪽도 완료로 세지 않는다.

재현: `node scripts/audit-pinned-native-keybindings-121.mjs --source-git <Code OSS 커밋이 있는 Git 저장소> --archive <고정 VSCodium ZIP> --bundle <패치 전 Workbench JS> --check`. 이어 `node scripts/audit-current-keymap-086.mjs --check`로 400행 분류를 확인한다.
