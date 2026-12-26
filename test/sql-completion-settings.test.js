'use strict';

// The SQL settings of Editor > General > Code Completion in the completion list (src/db/sql-suggest.js, src/db/sql-suggest-vscode.js).

const assert = require('node:assert/strict');
const test = require('node:test');
const { STYLE, suggestFrom, suggestSql } = require('../src/db/sql-suggest');
const { registerSqlSuggestions } = require('../src/db/sql-suggest-vscode');
const properties = Object.assign({}, ...[require('../package.json').contributes.configuration].flat().map(item => item.properties));

const columns = (...names) => names.map(name => ({ name, type: 'int' }));
const shop = { database: 'shop', dialect: 'mariadb', views: [], routines: [{ name: 'net', type: 'FUNCTION' }], tables: [{ name: 'orders', columns: columns('id', 'label', 'customer_id') }, { name: 'customers', columns: columns('id', 'name') }, { name: 'notes', columns: columns('id', 'label'), foreignKeys: [{ columns: ['order_id'], referencedTable: 'orders', referencedColumns: ['id'] }] }] };
const inserts = (marked, kind, style, more = {}) => suggestSql(marked.replace('|', ''), marked.indexOf('|'), { dialect: 'mariadb', catalog: shop, source: 'A', style, ...more }).items.filter(item => item.kind === kind).map(item => item.insert);

test('a column that two tables have is written with its table, unless the settings say something else', () => {
  assert.deepEqual(inserts('select | from orders o join customers', 'column'), ['o.id', 'label', 'customer_id', 'customers.id', 'name']); assert.deepEqual(inserts('select | from orders o', 'column'), ['id', 'label', 'customer_id']);
  assert.deepEqual(inserts('select | from orders o', 'column', { basic: 'always' }), ['o.id', 'o.label', 'o.customer_id']); assert.deepEqual(inserts('select | from orders o join customers', 'column', { basic: 'never' }), ['id', 'label', 'customer_id', 'id', 'name']);
  // The weaker of the two rules counts: the alias is never written, the name of a table is.
  assert.deepEqual(inserts('select | from orders o join customers', 'column', { basic: 'always', alias: 'never' }), ['id', 'label', 'customer_id', 'customers.id', 'customers.name']);
  // A name of the inner query hides that of the outer one, so only the outer one needs its table.
  assert.deepEqual(inserts('select * from orders o where exists(select | from customers c)', 'column'), ['id', 'name', 'o.id', 'label', 'customer_id']);
  // Behind a dot, in the list of INSERT and behind SET of one table nothing can stand before the name.
  for (const marked of ['select o.| from orders o join customers c', 'insert into orders (|)', 'update orders set |']) assert.deepEqual(inserts(marked, 'column', { basic: 'always' }), ['id', 'label', 'customer_id'], marked); assert.deepEqual(inserts('update orders o join customers c on 1 set |', 'column'), ['o.id', 'label', 'customer_id', 'c.id', 'name']);
  assert.deepEqual(inserts('select | from orders o', 'columns', { basic: 'always' }), ['o.id, o.label, o.customer_id']);
});

test('tables are written with their schema when it is set, or when several schemas have one of the name', () => {
  assert.deepEqual(inserts('select * from |', 'table'), ['orders', 'customers', 'notes']); assert.deepEqual(inserts('select * from |', 'table', { basic: 'always' }), ['shop.orders', 'shop.customers', 'shop.notes']);
  const other = { database: 'cellar', dialect: 'mariadb', views: [], tables: [{ name: 'Orders', columns: columns('id') }, { name: 'casks', columns: columns('id') }] }, listed = style => suggestFrom([{ catalog: shop, source: 'A' }, { catalog: other, source: 'B' }], 'select * from ', 14, { dialect: 'mariadb', style }).items.filter(({ kind }) => kind === 'table').map(({ insert }) => insert);
  assert.deepEqual(listed(), ['shop.orders', 'customers', 'notes', 'cellar.Orders', 'casks']); assert.deepEqual(listed({ schema: 'never' }), ['orders', 'customers', 'notes', 'Orders', 'casks']);
});

