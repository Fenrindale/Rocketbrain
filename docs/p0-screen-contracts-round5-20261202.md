# P0 화면 계약 5: Spring 실행·충돌 해결·프로젝트 구조·그리드 탐색·ERD

2026-12-02 기준. [1차](p0-screen-contracts-provider-audit-20261202.md), [2차](p0-screen-contracts-round2-20261202.md), [3차](p0-screen-contracts-round3-20261202.md), [4차](p0-screen-contracts-round4-20261202.md)의 20개 작업군과 구분되는 다섯 작업군을 추가했다. `D`는 IntelliJ IDEA·DataGrip 2026.3 공식 도움말, `S`는 현재 Rocketbrain 소스, `O`는 원본 설치본 직접 입력, `I`는 Rocketbrain 설치본 직접 입력이다. 문서와 소스 분석을 설치본 검증으로 세지 않는다. 조사 시 `LockApp` PID 15616이 있고 `idea64`·`datagrip64` 프로세스가 없어 Craft Anything CLI 입력을 보내지 않았다.

| 작업군 | 공식 문서·소스 대조 | 원본 `O` | Rocketbrain `I` | 같은 조건 양쪽 완주 |
| --- | --- | ---: | ---: | ---: |
| IntelliJ Spring Boot 실행·Services 화면 | 있음 | 0/7 | 0/7 | 0/7 |
| IntelliJ Git 충돌·Merge 화면 | 있음 | 0/7 | 0/7 | 0/7 |
| IntelliJ Project Structure 대화창 | 있음 | 0/7 | 0/7 | 0/7 |
| DataGrip 테이블 필터·정렬 도구막대 | 있음 | 0/7 | 0/7 | 0/7 |
| DataGrip Database Diagram/ERD | 있음 | 0/7 | 0/7 | 0/7 |

## 1. IntelliJ Spring Boot 실행·Services 화면

