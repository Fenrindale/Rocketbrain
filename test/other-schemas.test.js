'use strict';

// The names of the other schemas of a data source in the completion of SQL (src/db/other-schemas.js, src/db/sql-suggest.js) and the wider list of the
// second Ctrl+Space (src/db/sql-suggest-vscode.js).

const assert = require('node:assert/strict');
const test = require('node:test');
const { LiveConsoleService } = require('../src/db/live/console-service');
const { createOtherSchemas, namesBeforeDots } = require('../src/db/other-schemas');
const { suggestSql } = require('../src/db/sql-suggest');
const { WIDER, registerSqlSuggestions } = require('../src/db/sql-suggest-vscode');

const columns = (...names) => names.map(name => ({ name, type: 'int(11)' }));
const shop = { database: 'shop', dialect: 'mariadb', tables: [{ name: 'orders', columns: columns('id', 'label') }], views: [], routines: [{ name: 'net', type: 'FUNCTION', returnType: 'DECIMAL' }, { name: 'clean_up', type: 'PROCEDURE' }] };
const cellar = { database: 'cellar', dialect: 'mariadb', tables: [{ name: 'orders', columns: columns('id', 'barrel') }, { name: 'casks', columns: columns('id', 'litres') }], views: [{ name: 'full casks', kind: 'view', columns: columns('id') }], routines: [{ name: 'tare', type: 'FUNCTION', returnType: 'INT' }, { name: 'drain', type: 'PROCEDURE' }] };
const rows = (marked, more = {}) => suggestSql(marked.replace('|', ''), marked.indexOf('|'), { dialect: 'mariadb', catalog: shop, source: 'A', schemas: ['cellar', 'mysql'], others: [cellar], ...more }).items;
const pause = time => new Promise(resolve => { setTimeout(resolve, time); });

test('behind the name of another schema stands what it holds', () => {
  const tables = marked => rows(marked).filter(({ kind }) => ['table', 'view'].includes(kind)).map(({ label, tail, insert }) => [label + tail, insert]);
  assert.deepEqual(tables('select * from cellar.|'), [['orders (cellar)', 'orders'], ['casks (cellar)', 'casks'], ['full casks (cellar)', '`full casks`']]);
  assert.deepEqual(tables('select * from `CELLAR`.|').length, 3, 'its name counts without regard to its letters'); assert.deepEqual(tables('select * from shop.|'), [['orders (shop)', 'orders']]); assert.deepEqual(tables('select * from mysql.|'), [], 'it was not read');
  // The columns are those of the table that is meant, not of one with the same name in the own schema.
  const found = marked => rows(marked).filter(({ kind }) => kind === 'column').map(({ label, tail }) => label + tail);
  assert.deepEqual(found('select | from cellar.orders'), ['id (cellar.orders)', 'barrel (cellar.orders)']); assert.deepEqual(found('select o.| from cellar.casks o'), ['id (o)', 'litres (o)']); assert.deepEqual(found('select | from orders'), ['id (shop.orders)', 'label (shop.orders)']);
  assert.deepEqual(rows('insert into cellar.casks (|)').find(({ kind }) => kind === 'columns').tail, ' (cellar.casks)');
});

test('the names of the schemas stand behind the tables, and their tables only in the wide list', () => {
  const shown = more => rows('select * from |', more).map(({ label, tail = '', insert }) => `${label}${tail} > ${insert}`);
  assert.deepEqual(shown(), ['orders (shop) > orders', 'shop > shop.', 'cellar > cellar.', 'mysql > mysql.']);
  assert.deepEqual(shown({ isWide: true }), [...shown(), 'orders (cellar) > cellar.orders', 'casks (cellar) > cellar.casks', 'full casks (cellar) > cellar.`full casks`']);
  assert.deepEqual(shown({ others: [], schemas: [] }), ['orders (shop) > orders', 'shop > shop.'], 'a data source with one schema is as before');
  assert.ok(rows('select |').some(({ label, kind }) => label === 'cellar' && kind === 'schema'));
});

