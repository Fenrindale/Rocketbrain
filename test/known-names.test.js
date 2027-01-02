'use strict';

// The names that complete an SQL file without a data source (src/db/known-names.js): those of every data source of its dialect, as DataGrip 2026.3
// showed them for a MySQL file and for one of Generic SQL.

const assert = require('node:assert/strict');
const test = require('node:test');
const { createFileNames, createKnownNames, joinCatalogs, knownOfFiles } = require('../src/db/known-names');
const { suggestFrom, suggestSql } = require('../src/db/sql-suggest');

const table = (name, ...columns) => ({ name, columns: columns.map(own => ({ name: own, type: 'int' })) }), schema = (database, dialect, ...tables) => ({ database, dialect, tables, views: [] });
const HELD = { a: { shop: schema('shop', 'mysql', table('orders', 'id', 'label')), test: schema('test', 'mysql', table('orders', 'id', 'label'), table('notes', 'text')) }, b: { stock: schema('stock', 'mariadb', table('boxes', 'width')) } };
const SOURCES = [{ id: 'lite', name: 'spare.sqlite', engine: 'sqlite' }, { id: 'b', name: 'Maria', engine: 'mariadb' }, { id: 'a', name: 'Local', engine: 'mysql' }, { id: 'pg', name: 'Post', engine: 'postgresql' }];
const sources = { shown: id => id === 'gone' ? (() => { throw Error('unknown'); })() : [...Object.keys(HELD[id]), 'never_read'], load: async (id, name) => { if (name === 'never_read') return undefined; return HELD[id][name]; } };
const at = (marked, known, more = {}) => suggestFrom(known, marked.replace('|', ''), marked.indexOf('|'), { dialect: 'mysql', ...more }).items;
const told = item => [item.label, item.tail ?? '', item.type ?? ''].join('');

test('a MySQL file knows the schemas of all MySQL and MariaDB sources, and nothing of the others', async () => {
  const names = createKnownNames({ dataSources: () => SOURCES, sources }), known = await names.ofDialect('MySQL');
  assert.deepEqual(known.map(({ catalog, source }) => [source, catalog.database]), [['Local', 'shop'], ['Local', 'test'], ['Maria', 'stock']]);
  assert.deepEqual(at('select * from |', known).map(told), ['orders (shop)Local', 'shopLocal', 'orders (test)Local', 'notes (test)Local', 'testLocal', 'boxes (stock)Maria', 'stockMaria']);
  // The columns of a table that two schemas have are told apart by their schema, and the words of SQL stand once.
  const columns = at('select | from orders', known); assert.deepEqual(columns.filter(({ kind }) => kind === 'column').map(told), ['id (shop.orders)int', 'label (shop.orders)int', 'id (test.orders)int', 'label (test.orders)int']);
  assert.equal(columns.filter(({ label }) => label === 'DISTINCT').length, 1); assert.deepEqual(at('select * from orders |', known).slice(0, 2).map(({ label }) => label), ['o', 'WHERE']);
  assert.deepEqual(at('select width| from boxes', known).map(told).filter(text => text.startsWith('width')), ['width (stock.boxes)int']);
  assert.deepEqual(await createKnownNames({ dataSources: () => [...SOURCES, { id: 'gone', name: 'Gone', engine: 'mysql' }], sources }).ofDialect('MariaDB'), known, 'one that cannot be read hides nothing of the others');
});

test('without a known name the words of SQL stay, and one source is as it was', async () => {
  const names = createKnownNames({ dataSources: () => SOURCES, sources }); for (const id of [undefined, 'GenericSQL']) assert.deepEqual(await names.ofDialect(id), []);
  assert.deepEqual(at('select * from |', []), []); assert.ok(at('select * from orders |', []).some(({ label }) => label === 'WHERE'));
  const [first] = await names.ofDialect('MySQL'), text = 'select * from orders where '; assert.deepEqual(suggestFrom([first], text, text.length, { dialect: 'mysql' }), suggestSql(text, text.length, { dialect: 'mysql', ...first }));
});

test('a source of another engine is asked once for each state of its connection, and nobody waits long', async () => {
  let key = 'one', asked = 0, answer = Promise.resolve(schema('public', 'postgresql', table('made'))); const kept = schema('public', 'postgresql', table('kept'));
  const names = createKnownNames({ dataSources: () => SOURCES, sources, wait: 20, kept: async () => kept, live: () => ({ catalogKey: () => key, catalog: () => { asked++; return answer; } }) }), tables = async () => (await names.ofDialect('PostgreSQL')).map(({ catalog }) => catalog.tables[0].name);
  assert.deepEqual([await tables(), await tables(), asked], [['made'], ['made'], 1]);
  const later = Promise.withResolvers(); answer = later.promise; key = 'two'; assert.deepEqual([await tables(), asked], [['made'], 2], 'what was there before, while the server is slow');
  later.resolve(schema('public', 'postgresql', table('newer'))); await later.promise; assert.deepEqual([await tables(), asked], [['newer'], 2]);
  // Not connected: what a console was completed with last.
  key = undefined; assert.deepEqual(await createKnownNames({ dataSources: () => SOURCES, sources, kept: async () => kept, live: () => ({ catalogKey: () => key }) }).ofDialect('PostgreSQL'), [{ catalog: kept, source: 'Post' }]);
});

