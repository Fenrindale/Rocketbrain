import assert from 'node:assert/strict';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const docs = path.join(root, 'docs');
const read = file => JSON.parse(readFileSync(path.join(docs, file), 'utf8'));
const outputFile = path.join(docs, 'idea-124-flow-map-151.json');
const currentUrl = url => url.endsWith('.html.md') ? url.slice(0, -3) : url;
const id = number => `IDEA-OFFICIAL-GAP-${String(number).padStart(3, '0')}`;

// A conditional decision needs an optional plugin, edition, external tool,
// non-default host capability, or named framework/project dependency. The
// condition still belongs in the parity plan; it is not a waiver.
const conditionalIds = new Set([
  9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 23,
  34, 35, 37, 38, 39, 40, 42, 52,
  62, 63, 64, 65, 68, 69, 70, 71, 72, 73, 74, 75,
  81, 90, 91, 93, 94, 105, 114, 115, 116, 117,
  123, 125, 128, 132
].map(id));

// The broad native-shell row can own menu and toolbar customization, provided
// its entry, edit, cancel, application and persistence gates are made explicit.
const existingRowIds = new Map([[id(118), 'IDEA-001']]);

function currentDigests() {
  const digests = new Map();
  const add = (entry, digest, source) => {
    if (!digest) return;
    const url = currentUrl(entry.officialUrl);
    assert.match(digest, /^[0-9a-f]{64}$/, `invalid body SHA: ${url}`);
    if (digests.has(url)) assert.equal(digests.get(url).sha256, digest,
      `conflicting current body SHA: ${url}`);
    else digests.set(url, { sha256: digest, source });
  };
  for (const file of readdirSync(docs).filter(name =>
    name.startsWith('idea-official-body-review-addendum-') && name.endsWith('.json'))) {
    for (const entry of read(file).entries) add(entry, entry.markdownBodySha256, `docs/${file}`);
  }
  for (const entry of read('idea-ui-reference-body-review-20261202.json').entries)
    add(entry, entry.bodySha256, 'docs/idea-ui-reference-body-review-20261202.json');
  for (const entry of read('idea-official-body-digest-backfill-133.json').entries)
    add(entry, entry.markdownBodySha256, 'docs/idea-official-body-digest-backfill-133.json');
  return digests;
}

