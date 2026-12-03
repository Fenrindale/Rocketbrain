# 0.43 키 입력 설치본 재검수 목록 (2026-12-03)

이 문서는 공개 `desktop-v0.42.0` 태그(`be194986`)와 0.43 통합 소스 `691b57d3`을 대조한 **정적 감사**다. Windows가 잠겨 있어 이번 감사에서 원본 제품이나 Rocketbrain 설치본에 키를 입력하지 않았다. 0.43이 패키징되거나 설치본을 검사한 기록도 이 문서의 근거에 포함하지 않는다.

후속 소스 수정 `946d65a8`은 아래 2번에서 찾은 편집 중 Ctrl+Enter 소비를 고쳤다. 브라우저 UI 검사 4건과 소유 MySQL 8.4.13·MariaDB 11.4.8의 실제 행 저장 검사 각 1건이 통과했다. 후속 검사 `9957f403`은 두 서버에서 셀 편집 중 Ctrl+Alt+Shift+Enter의 수동 모드 제출·커밋도 확인했다. 설치본에서 키를 누른 결과는 Windows 잠금 해제 후 별도로 기록한다.

## 근거 단계

| 단계 | 현재 확인한 내용 | 판정 범위 |
| --- | --- | --- |
| 공식 선정 목록 | [400행 원장](windows-keymap-audit.json)은 IntelliJ 206행, DataGrip 194행이다. [요약표 밖 공식 문서 후보](keymap-complete-scope-audit-20261202.json) 34개와 [화면별 입력](keymap-context-gap-20261203.json) 9개가 따로 있다. | 400은 공식 기본 Keymap 전체 수가 아니다. 전체 분모는 원본 Settings > Keymap 열거 전까지 미확정이다. |
| 소스 등록 | [현재 정적 분류](keymap-current-audit-20261202.json)는 400행에 대해 Desktop 정확 등록 318, 확장 키 등록 4, Code OSS 기본 명령 보존 62, 마우스 제스처 검토 8, 제스처 조건 등록 4, 숫자 키 계열 등록 4로 기록한다. `desktop/keyboard-defaults.cjs`는 0.42 태그와 0.43 통합 소스에서 동일하다. | 이 분류는 0.28.1 당시 정적 감사다. 0.43 입력 우선순위, 초점, 화면 결과를 증명하지 않는다. |
| 과거 입력 | 원장은 400행에 과거 연결·Windows 증거 기록을 가리킨다. [0.41 검사](keymap-priority-installed-qa-041.md)는 Java 테스트 실행과 MySQL·MariaDB의 DB 탐색기 여섯 동작을 실제 키로 확인했다. | 과거 버전, 정해진 표본과 조건의 증거다. |
| 0.42 설치본 입력 | [0.42 패키지 검사](desktop-0420-package-verification-20261203.md)는 최종4의 DB 테이블 F4, SQL Ctrl+Enter, Project View Mode를 확인했다. Java Ctrl+클릭은 releasecandidate2의 메서드 호출 세 범주에서 확인했다. | 400행 전수 재생이 아니다. Java 표본은 최종4에서 다시 누르지 않았다. |
| 원본 동일 조건 | 0.42 DataGrip 중앙 테이블과 같은 소유 MySQL 서버에서 편집 성공을 각각 확인했지만 입력 흐름과 배치가 달랐다. | 키 입력부터 결과까지 동일 조건 완주로 승인된 항목은 없다. |

따라서 `windows-keymap-audit.json`의 `linked: 400`과 `windowsVerified: 400`을 **0.42/0.43 설치본 검증률 또는 IntelliJ·DataGrip 동등률로 표시하지 않는다.** 현 시점에 그 비율의 신뢰할 수 있는 분모와 분자는 없다.

## 0.43 화면별 다음 검사

