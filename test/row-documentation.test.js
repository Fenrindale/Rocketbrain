'use strict';

// Quick Documentation of the rows below a MySQL or MariaDB source (src/db/row-documentation.js), out of what was read of it last.

const test = require('node:test');
const assert = require('node:assert/strict');
const { registerSqlDocumentation, VIEW_ID } = require('../src/db/sql-documentation-vscode');
const { rowWindow, TWINS, wholeTable } = require('./helpers/row-window');

/** The two sources, and in A also a schema with one of each kind. */
const full = { ...wholeTable('items', 'id', '<note>'), foreignKeys: [{ name: 'items_fk', referencedSchema: 'depot', referencedTable: 'items', onUpdate: 'RESTRICT', onDelete: 'CASCADE', columns: [{ name: 'id', referencedColumn: 'id' }] }], checks: [{ name: 'positive', expression: '`id` > 0' }] };
full.indexes.push({ name: 'by_note', unique: false, primaryKey: false, type: 'BTREE', columns: [{ name: '<note>', ordinal: 1, prefixLength: null, collation: 'A' }] });
const servers = { a: { shown: ['shop', 'crm', 'depot'], schemas: { ...TWINS.a.schemas, depot: [full, { name: 'full', kind: 'view', columns: [{ name: 'id', type: 'int', ordinal: 1 }] }, { name: 'count_items', kind: 'procedure' }, { name: 'before_items', kind: 'trigger', table: 'items' }] } }, b: TWINS.b };

// The time limits of the page keep no process running, and Node 22 ends a test that nothing else holds.
const awake = setInterval(() => {}, 1000); test.after(() => clearInterval(awake));

function start(t, given) {
  const html = { value: '' }, webview = { set html(text) { html.value = text; }, onDidReceiveMessage: () => ({ dispose() {} }), postMessage: async () => true }; let provider, controller;
  const window = rowWindow({ servers, ...given, register(vscode, own) {
    vscode.window.registerWebviewViewProvider = (_id, value) => { provider = value; return { dispose() {} }; };
    vscode.workspace.getConfiguration = () => ({ get: (_key, usual) => usual });
    const run = vscode.commands.executeCommand; vscode.commands.executeCommand = async (id, ...values) => id === VIEW_ID + '.focus' ? provider.resolveWebviewView({ webview }) : id === 'setContext' ? undefined : run(id, ...values);
    controller = registerSqlDocumentation(vscode, { documentationAt: () => undefined }, { database: own.database });
  } });
  t.after(async () => { controller.dispose(); await window.close(); });
  return Object.assign(window, { html, controller, page: async (...way) => window.run('rocketbrain.sql.rowDocumentation', await window.row(...way)) });
}
const isQuiet = window => ['a', 'b'].map(letter => [window.questions(letter), window.texts(letter)]), nothing = [[[], []], [[], []]];
const where = (source, schema, ...more) => [['Data Source', source], ['Schema', schema], ...more];

test('a table, its column and a schema without a connection', async t => {
  const window = start(t); await window.keep('a', 'b'); isQuiet(window);
  for (const [name, schema] of [['A', 'shop'], ['A', 'crm'], ['B', 'crm']]) {
    const own = `${name.toLowerCase()}_${schema}`, table = await window.page(name, schema, 'tables', 'orders');
    assert.deepEqual({ ...table, code: undefined }, { title: 'orders', rows: where(name, schema, ['Table', 'orders']), contents: [], code: undefined });
    assert.match(table.code, new RegExp(`^-- auto-generated definition\\ncreate table orders\\n\\(\\n    ${own} int not null\\n`, 'u')); assert.doesNotMatch(table.code, /last read|\n$/u);
    assert.deepEqual(await window.page(name, schema, 'tables', 'orders', 'columns', 'note'), { title: 'note', rows: where(name, schema, ['Table', 'orders'], ['Column', 'note']), contents: [], code: 'alter table orders\n    add note int null;' });
  }
  window.sources.peek(window.ids.a, 'crm').loadedAt = '2026-12-26T09:30:00.000Z';
  assert.deepEqual(await window.page('A', 'crm'), { title: 'crm', heading: ['Schema', 'crm'], rows: [], contents: [], lines: [`Introspected at ${new Date('2026-12-26T09:30:00.000Z').toLocaleString()}`] });
  assert.deepEqual([isQuiet(window), window.sources.front()], [nothing, undefined]);
});

