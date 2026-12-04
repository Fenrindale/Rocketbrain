'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const read = file => require(path.join(root, 'docs', file));
const trace = read('workflow-screen-traceability-050.json');
const candidates = read('workflow-screen-candidates-052.json');
const latest = read('workflow-screen-candidates-068.json');
const previous = read('workflow-screen-proposals-050.json');
const selected = read('requirements-coverage-ledger-20261202-p0ScreenContracts-0001.json');
const idea = read('workflow-family-census-053-idea.json');
const datagrip = read('workflow-family-census-053-datagrip.json');

test('all unresolved workflows have family or screen candidate assignments', () => {
  const unresolved = trace.rows.filter(row => row.classification === 'missing-or-uncertain')
    .map(row => row.id).sort();
  const firstCandidates = [
    ...candidates.candidateLinks.map(row => row.workflowId),
    ...candidates.proposals.flatMap(row => row.workflowIds)
  ];
  const families = [...idea.families, ...datagrip.families];
  const laterCandidates = families.flatMap(row => row.workflowIds);
  const newFlows = ['IDEA-WF-DECLARATION-NAVIGATION-001', 'IDEA-WF-PROJECT-ANALYSIS-001'];
  assert.equal(firstCandidates.length, 18);
  assert.equal(laterCandidates.length, 141);
  assert.equal(new Set([...firstCandidates, ...laterCandidates]).size, 159);
  assert.deepEqual(latest.proposals.map(row => row.workflowId).sort(), newFlows);
  assert.equal(new Set([...firstCandidates, ...laterCandidates, ...newFlows]).size, 161);
  assert.deepEqual(trace.rows.find(row => row.id === 'IDEA-WF-DECLARATION-NAVIGATION-001').selectedScreenIds,
    ['P0-SCREEN-046']);
  const assigned = new Set([...firstCandidates, ...laterCandidates, 'IDEA-WF-PROJECT-ANALYSIS-001']);
  assert.equal(assigned.size, 160);
  for (const id of unresolved) assert.ok(assigned.has(id), id);
  assert.equal(idea.families.length, 53);
  assert.equal(datagrip.families.length, 10);
  assert.equal(laterCandidates.filter(id => id.startsWith('IDEA-')).length, 105);
  assert.equal(laterCandidates.filter(id => id.startsWith('DG-')).length, 36);
});

test('family grouping does not confer screen coverage or installed acceptance', () => {
  const knownScreens = new Set([
    ...selected.items.map(row => row.id),
    ...previous.proposals.map(row => row.id),
    ...candidates.proposals.map(row => row.id)
  ]);
  const allowed = new Set(['selected-extension', 'prior-candidate-extension',
    'new-screen-candidate', 'non-screen-contract']);
  for (const ledger of [idea, datagrip]) {
    assert.equal(ledger.status, 'candidate-family-mapping-only');
    for (const family of ledger.families) {
      assert.ok(family.workflowIds.length > 0, family.id);
      assert.ok(allowed.has(family.contractRoute), family.id);
      assert.equal(family.pairedInstalled, 'not-observed', family.id);
      for (const id of family.relatedScreenIds) assert.ok(knownScreens.has(id), `${family.id}: ${id}`);
    }
  }
  assert.equal(trace.counts.screenCovered, 22);
  assert.equal(trace.counts.sourceOnly, 24);
  assert.equal(trace.counts.missingOrUncertain, 138);
});
