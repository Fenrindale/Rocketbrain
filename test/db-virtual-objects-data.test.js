'use strict';

// Virtual columns and virtual views in the data tab (src/live-table.js, src/live-grid.js, docs/desktop-05920-virtual-objects.md), with the rows of a real SQLite file.

const test = require('node:test');
const assert = require('node:assert/strict');
const { tableStatement, viewQuery } = require('../src/live-table');
const { createMysqlTableData } = require('../src/db/mysql-table-data');
const { gridStatements } = require('../src/db/grid-statements');
const { MysqlTables } = require('../src/db/live/mysql-tables');
const { tablesOf, tablePage, runtime } = require('./helpers/live-table');

const HALF = { name: 'half', expression: 'n / 2.0' };
/** The store of the project with these virtual columns for the table `big`. `set` writes others into its file. */
function store(tables, columns) {
  const listeners = new Set(); let now = columns;
  tables.grid.attachVirtualObjects({ onDidChange: listener => { listeners.add(listener); return { dispose: () => listeners.delete(listener) }; }, linksOf: async () => [], columnsOf: async (_id, { table }) => table === 'big' ? now : [] });
  return { set(next) { now = next; for (const listener of listeners) listener({ sourceId: 's1' }); } };
}
async function until(check) { for (const end = Date.now() + 5000; !check();) { if (Date.now() > end) throw Error('This did not happen in time.'); await new Promise(resolve => setTimeout(resolve, 10)); } }
/** Opens the rows of a virtual view of the file of a test. */
const viewOf = ({ tables, services, host }, query, more = {}) => tables.open({ key: 'view', source: { id: 's1', name: 'grid.sqlite' }, table: 'late', schema: 'main', kind: 'virtual view', dialect: 'sqlite', query, createService: () => services[0], ...more })
  .then(id => host.history.find(record => record.id === id));

test('a virtual column stands behind the columns of the table in the statement, and a condition on it is asked around it', () => {
  const table = { name: 'loan', dialect: 'mysql', virtual: [{ name: 'weeks left', expression: 'days / 7' }] }, page = { limit: 10 };
  assert.equal(tableStatement(table, page), 'SELECT t.*, (days / 7) AS `weeks left`\nFROM loan t\nLIMIT 11');
  assert.equal(tableStatement(table, { ...page, where: 'days > 3', order: '`weeks left`' }), 'SELECT t.*, (days / 7) AS `weeks left`\nFROM loan t\nWHERE days > 3\nORDER BY `weeks left`\nLIMIT 11');
  assert.equal(tableStatement(table, { ...page, where: '`weeks left` > 3' }), 'SELECT t.*\nFROM (SELECT t.*, (days / 7) AS `weeks left` FROM loan t) t\nWHERE `weeks left` > 3\nLIMIT 11');
  assert.equal(tableStatement({ ...table, virtual: [{ name: 'w', expression: 'days -- as they are' }] }, {}), 'SELECT t.*, (days -- as they are\n) AS w\nFROM loan t');
});

test('only one statement that reads rows is taken as the query of a virtual view', () => {
  for (const query of ['select 1', "select ';' as sign", 'select $$;)$$ as sign', 'with a as (select 1) select * from a -- ;']) assert.equal(viewQuery(` ${query}${query.endsWith(';') ? '' : '; '}`, 'postgresql'), query.endsWith(';') ? query.slice(0, -1) : query);
  for (const [query, dialect] of [['', 'mysql'], ['delete from loan', 'mysql'], ['select 1; drop table loan', 'postgresql'], ['with gone as (delete from loan returning *) select * from gone', 'postgresql'], ['select * into copy from loan', 'sqlserver'], ['call clean_up()', 'mysql'], ['select 1) t; drop table loan; --', 'postgresql'], ["select 'a\\'; drop table loan; -- '", 'postgresql'], ['select 1 /*! ; drop table loan */', 'mysql'], ['select "open', 'sqlite']])
    assert.throws(() => viewQuery(query, dialect), /one statement that only reads rows/u, query);
});

