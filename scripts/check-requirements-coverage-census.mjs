import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildRequirementsLedger, expandRequirementsLedger,
  serializeRequirementsLedger } from './build-requirements-coverage-ledger.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const filename = 'docs/requirements-coverage-ledger-20261202.json';
const actualText = fs.readFileSync(path.join(root, filename), 'utf8');
const generated = buildRequirementsLedger();
assert.equal(actualText, serializeRequirementsLedger(generated), 'Generated coverage ledger is stale');

const ledger = expandRequirementsLedger(JSON.parse(actualText));
const gateKeys = [
  'entryPoint', 'enabledConditions', 'dialogOrPopup', 'inputAndCancel',
  'errorOutcome', 'successOutcome', 'restartOrPersistence',
];
assert.deepEqual(ledger.gateKeys, gateKeys);
assert.equal(ledger.baselineFeatures.length, 216);
assert.equal(ledger.workflowGroups.filter((row) => row.unit === 'existing-supplemental-workflow-group').length, 6);
assert.equal(ledger.workflowGroups.filter((row) => row.unit === 'new-workflow-group'
  && row.product === 'IntelliJ IDEA').length, 124);
assert.equal(ledger.workflowGroups.filter((row) => row.unit === 'new-workflow-group'
  && row.product === 'DataGrip').length, 42);
assert.equal(ledger.workflowGroups.length, 172);
assert.equal(ledger.mergedAliases.length, 10);
assert.equal(ledger.p0ScreenContracts.length, 25);
assert.equal(ledger.counts.p0ScreenGateContracts, 175);
assert.equal(ledger.counts.heterogeneousRequirementUnits, 413);
assert.equal(ledger.counts.baselineDetailedContractsPending, 216);
assert.equal(ledger.counts.supplementalDetailedContractsPending, 6);

const all = [...ledger.baselineFeatures, ...ledger.workflowGroups, ...ledger.p0ScreenContracts];
const canonicalIds = new Set(all.map((row) => row.id));
assert.equal(canonicalIds.size, all.length, 'Canonical IDs must be unique across units');
const aliasIds = new Set(ledger.mergedAliases.map((row) => row.id));
assert.equal(aliasIds.size, 10, 'Merged candidate IDs must be unique');
for (const alias of ledger.mergedAliases) {
  assert.ok(!canonicalIds.has(alias.id), `${alias.id} was counted twice`);
  assert.ok(canonicalIds.has(alias.canonicalWorkflowId), `${alias.id} has no canonical workflow`);
}
for (const row of all) {
  for (const channel of ['referenceInstalled', 'rocketbrainInstalled', 'pairedSameConditions']) {
    assert.deepEqual(Object.keys(row.currentVerification[channel]), gateKeys, `${row.id} gate keys for ${channel}`);
    for (const key of gateKeys) {
      const state = row.currentVerification[channel][key];
      assert.ok(['not-observed', 'observed', 'failed', 'blocked', 'not-applicable'].includes(state),
        `${row.id}/${channel}/${key} has invalid state ${state}`);
      const evidence = row.currentEvidence?.[channel]?.[key];
      if (state !== 'not-observed') {
        assert.ok(evidence, `${row.id}/${channel}/${key} has no evidence`);
        for (const field of ['version', 'fixtureId', 'recordPath']) {
          assert.ok(typeof evidence[field] === 'string' && evidence[field].trim(),
            `${row.id}/${channel}/${key} lacks ${field}`);
        }
      } else {
        assert.equal(evidence, undefined, `${row.id}/${channel}/${key} has evidence without observation`);
      }
    }
  }
  for (const gate of gateKeys) {
    const paired = row.currentVerification.pairedSameConditions[gate];
    if (paired !== 'observed' && paired !== 'failed') continue;
    assert.equal(row.currentVerification.referenceInstalled[gate], 'observed',
      `${row.id}/${gate} paired result lacks observed reference`);
    assert.ok(['observed', 'failed'].includes(row.currentVerification.rocketbrainInstalled[gate]),
      `${row.id}/${gate} paired result lacks Rocketbrain attempt`);
    if (paired === 'observed') assert.equal(row.currentVerification.rocketbrainInstalled[gate], 'observed');
    assert.equal(new Set(['referenceInstalled', 'rocketbrainInstalled', 'pairedSameConditions']
      .map((channel) => row.currentEvidence[channel][gate].fixtureId)).size, 1,
    `${row.id}/${gate} paired results used different fixtures`);
  }
  assert.deepEqual(Object.keys(row.acceptance), gateKeys, `${row.id} has no seven-gate contract state`);
  if (row.unit === 'baseline-feature' || row.unit === 'existing-supplemental-workflow-group') {
    assert.ok(gateKeys.every((gate) => row.acceptance[gate] === 'pending-detailed-contract'),
      `${row.id} falsely presents a generic historical sentence as detailed acceptance`);
  } else {
    assert.ok(gateKeys.every((gate) => row.acceptance[gate] !== 'pending-detailed-contract'),
      `${row.id} has an incomplete detailed acceptance contract`);
    }
  assert.ok(row.provenance?.sourceFile, `${row.id} has no source provenance`);
}
const originalMatrix = JSON.parse(fs.readFileSync(path.join(root,
  'research/feature-matrix/feature-matrix.json'), 'utf8'));
