import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const docs = path.join(root, 'docs');
const read = name => JSON.parse(fs.readFileSync(path.join(docs, name), 'utf8'));
const hash = name => createHash('sha256').update(fs.readFileSync(path.join(docs, name))).digest('hex');
const unique = values => [...new Set(values.filter(Boolean))].sort();
const normalizeUrl = url => String(url || '').replace(/\.html\.md$/, '.html');
const ideaFiles = fs.readdirSync(docs).filter(name =>
  /^idea-official-body-review-addendum-(?:\d+|\d{8})\.json$/.test(name)).sort();
const inputs = [
  'idea-official-topic-census-20261205.json',
  'idea-ui-reference-body-review-20261202.json',
  'idea-import-official-body-review-104.json',
  ...ideaFiles,
  'idea-functional-inventory-20261202.json',
  'datagrip-functional-inventory-20261202.json',
  'workflow-screen-traceability-050.json',
  'idea-import-flow-census-092.json',
  'datagrip-official-topic-overlay-20261205.json',
  'datagrip-ui-reference-screen-candidates-104.json',
  'datagrip-popup-screen-candidates-111.json'
];

const ideaCensus = read(inputs[0]);
const uiReview = read(inputs[1]);
const importReview = read(inputs[2]);
const addenda = ideaFiles.map(file => ({ file, data: read(file) }));
const idea = read('idea-functional-inventory-20261202.json');
const datagrip = read('datagrip-functional-inventory-20261202.json');
const workflows = read('workflow-screen-traceability-050.json');
const imports = read('idea-import-flow-census-092.json');
const dgTopics = read('datagrip-official-topic-overlay-20261205.json');
const dgScreens = read('datagrip-ui-reference-screen-candidates-104.json');
const dgPopups = read('datagrip-popup-screen-candidates-111.json');

const expectedIdea = new Set(ideaCensus.topics.map(topic => topic.url));
const reviewedIdea = new Set();
for (const entry of [...uiReview.entries, ...importReview.topics,
  ...addenda.flatMap(item => item.data.entries)]) {
  reviewedIdea.add(normalizeUrl(entry.officialUrl || entry.url));
}
if (expectedIdea.size !== 1275 || reviewedIdea.size !== 1275 ||
    [...expectedIdea].some(url => !reviewedIdea.has(url)) ||
    [...reviewedIdea].some(url => !expectedIdea.has(url))) {
  throw Error('IntelliJ official body-review evidence does not cover the pinned 1275-topic index.');
}
if (idea.rows.length !== 120 || datagrip.rows.length !== 96 ||
    workflows.rows.length !== 184 || imports.flows.length !== 26 ||
    dgTopics.topics.length !== 557 || dgScreens.candidates.length !== 25 ||
    dgPopups.screens.length !== 2 ||
    dgTopics.topics.some(topic => topic.priorBodyReview?.status !== 'recorded-official-page-body')) {
  throw Error('A frozen baseline or DataGrip body-review count changed; inspect before rebuilding.');
}
const baselineIds = new Set([...idea.rows, ...datagrip.rows].map(row => row.id));
const gapIds = new Set([...idea.gaps, ...datagrip.gaps].map(row => row.id));
const workflowIds = new Set(workflows.rows.map(row => row.id));
const importIds = new Set(imports.flows.map(row => row.id));
if (baselineIds.size !== 216 || gapIds.size !== 27 || workflowIds.size !== 184 ||
    importIds.size !== 26) throw Error('A requirements ID was duplicated.');

