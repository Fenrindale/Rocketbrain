'use strict';

// How an action gets from a row of Database Explorer to the object on the server (src/db/live-row.js), over the real tree and the real sources.

const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { test } = require('node:test');
const { buildSync } = require('esbuild');
const { newBindings } = require('../desktop/keyboard-defaults.cjs');
const { OTHER_COMMANDS, ROW_COMMANDS, createLiveRows } = require('../src/db/live-row');
const { keptExplorer } = require('./helpers/kept-explorer');

const servers = () => ({ a: { schemas: { shop: ['orders', 'people', { name: 'v_orders', kind: 'view' }, { name: 'total', kind: 'function' }], shop_test: ['orders'] }, shown: ['shop', 'shop_test'] }, b: { schemas: { shop: ['orders', 'parts'] } } });
async function explorer(t, options) { const window = keptExplorer({ servers: servers(), ...options }); t.after(() => window.close()); await window.keep('a', 'b'); window.questions('a'); window.questions('b'); window.events.length = 0; return window; }
const way = ['A', 'shop', 'tables', 'orders'];
/** An action that writes down what it got: the names of the rows and whether they stand on a connection. */
function recorder() { const calls = []; const action = (item, items, ...more) => { calls.push({ item, items, more }); return 'done'; }; return { calls, action }; }
const nameOf = row => row && `${row.sourceId?.[0] ?? ''} ${row.schemaName ?? ''}.${row.label}`;

test('an address names the source, the schema and the object, and needs no connection', async t => {
  const w = await explorer(t), a = w.ids.a, at = async (...labels) => w.live.address(await w.row(...labels));
  assert.deepEqual(await at('A'), { sourceId: a, kind: 'source', name: 'A' });
  assert.deepEqual(await at('A', 'shop_test'), { sourceId: a, schema: 'shop_test', kind: 'schema', name: 'shop_test' });
  assert.deepEqual(await at(...way), { sourceId: a, schema: 'shop', kind: 'table', name: 'orders' });
  assert.deepEqual(await at('A', 'shop', 'views', 'v_orders'), { sourceId: a, schema: 'shop', kind: 'view', name: 'v_orders' });
  assert.deepEqual(await at(...way, 'columns'), { sourceId: a, schema: 'shop', kind: 'folder', name: 'columns', table: 'orders' });
  assert.deepEqual(await at(...way, 'columns', 'id'), { sourceId: a, schema: 'shop', kind: 'column', name: 'id', table: 'orders', part: 'column:id' });
  assert.deepEqual(await at('A', 'shop', 'routines', 'total'), { sourceId: a, schema: 'shop', kind: 'function', name: 'total' });
  assert.equal(w.live.address({ kind: 'jdbc-table', label: 'x' }), undefined); assert.deepEqual(w.questions('a'), []);
});

test('each row is found again at its address, without a connection and with all View Options', async t => {
  const given = servers(); given.a.schemas.shop.push('app_one', 'app_two', { name: 'app_three', kind: 'view' }, { name: 'app_four', kind: 'view' }, { name: 'late', kind: 'trigger', table: 'orders' }, { name: 'total', kind: 'procedure' });
  const w = await explorer(t, { servers: given, queryFiles: () => ['file:///home/one.sql', 'file:///work/one.sql'] }); let count = 0;
  const walk = async rows => { for (const row of rows) { const address = w.live.address(row); if (address) { count++; assert.equal((await w.tree.rowOf(address))?.id, row.id, JSON.stringify(address)); } if (row.collapsibleState) await walk(await w.tree.getChildren(row)); } };
  for (const options of [{}, { databasesAndSchemas: true }, { objectsByPrefix: true }, { separateRoutines: true }, { groupSchemaObjects: false }, { elementsUnderSchema: true, groupSchemaObjects: true }]) { Object.assign(w.options, options); count = 0; await walk(await w.tree.getChildren()); assert.ok(count > 40, count); }
  assert.deepEqual([w.questions('a'), w.questions('b')], [[], []]);
});

