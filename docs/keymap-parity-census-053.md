# Windows 키맵 현재 검증 경계

2026-12-06 소스 경로 재대조. [공식 IntelliJ Windows 요약표](https://www.jetbrains.com/help/idea/2026.3/reference-keymap-win-default.html?keymap=primary_default_for_windows)와 [공식 DataGrip Windows 요약표](https://www.jetbrains.com/help/datagrip/2026.3/reference-keymap-win-default.html?keymap=primary_default_for_windows)에서 선택한 입력·동작은 IDEA **206쌍**, DataGrip **194쌍**, 합계 **400쌍**이다. 공식 문서는 각 앱의 Settings > Keymap에서 전체 단축키를 찾도록 안내한다. 따라서 400은 전체 기본 키맵의 분모가 아니다. [현재 소스의 400행 전수 대조](keymap-source-snapshot-086.md)는 설치본 키 입력 수락과 분리한다.

| 집합 | 현재 근거 | 원본과 현재 설치 후보의 같은 조건 입력·결과 |
| --- | --- | ---: |
| 선택한 공식 요약표 400쌍 | 과거 버전의 소스 연결·설치본 개별 기록 400개. 현재 소스의 키 선언 검사는 결과 화면까지 증명하지 않는다. | 0/400 |
| 요약표 밖 공식 후보 34개 | 대상 문맥의 제한 소스 경로 16개, 조사한 경로에 없음 18개. | 0 |
| 추가 화면 입력 9개 | 그리드의 제한 경로 2개, Keymap 설정 화면은 있으나 해당 물리 키 경로가 없는 6개, 공식 문서의 필터/검색 문맥이 충돌하는 1개. | 0 |

400쌍의 현재 정적 소스 분류는 Desktop의 정확한 키 선언 318개, 확장 선언 4개, 제스처 가드 4개, 숫자 키 계열 4개로 **330개 행**이다. 기본 Code OSS 경로 62개 중 [고정 소스에서 조건부 기본 키 선언 40개, 원장 명령과 기본 키 명령 불일치 4개](pinned-native-keybindings-121.md)를 확인했고, 나머지 18개는 보존 규칙만 확인했다. 마우스 제스처 8개는 입력 패치만 확인했다. 40개도 다른 문맥과의 최종 우선순위나 동작·화면 동등성을 뜻하지 않는다. 400+34+9를 더해 전체 키맵 완료율로 계산하지 않는다. 과거 [0.24 설치 검증](desktop-keymap-0240-verification.json)은 현재 설치본의 원본 동등성 재생이 아니다. 현재 선택 키맵의 **같은 조건 쌍은 0/400**이고, 전체 Keymap 항목의 분모도 미확정이다.

[키맵 문맥 생성기](../scripts/build-keymap-context-gap-20261203.mjs)의 소스 위치와 결과 페이지 입력 마커를 현재 코드에 맞췄다. 과거 원장이 Keymap 설정 페이지 전체를 없다고 분류한 여섯 입력은, 0.45부터 [제한된 설정 페이지](settings-keymap-data-editor-045-source.md)가 있는 현재 소스에 맞춰 **페이지 존재·개별 키 경로 미확인**으로 정정했다. 설치본 키 재생 건수는 올리지 않았다.

[과거 400쌍 원장](windows-keymap-audit.json)과 현 명령 이름이 다른 행은 [전수 소스 대조](keymap-source-snapshot-086.md)에서 **18개**로 확인했다. `Alt+1`의 Project 도구창, `Ctrl+Alt+S`의 Settings 창, `Ctrl+Shift+N`의 Files 검색 등은 현재 키 경로로 이어진다. 이 이름 차이는 키가 끊겼다는 증거가 아니며, 과거 설치 기록을 현재 UI 검증으로 재사용할 근거도 아니다.

다음 원본·설치본 동일 조건 입력은 **Java Ctrl+클릭·Ctrl+B**, Copy와 Extract Constant, Type/Call Hierarchy, 테스트 선택 실행, DataGrip DDL 복사·콘솔·테이블 복제·그리드 집계·구조 비교·Drop, 필터/검색 충돌, Settings > Keymap의 Enter 편집을 우선한다. 활성 편집기·선택·모드·신뢰·팝업 초점·결과 탭을 함께 기록한다.
