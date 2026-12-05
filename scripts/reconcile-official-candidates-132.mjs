import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Source-review candidates are proposals. This script never edits the 216-row
// baseline, its acceptance ledger, or any implementation/verification score.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const normalizeUrl = value => String(value ?? '').replace(/\.md(?=($|[?#]))/, '').split(/[?#]/)[0];
const unique = items => [...new Set(items.filter(Boolean))];
const officialUrls = value => {
  const found = [];
  const visit = node => {
    if (Array.isArray(node)) node.forEach(visit);
    else if (node && typeof node === 'object') Object.values(node).forEach(visit);
    else if (typeof node === 'string' && node.startsWith('https://www.jetbrains.com/help/')) found.push(normalizeUrl(node));
  };
  visit(value);
  return unique(found);
};

const manifest = read('docs/requirements-coverage-ledger-20261202.json');
const section = name => manifest.sections[name].shards.flatMap(shard => read(shard.path).items);
const baseline = section('baselineFeatures');
const workflows = section('workflowGroups');
const screens = section('p0ScreenContracts');
const providerContracts = section('providerConnectionContracts');
const keymap = read('docs/keymap-current-audit-20261202.json').rows;
const supplementalScreens = [
  ...read('docs/idea-ui-reference-screen-candidates-103.json').candidates,
  ...read('docs/datagrip-ui-reference-screen-candidates-104.json').candidates
];
const canonical = [...baseline, ...workflows, ...screens, ...providerContracts];
const canonicalIds = new Set(canonical.map(row => row.id));
const lookupByUrl = new Map();
for (const row of [...workflows, ...screens, ...supplementalScreens]) {
  for (const url of officialUrls(row)) lookupByUrl.set(url, [...(lookupByUrl.get(url) ?? []), row.id]);
}

