'use strict';

// The schemas and objects of several MySQL and MariaDB data sources: whose they are, what is there without a connection, and what is read of a server.

const test = require('node:test');
const assert = require('node:assert/strict');
const { catalogWindow } = require('./helpers/catalog-window');
const { catalogOf, idOf, readTooLong, refused, settle } = require('./helpers/mysql-sources-fake');

const SCHEMAS = { a: { schemas: { shop: ['orders', 'people'], stock: ['boxes'], audit: ['log'] } }, b: { schemas: { shop: ['trees'], garden: ['beds'] } } };
const PREFIX = 'rocketbrain.schemaCatalog.', names = page => page.items.map(item => item.name);
const start = (t, given) => { const window = catalogWindow({ servers: SCHEMAS, ...given }); t.after(() => window.dispose()); return window; };
const loginsOf = window => Object.values(window.servers).map(server => server.logins);

test('each source has its own schemas, and those of one without a connection are the ones that were read last', async t => {
  const window = start(t), { catalog, sources, ids } = window;
  await sources.refresh(ids.a); await sources.refresh(ids.b); window.questions('a'); window.questions('b');
  assert.deepEqual([sources.front().id, sources.record(ids.a).db], [ids.b, undefined]);
  const own = await catalog.available(ids.a); assert.deepEqual([own.names.sort(), own.truncated, own.kinds.map(item => item.kind).slice(0, 3)], [['audit', 'shop', 'stock'], false, ['table', 'view', 'procedure']]);
  assert.deepEqual((await catalog.available()).names, ['garden', 'shop'], 'without an id it is the source in front');
  assert.deepEqual([window.questions('a'), window.questions('b')], [[], ['schemas']]);
  // The same schema has other objects there. Those of an unconnected source are there too.
  assert.deepEqual([names(await catalog.list('shop', 'table', '', ids.a)), names(await catalog.list('shop', 'table', '', ids.b)), names(await catalog.list('shop', 'table'))], [['orders', 'people'], ['trees'], ['trees']]);
  await catalog.select(['garden']); assert.deepEqual([catalog.selection(ids.a).schemas, catalog.selection(ids.b).schemas, catalog.selection().schemas], [['shop'], ['garden'], ['garden']]);
  assert.deepEqual(loginsOf(window), [1, 1]);
});

test('an id nobody knows is an error, also where a source is in front', async t => {
  const { catalog, sources, ids, servers } = start(t); await sources.connect(ids.a);
  for (const ask of [() => catalog.available(idOf('c')), () => catalog.select(['stock'], idOf('c')), () => catalog.list('shop', 'table', '', idOf('c')), async () => catalog.selection(idOf('c')), async () => catalog.frame(idOf('c')), () => catalog.refresh({ profileId: idOf('c') })]) await assert.rejects(ask(), /was removed/u);
  assert.deepEqual([catalog.selection().schemas, servers.a.asked.length, catalog.isIntrospected(idOf('c'), 'shop')], [['shop'], 0, false]);
  // A row of a connection that is gone means no other one.
  await assert.rejects(catalog.refresh({ catalogConnection: 'another', schemaName: 'shop' }), /Choose a data source/u);
});

