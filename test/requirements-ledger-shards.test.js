'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

test('a ledger larger than one MiB round-trips through bounded shards', async () => {
  const { assembleRequirementsLedger, buildRequirementsArtifacts,
    buildRequirementsLedger } = await import('../scripts/build-requirements-coverage-ledger.mjs');
  const source = buildRequirementsLedger();
  const enlarged = {
    ...source,
    baselineFeatures: Array.from({ length: 3 }, (_, copy) => source.baselineFeatures.map((row) => ({
      ...row, id: `${row.id}-${copy}`,
    }))).flat(),
  };
  enlarged.baselineFeatures[0] = structuredClone(enlarged.baselineFeatures[0]);
  enlarged.baselineFeatures[0].currentVerification.referenceInstalled.entryPoint = 'observed';
  enlarged.baselineFeatures[0].currentEvidence = { referenceInstalled: { entryPoint: {
    version: 'fixture-version', fixtureId: 'fixture-1', recordPath: 'test/evidence.json',
  } } };
  assert.ok(Buffer.byteLength(JSON.stringify(enlarged), 'utf8') > 1024 * 1024);
  const artifacts = buildRequirementsArtifacts(enlarged);
  assert.ok(artifacts.manifest.sections.baselineFeatures.shards.length > 1);
  const byPath = new Map(artifacts.files.map((file) => [file.path, file.content]));
  for (const file of artifacts.files) {
    assert.ok(Buffer.byteLength(file.content, 'utf8') <= 1024 * 1024, file.path);
  }
  assert.deepEqual(assembleRequirementsLedger(artifacts.manifest, (name) => byPath.get(name)),
    enlarged);

  const first = artifacts.manifest.sections.baselineFeatures.shards[0].path;
  const original = byPath.get(first);
  byPath.set(first, original.replace('baselineFeatures', 'changedFeatures'));
  assert.throws(() => assembleRequirementsLedger(artifacts.manifest, (name) => byPath.get(name)),
    /checksum mismatch/);
});
