# Windows 키맵의 화면별 누락 감사 (2026-12-03)

IntelliJ IDEA와 DataGrip 2026.3의 공식 Windows [IDEA 요약표](https://www.jetbrains.com/help/idea/2026.3/reference-keymap-win-default.html?keymap=primary_default_for_windows) · [DataGrip 요약표](https://www.jetbrains.com/help/datagrip/2026.3/reference-keymap-win-default.html?keymap=primary_default_for_windows)는 단축키 전체를 각 앱의 **Settings > Keymap**에서 찾으라고 안내한다. 기존 400개는 두 요약표에서 선정한 입력·동작 쌍이다. 설치본의 기본 Keymap 전체 목록을 직접 열거하지 않았으므로 **전체 분모와 완료율은 미확정**이다.

[기계 판독 대조표](keymap-context-gap-20261203.json)는 기존 [400개 현재 감사](keymap-current-audit-20261202.json), [요약표 밖 공식 문서 후보 34개](keymap-complete-scope-audit-20261202.json), [화면별 추가 입력 9개](keymap-scope-followup-20261202.md)를 서로 다른 집합으로 유지한다. 같은 물리 키라도 편집기·프로젝트 트리·DB 탐색기·그리드·Settings에서 동작이 달라지므로 400+34+9를 전체 키맵 분모로 더하지 않는다. 요약표 400개에는 과거 버전의 연결·증거 기록이 있으나 현재 0.40 후보 설치본에서 400개 전부를 다시 누른 결과는 **0/400**이다.

## 현재 소스 판정

34개 문서 후보 중 **8개**는 대상 화면의 소유 입력 경로를 확인했다. DataGrip 다이어그램 두 키는 확장 키 등록, 그리드의 행 삭제·페이지 이동·관련 행 열기 다섯 키는 [결과 웹뷰](../src/ui/results.js), 화면 전환 메뉴 한 키는 [Desktop 기본 키](../desktop/keyboard-defaults.cjs)에 있다. 이 중 다이어그램은 현재 연결된 MySQL 계열 탐색기에 한정되고 그리드 키는 포커스·편집 가능·페이지·관련 행 조건에 따라 실행된다. **소스 경로 존재는 설치본 입력 성공이나 원본 동등성 판정이 아니다.**

나머지 **26개**는 조사한 Desktop 기본 키·확장 키·결과 웹뷰에서 대상 화면 동작의 명시 경로를 찾지 못했다. 같은 키가 다른 동작에 배정된 경우도 있다. 예를 들어 공식 [테스트 직접 실행](https://www.jetbrains.com/help/idea/2026.3/performing-tests.html?keymap=primary_default_for_windows)의 Ctrl+Shift+F10은 현재 Database 탐색기 콘솔 선택에만 명시돼 있다. Ctrl+D는 편집기 복제·비교·DB 콘솔 복제에 연결돼 있지만, 원본 DataGrip의 데이터 소스 복제는 DB 탐색기 컨텍스트 메뉴에만 있다. 이 26개는 **조사한 자체 입력 경로의 공백**이며 Code OSS에서 보존된 모든 기본 명령의 부재를 증명하지 않는다.

추가 9개 화면별 입력 중 그리드의 Alt+Insert 행 추가와 Enter 셀 편집은 웹뷰 입력 경로를 확인했다. 나머지 6개는 [IDEA Keymap Settings](https://www.jetbrains.com/help/idea/2026.3/settings-keymap.html) · [DataGrip Keymap Settings](https://www.jetbrains.com/help/datagrip/2026.3/settings-keymap.html)에서 트리 펼침·접힘·단축키 편집인데 현재 기능하는 Keymap 설정 페이지가 없어 화면 경로가 없다. 한 개 Ctrl+Alt+Shift+F는 공식 DataGrip 문서가 같은 그리드의 Full-Text Search와 WHERE/ORDER BY 필터 표시를 각각 설명하므로 원본 활성 조건이 미확정이다. 현재 Rocketbrain은 DB 작업공간의 행 검색 하나로 보낸다. 원본에서 선택·초점·필터 표시를 고정해 실제 키 결과를 관찰해야 한다.

34개 후보와 추가 9개에 대해 **이번 감사의 원본 설치본 입력 0건, 현재 Rocketbrain 설치본 재생 0건, 동일 조건 비교 0건**이다. 0.40의 다른 개별 키 시험은 해당 행과 조건이 일치할 때만 별도 증거로 연결한다.

**후속 원본 입력 관찰:** 위 0건은 이 정적 감사와 생성된 JSON의 작성 시점 수치다. 이후 격리 DataGrip 2026.3과 소유 MySQL 8.4 서버에서 KX-D-001·002·006·012 **네 키를 직접 입력**했다. 테이블·소스 DDL 복사, 테이블 DDL 콘솔, 외부 테이블 추가 뒤 Force Refresh, 데이터 소스 복제의 Cancel·Apply 결과를 각각 확인했다. 소스 선택의 DDL 콘솔 입력은 새 탭 등 눈에 보이는 변화가 없었다. 이 기록은 [원본 입력 관찰](datagrip-db-keys-cli-observation-20261203.md)에 있으며, 생성된 정적 감사 JSON의 Rocketbrain 소스 경로 판정이나 Rocketbrain **설치본 검증 수**를 바꾸지 않는다. 원본과 Rocketbrain의 같은 조건 결과 비교는 아직 0건이다.

## 0.41 우선 구현 5개

| ID | 키·원본 화면 | 현재 활용 가능한 소스와 필요한 구현 | 설치본 수락 기준 |
| --- | --- | --- | --- |
| KX-I-006 | Ctrl+Shift+F10, Java 테스트 클래스·메서드·Project 선택 | 기존 Java 테스트 러너와 Project 선택 모델을 연결해 선택 범위의 JUnit/TestNG 테스트를 실행한다. 현재 같은 키의 DB 콘솔 동작과 모드·포커스로 분리한다. | 원본과 같은 클래스·메서드·폴더에서 실행 범위, 임시 실행 구성, 결과 창을 비교한다. |
| KX-D-001 | Ctrl+Alt+Shift+G, DB 탐색기의 소스·객체 | 기존 DDL 내보내기 자료를 선택 개체 범위에 맞게 생성하고 클립보드에 복사한다. 파일 저장 명령과 결과를 구분한다. | 선택 테이블·스키마의 생성 SQL, 클립보드 내용과 오류를 비교한다. |
| KX-D-002 | Ctrl+Alt+Shift+B, 같은 DB 탐색기 | 같은 DDL 선택 결과를 새 Query Console에 넣고 초점을 옮긴다. 연결·콘솔 선택과 데이터 변경은 별도 단계로 둔다. | 원본과 같은 SQL 텍스트, 콘솔 위치·초점·취소 결과를 비교한다. |
| KX-D-006 | Ctrl+Shift+F5, DB 탐색기의 데이터 소스 | 현재 일반 Refresh는 증분 메타데이터 경로다. Force Refresh의 캐시 무효화·전체 재탐색·진행 및 실패 상태를 별도 명령으로 구현한다. | 동일 소스에서 일반 Refresh와 Force Refresh의 관찰 가능한 차이·완료 상태를 비교한다. |
| KX-D-012 | Ctrl+D, DB 탐색기의 단일 데이터 소스 | 기존 데이터 소스 복제 명령을 해당 트리 포커스에 연결한다. 편집기 텍스트 복제·DB 콘솔 복제·두 객체 구조 비교와 조건을 분리한다. | 원본과 같은 단일 선택에서 이름·연결 정보·비밀번호 보관·중복 취소 결과를 비교한다. |

이 순서는 실제 화면에 이미 있는 명령을 먼저 사용하면서 입력 조건과 결과를 완성하기 위한 것이다. 그 다음은 F5 테이블 복사, Ctrl+D 두 객체 구조 비교, F4 URL·파일 열기, 그리드 집계 복사, Settings > Keymap 편집 흐름이다. 연결 선언만 추가하고 원본에서 열리는 화면과 결과를 생략하면 완료로 판정하지 않는다.

node scripts/build-keymap-context-gap-20261203.mjs --check는 34개 후보·9개 화면 문맥과 현재 소유 입력 경로의 대조표가 소스에 맞는지 확인한다. 원본 제품이나 Rocketbrain 설치본을 누르지는 않는다.
