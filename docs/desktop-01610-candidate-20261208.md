# Desktop 0.161.0 SQL 스키마 선택·정의 이동 릴리즈

2026-12-08. 이 문서는 0.161.0의 소스, 소유 시험 서버와 설치본에서 확인한 범위를 기록한다. [공개 릴리즈](https://github.com/Fenrindale/Rocketbrain/releases/tag/desktop-v0.161.0)의 설치 파일과 업데이트 정보가 게시됐고, GitHub 자산의 SHA-256은 로컬 패키지와 각각 일치한다.

## 원본에서 관찰한 흐름

설치된 DataGrip 2026.3 SQL 콘솔의 스키마 선택기는 현재 스키마와 `Non-Introspected` 아래 `information_schema`를 표시했다. 공개 시험 SQL의 `departments`에 Ctrl을 누른 채 마우스를 올리면 이름 전체에 밑줄이 생겼고, Ctrl+클릭하면 중앙에 `departments (DDL) [RB Maria Page 01566]` 탭이 열렸다. 탭에는 `-- auto-generated definition` 헤더, 선택된 테이블명, Database 경로 표시가 있었다. 시험 SQL은 원본 콘솔에서 지워 빈 상태로 복원했다. [원본 관찰 기록](datagrip-schema-navigation-01610.md)

## 소스에 연결한 범위

- 관리형 MySQL·MariaDB SQL 콘솔의 스키마 선택은 해당 콘솔의 연결에서 계정에 보이는 이름을 250개씩 최대 5,000개까지 읽는다. 선택 시 같은 세션에서 이름과 연결 상태를 다시 확인하고 `USE` 결과를 검증한다. 진행 중인 트랜잭션이나 변경된 연결은 거부한다. 구현: `src/db/mysql.js`의 `inspectConsoleSchemas`·`setConsoleSchema`, `src/database-workbench.js`의 `schemaState`·`setSchema`.
- 관리형 SQL의 정의 제공자는 문서 안의 선언을 우선한다. 물리 테이블·뷰·컬럼·루틴을 해석하면 바인딩된 프로필 DB의 읽기 전용 메타데이터 연결에서 해당 객체의 `SHOW CREATE`를 읽고, 읽기 전용 DDL 가상 문서의 정확한 이름 위치를 반환한다. 활성 전역 DB 관리자 연결로 우회하지 않는다. Ctrl+클릭과 Ctrl+B가 이 정의 제공자를 사용한다. 구현: `src/db/sql-vscode.js`의 `provideManagedDefinition`, `src/database-workbench.js`의 `withManagedSqlObjectSource`, `src/db/object-source-vscode.js`의 `definitionForManagedConsole`, `src/extension.js`의 연결.
- 조회 전후에 원본 문서·해석 모드·프로필 세션·스키마·연결을 확인한다. 늦게 도착한 결과와 취소된 요청을 버리고, 프로필 종료나 원본 문서·모드·스키마 변경 뒤 가상 DDL 문서를 무효화한다. 프로필 문서의 Refresh·Find Usages는 현재 전역 DB를 잘못 읽지 않도록 제한했다.
- 스키마를 A→B→A로 되돌리거나 트랜잭션이 끝나도 이전 가상 DDL이 다시 유효해지지 않도록 세션 스키마 변경 번호와 단방향 무효화 검사를 추가했다. 1400픽셀 창에서 Windows 창 제어 영역을 제목 표시줄 레이아웃에 예약하고, 관리형 콘솔 컨텍스트가 늦게 도착한 단일 편집기 그룹에도 전용 도구막대를 배치하도록 보강했다.

## 검증 상태

| 항목 | 상태 | 근거 |
| --- | --- | --- |
| 스키마 선택·세션 검증 단위 시험 | 통과 30/30 | `node --test test/mysql.test.js`; SQL로 직접 스키마가 달라진 세션의 재연결 요구 시험 포함. |
| SQL 정의 제공자·프로필 DDL 가상 문서 단위 시험 | 통과 26/26 | `node --test test/sql-vscode.test.js test/object-source.test.js` |
| 제목 표시줄·관리형 콘솔 도구막대 경계 시험 | 통과 2/2 | `node --test test/desktop-titlebar-native-controls.test.js`; `node --test --test-name-pattern='managed SQL toolbar recovers' test/desktop-workbench.test.js`. |
| 소유 MariaDB·MySQL 관리형 콘솔 실서버 시험 | 통과 3/3 | `ROCKETBRAIN_MANAGED_CONSOLE_LIVE=1 node --test test/managed-console-live.test.js`; 실제 `SHOW CREATE people`와 스키마 전환 후 이전 소스 무효화를 포함한다. |
| 첫 후보 통합 오프라인 회귀 시험 | 통과 4,309/4,309, 실패 0, 건너뜀 331 | UI·오래된 DDL 보호를 보강하기 전 `node scripts/test-offline.js`; 총 4,640건. |
| 앞선 r2 통합 오프라인 회귀 시험 | 4,309 통과·2 실패·331 건너뜀 | 총 4,642건. 도구막대 기존 시험의 예상 동작을 갱신한 뒤 새·기존 도구막대 시험 2/2가 통과했다. 작업 파일 비교 시험도 단독 재실행 1/1 통과했다. |
| 최종 r4 통합 오프라인 회귀 시험 | 통과 4,313·실패 0·건너뜀 331 | `node scripts/test-offline.js`; 총 4,644건. 별도로 스키마 왕복 전환의 병렬 탐색을 소유 MySQL·MariaDB에서 각각 확인해 2/2 통과했다. |
| 통합 빌드·새 VSIX·설치 파일·게시 파일 감사 | 통과 | `node scripts/build.js`, `node scripts/package.js`, `scripts/package-desktop.ps1`, `scripts/install-desktop-qa.ps1`, `node scripts/publication-audit.js`; r4 VSIX 41파일 검사, 게시 파일 5,199개 감사. 현재 후보 설치 파일 SHA-256 `ab8220c3f8602862fe86e27aae3b5e2adbcf0892a1172ee7b059cde64bf287a6`, VSIX SHA-256 `b5a6a944f3e193fe0f5bee3396df1ed867dd27301000f23c1ea84abe7d5ff34f`. r4 격리 설치본 Workbench 해시가 패키지 영수증과 일치하고 내장 확장은 0.305.21이다. |
| 첫 Rocketbrain 설치본의 소유 MariaDB 연결 | 통과 | 첫 격리 설치본의 Data Sources and Drivers에서 `For session`으로 저장하고 Test Connection을 눌러 `Verified rocketbrain_fixture · 11.4.8-MariaDB`를 확인했다. 별도 새 콘솔도 열렸다. 수정 설치본의 연결 화면은 아직 재검사하지 않았다. |
| 수정 Rocketbrain 설치본의 모드 버튼·스키마 선택·SQL 실행 | 선택 범위 통과 | 1400픽셀 창에서 Database 버튼을 눌러도 창이 최대화되지 않았다. 새 전용 콘솔에 SQL Console 도구막대가 나타났고, 계정에 보이는 `rocketbrain_related`를 메뉴에서 골랐다. `SELECT DATABASE()`를 실제 Ctrl+Enter로 실행한 결과가 선택 스키마와 일치했다. |
| 앞선 r2 설치본의 Ctrl 호버·Ctrl+클릭·Ctrl+B | 실패 | `SELECT d.name FROM departments d;`의 `departments`에 실제 Ctrl 호버를 하면 전체 이름에 링크 밑줄이 생겼다. 같은 위치의 Ctrl+클릭은 DDL 탭을 열지 않았고 Ctrl+B는 `No SQL declaration is available at the cursor.`를 표시했다. 설치본 확장 호스트 로그는 정의 읽기가 콘솔의 작업 중 검사에서 `Cancel or finish the query in this console first.`로 거절된 것을 기록했다. 점유 작업은 아직 미확인이다. 이후 동시 읽기 공유·직렬화 코드를 수정했다. |
| 현재 r4 설치본의 연결·Ctrl 호버 | 선택 범위 통과 | 소유 MariaDB 11.4.8의 저장 프로필에 세션 비밀번호를 입력하고 새 전용 SQL 콘솔을 열었다. 원본과 같은 `SELECT d.name FROM departments d;`의 `departments` 전체에 Ctrl 호버 링크가 표시됐다. Craft CLI와 정확한 창 캡처는 로컬 `research/captures/paired/rb-schema-nav-01610-r4-20261208/`에 있다. |
| 최종 r4 설치본의 Ctrl+클릭 | 통과 | 공개 SQL `SELECT d.name FROM departments d;`의 `departments`에서 Ctrl 호버 후 같은 좌표를 Ctrl+클릭했다. 정확한 창 입력 4/4가 전달됐고 중앙에 `rocketbrain_fixture.departments.table.sql` 탭이 열려 실서버 `CREATE TABLE` DDL이 표시됐다. 입력·전후 화면은 로컬 `research/captures/paired/rb-schema-nav-01610-r4-20261208/r4-hover-142429/`와 `r4-click-142429/`에 있다. |
| 최종 r4 설치본의 Ctrl+B | 통과 | 원본 SQL 콘솔로 돌아가 같은 테이블 이름에 커서를 두고 Ctrl+B를 눌렀다. 입력 4/4가 전달됐고 동일한 읽기 전용 DDL 탭이 다시 활성화됐다. 입력·전후 화면은 로컬 `research/captures/paired/rb-schema-nav-01610-r4-20261208/r4-control-b-1425/`에 있다. |
| 원본 DataGrip과 설치본의 동일 조건 쌍 수락 | 대기 | 원본 관찰만 완료했다. 이전 P0 화면 322관문의 쌍 수락 0건을 이 소스 시험으로 올리지 않는다. |

현재 가상 DDL 문서의 탭명·헤더·하단 경로는 원본에서 관찰한 표시와 아직 일치한다고 판정할 수 없다. 여러 스키마가 보이는 계정에서의 원본 메뉴 정렬·검색, 5,000개 초과 스키마, 프로필 DDL 문서의 Refresh·Find Usages도 남은 범위다. 콘솔에서 `SET ROLE` 등으로 별도 메타데이터 연결과 권한 상태가 달라진 경우의 정의 표시도 검증하지 않았다. 첫 설치본에서 1400픽셀 창의 모드 버튼이 운영체제 최대화 영역과 겹쳤으나 수정 설치본에서는 직접 클릭을 통과했다. 모드 전환 뒤 표시된 Import Settings는 Java·Database별 첫 실행 설정을 따로 저장하는 현재 설계의 결과다. r4 설치본에서 앞선 Ctrl+클릭·Ctrl+B 실패는 같은 SQL 입력으로 재검사해 두 경로 모두 통과했다. 원본과 설치본의 동일 조건 P0 수락은 여전히 0/322다.
