import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const root = process.cwd();
const cacheRoot = process.env.ROCKETBRAIN_IDEA_AUDIT_CACHE || 'D:/Workspace/Rocketbrain-Reference-Audit-20261202';
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const write = (file, value) => fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
const classificationFile = path.join(root, 'docs/idea-official-topic-classification-20261202.json');
const gapsFile = path.join(root, 'docs/idea-official-gap-triage-20261202.json');
const inventoryFile = path.join(root, 'docs/idea-functional-inventory-20261202.json');
const residualFile = path.join(root, 'docs/idea-residual-nonui-body-review-20261202.json');
const sourceFile = path.join(root, 'docs/idea-ui-reference-body-review-20261202.json');
const classification = read(classificationFile);
const gaps = read(gapsFile);
const inventory = read(inventoryFile);
const residual = read(residualFile);
const source = read(sourceFile);
if (classification.uiReferenceBodyReview) {
  if (classification.bodyReviewedCount !== 1244 || gaps.candidates.length !== 134) throw new Error('Existing UI Reference merge is inconsistent');
  console.log(JSON.stringify({ alreadyApplied: true, uniqueBodyReviewed: 1244, candidates: 134 }));
  process.exit(0);
}
if (classification.bodyReviewedCount !== 969 || residual.entries.length !== 218 || source.entries.length !== 283 || source.proposals.length !== 6) {
  throw new Error('Expected non-UI review and UI Reference ledger are not ready');
}
const byNumber = new Map(classification.entries.map(entry => [entry.number, entry]));
const proposalIdMap = Object.fromEntries(source.proposals.map((proposal, index) => [proposal.id, `IDEA-OFFICIAL-GAP-${129 + index}`]));
const verdictMap = {
  'existing-gap-detail': 'existing-gap-group',
  'existing-workflow-detail': 'existing-row',
  'product-or-plugin-condition': 'plugin-or-edition-condition',
  'reference-index-or-obsolete': 'reference-or-troubleshooting',
  'new-independent-proposal': 'new-candidate'
};
const reviewed = source.entries.map(page => {
  const prior = byNumber.get(page.number);
  if (!prior || prior.url !== page.officialUrl || !prior.category.startsWith('UI Reference')) throw new Error(`UI Reference index mismatch: ${page.number}`);
  const cacheFile = path.join(cacheRoot, 'idea-pages', `${createHash('sha256').update(page.officialUrl).digest('hex')}.md`);
  const body = fs.readFileSync(cacheFile, 'utf8');
  const sha = createHash('sha256').update(body).digest('hex');
  if (sha !== page.bodySha256) throw new Error(`UI Reference body hash mismatch: ${page.number}`);
  const verdict = verdictMap[page.verdict];
  if (!verdict) throw new Error(`Unknown UI Reference verdict: ${page.verdict}`);
  const relatedIds = page.relatedIds.map(id => proposalIdMap[id] || id);
  return { ...page, previousClass: prior.class, previousRelatedIds: prior.relatedIds,
    verdict, relatedIds, reviewDepth: 'official-ui-reference-body-headings-opening-and-selected-settings',
    directInstalledObservation: false, rocketbrainParityVerified: false,
    uncertainty: 'Official setting/dialog documentation is screened. Installed menu placement, enabled state, transitions, errors, and Rocketbrain parity remain unobserved.' };
});
const priorView = read(path.join(root, 'docs/idea-view-customization-20261202.json'));
const previouslyReviewed = new Set([
  ...read(path.join(root, 'docs/idea-official-body-review-20261202.json')).entries.map(row => row.number),
  ...read(path.join(root, 'docs/idea-official-provisional-body-review-20261202.json')).entries.map(row => row.number),
  ...priorView.pages.map(row => row.number),
  ...read(path.join(root, 'docs/idea-priority-residual-body-review-20261202.json')).entries.map(row => row.number),
  ...residual.entries.map(row => row.number)
]);
const overlap = reviewed.filter(row => previouslyReviewed.has(row.number)).map(row => row.number);
if (overlap.length !== 8 || previouslyReviewed.size !== 969 || new Set([...previouslyReviewed, ...reviewed.map(row => row.number)]).size !== 1244) {
  throw new Error(`Unique body count mismatch: overlap=${overlap.length}, prior=${previouslyReviewed.size}`);
}

