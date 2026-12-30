'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { tablesOf } = require('./helpers/live-table');
const { createMysqlTableData } = require('../src/db/mysql-table-data');
const { openManagedDdlTableData } = require('../src/db/managed-ddl-table-data');

// Exercise the actual DDL action, tab lifecycle, paging and grid with a
// controllable server. Replacing the DDL preview can run editor listeners
// synchronously, before the new panel is even returned to the results view.
async function setup(t) {
  const { tables, host, panels } = await tablesOf(t);
  const events = [], fixture = { current: true, step() {} };
  const at = step => { events.push(step); fixture.step(step); };
  const make = host.vscode.window.createWebviewPanel;
  host.vscode.window.createWebviewPanel = (...args) => {
    const panel = make(...args);
    at('panel');
    return panel;
  };
  const profile = { id: 'library', name: 'Library', database: 'shop' };
  const object = { schema: 'shop', name: 'books', kind: 'table' };
  const { openMysqlData } = createMysqlTableData({
    liveTables: tables, sources: { has: () => false },
    mysqlTables: { service: () => ({
      async openSession() { at('connect'); return { database: 'shop' }; },
      async query() { at('read'); return { columns: ['title'], rows: [['Atlas']], rowCount: 1 }; },
      async gridTable() { at('columns'); return { table: 'books', schema: 'shop', current: true, columns: [{ name: 'title' }] }; },
      getSessionState: () => ({ connected: true, database: 'shop', inTransaction: false }),
      async dispose() { at('dispose'); }
    }) }
  });
  const open = () => openManagedDdlTableData({
    object, sourceKey: 'profile:test:1', sourceLabel: profile.name, assertCurrent: () => fixture.current
  }, { openProfileTable: ({ check }) => openMysqlData({ db: {}, profile }, object, undefined, { checkOpening: check }) });
  return Object.assign(fixture, { events, panels, tables, host, open });
}

for (const step of ['panel', 'connect', 'read', 'columns']) {
  test(`a definition invalidated during ${step} cannot publish table rows`, async t => {
    const f = await setup(t);
    const shown = [], finish = f.host.finish.bind(f.host);
    f.host.finish = (id, result, ...rest) => {
      if (result?.rows) shown.push(id);
      return finish(id, result, ...rest);
    };
    f.step = name => { if (name === step) f.current = false; };
    await assert.rejects(f.open(), /definition or its database profile changed/);
    assert.deepEqual(shown, []);
    assert.equal(f.host.history.length, 0);
    assert.equal(f.panels[0].closed, true);
    assert.equal(f.tables.sessions().length, 0);
    assert.equal(f.events.filter(name => name === 'dispose').length, 1);
    if (step === 'panel' || step === 'connect') assert.ok(!f.events.includes('read'));
    if (step === 'panel') assert.ok(!f.events.includes('connect'));
  });
}

test('a revealed tab and its draft survive a second, stale DDL request', async t => {
  const f = await setup(t);
  const id = await f.open(), row = f.host.history[0];
  assert.equal(row.result.rows[0][0], 'Atlas');
  await f.tables.handle(id, { type: 'draftChanged', modelId: row.result.edit.modelId, count: 1, draftRevision: 1 });
  f.panels[0].reveal = () => { f.current = false; };
  await assert.rejects(f.open(), /profile changed/);
  assert.equal(row.hasDraft, true);
  assert.equal(f.host.history[0], row);
  assert.equal(f.tables.has(id), true);
  assert.equal(f.events.filter(name => name === 'read').length, 1);
  assert.ok(!f.events.includes('dispose'));
});

test('an accepted tab pages independently after edits to its original console', async t => {
  const f = await setup(t);
  const id = await f.open();
  f.current = false;
  await f.host.fetchResultPage(f.host.history[0], 0, 10);
  assert.equal(f.events.filter(name => name === 'read').length, 2);
  assert.equal(f.host.history[0].id, id);
  assert.equal(f.host.history[0].result.rows[0][0], 'Atlas');
  assert.ok(!f.events.includes('dispose'));
});

test('a stale retry from a definition leaves the original error tab ready to retry', async t => {
  const f = await setup(t);
  f.step = step => { if (step === 'read') throw Error('Could not load rows'); };
  const id = await f.open(), row = f.host.history[0];
  assert.equal(row.state, 'error');
  assert.equal(row.error, 'Could not load rows');
  f.step = step => { if (step === 'columns') f.current = false; };
  await assert.rejects(f.open(), /profile changed/);
  assert.equal(f.host.history[0], row);
  assert.equal(row.state, 'error');
  assert.equal(row.error, 'Could not load rows');
  assert.equal(row.result, undefined);
  assert.ok(!f.host.queryCancellations.has(row));
  assert.ok(!f.events.includes('dispose'));
  f.step = () => {};
  await f.tables.handle(id, { type: 'reloadTable' });
  assert.equal(row.state, 'done');
  assert.equal(row.result.rows[0][0], 'Atlas');
});
