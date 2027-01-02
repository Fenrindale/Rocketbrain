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

test('MySQL and MariaDB completion follows every table of a multiple-table UPDATE', () => {
  const columns = ['o.id', 'label', 'customer_id', 'c.id', 'name'];
  for (const dialect of ['mysql', 'mariadb']) {
    const at = (sql, kind = 'column', style) => inserts(sql, kind, style, { dialect });
    assert.deepEqual(at('update orders o, |', 'table'), ['orders', 'customers', 'notes']);
    assert.deepEqual(at('update low_priority ignore |', 'table'), ['orders', 'customers', 'notes']);
    assert.deepEqual(at('update low_priority ignore orders o, customers c set |'), columns);
    assert.deepEqual(at('update orders o straight_join customers c on o.customer_id = c.id set |'), columns);
    assert.deepEqual(at('update orders o, customers as c set |'), columns);
    assert.deepEqual(at('update `orders` o, shop.`customers` c set label = concat("a", "b"), |'), columns);
    assert.deepEqual(at('update orders o, customers c set c.|'), ['id', 'name']);
    assert.deepEqual(at('update orders o, customers c set |', 'column', { basic: 'always' }), ['o.id', 'o.label', 'o.customer_id', 'c.id', 'c.name']);
    assert.deepEqual(at('update orders o, customers c set |', 'column', { basic: 'never' }), ['id', 'label', 'customer_id', 'id', 'name']);
    assert.deepEqual(at('update orders o set label = 1, |'), ['id', 'label', 'customer_id']);
    assert.deepEqual(at('insert into orders (id) values (1) on duplicate key update label = 1, |', 'table').includes('customers'), false);
    assert.deepEqual(at('update orders o, customers c set label = 1; update notes set |'), ['id', 'label']);
    assert.deepEqual(at('update orders o, (select id, name from customers) c set |'), columns);
  }
  assert.deepEqual(inserts('update orders o, customers c set |', 'column', {}, { dialect: 'sqlite' }), ['id', 'label', 'customer_id']);
});

test('tables are written with their schema when it is set, or when several schemas have one of the name', () => {
  assert.deepEqual(inserts('select * from |', 'table'), ['orders', 'customers', 'notes']); assert.deepEqual(inserts('select * from |', 'table', { basic: 'always' }), ['shop.orders', 'shop.customers', 'shop.notes']);
  const other = { database: 'cellar', dialect: 'mariadb', views: [], tables: [{ name: 'Orders', columns: columns('id') }, { name: 'casks', columns: columns('id') }] }, listed = style => suggestFrom([{ catalog: shop, source: 'A' }, { catalog: other, source: 'B' }], 'select * from ', 14, { dialect: 'mariadb', style }).items.filter(({ kind }) => kind === 'table').map(({ insert }) => insert);
  assert.deepEqual(listed(), ['shop.orders', 'customers', 'notes', 'cellar.Orders', 'casks']); assert.deepEqual(listed({ schema: 'never' }), ['orders', 'customers', 'notes', 'Orders', 'casks']);
});

