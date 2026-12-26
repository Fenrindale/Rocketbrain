'use strict';

// The definitions of the rows below a data source that has no connection.

const test = require('node:test');
const assert = require('node:assert/strict');
const { rowWindow, TWINS } = require('./helpers/row-window');

const start = (t, given) => { const window = rowWindow(given); t.after(() => window.close()); return window; };
const isQuiet = window => ['a', 'b'].map(letter => [window.questions(letter), window.texts(letter)]);
const nothing = [[[], []], [[], []]];

test('the definition of a table is there without a connection, and comes from the schema of its own source', async t => {
  const window = start(t), { ids, objects, sources, vscode } = window; await window.keep('a', 'b'); isQuiet(window);
  for (const [name, schema] of [['A', 'shop'], ['A', 'crm'], ['B', 'crm']]) {
    await window.run('rocketbrain.db.openObjectSource', await window.row(name, schema, 'tables', 'orders'));
    const { path } = vscode.window.activeTextEditor.document.uri, own = `${name.toLowerCase()}_${schema}`; assert.equal(path, `/Database/${name}/${schema}/tables/orders`);
    assert.equal(window.show(), `-- auto-generated definition\n-- from the last read; Refresh asks the server, also for partitions and storage options\ncreate table orders\n(\n    ${own} int not null\n        primary key,\n    ${'note'.padEnd(own.length)} int null\n)\n    collate = utf8mb4_general_ci;\n\n`);
  }
  assert.deepEqual([isQuiet(window), sources.front(), window.errors], [nothing, undefined, []]);
  // Refresh asks the server.
  const { uri } = vscode.window.activeTextEditor.document; await objects.refresh(uri); assert.deepEqual([window.texts('b'), window.texts('a'), sources.isConnected(ids.b), sources.isConnected(ids.a)], [['show crm.orders'], [], true, false]);
  assert.match(window.show(), /b_id/u); assert.doesNotMatch(window.show(), /from the last read/u);
});

test('the caret of a definition without a connection stands on the name of the row', async t => {
  const window = start(t); await window.keep('a'); await window.run('rocketbrain.db.openObjectSource', await window.row('A', 'crm', 'tables', 'orders', 'columns', 'note'));
  const { line, character } = window.shown.at(-1)[1]; assert.equal(window.show().split('\n')[line].slice(character, character + 4), 'note'); assert.deepEqual(window.texts('a'), []);
});

test('what was not read whole is asked for, and a source that is connected is always asked', async t => {
  const window = start(t, { servers: { a: { ...TWINS.a, schemas: { ...TWINS.a.schemas, shop: ['orders'] } }, b: TWINS.b } }), { ids, sources } = window; await window.keep('a', 'b'); isQuiet(window);
  await window.objects.openTableDefinition({ schema: 'shop', name: 'orders', kind: 'table' }, undefined, undefined, { sourceId: ids.a }); assert.deepEqual([window.texts('a'), window.show().includes('a_id')], [['show shop.orders'], true]);
  await sources.connect(ids.b); window.texts('b'); await window.run('rocketbrain.db.openObjectSource', await window.row('B', 'crm', 'tables', 'orders')); assert.deepEqual([window.texts('b'), window.texts('a')], [['show crm.orders'], []]);
});

test('a table that is gone is told by its name, and a stopped server by its error', async t => {
  const window = start(t), { servers, vscode, objects } = window; await window.keep('a', 'b'); isQuiet(window);
  await window.run('rocketbrain.db.openObjectSource', await window.row('A', 'crm', 'tables', 'orders')); const { uri } = vscode.window.activeTextEditor.document, before = window.show();
  servers.a.schemas.crm = []; await assert.rejects(objects.refresh(uri), /^Error: A: the table "orders" in "crm" is no longer visible/u);
  await window.sources.detach(window.ids.a); window.stop('a'); await assert.rejects(objects.refresh(uri), /refused the connection/u);
  assert.equal(window.show(), before, 'the text stays'); assert.deepEqual(window.texts('b'), []);
});

test('a row of a server that its source does not lead to any more is refused', async t => {
  const window = start(t), { rows } = window; await window.keep('a', 'b'); const row = await window.row('A', 'crm', 'tables', 'orders'); isQuiet(window);
  Object.assign(rows[0], { revision: 'a-2', profile: { ...rows[0].profile, host: 'b.test' } }); window.changes.fire();
  await window.run('rocketbrain.db.openObjectSource', row); assert.match(window.errors[0], /settings of this data source were changed/u); assert.deepEqual([isQuiet(window), window.shown], [nothing, []]);
});

test('the rows of a definition are opened by its own source, which nobody has to connect before', async t => {
  const window = start(t); await window.keep('a', 'b'); await window.sources.connect(window.ids.b); isQuiet(window);
  await window.run('rocketbrain.db.openObjectSource', await window.row('A', 'crm', 'tables', 'orders')); await window.run('rocketbrain.db.openDdlTableData', window.vscode.window.activeTextEditor.document.uri);
  assert.deepEqual([window.opened, isQuiet(window), window.sources.front().id], [[['data', 'a', { schema: 'crm', name: 'orders', kind: 'table' }]], nothing, window.ids.b]);
});

test('nothing is shown of an untrusted folder', async t => {
  const window = start(t); await window.keep('a'); const row = await window.row('A', 'crm', 'tables', 'orders'); window.vscode.workspace.isTrusted = false; isQuiet(window);
  await window.run('rocketbrain.db.openObjectSource', row); assert.deepEqual([window.shown, window.errors.length, isQuiet(window)], [[], 1, nothing]);
});
