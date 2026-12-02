# P0 화면 계약 4: Git·테스트·DB 입출력·개체 편집·설정

2026-12-02 기준. [첫 다섯 화면](p0-screen-contracts-provider-audit-20261202.md), [다음 다섯 화면](p0-screen-contracts-round2-20261202.md), [세 번째 다섯 화면](p0-screen-contracts-round3-20261202.md)과 겹치지 않는 작업군 다섯 개를 추가했다. `D`는 IntelliJ IDEA·DataGrip 2026.3 공식 문서, `S`는 Rocketbrain의 현재 소스, `O`는 원본 설치본 직접 입력, `I`는 Rocketbrain 설치본 직접 입력이다. 문서와 소스에서 찾은 사실은 설치본 검증으로 세지 않는다. 조사 시 Windows에 `LockApp`만 있고 `idea64`·`datagrip64` 프로세스가 없어서 Craft Anything CLI 또는 다른 입력을 보내지 않았다.

| 작업군 | 공식 문서·소스 대조 | 원본 설치본 `O` | Rocketbrain 설치본 `I` | 동일 조건 완주 |
| --- | --- | ---: | ---: | ---: |
| IntelliJ Git·Commit 도구창 | 있음 | 0/7 | 0/7 | 0/7 |
| IntelliJ 테스트 실행 결과 UI | 있음 | 0/7 | 0/7 | 0/7 |
| DataGrip 데이터 가져오기·내보내기 | 있음 | 0/7 | 0/7 | 0/7 |
| DataGrip 스키마 개체 편집기 | 있음 | 0/7 | 0/7 | 0/7 |
| DataGrip Database 설정·Keymap | 있음 | 0/7 | 0/7 | 0/7 |

## 1. IntelliJ Git·Commit 도구창