test('functions that the user made can be called, procedures behind CALL', () => {
  const made = marked => rows(marked).filter(({ kind, label }) => kind === 'function' && ['net', 'clean_up', 'tare', 'drain'].includes(label)).map(({ label, insert, type }) => [label, insert, type]);
  assert.deepEqual(made('select |'), [['net', 'net($0)', 'decimal']]); assert.deepEqual(made('select cellar.|'), [['tare', 'tare($0)', 'int']]); assert.deepEqual(made('select cellar.|(1)'), [['tare', 'tare', 'int']]); assert.deepEqual(made('select * from cellar.|'), []);
  assert.deepEqual(rows('call |').map(({ label, insert }) => [label, insert]), [['clean_up', 'clean_up($0)'], ['shop', 'shop.'], ['cellar', 'cellar.'], ['mysql', 'mysql.']]); assert.deepEqual(rows('call cellar.|').map(({ label }) => label), ['drain']); assert.deepEqual(rows('call clean_up |'), []);
});

const documentOf = (text, id = 'console') => ({ languageId: 'sql', uri: { toString: () => id, scheme: 'file' }, getText: () => text, lineAt: line => ({ text: text.split('\n')[line] }), offsetAt: ({ line, character }) => text.split('\n').slice(0, line).reduce((sum, row) => sum + row.length + 1, 0) + character });

test('NEXT VALUE FOR offers sequences in scope, without reading a value or offering a table', () => {
  const catalog = { database: 'STORE', sequences: [{ name: 'INVOICE_SEQ' }, { name: 'Id' }], tables: [{ name: 'INVOICE' }] };
  const others = [{ database: 'ARCHIVE', sequences: [{ name: 'Bill Seq' }], tables: [{ name: 'LEDGER' }] }];
  for (const dialect of ['h2', 'hsqldb', 'derby', 'firebird']) {
    const at = (sql, more) => rows(sql, { dialect, catalog, others, schemas: [], ...more }).filter(row => row.kind !== 'schema').map(row => row.insert);
    assert.deepEqual(at('values (next value for |)'), ['INVOICE_SEQ', '"Id"']);
    assert.deepEqual(at('select next /* note */ value for inv|'), ['INVOICE_SEQ', '"Id"']);
    assert.deepEqual(at('select next value for missing.|'), []);
    if (dialect !== 'firebird') {
      assert.deepEqual(at('select next value for ARCHIVE.|'), ['"Bill Seq"']);
      assert.deepEqual(at('select next value for |', { isWide: true }), ['INVOICE_SEQ', '"Id"', 'ARCHIVE."Bill Seq"']);
      assert.deepEqual(at('select next value for store.|', { style: { basic: 'always' } }), ['INVOICE_SEQ', '"Id"']);
    }
    assert.ok(!at('select * from |').includes('INVOICE_SEQ'));
  }
});

test('user types are offered in casts and column declarations, including an explicit schema', () => {
  const catalog = { database: 'public', types: [{ name: 'status' }, { name: 'New Name' }] };
  const others = [{ database: 'history', types: [{ name: 'old_status' }], tables: [{ name: 'ledger' }] }];
  const at = sql => rows(sql, { dialect: 'postgresql', catalog, others }).filter(row => !['schema', 'keyword'].includes(row.kind)).map(row => row.insert);
  for (const sql of ['select value::|', 'create table t (id int, flag |)', 'select cast(x as |)']) assert.deepEqual(at(sql), ['status', '"New Name"'], sql);
  for (const sql of ['select value::history.|', 'select cast(x as history.|)', 'create table t (flag history.|)']) assert.deepEqual(at(sql), ['old_status'], sql);
  assert.deepEqual(at('select value::missing.|'), []);
  assert.ok(!at('select * from |').includes('status'));
});

