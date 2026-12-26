'use strict';

// Quick Definition, Show Source and the bookmarks of rows below a data source that has no connection (src/db/tree-keys-vscode.js). Two sources have
// the same tables in the same schemas.

const test = require('node:test');
const assert = require('node:assert/strict');
const { KEY, registerTreeKeys } = require('../src/db/tree-keys-vscode');
const { actionWindow } = require('./helpers/action-window');
const { wholeTable } = require('./helpers/row-window');

const ITEMS = { ...wholeTable('items', 'id', 'label'), indexes: [...wholeTable('items', 'id').indexes, { name: 'by_label', unique: false, type: 'BTREE', columns: [{ name: 'label', ordinal: 1, prefixLength: null, collation: 'A' }] }] };
const SERVERS = () => Object.fromEntries(['a', 'b'].map(letter => [letter, { shown: ['shop', 'crm'],
  schemas: Object.fromEntries(['shop', 'crm'].map(schema => [schema, [wholeTable('orders', `${letter}_${schema}`, 'note'), ITEMS, { name: 'totals', kind: 'view', columns: [{ name: 'id', type: 'int', ordinal: 1 }] }]])) }]));

async function start(t) {
  const window = actionWindow({ servers: SERVERS() }), shown = [], { database, vscode, rows, view } = window;
  const keys = registerTreeKeys(vscode, { database, dbConnections: { list: () => rows }, treeObjects: window.actions, definitions: { show: async definition => { shown.push(definition); } } });
  t.after(async () => { keys.dispose(); await window.close(); });
  await window.keep('a', 'b'); for (const letter of ['a', 'b']) { window.questions(letter); window.texts(letter); }
  const press = async (name, row, ...more) => { view.activeItem = row; view.selection = [row]; return window.run(KEY + name, ...more); };
  return Object.assign(window, { press, definition: async row => { await press('definition', row); return shown.splice(0).map(({ source, name, text }) => [source, name, text])[0]; } });
}
const isQuiet = window => ['a', 'b'].flatMap(letter => [...window.questions(letter), ...window.texts(letter)]);

test('Quick Definition of a table and of its parts comes from what was read of their own schema, without a connection', async t => {
  const window = await start(t), { row, definition } = window;
  assert.deepEqual(await definition(await row('B', 'crm', 'tables', 'orders')), ['B', 'orders',
    `-- from the last read; Refresh asks the server, also for partitions and storage options\ncreate table crm.orders\n(\n    b_crm int not null\n        primary key,\n    note  int null\n)\n    collate = utf8mb4_general_ci;\n\n`]);
  assert.deepEqual(await definition(await row('A', 'shop', 'tables', 'orders', 'columns', 'note')), ['A', 'note', 'alter table orders\n    add note int null;\n\n']);
  assert.deepEqual(await definition(await row('A', 'crm', 'tables', 'items', 'indexes', 'by_label')), ['A', 'by_label', 'create index by_label\n    on crm.items (label);\n\n']);
  assert.deepEqual([isQuiet(window), window.sources.front(), window.errors], [[], undefined, []]);
});

test('Quick Definition asks a server for what is not kept, and only that of the row', async t => {
  const window = await start(t), { ids, sources, row, definition } = window;
  const [source, name, text] = await definition(await row('B', 'crm', 'views', 'totals')); assert.deepEqual([source, name, /`crm`\.`totals` AS select 1 AS `b_id`/u.test(text)], ['B', 'totals', true]);
  assert.deepEqual([sources.isConnected(ids.a), sources.isConnected(ids.b), window.texts('a'), window.texts('b')], [false, true, [], ['show crm.totals']]);
  // A connected source tells it as it is now.
  await definition(await row('B', 'crm', 'tables', 'orders')); assert.deepEqual(window.texts('b'), ['show crm.orders']);
  window.servers.b.schemas.shop.pop(); await definition(await row('B', 'shop', 'views', 'totals')); assert.deepEqual(window.errors.splice(0), ['B: the view "totals" in "shop" is no longer visible to the current account. Refresh Database Explorer.']);
  window.stop('a'); window.texts('b'); await definition(await row('A', 'shop', 'views', 'totals')); assert.equal(window.errors.length, 1); assert.deepEqual(window.texts('b'), []);
});

test('a bookmark opens the rows of its own source, schema and table, whatever is in front', async t => {
  const window = await start(t), { ids, sources, press, row, opened, asked } = window; await sources.connect(ids.b);
  const marks = [];
  for (const at of [['A', 'crm', 'tables', 'orders'], ['A', 'crm', 'tables', 'orders', 'columns', 'note'], ['A', 'shop', 'views', 'totals'], ['A', 'crm']]) { await press('bookmark', await row(...at)); marks.push(asked.pop()[1].databaseRow); }
  assert.deepEqual(marks.map(({ source, schema, table, name }) => [source, schema, table, name]), [[ids.a, 'crm', undefined, 'orders'], [ids.a, 'crm', 'orders', 'note'], [ids.a, 'shop', undefined, 'totals'], [ids.a, undefined, undefined, 'crm']]);
  for (const mark of marks.slice(0, 3)) await window.run(KEY + 'openBookmark', mark);
  assert.deepEqual(opened, [['data', 'a', { schema: 'crm', name: 'orders', kind: 'table' }], ['data', 'a', { schema: 'crm', name: 'orders', kind: 'table' }], ['data', 'a', { schema: 'shop', name: 'totals', kind: 'view' }]]);
  window.rows.splice(window.rows.findIndex(({ id }) => id === ids.a), 1); await window.run(KEY + 'openBookmark', marks[0]);
  assert.deepEqual([opened.length, window.errors], [3, ['A is not among the data sources any more.']]);
});

test('Show Source opens the rows of the table under the cursor', async t => {
  const window = await start(t); await window.press('showSource', await window.row('B', 'crm', 'tables', 'orders', 'columns', 'note'));
  assert.deepEqual(window.opened, [['data', 'b', { schema: 'crm', name: 'orders', kind: 'table' }]]);
});
