# 기능표·키맵의 요구사항 재점검

2026년 12월 1일 기준으로 `docs/feature-status.json`의 216행과 `docs/windows-keymap-audit.json`의 400행을 전수 읽고, 기존 행별 정적 감사 및 0.26.0 설치본 보고서와 대조했다. 이 문서는 **저장소 기록의 구조 감사**다. JetBrains 제품의 메뉴·대화상자를 새로 조작한 직접 관찰 기록이 아니다. 원본 화면 관찰은 IntelliJ·DataGrip 별도 문서에서 증거 ID와 함께 기록해야 한다.

## 무엇을 전수 확인했는가

| 자료 | 확인 결과 | 해석의 경계 |
| --- | --- | --- |
| 원래 기능 인벤토리 `research/feature-matrix/feature-matrix.json` | IntelliJ 120행, DataGrip 96행. 근거 등급은 `문서 확인` 198행, `미확인` 18행이다. `직접 관찰`로 표시된 행은 없다. | 이 파일의 216행은 기능 주제 목록이며 메뉴·팝업·상태 전이의 직접 관찰표가 아니다. |
| 현재 상태표 `docs/feature-status.json` | 총 216행: 과거 범위의 `implemented` 199, `partial` 5, `host-provided` 12. P0는 107행이다. | `implemented`는 각 행에 적힌 **제한된 scope**의 이력이다. Desktop 설치본 완료나 JetBrains 제품 동등성을 뜻하지 않는다. |
| 0.25.0 시점 행별 정적 감사 `docs/functional-parity-audit-20261201.json` | 화면 위치 기록 없음 185행, 선언된 위치 22행, 설치본 입력 관찰 9행. 행에 소스 근거가 없는 경우 31행, 테스트 근거가 없는 경우 19행. 원본 제품과 전체 동등성 검증 0행. | 이 수치는 0.25.0 감사 스냅샷이다. 0.26.0에 추가된 설치본 검증을 취소하거나 그 이후 상태를 새로 측정한 값이 아니다. |
| Windows 키맵 `docs/windows-keymap-audit.json` | 선정한 400개 입력·동작 쌍(IDEA 206, DataGrip 194)은 누적 기록상 모두 연결·Windows 검증으로 표시된다. | 공식 기본 키맵 전체의 전수 검사, 이번 Desktop 빌드의 400개 재입력, 해당 입력이 여는 화면·결과의 동등성은 아니다. 이전 행별 정적 감사에서는 400개 모두 `historical-installed-input-record-current-desktop-input-unverified`였다. |

## 독립 판정 항목이 빠졌거나 너무 넓게 묶인 흐름

다음은 기능 엔진의 존재 여부와 별개로, **사용자가 시작해서 끝내는 경로**를 판정할 독립 요구사항이다. `확인된 차이`는 소스·설치본 기록에서 확인한 것만 뜻한다. `관찰 부족`은 Rocketbrain의 동작 여부와 JetBrains의 정확한 화면 세부사항을 아직 판정하지 못했다는 뜻이다.

