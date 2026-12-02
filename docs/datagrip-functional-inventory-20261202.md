# DataGrip 2026.3 기능 관찰 전수 재조사

## 범위와 판정

[행별 조사표](datagrip-functional-inventory-20261202.json)는 기존 DG-001~DG-096 **96행을 빠짐없이** 기존 26개 작업 흐름 중 해당하는 흐름에 연결한다. 기존 표의 구현 92행, 부분 구현 3행, 호스트 제공 1행은 Rocketbrain의 **과거 제한 범위 구현 판정**이다. DataGrip 원본과 시작 화면·버튼·팝업·취소·오류·성공·재시작 상태가 같은지 확인한 행은 **0행**이다.

각 행에 원본 진입점, 활성 조건, 대화창 또는 팝업, 입력과 취소, 오류 결과, 성공 결과, 재시작 뒤 상태의 7개 판정 칸을 두었다. 새 Craft 캡처는 DG-001·003·012·091·095의 **진입점 또는 정적 화면**에만 근거를 준다. 해당 버튼의 클릭 결과를 관찰한 뜻은 아니다. [이전 원본 캡처와 도구 한계](reference-datagrip-audit-20261201.md)에도 선행 화면 근거가 있다.

## 새 원본 화면 관찰

Craft Anything CLI 0.6.1을 클린룸 모드로 실행하고 DataGrip 2026.3의 설정·시스템·플러그인·로그를 새 D 드라이브 시험 프로필로 나눴다. 첫 실행 Import Settings 화면의 Craft 증거는 ev_939981b244a015ac02e09f39ea50d10f3afc1ca86a86b7a0072a149b7fbd1b63이다. 635×504 화면 중앙에 JetBrains IDEs·Visual Studio Code·Skip Import, 오른쪽 아래 Other Options가 보였다. 접근성 트리는 창과 기본 제어 6노드만 반환했다.

같은 격리 프로필의 두 번째 실행에서 기본 프로젝트 화면을 촬영했다. Craft 증거 ev_f44a0581e6b09c868d977b63b863f5a2c18b32a980166ef7baa35d28479ff3a9의 1379×982 화면에는 상단 프로젝트·VCS·도구창·New Session, 왼쪽 Database Explorer의 Create Data Source(PostgreSQL·MySQL·Microsoft SQL Server·All Data Sources), Connect to Cloud Provider(Google Cloud·AWS·Azure Cloud Explorer), Demo DB 3개가 보였다. 중앙에는 New Agent Session·New Data Source·Online Help·Quick Tour, 하단에는 Plugins·Theme·IntelliJ (Windows) Keymap이 보였다. 접근성 트리는 8노드였다.

새 격리 프로필로 한 번 더 첫 실행과 기본 화면을 촬영했다. Craft 증거는 첫 실행 ev_5547420413e0ede51f5b64371cba6a1983c3999cb1650f2a6921c417755a0dba, 기본 화면 ev_fc82586524d812a95f6371c27ca76b8d42eaf0262dc221593090ff2623e595ec·ev_ae5052fe1654268c2b17fde94786e285ce6a586de964b1777b903d0b28d58158이다. New Data Source 선택창을 열기 위한 CLI 보조 입력은 대상 PID·실행 경로·전경 창을 검사했고, 다른 앱이 전경이어서 클릭 전에 거부됐다.

원본 PNG는 저장소 밖 D 드라이브 시험 폴더에만 보관했다. **원본 DataGrip 클릭 입력은 0건**이었다. 두 번째 화면이 나타난 사실을 Skip Import를 눌러 얻은 결과로 해석하지 않는다. Craft 촬영 후 시험 DataGrip 프로세스는 종료됐다. Rocketbrain 최신 설치본과 같은 화면 상태의 직접 대조도 아직 하지 않았다.