// Exact URL equality is supplemented only where the existing contract text
// explicitly names the same entry and outcome. A broad adjacent row is not a
// same-flow match. These assertions are checked against the canonical ledger.
const sameFlowAliases = {
  'DG-CAND-111-002': ['DG-WF-DATA-SOURCE-TEMPLATES-001'],
  'DG-CAND-118-007': ['DG-FN-ORACLE-DEBUG-001'],
  'DG-CAND-120-001': ['DG-WF-CLOUD-DISCOVERY-001'],
  'IDEA-CAND-116-011': ['IDEA-OFFICIAL-GAP-061'],
  'IDEA-CAND-129-002': ['IDEA-OFFICIAL-GAP-071'],
  'IDEA-CAND-131-002': ['IDEA-OFFICIAL-GAP-062'],
  'DG-REQ-CAND-112-KEYMAP-EDITOR': ['P0-SCREEN-020'],
  'DG-REQ-CAND-110-FOLDER-COMPARE-SYNC': ['DG-NEW-FOLDER-DIFF-SYNC'],
  'DG-REQ-CAND-116-GITHUB-ACTIONS-AUTHORING': ['IDEA-OFFICIAL-GAP-014'],
  'DG-REQ-CAND-117-GITLAB-CI-AUTHORING': ['IDEA-OFFICIAL-GAP-014'],
  'DG-REQ-CAND-117-FEATURE-TRAINER': ['IDEA-OFFICIAL-GAP-125'],
  'DG-REQ-CAND-117-MARKDOWN-EDITOR': ['IDEA-OFFICIAL-GAP-091'],
  'DG-REQ-CAND-114-PRESENTATION-ASSISTANT': ['IDEA-OFFICIAL-GAP-081'],
  'DG-REQ-CAND-114-TEXTMATE-BUNDLES': ['IDEA-OFFICIAL-GAP-063'],
  'DG-REQ-CAND-117-GRAMMAR-STYLE': ['IDEA-OFFICIAL-GAP-037'],
  'DG-REQ-CAND-117-TERRAFORM-HCL': ['IDEA-OFFICIAL-GAP-040'],
  'DG-REQ-CAND-111-IDE-PROXY': ['IDEA-OFFICIAL-GAP-131'],
  'DG-REQ-CAND-109-IDE-SERVER-CERTIFICATES': ['IDEA-OFFICIAL-GAP-121'],
  'DG-REQ-CAND-110-ISSUE-NAVIGATION': ['IDEA-OFFICIAL-GAP-084']
};
// Cross-product contracts above are shared behavior only. They do not confer
// DataGrip UI acceptance; a product-specific screen remains to be observed.
const productSpecificDelta = new Set([
  'DG-REQ-CAND-116-GITHUB-ACTIONS-AUTHORING',
  'DG-REQ-CAND-117-GITLAB-CI-AUTHORING',
  'DG-REQ-CAND-117-FEATURE-TRAINER',
  'DG-REQ-CAND-117-MARKDOWN-EDITOR',
  'DG-REQ-CAND-114-PRESENTATION-ASSISTANT',
  'DG-REQ-CAND-114-TEXTMATE-BUNDLES',
  'DG-REQ-CAND-117-GRAMMAR-STYLE',
  'DG-REQ-CAND-117-TERRAFORM-HCL',
  'DG-REQ-CAND-111-IDE-PROXY',
  'DG-REQ-CAND-109-IDE-SERVER-CERTIFICATES',
  'DG-REQ-CAND-110-ISSUE-NAVIGATION'
]);
// The same official article may appear in a nearby contract while its named
// branch is still absent. It therefore stays a proposal.
const exactUrlIsAdjacentOnly = new Set([
  'DG-REQ-CAND-113-BASIC-DRIVER-TIER',
  'DG-REQ-CAND-116-PERFORMANCE-PROFILING'
]);
const candidateDuplicateOf = {
  'DG-CAND-118-011': 'DG-REQ-CAND-108-MONGODB-SQL-PREVIEW'
};
const sharedFamilies = {
  'IDEA-CAND-110-003': 'file-nesting', 'DG-REQ-CAND-109-FILE-NESTING': 'file-nesting',
  'IDEA-CAND-115-004': 'background-image', 'DG-REQ-CAND-117-BACKGROUND-IMAGE': 'background-image',
  'IDEA-CAND-122-004': 'task-contexts', 'DG-REQ-CAND-117-TASK-CONTEXTS': 'task-contexts',
  'IDEA-CAND-130-007': 'ideavim', 'DG-REQ-CAND-114-IDEAVIM-OPTIONAL': 'ideavim',
  'IDEA-CAND-118-006': 'kubernetes-debug', 'DG-REQ-CAND-117-KUBERNETES-DEBUG': 'kubernetes-debug',
  'IDEA-CAND-122-002': 'remote-file-explorer', 'DG-REQ-CAND-115-BIG-DATA-REMOTE-FILES': 'remote-file-explorer',
  'IDEA-CAND-113-003': 'github-actions', 'DG-REQ-CAND-116-GITHUB-ACTIONS-AUTHORING': 'github-actions',
  'IDEA-CAND-113-004': 'gitlab-ci', 'DG-REQ-CAND-117-GITLAB-CI-AUTHORING': 'gitlab-ci',
  'IDEA-CAND-115-003': 'presentation-assistant', 'DG-REQ-CAND-114-PRESENTATION-ASSISTANT': 'presentation-assistant',
  'IDEA-CAND-115-006': 'feature-trainer', 'DG-REQ-CAND-117-FEATURE-TRAINER': 'feature-trainer',
  'DG-CAND-118-011': 'mongodb-sql-preview', 'DG-REQ-CAND-108-MONGODB-SQL-PREVIEW': 'mongodb-sql-preview'
};
const p0Candidates = new Set([
  'IDEA-CAND-115-001', 'IDEA-CAND-115-005', 'IDEA-CAND-115-009', 'IDEA-CAND-119-002',
  'IDEA-CAND-122-004', 'IDEA-CAND-131-004',
  'DG-REQ-CAND-106-CREATE-SCHEMA', 'DG-REQ-CAND-109-CREATE-DATABASE',
  'DG-REQ-CAND-109-CREATE-VIEW', 'DG-REQ-CAND-109-EXECUTE-ROUTINE-DIALOG',
  'DG-REQ-CAND-109-PROJECT-TRUST', 'DG-REQ-CAND-112-TOOL-WINDOW-LAYOUT',
  'DG-REQ-CAND-112-KEYMAP-EDITOR', 'DG-REQ-CAND-113-SEARCH-EVERYWHERE',
  'DG-REQ-CAND-113-CODE-INFO-POPUPS'
]);
const optionalPattern = /(optional|plugin|vagrant|go language|ruby|rails|php |rust |jupyter|flow language|web test|wiremock|jpa buddy|mcp|agent provider|cloud full line|podman|big data|kubernetes|helm|terraform|remote storage|rsync|v8 |grunt|ideavim|gradle java library|bsp |bsp$)/i;
const keymapLinks = {
  'IDEA-CAND-115-005': ['I011'],
  'IDEA-CAND-123-005': ['I139'],
  'DG-REQ-CAND-113-SEARCH-EVERYWHERE': ['D001'],
  'DG-REQ-CAND-113-CODE-INFO-POPUPS': ['D135']
};
const screenAdjacency = {
  'IDEA-CAND-110-003': ['P0-SCREEN-001'],
  'IDEA-CAND-112-003': ['P0-SCREEN-013'],
  'IDEA-CAND-115-001': ['P0-SCREEN-001'],
  'IDEA-CAND-116-008': ['P0-SCREEN-002', 'P0-SCREEN-021'],
  'IDEA-CAND-119-002': ['P0-SCREEN-023', 'P0-SCREEN-031'],
  'IDEA-CAND-122-004': ['P0-SCREEN-001'],
  'DG-REQ-CAND-106-INSERT-AS-TABLE': ['P0-SCREEN-009', 'P0-SCREEN-010'],
  'DG-REQ-CAND-106-CREATE-SCHEMA': ['P0-SCREEN-014', 'P0-SCREEN-019'],
  'DG-REQ-CAND-109-CREATE-DATABASE': ['P0-SCREEN-014', 'P0-SCREEN-019'],
  'DG-REQ-CAND-109-CREATE-VIEW': ['P0-SCREEN-014', 'P0-SCREEN-019'],
  'DG-REQ-CAND-109-EXECUTE-ROUTINE-DIALOG': ['P0-SCREEN-014', 'P0-SCREEN-004'],
  'DG-REQ-CAND-109-PROJECT-TRUST': ['P0-SCREEN-033'],
  'DG-REQ-CAND-112-TOOL-WINDOW-LAYOUT': ['P0-SCREEN-020'],
  'DG-REQ-CAND-113-SEARCH-EVERYWHERE': ['P0-SCREEN-020'],
  'DG-REQ-CAND-113-CODE-INFO-POPUPS': ['P0-SCREEN-009'],
  'DG-REQ-CAND-108-MONGODB-SQL-PREVIEW': ['P0-SCREEN-009']
};
const providerLinks = {
  'DG-REQ-CAND-108-MONGODB-SQL-PREVIEW': ['DG-PROV-CONNECT-001', 'DG-PROV-CONNECT-021'],
  'DG-CAND-118-011': ['DG-PROV-CONNECT-001', 'DG-PROV-CONNECT-021'],
  'DG-REQ-CAND-113-BASIC-DRIVER-TIER': providerContracts.filter(row => row.supportTier === 'basic').map(row => row.id)
};
const keymapIds = new Set(keymap.map(row => row.id));

