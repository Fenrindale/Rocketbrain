'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createProjectAnalysisMonitor } = require('../src/db/project-analysis-core');

function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

test('DataGrip analysis scans before a pausable parsing phase and resumes at the next file boundary', async () => {
  const scanning = deferred(), first = deferred();
  const processed = [], changes = [];
  const monitor = createProjectAnalysisMonitor({
    async inventory() { await scanning.promise; return { items: ['first.sql', 'second.sql'] }; },
    async analyze(file) { processed.push(file); if (file === 'first.sql') await first.promise;
      return { statements: 2 }; },
    onChange: state => changes.push(state)
  });
  const run = monitor.start();
  assert.equal(monitor.snapshot().phase, 'scanning');
  assert.equal(monitor.pause(), false, 'file discovery must not be paused');
  scanning.resolve();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(monitor.snapshot().phase, 'analyzing');
  assert.equal(monitor.pause(), true);
  assert.equal(monitor.snapshot().canResume, true);
  assert.equal(monitor.snapshot().canCancel, false);
  first.resolve();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(processed, ['first.sql']);
  assert.equal(monitor.snapshot().phase, 'paused');
  assert.equal(monitor.snapshot().percent, 50);
  assert.equal(monitor.resume(), true);
  await run;
  assert.deepEqual(processed, ['first.sql', 'second.sql']);
  assert.deepEqual([monitor.snapshot().phase, monitor.snapshot().analyzedFiles,
    monitor.snapshot().statements], ['ready', 2, 4]);
  assert.ok(changes.some(row => row.phase === 'paused'));
  monitor.dispose();
});

test('restart supersedes a paused run and stale work never completes the new generation', async () => {
  let rounds = 0;
  const gate = deferred();
  const completed = [];
  const monitor = createProjectAnalysisMonitor({
    async inventory() { return { items: [++rounds] }; },
    async analyze(item) { if (item === 1) await gate.promise; return { statements: item }; },
    onComplete(rows, state) { completed.push({ rows, generation: state.generation }); }
  });
  const old = monitor.start();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(monitor.pause(), true);
  const next = monitor.start();
  gate.resolve();
  await Promise.all([old, next]);
  assert.equal(monitor.snapshot().generation, 2);
  assert.equal(monitor.snapshot().statements, 2);
  assert.equal(monitor.snapshot().phase, 'ready');
  assert.equal(completed.length, 1);
  monitor.dispose();
});

test('file limits and parser errors remain incomplete without exposing source details in status', async () => {
  const monitor = createProjectAnalysisMonitor({
    async inventory() { return { items: ['secret-path.sql', 'good.sql'], limited: true }; },
    async analyze(file) { if (file === 'secret-path.sql') throw Error('private token');
      return { statements: 1 }; }
  });
  await monitor.start();
  assert.equal(monitor.snapshot().phase, 'limited');
  assert.equal(monitor.snapshot().skippedFiles, 1);
  assert.doesNotMatch(JSON.stringify(monitor.snapshot()), /secret-path|private token/);
  monitor.dispose();
});
