'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const canonical = require('../docs/requirements-coverage-ledger-20261202-p0ScreenContracts-0001.json');
const index = require('../docs/p0-original-evidence-index-054.json');

test('native observation index matches all canonical P0 screen IDs and products', () => {
  assert.equal(index.schemaVersion, 1);
  assert.equal(index.screens.length, canonical.items.length);
  assert.deepEqual(
    index.screens.map(({ id, product }) => ({ id, product })),
    canonical.items.map(({ id, product }) => ({ id, product }))
  );
  assert.match(index.rawCaptureVerification, /not an exhaustive raw-artifact audit/);
});

test('each observation has a tracked document and narrow scope without claiming parity', () => {
  let ideaObservations = 0;
  let dataGripObservations = 0;
  for (const screen of index.screens) {
    assert.equal(screen.pairedInstalled, false, screen.id);
    assert.ok(Array.isArray(screen.observations), screen.id);
    const seen = new Set();
    for (const observation of screen.observations) {
      assert.match(observation.document, /^docs\/[a-z0-9][a-z0-9-]*\.md$/);
      assert.ok(!seen.has(observation.document), `${screen.id}: duplicate document`);
      seen.add(observation.document);
      assert.ok(fs.existsSync(path.join(root, observation.document)), observation.document);
      assert.ok(typeof observation.scope === 'string' && observation.scope.length > 30,
        `${screen.id}: missing observed scope`);
      if (screen.product === 'IntelliJ IDEA') ideaObservations++;
      else dataGripObservations++;
    }
  }
  assert.ok(ideaObservations > 0);
  assert.ok(dataGripObservations > 0);
});
