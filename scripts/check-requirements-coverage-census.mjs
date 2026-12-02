import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assembleRequirementsLedger, buildRequirementsArtifacts,
  buildRequirementsLedger } from './build-requirements-coverage-ledger.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const filename = 'docs/requirements-coverage-ledger-20261202.json';
const generated = buildRequirementsLedger();
const artifacts = buildRequirementsArtifacts(generated);
const expectedPaths = new Set(artifacts.files.map((file) => file.path));
for (const file of artifacts.files) {
  const absolute = path.join(root, file.path);
  assert.ok(fs.existsSync(absolute), `${file.path} is missing`);
  const content = fs.readFileSync(absolute, 'utf8');
  assert.ok(content === file.content, `${file.path} is stale`);
  assert.ok(Buffer.byteLength(content, 'utf8') <= 1024 * 1024,
    `${file.path} exceeds the publication limit`);
}
const existingShards = fs.readdirSync(path.join(root, 'docs'))
  .filter((name) => /^requirements-coverage-ledger-20261202-(?:baselineFeatures|workflowGroups|mergedAliases|p0ScreenContracts|providerApplicability)-\d{4}\.json$/.test(name))
  .map((name) => `docs/${name}`);
assert.deepEqual(existingShards.filter((name) => !expectedPaths.has(name)), [],
  'Orphaned requirements shards are present');
const manifest = JSON.parse(fs.readFileSync(path.join(root, filename), 'utf8'));
const ledger = assembleRequirementsLedger(manifest,
  (shard) => fs.readFileSync(path.join(root, shard), 'utf8'));
assert.deepEqual(ledger, generated, 'Shards do not reconstruct the source ledger');
const gateKeys = [
  'entryPoint', 'enabledConditions', 'dialogOrPopup', 'inputAndCancel',
  'errorOutcome', 'successOutcome', 'restartOrPersistence',
];
assert.deepEqual(ledger.gateKeys, gateKeys);
assert.equal(ledger.baselineFeatures.length, 216);
assert.equal(ledger.workflowGroups.filter((row) => row.unit === 'existing-supplemental-workflow-group').length, 7);
assert.equal(ledger.workflowGroups.filter((row) => row.unit === 'new-workflow-group'
  && row.product === 'IntelliJ IDEA').length, 124);
assert.equal(ledger.workflowGroups.filter((row) => row.unit === 'new-workflow-group'
  && row.product === 'DataGrip').length, 42);
assert.equal(ledger.workflowGroups.length, 173);
assert.equal(ledger.mergedAliases.length, 10);
assert.equal(ledger.p0ScreenContracts.length, 25);
assert.equal(ledger.counts.p0ScreenGateContracts, 175);
assert.equal(ledger.counts.heterogeneousRequirementUnits, 414);
assert.equal(ledger.counts.baselineDetailedContractsDocumented
  + ledger.counts.baselineDetailedContractsPending, 216);
assert.equal(ledger.counts.supplementalDetailedContractsDocumented
  + ledger.counts.supplementalDetailedContractsPending, 7);
assert.equal(ledger.counts.baselineDetailedContractsDocumented,
  ledger.baselineFeatures.filter((row) => row.detailedContractState
    === 'documented-acceptance-pending-installed-comparison').length);
assert.equal(ledger.counts.supplementalDetailedContractsDocumented,
  ledger.workflowGroups.filter((row) => row.unit === 'existing-supplemental-workflow-group'
    && row.detailedContractState === 'documented-acceptance-pending-installed-comparison').length);
assert.equal(ledger.counts.baselineDetailedContractsPending,
  ledger.baselineFeatures.filter((row) => row.detailedContractState === 'pending-detailed-contract').length);
assert.equal(ledger.counts.supplementalDetailedContractsPending,
  ledger.workflowGroups.filter((row) => row.unit === 'existing-supplemental-workflow-group'
    && row.detailedContractState === 'pending-detailed-contract').length);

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
    if (row.detailedContractState === 'pending-detailed-contract') {
      assert.ok(gateKeys.every((gate) => row.acceptance[gate] === 'pending-detailed-contract'),
        `${row.id} falsely presents a generic historical sentence as detailed acceptance`);
      assert.equal(row.provenance.detailedContractFile, null);
    } else {
      assert.equal(row.detailedContractState, 'documented-acceptance-pending-installed-comparison');
      assert.ok(gateKeys.every((gate) => typeof row.acceptance[gate] === 'string'
        && row.acceptance[gate].trim() && row.acceptance[gate] !== 'pending-detailed-contract'),
      `${row.id} has an incomplete detailed acceptance contract`);
      assert.ok(row.provenance.detailedContractFile,
        `${row.id} has no detailed contract source`);
      assert.ok(row.provenance.detailedContractOfficialUrls.length,
        `${row.id} has no detailed contract official URL`);
    }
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
assert.equal(cells.filter((cell) => cell.referenceApplicability === 'documented-applicable').length, 138);
assert.equal(cells.filter((cell) => cell.referenceApplicability === 'undetermined').length, 66);
const providerEvidence = JSON.parse(fs.readFileSync(path.join(root,
  'docs/datagrip-provider-stage-evidence-20261202.json'), 'utf8'));
const evidenceKeys = new Set(providerEvidence.evidence.flatMap((record) =>
  record.providers.map((provider) => `${provider}/${record.stage}`)));
const articleScan = JSON.parse(fs.readFileSync(path.join(root,
  'docs/datagrip-provider-article-scan-20261203.json'), 'utf8'));
assert.equal(articleScan.records.length, 29);
for (const record of articleScan.records) {
  for (const stage of ['explorer', 'query', 'grid']) {
    evidenceKeys.add(`${record.provider}/${stage}`);
  }
}
assert.equal(evidenceKeys.size, 87);
assert.equal(ledger.counts.providerDirectEvidenceCells, evidenceKeys.size);
for (const provider of providerMatrix.providers) {
  assert.deepEqual(Object.keys(provider.stages), providerMatrix.stages, `${provider.provider} stage coverage`);
  assert.ok(provider.officialUrl.startsWith('https://www.jetbrains.com/help/datagrip/'),
    `${provider.provider} lacks official provenance`);
  for (const [stage, cell] of Object.entries(provider.stages)) {
    const direct = evidenceKeys.has(`${provider.provider}/${stage}`);
    assert.equal(Boolean(cell.directOfficialEvidence), direct,
      `${provider.provider}/${stage} direct source attribution`);
    if (direct) {
      assert.equal(cell.applicabilityBasis, 'direct-2026.3-provider-stage-article');
      assert.equal(cell.referenceApplicability, 'documented-applicable');
    }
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

console.log('Requirements census valid: 216 baseline features; 173 distinct workflow groups; '
  + '25 P0 screen overlays; 10 merged aliases; 51 providers × 4 stages. '
  + `Current installed paired gate observations: ${observedCount('pairedSameConditions')}.`);