test('quoted schema names can differ from the current schema just by case, even beyond the wide list limit', async () => {
  const catalog = { database: 'main', tables: [{ name: 'things', columns: columns('id') }] };
  const other = { database: 'Main', tables: [{ name: 'things', columns: columns('value') }], routines: [{ name: 'tag', type: 'FUNCTION' }] };
  const reader = { key: () => 1, schemas: async () => ['main', ...Array.from({ length: 16 }, (_, i) => 's' + i), 'Main'],
    schemaOf: async (_, name) => name === 'Main' ? other : { database: name } };
  const beside = await createOtherSchemas({ reader }).of(documentOf(''), { current: 'main', sql: 'select "Main".', caseSensitive: true, isWide: true });
  assert.equal(beside.others.length, 12);
  assert.ok(beside.others.includes(other));
  const inserts = (marked, kind, isWide = false) => rows(marked, { dialect: 'postgresql', catalog, ...beside, isWide }).filter(item => item.kind === kind).map(item => item.insert);
  assert.deepEqual(inserts('select t.| from "Main".things t', 'column'), ['"value"']);
  assert.deepEqual(inserts('select t.| from Main.things t', 'column'), ['id']);
  assert.deepEqual(inserts('select t.| from "Main"."Things" t', 'column'), []);
  assert.deepEqual(inserts('select "Main".|', 'function'), ['tag($0)']);
  assert.deepEqual(inserts('select Main.|', 'function'), []);
  assert.ok(inserts('select |', 'function', true).includes('"Main".tag($0)'));
  assert.ok(inserts('select |', 'schema').includes('"Main".'));
});

test('table macros belong in FROM and JOIN, scalar macros in expressions, including qualified names', () => {
  const catalog = { database: 'main', routines: [{ name: 'qa price', type: 'FUNCTION' }, { name: 'qa rows', type: 'FUNCTION', table: true }] };
  const macros = marked => rows(marked, { dialect: 'duckdb', catalog, others: [], schemas: [] }).filter(item => item.label.startsWith('qa ')).map(item => item.insert);
  for (const sql of ['select * from |', 'select * from main.|', 'select * from t join |', 'select * from t, main.|']) assert.deepEqual(macros(sql), ['"qa rows"($0)'], sql);
  for (const sql of ['select |', 'select main.|']) assert.deepEqual(macros(sql), ['"qa price"($0)'], sql);
  for (const sql of ['insert into main.|', 'update |', 'call |']) assert.deepEqual(macros(sql), [], sql);
});

test('a long list of routines is narrowed again when more letters are typed', () => {
  const catalog = { database: 'main', routines: Array.from({ length: 5000 }, (_, i) => ({ name: `qa_${i}`, type: 'FUNCTION' })) };
  const ask = text => suggestSql(text, text.length, { dialect: 'postgresql', catalog });
  assert.equal(ask('select main.qa').items.length, 2000);
  assert.equal(ask('select main.qa').isWhole, false);
  assert.equal(ask('select main.qa_4999').items[0].insert, 'qa_4999($0)');
});

test('MySQL and MariaDB answer from what was read, and only the schemas that are named or asked for are taken up', async () => {
  const loaded = [], sources = { shown: id => { if (id !== 'a') throw Error('unknown'); return ['shop', 'cellar', 'attic', 'information_schema']; }, load: async (id, name) => { loaded.push(name); if (name === 'attic') throw Error('The file is broken.'); return name === 'cellar' ? cellar : undefined; } };
  const schemas = createOtherSchemas({ sources }), ask = (sql, isWide) => schemas.of(documentOf(sql), { id: 'a', current: 'shop', sql, isWide });
  assert.deepEqual(await ask('select * from orders o where o.'), { schemas: ['cellar', 'attic', 'information_schema'], others: [], isLate: false }); assert.deepEqual(loaded, []);
  assert.deepEqual((await ask('select * from `Cellar`.')).others, [cellar]); assert.deepEqual(loaded.splice(0), ['cellar']);
  assert.deepEqual((await ask('select ', true)).others, [cellar]); assert.deepEqual(loaded.splice(0), ['cellar', 'attic'], 'not what the server keeps for itself');
  assert.deepEqual(await schemas.of(documentOf(''), { id: 'other', current: 'x', sql: 'x.y.' }), { schemas: [], others: [], isLate: false }); assert.deepEqual([...namesBeforeDots('"A ""b""".x, [c d] . e, f$.g, 1')], ['a "b"', 'c d', 'f$']);
});

