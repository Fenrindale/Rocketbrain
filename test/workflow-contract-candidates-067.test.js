'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const read = name => require(path.join(root, 'docs', name));
const trace = read('workflow-screen-traceability-050.json');
const previousCandidates = read('workflow-screen-candidates-052.json');
const newCandidates = read('workflow-screen-candidates-068.json');
const screenProposals = [
  ...read('workflow-screen-proposals-050.json').proposals,
  ...newCandidates.proposals,
];
const families = [
  ...read('workflow-family-census-053-idea.json').families,
  ...read('workflow-family-census-053-datagrip.json').families,
];
const contracts = [
  ...read('workflow-contract-candidates-067-idea-a.json').contracts,
  ...read('workflow-contract-candidates-067-idea-b.json').contracts,
  ...read('workflow-contract-candidates-067-datagrip.json').contracts,
];
const gateKeys = ['entryPoint', 'enabledConditions', 'dialogOrPopup',
  'inputAndCancel', 'errorOutcome', 'successOutcome', 'restartOrPersistence'];

test('63 legacy families retain seven-gate contracts in the 184-workflow census', () => {
  const byFamily = new Map(families.map(family => [family.id, family]));
  const byWorkflow = new Map(trace.rows.map(row => [row.id, row]));
  assert.equal(families.length, 63);
  assert.equal(contracts.length, 63);
  assert.equal(new Set(contracts.map(row => row.id)).size, 63);
  assert.equal(new Set(contracts.map(row => row.familyId)).size, 63);
  const workflowIds = [];
  for (const contract of contracts) {
    const family = byFamily.get(contract.familyId);
    assert.ok(family, `${contract.id}: unknown family`);
    assert.equal(contract.id, `WF-CONTRACT-CAND-${family.id}-067`);
    assert.deepEqual([...contract.workflowIds].sort(), [...family.workflowIds].sort(), family.id);
    assert.equal(contract.title, family.title, family.id);
    assert.equal(contract.contractRoute, family.contractRoute, family.id);
    assert.deepEqual(contract.relatedScreenIds, family.relatedScreenIds, family.id);
    assert.equal(contract.referenceInstalled, 'not-observed', family.id);
    assert.equal(contract.rocketbrainInstalled, 'not-observed', family.id);
    assert.equal(contract.pairedInstalledAcceptedGateCount, 0, family.id);
    assert.equal(contract.evidenceBasis, 'canonical-official-url-pointers-and-existing-census', family.id);
    assert.deepEqual(Object.keys(contract.acceptance).sort(), [...gateKeys].sort(), family.id);
    for (const gate of gateKeys) {
      assert.ok(typeof contract.acceptance[gate] === 'string' && contract.acceptance[gate].trim(),
        `${family.id}: empty ${gate}`);
    }
    assert.ok(Array.isArray(contract.workflowCases), `${family.id}: missing cases`);
    assert.deepEqual(contract.workflowCases.map(row => row.workflowId).sort(),
      [...family.workflowIds].sort(), `${family.id}: case coverage`);
    for (const workflowCase of contract.workflowCases) {
      for (const key of ['entry', 'distinguishingCondition', 'successEvidence']) {
        assert.ok(typeof workflowCase[key] === 'string' && workflowCase[key].trim(),
          `${workflowCase.workflowId}: empty ${key}`);
      }
    }
    const officialUrls = new Set(family.workflowIds.flatMap(id => byWorkflow.get(id).officialUrls));
    assert.ok(contract.officialUrls.length > 0, `${family.id}: no official source`);
    for (const url of contract.officialUrls) {
      assert.ok(url.startsWith('https://www.jetbrains.com/help/'), `${family.id}: non-official URL`);
      assert.ok(officialUrls.has(url), `${family.id}: URL not in canonical workflow provenance`);
    }
    for (const workflowId of family.workflowIds) {
      assert.ok(byWorkflow.get(workflowId).officialUrls.some(url => contract.officialUrls.includes(url)),
        `${workflowId}: no official source retained`);
    }
    workflowIds.push(...contract.workflowIds);
  }
  assert.equal(workflowIds.length, 141);
  assert.equal(new Set(workflowIds).size, 141);
  assert.deepEqual(workflowIds.sort(), families.flatMap(row => row.workflowIds).sort());
  const earlierIds = [
    ...previousCandidates.candidateLinks.map(row => row.workflowId),
    ...previousCandidates.proposals.flatMap(row => row.workflowIds),
  ];
  const unresolvedIds = trace.rows.filter(row => row.classification === 'missing-or-uncertain')
    .map(row => row.id).sort();
  const newProposalIds = newCandidates.proposals.map(row => row.workflowId).sort();
  assert.equal(earlierIds.length, 18);
  assert.equal(new Set([...earlierIds, ...workflowIds]).size, 159);
  assert.deepEqual(newProposalIds,
    ['IDEA-WF-DECLARATION-NAVIGATION-001', 'IDEA-WF-PROJECT-ANALYSIS-001']);
  assert.equal(new Set([...earlierIds, ...workflowIds, ...newProposalIds]).size, 161);
  const assigned = new Set([...earlierIds, ...workflowIds, 'IDEA-WF-PROJECT-ANALYSIS-001']);
  assert.equal(assigned.size, 160);
  for (const id of unresolvedIds) assert.ok(assigned.has(id), id);
  assert.equal(screenProposals.length, 5);
  assert.equal(new Set(screenProposals.map(row => row.workflowId)).size, 5);
  assert.deepEqual(Object.fromEntries(screenProposals.map(row => [row.workflowId, row.id])), {
    'IDEA-OFFICIAL-GAP-122': 'P1-SCREEN-CAND-IDEA-HOME-FILE-050',
    'IDEA-OFFICIAL-GAP-052': 'P1-SCREEN-CAND-IDEA-FACETS-050',
    'BOTH-WF-BOOKMARKS-001': 'P1-SCREEN-CAND-BOTH-BOOKMARKS-050',
    'IDEA-WF-PROJECT-ANALYSIS-001': 'P1-SCREEN-CAND-IDEA-PROJECT-ANALYSIS-068',
    'IDEA-WF-DECLARATION-NAVIGATION-001': 'P0-SCREEN-CAND-IDEA-DECLARATION-NAVIGATION-070',
  });
  for (const proposal of screenProposals) {
    const row = byWorkflow.get(proposal.workflowId);
    if (proposal.workflowId === 'IDEA-WF-DECLARATION-NAVIGATION-001') {
      assert.deepEqual(row.selectedScreenIds, ['P0-SCREEN-046']);
      assert.deepEqual(row.proposedScreenIds, []);
    } else assert.deepEqual(row.proposedScreenIds, [proposal.id]);
  }
});

