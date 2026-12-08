import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { checkDatagrip75FlowMap } from './build-datagrip-75-flow-map-158.mjs';
import { checkDatagrip35AcceptanceBacklog } from './build-datagrip-35-acceptance-backlog-158.mjs';
import { checkIdea124FlowMap } from './build-idea-124-flow-map-151.mjs';
import { checkIdea124AcceptanceContracts } from './build-idea-124-acceptance-contracts-152.mjs';
import './check-idea-124-source-coverage-152.mjs';
import './build-datagrip-35-source-audit-153.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = name => JSON.parse(readFileSync(path.join(root, 'docs', name), 'utf8'));
const unique = (values, label) => {
  assert.equal(new Set(values).size, values.length, `${label}: duplicate identifiers`);
};
const sameIds = (expected, actual, label) => {
  assert.deepEqual([...expected].sort(), [...actual].sort(), `${label}: baseline IDs changed`);
};

const baseline = read('reference-requirements-20261201.json').rows;
const idea = read('idea-functional-inventory-20261202.json');
const datagrip = read('datagrip-functional-inventory-20261202.json');
const ideaTopics = read('idea-official-topic-classification-20261202.json');
const ideaBodyReview = read('idea-official-body-review-20261202.json');
const ideaProvisionalReview = read('idea-official-provisional-body-review-20261202.json');
const ideaPriorityReview = read('idea-priority-residual-body-review-20261202.json');
const ideaResidualReview = read('idea-residual-nonui-body-review-20261202.json');
const ideaUiReview = read('idea-ui-reference-body-review-20261202.json');
const ideaViewReview = read('idea-view-customization-20261202.json');
const datagripTopics = read('datagrip-p0-topic-triage-20261202.json');
const ideaGaps = read('idea-official-gap-triage-20261202.json');
const ideaP0 = read('idea-p0-acceptance-20261202.json');
const ideaP1A = read('idea-p1-acceptance-a-20261202.json');
const ideaP1B = read('idea-p1-acceptance-b-20261202.json');
const ideaP2A = read('idea-p2-acceptance-a-20261202.json');
const ideaP2B = read('idea-p2-acceptance-b-20261202.json');
const keymap = read('keymap-current-audit-20261202.json');
const keymapScope = read('keymap-complete-scope-audit-20261202.json');
const ledger = read('functional-parity-ledger-20261202.json');
const vendors = datagripTopics.gapRefinements['DG-GAP-PER-VENDOR-CAPABILITY-001'].vendors;

assert.equal(baseline.length, 216);
unique(baseline.map(row => row.id), 'baseline');
sameIds(baseline.filter(row => row.product === 'IntelliJ IDEA').map(row => row.id), idea.rows.map(row => row.id), 'IntelliJ');
sameIds(baseline.filter(row => row.product === 'DataGrip').map(row => row.id), datagrip.rows.map(row => row.id), 'DataGrip');
assert.equal(idea.rows.length, 120);
assert.equal(datagrip.rows.length, 96);
assert.equal(ledger.rows.length, 216);
sameIds(baseline.map(row => row.id), ledger.rows.map(row => row.id), 'code evidence ledger');
const requiredCheckpoints = [
  'entryPoint', 'enabledConditions', 'dialogOrPopup', 'inputAndCancel',
  'errorOutcome', 'successOutcome', 'restartOrPersistence'
];
for (const row of [...idea.rows, ...datagrip.rows]) {
  assert.ok(row.originalObservation?.checkpointResults, `missing original-observation checkpoints: ${row.id}`);
  sameIds(requiredCheckpoints, Object.keys(row.originalObservation.checkpointResults), `observation checkpoints: ${row.id}`);
  assert.ok(Object.values(row.originalObservation.checkpointResults).every(Boolean), `empty observation checkpoint: ${row.id}`);
  assert.ok(row.rocketbrain?.directParityAssessment, `missing Rocketbrain parity status: ${row.id}`);
}