| 흐름 | 현재 연결 행 | 근거와 현재 판정 | 요구사항으로 분리할 단계 |
| --- | --- | --- | --- |
| 첫 실행과 프로젝트 가져오기·생성·복제 | IDEA-001/002/042/051/069/070/071/118 | **확인된 차이.** 기능표에 프로젝트 가져오기 독립 행이 없었다. 상단 `Open Project…`는 `desktop/workbench/rocketbrainTitlebar.ts`에서 Code OSS 폴더 열기를 호출한다. 직접 관찰한 IntelliJ 화면은 Home 진입점과 이미 열린 Project 창뿐이다. [12단계 가져오기 점검](idea-project-import-audit-20261201.md). | 빈 상태, 폴더·빌드 파일 선택, 다중 모델 선택, 현재/새 창, 신뢰·Safe Mode, 프로젝트 JDK, 첫 동기화의 진행·취소·오류·재시도, Project/Maven/Gradle 창, 재열기. |
| 새 사용자 설정 가져오기 | 기존 IDEA/DG 행 없음 | **화면 직접 관찰.** 별도 시험 설정 프로필의 첫 실행에서 두 제품 모두 Import Settings를 표시했다. 내부 선택 결과는 미관찰이다. [전체 관찰 기준](reference-product-requirements-20261201.md). | `BOTH-WF-FIRST-RUN-001`로 JetBrains IDEs·VS Code·Skip Import·Other Options와 첫 작업 화면 전환을 판정. |
| 일반 텍스트 찾기·바꾸기 | IDEA-003, DG-038/061이 의미 검색·그리드 검색만 포괄 | **독립 흐름 누락.** 공식 [IntelliJ](https://www.jetbrains.com/help/idea/finding-and-replacing-text-in-project.html)·[DataGrip](https://www.jetbrains.com/help/datagrip/finding-and-replacing-text-in-project.html) 설명은 파일·프로젝트 범위의 찾기/바꾸기와 Find 창을 다룬다. | `BOTH-WF-FIND-REPLACE-001`로 편집기/프로젝트/그리드 포커스, 범위·정규식·미리보기·바꾸기·Undo를 분리. |
| Bookmarks 도구창 | 기존 IDEA/DG 행 없음 | **독립 흐름 누락.** 두 제품의 [IntelliJ](https://www.jetbrains.com/help/idea/bookmarks.html)·[DataGrip](https://www.jetbrains.com/help/datagrip/bookmarks.html) 설명은 F11·Ctrl+F11·Shift+F11 및 도구창을 다룬다. | `BOTH-WF-BOOKMARKS-001`로 gutter·파일·탭, 목록·mnemonic·프로젝트/브랜치 문맥과 재시작 보존을 판정. |
| View·Window 설정과 사용자 배치 | IDEA-001, DG-095 | **확인된 차이.** `docs/product-parity-baseline.md`는 도구창별 독립 크기·보기 방식, 상하 동시 배치, Float/Window가 남았다고 명시한다. | View 메뉴, 버튼·헤더·우클릭·드래그의 동일 동작, 창별 크기/순서/보기 방식, 저장·전환·초기화, 모드 변경·재시작 보존을 각각 판정. |
| 기능별 팝업과 입력 결과 | IDEA-003/024–033/073–085, DG-001–021/043–068/078–083 | **관찰 부족.** 기능표는 명령과 내부 처리 범위를 기록하지만, 원본 메뉴·대화창의 필드·기본값·검증 오류·확인·취소가 독립 기준으로 적혀 있지 않다. 여러 경로는 VS Code Quick Pick/Input Box 또는 Webview를 사용한다(`docs/ui-reachability-audit.md`). | 각 작업의 실제 시작 위치와 활성 조건, 팝업 구조, 입력 검증, 취소·오류·성공 뒤 초점과 화면, Undo/Redo 및 재시작 상태를 기록. |
| Java 작업 연쇄 | IDEA-007–020/024–040/053–065/069–089 | **관찰 부족.** 개별 코드 분석·리팩터링·빌드·테스트·디버거 기능은 기록됐지만, 한 프로젝트에서 탐색→수정→빌드→실행→중단점→테스트 결과로 이어지는 원본 화면별 완료 증거는 없다. | Spring Maven/Gradle 표본에서 메뉴·클릭·키 입력과 각 도구창·팝업·오류 위치를 한 연속 시나리오로 검증. |
| 데이터 소스 설정과 엔진별 작업 연쇄 | DG-001–026/043–085/095 | **확인된 범위 차이.** `docs/product-parity-baseline.md`는 기본 탐색기와 편집 그리드에 통합된 엔진을 MySQL·MariaDB로 한정하고, PostgreSQL은 별도 경로, 일반 Oracle/SQL Server는 통합되지 않았다고 적는다. `DG-003`의 단일 `implemented` 판정으로 엔진별 UI/동작을 표현할 수 없다. | DBMS마다 생성·드라이버·인증·SSH/TLS·테스트·연결·탐색·SQL·트랜잭션·그리드 편집·DDL·재연결·오류를 별도 행/증거로 판정. |
| SQL 실행에서 Output·Result·Plan·편집까지 | DG-043–068/095/096 | **확인된 차이.** 0.26.0 설치본은 MySQL·MariaDB 두 콘솔의 Output과 결과 그리드 일부를 확인했다. Query Plan의 같은 하단 영역 통합과 Code OSS 공용 패널 탭 제거는 `docs/product-parity-baseline.md`에 남아 있다. | 콘솔별/전체 출력, 결과 여러 개의 전환·고정, 계획, 취소, 수동 커밋·롤백, 필터·정렬·편집, 탭 닫기와 재열기까지 같은 패널 흐름으로 확인. |
| SQL 가져오기·스키마 변경의 검토 흐름 | DG-072–085 | **관찰 부족.** 대량 파일 가져오기는 0.26.0 설치본에서 헤더 설정 단계와 취소까지만 확인됐다. 선택 변경의 Migration DDL은 이미 `DG-083`이 부분 구현이다. | 원본 대화창의 파일·인코딩·형식·매핑·미리보기·오류·진행·제출, 파괴적 DDL의 검토·적용·복구와 서버별 제한을 분리. |
| Code OSS 재사용 기능의 원본 사용자 흐름 | IDEA-004/005/013/074/090/093/101/106/108/112/114, DG-088 | **관찰 부족.** 12행은 `host-provided`로 분류되며 원본 제품과의 동작·화면 동등성은 별도로 확인되지 않았다. | 각 기능을 JetBrains 메뉴·도구창·키맵에서 시작해 결과, 설정, 재시작을 확인. 호스트 기능이 같은 일을 한다는 사실만으로 완료하지 않음. |
| Desktop 내장 패키지와 과거 확장 기능 차이 | IDEA-115–117, DG-058/075/089–091 | **확인된 범위 차이.** `docs/functional-parity-audit-20261201.md`는 과거 VSIX의 AI·ACP, SQL Notebook, 외부 MCP, 저장 dataset 흐름 일부가 0.25.0 Desktop 패키지에 없거나 축소됐다고 기록한다. | 각 기능의 현재 설치본 포함 여부와 메뉴 진입·결과를 다시 확인하고, VSIX 과거 이력을 Desktop 판정에서 분리. |
| DataGrip 프로젝트·Files 흐름 | DG-094/095에 포괄적으로 포함 | **세부 흐름 누락.** 프로젝트 위젯의 New/Open/Recent, Attach·New Window·This Window와 Files의 연결 디렉터리·Scratch·Consoles는 독립 판정이 없었다. [공식 프로젝트 안내](https://www.jetbrains.com/help/datagrip/create-open-and-move-projects.html). | `DG-WF-PROJECT-001`로 시작·창 선택·첨부·재열기 결과를 추적. |
| Oracle PL/SQL 디버거 | 기존 DG 행 없음 | **기능 주제 누락.** DataGrip 공식 도움말은 Oracle에 한정해 Debug 컴파일·중단점·Step·식 평가·Watch를 설명한다. [공식 디버깅 안내](https://www.jetbrains.com/help/datagrip/debugging-code.html). | `DG-FN-ORACLE-DEBUG-001`로 권한·실행·중단·Debug 창·오류를 분리. |
| DataGrip Compare Data 범위 | DG-075 | **기준 일부 과장.** [개체 비교](https://www.jetbrains.com/help/datagrip/compare-data.html)와 [쿼리 결과 비교](https://www.jetbrains.com/help/datagrip/viewing-query-results.html)는 둘 다 공식 설명에 있지만 기존 제목의 `sync`는 확인되지 않는다. | 두 비교 경로를 원본 요구사항으로 판정하고 Rocketbrain의 생성 sync SQL은 별도 기능으로 둔다. |

## 요구사항 표의 새 판정 단위

각 기능 행에 원본 제품의 **시작 화면/상태 → 진입 위치(버튼·메뉴·우클릭·키) → 입력 화면과 기본값 → 확인·취소·오류 분기 → 결과 화면·초점 → 설정/재시작 뒤 지속 여부**를 연결해야 한다. 원본과 Rocketbrain의 증거는 각각 설치본 버전, 프로젝트/DBMS, 관찰 방법, Craft 증거 ID 또는 캡처, 확인자와 날짜를 갖춘다. 직접 조작한 화면, 공식 문서에서만 도출한 기대, 소스에서만 추론한 동작, Rocketbrain 설치본에서 재현한 결과를 서로 다른 칸에 둔다.

완료 판정은 해당 빌드의 실제 화면에서 시작해 정상·취소·오류를 거치고 결과를 확인한 경우에만 한다. 버튼 등록, 명령 등록, 내부 테스트, 과거 VSIX 기록은 각각 근거로 남기되 이 판정을 대신하지 않는다. DB는 엔진마다 독립 판정하고, 키맵은 키 자체·활성 조건·충돌·포커스·열리는 화면·실행 결과를 각각 확인한다.

### 우선 재관찰·사양화 순서

1. IntelliJ Home과 DataGrip 빈 상태부터 프로젝트/데이터 소스 생성·열기·복제/연결을 각 분기별로 관찰한다.
2. Java 편집→탐색→리팩터링→빌드/실행→디버그/테스트, DB 탐색→SQL→결과/편집→커밋·스키마 변경을 연결해 화면별 계약을 쓴다.
3. View/Window/Settings와 모든 흐름에서 나타나는 팝업, 우클릭, 오류·취소, 키맵과 초점 전환을 대조한다.
4. 원본 관찰 기록이 없는 항목은 공식 문서 기반 요구사항으로 유지하고, Desktop 설치본 동등성을 완료로 올리지 않는다.

근거 자료: [216행 요구사항 등록부](reference-requirements-20261201.json), [기능 216행](feature-status.json), [초기 인벤토리](../research/feature-matrix/feature-matrix.json), [행별 정적 감사](functional-parity-audit-20261201.json), [제품 화면 흐름 기준](product-parity-baseline.md), [키맵 400행](windows-keymap-audit.json), [프로젝트 가져오기](idea-project-import-audit-20261201.md), [1.0 요구사항 기준](reference-product-requirements-20261201.md).
