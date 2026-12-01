'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const load = (relativePath) => JSON.parse(fs.readFileSync(path.join(root, relativePath), 'utf8'));
const initial = load('research/feature-matrix/feature-matrix.json');
const current = load('docs/feature-status.json');

assert.equal(initial.features.length, current.rows.length, 'initial/current row counts differ');
assert.equal(current.rows.length, current.total, 'current declared total differs');

const currentById = new Map(current.rows.map((row) => [row.id, row]));
assert.equal(currentById.size, current.rows.length, 'duplicate current IDs');
assert.equal(new Set(initial.features.map((row) => row.id)).size, initial.features.length, 'duplicate initial IDs');

const rows = initial.features.map((reference) => {
  const historical = currentById.get(reference.id);
  assert.ok(historical, `missing current row: ${reference.id}`);
  assert.equal(reference.product, historical.product, `product differs: ${reference.id}`);
  assert.ok(reference.jbSource?.url, `missing reference source: ${reference.id}`);
  assert.ok(reference.jbBehavior, `missing reference behavior: ${reference.id}`);
  assert.ok(reference.acceptance, `missing historical acceptance: ${reference.id}`);
  return {
    id: reference.id,
    product: reference.product,
    category: reference.category,
    feature: reference.id === 'DG-075' ? 'table·view·materialized view·query result 데이터 차이 보기' : reference.feature,
    ...(reference.id === 'DG-075' ? { historicalInventoryFeature: reference.feature } : {}),
    priority: reference.priority,
    referenceSource: { title: reference.jbSource.title, url: reference.jbSource.url },
    confidence: reference.confidence,
    officialSourceRecheckThisRound: reference.confidence === '미확인'
      ? '2026-12-01-page-accessible-installed-feature-and-plugin-state-unverified'
      : 'not-rechecked-row-by-row',
    referenceBehavior: reference.jbBehavior,
    acceptance: reference.id === 'DG-075'
      ? '테이블·뷰·materialized view 출력 및 두 쿼리 결과의 차이를 비교하고 허용오차·열 삽입 감지·페이지 제한에 따른 차이 표시를 확인한다. 생성 sync SQL은 Rocketbrain 별도 기능으로 판정한다.'
      : reference.acceptance,
    ...(reference.id === 'DG-075' ? { historicalAcceptance: reference.acceptance } : {}),
    acceptanceOrigin: reference.id === 'DG-075' ? '2026-12-01-official-reference-scope-correction' : 'historical-feature-matrix-draft',
    workflowAcceptanceReview: 'pending',
    referenceDirectInteractionObservation: 'not-assessed',
    rocketbrainDirectInteractionObservation: 'not-assessed',
    parityAssessmentThisRound: 'not-assessed',
    currentHistoricalStatus: historical.status,
    currentHistoricalScope: historical.scope,
    currentHistoricalVerification: {
      state: historical.verification?.state ?? null,
      originalProductParityVerified: historical.verification?.originalProductParityVerified === true,
    },
    ...(reference.id === 'DG-075' ? {
      referenceScopeCorrection: '현행 DataGrip 공식 설명은 테이블·뷰·materialized view 출력과 쿼리 결과 두 개의 차이 보기를 각각 설명한다. 기존 제목의 sync와 생성 sync SQL은 두 출처에서 확인되지 않으며 Rocketbrain 추가 기능과 구분한다.',
      correctedReferenceSources: [
        'https://www.jetbrains.com/help/datagrip/compare-data.html',
        'https://www.jetbrains.com/help/datagrip/viewing-query-results.html',
      ],
    } : {}),
  };
});