const patched = structuredClone(classification);
patched.schemaVersion = 7;
patched.uiReferenceBodyReview = 'docs/idea-ui-reference-body-review-20261202.json';
patched.uiReferenceBodyReviewedCount = 283;
patched.uiReferenceOverlapWithPriorView = overlap;
patched.bodyReviewedCount = 1244;
patched.scope = 'All 27 categories and 1244 official 2026.3 topic URLs received a public-body screen; 0 original installed UI actions and 0 Rocketbrain parity checks in this documentation audit';
patched.classificationNote += ' All 283 UI Reference bodies were screened separately; eight were already counted in the View pass, so the unique body total is 1244. Body screening is not a full procedure-level installed UI audit.';
const reviewedByNumber = new Map(reviewed.map(row => [row.number, row]));
patched.entries = patched.entries.map(entry => {
  const page = reviewedByNumber.get(entry.number);
  if (entry.number === 475) return { ...entry, relatedIds: ['IDEA-OFFICIAL-GAP-132'],
    basis: 'The Swing tutorial requires a separately installed GUI Designer plugin and supports the UI Reference proposal 132.',
    condition: 'Swing UI Designer plugin must be installed and enabled.', correctionKind: 'cross-batch-swing-plugin-link' };
  return page ? { ...entry, class: page.verdict, relatedIds: page.relatedIds,
    basis: page.topic || 'Official UI Reference page body screened for settings/dialog contract.',
    depth: page.reviewDepth, bodySha256: page.bodySha256, condition: page.condition,
    correctionKind: 'ui-reference-body-screen' } : entry;
});
const viewByNumber = new Map(priorView.pages.map(page => [page.number, page]));
patched.entries = patched.entries.map(entry => {
  const viewPage = viewByNumber.get(entry.number);
  if (!viewPage) return entry;
  if (entry.bodySha256 && entry.bodySha256 !== viewPage.bodySha256) throw new Error(`View body hash mismatch: ${entry.number}`);
  return { ...entry, bodySha256: viewPage.bodySha256,
    depth: entry.bodySha256 ? entry.depth : viewPage.reviewDepth };
});
patched.classCounts = Object.fromEntries([...new Set(patched.entries.map(entry => entry.class))].sort().map(value => [value, patched.entries.filter(entry => entry.class === value).length]));
patched.categoryCounts = [...new Set(patched.entries.map(entry => entry.category))].map(category => ({
  category, count: patched.entries.filter(entry => entry.category === category).length,
  classes: Object.fromEntries([...new Set(patched.entries.filter(entry => entry.category === category).map(entry => entry.class))].sort().map(value => [value, patched.entries.filter(entry => entry.category === category && entry.class === value).length]))
}));
if (patched.entries.length !== 1244 || new Set(patched.entries.map(entry => entry.url)).size !== 1244 || Object.values(patched.classCounts).reduce((a, b) => a + b, 0) !== 1244) throw new Error('Final classification cardinality');
write(classificationFile, patched);

const residualRow = residual.entries.find(row => row.number === 475);
residualRow.relatedIds = ['IDEA-OFFICIAL-GAP-132'];
residualRow.decisionReason = 'The Swing tutorial requires a separately installed GUI Designer plugin and supports the UI Reference proposal 132.';
residual.crossBatchUiReferenceLink = { number: 475, relatedId: 'IDEA-OFFICIAL-GAP-132', pluginCondition: 'Swing UI Designer separately installed' };
write(residualFile, residual);

