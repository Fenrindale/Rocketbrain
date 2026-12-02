# DataGrip 전체 작업 흐름 재점검

기준은 Windows의 DataGrip 2026.3 기본 화면이다. Rocketbrain의 기능 존재 여부와 원본 제품의 화면·조작·결과 동등성을 별도로 판정한다. 이 문서는 기존 `DG-001`부터 `DG-096`까지를 **사용자가 실제로 밟는 흐름**에 다시 배치한 요구사항 목록이다. 96개를 모두 설치본에서 조작했다는 뜻이 아니다.

일부 공식 도움말 페이지는 2026.2 표기로 제공된다. 해당 페이지의 구체적인 버튼·메뉴 위치는 2026.3 설치본에서 확인하기 전까지 잠정 계약이다.

## 관찰 수준과 도구 한계

| 등급 | 근거와 판정 범위 |
| --- | --- |
| `O` 직접 화면 관찰 | Craft Anything CLI 0.6.1의 `--clean-room native-window-capture`로 저장된 화면을 다시 판독했다. 표시 위치와 글자만 확인하며 클릭 결과를 포함하지 않는다. |
| `D` 공식 동작 | 현재 JetBrains DataGrip 설명서의 진입점·대화상자·결과를 개발 계약으로 기록했다. 설치본에서 직접 눌렀다는 뜻이 아니다. |
| `R` Rocketbrain 기록 | `docs/functional-parity-audit-20261201.md`, `docs/product-parity-baseline.md`, 소스 등록과 이전 시험 이력의 판정이다. 현재 Desktop의 원본 동등성을 뜻하지 않는다. |
| `U` 미관찰 | 원본 팝업의 실제 배치, 입력·취소·실패·성공 결과와 설정 변경 후 재현을 아직 확인하지 못했다. |

