'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { observedPostgreSqlObject, openPostgreSqlObjectData } = require('../src/db/postgresql-object-data');

function source(overrides = {}) {
  const object = { catalog: 'warehouse', schema: 'pilot', name: 'Order "line"', kind: 'TABLE' };
  const state = { active: { id: 'source-1', name: 'Warehouse' }, token: 'connection-1',
    profile: { id: 'source-1', postgresql: { database: 'warehouse', schema: 'pilot' } }, object, ...overrides };
  const api = { active: () => state.active, connectionId: () => state.token, list: () => [state.profile],
    catalog: () => ({ objects: [state.object] }) };
  const target = { kind: 'jdbc-object', profileId: 'source-1', objectIndex: 0, object: { ...object } };
  return { api, target, state };
}

test('PostgreSQL explorer object opens a quoted read-only row query for a current observed table', () => {
  const { api, target, state } = source();
  assert.equal(observedPostgreSqlObject(api, target).sql,
    'SELECT * FROM "pilot"."Order ""line""" LIMIT 500');
  state.object = { ...state.object, name: 'replaced' };
  assert.throws(() => observedPostgreSqlObject(api, target), /catalog changed/);
  state.object = target.object;
  state.profile = { id: 'source-1' };
  assert.throws(() => observedPostgreSqlObject(api, target), /catalog changed/);
});

test('PostgreSQL explorer rejects stale sources, non-data objects and invalid identifiers', () => {
  const { api, target, state } = source();
  assert.throws(() => observedPostgreSqlObject(api, { ...target, profileId: 'other' }), /connected PostgreSQL/);
  assert.throws(() => observedPostgreSqlObject(api, { ...target, objectIndex: 1 }), /catalog changed/);
  state.object = { ...target.object, kind: 'PROCEDURE' };
  assert.throws(() => observedPostgreSqlObject(api, { ...target, object: state.object }), /catalog changed/);
  state.object = { ...target.object, name: 'bad\0name' };
  assert.throws(() => observedPostgreSqlObject(api, { ...target, object: state.object }), /observed PostgreSQL/);
});

test('PostgreSQL explorer sends rows to the normal result panel only while its source is current', async () => {
  const { api, target, state } = source();
  const calls = [], published = [];
  api.query = async (sql, options) => {
    calls.push({ sql, maxRows: options.maxRows });
    return { columns: [{ name: 'id' }], rows: [['1']], truncated: false };
  };
  const progress = async (label, action) => {
    assert.equal(label, 'Loading PostgreSQL Data');
    return action(new AbortController().signal);
  };
  const report = await openPostgreSqlObjectData({ api, target, progress,
    publish: value => published.push(value) });
  assert.deepEqual(report.rows, [['1']]);
  assert.deepEqual(calls, [{ sql: 'SELECT * FROM "pilot"."Order ""line""" LIMIT 500', maxRows: 500 }]);
  assert.equal(published[0].source, 'Warehouse');
  assert.deepEqual(published[0].report.rows, [['1']]);
  assert.ok(published[0].report.durationMs >= 0);
  api.query = async () => { state.active = { id: 'different', name: 'Other' }; return report; };
  await assert.rejects(openPostgreSqlObjectData({ api, target, progress,
    publish: value => published.push(value) }), /connection changed/);
  assert.equal(published.length, 1);
});

test('PostgreSQL explorer opens the central read-only tab and rejects reconnecting the same profile', async () => {
  const { api, target, state } = source();
  const opened = [];
  api.query = async sql => ({ columns: [{ name: 'id' }], rows: [[1]], truncated: false, sql });
  const progress = async (_title, action) => action(new AbortController().signal);
  const tab = await openPostgreSqlObjectData({ api, target, progress,
    openTable: async input => { opened.push(input); return input.load(); } });
  assert.deepEqual(tab.rows, [[1]]);
  assert.equal(opened[0].table, 'Order "line"');
  assert.match(opened[0].key, /connection-1/);
  state.token = 'connection-2';
  await assert.rejects(opened[0].load(), /connection changed/);
});
