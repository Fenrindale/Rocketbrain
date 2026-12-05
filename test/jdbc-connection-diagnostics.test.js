'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { createJdbcConnectionDiagnostics } = require('../src/db/jdbc-connection-diagnostics');

test('connection summary captures only bounded status and fixed categories in memory', async () => {
  let clock = 1760000000000;
  const diagnostic = createJdbcConnectionDiagnostics({ now: () => clock });
  const key = 'source:' + randomUUID();
  diagnostic.setEnabled(key, true);
  const secret = 'private-password-and-url';
  const error = Object.assign(Error(secret), { code: secret });
  await assert.rejects(diagnostic.capture(key, async () => {
    clock += 31;
    throw error;
  }), cause => cause === error);
  const failed = diagnostic.last(key);
  assert.deepEqual(Object.keys(failed).sort(), ['capturedAt', 'category', 'durationMs', 'outcome']);
  assert.equal(failed.outcome, 'failed');
  assert.equal(failed.category, 'connection');
  assert.equal(failed.durationMs, 31);
  assert.equal(JSON.stringify(failed).includes(secret), false);
  assert.equal(await diagnostic.capture(key, async () => { clock += 13; return 'connected'; }), 'connected');
  assert.equal(diagnostic.last(key).outcome, 'connected');
  diagnostic.setEnabled(key, false);
  assert.equal(diagnostic.last(key), null);
  await diagnostic.capture(key, async () => { throw error; }).catch(() => {});
  assert.equal(diagnostic.last(key), null);
  assert.throws(() => diagnostic.setEnabled('source:' + secret, true));
});

test('connection summaries expire when the source scope changes or capture is reenabled', async () => {
  const diagnostic = createJdbcConnectionDiagnostics();
  const key = 'source:' + randomUUID();
  const firstScope = 'a'.repeat(64), nextScope = 'b'.repeat(64);
  diagnostic.setEnabled(key, true, firstScope);
  await diagnostic.capture(key, async () => 'first', firstScope);
  assert.equal(diagnostic.last(key, firstScope).outcome, 'connected');
  assert.equal(diagnostic.isEnabled(key, nextScope), false);
  assert.equal(diagnostic.last(key, nextScope), null);
  diagnostic.setEnabled(key, true, nextScope);
  assert.equal(diagnostic.last(key, nextScope), null);
  let release;
  const pending = diagnostic.capture(key, () => new Promise(resolve => { release = resolve; }), nextScope);
  diagnostic.setEnabled(key, false, nextScope);
  diagnostic.setEnabled(key, true, nextScope);
  release('old attempt');
  assert.equal(await pending, 'old attempt');
  assert.equal(diagnostic.last(key, nextScope), null);
  await diagnostic.capture(key, async () => 'new attempt', nextScope);
  assert.equal(diagnostic.last(key, nextScope).outcome, 'connected');
});
