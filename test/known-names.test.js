'use strict';

// The names that complete an SQL file without a data source (src/db/known-names.js): those of every data source of its dialect, as DataGrip 2026.3
// showed them for a MySQL file and for one of Generic SQL.

const assert = require('node:assert/strict');
const test = require('node:test');
const { createKnownNames, knownOfFiles } = require('../src/db/known-names');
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
