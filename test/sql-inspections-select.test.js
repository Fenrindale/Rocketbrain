'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { inspectSql } = require('../src/inspections/sql');
const { sqlInspectionCases } = require('./helpers/sql-inspection-cases');

// The expectations of the cases were seen in the original DataGrip. What ours does in another way stands in the plain tests at the end.

const CONSTANT = 'SqlConstantExpressionInspection', ITEM = 'SqlUnusedSubqueryItemInspection', ROWS = 'SqlWithoutWhereInspection';
const TABLES = 'create table shelf (id int not null, a int, b int, title varchar(20) not null);\ncreate table book (id int not null, shelf_id int, a int, pages int);\n';
const cases = (id, dialect, code, props) => ({ id, dialect, code: TABLES + code, ...props }), COUNTING = ['mysql', 'mariadb', 'postgresql', 'sqlserver'], OTHERS = ['sqlite', 'oracle', 'h2'];

const constant = (dialect, code, props) => cases(CONSTANT, dialect, code, props);
sqlInspectionCases('comparisons with NULL', [
  constant('all', 'select id from shelf where «a = null»;', { message: 'never true', fixes: { 'Use IS NULL operator': `${TABLES}select id from shelf where a IS NULL;` } }),
  constant('all', 'select id from shelf where «a <> null» and b = 1;', { fixes: { 'Use IS NOT NULL operator': `${TABLES}select id from shelf where a IS NOT NULL and b = 1;` } }),
  constant('all', 'select id from shelf where «null = a»;', { fixes: { 'Use IS NULL operator': `${TABLES}select id from shelf where a IS NULL;` } }),
  constant('all', 'update shelf set a = null where a is null;\nselect id from shelf where a in (1, 2) or a is not null;', { name: 'near misses' })
]);
sqlInspectionCases('conditions that are always the same', [
  constant('all', 'select id from shelf where «1 = 1» and a = 1;', { message: 'always true', fixes: {} }),
  constant('all', "delete from shelf where «'x' <> 'x'»;", { message: 'always false' }),
  constant('all', "select s.id from shelf s join book b on «1 = 1» group by s.id having «'k' = 'k'»;"),
  constant(COUNTING, 'select id from shelf where «2 > 1» or a = 1;', { message: 'always true' }), constant(OTHERS, 'select id from shelf where 2 > 1 or a = 1;'),
  constant(COUNTING, "select case when «1 = 2» then a when «'x' = 'y'» then b end from shelf;", { name: 'also beside WHERE' }), constant(OTHERS, "select case when 1 = 2 then a when 'x' = 'y' then b end from shelf;"),
  constant(COUNTING, 'select id from shelf where «id is null» or a is null;', { name: 'a column that is never NULL', message: 'always false' }),
  constant(COUNTING, 'select id from shelf where «1 = 1 and 2 = 2»;', { name: 'of conditions inside one another only the outer one' }),
  constant(COUNTING, 'select id from shelf where «null + a > 1»;', { message: 'NULL' }), constant(['postgresql', 'sqlite'], 'insert into shelf (id, title) values (1, \'k\') on conflict (id) do update set a = 1 where shelf.title <> excluded.title;', { name: 'the new row is another one' }), constant('sqlite', 'create trigger t after update on shelf when new.id = old.id begin select 1 where new.id <> old.id; end;'),
  constant('all', 'select 1 as c, a from shelf group by a having c = 1;', { name: 'HAVING is not followed into an alias' }), constant(['postgresql', 'sqlite'], 'create index i on shelf (a) where «1 = 1» and 2 > 1;'),
  constant(COUNTING, 'select x.n from (select 1 as n from shelf) x where «x.n = 2»;', { name: 'a column of a subquery that holds a constant' }),
  constant(['mysql', 'mariadb'], "select id from shelf where «'x' = 1»;", { message: 'always false' }), constant(['postgresql', 'sqlserver'], "select id from shelf where «'2' = 2»;", { message: 'always true' }),
  constant('all', 'select id from shelf where «id = id» and a = a and a = b;', { name: 'a column with itself, which may be NULL' }),
  constant('all', 'select shelf.id from shelf left join book on book.shelf_id = shelf.id where book.id is null;', { name: 'the filled side of an outer join' })
]);
// Two equal sides are told only at every second step inward, and never where a query around has a WITH.
sqlInspectionCases('conditions that are always the same, in queries inside', [
  constant('all', "select id from shelf where id in (select id from book where «'k' = 'k'»);\nselect x.id from (select id from shelf where «'k' = 'k'») x join book on book.id = x.id;\nupdate shelf set a = (select max(id) from book where «'k' = 'k'») where id = 1;"),
  constant('all', "select x.id from (select id from shelf where 'k' = 'k') x;\nselect (select max(id) from book where 'k' = 'k') as m from shelf;\nwith q as (select 1 as n) select n from q where 'k' = 'k';"),
  constant('all', "select x.id from (select y.id from (select id from shelf where «'k' = 'k'») y) x;"),
  constant('all', 'create view v as select id from shelf where «1 = 1» and 2 > 1;', { name: 'the query of a view is not worked out' })
]);

