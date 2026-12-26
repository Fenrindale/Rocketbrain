'use strict';

// The statements of Full-text Search, against what DataGrip 2026.3 showed in its preview for a SQLite file and a MariaDB schema
// (_local/qa-0338/observed.md). The tables here are made up; only their column types follow the ones the original was tried with.

const test = require('node:test');
const assert = require('node:assert/strict');
const { fullTextStatements, fullTextConditions, fullTextUse, fullTextName, fullTextLiteral, fullTextProblem } = require('../src/db/full-text-search');

const columns = text => text.split(' ').map(item => { const [name, type = ''] = item.split(':'); return { name, type }; });
const shelf = { name: 'shelf', columns: columns('id:INTEGER shelf_code:TEXT kind:TEXT who:INT') };

test('a SQLite table is searched by every column the way the original wrote it', () => {
  const [one] = fullTextStatements({ dialect: 'sqlite', tables: [shelf], text: '12', limit: 10 });
  assert.equal(one.sql, "SELECT t.*\nFROM shelf t\nWHERE id = 12\nOR shelf_code LIKE '%12%'\nOR kind LIKE '%12%'\nOR who = 12\nLIMIT 10;");
  assert.equal(one.where, "id = 12 OR shelf_code LIKE '%12%' OR kind LIKE '%12%' OR who = 12");
});

test('numbers are compared only when the text is a number', () => {
  const [one] = fullTextStatements({ dialect: 'sqlite', tables: [shelf], text: 'ab', limit: 5 });
  assert.equal(one.sql, "SELECT t.*\nFROM shelf t\nWHERE shelf_code LIKE '%ab%'\nOR kind LIKE '%ab%'\nLIMIT 5;");
  assert.deepEqual(fullTextStatements({ dialect: 'sqlite', tables: [shelf], text: 'ab', columns: 'numeric' }), []);
  assert.equal(fullTextStatements({ dialect: 'sqlite', tables: [shelf], text: '7', columns: 'numeric' })[0].where, 'id = 7 OR who = 7');
});

test('the five ways to match put the text where the original did', () => {
  const where = mode => fullTextConditions('sqlite', { name: 'n', columns: columns('label:TEXT') }, { text: 'a_b%', mode })[0];
  assert.equal(where('contains'), "label LIKE '%a_b%%'");
  assert.equal(where('startsWith'), "label LIKE 'a_b%%'");
  assert.equal(where('endsWith'), "label LIKE '%a_b%'");
  assert.equal(where('matches'), "label LIKE 'a_b%'");
  assert.equal(where('likePattern'), "label LIKE 'a_b%'");
});

test('SQLite compares bool, timestamp and untyped columns with the text itself', () => {
  const table = { name: 'odd', columns: columns('ok:bool made:timestamp loose: day:date note:varchar(40) data:BLOB') };
  assert.deepEqual(fullTextConditions('sqlite', table, { text: "it's" }), ["ok = 'it''s'", "made = 'it''s'", "loose = 'it''s'", "day LIKE '%it''s%'", "note LIKE '%it''s%'", "data LIKE '%it''s%'"]);
  assert.deepEqual(fullTextConditions('sqlite', table, { text: 'x', columns: 'text' }), ["ok = 'x'", "made = 'x'", "loose = 'x'", "day LIKE '%x%'", "note LIKE '%x%'", "data LIKE '%x%'"]);
});

test('names are quoted only where they have to be', () => {
  const table = { name: 'wide', columns: columns('select:INT name:TEXT') };
  table.columns.push({ name: 'odd name', type: 'TEXT' });
  assert.deepEqual(fullTextConditions('sqlite', table, { text: '3' }), ['"select" = 3', "name LIKE '%3%'", `"odd name" LIKE '%3%'`]);
  assert.equal(fullTextName('mariadb', 'key'), '`key`');
  assert.equal(fullTextName('mariadb', 'shelf_code'), 'shelf_code');
  assert.equal(fullTextName('sqlserver', 'odd name'), '[odd name]');
});