test('only a file without a data source is completed this way', async () => {
  let isDatabaseMode = true, id = 'MySQL', isOwn = false; const uri = { scheme: 'file' }, of = knownOfFiles({ dataSources: () => SOURCES, sources, live: () => undefined, dialectIdFor: () => id, hasSource: () => isOwn, isDatabaseMode: () => isDatabaseMode });
  const found = await of({ uri }); assert.deepEqual([found.dialect, found.known.length], ['mysql', 3]); assert.equal(await of({ uri: { scheme: 'untitled' } }), undefined); isOwn = true; assert.equal(await of({ uri }), undefined); isOwn = false;
  id = undefined; assert.deepEqual(await of({ uri }), { dialect: 'generic', known: [] }); isDatabaseMode = false; assert.equal(await of({ uri }), undefined);
});

test('the parts of a dialect say what is missing and what is only kept', async () => {
  const names = createKnownNames({ dataSources: () => SOURCES, sources: { ...sources, record: id => ({ db: id === 'a' ? {} : undefined }) }, kept: async () => undefined }), state = list => list.map(({ name, catalogs, isWhole, isKept }) => [name, catalogs.length, isWhole, isKept]);
  // never_read is shown and was not read.
  assert.deepEqual(state(await names.partsOf('MySQL')), [['Local', 2, false, false], ['Maria', 1, false, true]]); assert.deepEqual(state(await names.partsOf('PostgreSQL')), [['Post', 0, false, true]]); assert.deepEqual(await names.partsOf(undefined), []);
  const whole = createKnownNames({ dataSources: () => SOURCES, sources: { ...sources, shown: id => Object.keys(HELD[id]) }, kept: async () => schema('main', 'sqlite', table('made')) });
  assert.deepEqual(state(await whole.partsOf('MySQL')), [['Local', 2, true, true], ['Maria', 1, true, true]]); assert.deepEqual(state(await whole.partsOf('SQLite')), [['spare.sqlite', 1, true, true]]);
});

test('one catalog of all: each table with its schema, and one of two sources with the columns of both', () => {
  const part = (...catalogs) => ({ catalogs, isWhole: true }), names = list => list.map(({ schema: own, name, columns, unread }) => [own, name, columns.map(column => column.name).join(' '), Boolean(unread)]);
  const same = joinCatalogs('MySQL', [part(HELD.a.shop, HELD.a.test), part(schema('shop', 'mysql', table('orders', 'id', 'label'))), part(HELD.b.stock)]); assert.deepEqual([same.dialect, same.complete, names(same.tables)], ['mysql', true, [['shop', 'orders', 'id label', false], ['test', 'orders', 'id label', false], ['test', 'notes', 'text', false], ['stock', 'boxes', 'width', false]]]);
  const other = joinCatalogs('MySQL', [part(HELD.a.shop), part(schema('shop', 'mysql', table('orders', 'id', 'sent')))]); assert.deepEqual(names(other.tables), [['shop', 'orders', 'id label sent', true]]); assert.equal(HELD.a.shop.tables[0].columns.length, 2, 'the catalogs stay as they are');
  assert.equal(joinCatalogs('MySQL', [part(HELD.a.shop), { catalogs: [], isWhole: false }]).complete, false); assert.equal(joinCatalogs('MySQL', [part({ ...HELD.a.shop, coverage: { tables: 'partial' } })]).complete, false); assert.equal(joinCatalogs('MySQL', []).complete, false);
  assert.deepEqual(joinCatalogs('SQLite', [part(schema('main', 'sqlite', table('one')))]).tables[0].schema, undefined); assert.deepEqual(joinCatalogs('MySQL', [part({ ...HELD.a.shop, sqlMode: ['ANSI_QUOTES', 'X'] }), part({ ...HELD.b.stock, sqlMode: ['X'] })]).sqlMode, ['X']);
});

test('what was read last is told at once, and a change of it only once', async () => {
  let key = 'one', answer = schema('main', 'sqlite', table('made')), isOwn = false, mode = true, told = 0; const document = { uri: { scheme: 'file' } }, rest = () => new Promise(resolve => { setTimeout(resolve, 30); });
  const names = createKnownNames({ dataSources: () => SOURCES, sources, wait: 10, kept: async () => undefined, live: () => ({ catalogKey: () => key, catalog: async () => answer }) }), files = createFileNames({ names, dialectIdFor: () => 'SQLite', hasSource: () => isOwn, isDatabaseMode: () => mode, pause: 0 }), stop = files.onDidChange(() => { told++; files.now(document); });
  assert.deepEqual(files.now(document), { id: 'SQLite' }); await rest(); assert.equal(told, 1); const first = files.now(document); assert.equal(first.catalog.tables[0].name, 'made'); assert.equal(first.isKept, false); await rest(); assert.equal(told, 1); assert.equal(files.now(document).catalog, first.catalog);
  // A slow server: what was there stays, and what comes later is told without a key.
  const later = Promise.withResolvers(); await rest(); key = 'two'; answer = later.promise; const during = await files.read(document); assert.deepEqual([during.catalog.tables[0].name, during.isKept, told], ['made', true, 2]); later.resolve(schema('main', 'sqlite', table('newer'))); await rest(); assert.equal(told, 3); assert.equal(files.now(document).catalog.tables[0].name, 'newer');
  stop.dispose(); isOwn = true; assert.deepEqual([files.now(document), await files.read(document), files.isFor(document)], [undefined, undefined, false]); isOwn = false; mode = false; assert.equal(files.isFor(document), false); mode = true; assert.equal(files.isFor({ uri: { scheme: 'untitled' } }), false);
});
