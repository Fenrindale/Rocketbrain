'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { inspectSql } = require('../src/inspections/sql');
const { applied } = require('../src/inspections/sql/report');
const { sqlInspectionCases } = require('./helpers/sql-inspection-cases');

// The expectations of the cases were seen in the original DataGrip. What ours does in another way stands in the plain tests at the end.

const SAME = 'SqlRedundantAliasInspection', COLUMN = 'SqlMissingColumnAliasesInspection', TABLE = 'SqlDerivedTableAliasInspection';
const TABLES = 'create table shelf (id int, a int, title varchar(20));\ncreate table book (id int, shelf_id int, order_total int);\n', with_ = (id, dialect, code, props) => ({ id, dialect, code: TABLES + code, ...props });

sqlInspectionCases('aliases that are the name of the table', [
  with_(SAME, 'all', 'select a from shelf «shelf» where a = 1;', { shown: 'warning', message: 'shelf', fixes: { 'Remove alias': `${TABLES}select a from shelf where a = 1;` } }),
  with_(SAME, ['sqlite', 'mysql', 'mariadb', 'postgresql', 'sqlserver', 'h2'], 'select a from shelf as «shelf», book as b;', { shown: 'warning', fixes: { 'Remove alias': `${TABLES}select a from shelf, book as b;` } }),
  with_(SAME, 'all', 'select a from shelf Shelf;\nselect a from main.shelf shelf;\nselect a from nowhere nowhere;\nselect id as id from shelf;', { name: 'near misses' }),
  with_(SAME, 'all', 'select 1 from (select id from shelf shelf) x;', { name: 'under another alias' }),
  with_(SAME, ['mysql', 'mariadb', 'postgresql', 'h2'], 'update shelf as «shelf» set a = 1 where shelf.id = 2;', { shown: 'warning' }),
  with_(SAME, 'postgresql', 'insert into shelf as «shelf» (id) values (1);\ndelete from shelf «shelf» where id = 1;', { shown: 'warning' })
]);
const named = (dialect, expression, name, props) => with_(COLUMN, dialect, `select «${expression}» from book;`, { fixes: { 'Introduce alias': `${TABLES}select ${expression} as ${name} from book;` }, ...props });
sqlInspectionCases('columns without a name', [
  named('all', 'order_total + 1', 'ot', { name: 'the first letters of the words' }), named(['mysql', 'mariadb', 'postgresql', 'sqlite', 'sqlserver'], 'id + 1', 'i'), named('all', 'count(*)', 'c', { dialect: ['sqlite', 'mysql', 'mariadb', 'postgresql', 'sqlserver', 'h2'] }), named('all', 'id * order_total', 'iot'), named('all', '1', 'alias', { dialect: ['sqlite', 'mysql', 'mariadb', 'postgresql', 'sqlserver', 'h2'] }),
  with_(COLUMN, 'all', 'select «id + 1», a as i from book, shelf;', { name: 'a name that the statement has gets a number', fixes: { 'Introduce alias': `${TABLES}select id + 1 as i2, a as i from book, shelf;` } }),
  with_(COLUMN, 'all', 'select «(select «max(order_total)» from book)» from shelf;', { fixes: { 'Introduce alias': `${TABLES}select (select max(order_total) from book) as bm from shelf;` } }),
  with_(COLUMN, 'all', 'select id, book.id, book.*, id + 1 as next from book;\nselect * from book;', { name: 'columns, stars and those with one' }),
  with_(COLUMN, 'all', 'create view v as select «id + 1» from book;\nselect id from shelf where exists (select «1» from book) and id in (select «max(id)» from book);', { name: 'in every query of a statement' }),
  with_(COLUMN, ['oracle', 'h2'], 'select «rownum», id from book;'), with_(COLUMN, 'postgresql', 'create function f(int) returns int language sql as $$ select $1 $$;', { name: 'a parameter' }), with_(COLUMN, 'sqlserver', 'select x = id + 1, «id + 2» from book;')
]);
const NEEDED = ['mysql', 'mariadb', 'postgresql', 'sqlserver'];
sqlInspectionCases('subqueries without an alias', [
  with_(TABLE, NEEDED, 'select 1 from «(select order_total from book)»;', { fixes: { 'Introduce alias': `${TABLES}select 1 from (select order_total from book) as bot;` } }),
  with_(TABLE, NEEDED, 'select 1 from «(select id, order_total from book)»;', { name: 'several columns give their letters without the table', fixes: { 'Introduce alias': `${TABLES}select 1 from (select id, order_total from book) as iot;` } }),
  with_(TABLE, NEEDED, 'select 1 from shelf join «(select id from book union select id from shelf)» on 1 = 1;'),
  with_(TABLE, NEEDED, 'select 1 from (select id from book) x;\nselect id from shelf where id in (select id from book);', { name: 'with one, or not in FROM' }),
  with_(TABLE, ['sqlite', 'oracle', 'h2'], 'select 1 from (select id from book);', { name: 'where none is needed' })
]);

const look = (id, code, dialect) => inspectSql(TABLES + code, { dialect, tools: { [id]: { on: true } }, log: line => assert.fail(line) }), first = (id, code, dialect) => { const [problem] = look(id, code, dialect); return applied(TABLES + code, problem.fixes[0].edits).slice(TABLES.length); };
test('what stands between a table and its alias stays', () => {
  for (const [code, wanted] of [['select a from shelf /* c */ as shelf;', 'select a from shelf /* c */;'], ['select a from shelf as /* d */ shelf where a = 1;', 'select a from shelf /* d */ where a = 1;'], ['select a from shelf\n  as\n  shelf\nwhere a = 1;', 'select a from shelf\nwhere a = 1;']]) assert.equal(first(SAME, code, 'postgresql').replace(/ +/gu, ' '), wanted, code);
});
// Oracle keeps "shelf" and shelf apart: with the alias gone the column would have no table any more.
test('a quoted alias of Oracle may be another name', () => { assert.deepEqual(look(SAME, 'select "shelf".a from shelf "shelf";', 'oracle'), []); });
test('a new alias is never a word of the language, and never one of the statement', () => {
  for (const dialect of ['sqlite', 'mysql', 'mariadb', 'postgresql', 'oracle', 'sqlserver', 'h2']) {
    const name = code => /\bas (\S+) from/u.exec(first(COLUMN, code, dialect))[1]; assert.notEqual(name('select a_shelf(1) from shelf;').toLowerCase(), 'as', dialect); assert.notEqual(name('select in_new(1), i as k from shelf;').toLowerCase(), 'in', dialect);
    assert.equal(name('select order_total + 1 from book ot;'), 'o', dialect);
  }
});
test('@name = in a SELECT of SQL Server sets a variable and needs no alias', () => { assert.deepEqual(look(COLUMN, 'declare @x int;\nselect @x = id + 1 from shelf;', 'sqlserver'), []); });