test('a kept row, a connection, and the same row on it: the source in front stays', async t => {
  const w = await explorer(t, { maxConnected: 2 }), kept = await w.row(...way); await w.sources.connect(w.ids.b); w.questions('b');
  assert.equal(kept.catalogEpoch, undefined); const row = await w.live.ready(kept), record = w.sources.record(w.ids.a);
  assert.deepEqual([row.id, row.kind, row.schemaName, row.catalogEpoch, row.catalogConnection], [kept.id, 'table', 'shop', record.epoch, kept.catalogConnection]); assert.ok(record.db);
  assert.equal(w.sources.front().id, w.ids.b); assert.deepEqual([w.questions('a'), w.questions('b')], [['login', 'read shop'], []]);
});

test('an action that writes reads the schema again unless this connection did, and then works on what is there now', async t => {
  const w = await explorer(t), other = await w.row('A', 'shop_test', 'tables', 'orders'); w.servers.a.schemas.shop_test[0] = { name: 'orders', columns: [{ name: 'id', type: 'bigint' }, { name: 'late', type: 'int' }] };
  const row = await w.live.ready(other, { fresh: true }); assert.deepEqual(row.table.columns.map(({ name }) => name), ['id', 'late']); assert.deepEqual(w.questions('a').filter(asked => !asked.startsWith('list')), ['login', 'read shop', 'read shop_test']); await w.settle(); w.questions('a');
  await w.live.ready(row, { fresh: true }); await w.live.ready(await w.row(...way), { fresh: true }); assert.deepEqual(w.questions('a'), [], 'both schemas were read over this connection');
  await w.sources.detach(w.ids.a); await w.live.ready(other); assert.deepEqual(w.questions('a').filter(asked => !asked.startsWith('list')), ['login', 'read shop'], 'what reads takes the rows as they were read last');
});

test('a table with the same name in another schema or on another server is never taken for the one of the row', async t => {
  const w = await explorer(t, { maxConnected: 2 }), kept = await w.row('A', 'shop_test', 'tables', 'orders'), own = await w.row(...way); delete w.servers.a.schemas.shop_test;
  await assert.rejects(w.live.ready(kept, { fresh: true }), /A: the schema "shop_test" is not on the server any more/u);
  await w.sources.detach(w.ids.a); w.servers.a.schemas = { shop: ['people'], shop_test: ['orders'] }; await w.sources.connect(w.ids.b);
  await assert.rejects(w.live.ready(own, { fresh: true }), /A: the table "orders" in "shop" is not there any more/u);
});

test('a source nobody knows is an error, and never the one in front', async t => {
  const w = await explorer(t); await w.sources.connect(w.ids.b); const row = await w.row(...way), { calls, action } = recorder(); w.rows.splice(0, 1); w.changes.fire(); await w.settle(); w.questions('b');
  for (const kind of ['read', 'write', 'front']) await assert.rejects(w.live.adapt(kind, action)(row), /data source/iu);
  assert.deepEqual([calls, w.questions('b')], [[], []]);
});

test('five chosen rows stay five, and one of them is the row of the command', async t => {
  const five = ['one', 'two', 'three', 'four', 'five'], w = await explorer(t, { servers: { a: { schemas: { shop: five } }, b: {} } });
  const rows = []; for (const name of five) rows.push(await w.row('A', 'shop', 'tables', name));
  for (const kind of ['read', 'write', 'front']) {
    const { calls, action } = recorder(); await w.sources.detach(w.ids.a);
    assert.equal(await w.live.adapt(kind, action)(rows[2], rows, 'more'), 'done');
    const [{ item, items, more }] = calls; assert.deepEqual([items.map(({ label }) => label), item.label, items.indexOf(item), more], [five, 'three', 2, ['more']]);
    assert.ok(items.every(row => row.catalogEpoch === w.sources.record(w.ids.a).epoch));
  }
  // From a key or a button the command comes without a row.
  const { calls, action } = recorder(); w.view.select(...rows); await w.live.adapt('write', action)(); assert.deepEqual([calls[0].items.length, calls[0].item.label], [5, 'five']);
});

