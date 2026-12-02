# P0 화면 계약 3: 편집·빌드·디버그·DB 탐색·계획

2026-12-02 기준. [첫 다섯 화면](p0-screen-contracts-provider-audit-20261202.md)과 [다음 다섯 화면](p0-screen-contracts-round2-20261202.md)에 이어 **작업군 다섯 개**를 IntelliJ IDEA·DataGrip 2026.3 공식 문서(`D`)와 Rocketbrain 소스(`S`)로 대조했다. Maven과 Gradle은 하나의 작업군에 넣었지만 서로 다른 화면·프로젝트 모델로 각각 시험한다. 이 문서의 다섯 작업군도 진입·활성 조건·팝업/배치·입력/취소·오류·성공·재시작의 일곱 관문, 합계 35개를 갖는다. 원본 설치본 직접 입력(`O`)과 Rocketbrain 현재 설치본 직접 입력(`I`)을 같은 조건에서 끝까지 대조한 관문은 **0개**다. 현재 `LockApp`이 있고 IntelliJ·DataGrip 프로세스가 없어 이번 회차에 Craft Anything CLI 입력을 보내지 않았다.

## 1. IntelliJ Java 완성 목록·Intention 팝업

[공식 코드 완성](https://www.jetbrains.com/help/idea/2026.3/auto-completing-code.html)은 자동 표시, `Ctrl+Space`의 첫·두 번째·세 번째 호출 범위, `Enter` 삽입과 `Tab` 오른쪽 텍스트 교체, 문서 팝업·정렬/필터 설정을 구분한다. [공식 Intention actions](https://www.jetbrains.com/help/idea/2026.3/intention-actions.html)은 경고/오류에 따른 전구 상태, `Alt+Enter` 목록, 선택 항목의 자동 미리보기와 `Ctrl+Q` 전환, 실행·비활성화를 설명한다. `S`: `desktop/keyboard-defaults.cjs`는 `Ctrl+Space`와 `Alt+Enter`를 연결한다. `src/java/second-basic-completion.js`는 첫 호출에 Code OSS 제안 창을, 같은 위치의 반복 호출에 별도 두 번째 후보 명령을 실행한다. JDT·확장 완성/Code Action 제공자가 있지만 조사한 진입 경로에는 **세 번째 호출의 프로젝트 전체 범위, 원본 한 창의 분류·미리보기·적용 설정을 묶은 UI 계약**이 보이지 않는다. 원본과 다름을 설치본에서 확정한 결과는 아니다.

| 관문 | 같은 조건에서 확인할 결과 |
| --- | --- |
| 진입 | Java 클래스·메서드 호출과 오류 위치에서 자동 제안, `Ctrl+Space` 1/2/3회, `Alt+Enter`·전구 클릭을 각각 연다. |
| 활성 조건 | 인덱싱 중/완료, 접근 불가 멤버, 의존성 밖 클래스, 진단이 있는/없는 소스, 읽기 전용 라이브러리를 구분한다. |
| 팝업/배치 | 제안 종류·정렬·문서 팝업·인자 표시, Intention/Quick Fix 전구와 목록·자동 변경 미리보기 위치를 기록한다. |
| 입력/취소 | `Enter`와 `Tab`의 삽입 범위, `Ctrl+Q` 미리보기, 후보 선택·Esc, 설정의 자동 표시·정렬·Intention 사용 여부를 시험한다. |
| 오류 | Java 모델 미준비·모호한 오버로드·적용 중 소스 변경에서 후보와 오류/취소 상태를 확인한다. |
| 성공 | 정확한 import·괄호·형식, 선택한 Quick Fix의 코드 변경, undo와 진단 갱신을 확인한다. |
| 재시작 | 완성/Intention 설정과 사용자 키맵, 원본에서 유지되는 후보 우선순위를 다시 확인한다. |

## 2. IntelliJ Maven·Gradle 도구창

[공식 Maven tool window](https://www.jetbrains.com/help/idea/2026.3/maven-projects-tool-window.html)는 프로젝트를 열 때 자동 활성화되는 Maven 프로젝트→Lifecycle/Plugins/Profiles/Dependencies 트리와 재동기화·소스 다운로드·목표 실행·offline/skip tests·설정 버튼을 명시한다. [공식 Gradle tool window](https://www.jetbrains.com/help/idea/2026.3/jetgradle-tool-window.html)는 오른쪽 도구창의 linked projects→tasks/dependencies/최근 실행 구성, 링크/해제·재가져오기·offline·태스크 실행과 보기 옵션을 구분한다. [Build 창](https://www.jetbrains.com/help/idea/2026.3/build-sync-tool-window.html)은 빌드 출력과 Sync 결과가 별도 탭에 나타난다고 설명한다. `S`: `src/java/workbench.js`의 `rocketbrain.javaProjects` 단일 트리는 빌드 도구 구별 없이 Source roots/Build outputs/Dependencies/Build tasks/Run configurations를 생성하고, 실행할 태스크는 Quick Pick에서 고른다. 조사한 경로에 Maven/Gradle 각각의 도구창·전용 트리·툴바와 Build Sync 결과 탭은 없다. 태스크 실행 백엔드의 존재는 해당 UI와 별개다.

| 관문 | Maven·Gradle 각각 확인할 결과 |
| --- | --- |
| 진입 | Maven `pom.xml`과 Gradle `settings.gradle` 프로젝트를 각각 열어 좌우 rail, `View > Tool Windows`, 프로젝트 링크·재가져오기 경로를 확인한다. |
| 활성 조건 | 단일/멀티모듈, 미링크 빌드, offline, 프로필/태스크 없음, 동기화 진행 중 상태를 분리한다. |
| 팝업/배치 | Maven Lifecycle/Plugins/Profiles/Dependencies와 Gradle Tasks/Run Configurations/Dependencies, 각 헤더 툴바·문맥 메뉴·Build Sync 탭을 기록한다. |
| 입력/취소 | 링크/해제, Maven 프로필·skip tests, Gradle task/run/debug, offline 전환, 동기화 취소와 빌드 설정 변경을 시험한다. |
| 오류 | 부모 POM·BOM/플러그인 실패, Gradle wrapper/JDK 실패, 누락 모듈·동기화 오류가 어느 창에 나타나는지 확인한다. |
| 성공 | 실제 모듈·의존성·태스크 노드와 실행 출력이 프로젝트 모델·Build 창에 반영되는지 확인한다. |
| 재시작 | 링크된 프로젝트, 프로필/offline/보기 설정, 마지막 실행 구성·도킹 위치를 재열기 뒤 대조한다. |

## 3. IntelliJ Debug 도구창과 세션 레이아웃

[공식 Debug tool window](https://www.jetbrains.com/help/idea/2026.3/debug-tool-window.html)는 세션별 상단 탭, Frames·Variables·Watches·Console·Threads·Memory·Overhead, 세션 탭 닫기 시 종료, 탭 표시·이동·기본 레이아웃 복원과 사용자 정의 툴바를 설명한다. `S`: `desktop/workbench/rocketbrainTitlebar.ts`는 Java Debug를 Code OSS `workbench.view.debug` 하단 컨테이너로 열고 `src/java/debug.js`와 관련 어댑터가 Java 중단점·프레임·평가 등을 수행한다. 조사한 소스에는 원본 Debug 창의 세션별 탭/서브탭 구조와 위치 변경·복원·Memory/Overhead UI를 재구성한 계층이 없다. 디버거 기능 단위 테스트를 전체 창 동등성으로 세지 않는다.

| 관문 | 같은 조건에서 확인할 결과 |
| --- | --- |
| 진입 | gutter Debug, 상단 구성 Debug, Run 메뉴와 `View > Tool Windows > Debug`를 Java 실행 구성에 대해 비교한다. |
| 활성 조건 | 시작 전·실행 중·중단점 일시정지·종료, 두 세션 동시 실행과 Services 안의 Debug 표시를 구분한다. |
| 팝업/배치 | 세션 탭·Frames/Variables/Watches/Console/Threads/Memory/Overhead, 툴바·레이아웃 메뉴와 편집기 인라인 값을 기록한다. |
| 입력/취소 | step/resume/pause, 프레임·스레드 전환, watch·평가, 탭 이동/숨김·기본 레이아웃 복원, 세션 탭 닫기를 시험한다. |
| 오류 | 디버그 연결 실패·오래된 프레임·평가 예외·종료된 세션에서 상태와 재시작 동선을 확인한다. |
| 성공 | 선택 세션의 실행 위치·변수·콘솔만 바뀌고 각 명령의 실제 JVM 결과가 해당 탭에 반영되는지 확인한다. |
| 재시작 | 디버거 표시 옵션, 창 위치·탭 레이아웃, 종료 후 남은 세션 결과의 원본 정책을 재확인한다. |

## 4. DataGrip Database Explorer 개체별 문맥 메뉴

[공식 Database Explorer](https://www.jetbrains.com/help/datagrip/2026.3/database-explorer.html)는 데이터 소스·스키마·테이블·컬럼의 계층, 헤더 툴바와 View Options, 노드에 따른 New/Properties/Duplicate/Edit Data/To Folder/Refresh/Deactivate/Quick Documentation 등 다른 문맥 메뉴를 적는다. `S`: `src/extension.js`의 `SchemaTree`는 활성 MySQL/MariaDB의 테이블·컬럼과 저장된 연결/JDBC 항목을 결합하며 `package.json`의 `viewItem` 조건으로 일부 동작을 연결한다. `src/db/lazy-catalog-vscode.js`의 별도 이름 찾기는 Input Box→Quick Pick→텍스트 문서다. 조사한 경로에는 공식 문서의 전체 노드 계층, 보기 옵션·폴더 정렬, 노드별 New 전체 목록과 즉시 반영 상태가 없다. 다른 DB 공급자에서도 이 트리가 동등하게 보이는지 검증되지 않았다.

| 관문 | 같은 조건에서 확인할 결과 |
| --- | --- |
| 진입 | 빈 Explorer의 +/New, 연결된 소스·스키마·테이블·컬럼 각각의 우클릭·`Alt+Insert`를 연다. |
| 활성 조건 | 미연결/연결/읽기 전용, 각 노드 종류, 여러 스키마, MySQL·MariaDB 및 별도 공급자를 분리한다. |
| 팝업/배치 | 헤더 버튼·View Options, 노드별 New/Properties/Copy/Duplicate/Refresh/Edit Data/폴더/Quick Documentation의 위치·활성 상태를 기록한다. |
| 입력/취소 | 검색 필터, 스키마 N of M, 폴더 이동·재정렬, 개체 생성·이름 변경과 취소, 메뉴 선택 뒤 포커스를 시험한다. |
| 오류 | 연결 끊김·권한 부족·중복 개체·스키마 재조회 실패에서 기존 트리와 안내 위치를 확인한다. |
| 성공 | 실제 DB 개체와 생성/수정 결과가 같은 트리에 새로 표시되고 선택 노드·에디터가 동기화되는지 확인한다. |
| 재시작 | 접힘/펼침, 폴더·보기 옵션·선택 스키마·색상과 재연결 상태를 비교한다. |

## 5. DataGrip Query Plan 결과 뷰어

[공식 실행 계획](https://www.jetbrains.com/help/datagrip/2026.3/query-execution-plan.html)은 SQL 에디터 툴바/문맥 메뉴의 Explain Plan·Explain Analyse와 DBMS별 가용성, **Database Output > Query Plan 탭**의 혼합 트리/표, 왼쪽 Copy Original·Raw·Show Diagram·Flame Graph와 아래쪽 inner tab을 정의한다. `S`: `src/db/explain-plan-vscode.js`는 MySQL·MariaDB의 계획·실측을 준비하고 **편집기 옆 별도 WebviewPanel**을 만든다. `src/db/explain-plan-view.js`에는 Tree/Table/Raw, 원문 복사·필터가 있지만 조사한 화면에는 Database Output 내부 Query Plan 탭과 Diagram/Flame Graph inner tab이 없다. 서버 분석 범위와 UI 배치 동등성은 각각 시험한다.

| 관문 | 같은 조건에서 확인할 결과 |
| --- | --- |
| 진입 | SQL 에디터 Explain 드롭다운과 우클릭, Plan/Analyse/Raw 분기, Query Plan 탭에서 Raw/Diagram/Flame Graph를 각각 연다. |
| 활성 조건 | SELECT·DML, 지원/미지원 DBMS, 추정/실측, 연결·세션 변화, 두 결과 탭 동시 표시를 비교한다. |
| 팝업/배치 | Database Output의 Output/Result/Query Plan 사이, 왼쪽 도구막대와 Operations Tree/Raw/Diagram/Flame Graph inner tab의 위치를 기록한다. |
| 입력/취소 | 실행 전 Analyse 승인·취소, 트리 펼침/접기, 원본 형식 복사, Diagram 확대·이동, 그래프 전환과 탭 닫기를 시험한다. |
| 오류 | 문법·권한·실측 실행 오류와 취소, 오래된 계획/연결에서 SQL 원문·이전 탭 보존 상태를 확인한다. |
| 성공 | 계획 연산자·비용·행수와 실측 시간이 서버 원문과 맞고 에디터의 대상 세션과 같은 Output 탭에 연결되는지 확인한다. |
| 재시작 | 결과/계획 탭·핀과 Output 목적지 설정의 보존 정책을 비교한다. |

## 연결할 다음 작업

이 세 번째 기록으로 [앞선 두 문서](p0-screen-contracts-provider-audit-20261202.md)의 10개에 더해 **15개 P0 작업군·105개 관문**을 명시했다. 이는 제품의 전체 기능 수나 완료율이 아니다. 동일 조건의 원본·Rocketbrain 설치본을 끝까지 재생한 관문은 계속 0개다. 먼저 기존 분석기와 정확한 UI 진입점 사이의 차이가 큰 Maven/Gradle 도구창, Debug 세션 창, Database Explorer 문맥 메뉴, Query Plan의 Database Output 탭 연결을 구현 대상으로 추적한다. Java 제안·Intention은 현재 제공자와 설치본의 화면 결과를 확인한 뒤 세 번째 호출·미리보기·설정 차이를 확정한다.