ID `I…`·`D…`는 선정 400행, `J…`·`G…`·`D01…D19`는 [화면별 목록](desktop-keymap.md), `KX…`·`KC…`는 추가 후보를 뜻한다. 같은 물리 키라도 각 행의 **모드·화면·초점**을 고정하고 입력해야 한다. 아래 경로는 소스의 명시적 라우팅 또는 설치본 검사 스크립트다. 설치본 수락은 원본 제품과 Rocketbrain에서 같은 조건의 화면, 초점, 취소, 최종 결과를 기록한 뒤 판단한다.

| 우선 | ID·입력 | 0.43 소스 및 과거 근거 | 설치본에서 다시 누를 조건과 확인 결과 |
| --- | --- | --- | --- |
| 1 | D02 `F4` | `desktop/keyboard-defaults.cjs`의 `rocketbrain.connections.openFocusedDatabaseObject`; `src/database-workbench.js`의 `selectedTable`; `desktop/workbench/rocketbrainTitlebar.ts`의 테이블 더블클릭. 0.42 최종4의 F4는 중앙 테이블 탭을 열고 재사용했다. | 0.43 MySQL·MariaDB 탐색기에서 소스, 스키마, Tables 그룹, 테이블을 차례로 선택해 F4를 누른다. 테이블에서만 데이터 탭을 열고, 두 번 눌러도 같은 탭인지 확인한다. 단일 클릭·더블클릭의 초점 및 탭 수도 따로 기록한다. `test/db-central-direct-installed-043.cjs`는 준비됐으나 실행 증거가 아니다. |
| 2 | G01·G03, D12 `Enter`·`Ctrl+Enter` | `src/ui/results.js`의 `.inline-cell-input`, `routeGridShortcut`, `submitShortcut`; SQL 편집기 등록은 `desktop/keyboard-defaults.cjs`. 0.42 최종4에서 SQL Ctrl+Enter를 눌렀다. | **셀 편집 중** Ctrl+Enter, 일반 Enter로 stage한 뒤 **셀 초점**에서 Ctrl+Enter, WHERE/ORDER 입력 초점에서 각 키, SQL 편집기에서 Ctrl+Enter를 따로 검사한다. 편집 중 Ctrl+Enter는 현재 `src/ui/results.js`의 inline `onkeydown`이 Ctrl 여부를 가리지 않고 Enter를 소비하므로 stage만 할 수 있다. `test/db-central-direct-installed-043.cjs`는 Enter로 stage한 후 셀 초점의 Ctrl+Enter만 검사한다. 변경의 DB 반영을 별도 연결로 확인한다. |
| 3 | G16 `Ctrl+Alt+Shift+Enter` | `src/ui/results.js`의 `routeGridShortcut`은 수동 트랜잭션과 그리드 초점에서 `submit-commit`에 연결한다. | 수동 모드에서 변경 전·후와 검토 화면 초점, 커밋 완료를 각각 확인한다. 읽기 전용·자동 모드·SQL 편집기에서 잘못 실행되지 않아야 한다. |
| 4 | I139·D135, J02·D07·D08·D14 `Ctrl+B` | `desktop/keyboard-defaults.cjs`에 Java/SQL 선언 이동, DB 테이블 DDL, Schema Catalog 정의가 별도 조건으로 있다. | 같은 이름의 Java 메서드 호출, SQL 객체 참조, DB 탐색기 테이블, Schema Catalog 객체를 각각 포커스해 누른다. 정확한 소스/DDL 탭과 뒤로 가기, 잘못된 다른 화면 진입 여부를 확인한다. |
| 5 | KX-I-006·D05 `Ctrl+Shift+F10` | `desktop/keyboard-defaults.cjs`에서 Java 테스트와 선택된 DB 소스 콘솔을 분리한다. [0.41 검사](keymap-priority-installed-qa-041.md)는 Java/JUnit과 MySQL·MariaDB 소스 키를 직접 확인했다. | Java 테스트 메서드·클래스·Project 트리와 DB 소스·그룹·테이블을 각각 선택한다. 테스트 범위·결과 또는 기존 콘솔 선택이 맞는지, 상대 모드 명령이 열리지 않는지 확인한다. |
| 6 | D11·D15·G15, I154·D146 `Ctrl+F2` | `desktop/keyboard-defaults.cjs`에 소스 연결 해제, SQL 취소, 디버거 중지의 포커스 조건이 있다. | 소유 DB 소스/실행 중 SQL/실행 중 결과와 Java 디버그 상태를 각각 만든다. 확인창·취소·중지의 대상 세션이 맞는지 확인한다. |
| 7 | D18·I173·D164 `Alt+8` | `desktop/keyboard-defaults.cjs`에 DB Output과 Java Services가 모드별 등록돼 있다. `src/ui/results.js`는 셀 편집 중 도구 전환을 막는다. | DB SQL 실행 뒤 편집기, 중앙 테이블, 셀 편집기, 결과 패널 초점에서 누르고 Output 위치·로그·편집 상태를 확인한다. Java 모드에서는 Services를 확인한다. |
| 8 | D16·KC-D-005 `Ctrl+Alt+Shift+F` | `desktop/keyboard-defaults.cjs`는 DB 행 검색으로 등록한다. [원본 화면별 감사](keymap-context-gap-20261203.md)는 공식 문서의 Full-Text Search와 WHERE/ORDER BY 필터 표시가 충돌한다고 기록한다. | 원본 DataGrip에서 필터 표시 상태와 그리드 초점·선택 범위를 바꿔 실제 동작을 먼저 분리한다. 0.43 중앙 필터 바와 DB 탐색기에서 같은 조건을 재현한다. 원본 결과가 확정되기 전에는 어느 쪽도 동등 판정하지 않는다. |
| 9 | G11·KX-D-019·020·021 `F4` | `src/ui/results.js`의 그리드 F4는 관련 행을 열고, KX-D-020/021 URL·파일 열기는 조사한 경로에서 찾지 못했다. | FK 셀, 일반 URL 셀, 파일 URI 셀에서 각각 누른다. 관련 행·URL·파일의 서로 다른 결과와 빈/지원하지 않는 값의 결과를 비교한다. |
| 10 | KX-D-012·013 `Ctrl+D` | `desktop/keyboard-defaults.cjs`는 저장 소스 복제, 편집기 텍스트 복제, 변경 비교, 두 파일 비교를 문맥으로 분리한다. DB 두 객체 구조 비교 후보는 조사한 입력 경로가 없다. | DB 소스 하나와 같은 종류 객체 둘, Java/SQL 편집기, SCM 선택에서 각각 누른다. 소스 복제는 0.41 설치본 표본과 비교하고, 두 객체 비교는 원본 화면에서 별도 확인한다. |
| 11 | 0.43 Home 가져오기 입력 | `desktop/workbench/rocketbrainTitlebar.ts`의 `installHome`, `openCloneRepository`, Java `Open`·`New` 흐름. 공식 400행의 별도 키 행으로 세지 않는다. | Home의 Open·New·Clone을 키보드 Tab/Enter/Escape로 열고 닫는다. 경로 선택, 중첩 Maven·Gradle 선택, Enterprise 원격 주소/인증 입력으로 이동할 때 편집기·DB 단축키가 팝업에 새지 않는지 확인한다. Windows 설치본/원본의 같은 화면과 초점을 기록한다. |

`test/desktop-keyboard-defaults.test.js`는 등록 조건의 정적 회귀이며, 위 화면에서 실제 키가 소비되고 명령이 수행되는지는 증명하지 않는다. 0.43 중앙 테이블 설치본 스크립트는 소유 일회용 MySQL·MariaDB 서버와 격리 설치본을 요구한다. Windows 잠금 해제 후 이 검사를 실행하고 원본 제품의 동일 조건 기록과 연결해야 한다.