test('the list of a source without a connection offers what was read, and connects nothing', async t => {
  const window = start(t), { catalog, sources, ids, picks, asks, errors } = window;
  await sources.refresh(ids.a); await sources.refresh(ids.b); const before = catalog.frame(ids.a);
  await window.run(`${PREFIX}select`, { kind: 'profile', profileId: ids.a });
  assert.deepEqual([asks.at(-1).labels.sort(), asks.at(-1).picked, catalog.selection(ids.a).schemas], [['audit', 'shop', 'stock'], ['shop'], ['shop']], 'closed without a choice');
  assert.deepEqual(catalog.frame(ids.a), before);
  picks.push(['shop', 'stock']); await window.run(`${PREFIX}select`, { kind: 'profile', profileId: ids.a }); await settle();
  assert.deepEqual([catalog.selection(ids.a).schemas, catalog.selection(ids.b).schemas, loginsOf(window), sources.front().id, errors], [['shop', 'stock'], ['shop'], [1, 1], ids.b, []]);
  // Nothing was read of it yet, and that is said. The next Refresh reads it, after the default schema.
  await assert.rejects(catalog.list('stock', 'table', '', ids.a), /not read yet/u); window.servers.a.reads.length = 0;
  await window.run(`${PREFIX}refresh`, { kind: 'profile', profileId: ids.a }); assert.deepEqual([window.servers.a.reads, names(await catalog.list('stock', 'table', '', ids.a))], [['shop', 'stock'], ['boxes']]);
  await assert.rejects(catalog.select(['nowhere'], ids.b), /visible to the current account/u);
});

test('an object of a source without a connection connects it to be opened', async t => {
  const window = start(t), { catalog, sources, ids, errors, vscode } = window; await sources.refresh(ids.a); await sources.connect(ids.b); window.questions('b');
  await window.run(`${PREFIX}open`, { object: { schema: 'shop', kind: 'table', name: 'orders' }, offer: catalog.frame(ids.a) });
  assert.match(window.text(vscode.window.activeTextEditor.document.uri), /a_id/u); assert.deepEqual([errors, window.questions('b'), loginsOf(window)], [[], [], [2, 1]]);
});

test('a source that was never read has nothing to offer', async t => {
  const window = start(t), { catalog, ids, errors, asks } = window;
  await assert.rejects(catalog.available(ids.a), /not read yet/u); await window.run(`${PREFIX}select`, { profileId: ids.a });
  assert.deepEqual([asks, loginsOf(window), errors.length], [[], [0, 0], 1]); assert.match(errors[0], /not read yet/u);
});

test('schemas that come to the shown ones are read whole one after the other, and each is there as soon as it was read', async t => {
  const window = start(t), { catalog, sources, servers, ids } = window, told = []; await sources.connect(ids.a); servers.a.reads.length = 0;
  catalog.onDidChange(({ sourceId, schema }) => told.push([window.letterOf(sourceId), schema])); const open = servers.a.shut('audit');
  assert.deepEqual(await catalog.select(['shop', 'stock', 'audit']), ['shop', 'stock', 'audit']); await settle(); window.questions('a');
  assert.deepEqual([servers.a.reads, told.filter(([, schema]) => schema)], [['stock', 'audit'], [['a', 'stock']]]);
  assert.deepEqual([names(await catalog.list('stock', 'table')), window.questions('a')], [['boxes'], []], 'nobody is asked for what was read');
  // Until then the server says what there is.
  assert.deepEqual([names(await catalog.list('audit', 'table')), window.questions('a')], [['log'], ['list audit table']]);
  assert.deepEqual([catalog.isIntrospected(ids.a, 'stock'), catalog.isIntrospected(ids.a, 'audit')], [true, false]);
  open(); await settle(); assert.deepEqual([names(await catalog.list('audit', 'table')), window.questions('a'), told.at(-1)], [['log'], [], ['a', 'audit']]);
});

test('a schema that cannot be read again keeps what it had as the last known, and the others are read all the same', async t => {
  const window = start(t), { catalog, sources, servers, ids, errors } = window; await sources.connect(ids.a); await catalog.select(['shop', 'stock', 'audit']); await settle();
  servers.a.schemas.shop.push('bills'); servers.a.schemas.stock.push('crates'); servers.a.schemas.audit.push('trail'); servers.a.failures.stock = readTooLong();
  await window.run(`${PREFIX}refresh`); assert.equal(errors.length, 1); assert.match(errors[0], /stock: The query exceeded/u);
  const seen = []; for (const schema of ['shop', 'stock', 'audit']) { const page = await catalog.list(schema, 'table'); seen.push([names(page), Boolean(page.lastKnown)]); }
  assert.deepEqual(seen, [[['bills', 'orders', 'people'], false], [['boxes'], true], [['log', 'trail'], false]]);
  // Refresh on its own row reads this schema only.
  servers.a.failures = {}; servers.a.reads.length = 0; await window.run(`${PREFIX}refresh`, { kind: 'catalogSchema', schemaName: 'stock', catalogProfileId: ids.a });
  const page = await catalog.list('stock', 'table'); assert.deepEqual([servers.a.reads, names(page), page.lastKnown, errors.length], [['stock'], ['boxes', 'crates'], undefined, 1]);
});