// Only exact cross-product capability families share a group. Product-specific
// entry, settings, result and persistence gates remain separate observations.
const sharedAliases = {
  'DG-NEW-ACCESSIBILITY': 'IDEA-CAND-116-001',
  'DG-NEW-TODO': 'IDEA-CAND-115-008',
  'DG-NEW-MENU-TOOLBAR-CUSTOM': 'IDEA-CAND-110-001',
  'DG-NEW-REPAIR-IDE': 'IDEA-CAND-115-010',
  'DG-NEW-EDITOR-MACROS': 'IDEA-CAND-115-007',
  'DG-NEW-UPDATE-UX': 'IDEA-CAND-115-009',
  'DG-CAND-NOTIFICATIONS': 'IDEA-CAND-115-002',
  'DG-CAND-SPELLCHECKING': 'IDEA-CAND-116-009',
  'DG-NEW-PRINT-FILES': 'IDEA-CAND-121-005',
  'DG-CAND-YAML-EDITOR': 'IDEA-CAND-131-005',
  'DG-NEW-CLI-INSPECTION': 'IDEA-CAND-118-001'
};
const exactGapAliases = {
  'IDEA-CAND-109-001': ['IDEA-GAP-PROJECT-TEMPLATES-001'],
  'IDEA-CAND-115-008': ['IDEA-GAP-TODO-WINDOW-001'],
  'IDEA-CAND-116-004': ['IDEA-GAP-EXTERNAL-TOOLS-001'],
  'IDEA-CAND-116-010': ['IDEA-GAP-FILE-WATCHERS-001'],
  'DG-CAND-111-002': ['DG-GAP-DATA-SOURCE-TEMPLATE-001'],
  'DG-CAND-118-007': ['DG-GAP-ORACLE-DEBUG-001'],
  'DG-CAND-120-001': ['DG-GAP-CLOUD-CATALOG-001'],
  'DG-NEW-QUICK-LISTS': ['IDEA-GAP-QUICK-LISTS-001'],
  'DG-NEW-DOCUMENTATION-WINDOW': ['IDEA-GAP-DOCUMENTATION-WINDOW-001']
};
const groups = new Map();
function add({ canonicalId, aliasId, title, product, officialUrls, relatedIds,
  sourceFile, screenCandidateId }) {
  let group = groups.get(canonicalId);
  if (!group) {
    group = { id: canonicalId, title, products: [], sourceCandidateIds: [],
      relatedExistingIds: [], existingGapAliases: [], officialUrls: [],
      sourceRecords: [], proposedScreenIds: [],
      sourceAssessment: 'not-assessed-in-this-inventory',
      originalInstalledObservation: 'not-observed-in-source-record',
      rocketbrainInstalledObservation: 'not-observed-in-source-record',
      sameInputAcceptance: 'not-accepted' };
    groups.set(canonicalId, group);
  }
  group.products.push(product);
  group.sourceCandidateIds.push(aliasId);
  group.relatedExistingIds.push(...relatedIds.filter(id =>
    baselineIds.has(id) || gapIds.has(id) || workflowIds.has(id) || importIds.has(id)));
  group.existingGapAliases.push(...(exactGapAliases[aliasId] || []));
  group.officialUrls.push(...officialUrls);
  group.sourceRecords.push(sourceFile);
  if (screenCandidateId) group.proposedScreenIds.push(screenCandidateId);
}

for (const { file, data } of addenda) for (const candidate of data.newRequirementCandidates || []) {
  if (!candidate.id || !candidate.title || !candidate.sourceTopic ||
      !candidate.sourceTopic.startsWith('https://www.jetbrains.com/help/')) {
    throw Error(`Invalid official candidate in ${file}.`);
  }
  add({ canonicalId: candidate.id, aliasId: candidate.id, title: candidate.title,
    product: candidate.id.startsWith('DG-') ? 'DataGrip' : 'IntelliJ IDEA',
    officialUrls: [candidate.sourceTopic], relatedIds: candidate.relatedRequirementIds || [],
    sourceFile: `docs/${file}` });
}
const dgFlowTopics = dgTopics.topics.filter(topic =>
  topic.category?.verdict === 'new-independent-flow');
