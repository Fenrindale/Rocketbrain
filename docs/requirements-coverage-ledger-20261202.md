# 요구사항 전수 원장

2026-12-02 기준 [기계 판독 원장](requirements-coverage-ledger-20261202.json)은 서로 다른 세 단위를 분리한다. 기존 기능표 **216행**은 기능 단위다. 보충 요구사항 6개와 IntelliJ 공식 문서에서 새로 식별한 124개, DataGrip에서 새로 식별한 42개는 **독립 워크플로 그룹 172개**다. P0 화면 계약 **25개**는 기존 기능과 워크플로의 진입·화면·결과를 검수하는 덮개이며 기능 수에 더하지 않는다. IntelliJ 후보 134개 중 10개는 기존 가져오기/첫 실행 흐름의 변형 또는 검수 관문이므로 원래 ID를 `mergedAliases`에 보존했다. 따라서 216, 172, 25를 합친 413은 데이터 항목 수일 뿐 제품 기능 완료율의 분모가 아니다.

각 항목에는 원본 자료 파일과 공식 문서 URL을 보존했다. 신규 IntelliJ 후보는 공식 문서 본문 해시와 7관문 수락 문장을, DataGrip 후보는 공식 URL과 7관문 수락 문장을 싣는다. 화면 계약은 각 원본 문서의 일곱 문장을 그대로 연결하고 기존 기능 ID에 매핑했다. **기존 216행과 보충 6개는 일곱 관문별 상세 수락 문장이 아직 없으므로** `pending-detailed-contract`로 표시했다. 이 원장은 ID 전수 조사이며 전체 동작 계약의 완성을 뜻하지 않는다.

설치본 관찰은 [관찰 오버레이](requirements-observations-20261202.json)의 `observations` 배열에 canonical ID·채널·관문별로 기록한다. 채널은 `referenceInstalled`, `rocketbrainInstalled`, `pairedSameConditions`이며 상태가 `observed`·`failed`·`blocked`·`not-applicable`이면 `evidence.version`, `fixtureId`, `recordPath`가 필수다. 생성기는 이를 `currentVerification`과 `currentEvidence`에 병합한다. 동일 조건 완주 `observed`에는 양쪽 `observed`와 같은 `fixtureId`가 필요하고, 비교 실패 `failed`에도 양쪽 시도와 같은 `fixtureId`가 필요하다. **현재 재검수로 관찰된 관문은 양쪽 모두 0개**라서 모두 `not-observed`다. 과거 IntelliJ 일부 화면에서 기록한 관문 11개는 `historicalEvidence`에만 남기며, 현재 설치본의 동일 조건 완주로 계산하지 않는다.

DB 공급자 51종은 연결·탐색기·질의·그리드의 **204개 적용성 칸**으로 분리했다. 공식 2026.3 공급자 목록에 실린 연결 51칸과 MySQL/MariaDB의 나머지 6칸은 `documented-applicable`이다. 다른 147칸은 지원 등급만으로 각 화면 계약을 확정할 수 없어 `undetermined`다. 적용성은 Rocketbrain 구현 상태나 설치본 검증을 뜻하지 않는다. 공급자별 직접 관찰은 같은 관찰 오버레이의 `providerObservations`에 공급자명·단계·채널·증거로 저장한다. 현재 모든 공급자의 설치본 비교 상태는 `not-observed`다.

`node scripts/check-requirements-coverage-census.mjs`는 원장을 원본 자료에서 다시 생성해 일치 여부, ID 중복, 134개 IntelliJ 후보의 독립/병합 귀속, 25×7 화면 계약, 51×4 공급자 칸, 직접 관찰 상태를 검사한다. 원본 자료가 바뀌면 `node scripts/build-requirements-coverage-ledger.mjs`로 원장을 다시 만든다. 다음 검수는 잠금이 해제된 원본 IntelliJ/DataGrip과 Rocketbrain 설치본에서 같은 프로젝트·DB·상태로 P0 화면 계약을 실제 입력하고 결과를 기록하는 것이다.
