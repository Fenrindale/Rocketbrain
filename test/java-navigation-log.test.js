'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { collectDefinitionPhases } = require('./helpers/java-navigation-log.cjs');

test('Java navigation evidence retains only definition phases', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-java-phases-'));
  try {
    const folder = path.join(root, 'window1', 'exthost', 'rocketbrain-local.rocketbrain');
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, 'Rocketbrain Java.log'),
      '2026 [info] opening private-project-name\n' +
      '2026 [info] definition request; count 1; engine starting; mode java\n' +
      '2026 [info] definition unavailable; reason workspace-untrusted; count 1; engine stopped; mode datagrip\n' +
      '2026 [info] URL https://private.example/token=abc\n' +
      '2026 [info] definition jdt-result; count 1; engine running; mode java\n');
    assert.deepEqual(collectDefinitionPhases(root), {
      logFiles: 1,
      events: [
        { phase: 'request', count: 1, engine: 'starting', mode: 'java' },
        { phase: 'unavailable', reason: 'workspace-untrusted', count: 1,
          engine: 'stopped', mode: 'datagrip' },
        { phase: 'jdt-result', count: 1, engine: 'running', mode: 'java' }
      ]
    });
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('a missing log is distinct from a log with no definition request', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-java-phases-'));
  try {
    assert.deepEqual(collectDefinitionPhases(root), { logFiles: 0, events: [] });
    fs.writeFileSync(path.join(root, 'Rocketbrain Java.log'), '2026 [info] stopped: Java server is stopped.\n');
    assert.deepEqual(collectDefinitionPhases(root), { logFiles: 1, events: [] });
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