test('the grid of a table has its virtual columns last, to be looked at only, and a changed row is found without them', async t => {
  const all = await tablesOf(t, { more: '; CREATE TABLE plain(a TEXT, b TEXT); INSERT INTO plain VALUES (\'x\', \'y\')' }), project = store(all.tables, [HALF]), record = await all.open('big');
  assert.deepEqual([record.state, record.result.columns, record.result.rows[2]], ['done', ['n', 'label', 'half'], ['3', 'row 3', '1.5']]);
  const { edit } = record.result; assert.deepEqual([edit.columns.at(-1).kind, record.chart.numeric], ['decimal', [0, 2]], 'its numbers are numbers'); assert.deepEqual([edit.canEdit, edit.columns.map(({ name, editable, insertable }) => [name, editable, insertable])], [true, [['n', true, true], ['label', true, true], ['half', false, false]]]);
  await all.send(record, 'submitChanges', all.change({ updates: [{ rowId: edit.rowIds[2], values: { half: '9' } }] })); assert.match(record.gridError.message, /half cannot be changed/u);
  await all.send(record, 'submitChanges', all.change({ updates: [{ rowId: edit.rowIds[2], values: { label: 'three' } }], inserts: [{ values: { n: '90', label: 'new' } }] }));
  assert.equal(record.gridError, undefined); assert.deepEqual(all.read('SELECT label FROM big WHERE n IN (3, 90)'), ['three', 'new']); assert.equal(record.result.columns.at(-1), 'half', 'and they are read again with it');
  assert.ok(!all.output().some(line => /^(?:UPDATE|INSERT)/u.test(line) && /half/u.test(line)), 'no statement that changes rows names it');
  // Without a key every column of the table finds the row, but never one that the server does not have.
  assert.deepEqual(gridStatements({ dialect: 'sqlite', name: 'plain', columns: [{ name: 'a' }, { name: 'b' }, { name: 'both', virtual: true, editable: false, insertable: false }], keySize: 0, rowIds: ['r'], rows: [['x', 'y', 'xy']] }, { deletes: ['r'], inserts: [{ values: { a: 'z' } }] }).map(({ line }) => line),
    ["DELETE FROM plain WHERE a = 'x' AND b = 'y'", "INSERT INTO plain (a, b) VALUES ('z', null)"]);
  // A condition on it, the sort by it and the count.
  await all.send(record, 'queryTable', { where: 'half > 12', order: 'half desc' }); assert.deepEqual([record.gridError, record.result.rows.map(row => row[2])], [undefined, ['45.0', '12.5']]);
  const counted = await all.tables.tables.get(record.id).counter().run(); assert.equal(counted.rows[0][0], '2');
  void project;
});

test('an open table follows a change of the file, and one with changes or an open transaction waits', async t => {
  const all = await tablesOf(t), project = store(all.tables, []), record = await all.open('big'), columns = () => record.result.columns.join(); assert.equal(columns(), 'n,label');
  project.set([HALF]); await until(() => columns() === 'n,label,half');
  // What was typed stays until the rows are read again.
  await all.send(record, 'draftChanged', { modelId: record.result.edit.modelId, count: 1 }); project.set([HALF, { name: 'long', expression: 'length(label)' }]); await new Promise(resolve => setTimeout(resolve, 60)); assert.equal(columns(), 'n,label,half');
  await all.send(record, 'submitChanges', all.change({ updates: [{ rowId: record.result.edit.rowIds[0], values: { label: 'one' } }] })); await until(() => columns() === 'n,label,half,long');
  await all.send(record, 'setTransactionMode', { mode: 'manual' }); await all.send(record, 'submitChanges', all.change({ updates: [{ rowId: record.result.edit.rowIds[0], values: { label: 'uno' } }] }));
  project.set([]); await new Promise(resolve => setTimeout(resolve, 60)); assert.equal(columns(), 'n,label,half,long'); await all.send(record, 'rollbackChanges'); await until(() => columns() === 'n,label');
});

test('a virtual column that cannot be worked out leaves the table its rows and says why', async t => {
  const all = await tablesOf(t), project = store(all.tables, [HALF, { name: 'wrong', expression: 'not_there + 1' }]), record = await all.open('big');
  assert.deepEqual([record.state, record.result.columns], ['done', ['n', 'label']]); assert.match(record.gridError.message, /^The virtual columns of this table are not shown: .*not_there/u);
  assert.equal(all.output().filter(line => /not_there/u.test(line)).length > 0, true, 'Output has the statement that failed');
  project.set([HALF]); await until(() => record.result.columns.length === 3); assert.equal(record.gridError, undefined);
  project.set([{ name: 'wrong', expression: 'not_there' }]); await until(() => /not shown/u.test(record.gridError?.message)); await all.send(record, 'queryTable', { where: 'n < 3', order: '' }); assert.deepEqual([record.gridError, record.result.columns], [undefined, ['n', 'label']]);
  // What ends the expression and goes on with something else is none, and is not sent.
  const other = await tablesOf(t); store(other.tables, [{ name: 'x', expression: '1) AS a, (2' }, { name: 'y', expression: '1; DELETE FROM big' }, { name: '', expression: '1' }]); const plain = await other.open('big');
  assert.deepEqual([plain.result.columns, plain.gridError], [['n', 'label'], undefined]); assert.ok(!other.output().some(line => /DELETE|AS a/u.test(line)));
});

