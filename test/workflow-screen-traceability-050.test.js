'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const read = pathname => JSON.parse(readFileSync(path.join(root, pathname), 'utf8'));
const matrix = read('docs/workflow-screen-traceability-050.json');
const proposals = [
  ...read('docs/workflow-screen-proposals-050.json').proposals,
  ...read('docs/workflow-screen-candidates-068.json').proposals,
];
const workflows = read('docs/requirements-coverage-ledger-20261202-workflowGroups-0001.json').items;
const screens = read('docs/requirements-coverage-ledger-20261202-p0ScreenContracts-0001.json').items;
const sourceEvidence = read('docs/workflow-static-source-evidence-078.json').rows;
const byId = new Map(matrix.rows.map(row => [row.id, row]));

test('all canonical workflows have a bounded screen or direct source disposition', () => {
  assert.equal(matrix.rows.length, 184);
  assert.equal(new Set(matrix.rows.map(row => row.id)).size, 184);
  assert.deepEqual(matrix.counts, {
    workflowGroups: 184,
    selectedScreenContracts: 46,
    screenCovered: 22,
    sourceOnly: sourceEvidence.length + 2,
    missingOrUncertain: 184 - 22 - sourceEvidence.length - 2,
    p0ScreenCovered: 21,
    proposedScreenContracts: 4,
    pairedInstalledAcceptedWorkflowGates: 0,
    pairedInstalledAcceptedSelectedScreenGates: 0,
  });
  const linked = new Map(workflows.map(row => [row.id, []]));
  for (const screen of screens) {
    for (const id of screen.relatedWorkflowGroupIds) linked.get(id).push(screen.id);
  }
  for (const row of matrix.rows) {
    assert.deepEqual(row.selectedScreenIds, linked.get(row.id).sort());
    assert.equal(row.classification === 'screen-covered', row.selectedScreenIds.length > 0);
    assert.equal(row.pairedInstalledAcceptedGateCount, 0);
  }
});

test('baseline context does not become screen or workflow source acceptance', () => {
  const unresolved = byId.get('IDEA-OFFICIAL-GAP-009');
  assert.equal(unresolved.classification, 'missing-or-uncertain');
  assert.ok(unresolved.relatedBaselineFeatureIds.length);
  assert.deepEqual(unresolved.selectedScreenIds, []);
  assert.deepEqual(unresolved.directWorkflowSourcePaths, []);
  const homeFile = byId.get('IDEA-OFFICIAL-GAP-122');
  assert.equal(homeFile.classification, 'source-only');
  assert.deepEqual(homeFile.proposedScreenIds, ['P1-SCREEN-CAND-IDEA-HOME-FILE-050']);
  assert.ok(homeFile.boundedSourceClaim.includes('projectless editing'));
  const sourceOnly = byId.get('BOTH-WF-BOOKMARKS-001');
  assert.equal(sourceOnly.classification, 'source-only');
  assert.ok(sourceOnly.directWorkflowSourcePaths.length);
  assert.deepEqual(sourceOnly.selectedScreenIds, []);
  assert.deepEqual(byId.get('DG-WF-DATA-SOURCE-TEMPLATES-001').classification, 'screen-covered');
  const historical = ['BOTH-WF-BOOKMARKS-001', 'DG-FN-ORACLE-DEBUG-001'];
  assert.deepEqual(matrix.rows.filter(row => row.classification === 'source-only').map(row => row.id).sort(),
    [...historical, ...sourceEvidence.map(row => row.id)].sort());
  for (const row of matrix.rows.filter(row => row.sourceStatus === 'partial')) {
    assert.equal(row.classification, 'source-only');
    assert.ok(row.boundedSourceClaim.length > 20);
    assert.equal(row.pairedInstalledAcceptedGateCount, 0);
  }
  const declaration = byId.get('IDEA-WF-DECLARATION-NAVIGATION-001');
  assert.equal(declaration.priority, 'P0');
  assert.equal(declaration.classification, 'screen-covered');
  assert.deepEqual(declaration.selectedScreenIds, ['P0-SCREEN-046']);
  assert.deepEqual(declaration.proposedScreenIds, []);
  assert.equal(declaration.pairedInstalledAcceptedGateCount, 0);
});

test('historical screen candidates retain seven gates and promotion does not imply installed acceptance', () => {
  const gates = ['entryPoint', 'enabledConditions', 'dialogOrPopup', 'inputAndCancel',
    'errorOutcome', 'successOutcome', 'restartOrPersistence'];
  assert.deepEqual(proposals.map(item => item.workflowId).sort(),
    ['BOTH-WF-BOOKMARKS-001', 'IDEA-OFFICIAL-GAP-052', 'IDEA-OFFICIAL-GAP-122',
      'IDEA-WF-DECLARATION-NAVIGATION-001', 'IDEA-WF-PROJECT-ANALYSIS-001']);
  for (const proposal of proposals) {
    assert.deepEqual(Object.keys(proposal.acceptance).sort(), [...gates].sort());
    assert.ok(proposal.officialUrls.every(url => /\/2026\.3\//.test(url)));
    const row = byId.get(proposal.workflowId);
    if (proposal.id === 'P0-SCREEN-CAND-IDEA-DECLARATION-NAVIGATION-070') {
      assert.deepEqual(row.selectedScreenIds, ['P0-SCREEN-046']);
      assert.deepEqual(row.proposedScreenIds, []);
    } else {
      assert.deepEqual(row.selectedScreenIds, []);
      assert.deepEqual(row.proposedScreenIds, [proposal.id]);
    }
    assert.equal(row.pairedInstalledAcceptedGateCount, 0);
  }
});
