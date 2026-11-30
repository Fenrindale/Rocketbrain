# Rocketbrain Desktop Windows 키맵 검수

## 공식 기본 키맵 400개

2026-11-30에 확인한 JetBrains 2026.3 공식 Windows 기본 키맵 표를 기준으로 삼는다. IntelliJ IDEA의 표 234행에서 중복 28행을, DataGrip의 표 220행에서 중복 25행과 기본 키 미지정 1행을 제외했다. 제품별로 동작과 입력 조합을 한 항목으로 센다. 여러 기본 키가 있는 동작은 키마다 세고, 서로 다른 화면에서 같은 키를 사용하는 동작은 각각 센다. 마우스 조합과 키를 두 번 누르는 입력도 공식 표에 포함되면 집계한다. [IntelliJ IDEA Windows 기본 키맵](https://www.jetbrains.com/help/idea/reference-keymap-win-default.html?keymap=primary_default_for_windows) · [DataGrip Windows 기본 키맵](https://www.jetbrains.com/help/datagrip/reference-keymap-win-default.html?keymap=primary_default_for_windows)

| 공식 Windows 기본 키맵 | 전체 | 연결 | 설치본 검증 | 연결 후 설치 검증 대기 | 부분 | 미연결 | 미확인 | 보류 | 연결·판정 남음 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| IntelliJ IDEA | 206 | 101 (49.0%) | 22 (10.7%) | 79 | 11 | 93 | 1 | 0 | 105 |
| DataGrip | 194 | 72 (37.1%) | 3 (1.5%) | 69 | 10 | 110 | 1 | 1 | 122 |
| 합계 | 400 | 173 (43.3%) | 25 (6.3%) | 148 | 21 | 203 | 2 | 1 | 227 |

연결은 Desktop 0.6.0-preview.1의 기본 입력이 해당 동작에 도달하는지 코드와 배포 구성에서 확인한 수다. 설치본 검증은 Windows 설치본에서 같은 입력과 화면의 동작을 확인한 기록이 있는 연결 항목이다. 부분 연결, 미연결, 미확인과 보류를 합쳐 연결·판정이 남은 수를 표시한다. 공개 표에 포함된 Oracle 루틴 디버깅과 에이전트 도구창도 400개 기준에 남겨 둔다. [항목별 키·판정·코드 근거](windows-keymap-audit.json) · [설치본 검증 기록](desktop-keymap-060-verification.json) · [DataGrip 디버거 사용 범위](https://www.jetbrains.com/help/datagrip/debugging-code.html)

## 설치본 검증 범위

0.5.0-preview.1에서 0.6.0-preview.1로 업그레이드한 Windows 설치 기록을 대조했다. IntelliJ 22개는 Java 작업창·편집기·디버거에서, DataGrip 3개는 MySQL 8.4.13과 MariaDB 11.4.8의 SQL 자동완성·도구창 토글·Database Output에서 확인됐다. 동일 릴리스의 VSIX와 설치된 작업창·내장 확장 파일은 기록의 해시와 일치했다. [Windows 설치 검증](desktop-keymap-060-verification.json)

다른 공식 안내의 화면별 입력도 설치본에서 검증한 27개를 부록에 넣었다. IntelliJ의 Ctrl+클릭·Ctrl+N과 DataGrip의 SQL 실행·결과 그리드 제출·소스 연결 해제 등이 여기에 해당한다. DataGrip의 Ctrl+F2로 쿼리 취소와 소스 연결 해제를 확인했고, 공식 기본 표의 실행·디버그 중지는 부분 연결로 집계했다. 이 부록은 400개 표와 별도로 집계한다. [화면별 설치 검증 부록](windows-keymap-audit.json) · [SQL 콘솔](https://www.jetbrains.com/help/datagrip/code-editor.html) · [데이터 편집기](https://www.jetbrains.com/help/datagrip/data-editor-and-viewer.html)

## 다음 작업

1. Java의 변수 추출(Ctrl+Alt+V), 인라인(Ctrl+Alt+N), 이동(F6), 필드 추출(Ctrl+Alt+F)을 기존 리팩터링에 연결한다. 선언과 사용처 사이 이동(Ctrl+B)도 보완한다.
2. DataGrip SQL 편집기에서 Ctrl+B의 사용처 전환을 보완한다. 화면별 부록에서는 탐색기에 해당 개체 표시(Alt+Shift+B), 그리드의 행 이동(Ctrl+G)과 NULL·DEFAULT 입력(Ctrl+Alt+N/D)을 진행한다. 같은 키가 다른 화면의 동작을 호출하는지 MySQL과 MariaDB에서 확인한다. [SQL 탐색](https://www.jetbrains.com/help/datagrip/code-editor-navigation.html) · [데이터 편집기](https://www.jetbrains.com/help/datagrip/data-editor-and-viewer.html)
3. 이미 연결된 Java 이름 바꾸기(Shift+F6), 편집기 찾기(Ctrl+F), 공통 검색·도구창 키부터 Windows 설치본에서 직접 눌러 확인한다. 키 추가와 설치 검증의 결과는 같은 400개 ID에 기록한다.

## 이전 릴리스의 우선 작업 목록

0.6.0-preview.1까지 사용한 72개 우선 목록은 아래에 보존한다. 100%는 당시 이 목록의 연결률이다. 기존과 신규는 해당 릴리스에서 연결한 시점을 나타낸다. [Desktop 기본 키](../desktop/keyboard-defaults.cjs) · [내장 확장 키와 조건](../desktop/extension-profile.cjs) · [결과 그리드 입력](../src/ui/results.js)

| 영역 | 검수 항목 | 기존 | 신규 | 후속 |
| --- | ---: | ---: | ---: | ---: |
| 공통 작업창과 편집기 | 12 | 12 | 0 | 0 |
| Java 편집기와 디버거 | 25 | 22 | 3 | 0 |
| DB 탐색기와 SQL 콘솔 | 19 | 19 | 0 | 0 |
| DB 결과 그리드 | 16 | 16 | 0 | 0 |
| 합계 | 72 | 69 | 3 | 0 |

목록 연결률은 0.2.0-preview.4 **59/69 (85.5%)**, 0.3.0-preview.1 **62/69 (89.9%)**, 0.4.0-preview.1 **65/69 (94.2%)**, 0.5.0-preview.1 **69/69 (100%)**, 0.6.0-preview.1 **72/72 (100%)**다. [Desktop 기본 키](../desktop/keyboard-defaults.cjs) · [내장 확장 키와 조건](../desktop/extension-profile.cjs) · [결과 그리드 입력](../src/ui/results.js)

0.2.0-preview.4 Windows 설치본에서 확인한 Maven Java 디버거와 MySQL 8.4.13, MariaDB 11.4.8 입력 이력을 보존한다. [0.2.0-preview.4 설치본 검증](desktop-keymap-verification.json)

0.3.0-preview.1 Windows 설치본에서 세 신규 경로를 직접 실행했다. 두 DB에서 스키마를 명시한 테이블 참조를 열고 그리드에서 실행 중인 문장을 취소했다. JDT 디버거에서는 소스의 여러 호출 중 문자열 오버로드를 고른 뒤 해당 프레임의 실행 줄을 확인했다. [0.3.0-preview.1 설치본 검증](desktop-keymap-030-verification.json)

0.4.0-preview.1은 두 모드의 도구창 숨기기·복원, 저장 데이터 소스의 연결 해제, Java 강제 진입을 추가했다. [0.4.0-preview.1 설치본 검증](desktop-keymap-040-verification.json)

0.5.0-preview.1에서 Run Anything, DB 행 검색, Database Output, 결과 그리드의 제출·커밋을 추가했다. [0.5.0-preview.1 설치본 검증](desktop-keymap-050-verification.json)

0.6.0-preview.1에 Java 메서드 추출과 다음·이전 메서드 이동을 추가했다. DB에서는 SQL 자동완성, 탐색기, 결과 그리드와 내부 입력 창의 키 충돌을 확인했다. [0.6.0-preview.1 Windows 실행 검증](desktop-keymap-060-verification.json)

## 공통 작업창과 편집기

| ID | 화면 | 공식 키 | 동작 | 상태 |
| --- | --- | --- | --- | --- |
| W01 | 작업창 | `Shift` 두 번 | 통합 검색 | 기존 |
| W02 | 작업창 | `Ctrl+Shift+A` | 동작 검색 | 기존 |
| W03 | 작업창 | `Ctrl+Shift+N` | 파일 검색 | 기존 |
| W04 | 작업창 | `Ctrl+E` | 최근 작업 파일 | 기존 |
| W05 | 작업창 | `Ctrl+Alt+S` | 설정 열기 | 기존 |
| W06 | 텍스트 편집기 | `Ctrl+F` | 현재 문서 검색 | 기존 |
| W07 | 텍스트 편집기 | `Ctrl+Alt+L` | 언어 도구가 제공하는 서식 적용 | 기존 |
| W08 | 텍스트 편집기 | `Ctrl+Alt+I` | 선택한 줄 들여쓰기 정리 | 기존 |
| W09 | 작업창 | `Ctrl+Shift+Backspace` | 마지막 편집 위치로 이동 | 기존 |
| W10 | 초점을 둔 도구창 | `Shift+Esc` | 현재 도구창 숨기기 | 기존 |
| W11 | 작업창 | `Ctrl+Shift+F12` | 도구창 모두 숨기기 및 복원 | 기존 |
| W12 | 작업창 | `Alt+F12` | 터미널 열기 및 닫기 | 기존 |

## Java 편집기와 디버거

| ID | 화면 | 공식 키 | 동작 | 상태 |
| --- | --- | --- | --- | --- |
| J01 | Java 편집기 | `Ctrl+클릭` | 선언 열기 | 기존 |
| J02 | Java 편집기 | `Ctrl+B` | 선언 열기 | 기존 |
| J03 | Java 작업창 | `Ctrl+N` | Java 클래스 찾기 | 기존 |
| J04 | Java 편집기 | `Ctrl+F12` | 현재 파일 구조 열기 | 기존 |
| J05 | Java 편집기 | `Alt+F7` | 사용처 찾기 | 기존 |
| J06 | Java 편집기 | `Ctrl+U` | 상위 메서드 열기 | 기존 |
| J07 | Java 소스 편집기 | `Ctrl+Shift+T` | 같은 모듈과 패키지의 대응 테스트로 이동 | 기존 |
| J08 | Java 테스트 편집기 | `Ctrl+Shift+T` | 같은 모듈과 패키지의 테스트 대상으로 이동 | 기존 |
| J09 | 편집 가능한 Java 소스 | `Alt+Insert` | 지원하는 멤버 생성 메뉴 열기 | 기존 |
| J10 | 편집 가능한 Java 소스 | `Ctrl+Alt+Shift+T` | 리팩터링 메뉴 열기 | 기존 |
| J11 | 편집 가능한 Java 소스 | `Ctrl+F6` | 시그니처 변경 | 기존 |
| J12 | Java 프로젝트 | `Ctrl+F9` | 빌드 | 기존 |
| J13 | Maven·Gradle Java 프로젝트 | `Ctrl+Shift+F9` | 정리 후 소스와 테스트 다시 컴파일 | 기존 |
| J14 | Java 프로젝트 | `Shift+F10` | 실행 구성 실행 | 기존 |
| J15 | Java 프로젝트 | `Shift+F9` | 실행 구성 디버그 | 기존 |
| J16 | Java 디버그 도구창 | `Ctrl+Shift+F8` | 브레이크포인트 목록 열기 | 기존 |
| J17 | Java 디버깅 중 | `Ctrl+F2` | 디버그 중지 | 기존 |
| J18 | Java 디버거 일시 중지 | `F9` | 실행 재개 | 기존 |
| J19 | Java 디버거 일시 중지 | `Alt+F8` | 현재 스택 프레임에서 식 평가 | 기존 |
| J20 | Java 디버거 일시 중지 | `Shift+F7` | 중첩 호출에서 선택한 메서드로 들어가기 | 기존 |
| J21 | Java 디버거 일시 중지 | `Alt+Shift+F7` | 이번 스텝에 한해 필터를 무시하고 들어가기 | 기존 |
| J22 | Java 작업창 | `Ctrl` 두 번 | Run Anything에서 Java 실행 구성과 Maven·Gradle 작업 찾기 | 기존 |
| J23 | 선택 영역이 있는 Java 편집기 | `Ctrl+Alt+M` | 선택한 문장을 메서드로 추출하고 변경 검토 | 신규 |
| J24 | Java 편집기 | `Alt+↓` | 같은 파일의 다음 메서드나 생성자로 이동 | 신규 |
| J25 | Java 편집기 | `Alt+↑` | 같은 파일의 이전 메서드나 생성자로 이동 | 신규 |

테스트 이동은 Maven·Gradle 기본 소스 트리와 가져온 프로젝트의 확인된 main/test 루트를 사용한다. 같은 패키지의 대응 타입을 찾고 여러 후보가 있으면 선택 창을 연다. 식 평가는 일시 중지한 Java 세션의 스택 프레임에서 명시적으로 실행한다. [공식 테스트 이동](https://www.jetbrains.com/help/idea/create-tests.html) · [공식 식 평가](https://www.jetbrains.com/help/idea/examining-suspended-program.html) · [테스트 이동 구현](../src/java/test-navigation.js) · [식 평가 구현](../src/java/debug-evaluate.js)

## DB 탐색기와 SQL 콘솔

| ID | 화면 | 공식 키 | 동작 | 상태 |
| --- | --- | --- | --- | --- |
| D01 | 저장 데이터 소스 행 | `F4` | 해당 소스의 콘솔 열기 | 기존 |
| D02 | 활성 DB의 테이블 행 | `F4` | 해당 테이블 데이터 열기 | 기존 |
| D03 | 활성 DB 탐색기 | `Ctrl+F5` | 스키마와 카탈로그 새로고침 | 기존 |
| D04 | 저장 데이터 소스 행 | `Ctrl+Alt+Shift+S` | 해당 소스의 연결 설정 열기 | 기존 |
| D05 | 저장 데이터 소스 행 | `Ctrl+Shift+F10` | 해당 소스의 기존 콘솔 선택 | 기존 |
| D06 | 저장 데이터 소스 행 | `Ctrl+Shift+Q` | 해당 소스의 새 콘솔 만들기 | 기존 |
| D07 | 활성 DB의 테이블 행 | `Ctrl+B` | 초점을 둔 테이블의 DDL 열기 | 기존 |
| D08 | 스키마 카탈로그의 지원 객체 행 | `Ctrl+B` | 초점을 둔 객체의 정의 열기 | 기존 |
| D09 | 활성 DB의 테이블 행 | `Ctrl+F6` | 초점을 둔 테이블의 구조 변경 화면 열기 | 기존 |
| D10 | 활성 DB의 테이블 행 | `Ctrl+Alt+G` | 초점을 둔 테이블의 DDL 생성 화면 열기 | 기존 |
| D11 | 연결된 데이터 소스 행 | `Ctrl+F2` | 선택한 소스의 카탈로그 연결과 콘솔 세션 해제 | 기존 |
| D12 | SQL 편집기 | `Ctrl+Enter` | 현재 문장 실행 | 기존 |
| D13 | SQL 편집기 | `Ctrl+Alt+E` | 최근 쿼리 이력 열기 | 기존 |
| D14 | SQL 편집기의 지원 객체 참조 | `Ctrl+B` | 해당 객체의 정의 열기 | 기존 |
| D15 | SQL 편집기에서 쿼리 실행 중 | `Ctrl+F2` | 현재 쿼리 실행 취소 | 기존 |
| D16 | DB 작업창 | `Ctrl+Alt+Shift+F` | 현재 DB 전체 또는 선택한 테이블·뷰에서 행 값 검색 | 기존 |
| D17 | DB 작업창 | `Alt+4` | 파일 도구창 열기 | 기존 |
| D18 | DB 작업창 | `Alt+8` | Database Output에서 SQL 실행 메시지 열기 | 기존 |
| D19 | 활성 MySQL·MariaDB 연결의 일반 SQL 편집기 | `F4` | 초점을 둔 테이블이나 뷰의 데이터 열기 | 기존 |

`F4`, `Ctrl+B`, `Ctrl+F6`은 초점을 둔 행 또는 편집기에서 그 화면의 작업을 수행한다. DataGrip 2026.3 공식 표는 `Alt+4`를 Files에 배정하고 Database Explorer는 기본 키를 미지정으로 표시한다. [DB 탐색기](https://www.jetbrains.com/help/datagrip/database-explorer.html) · [쿼리 콘솔](https://www.jetbrains.com/help/datagrip/query-consoles.html) · [쿼리 실행](https://www.jetbrains.com/help/datagrip/run-a-query.html)

## DB 결과 그리드

| ID | 화면 | 공식 키 | 동작 | 상태 |
| --- | --- | --- | --- | --- |
| G01 | 편집 가능한 셀 | `Enter` | 현재 셀에서 직접 편집 | 기존 |
| G02 | 결과 셀 | `Shift+Enter` | 별도 값 편집기 열기 | 기존 |
| G03 | 편집 가능한 테이블 데이터 | `Ctrl+Enter` | 현재 변경을 검토하고 제출 | 기존 |
| G04 | 결과 셀 | `Ctrl+F12` | 보이는 열을 고르고 해당 셀로 이동 | 기존 |
| G05 | 결과 셀 | `Ctrl+F` | 현재 로드된 페이지에서 보이는 값 찾기 | 기존 |
| G06 | 수정한 셀 또는 행 | `Ctrl+Alt+Z` | 초점을 둔 셀이나 선택한 행의 로컬 변경 되돌리기 | 기존 |
| G07 | 결과 셀 | `Shift+Space` | 현재 행 선택 | 기존 |
| G08 | 편집 가능한 테이블 데이터 | `Alt+Insert` | 삽입할 행 초안 추가 | 기존 |
| G09 | 편집 가능한 테이블 데이터 | `Alt+Delete` | 현재 행 삭제 초안 표시 | 기존 |
| G10 | 편집 가능한 테이블 데이터 | `Ctrl+Y` | 현재 행 삭제 초안 표시 | 기존 |
| G11 | 외래 키 관련 행을 열 수 있는 셀 | `F4` | 관련 행 열기 | 기존 |
| G12 | 변경 초안이 없는 테이블 데이터 | `Ctrl+F5` | 현재 페이지 다시 불러오기 | 기존 |
| G13 | 페이지 이동이 가능한 테이블 데이터 | `Ctrl+Alt+Up` | 이전 페이지 | 기존 |
| G14 | 페이지 이동이 가능한 테이블 데이터 | `Ctrl+Alt+Down` | 다음 페이지 | 기존 |
| G15 | 실행 중인 결과 탭 | `Ctrl+F2` | 선택한 결과를 실행 중인 SQL 세션 취소 | 기존 |
| G16 | 수동 트랜잭션의 테이블 데이터 | `Ctrl+Alt+Shift+Enter` | SQL 검토를 열고 같은 키로 제출·커밋 | 기존 |

그리드의 `Ctrl+Enter`는 SQL 검토를 연다. 검토 화면에 초점이 있을 때 `Ctrl+Enter`를 다시 누르면 선택된 변경을 적용한다. 커밋은 트랜잭션 동작에서 명시적으로 실행한다. [DataGrip 데이터 편집기](https://www.jetbrains.com/help/datagrip/data-editor-and-viewer.html) · [DataGrip 핵심 키](https://www.jetbrains.com/help/datagrip/mastering-keyboard-shortcuts.html)

Run Anything은 저장한 Java 실행 구성과 Maven·Gradle 작업을 찾는다. 행 검색은 현재 연결에서 읽을 수 있는 테이블·뷰의 지원 열을 검색하고, 범위 한도나 읽지 못한 열을 표시한다. Database Output에는 실행한 SQL과 결과 요약·오류가 표시된다. 제출·커밋은 같은 세션에 쌓인 작업을 함께 커밋한다. [Run Anything](https://www.jetbrains.com/help/idea/running-anything.html) · [행 검색](https://www.jetbrains.com/help/datagrip/full-text-search-for-databases.html) · [Database Output](https://www.jetbrains.com/help/datagrip/database-output-tool-window.html)

SQL 자동완성이 열려 있으면 `Ctrl+Enter`가 쿼리를 실행하지 않는다. `Ctrl+F5`는 탐색기에서 카탈로그를, 그리드에서는 현재 테이블 데이터를 새로고침한다. 그리드 검색과 열 선택의 일반 Enter는 각 창에서만 처리하고, 셀 메뉴는 `Shift+F10`으로 연다.