test('another engine is asked once for each state of the session, and nobody waits long for it', async () => {
  let key = 'one', slow = 0, fails = 0; const asked = [], reader = { key: () => key, schemas: async () => { asked.push('names'); if (fails-- > 0) throw Error('busy'); return ['public', 'cellar', 'pg_catalog']; }, schemaOf: async (_, name) => { asked.push(name); await pause(slow); return { ...cellar, database: name }; } };
  const schemas = createOtherSchemas({ reader, wait: 120 }), ask = (sql, isWide) => schemas.of(documentOf(sql), { id: 'pg', current: 'public', sql, isWide });
  assert.deepEqual((await ask('select * from cellar.')).others.map(({ database }) => database), ['cellar']); await ask('select * from cellar.c'); assert.deepEqual(asked.splice(0), ['names', 'cellar']);
  // What the engine keeps for itself is there for who names it, and is not in the wide list.
  assert.deepEqual((await ask('select ', true)).others.length, 1); assert.deepEqual((await ask('select * from pg_catalog.')).others.map(({ database }) => database), ['pg_catalog']); assert.deepEqual(asked.splice(0), ['pg_catalog']);
  // After a change it is read anew. What takes too long is there at the next list.
  key = 'two'; slow = 300; const late = await ask('select * from cellar.'); assert.deepEqual([late.schemas, late.others, late.isLate], [['cellar', 'pg_catalog'], [], true]); await pause(350); assert.deepEqual([(await ask('select * from cellar.c')).others.length, asked.splice(0)], [1, ['names', 'cellar']]);
  key = 'three'; slow = 0; fails = 1; assert.deepEqual((await ask('select ')).schemas, []); assert.deepEqual((await ask('select ')).schemas, ['cellar', 'pg_catalog'], 'a failure is not kept');
});

test('a console asks its engine for the schemas that can stand before a table', async () => {
  const connection = { server: { product: 'x', version: '1' }, state: () => ({ schema: 'public', catalog: 'db' }), closed: () => false, close: async () => {}, schemas: async () => [{ name: 'public' }, { name: 'cellar' }, { name: 'public' }, {}] };
  const serviceOf = switches => new LiveConsoleService({ engine: 'postgresql', dialect: 'postgresql', switches, connect: async () => connection, close: async () => {} });
  const service = serviceOf('schema'); assert.deepEqual(await service.schemaNames(), ['public', 'cellar']); await service.dispose();
  // Before a table of SQL Server stands the name of its schema, but what changes there is the database.
  for (const switches of ['catalog', null]) { const other = serviceOf(switches); assert.deepEqual(await other.schemaNames(), []); await other.dispose(); }
});

test('the second Ctrl+Space opens the list again with the tables of every schema, and the next list is as before', async () => {
  const text = 'select * from ', ran = [], commands = new Map(), document = documentOf(text), position = { line: 0, character: text.length, translate: (_, by) => ({ line: 0, character: text.length + by, isEqual: other => other.character === text.length + by, translate: (__, more) => ({ character: text.length + by + more }) }), isEqual: other => other.character === text.length };
  class Item { constructor(label, kind) { Object.assign(this, { label, kind }); } }
  const vscode = { env: {}, CompletionItem: Item, CompletionItemKind: {}, CompletionList: class { constructor(items, isIncomplete) { Object.assign(this, { items, isIncomplete }); } }, SnippetString: class { constructor(value) { this.value = value; } }, Range: class {},
    languages: { registerCompletionItemProvider: () => ({ dispose() {} }) }, window: { activeTextEditor: { document, selection: { active: position } } }, commands: { registerCommand(id, run) { commands.set(id, run); return { dispose() {} }; }, async executeCommand(id) { ran.push(id); } } };
  const { provideCompletionItems } = registerSqlSuggestions(vscode, { dialectOf: () => 'mariadb', idOf: () => 'a', catalogOf: () => shop, sourceOf: () => 'A', otherSchemas: createOtherSchemas({ sources: { shown: () => ['shop', 'cellar'], load: async () => cellar } }) });
  const shown = async kind => (await provideCompletionItems(document, position, undefined, { triggerKind: kind })).items.map(({ label }) => label.label + (label.detail ?? '')), narrow = ['orders (shop)', 'shop', 'cellar'], wide = [...narrow, 'orders (cellar)', 'casks (cellar)', 'full casks (cellar)'];
  assert.deepEqual(await shown(0), narrow); await commands.get(WIDER)(); assert.equal(ran.at(-1), 'editor.action.triggerSuggest'); assert.equal(ran.length, 2, 'the open list is closed first');
  assert.deepEqual(await shown(0), wide); assert.deepEqual(await shown(2), wide, 'the same list with another letter'); assert.deepEqual(await shown(0), narrow);
});