test('a virtual view opens as the result of its query, page after page, and WHERE and ORDER BY ask around it', async t => {
  const all = await tablesOf(t); await all.open('small', 'view'); const { services, host } = all, query = "SELECT n, label, n % 2 AS odd FROM big ORDER BY n DESC -- the newest first", record = await viewOf(all, query, { createService: () => services[0] });
  assert.deepEqual([record.state, record.error, record.sql, record.result.columns, record.result.rows.length, record.result.rows[0][0]], ['done', undefined, query, ['n', 'label', 'odd'], 10, '25']);
  assert.deepEqual([record.result.edit?.canEdit ?? false, record.address, all.tables.canOpenDefinition(record.id)], [false, undefined, false]);
  await host.fetchResultPage(record, 10, 10); assert.deepEqual([record.result.startRow, record.result.rows[0][0]], [11, '15']);
  await all.send(record, 'queryTable', { where: 'odd = 1', order: 'n' }); assert.deepEqual([record.gridError, record.result.rows.slice(0, 2).map(row => row[0])], [undefined, ['1', '3']]);
  assert.equal((await all.tables.tables.get(record.id).counter().run()).rows[0][0], '13');
  // The view was changed meanwhile: its tab shows the new query, and a statement that writes never runs.
  await all.send(record, 'queryTable', { where: '', order: '' }); assert.equal(await viewOf(all, 'SELECT 7 AS seven', { createService: () => services[0] }), record); assert.deepEqual([record.result.columns, record.result.rows], [['seven'], [['7']]]);
  await assert.rejects(viewOf(all, 'DELETE FROM big', { createService: () => services[0] }), /only reads rows/u); assert.deepEqual(all.read('SELECT COUNT(*) FROM big'), ['25']);
});

test('the query of a virtual view means the tables of its schema, but a session that consoles share stays where it is', async t => {
  const chosen = [], db = { clientSessionId: (_kind, id) => id, getSessionControl: () => db.control, setConsoleSchema: async (...given) => { chosen.push(given); } };
  for (const control of ['multi-session', 'single-shared']) { db.control = control; const service = new MysqlTables().service(db); assert.equal(service.isShared, control === 'single-shared'); await service.setConsoleSchema('crm', { expectedDatabase: 'shop' }); assert.deepEqual(chosen.pop(), ['crm', { expectedDatabase: 'shop', sessionId: 'live-table-1' }]); }
  const all = await tablesOf(t), asked = [];
  for (const [schema, isShared, dialect, expected] of [['crm', false, 'sqlite', [['crm', { sessionId: 'table', expectedConnectionId: 'c', expectedDatabase: 'main' }]]], ['main', false, 'sqlite', []], ['crm', true, 'sqlite', []], ['dbo', false, 'sqlserver', []]]) {
    const service = { isShared, getSessionState: () => ({ connected: true }), openSession: async () => ({ database: 'main', connectionId: 'c' }), setConsoleSchema: async (...given) => { asked.push(given); }, query: async () => ({ columns: ['a'], fields: [{ name: 'a' }], rows: [['1']], rowCount: 1 }), dispose: async () => {}, cancel() {} };
    const id = await all.tables.open({ key: `${schema}${isShared}${dialect}`, source: { id: 's1', name: 'x' }, table: 'v', schema, kind: 'virtual view', dialect, query: 'select 1 as a', createService: () => service });
    assert.deepEqual([all.host.history.find(record => record.id === id).state, asked.splice(0)], ['done', expected], `${schema} ${dialect}`);
  }
});

test('a virtual view of MySQL has a tab of its own beside a table of the same name, without a definition and without an address', async () => {
  const opened = [], profile = { id: 'a', name: 'A', host: 'x', port: 3306, user: 'dev', database: 'shop' }, record = { id: 'a', profile, db: undefined };
  const { openMysqlObjectData } = createMysqlTableData({ sources: { has: () => true, record: () => record, front: () => record, assertPlace() {} }, desktop: true, state: {}, mysqlTables: { service: db => db, later: () => ({}) }, liveTables: { open: async request => { opened.push(request); } } });
  await openMysqlObjectData({ name: 'late', schema: 'shop', kind: 'virtual view', query: 'select 1' }, undefined, { sourceId: 'a' }); await openMysqlObjectData({ name: 'late', schema: 'shop', kind: 'table' }, undefined, { sourceId: 'a' });
  assert.deepEqual(opened.map(({ query, address, openDefinition }) => [query, address?.name, typeof openDefinition]), [['select 1', undefined, 'undefined'], [undefined, 'late', 'function']]); assert.notEqual(opened[0].key, opened[1].key);
});

test('the page shows a virtual column and opens no editor in it', { skip: runtime.skip, timeout: 90000 }, async t => {
  const { page, errors, tables, record, settled } = await tablePage(t); store(tables, []).set([HALF]); await until(() => record.result.columns.length === 3); await settled();
  assert.deepEqual((await page.locator('#grid thead th').allTextContents()).map(text => text.trim()).filter(Boolean).slice(-1).map(text => /half/u.test(text)), [true]);
  const row = page.locator('#grid tbody tr').nth(1); assert.ok(await row.locator('td').last().evaluate(cell => cell.classList.contains('numeric'))); await row.locator('td').last().dblclick(); await settled();
  const field = page.locator('#grid td input, #grid td textarea'); await page.keyboard.type('9'); assert.deepEqual([await field.count(), await field.getAttribute('aria-readonly'), await field.inputValue(), /This is a virtual column/u.test(await page.locator('body').innerText())], [1, 'true', '1.0', true]);
  await page.keyboard.press('Escape'); await row.locator('td').nth(-2).dblclick(); await settled(); assert.equal(await field.getAttribute('aria-readonly'), null); assert.deepEqual(errors, []);
});
