'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { createJdbcDriverLogCapture, supportedJdbcLogProvider } = require('../src/db/jdbc-driver-log-capture');

test('JUL capture keeps only fixed event metadata and invalidates changed profile scope', () => {
  const key = 'source:' + randomUUID(), scope = 'a'.repeat(64), changed = 'b'.repeat(64);
  const capture = createJdbcDriverLogCapture({ now: () => 1760000000000 });
  assert.equal(supportedJdbcLogProvider('org.mariadb.jdbc.Driver'), 'mariadb');
  assert.equal(supportedJdbcLogProvider('fixture.Unapproved'), null);
  capture.configure(key, scope, 'FINE');
  const input = capture.begin(key, scope, 'org.mariadb.jdbc.Driver');
  assert.equal(input.logLevel, 'FINE');
  input.onDriverLog({ provider: 'mariadb', level: 'FINE', message: 'secret-password' });
  input.onDriverLog({ provider: 'other', level: 'FINE', message: 'secret-password' });
  assert.deepEqual(capture.last(key, scope), { provider: 'mariadb', configuredLevel: 'FINE',
    events: [{ at: '2025-10-09T08:53:20.000Z', level: 'FINE' }], truncated: false });
  assert.equal(JSON.stringify(capture.last(key, scope)).includes('secret-password'), false);
  for (let index = 0; index < 140; index++) input.onDriverLog({ provider: 'mariadb', level: 'INFO' });
  assert.equal(capture.last(key, scope).events.length, 128);
  assert.equal(capture.last(key, scope).truncated, true);
  assert.equal(capture.level(key, changed), '');
  assert.equal(capture.last(key, changed), null);
  input.onDriverLog({ provider: 'mariadb', level: 'FINE' });
  assert.equal(capture.last(key, scope), null);
  assert.deepEqual(capture.begin(key, changed, 'org.mariadb.jdbc.Driver'), {});
  assert.throws(() => capture.configure(key, scope, 'ALL'));
});