assert.equal(rows.length, current.total, 'output row count differs');
const count = (values) => values.reduce((out, value) => {
  out[value] = (out[value] ?? 0) + 1;
  return out;
}, {});
const parityVerified = rows.filter((row) => row.currentHistoricalVerification.originalProductParityVerified).length;
const supplementalRequirements = [
  {
    id: 'BOTH-WF-FIND-REPLACE-001',
    product: 'IntelliJ IDEA and DataGrip',
    kind: 'missing-everyday-workflow',
    priority: 'P0',
    feature: '편집기와 프로젝트 전체의 일반 텍스트 찾기·바꾸기',
    relatedHistoricalRows: ['IDEA-003', 'DG-038', 'DG-061'],
    referenceSources: {
      idea: 'https://www.jetbrains.com/help/idea/finding-and-replacing-text-in-project.html',
      datagrip: 'https://www.jetbrains.com/help/datagrip/finding-and-replacing-text-in-project.html',
    },
    requirement: 'Edit 메뉴와 Ctrl+F/Ctrl+R/Ctrl+Shift+F/Ctrl+Shift+R에서 파일·프로젝트 찾기와 바꾸기를 열고 범위·정규식·대소문자·미리보기·Find 도구창·적용/취소/Undo·포커스를 검증한다. DataGrip의 그리드 Ctrl+F는 편집기 찾기와 분리한다.',
    directReferenceInteractionObservation: 'not-assessed',
    rocketbrainParityAssessmentThisRound: 'not-assessed',
  },
  {
    id: 'BOTH-WF-BOOKMARKS-001',
    product: 'IntelliJ IDEA and DataGrip',
    kind: 'missing-everyday-workflow',
    priority: 'P1',
    feature: '줄·파일·탭 북마크와 Bookmarks 도구창',
    relatedHistoricalRows: ['IDEA-001', 'IDEA-002', 'DG-094', 'DG-095'],
    referenceSources: {
      idea: 'https://www.jetbrains.com/help/idea/bookmarks.html',
      datagrip: 'https://www.jetbrains.com/help/datagrip/bookmarks.html',
    },
    requirement: '편집기 gutter·파일 트리·탭의 F11/Ctrl+F11, Edit와 View > Tool Windows > Bookmarks, Shift+F11 팝업에서 생성·이동·삭제·목록·mnemonic 충돌·프로젝트/브랜치 전환 뒤 상태를 검증한다.',
    directReferenceInteractionObservation: 'not-assessed',
    rocketbrainParityAssessmentThisRound: 'not-assessed',
  },
  {
    id: 'BOTH-WF-FIRST-RUN-001',
    product: 'IntelliJ IDEA and DataGrip',
    kind: 'missing-user-workflow',
    priority: 'P0',
    feature: '새 사용자 첫 실행의 설정 가져오기와 건너뛰기',
    relatedHistoricalRows: ['IDEA-001', 'IDEA-112', 'DG-094', 'DG-095'],
    referenceSource: 'https://www.jetbrains.com/help/idea/how-to-move-to-intellij-idea-from-vs-code.html',
    requirement: '독립 새 프로필의 Import Settings에서 JetBrains IDEs·Visual Studio Code·Skip Import·Other Options 진입을 보여 주고 선택·취소·완료 후 첫 Home/Database 화면으로 연결한다.',
    directReferenceVisualEvidence: ['ev_72314f6a40d80f611c14b31652e3626e5930337deb3e41013b7bb2f337ca9de2', 'ev_f8fcd18ab6058d873c51ea06c658c675cc99e6986f1a87b39e4b46d052be735b', 'ev_e3e3915e63236b73055ff3029ea22ca476814d231bae284996e514098fa4fcd1', 'ev_802618f85c377b87a3abf2072daf4fdd02024d24aabe3514b86e90d15ccaeeb0'],
    directReferenceInteractionObservation: 'not-assessed',
    rocketbrainParityAssessmentThisRound: 'not-assessed',
  },
  {
    id: 'IDEA-WF-IMPORT-001',
    product: 'IntelliJ IDEA',
    kind: 'missing-user-workflow',
    priority: 'P0',
    feature: '프로젝트 열기·가져오기·생성·복제의 전체 사용자 흐름',
    relatedHistoricalRows: ['IDEA-001', 'IDEA-002', 'IDEA-042', 'IDEA-051', 'IDEA-069', 'IDEA-070', 'IDEA-071', 'IDEA-118'],
    referenceSource: 'https://www.jetbrains.com/help/idea/import-project-or-module-wizard.html',
    requirement: 'Home/File에서 시작해 프로젝트 선택, 모델 후보, 창 선택, 신뢰, JDK, 첫 빌드 동기화와 완료 화면까지 단계별로 판정한다.',
    detailedChecklist: 'docs/idea-project-import-audit-20261201.md',
    directReferenceInteractionObservation: 'not-assessed',
    rocketbrainParityAssessmentThisRound: 'not-assessed',
  },
  {
    id: 'DG-FN-ORACLE-DEBUG-001',
    product: 'DataGrip',
    kind: 'missing-feature-topic',
    priority: 'P1',
    feature: 'Oracle PL/SQL 디버깅 사용자 흐름',
    relatedHistoricalRows: [],
    referenceSource: 'https://www.jetbrains.com/help/datagrip/debugging-code.html',
    requirement: 'Oracle 루틴·트리거를 디버그 옵션으로 컴파일하고, 중단점·Step·식 평가·Watch·Debug 도구창과 권한·오류 상태를 판정한다. 다른 DBMS에 같은 지원을 가정하지 않는다.',
    detailedChecklist: 'docs/reference-datagrip-audit-20261201.md',
    directReferenceInteractionObservation: 'not-assessed',
    rocketbrainParityAssessmentThisRound: 'not-assessed',
  },
  {
    id: 'DG-WF-PROJECT-001',
    product: 'DataGrip',
    kind: 'under-specified-user-workflow',
    priority: 'P0',
    feature: '프로젝트 생성·열기·최근 프로젝트·디렉터리 연결과 Files 흐름',
    relatedHistoricalRows: ['DG-094', 'DG-095'],
    referenceSource: 'https://www.jetbrains.com/help/datagrip/create-open-and-move-projects.html',
    requirement: '프로젝트 위젯과 File 메뉴에서 새 프로젝트·열기·최근 항목을 시작하고 Attach/New Window/This Window 분기, Files의 연결된 디렉터리·Scratch·Consoles와 재열기 상태를 판정한다.',
    detailedChecklist: 'docs/reference-datagrip-audit-20261201.md',
    directReferenceInteractionObservation: 'not-assessed',
    rocketbrainParityAssessmentThisRound: 'not-assessed',
  },
];

