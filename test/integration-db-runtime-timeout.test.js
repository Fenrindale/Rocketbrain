'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { runProcess } = require('../scripts/integration-db-runtime');

test('owned fixture helper accepts a bounded per-call timeout with normal spawn options', async () => {
  const output = await runProcess(process.execPath, ['-e', 'process.stdout.write("fixture-ready")'],
    { cwd: __dirname, timeoutMs: 10000 });
  assert.equal(output, 'fixture-ready');
});

test('owned fixture helper ends an overdue process and rejects an unbounded override', async () => {
  await assert.rejects(runProcess(process.execPath, ['-e', 'setInterval(() => {}, 1000)'],
    { timeoutMs: 50 }), /Fixture helper timed out/);
  assert.throws(() => runProcess(process.execPath, ['-e', ''], { timeoutMs: 180001 }),
    /bounded fixture helper timeout/);
});