test('candidate detail does not change the installed screen baseline', () => {
  for (const name of [
    'workflow-contract-candidates-067-idea-a.json',
    'workflow-contract-candidates-067-idea-b.json',
    'workflow-contract-candidates-067-datagrip.json',
  ]) {
    const ledger = read(name);
    assert.equal(ledger.schemaVersion, 1);
    assert.equal(ledger.status, 'candidate-only-no-installed-acceptance');
    assert.ok(['IntelliJ IDEA', 'DataGrip'].includes(ledger.product));
  }
  assert.equal(trace.counts.screenCovered, 22);
  assert.equal(trace.counts.sourceOnly, 24);
  assert.equal(trace.rows.length, 184);
  assert.equal(trace.counts.workflowGroups, 184);
  assert.equal(trace.counts.missingOrUncertain, 138);
  assert.equal(trace.counts.proposedScreenContracts, 4);
  assert.equal(trace.counts.pairedInstalledAcceptedWorkflowGates, 0);
  assert.equal(trace.counts.pairedInstalledAcceptedSelectedScreenGates, 0);
});

test('DataGrip topic crosswalk preserves distinct screen and CLI branches', () => {
  const datagrip = read('workflow-contract-candidates-067-datagrip.json');
  const branches = datagrip.contracts.flatMap(contract => contract.workflowCases
    .flatMap(workflowCase => (workflowCase.branches ?? [])
      .map(branch => ({ contract, branch }))));
  assert.equal(branches.length, 15);
  assert.equal(new Set(branches.map(row => row.branch.id)).size, 15);
  for (const { contract, branch } of branches) {
    assert.ok(['screen', 'non-screen'].includes(branch.kind), branch.id);
    assert.ok(contract.officialUrls.includes(branch.sourceUrl), branch.id);
    assert.deepEqual(Object.keys(branch.acceptance).sort(), [...gateKeys].sort(), branch.id);
    for (const gate of gateKeys) {
      assert.ok(typeof branch.acceptance[gate] === 'string' && branch.acceptance[gate].trim(),
        `${branch.id}: empty ${gate}`);
    }
  }
  assert.equal(branches.filter(row => row.branch.kind === 'non-screen').length, 1);
  assert.equal(branches.find(row => row.branch.kind === 'non-screen').branch.id,
    'DG-PLUGIN-CLI-INSTALL-068');
});