공식 DataGrip 2026.3 [도움말 사이트맵](https://www.jetbrains.com/help/datagrip/2026.3/sitemap.xml)의 **557개 문서 URL**을 수집해 기존 등록부가 참조한 52개 고유 URL과 대조했다. 49개는 2026.3 도움말에, 3개는 JetBrains 공식 제품 페이지에 있다. 행 단위로는 **91/96행**의 대표 문서가 버전 고정 도움말에 연결된다. 이는 문서 존재 검사이며 원본 앱 동작 관찰은 아니다. 요청한 2026.3/llms.txt는 404였고 버전 없는 llms.txt는 Getting Started로 이동하므로 사이트맵을 목차로 사용했다.

[공식 문서 제목 557개 1차 분류](datagrip-official-topic-census-20261202.json)도 별도로 기록했다. 기존 96행의 대표 도움말 49개, 신규 요구사항 검토 후보 193개, DBMS·플러그인 전용 99개, 문서·문제해결 38개, 제목만으로 판단할 수 없는 178개다. 이는 URL·제목의 **자동 선별** 결과이며 기능 수나 결손 수가 아니다.

처음 검토한 P0 제목 187개에 이어 나머지 370개도 제목과 URL을 각각 검토했다. 그 뒤 기존 DG 행·gap에 연결됐으나 본문을 보지 않았던 공식 문서 313개의 HTML을 저장소 밖 시험 폴더에 수집했다. 313개 첫 두 문단을 읽고 사용자 조작 문서부터 본문 전체를 추가 확인했다. [전체 판정 원장](datagrip-p0-topic-triage-20261202.json)의 **557개 전부**에 현재 기존 DG 행 연결 163개, 기존 gap 연결 155개, 새 독립 흐름 후보 문서 39개, 설정·DBMS·플러그인 범위 154개, 문서·문제해결 46개를 배정했다. **미분류 0개**다. 이 중 첫 문단만 읽은 매핑은 잠정 탐색 결과이며 확정 기능 대응으로 세지 않는다. 자동 1차 분류의 193개 신규 후보 수는 이 판정과 구분해 보존했다.

새 독립 흐름 문서 39개는 **27개 후보 작업군**으로 묶었다. 기존 23개 후보의 대표 본문을 확인했고 새로 Structure 창·팝업, Drop 확인창, 파일 scope·색상, 파일 저장·저장 시 동작 4개를 추가했다. TODO 필터·패턴 문서는 이미 있던 TODO 후보에 연결해 중복 후보를 만들지 않았다. CLI 항목은 화면 기능과 구별해 별도 명령 계약으로 표시했다.

2026.3 공식 문서 **101/557개는 본문 전체**, **271/557개는 첫 두 문단만**, **185/557개는 제목·URL만** 확인했다. 본문 일부 271개는 진입점·팝업·설정·취소·오류·성공 결과를 확정한 것으로 세지 않는다. 원장의 각 URL에는 검토 깊이와 공식 HTML 해시를 남겼다. [연결·복제·실행·가져오기·그리드·스키마의 하위 흐름](datagrip-p0-topic-triage-20261202.json)은 공식 본문에서 확인한 진입점, 설정, 취소, 오류, 성공을 별도 필드로 기록한다. 이는 공식 문서의 설명이며 원본 앱 클릭이나 Rocketbrain 설치본의 동등성 판정이 아니다.

본문 확인으로 제목 분류 오류 19개 URL을 고쳤다. 각 URL의 `previousTriage`와 `correctionReason`을 원장에 보존했다. 대표 사례는 다음과 같다.

| 공식 문서 | 제목 단계의 잘못된 연결 | 본문 근거에 따른 연결 |
| --- | --- | --- |
| [Add / Edit Filter](https://www.jetbrains.com/help/datagrip/2026.3/add-edit-filter.html), [Pattern](https://www.jetbrains.com/help/datagrip/2026.3/add-edit-pattern-dialog.html) | 결과 그리드 필터·스키마 패턴 | 코드 TODO 필터·정규식 |
| [Log tab](https://www.jetbrains.com/help/datagrip/2026.3/log-tab.html) | SQL 실행 로그 | Git/VCS 로그 |
| [File Colors](https://www.jetbrains.com/help/datagrip/2026.3/settings-file-colors.html), [Scopes](https://www.jetbrains.com/help/datagrip/2026.3/settings-scopes.html) | 데이터 소스 색상·SQL resolve scope | 프로젝트 파일 scope와 색상 |
| [Server Certificates](https://www.jetbrains.com/help/datagrip/2026.3/settings-tools-server-certificates.html) | DB 연결 CA/클라이언트 인증서 | IDE 공통 서버 신뢰 저장소 |
| [Save and Revert](https://www.jetbrains.com/help/datagrip/2026.3/saving-and-reverting-changes.html) | 그리드 DML 제출 | 프로젝트 파일 저장·자동 저장·되돌리기 |

예를 들어 공식 [SQL 실행](https://www.jetbrains.com/help/datagrip/2026.3/run-a-query.html)과 [실행 설정](https://www.jetbrains.com/help/datagrip/2026.3/query-execution.html)은 Ctrl+Enter가 커서·선택 영역·첨부 데이터 소스·설정에 따라 문장 선택창 또는 다른 실행 범위를 열 수 있음을 설명한다. 첫 번째 취소는 로컬 실행을 멈추고, 반복 취소는 서버 프로세스 종료 경고로 이어질 수 있다. [연결 설정](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html)은 암호 저장 기간, URL-only 평문 취급, Test Connection·Problems, 드라이버/SSH/SSL/스키마 탭을 별도로 설명한다. [프로젝트 보안](https://www.jetbrains.com/help/datagrip/2026.3/project-security.html)은 복제 뒤 Trust·Safe Mode·열지 않기를 구분하며 Safe Mode에서는 DB 연결과 VCS를 비활성화한다. 이 하위 상태를 메뉴 하나의 유무로 완료 처리할 수 없다.

## 96행 밖에서 확인한 독립 흐름

| 흐름 | 기존 표와의 관계 | 공식 근거 |
| --- | --- | --- |
| 일반 Git URL, GitHub Enterprise 계정과 저장소 복제, 복제 후 신뢰·열기·첨부 | DG-088은 SQL 파일 Git/diff만 다룬다. Git 번들 기능과 별도 설치하는 GitHub 플러그인, Enterprise 서버·토큰 설정을 분리해야 한다. | [Git 저장소](https://www.jetbrains.com/help/datagrip/2026.3/set-up-a-git-repository.html) · [GitHub Enterprise 계정](https://www.jetbrains.com/help/datagrip/2026.3/set-up-a-github-account.html) · [프로젝트 열기](https://www.jetbrains.com/help/datagrip/2026.3/create-open-and-move-projects.html) |
| DBMS별 생성→연결→탐색→편집 능력 | DG-003 한 행의 다중 DBMS 판정만으로 엔진별 동작을 대표할 수 없다. 연결 목록의 DBMS마다 단계별 상태가 필요하다. | [Data Sources and Drivers](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html) |
| 데이터 소스 템플릿·클라우드 카탈로그 | DG-012, DG-015에 일부 이름만 포함된다. JetBrains Account/Backup and Sync와 AWS·GCP·Azure 공급자·플러그인 조건을 별도 추적해야 한다. | [템플릿](https://www.jetbrains.com/help/datagrip/2026.3/data-source-templates.html) · [Clouds](https://www.jetbrains.com/help/datagrip/2026.3/clouds.html) |
| 세션 템플릿·연결 전 작업·드라이버 JVM 설정 | DG-004, DG-013, DG-047의 기본 옵션과 구별되는 설정·실행 결과다. | [Data Sources and Drivers](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html) |
| tSQLt·utPLSQL 데이터베이스 테스트 | DG-045, DG-053의 스크립트 실행과 달리 테스트 구성, gutter 실행, Run 결과, 실패 재실행이 있다. | [tSQLt](https://www.jetbrains.com/help/datagrip/2026.3/run-tsqlt-tests.html) · [utPLSQL](https://www.jetbrains.com/help/datagrip/2026.3/run-utplsql-tests.html) |
| Oracle PL/SQL 디버거 | 기존 96행에 전용 행이 없다. | [디버깅](https://www.jetbrains.com/help/datagrip/2026.3/debugging-code.html) |
| Terminal·외부 도구·Run Anything·Scratch, 전체 Git/VCS 흐름 | DG-074, DG-088, DG-094~096의 현재 범위로는 도구창·설정·재시작·브랜치/PR/충돌 흐름을 판정하기 어렵다. 플러그인 조건을 분리한다. | [Terminal](https://www.jetbrains.com/help/datagrip/2026.3/terminal-emulator.html) · [DB CLI 도구](https://www.jetbrains.com/help/datagrip/2026.3/using-database-cli-tools.html) · [VCS](https://www.jetbrains.com/help/datagrip/2026.3/version-control-integration.html) |
| 2026.3 결과·그리드·Tx·도구창 변경 | DG-054/058의 결과를 편집기 탭으로 여는 동작과 SQL 팝업, DG-068의 열 고정·창 너비 맞춤·Manage Columns 팝업, DG-048/049의 Tx 버튼 상태, DG-095/096의 새 헤더 도구창과 단축키를 각각 하위흐름으로 판정해야 한다. | [2026.3 변경사항](https://www.jetbrains.com/datagrip/whatsnew/) · [데이터 보기](https://www.jetbrains.com/help/datagrip/2026.3/tables-view-data.html) |
| 2026.3 Workspace·Air·MariaDB 개체 | DG-092/093에는 Workspace Data Source 생성·자동 콘솔과 서버 간 # 참조 문법, DG-089~091에는 Air의 SQL 실행·DB 객체 참조·표 결과, DG-002/024에는 MariaDB sequence·package의 탐색·DDL을 별도 결과로 확인해야 한다. | [2026.3 변경사항](https://www.jetbrains.com/datagrip/whatsnew/) · [서버 간 질의](https://www.jetbrains.com/help/datagrip/2026.3/cross-database-queries.html) |
| 기존 감사에서 이미 발견했으나 96행 밖에 남은 화면 흐름 | 프로젝트/Files, DB 전체 검색, SQL 파일 실행 구성, Database Changes, SQL Generator, 파일 표 보기, JOIN 결과 편집, Services 세션, View 모드, Data Loader, 설정 가져오기, 일반 찾기·바꾸기, 북마크. | [이전 DataGrip 감사](reference-datagrip-audit-20261201.md) · [공통 기능 격차](reference-matrix-gap-audit-20261201.md) |

2026.3의 기본 도구창 단축키는 Database Output Alt+8, Agent Sessions Alt+2, Files Alt+4이며 Run에는 기본 단축키가 없다. 2026.3의 Database Output은 결과를 기본으로 표시하지만 Settings에서 Services 방식으로 되돌릴 수 있다. 따라서 고정 화면 하나를 맞추는 것으로 완료 판정할 수 없다. [2026.3 변경사항](https://www.jetbrains.com/datagrip/whatsnew/)

행별 JSON의 gaps 20개 그룹은 위 흐름의 출처·조건·기존 행 관계를 기록한다. 공식 사이트맵의 나머지 문서를 전부 기능으로 간주하거나 구현 요구로 확정하지 않았다. 예를 들어 개별 DBMS 연결 설명, 문제 해결 문서, 플러그인 전용 기능, 일반 IDE 도움말이 섞여 있다.

### 묶음 gap의 개별 판정 단위

기존 DG-GAP-ADDITIONAL-UI-001은 하나의 기능으로 완료 판정할 수 없도록 [전체 제목 판정 원장](datagrip-p0-topic-triage-20261202.json)의 gapRefinements에 9개 ID로 나눴다. 각 ID에 공식 진입점, 대화창 또는 도구창, 기대 결과, 기존 DG 행, 원본·Rocketbrain 확인 상태를 따로 기록했다.

| ID | 진입 → 화면 → 결과 |
| --- | --- |
| DG-AUI-01 | Explorer 범위 선택·전체 검색 → 검색창·Find 도구창 → 일치 항목 열기 |
| DG-AUI-02 | Files 또는 Explorer의 SQL 파일 실행 → Database Script 실행 구성 → Run 결과 |
| DG-AUI-03 | DB 개체 소스 수정 → Database Changes → Diff 후 제출·롤백 |
| DG-AUI-04 | Explorer 개체의 SQL Generator → 출력·배치 설정 → 복사·파일 저장·콘솔 열기 |
| DG-AUI-05 | Files의 표 형식 파일 열기 → CSV 형식 창·Data 탭 → DSV 편집 또는 XLSX 읽기 전용 보기 |
| DG-AUI-06 | 식별 가능한 JOIN 결과 편집·제출 → DML Preview → 테이블별 변경 적용 |
| DG-AUI-07 | Services 또는 세션 메뉴 → 세션·클라이언트 트리 → 상태 확인·전환·종료 |
| DG-AUI-08 | View 메뉴·빠른 전환 → 표시 모드·레이아웃 → 각 모드 진입·복귀 |
| DG-AUI-09 | 로더 스크립트·파일 가져오기 → 표 보기·매핑 → 파일 행 표시 또는 DB 반영 |

추가로 공식 본문에서 확인한 **새 후보 작업군 27개(P1 7, P2 20)**를 같은 원장의 `newIndependentCandidates`에 분리했다. 그리드 셀 SQL Expression 모드, 프로젝트 분석 준비 상태, 메뉴·도구막대 구성, Quick Lists, 업데이트 흐름, Structure 창, Drop 확인창 등이 포함된다. 그중 **4개는 CLI 명령 계약**으로 표시해 설치 화면의 버튼 수와 섞지 않았다. 후보 27개는 문서상 서로 다른 작업 흐름으로 확인했지만 설치본 작동·Rocketbrain 동등성은 모두 미검증이다.

## DBMS별 검증 단위

공식 Data Sources and Drivers 목록의 **29개 DBMS·서비스**를 JSON의 vendorCoverage에 각각 한 행으로 기록했다. [전체 제목 판정 원장](datagrip-p0-topic-triage-20261202.json)에서는 DG-VENDOR-01~29를 각각 연결·인증, Explorer·introspection, 질의 편집·실행, 결과 그리드 편집·커밋의 **4단계**로 더 나눴다. DBMS 이름 하나가 확인됐다는 이유로 4단계를 한꺼번에 완료 처리하지 않는다.

현재 Rocketbrain 0.28.0 설치본에서 연결→SQL→그리드 편집→커밋→별도 조회까지 확인된 것은 **MySQL 8.4.13과 MariaDB 11.4.8, 2/29종**이다. 이 두 종도 단일 시험 서버·쿼리·테이블의 결과이며 introspection 범위와 SQL 방언 전체를 검증한 것은 아니다. 나머지 27종의 단계별 설치본 상태는 미평가이며, 곧바로 미지원이라고 판정하지 않는다. NoSQL 공급자의 질의 언어와 그리드 편집 적용 조건도 공급자별 확인 대상으로 남겼다. Oracle 디버깅이나 PostgreSQL 범용 JDBC 조회 같은 개별 과거 기능은 이 전체 흐름 확인과 구분한다. [설치본 검증 범위](desktop-0280-installed-verification-20261202.md)

## 실제 앱에서 이어서 볼 순서

1. 별도 DataGrip 시험 프로필에서 Database Explorer의 추가 버튼과 중앙 New Data Source, File > Data Sources가 여는 선택창을 비교한다. 각 탭의 입력·Test Connection 오류·취소·저장을 분리한다.
2. File > New > Project from Version Control, Git/VCS > Clone, Settings > Version Control > GitHub > Log In to GitHub Enterprise의 진입·계정 상태·URL/저장소 선택을 확인한다. 실제 회사 저장소를 복제하거나 인증 값을 기록하지 않는다.
3. 합성 SQL/DB 상태에서 콘솔·실행·결과·그리드·가져오기·스키마 변경·비교·View·Settings의 팝업과 결과를 7개 판정 칸에 차례로 채운다.

현재 JSON의 not-observed는 실패 판정이 아니라 **아직 직접 누르지 않은 상태**다. 이후 원본과 Rocketbrain 격리 설치본을 같은 초기 상태로 맞춰 조작한 증거만 동등성 판정으로 올린다.