test('3,000 chosen rows are found in one walk through the tree', async t => {
  const names = Array.from({ length: 3000 }, (_, at) => `t${at}`), w = await explorer(t, { servers: { a: { schemas: { shop: names } }, b: {} } }), rows = await w.tree.getChildren(await w.row('A', 'shop', 'tables')), { calls, action } = recorder();
  const { getChildren } = w.tree; let opened = 0; w.tree.getChildren = function (row) { opened++; return getChildren.call(this, row); };
  const started = performance.now(); await w.live.adapt('write', action)(rows[0], rows); assert.deepEqual([calls[0].items.length, calls[0].items.at(-1).label], [3000, rows.at(-1).label]); assert.ok(opened < 10, opened); assert.ok(performance.now() - started < 3000);
});

test('one gone row ends the action for all of them, and is told by its name', async t => {
  const w = await explorer(t), { calls, action } = recorder(), rows = [await w.row(...way), await w.row('A', 'shop', 'tables', 'people')]; w.servers.a.schemas.shop = ['people'];
  await assert.rejects(w.live.adapt('write', action)(rows[0], rows), error => { assert.match(error.message, /^A: the table "orders" in "shop" is not there any more\./u); assert.equal(error.code, 'ROCKETBRAIN_ROW_GONE'); return true; });
  w.servers.a.schemas.shop = []; await w.sources.refresh(w.ids.a); await assert.rejects(w.live.adapt('read', action)(rows[0], rows), /^Error: A: the table "orders" in "shop", the table "people" in "shop" are not there any more/u);
  assert.deepEqual(calls, []);
});

test('no password, no action, and no error either', async t => {
  const w = await explorer(t, { saved: () => true }), { calls, action } = recorder(); w.passwords.delete('a');
  assert.equal(await w.live.adapt('write', action)(await w.row(...way)), undefined); assert.deepEqual([calls, w.asked, w.sources.phaseOf(w.ids.a)], [[], ['a'], 'kept']);
});

test('in a folder nobody trusts nothing connects', async t => {
  const w = await explorer(t), row = await w.row(...way), { calls, action } = recorder(); w.vscode.workspace.isTrusted = false;
  for (const kind of ['read', 'write', 'front', 'front write']) await assert.rejects(w.live.adapt(kind, action)(row), /Trust this workspace/u); assert.deepEqual([calls, w.questions('a')], [[], []]);
});

test('a stopped server ends the action with its error, once', async t => {
  const told = { isTelling: false, mark: () => 1, isTold: () => told.isTelling }, w = await explorer(t), { calls, action } = recorder(); w.stop('a');
  await assert.rejects(w.live.adapt('read', action)(await w.row(...way)), /refused the connection/u);
  const live = createLiveRows({ sources: w.sources, tree: w.tree, toldFailures: () => told }); t.after(() => live.dispose()); told.isTelling = true;
  assert.equal(await live.adapt('read', action)(await w.row(...way)), undefined, 'a balloon told it'); assert.deepEqual(calls, []); assert.deepEqual(await w.labels('A'), ['shop', 'shop_test'], 'the rows stay');
});

test('a kept action never connects and gets the row as it is', async t => {
  const w = await explorer(t), row = await w.row(...way), { calls, action } = recorder(); w.stop('a');
  await w.live.adapt('kept', action)(row, [row]); w.view.select(row); await w.live.adapt('kept', action)();
  assert.ok(calls.every(({ item, items }) => item === row && items[0] === row)); assert.deepEqual(w.questions('a'), []);
});

test('rows of another engine go through untouched, and connect nothing', async t => {
  const w = await explorer(t), { calls, action } = recorder(), row = { kind: 'sqlite-object', label: 'x' };
  for (const kind of ['kept', 'read', 'write', 'front', 'front write']) await w.live.adapt(kind, action)(row, [row], 1);
  assert.ok(calls.every(({ item, items, more }) => item === row && items[0] === row && more[0] === 1)); assert.deepEqual([w.questions('a'), w.questions('b')], [[], []]);
});