test('every kind of row has the page of its place, and a folder none', async t => {
  const window = start(t); await window.keep('a', 'b'); isQuiet(window); const page = (...way) => window.page('A', 'depot', ...way), items = ['Table', 'items'], notKept = ['The definition is shown while the data source is connected.'];
  assert.deepEqual(await page('tables', 'items', 'keys', 'PRIMARY'), { title: 'PRIMARY', rows: where('A', 'depot', items, ['Key', 'PRIMARY']), contents: [] });
  assert.deepEqual(await page('tables', 'items', 'foreign keys', 'items_fk'), { title: 'items_fk', rows: where('A', 'depot', items, ['Foreign Key', 'items_fk']), contents: [] });
  assert.deepEqual(await page('tables', 'items', 'checks', 'positive'), { title: 'positive', rows: where('A', 'depot', items, ['Check', 'positive']), contents: [] });
  assert.deepEqual(await page('tables', 'items', 'indexes', 'by_note'), { title: 'by_note', rows: where('A', 'depot', items, ['Index', 'by_note']), contents: [] });
  // The texts of these are not kept, so the page says when they are there.
  assert.deepEqual(await page('tables', 'items', 'triggers', 'before_items'), { title: 'before_items', rows: where('A', 'depot', items, ['Trigger', 'before_items']), contents: [], lines: notKept });
  assert.deepEqual(await page('views', 'full'), { title: 'full', rows: where('A', 'depot', ['View', 'full']), contents: [], lines: notKept });
  assert.deepEqual(await page('routines', 'count_items'), { title: 'count_items', rows: where('A', 'depot', ['Routine', 'count_items']), contents: [], lines: notKept });
  assert.deepEqual(await page('views', 'full', 'columns', 'id'), { title: 'id', rows: where('A', 'depot', ['View', 'full'], ['Column', 'id']), contents: [] });
  for (const folder of [['tables'], ['tables', 'items', 'columns']]) assert.equal(await page(...folder), undefined);
  assert.deepEqual(await window.page('A'), { title: 'A', rows: [['Dialect', 'MariaDB'], null, ['DBMS', 'MariaDB (ver. 11.4.4-MariaDB)']], contents: ['3 schemas', '3 tables', '3 views', '1 routine'] });
  assert.equal(await window.run('rocketbrain.sql.rowDocumentation', { kind: 'sqlite-profile', profileId: 'other', label: 'x.sqlite' }), undefined); assert.deepEqual(isQuiet(window), nothing);
});

test('a connected source is asked for the statement, and what was read is shown when it does not answer in time', async t => {
  const window = start(t, { maxConnected: 2 }), { ids, sources, servers: own } = window; await window.keep('a', 'b'); await sources.connect(ids.a); await sources.connect(ids.b); isQuiet(window);
  assert.match((await window.page('A', 'crm', 'tables', 'orders')).code, /a_id/u); assert.deepEqual([window.texts('a'), window.texts('b')], [['show crm.orders'], []]);
  const open = own.a.shut('question'); assert.match((await window.page('A', 'crm', 'tables', 'orders')).code, /a_crm/u); open(); assert.equal(sources.front().id, ids.b);
});

test('a source that was just connected has its page before the first Refresh', async t => {
  const window = start(t), { ids, sources } = window; assert.equal(await window.page('A'), undefined, 'nothing was read');
  await sources.connect(ids.a); assert.equal(await sources.head(ids.a), undefined); const [own] = sources.shown(ids.a), read = await sources.load(ids.a, own), page = await window.page('A');
  assert.deepEqual(page.rows, [['Dialect', 'MariaDB'], null, ['DBMS', `MariaDB (ver. ${read.serverVersion})`]]); assert.equal(page.contents[0], '1 schema');
});

