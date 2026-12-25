'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { inspectSql } = require('../src/inspections/sql');
const { sqlInspectionCases } = require('./helpers/sql-inspection-cases');

// Where the values of expressions are worked out and where they are left alone, and which columns surely hold one. The expectations of the cases were seen in the original DataGrip. What ours does in another way stands in the plain tests at the end.

const CONSTANT = 'SqlConstantExpressionInspection', COALESCE = 'SqlRedundantCodeInCoalesceInspection', COLUMN = 'SqlMissingColumnAliasesInspection', ROWS = 'SqlWithoutWhereInspection';
const TABLES = 'create table crew (id int not null, ship_id int, age int, tag varchar(20) not null);\ncreate table ship (id int not null, berth int, name varchar(20));\n';
const cases = (id, dialect, code, props) => ({ id, dialect, code: TABLES + code, ...props }), COUNTING = ['mysql', 'mariadb', 'postgresql', 'sqlserver'], MYSQL = ['mysql', 'mariadb'], OTHERS = ['sqlite', 'oracle', 'h2'];

const constant = (dialect, code, props) => cases(CONSTANT, dialect, code, props), coalesce = (dialect, code, props) => cases(COALESCE, dialect, code, { shown: 'unused', ...props });
sqlInspectionCases('values are worked out in a statement of its own', [
  constant(COUNTING, 'select id from crew where «2 > 1»;\nupdate crew set age = 1 where «2 > 1»;\ndelete from crew where «2 > 1»;\ninsert into crew (id, tag) select id, name from ship where «2 > 1»;'),
  constant('postgresql', 'create function f() returns void language plpgsql as $$ begin delete from crew where «2 > 1»; perform id from crew where «2 > 1»; end $$;', { name: 'in a body' }),
  constant('postgresql', "create function f() returns bigint language sql as 'select id from crew where 2 > 1';\ncreate function g() returns bigint language sql as $$ select id from crew where «2 > 1» $$;", { name: 'not in a body between single quotes' }),
  constant(MYSQL, 'create procedure p() begin declare v int; if v = 1 then delete from crew where «2 > 1»; end if; end;', { name: 'in a branch' }),
  constant('sqlserver', 'create procedure p @a int as begin while @a = 1 delete from crew where «2 > 1»; end;', { name: 'in a loop' })
]);
sqlInspectionCases('several tables in a FROM', [
  constant(COUNTING, 'select 1 as x from crew c join ship s on «2 > 1» join ship t on «3 > 1», ship u join ship v on «4 > 1», ship w join ship y on 5 > 1;', { name: 'the third item of a FROM with commas is left alone' }),
  coalesce(COUNTING, 'select 1 as x from crew c, ship s, ship t join ship u on coalesce(u.id, 1) = 2 where «coalesce»(t.id«, 1») = 2;', { name: 'and so is COALESCE there' }),
  constant(OTHERS, 'select 1 as x from crew c join ship s on 1 = 1 join ship t on «2 = 2» join ship u on 3 = 3 join ship v on «4 = 4»;', { name: 'two equal sides are told in every second JOIN' }),
  constant(OTHERS, 'select 1 as x from crew c, ship s join ship t on 1 = 1 where «2 = 2»;', { name: 'and not in one behind a comma' }),
  constant(COUNTING, 'create view v as select c.id from crew c join ship s on «1 = 1» join ship t on 2 = 2 join ship u on «3 = 3»;', { name: 'the same in a view' }),
  constant([...COUNTING, ...OTHERS], 'select 1 as x from crew c join ship s on «c.age = null» join ship t on «c.age = null»;', { name: 'but = NULL is told in each' })
]);
sqlInspectionCases('names that a query around has, too', [
  constant(OTHERS, 'select s.berth from ship s where exists (select 1 as x from crew where crew.id = id and id = id and «crew.id = crew.id» and «crew.tag = tag»);'),
  constant('postgresql', 'create view v as select s.berth from ship s where exists (select 1 as x from crew where crew.id = id and «crew.id = crew.id» and «crew.tag = tag»);', { name: 'in a view' })
]);
sqlInspectionCases('COALESCE before IS NULL in Oracle', [
  coalesce('oracle', 'select id from crew where coalesce(id, 1) is null or coalesce(id, 1) + 1 is not null or «coalesce»(id«, 1») = 2;'),
  coalesce(['sqlite', 'postgresql'], 'select id from crew where «coalesce»(id«, 1») is null;', { name: 'other dialects tell it' })
]);
sqlInspectionCases('values are not worked out where a query is a part of something else', [
  constant(COUNTING, 'create view v as select id from crew where (2 > 1 or age = 1) and «id = id»;', { name: 'a view, but there two equal sides are told' }),
  constant('postgresql', 'create function f() returns setof int language plpgsql as $$ declare r record; c cursor for select id from crew where 2 > 1; begin for r in select id from crew where 2 > 1 loop delete from crew where «2 > 1»; end loop; return query select id from crew where 2 > 1; if 2 > 1 then return; end if; end $$;', { name: 'a cursor, FOR, RETURN and IF' }),
  constant(MYSQL, 'create procedure p() begin declare c cursor for select id from crew where 2 > 1; set @a = (select max(id) from crew where 2 > 1); end;', { name: 'a cursor and SET' }),
  constant('sqlserver', 'merge into crew c using ship s on 2 > 1 and s.id = c.id when matched then delete;', { name: 'MERGE' }),
  constant('postgresql', "insert into crew (id, tag) values (1, 'k') on conflict (id) do update set age = case when 2 > 1 then 1 end returning 2 > 1 as x;", { name: 'ON CONFLICT and RETURNING' }),
  constant('postgresql', 'update crew set age = 1 from (select id from ship where 2 > 1) s where s.id = crew.ship_id and «2 > 1»;\ndelete from crew using (select id from ship where 2 > 1) s where s.id = crew.ship_id;', { name: 'the FROM of UPDATE and the USING of DELETE' }),
  constant(['postgresql', 'sqlserver'], 'select max(id) over (partition by case when 2 > 1 then 1 end) as m from crew where «2 > 1»;', { name: 'OVER' }),
  coalesce(COUNTING, 'select «coalesce»(id«, 1») as x from crew;\ncreate view v as select coalesce(id, 1) as x from crew;', { name: 'COALESCE of a full column in a view' })
]);
sqlInspectionCases('comparisons with NULL in what a call gets', [
  constant(OTHERS, 'select upper(case when age = null then tag end) as x, cast(case when age = null then 1 end as int) as y from crew where exists (select 1 from ship where berth = null) or «age = null»;'),
  constant(COUNTING, 'select upper(case when «age = null» then tag end) as x from crew;', { name: 'there it is told that the result is NULL', message: 'NULL', fixes: {} }),
  constant('all', 'select id from crew where ship_id in (select id from ship where «berth = null»);', { name: 'IN is no call' }),
  constant('postgresql', 'select id from crew where age = any (select berth from ship where «berth = null») or («age = null»)::boolean;', { name: 'neither are ANY and ::' })
]);
sqlInspectionCases('sides that are always NULL', [
  constant(MYSQL, 'select id from crew where «id <=> null» or age <=> null;', { name: 'a full column is never NULL', message: 'always false' }),
  constant('postgresql', 'select id from crew where «id is distinct from null» or age is distinct from null;', { name: 'the same for IS DISTINCT FROM', message: 'always true' }),
  constant(COUNTING, 'select id from crew where «age = (select null)»;\nselect (select null) as x;', { name: 'a subquery that gives NULL' })
]);
sqlInspectionCases('columns that are the same on both sides', [
  constant(COUNTING, 'create table log (id int not null, made date not null, cost numeric(9, 2) not null);\nselect id from log where «id = id and cost = cost»;\nselect id from log where «made = made» and id = 1;\nselect case when made = made then 1 end as x, case when «id = id» then 1 end as y from log;', { name: 'a date is not worked out' }),
  constant('postgresql', 'create table log (id int not null, made date);\nselect id from log where «id is not distinct from id» or made is distinct from made;', { name: 'nor is it beside IS DISTINCT FROM' }),
  constant(MYSQL, 'create table log (id bigint unsigned not null, no bigint not null);\nselect id from log where «no + 1 = no + 1» or id + 1 = id + 1 or «no <=> no» or id <=> id;', { name: 'BIGINT UNSIGNED is left alone' }),
  constant('sqlserver', 'create table log (id int not null, cost decimal(9, 2) not null);\nselect id from log where «id = id» and «cost = cost»;', { name: 'neither is DECIMAL in SQL Server' }),
  constant(COUNTING, 'select id from crew where «id + 1 = id + 1»;\nselect id from crew where id * 2 = id * 2;', { name: 'sums are, products are not' })
]);