test('a name keeps its letters in an engine that changes the ones without quotes', () => {
  const names = ['orders', 'Orders', 'ORDERS', 'order', '주문', 'a"b'], written = dialect => names.map(name => fullTextName(dialect, name));
  for (const dialect of ['postgresql', 'cockroach']) assert.deepEqual(written(dialect), ['orders', '"Orders"', '"ORDERS"', '"order"', '"주문"', '"a""b"']);
  for (const dialect of ['oracle', 'h2', 'hsqldb', 'derby', 'firebird']) assert.deepEqual(written(dialect), ['"orders"', '"Orders"', 'ORDERS', '"order"', '"주문"', '"a""b"']);
  // The others find a table by the letters as they stand.
  for (const dialect of ['sqlite', 'mysql', 'sqlserver', 'clickhouse', 'duckdb']) assert.deepEqual(written(dialect).slice(0, 3), names.slice(0, 3));
  const table = { name: 'Orders', schema: 'Sales', columns: columns('Id:int4 Memo:text note:text') };
  assert.equal(fullTextStatements({ dialect: 'postgresql', tables: [table], text: 'ab' })[0].sql, "SELECT t.*\nFROM \"Sales\".\"Orders\" t\nWHERE \"Memo\" LIKE '%ab%'\nOR note LIKE '%ab%'\nLIMIT 10;");
  // A backslash before the mark would take the mark into the name.
  assert.equal(fullTextName('clickhouse', 'a\\'), '`a\\\\`');
});

test('a MariaDB table stands with its schema and a point is read as text', () => {
  const table = { name: 'places', schema: 'shop', columns: columns('id:int name:varchar(40) at:time spot:point made:timestamp tag:enum(\'a\',\'b\') worth:decimal(9,2)') };
  const [one] = fullTextStatements({ dialect: 'mariadb', tables: [table], text: '12' });
  assert.equal(one.sql, "SELECT t.*\nFROM shop.places t\nWHERE id = 12\nOR name LIKE '%12%'\nOR at = '12'\nOR ST_AsText(spot) LIKE '%12%'\nOR made LIKE '%12%'\nOR tag LIKE '%12%'\nOR worth = 12\nLIMIT 10;");
});

test('full-text indexes are searched with the words of the engine', () => {
  const notes = { name: 'note', fullText: true, columns: columns('title: body:') };
  assert.equal(fullTextStatements({ dialect: 'sqlite', tables: [notes, shelf], text: 'ab', columns: 'index' }).map(item => item.where).join('\n'), "title MATCH 'ab' OR body MATCH 'ab'");
  const posts = { name: 'posts', schema: 'blog', columns: columns('id:int t:text u:text'), fullTextIndexes: [['t'], ['t', 'u']] };
  assert.equal(fullTextStatements({ dialect: 'mariadb', tables: [posts], text: 'ab', columns: 'index' })[0].where,
    "MATCH (t) AGAINST ('ab' IN NATURAL LANGUAGE MODE) OR MATCH (t, u) AGAINST ('ab' IN NATURAL LANGUAGE MODE)");
  assert.deepEqual(fullTextStatements({ dialect: 'postgresql', tables: [{ ...posts, schema: 'public' }], text: 'ab', columns: 'index' }), []);
});

test('engines that compare text with text only read the other columns as text', () => {
  const table = { name: 'items', schema: 'public', columns: columns('id:integer label:text born:date data:bytea') };
  assert.equal(fullTextStatements({ dialect: 'postgresql', tables: [table], text: '4' })[0].where, "id = 4 OR label LIKE '%4%' OR born::text LIKE '%4%'");
  const server = fullTextStatements({ dialect: 'sqlserver', tables: [{ ...table, schema: 'dbo', columns: columns('id:int label:nvarchar made:datetime2') }], text: 'x', limit: 3 })[0].sql;
  assert.equal(server, "SELECT TOP 3 t.*\nFROM dbo.items t\nWHERE label LIKE '%x%'\nOR CAST(made AS NVARCHAR(MAX)) LIKE '%x%';");
  assert.match(fullTextStatements({ dialect: 'oracle', tables: [{ ...table, schema: 'APP', columns: columns('LABEL:VARCHAR2') }], text: 'x' })[0].sql, /FETCH FIRST 10 ROWS ONLY;$/u);
});

test('the uses of column types and the checks of the window', () => {
  assert.equal(fullTextUse('mysql', 'bigint unsigned'), 'number');
  assert.equal(fullTextUse('mysql', 'json'), 'like');
  assert.equal(fullTextUse('postgresql', 'bytea'), 'skip');
  assert.equal(fullTextLiteral('mysql', "a\\b'c"), "'a\\\\b''c'");
  assert.equal(fullTextLiteral('sqlite', "a\\b'c"), "'a\\b''c'");
  assert.equal(fullTextProblem({ text: '', limit: 10 }), 'Enter the text to search for.');
  assert.match(fullTextProblem({ text: 'a', limit: 0 }), /between 1 and 100000/u);
  assert.equal(fullTextProblem({ text: 'a', limit: 10 }), undefined);
});