test('JDBC completion keeps the spelling of a reference, and quotes names read from the database', () => {
  const at = (dialect, marked, tables, kind = 'column', naming) => inserts(marked, kind, { basic: 'always' }, { dialect, catalog: { tables, naming } });
  for (const dialect of ['h2', 'hsqldb', 'derby', 'firebird']) {
    const tables = [{ name: 'BOOKS', columns: columns('ID', 'lower', 'BookTitle') }];
    assert.deepEqual(at(dialect, 'select | from books b', tables), ['b.ID', 'b."lower"', 'b."BookTitle"']);
    assert.deepEqual(at(dialect, 'select | from books "b"', tables), ['"b".ID', '"b"."lower"', '"b"."BookTitle"']);
    assert.deepEqual(at(dialect, 'select | from books', tables), ['books.ID', 'books."lower"', 'books."BookTitle"']);
    assert.deepEqual(at(dialect, 'select | from books b', tables, 'alias'), ['b']);
  }
  assert.deepEqual(at('h2', 'select t.| from books t', [{ name: 'BOOKS', columns: columns('DAY', 'VALUE', 'QUALIFY') }]), ['"DAY"', '"VALUE"', '"QUALIFY"']);
  assert.deepEqual(at('h2', 'select | from books b', [{ name: 'books', columns: columns('id', 'Title', 'ID') }], 'column', { fold: 'lower', mark: '"' }), ['b.id', 'b."Title"', 'b."ID"']);
  assert.deepEqual(at('postgresql', 'select | from orders O', [{ name: 'orders', columns: columns('id', 'Tag', 'ilike') }]), ['O.id', 'O."Tag"', 'O."ilike"']);
  const books = [{ name: 'Books', columns: columns('Title') }, { name: 'books', columns: columns('price') }];
  assert.deepEqual(at('postgresql', 'select b.| from Books b', books), ['price']);
  assert.deepEqual(at('postgresql', 'select b.| from "Books" b', books), ['"Title"']);
  assert.deepEqual(at('postgresql', 'select "B".| from books b, "Books" "B"', books), ['"Title"']);
  assert.deepEqual(at('h2', 'select * from orders o join |', [
    { name: 'ORDERS', columns: columns('ID') }, { name: 'ITEMS', columns: columns('ORDER_ID'), foreignKeys: [{ columns: ['ORDER_ID'], referencedTable: 'ORDERS', referencedColumns: ['ID'] }] }
  ], 'join'), ['ITEMS i on o.ID = i.ORDER_ID']);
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

test('a table has the alias somebody has set for it, in every place that writes one', () => {
  const style = { customAliases: { Orders: 'ord', notes: 'my notes', customers: 'as' } }; assert.deepEqual(inserts('select * from orders |', 'alias', style), ['ord ']); assert.deepEqual(inserts('select * from ORDERS |', 'alias', style), ['ord ']);
  // One that needs quotes is not used. A word of SQL is, for somebody wanted it; none of our own is ever one.
  assert.deepEqual(inserts('select * from notes |', 'alias', style), ['n ']); assert.deepEqual(inserts('select * from customers |', 'alias', style), ['as ']);
  // Where it is taken it gets a number. The original writes it a second time, which the server refuses.
  assert.deepEqual(inserts('select * from notes ord join orders |', 'alias', style), ['ord2 ']); assert.deepEqual(inserts('select * from notes ORD join orders |', 'alias', { customAliases: { orders: 'Ord' } }), ['Ord2 ']);
  assert.deepEqual(inserts('select * from notes n join |', 'join', style), ['shop.orders ord on n.order_id = ord.id']); assert.deepEqual(inserts('select * from |', 'table', { ...style, addAliases: true }), ['orders ord', 'customers as', 'notes n']);
});

test('functions come without brackets when it is set', () => { assert.ok(inserts('select |', 'function').includes('net($0)')); const plain = inserts('select |', 'function', { parentheses: false }); assert.ok(plain.includes('net') && plain.includes('abs') && plain.includes('now')); assert.ok(!plain.some(text => text.includes('('))); });

test('every rule has a setting with the same first value, and the list reads them', async () => {
  for (const [key, value] of Object.entries({ ...STYLE, sortAlphabetically: false, acceptCharacters: '', dragDrop: 'collisions' })) assert.deepEqual(properties[`rocketbrain.sql.completion.${key}`]?.default, value, key);
  const given = {}, asked = [], text = 'select * from ', document = { languageId: 'sql', uri: { toString: () => 'a' }, getText: () => text, lineAt: () => ({ text }), offsetAt: () => text.length }, position = { line: 0, character: text.length, translate: () => position, isEqual: () => true };
  const vscode = { workspace: { getConfiguration: section => { assert.equal(section, 'rocketbrain.sql.completion'); return { get: key => given[key] }; } }, CompletionItem: class { constructor(label) { this.label = label; } }, CompletionItemKind: {}, CompletionList: class { constructor(items) { this.items = items; } }, SnippetString: class {}, Range: class {}, languages: { registerCompletionItemProvider: () => ({ dispose() {} }) }, commands: { registerCommand: () => ({ dispose() {} }) } };
  const { provideCompletionItems } = registerSqlSuggestions(vscode, { dialectOf: () => 'mariadb', idOf: () => 'a', catalogOf: () => shop, otherSchemas: { of: async (_, { isWide }) => { asked.push(isWide); return { schemas: ['cellar'], others: [], isLate: false }; } } });
  const names = async () => (await provideCompletionItems(document, position)).items.toSorted((a, b) => a.sortText < b.sortText ? -1 : 1).map(({ label }) => label.label);
  assert.deepEqual(await names(), ['orders', 'customers', 'notes', 'shop', 'cellar']); given.sortAlphabetically = true; assert.deepEqual(await names(), ['cellar', 'customers', 'notes', 'orders', 'shop']);
  given.objectsFrom = 'path'; assert.deepEqual(await names(), ['customers', 'notes', 'orders', 'shop']); given.objectsFrom = 'all'; await names(); assert.deepEqual(asked, [false, false, false, true]);
  // A letter, a digit or a line end goes on with the word; the other signs write the row, each of them once.
  const signs = async () => (await provideCompletionItems(document, position)).items.map(item => item.commitCharacters); assert.deepEqual(await signs(), [undefined, undefined, undefined, undefined, undefined]);
  given.acceptCharacters = '%a_=7%\n '; assert.deepEqual((await signs())[0], ['%', '=', ' ']); delete given.acceptCharacters; given.customAliases = null; assert.equal((await names()).length, 5);
  given.objectsFrom = 7; assert.equal((await names()).length, 5, 'a value that cannot be is none');
});