test('an action that works in front takes rows of the default schema only', async t => {
  const w = await explorer(t, { maxConnected: 2 }), { calls, action } = recorder(); await w.sources.connect(w.ids.b); w.questions('a');
  for (const kind of ['front', 'front write']) await assert.rejects(w.live.adapt(kind, action)(await w.row('A', 'shop_test', 'tables', 'orders')), /default schema of the data source only\. That is "shop" of A/u); assert.deepEqual([calls, w.questions('a')], [[], []]);
  await w.live.adapt('front', action)(await w.row(...way)); assert.deepEqual([nameOf(calls[0].item), w.sources.front().id], ['a shop.orders', w.ids.a]);
  await w.sources.connect(w.ids.b); await w.live.adapt('front write', action)(await w.row(...way)); assert.deepEqual([nameOf(calls[1].item), w.sources.front().id], ['a shop.orders', w.ids.a]);
});

test('an action that hands on a bare name does not begin when another source came to the front meanwhile', async t => {
  const w = await explorer(t, { maxConnected: 2 }), { calls, action } = recorder(), row = await w.row(...way); await w.sources.connect(w.ids.b);
  const watching = w.sources.onDidChange(({ sourceId, kind }) => { if (kind === 'connected' && sourceId === w.ids.a) w.sources.bringForward(w.ids.b); }); t.after(() => watching.dispose());
  await assert.rejects(w.live.adapt('front', action)(row), /A: another data source came to the front meanwhile/u); assert.deepEqual([calls, w.sources.front().id, w.sources.isConnected(w.ids.a)], [[], w.ids.b, true]);
  await w.live.adapt('read', action)(row); assert.deepEqual([nameOf(calls[0].item), w.sources.front().id], ['a shop.orders', w.ids.b]);
  watching.dispose(); await w.live.adapt('front', action)(row); assert.deepEqual([calls.length, w.sources.front().id], [2, w.ids.a]);
});

test('rows of two sources: reading takes them, writing does not', async t => {
  const w = await explorer(t), rows = [await w.row(...way), await w.row('B', 'shop', 'tables', 'parts')], { calls, action } = recorder();
  for (const kind of ['write', 'front']) await assert.rejects(w.live.adapt(kind, action)(rows[0], rows), /Choose rows of one data source/u);
  await w.live.adapt('read', action)(rows[0], rows); assert.deepEqual([calls.length, calls[0].items.map(nameOf)], [1, ['a shop.orders', 'b shop.parts']]); assert.deepEqual([w.questions('a'), w.questions('b')], [[], []]);
});

test('a read-only source refuses each writing action before it connects', async t => {
  const given = servers(); given.a.profile = { writeProtection: { connectionReadOnly: true } }; const w = await explorer(t, { servers: given }), { calls, action } = recorder();
  for (const kind of ['write', 'front write']) await assert.rejects(w.live.adapt(kind, action)(await w.row(...way)), /read only/u); assert.deepEqual([calls, w.questions('a')], [[], []]);
  await w.live.adapt('read', action)(await w.row(...way)); assert.equal(calls.length, 1);
});

test('after the address of a source was changed nothing is written on the word of a row of the server before', async t => {
  const w = await explorer(t); await w.sources.connect(w.ids.a); await w.settle(); const connected = await w.row(...way), row = w.rows[0], { calls, action } = recorder();
  w.rows[0] = { ...row, revision: 'a-2', profile: { ...row.profile, port: 3307 } }; w.changes.fire(); await w.settle(); w.questions('a');
  for (const kind of ['read', 'write', 'front']) await assert.rejects(w.live.adapt(kind, action)(connected), /settings|changed/u); assert.deepEqual(w.questions('a'), []);
  await w.sources.refresh(w.ids.a); for (const kind of ['read', 'write', 'front']) await assert.rejects(w.live.adapt(kind, action)(connected), /settings of this data source were changed since this row was read/u); assert.deepEqual(calls, []);
  await w.live.adapt('write', action)(await w.row(...way)); assert.equal(calls.length, 1);
});

test('a source that is closed while its action gets ready does nothing', async t => {
  const w = await explorer(t), { calls, action } = recorder(), open = w.servers.a.shut('login'), over = w.live.adapt('write', action)(await w.row(...way));
  await w.settle(); await w.sources.disconnect(w.ids.a); open(); assert.deepEqual([await over, calls, w.sources.phaseOf(w.ids.a)], [undefined, [], 'kept']);
});