const dgTargets = new Map();
for (const topic of dgFlowTopics) {
  if (!topic.triageTarget) throw Error(`DataGrip topic ${topic.slug} lacks a triage target.`);
  const entries = dgTargets.get(topic.triageTarget) || [];
  entries.push(topic);
  dgTargets.set(topic.triageTarget, entries);
}
for (const [target, topics] of dgTargets) {
  const canonicalId = sharedAliases[target] || target;
  if (sharedAliases[target] && !groups.has(canonicalId)) {
    throw Error(`Shared capability ${target} refers to an absent IDEA candidate.`);
  }
  add({ canonicalId, aliasId: target,
    title: topics.length === 1 ? topics[0].title.replace(/ \| DataGrip Documentation$/, '') : target,
    product: 'DataGrip', officialUrls: topics.map(topic => topic.url),
    relatedIds: topics.flatMap(topic => topic.directRequirementIds || []),
    sourceFile: 'docs/datagrip-official-topic-overlay-20261205.json' });
}
for (const screen of dgScreens.candidates) {
  const target = screen.priorBodyReview?.target;
  const group = groups.get(sharedAliases[target] || target);
  if (group) group.proposedScreenIds.push(screen.id);
}
for (const group of groups.values()) {
  for (const key of ['products', 'sourceCandidateIds', 'relatedExistingIds',
    'existingGapAliases', 'officialUrls', 'sourceRecords', 'proposedScreenIds']) {
    group[key] = unique(group[key]);
  }
  if (group.sourceCandidateIds.length > 1 && group.products.length < 2) {
    throw Error(`Merged candidate ${group.id} lost its product boundary.`);
  }
  if (group.existingGapAliases.some(id => !gapIds.has(id))) {
    throw Error(`Unknown existing gap alias for ${group.id}.`);
  }
}

const releaseUrl = 'https://www.jetbrains.com/help/datagrip/2026.3/release-notes-datagrip.html';
const existingReleaseGaps = datagrip.gaps.filter(row => row.id.startsWith('DG-GAP-2026-3-'))
  .map(row => ({ id: row.id, title: row.feature, officialUrls: row.officialUrls,
    sourceRecord: 'docs/datagrip-functional-inventory-20261202.json',
    sameInputAcceptance: 'not-accepted' }));
if (existingReleaseGaps.length !== 7 ||
    existingReleaseGaps.some(row => !row.officialUrls?.length)) {
  throw Error('The seven existing DataGrip release gap groups changed.');
}
const releaseSubflows = [
  { id: 'DG-2026-3-DUCKDB-CONNECTION-MODES',
    title: 'DuckDB file, in-memory and URL-only connection modes',
    relation: 'separate subflow of DG-003 and DG-093',
    relatedExistingIds: ['DG-003', 'DG-093', 'DG-GAP-PER-VENDOR-CAPABILITY-001'],
    reviewInput: '파일·메모리·URL 전용 방식 각각을 생성·연결 검사하고 조건별 입력칸, 오류, 재열기 값을 대조한다.' },
  { id: 'DG-2026-3-UNTRUSTED-CONNECTION-GATE',
    title: 'Project trust decision before Connect or Test Connection',
    relation: 'new DataGrip-specific entry and safe-mode gate',
    relatedExistingIds: ['DG-001', 'DG-003', 'IDEA-118'],
    reviewInput: '신뢰하지 않은 프로젝트에서 Connect와 Test Connection을 누르고 제한 모드·신뢰 승인, 재시도·재열기를 대조한다.' },
  { id: 'DG-2026-3-AUTOMATIC-SAVEPOINT-DEFAULT',
    title: 'DBMS-dependent automatic unnamed savepoints and failure rollback',
    relation: 'separate subflow of DG-GAP-2026-3-TX-STATE-001',
    relatedExistingIds: ['DG-047', 'DG-048', 'DG-GAP-2026-3-TX-STATE-001'],
    reviewInput: 'PostgreSQL 계열과 다른 DBMS의 기본값, Advanced 선택, 문장 실패 후 복구와 다음 문장을 대조한다.' },
  { id: 'DG-2026-3-POSTGRESQL-19-SYNTAX',
    title: 'PostgreSQL 19 statement syntax and function catalog',
    relation: 'version-specific subflow of DG-GAP-PER-VENDOR-CAPABILITY-001',
    relatedExistingIds: ['DG-031', 'DG-032', 'DG-GAP-PER-VENDOR-CAPABILITY-001'],
    reviewInput: 'ON CONFLICT DO SELECT RETURNING, WAIT FOR LSN, publication EXCEPT와 새 함수의 완성·구문 분석을 대조한다.' }
].map(row => ({ ...row, officialUrl: releaseUrl,
  sourceAssessment: 'not-audited-in-this-inventory',
  originalInstalledObservation: 'not-observed-in-source-record',
  rocketbrainInstalledObservation: 'not-observed-in-source-record',
  sameInputAcceptance: 'not-accepted' }));