const KEYS = 'create table dock (id int not null primary key, no int primary key, wide int not null);\n', column = (code, props) => ({ id: COALESCE, dialect: 'all', code: KEYS + code, shown: 'unused', ...props });
sqlInspectionCases('columns that always hold a value', [
  { id: CONSTANT, dialect: 'all', code: 'create table dock (id int not null primary key, wide int);\ncreate table pier (id int primary key, wide int);\ncreate view v as select id from dock where «id = id»;\ncreate view w as select id from pier where id = id;', name: 'NOT NULL beside a primary key counts, the key alone does not' },
  { id: COALESCE, dialect: 'postgresql', code: 'create table dock (no serial, id serial primary key, wide int generated always as identity, seq serial not null);\nselect coalesce(no, 0) as a, «coalesce»(id«, 0») as b, coalesce(wide, 0) as c, «coalesce»(seq«, 0») as d from dock;', shown: 'unused', name: 'SERIAL and IDENTITY do not say it' },
  column('create view v as select wide, wide + 1 as more from dock;\nselect «coalesce»(v.wide«, 1») as x, coalesce(v.more, 1) as y from v;', { name: 'of a view, where it is taken as it is' }),
  column('create view v as select id from dock;\nselect «coalesce»(x.id«, 1») as y from (select v.id from v) x;', { name: 'of a view in a subquery' }),
  { id: COALESCE, dialect: MYSQL, code: 'create table bill (id int not null, cost decimal(9, 2) not null, kind enum(\'a\', \'b\') not null);\nselect «coalesce»(cost + 1«, 0») as x, coalesce(kind = kind, 0) as y from bill;', shown: 'unused', name: 'sums do, comparisons of an ENUM are left alone' }
]);