export function expectedIdea124FlowMap() {
  const triage = read('idea-official-gap-triage-20261202.json');
  const baseline = read('reference-requirements-20261201.json');
  const historical = read('idea-official-topic-classification-20261202.json');
  const current = read('idea-official-topic-census-20261205.json');
  const laterProposals = read('official-candidate-reconciliation-132.json');
  assert.equal(triage.candidates.length, 134);
  assert.equal(triage.deduplication.newIndependentCandidateGroupsComparedWithBaselineAndPriorSupplementalRequirements, 124);
  const baselineIds = new Set(baseline.rows.filter(row => row.product === 'IntelliJ IDEA').map(row => row.id));
  assert.equal(baselineIds.size, 120);
  const triageIds = new Set(triage.candidates.map(candidate => candidate.id));
  assert.equal(triageIds.size, 134);
  const variantIds = new Set(triage.deduplication.variantGroups.flatMap(group => group.members));
  const gateIds = new Set(triage.deduplication.acceptanceGatesNotIndependentFlows);
  assert.equal(variantIds.size, 9);
  assert.equal(gateIds.size, 1);
  assert.ok([...variantIds, ...gateIds].every(value => triageIds.has(value)));
  assert.ok([...variantIds].every(value => !gateIds.has(value)));
  const source = currentDigests();
  assert.equal(current.topics.length, 1275);
  assert.equal(source.size, 1275, 'current official body coverage changed');
  assert.deepEqual([...source.keys()].sort(), current.topics.map(topic => topic.url).sort());
  const earlier = new Map(historical.entries.map(entry => [currentUrl(entry.url), entry.bodySha256]));
  assert.equal(earlier.size, 1244);
  const allSourceUrls = new Set(triage.candidates.flatMap(candidate => candidate.officialUrls));
  assert.equal(allSourceUrls.size, 194);
  assert.ok([...allSourceUrls].every(url => source.has(currentUrl(url)) && earlier.has(currentUrl(url))));
  assert.ok([...conditionalIds, ...existingRowIds.keys()].every(value => triageIds.has(value) &&
    !variantIds.has(value) && !gateIds.has(value)));
  assert.ok([...existingRowIds.values()].every(value => baselineIds.has(value)));
  const sourcePages = candidate => candidate.officialUrls.map(markdownUrl => {
    const url = currentUrl(markdownUrl), digest = source.get(url);
    const priorSha256 = earlier.get(url);
    assert.match(priorSha256, /^[0-9a-f]{64}$/, `invalid historical body SHA: ${url}`);
    return { url, markdownUrl, markdownBodySha256: digest.sha256,
      digestEvidence: digest.source, historicalBodySha256: priorSha256,
      digestChangedSinceHistoricalClassification: priorSha256 !== digest.sha256 };
  });
  const groups = triage.candidates.filter(candidate =>
    !variantIds.has(candidate.id) && !gateIds.has(candidate.id)).map(candidate => {
    const relatedBaseline = candidate.relatedRows.filter(value => baselineIds.has(value));
    const relatedOtherRequirements = candidate.relatedRows.filter(value => !baselineIds.has(value));
    const directRow = existingRowIds.get(candidate.id);
    const decision = directRow ? 'existing-row' : conditionalIds.has(candidate.id) ?
      'conditional-contract' : 'needs-specific-contract';
    const baselineRowIds = [...new Set([...(directRow ? [directRow] : []), ...relatedBaseline])];
    const crossLedgerMentions = laterProposals.candidates.filter(row =>
      row.product === 'IntelliJ IDEA' &&
      [...row.sameFlowCanonicalIds, ...row.adjacentCanonicalIds].includes(candidate.id))
      .map(row => row.id);
    assert.ok(candidate.workflow && candidate.whySeparate && candidate.conditions &&
      candidate.acceptanceCheckpoints?.length, `incomplete candidate: ${candidate.id}`);
    return {
      id: candidate.id, workflow: candidate.workflow, priority: candidate.priority,
      decision, ...(directRow && { primaryExistingRowId: directRow }),
      baselineRowIds, baselineLink: directRow ? 'direct-subflow-needs-checkpoints' :
        baselineRowIds.length ? 'adjacent-only' : 'none',
      relatedOtherRequirements, whySeparate: candidate.whySeparate,
      condition: candidate.conditions, acceptanceCheckpoints: candidate.acceptanceCheckpoints,
      crossLedgerMentions, officialSourcePages: sourcePages(candidate),
      originalAppObserved: false, rocketbrainInstalledObserved: false, pairedAccepted: false
    };
  });
  assert.equal(groups.length, 124);
  const excluded = triage.candidates.filter(candidate =>
    variantIds.has(candidate.id) || gateIds.has(candidate.id)).map(candidate => {
    const variant = triage.deduplication.variantGroups.find(group => group.members.includes(candidate.id));
    return { id: candidate.id, workflow: candidate.workflow,
      reason: variant ? 'prior-workflow-variant' : 'acceptance-gate-not-independent-flow',
      ...(variant && { priorRequirement: variant.priorRequirement, variantGroup: variant.group }),
      officialSourcePages: sourcePages(candidate),
      originalAppObserved: false, rocketbrainInstalledObserved: false, pairedAccepted: false };
  });
  assert.equal(excluded.length, 10);
  const retainedSourceUrls = new Set(groups.flatMap(group => group.officialSourcePages.map(page => page.url)));
  const excludedSourceUrls = new Set(excluded.flatMap(group => group.officialSourcePages.map(page => page.url)));
  assert.equal(retainedSourceUrls.size, 181);
  assert.equal(excludedSourceUrls.size, 13);
  assert.ok([...retainedSourceUrls].every(url => !excludedSourceUrls.has(url)));
  const decisions = Object.fromEntries(['existing-row', 'needs-specific-contract',
    'conditional-contract'].map(value => [value, groups.filter(group => group.decision === value).length]));
  return {
    schemaVersion: 1, asOf: '2026-12-06', status: 'provisional-official-body-reconciliation',
    inputs: ['docs/idea-official-gap-triage-20261202.json',
      'docs/reference-requirements-20261201.json',
      'docs/idea-official-topic-classification-20261202.json',
      'docs/idea-official-topic-census-20261205.json',
      'docs/idea-official-body-review-addendum-*.json',
      'docs/idea-ui-reference-body-review-20261202.json',
      'docs/idea-official-body-digest-backfill-133.json',
      'docs/official-candidate-reconciliation-132.json'],
    interpretation: '134 triaged candidate records are not 134 features. Nine project-import variants map to prior workflows and one is an acceptance gate, leaving 124 independent planning groups. Existing-row means append explicit subflow checkpoints; conditional groups remain in scope. Official Markdown body hashes and acceptance text do not establish original or installed UI parity.',
    counts: {
      historicalIndexTopics: 1244, currentOfficialTopicsWithBodyDigest: source.size,
      triagedCandidateRecords: triage.candidates.length, uniqueCandidateSourceUrls: allSourceUrls.size,
      retainedGroupSourceUrls: retainedSourceUrls.size, excludedVariantOrGateSourceUrls: excludedSourceUrls.size,
      priorWorkflowVariants: variantIds.size, acceptanceGatesNotIndependent: gateIds.size,
      independentPlanningGroups: groups.length, baselineIdeaRows: baselineIds.size,
      decisions, currentDigestChangesAmongGroups: groups.flatMap(group => group.officialSourcePages)
        .filter(page => page.digestChangedSinceHistoricalClassification).length,
      originalAppObserved: 0, rocketbrainInstalledObserved: 0, pairedAccepted: 0,
      baselineRowsPromoted: 0
    },
    groups, excludedCandidateRecords: excluded
  };
}

export function checkIdea124FlowMap() {
  const expected = JSON.stringify(expectedIdea124FlowMap(), null, 2) + '\n';
  assert.equal(readFileSync(outputFile, 'utf8'), expected,
    'IntelliJ 124-flow map drifted; rerun --write after reviewing source changes');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--write'))
    writeFileSync(outputFile, JSON.stringify(expectedIdea124FlowMap(), null, 2) + '\n');
  else checkIdea124FlowMap();
  console.log('IntelliJ 124 workflow groups, 134 triaged records, 194 source URLs and 120 baseline rows reconciled.');
}