`D`: [Git 기록 탐색](https://www.jetbrains.com/help/idea/investigate-changes.html)과 [Log 탭](https://www.jetbrains.com/help/idea/log-tab.html)은 `Alt+9` Git 도구창에 분기·커밋·선택 커밋의 변경 파일 영역을 두고, 저장소/분기/사용자/날짜 필터와 diff를 연다. [Commit과 Push](https://www.jetbrains.com/help/idea/commit-and-push-changes.html)는 왼쪽 `Alt+0` Commit 도구창에서 변경 파일·changelist 선택, 메시지·옵션·검사, Commit·Push 결과를 잇는다. `S`: `desktop/workbench/rocketbrainTitlebar.ts`의 Git 진입은 Code OSS `workbench.view.scm`과 별도 branch widget이다. `src/vcs/changelists-vscode.js`와 `src/vcs/shelf-vscode.js`의 관리 화면은 Quick Pick 순차 선택이다. 이 진입 경로에서 JetBrains Git Log의 세 영역과 Commit 도구창의 변경 목록·메시지·검사·Push 연결 화면은 확인되지 않는다. Git 백엔드 기능 자체의 부재로 해석하지 않는다.

**우선 보완할 화면 계약:** 진입은 `Alt+9` Git 및 `Alt+0` Commit의 독립 도구창, 팝업은 브랜치/커밋 문맥 메뉴와 Commit 옵션·Push 확인, 결과는 선택 커밋 diff와 검사/커밋/원격 반영 상태의 같은 창 연결이다.

| 관문 | 같은 조건에서 기록할 결과 |
| --- | --- |
| 진입 | Git 프로젝트 열기 뒤 rail·`View > Tool Windows`·`Alt+9`·`Alt+0`, 상단 branch widget과 `Ctrl+K`를 각각 연다. |
| 활성 조건 | Git 미설정, 하나/여러 저장소, detached HEAD, 로컬 변경 없음, 원격 부재/인증 필요를 구분한다. |
| 팝업/배치 | Git Log의 분기·커밋·변경 파일 영역, Commit의 파일/changelist·메시지·옵션, 각 도구막대·문맥 메뉴 위치를 기록한다. |
| 입력/취소 | 분기/날짜/작성자 필터, diff 열기, 파일 선택·unstaged 변경, Commit 옵션·Push 대화창의 취소를 시험한다. |
| 오류 | 미설정 사용자, 충돌, 검사 실패, 인증/Push 거부 때 목록·메시지·로그와 재시도 동선을 확인한다. |
| 성공 | 커밋 해시가 Log에 나타나고 변경 목록이 갱신되며 Push 뒤 원격 추적 상태가 같은 UI에 반영되는지 확인한다. |
| 재시작 | 도구창 위치·필터·선택 저장소·Commit 화면 모드와 마지막 메시지의 보존 정책을 비교한다. |

## 2. IntelliJ 테스트 실행 결과 UI

`D`: [테스트 실행](https://www.jetbrains.com/help/idea/performing-tests.html)은 gutter·Project·Structure·Run widget·Commit 창의 범위별 실행을 제공한다. [결과 탐색](https://www.jetbrains.com/help/idea/viewing-and-exploring-test-results.html)은 **Run 도구창의 구성별 탭**에 왼쪽 테스트 상태 트리와 오른쪽 세션 출력을 놓고, 통과/무시 필터, 정렬·시간, 실패만 재실행, 이전 세션, `F4` 소스 이동, assert 차이 Diff Viewer를 연결한다. `S`: `src/java/testing-vscode.js`는 VS Code TestController의 트리와 Run/Debug/Coverage 프로필·실패 상태/차이 메시지를 게시한다. `src/java/testing-history-vscode.js`는 별도 Quick Pick으로 기록과 실패를 탐색하고 `vscode.diff`를 연다. 현재 진입은 테스트 기능을 제공하지만 JetBrains Run 도구창의 테스트 탭/좌우 패널/설정 메뉴 구성은 아니다.

**우선 보완할 화면 계약:** 진입은 gutter 실행에서 Run 도구창의 테스트 탭까지, 팝업은 트리 필터·Test Runner Settings·실패 차이 뷰어, 결과는 상태 트리 선택과 콘솔/소스/이전 기록의 동기화다.

| 관문 | 같은 조건에서 기록할 결과 |
| --- | --- |
| 진입 | JUnit·TestNG 메서드/클래스 gutter, Project 폴더, Structure 복수 메서드, Run widget에서 실행·디버그를 연다. |
| 활성 조건 | 테스트 발견 전/후, 통과·실패·무시·중단, 여러 실행 구성과 오래된 빌드 결과를 구분한다. |
| 팝업/배치 | Run 탭별 왼쪽 테스트 트리·오른쪽 콘솔, 통과/무시 필터·정렬·시간·설정·History 버튼, 실패 문맥 메뉴를 기록한다. |
| 입력/취소 | 테스트 선택·`F4`·실패 차이, 실패만 재실행, 자동 추적/스크롤 설정, 실행 중 Stop과 탭 닫기를 시험한다. |
| 오류 | 발견/빌드 실패, 테스트 프로세스 종료, assertion과 예외 오류를 각각 트리·출력·상태 요약에 어떻게 표시하는지 확인한다. |
| 성공 | 실행 수·상태·시간·출력·스택 위치가 같은 테스트 탭과 코드 위치에 맞고 재실행 결과가 갱신되는지 확인한다. |
| 재시작 | 저장된 테스트 세션·필터/정렬/추적 설정·Run 탭의 보존 정책과 복원 진입점을 비교한다. |

## 3. DataGrip 데이터 가져오기·내보내기

`D`: [Import](https://www.jetbrains.com/help/datagrip/import-data.html)는 Explorer의 `Import/Export > Import Data from File(s)`와 테이블 복사에서 **왼쪽 위 매핑 트리, 오른쪽 위 원본/매핑 설정, 아래 데이터·DDL 미리보기**의 하나의 대화창을 사용한다. 스키마의 새 테이블과 기존 테이블 추가, 파일·테이블·쿼리 원본을 구분한다. [Export](https://www.jetbrains.com/help/datagrip/export-data.html)는 Explorer/그리드에서 Extractor·헤더·전치·DDL·출력 경로를 Export Data 대화창에서 정하고 클립보드 또는 파일로 보낸다. `S`: `src/db/import-stream-vscode.js`는 파일 선택→시트·헤더·열별 Quick Pick→SQL 문서 검토→승인 순서다. `src/db/table-transfer-vscode.js`도 별도 Quick Pick으로 열을 매핑한다. `src/results.js`와 `src/db/result-export.js`는 결과 형식 선택과 저장 대화창을 제공한다. 세 경로에 원본처럼 한 화면에서 매핑·원본 설정·데이터/DDL 미리보기를 바꾸는 Import 대화창과 Export Data 옵션 대화창은 없다.

**우선 보완할 화면 계약:** 진입은 Explorer와 결과 그리드의 Import/Export 메뉴, 팝업은 매핑 트리·설정·미리보기/Extractor의 대화창, 결과는 새/기존 테이블 반영 또는 선택 범위의 실제 파일·클립보드 생성이다.

| 관문 | 같은 조건에서 기록할 결과 |
| --- | --- |
| 진입 | 스키마/테이블 우클릭과 파일 끌어놓기, 결과 그리드 Export, 테이블 복사의 메뉴·단축키 진입을 연다. |
| 활성 조건 | CSV/TSV/XLSX, 새/기존 테이블, 파일/테이블/쿼리 원본, 빈 결과·읽기 전용 연결을 분리한다. |
| 팝업/배치 | Import의 매핑 트리·원본 설정·데이터/DDL 미리보기, Export의 Extractor·범위·헤더·출력 파일 및 클립보드 버튼을 기록한다. |
| 입력/취소 | 인코딩/구분자/헤더/NULL, 열 대응·변환·미리보기 새로고침, Export 형식/헤더/전치, 변경 후 취소를 시험한다. |
| 오류 | 매핑 불일치·형 변환 실패·중복 키·저장 경로 거부·연결 단절 시 대화창과 이미 쓴 데이터의 상태를 확인한다. |
| 성공 | 선택한 스키마/테이블의 행·형식·NULL과 내보낸 파일/클립보드가 미리보기 및 서버 결과와 일치하는지 확인한다. |
| 재시작 | 마지막 Extractor·원본/매핑 설정·대상과 완료 이력의 원본 보존 정책을 비교한다. |

## 4. DataGrip 스키마 개체 편집기

`D`: [Tables](https://www.jetbrains.com/help/datagrip/working-with-the-data-editor.html)는 Explorer의 `New > Table`에서 Create 대화창으로 열 이름·컬럼·키·인덱스·외래 키·권한과 **수정 가능한 SQL Preview**를 제공한다. 기존 테이블의 `Modify Table` 대화창은 서버에서 introspect한 DBMS별 속성을 반영한다. `S`: `src/db/schema-designer-vscode.js`에는 컬럼·인덱스·FK·CHECK를 편집하고 검토·적용하는 독립 WebviewPanel이 있다. 그 패널은 `vscode.ViewColumn.One`의 편집기 탭이며 SQL 검토 `textarea`는 읽기 전용이다. 조사한 화면 경로에는 JetBrains Create/Modify 대화창 배치, 편집 가능한 Preview, Grants 설정과 DBMS별 속성 패널이 없다. MySQL/MariaDB 설계·복구 백엔드가 존재한다는 사실과 화면 계약은 따로 기록한다.

**우선 보완할 화면 계약:** 진입은 Explorer의 New/Modify, 팝업은 개체 트리·속성 양식·편집 가능한 SQL Preview의 대화창, 결과는 서버 DDL 적용 뒤 같은 Explorer와 열/키 메타데이터의 즉시 갱신이다.

| 관문 | 같은 조건에서 기록할 결과 |
| --- | --- |
| 진입 | 스키마 `New > Table`, 테이블 `Modify Table`, 열/인덱스/FK 문맥 메뉴와 개체 편집 단축키를 연다. |
| 활성 조건 | MySQL/MariaDB 및 다른 공급자, 새/기존 테이블, 읽기 전용·권한 부족·동기화 중 상태를 구분한다. |
| 팝업/배치 | Create/Modify의 개체 트리·속성 양식·SQL Preview·확인/취소 위치와 열·키·인덱스·FK·Grants 항목을 기록한다. |
| 입력/취소 | 열 유형/기본값, PK·인덱스·FK, DBMS별 속성, Preview SQL 편집/재생성, 생성·수정 취소를 시험한다. |
| 오류 | 타입·제약 조건·참조 테이블 오류, 권한 거부, 동시 DDL 변경과 적용 중 연결 중단의 오류/복구 동선을 확인한다. |
| 성공 | SQL Preview와 서버 최종 DDL·Explorer의 새 개체/컬럼/키가 일치하며 열린 데이터 탭이 갱신되는지 확인한다. |
| 재시작 | 미적용 초안/적용된 개체·편집기 창 위치와 DBMS별 마지막 선택 값의 보존 정책을 비교한다. |

## 5. DataGrip Database 설정·Keymap

`D`: [설정](https://www.jetbrains.com/help/datagrip/configuring-project-and-ide-settings.html)은 Windows `File > Settings`/`Ctrl+Alt+S`에서 전역·프로젝트 값을 구분한다. [Database 설정 트리](https://www.jetbrains.com/help/datagrip/settings-tools-database.html)는 Query Execution > Output and Results/User Parameters, Data Editor and Viewer, CSV Formats, SQL Dialects, SQL Resolution Scopes, Other를 갖고, [데이터 편집 설정](https://www.jetbrains.com/help/datagrip/settings-tools-database-data-views.html)은 페이지 크기·표시·도구막대 위치·즉시 제출을 실제 그리드에 적용한다. [Keymap](https://www.jetbrains.com/help/datagrip/configuring-keyboard-and-mouse-shortcuts.html)은 액션/키 검색, 프리셋 복제, 키·마우스/두 번째 stroke 편집, 충돌 경고를 제공한다. 여기서는 앞선 Data Sources and Drivers 연결 대화창과 다른 **주 설정 창**만 다룬다. `S`: `desktop/workbench/rocketbrainTitlebar.ts`의 Settings는 Code OSS `workbench.action.openSettings`를 연다. `src/keyboard-profile-vscode.js`는 Quick Pick에서 workspace shortcut 활성화·보고서·Code OSS Keyboard Shortcuts로 이동하고, `package.json`에 DB/키 설정이 흩어져 있다. 조사한 경로에 DataGrip Database 설정 트리와 Keymap scheme/액션/충돌 대화창을 같은 흐름으로 제공하는 UI가 없다.

**우선 보완할 화면 계약:** 진입은 `Ctrl+Alt+S`/File 메뉴의 설정 창, 팝업은 Database 트리의 세부 설정과 Keymap 편집·충돌 경고, 결과는 적용 즉시 SQL 결과/그리드/단축키 동작이 바뀌고 재시작 뒤 유지되는 것이다.

| 관문 | 같은 조건에서 기록할 결과 |
| --- | --- |
| 진입 | Windows `File > Settings`, 상단 설정 버튼, `Ctrl+Alt+S`와 그리드 `Open Data View Settings`를 연다. |
| 활성 조건 | 전역/현재 프로젝트, Java/Database 모드, SQL/그리드/탐색기 포커스, 기본/사용자 Keymap을 구분한다. |
| 팝업/배치 | 설정 좌측 Database 계층·검색, 오른쪽 옵션, Keymap 액션 트리·scheme 메뉴·단축키/마우스 편집·충돌 경고를 기록한다. |
| 입력/취소 | 결과 위치·페이지 크기·즉시 제출·SQL dialect, 키 추가/제거·두 번째 stroke·충돌 해결, Apply/Cancel을 시험한다. |
| 오류 | 잘못된 값·키 충돌·OS 가로채기·읽기 전용 설정 저장 실패의 표시와 복구를 확인한다. |
| 성공 | 설정 변경 뒤 실제 결과 배치·그리드 동작·키 입력이 선택한 전역/프로젝트 범위에 맞게 즉시 달라지는지 확인한다. |
| 재시작 | 전역/프로젝트 설정, 사용자 Keymap scheme·할당, 기본값 복원과 결과 창 위치의 지속성을 비교한다. |

## 누적 범위

이 문서까지 **20개 P0 작업군·140개 화면 관문**을 요구사항으로 기록했다. 전체 제품 기능 수나 구현 완료율을 뜻하지 않는다. 이 다섯 작업군의 직접 원본 관찰 `O`와 직접 설치본 관찰 `I`는 각각 **0/35**, 같은 조건의 양쪽 완주는 **0/35**다. 전체 140개에 대해서도 양쪽 완주로 기록된 관문은 **0개**다. 먼저 Git/Commit·테스트의 도구창 진입과 Import/Export·개체 편집·설정의 팝업 구조를 실제 설치본에서 열어 해당 상태를 채운다.