const alias = (dialect, value, name, props) => cases(COLUMN, dialect, `select «${value}» from crew;`, { fixes: { 'Introduce alias': `${TABLES}select ${value} as ${name} from crew;` }, ...props });
sqlInspectionCases('names of a new alias', [
  alias(MYSQL, '@total_sum + 1', 'ts'), alias(MYSQL, '@k := age', 'ka'), alias(MYSQL, 'tag collate utf8mb4_bin', 'tu8m4b'), alias('postgresql', '(ship_id, age)', 'si'), alias('postgresql', 'array(select id from ship)', 'a'), alias('postgresql', 'age::text', 'alias'), alias('sqlserver', 'tag collate Latin1_General_BIN', 'alias'),
  cases(COLUMN, 'postgresql', 'create function f(int) returns int language sql as $$ select $1 $$;', { name: 'a parameter has a name' }), cases(COLUMN, MYSQL, 'select @@version, @k from crew;', { name: 'so do variables of MySQL' })
]);
sqlInspectionCases('several columns set at once', [
  cases(ROWS, ['sqlite', 'h2'], '«update» crew set (age, ship_id) = (1, 2);'), cases(ROWS, ['postgresql', 'oracle'], 'update crew set (age, ship_id) = (select 1, 2 from ship);')
]);

const found = (id, dialect, code) => inspectSql(TABLES + code, { dialect, tools: { [id]: { on: true, options: {} } } }).map(({ start, end }) => (TABLES + code).slice(start, end));
test('a table with (+) is filled with NULL where nothing fits', () => {
  assert.deepEqual(found(COALESCE, 'oracle', 'select coalesce(s.id, 0) as x from crew c, ship s where c.ship_id = s.id (+);'), []); assert.deepEqual(found(COALESCE, 'oracle', 'select coalesce(c.id, 0) as x from crew c, ship s where c.ship_id = s.id (+);'), ['coalesce', ', 0']);
});
test('a division in MySQL may give NULL', () => { for (const dialect of MYSQL) { assert.deepEqual(found(COALESCE, dialect, 'select coalesce(id % id, 0) as x from crew;'), []); assert.deepEqual(found(COALESCE, dialect, 'select coalesce(id % 2, 0) as x from crew;'), ['coalesce', ', 0']); } });
test('a long statement in deep parts is looked at in a short time', () => {
  const code = `select id from crew where ${'(age = 1 and '.repeat(40)}2 > 1${')'.repeat(40)};\n`.repeat(100), from = performance.now(); assert.deepEqual(found(CONSTANT, 'postgresql', code), Array(100).fill('2 > 1')); assert.ok(performance.now() - from < 5000);
});
test('queries that are made of one another again and again are looked at in a short time', () => {
  const ways = [i => `select x.id, x.age + x.age as age from ${i} x`, i => `select x.id, x.age in (x.age, x.age) as age from ${i} x`, i => `select x.id, x.age from ${i} x union all select y.id, y.age from ${i} y union all select z.id, z.age from ${i} z`];
  for (const way of ways) for (const dialect of ['mysql', 'postgresql']) { const code = `with ${Array.from({ length: 40 }, (_, i) => `q${i} as (${way(i ? `q${i - 1}` : '(select id, 7 + id as age from crew)')})`).join(', ')} select coalesce(age, 0) as age, coalesce(id, 0) as id from q39;`, from = performance.now(); assert.deepEqual(found(COALESCE, dialect, code), ['coalesce', ', 0', 'coalesce', ', 0']); assert.ok(performance.now() - from < 5000); }
});
