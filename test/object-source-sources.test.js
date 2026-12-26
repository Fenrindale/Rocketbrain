'use strict';

// The texts of the objects of several MySQL and MariaDB data sources. Each table of the servers here has a column that names its server, so a text that
// comes from another one than was asked is seen at once.

const test = require('node:test');
const assert = require('node:assert/strict');
const { catalogWindow } = require('./helpers/catalog-window');
const { idOf, settle } = require('./helpers/mysql-sources-fake');

const SCHEMAS = { a: { schemas: { shop: ['orders'], stock: ['boxes'] } }, b: { schemas: { shop: ['orders'], garden: ['beds'] } } }, orders = { schema: 'shop', name: 'orders', kind: 'table' };
const start = (t, given) => { const window = catalogWindow({ servers: SCHEMAS, ...given }); t.after(() => window.dispose()); return window; };
const both = async window => { await window.sources.connect(window.ids.a); await window.sources.connect(window.ids.b); window.questions('a'); window.questions('b'); };
const loginsOf = window => Object.values(window.servers).map(server => server.logins);

test('a text comes from the source that was named, whichever is in front', async t => {
  const window = start(t, { maxConnected: 2 }), { objects, ids } = window; await both(window);
  const readers = { source: options => objects.readSource(orders, () => {}, options).then(value => value.source), text: options => objects.sourceText(orders, options), view: options => objects.open(orders, options).then(value => value.source) };
  for (const [name, read] of Object.entries(readers)) assert.deepEqual([/a_id/u.test(await read({ sourceId: ids.a })), /b_id/u.test(await read({ sourceId: ids.b })), /b_id/u.test(await read())], [true, true, true], name);
  const listed = await objects.listObjects({ sourceId: ids.a, schema: 'stock', kind: 'table' }); assert.deepEqual(listed.items.map(item => item.name), ['boxes']);
  assert.deepEqual((await objects.listSchemas({ sourceId: ids.a.toUpperCase() })).items.map(item => item.name), ['shop', 'stock']);
  const place = await objects.definition({ object: orders, sourceId: ids.a }); assert.match(window.text(place.uri), /a_id/u);
  const own = objects.sourceReaders(ids.a); assert.deepEqual([await own.dialect(), /a_id/u.test((await own.viewSource({ schema: 'shop', name: 'orders' }).catch(error => ({ sql: error.message }))).sql)], ['mariadb', false], 'the table is no view');
  assert.match(await own.script({ kind: 'table', ...orders }), /a_id/u);
});

test('an id nobody knows, and one that is missing, is an error and asks no server', async t => {
  const window = start(t, { maxConnected: 2 }), { objects, ids } = window; await both(window);
  for (const sourceId of [idOf('c'), undefined, null, '']) for (const ask of [() => objects.open(orders, { sourceId }), () => objects.readSource(orders, () => {}, { sourceId }), () => objects.sourceText(orders, { sourceId }), () => objects.listObjects({ sourceId, schema: 'shop', kind: 'table' }),
    () => objects.listSchemas({ sourceId }), () => objects.definition({ object: orders, sourceId }), () => objects.search({ term: 'orders', sourceId }), () => objects.openTableDefinition(orders, undefined, undefined, { sourceId }), async () => objects.sourceReaders(sourceId)]) await assert.rejects(ask(), /was removed/u);
  assert.deepEqual([window.questions('a'), window.questions('b'), window.shown], [[], [], []]); assert.equal(window.sources.front().id, ids.b);
});

test('each source answers its own questions one after the other, and no source waits for another', async t => {
  const window = start(t, { maxConnected: 2 }), { objects, ids, servers } = window; await both(window);
  const open = servers.a.shut('question'), order = [], ask = (letter, name) => objects.sourceText(orders, { sourceId: ids[letter] }).then(() => order.push(name));
  const all = [ask('a', 'a1'), ask('a', 'a2'), ask('b', 'b1')]; await all[2]; await settle(); assert.deepEqual([order, window.questions('a')], [['b1'], []]);
  open(); await Promise.all(all); assert.deepEqual([order, window.questions('a')], [['b1', 'a1', 'a2'], ['show shop.orders', 'show shop.orders']]);
});

test('sixteen questions wait for one source at most', async t => {
  const window = start(t, { maxConnected: 2 }), { objects, ids, servers } = window; await both(window); const open = servers.a.shut('question');
  const all = Array.from({ length: 16 }, () => objects.sourceText(orders, { sourceId: ids.a })); await assert.rejects(objects.sourceText(orders, { sourceId: ids.a }), /pending object source/u);
  assert.match(await objects.sourceText(orders, { sourceId: ids.b }), /b_id/u); open(); await Promise.all(all);
});

test('a question that waits goes to no other source when its own one loses the connection', async t => {
  const window = start(t), { objects, ids, servers, sources } = window; await sources.connect(ids.a);
  const open = servers.a.shut('question'), asked = objects.open(orders), waiting = objects.open(orders), over = Promise.allSettled([asked, waiting]); await settle();
  await sources.connect(ids.b); open(); for (const { status, reason } of await over) { assert.equal(status, 'rejected'); assert.match(reason.message, /connection changed/u); }
  assert.deepEqual([window.questions('b'), window.shown, loginsOf(window)], [[], [], [1, 1]]);
  assert.match((await objects.open(orders)).source, /b_id/u);
});

