# 공식 문서 신규 후보 대조 (132)

공식 문서 검토에서 나온 요구사항 후보를 기존 계약과 대조한 제안 원장이다. 상세한 출처, 입력, 결과, 원장 연결과 관찰 게이트는 [JSON 원장](official-candidate-reconciliation-132.json)에 있다.

- 출처 후보: 175개 (IDEA 109, DataGrip 66).
- 기존 계약과 같은 흐름: 69개. 후보 간 같은 동작: 1개. 세부 계약 제안: 105개.
- 기존 기준선 216행, 워크플로 184개, P0 화면 46개, 제공자 연결 51개, 키맵 400행의 집계는 바꾸지 않았다.
- 원본 설치본 관찰 0, Rocketbrain 설치본 관찰 0, 동일 입력 수용 0. 이 문서는 구현 완료나 화면 일치의 증거가 아니다.

## 우선 검토할 P0 흐름

| 후보 ID | 대조 결과 | 공식 문서의 진입 화면 | 기존 같은 흐름 계약 |
| --- | --- | --- | --- |
| IDEA-CAND-115-001 | specific-contract-delta-proposed | Open View > Appearance, or View > Quick Switch Scheme (Ctrl+backtick) > View Mode. | — |
| IDEA-CAND-115-005 | existing-contract-same-flow | Press Ctrl twice or add Run Anything through the main-toolbar customization menu. | IDEA-OFFICIAL-GAP-101, P0-SCREEN-035 |
| IDEA-CAND-115-009 | existing-contract-same-flow | Open Settings > Appearance & Behavior > System Settings > Updates and use Check for Updates; Toolbox-managed installations use Toolbox settings. | IDEA-OFFICIAL-GAP-059, P0-SCREEN-042 |
| IDEA-CAND-119-002 | specific-contract-delta-proposed | Open Help > Find Action and choose Choose Boot Java Runtime for the IDE. | — |
| IDEA-CAND-122-004 | specific-contract-delta-proposed | Install Issue Trackers; Tools > Tasks & Contexts > Save Context. | — |
| IDEA-CAND-131-004 | existing-contract-same-flow | Install Multi-Project Workspace plugin; Welcome/File > New Project > Workspace. | IDEA-OFFICIAL-GAP-016 |
| DG-REQ-CAND-106-CREATE-SCHEMA | specific-contract-delta-proposed | Database Explorer > data source/database/schema context > New > Schema | — |
| DG-REQ-CAND-109-CREATE-DATABASE | specific-contract-delta-proposed | Database Explorer > source or database context > New > Database. | — |
| DG-REQ-CAND-109-CREATE-VIEW | specific-contract-delta-proposed | Database Explorer > schema context > New > View. | — |
| DG-REQ-CAND-109-EXECUTE-ROUTINE-DIALOG | specific-contract-delta-proposed | Database Explorer > stored function > Run Function. | — |
| DG-REQ-CAND-109-PROJECT-TRUST | specific-contract-delta-proposed | Open an unfamiliar project or file > Trust dialog. | — |
| DG-REQ-CAND-112-TOOL-WINDOW-LAYOUT | specific-contract-delta-proposed | Window > Layouts or a tool-window header/icon menu. | — |
| DG-REQ-CAND-112-KEYMAP-EDITOR | existing-contract-same-flow | Settings > Keymap. | P0-SCREEN-020 |
| DG-REQ-CAND-113-SEARCH-EVERYWHERE | specific-contract-delta-proposed | Navigate > Search Everywhere or double Shift. | — |
| DG-REQ-CAND-113-CODE-INFO-POPUPS | specific-contract-delta-proposed | SQL editor symbol; Quick Definition and Quick Documentation popups. | — |

키 입력을 명시한 후보 12개 중 9개는 400행 키맵과 세부 입력 연결을 더 검토해야 한다. 키맵 행 수를 늘리거나 검증 상태를 변경하지 않았다.

## 중복 처리

- 같은 공식 문서 URL과 같은 진입·결과가 기존 워크플로 또는 P0 화면 계약에 있으면 새 요구사항으로 집계하지 않는다.
- `DG-CAND-118-011`과 `DG-REQ-CAND-108-MONGODB-SQL-PREVIEW`는 MongoDB SQL 변환 미리보기의 같은 후보 동작이다.
- IntelliJ IDEA와 DataGrip에 공통인 메뉴, 배경, 북마크, 작업 문맥 등의 기능은 행동군을 공유하되 두 제품의 설치 화면과 키 입력은 각각 확인한다.
- 기존 계약에서 진입 화면만 비슷하고 결과 분기가 빠진 후보는 `specific-contract-delta-proposed`로 보관한다. 예: DataGrip의 신뢰 취소·Safe Mode, 명명된 도구창 레이아웃 저장·복원, 드라이버 Basic Support 범위.

## 수용 조건

제안은 원본 설치본에서 같은 입력으로 진입·조건·팝업·취소·오류·성공·지속 상태를 기록하고 Rocketbrain 설치본과 대조한 뒤에만 별도 수용 절차로 승격한다. 후보와 기존 216행의 구현 점수는 합산하지 않는다.
