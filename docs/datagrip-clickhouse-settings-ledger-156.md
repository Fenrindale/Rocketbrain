# DataGrip 2026.3 ClickHouse 데이터 소스 설정 요구사항 원장

작성일: 2026-12-06. 범위는 ClickHouse **일반 데이터 소스**의 생성·설정·시험·저장·재연결 흐름이다. 기준은 [DataGrip 2026.3 ClickHouse 안내](https://www.jetbrains.com/help/datagrip/2026.3/clickhouse.html), [Data Sources and Drivers 대화상자 참조](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html), [JDBC 드라이버 안내](https://www.jetbrains.com/help/datagrip/2026.3/jdbc-drivers.html)와 현재 Rocketbrain 소스다. **원본 DataGrip 화면, Rocketbrain 설치본, 실제 ClickHouse 서버를 직접 조작·검증하지 않았다.** 아래의 위치는 공식 문서의 탭·항목 순서다. 세부 픽셀 배치, 조건부 노출, 팝업 문구는 원본 화면 관찰 후 확정해야 한다.

상태: **구현**은 소스에 해당 조작 경로가 있음, **부분**은 보이지만 동작 범위가 좁음, **없음**은 ClickHouse 경로에서 선택·저장·실행할 수 없음, **관찰 필요**는 공식 문서가 ClickHouse별 노출 여부를 말하지 않음을 뜻한다.

## 1. 진입점과 좌측 목록

| 공식 문서의 진입·조작 | Rocketbrain 소스 상태 | 요구사항·근거 |
| --- | --- | --- |
| `File > New > Data Source > ClickHouse`, Database Explorer의 `New > Data Source > ClickHouse`, 기존 소스의 Properties, `File > Data Sources` | 중앙 대화상자와 ClickHouse 공급자 항목은 있음. 각 실제 진입점의 위치·도달성은 설치본 확인 필요 | 같은 위치와 경로에서 동일한 대화상자로 들어가야 한다. [ClickHouse 생성 안내](https://www.jetbrains.com/help/datagrip/2026.3/clickhouse.html), [대화상자 진입점](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html); [중앙 대화상자](../desktop/workbench/rocketbrainTitlebar.ts#L2878), [공급자 표시](../src/db/data-source-dialog-session.js#L360) |
| 좌측 Add `Alt+Insert`, Remove `Delete`, Duplicate `Ctrl+D`, Go to Driver `Ctrl+B` | 버튼과 해당 키 처리는 구현. ClickHouse의 Go to Driver가 실제 구성 가능한 드라이버 화면으로 이어지는지는 별개 | 단축키와 버튼, 선택 상태, 대상 화면을 함께 검증해야 한다. [좌측 도구](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html); [버튼](../desktop/workbench/rocketbrainTitlebar.ts#L3301), [키 처리](../desktop/workbench/rocketbrainTitlebar.ts#L4559) |
| Make Global / Move to Project, Back / Forward, Change Driver, Reset Changes `Ctrl+Alt+Z`, Load Sources, Show Driver Usages `Alt+F7` | ClickHouse 화면에서 동등한 조작 경로를 소스로 확인하지 못함 | 공통 대화상자 요구사항으로 추적하되, ClickHouse 조건부 표시와 동작은 원본 관찰로 확정한다. [좌측 도구·문맥 메뉴](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html); [현 좌측 도구 생성](../desktop/workbench/rocketbrainTitlebar.ts#L3301) |

## 2. General: 문서 서술 순서에 따른 항목

공식 ClickHouse 안내의 서술 순서는 Driver → Connection type → Host/Port → Authentication → User/Password → Database → URL → Test Connection이다. DataGrip의 **실제 시각적 배치 순서**는 원본 화면 관찰 후 고정한다. Rocketbrain은 `Database`를 `Authentication`보다 먼저 생성한다. [공식 단계](https://www.jetbrains.com/help/datagrip/2026.3/clickhouse.html), [현 General 생성](../desktop/workbench/rocketbrainTitlebar.ts#L4076).

| 항목·동작 | DataGrip 2026.3 문서 기준 | Rocketbrain 현재 | 판정 |
| --- | --- | --- | --- |
| Driver | 기본 드라이버 또는 다른 드라이버 선택 | `ClickHouse` 단일 비활성 선택기 | **부분**. [문서](https://www.jetbrains.com/help/datagrip/2026.3/clickhouse.html), [UI](../desktop/workbench/rocketbrainTitlebar.ts#L4076) |
| Connection type | `default`, `URL only` | `default`만 활성, `URL only` 비활성; 세션도 다른 타입 거부 | **부분**. [문서](https://www.jetbrains.com/help/datagrip/2026.3/clickhouse.html), [UI](../desktop/workbench/rocketbrainTitlebar.ts#L4082), [세션](../src/db/data-source-dialog-session.js#L770) |
| Host / Port | 호스트 주소, 기본 ClickHouse HTTP 포트 `8123` | 입력 가능, 새 초안의 포트 `8123`; 호스트 검증은 DNS/IPv4 유사 문자로 제한되어 IPv6 불가 | **부분**. [문서](https://www.jetbrains.com/help/datagrip/2026.3/clickhouse.html), [기본값](../src/db/data-source-dialog-session.js#L72), [검증](../src/db/clickhouse-jdbc-route.js#L10) |
| Authentication | `User & Password`, `No auth` | 두 선택기가 소스에서 활성. `No auth`는 프로필에 빈 사용자만 남기고 암호는 저장하지 않으며, JDBC 인증 속성도 둘 다 생략; 기존 저장 프로필은 `User & Password`로 해석 | **구현(소스·헤드리스 시험)**. 설치본·실서버는 미확인. [문서](https://www.jetbrains.com/help/datagrip/2026.3/clickhouse.html), [UI](../desktop/workbench/rocketbrainTitlebar.ts#L4095), [검증](../src/db/clickhouse-jdbc-route.js#L16), [worker 시험](../test/clickhouse-worker.test.js) |
| User / Password | 사용자·암호 입력; 빈 암호 허용; 기존 암호 삭제 시 Password 우클릭 `Set Empty` | `User & Password` 입력과 빈 암호 허용. `No auth`에서는 입력 비활성·재연결 암호창 생략. `Set Empty` 문맥 동작은 없음 | **부분**. [문서](https://www.jetbrains.com/help/datagrip/2026.3/clickhouse.html), [UI](../desktop/workbench/rocketbrainTitlebar.ts#L4100), [연결](../src/db/connection-profiles-vscode.js#L1135) |
| Save | `Never`, `Until restart`, `For session`, `Forever`, `IDE Passwords Settings` | `Never`만 보이고 선택기 비활성. 저장 로직도 다른 정책을 거부; `User & Password` 재연결마다 암호 입력 | **부분**. [참조](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html), [UI](../desktop/workbench/rocketbrainTitlebar.ts#L4101), [거부](../src/db/data-source-dialog-session.js#L810), [재연결](../src/db/connection-profiles-vscode.js#L1135) |
| Database | 연결할 데이터베이스 입력 | 입력 가능; 현재 프로필 검증은 영문 식별자 형식만 허용 | **부분**. [문서](https://www.jetbrains.com/help/datagrip/2026.3/clickhouse.html), [검증](../src/db/clickhouse-jdbc-route.js#L13) |
| URL | `default`에서 자동 생성되지만 직접 URL 및 추가 JDBC 설정을 붙여 입력 가능. `URL only`는 입력값 그대로 사용 | 자동 생성 텍스트만 읽기 전용. 세션에서 URL 수정 거부; 서버 연결도 고정 형식 URL 사용 | **부분**. [문서](https://www.jetbrains.com/help/datagrip/2026.3/clickhouse.html), [UI](../desktop/workbench/rocketbrainTitlebar.ts#L4105), [거부](../src/db/data-source-dialog-session.js#L772), [생성](../src/db/clickhouse-jdbc-route.js#L31) |
| URL 보안 안내 | URL-only의 자격 증명은 일반 텍스트로 설정·로그 등에 남을 수 있어 별도 필드 사용 권장 | URL-only 자체가 없음 | **없음**. 기능 추가 시 경고와 저장·로그 처리 정책을 같이 설계한다. [문서](https://www.jetbrains.com/help/datagrip/2026.3/clickhouse.html) |
| 누락 드라이버 받기 | `Download missing driver files` 링크, 자체 드라이버 사용, Drivers 화면에서 버전·JAR·클래스 관리 | 현 ClickHouse 경로는 로컬 JAR 선택 및 실행 승인만 제공. 자동 다운로드와 ClickHouse 드라이버 전환 없음 | **부분**. [문서](https://www.jetbrains.com/help/datagrip/2026.3/jdbc-drivers.html), [현 JAR UI](../desktop/workbench/rocketbrainTitlebar.ts#L4478), [승인](../src/db/clickhouse-dialog-adapter.js#L77) |
| Test Connection | 실제 통신 확인; 일반 대화상자 참조에는 통신 정보 `Copy`가 있음 | 연결 시험 버튼과 성공 시 DB·서버 버전, 실패 시 Problems가 있음. 통신 정보 복사 동작은 없음 | **부분**. [문서](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html), [시험 상태](../src/db/data-source-dialog-session.js#L836), [UI](../desktop/workbench/rocketbrainTitlebar.ts#L4521) |

## 3. 다른 탭과 연결된 팝업

공식 대화상자의 일반 데이터 소스 탭 순서는 **General → Options → SSH/SSL → Schemas → Advanced**다. [공식 참조](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html); Rocketbrain도 탭 이름은 둔다([세션](../src/db/data-source-dialog-session.js#L21)). 공통 참조의 제어 항목이 ClickHouse에서 모두 노출되는지는 원본 관찰 전까지 단정하지 않는다. 특히 트랜잭션·일부 DB 전용 스키마 옵션을 일률적으로 ClickHouse 요구사항으로 표시하지 않는다.

| 탭/팝업 | 문서가 정의한 기능 | Rocketbrain ClickHouse 경로 | 상태 |
| --- | --- | --- | --- |
| Options | Read-only, 연결 수명·세션, 시간대, 인트로스펙션·자동 동기화, 시작 스크립트, 연결 전 작업 등 공통 제어. 트랜잭션 제어도 일반 참조에 있으나 ClickHouse별 적용은 미확정 | ClickHouse는 추가 속성이 저장되지 않는다는 설명문만 표시 | **없음**. [참조](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html), [현 UI](../desktop/workbench/rocketbrainTitlebar.ts#L4319) |
| SSH/SSL | SSH 터널 구성/선택/복사·로컬 포트, SSL·CA·truststore·클라이언트 인증서/키 | ClickHouse에서는 불가 설명문만 표시. 연결 전 별도 서버 신뢰 승인 팝업은 존재하나 SSH/SSL 설정을 대신하지 않음 | **없음**. [참조](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html), [현 UI](../desktop/workbench/rocketbrainTitlebar.ts#L4355), [신뢰 팝업](../src/db/connection-profiles-vscode.js#L405) |
| Schemas | 기본 스키마 외 선택·새로고침·필터·패턴·객체 필터; Explorer의 `N of M` 범위 선택 | 선택된 데이터베이스만 표시하고 추가 선택 불가 | **없음**. [ClickHouse 안내](https://www.jetbrains.com/help/datagrip/2026.3/clickhouse.html), [참조](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html), [현 UI](../desktop/workbench/rocketbrainTitlebar.ts#L4397) |
| Advanced | JDBC 속성 이름/값 표, JVM 옵션·환경·작업 디렉터리 | 로컬 JAR 경로/선택기와 안내문만 있음. JAR은 신규 초안에서만 편집 가능 | **없음**. [참조](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html), [현 UI](../desktop/workbench/rocketbrainTitlebar.ts#L4478) |
| Drivers | 파일 다운로드·버전 선택·사용자 JAR, 클래스, URL 템플릿 등; 드라이버별 옵션/속성 | ClickHouse는 고정 드라이버 클래스 `com.clickhouse.jdbc.ClickHouseDriver`와 각 프로필의 로컬 JAR 경로. 일반 Drivers 화면의 사용자 정의 JDBC 기능이 이 ClickHouse 고정 경로를 편집한다는 근거 없음 | **부분**. [참조](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html), [고정 클래스](../src/db/clickhouse-dialog-adapter.js#L9), [현 General](../desktop/workbench/rocketbrainTitlebar.ts#L4076) |
| 승인·오류·시험 팝업 | 원본 ClickHouse 화면의 세부 팝업 문구와 배치는 원본 관찰 필요 | Project Trust, JAR 해시 승인, 서버 신뢰 승인, 비밀번호 입력, Problems 영역이 각각 구현되어 있음 | **Rocketbrain만 소스 확인**. [Project Trust](../desktop/workbench/rocketbrainTitlebar.ts#L3097), [JAR/서버 승인](../src/db/connection-profiles-vscode.js#L397), [암호](../src/db/connection-profiles-vscode.js#L1140), [Problems](../desktop/workbench/rocketbrainTitlebar.ts#L4521) |

## 4. 시험 이후 상태·저장 흐름

| 단계 | 공식 DataGrip 문서에서 확정되는 결과 | Rocketbrain 소스에서 확인한 결과 | 남은 관찰·검증 |
| --- | --- | --- | --- |
| 새 초안 입력 | General에 연결 정보를 넣고 Test Connection을 누른다 | 새 ClickHouse 초안은 기본 host `127.0.0.1`, port `8123`, DB `default`, user `default`, JAR 공란. Test와 Apply 모두 로컬 JAR 승인을 요구 | 원본의 기본값·필드 순서·드라이버 미설치 안내를 실제 화면에서 캡처. [원본](https://www.jetbrains.com/help/datagrip/2026.3/clickhouse.html), [초안](../src/db/data-source-dialog-session.js#L72), [승인](../src/db/clickhouse-dialog-adapter.js#L77) |
| Test 성공 | 연결이 성립하는지 검증; 통신 정보 복사 가능 | DB·버전 문자열을 상태줄에 표시하고 Problems를 비운다. 시험 결과는 현재 초안에만 보존되며 저장 프로필로 넘어가지 않는다 | 원본 성공 표시 내용, 위치, 닫았다 다시 열었을 때 표시 상태를 관찰. [원본](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html), [시험 저장](../src/db/data-source-dialog-session.js#L836), [UI](../desktop/workbench/rocketbrainTitlebar.ts#L4537) |
| Test 실패 | 연결 문제 안내 링크가 문서에 있다 | 현재 초안의 `test={ok:false}`와 Problems 메시지를 표시. 입력 필드 수정 시 시험/문제 상태 초기화 | 원본 오류 팝업·문구·복사/상세 보기 여부 관찰. [원본](https://www.jetbrains.com/help/datagrip/2026.3/clickhouse.html), [실패](../src/db/data-source-dialog-session.js#L850), [수정 초기화](../src/db/data-source-dialog-session.js#L785) |
| Apply / OK | 문서는 OK로 생성 후 Explorer에 나타남을 확정한다. Apply·Cancel의 ClickHouse별 상태 세부는 문서만으로 미확정 | Apply는 Test 성공 없이도 유효한 초안과 승인된 JAR을 저장할 수 있음. OK는 저장 후 닫음. 저장은 암호를 보관하지 않음. Cancel/Escape는 대화상자 종료 | 원본에서 Test 전후 Apply/OK 활성 조건, Apply 후 상태, Cancel의 취소 범위를 관찰. [원본](https://www.jetbrains.com/help/datagrip/2026.3/clickhouse.html), [저장](../src/db/data-source-dialog-session.js#L884), [OK](../src/db/data-source-dialog-session.js#L1001), [암호 미보관](../src/db/clickhouse-dialog-adapter.js#L234), [버튼](../desktop/workbench/rocketbrainTitlebar.ts#L4544) |
| Explorer에서 다시 열기 | 데이터 소스가 Explorer에 표시되고 스키마를 선택할 수 있음 | 현재 정책은 매 재연결마다 암호 입력. 선택한 단일 DB만 관찰 | 원본 Never/For session/Until restart/Forever 각각의 재연결 프롬프트, `N of M` 반영 시점을 관찰. [원본](https://www.jetbrains.com/help/datagrip/2026.3/clickhouse.html), [암호](../src/db/connection-profiles-vscode.js#L1135), [단일 DB](../src/db/clickhouse-dialog-adapter.js#L169) |

## 5. 공급자 기능 관문: Projections (P0)

이 항목은 연결 설정 탭 바깥이지만, **ClickHouse를 DataGrip과 동등한 공급자로 판정하기 위한 필수 관문**이다. [DataGrip 2026.3 ClickHouse의 DBMS-specific features](https://www.jetbrains.com/help/datagrip/2026.3/clickhouse.html)는 projection을 테이블 아래 `projections` 그룹으로 표시하고, 더블클릭하면 읽기 전용 DDL을 연다고 명시한다. SQL의 projection 이름에서 `Ctrl+B`는 정의로 이동, `Alt+F7`은 사용처 찾기, `Shift` 두 번은 이름 검색으로 이어진다.

현재 Rocketbrain은 관찰된 테이블의 `system.projections` 행을 최대 64개까지 조회하고, 반환된 행만 테이블 아래 `projections` 그룹에 넣는다([카탈로그 조회](../src/db/clickhouse-projection-catalog.js), [트리](../src/db/clickhouse-profile-tree.js)). projection을 열면 서버의 `query` 열을 확인하고 읽기 전용 문서에 정의 조각을 표시한다([어댑터](../src/db/clickhouse-dialog-adapter.js), [문서 공급자](../src/db/connection-profiles-vscode.js)). `query`가 없거나 권한이 거부되면 DDL을 추정하지 않는다. 단순 ASCII 데이터베이스·테이블 이름만 이 조회에 허용하므로 그 밖의 식별자는 `Projections unavailable`로 표시한다. 이는 **소스·헤드리스 가짜 JDBC worker 검증**이며 실제 ClickHouse 서버, 원본 DataGrip 화면, Rocketbrain 설치본은 아직 확인하지 않았다.

| Projection 동작 | 현재 판정 | 남은 요구사항 |
| --- | --- | --- |
| 테이블 하위 `projections` 그룹 | 소스·헤드리스 시험 구현 | 실제 서버/설치본에서 하위 노드·권한 오류·복수 projection 확인 |
| 더블클릭 → 읽기 전용 DDL | projection 노드의 열기 명령과 읽기 전용 문서는 소스·헤드리스 시험 구현. `system.projections.query`로 정의 조각만 표시하며 전체 `CREATE TABLE`과 추가 설정을 복원하지 않음 | 설치본에서 더블클릭 입력 자체와 원본의 문서 형식·표시 위치 대조, 실서버 정의 확인 |
| SQL 이름 `Ctrl+B` → 정의 | **소스 연결·설치본 미검증** | 저장된 ClickHouse 콘솔의 명시적 `ALTER/CREATE TABLE … PROJECTION 이름`에서 현재 소스·관찰 테이블의 읽기 전용 정의로 이동한다. 다른 SQL 문맥·실제 키 입력은 미검증. [범위](datagrip-clickhouse-projection-ctrlb-source-159.md) |
| `Alt+F7` → 사용처 | **미구현** | projection 참조 색인 및 결과 팝업 |
| `Shift` 두 번 → 이름 검색 | **미구현** | projection 이름을 통합 검색 색인에 포함 |

SQL 파서의 `projection` 변수는 SELECT 목록을 뜻하며 ClickHouse projection 기능의 구현 근거가 아니다([SQL 검증](../src/db/clickhouse-dialog-adapter.js#L18)).

## 6. 다음 구현 우선순위

1. **General 연결 모델**: `URL only`, `default`의 URL 직접 수정·추가 설정, 빈 암호 삭제 동작, IPv6·데이터베이스 이름 범위를 드라이버 입력과 함께 설계한다. URL의 민감 정보 저장·로그 노출 경고도 같은 흐름에 둔다. `No auth`는 소스·헤드리스 시험 단계까지 연결했으며 설치본·실서버 확인이 남았다.
2. **드라이버와 시험 피드백**: ClickHouse에서 Driver 선택/교체, 누락 파일 다운로드 및 버전·JAR 관리, Test Connection의 자세한 성공·실패·통신 정보 복사와 저장 후 상태를 잇는다. 로컬 JAR 승인과 서버 신뢰 확인은 그대로 검토 흐름에 포함한다.
3. **Schemas 범위와 연결 탭**: 추가 DB/스키마 선택부터 Explorer `N of M`과 새로고침을 완결하고, SSH/SSL, Options, Advanced의 ClickHouse 적용 항목을 원본 화면에서 조건별로 확정한 뒤 구현한다. 트랜잭션처럼 ClickHouse에서 의미가 달라지는 항목은 서버·드라이버 동작을 따로 검증한다.

## 7. 판정 보류

- 공식 공통 참조가 나열한 모든 Options·SSH/SSL·Advanced 제어가 **ClickHouse 2026.3 화면에 실제로 모두 나타나는지**는 미확인이다.
- ClickHouse 안내의 단계별 문장 순서와 **실제 필드의 픽셀 순서**가 같은지는 미확인이다.
- 원본 Test Connection 성공/실패 화면, 드라이버 다운로드/교체 팝업, 설정 재진입 상태, 암호 정책별 동작은 설치된 DataGrip에서 직접 관찰해야 한다.
- Rocketbrain 소스의 UI·세션 경로는 조사했지만 **패키징 설치본 클릭·실서버 연결은 이 원장의 증거가 아니다**.
