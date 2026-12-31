'use strict';

// Export Data of a result grid and Execute to File: what the result view and the consoles hand to the window, and what it makes of it.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ResultsView } = require('../src/results');
const { setting } = require('./helpers/transfer-setting');

const people = { columns: ['id', 'name'], rows: [[1, 'Ada'], [2, 'Bo, Jr']], fields: [{ type: 3, originalTable: 'people', schema: 'app' }, { type: 253, charsetNr: 255, originalTable: 'people', schema: 'app' }] };
const until = async (found, kind) => { while (!found.told.some(([one]) => one === kind)) await new Promise(resolve => setTimeout(resolve, 10)); };

test('a result tells its table, its columns and whether its statement can run again', () => {
  const view = new ResultsView({ workspace: {} }, { extensionUri: '/virtual', subscriptions: [] }), read = async () => {};
  const grid = (sql, result = people, more = { fetchPage: async () => {}, readRows: read }) => { const id = view.begin(sql, 'MySQL', more); view.finish(id, result); return view.exportedGrid(view.history.find(record => record.id === id)); };
  const one = grid('SELECT id, name FROM people'); assert.deepEqual([one.name, one.shown, one.table, one.read], ['app_people', 'app.people', 'app.people', read]);
  assert.deepEqual(one.columns.map(({ name, kind }) => [name, kind]), [['id', 'integer'], ['name', 'text']]);
  assert.equal(grid("WITH a AS (SELECT REPLACE(name, 'a', 'b') n FROM people) SELECT * FROM a").read, read);
  for (const sql of ['INSERT INTO people VALUES (3) RETURNING id', 'CALL list_people()', 'WITH a AS (SELECT 1) DELETE FROM people RETURNING *']) assert.equal(grid(sql).read, undefined, sql);
  const free = grid('SELECT 1 n', { columns: ['n'], rows: [[1]], fields: [{ type: 3 }] }, {}); assert.deepEqual([free.name, free.table, free.read], ['result', 'MY_TABLE', undefined]); assert.match(free.shown, /^Result \d+$/u);
});

test('for Copy to Database a result tells its statement, its place and whether these are all of its rows', () => {
  const view = new ResultsView({ workspace: {} }, { extensionUri: '/virtual', subscriptions: [] }, { sourceIdOf: record => record.sessionId === 'gone' ? undefined : 'shop' }), read = async () => {};
  const grid = (sql, result = people, more = { fetchPage: async () => {}, readRows: read, outputSchema: 'app' }) => { const id = view.begin(sql, 'shop [root]', more); view.finish(id, result); return view.copiedGrid(view.history.find(record => record.id === id)); };
  const one = grid('SELECT id, name FROM people'); assert.equal(one.title, 'app.people');
  assert.deepEqual([one.sql, one.place, one.source, one.schema, one.all, one.read, one.rows], ['SELECT id, name FROM people', 'app [shop [root]]', 'shop', 'app', true, read, people.rows]);
  assert.deepEqual(one.columns, ['id', 'name']);
  assert.deepEqual([grid('SELECT id, name FROM people', { ...people, truncated: true }).all, grid('SELECT id, name FROM people', { ...people, startRow: 501 }).all], [false, false], 'a page is not all of it');
  assert.deepEqual([grid('INSERT INTO people VALUES (3) RETURNING id').read, grid('INSERT INTO people VALUES (3) RETURNING id').all], [undefined, true]);
});