/** Every command of the view: the menus and keys of package.json, the menus of the desktop for a data source and what is below it, and the keys of the desktop. */
function commandsOfTheView() {
  const { menus, keybindings } = require('../package.json').contributes, ofView = /(?:view|focusedView) == rocketbrain\.databases\b/u, found = new Set(), seen = new Set();
  const take = list => { for (const { command, submenu } of list ?? []) { if (command) found.add(command); if (submenu && !seen.has(submenu)) { seen.add(submenu); take(menus[submenu]); } } };
  for (const place of ['view/title', 'view/item/context']) take(menus[place].filter(({ when }) => ofView.test(when ?? '')));
  take(keybindings.filter(({ when }) => ofView.test(when ?? '')));
  const code = buildSync({ entryPoints: [path.join(__dirname, '../desktop/workbench/rocketbrainDatabaseTreeMenu.ts')], bundle: true, write: false, format: 'cjs', platform: 'node', external: ['vs/*'] }).outputFiles[0].text, module = { exports: {} };
  new Function('module', 'exports', 'require', code)(module, module.exports, require);
  const walk = rows => { for (const row of rows) if (typeof row === 'object') { if (row.c) found.add(row.c); walk(row.s ?? []); } }; for (const { rows, items } of module.exports.databaseTreeMenus([])) walk(rows ?? items);
  // The menu of the row of a data source, which a line of the menu file holds, and the keys.
  const line = fs.readFileSync(path.join(__dirname, '../desktop/workbench/rocketbrainTitlebarMenu.ts'), 'utf8').split('\n').find(text => text.startsWith('export const datagripContextMenuSpec'));
  walk(JSON.parse(line.slice(line.indexOf('= [') + 2, line.lastIndexOf(']') + 1)).find(({ place }) => place === 'database-data-source').items); take(newBindings.filter(([, , when]) => ofView.test(when ?? '')).map(([, command]) => ({ command })));
  return [...found].filter(id => id.startsWith('rocketbrain.') && !['rocketbrain.desktop.settingsDialog'].includes(id));
}
test('each command of the menus and keys of Database Explorer has a kind, and none has two', () => {
  const known = new Set([...Object.keys(ROW_COMMANDS), ...OTHER_COMMANDS]);
  const commands = commandsOfTheView(); assert.ok(commands.length > 170, commands.length);
  assert.deepEqual(commands.filter(id => !known.has(id)), [], 'put it into ROW_COMMANDS of src/db/live-row.js, or into OTHER_COMMANDS when it takes no row of MySQL or MariaDB');
  assert.equal(known.size, Object.keys(ROW_COMMANDS).length + OTHER_COMMANDS.length); assert.deepEqual([...new Set(Object.values(ROW_COMMANDS))].sort(), ['front', 'front write', 'kept', 'read', 'write']);
});

test('a command goes by its kind, and one without a kind is an error at once', async t => {
  const w = await explorer(t), { calls, action } = recorder(); await w.live.command('rocketbrain.db.tree.drop', action)(await w.row(...way)); assert.equal(calls[0].item.catalogEpoch, w.sources.record(w.ids.a).epoch);
  assert.throws(() => w.live.command('rocketbrain.db.tree.unheard', action), /has no kind/u); assert.throws(() => w.live.adapt('unheard', action), /Unknown kind/u);
});

test('in a tree without kept rows, as the plain extension has it, the same actions find the rows of the connected source', async t => {
  const w = await explorer(t); await w.sources.connect(w.ids.a); w.tree.attachSources(undefined); await w.row('A', 'shop'); await w.settle();
  const { calls, action } = recorder(), row = await w.row(...way), column = await w.row(...way, 'columns', 'id'), total = await w.row('A', 'shop', 'routines', 'total');
  await w.live.adapt('write', action)(row, [row, column, total]); assert.deepEqual(calls[0].items.map(({ id }) => id), [row, column, total].map(({ id }) => id));
  await w.live.adapt('read', action)(await w.row('B')); assert.deepEqual([calls[1].item.label, w.sources.front().id], ['B', w.ids.b]);
});
