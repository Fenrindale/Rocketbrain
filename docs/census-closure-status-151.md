# 전수조사 종료 조건과 현재 범위

2026-12-06 기준. 이 문서는 기존 기능표를 제품 전체 목록이나 동등성 검증 결과로 해석하지 않기 위한 조사 상태다. 원본 IntelliJ IDEA·DataGrip과 Rocketbrain 설치본을 같은 조건에서 조작해 확인한 항목은 아직 없다. Windows 잠금 해제 완료 통지 전에는 화면 입력을 하지 않았다.

| 조사 단위 | 현재 기록 | 완료 판단에 필요한 작업 |
| --- | --- | --- |
| [기준 기능표](feature-status.json) | IDEA 120행·DataGrip 96행. `implemented` 181행 모두 원본 제품 동등성 검증은 `false` | 각 행을 화면 진입·입력·팝업·취소·성공·지속 상태의 세부 계약과 연결하고 설치본에서 대조 |
| [공식 IntelliJ 주제](idea-official-topic-census-20261205.md) | 1,275개 제목을 수집. 12월 5일 색인 당시 미검토 992개는 후속 [본문 검토 추가분](idea-official-body-review-addendum-20261205.json)과 [누락 digest 보강](idea-official-body-digest-backfill-133.json)으로 모두 기록됨 | 본문 기록에서 독립 동작을 분류하고 기존 요구사항·신규 후보와 대조. 주제 수를 미구현 기능 수로 쓰지 않음 |
| [공식 DataGrip 주제](datagrip-official-topic-census-20261202.json) | 557개 본문 검토. 신규 독립 흐름 후보 75개 | 기존 흐름과 중복을 제거하고 화면·공급자별 계약을 확정 |
| [공식 후보 대조](official-candidate-reconciliation-132.md) | 세부 계약 제안 105건. 기존 216행에 수락·승격되지 않음 | 원본의 진입과 결과 분기를 관찰해 기존 행에 연결하거나 별도 요구사항으로 확정 |
| [가져오기 흐름](idea-import-flow-census-092.md) | 26개 분기 중 소스 확인 4·부분 구현 22·동일 조건 설치본 완료 0 | Enterprise `IMP-017`~`IMP-024`를 Clone부터 신뢰·Java 편집까지 재현하고 첫 실패 단계 기록 |
| [화면 관문](requirements-coverage-ledger-20261202.json) | 정식 P0 46개 화면·322개 관문 중 원본·Rocketbrain 쌍 수락 0 | 원본과 설치본에서 같은 화면·상태·입력을 반복하고 위치·팝업·결과 증거를 남김 |
| [추가 팝업 후보](datagrip-popup-screen-candidates-111.json) | DataGrip Search Everywhere·SQL Code Info 2개 화면·14개 관문은 아직 제안 상태 | 정식 화면 계약과 중복 여부를 대조하고 독립 입력·닫기·결과 흐름을 확정 |
| [키맵 범위](keymap-complete-scope-audit-20261202.md) | 400개는 공식 Windows 요약표에서 선정한 집합. 전체 설치본 기본 키맵 분모는 미확정 | Settings → Keymap의 전체 할당·포커스·마우스 입력을 조사하고 원본/설치본에서 재생 |
| [DataGrip 공급자](datagrip-provider-stages-139.md) | 51개 공급자의 설정·탐색·SQL·그리드는 별개 단계 | DBMS별 단계와 지원 범위를 실제 서버·설치본으로 확인. JDBC 연결만으로 공급자 완료 처리하지 않음 |

후속 [DataGrip 75페이지 대응표](datagrip-75-flow-map-158.md)는 공식 본문 75개를 고유 흐름 39개에 묶고, 별도 후보 3개를 합친 42개를 기존 96행에 대조했다. 기존 행에 세부 관문을 추가할 흐름 3개, 별도 세부 계약이 필요한 흐름 35개, 파일 유형·플러그인·객체 조건을 먼저 확인할 흐름 4개다. 이는 요구사항 분류만 진행한 결과이며 원본·설치본 같은 입력 수락은 여전히 0이다. 화면의 진입·배치·팝업·결과를 관찰한 뒤에만 세부 계약을 확정한다.

[IntelliJ 124개 흐름 대응표](idea-124-flow-map-151.md)는 기존 134개 후보 기록에서 가져오기 변형 9개와 독립 기능이 아닌 수락 관문 1개를 구분했다. 남은 124개 중 기존 120행의 세부 흐름으로 직접 연결한 것은 1개, 별도 세부 계약이 필요한 것은 77개, 프로젝트·플러그인·외부 도구 조건이 필요한 것은 46개다. 공식 문서 1,275건의 본문 기록과 후보가 인용한 URL·해시를 연결했지만 원본 화면·설치본 수락은 0이다. 조건부 분류도 구현 범위에서 제외한다는 뜻이 아니다.

우선 수락 순서는 사용자가 직접 보고한 `IDEA-015` Java Ctrl+클릭, `IMP-017`~`IMP-024` Enterprise 가져오기, `IDEA-001` 프로젝트/메인 화면, `DG-003` 공급자 단계, `DG-095`·`DG-096` DataGrip 화면·입력이다. [등록본과 새 후보의 Ctrl+클릭 정적 비교](java-ctrl-click-headless-audit-151.md)와 [등록본 사용자 설정 점검](java-ctrl-click-installed-settings-audit-154.md)은 실패 원인 확정이나 설치본 수락이 아니다.

현재 원장에 연결할 세부 계약은 [Enterprise Clone 9개 분기](idea-enterprise-clone-contracts-152.md), [DataGrip 팝업·탐색기 8개 분기](datagrip-popup-and-explorer-contract-delta-152.md), [IntelliJ 화면·탐색 7개 관문](idea-ui-official-contract-delta-152.md)에 제안으로 기록했다. 소스의 [Enterprise 실복제·JDT 검사](source-149-enterprise-headless-20261206.md)는 설치본 화면 관문을 수락하지 않는다.

75개 DataGrip 흐름 후보와 105개 세부 계약 제안은 서로 중복될 수 있으므로 더해 계산하지 않는다. IntelliJ의 공식 주제는 후속 추가분 989개·기존 UI Reference 283개·가져오기 검토 3개로 1,275개 모두 본문 기록이 있으나, 본문 수집과 독립 동작의 세부 분류·설치본 수락은 별개다.

`node scripts/check-reference-census.mjs`는 위 1,275개 주제 URL과 본문 기록의 집합 일치를 검사한다. 이 검사는 원본 앱을 실행하거나 기능의 실제 결과를 판정하지 않는다.

전수조사의 종료 조건은 공식 주제와 후보에서 독립 흐름을 분류하고 기존 요구사항에 연결한 뒤, 각 P0 화면과 사용자가 보고한 실패 흐름을 원본·Rocketbrain 설치본의 동일 입력으로 대조하는 것이다. 그 전까지 216행 상태, 400개 선정 키 연결 수, 소스 시험 통과 수를 전체 제품 완성률로 환산하지 않는다.