assert.deepEqual(ledger.baselineFeatures.map((row) => row.id),
  originalMatrix.features.map((row) => row.id), 'Original 216 IDs and order must be preserved');
for (const row of ledger.p0ScreenContracts) {
  assert.deepEqual(Object.keys(row.acceptance), gateKeys, `${row.id} has incomplete screen contract`);
  assert.ok(row.provenance.officialUrls.length > 0, `${row.id} needs official source URL`);
  for (const id of row.relatedBaselineFeatureIds) {
    assert.ok(canonicalIds.has(id), `${row.id} points to nonexistent baseline ID ${id}`);
  }
}

const candidateSource = JSON.parse(fs.readFileSync(path.join(root,
  'docs/idea-official-gap-triage-20261202.json'), 'utf8'));
const sourceCandidateIds = new Set(candidateSource.candidates.map((row) => row.id));
const ledgerCandidateIds = new Set([
  ...ledger.workflowGroups.filter((row) => row.id.startsWith('IDEA-OFFICIAL-GAP-')).map((row) => row.id),
  ...aliasIds,
]);
assert.equal(sourceCandidateIds.size, 134);
assert.deepEqual([...ledgerCandidateIds].sort(), [...sourceCandidateIds].sort(),
  'Every official IDEA candidate must be independent or explicitly merged');
for (const row of ledger.workflowGroups.filter((row) => row.id.startsWith('IDEA-OFFICIAL-GAP-')
  || row.id.startsWith('DG-NEW-') || row.id.startsWith('DG-CAND-'))) {
  assert.deepEqual(Object.keys(row.acceptance), gateKeys, `${row.id} has incomplete acceptance`);
}

const providerMatrix = ledger.providerApplicability;
assert.deepEqual(providerMatrix.stages, ['connection', 'explorer', 'query', 'grid']);
assert.equal(providerMatrix.providers.length, 51);
assert.equal(new Set(providerMatrix.providers.map((row) => row.provider)).size, 51);
const cells = providerMatrix.providers.flatMap((row) => Object.values(row.stages));
assert.equal(cells.length, 204);
assert.equal(cells.filter((cell) => cell.referenceApplicability === 'documented-applicable').length, 57);
assert.equal(cells.filter((cell) => cell.referenceApplicability === 'undetermined').length, 147);
for (const provider of providerMatrix.providers) {
  assert.deepEqual(Object.keys(provider.stages), providerMatrix.stages, `${provider.provider} stage coverage`);
  assert.ok(provider.officialUrl.startsWith('https://www.jetbrains.com/help/datagrip/'),
    `${provider.provider} lacks official provenance`);
  for (const cell of Object.values(provider.stages)) {
    for (const channel of ['referenceInstalled', 'rocketbrainInstalled', 'pairedSameConditions']) {
      assert.ok(['not-observed', 'observed', 'failed', 'blocked', 'not-applicable'].includes(cell[channel]),
        `${provider.provider} has invalid ${channel} state`);
      const evidence = cell.currentEvidence?.[channel];
      if (cell[channel] === 'not-observed') {
        assert.equal(evidence, undefined);
      } else {
        for (const field of ['version', 'fixtureId', 'recordPath']) {
          assert.ok(typeof evidence?.[field] === 'string' && evidence[field].trim(),
            `${provider.provider} ${channel} lacks ${field}`);
        }
      }
    }
    if (['observed', 'failed'].includes(cell.pairedSameConditions)) {
      assert.equal(cell.referenceInstalled, 'observed');
      assert.ok(['observed', 'failed'].includes(cell.rocketbrainInstalled));
      if (cell.pairedSameConditions === 'observed') assert.equal(cell.rocketbrainInstalled, 'observed');
      assert.equal(new Set(['referenceInstalled', 'rocketbrainInstalled', 'pairedSameConditions']
        .map((channel) => cell.currentEvidence[channel].fixtureId)).size, 1);
    }
  }
}
const observedCount = (channel) => all.reduce((total, row) => total + gateKeys
  .filter((key) => row.currentVerification[channel][key] === 'observed').length, 0);
assert.equal(ledger.counts.currentReferenceObservedGateCells, observedCount('referenceInstalled'));
assert.equal(ledger.counts.currentRocketbrainObservedGateCells, observedCount('rocketbrainInstalled'));
assert.equal(ledger.counts.currentPairedObservedGateCells, observedCount('pairedSameConditions'));
const overlay = JSON.parse(fs.readFileSync(path.join(root,
  'docs/requirements-observations-20261202.json'), 'utf8'));
assert.equal(ledger.counts.appliedObservationRecords, overlay.observations.length);
assert.equal(ledger.counts.appliedProviderObservationRecords, overlay.providerObservations.length);

console.log('Requirements census valid: 216 baseline features; 172 distinct workflow groups; '
  + '25 P0 screen overlays; 10 merged aliases; 51 providers × 4 stages. '
  + `Current installed paired gate observations: ${observedCount('pairedSameConditions')}.`);
