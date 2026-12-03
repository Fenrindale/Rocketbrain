# DataGrip 2026.3 기능 관찰 전수 재조사

## 범위와 판정

[행별 조사표](datagrip-functional-inventory-20261202.json)는 기존 DG-001~DG-096 **96행을 빠짐없이** 기존 26개 작업 흐름 중 해당하는 흐름에 연결한다. 기존 표의 구현 92행, 부분 구현 3행, 호스트 제공 1행은 Rocketbrain의 **과거 제한 범위 구현 판정**이다. DataGrip 원본과 시작 화면·버튼·팝업·취소·오류·성공·재시작 상태가 같은지 확인한 행은 **0행**이다.

각 행에 원본 진입점, 활성 조건, 대화창 또는 팝업, 입력과 취소, 오류 결과, 성공 결과, 재시작 뒤 상태의 7개 판정 칸을 두었다. 새 Craft 캡처는 DG-001·003·012·091·095의 **진입점 또는 정적 화면**에만 근거를 준다. 해당 버튼의 클릭 결과를 관찰한 뜻은 아니다. [이전 원본 캡처와 도구 한계](reference-datagrip-audit-20261201.md)에도 선행 화면 근거가 있다.

**2026-12-03 후속 관찰:** 격리 DataGrip 2026.3과 소유 MySQL 8.4 서버에서 DB 탐색기의 키 네 개(KX-D-001·002·006·012)를 직접 눌렀다. DG-015와 연결되는 소스 복제의 초안·Cancel·Apply, DG-019와 연결되는 외부 테이블 추가 뒤 Force Refresh, DG-023과 연결되는 테이블·소스 DDL 복사와 테이블 DDL 콘솔의 화면 결과를 확인했다. 소스 선택에서 DDL 콘솔 입력은 눈에 보이는 변화가 없었고, 복제 비밀번호 재사용·다른 DBMS·Rocketbrain 설치본의 동일 조건 결과는 확인하지 않았다. 이 관찰은 기존 96행의 구현 등급이나 전체 흐름 동등성 0행을 바꾸지 않는다. [입력·화면 기록](datagrip-db-keys-cli-observation-20261203.md)

## 새 원본 화면 관찰

Craft Anything CLI 0.6.1을 클린룸 모드로 실행하고 DataGrip 2026.3의 설정·시스템·플러그인·로그를 새 D 드라이브 시험 프로필로 나눴다. 첫 실행 Import Settings 화면의 Craft 증거는 ev_939981b244a015ac02e09f39ea50d10f3afc1ca86a86b7a0072a149b7fbd1b63이다. 635×504 화면 중앙에 JetBrains IDEs·Visual Studio Code·Skip Import, 오른쪽 아래 Other Options가 보였다. 접근성 트리는 창과 기본 제어 6노드만 반환했다.

같은 격리 프로필의 두 번째 실행에서 기본 프로젝트 화면을 촬영했다. Craft 증거 ev_f44a0581e6b09c868d977b63b863f5a2c18b32a980166ef7baa35d28479ff3a9의 1379×982 화면에는 상단 프로젝트·VCS·도구창·New Session, 왼쪽 Database Explorer의 Create Data Source(PostgreSQL·MySQL·Microsoft SQL Server·All Data Sources), Connect to Cloud Provider(Google Cloud·AWS·Azure Cloud Explorer), Demo DB 3개가 보였다. 중앙에는 New Agent Session·New Data Source·Online Help·Quick Tour, 하단에는 Plugins·Theme·IntelliJ (Windows) Keymap이 보였다. 접근성 트리는 8노드였다.

새 격리 프로필로 한 번 더 첫 실행과 기본 화면을 촬영했다. Craft 증거는 첫 실행 ev_5547420413e0ede51f5b64371cba6a1983c3999cb1650f2a6921c417755a0dba, 기본 화면 ev_fc82586524d812a95f6371c27ca76b8d42eaf0262dc221593090ff2623e595ec·ev_ae5052fe1654268c2b17fde94786e285ce6a586de964b1777b903d0b28d58158이다. New Data Source 선택창을 열기 위한 CLI 보조 입력은 대상 PID·실행 경로·전경 창을 검사했고, 다른 앱이 전경이어서 클릭 전에 거부됐다.