const source = [];
for (let batch = 105; batch <= 108; batch++) {
  const file = `docs/idea-official-body-review-addendum-${batch}.json`;
  const document = read(file);
  if ((document.newRequirementCandidates ?? []).length || document.entries?.some(entry => entry.newRequirementCandidate)) throw Error(`Earlier IDEA batch gained candidates: ${file}`);
}
for (let batch = 109; batch <= 131; batch++) {
  const file = `docs/idea-official-body-review-addendum-${batch}.json`;
  const document = read(file);
  const entryIds = document.entries.filter(entry => entry.newRequirementCandidate).map(entry => entry.newRequirementCandidate.id).sort();
  const listedIds = (document.newRequirementCandidates ?? []).map(candidate => candidate.id).sort();
  if (JSON.stringify(entryIds) !== JSON.stringify(listedIds)) throw Error(`IDEA candidate list differs from entries: ${file}`);
  for (const candidate of document.newRequirementCandidates ?? []) {
    const entry = document.entries.find(item => item.newRequirementCandidate?.id === candidate.id);
    if (!entry || normalizeUrl(entry.officialUrl) !== normalizeUrl(candidate.sourceTopic)) throw Error(`IDEA source mismatch: ${candidate.id}`);
    source.push({
      id: candidate.id, product: 'IntelliJ IDEA', title: candidate.title,
      sourceReview: file, sourceUrls: [normalizeUrl(candidate.sourceTopic)],
      adjacentCanonicalIds: candidate.relatedRequirementIds ?? [],
      documentedEntry: entry.documented?.entry ?? '',
      documentedInteraction: entry.documented?.interaction ?? '',
      documentedResult: entry.documented?.result ?? '',
      sourceWorkGroup: entry.workGroup ?? null,
      sourceHash: entry.markdownBodySha256
    });
  }
}
for (let batch = 106; batch <= 119; batch++) {
  const file = `docs/datagrip-requirement-link-proposals-${batch}.json`;
  const document = read(file);
  const rowIds = unique(document.rows.flatMap(row => row.newCandidateIds ?? [])).sort();
  const listedIds = (document.newCandidates ?? []).map(candidate => candidate.id).sort();
  if (JSON.stringify(rowIds) !== JSON.stringify(listedIds)) throw Error(`DataGrip candidate list differs from rows: ${file}`);
  for (const candidate of document.newCandidates ?? []) {
    const linkedRows = document.rows.filter(row => row.newCandidateIds?.includes(candidate.id));
    if (!linkedRows.length) throw Error(`DataGrip source missing: ${candidate.id}`);
    source.push({
      id: candidate.id, product: 'DataGrip', title: linkedRows[0].title.replace(' | DataGrip Documentation', ''),
      sourceReview: file, sourceUrls: unique([candidate.evidenceUrl, ...linkedRows.map(row => row.url)]).map(normalizeUrl),
      adjacentCanonicalIds: unique(linkedRows.flatMap(row => row.proposedRequirementIds ?? [])).filter(id => canonicalIds.has(id)),
      documentedEntry: candidate.entry ?? linkedRows[0].documentedEntry ?? '',
      documentedInteraction: candidate.input ?? linkedRows[0].documentedInput ?? '',
      documentedResult: candidate.result ?? linkedRows[0].documentedResult ?? '',
      sourceBoundary: candidate.boundary ?? '',
      sourceHash: linkedRows[0].recordedOfficialHtmlSha256
    });
  }
}
if (source.length !== 175 || new Set(source.map(item => item.id)).size !== source.length) throw Error('Candidate census changed; review before regeneration');
for (const [id, aliases] of Object.entries(sameFlowAliases)) for (const alias of aliases) {
  if (!source.some(item => item.id === id) || !canonicalIds.has(alias)) throw Error(`Invalid alias ${id} -> ${alias}`);
}
for (const [id, target] of Object.entries(candidateDuplicateOf)) {
  if (!source.some(item => item.id === id) || !source.some(item => item.id === target)) throw Error(`Invalid duplicate ${id} -> ${target}`);
}
for (const [id, keys] of Object.entries(keymapLinks)) for (const key of keys) {
  if (!source.some(item => item.id === id) || !keymapIds.has(key)) throw Error(`Invalid keymap link ${id} -> ${key}`);
}
for (const [id, refs] of Object.entries({...screenAdjacency, ...providerLinks})) for (const ref of refs) {
  if (!source.some(item => item.id === id) || !canonicalIds.has(ref)) throw Error(`Invalid adjacent link ${id} -> ${ref}`);
}