assert.equal(ideaTopics.entries.length, 1244);
unique(ideaTopics.entries.map(row => row.url), 'IntelliJ documentation URLs');
assert.equal(Object.values(ideaTopics.classCounts).reduce((sum, count) => sum + count, 0), ideaTopics.entries.length);
assert.equal(ideaBodyReview.checkedBodyCount, ideaBodyReview.entries.length);
assert.equal(ideaBodyReview.entries.length, 255);
unique(ideaBodyReview.entries.map(row => row.officialUrl), 'IntelliJ second-pass documentation URLs');
assert.equal(ideaProvisionalReview.checkedBodyCount, ideaProvisionalReview.entries.length);
unique(ideaProvisionalReview.entries.map(row => row.officialUrl), 'IntelliJ provisional-mapping documentation URLs');
const ideaBodyEvidence = [
  ...ideaBodyReview.entries,
  ...ideaProvisionalReview.entries,
  ...ideaPriorityReview.entries,
  ...ideaResidualReview.entries,
  ...ideaUiReview.entries,
  ...ideaViewReview.pages,
];
const bodyByUrl = new Map();
for (const row of ideaBodyEvidence) {
  assert.match(row.bodySha256, /^[0-9a-f]{64}$/, `missing body SHA: ${row.officialUrl}`);
  for (const evidence of [row.evidence, row.bodyEvidence]) {
    if (!evidence) continue;
    assert.ok(!Object.hasOwn(evidence, 'opening'), `raw official opening in public ledger: ${row.officialUrl}`);
    assert.ok(!Object.hasOwn(evidence, 'conditionLines'), `raw official condition lines in public ledger: ${row.officialUrl}`);
  }
  const earlier = bodyByUrl.get(row.officialUrl);
  if (earlier) assert.equal(earlier, row.bodySha256, `body SHA drift: ${row.officialUrl}`);
  bodyByUrl.set(row.officialUrl, row.bodySha256);
}
sameIds(ideaTopics.entries.map(row => row.url), bodyByUrl.keys(), 'IntelliJ official body coverage');
const currentTopics = read('idea-official-topic-census-20261205.json');
const bodyBackfill = read('idea-official-body-digest-backfill-133.json');
const addendumFiles = readdirSync(path.join(root, 'docs'))
  .filter(name => /^idea-official-body-review-addendum-(?:\d+|20261205)\.json$/.test(name));
const addendumEntries = addendumFiles.flatMap(name => read(name).entries);
assert.equal(currentTopics.topics.length, 1275);
assert.equal(addendumEntries.length, 989);
const backfilledUrls = new Set(bodyBackfill.entries.map(row => row.officialUrl));
for (const row of addendumEntries) {
  if (!row.markdownBodySha256) {
    assert.ok(backfilledUrls.has(row.officialUrl), `missing current body backfill: ${row.officialUrl}`);
    continue;
  }
  assert.match(row.markdownBodySha256, /^[0-9a-f]{64}$/, `missing current body digest: ${row.officialUrl}`);
  assert.ok(row.markdownBodyBytes > 0, `missing current body length: ${row.officialUrl}`);
}
for (const row of bodyBackfill.entries) {
  assert.match(row.markdownBodySha256, /^[0-9a-f]{64}$/, `missing current body digest: ${row.officialUrl}`);
  assert.ok(row.markdownBodyBytes > 0, `missing current body length: ${row.officialUrl}`);
}
const normalizeTopicUrl = url => url.replace(/\.html\.md$/, '.html');
const currentBodyCoverage = new Set([
  ...addendumEntries.map(row => normalizeTopicUrl(row.officialUrl)),
  ...ideaUiReview.entries.map(row => normalizeTopicUrl(row.officialUrl)),
  ...bodyBackfill.entries.map(row => normalizeTopicUrl(row.officialUrl))
]);
sameIds(currentTopics.topics.map(row => row.url), currentBodyCoverage,
  'IntelliJ 2026.3 current topic body-record coverage');
