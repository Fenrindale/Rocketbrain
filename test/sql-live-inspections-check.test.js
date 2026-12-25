'use strict';

// SQL that runs has no marks in a console, whatever its catalog leaves out, and many consoles together do not hold up the keys (src/inspections/sql-live.js, src/inspections/sql).

const assert = require('node:assert/strict');
const test = require('node:test');
const { inspectSql } = require('../src/inspections/sql');
const { applied } = require('../src/inspections/sql/report');
const { catalogFor, joinEdits } = require('../src/inspections/sql-live');
const { shop, sqlDesk } = require('./helpers/sql-desk');
const { sqlInspectionCases } = require('./helpers/sql-inspection-cases');

const RESOLVE = 'SqlResolveInspection', VALUES = 'SqlInsertValuesInspection', NULLS = 'SqlInsertNullIntoNotNullInspection', SIGNATURE = 'SqlSignatureInspection', NAMED = 'SqlNamedArgumentsInspection', TYPES = 'SqlTypeInspection', UNUSED = 'SqlUnusedVariableInspection';
const column = (name, type, more) => ({ name, type, nullable: true, primaryKey: false, defaultValue: null, extra: '', ...more });
/** What the inspections say of a text in a console with the shop, or with another catalog: "id: marked words". */
function said(dialect, text, more) { return inspectSql(text, { dialect, catalog: catalogFor(shop(dialect, more), dialect) }).filter(item => item.shown !== 'offered').map(item => `${item.id}: ${text.slice(item.start, item.end)}`); }
const missing = name => [`${RESOLVE}: ${name}`];

test('a table that the catalog cannot tell is no missing one', () => {
  // Synonyms, among them those of the server itself.
  for (const name of ['dict', 'tab', 'nls_session_parameters', 'our_synonym']) { assert.deepEqual(said('oracle', `select * from ${name};`), [], name); assert.deepEqual(said('oracle', `select t.anything from ${name} t;`), [], name); }
  for (const name of ['sysprocesses', 'our_synonym', 'dbo.our_synonym', '##shared']) assert.deepEqual(said('sqlserver', `select * from ${name};`), [], name);
  assert.deepEqual(said('oracle', 'select nme from customer;'), missing('nme')); assert.deepEqual(said('sqlserver', 'select nme from customer;'), missing('nme'));
  // More that can be read like a table.
  assert.deepEqual(said('postgresql', 'select * from customer_id_seq;'), []); assert.deepEqual(said('mariadb', 'select * from seq_1_to_10;'), []); assert.deepEqual(said('sqlite', 'select * from dbstat;'), []);
  assert.deepEqual(said('postgresql', 'select * from customer_id_sequel;'), missing('customer_id_sequel')); assert.deepEqual(said('mysql', 'select * from seq_1_to_10;'), missing('seq_1_to_10'));
  // PostgreSQL goes on in public, which is not read in a console of another schema.
  const app = { database: 'app' }; assert.deepEqual(said('postgresql', 'select * from missing;', app), []); assert.deepEqual(said('postgresql', 'select * from missing;'), missing('missing')); assert.deepEqual(said('postgresql', 'select * from app.missing;', app), missing('missing'));
  // The columns of a virtual table are not all told.
  const memo = { tables: [{ name: 'memo', virtual: true, columns: [column('body', '')] }, { name: 'plain', columns: [column('body', '')] }] };
  assert.deepEqual(said('sqlite', "select body, rank from memo where memo match 'x';", memo), []); assert.deepEqual(said('sqlite', 'select body, rank from plain;', memo), missing('rank'));
});

test('a name of PostgreSQL written with the numbers of its letters is the same name', () => {
  assert.deepEqual(said('postgresql', 'select U&"n\\0061me", u&"\\+000063ity" from customer;'), []); assert.deepEqual(said('postgresql', 'select U&"n\\0062me" from customer;'), missing('U&"n\\0062me"'));
});