직접 판독한 화면은 이번에 새로 촬영한 `research/captures/reassessment-20261201/datagrip-welcome.png` (`O1`, Craft 증거 `ev_95b126fbf612589e2ae58fbb2e401c48f49a755305da99a17381764137635724`), 기존 SQL 샘플의 `datagrip-editor-settled.png` (`O2`, `ev_271b665e9520bac99062b5245e2cca798358813fa04d36c24022b5bd75e0f4b0`), 도구창 열린 이전 화면 (`O3`, `docs/ui-reference-observations-20261201.md`)이다. 화면 파일은 로컬 관찰 자료로 보관하며 공개 저장소에 포함하지 않는다. 새 캡처의 실행 인수는 `dontReopenProjects`뿐이며 별도 DataGrip 설정 프로필을 지정하지 않았다. `O1`에는 상단 프로젝트 위젯·도구창 아이콘·New Session, 왼쪽 Database Explorer와 `+`·`DDL` 도구, PostgreSQL·MySQL·Microsoft SQL Server·All Data Sources 진입점, 중앙 New Data Source가 보인다. `O2`에는 중앙 `audit.sql` 편집기와 오른쪽 Files 창이 보인다. 도구창은 설정과 열린 파일에 따라 다른 위치·표시 상태를 가질 수 있다. [공식 화면 구성](https://www.jetbrains.com/help/datagrip/guided-tour-around-the-user-interface.html)

Craft의 Windows UI Automation 트리에는 DataGrip 내부 버튼 대신 시스템 창 컨트롤 8개만 나왔다. `runtime-ui-walkthrough-record`의 내부 요소 지정 조작은 `element_not_found`로 끝났고 실행된 단계는 0개였다(`ev_6fbe21d5372bd98119d9b6484f0267014176444f9fadf89d0ab462eb96c1dabb`). CLI는 좌표 클릭이나 키 입력을 제공하지 않는다. 기존 PNG를 `--clean-room triage` 또는 `chat --target`에 주는 방식도 원본 내부 읽기로 거부됐다. 따라서 **DataGrip의 내부 팝업을 직접 열어 비교한 증거는 현재 없다**. 원본 코드·바이너리·시각 자산을 요구사항 근거로 사용하지 않는다.

## 사용자 흐름별 개발 요구사항

새 시험 설정 프로필의 첫 실행에서는 기본 Database Explorer보다 먼저 `Import Settings`가 나왔다(`ev_f8fcd18ab6058d873c51ea06c658c675cc99e6986f1a87b39e4b46d052be735b`). JetBrains IDEs·Visual Studio Code·Skip Import·Other Options의 위치만 직접 확인했고 선택 후 내용과 결과는 누르지 않아 미관찰이다. 이 단계는 `BOTH-WF-FIRST-RUN-001`로 기존 96행 밖에서 추적한다.

같은 빈 프로필의 두 번째 실행 화면(`ev_802618f85c377b87a3abf2072daf4fdd02024d24aabe3514b86e90d15ccaeeb0`)에는 `default` 프로젝트의 Database Explorer, New Data Source와 함께 클라우드 가져오기 안내, Quick Tour, 여러 상태 알림이 보였다. 안내·알림은 조건부 표시로 기록하며 고정 UI로 간주하지 않는다. Skip Import를 직접 눌러 이 화면으로 전환한 기록은 없다.

`P0`는 첫 사용부터 반복되는 경로, `P1`은 주요 전문 작업, `P2`는 선택 기능이다. 각 항목의 완료 판정은 **원본과 Rocketbrain의 같은 상태에서 시작 위치, 활성 조건, 입력, 취소, 오류, 성공 결과, 재시작 후 상태를 기록**하고 Rocketbrain 설치본에서 버튼·메뉴·키를 실제로 눌러 확인하는 것이다. 명령 등록이나 단독 엔진 시험만으로 완료 처리하지 않는다.

| 번호·우선순위 | 해당 기존 행 | 요구되는 진입·화면·결과 | 기준 |
| --- | --- | --- | --- |
| DB-01 `P0` | `DG-094~096` | 빈 프로젝트에서는 상단 프로젝트·도구창 줄, 왼쪽 Database Explorer, 중앙 빠른 동작을 표시한다. SQL 파일·콘솔·결과가 열리면 같은 창 안에서 영역이 바뀌며 사용자가 View에서 정한 배치가 유지된다. Home·열린 편집기·재시작 상태를 각각 비교한다. | `O1`,`O2`,`D1` |
| DB-02 `P0` | `DG-001~004`, `DG-012` | Explorer의 `+`, 빈 화면의 New Data Source, `File > Data Sources`가 같은 데이터 소스 선택·설정 흐름에 들어간다. 엔진 목록, 검색, 연결 유형, 드라이버 필요 상태를 표시한다. 엔진 선택은 저장 전까지 연결을 만들지 않는다. | `O1`,`D2`,`D3` |
| DB-03 `P0` | `DG-005~016` | Data Sources and Drivers 대화상자에서 왼쪽 데이터 소스·드라이버, 오른쪽 General·Options·SSH/SSL·Schemas·Advanced를 연다. Test Connection의 진행·성공·오류와 저장·취소를 분리한다. 인증, 비밀 저장, TLS, SSH, 읽기 전용, 트랜잭션, 환경 색상, 복제와 드라이버 JAR·버전 변경을 엔진별로 판정한다. | `D2`,`D3` |
| DB-04 `P0` | `DG-017~021` | 연결 후 같은 Database Explorer의 소스→스키마→테이블·뷰·루틴·열 트리를 표시하고 스키마 선택, 새로고침, 지연 로딩, 오류·중단·재시도를 제공한다. 연결 해제·재연결 및 다중 소스에서 현재 선택을 유지한다. | `D4`,`D5` |
| DB-05 `P1` | `DG-022~026`, `DG-078~081` | 탐색기 개체의 더블클릭·우클릭·`Alt+Insert`에서 데이터, DDL, 새 개체, 이름 변경, 삭제, 루틴 실행, 관계·가상 개체를 문맥에 맞게 연다. 지원되지 않는 DBMS에서는 비활성 또는 이유를 보인다. | `D4`,`D14` |
| DB-06 `P0` | `DG-044`, `DG-046~047`, `DG-053` | 데이터 소스를 선택해 `F4`, `Ctrl+Shift+Q`, 우클릭 `New > Query Console` 등으로 콘솔을 연다. 중앙 편집기에 현재 소스·스키마·세션이 표시되고 여러 콘솔과 연결 변경을 구분한다. | `D6`,`D7` |
| DB-07 `P0` | `DG-027~043` | SQL 편집기에서 연결된 스키마·방언에 맞는 완성, 진단, 정의 이동, Rename·Find Usages, 포맷·템플릿·SQL 주입·파라미터를 제공한다. 제안 목록·Quick Fix·Rename 검토 팝업의 키보드 선택과 취소를 포함한다. DBMS와 파일별 범위를 분리해 검사한다. | `D8`,`D19`,`D27~30` |
| DB-08 `P0` | `DG-043~045`, `DG-050` | 편집기 도구막대와 `Ctrl+Enter`로 현재 문장·선택문·전체 스크립트를 구분해 실행한다. 다중 문장이면 선택 창, 매개변수가 있으면 Parameters 대화창을 연다. 실행 중 취소, 오류 위치, 영향 행 수를 보여 준다. | `D8`,`D9` |
| DB-09 `P0` | `DG-046~054` | 콘솔별 세션을 유지하거나 교체하고 Tx Auto/Manual, commit·rollback, 격리 수준, 쿼리 이력·로그를 같은 세션에 연결한다. 임시 테이블과 미커밋 변경의 다른 세션 가시성을 검사한다. | `D2`,`D7`,`D9` |
| DB-10 `P0` | `DG-054~058`, `DG-095~096` | 실행 뒤 하단 Database Output이 열리며 Output·Result·Query Plan과 세션 클라이언트 선택을 제공한다. 활성 편집기와 결과 연결, 여러 결과 유지·고정, 새 탭 열기·닫기, 오류 후 복귀를 검증한다. | `D10` |
| DB-11 `P1` | `DG-055~057` | SQL 편집기 Explain Plan 메뉴에서 계획 또는 지원 DB의 실제 실행 분석을 고른다. 하단 Query Plan에 트리/표·Raw·Diagram·Flame Graph를 제공하고 실행 위험·실측 여부를 구분한다. | `D11` |
| DB-12 `P0` | `DG-059~061` | 테이블 또는 Result를 열면 그리드에서 페이지 크기·이동, 서버 정렬, 필터·검색과 현재 SQL·행 수를 확인한다. 대량 결과·다중 열 정렬·재조회 뒤 선택 보존을 검사한다. | `D10`,`D12` |
| DB-13 `P0` | `DG-062~066` | 셀·행을 편집하고 NULL·JSON·binary·긴 값을 전용 편집기에 표시한다. pending 변경과 생성 DML을 미리 보고 Submit, 충돌 해결, Tx commit/rollback, 되돌리기를 각각 구분한다. 읽기 전용 결과와 FK 관련 행 이동도 확인한다. | `D2`,`D12` |
| DB-14 `P1` | `DG-067~068`, `DG-076~077` | Table·Record·Text·Transpose·Chart와 지원 좌표의 Geo 보기를 전환한다. 열 고정·숨김·순서·폭과 재열기 유지, 엔진별 데이터형 제한을 판정한다. | `D12`,`D13` |
| DB-15 `P1` | `DG-069~071` | 그리드/결과의 Export에서 CSV·TSV·SQL·JSON·Excel 등 추출기와 파일·클립보드를 선택하고 미리보기·범위·취소·완료를 확인한다. 사용자 추출기는 별도 선택 기능으로 둔다. | `D15` |
| DB-16 `P1` | `DG-072~074` | 탐색기 개체의 `Import/Export` 또는 파일 끌기로 Import 대화상자를 연다. 좌측 매핑 트리, 우측 원본·타깃·형식 설정, 하단 미리보기/DDL, 변환 오류·중단·완료를 검증한다. CSV·XLSX와 테이블 간 복사, DBMS별 dump/restore를 구별한다. | `D16` |
| DB-17 `P1` | `DG-075` | Explorer에서 테이블·뷰·materialized view 두 개를 선택하거나 데이터 편집기에서 `Compare Data`를 연다. Database Output의 Result에서는 두 쿼리 결과를 `Compare Data`로 비교한다. 차이·허용오차·열 삽입 감지·페이지 제한을 대상별로 확인한다. **데이터 동기화 SQL 생성**은 확인한 두 DataGrip 설명서에 나타나지 않으므로 Rocketbrain 추가 기능과 구분한다. | `D17`, [Query results](https://www.jetbrains.com/help/datagrip/viewing-query-results.html), `U` |
| DB-18 `P1` | `DG-078~081` | Explorer `New`/`Modify`에서 개체별 편집 대화상자를 연다. 표 구조는 왼쪽, 세부 속성은 오른쪽, 실행 SQL 미리보기는 아래에 둔다. 제약·인덱스·뷰·루틴·권한의 DBMS별 입력과 적용·취소를 검사한다. | `D14` |
| DB-19 `P1` | `DG-082~083` | 동종 스키마·테이블·루틴을 선택해 Compare Structure With → Migration에서 원본·대상, 차이, DDL Diff, 포함 체크, SQL Preview를 보여 준다. Execute와 Open Query in Console은 구별하고 위험 변경은 검토 후 실행한다. | `D18` |
| DB-20 `P1` | `DG-084~088` | DDL 데이터 소스·파일과 Git 변경을 Explorer/Files에서 탐색하고 DB 구조와 비교한다. ERD는 탐색기 개체의 Diagrams에서 열며 이동·확대·내보내기를 제공한다. 플러그인 의존 기능을 기본 기능으로 오인하지 않는다. | `D20`,`D21` |
| DB-21 `P2` | `DG-089~091` | New Agent Session과 AI 관련 진입점의 존재는 관찰됐으나, 로그인·플러그인·외부 서비스 조건과 실제 결과는 미관찰이다. JetBrains AI가 필요한 기능과 Rocketbrain 자체 MCP·AI 확장은 분리해 목록화한다. | `O1`,`D8`,`U` |
| DB-22 `P1` | `DG-092~093` | Workspace Data Source의 교차 데이터베이스 질의와 DuckDB 등 엔진별 방언·메타데이터를 별도 시나리오로 검증한다. 한 엔진에서 성공한 SQL·결과·편집 동작을 다른 엔진에 전파해 판정하지 않는다. | `D9`,`D2` |
| DB-23 `P1` | `DG-094` | 편집 중 미실행 SQL·열린 파일·세션 컨텍스트를 재시작 후 복원하고, Local History에서 버전 목록·diff·복원을 제공한다. DB 연결 상태와 SQL 텍스트 복원을 구분한다. | `D22` |
| DB-24 `P0` | `DG-095~096` | View > Appearance/Tool Windows, 도구창 아이콘 우클릭, 메뉴·팝업·키의 진입을 같은 결과에 연결한다. 헤더 도구창 줄/측면 줄, 숨김·이동·크기·레이아웃 저장과 설정·재시작 결과를 확인한다. 포커스별 단축키 충돌도 검증한다. | `O1`,`O2`,`D1`,`D23` |
| DB-25 `P1` | **기존 96행에서 누락** | Oracle PL/SQL 루틴·익명 블록에서 Debug 시작, breakpoint·step·evaluate·watch, Debug 도구창의 Frames/Variables와 종료를 다룬다. 원본 지원 범위는 Oracle에 한정되므로 MySQL·MariaDB·PostgreSQL·SQL Server에 동일 기능을 가정하지 않는다. 실행 권한·오류·재연결도 판정한다. | `D24`,`U` |
| DB-26 `P0` | **기존 96행에서 독립 흐름 누락** (`DG-094~095`에 묻힘) | 상단 프로젝트 위젯의 New/Open/Recent와 현재 창·새 창 선택을 거쳐 데이터 소스·Files 구성이 프로젝트별로 유지된다. 오른쪽 Files는 프로젝트 루트, 첨부 디렉터리, Scratch·Consoles를 다루며 SQL 파일 열기·소스 연결·드래그 Import까지 이어진다. | `O1`,`O2`,`D25~26`,`U` |

`DG-001~096`의 모든 번호가 위 표의 범위에 포함된다. **Oracle 디버깅은 96행에 전용 행이 없고, 프로젝트 열기·Files 작업도 독립 흐름으로 추적되지 않아 새 요구사항 후보로 추가했다.** 특히 기존 기능표의 `implemented`는 각 행에 적힌 **과거 제한 범위**의 판정이며, 이 표의 화면·팝업·엔진별 동등성은 별도 검증 대상이다. `DG-089~091`은 원본의 설치 상태와 외부 서비스·플러그인 의존성을 먼저 확인해야 한다.

## 추가로 드러난 화면·팝업 요구사항

아래 아홉 항목은 기존 96행에 묻혀 있거나 빠진 **독립 사용자 흐름**이다. 진입·팝업·결과는 JetBrains 공식 설명서로 확인했다(`D`). Data Loaders 페이지는 2026.3으로 표시된다. 해당 팝업을 설치본에서 직접 누른 증거는 없어 모두 `U`로 유지한다.

| 기존 행과 관계 | 필요한 진입 → 팝업·화면 → 결과 | 근거 |
| --- | --- | --- |
| `DG-061`,`DG-096` 검색 범위 확대 | Explorer에서 DB·스키마·테이블 선택 → `Tools > Full-Text Search` 또는 `Ctrl+Alt+Shift+F` → 검색 대화상자 → Find 도구창 결과·행 이동. 현재 페이지의 `Ctrl+F`와 구분한다. | [Search in DataGrip](https://www.jetbrains.com/help/datagrip/search-in-ide.html) `D/U` |
| `DG-045` 스크립트 실행 UI | Files의 SQL 파일 우클릭, Explorer의 `SQL Scripts > Run SQL Script`, 또는 `Run > Edit Configurations` → `Database Script` 구성에서 대상 소스·스키마와 파일 선택 → Run 도구창 결과. 콘솔의 `Ctrl+Enter`와 구분한다. | [Run files](https://www.jetbrains.com/help/datagrip/run-sql-files.html) `D/U` |
| `DG-081`,`DG-083` DB 개체 변경 | `Ctrl+B`로 개체 DDL 열기 → 편집 → `View > Tool Windows > Database Changes`에서 Diff·Submit → Object Migration의 SQL 검토·실행 또는 취소. 두 개체 이상 변경도 선택적으로 제출한다. | [Update source code](https://www.jetbrains.com/help/datagrip/update-source-code-of-database-objects.html) `D/U` |
| `DG-023`,`DG-085` DDL 생성 | Explorer 개체 우클릭 `SQL Scripts > SQL Generator` 또는 `Ctrl+Alt+G` → 생성 방식·파일 배치 선택 → 클립보드 복사·파일 저장·콘솔 열기. 원본 DDL 조회와 다른 흐름이다. | [Export and SQL Generator](https://www.jetbrains.com/help/datagrip/export-data.html) `D/U` |
| `DG-067`,`DG-072` 파일 자체의 표 보기 | Files에서 CSV/TSV 열기 → `Edit as Table` → 형식 설정 대화상자 → 편집 가능한 Data 탭. XLSX는 Data 탭에서 표로 보되 읽기 전용이다. DB로 가져오지 않아도 열려야 한다. | [Data editor and viewer](https://www.jetbrains.com/help/datagrip/data-editor-and-viewer.html) `D/U` |
| `DG-062`,`DG-063` 복합 결과 편집 | 식별 가능한 JOIN 결과의 셀 편집 → Submit → DML Preview에서 대상 테이블별 변경 검토. 고유 식별자가 없거나 UNION·자기 JOIN·계산 열·NoSQL이면 편집 제한을 표시한다. | [Query results](https://www.jetbrains.com/help/datagrip/viewing-query-results.html) `D/U` |
| `DG-047~050`,`DG-052` 세션 화면 | Database Output의 세션 메뉴에서 Manage Sessions 또는 Services 도구창 → 세션·클라이언트 목록 → Tx Mode·Switch Session·Switch Data Source·Cancel·Jump to Source. 콘솔별 임시 상태를 유지한다. | [Sessions](https://www.jetbrains.com/help/datagrip/managing-connection-sessions.html) `D/U` |
| `DG-095` View 설정 세분화 | `View > Appearance`에서 햄버거/병합/분리 메뉴, Toolbar·Navigation Bar 표시와 위치를 변경한다. 도구창 줄의 More·pin/unpin 및 View/Window의 레이아웃 저장·복원을 연결한다. Full Screen·Distraction-free·Presentation·Zen·Compact도 각각 전환·복귀를 검사한다. | [Menus and toolbars](https://www.jetbrains.com/help/datagrip/customize-actions-menus-and-toolbars.html), [Tool windows](https://www.jetbrains.com/help/datagrip/tool-windows.html), [Viewing modes](https://www.jetbrains.com/help/datagrip/ide-viewing-modes.html) `D/U` |
| `DG-071`,`DG-072` 추출기와 다른 로더 | Files의 `Scratches and Consoles > Extensions > Database Tools and SQL > data > loaders`에서 사용자 Data Loader를 관리한다. 파일 표 보기와 Import 대화상자의 Loader 선택·읽기 전용 표 결과를 검증한다. Data Extractor 스크립트와 별도 요구사항이다. | [Data loaders](https://www.jetbrains.com/help/datagrip/data-loaders.html) `D/U` |

## 엔진별 판정 단위

2026년 12월 2일 Rocketbrain 0.28.0의 격리 설치본에서는 MySQL 8.4.13과 MariaDB 11.4.8 각각에 대해 데이터 소스 Test Connection·Save and Connect, Explorer, SQL `Ctrl+Enter`, 기본 크기 Output의 첫 SQL·테이블 행, 그리드 편집·SQL 검토·커밋 후 별도 클라이언트 조회, `Ctrl+Alt+Shift+F` 전체 행 검색을 직접 확인했다. 오른쪽 DB 기본 배치에서는 별도 OUTLINE 탭이 보이지 않았다. [0.28.0 설치본 기록](desktop-0280-installed-verification-20261202.md)

현재 Rocketbrain의 데이터 소스 입력은 간단한 연결 폼과 별도 고급 설정 경로로 나뉜다. 위 `DB-03`의 단일 Data Sources and Drivers 대화상자와 탭별 설정 흐름은 아직 구현·설치본 대조가 필요하다. DataGrip 원본 대화창은 이번 Craft CLI에서 직접 열지 못했으므로 `D/U` 판정을 유지한다.

공식 Data Sources and Drivers 안내에는 29개 엔진·서비스별 연결 문서가 있다(`D2`). Rocketbrain의 이번 설치본에서 **기본 Explorer와 편집 가능한 결과 그리드까지 확인한 것은 MySQL·MariaDB**다. PostgreSQL은 범용 JDBC 조회와 별도 제한적 편집 경로, SQLite·DuckDB·MongoDB는 별도 도구, Oracle은 주로 루틴 디버깅이며 일반 데이터 소스 탐색·SQL·그리드는 통합되지 않았다. Microsoft SQL Server 전용 공급자도 없다. MySQL·MariaDB 외 엔진은 이번에 다시 시험하지 않았다.

| 검수 묶음 | 완료에 필요한 독립 확인 |
| --- | --- |
| 우선 8종: PostgreSQL·MySQL·MariaDB·SQL Server·Oracle·SQLite·DuckDB·MongoDB | 빈 화면에서 생성 → 드라이버·연결 검사 → 스키마 탐색·새로고침 → 콘솔·방언·실행 → 하단 결과 → 지원 가능한 편집·트랜잭션 → 재연결 → View 설정 유지. 각 엔진에서 오류와 취소도 확인한다. |
| 나머지 공식 연결 목록 | 각 엔진을 별도 행으로 두고 `미착수/연결만/읽기/편집/전체 흐름 검증`처럼 단계별로 판정한다. 범용 JDBC로 연결된 사실을 전용 방언과 편집 지원으로 승격하지 않는다. |
| DBMS 조건부 기능 | Explain Analyse, 루틴 디버그, dump/restore, 지도, 교차 데이터베이스 질의, 생성 DDL 등은 해당 DBMS의 지원 여부와 DataGrip의 실제 UI 활성 조건을 따로 기록한다. |

## 다음 직접 관찰에 필요한 상태

1. 별도 DataGrip 시험 프로필에서 빈 상태, 데이터 소스가 하나 있는 상태, 두 개 이상 있는 상태를 각각 촬영한다.
2. Data Sources and Drivers의 벤더 선택·각 탭·Test Connection 성공/실패·취소, 콘솔의 소스/세션 선택, SQL 실행의 Statements/Parameters 팝업을 실제로 기록한다.
3. 하단 Output/Result/Query Plan, 편집 가능·읽기 전용 그리드, pending DML·충돌·Tx, Import/Export, Create/Modify, Migration의 입력·취소·오류·성공을 상태별로 기록한다.
4. View와 Settings를 바꾼 뒤 창 위치·기능 진입·재시작 유지, 기본 Windows 키맵의 초점별 결과를 기록한다.

현재 Craft CLI 접근성 경로만으로는 2~4단계의 DataGrip 내부 버튼을 누를 수 없다. 직접 관찰 증거가 생기기 전에는 `D`와 `U`를 `O`로 바꾸지 않는다. 비교용 화면 자료가 추가되면 원본 내부 코드 없이 위치·조건·결과만 기록한다.

## 공식 근거

| 표기 | JetBrains DataGrip 설명서 |
| --- | --- |
| `D1` | [User interface](https://www.jetbrains.com/help/datagrip/guided-tour-around-the-user-interface.html) |
| `D2` | [Data Sources and Drivers](https://www.jetbrains.com/help/datagrip/data-sources-and-drivers-dialog.html) |
| `D3` | [Quick start](https://www.jetbrains.com/help/datagrip/quick-start-guide.html) |
| `D4` | [Database Explorer](https://www.jetbrains.com/help/datagrip/database-explorer.html) |
| `D5` | [Introspection](https://www.jetbrains.com/help/datagrip/introspection.html) |
| `D6` | [Query consoles](https://www.jetbrains.com/help/datagrip/query-consoles.html) |
| `D7` | [Sessions](https://www.jetbrains.com/help/datagrip/managing-connection-sessions.html) |
| `D8` | [Code editor](https://www.jetbrains.com/help/datagrip/code-editor.html) |
| `D9` | [Run queries](https://www.jetbrains.com/help/datagrip/run-a-query.html) |
| `D10` | [Database Output](https://www.jetbrains.com/help/datagrip/database-output-tool-window.html) |
| `D11` | [Query execution plan](https://www.jetbrains.com/help/datagrip/query-execution-plan.html) |
| `D12` | [Data editor and viewer](https://www.jetbrains.com/help/datagrip/data-editor-and-viewer.html) |
| `D13` | [View data](https://www.jetbrains.com/help/datagrip/tables-view-data.html) |
| `D14` | [Create and Modify dialogs](https://www.jetbrains.com/help/datagrip/create-and-modify-dialogs.html) |
| `D15` | [Data extractors](https://www.jetbrains.com/help/datagrip/data-extractors.html) |
| `D16` | [Import](https://www.jetbrains.com/help/datagrip/import-data.html) |
| `D17` | [Compare data](https://www.jetbrains.com/help/datagrip/compare-data.html) |
| `D18` | [Schema comparison and migration](https://www.jetbrains.com/help/datagrip/schema-comparison-and-migration.html) |
| `D19` | [Database settings](https://www.jetbrains.com/help/datagrip/settings-tools-database.html) |
| `D20` | [Database VCS](https://www.jetbrains.com/help/datagrip/databases-in-the-version-control-system.html) |
| `D21` | [Database diagrams](https://www.jetbrains.com/help/datagrip/creating-diagrams.html) |
| `D22` | [Local History](https://www.jetbrains.com/help/datagrip/local-history.html) |
| `D23` | [Tool windows](https://www.jetbrains.com/help/datagrip/tool-windows.html) |
| `D24` | [Debugging Oracle PL/SQL](https://www.jetbrains.com/help/datagrip/debugging-code.html) |
| `D25` | [Create, open, and move projects](https://www.jetbrains.com/help/datagrip/create-open-and-move-projects.html) |
| `D26` | [Files tool window](https://www.jetbrains.com/help/datagrip/files-tool-window.html) |
| `D27` | [Code completion](https://www.jetbrains.com/help/datagrip/auto-completing-code.html) |
| `D28` | [Rename dialog](https://www.jetbrains.com/help/datagrip/rename-dialog-for-a-table-or-column.html) |
| `D29` | [Language and reference injections](https://www.jetbrains.com/help/datagrip/using-language-injections.html) |
| `D30` | [SQL resolution scopes](https://www.jetbrains.com/help/datagrip/settings-languages-sql-resolution-scopes.html) |