test('what is read makes no choice old, and a change of one source none of another', async t => {
  const { catalog, sources, ids } = start(t, { maxConnected: 2 }); await sources.connect(ids.a); await sources.connect(ids.b); const [one, other] = [ids.a, ids.b].map(id => catalog.frame(id));
  await sources.refresh(ids.a); assert.deepEqual(catalog.frame(ids.a), one); assert.deepEqual(await catalog.select(['shop', 'stock'], one), ['shop', 'stock']);
  await assert.rejects(catalog.select(['shop'], one), /schema catalog changed/u, 'the choice is another one now');
  await sources.disconnect(ids.a); assert.deepEqual(await catalog.select(['garden'], other), ['garden']);
  assert.deepEqual([catalog.selection(ids.a).schemas, catalog.selection(ids.b).schemas], [['shop', 'stock'], ['garden']]);
});

test('a source that says nothing holds up its own questions only', async t => {
  const { catalog, sources, servers, ids } = start(t, { maxConnected: 2 }); await sources.connect(ids.a); await sources.connect(ids.b);
  const open = servers.a.shut('question'), slow = catalog.available(ids.a); let isOver = false; void slow.then(() => { isOver = true; });
  assert.deepEqual((await catalog.available(ids.b)).names, ['garden', 'shop']); assert.equal(isOver, false); open(); assert.equal((await slow).names.length, 3);
});

test('Introspect schema of a console reads the schema whole, shows it and connects its source for that', async t => {
  const window = start(t), { catalog, sources, servers, ids, errors } = window, press = (letter, schema) => window.run(`${PREFIX}introspectSchema`, { profileId: ids[letter], schema });
  await sources.connect(ids.b); assert.deepEqual([catalog.isIntrospected(ids.a, 'stock'), await window.run(`${PREFIX}introspectedSchemas`, { profileId: ids.a })], [false, []]);
  assert.deepEqual(await press('a', 'stock'), ['shop', 'stock']);
  assert.deepEqual([servers.a.reads, catalog.selection(ids.a).schemas, catalog.selection(ids.b).schemas, catalog.isIntrospected(ids.a, 'stock'), errors], [['shop', 'stock'], ['shop', 'stock'], ['shop'], true, []]);
  assert.deepEqual(await window.run(`${PREFIX}introspectedSchemas`, { profileId: ids.a }), ['shop', 'stock']);
  // One that is not there, or cannot be read, is not shown as an empty one.
  assert.equal(await press('a', 'nowhere'), undefined); servers.a.failures.audit = readTooLong(); assert.equal(await press('a', 'audit'), undefined);
  assert.deepEqual([catalog.selection(ids.a).schemas, errors.length, servers.a.reads.includes('nowhere')], [['shop', 'stock'], 2, false]); assert.match(errors[1], /exceeded/u);
  // A shown schema that was not read is read too, and nothing happens for a source of another engine.
  servers.a.failures = {}; await sources.setShown(ids.a, ['shop', 'stock', 'audit']); assert.equal(catalog.isIntrospected(ids.a, 'audit'), false); assert.deepEqual(await press('a', 'audit'), ['shop', 'stock', 'audit']);
  assert.equal(catalog.isIntrospected(ids.a, 'audit'), true); await window.run(`${PREFIX}introspectSchema`, { profileId: idOf('c'), schema: 'shop' }); assert.match(errors.at(-1), /was removed/u);
});