for (const proposal of source.proposals) {
  const id = proposalIdMap[proposal.id];
  if (gaps.candidates.some(candidate => candidate.id === id)) throw new Error(`Duplicate candidate: ${id}`);
  const conditions = proposal.id === 'IDEA-UIREF-PROPOSAL-04' ? 'Swing UI Designer plugin must be separately installed and enabled; Gradle delegated builds have the documented source-generation constraint.' :
    proposal.id === 'IDEA-UIREF-PROPOSAL-03' ? 'IDE HTTP proxy settings do not automatically configure external Git CLI networking.' :
    proposal.id === 'IDEA-UIREF-PROPOSAL-05' ? 'Storage options and external credential store availability are platform-dependent; compare on Windows.' :
    'Entry, cancellation, error behavior, and persisted result remain to be observed in the installed product.';
  const officialUrls = proposal.id === 'IDEA-UIREF-PROPOSAL-04' ? [...proposal.officialUrls, byNumber.get(475).url] : proposal.officialUrls;
  gaps.candidates.push({ id, workflow: proposal.workflow, priority: proposal.priority, officialUrls,
    relatedRows: proposal.relatedRows,
    whySeparate: proposal.id === 'IDEA-UIREF-PROPOSAL-01' ? 'Refactor | Copy duplicates a source under a new name/location; Move changes ownership and references.' :
      proposal.id === 'IDEA-UIREF-PROPOSAL-02' ? 'External disk changes conflicting with an unsaved buffer trigger a choice/diff dialog beyond ordinary autosave/revert.' :
      proposal.id === 'IDEA-UIREF-PROPOSAL-03' ? 'Proxy routing, authentication, and Check Connection differ from TLS certificate trust and Git CLI settings.' :
      proposal.id === 'IDEA-UIREF-PROPOSAL-04' ? 'Swing GUI form editing and generated classes are separate from JavaFX and ordinary new-file templates; plugin-gated.' :
      proposal.id === 'IDEA-UIREF-PROPOSAL-05' ? 'Protected-resource password persistence is a global credential policy, not VCS/DB account setup itself.' :
      'Startup Tasks runs saved configurations at project open; ordinary Run and compound launch require an explicit launch.',
    conditions, acceptanceCheckpoints: proposal.acceptanceCheckpoints,
    reviewEvidence: 'official-2026.3-ui-reference-page-body',
    directInstalledObservation: false, rocketbrainParityVerified: false,
    sourceProposalId: proposal.id });
}
const cert = gaps.candidates.find(candidate => candidate.id === 'IDEA-OFFICIAL-GAP-121');
const certUrl = byNumber.get(989).url;
if (!cert.officialUrls.includes(certUrl)) cert.officialUrls.push(certUrl);
cert.conditions = 'IDE/JDK trusted certificate storage can affect IDE-managed Maven/Gradle/HTTPS connections; external Git CLI certificate configuration is separate.';
cert.acceptanceCheckpoints = [
  'Settings > Appearance & Behavior > System Settings > Server Certificates에서 .crt/.cer/.pem 신뢰 루트를 추가·상세 조회·제거한다.',
  '미신뢰 서버 안내에서 거부·재시도와 IDE 관리 Maven/Gradle/HTTPS 연결 결과를 확인한다.',
  '재시작 뒤 IDE/JDK 신뢰와 외부 Git CLI 인증서 경로를 별도로 확인한다.'
];
gaps.schemaVersion = Math.max(gaps.schemaVersion || 1, 6);
gaps.uiReferenceBodyReview = 'docs/idea-ui-reference-body-review-20261202.json';
gaps.uiReferenceBodyReviewedCount = 283;
gaps.deduplication.candidateRecords = gaps.candidates.length;
gaps.deduplication.independentFlowGroupsAmongRecords += source.proposals.length;
gaps.deduplication.newIndependentCandidateGroupsComparedWithBaselineAndPriorSupplementalRequirements += source.proposals.length;
gaps.deduplication.uiReferencePass = { newGroups: 6, overlapWithPriorViewPages: overlap,
  note: 'Copy, external-file conflict, proxy, Swing GUI Designer, password storage, and startup tasks are six separate entry/result groups. Server Certificates is deduplicated to candidate 121.' };
gaps.notYetScreenedDeeply = 'All 1244 unique official page bodies received a first screen. Many pages were read through headings/opening/condition passages rather than every procedure. Original installed UI and Rocketbrain parity remain unverified in this documentation audit.';
write(gapsFile, gaps);

inventory.official2026_3UiReferenceBodyReview = { sourceLedger: 'docs/idea-ui-reference-body-review-20261202.json',
  officialPages: 283, overlapWithPriorViewPages: overlap.length, newCandidateIds: Object.values(proposalIdMap),
  directInstalledObservationCount: 0, rocketbrainParityVerifiedCount: 0 };
for (const [rowId, ids] of [
  ['IDEA-013', ['IDEA-OFFICIAL-GAP-130']],
  ['IDEA-014', ['IDEA-OFFICIAL-GAP-129', 'IDEA-OFFICIAL-GAP-132']],
  ['IDEA-028', ['IDEA-OFFICIAL-GAP-129']],
  ['IDEA-073', ['IDEA-OFFICIAL-GAP-134']],
  ['IDEA-074', ['IDEA-OFFICIAL-GAP-134']],
  ['IDEA-112', ['IDEA-OFFICIAL-GAP-131', 'IDEA-OFFICIAL-GAP-133']],
  ['IDEA-120', ['IDEA-OFFICIAL-GAP-132']]
]) {
  inventory.rows.find(row => row.id === rowId).official2026_3UiReferenceCandidates = ids;
}
write(inventoryFile, inventory);

console.log(JSON.stringify({ officialUrls: patched.entries.length, uniqueBodyReviewed: patched.bodyReviewedCount,
  uiReferencePages: reviewed.length, overlapWithPriorView: overlap,
  classCounts: patched.classCounts, candidateRecords: gaps.candidates.length,
  independentGroups: gaps.deduplication.independentFlowGroupsAmongRecords,
  netNewGroups: gaps.deduplication.newIndependentCandidateGroupsComparedWithBaselineAndPriorSupplementalRequirements,
  directInstalledObservationCount: 0 }, null, 2));