test('H2 with names in small letters is read by them', () => {
  // DATABASE_TO_LOWER=TRUE, and DATABASE_TO_UPPER=FALSE, where the schema keeps its capitals.
  const { tables } = shop('mysql'); for (const database of ['public', 'PUBLIC']) {
    const small = { database, tables }; for (const text of ['select c.id, C.name from customer c where city is not null;', 'select "id" from "customer";', 'select public.customer.id from public.customer;']) assert.deepEqual(said('h2', text, small), [], `${database}: ${text}`);
    assert.deepEqual(said('h2', 'select nme from customer;', small), missing('nme')); assert.deepEqual(said('h2', 'select * from missing;', small), missing('missing'));
  }
  // Else a name without quotes is one in capitals.
  const mixed = { tables: [...shop('h2').tables, { name: 'small', columns: [column('id', 'int')] }] }; assert.deepEqual(said('h2', 'select "id" from "small";', mixed), []); assert.deepEqual(said('h2', 'select * from small;', mixed), missing('small'));
});

test('a column that counts by itself needs no value, also where the catalog says nothing about it', () => {
  // The consoles of these engines hand on neither which column counts nor which is calculated.
  for (const dialect of ['postgresql', 'oracle', 'h2']) { assert.deepEqual(said(dialect, "insert into customer (name) values ('a');"), [], dialect); assert.deepEqual(said(dialect, 'insert into customer (id) values (1);'), [], dialect); }
  const [customer, ...rest] = shop('sqlserver').tables, counting = { tables: [{ ...customer, columns: customer.columns.map((own, at) => at ? own : { ...own, type: 'int identity' }) }, ...rest] };
  assert.deepEqual(said('sqlserver', "insert into customer values ('a', 'b');", counting), []); assert.deepEqual(said('sqlserver', "insert into customer (id, name) values (1, 'a');", counting), ['SqlInsertIntoGeneratedColumnInspection: id']);
  // MySQL tells it, and in SQLite nothing but a primary key counts.
  assert.deepEqual(said('mysql', "insert into customer (name) values ('a');"), [`${VALUES}: (name)`]); assert.deepEqual(said('sqlite', 'insert into invoice (id) values (1);'), [`${VALUES}: (id)`]);
  const told = { tables: [{ name: 'customer', columns: [column('id', 'int', { nullable: false, primaryKey: true, autoIncrement: false, generated: false }), column('name', 'text')] }] }; assert.deepEqual(said('postgresql', "insert into customer (name) values ('a');", told), [`${VALUES}: (name)`]);
});

test('an invisible column is only there for those who name it', () => {
  const hidden = { tables: [{ name: 'box', columns: [column('my_row_id', 'bigint', { nullable: false, primaryKey: true, extra: 'auto_increment INVISIBLE' }), column('a', 'int'), column('b', 'int')] }] };
  for (const dialect of ['mysql', 'mariadb']) {
    assert.deepEqual(said(dialect, 'insert into box values (1, 2);', hidden), []); assert.deepEqual(said(dialect, 'select my_row_id, a from box;', hidden), []); assert.deepEqual(said(dialect, 'insert into box values (1, 2, 3);', hidden), [`${VALUES}: (1, 2, 3)`]);
    assert.deepEqual(said(dialect, 'select a, b from box union select * from box;', hidden), []);
  }
});

test('before a catalog is read any schema may be the current one', () => {
  const unread = { tables: [], views: [], routines: [], complete: false }, told = (dialect, text) => inspectSql(text, { dialect, catalog: unread, tools: { [RESOLVE]: { on: true } } }).map(item => text.slice(item.start, item.end));
  for (const dialect of ['mysql', 'postgresql', 'sqlserver', 'h2']) { assert.deepEqual(told(dialect, 'select shop.customer.id from customer;'), [], dialect); assert.deepEqual(told(dialect, 'select shop.customer.id from other.customer;'), ['shop'], dialect); }
  assert.deepEqual(said('mysql', 'select shop.customer.id from customer;'), []); assert.deepEqual(said('mysql', 'select other.customer.id from customer;'), missing('other'));
});

