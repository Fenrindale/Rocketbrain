# Windows 키맵의 화면별 누락 감사 (2026-12-06 갱신)

IntelliJ IDEA와 DataGrip 2026.3의 공식 Windows [IDEA 요약표](https://www.jetbrains.com/help/idea/2026.3/reference-keymap-win-default.html?keymap=primary_default_for_windows) · [DataGrip 요약표](https://www.jetbrains.com/help/datagrip/2026.3/reference-keymap-win-default.html?keymap=primary_default_for_windows)는 단축키 전체를 각 앱의 **Settings > Keymap**에서 찾으라고 안내한다. 기존 400개는 두 요약표에서 선정한 입력·동작 쌍이다. 설치본의 기본 Keymap 전체 목록을 직접 열거하지 않았으므로 **전체 분모와 완료율은 미확정**이다.

[기계 판독 대조표](keymap-context-gap-20261203.json)는 기존 [400개 현재 감사](keymap-current-audit-20261202.json), [요약표 밖 공식 문서 후보 34개](keymap-complete-scope-audit-20261202.json), [화면별 추가 입력 9개](keymap-scope-followup-20261202.md)를 서로 다른 집합으로 유지한다. 같은 물리 키라도 편집기·프로젝트 트리·DB 탐색기·그리드·Settings에서 동작이 달라지므로 400+34+9를 전체 키맵 분모로 더하지 않는다. 요약표 400개에는 과거 버전의 연결·증거 기록이 있으나 이 감사의 동일 조건 설치본 전체 재생 결과는 **0/400**이다.

## 현재 소스 판정

34개 문서 후보 중 **16개**는 대상 화면의 제한된 범위에서 소유 입력 경로를 확인했다. 기존 감사의 8개에 더해, 소스에 이미 있던 Java 테스트 실행 `Ctrl+Shift+F10`의 **Java 편집기** 경로와 DataGrip DDL 복사·콘솔, 강제 새로고침, 데이터 소스 복제의 **선택된 소스·테이블** 경로 다섯 개를 찾아 원장의 오래된 판정을 고쳤다. 이 다섯 개는 새 구현으로 세지 않는다. 0.50에서는 공식 [IntelliJ 타입·호출 계층](https://www.jetbrains.com/help/idea/2026.3/viewing-structure-and-hierarchy-of-the-source-code.html?keymap=primary_default_for_windows)의 `Ctrl+H`, `Ctrl+Alt+H`를 기존 Java 계층 명령에 **포커스된 Java 파일 편집기**에서만 연결했다. [Desktop 기본 키](../desktop/keyboard-defaults.cjs)의 모드·언어·신뢰·프로젝트 가드가 적용된다. `Ctrl+Alt+C` Extract Constant도 현재 선택된 수정 가능한 Java 편집기 문맥의 소스 경로를 확인했으며, 원본·설치본 팝업과 결과는 검증하지 않았다.

남은 **18개**는 조사한 Desktop 기본 키·확장 키·결과 웹뷰에서 대상 화면 동작의 명시 경로를 찾지 못했다. 두 새 계층 키도 원본의 Project 트리 선택이나 Hierarchy 도구창 배치·탭·범위를 구현했다는 뜻은 아니다. Java 테스트 키는 Structure·Project 선택이 빠졌고, DDL 콘솔 키는 테이블에 한정된다. 공식 [DataGrip Database Explorer](https://www.jetbrains.com/help/datagrip/2026.3/database-explorer.html?keymap=primary_default_for_windows)는 DDL 콘솔을 소스와 하위 요소에 허용하지만, [원본 직접 입력](datagrip-db-keys-cli-observation-20261203.md)에서 소스 선택 키는 눈에 보이는 변화가 없었다. 그 조건을 확인하기 전까지 소스 범위로 넓히지 않았다. **소스 경로 존재는 설치본 입력 성공이나 원본 동등성 판정이 아니다.**

추가 9개 화면별 입력 중 **8개**는 제한된 소스 경로를 확인했다. 그리드의 Alt+Insert 행 추가와 Enter 셀 편집에 더해, [IDEA Keymap Settings](https://www.jetbrains.com/help/idea/2026.3/settings-keymap.html) · [DataGrip Keymap Settings](https://www.jetbrains.com/help/datagrip/2026.3/settings-keymap.html)의 `Ctrl+NumPad +` 전체 펼침, `Ctrl+NumPad -` 전체 접힘, 선택 액션 `Enter` 단축키 편집을 Keymap 트리에 연결했다. 두 제품 모드의 키 입력·트리 상태·편집 취소를 headless 회귀 시험으로 확인했다. 원본/설치본 화면과 입력 결과는 아직 비교하지 않았다. 남은 한 개 Ctrl+Alt+Shift+F는 공식 DataGrip 문서가 같은 그리드의 Full-Text Search와 WHERE/ORDER BY 필터 표시를 각각 설명하므로 원본 활성 조건이 미확정이다. 현재 Rocketbrain은 DB 작업공간의 행 검색 하나로 보낸다. 원본에서 선택·초점·필터 표시를 고정해 실제 키 결과를 관찰해야 한다.

34개 후보와 추가 9개에 대해 **이번 감사의 원본 설치본 입력 0건, 현재 Rocketbrain 설치본 재생 0건, 동일 조건 비교 0건**이다. 0.40의 다른 개별 키 시험은 해당 행과 조건이 일치할 때만 별도 증거로 연결한다.

**후속 원본 입력 관찰:** 위 0건은 이 정적 감사와 생성된 JSON의 작성 시점 수치다. 이후 격리 DataGrip 2026.3과 소유 MySQL 8.4 서버에서 KX-D-001·002·006·012 **네 키를 직접 입력**했다. 테이블·소스 DDL 복사, 테이블 DDL 콘솔, 외부 테이블 추가 뒤 Force Refresh, 데이터 소스 복제의 Cancel·Apply 결과를 각각 확인했다. 소스 선택의 DDL 콘솔 입력은 새 탭 등 눈에 보이는 변화가 없었다. 이 기록은 [원본 입력 관찰](datagrip-db-keys-cli-observation-20261203.md)에 있으며, 생성된 정적 감사 JSON의 Rocketbrain 소스 경로 판정이나 Rocketbrain **설치본 검증 수**를 바꾸지 않는다. 원본과 Rocketbrain의 같은 조건 결과 비교는 아직 0건이다.

## 다음 검수

잠금 해제 뒤 원본 IntelliJ에서 Java 파일의 타입·메서드·필드를 선택해 `Ctrl+H`와 `Ctrl+Alt+H`의 화면 위치·계층 전환·뒤로 가기를 Craft Anything CLI로 기록하고, Rocketbrain 설치본에서 같은 입력을 비교한다. 현재 Rocketbrain 명령은 계층 후보를 Quick Pick으로 보여 줄 수 있으므로 원본 Hierarchy 도구창의 배치·탭·범위 동등성은 별개다. Java Project·Structure 선택의 키 라우팅과 DataGrip의 소스·스키마 DDL 범위도 같은 방식으로 분리해 확인한다.

그 다음 소스 작업은 Java Project·Structure에서 테스트 범위 실행과 DataGrip의 두 객체 구조 비교·그리드 집계 복사다. Keymap의 키 동작은 소스와 headless 시험까지만 확인했으므로 원본과 설치본의 같은 조건 입력 비교가 별도로 남는다.

node scripts/build-keymap-context-gap-20261203.mjs --check는 34개 후보·9개 화면 문맥과 현재 소유 입력 경로의 대조표가 소스에 맞는지 확인한다. 원본 제품이나 Rocketbrain 설치본을 누르지는 않는다.
