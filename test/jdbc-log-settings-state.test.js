'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createJdbcLogSettingsState, STORAGE_KEY } = require('../src/db/jdbc-log-settings-state');

const key = 'source:00000000-0000-4000-8000-000000000001';
const scope = 'a'.repeat(64);

function state(initial) {
  const values = new Map(initial ? [[STORAGE_KEY, initial]] : []);
  return { values, get: name => structuredClone(values.get(name)),
    async update(name, value) { values.set(name, structuredClone(value)); } };
}

test('JDBC log settings persist only bounded choices and reopen for the current source revision', async () => {
  const storage = state();
  const first = createJdbcLogSettingsState(storage);
  await first.save(key, scope, 'FINE', true);
  assert.deepEqual(storage.values.get(STORAGE_KEY), { version: 1, entries: [
    { key, scope, level: 'FINE', captureSummary: true }
  ] });
  const reopened = createJdbcLogSettingsState(storage);
  assert.deepEqual(reopened.get(key, scope), { level: 'FINE', captureSummary: true });
  assert.equal(reopened.get(key, 'b'.repeat(64)), null);
  await reopened.save(key, scope, '', false);
  assert.deepEqual(storage.values.get(STORAGE_KEY).entries, []);
});

test('invalid stored data and failed saves cannot restore or leak JDBC configuration', async () => {
  const storage = state({ version: 1, entries: [
    { key, scope, level: 'FINE', captureSummary: true, jdbcUrl: 'jdbc:private', password: 'private' },
    { key: 'source:invalid', scope, level: 'FINEST', captureSummary: true },
    { key: 'source:00000000-0000-4000-8000-000000000002', scope,
      level: 'ALL', captureSummary: true }
  ] });
  const settings = createJdbcLogSettingsState(storage);
  assert.deepEqual(settings.get(key, scope), { level: 'FINE', captureSummary: true });
  const originalUpdate = storage.update;
  storage.update = async () => { throw Error('password=private'); };
  await assert.rejects(settings.save(key, scope, 'INFO', false),
    /^Error: Could not save JDBC log settings\. Try again\.$/u);
  assert.deepEqual(settings.get(key, scope), { level: 'FINE', captureSummary: true });
  storage.update = originalUpdate;
  await settings.save(key, scope, 'INFO', false);
  assert.deepEqual(storage.values.get(STORAGE_KEY), { version: 1, entries: [
    { key, scope, level: 'INFO', captureSummary: false }
  ] });
  assert.doesNotMatch(JSON.stringify(storage.values.get(STORAGE_KEY)), /private|password|jdbcUrl/u);
});

test('a source revision change during persistence blocks application and later restoration', async () => {
  const storage = state();
  const settings = createJdbcLogSettingsState(storage);
  let current = true;
  storage.update = async (name, value) => {
    storage.values.set(name, structuredClone(value));
    current = false;
  };
  await assert.rejects(settings.save(key, scope, 'FINEST', true, () => {
    if (!current) throw Error('Data source changed');
  }), /Data source changed/u);
  assert.equal(settings.get(key, 'b'.repeat(64)), null);
  assert.equal(createJdbcLogSettingsState(storage).get(key, 'b'.repeat(64)), null);
});