const item = (dialect, code, props) => cases(ITEM, dialect, code, { shown: 'unused', ...props });
sqlInspectionCases('items of a subquery that nobody reads', [
  item('all', 'select x.id from (select id, «a», «b as c», title from shelf) x where x.title = \'k\';', { message: 'a', fixes: {} }),
  item('all', 'select 1 as one from (select «id» from shelf) x;'), item('all', 'select x.id from (select id, a from shelf) x order by a;', { name: 'read without the name of the subquery' }),
  item('all', 'select * from (select id, a from shelf) x;\nselect count(*) from (select id, a from shelf) x;', { name: 'a star takes all' }), item('all', 'select x.id from (select distinct id, a from shelf) x;', { name: 'DISTINCT needs them' }),
  item('all', 'select x.id from (select id, a from shelf) x join book on book.id = x.id;\nselect x.id from (select id, a from shelf) x, book;', { name: 'only where it is the only one in FROM' }),
  item('all', 'select x.id from (select id, «a» from shelf union select id, a from book) x;', { name: 'the first query of a UNION' }),
  item('all', 'with q as (select 1 as n) select x.id from (select id, a from shelf) x;', { name: 'not where the query has a WITH' }),
  item('all', 'select x.id from (select id, a, 1, a + 1 from shelf) x where exists (select 1 from book where a = 2);', { name: 'a name alone may mean it, and what has no name is left out' }),
  item('all', 'select x.id from (select id, «a» from shelf) x where exists (select 1 from book where book.pages = 2);'),
  item('all', 'select x.id from (select id, a, «a + 1 as c» from shelf where b = 1) x;', { name: 'used by another item' }),
  item('postgresql', 'select x from (select id, a from shelf) x;\nselect (x).id from (select id, «a» from shelf) x;', { name: 'the whole row' })
]);

const rows = (dialect, code, props) => cases(ROWS, dialect, code, props);
sqlInspectionCases('changes of every row', [
  rows('all', '«update» shelf set a = 1;\n«delete» from shelf;', { message: 'WHERE', fixes: {} }), rows('all', 'update shelf set a = 1 where id = 2;\ndelete from shelf where 1 = 1;'),
  rows(['mysql', 'mariadb', 'postgresql', 'sqlserver', 'sqlite', 'h2'], '«with q as (select 1 as n)» delete from shelf;', { name: 'WITH stands before it' }),
  rows('all', 'update shelf set a = a + 1;\nupdate shelf set b = 2, a = coalesce(shelf.a, 0);', { name: 'values made of the old ones' }), rows('all', '«update» shelf set a = b, b = a;'),
  rows(['mysql', 'mariadb'], 'delete from shelf limit 5;\nupdate shelf set a = 1 order by id limit 5;'), rows('sqlserver', '«delete» top (5) from shelf;'),
  rows(['mysql', 'mariadb'], 'delete shelf from shelf join book on book.shelf_id = shelf.id;\n«delete» shelf from shelf join book using (id);\n«update» shelf join book on book.shelf_id = shelf.id set shelf.a = book.pages;', { name: 'tables that are joined' }),
  rows(['postgresql', 'sqlserver'], 'update shelf set a = 1 from book;'), rows('postgresql', '«delete» from shelf using book;\ndelete from shelf returning id;\n«update» shelf set a = 1 returning id;'),
  rows(['sqlite', 'mysql', 'mariadb', 'postgresql', 'h2'], 'create temporary table draft (id int, a int);\ndelete from draft;\nupdate draft set a = 1;', { name: 'temporary tables' }), rows('sqlserver', 'create table #draft (id int);\n«delete» from #draft;'),
  rows('all', 'update shelf set nowhere = 1;\n«update» nowhere set a = a + 1;', { name: 'of a column that is not there nobody knows' }),
  rows('mysql', '«delete» from shelf limit 5;', { options: { myDontWarnForLimit: false } }), rows('all', '«update» shelf set a = a + 1;', { options: { myDontWarnForSelfRefs: false } }),
  rows('postgresql', '«update» shelf set a = 1 from book;', { options: { myDontWarnForJoins: false } }), rows('mysql', '«delete» shelf from shelf join book on book.shelf_id = shelf.id;', { options: { myDontWarnForJoins: false } }),
  rows('postgresql', 'create temporary table draft (id int);\n«delete» from draft;', { options: { myDontWarnForTemporaryTable: false } }),
  rows('all', '«delete» from shelf where 1 = 1;\ndelete from shelf where id = 1;', { options: { myDontWarnForTrivialConditions: false } })
]);

const look = (id, code, dialect) => inspectSql(TABLES + code, { dialect, tools: { [id]: { on: true } }, log: line => assert.fail(line) }).map(problem => (TABLES + code).slice(problem.start, problem.end));
// The original takes these for constant or never NULL, and is wrong.
test('no condition is called constant that is not', () => {
  for (const code of ['select shelf.id from shelf left join book on true where book.id = book.id;', "select id from shelf where title = 'X' or 'x' = 'X';", 'select id from shelf where (select id from book) is null;', 'select x.n from (select 1 as n union select 2) x where x.n = 1;', 'select id from shelf where a not between null and 1;', 'select x.n from shelf left join (select 1 as n) x on a = 2 where x.n = 1;', 'select id from shelf where case when a = 1 then b else null end = 3;']) assert.deepEqual(look(CONSTANT, code, 'mysql'), [], code);
});
test('a very long condition is read to its end', () => {
  const chain = Array.from({ length: 2000 }, (_, at) => `a = ${at}`).join(' or '); assert.deepEqual(look(CONSTANT, `select id from shelf where ${chain} or 1 = 1;`, 'mysql'), ['1 = 1']); assert.deepEqual(look(CONSTANT, `select id from shelf where ${chain} or 1 = 1;`, 'sqlite'), ['1 = 1']);
});