test('a result of the result view is copied into a new table as it stands', async t => {
  const view = new ResultsView({ workspace: {} }, { extensionUri: '/virtual', subscriptions: [] }, { sourceIdOf: () => 'shop' }), id = view.begin('SELECT id, name FROM people', 'shop [root]', { fetchPage: async () => {}, readRows: async () => {}, outputSchema: 'main' }); view.finish(id, people);
  const found = await setting(t, async (_command, { from: [from] }, ask) => {
    const read = await ask('read', { from }); assert.deepEqual([read.error, read.columns?.map(({ name, kind }) => [name, kind]), read.rows], [undefined, [['id', 'integer'], ['name', 'text']], [['1', 'Ada'], ['2', 'Bo, Jr']]]);
    const made = await ask('target', { from, to: { source: 'other', schema: 'main' }, name: 'copied' }); assert.deepEqual([made.error, made.columns?.map(({ name }) => name)], [undefined, ['id', 'name']]);
    return { list: [{ from, to: { source: 'other', schema: 'main', table: made.table, columns: made.columns.map(column => ({ ...column, from: column.name })) } }] };
  });
  assert.deepEqual(await found.transfer.importData(found.transfer.gridRequest(view.copiedGrid(view.history.find(record => record.id === id)))), { state: 'applied', rows: 2, failed: 0 });
  assert.deepEqual(found.sql('other', 'select id, name from copied order by id'), [[1, 'Ada'], [2, 'Bo, Jr']]);
});

test('the window shows the rows that were read and writes all rows of the statement', async t => {
  let place, request; const parts = [];
  const found = await setting(t, async (_command, asked, ask) => {
    request = asked; assert.equal((await ask('exportPreview', { extractor: 'csv', options: { columnHeader: true } })).text, 'id,name\n1,Ada\n2,"Bo, Jr"\n');
    assert.equal((await ask('exportPreview', { extractor: 'insert' })).text, "INSERT INTO app.people (id, name) VALUES (1, 'Ada');\nINSERT INTO app.people (id, name) VALUES (2, 'Bo, Jr');\n");
    return ask('exportRun', { extractor: 'tsv', options: { rowHeader: true }, place });
  });
  const grid = { name: 'app_people', shown: 'app.people', dialect: 'mysql', table: 'app.people', columns: [{ name: 'id', kind: 'integer', type: 'int' }, { name: 'name', kind: 'text', type: 'text' }], fields: people.fields, rows: people.rows };
  place = path.join(found.folder, 'people.tsv');
  await found.transfer.exportGrid({ ...grid, read: async (_signal, each) => { for (const from of [1, 3, 5]) { parts.push(from); await each({ ...people, rows: [[from, 'n' + from], [from + 1, null]] }); } } }); await until(found, 'info');
  assert.deepEqual([request.sources, request.names, request.ddl, parts], [['app.people'], ['app_people'], false, [1, 3, 5]]);
  assert.equal(fs.readFileSync(place, 'utf8'), '1\t1\tn1\n2\t2\t\n3\t3\tn3\n4\t4\t\n5\t5\tn5\n6\t6\t\n'); assert.deepEqual(found.told, [['info', '6 rows were exported to people.tsv.']]);
  place = path.join(found.folder, 'loaded.tsv'); found.told.length = 0; await found.transfer.exportGrid(grid); await until(found, 'info'); assert.equal(fs.readFileSync(place, 'utf8'), '1\t1\tAda\n2\t2\tBo, Jr\n');
});

test('Execute to File shows made-up rows first and takes the columns of the statement', async t => {
  let place, sources, fails = false;
  const found = await setting(t, async (_command, request, ask) => { sources = request.sources; assert.equal((await ask('exportPreview', { extractor: 'csv' })).text.split('\n').length, 11); return ask('exportRun', { extractor: 'csv', options: { columnHeader: true }, place }); });
  const statement = { name: 'select_n_from_big', dialect: 'mysql', table: 'MY_TABLE', read: async (_signal, each) => { if (fails) throw Error('Table gone'); await each({ columns: ['n'], fields: [{ type: 3 }], rows: [] }); } };
  place = path.join(found.folder, 'n.csv'); await found.transfer.exportGrid(statement); await until(found, 'info'); assert.deepEqual(sources, []); assert.equal(fs.readFileSync(place, 'utf8'), 'n\n', 'a statement without rows still has its head');
  fails = true; place = path.join(found.folder, 'no.csv'); await found.transfer.exportGrid(statement); await until(found, 'error'); assert.deepEqual(found.told.at(-1), ['error', 'Export failed: Table gone']); assert.deepEqual(fs.readdirSync(found.folder).filter(name => /^no/u.test(name)), []);
});
