# 2026.3 후속 요구사항 후보 원장

공식 IntelliJ IDEA 도움말 **1275/1275개**와 DataGrip 주제 **557개**의 기존 본문 검토 기록을 연결했다. DataGrip의 498개 행은 전체 본문 범위를 개별 기록했고, 나머지 59개는 이전 집계의 본문 검토 주장만 있다. 이번 작업에서 원본·Rocketbrain 설치본 입력은 없었다.

| 항목 | 수 | 의미 |
| --- | ---: | --- |
| 기존 기능표 | 216 | 기존 상태 분류의 기준, 제품 전체 기능 수 아님 |
| 기존 업무 흐름 / 가져오기 | 184 / 26 | 기존 추적 원장 |
| IntelliJ 문서 신규 후보 / DataGrip 새 흐름 주제 | 109 / 75 | 공식 본문에서 추출한 후보와 문서 주제 |
| DataGrip 새 흐름의 고유 분류 ID | 39 | 주제 75개를 같은 ID로 합침 |
| 두 제품의 동일 능력 별칭 | 11 | 제품별 화면 관문은 따로 유지 |
| 중복 제거한 문서 후보 묶음 | 137 | 구현 완료 수나 총 기능 분모가 아님 |
| 기존 gap 이름과 정확히 겹치는 후보 묶음 | 9 | 새 기능으로 중복 가산하지 않음 |
| 기존 DataGrip 2026.3 gap 묶음 | 7 | 아래 네 하위 동작의 일부가 이미 연결된 묶음 |
| 2026.3 릴리즈 노트의 추가 하위 동작 | 4 | 아래에서 기존 행·gap과 연결 |
| 별도 DataGrip 화면 검토 후보 | 35 | 25개 UI 문서 + 8개 추가 주제 + 2개 팝업; P0 322관문에 미합산 |

## 기존 2026.3 묶음과 추가 하위 동작

기존 묶음은 [DG-GAP-2026-3-RESULT-UI-001](https://www.jetbrains.com/datagrip/whatsnew/), [DG-GAP-2026-3-COLUMNS-001](https://www.jetbrains.com/datagrip/whatsnew/), [DG-GAP-2026-3-TX-STATE-001](https://www.jetbrains.com/datagrip/whatsnew/), [DG-GAP-2026-3-TOOL-BAR-001](https://www.jetbrains.com/datagrip/whatsnew/), [DG-GAP-2026-3-WORKSPACE-DATA-SOURCE-001](https://www.jetbrains.com/datagrip/whatsnew/), [DG-GAP-2026-3-AIR-DB-TOOLS-001](https://www.jetbrains.com/datagrip/whatsnew/), [DG-GAP-2026-3-MARIADB-OBJECTS-001](https://www.jetbrains.com/datagrip/whatsnew/)의 일곱 개다. 아래 네 동작은 이 묶음을 지우거나 새 기능 완료 수로 더하지 않고, 누락된 입력 조건을 명시한다.

| ID | 기존 관계 | 같은 입력에서 확인할 것 |
| --- | --- | --- |
| [DG-2026-3-DUCKDB-CONNECTION-MODES](https://www.jetbrains.com/help/datagrip/2026.3/release-notes-datagrip.html) | DG-003, DG-093, DG-GAP-PER-VENDOR-CAPABILITY-001 | 파일·메모리·URL 전용 방식 각각을 생성·연결 검사하고 조건별 입력칸, 오류, 재열기 값을 대조한다. |
| [DG-2026-3-UNTRUSTED-CONNECTION-GATE](https://www.jetbrains.com/help/datagrip/2026.3/release-notes-datagrip.html) | DG-001, DG-003, IDEA-118 | 신뢰하지 않은 프로젝트에서 Connect와 Test Connection을 누르고 제한 모드·신뢰 승인, 재시도·재열기를 대조한다. |
| [DG-2026-3-AUTOMATIC-SAVEPOINT-DEFAULT](https://www.jetbrains.com/help/datagrip/2026.3/release-notes-datagrip.html) | DG-047, DG-048, DG-GAP-2026-3-TX-STATE-001 | PostgreSQL 계열과 다른 DBMS의 기본값, Advanced 선택, 문장 실패 후 복구와 다음 문장을 대조한다. |
| [DG-2026-3-POSTGRESQL-19-SYNTAX](https://www.jetbrains.com/help/datagrip/2026.3/release-notes-datagrip.html) | DG-031, DG-032, DG-GAP-PER-VENDOR-CAPABILITY-001 | ON CONFLICT DO SELECT RETURNING, WAIT FOR LSN, publication EXCEPT와 새 함수의 완성·구문 분석을 대조한다. |

이 네 항목은 [DataGrip 2026.3 릴리즈 노트](https://www.jetbrains.com/help/datagrip/2026.3/release-notes-datagrip.html)를 기존 7개 변경 묶음과 대조해 명시한 하위 동작이다. DuckDB 연결 방식·PostgreSQL 19 구문·자동 savepoint는 기존 공급자/트랜잭션 묶음 아래에서 검증한다. 신뢰 승인 후 Connect/Test Connection은 별도 DataGrip 진입 결과로 남긴다. 소스 구현과 원본·설치본 수락은 이 원장에서 판정하지 않았다.

## 판정 경계

후보 하나는 도움말 주제 하나와 같지 않다. 후보의 관련 기존 ID는 참조 관계이며 구현을 증명하지 않는다. 기존 216행, 후보 137묶음, 화면 35개를 더해 전체 기능 수 또는 진행률로 계산하지 않는다. 설치본에서 같은 입력의 진입·조건·팝업·취소·오류·결과·재열기를 확인해야 수락 상태를 바꿀 수 있다.

항목별 공식 URL·기존 ID·별칭·화면 후보·증거 상태는 [기계 판독 원장](requirements-successor-121.json)에 있다. `node scripts/build-requirements-successor-121.mjs --check`로 재생성 결과를 확인한다.
