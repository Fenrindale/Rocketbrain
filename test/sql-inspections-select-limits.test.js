'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { inspectSql } = require('../src/inspections/sql');
const { sqlInspectionCases } = require('./helpers/sql-inspection-cases');

// The expectations of the cases were seen in the original DataGrip.

const IN_EXISTS = 'SqlRedundantLimitInspection', TWICE = 'SqlMultipleLimitClausesInspection', ASC = 'SqlRedundantOrderingDirectionInspection', JOINS = 'SqlJoinCountInspection', MS_ORDER = 'MsOrderByInspection';
const cut = (id, dialect, code, result, props) => ({ id, dialect, code, fixes: { 'Delete element': result }, ...props });

sqlInspectionCases('limits inside EXISTS', [
  cut(IN_EXISTS, ['sqlite', 'mysql', 'mariadb', 'postgresql', 'h2'], 'select id from shelf where exists (select 1 from book where book.shelf_id = shelf.id «limit 1»);', 'select id from shelf where exists (select 1 from book where book.shelf_id = shelf.id);'),
  cut(IN_EXISTS, 'sqlserver', 'select id from shelf where not exists (select «top (1)» id from book);', 'select id from shelf where not exists (select id from book);'),
  cut(IN_EXISTS, ['postgresql', 'oracle', 'h2'], 'delete from shelf where exists (select id from book «fetch first 5 rows only»);', 'delete from shelf where exists (select id from book);'),
  { id: IN_EXISTS, dialect: ['mysql', 'postgresql', 'h2'], name: 'an offset matters', code: 'select id from shelf where exists (select id from book limit 5 offset 2);' },
  { id: IN_EXISTS, dialect: ['sqlite', 'mysql', 'mariadb', 'postgresql', 'h2'], name: 'other subqueries, unions and a limit farther inside', code: 'select id from shelf where id in (select id from book limit 1) or exists (select id from book union select id from shelf limit 1) or exists (select id from (select id from book limit 1) x);' }
]);
sqlInspectionCases('TOP beside another limit', [
  { id: TWICE, dialect: 'sqlserver', code: 'select «top 5» id from shelf order by id offset 0 rows «fetch next 5 rows only»;', fixes: { 'Delete element': 'select id from shelf order by id offset 0 rows fetch next 5 rows only;' } },
  { id: TWICE, dialect: 'sqlserver', name: 'one for each query', code: 'select top 5 id from shelf union select top 6 id from book;\nselect id from (select top 5 id from shelf) x order by id offset 1 rows fetch next 1 rows only;' }
]);
sqlInspectionCases('ASC', [
  cut(ASC, 'all', 'select id from shelf order by title «asc», a desc, b;', 'select id from shelf order by title, a desc, b;'),
  { id: ASC, dialect: 'all', name: 'in any case, in a window, in a subquery', code: 'select row_number() over (partition by b order by a «ASC») from (select a, b from shelf order by b «asc») x;' },
  { id: ASC, dialect: 'all', name: 'not in an index', code: 'create index by_title on shelf (title asc);' },
  { id: ASC, dialect: ['mysql', 'mariadb', 'oracle', 'sqlserver'], name: 'in WITHIN GROUP', code: "select string_agg(title, ',') within group (order by title «asc») from shelf;" },
  { id: ASC, dialect: ['postgresql', 'h2'], name: 'where the original does not look there', code: "select percentile_cont(0.5) within group (order by a asc) from shelf;" },
  { id: ASC, dialect: 'postgresql', name: 'among the arguments of a call', code: 'select array_agg(a order by b «asc») from shelf;' },
  { id: ASC, dialect: ['mysql', 'mariadb'], name: 'not among those of MySQL', code: 'select group_concat(title order by title asc) from shelf;' },
  { id: ASC, dialect: 'all', name: 'an ORDER BY inside another one is left alone', code: 'select id from shelf order by (select max(id) from book order by id asc) «asc»;' }
]);
const FOUR = 'shelf s join book b on b.shelf_id = s.id join book c on c.shelf_id = s.id join book d on d.shelf_id = s.id left join book e on e.shelf_id = s.id';
sqlInspectionCases('the number of joins', [
  { id: JOINS, dialect: 'all', message: '4 times', code: `select 1 from «${FOUR}» where s.id = 1;`, fixes: {} },
  { id: JOINS, dialect: 'all', name: 'three are fine, and so are any number of commas', code: `select 1 from ${FOUR.replace(/ left join .*$/u, '')};\nselect 1 from shelf a, shelf b, shelf c, shelf d, shelf e, shelf f;` },
  { id: JOINS, dialect: 'all', name: 'every query counts its own', code: 'select 1 from shelf a cross join shelf b cross join shelf c cross join (select d.id from shelf d cross join shelf e) x;' },
  { id: JOINS, dialect: 'all', options: { maxJoinCount: 1 }, message: '2 times', code: 'select 1 from «shelf a cross join shelf b cross join shelf c»;' },
  { id: JOINS, dialect: 'all', options: { maxJoinCount: 4 }, code: `select 1 from ${FOUR};` }
]);
sqlInspectionCases('ORDER BY in subqueries of SQL Server', [
  { id: MS_ORDER, dialect: 'sqlserver', code: 'select id from (select id from shelf «order by id») x order by id;', fixes: { 'Delete element': 'select id from (select id from shelf) x order by id;' } },
  { id: MS_ORDER, dialect: 'sqlserver', name: 'in views, WITH and conditions', code: 'create view sorted as select id from shelf «order by id»;\ngo\nwith q as (select id from shelf «order by id») select id from q where id in (select id from book «order by id»);' },
  { id: MS_ORDER, dialect: 'sqlserver', name: 'where it is allowed', code: "select x.id, (select id from book order by id for json path) from (select top 5 id from shelf order by id) x;\nselect id from (select id from shelf order by id offset 1 rows) x;\ninsert into shelf(id) select id from book order by id;" },
  { id: MS_ORDER, dialect: ['postgresql', 'mysql', 'h2'], name: 'not elsewhere', code: 'select id from (select id from shelf order by id) x;' }
]);

test('LIMIT 0 inside EXISTS is not redundant: the answer is always no', () => {
  for (const code of ['select 1 from t where exists (select 1 from t limit 0);', 'select 1 from t where exists (select 1 from t limit 0, 5);']) assert.deepEqual(inspectSql(code, { dialect: 'mysql', tools: { [IN_EXISTS]: { on: true } } }), []);
  assert.deepEqual(inspectSql('select 1 from t where exists (select top 0 id from t);', { dialect: 'sqlserver', tools: { [IN_EXISTS]: { on: true } } }), []);
});