test('a console that is connected does not make the tree connect', async t => {
  const window = start(t); await window.keep('a'); window.sessions.push({ sourceId: window.ids.a, id: 'one', kind: 'console', db: {} }); isQuiet(window);
  assert.match((await window.page('A', 'crm', 'tables', 'orders')).code, /a_crm/u); assert.deepEqual(window.questions('a'), []);
});

test('a saved row must still be a member of its table or routine list, with its original kind', async t => {
  const w = start(t); await w.keep('a'); isQuiet(w);
  const catalog = w.sources.peek(w.ids.a, 'depot'), table = catalog.tables[0];
  const show = row => w.run('rocketbrain.sql.rowDocumentation', row);
  const item = await w.row('A', 'depot', 'tables', 'items'), col = await w.row('A', 'depot', 'tables', 'items', 'columns', '<note>');
  const routine = await w.row('A', 'depot', 'routines', 'count_items');
  const index = await w.row('A', 'depot', 'tables', 'items', 'indexes', 'by_note');
  table.comment = 'Inventory';
  table.columns[1].comment = '<b>Title</b>';
  catalog.routines[0].comment = 'Count items';
  assert.deepEqual((await show(item)).lines, ['Inventory']);
  assert.deepEqual((await show(col)).lines, ['<b>Title</b>']);
  assert.equal((await show(routine)).lines[0], 'Count items');
  table.columns.pop();
  table.indexes = table.indexes.filter(key => key.name !== 'by_note');
  catalog.routines[0].type = 'FUNCTION';
  for (const row of [col, routine, index]) assert.equal(await show(row), undefined);
  catalog.tables = []; catalog.views.push({ name: 'items', kind: 'view' });
  assert.equal(await show(item), undefined);
  assert.deepEqual(isQuiet(w), nothing);
});

test('the documentation request loses its row on selection change or loss of workspace trust', async t => {
  const w = start(t); await w.keep('a'); isQuiet(w);
  const a = await w.row('A', 'shop', 'tables', 'orders'), b = await w.row('A', 'crm', 'tables', 'orders');
  w.view.select(a);
  const pending = w.run('rocketbrain.sql.rowDocumentation');
  w.view.select(b);
  assert.equal(await pending, undefined);
  const trusted = w.run('rocketbrain.sql.rowDocumentation');
  w.vscode.workspace.isTrusted = false;
  assert.equal(await trusted, undefined);
  assert.deepEqual(isQuiet(w), nothing);
});

test('the Documentation window has the page of the chosen row, and F4 there opens its definition', async t => {
  const window = start(t); await window.keep('a', 'b'); isQuiet(window); window.view.select(await window.row('A', 'depot', 'tables', 'items', 'columns', '<note>'));
  assert.equal(await window.run('rocketbrain.sql.documentationFromExplorer'), true); assert.match(window.html.value, /<b>Column<\/b>: &lt;note&gt;/u); assert.doesNotMatch(window.html.value, /<note>/u);
  window.opened.length = 0; await window.controller.source(); assert.deepEqual(window.opened.map(([id, row]) => [id, row.label]), [['rocketbrain.db.openObjectSource', '<note>']]);
  assert.equal(await window.run('rocketbrain.sql.documentationFromExplorer', await window.row('A', 'depot', 'tables')), false); assert.deepEqual([isQuiet(window), window.errors], [nothing, []]);
});

test('an untrusted folder shows nothing, and a row of another server is refused', async t => {
  const window = start(t), { rows } = window; await window.keep('a', 'b'); const row = await window.row('A', 'crm', 'tables', 'orders'); isQuiet(window);
  window.vscode.workspace.isTrusted = false; assert.equal(await window.run('rocketbrain.sql.rowDocumentation', row), undefined); window.vscode.workspace.isTrusted = true;
  Object.assign(rows[0], { revision: 'a-2', profile: { ...rows[0].profile, host: 'b.test' } }); window.changes.fire();
  assert.equal(await window.run('rocketbrain.sql.rowDocumentation', row), false); assert.match(window.errors[0], /settings of this data source were changed/u); assert.deepEqual(isQuiet(window), nothing);
});