test('a completed JOIN follows its settings', () => {
  const joined = style => inserts('select * from orders o join |', 'join', style); assert.deepEqual(joined(), ['shop.notes n on o.id = n.order_id']); assert.deepEqual(joined({ invertJoin: true }), ['shop.notes n on n.order_id = o.id']);
  assert.deepEqual(joined({ joinAliases: false }), ['shop.notes on o.id = notes.order_id']); assert.deepEqual(joined({ join: 'collisions' }), ['notes n on o.id = order_id']); assert.deepEqual(joined({ schema: 'never' }), ['notes n on o.id = n.order_id']);
  const loose = style => inserts('select * from notes n join |', 'join', style, { catalog: { ...shop, tables: [shop.tables[1], { ...shop.tables[2], foreignKeys: [] }, { name: 'tags', columns: columns('id', 'label') }] } }); assert.deepEqual(loose(), ['shop.tags t on n.label = t.label']); assert.deepEqual(loose({ looseKeys: false }), []);
});

test('aliases are listed and added as it is set', () => {
  assert.deepEqual(inserts('select * from orders |', 'alias'), ['o ']); assert.deepEqual(inserts('select * from orders |', 'alias', { suggestAliases: false }), []);
  const added = marked => inserts(marked, 'table', { addAliases: true }); assert.deepEqual(added('select * from |'), ['orders o', 'customers c', 'notes n']); assert.deepEqual(added('select * from orders o join | where 1'), ['orders o2', 'customers c', 'notes n']); assert.deepEqual(added('select * from shop.|'), ['orders o', 'customers c', 'notes n']);
  for (const marked of ['select * from | x', 'select * from | as x', 'delete from |', 'insert into |', 'drop table |', 'update |']) assert.deepEqual(added(marked).slice(0, 1), ['orders'], marked);
});

test('functions come without brackets when it is set', () => { assert.ok(inserts('select |', 'function').includes('net($0)')); const plain = inserts('select |', 'function', { parentheses: false }); assert.ok(plain.includes('net') && plain.includes('abs') && plain.includes('now')); assert.ok(!plain.some(text => text.includes('('))); });

test('every rule has a setting with the same first value, and the list reads them', async () => {
  for (const [key, value] of Object.entries({ ...STYLE, sortAlphabetically: false })) assert.equal(properties[`rocketbrain.sql.completion.${key}`]?.default, value, key);
  const given = {}, asked = [], text = 'select * from ', document = { languageId: 'sql', uri: { toString: () => 'a' }, getText: () => text, lineAt: () => ({ text }), offsetAt: () => text.length }, position = { line: 0, character: text.length, translate: () => position, isEqual: () => true };
  const vscode = { workspace: { getConfiguration: section => { assert.equal(section, 'rocketbrain.sql.completion'); return { get: key => given[key] }; } }, CompletionItem: class { constructor(label) { this.label = label; } }, CompletionItemKind: {}, CompletionList: class { constructor(items) { this.items = items; } }, SnippetString: class {}, Range: class {}, languages: { registerCompletionItemProvider: () => ({ dispose() {} }) }, commands: { registerCommand: () => ({ dispose() {} }) } };
  const { provideCompletionItems } = registerSqlSuggestions(vscode, { dialectOf: () => 'mariadb', idOf: () => 'a', catalogOf: () => shop, otherSchemas: { of: async (_, { isWide }) => { asked.push(isWide); return { schemas: ['cellar'], others: [], isLate: false }; } } });
  const names = async () => (await provideCompletionItems(document, position)).items.toSorted((a, b) => a.sortText < b.sortText ? -1 : 1).map(({ label }) => label.label);
  assert.deepEqual(await names(), ['orders', 'customers', 'notes', 'shop', 'cellar']); given.sortAlphabetically = true; assert.deepEqual(await names(), ['cellar', 'customers', 'notes', 'orders', 'shop']);
  given.objectsFrom = 'path'; assert.deepEqual(await names(), ['customers', 'notes', 'orders', 'shop']); given.objectsFrom = 'all'; await names(); assert.deepEqual(asked, [false, false, false, true]);
  given.objectsFrom = 7; assert.equal((await names()).length, 5, 'a value that cannot be is none');
});