for (const item of releaseSubflows) if (item.relatedExistingIds.some(id =>
  !baselineIds.has(id) && !gapIds.has(id))) throw Error(`Unknown release relation: ${item.id}`);

const screenQueue = [
  ...dgScreens.candidates.map(row => ({ id: row.id, officialUrls: [row.officialUrl],
    sourceFile: 'docs/datagrip-ui-reference-screen-candidates-104.json',
    relatedGroupId: groups.has(sharedAliases[row.priorBodyReview?.target] || row.priorBodyReview?.target)
      ? sharedAliases[row.priorBodyReview?.target] || row.priorBodyReview?.target : null,
    sameInputAcceptance: 'not-accepted' })),
  ...dgTopics.priorityScreenReview.map(row => {
    const target = dgTopics.topics.find(topic => topic.url === row.url)?.triageTarget;
    const relatedGroupId = sharedAliases[target] || target;
    if (!groups.has(relatedGroupId)) throw Error(`Priority screen ${row.slug} lacks a candidate group.`);
    return { id: `DG-SCREEN-REVIEW-${row.slug.replace(/\.html$/, '').toUpperCase().replace(/[^A-Z0-9]+/g, '-')}`,
      officialUrls: [row.url], sourceFile: 'docs/datagrip-official-topic-overlay-20261205.json',
      relatedGroupId, sameInputAcceptance: 'not-accepted' };
  }),
  ...dgPopups.screens.map(row => ({ id: row.id, officialUrls: row.officialUrls,
    sourceFile: 'docs/datagrip-popup-screen-candidates-111.json',
    relatedGroupId: null, sameInputAcceptance: 'not-accepted' }))
];
if (new Set(screenQueue.map(row => row.id)).size !== screenQueue.length) {
  throw Error('A proposed screen ID is duplicated.');
}
for (const screen of screenQueue) {
  if (screen.relatedGroupId) {
    const group = groups.get(screen.relatedGroupId);
    group.proposedScreenIds = unique([...group.proposedScreenIds, screen.id]);
  }
}
const officialTopicUrls = new Set([...expectedIdea,
  ...dgTopics.topics.map(topic => topic.url)]);
for (const group of groups.values()) if (group.officialUrls.some(url =>
  !officialTopicUrls.has(url))) throw Error(`Candidate ${group.id} lacks a pinned official topic.`);
for (const screen of screenQueue) if (screen.officialUrls.some(url =>
  !officialTopicUrls.has(url))) throw Error(`Screen ${screen.id} lacks a pinned official topic.`);
