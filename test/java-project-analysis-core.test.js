'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { createProjectAnalysisMonitor, percentage } = require('../src/java/project-analysis-core');

test('project analysis reports scanning, analysis and readiness without leaking task text', () => {
  const history = [];
  const monitor = createProjectAnalysisMonitor(snapshot => history.push(snapshot));
  assert.equal(monitor.snapshot().phase, 'idle');
  monitor.begin();
  monitor.progress({ task: 'Scanning C:\\private\\secret.java', workDone: 3, totalWork: 10,
    subTask: 'token=hidden' });
  assert.deepEqual({ phase: monitor.snapshot().phase, percent: monitor.snapshot().percent },
    { phase: 'scanning', percent: 30 });
  monitor.progress({ task: 'Analyzing project C:\\private\\secret.java', percentage: 72 });
  assert.equal(monitor.snapshot().phase, 'analyzing');
  assert.equal(monitor.snapshot().percent, 72);
  monitor.ready();
  assert.equal(monitor.snapshot().phase, 'ready');
  assert.equal(monitor.snapshot().active, false);
  assert.ok(history.every(item => !JSON.stringify(item).includes('private') &&
    !JSON.stringify(item).includes('token=hidden')));
});

test('scanning and analysis cannot be cancelled; unsupported pause is never offered', () => {
  const monitor = createProjectAnalysisMonitor();
  monitor.begin();
  monitor.progress({ task: 'Scanning files', complete: true });
  assert.equal(monitor.snapshot().phase, 'analyzing');
  assert.equal(monitor.snapshot().canPause, false);
  assert.equal(monitor.snapshot().canCancel, false);
  monitor.progress({ task: 'Indexing Java workspace', complete: true });
  assert.equal(monitor.snapshot().phase, 'ready');
  monitor.progress({ task: 'Another IDE task', percentage: 55 });
  assert.equal(monitor.snapshot().phase, 'ready');
  monitor.stop();
  assert.equal(monitor.snapshot().phase, 'idle');
});

test('progress numbers are bounded and a new analysis generation replaces stale state', () => {
  assert.equal(percentage({ workDone: 1, totalWork: 0 }), null);
  assert.equal(percentage({ workDone: 12, totalWork: 10 }), null);
  assert.equal(percentage({ percentage: 100.1 }), null);
  assert.equal(percentage({ percent: 32.9 }), 32);
  const monitor = createProjectAnalysisMonitor();
  monitor.begin();
  const initial = monitor.snapshot().generation;
  monitor.fail();
  monitor.begin();
  assert.equal(monitor.snapshot().generation, initial + 1);
  assert.equal(monitor.snapshot().percent, null);
});