test('a procedure or a function of Oracle without parentheses is no missing column', () => {
  for (const text of ['begin do_it; end;', 'begin tools.do_it; end;', 'exec do_it;', 'select get_it from dual;']) assert.deepEqual(said('oracle', text), [], text);
  assert.deepEqual(said('oracle', 'begin update customer set name = nothing where id = 1; end;'), missing('nothing')); assert.deepEqual(said('oracle', 'select get_it, (select nme from customer where id = 1) as own from dual;').filter(line => line.startsWith(RESOLVE)), missing('nme'));
});

// Seen in the original DataGrip, without a data source.
sqlInspectionCases('what the original says of the same', [
  { id: RESOLVE, dialect: 'oracle', shown: 'unknown', code: 'exec do_it;\nexec tools.do_it;\nexecute do_it;' }, { id: RESOLVE, dialect: 'oracle', shown: 'unknown', code: 'begin «do_it»; end;\n/\nselect «get_it» from dual;' },
  { id: RESOLVE, dialect: 'oracle', shown: 'unknown', name: 'views of the dictionary', code: 'select * from dict;\nselect * from tab;\nselect * from session_privs;\nselect * from nls_session_parameters;\nselect * from recyclebin;\nselect * from «tab_of_mine»;' },
  { id: RESOLVE, dialect: 'postgresql', shown: 'unknown', name: 'they are only in Oracle', code: 'select * from «dict»;' },
  { id: RESOLVE, dialect: 'h2', shown: 'unknown', code: "create table box (id int);\nselect uuid '6f1c0a52-0c65-4d0e-9d6a-0f5a3a4f0f11', json '{}', geometry 'POINT (1 2)', «uuid» from box;" },
  { id: TYPES, dialect: 'postgresql', name: 'WITH ORDINALITY gives one more column', code: 'select * from unnest(array[1, 2]) with ordinality as t(v, n);\nselect * from unnest(array[1, 2]) with ordinality «t»(v, n, m);\nselect * from generate_series(1, 2) with ordinality as g(a, b);\nselect * from generate_series(1, 2) as «g»(a, b);' },
  { id: RESOLVE, dialect: 'postgresql', shown: 'unknown', name: 'the names of WITH ORDINALITY', code: 'select t.v, t.n from unnest(array[1, 2]) with ordinality as t(v, n);\nselect t, ordinality from unnest(array[1, 2]) with ordinality t;' },
  { id: UNUSED, dialect: 'postgresql', shown: 'unused', name: 'a field of a parameter that only has a number', code: 'create table box (id int, size int);\ncreate function a(box) returns int language sql as $$ select $1.id $$;\ncreate function b(box, box) returns int language sql return case when $2.id = 1 then $2.size else $1.size end;\ncreate function c(p box) returns int language sql as $$ select $1.id $$;\ncreate function d(«box», «int») returns int language sql as $$ select 1 $$;' },
  ...[SIGNATURE, NAMED].map(id => ({ id, dialect: 'postgresql', name: 'one more form of a function of the server', code: "create function lpad(text, integer) returns text language sql return lpad($1, $2, ' ');\ncreate function round(a numeric) returns numeric language sql return round(a, 0);\nselect lpad('a', 1, 'b') as x, lpad('a', 1) as y;" }))
]);

