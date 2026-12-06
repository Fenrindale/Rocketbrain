'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const ledger = JSON.parse(fs.readFileSync(path.join(root, 'docs/idea-user-screenshot-layout-acceptance-139.json'), 'utf8'));
assert.deepEqual(ledger.reference.size, [1918, 1030]);
assert.deepEqual(ledger.historicalRocketbrain.size, [1918, 1027]);
assert.equal(ledger.canonicalScreenDenominatorIncrease, 0);
assert.equal(ledger.pairedInstalledAccepted, 0);
assert.equal(ledger.rows.length, 21);

const ids = new Set();
for (const row of ledger.rows) {
  assert.match(row.id, /^IDEA-SHOT-139-\d{3}$/u);
  assert.ok(!ids.has(row.id), `Duplicate row: ${row.id}`);
  ids.add(row.id);
  assert.ok(row.visibleDifference && row.qualification && row.pairedCheck, `Incomplete row: ${row.id}`);
  for (const [box, size] of [[row.referenceBox, ledger.reference.size],
    [row.historicalRocketbrainBox, ledger.historicalRocketbrain.size]]) {
    if (box === null) continue;
    assert.ok(Array.isArray(box) && box.length === 4 && box.every(Number.isInteger) &&
      box[0] >= 0 && box[1] >= 0 && box[0] < box[2] && box[1] < box[3] &&
      box[2] <= size[0] && box[3] <= size[1], `Invalid box: ${row.id}`);
  }
  const file = path.resolve(root, row.sourcePath);
  assert.ok(path.relative(root, file) && !path.relative(root, file).startsWith('..' + path.sep),
    `Source outside repository: ${row.id}`);
  assert.ok(fs.readFileSync(file, 'utf8').includes(row.sourceAnchor), `Drifted source: ${row.id}`);
}

console.log(`${ledger.rows.length} screenshot rows, unique IDs, bounded coordinates and 0.138 source anchors verified; installed acceptance remains 0.`);
