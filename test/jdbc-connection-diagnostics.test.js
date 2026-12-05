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
