'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const candidates = require(path.join(root, 'docs/workflow-screen-candidates-052.json'));
const newCandidates = require(path.join(root, 'docs/workflow-screen-candidates-068.json'));
const trace = require(path.join(root, 'docs/workflow-screen-traceability-050.json'));
const previous = require(path.join(root, 'docs/workflow-screen-proposals-050.json'));
const selected = require(path.join(root, 'docs/requirements-coverage-ledger-20261202-p0ScreenContracts-0001.json'));
const seven = ['entryPoint', 'enabledConditions', 'dialogOrPopup', 'inputAndCancel',
  'errorOutcome', 'successOutcome', 'restartOrPersistence'];

test('earlier candidates remain traceable as the canonical workflow ledger grows', () => {
  const workflowRows = new Map(trace.rows.map(row => [row.id, row]));
  const workflowIds = [...candidates.candidateLinks.map(row => row.workflowId),
    ...candidates.proposals.flatMap(row => row.workflowIds)];
  assert.equal(new Set(workflowIds).size, workflowIds.length);
  assert.equal(workflowIds.length, 18);
  for (const id of workflowIds) {
    assert.ok(['missing-or-uncertain', 'source-only'].includes(workflowRows.get(id)?.classification), id);
    assert.deepEqual(workflowRows.get(id)?.selectedScreenIds, [], id);
    assert.equal(workflowRows.get(id)?.pairedInstalledAcceptedGateCount, 0, id);
  }
  assert.deepEqual(newCandidates.proposals.map(row => row.workflowId).sort(),
    ['IDEA-WF-DECLARATION-NAVIGATION-001', 'IDEA-WF-PROJECT-ANALYSIS-001']);
  for (const proposal of newCandidates.proposals) {
    assert.ok(!workflowIds.includes(proposal.workflowId), proposal.workflowId);
    const row = workflowRows.get(proposal.workflowId);
    if (proposal.workflowId === 'IDEA-WF-DECLARATION-NAVIGATION-001') {
      assert.equal(row?.classification, 'screen-covered', proposal.workflowId);
      assert.deepEqual(row.selectedScreenIds, ['P0-SCREEN-046']);
      assert.deepEqual(row.proposedScreenIds, []);
    } else {
      assert.equal(row?.classification, 'missing-or-uncertain', proposal.workflowId);
      assert.deepEqual(row.proposedScreenIds, [proposal.id], proposal.workflowId);
    }
    assert.equal(row.pairedInstalledAcceptedGateCount, 0, proposal.workflowId);
  }
  assert.deepEqual(candidates.canonicalCountsUnchanged, {
    workflowGroups: 181, selectedScreenContracts: 45, selectedScreenGates: 315,
    pairedInstalledAcceptedSelectedScreenGates: 0
  });
  assert.equal(trace.counts.screenCovered, 22);
  assert.equal(trace.rows.length, 184);
  assert.equal(trace.counts.workflowGroups, 184);
  assert.equal(trace.counts.sourceOnly, 7);
  assert.equal(trace.counts.missingOrUncertain, 155);
  assert.equal(trace.counts.proposedScreenContracts, 4);
});

test('every proposed screen has seven concrete gates and zero installed acceptance', () => {
  const selectedIds = new Set(selected.items.map(row => row.id));
  const proposalIds = new Set();
  for (const proposal of candidates.proposals) {
    assert.ok(!selectedIds.has(proposal.id), 'selected contract reused as a candidate: ' + proposal.id);
    assert.ok(!proposalIds.has(proposal.id), 'duplicate candidate: ' + proposal.id);
    proposalIds.add(proposal.id);
    assert.deepEqual(Object.keys(proposal.acceptance), seven, proposal.id);
    for (const gate of seven) assert.ok(proposal.acceptance[gate].length >= 50, proposal.id + ': ' + gate);
    for (const key of ['referenceInstalled', 'rocketbrainInstalled', 'pairedSameConditions']) {
      assert.equal(proposal[key], 'not-observed', proposal.id + ': ' + key);
    }
    assert.equal(proposal.pairedInstalledAcceptedGateCount, 0, proposal.id);
    for (const related of proposal.relatedSelectedScreenIds || []) {
      assert.ok(selectedIds.has(related), proposal.id + ': ' + related);
    }
    assert.ok(proposal.officialUrls.length > 0, proposal.id);
    for (const url of proposal.officialUrls) {
      assert.match(url, /^https:\/\/www\.jetbrains\.com\/help\/(idea|datagrip)\/2026\.3\/[^?#]+\.html$/);
    }
  }
  assert.equal(proposalIds.size, 14);
  const grid = candidates.proposals.find(row => row.id === 'P1-SCREEN-CAND-DG-GRID-EXPRESSION-052');
  assert.equal(grid.extendsSelectedScreenId, 'P0-SCREEN-010');
  assert.ok(selectedIds.has(grid.extendsSelectedScreenId));
});

test('existing candidate reuse is explicit and does not silently promote a selected screen', () => {
  const previousIds = new Set(previous.proposals.map(row => row.id));
  const selectedIds = new Set(selected.items.map(row => row.id));
  assert.equal(candidates.candidateLinks.length, 3);
  for (const link of candidates.candidateLinks) {
    assert.ok(previousIds.has(link.candidateScreenId), link.candidateScreenId);
    if (link.relatedSelectedScreenId) assert.ok(selectedIds.has(link.relatedSelectedScreenId));
    assert.ok(link.reason.length > 40);
  }
  assert.equal(candidates.status, 'candidate-only-no-installed-acceptance');
});