assert.equal(datagripTopics.rows.length, 557);
checkDatagrip75FlowMap();
checkDatagrip35AcceptanceBacklog();
unique(datagripTopics.rows.map(row => row.url), 'DataGrip documentation URLs');
assert.equal(Object.values(datagripTopics.counts.byVerdict).reduce((sum, count) => sum + count, 0), datagripTopics.rows.length);
assert.equal(datagripTopics.counts.officialBodyChecked + datagripTopics.counts.officialLeadOnlyChecked + datagripTopics.counts.titleOnly, datagripTopics.rows.length);
assert.equal(datagripTopics.counts.officialBodyChecked, datagripTopics.rows.length);
assert.equal(datagripTopics.counts.officialLeadOnlyChecked, 0);
assert.equal(datagripTopics.counts.titleOnly, 0);
for (const row of datagripTopics.rows) {
  assert.equal(row.officialHtmlCached, true, `missing official DataGrip HTML: ${row.url}`);
  assert.match(row.officialHtmlSha256, /^[0-9a-f]{64}$/, `missing official DataGrip HTML SHA: ${row.url}`);
  if (row.bodySourceSha256) assert.equal(row.bodySourceSha256, row.officialHtmlSha256, `DataGrip body SHA drift: ${row.url}`);
}
assert.ok(datagripTopics.newIndependentCandidates.length >= 23);
unique(datagripTopics.newIndependentCandidates.map(row => row.id), 'DataGrip candidates');
assert.equal(datagripTopics.gapRefinements['DG-GAP-ADDITIONAL-UI-001'].subflows.length, 9);
assert.equal(vendors.length, 51);
assert.equal(datagrip.vendorCoverage.length, vendors.length);
assert.equal(vendors.filter(row => row.supportTier === 'complete').length, 29);
assert.equal(vendors.filter(row => row.supportTier === 'basic').length, 22);
assert.equal(ideaGaps.deduplication.candidateRecords, ideaGaps.candidates.length);
checkIdea124FlowMap();
checkIdea124AcceptanceContracts();
assert.ok(ideaGaps.deduplication.newIndependentCandidateGroupsComparedWithBaselineAndPriorSupplementalRequirements > 0);
assert.ok(ideaGaps.deduplication.newIndependentCandidateGroupsComparedWithBaselineAndPriorSupplementalRequirements <= ideaGaps.candidates.length);
const ideaSourceUrls = new Set(ideaTopics.entries.map(row => row.url));
const ideaRequirementIds = new Set([...idea.rows, ...idea.gaps, ...ideaGaps.candidates].map(row => row.id));
unique(ideaGaps.candidates.map(row => row.id), 'IntelliJ requirement candidates');
for (const row of ideaGaps.candidates) {
  assert.ok(row.workflow && row.priority && row.acceptanceCheckpoints?.length, `incomplete IntelliJ candidate: ${row.id}`);
  assert.ok(row.officialUrls?.length && row.officialUrls.every(url => ideaSourceUrls.has(url)), `unindexed IntelliJ source: ${row.id}`);
  assert.ok((row.relatedRows || []).every(id => ideaRequirementIds.has(id)), `broken IntelliJ relation: ${row.id}`);
}
sameIds(ideaGaps.candidates.filter(row => row.priority === 'P0').map(row => row.id), ideaP0.candidates.map(row => row.id), 'IntelliJ P0 acceptance coverage');
sameIds(['IDEA-001', 'IDEA-GAP-GHE-IMPORT-001'], ideaP0.supplementalExistingSubflows.map(row => row.id), 'IntelliJ P0 supplemental flows');
for (const row of [...ideaP0.candidates, ...ideaP0.supplementalExistingSubflows]) {
  sameIds(requiredCheckpoints, Object.keys(row.acceptance).filter(key => key !== 'scope'), `IntelliJ P0 acceptance checkpoints: ${row.id}`);
  sameIds(requiredCheckpoints, Object.keys(row.verification.originalInstalledCheckpoints), `IntelliJ P0 original checkpoints: ${row.id}`);
  assert.ok(Object.values(row.acceptance).every(value => typeof value === 'string' && value.length), `empty IntelliJ P0 acceptance: ${row.id}`);
  for (const evidence of row.officialEvidence) {
    assert.ok(typeof evidence.url === 'string' && evidence.url.startsWith('https://'), `missing IntelliJ P0 source URL: ${row.id}`);
    if (evidence.bodySha256) assert.equal(bodyByUrl.get(evidence.url), evidence.bodySha256, `IntelliJ P0 body evidence drift: ${row.id}`);
  }
}
assert.equal(ideaP1A.candidates.length, 26);
assert.equal(ideaP1B.candidates.length, 27);
const ideaP1 = [...ideaP1A.candidates, ...ideaP1B.candidates];
assert.deepEqual(ideaP1.map(row => row.id), ideaGaps.candidates.filter(row => row.priority === 'P1').map(row => row.id), 'IntelliJ P1 acceptance order and coverage');
for (const row of ideaP1) {
  sameIds(requiredCheckpoints, Object.keys(row.acceptance), `IntelliJ P1 acceptance checkpoints: ${row.id}`);
  sameIds(requiredCheckpoints, Object.keys(row.verification.originalInstalledCheckpoints), `IntelliJ P1 original checkpoints: ${row.id}`);
  assert.ok(Object.values(row.acceptance).every(value => typeof value === 'string' && value.length), `empty IntelliJ P1 acceptance: ${row.id}`);
  for (const evidence of row.officialEvidence) {
    assert.ok(typeof evidence.url === 'string' && evidence.url.startsWith('https://'), `missing IntelliJ P1 source URL: ${row.id}`);
    if (evidence.bodySha256) assert.equal(bodyByUrl.get(evidence.url), evidence.bodySha256, `IntelliJ P1 body evidence drift: ${row.id}`);
  }
}
assert.equal(ideaP2A.candidates.length, 32);
assert.equal(ideaP2B.candidates.length, 35);
const ideaP2P3 = [...ideaP2A.candidates, ...ideaP2B.candidates];
for (const priority of ['P2', 'P3']) {
  assert.deepEqual(ideaP2P3.filter(row => row.priority === priority).map(row => row.id), ideaGaps.candidates.filter(row => row.priority === priority).map(row => row.id), `IntelliJ ${priority} acceptance order and coverage`);
}
for (const row of ideaP2P3) {
  sameIds(requiredCheckpoints, Object.keys(row.acceptance), `IntelliJ P2/P3 acceptance checkpoints: ${row.id}`);
  sameIds(requiredCheckpoints, Object.keys(row.verification.originalInstalledCheckpoints), `IntelliJ P2/P3 original checkpoints: ${row.id}`);
  assert.ok(Object.values(row.acceptance).every(value => typeof value === 'string' && value.length), `empty IntelliJ P2/P3 acceptance: ${row.id}`);
  for (const evidence of row.officialEvidence) {
    assert.ok(typeof evidence.url === 'string' && evidence.url.startsWith('https://'), `missing IntelliJ P2/P3 source URL: ${row.id}`);
    if (evidence.bodySha256) assert.equal(bodyByUrl.get(evidence.url), evidence.bodySha256, `IntelliJ P2/P3 body evidence drift: ${row.id}`);
  }
}
sameIds(ideaGaps.candidates.map(row => row.id), [...ideaP0.candidates, ...ideaP1, ...ideaP2P3].map(row => row.id), 'all IntelliJ candidate acceptance coverage');
const datagripSourceUrls = new Set(datagripTopics.rows.map(row => row.url));
for (const row of datagripTopics.newIndependentCandidates) {
  assert.ok(row.title && row.priority && row.sourceUrls?.length, `incomplete DataGrip candidate: ${row.id}`);
  assert.ok(row.sourceUrls.every(url => datagripSourceUrls.has(url)), `unindexed DataGrip source: ${row.id}`);
  assert.ok(row.acceptanceCheckpoints, `missing DataGrip acceptance checkpoints: ${row.id}`);
  sameIds(requiredCheckpoints, Object.keys(row.acceptanceCheckpoints), `DataGrip acceptance checkpoints: ${row.id}`);
  assert.ok(Object.values(row.acceptanceCheckpoints).every(value => typeof value === 'string' && value.length), `empty DataGrip acceptance checkpoint: ${row.id}`);
}

