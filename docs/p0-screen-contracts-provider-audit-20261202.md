# 다음 P0 화면과 DB 공급자 범위 감사

2026-12-02 기준. 이 기록은 IntelliJ IDEA·DataGrip **2026.3 공식 도움말**과 Rocketbrain 소스의 진입 경로를 대조한 요구사항이다. 기존 216행과 신규 작업군을 다시 세어 제품 완성률로 환산하지 않는다. `D`는 공식 문서, `S`는 Rocketbrain 소스, `O`는 원본 설치본 직접 조작, `I`는 Rocketbrain 설치본 직접 조작이다. 이번 다섯 화면에서 `O`와 `I`로 일곱 단계 전체를 확인한 흐름은 **각각 0개**다. 사용자 세션은 앞선 점검에서 잠금 상태였고 이 회차에는 `LockApp` 프로세스만 확인했다. 새 클릭·키 입력은 수행하지 않았다. Craft Anything CLI의 기존 원본 화면 기록만 보존하며 잠금을 우회하지 않는다.

이 다섯 항목은 Clone·New Project·Data Sources and Drivers와 별개의 **화면 계약 5개**다. 각 화면은 진입, 활성 조건, 팝업 구성, 입력·취소, 오류, 성공, 재시작의 일곱 판정 지점으로 시험한다. 따라서 이 문서의 시험 슬롯은 35개이고, 동일 흐름의 원본·Rocketbrain 설치본 대조 완료 슬롯은 0개다. 기능표의 `implemented`나 키 할당을 설치본 동등성으로 쓰지 않는다.

## 1. IntelliJ Project 도구창: 보기·새 항목·문맥 메뉴