const payload = {
  schemaVersion: 1,
  asOf: current.asOf,
  purpose: 'Pre-implementation reference and requirement register; not a product parity score.',
  method: 'Joined all initial reference rows to current historical feature rows by ID. Direct reference and Rocketbrain interaction observation have not been assessed row by row in this new round.',
  sources: {
    reference: 'research/feature-matrix/feature-matrix.json',
    historicalStatus: 'docs/feature-status.json',
    gapAudit: 'docs/reference-matrix-gap-audit-20261201.md',
  },
  summary: {
    total: rows.length,
    products: count(rows.map((row) => row.product)),
    referenceConfidence: count(rows.map((row) => row.confidence)),
    historicallyUnconfirmedOfficialPagesReopened: rows.filter((row) => row.officialSourceRecheckThisRound.startsWith('2026-12-01')).length,
    historicalImplementationStatus: count(rows.map((row) => row.currentHistoricalStatus)),
    historicalOriginalProductParityVerified: parityVerified,
    referenceDirectInteractionNotAssessedThisRound: rows.filter((row) => row.referenceDirectInteractionObservation === 'not-assessed').length,
    rocketbrainDirectInteractionNotAssessedThisRound: rows.filter((row) => row.rocketbrainDirectInteractionObservation === 'not-assessed').length,
    workflowAcceptancePendingReview: rows.filter((row) => row.workflowAcceptanceReview === 'pending').length,
    supplementalRequirementsOutsideHistoricalRows: supplementalRequirements.length,
    note: 'Historical implementation counts and zero verified full-product parity are inherited records. This register does not claim any new installed-app interaction verification.',
  },
  rows,
  supplementalRequirements,
};

const destination = path.join(root, 'docs/reference-requirements-20261201.json');
fs.writeFileSync(destination, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
console.log(`Wrote ${rows.length} requirements to ${path.relative(root, destination)}`);
