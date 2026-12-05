'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const script = path.resolve(__dirname, '../scripts/plan-paired-screen-gates.js');
function run(...args) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
}

test('canonical P0 queue covers every selected screen and all seven gates without claiming installed acceptance', () => {
  const result = run('--all');
  assert.equal(result.status, 0, result.stderr);
  const queue = JSON.parse(result.stdout);
  assert.equal(queue.summary.selectedScreens, 46);
  assert.equal(queue.summary.selectedGateContracts, 322);
  assert.equal(queue.gates.length, 322);
  assert.equal(queue.summary.pairedObserved, 0);
  assert.equal(queue.summary.pendingPairedReview, 322);
  const keys = new Set(queue.gates.map(row => `${row.screenId}|${row.gate}`));
  assert.equal(keys.size, 322, 'a duplicate gate could hide an unvisited screen branch');
  assert.ok(queue.gates.every(row => row.requiresManualActionAndVisualReview === true));
});

test('Ctrl-click screen produces its actual seven acceptance branches and no synthetic input proof', () => {
  const result = run('--screen', 'P0-SCREEN-046');
  assert.equal(result.status, 0, result.stderr);
  const queue = JSON.parse(result.stdout);
  assert.equal(queue.gates.length, 7);
  assert.ok(queue.gates.every(row => row.product === 'idea' &&
    row.current.pairedSameConditions === 'not-observed'));
  assert.match(queue.gates.find(row => row.gate === 'entryPoint').criterion, /Ctrl\+호버.*Ctrl\+B/);
  assert.match(queue.gates.find(row => row.gate === 'dialogOrPopup').criterion, /선언 미리보기/);
});

test('DataGrip filter keeps its screen gates separate from IDEA and from provider contracts', () => {
  const result = run('--product', 'datagrip', '--all');
  assert.equal(result.status, 0, result.stderr);
  const queue = JSON.parse(result.stdout);
  assert.equal(queue.summary.selectedScreens, 16);
  assert.equal(queue.summary.selectedGateContracts, 112);
  assert.ok(queue.gates.every(row => row.product === 'datagrip'));
  assert.equal(queue.gates.filter(row => row.screenId === 'P0-SCREEN-004').length, 7);
});

test('unknown IDs and gate names fail instead of silently dropping acceptance work', () => {
  for (const args of [['--screen', 'P0-SCREEN-999'], ['--gate', 'looksFine'],
    ['--product', 'datagrip', '--screen', 'P0-SCREEN-046']]) {
    const result = run(...args);
    assert.notEqual(result.status, 0);
    assert.equal(result.stdout, '');
  }
});
