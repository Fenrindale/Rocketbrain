'use strict';

// What Alt+Enter can make of a name that nothing has: a CREATE TABLE before the statement, or a new column or table in the window of the data source (src/inspections/sql/names-made.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const { inspectSql } = require('../src/inspections/sql');
const { catalogFor } = require('../src/inspections/sql-live');

const column = name => ({ name, type: 'int', nullable: true }), catalogOf = dialect => catalogFor({ database: 'public', dialect, complete: true, coverage: { tables: 'loaded', columns: 'loaded' }, routines: [], triggers: [], views: [{ name: 'cheap', kind: 'view', columns: [column('id')] }], tables: [{ name: 'book', kind: 'table', columns: [column('id'), column('shelf_id')] }, { name: 'shelf', kind: 'table', columns: [column('id')] }] }, dialect);
const fixesAt = (sql, name, { dialect = 'postgresql', at = 0 } = {}) => inspectSql(sql, { dialect, catalog: catalogOf(dialect) }).filter(item => item.id === 'SqlResolveInspection' && sql.slice(item.start, item.end) === name)[at]?.fixes ?? assert.fail(`${name} is known in ${sql}`);
const fixNamed = (fixes, name) => fixes.find(fix => fix.name.startsWith(name));
/** The text after Create table definition, with what is chosen in « ». */
function made(sql, name, options) {
  const { edits: [[from, to, text], ...more], select: [start, end], isAlone } = fixNamed(fixesAt(sql, name, options), 'Create table'); assert.deepEqual([more, from, isAlone], [[], to, true]); const now = sql.slice(0, from) + text + sql.slice(to); return `${now.slice(0, start)}«${now.slice(start, end)}»${now.slice(end)}`;
}

test('Create table definition has every column that the statement names of the table', () => {
  assert.equal(made('select p.title, p.nr from page p where p.title is not null;', 'page'), 'create table page\n(\n    «title» int not null,\n    nr int not null\n);\n\nselect p.title, p.nr from page p where p.title is not null;');
  assert.equal(made('select title, nr from page;', 'page'), 'create table page\n(\n    «title» int not null,\n    nr int not null\n);\n\nselect title, nr from page;');
  assert.equal(made('SELECT * FROM page', 'page'), 'CREATE TABLE page\n(\n    «col» INT NOT NULL\n);\n\nSELECT * FROM page'); assert.match(made('insert into page (nr, title) values (1, 2);', 'page'), /^create table page\n\(\n {4}«nr» int not null,\n {4}title int not null\n\);/u);
  // The columns of the other tables are not among them, and a schema and quotes stay as they are written.
  assert.equal(made('select b.id, p.nr, p."Big" from book b join public."Page" p on p.book_id = b.id;', '"Page"').split('\n\n')[0], 'create table public."Page"\n(\n    «nr» int not null,\n    "Big" int not null,\n    book_id int not null\n);');
  assert.match(made('select 1;\nupdate page set nr = 1 where id = 2;', 'page'), /^select 1;\ncreate table page\n\(\n {4}«nr» int not null,\n {4}id int not null\n\);\n\nupdate page/u);
  for (const dialect of ['mysql', 'mariadb', 'sqlite', 'h2', 'oracle', 'sqlserver', 'duckdb']) { const sql = 'select p.nr from page p;', text = inspectSql(sql, { dialect, catalog: { ...catalogOf(dialect), complete: true } }).some(item => sql.slice(item.start, item.end) === 'page') ? made(sql, 'page', { dialect }) : undefined; if (text) assert.match(text, /^create table page\n\(\n {4}«nr» int not null\n\);/u, dialect); }
});
test('what the fix has written is a table the statement knows', () => {
  for (const sql of ['select p.title, p.nr from page p;', 'insert into page (nr) values (1);', 'select b.id from book b join page on page.nr = b.id;']) { const text = made(sql, 'page').replace(/[«»]/gu, ''); assert.deepEqual(inspectSql(text, { dialect: 'postgresql', catalog: catalogOf('postgresql') }).filter(item => item.id === 'SqlResolveInspection'), [], text); }
});
test('a new column and a new table go to the window of the data source', () => {
  const columnOf = (sql, name, options) => { const fix = fixNamed(fixesAt(sql, name, options), 'Add column'); return fix && [fix.name, fix.action, fix.data]; };
  assert.deepEqual(columnOf('select b.Weight from book b;', 'Weight'), ["Add column 'weight' to 'book' table", 'addObject', { kind: 'column', table: 'book', name: 'weight' }]); assert.deepEqual(columnOf('select b."Weight" from book b;', '"Weight"')[2].name, 'Weight');
  assert.equal(columnOf('select Weight from book;', 'Weight', { dialect: 'mysql' })[2].name, 'Weight'); assert.deepEqual(columnOf('select weight from public.book;', 'weight')[2], { kind: 'column', table: 'book', schema: 'public', name: 'weight' });
  assert.equal(columnOf('insert into book (id, weight) values (1, 2);', 'weight')[2].table, 'book'); assert.equal(columnOf('update book set weight = 1;', 'weight')[2].table, 'book'); assert.equal(columnOf('select s.id from book b join shelf s on s.nr = b.id;', 'nr')[2].table, 'shelf');
  // Nobody knows which of two tables is meant; a view has no columns to add, and a table of the text is changed there.
  for (const [sql, name] of [['select weight from book b join shelf s on s.id = b.shelf_id;', 'weight'], ['select nr from cheap;', 'nr'], ['create table pen (id int); select nr from pen;', 'nr'], ['select q.nr from (select id from book) q;', 'nr']]) assert.equal(columnOf(sql, name), undefined, sql);
  assert.deepEqual(fixNamed(fixesAt('select 1 from public.Page;', 'Page'), 'Add table').data, { kind: 'table', schema: 'public', name: 'page' }); assert.deepEqual(fixesAt('drop table page;', 'page').map(fix => fix.name).slice(0, 4), ['Choose schema', 'Refresh schema', 'Add table to data source', 'Go to SQL Resolution Scopes']);
});
