# P0 화면 수락 조건 재대조: DataGrip 설정 창과 탐색기

기준 커밋: `1b4a085f`. 이 문서는 공개 소스의 [기본 기능 원장](requirements-coverage-ledger-20261202.md), [P0 화면 46개·322관문](requirements-coverage-ledger-20261202-p0ScreenContracts-0001.json), [DataGrip 상세 계약](datagrip-baseline-detailed-contracts-20261202.json), [공급자 연결 계약](datagrip-provider-connection-contracts-20261203.json), [IntelliJ 가져오기 24개 세부 조건](idea-import-granular-acceptance-138.json), [선정 Windows 키맵 400행](keymap-current-audit-20261202.json)과 공식 2026.3 문서를 **요구사항 문장 수준에서만** 비교한다. 아래 ID는 기존 화면의 하위 수락 조건 *후보*다. 독립 화면·기본 기능·공급자·키맵을 새로 센 것이 아니므로 정식 분모 증가는 **0**이다. 원장에 명시되지 않은 동작을 찾았다는 뜻이며, Rocketbrain 코드의 부재나 원본 화면의 실제 상태를 판정한 것은 아니다.

## 이미 등록된 범위와 중복 제외

| 공식 동작 | 기존 수락 위치 | 이번 차분 |
| --- | --- | --- |
| 소스 Add/Remove/Duplicate, `Ctrl+D`, Go to Driver `Ctrl+B`, 프로젝트↔전역 전환 | `P0-SCREEN-030`, `DG-WF-DATASOURCES-001`, `DG-015` | 새 항목 없음 |
| 일반 소스 General/Options/SSH-SSL/Schemas/Advanced 탭 | `DG-WF-DATASOURCES-001` | 별도 화면 없음. `P0-SCREEN-030.dialogOrPopup`의 General·Advanced 요약을 다섯 탭으로 정정할 필요만 있음 |
| 스키마 N of M, 선택 스키마와 Object filter의 차이, Refresh/Auto sync | `DG-017`, `DG-019`, `P0-SCREEN-014` | 아래 `006`은 **Schemas 탭 내부의 개별 조작**만 추가 |
| DDL Data Source 생성·파일 첨부, 클라우드·계정 템플릿 | `DG-084`, `DG-WF-CLOUD-DISCOVERY-001`, `DG-WF-DATA-SOURCE-TEMPLATES-001` | 아래 `008`은 **파일 순서와 부모 상속**만 추가 |
| IDEA Open, 복수 모델 선택, Project from Existing Sources, 기존 `.idea` 경고, Enterprise Clone | `P0-SCREEN-026/029`, `IMP-006`, `IMPX-138-*`, [기존 생명주기 감사](import-open-lifecycle-audit-141.md) | 이 대조에서 새로운 독립 가져오기 분기 없음 |

