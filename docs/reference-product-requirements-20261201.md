# IntelliJ IDEA·DataGrip 재관찰과 1.0 요구사항 기준

기준일은 2026년 12월 1일이다. Rocketbrain 1.0의 비교 대상은 이 PC에 설치된 Windows용 IntelliJ IDEA 2026.3과 DataGrip 2026.3이다. 색·아이콘·제품 이름은 별도 디자인으로 둘 수 있지만, 사용자가 기능을 찾는 위치와 시작부터 완료까지의 흐름은 원본과 대조한다. 이 문서는 구현 완료 선언이 아니라 다음 구현의 기준이다.

## 근거와 현재 관찰 범위

Craft Anything CLI 0.6.1의 `--clean-room native-window-capture`로 두 제품의 초기 화면을 다시 촬영했다. IntelliJ Home 증거는 `ev_a666ec0118d6f62cbd328d18307c6588222fe5adb2a7c7695fe698a8c832abfa`, DataGrip 기본 화면 증거는 `ev_95b126fbf612589e2ae58fbb2e401c48f49a755305da99a17381764137635724`다. 공식 [IDE 설정 경로 분리 방법](https://support.jetbrains.com/hc/en-us/articles/40501983422098-Changing-IDE-default-directories-used-for-config-plugins-and-caches-storage)으로 만든 새 프로필에서는 두 제품 모두 첫 실행의 Import Settings 화면을 촬영했다(IntelliJ `ev_72314f6a40d80f611c14b31652e3626e5930337deb3e41013b7bb2f337ca9de2`, DataGrip `ev_f8fcd18ab6058d873c51ea06c658c675cc99e6986f1a87b39e4b46d052be735b`). 화면 파일은 로컬 `research/captures/`에 보관하며 공개 저장소에는 원본 UI 캡처를 싣지 않는다. 이전의 IntelliJ 열린 Maven 프로젝트와 DataGrip SQL 편집기 캡처는 별도 시점의 화면 근거다. [IntelliJ 관찰](reference-idea-audit-20261201.md) · [DataGrip 관찰](reference-datagrip-audit-20261201.md)

같은 빈 프로필을 두 번째 실행했을 때 IntelliJ는 최근 프로젝트가 없는 Home(`ev_e3e3915e63236b73055ff3029ea22ca476814d231bae284996e514098fa4fcd1`), DataGrip은 Database Explorer와 New Data Source가 있는 `default` 프로젝트(`ev_802618f85c377b87a3abf2072daf4fdd02024d24aabe3514b86e90d15ccaeeb0`)가 나타났다. DataGrip 화면에는 클라우드 가져오기 안내·빠른 둘러보기·알림도 보였으나, 이는 새 프로필의 조건부 안내로 기록하고 항상 표시되는 기본 배치로 고정하지 않는다. 첫 실행의 Skip Import를 직접 누른 뒤 화면으로 전환되는 과정은 아직 관찰하지 않았다.

12월 1일의 초기 촬영에서 두 제품의 Windows 접근성 트리는 각각 시스템 요소 8개만 반환했다. 이후 대상 창을 확인한 Craft CLI 입력으로 IntelliJ의 단일 POM 신뢰 창과 DataGrip의 PostgreSQL 데이터 소스 창·전체 공급자 메뉴를 열어 제한된 입력 결과를 관찰했다. [IntelliJ 신뢰 창 입력](idea-trust-cli-input-observation-20261203.md)과 [DataGrip 설정 창 입력](datagrip-postgresql-data-source-dialog-observation-20261203.md)의 범위 밖인 가져오기 전체, 설정·리팩터링·그리드의 창과 결과는 아직 직접 확인하지 않았다. 해당 동작은 [IntelliJ 공식 UI 설명](https://www.jetbrains.com/help/idea/guided-tour-around-the-user-interface.html), [DataGrip 공식 UI 설명](https://www.jetbrains.com/help/datagrip/guided-tour-around-the-user-interface.html)과 기능별 공식 설명서에서 요구사항으로 읽었으며, 실제 설치본 조작 관찰과 구분한다.

기존 216개 인벤토리의 원본 근거는 `문서 확인` 198개와 `미확인` 18개다. 이번에 18개 항목의 공식 출처 페이지를 다시 열어 현재 접근 가능함을 확인했다. 이는 해당 기능의 설치 상태·에디션·선택 플러그인 조건을 확인한 결과가 아니므로 원래 `미확인` 등급은 유지한다. 예를 들어 [Spring Debugger](https://www.jetbrains.com/help/idea/spring-debugger.html), [Java Stream Debugger](https://www.jetbrains.com/help/idea/analyze-java-stream-operations.html)는 별도 플러그인 조건이 있다. 이 목록은 기능 주제를 세는 단위이며 메뉴·팝업·상태별 행동의 전수 목록이 아니다. 과거 범위의 `implemented` 199개와 선정된 Windows 키맵 400개 기록도 현재 Desktop의 전체 동등성 점수가 아니다. [216행 요구사항 등록부](reference-requirements-20261201.json) · [기능표와 키맵의 범위 감사](reference-matrix-gap-audit-20261201.md)

## 다시 정리한 사용자 흐름

| 흐름 | 기존 표와 새 요구사항 | 1.0에서 확인할 결과 |
| --- | --- | --- |
| 새 사용자 첫 실행 | `BOTH-WF-FIRST-RUN-001` | Import Settings의 JetBrains IDEs·Visual Studio Code·Skip Import·Other Options를 보여 주고, 선택·건너뛰기 뒤 제품의 첫 작업 화면으로 이어진다. |
| 일반 찾기·바꾸기 | `BOTH-WF-FIND-REPLACE-001` | 현재 파일과 프로젝트 범위의 찾기·바꾸기를 Edit 메뉴와 기본 키에서 열고, 범위·정규식·미리보기·Find 창·적용·취소·Undo를 확인한다. DB 그리드의 Ctrl+F는 SQL 편집기와 문맥을 구분한다. |
| 북마크 | `BOTH-WF-BOOKMARKS-001` | gutter·파일 트리·탭과 F11/Ctrl+F11에서 북마크를 추가하고, Shift+F11 및 Bookmarks 창에서 목록·이동·삭제·충돌·재시작 상태를 확인한다. |
| 첫 화면·프로젝트 | IDEA-001/002, `IDEA-WF-LOCAL-OPEN-001`·`IDEA-WF-MODEL-IMPORT-001`·`IDEA-WF-SOURCE-IMPORT-001`·`IDEA-WF-NEW-PROJECT-001`·`IDEA-WF-VCS-CLONE-001`; DG-094/095, `DG-WF-PROJECT-001`·`DG-WF-VCS-CLONE-001` | 빈 상태의 Open/New/Clone/Recent, 선택·신뢰·창 분기, 프로젝트 JDK·동기화, DataGrip의 Attach/New Window/This Window와 Files·Scratch·Consoles까지 이어진다. |
| Java 편집·탐색 | IDEA-003~023/036~041/119 | 편집기의 참조 클릭, 검색, 완성, 빠른 수정과 문제 표시가 파일·모듈·색인 상태에 따라 같은 위치에서 열리고 올바른 대상으로 이동한다. |
| Java 리팩터링 | IDEA-024~035 | 편집기·Project 메뉴와 단축키가 같은 대화창을 열며 입력 검증, 충돌, 미리보기, 취소, 적용, Undo와 실제 소스 결과가 일치한다. |
| JVM·Spring·JPA | IDEA-042~068/120 | 프로젝트 SDK·빌드 모델과 Spring/Beans·Persistence·JPA Console의 정적·실행 중 상태를 구분한다. 플러그인·프로젝트 조건에 따라 진입점을 표시한다. |
| 빌드·실행·디버그·테스트 | IDEA-069~089 | Maven/Gradle 재동기화, 실행 구성, Build/Run/Debug/Test/Coverage 창과 gutter 동작이 한 프로젝트 모델을 따른다. 성공·실패·취소·재실행을 확인한다. |
| VCS·원격·보조 도구 | IDEA-090~118 | 프로젝트·브랜치 위젯, Commit/Diff와 원격/HTTP/Terminal/설정·플러그인 기능을 제품/프로젝트 조건에 맞는 메뉴와 도구창에서 찾는다. |
| 데이터 소스·프로젝트 | DG-001~026/094~095, `DG-WF-PROJECT-001`·`DG-WF-DATASOURCES-001`·`DG-WF-CLOUD-DISCOVERY-001`·`DG-WF-DATA-SOURCE-TEMPLATES-001` | 왼쪽 Explorer의 추가와 중앙 New Data Source가 같은 설정으로 연결된다. 드라이버, 인증, SSH/TLS, 스키마, 연결 검사와 저장·취소를 DBMS별로 확인한다. |
| SQL 작성·세션 | DG-027~054/096 | 현재 데이터 소스·방언·세션이 중앙 SQL 편집기, 완성·탐색·리팩터링, 문장/스크립트 실행, Parameters 팝업과 트랜잭션에 일관되게 적용된다. |
| 결과·계획·그리드 | DG-055~068/076~077/095~096 | 하단 Output/Result/Query Plan, 여러 결과와 세션, 페이지·필터·정렬·셀 편집·Submit·Commit/Rollback이 같은 작업 화면에서 이어진다. |
| 데이터·스키마 작업 | DG-069~088, `DG-WF-DDL-MAPPING-001` | Export/Import, Compare Data, Create/Modify, 구조 비교·Migration, 지속 DDL 매핑, ERD를 대상 개체의 메뉴에서 시작하고 미리보기·취소·오류·완료를 확인한다. |
| Oracle 디버거 | `DG-FN-ORACLE-DEBUG-001` | Oracle PL/SQL의 Debug 컴파일, 중단점, Step, 식 평가, Watch, Debug 창과 권한·오류 상태를 검증한다. 다른 DBMS에 같은 기능을 가정하지 않는다. |
| AI·확장·조건부 기능 | IDEA-111~118, DG-089~093 | 기본 설치와 선택 플러그인·로그인·외부 서비스가 필요한 기능을 구분한다. 실제 제공 조건을 확인하기 전에는 기본 기능으로 계산하지 않는다. |
| View·Window·설정·키맵 | IDEA-001/111~118, DG-095/096와 키맵 400개 | 도구창 버튼·메뉴·우클릭·헤더·단축키가 같은 화면을 열고, 이동·숨김·복원·사용자 배치·재시작이 유지된다. 편집기·탐색기·그리드의 포커스 충돌도 판정한다. |

위 표는 상위 작업 흐름이다. IntelliJ 120행은 [16개 세부 흐름](reference-idea-audit-20261201.md), DataGrip 96행은 [26개 세부 흐름](reference-datagrip-audit-20261201.md)에 모두 매핑했다. 각 행의 원래 설명·공식 출처·과거 구현 범위는 [등록부](reference-requirements-20261201.json)에서 확인한다.

공식 설명서를 다시 대조하면서 기존 행에 묻힌 세부 화면도 따로 적었다. IntelliJ는 편집기 탭·분할, 저장과 외부 변경, 소스 루트, Build/Run 창, Local History 복구, Run Anything, 알림, 최근 파일·위치 팝업과 View 화면 모드를 [IntelliJ 세부 감사](reference-idea-audit-20261201.md)에 추가한다. DataGrip은 DB 범위 전체 검색, SQL 파일 실행 구성, Database Changes, SQL Generator, 파일을 표로 열기, JOIN 결과의 편집 조건, Services 세션, View 화면 모드, 사용자 Data Loader를 [DataGrip 세부 감사](reference-datagrip-audit-20261201.md)에 추가한다. 모두 **공식 문서 근거**이며 설치본의 내부 조작 결과로 계산하지 않는다.

## 새로 발견한 요구사항과 정정

1. 두 제품을 빈 시험 프로필에서 실행하면 Home/Database Explorer보다 먼저 **Import Settings**가 나온다. 기존 표에는 이 첫 실행 단계가 없었다. `BOTH-WF-FIRST-RUN-001`로 추적한다. [IntelliJ 첫 실행 안내](https://www.jetbrains.com/help/idea/how-to-move-to-intellij-idea-from-vs-code.html)
2. IntelliJ 프로젝트 가져오기는 기존 216행에 독립 흐름으로 없었다. 처음에는 `IDEA-WF-IMPORT-001` 하나로 추적했으나 [분해 근거](requirements-missing-workflow-proposals-20261203.md)에 따라 로컬 Open·외부 모델·기존 소스·새 프로젝트·VCS Clone의 다섯 정식 흐름으로 **대체**했다. 과거 ID는 계수하지 않는다. [공식 가져오기 안내](https://www.jetbrains.com/help/idea/2026.3/import-project-or-module-wizard.html)
3. DataGrip의 Oracle PL/SQL 디버거는 기존 DG-001~096에 없었다. `DG-FN-ORACLE-DEBUG-001`로 추적하고 Oracle만 지원한다는 제품 조건을 기록한다. [공식 디버깅 안내](https://www.jetbrains.com/help/datagrip/debugging-code.html)
4. DataGrip의 프로젝트 생성·열기·최근 항목, 디렉터리 연결과 Files·Scratch·Consoles는 DG-094/095에 지나치게 넓게 묶여 있었다. `DG-WF-PROJECT-001`로 분리한다. [프로젝트 안내](https://www.jetbrains.com/help/datagrip/create-open-and-move-projects.html) · [Files 창](https://www.jetbrains.com/help/datagrip/files-tool-window.html)
5. DG-075의 테이블·뷰·materialized view 출력 비교와 두 쿼리 결과 비교는 각각 [Compare Data](https://www.jetbrains.com/help/datagrip/compare-data.html)와 [Query results](https://www.jetbrains.com/help/datagrip/viewing-query-results.html)에 근거가 있다. 이전 제목의 데이터 `sync`와 생성 sync SQL은 두 설명서에서 확인되지 않아 Rocketbrain 별도 기능으로 구분한다.
6. 두 제품의 기존 표에는 일반 텍스트 [찾기·바꾸기](https://www.jetbrains.com/help/idea/finding-and-replacing-text-in-project.html)와 [Bookmarks 도구창](https://www.jetbrains.com/help/datagrip/bookmarks.html)이 독립 사용자 흐름으로 없었다. 각각 `BOTH-WF-FIND-REPLACE-001`, `BOTH-WF-BOOKMARKS-001`로 추적한다. 두 기능의 제품 화면·입력 결과는 아직 직접 확인하지 않았다.

## 기능별 완료 판정

각 기능은 **원본 제품의 시작 상태 → 버튼·메뉴·우클릭·키의 정확한 진입 위치와 활성 조건 → 팝업의 필드·기본값·유효성 검사 → 확인·취소·오류 → 결과 화면과 초점 → 설정 변경·재시작 뒤의 상태**를 기록한다. Rocketbrain은 같은 합성 프로젝트 또는 시험 DBMS에서 같은 입력 순서와 결과를 설치본에서 확인해야 한다. 기본 버튼이 필요한 작업을 명령 팔레트에서만 실행하거나 내부 엔진 테스트만 통과하면 완료로 판정하지 않는다.

DataGrip은 각 DBMS마다 연결·탐색·SQL·결과·편집·DDL·재연결을 별도로 판정한다. 공식 설정 화면에는 여러 엔진별 연결 경로가 있지만, 한 엔진의 성공을 다른 엔진에 적용하지 않는다. [Data Sources and Drivers](https://www.jetbrains.com/help/datagrip/data-sources-and-drivers-dialog.html)

다음 관찰 순서는 **IntelliJ 프로젝트 가져오기와 Java 일상 작업 → DataGrip 데이터 소스·SQL·결과·그리드 → View/Settings·팝업·오류·취소 → 나머지 조건부 기능**이다. [12월 1일 CLI 대화창 관찰 시험](craft-dialog-observation-method-20261201.md)은 당시 자체 시험 앱에서만 성공했다. 12월 3일에는 정확한 원본 창의 소유 PID·HWND를 확인한 뒤 위 신뢰 창과 데이터 소스 창·메뉴를 열어 기록했다. 그 결과는 각 관찰 문서에 적힌 입력과 화면에 한정되며 원본·Rocketbrain 동일 조건 일곱 관문 완주는 아직 0개다. 현재 216개 기본 기능 주제와 15개 보충 흐름은 **관찰·구현을 진행하기 위한 추적 목록**이며 IntelliJ·DataGrip 전체 기능의 완전성 증명이 아니다.
