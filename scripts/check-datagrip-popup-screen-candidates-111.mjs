import assert from 'node:assert/strict';
import fs from 'node:fs';

const base = new URL('../', import.meta.url);
const read = relative => JSON.parse(fs.readFileSync(new URL(relative, base), 'utf8'));
const proposed = read('docs/datagrip-popup-screen-candidates-111.json');
const canonical = read('docs/requirements-coverage-ledger-20261202.json');
const candidates = read('docs/official-candidate-reconciliation-132.json');
const selected = read('docs/requirements-coverage-ledger-20261202-p0ScreenContracts-0001.json');
const gateKeys = ['entryPoint', 'enabledConditions', 'dialogOrPopup', 'inputAndCancel',
  'errorOutcome', 'successOutcome', 'restartOrPersistence'];
const expected = [
  ['DG-SCREEN-111-SEARCH-EVERYWHERE', 'DG-REQ-CAND-113-SEARCH-EVERYWHERE', 'P0-SCREEN-020'],
  ['DG-SCREEN-111-SQL-CODE-INFO', 'DG-REQ-CAND-113-CODE-INFO-POPUPS', 'P0-SCREEN-009']
];

assert.equal(proposed.schemaVersion, 1);
assert.deepEqual(proposed.gateKeys, gateKeys);
assert.equal(proposed.screens.length, 2);
assert.deepEqual(proposed.screens.map(item => [item.id, item.linkedOfficialCandidateId,
  item.adjacentButNotSubstitutingP0Ids[0]]), expected);
const canonicalCount = canonical.ledgerMetadata.counts;
assert.equal(canonicalCount.p0ScreenAcceptanceOverlays, 46);
assert.equal(canonicalCount.p0ScreenGateContracts, 322);
assert.equal(selected.items.length, 46);
assert.equal(candidates.counts.sourceCandidateIds, 175);
assert.deepEqual(proposed.canonicalBoundary, {
  existingSelectedP0Screens: 46,
  existingSelectedP0Gates: 322,
  existingSelectedP0PairedAccepted: 0,
  officialCandidateIds: 175,
  promotedP0ScreensByThisAddendum: 0,
  promotedOfficialCandidatesByThisAddendum: 0,
  separateProposedScreens: 2,
  separateProposedGates: 14,
  separateProposedPairedAccepted: 0,
  ifBothPromotedAfterDeduplication: { selectedP0Screens: 48, selectedP0Gates: 336 }
});
for (const screen of proposed.screens) {
  assert.equal(screen.priority, 'P0-proposed');
  assert.ok(screen.officialUrls.length > 0);
  assert.ok(candidates.candidates.some(item => item.id === screen.linkedOfficialCandidateId));
  assert.ok(screen.adjacentButNotSubstitutingP0Ids.every(id => selected.items.some(item => item.id === id)));
  assert.deepEqual(Object.keys(screen.gates), gateKeys);
  for (const [key, gate] of Object.entries(screen.gates)) {
    assert.ok(gate.input.length >= 25, `${screen.id}.${key}: input`);
    assert.ok(gate.visibleResult.length >= 25, `${screen.id}.${key}: visible result`);
    assert.deepEqual(gate.state, {
      originalInstalled: 'not-observed', rocketbrainInstalled: 'not-observed', paired: 'not-accepted'
    });
  }
}
const markdown = fs.readFileSync(new URL('docs/datagrip-popup-screen-candidates-111.md', base), 'utf8');
for (const [id, candidate] of expected) {
  assert.ok(markdown.includes(id) && markdown.includes(candidate));
}
process.stdout.write('DataGrip popup screen candidates valid: 2 screens, 14 unobserved proposed gates; canonical 46/322 and 175 candidates unchanged.\n');