공식 근거: [Data Sources and Drivers](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html), [Data sources](https://www.jetbrains.com/help/datagrip/2026.3/managing-data-sources.html), [IntelliJ Import projects](https://www.jetbrains.com/help/idea/2026.3/import-project-or-module-wizard.html). 키 조합의 존재만으로 마우스 진입점·팝업·취소·저장 결과를 수락한 것으로 보지 않는다.

## 기존 P0 관문에 넣을 차분 조건

| 안정 ID | 부모와 누락된 분기 | 추가 수락 입력·결과 |
| --- | --- | --- |
| `DG-P0-143-001` | `P0-SCREEN-030`: 왼쪽 목록의 **Back / Forward** 도구막대 | 소스 A→연결 드라이버→소스 B를 선택한 뒤 양방향 이동한다. 기록이 없을 때 활성 상태와 각 선택의 오른쪽 설정 내용을 확인한다. 이동 자체는 초안을 저장하거나 폐기하지 않아야 한다. [공식](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html) |
| `DG-P0-143-002` | `P0-SCREEN-030`: 소스 우클릭 **Change Driver** | 기존 소스에서 실행해 드라이버 선택·취소·적용을 나눈다. 선택 뒤 General의 Driver, Test Connection, 재열기 결과를 대조하고 취소 시 기존 연결 정의를 확인한다. 선택 UI와 호환 불가 피드백의 실제 모양은 원본 관찰로 확정한다. [공식](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html) |
| `DG-P0-143-003` | `P0-SCREEN-030`: 우클릭 **Reset Changes `Ctrl+Alt+Z`**의 *선택 항목* 범위 | 두 소스를 각각 미적용 변경하고 하나만 Reset한 뒤 다른 초안·Apply·Cancel·재열기 상태를 확인한다. 기존 계약의 포괄적 Roll back Changes/Cancel과 구별한다. [공식](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html) |
| `DG-P0-143-004` | `P0-SCREEN-030` + `DG-023/081`: 스키마 범주 우클릭 **Load Sources** | 선택 범주에서 호출하고 소스 로드 설정·DDL 탐색 결과를 확인한다. `None`/시스템 제외/전체, 연결 실패, 취소를 비교한다. 기존 `DG-023/081`의 설정 필드 언급을 이 우클릭 진입점 수락으로 대체하지 않는다. [공식](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html) |
| `DG-P0-143-005` | `P0-SCREEN-030`: 드라이버 우클릭 **Show Driver Usages `Alt+F7`** | 사용처 0개·복수인 드라이버에서 메뉴와 키를 실행한다. 소스 목록/팝업과 선택 소스로의 이동, Escape 후 초안 보존을 대조한다. 일반 코드 Find Usages와 별개로 판정한다. [공식](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html) |
| `DG-P0-143-006` | `P0-SCREEN-030` + `DG-017`: **Schemas 탭의 Refresh / Expand All / Collapse All / 텍스트 Filter / Schema pattern** | 탭의 각 제어를 직접 눌러 목록·체크 상태·Explorer 반영을 확인한다. `Schema pattern` 도움말 `Ctrl+Q`, `@`·`*` 입력, `Object filter`와 다른 범위 및 Apply/Cancel·재열기를 분리한다. `Object filter`가 introspection 범위를 바꾸지 않는다는 공식 설명을 검증 조건으로 둔다. [공식](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html) |
| `DG-P0-143-007` | `P0-SCREEN-030`: **SSH/SSL 탭 Copy from** | 기존 소스를 선택하는 링크의 목록·선택·취소를 확인하고 대상에 복사된 필드만 비교한다. 공식 문서는 SSL 절에서 이 동작을 “기존 소스의 SSH 설정 복사”라고 설명하므로, 실제 복사 필드와 오류 표시는 원본 관찰 전까지 미확정으로 남긴다. [공식](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html) |
| `DG-P0-143-008` | `P0-SCREEN-030` + `DG-084`: **DDL Data Source Sources 순서·Extend 부모** | 여러 SQL 파일을 Add/Remove/Up/Down으로 바꾸고 부모 소스를 선택·해제한 뒤 가상 객체 우선순위와 재열기를 확인한다. Apply 이전 취소 및 없어진 부모/파일 오류를 기록한다. [공식](https://www.jetbrains.com/help/datagrip/2026.3/data-sources-and-drivers-dialog.html) |
| `DG-P0-143-009` | `P0-SCREEN-014`: **Database Explorer View Options 하위 메뉴** | Filter, View in Groups(데이터베이스/스키마·객체 요소·스키마 객체·접두사), Show Elements(All Namespaces·Empty Groups·Intermediate Nodes·Query Files), 정렬을 각각 토글한다. 트리의 즉시 변화·선택 노드·재시작 복원을 확인하고 표시 필터와 introspection 범위를 분리한다. 기존 계약의 “View Options” 한 단어만으로 각 메뉴를 수락하지 않는다. [공식](https://www.jetbrains.com/help/datagrip/2026.3/database-explorer.html) |
| `DG-P0-143-010` | `P0-SCREEN-014`: **Explorer 헤더 Options와 Scroll from Editor** | 헤더에서 Show Toolbar를 끄고 다시 켠다. Autoscroll from Editor 켜짐/꺼짐에 따른 Scroll from Editor 버튼 상태·선택 결과, View Mode·Move to·Remove from Sidebar와 View 메뉴 복원을 확인한다. 창 위치와 도구막대 가시성을 재시작 후 비교한다. [공식](https://www.jetbrains.com/help/datagrip/2026.3/database-explorer.html) |

### `P0-SCREEN-030` 하위 조건의 일곱 관문 매핑

각 행의 **위치·진입**은 `entryPoint`와 `dialogOrPopup`, **상태·실패**는 `enabledConditions`와 `errorOutcome`, **입력·성공**은 `inputAndCancel`과 `successOutcome`, **취소·재열기**는 `inputAndCancel`과 `restartOrPersistence`에 귀속한다. 공식 문서가 활성 조건·실패 화면을 설명하지 않은 경우 기대 결과를 단정하지 않고 원본에서 확인할 질문으로 남긴다.

| ID | 위치·진입 | 상태·실패 | 입력·성공 | 취소·재열기 |
| --- | --- | --- | --- | --- |
| `001` | 왼쪽 목록 위 Back/Forward | 이전/다음 기록 유무와 삭제된 항목 | A→Driver→B 이동 후 양방향 선택·오른쪽 내용 일치 | 미적용 초안 영향, 창 재열기 뒤 기록 범위 확인 |
| `002` | 선택 소스의 왼쪽 우클릭 Change Driver | 새/기존 소스, 드라이버 없음·호환 불가 | 드라이버 선택 후 General·Test Connection·Apply 결과 | 선택 취소/창 Cancel 뒤 원래 드라이버, 재열기 뒤 저장값 |
| `003` | 선택 항목의 왼쪽 우클릭 Reset Changes, `Ctrl+Alt+Z` | 변경 없음/한 항목/여러 항목의 미적용 변경 | 항목 하나만 되돌린 뒤 다른 항목의 변경·Apply 결과 | Reset 후 Cancel/재열기와 다른 항목 보존 범위 |
| `004` | 왼쪽 스키마 범주 우클릭 Load Sources | 연결/미연결, 소스 로드 범위, 권한 실패 | 범주를 선택해 로드 후 DDL 탐색과 관련 설정 결과 | 요청 중 취소, 적용 전 창 취소, 재연결·재열기 결과 |
| `005` | 왼쪽 드라이버 우클릭 Show Driver Usages, `Alt+F7` | 사용 소스 0/1/복수, 삭제된 소스 | 사용처 목록/팝업에서 소스 선택과 이동 | Escape 뒤 초안·선택, 창 재열기 뒤 사용처 재조회 |
| `006` | 오른쪽 Schemas 탭의 목록 도구막대·두 필터 | 연결 전후, 스키마 없음/다수, Refresh 실패 | Refresh·Expand·Collapse·텍스트 Filter·Schema pattern·Object filter를 각각 실행하고 Explorer 표시와 introspection 범위를 분리 | Apply/Cancel, 패턴 오류 표시, 재연결·재열기 보존 |
| `007` | 오른쪽 SSH/SSL 탭의 Copy from 링크 | 복사할 소스 없음/있음, 대상과 원본의 설정 차이 | 소스 선택 뒤 복사된 필드와 Test Connection 결과를 기록 | 선택 취소/창 Cancel 뒤 대상 유지, Apply 후 재열기 비교 |
| `008` | DDL Data Source의 오른쪽 Sources 목록·Extend | 파일 없음/다수, 부모 없음/있음, 사라진 파일 | Add/Remove/Up/Down·부모 지정 뒤 가상 객체와 순서 결과 | 파일 선택 취소/창 Cancel, Apply 뒤 재열기 결과 |

## 판정 경계

이 문서는 공식 도움말과 커밋 `1b4a085f`의 원장만 읽었다. 원본 IntelliJ/DataGrip GUI 입력, Rocketbrain 설치본 입력, 서버 연결, 코드 실행은 하지 않았다. `DG-WF-DATASOURCES-001`에 있던 PostgreSQL 빠른 진입의 제한된 원본 관찰 기록은 그대로 인정하되, 위 **개별 분기 10개**에는 새 원본·설치본 수락 증거가 없다. 정식 원장의 같은 조건 수락 수치 **P0 0/322, 공급자 0/357, 키맵 0/400**은 그대로이며, 후보를 정식 관문으로 세려면 각 ID를 기존 부모 관문의 어느 문장에 귀속할지 먼저 중복 판정해야 한다.