`D`: [Spring Boot](https://www.jetbrains.com/help/idea/spring-boot.html)은 `@SpringBootApplication` 클래스 gutter/`Ctrl+Shift+F10` 실행에서 Spring Boot 실행 구성을 생성한다. 실행 중 [Services 도구창](https://www.jetbrains.com/help/idea/services-tool-window.html)은 `Alt+8`, Add Service > Run Configuration으로 Spring Boot 구성을 포함할 수 있으며 실행/디버그/중지/재실행과 서비스 별도 창 이동을 갖는다. 선택한 실행 앱의 Actuator [Beans·Health·Mappings·Environment 탭](https://www.jetbrains.com/help/idea/spring-boot.html)을 표시한다. `S`: `src/java/run-tools.js`/`src/java/run-tools-view.js`의 Services Webview는 Java 실행 구성·세션·출력·백그라운드 태스크를 목록/선택 상자로 보여준다. `src/spring/runtime-vscode.js`는 별도 loopback Actuator URL/인증 입력, Beans Quick Pick 및 Health/속성 등의 독립 명령을 제공한다. 조사한 진입 경로에는 **선택한 Spring Boot 실행 노드에 붙은 Actuator 하위 탭**과 Add Service/별도 창 이동 흐름이 보이지 않는다. 일반 Java 실행과 런타임 관찰 기능은 존재한다.

**가장 큰 화면 차이:** 진입은 Spring gutter 실행→Services의 해당 앱 노드, 팝업은 Add Service·실행 노드 메뉴, 결과는 앱 선택과 Beans/Health/Mappings/Environment 및 콘솔의 같은 세션 연결이다.

| 관문 | 같은 조건에서 기록할 결과 |
| --- | --- |
| 진입 | Spring Boot main gutter·`Ctrl+Shift+F10`, 상단 구성 Run/Debug와 `Alt+8` Services에서 앱을 찾는다. |
| 활성 조건 | 실행 전/중/종료, Actuator 없음/부분 노출, 여러 Boot 앱과 포트 충돌, Services 포함/제외 상태를 구분한다. |
| 팝업/배치 | Add Service > Run Configuration, 서비스 트리/툴바·문맥 메뉴, 앱 선택 뒤 콘솔과 Beans/Health/Mappings/Environment 탭의 위치를 기록한다. |
| 입력/취소 | Run/Debug/Stop/Rerun, 서비스 그룹/별도 창 이동, Actuator 새로고침, Bean/Mapping에서 선언·HTTP 요청으로 이동을 시험한다. |
| 오류 | JDK/빌드/포트 실패, Actuator 401/404·일부 endpoint 누락과 앱 종료 시 서비스 상태·메시지를 확인한다. |
| 성공 | 실제 PID·실행 구성·출력과 Actuator 스냅샷이 선택한 동일 앱에 매달리고 코드로 이동하는지 확인한다. |
| 재시작 | 저장 구성, Services 포함 종류·도킹 위치, 지난 종료 세션 및 Actuator 연결 정책을 대조한다. |

## 2. IntelliJ Git 충돌·Merge 화면

`D`: [Git 충돌 해결](https://www.jetbrains.com/help/idea/resolve-conflicts.html)은 pull/merge/rebase 등에서 Conflicts 대화창을 열어 파일별 Accept Yours/Theirs·Resolve Manually를 제공한다. 창을 닫아도 Commit 도구창 Changes의 Merge Conflicts 노드로 돌아가며, 수동 해결은 **왼쪽 로컬 읽기 전용·중앙 편집 가능한 결과·오른쪽 원격 읽기 전용** 3영역과 비충돌 자동 적용·Save and Close·Apply Changes·최종 Accept and Finish를 잇는다. `S`: `desktop/workbench/rocketbrainTitlebar.ts`와 `src/desktop-editor-shortcuts.js`의 VCS 진입은 Code OSS Source Control이다. `src/vcs/shelf-vscode.js`는 shelf patch 충돌을 오류로 통지한다. 조사한 Rocketbrain 전용 경로에는 JetBrains Conflicts 목록 대화창, 3영역의 해당 배치, Resolve/Abort/Finish 단계 연결이 없다. 내장 Code OSS merge editor의 실제 동작은 설치본에서 따로 확인해야 한다.

**가장 큰 화면 차이:** 진입은 충돌 발생 즉시 Conflicts 목록 및 Commit Changes 노드, 팝업은 Yours/Theirs/Manual과 3영역 편집기, 결과는 파일별 해결 상태와 merge/rebase 완료 또는 Abort가 한 흐름으로 이어지는 것이다.

| 관문 | 같은 조건에서 기록할 결과 |
| --- | --- |
| 진입 | 충돌하는 두 브랜치의 pull/merge, 대화창 닫기 뒤 Commit Changes 노드, 재개와 Abort를 연다. |
| 활성 조건 | 한/여러 텍스트·바이너리 파일, 이미 해결한 파일, rebase/cherry-pick, 미저장 변경을 구분한다. |
| 팝업/배치 | Conflicts 파일 목록·Yours/Theirs/Manual 버튼, 3영역 읽기 전용/중앙 편집, 변경별 툴바·비교 메뉴를 기록한다. |
| 입력/취소 | 파일별 한쪽 수락, 비충돌 자동 적용, 중앙 직접 편집, Save and Close·Apply Changes·취소·Abort를 시험한다. |
| 오류 | 충돌 마커 잔존·저장 실패·브랜치 변경·중단된 병합에서 오류와 남은 파일 상태를 확인한다. |
| 성공 | 정확한 결과 파일·Git index 상태가 Commit/Log 창에 갱신되고 최종 Finish가 작업을 완료하는지 확인한다. |
| 재시작 | 미완료 충돌 목록·편집 중 변경의 보존/재진입·Abort 가능성과 완료 후 기록을 대조한다. |

## 3. IntelliJ Project Structure 대화창

`D`: [Project Structure](https://www.jetbrains.com/help/idea/project-settings-and-structure.html)는 `File > Project Structure`/`Ctrl+Alt+Shift+S`에서 Project SDK·language level·compiler output과 Libraries를 설정한다. [모듈 의존성](https://www.jetbrains.com/help/idea/library.html)은 Modules > Dependencies에서 관리하고 [Artifacts](https://www.jetbrains.com/help/idea/working-with-artifacts.html)는 같은 대화창의 Artifacts에 있다. Spring 프로젝트는 이 대화창의 Facets에서 [Spring 구성 파일](https://www.jetbrains.com/help/idea/spring-boot.html)을 지정한다. `S`: `src/java/project-import-vscode.js`의 `reviewProjectModules`와 `reviewSourceRoots`는 JDT 관찰 결과를 Quick Pick·정보 메시지로 보여주며, `editSourceRoots`는 일반 Java 프로젝트의 Sources Root 추가/해제에 한정한다. `src/java/desktop-setup-vscode.js`는 엔진/JDK 설정용 별도 화면이다. 조사한 메뉴·명령 경로에는 Project Structure 단일 대화창과 SDK·Modules·Libraries·Facets·Artifacts 계층의 Apply/Cancel 흐름이 없다.

**가장 큰 화면 차이:** 진입은 File 메뉴/`Ctrl+Alt+Shift+S`, 팝업은 왼쪽 구조 트리와 오른쪽 SDK·모듈·라이브러리·Facet·Artifact 양식, 결과는 적용 시 프로젝트 모델/빌드·코드 분석의 동기화다.

| 관문 | 같은 조건에서 기록할 결과 |
| --- | --- |
| 진입 | File 메뉴, 상단 Project Settings, `Ctrl+Alt+Shift+S`로 같은 대화창을 연다. |
| 활성 조건 | JDK 없음/여러 개, 일반 Java/Maven/Gradle, 단일/멀티모듈, read-only 프로젝트를 구분한다. |
| 팝업/배치 | Project·Modules·Libraries·Facets·Artifacts의 왼쪽 트리, 오른쪽 탭/목록·추가/삭제·Apply/OK/Cancel 위치를 기록한다. |
| 입력/취소 | SDK/language level/output, 모듈 source/test/resource/excluded, Dependencies·Spring Facet·Artifacts를 변경하고 취소한다. |
| 오류 | SDK 경로 오류·모듈 중복·누락 라이브러리·빌드 도구가 관리하는 값을 바꿀 때 경고/복구를 확인한다. |
| 성공 | 저장된 구조가 Project 트리·컴파일·완성/탐색·Spring 설정 파일 인식에 반영되는지 확인한다. |
| 재시작 | 프로젝트별 SDK/모듈/라이브러리·Artifact·Facet 설정과 변경 적용 전 상태를 대조한다. |

## 4. DataGrip 테이블 필터·정렬 도구막대

`D`: [Data Editor 탐색](https://www.jetbrains.com/help/datagrip/explore-data-in-data-editor.html)은 그리드의 `Ctrl+F` 로컬 검색/Filter rows, 열 헤더 Local Filter, 셀 우클릭 Filter by, 도구막대 아래 `WHERE`·`ORDER BY` 입력과 Enter, 열 헤더 클릭/`Alt` 누른 다중 정렬을 구분한다. 서버 필터/정렬은 실제 SELECT를 다시 실행하며 Query Results에는 일부 서버 명령이 적용되지 않는다. [Data Editor and Viewer](https://www.jetbrains.com/help/datagrip/data-editor-and-viewer.html)의 옵션 메뉴는 Sort via ORDER BY와 필터 표시를 바꾼다. `S`: `src/results.js`와 `src/ui/results.js`는 `Sort and Filter` 접이식 양식, 조건 그룹·열별 검색·정렬 규칙·저장된 필터/정렬을 제공하고 `src/db/result-filters.js`·`src/db/result-sorts.js`가 preset을 저장한다. 조사한 그리드 경로에는 DataGrip 위치의 즉시 `WHERE`/`ORDER BY` 바, 헤더 Local Filter/`Alt` 다중 정렬, 셀 `Filter by` 메뉴와 로컬/서버 정렬 전환이 보이지 않는다. 현재 양식의 서버 조건 기능은 별도 기능으로 인정한다.

**가장 큰 화면 차이:** 진입은 셀·헤더·도구막대 각 위치, 팝업은 Local Filter/Filter by/옵션 메뉴, 결과는 로컬 범위 또는 서버 재질의가 맞는 위치의 그리드와 Database Output 로그에 나타나는 것이다.

| 관문 | 같은 조건에서 기록할 결과 |
| --- | --- |
| 진입 | 테이블 데이터 탭의 `Ctrl+F`, 헤더 필터/정렬, 셀 우클릭 Filter by, `WHERE`/`ORDER BY` 바를 각각 연다. |
| 활성 조건 | 테이블 데이터와 임의 쿼리 결과, 한/여러 페이지, 연결/트랜잭션/로컬 초안 상태를 구분한다. |
| 팝업/배치 | 도구막대·조건 바·헤더 아이콘·셀 메뉴·Sort via ORDER BY 옵션과 필터 이력의 위치를 기록한다. |
| 입력/취소 | 로컬 값 선택, WHERE/ORDER BY Enter, 헤더 클릭/`Alt` 다중 정렬, 조건 제거·기본 보기 복원을 시험한다. |
| 오류 | 잘못된 조건·권한·서버 질의 실패·연결 단절에서 이전 행/필터 표시와 오류 위치를 확인한다. |
| 성공 | 표시 행·정렬 순서·행수와 서버 Query Log가 로컬/서버 모드에 맞고 그리드 편집 대상이 일치하는지 확인한다. |
| 재시작 | 테이블별 조건·정렬·이력, 서버/로컬 기본값·도구막대 표시 옵션의 보존 정책을 대조한다. |

## 5. DataGrip Database Diagram/ERD

`D`: [Database diagrams](https://www.jetbrains.com/help/datagrip/creating-diagrams.html)는 Explorer의 데이터 소스·스키마·테이블 `Diagrams > Show Diagram`에서 관계도를 열고, 테이블을 끌어 추가한다. 편집기 도구막대/문맥 메뉴에는 열/키/가상 FK/주석 표시, 이동·확대·레이아웃·새로고침, `Ctrl+F` Diagram Elements, 그래프 경로/중심성 분석, 파일·이미지·클립보드·웹 편집기 Export가 있다. `S`: `src/db/schema-erd-vscode.js`는 MySQL/MariaDB 카탈로그로 관계도 WebviewPanel을 만들고 layout 저장/가져오기·PNG 내보내기와 논리 관계를 다룬다. `src/db/schema-erd-view.js`는 canvas·엔터티 상세, Refresh/Save/Reset/Import/Export Layout/Export PNG/Zoom 버튼을 배치한다. 조사한 경로에는 원본의 Diagram Elements 팝업, 테이블 drag-in, 그래프 분석, 다형식/클립보드 Export와 표시/레이아웃 세부 메뉴가 보이지 않는다.

**가장 큰 화면 차이:** 진입은 Explorer 선택 범위별 Diagrams 메뉴, 팝업은 Elements 검색·레이아웃/표시/Analyze Graph·Export, 결과는 추가한 테이블/관계와 내보낸 형식이 같은 다이어그램 상태에 반영되는 것이다.

| 관문 | 같은 조건에서 기록할 결과 |
| --- | --- |
| 진입 | 데이터 소스·스키마·테이블 우클릭 Diagrams, 여러 테이블 선택과 기존 UML 파일 재열기를 비교한다. |
| 활성 조건 | FK 없음/복합 FK/가상 FK, 큰 스키마, 여러 스키마·공급자, 메타데이터 미완료 상태를 구분한다. |
| 팝업/배치 | editor 도구막대·노드/빈 공간 메뉴·Diagram Elements/Analyze Graph/Export 하위 메뉴와 설정 진입 위치를 기록한다. |
| 입력/취소 | 테이블 drag-in, 이동/확대·자동 레이아웃, 열/키/주석·관계 표시, 검색·경로 분석·Undo를 시험한다. |
| 오류 | FK 메타데이터 누락, 갱신 중 개체 삭제, 너무 큰 그림·Export 실패에서 기존 위치와 오류 안내를 확인한다. |
| 성공 | 실제 PK/FK·스키마 범위·추가 노드가 맞고 PNG/UML/다른 형식·클립보드 결과가 화면과 일치하는지 확인한다. |
| 재시작 | 저장된 위치·표시 옵션·색상/논리 관계와 UML 파일 재열기 범위의 원본 정책을 대조한다. |

## 누적 범위

이 다섯 작업군의 35개를 더해 **25개 P0 작업군·175개 화면 관문**을 요구사항으로 기록했다. 이는 전체 제품 기능 수나 구현 완료율이 아니다. 이번 회차 `O` 직접 관찰 **0/35**, `I` 직접 관찰 **0/35**, 양쪽 동일 조건 완주 **0/35**다. 이전 기록을 포함한 전체 양쪽 완주 역시 **0/175**로 유지한다. 화면 잠금이 해제되면 원본과 Rocketbrain을 동일 프로젝트·연결·상태로 열고 각 행을 실제 입력/결과로 채워야 한다.