test('of many consoles the shown one is first, and each gets its turn after the keys', async t => {
  // Each text takes several pieces.
  const many = 'select c.id, c.name from customer c join invoice i on i.customer_id = c.id where c.city is not null and i.total > 1;\n'.repeat(500), names = Array.from({ length: 6 }, (_, at) => `console_${at}.sql`), desk = await sqlDesk(t, { mode: 'datagrip', consoles: Object.fromEntries(names.map(name => [name, { dialect: 'sqlite', catalog: shop('sqlite') }])) });
  const documents = names.map(name => desk.open(`/project/${name}`, `${many}select "nobody" from customer;\n`)), wanted = documents.at(-1), isReady = document => !desk.marks(document).some(mark => mark.includes('SqlResolve'));
  for (const document of documents) await desk.settled(document); assert.ok(!documents.some(isReady)); desk.show(wanted); await desk.settled(wanted);
  // After a change of the settings all of them are read again: what is ready is looked up between any two turns of the host.
  const ready = [], turns = []; await desk.api.setOption('SqlResolveInspection', 'suppressForPossibleStringLiterals', true);
  for (const end = Date.now() + 15_000; ready.length < documents.length;) { await new Promise(resolve => { setImmediate(resolve); }); assert.ok(Date.now() < end, 'not all were read again'); const now = documents.filter(document => !ready.includes(document) && isReady(document)); if (now.length) { ready.push(...now); turns.push(now.length); } }
  assert.equal(ready[0], wanted); assert.deepEqual(turns, documents.map(() => 1));
});

test('all fixes of a file are one step for Undo, also those that only the first ones make possible', async t => {
  const text = 'with first as (select id from customer), second as (select id from first) select id from invoice;\nselect id from customer;\nwith third as (select 1 as one) select id from invoice;\n', desk = await sqlDesk(t, { mode: 'datagrip', consoles: { 'console.sql': { dialect: 'postgresql', catalog: shop('postgresql') } } });
  const document = desk.open('/project/console.sql', text), marks = await desk.settled(document); assert.deepEqual(marks.filter(mark => mark.includes('UnusedCte')), ['1:42 SqlUnusedCteInspection:unused 4 grey', '3:6 SqlUnusedCteInspection:unused 4 grey']);
  const { version } = document; await desk.act({ do: 'fixAll', uri: document.uri.toString(), id: 'SqlUnusedCteInspection:unused' }); assert.equal(document.version, version + 1); assert.equal(document.getText(), 'select id from invoice;\nselect id from customer;\nselect id from invoice;\n');
});

test('Fix all does not make what is only offered, which would be the way back', async t => {
  const text = 'select case when city is not null then city else name end as a from customer;\nselect coalesce(city, name) as b from customer;\n', desk = await sqlDesk(t, { mode: 'datagrip', consoles: { 'console.sql': { dialect: 'postgresql', catalog: shop('postgresql') } } }), document = desk.open('/project/console.sql', text); await desk.settled(document);
  const { version } = document; await desk.act({ do: 'fixAll', uri: document.uri.toString(), id: 'SqlCaseVsCoalesceInspection:weak' }); assert.equal(document.version, version + 1); assert.equal(document.getText(), 'select coalesce(city, name) as a from customer;\nselect coalesce(city, name) as b from customer;\n');
});

test('two rounds of edits as one give the same text', () => {
  const cases = [
    ['abcdef', [[1, 2, 'XY']], [[0, 1, '']], [[0, 2, 'XY']]], ['abcdef', [[1, 2, 'XY'], [4, 5, '']], [[5, 5, '!']], [[1, 2, 'XY'], [4, 5, '!']]], ['abcdef', [[2, 4, '']], [[1, 3, 'Z']], [[1, 5, 'Z']]],
    ['abcdef', [], [[3, 4, 'Z']], [[3, 4, 'Z']]], ['abcdef', [[0, 0, '(']], [[4, 5, 'Z']], [[0, 0, '('], [3, 4, 'Z']]]
  ];
  for (const [text, first, second, wanted] of cases) { const made = applied(text, first), joined = joinEdits(first, made, second); assert.deepEqual(joined, wanted); assert.equal(applied(text, joined), applied(made, second)); }
});