assert.equal(keymap.rows.length, 400);
unique(keymap.rows.map(row => row.id), 'selected Windows keymap rows');
assert.equal(keymap.counts.latestDesktopPhysicalInputVerified, 0);
assert.equal(keymap.counts.originalProductContextParityVerified, 0);
assert.equal(keymapScope.selectedSet.count, keymap.rows.length);
assert.equal(keymapScope.candidates.length, keymapScope.candidateCount);
assert.equal(keymapScope.candidateCount, 34);
unique(keymapScope.candidates.map(row => row.id), 'outside-summary keymap candidates');
assert.equal(idea.summary.originalFullFlowParityVerified, 0);
assert.equal(datagrip.summary.originalFullFlowParityVerified, 0);

console.log(`Reference census consistent: ${idea.rows.length}+${datagrip.rows.length} baseline rows; ` +
  `${bodyByUrl.size}/${ideaTopics.entries.length} earlier IntelliJ official bodies captured; ` +
  `${currentBodyCoverage.size}/${currentTopics.topics.length} current IntelliJ body records; ` +
  `${datagripTopics.rows.length} DataGrip topics; ` +
  `${ideaGaps.deduplication.newIndependentCandidateGroupsComparedWithBaselineAndPriorSupplementalRequirements} new IntelliJ workflow groups; ` +
  `${datagripTopics.newIndependentCandidates.length} DataGrip workflow candidates; ` +
  `${vendors.length} DataGrip providers (29 complete, 22 basic); ` +
  `${keymap.rows.length} summary keys and ${keymapScope.candidateCount} outside-summary candidates.`);
