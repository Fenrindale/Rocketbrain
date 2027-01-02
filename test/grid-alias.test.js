'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { missing, openDatabase } = require('./helpers/engine-database');
const { LiveGrid } = require('../src/live-grid');

/** A column under the name of the key is not the key. Some drivers give only the name that the result shows. */
for (const engine of ['postgresql', 'h2', 'hsqldb', 'derby', 'duckdb']) test(`a column of ${engine} that is renamed to the name of the key finds no row`, { skip: missing(engine), timeout: 180000 }, async t => {
  const { query, service, run } = await openDatabase(t, engine), type = ['derby', 'hsqldb'].includes(engine) ? 'varchar(40)' : 'text';
  await run(`create table book(id integer not null primary key, title ${type}, shelf_id integer); insert into book values (1,'Ash',2); insert into book values (2,'Birch',1)`);
  const shown = { history: [], editState(id, patch) { Object.assign(shown.history.find(item => item.id === id), patch); }, logStatement: () => () => {}, forgetCount() {}, async reloadResult() {} };
  const grid = new LiveGrid({ results: shown, withSession: (id, action) => action(id, service), ask: async () => true }), told = [];
  for (const [at, sql] of ['select shelf_id as id, title from book order by title', 'select title, b.shelf_id id, b.title as title2 from book b order by title', 'select shelf_id as id, b.* from book b order by title'].entries()) {
    const console = { service, sessionId: 'a', dialect: engine, sql, current() {} }, result = await query(sql);
    await grid.describe(console, result); shown.history.push({ id: at, result }); grid.bind(at, console);
    const { edit } = result, name = edit?.canEdit && edit.columns.find(column => column.editable && /^title$/iu.test(column.name))?.name;
    told.push(edit?.canEdit ? edit.columns.map(column => `${column.name}${column.primaryKey ? '*' : ''}`).join() : 'read-only');
    if (!name) continue;
    await grid.handle(at, { type: 'submitChanges', requestId: 'r', draftRevision: 1, changes: { updates: [{ rowId: edit.rowIds[0], values: { [name]: { kind: 'value', text: 'Ash' + at } } }], inserts: [], deletes: [] } });
    t.diagnostic(`${sql}: ${shown.history[at].gridError?.message ?? 'submitted'}`);
    assert.deepEqual((await query('select title from book where id = 2')).rows.map(row => row[0]), ['Birch'], sql);
  }
  t.diagnostic(`${engine}: ${told.join(' | ')}`);
});