test('no more than sixteen schemas are shown, and none is read for nothing', async t => {
  const many = Object.fromEntries(Array.from({ length: 18 }, (_, at) => [`s${String(at).padStart(2, '0')}`, ['t']])), window = start(t, { servers: { a: { schemas: many, database: 's00' } } }), { catalog, sources, servers, ids, errors } = window;
  await sources.connect(ids.a); await catalog.select(Object.keys(many).slice(0, 16)); await settle(); servers.a.reads.length = 0;
  await window.run(`${PREFIX}introspectSchema`, { profileId: ids.a, schema: 's17' }); assert.deepEqual([servers.a.reads, catalog.selection().schemas.length], [[], 16]); assert.match(errors[0], /up to 16/u);
});

test('routines and triggers come from the read that has them, sequences are no tables, and hidden objects stay away', async t => {
  const { catalog, sources, contents, ids, questions } = start(t), started = contents.begin(); await sources.connect(ids.a);
  const columns = 'next_not_cached_value,minimum_value,maximum_value,start_value,increment,cache_size,cycle_option,cycle_count'.split(',').map(name => ({ name })), routine = (name, type) => ({ name, type });
  sources.publish(ids.a, catalogOf('shop', ['zebra', { name: 'numbers', columns }, 'apple'], { routines: [routine('pay', 'PROCEDURE'), routine('sum_up', 'FUNCTION')], triggers: [{ name: 'on_pay', table: 'apple' }], coverage: { tables: 'loaded', routines: 'loaded', triggers: 'unavailable' } }), started);
  const seen = {}; for (const kind of ['table', 'view', 'sequence', 'procedure', 'function']) seen[kind] = names(await catalog.list('shop', kind));
  assert.deepEqual([seen, questions('a')], [{ table: ['apple', 'zebra'], view: [], sequence: ['numbers'], procedure: ['pay'], function: ['sum_up'] }, []]);
  // Triggers could not be read, and nobody knows of events: the server is asked.
  await catalog.list('shop', 'trigger'); await catalog.list('shop', 'event'); assert.deepEqual(questions('a'), ['list shop trigger', 'list shop events']);
  await catalog.setExcluded({ schema: 'shop', kind: 'table', name: 'apple' }, true); assert.deepEqual([names(await catalog.list('shop', 'table')), catalog.selection(ids.a).excluded.length], [['zebra'], 1]);
  await assert.rejects(catalog.list('stock', 'table'), /included in the current catalog/u);
});

test('a failure that the balloon of its data source showed is not told again', async t => {
  const window = start(t), { ids, servers, errors, told } = window, again = () => window.run(`${PREFIX}refresh`, { kind: 'profile', profileId: ids.a }), failure = refused(); servers.a.failure = failure;
  // A balloon of before says nothing about this time.
  told.push(failure.message); await again(); assert.deepEqual(errors.splice(0), [`Rocketbrain schema catalog: ${failure.message}`]);
  window.sources.onDidChange(({ sourceId }) => { if (window.sources.errorOf(sourceId)) told.push(failure.message); });
  await again(); assert.deepEqual(errors, []);
});

test('nothing is told or chosen before the folder is trusted', async t => {
  const { catalog, sources, vscode, ids } = start(t); await sources.refresh(ids.a); vscode.workspace.isTrusted = false;
  assert.deepEqual([catalog.selection(ids.a), catalog.isIntrospected(ids.a, 'shop'), catalog.frame()], [null, false, undefined]); await assert.rejects(catalog.available(ids.a), /schema catalog changed/u);
  await assert.rejects(catalog.introspectSchema({ profileId: ids.a, schema: 'stock' }), /schema catalog changed/u);
  await assert.rejects(catalog.select(['stock'], ids.a), /schema catalog changed/u);
});