기존 `IDEA-001` 및 Project 창 기능의 하위 흐름. [공식 Project 창](https://www.jetbrains.com/help/idea/2026.3/project-tool-window.html)은 `Alt+1` 진입, Project/Packages/Scope 보기, 헤더의 보기 변경과 옵션, 선택한 노드별 New 메뉴, `Alt+Insert`, `Space` 미리보기와 항목별 문맥 메뉴를 설명한다. `S`: `src/project-tree.js`는 작업공간 폴더의 파일시스템 트리를 생성하고 고정 경로를 숨긴다. `src/desktop-new-resource.js`의 New 분기는 File/Directory/Java File from Template 세 가지다. `package.json`에는 Project 뷰 문맥 명령 일부가 있다. 이 **조사한 경로**에서 Project/Packages/Scope 보기 전환과 노드별 전체 New 메뉴는 확인되지 않았다.

| 판정 지점 | 재생할 조건과 결과 |
| --- | --- |
| 진입 | Java 프로젝트에서 좌측 Project 버튼·`View > Tool Windows > Project`·`Alt+1`을 각각 사용한다. |
| 활성 | 폴더 루트, Java 소스 루트, 패키지, 파일, 외부 라이브러리를 선택해 헤더·문맥 메뉴 활성 항목을 비교한다. |
| 팝업 | 보기 목록과 옵션, `Alt+Insert` New 메뉴, `Space` 파일 미리보기, 우클릭 메뉴의 위치·그룹을 기록한다. |
| 입력·취소 | 보기 전환, Java class/package/module 생성, 중복 이름 입력 취소, 미리보기 닫기를 각각 실행한다. |
| 오류 | 읽기 전용·제외된 폴더와 중복 클래스명에서 오류 위치·재입력 상태를 확인한다. |
| 성공 | 생성 항목의 Project/Packages 보기 위치, 에디터 열림, 소스 루트·외부 라이브러리 표시를 확인한다. |
| 재시작 | 마지막 보기·Group Tabs·Preview Tab·창 배치가 프로젝트 재열기 후 어떻게 복원되는지 비교한다. |

## 2. IntelliJ Run/Debug Configurations 대화창

기존 실행·디버깅 행의 UI 계약. [공식 Run/Debug Configurations](https://www.jetbrains.com/help/idea/2026.3/run-debug-configuration.html)와 [Application 구성](https://www.jetbrains.com/help/idea/2026.3/run-debug-configuration-java-application.html)은 `Run > Edit Configurations` 및 `Alt+Shift+F10`, `0`, 왼쪽 구성/템플릿 목록, 오른쪽 설정, 임시·영구 구성, 저장·Run, Before launch와 공유 파일을 다룬다. `S`: `desktop/workbench/rocketbrainTitlebar.ts`의 `selectRunConfiguration()`은 Quick Pick에서 Current File/저장된 구성/Edit Configurations를 고르고, 마지막 항목은 `src/java/workbench.js`의 여러 Quick Pick/Input Box를 순서대로 실행한다. 일부 실행 인자·JDK·사전 빌드·환경변수 백엔드는 있으나 이 진입 경로에 **한 화면의 구성 대화창**은 없다.

| 판정 지점 | 재생할 조건과 결과 |
| --- | --- |
| 진입 | 상단 실행 구성 위젯, `Run > Edit Configurations`, 에디터 gutter의 `Modify Run Configuration`, `Alt+Shift+F10`, `0`을 각각 연다. |
| 활성 | 프로젝트에 main/test가 없는 상태, Java main, Spring Boot, 기존 임시·영구 구성을 비교한다. |
| 팝업 | 왼쪽 구성·템플릿 트리, 오른쪽 이름/타깃/VM·프로그램 인자/환경/Before launch, 하단 Save·Run·Cancel을 기록한다. |
| 입력·취소 | 구성 복제·삭제·순서/폴더 변경, 템플릿 기본값 수정, 미저장 변경 취소를 시험한다. |
| 오류 | 없어진 main class/JDK, 실패하는 사전 빌드, 중복 이름에서 경고와 Run 차단을 확인한다. |
| 성공 | gutter 임시 구성 → 영구 저장 → 위젯 선택 → Run·Debug 출력과 실행 중 Stop을 확인한다. |
| 재시작 | 로컬/프로젝트 공유 구성, 선택된 위젯 항목, 임시 구성 수명과 사전 실행 작업을 재확인한다. |

## 3. IntelliJ Search Everywhere 팝업

기존 탐색·키맵 행의 UI 계약. [공식 Search Everywhere](https://www.jetbrains.com/help/idea/2026.3/searching-everywhere.html)은 Navigate 메뉴·`Shift` 두 번, 기본 최근 파일, All/Classes/Files/Symbols/Actions/Text 탭, `Tab` 전환, 외부 항목 토글, 필터와 Find 창 보내기, 설정·플러그인 검색을 설명한다. `S`: `src/navigation.js`의 `showSearch()`는 VS Code `createQuickPick()` 하나에 파일·심볼·명령·설정·Git 결과를 합친다. 빈 입력에서는 `workspace.findFiles()` 기반 목록을 만들고, 접두 문자로 범위를 바꾼다. `desktop/keyboard-defaults.cjs`에는 `shift shift`가 등록돼 있다. 이 경로의 Quick Pick에는 원본의 탭·필터·초기 최근 파일 화면이 없다.

| 판정 지점 | 재생할 조건과 결과 |
| --- | --- |
| 진입 | 상단 검색 아이콘, `Navigate > Search Everywhere`, `Shift` 두 번을 같은 Java 프로젝트에서 비교한다. |
| 활성 | 인덱싱 전후, 프로젝트/라이브러리 심볼, 열린 파일·최근 파일, Git 저장소 유무를 바꾼다. |
| 팝업 | 초기 최근 파일·탭·All Places/외부 항목·필터·Find 창 전송 버튼과 키보드 초점을 확인한다. |
| 입력·취소 | Tab/`Ctrl+N`/`Ctrl+Shift+N`/`Ctrl+Alt+Shift+N`/`Ctrl+Shift+A`, 범위 필터·Esc를 시험한다. |
| 오류 | 인덱스 미준비·삭제된 파일·명령 비활성 상태의 메시지와 재검색을 확인한다. |
| 성공 | 검색 결과의 파일·클래스·메서드·동작·설정·Git 선택이 각 대상 화면으로 이동하는지 확인한다. |
| 재시작 | 최근 파일, 탭 구성 및 고급 설정의 Git/Text 표시 선택이 재열기 후 유지되는지 확인한다. |

## 4. DataGrip Database Output 도구창

기존 `DG-045`, `DG-048~054`, `DG-096`의 화면 계약. [공식 Database Output](https://www.jetbrains.com/help/datagrip/2026.3/database-output-tool-window.html)은 기본 하단 창의 **Output·Result·Query Plan** 탭, 오른쪽 session client 드롭다운, 활성 에디터를 따르는 결과, Manage Sessions, 결과를 별도 에디터 탭으로 보내는 동작을 설명한다. [Output and Results 설정](https://www.jetbrains.com/help/datagrip/2026.3/output-and-results.html)은 Editor/Services/Database Output 위치와 자동 열림·포커스 조건을 따로 둔다. `S`: `src/results.js`의 웹뷰는 Results/Output 상단 토글과 결과 이력 탭, Console 선택, 편집·Commit 기능을 갖는다. 같은 헤더에 Query Plan 탭·Manage Sessions 분기·Show results in 설정 연동은 이 조사에서 찾지 못했다. 별도 SQL 계획 기능이 존재해도 이 화면 계약 충족으로 세지 않는다.

| 판정 지점 | 재생할 조건과 결과 |
| --- | --- |
| 진입 | SQL 콘솔 `Ctrl+Enter`, SQL 파일 Run, Explain/Analyze, 상단 Database Output 버튼과 `Alt+8`을 각각 사용한다. |
| 활성 | SELECT·DML·오류·계획, 두 콘솔의 교차 실행, 테이블 열기와 빈 콘솔을 비교한다. |
| 팝업 | Output/Result/Query Plan 탭의 순서·왼쪽 툴바, 오른쪽 client 선택·Manage Sessions, Result의 Open in Editor Tab을 기록한다. |
| 입력·취소 | 진행 중 `Ctrl+F2`, 탭 Pin/Close, 계획 보기, Editor/Services/Output 목적지와 자동 열림 옵션을 바꾼다. |
| 오류 | SQL 실패·취소와 연결 끊김의 Output 로그·Result 탭·선택 유지 결과를 확인한다. |
| 성공 | 결과 행, 실행 시간/영향 행수, 계획, 활성 에디터 전환 시 해당 client의 탭 자동 선택을 확인한다. |
| 재시작 | Output 목적지·자동 열림·포커스 설정, 핀 탭/에디터 탭의 보존 정책을 확인한다. |

## 5. DataGrip Services 세션 트리

기존 `DG-047~052`와 Data Sources의 Options 하위 흐름. [공식 Sessions](https://www.jetbrains.com/help/datagrip/2026.3/managing-connection-sessions.html)은 `View > Tool Windows > Services`의 **데이터 소스 → 기본/전용 세션 → 콘솔·SQL 파일·데이터 에디터 client** 계층, Single shared/Shared+introspection/Dedicated 모드, client의 Switch Session/Data Source와 재시작 후 빈 세션을 설명한다. `S`: `src/db/profile-session-view.js`는 프로필 그룹 → 프로필 → 콘솔 세션 트리를 만들고 `src/database-workbench.js`는 일부 세션 상태·전환·Tx 기능을 제공한다. 같은 경로에서 독립된 Services 도구창과 원본 client 계층·세 가지 모드의 대화창 연결은 확인되지 않았다.

| 판정 지점 | 재생할 조건과 결과 |
| --- | --- |
| 진입 | `View > Tool Windows > Services`, Database Output client 메뉴의 Manage Sessions를 각각 사용한다. |
| 활성 | 데이터 소스만 저장, 새 콘솔, 테이블 데이터 에디터, 연결된 SQL 파일, 세션 종료를 비교한다. |
| 팝업 | 소스/기본·전용·introspection 세션/client 계층과 Tx 모드·Switch Session/Data Source 문맥 메뉴를 기록한다. |
| 입력·취소 | 세션 모드 세 가지를 Options에서 변경하고 Apply Changes의 Yes/No, client 전환 취소를 시험한다. |
| 오류 | 세션 소멸·실행 중 질의·미확정 트랜잭션에서 전환 실패와 복구 안내를 확인한다. |
| 성공 | 콘솔/테이블/SQL 파일별 세션 연결 시점, 읽기·쓰기 및 Submit/Commit/Rollback 상태를 확인한다. |
| 재시작 | Services에 세션 노드가 빈 상태로 복원되는지, 모드·client 지정이 어떻게 남는지 확인한다. |

## DB 공급자 51종의 지원 범위

[DataGrip 2026.3 공식 공급자 목록](https://www.jetbrains.com/help/datagrip/2026.3/managing-data-sources.html#supported-databases)은 Complete 29종, Basic 22종이다. Complete는 코드 보조·introspection 등 문서상의 구분이며 모든 DBMS에서 그리드 쓰기를 보장한다는 뜻이 아니다. [기존 공급자별 원장](datagrip-p0-topic-triage-20261202.json)의 `DG-GAP-PER-VENDOR-CAPABILITY-001`은 각 51종을 **연결·인증 / Explorer·introspection / 방언·질의 실행 / 결과 그리드 편집·커밋** 네 단계로 따로 추적한다(총 204개 단계). 이 원장에는 MySQL·MariaDB 각각 네 단계에 좁은 과거 실서버 시험 기록이 있고, 나머지 49종의 196단계는 현재 설치본 범위에서 `not-assessed`다. **원본과 같은 공급자 전체 흐름이 확인된 종은 0종**이다.

`S`: `src/db/connection-profiles-vscode.js`의 Add Data Source 선택에는 **MySQL, MariaDB, PostgreSQL JDBC, SQLite, DuckDB, MongoDB의 이름 붙은 여섯 엔진**과 **Other JDBC 한 경로**, 합계 일곱 선택지가 있다. 공식 51종 중 나머지 **45종은 이 화면에서 이름 붙은 선택지가 없다**. 이는 연결 불가능 판정이 아니다. `src/db/jdbc.js`의 임의 JAR·드라이버 클래스 기반 경로는 범용 JDBC 메타데이터와 읽기 전용 질의를 제공하며, 공급자별 인증·트리·방언·그리드 쓰기를 자동으로 제공하지 않는다. PostgreSQL은 별도의 제한된 검토형 셀 편집, SQLite는 별도 단일 셀, MongoDB는 검토형 필드 편집, DuckDB는 읽기 전용 화면이 있다. 네 단계의 실제 범위는 이 이름이나 코드 존재만으로 확정하지 않는다.

| 공식 등급과 Rocketbrain 시작 선택 | 공급자 | 다음 판정 |
| --- | --- | --- |
| Complete, 이름 있는 선택 6 | DuckDB, MariaDB, MongoDB, MySQL, PostgreSQL, SQLite | 엔진별 창·드라이버·인증, 전체 Explorer 범위, 질의 방언, 그리드 편집·커밋을 별도로 검증한다. 현재 설치본 전체 동등성 0/6. |
| Complete, 이름 있는 선택 없음 23 | Amazon DocumentDB, Amazon DynamoDB, Amazon Redshift, Apache Cassandra, Apache Derby, Apache Hive, Azure SQL Database, ClickHouse, CockroachDB, Couchbase Query Service, Exasol, Google BigQuery, Greenplum, H2, HSQLDB, IBM Db2 LUW, Microsoft SQL Server, Microsoft SQL Server LocalDB, Oracle, Redis, Snowflake, Sybase ASE, Vertica | 각 공급자 전용 연결 방식과 네 단계 지원 범위를 정한다. 범용 JDBC 가능성은 연결 한 단계조차 실서버 시험 없이 통과 처리하지 않는다. |
| Basic, 이름 있는 선택 없음 22 | Amazon Athena, Apache Ignite, Apache Phoenix, Apache Spark, Databricks, Denodo, Elasticsearch, Firebird, Google Cloud Spanner, IBM Informix, InterSystems IRIS, Mimer SQL, OpenEdge, Presto, SAP HANA, SingleStore, Tarantool, Teradata Vantage, TiDB, TmaxTibero, Trino, YugabyteDB | 공식 Basic 범위부터 계약을 세운다. vendor별 사용자 입력·탐색·질의·그리드 제한을 기록한 후 시험한다. |

## 다음 구현·검증 순서

1. **IntelliJ Run/Debug Configurations:** 상단 위젯과 Run 메뉴의 Edit Configurations를 동일 중앙 대화창으로 연결하고 임시/영구·템플릿·취소·오류를 구현한다.
2. **DataGrip Database Output:** 결과 웹뷰를 Output/Result/Query Plan·오른쪽 client 선택 구조로 재구성하고 에디터·Services 목적지 설정과 Manage Sessions를 연결한다.
3. **IntelliJ Project 도구창:** Project/Packages/Scope 보기, 노드별 New·미리보기·문맥 메뉴를 실제 프로젝트 모델에 연결한다.
4. **IntelliJ Search Everywhere:** 기존 검색 엔진을 탭·필터·최근 파일·설정/플러그인 진입이 있는 중앙 팝업에 연결한다.
5. **DataGrip Services:** 데이터 소스→세션→client 트리와 세션 모드·전환·재시작 흐름을 구현한다.

각 순서에서 원본 설치본의 해당 화면을 Craft Anything CLI로 다시 보고 입력·취소·오류·성공·재시작을 기록한 뒤 Rocketbrain의 **그 버전 설치본**에서 같은 위치의 버튼과 키를 눌러야 완료된다. 잠금 화면에서 가능하지 않은 항목은 소스 구현/검증까지만 기록한다. 공급자 51종의 네 단계는 별도 매트릭스로 유지하고 MySQL·MariaDB 한 쌍의 시험을 다른 49종으로 외삽하지 않는다.