원본 PNG는 저장소 밖 D 드라이브 시험 폴더에만 보관했다. **이 최초 촬영 시점의 원본 DataGrip 클릭 입력은 0건**이었다. 두 번째 화면이 나타난 사실을 Skip Import를 눌러 얻은 결과로 해석하지 않는다. Craft 촬영 후 시험 DataGrip 프로세스는 종료됐다. Rocketbrain 최신 설치본과 같은 화면 상태의 직접 대조도 아직 하지 않았다. 후속 키 입력은 위 별도 기록에 있다.

공식 DataGrip 2026.3 [도움말 사이트맵](https://www.jetbrains.com/help/datagrip/2026.3/sitemap.xml)의 **557개 문서 URL**을 수집해 기존 등록부가 참조한 52개 고유 URL과 대조했다. 49개는 2026.3 도움말에, 3개는 JetBrains 공식 제품 페이지에 있다. 행 단위로는 **91/96행**의 대표 문서가 버전 고정 도움말에 연결된다. 이는 문서 존재 검사이며 원본 앱 동작 관찰은 아니다. 요청한 2026.3/llms.txt는 404였고 버전 없는 llms.txt는 Getting Started로 이동하므로 사이트맵을 목차로 사용했다.

[공식 문서 제목 557개 1차 분류](datagrip-official-topic-census-20261202.json)도 별도로 기록했다. 기존 96행의 대표 도움말 49개, 신규 요구사항 검토 후보 193개, DBMS·플러그인 전용 99개, 문서·문제해결 38개, 제목만으로 판단할 수 없는 178개다. 이는 URL·제목의 **자동 선별** 결과이며 기능 수나 결손 수가 아니다.

처음 검토한 P0 제목 187개에 이어 나머지 370개도 제목과 URL을 각각 검토했다. 공식 문서 **557개 전부의 HTML·URL·SHA-256을 저장소 밖 시험 폴더에 확보**하고, 사용자 조작 문서부터 본문을 확인했다. HTML 확보 자체를 본문 검토 완료로 세지 않는다. [전체 판정 원장](datagrip-p0-topic-triage-20261202.json)의 **557개 전부**에 현재 기존 DG 행 연결 172개, 기존 gap 연결 160개, 새 독립 흐름 후보 문서 75개, 설정·DBMS·플러그인 범위 101개, 문서·문제해결 49개를 배정했다. **미분류 0개**다. 자동 1차 분류의 193개 신규 후보 수는 이 본문 판정과 구분해 보존했다.

새 독립 흐름 문서 75개는 **42개 후보 작업군**으로 묶었다. 이전 40개에 정규식 검증·설명·조각 편집과 YAML 스키마·구조 편집을 추가했다. Presentation Assistant는 DG-095의 View 하위 흐름, 메모리·부트 JDK 관리는 기존 IDE 도구 gap으로 합쳐 중복 후보를 만들지 않았다. TODO 필터·패턴 문서도 기존 TODO 후보에 연결했다. CLI 항목은 화면 기능과 구별해 별도 명령 계약으로 표시했다.

2026.3 공식 문서 **557/557개 본문을 검토**했다. 부분 검토와 제목만 검토한 문서는 각각 **0개**다. 긴 MCP Server 문서도 설정·동의·클라이언트 구성 화면과 외부 클라이언트용 API 목록을 끝까지 나눠 확인했다. 본문 검토는 문서에 적힌 계약을 분류한 것이며 모든 화면 동작을 확정한 뜻은 아니다. 원장의 각 URL에는 검토 깊이와 HTML 해시를 남겼다. [연결·복제·실행·가져오기·그리드·스키마의 하위 흐름](datagrip-p0-topic-triage-20261202.json)은 공식 본문에서 확인한 진입점, 조건, 팝업, 취소·오류·성공을 별도 필드로 기록한다. 원본 앱 클릭이나 Rocketbrain 설치본의 동등성 판정은 **0건**이다.

본문 확인으로 제목·앞부분 분류 오류 또는 불완전한 연결 121개 URL의 이전 판정을 보존해 고쳤다. 같은 분류 안에서 대상만 세분화한 98개 URL은 `targetRefinement`로 따로 기록했다. 이전 판정과 이유는 각 URL의 `previousTriage`·`correctionReason`에 남겼다. 대표 사례는 다음과 같다.

| 공식 문서 | 제목 단계의 잘못된 연결 | 본문 근거에 따른 연결 |
| --- | --- | --- |
| [Add / Edit Filter](https://www.jetbrains.com/help/datagrip/2026.3/add-edit-filter.html), [Pattern](https://www.jetbrains.com/help/datagrip/2026.3/add-edit-pattern-dialog.html) | 결과 그리드 필터·스키마 패턴 | 코드 TODO 필터·정규식 |
| [Log tab](https://www.jetbrains.com/help/datagrip/2026.3/log-tab.html) | SQL 실행 로그 | Git/VCS 로그 |
| [File Colors](https://www.jetbrains.com/help/datagrip/2026.3/settings-file-colors.html), [Scopes](https://www.jetbrains.com/help/datagrip/2026.3/settings-scopes.html) | 데이터 소스 색상·SQL resolve scope | 프로젝트 파일 scope와 색상 |
| [Server Certificates](https://www.jetbrains.com/help/datagrip/2026.3/settings-tools-server-certificates.html) | DB 연결 CA/클라이언트 인증서 | IDE 공통 서버 신뢰 저장소 |
| [Save and Revert](https://www.jetbrains.com/help/datagrip/2026.3/saving-and-reverting-changes.html) | 그리드 DML 제출 | 프로젝트 파일 저장·자동 저장·되돌리기 |
| [Object and file navigation](https://www.jetbrains.com/help/datagrip/2026.3/database-object-and-file-navigation.html) | SQL 참조→정의 | Files·Explorer의 Select In과 파일 경로 탐색 |
| [Database objects](https://www.jetbrains.com/help/datagrip/2026.3/database-objects.html) | 개체 생성·수정 | 개별 개체 문서로 가는 목차 페이지 |

예를 들어 공식 [SQL 실행](https://www.jetbrains.com/help/datagrip/2026.3/run-a-query.html)과 [실행 설정](https://www.jetbrains.com/help/datagrip/2026.3/query-execution.html)은 Ctrl+Enter가 커서·선택 영역·첨부 데이터 소스·설정에 따라 문장 선택창 또는 다른 실행 범위를 열 수 있음을 설명한다. 첫 번째 취소는 로컬 실행을 멈추고, 반복 취소는 서버 프로세스 종료 경고로 이어질 수 있다. [연결 설정](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html)은 암호 저장 기간, URL-only 평문 취급, Test Connection·Problems, 드라이버/SSH/SSL/스키마 탭을 별도로 설명한다. [프로젝트 보안](https://www.jetbrains.com/help/datagrip/2026.3/project-security.html)은 복제 뒤 Trust·Safe Mode·열지 않기를 구분하며 Safe Mode에서는 DB 연결과 VCS를 비활성화한다. 이 하위 상태를 메뉴 하나의 유무로 완료 처리할 수 없다.

추가 본문에서는 [Data sources](https://www.jetbrains.com/help/datagrip/2026.3/managing-data-sources.html)의 프로젝트/전역 연결 이동, 암호를 유지하는 복제와 암호를 제외하는 XML·ZIP 내보내기를 구분했다. [Files 도구창](https://www.jetbrains.com/help/datagrip/2026.3/files-tool-window.html)에는 파일 보기를 바꾸는 메뉴와 미리보기·중첩·탭 정책이 있고, Detach는 디스크 파일을 남기며 Delete는 실제 파일을 지운다. [Output and Results](https://www.jetbrains.com/help/datagrip/2026.3/output-and-results.html)는 결과 위치를 편집기·Services·Database Output 중에서 바꾸고 자동 열림·포커스 조건도 설정한다. [SQL Resolution Scopes](https://www.jetbrains.com/help/datagrip/2026.3/settings-languages-sql-resolution-scopes.html)는 상위 폴더 매핑 추가 시 자식 설정을 상속할지 보존할지 묻는다. [CSV 파일 표 편집](https://www.jetbrains.com/help/datagrip/2026.3/editing-csv-and-tsv-files.html)은 Text/Data 전환 전에 CSV 형식 창과 10행 미리보기를 사용한다. 각 항목의 본문 근거는 원장 `bodyFinding`에 기록했다.

[Appearance 설정](https://www.jetbrains.com/help/datagrip/2026.3/settings-appearance.html) 본문을 바탕으로 DG-095의 View 수용 기준을 **15개 상태**로 분해했다. 메인 메뉴의 3가지 위치, Compact, 도구창 막대·이름, Widescreen, 좌우 Side-by-side, 도구창별 크기, 토글 팝업 유지, 에디터 탭, Files 보기·위치, 도구창 고정·모드·저장 레이아웃·이동·크기, 탐색·상태 막대가 각각 진입점·옵션·적용 결과·취소·재시작 판정을 가진다. 공식 [Settings 창](https://www.jetbrains.com/help/datagrip/2026.3/settings-preferences-dialog.html)은 OK가 적용 후 닫기, Apply가 열린 채 적용, Cancel이 미적용 변경 폐기라고 설명한다. 개별 팝업·드래그의 취소와 대부분의 재시작 결과는 설치본에서 확인하기 전까지 미검증이다. [플러그인 관리](https://www.jetbrains.com/help/datagrip/2026.3/managing-plugins.html)도 Marketplace·로컬 파일·사용자 저장소·프로젝트 필수 플러그인·업데이트·재시작의 독립 흐름으로 올렸다. GitHub Enterprise 연동에는 별도 GitHub 플러그인 설치 조건이 연결되지만, 플러그인 관리 자체를 복제 기능 하나로 합치지 않는다.

[도구창](https://www.jetbrains.com/help/datagrip/2026.3/tool-windows.html)과 [레이아웃](https://www.jetbrains.com/help/datagrip/2026.3/tool-window-layouts.html) 본문은 헤더 단일 막대와 측면 막대, 아이콘 고정·해제, Dock Pinned/Unpinned·Undock·Float·Window, 레이아웃 저장·적용·초기화, 다중 프레임을 서로 다른 흐름으로 설명한다. [키맵 설정](https://www.jetbrains.com/help/datagrip/2026.3/settings-keymap.html)은 기본 키맵 수정 시 하위 사용자 키맵 생성, 키·마우스 입력 대화창, 검색·충돌·복구 상태를 구분한다. DG-096에 3개 수용 상태로 추가했다. [프로젝트](https://www.jetbrains.com/help/datagrip/2026.3/working-with-projects.html)는 데이터 소스·콘솔·첨부 디렉터리·설정의 결합이며, Git 복제 디렉터리는 Files에 첨부 디렉터리로 나타난다. 따라서 복제 URL 제출만으로 프로젝트 가져오기를 완료로 판정하지 않는다.

[SQL 파일 실행 구성](https://www.jetbrains.com/help/datagrip/2026.3/run-debug-configuration-database-script.html)은 대상 데이터 소스·스키마, SQL 텍스트·파일, 실행 전 작업, 결과창 자동 열기·포커스를 나눠 설정한다. [실행 구성](https://www.jetbrains.com/help/datagrip/2026.3/run-debug-configuration.html) 본문에 따르면 Run 위젯은 기본 툴바에 없으며 사용자가 추가한다. [인트로스펙션 깊이](https://www.jetbrains.com/help/datagrip/2026.3/introspection-levels.html)의 1·2·3단계 조절은 Oracle, MySQL, MariaDB, Microsoft SQL Server, PostgreSQL, Amazon Redshift에 한정된다. [객체 소스 수정](https://www.jetbrains.com/help/datagrip/2026.3/update-source-code-of-database-objects.html)은 유효한 마이그레이션의 미리보기가 기본으로 숨겨져 있고 설정을 켜야 표시된다. 서버 변경과 충돌하면 동기화·강제 적용·로컬 되돌리기·유지·병합이 갈린다. 각 상태는 DG-045·017·020·081의 별도 수용 기준으로 남겼다.

[플러그인 저장소](https://www.jetbrains.com/help/datagrip/2026.3/custom-plugin-repositories.html)는 URL 추가·수정·삭제와 Check Now 검사를 수행한다. [프로젝트·IDE 설정](https://www.jetbrains.com/help/datagrip/2026.3/configuring-project-and-ide-settings.html)의 백업·기본값 복구·가져오기는 재시작 흐름이고, [파일 인코딩](https://www.jetbrains.com/help/datagrip/2026.3/encoding.html)의 Reload는 파일을 보존하지만 Convert는 파일을 덮어쓴다. [Smart Keys](https://www.jetbrains.com/help/datagrip/2026.3/settings-smart-keys.html)와 [접근성](https://www.jetbrains.com/help/datagrip/2026.3/accessibility.html)은 기존 행에서 빠진 독립 후보로 기록했다. [OAuth 2.0](https://www.jetbrains.com/help/datagrip/2026.3/oauth-2-0-authorization.html) 문서는 HTTP Client 전용이므로 GitHub Enterprise 계정 로그인 근거로 사용하지 않는다.

[테이블 필터](https://www.jetbrains.com/help/datagrip/2026.3/tables-filter.html)와 [정렬](https://www.jetbrains.com/help/datagrip/2026.3/tables-sort.html)은 데이터 편집기의 Ctrl+Alt+Shift+F를 WHERE/ORDER BY **Show Filter**로 설명하지만, [Data Editor and Viewer](https://www.jetbrains.com/help/datagrip/2026.3/data-editor-and-viewer.html)는 같은 키를 셀의 **Full-Text Search**로 표기한다. 탐색기의 DB 전체 검색도 같은 키를 사용한다. 같은 데이터 편집기 안에서 공식 문서 설명이 충돌하므로 실제 분기는 원본 설치본에서 직접 입력할 때까지 **미판정**이다. Ctrl+F의 Filter Rows, 테이블 데이터의 서버 ORDER BY와 쿼리 결과의 로컬 정렬도 별도 결과다. [정의 보기](https://www.jetbrains.com/help/datagrip/2026.3/viewing-definition.html)는 Ctrl+hover 뒤 링크·툴팁·클릭 이동, Ctrl+Shift+I 팝업, F4 닫기와 Ctrl+Enter 팝업 유지의 흐름을 설명한다. 이들은 DG-039·060·061·096에 정적 수용 기준으로 연결했고 설치본의 키·마우스 입력이 같은 결과를 내는지는 아직 검증하지 않았다. Rocketbrain 소스 정적 대조에서는 `desktop/keyboard-defaults.cjs:293`의 해당 키가 `rocketbrain.db.searchRows` 한 경로에만 연결된다. 이는 데이터 편집기 Show Filter 경로가 정적 선언에 보이지 않는 P0 격차이며 설치본 결과 판정은 아니다.

[공식 Windows 키맵](https://www.jetbrains.com/help/datagrip/2026.3/reference-keymap-win-default.html)은 Database Explorer의 기본 단축키를 N/A로 표기한다. 기존 400개 키맵 원장과 별도 보조 입력 S16의 관계를 유지하며 새 키를 검증 완료 수에 합산하지 않는다. [MongoDB/DocumentDB SQL](https://www.jetbrains.com/help/datagrip/2026.3/sql-for-mongodb.html)은 SELECT 일부를 JavaScript로 번역하며 Show Translated Script 미리보기를 제공한다. 일반 SQL DML 지원과 동일하게 세지 않는다. [Inspections in DataGrip](https://www.jetbrains.com/help/datagrip/2026.3/datagrip-inspections.html)은 기능 화면이 아닌 문서 목차로 정정했다.

[Oracle PL/SQL 디버깅](https://www.jetbrains.com/help/datagrip/2026.3/debugging-code.html)은 권한·With DEBUG 컴파일·중단점·Graceful/Native 실행·프레임/Watch·중지 상태로 나눴다. [DB와 버전 관리](https://www.jetbrains.com/help/datagrip/2026.3/databases-in-the-version-control-system.html)는 저장소 Clone/Attach 뒤 DDL Data Source 덤프·매핑·동기화·마이그레이션 미리보기와 실행까지 이어진다. [Terminal](https://www.jetbrains.com/help/datagrip/2026.3/terminal-emulator.html)은 2026.3에서 기본 번들·활성이라고 설명하지만 [Terminal 설정](https://www.jetbrains.com/help/datagrip/2026.3/settings-tools-terminal.html)에는 일반적인 설치 안내가 남아 있다. 이 문서 차이는 설치본 확인 전까지 미판정으로 두고, Classic/Reworked 엔진·셸·단축키 우선순위는 별도 조건으로 기록했다. 공통 IDE 디버거 설명의 탭을 Oracle 전용 화면으로 간주하지 않으며, 이 흐름의 원본 UI 조작과 Rocketbrain 동등성은 아직 검증하지 않았다.

[Git 작업](https://www.jetbrains.com/help/datagrip/2026.3/commit-and-push-changes.html)은 파일 추적, 부분 커밋, 커밋 검사, 푸시 검토·거절·보호 브랜치 결과를 나눴다. [Git Log](https://www.jetbrains.com/help/datagrip/2026.3/log-tab.html)의 브랜치·그래프/커밋·변경 파일 패널과 [충돌 해결](https://www.jetbrains.com/help/datagrip/2026.3/resolve-conflicts.html)의 세 패널 편집기, Abort·Continue·Finish도 독립 수용 상태다. [Run Anything](https://www.jetbrains.com/help/datagrip/2026.3/running-anything.html), [Scratch](https://www.jetbrains.com/help/datagrip/2026.3/scratches.html), [외부 도구](https://www.jetbrains.com/help/datagrip/2026.3/configuring-third-party-tools.html)는 메뉴·단축키·선택창·설정·출력창을 각각 추적한다. [AWS](https://www.jetbrains.com/help/datagrip/2026.3/clouds-aws.html)·[Azure](https://www.jetbrains.com/help/datagrip/2026.3/clouds-azure.html) Cloud Provider 목록은 계정 연결과 목록 선택 뒤에도 개별 DB 인증·Test Connection이 남는 2단계 흐름이다. [Google Cloud SQL](https://www.jetbrains.com/help/datagrip/2026.3/connect-to-google-cloud-sql-instances.html)의 외부 Proxy·JDBC Connector·허용 네트워크 경로는 목록 선택 방식과 달라 공급자 연결 계약으로 옮겼다.

마지막 20개 본문에서는 [정규식 편집 도구](https://www.jetbrains.com/help/datagrip/2026.3/regular-expression-syntax-reference.html)의 Alt+Enter가 검사 대화창·설명 툴팁·원본과 동기화되는 조각 편집기를 연다는 점을 확인했다. [YAML 편집](https://www.jetbrains.com/help/datagrip/2026.3/yaml.html)은 스키마 선택·앵커 이동·구조 편집의 독립 후보이며, 플러그인 포함 여부는 설치본에서 확인해야 한다. [HTTP Client](https://www.jetbrains.com/help/datagrip/2026.3/http-client-in-product-code-editor.html)는 별도 플러그인의 요청 편집·실행·응답 화면을 조건부 계약으로 기록했다. 암호화·응답 객체·JavaScript 참조 페이지는 해당 플러그인의 스크립트 API로 구분했다. [MCP Server](https://www.jetbrains.com/help/datagrip/2026.3/mcp-server.html)의 설정 화면과 외부 도구 API도 분리했다. [Kubernetes](https://www.jetbrains.com/help/datagrip/2026.3/kubernetes.html)·[Terraform](https://www.jetbrains.com/help/datagrip/2026.3/terraform.html)·[Markdown](https://www.jetbrains.com/help/datagrip/2026.3/markdown.html)·Docker 튜토리얼은 플러그인·외부 실행기 조건을 붙였고 기본 SQL·DB 지원으로 세지 않았다. [FAQ](https://www.jetbrains.com/help/datagrip/2026.3/faq-about-datagrip.html)와 [릴리즈 노트](https://www.jetbrains.com/help/datagrip/2026.3/release-notes-datagrip.html)의 조작 정보는 기존 행과 gap에 연결했다.

[검사 실행](https://www.jetbrains.com/help/datagrip/2026.3/running-inspections.html)은 편집기 문제 위젯·Problems 창·범위 분석·단일 검사·커밋 전 검사로 나뉜다. [검사 설정](https://www.jetbrains.com/help/datagrip/2026.3/disabling-and-enabling-inspections.html)의 프로필 비활성화, 일부 코드 억제, 강조만 끄고 수정 제안은 유지하기도 서로 다르다. [검색](https://www.jetbrains.com/help/datagrip/2026.3/search-in-ide.html)은 Explorer의 Speed Search, 선택한 DB 범위의 전체 검색, 결과 현재 페이지의 Find, Search Everywhere가 별개다. [언어 주입](https://www.jetbrains.com/help/datagrip/2026.3/using-language-injections.html)은 일시 적용·주석으로 유지·조각 편집·해제를 구별한다. 이 화면별 조건을 DG-022·034·042·096 수용 기준에 추가했다.

[Cache 무효화](https://www.jetbrains.com/help/datagrip/2026.3/invalidate-caches.html)는 DB 메타데이터 갱신과 달리 IDE 유지보수이며 재시작 전에는 캐시를 삭제하지 않는다. [Code | Generate](https://www.jetbrains.com/help/datagrip/2026.3/generating-code.html)의 DB 엔티티 생성·Java POJO 스크립트와 [SQL 리팩터링](https://www.jetbrains.com/help/datagrip/2026.3/refactoring-source-code.html)의 CTE·루틴 추출은 기존 SQL Generator·Rename과 다른 후보 작업으로 분리했다. [폴더 비교](https://www.jetbrains.com/help/datagrip/2026.3/comparing-files-and-folders.html)의 방향별 파일 동기화도 SQL 파일 Diff와 별도 후보로 기록했다. 목차만 있는 Editor 설정·도구창 참조·쿼리/결과 개요 문서는 독립 화면 기능에서 제외했다.

[SQL 코드 스타일](https://www.jetbrains.com/help/datagrip/2026.3/configure-the-sql-code-style.html)은 방언·데이터 소스별 규칙, 프로젝트·IDE 스킴, 여덟 설정 패널과 미리보기를 구별한다. [파일 재포맷](https://www.jetbrains.com/help/datagrip/2026.3/reformat-and-rearrange-code.html)은 즉시 실행과 범위 대화창, 저장·커밋 시 실행, 제외 패턴이 별도다. [Diff Viewer](https://www.jetbrains.com/help/datagrip/2026.3/differences-viewer.html)는 로컬 쪽만 편집 가능한 비교, 합치기, 다음 변경 이동을 제공한다. [Live Templates](https://www.jetbrains.com/help/datagrip/2026.3/using-live-templates.html)는 편집기 약어와 Explorer 개체의 SQL Scripts 문맥 템플릿을 구별한다. [다이어그램](https://www.jetbrains.com/help/datagrip/2026.3/creating-diagrams.html)은 생성 뒤 표시·레이아웃·내보내기·그래프 분석까지 수용 기준을 확장했다.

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

추가로 공식 본문에서 확인한 **새 후보 작업군 42개(P1 15, P2 27)**를 같은 원장의 `newIndependentCandidates`에 분리했다. 그리드 셀 SQL Expression 모드, 프로젝트 분석 준비 상태, 메뉴·도구막대 구성, Quick Lists, 업데이트 흐름, Structure 창, Drop 확인창, 정규식 편집 도구, YAML 편집 등이 포함된다. 그중 **4개는 CLI 명령 계약**으로 표시해 설치 화면의 버튼 수와 섞지 않았다. 후보 42개에는 진입점·활성 조건·팝업·입력과 취소·오류·성공·재시작의 7개 수용 칸을 각각 뒀다. 문서에서 알 수 없는 칸은 미확인으로 남겼다. 문서상 서로 다른 작업 흐름으로 확인했지만 설치본 작동·Rocketbrain 동등성은 모두 미검증이다.

## DBMS별 검증 단위

공식 [Data sources](https://www.jetbrains.com/help/datagrip/2026.3/managing-data-sources.html)와 [Other databases](https://www.jetbrains.com/help/datagrip/2026.3/other-databases.html)는 **Complete Support 29종과 Basic Support 22종, 총 51종**을 구분한다. 기존 JSON의 `vendorCoverage` 29종은 Complete만 담았으므로 Basic 22종을 별도 지원 수준으로 추가했다. [전체 판정 원장](datagrip-p0-topic-triage-20261202.json)에서는 DG-VENDOR-01~51을 각각 연결·인증, Explorer·introspection, 질의 편집·실행, 결과 그리드 편집·커밋의 **4단계**로 나눴다. DBMS 이름 하나가 확인됐다는 이유로 4단계를 한꺼번에 완료 처리하지 않는다.

Basic Support의 공식 범위는 JDBC 메타데이터 기반 탐색과 SQL:2016 강조다. DBMS 고유 개체가 Explorer에 빠질 수 있고 SQL 오류 강조는 제공되지 않는다. 결과 그리드의 편집·커밋은 각 드라이버와 서버 조건을 확인할 때만 판정한다. Complete Support도 모든 개체의 편집을 뜻하지 않는다. 공식 [Couchbase Query Service](https://www.jetbrains.com/help/datagrip/2026.3/couchbase-query.html)와 [Redis](https://www.jetbrains.com/help/datagrip/2026.3/redis.html) 문서는 데이터 편집 미지원을 명시하므로 두 공급자의 4단계 중 결과 그리드 편집·커밋은 원본 **적용 불가**, 데이터 보기는 별도 수용 대상으로 기록했다. 22종 Basic을 포함한 나머지 공급자도 Rocketbrain 설치본과 원본 DataGrip 같은 흐름을 아직 직접 비교하지 않았다.

현재 Rocketbrain 0.28.0 설치본에서 연결→SQL→그리드 편집→커밋→별도 조회까지 확인된 것은 **MySQL 8.4.13과 MariaDB 11.4.8, Complete 29종 중 2종**이다. 이 두 종도 단일 시험 서버·쿼리·테이블의 결과이며 introspection 범위와 SQL 방언 전체를 검증한 것은 아니다. 다른 Complete 27종과 Basic 22종의 단계별 설치본 상태는 미평가이며, 곧바로 미지원이라고 판정하지 않는다. NoSQL 공급자의 질의 언어와 그리드 편집 적용 조건도 공급자별 확인 대상으로 남겼다. Oracle 디버깅이나 PostgreSQL 범용 JDBC 조회 같은 개별 과거 기능은 이 전체 흐름 확인과 구분한다. [설치본 검증 범위](desktop-0280-installed-verification-20261202.md)

## 실제 앱에서 이어서 볼 순서

1. 별도 DataGrip 시험 프로필에서 Database Explorer의 추가 버튼과 중앙 New Data Source, File > Data Sources가 여는 선택창을 비교한다. 각 탭의 입력·Test Connection 오류·취소·저장을 분리한다.
2. File > New > Project from Version Control, Git/VCS > Clone, Settings > Version Control > GitHub > Log In to GitHub Enterprise의 진입·계정 상태·URL/저장소 선택을 확인한다. 실제 회사 저장소를 복제하거나 인증 값을 기록하지 않는다.
3. 합성 SQL/DB 상태에서 콘솔·실행·결과·그리드·가져오기·스키마 변경·비교·View·Settings의 팝업과 결과를 7개 판정 칸에 차례로 채운다.

현재 JSON의 not-observed는 실패 판정이 아니라 **아직 직접 누르지 않은 상태**다. 이후 원본과 Rocketbrain 격리 설치본을 같은 초기 상태로 맞춰 조작한 증거만 동등성 판정으로 올린다.