const records = source.map(item => {
  const exactLinks = unique(item.sourceUrls.flatMap(url => lookupByUrl.get(url) ?? []));
  const sameFlowCanonicalIds = unique([...exactLinks.filter(id => canonicalIds.has(id)), ...(sameFlowAliases[item.id] ?? [])]);
  const supplementalScreenIds = exactLinks.filter(id => !canonicalIds.has(id));
  const sourceNamedCanonicalIds = canonical.filter(row => new RegExp(`(^|[^A-Z0-9-])${row.id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^A-Z0-9-])`).test(item.sourceBoundary ?? '')).map(row => row.id);
  const adjacentCanonicalIds = unique([...item.adjacentCanonicalIds, ...sourceNamedCanonicalIds, ...(exactUrlIsAdjacentOnly.has(item.id) ? sameFlowCanonicalIds : [])]);
  const sameFlow = sameFlowCanonicalIds.filter(id => !exactUrlIsAdjacentOnly.has(item.id));
  const productDelta = productSpecificDelta.has(item.id);
  let decision = candidateDuplicateOf[item.id] ? 'same-behavior-candidate' : sameFlow.length && !productDelta ? 'existing-contract-same-flow' : 'specific-contract-delta-proposed';
  const optionalOrProviderScoped = optionalPattern.test(`${item.id} ${item.title} ${item.documentedEntry}`);
  const priority = p0Candidates.has(item.id) ? 'P0' : optionalOrProviderScoped ? 'P2' : 'P1';
  const explicitKeyboardInput = /(?:Ctrl|Alt|Shift)(?:\+|\s+twice\b)|\bF\d{1,2}\b/i.test(`${item.documentedEntry} ${item.documentedInteraction}`);
  return {
    id: item.id, product: item.product, title: item.title, priority, decision,
    optionalOrProviderScoped,
    sameBehaviorGroup: sharedFamilies[item.id] ?? null,
    duplicateOfCandidateId: candidateDuplicateOf[item.id] ?? null,
    sameFlowCanonicalIds: sameFlow,
    adjacentCanonicalIds: adjacentCanonicalIds.filter(id => canonicalIds.has(id) && !sameFlow.includes(id)),
    relatedP0ScreenIds: unique([...sameFlow, ...adjacentCanonicalIds, ...(screenAdjacency[item.id] ?? [])].filter(id => id.startsWith('P0-SCREEN-'))),
    supplementalScreenIds,
    relatedProviderContractIds: providerLinks[item.id] ?? [],
    providerCapabilityAccepted: false,
    keymapRowIds: keymapLinks[item.id] ?? [],
    explicitKeyboardInput,
    keymapLinkReviewRequired: explicitKeyboardInput && !(keymapLinks[item.id] ?? []).length,
    sourceReview: item.sourceReview, sourceUrls: item.sourceUrls,
    sourceHash: item.sourceHash,
    documentedEntry: item.documentedEntry,
    documentedInteraction: item.documentedInteraction,
    documentedResult: item.documentedResult,
    sourceBoundary: item.sourceBoundary ?? null,
    sourceWorkGroup: item.sourceWorkGroup ?? null,
    gapRationale: decision === 'specific-contract-delta-proposed' ? item.sourceBoundary ?? 'No same-flow workflow or P0 screen contract is linked to this documented entry and outcome; paired installed comparison is still required.' : null,
    observationGates: { originalInstalledUi: false, rocketbrainInstalledUi: false, sameInputParity: false, implementationAccepted: false }
  };
});
for (const row of records) {
  if (!row.sourceUrls.length || row.sourceUrls.some(url => !url.startsWith('https://www.jetbrains.com/help/'))) throw Error(`Missing official URL: ${row.id}`);
  if (!row.documentedEntry || !row.documentedResult) throw Error(`Missing flow: ${row.id}`);
  if (row.relatedP0ScreenIds.some(id => !canonicalIds.has(id)) || row.relatedProviderContractIds.some(id => !canonicalIds.has(id))) throw Error(`Missing canonical link: ${row.id}`);
}
const decisions = Object.fromEntries([...new Set(records.map(row => row.decision))].sort().map(decision => [decision, records.filter(row => row.decision === decision).length]));
const counts = {
  sourceCandidateIds: records.length,
  ideaSourceCandidateIds: records.filter(row => row.product === 'IntelliJ IDEA').length,
  datagripSourceCandidateIds: records.filter(row => row.product === 'DataGrip').length,
  decisions,
  proposedSpecificDeltas: records.filter(row => row.decision === 'specific-contract-delta-proposed').length,
  existingCanonicalBaselineRows: baseline.length,
  existingCanonicalWorkflowGroups: workflows.length,
  existingCanonicalP0Screens: screens.length,
  existingCanonicalProviderContracts: providerContracts.length,
  existingKeymapRows: keymap.length,
  sourceCandidatesWithExplicitKeyboardInput: records.filter(row => row.explicitKeyboardInput).length,
  explicitKeyboardInputsNeedingKeymapLinkReview: records.filter(row => row.keymapLinkReviewRequired).length,
  baselineRowsPromotedByThisAddendum: 0,
  keymapRowsPromotedByThisAddendum: 0,
  installedOriginalObserved: 0,
  installedRocketbrainObserved: 0,
  sameInputParityAccepted: 0
};
if (counts.existingCanonicalBaselineRows !== 216 || counts.existingKeymapRows !== 400) throw Error('Canonical census changed; review before regeneration');
const output = {
  schemaVersion: 1, asOf: '2026-12-05', status: 'proposal-only',
  purpose: 'Reconcile official-body candidate IDs against canonical baseline, workflow, P0 screen, provider and keymap ledgers without adding implementation or installed verification credit.',
  evidenceBoundary: 'Official documentation and existing contract text only. Original IntelliJ IDEA/DataGrip and installed Rocketbrain UI were not operated for this addendum.',
  sourceScope: {
    idea: 'IDEA official-body batches 109-131; earlier 105-108 created no candidate IDs; unique body review 1,275/1,275 recorded in batch 131.',
    datagrip: 'DataGrip requirement-link batches 106-119; 474 previously unlinked topics classified in batch 119.'
  },
  canonicalInputs: [
    'docs/reference-requirements-20261201.json', 'docs/requirements-coverage-ledger-20261202.json',
    'docs/idea-ui-reference-screen-candidates-103.json', 'docs/datagrip-ui-reference-screen-candidates-104.json',
    'docs/datagrip-provider-connection-contracts-20261203.json', 'docs/keymap-current-audit-20261202.json'
  ],
  interpretation: {
    'existing-contract-same-flow': 'The documented entry/outcome is already named in a canonical workflow or P0 screen. Review extra branches in the existing ID; do not count a new requirement.',
    'specific-contract-delta-proposed': 'A specific entry, branch, setting or result is absent from the matched canonical contract or only adjacent to it. This is a proposal requiring paired installed observation and acceptance review.',
    'same-behavior-candidate': 'Another candidate ID already describes the same behavior. Keep source provenance, but count one proposed behavior.',
    crossProduct: 'A shared behavior group or a contract for the other product does not establish screen or shortcut parity in this product.',
    priority: 'P0 is core navigation, first-use, layout or database object flow; P2 is optional/plugin/provider conditioned; P1 is the remaining specific flow. Priority is triage only.'
  },
  counts, candidates: records
};
const jsonFile = 'docs/official-candidate-reconciliation-132.json';
const markdownFile = 'docs/official-candidate-reconciliation-132.md';
const json = JSON.stringify(output, null, 2) + '\n';
const p0Rows = records.filter(row => row.priority === 'P0');
const display = row => `| ${row.id} | ${row.decision} | ${row.documentedEntry.replaceAll('|', '\\|').replaceAll('\n', ' ')} | ${row.sameFlowCanonicalIds.join(', ') || '—'} |`;
const markdown = [
  '# 공식 문서 신규 후보 대조 (132)', '',
  '공식 문서 검토에서 나온 요구사항 후보를 기존 계약과 대조한 제안 원장이다. 상세한 출처, 입력, 결과, 원장 연결과 관찰 게이트는 [JSON 원장](official-candidate-reconciliation-132.json)에 있다.', '',
  `- 출처 후보: ${counts.sourceCandidateIds}개 (IDEA ${counts.ideaSourceCandidateIds}, DataGrip ${counts.datagripSourceCandidateIds}).`,
  `- 기존 계약과 같은 흐름: ${decisions['existing-contract-same-flow'] ?? 0}개. 후보 간 같은 동작: ${decisions['same-behavior-candidate'] ?? 0}개. 세부 계약 제안: ${counts.proposedSpecificDeltas}개.`,
  `- 기존 기준선 ${baseline.length}행, 워크플로 ${workflows.length}개, P0 화면 ${screens.length}개, 제공자 연결 ${providerContracts.length}개, 키맵 ${keymap.length}행의 집계는 바꾸지 않았다.`,
  '- 원본 설치본 관찰 0, Rocketbrain 설치본 관찰 0, 동일 입력 수용 0. 이 문서는 구현 완료나 화면 일치의 증거가 아니다.', '',
  '## 우선 검토할 P0 흐름', '',
  '| 후보 ID | 대조 결과 | 공식 문서의 진입 화면 | 기존 같은 흐름 계약 |',
  '| --- | --- | --- | --- |', ...p0Rows.map(display), '',
  `키 입력을 명시한 후보 ${counts.sourceCandidatesWithExplicitKeyboardInput}개 중 ${counts.explicitKeyboardInputsNeedingKeymapLinkReview}개는 400행 키맵과 세부 입력 연결을 더 검토해야 한다. 키맵 행 수를 늘리거나 검증 상태를 변경하지 않았다.`, '',
  '## 중복 처리', '',
  '- 같은 공식 문서 URL과 같은 진입·결과가 기존 워크플로 또는 P0 화면 계약에 있으면 새 요구사항으로 집계하지 않는다.',
  '- `DG-CAND-118-011`과 `DG-REQ-CAND-108-MONGODB-SQL-PREVIEW`는 MongoDB SQL 변환 미리보기의 같은 후보 동작이다.',
  '- IntelliJ IDEA와 DataGrip에 공통인 메뉴, 배경, 북마크, 작업 문맥 등의 기능은 행동군을 공유하되 두 제품의 설치 화면과 키 입력은 각각 확인한다.',
  '- 기존 계약에서 진입 화면만 비슷하고 결과 분기가 빠진 후보는 `specific-contract-delta-proposed`로 보관한다. 예: DataGrip의 신뢰 취소·Safe Mode, 명명된 도구창 레이아웃 저장·복원, 드라이버 Basic Support 범위.', '',
  '## 수용 조건', '',
  '제안은 원본 설치본에서 같은 입력으로 진입·조건·팝업·취소·오류·성공·지속 상태를 기록하고 Rocketbrain 설치본과 대조한 뒤에만 별도 수용 절차로 승격한다. 후보와 기존 216행의 구현 점수는 합산하지 않는다.', ''
].join('\n');
const writeOrCheck = (file, data) => {
  const target = path.join(root, file);
  if (process.argv.includes('--check')) {
    if (!fs.existsSync(target) || fs.readFileSync(target, 'utf8') !== data) throw Error(`${file} is stale`);
  } else fs.writeFileSync(target, data);
};
writeOrCheck(jsonFile, json);
writeOrCheck(markdownFile, markdown);
console.log(`${process.argv.includes('--check') ? 'Checked' : 'Wrote'} ${source.length} candidates: ${JSON.stringify(decisions)}; baseline ${baseline.length}, promoted 0, installed 0`);