test('what the user opens connects its source, and what happens by itself asks for nothing', async t => {
  const window = start(t, { saved: ({ letter }) => letter === 'b', answer: () => 'right' }), { objects, ids, sources, asked } = window; await sources.connect(ids.b);
  for (const ask of [() => objects.listObjects({ sourceId: ids.a, schema: 'shop', kind: 'table' }), () => objects.sourceText(orders, { sourceId: ids.a }), () => objects.definition({ object: orders, sourceId: ids.a }), () => objects.confirmObjectReference({ ...orders, kind: 'procedure' }, () => {}, { sourceId: ids.a })]) await assert.rejects(ask(), { code: 'ROCKETBRAIN_CANCELLED' });
  assert.deepEqual([loginsOf(window), asked, sources.front().id], [[0, 1], [], ids.b]);
  assert.match((await objects.open(orders, { sourceId: ids.a })).source, /a_id/u); assert.deepEqual([loginsOf(window), asked], [[1, 1], ['a']]);
});

test('a text stays while its source is connected, and goes with that connection only', async t => {
  const window = start(t, { maxConnected: 2 }), { objects, ids, sources, vscode } = window; await both(window);
  const shownNow = () => vscode.window.activeTextEditor.document.uri; await objects.open(orders, { sourceId: ids.a }); const one = shownNow(); await objects.open(orders, { sourceId: ids.b }); const other = shownNow();
  assert.notEqual(one.toString(), other.toString()); assert.deepEqual(objects.captureNavigationTarget({ uri: one, isClosed: false, getText: () => window.text(one) }).sourceId, ids.a);
  await sources.refresh(ids.a); assert.match(window.text(one), /a_id/u, 'a read of the schemas is no other connection');
  window.servers.a.asked.length = 0; await objects.refresh(one); assert.deepEqual([window.questions('a'), window.questions('b').length], [['show shop.orders'], 1], 'it is read again where it came from');
  await sources.disconnect(ids.a); assert.match(window.text(one), /no longer available/u); assert.match(window.text(other), /b_id/u);
});

test('the definition of a table is read again from its own source after another one was in front', async t => {
  const window = start(t), { objects, ids, sources, vscode, opened, run } = window; await sources.connect(ids.b);
  await objects.openTableDefinition(orders, undefined, undefined, { sourceId: ids.a }); const uri = vscode.window.activeTextEditor.document.uri; assert.deepEqual([uri.path, sources.front().id], ['/Database/A/shop/tables/orders', ids.a]); assert.match(window.text(uri), /a_id/u);
  await sources.connect(ids.b); assert.match(window.text(uri), /a_id/u); window.questions('b');
  await run('rocketbrain.db.openDdlTableData', uri); assert.deepEqual([opened, window.questions('b')], [[['data', ids.a, orders]], []]);
  await sources.connect(ids.b); window.servers.a.schemas.shop.length = 0; await assert.rejects(objects.refresh(uri), /no longer visible/u); assert.deepEqual(window.questions('b'), []);
  // A connection that does not come about says so, and nothing is asked elsewhere.
  window.passwords.delete('a'); await sources.connect(ids.b); await assert.rejects(objects.refresh(uri), /Connect A in Database Explorer/u); assert.deepEqual(window.questions('b'), []);
});

test('neither to read a definition nor to see its rows brings a source to the front', async t => {
  const window = start(t, { maxConnected: 2 }), { objects, ids, sources, vscode, opened, run } = window; await both(window);
  await objects.openTableDefinition(orders, undefined, undefined, { sourceId: ids.a }); const { uri } = vscode.window.activeTextEditor.document; assert.match(window.text(uri), /a_id/u); assert.equal(sources.front().id, ids.b);
  await run('rocketbrain.db.openDdlTableData', uri); assert.deepEqual([opened, sources.front().id], [[['data', ids.a, orders]], ids.b]);
});

test('a row of Database Explorer opens the object of its own source', async t => {
  const window = start(t, { maxConnected: 2, isPlain: true }), { ids, errors, run, vscode } = window; await both(window);
  const browse = row => run('rocketbrain.db.openObjectSource', { table: { name: 'orders', kind: 'table' }, ...row }), text = () => window.text(vscode.window.activeTextEditor.document.uri);
  await browse({ catalogProfileId: ids.a }); assert.match(text(), /a_id/u); await browse({}); assert.match(text(), /b_id/u); window.questions('b');
  await browse({ catalogProfileId: idOf('c') }); await browse({ catalogConnection: 'a connection that is gone' }); assert.deepEqual([errors.length, window.questions('b')], [2, []]);
});

test('the lists of a choice go on while schemas are read, and end with their connection', async t => {
  const window = start(t, { isPlain: true }), { ids, sources, picks, asks, errors, run, vscode } = window; await sources.connect(ids.a);
  picks.push(async items => { await sources.refresh(ids.a); return items.find(item => item.label === 'stock'); }, 'Table', 'boxes'); await run('rocketbrain.db.openObjectSource'); assert.deepEqual([asks.length, errors], [3, []]); assert.match(window.text(vscode.window.activeTextEditor.document.uri), /`boxes`/u);
  picks.push(async items => { await sources.connect(ids.b); return items[0]; }); window.questions('b'); await run('rocketbrain.db.openObjectSource'); assert.match(errors[0], /connection changed/u); assert.deepEqual(window.questions('b'), []);
});