const output = {
  schemaVersion: 1, asOf: '2026-12-05',
  purpose: 'Documentation-derived successor candidate index; not an exhaustive feature denominator or parity claim.',
  sourceBoundary: {
    officialIdeaTopicBodiesRecorded: reviewedIdea.size,
    officialIdeaTopicCount: expectedIdea.size,
    officialDataGripTopicBodiesRecorded: dgTopics.topics.length,
    dataGripPerRowFullArticleScopeExplicit: dgTopics.counts.explicitFullArticleScopeRows,
    originalInstalledUiInputThisPass: 0,
    rocketbrainInstalledUiInputThisPass: 0,
    sameInputAcceptanceThisPass: 0
  },
  frozenLedgers: { baselineFeatureRows: baselineIds.size,
    workflowGroups: workflowIds.size, importFlows: importIds.size,
    existingGapGroups: gapIds.size,
    selectedP0ScreenGates: 322, providerGates: 357, selectedKeymapPairs: 400 },
  counts: { ideaAddendumCandidates: addenda.reduce((n, item) =>
      n + (item.data.newRequirementCandidates?.length || 0), 0),
    dataGripNewIndependentFlowTopics: dgFlowTopics.length,
    dataGripDistinctTriageTargets: dgTargets.size,
    explicitSharedCapabilityAliases: Object.keys(sharedAliases).length,
    documentationCandidateGroups: groups.size,
    groupsAlreadyNamedByExistingGap: [...groups.values()].filter(row =>
      row.existingGapAliases.length).length,
    existingDataGrip2026_3GapGroups: existingReleaseGaps.length,
    releaseNoteSubflowsReconciled: releaseSubflows.length,
    proposedDataGripScreens: screenQueue.length,
    proposedScreenBreakdown: { uiReference: dgScreens.candidates.length,
      additionalOfficialTopics: dgTopics.priorityScreenReview.length,
      separatePopupContracts: dgPopups.screens.length } },
  inputSha256: Object.fromEntries(unique(inputs).map(name => [name, hash(name)])),
  candidateGroups: [...groups.values()].sort((a, b) => a.id.localeCompare(b.id)),
  existingDataGrip2026_3GapGroups: existingReleaseGaps,
  releaseNoteSubflows: releaseSubflows,
  proposedScreenReviewQueue: screenQueue.sort((a, b) => a.id.localeCompare(b.id))
};
if (output.counts.ideaAddendumCandidates !== 109 || dgFlowTopics.length !== 75 ||
    dgTargets.size !== 39 || screenQueue.length !== 35) {
  throw Error('A documented candidate source changed; re-audit deduplication.');
}
const markdown = `# 2026.3 후속 요구사항 후보 원장\n\n` +
  `공식 IntelliJ IDEA 도움말 **${reviewedIdea.size}/${expectedIdea.size}개**와 DataGrip 주제 **${dgTopics.topics.length}개**의 기존 본문 검토 기록을 연결했다. ` +
  `DataGrip의 ${dgTopics.counts.explicitFullArticleScopeRows}개 행은 전체 본문 범위를 개별 기록했고, 나머지 ${dgTopics.topics.length - dgTopics.counts.explicitFullArticleScopeRows}개는 이전 집계의 본문 검토 주장만 있다. ` +
  `이번 작업에서 원본·Rocketbrain 설치본 입력은 없었다.\n\n` +
  `| 항목 | 수 | 의미 |\n| --- | ---: | --- |\n` +
  `| 기존 기능표 | ${baselineIds.size} | 기존 상태 분류의 기준, 제품 전체 기능 수 아님 |\n` +
  `| 기존 업무 흐름 / 가져오기 | ${workflowIds.size} / ${importIds.size} | 기존 추적 원장 |\n` +
  `| IntelliJ 문서 신규 후보 / DataGrip 새 흐름 주제 | ${output.counts.ideaAddendumCandidates} / ${dgFlowTopics.length} | 공식 본문에서 추출한 후보와 문서 주제 |\n` +
  `| DataGrip 새 흐름의 고유 분류 ID | ${dgTargets.size} | 주제 ${dgFlowTopics.length}개를 같은 ID로 합침 |\n` +
  `| 두 제품의 동일 능력 별칭 | ${Object.keys(sharedAliases).length} | 제품별 화면 관문은 따로 유지 |\n` +
  `| 중복 제거한 문서 후보 묶음 | ${groups.size} | 구현 완료 수나 총 기능 분모가 아님 |\n` +
  `| 기존 gap 이름과 정확히 겹치는 후보 묶음 | ${output.counts.groupsAlreadyNamedByExistingGap} | 새 기능으로 중복 가산하지 않음 |\n` +
  `| 기존 DataGrip 2026.3 gap 묶음 | ${existingReleaseGaps.length} | 아래 네 하위 동작의 일부가 이미 연결된 묶음 |\n` +
  `| 2026.3 릴리즈 노트의 추가 하위 동작 | ${releaseSubflows.length} | 아래에서 기존 행·gap과 연결 |\n` +
  `| 별도 DataGrip 화면 검토 후보 | ${screenQueue.length} | 25개 UI 문서 + 8개 추가 주제 + 2개 팝업; P0 322관문에 미합산 |\n\n` +
  `## 기존 2026.3 묶음과 추가 하위 동작\n\n` +
  `기존 묶음은 ${existingReleaseGaps.map(row => `[${row.id}](${row.officialUrls[0]})`).join(', ')}의 일곱 개다. ` +
  `아래 네 동작은 이 묶음을 지우거나 새 기능 완료 수로 더하지 않고, 누락된 입력 조건을 명시한다.\n\n` +
  `| ID | 기존 관계 | 같은 입력에서 확인할 것 |\n| --- | --- | --- |\n` +
  releaseSubflows.map(row => `| [${row.id}](${row.officialUrl}) | ${row.relatedExistingIds.join(', ')} | ${row.reviewInput} |`).join('\n') +
  `\n\n이 네 항목은 [DataGrip 2026.3 릴리즈 노트](${releaseUrl})를 기존 7개 변경 묶음과 대조해 명시한 하위 동작이다. ` +
  `DuckDB 연결 방식·PostgreSQL 19 구문·자동 savepoint는 기존 공급자/트랜잭션 묶음 아래에서 검증한다. ` +
  `신뢰 승인 후 Connect/Test Connection은 별도 DataGrip 진입 결과로 남긴다. ` +
  `소스 구현과 원본·설치본 수락은 이 원장에서 판정하지 않았다.\n\n` +
  `## 판정 경계\n\n` +
  `후보 하나는 도움말 주제 하나와 같지 않다. 후보의 관련 기존 ID는 참조 관계이며 구현을 증명하지 않는다. ` +
  `기존 ${baselineIds.size}행, 후보 ${groups.size}묶음, 화면 ${screenQueue.length}개를 더해 전체 기능 수 또는 진행률로 계산하지 않는다. ` +
  `설치본에서 같은 입력의 진입·조건·팝업·취소·오류·결과·재열기를 확인해야 수락 상태를 바꿀 수 있다.\n\n` +
  `항목별 공식 URL·기존 ID·별칭·화면 후보·증거 상태는 [기계 판독 원장](requirements-successor-121.json)에 있다. ` +
  `\`node scripts/build-requirements-successor-121.mjs --check\`로 재생성 결과를 확인한다.\n`;
for (const [name, content] of [
  ['requirements-successor-121.json', JSON.stringify(output, null, 2) + '\n'],
  ['requirements-successor-121.md', markdown]
]) {
  const target = path.join(docs, name);
  if (process.argv.includes('--check')) {
    if (fs.readFileSync(target, 'utf8') !== content) throw Error(`Stale successor inventory: ${name}`);
  } else fs.writeFileSync(target, content);
}
console.log(`Checked ${reviewedIdea.size} IDEA topics, ${dgTopics.topics.length} DataGrip topics, ${groups.size} candidate groups and ${releaseSubflows.length} release subflows.`);
