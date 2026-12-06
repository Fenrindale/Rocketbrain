'use strict';

// Checks the shape and source pointers of the clean-room P0 recheck. It does
// not assess behavior or accept an original-to-installed screen pair.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = file => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const contracts = read('docs/requirements-coverage-ledger-20261202-p0ScreenContracts-0001.json').items;
const first = read('docs/p0-source-recheck-001-023-135.json');
const second = read('docs/p0-source-recheck-024-046-135.json');
const rows = [...first.rows, ...second.rows];
const contractById = new Map(contracts.map(row => [row.id, row]));
const firstGateNames = ['entry', 'enablement', 'surface', 'inputCancel', 'error', 'success', 'restart'];
const secondGateNames = ['entryPoint', 'enabledConditions', 'dialogOrPopup', 'inputAndCancel',
  'errorOutcome', 'successOutcome', 'restartOrPersistence'];
const sourceStates = new Set(['bounded', 'partial', 'absent', 'host']);

assert.equal(contracts.length, 46, 'the frozen P0 contract must have 46 screens');
assert.equal(rows.length, 46, 'the source recheck must cover all 46 P0 screens');
assert.equal(new Set(rows.map(row => row.id)).size, 46, 'screen IDs must be unique');
assert.equal(first.rows.length, 23);
assert.equal(second.rows.length, 23);

function checkSourcePointer(pointer, id, stage) {
  assert.ok(pointer && typeof pointer === 'object', `${id}: ${stage} pointer is missing`);
  const file = pointer.file || pointer.path;
  assert.match(file, /^(?:(?:src|desktop|scripts|docs)\/|package\.json$)/u,
    `${id}: ${stage} path is not a public source path`);
  assert.equal(typeof pointer.symbol, 'string', `${id}: ${stage} symbol is missing`);
  assert.ok(pointer.symbol.length > 0, `${id}: ${stage} symbol is empty`);
  const absolute = path.join(root, file);
  assert.ok(fs.existsSync(absolute), `${id}: ${stage} file does not exist: ${file}`);
  assert.ok(fs.readFileSync(absolute, 'utf8').includes(pointer.symbol),
    `${id}: ${stage} symbol does not occur in ${file}: ${pointer.symbol}`);
}

for (let index = 0; index < rows.length; index++) {
  const row = rows[index];
  const expectedId = `P0-SCREEN-${String(index + 1).padStart(3, '0')}`;
  assert.equal(row.id, expectedId, 'screen rows must be in contract order');
  const contract = contractById.get(row.id);
  assert.ok(contract, `${row.id}: missing frozen contract`);
  assert.equal(row.product, contract.product, `${row.id}: product differs from contract`);
  assert.ok(['partial', 'present-bounded'].includes(row.sourceStatus),
    `${row.id}: unrecognized source status`);

  if (index < 23) {
    assert.deepEqual(Object.keys(row.sourceGates), firstGateNames, `${row.id}: seven gates differ`);
    for (const status of Object.values(row.sourceGates)) {
      assert.ok(sourceStates.has(status), `${row.id}: unrecognized gate status`);
    }
    assert.equal(row.pairedInstalled, 'not-observed', `${row.id}: paired acceptance needs input evidence`);
    assert.ok(row.nextSameInputInstalledCheck, `${row.id}: next same-input check is absent`);
    for (const stage of ['entry', 'surface', 'result']) {
      checkSourcePointer(row.source[stage], row.id, stage);
    }
  } else {
    assert.deepEqual(Object.keys(row.sevenGates), secondGateNames, `${row.id}: seven gates differ`);
    for (const [name, gate] of Object.entries(row.sevenGates)) {
      assert.equal(gate.referenceRequirement, contract.acceptance[name],
        `${row.id}/${name}: reference requirement differs from frozen contract`);
      assert.ok(sourceStates.has(gate.sourceStatus), `${row.id}/${name}: unrecognized source status`);
      assert.ok(gate.sourceFinding, `${row.id}/${name}: source finding is absent`);
      assert.equal(gate.pairedInstalled, 'not-observed',
        `${row.id}/${name}: paired acceptance needs input evidence`);
    }
    assert.ok(row.installedNextInput, `${row.id}: next same-input check is absent`);
    const pointers = ['entry', 'surface', 'result'].map(stage => row.sourceRoute[stage]);
    assert.ok(pointers.every(Boolean) || pointers.every(pointer => pointer === null),
      `${row.id}: incomplete source route`);
    pointers.forEach((pointer, position) => {
      if (pointer) checkSourcePointer(pointer, row.id, ['entry', 'surface', 'result'][position]);
    });
  }
}

const statuses = rows.reduce((counts, row) => {
  counts[row.sourceStatus] = (counts[row.sourceStatus] || 0) + 1;
  return counts;
}, {});
assert.deepEqual(statuses, { partial: 23, 'present-bounded': 23 });
console.log(JSON.stringify({ screens: rows.length, sourceStatuses: statuses,
  sourcePointerStages: rows.reduce((count, row) => count + (row.source ? 3 :
    ['entry', 'surface', 'result'].filter(stage => row.sourceRoute[stage]).length), 0),
  pairedInstalledAcceptedGates: 0, totalOriginalToInstalledGates: rows.length * 7 }));
