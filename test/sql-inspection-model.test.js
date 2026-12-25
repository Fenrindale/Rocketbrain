'use strict';

// What the SQL inspections know about a text (src/inspections/sql/model.js): what each name means, the columns of queries, and types.

const assert = require('node:assert/strict');
const test = require('node:test');
const { SqlModel } = require('../src/inspections/sql');
const { sqlNameCases } = require('./helpers/sql-inspection-cases');

const TABLES = 'create table person (id int primary key, name varchar(40) not null, city varchar(40));\ncreate table visit (id int primary key, person_id int not null, spent decimal(10, 2), city varchar(20));\n';
const first = (model, ...kinds) => model.all(...kinds)[0];
/** The types of the select list of a query that stands behind the tables. */
const typesOf = (query, dialect, tables = TABLES) => { const model = new SqlModel(tables + query, { dialect }), { body } = model.statements.at(-1).tree; return body.items.map(item => String(model.typeOf(item.expression) ?? 'cannot tell')); };

// All of these were seen in the original DataGrip: what it calls unknown has the marks.
sqlNameCases('names in queries', [
  { dialect: 'all', code: `${TABLES}select p.name, «nope», p.«nope», «q».name, visit.spent from person p join visit on visit.person_id = p.id where «other» = 1 and p.id > 0;` },
  { dialect: 'all', name: 'an alias takes the place of the name', code: `${TABLES}select p.id, «person».id from person p;` },
  { dialect: 'all', name: 'a subquery sees the query around it, but not the other way round', code: `${TABLES}select id from person where exists (select 1 from visit where person_id = person.id and spent > 1) and «spent» = 1;` },
  { dialect: 'all', name: 'derived tables and WITH give the names of their columns', code: `${TABLES}with rich as (select person_id, sum(spent) as total from visit group by person_id) select r.total, r.«spent», d.n, d.«id» from rich r join (select id as n from person) d on d.n = r.person_id;` },
  { dialect: 'all', name: 'the names of a WITH query', code: `${TABLES}with pair (a, b) as (select id, name from person) select a, b, «id» from pair;` },
  { dialect: 'all', name: 'ORDER BY knows the select list', code: `${TABLES}select name as n from person order by n, id, «nope»;` },
  { dialect: 'all', name: 'of a UNION only the first query gives names', code: `${TABLES}select name as n from person union select city as c from visit order by n;` },
  { dialect: ['sqlite'], name: 'SQLite knows them in WHERE, too', code: `${TABLES}select name as n from person where n = 'a' group by n having n > 'b';` },
  { dialect: ['mysql', 'mariadb', 'h2'], name: 'WHERE does not know the select list', code: `${TABLES}select name as n from person where «n» = 'a' group by n having n > 'b';` },
  { dialect: 'postgresql', code: `${TABLES}select name as n from person where «n» = 'a' group by n having «n» > 'b';` },
  { dialect: ['oracle', 'sqlserver'], code: `${TABLES}select name as n from person where «n» = 'a' group by «n» having «n» > 'b';` },
  { dialect: 'all', name: 'changes of rows', code: `${TABLES}insert into visit (id, person_id, «nope») values (1, 2, 3);\nupdate person set name = 'x', «nope» = 1 where city = 'y';\ndelete from visit where «name» = 'x';` },
  { dialect: 'all', name: 'a table counts wherever its CREATE TABLE stands', code: 'select id, «nope» from later;\ncreate table later (id int);\ndrop table later;\nselect id from later;\nselect 1 from «never»;' },
  { dialect: ['postgresql', 'sqlite', 'mysql', 'h2'], name: 'ALTER TABLE', code: 'create table t (a int, b int);\nselect c from t;\nalter table t add column c int;\nselect b from t;\nalter table t drop column b;\nselect a, «b», c from t;' }
]);

sqlNameCases('upper and lower case', [
  { dialect: 'postgresql', code: 'create table "Mixed" ("Id" int, plain int);\nselect "Id", PLAIN, «Id», «"PLAIN"» from "Mixed";\nselect 1 from «Mixed»;' },
  { dialect: ['oracle', 'h2'], code: 'create table "Mixed" ("Id" int, plain int);\nselect "Id", PLAIN, «Id», "PLAIN" from "Mixed";\nselect 1 from «Mixed»;' },
  { dialect: ['sqlite', 'sqlserver'], code: 'create table "Mixed" ("Id" int, plain int);\nselect ID, "plain", PLAIN from mixed;' }
]);

sqlNameCases('what only one dialect has', [
  { dialect: 'postgresql', code: `${TABLES}insert into visit (id, person_id) values (1, 2) on conflict (id) do update set spent = excluded.spent + visit.spent, city = excluded.«nope» returning id, «nope»;\nselect v.n, p.id from person p, lateral (select p.id as n) v;\nselect g.k, «k2» from generate_series(1, 3) as g(k);\nupdate person set name = v.city from visit v where v.person_id = person.id;` },
  { dialect: ['mysql', 'mariadb'], code: `${TABLES}insert into visit (id, person_id) values (1, 2) on duplicate key update spent = values(spent) + spent, «nope» = 1;\nupdate person p join visit v on v.person_id = p.id set p.name = v.city, v.«nope» = 1;\nselect @n := @n + 1 as n from person;` },
  { dialect: 'sqlserver', code: 'create table t (id int, name varchar(10))\ncreate table log (id int)\ngo\ninsert into t (id) output inserted.id, inserted.«nope» values (1)\nselect t.id, x.k, x.«id» from t outer apply (select top 1 id as k from log where log.id = t.id) x\nselect id into #copy from t\nselect id, «name» from #copy\nselect geography::Point(id, 2, 4326) from t' },
  { dialect: 'oracle', code: 'create table t (id number, boss number);\nselect level, rownum, rowid, «nope» from t start with boss is null connect by prior id = boss;\nmerge into t d using (select 1 as n from dual) s on (d.id = s.n) when matched then update set d.boss = s.n when not matched then insert (id) values (s.«m»);' },
  { dialect: 'sqlite', code: 'create table t (id integer primary key);\nselect rowid, id, «nope» from t;\ncreate trigger kept after insert on t begin delete from t where id = new.id and id <> new.«nope»; end;' }
]);

sqlNameCases('names in routines', [
  { dialect: 'postgresql', code: `${TABLES}create function f(p_id int) returns int language plpgsql as $$\ndeclare n int; row person%rowtype;\nbegin\n  select count(*) into n from visit where person_id = p_id and city = «nope»;\n  select * into row from person where id = f.p_id;\n  if n > 0 then return n + «m»; end if;\n  for i in 1 .. 3 loop n := n + i; end loop;\n  return length(row.name);\nend $$;` },
  { dialect: ['mysql', 'mariadb'], code: `${TABLES}delimiter $$\ncreate procedure p(in p_id int)\nbegin\n  declare n int;\n  select count(*) into n from visit where person_id = p_id and city = «nope»;\n  begin declare m int; set m = n; end;\nend$$\ncreate trigger kept before insert on person for each row set new.name = 'x', new.«nope» = 1$$` },
  { dialect: 'oracle', code: 'create table t (id number, name varchar2(10));\ncreate or replace procedure p(p_id number) as\n  l_name t.name%type; l_row t%rowtype; cursor c is select id, name from t;\nbegin\n  select name into l_name from t where id = p_id and name <> «nope»;\n  for r in c loop l_name := r.name; end loop;\n  l_row.id := p.p_id;\nend;\n/' },
  { dialect: 'sqlserver', name: 'a variable counts behind its DECLARE, to the end of its batch, but not out of an IF', code: 'declare @a int = 1\nselect @a, «@b»\nif @a = 1 begin declare @b int = 2 end\nwhile @a < 3 begin declare @c int set @a = 3 end\nselect @c\ngo\nselect «@a»' }
]);

const CATALOG = { tables: [
  { name: 'person', columns: [{ name: 'id', type: 'int unsigned', nullable: false, primaryKey: true, extra: 'auto_increment' }, { name: 'name', type: 'varchar(40)', nullable: false }, { name: 'made', type: 'datetime', nullable: true, defaultValue: 'CURRENT_TIMESTAMP', extra: 'DEFAULT_GENERATED' }, { name: 'whole', type: 'text', nullable: true, extra: 'STORED GENERATED' }] },
  { name: 'unread', columns: [] }], views: [{ name: 'shown', columns: ['a', 'b'] }], routines: [{ name: 'twice', type: 'FUNCTION', returnType: 'decimal(8,2)' }], coverage: { tables: 'loaded' }, complete: true };
sqlNameCases('names of the catalog', [
  { dialect: 'mysql', catalog: CATALOG, code: 'select id, «nope», shown.a, shown.«c» from person, shown;\nselect 1 from «nowhere»;' },
  { dialect: 'mysql', catalog: CATALOG, name: 'a table whose columns were not read may have any', code: 'select anything, unread.more from unread join person on true;\nselect person.«more» from unread, person;' },
  { dialect: 'mysql', catalog: { ...CATALOG, complete: false }, name: 'an unfinished catalog says nothing about other tables', code: 'select anything from nowhere;\nselect «nope» from person;' },
  { dialect: 'mysql', catalog: CATALOG, name: 'the text adds to it', code: 'create table mine (id int);\nalter table person add column more int;\nselect mine.id, more, name, «other» from mine, person;' }
]);

test('unknown and "cannot tell" are kept apart', () => {
  const said = (text, options) => { const model = new SqlModel(text, options); return model.resolve(first(model, 'name')); };
  assert.deepEqual([said('select a from t', { dialect: 'mysql' }).is, said('create table t (b int); select a from t', { dialect: 'mysql' }).is, said('select a from unread', { dialect: 'mysql', catalog: CATALOG }).is], ['unsure', 'unknown', 'unsure']);
  const ambiguous = said('create table a (x int); create table b (x int); select x from a, b', { dialect: 'postgresql' }); assert.equal(ambiguous.is, 'ambiguous'); assert.deepEqual(ambiguous.found.map(({ relation }) => relation.name), ['a', 'b']);
  // A column hides the variable with its name; the answer has both.
  const model = new SqlModel('create table t (n int); create function f(n int) returns int language plpgsql as $$ begin return (select max(n) from t); end $$;', { dialect: 'postgresql' }), both = model.resolve(first(model, 'name')); assert.equal(both.is, 'column'); assert.equal(both.variable.kind, 'parameter-definition');
});

test('columns tell what their definition or the catalog says', () => {
  const text = "create table t (id int not null auto_increment primary key, a varchar(10) not null default 'x', b int, c int as (b + 1) stored)", show = columns => columns.map(({ name, nullable, primaryKey, hasDefault, isAutoIncrement, isGenerated, type }) => [name, String(type), nullable, primaryKey, hasDefault, isAutoIncrement, isGenerated].join(' '));
  const own = new SqlModel(text, { dialect: 'mysql' }); assert.deepEqual(show(own.schema.tables.get('t')[0].columns), ['id int false true false true false', 'a varchar(10) false false true false false', 'b int true false false false false', 'c int true false false false true']);
  const model = new SqlModel('select * from person', { dialect: 'mysql', catalog: CATALOG }); assert.deepEqual(show(model.relationOf(first(model, 'table')).columns), ['id int unsigned false true false true false', 'name varchar(40) false false false false false', 'made datetime true false true false false', 'whole text true false false false true']);
  const key = new SqlModel('create table t (a int, b int, primary key (a, b)); create table u (id bigserial, n int generated always as identity)', { dialect: 'postgresql' }); assert.deepEqual(key.schema.tables.get('t')[0].columns.map(column => [column.nullable, column.primaryKey]), [[false, true], [false, true]]); assert.deepEqual(key.schema.tables.get('u')[0].columns.map(column => [column.isAutoIncrement, column.nullable]), [[true, false], [true, false]]);
});

test('the columns of a query', () => {
  const columns = (query, dialect) => { const model = new SqlModel(TABLES + query, { dialect }), found = model.columnsOf(model.statements.at(-1).tree); return [found.columns.map(column => column.name), Boolean(found.isOpen)]; };
  assert.deepEqual(columns('select *, 1 as one, p.city from person p', 'mysql'), [['id', 'name', 'city', 'one', 'city'], false]); assert.deepEqual(columns('select v.* from person p join visit v on true', 'postgresql'), [['id', 'person_id', 'spent', 'city'], false]);
  assert.deepEqual(columns('select * from nowhere', 'mysql'), [[], true]); assert.deepEqual(columns('delete from visit where id = 1 returning id, spent as s', 'postgresql'), [['id', 's'], false]);
  assert.deepEqual(columns('with recursive t (n) as (select 1 union all select n + 1 from t) select * from t', 'postgresql'), [['n'], false]);
});

test('types are told only where they are certain', () => {
  for (const dialect of ['mysql', 'postgresql', 'sqlserver', 'oracle', 'h2']) assert.deepEqual(typesOf("select id, name, spent, id + 1, spent * 2, count(*), upper(name), coalesce(city, 'x'), id = 1, null, made_up(1), nope from person, visit", dialect).slice(1, 7), ['varchar(40)', 'decimal(10, 2)', 'cannot tell', 'decimal', 'integer', 'varchar'], dialect);
  assert.deepEqual(typesOf("select p.id, p.id + 1, p.id / 2, cast(p.id as char(3)), case when true then 1 else 2.5 end, case when true then 1 else 'a' end, (select max(spent) from visit), interval '1 day', now(), 'abc'::text, array[1, 2] from person p", 'postgresql'), ['int', 'integer', 'integer', 'char(3)', 'decimal', 'cannot tell', 'decimal(10, 2)', 'interval', 'timestamp', 'text', 'integer[]']);
  // A division gives a fraction in some dialects.
  assert.deepEqual(typesOf('select 1 / 2', 'mysql'), ['decimal']); assert.deepEqual(typesOf('select 1 / 2', 'sqlserver'), ['integer']); assert.deepEqual([typesOf("select 'a' + 'b'", 'sqlserver'), typesOf("select 'a' + 'b'", 'mysql')], [['varchar'], ['cannot tell']]);
  const model = new SqlModel('declare\n  a person.name%type; b varchar2(5) := 1;\nbegin\n  a := b;\nend;\n/\ncreate table person (name varchar2(40));', { dialect: 'oracle' }), assign = first(model, 'assign'); assert.deepEqual([String(model.typeOf(assign.target)), String(model.typeOf(assign.value))], ['varchar2(40)', 'varchar2(5)']);
  const known = new SqlModel('select twice(1), id from person', { dialect: 'mysql', catalog: CATALOG }); assert.deepEqual(known.all('item').map(item => String(known.typeOf(item.expression))), ['decimal(8, 2)', 'int unsigned']);
});

test('routines, labels and batches', () => {
  const model = new SqlModel('create procedure p @a int, @b int = 1 as return 1\ngo\nexec p @a = 2\nagain: goto again\ngo\ngoto again', { dialect: 'sqlserver' });
  const routine = model.routineOf(first(model, 'execute')); assert.deepEqual([routine.what, routine.parameters.map(item => item.name.value), routine.parameters.map(item => Boolean(item.value))], ['PROCEDURE', ['@a', '@b'], [false, true]]);
  assert.deepEqual(model.all('goto').map(node => model.labelOf(node)?.kind), ['label', undefined]); assert.deepEqual(model.statements.map(statement => statement.batch), [0, 1, 1, 1, 2]);
  // Two functions with the same name: nobody can tell which one is meant.
  const twice = new SqlModel('create function f(a int) returns int language sql as $$ select 1 $$; create function f(a text) returns int language sql as $$ select 1 $$; select f(1)', { dialect: 'postgresql' }); assert.equal(twice.routineOf(twice.all('call').at(-1)), undefined);
});

sqlNameCases('records, objects and collections', [
  { dialect: 'oracle', code: `create table t (id number, name varchar2(10));\ndeclare\n  type t_rec is record (id number, label varchar2(9)); type t_list is table of t_rec index by pls_integer; cursor c is select id, name as called from t;\n  r t_rec; l t_list; w c%rowtype; n t.name%type; m t.«more»%type; x «missing»;\nbegin\n  r.id := 1; r.«name» := 'a'; l(1).label := 'b'; l(1).«name» := 'c'; w.called := 'd'; w.«name» := 'e'; n := l.count;\nend;\n/\n` },
  { dialect: 'oracle', code: 'create or replace type place as object (street varchar2(40), zip number);\n/\ncreate table shop (id number, at place);\nselect s.at.street, s.at.«town», s.id from shop s;\n' },
  { dialect: 'postgresql', code: "create type place as (street text, zip int);\ncreate table shop (id int, at place);\nselect (s.at).street, (at).zip, (s.at).«town» from shop s;\ncreate function f() returns void language plpgsql as $$ declare p place; q shop; begin p.zip := 1; q.id := 2; select (p).street, (p).«town» into q.id from shop; end $$;" },
  { dialect: 'sqlserver', code: 'create type dbo.ids as table (id int primary key, n int)\ngo\ncreate procedure p @list dbo.ids readonly as select id, n, «m» from @list\ngo\ndeclare @own dbo.ids, @new table (k int); select k, «n» from @new; select l.n, l.«k» from @own l' }
]);

sqlNameCases('names of output columns', [
  { dialect: 'postgresql', name: 'a derived table sees the tables before it only by their names', code: `${TABLES}select 1 as one from person p, (select p.id as k, «name» from visit) v;` },
  { dialect: 'sqlite', name: 'a column without a name has that of its text', code: `${TABLES}select «name», "count(*)" from (select count(*) from person) x;` },
  { dialect: ['oracle', 'h2'], name: 'and in capitals there', code: `${TABLES}select «name», "COUNT(*)" from (select count(*) from person) x;` },
  { dialect: ['mysql', 'mariadb'], code: `${TABLES}select «name», \`count(*)\` from (select count(*) from person) x;` },
  { dialect: 'sqlite', name: 'a WITH query may use one behind it in SQLite', code: 'with a as (select n from b), b as (select 1 as n) select n from a;' },
  { dialect: ['mysql', 'postgresql', 'oracle', 'sqlserver'], name: 'elsewhere it may not', code: 'with a as (select n from «b»), b as (select 1 as n) select n from a;' },
  { dialect: 'all', name: 'the label of a UNION', code: `${TABLES}select id as k from person union all select person_id from visit order by k, «person_id»;` }
]);

sqlNameCases('names in ALTER TABLE', [
  { dialect: ['postgresql', 'oracle', 'sqlite', 'mysql', 'mariadb'], code: 'create table t (a int, b int);\nalter table t rename column «c» to d;\nalter table t drop column «e»;\nalter table t drop column a;' },
  { dialect: ['postgresql', 'h2', 'sqlserver'], name: 'IF EXISTS asks for nothing', code: 'create table t (a int, b int);\nalter table t drop column if exists c;' },
  { dialect: ['mysql', 'mariadb'], code: 'create table t (a int, b int);\nalter table t modify «c» int, change «d» e int, add f int after «g», modify b bigint first;' },
  { dialect: 'oracle', code: 'create table t (a int, b int);\nalter table t modify (a not null, «c» number);' }
]);

sqlNameCases('types', [
  { dialect: 'postgresql', code: "create type mood as enum ('sad', 'ok');\ncreate domain short as varchar(5) check (length(value) > 1);\ncreate table t (a mood, b short, c «datetime», d «nothing», e \"char\", f timestamptz, g mood[]);" },
  { dialect: 'sqlserver', code: 'create type dbo.code from varchar(9)\ngo\ncreate table t (a [int], b dbo.code, c [datetime2](7), d «boolean», e «nothing», f sysname)' }
]);

test('one name for two columns is ambiguous, but not where rows are changed', () => {
  const said = (text, dialect) => { const model = new SqlModel(TABLES + text, { dialect }); return model.all('name').filter(node => model.textOf(node).endsWith('city')).map(node => model.resolve(node).is); };
  assert.deepEqual(said('select city from person p join visit v on v.person_id = p.id', 'postgresql'), ['ambiguous']); assert.deepEqual(said('select p.city, v.city from person p join visit v on v.person_id = p.id order by city', 'postgresql'), ['column', 'column', 'ambiguous']);
  assert.deepEqual(said("update person p join visit v on v.person_id = p.id set p.name = 'x' where city = 'y'", 'mysql'), ['column']); assert.deepEqual(said('select q.city from (select p.city, v.city from person p, visit v) q', 'mysql'), ['ambiguous', 'column', 'column']);
});

test('what a value is made of', () => {
  const model = new SqlModel('create or replace type place as object (street varchar2(40), zip number);\n/\ncreate or replace type places as table of place;\n/\ndeclare l places; p place; begin l := places(p); p := l(1); end;\n/\n', { dialect: 'oracle' }), [list, one] = model.all('variable-definition');
  const shape = model.shapeOf(list.type); assert.equal(shape.isCollection, true); assert.deepEqual(shape.element.row.columns.map(({ name, type }) => [name, String(type)]), [['street', 'varchar2(40)'], ['zip', 'number']]);
  assert.equal(model.typeDefinition(one.type), model.all('create-type')[0]); assert.deepEqual(model.shapeOf(model.all('assign')[1].value).row.columns.map(({ name }) => name), ['street', 'zip']);
  const domain = new SqlModel('create domain cents as numeric(9, 2); create table t (a cents); select a from t', { dialect: 'postgresql' }); assert.equal(String(domain.typeOf(first(domain, 'name'))), 'numeric(9, 2)');
});

test('the uses of what a text defines', () => {
  const uses = (text, dialect, ...kinds) => { const model = new SqlModel(text, { dialect }); return model.all(...kinds).map(node => [(node.name ?? node.variable ?? node.alias)?.value ?? model.textOf(node), ...model.usagesOf(node).map(use => model.textOf(use))].join(' ')); }, VARIABLES = ['variable-definition', 'parameter-definition', 'cursor-definition', 'loop', 'alias-definition'];
  assert.deepEqual(uses("create table t (id int, name text); create function f(a int, b int, c int) returns int language plpgsql as $$ declare n int; r record; w t%rowtype; k cursor for select id from t; z alias for c; id int; begin for r in select id from t loop w.name := 'x'; end loop; for i in 1..2 loop null; end loop; return a + n; end $$", 'postgresql', ...VARIABLES),
    ['a a', 'b', 'c c', 'n n', 'r r', 'w w.name', 'k', 'z', 'id id', 'r', 'i']);
  assert.deepEqual(uses('create procedure p @a int, @b int as begin declare @x int, @y int = @a, @t table (id int); declare c cursor for select 1; set @x = 1; select id from @t; open c; end', 'sqlserver', ...VARIABLES), ['@a @a', '@b', '@x @x', '@y', '@t @t', 'c c']);
  assert.deepEqual(uses('declare cursor c(k number) is select k from dual; r c%rowtype; type list is table of number; l list; n number; begin for x in c(1) loop n := l(1); end loop; end;', 'oracle', ...VARIABLES), ['c c%rowtype c(1)', 'k k', 'r', 'l l(1)', 'n n', 'x']);
  // A name counts for the variables outside that it hides, too, as in the original.
  const model = new SqlModel('do $$ declare x int; begin declare x int; begin x := 1; end; end $$', { dialect: 'postgresql' }); assert.deepEqual(model.all('variable-definition').map(node => model.usagesOf(node).length), [1, 1]);
  assert.deepEqual(uses('create table t (a int, b int, c int); select q.x from (select a as x, b as y, c as z from t) q order by z; with w as (select a as m, b as n from t) select * from w', 'sqlite', 'item'), ['q.x', 'x q.x', 'y', 'z z', 'm *', 'n *', '*']);
  const named = new SqlModel('with w as (select 1 as a), v as (select 2 as b) select a from w', { dialect: 'mysql' }); assert.deepEqual(named.all('cte').map(node => named.usagesOf(node).length > 0), [true, false]);
  const routine = new SqlModel('create function f(a int, b int) returns int language sql as $$ select a $$; select f(a => 1, b => 2), f(1, 2);', { dialect: 'postgresql' }); assert.equal(routine.usagesOf(routine.all('create-routine')[0]).length, 2); assert.deepEqual(routine.all('parameter-definition').map(node => routine.usagesOf(node).length), [1, 0]);
  // Only in a package of Oracle a => 1 is a use of the parameter.
  const kit = new SqlModel('create or replace package body kit as procedure f(a number, b number) is x number; begin x := a; end; procedure g is begin f(a => 1, b => 2); end; end;\n/\n', { dialect: 'oracle' }); assert.deepEqual(kit.all('parameter-definition').map(node => kit.usagesOf(node).length), [2, 1]);
});

test('calls that make one value of many rows', () => {
  const found = (text, dialect) => { const model = new SqlModel(`select ${text} from t`, { dialect }); assert.ok(model.statements[0].tree, text); return model.all('call').filter(node => model.isAggregate(node)).map(node => model.textOf(node)); };
  assert.deepEqual(found('count(*), sum(a) over (partition by b), upper(max(c)), row_number() over (order by a)', 'postgresql'), ['count(*)', 'max(c)']); assert.deepEqual(found('min(a), min(a, b), total(a), string_agg(a, b)', 'sqlite'), ['min(a)', 'total(a)']);
  assert.deepEqual(found("listagg(a, ','), string_agg(a, ',')", 'oracle'), ["listagg(a, ',')"]); assert.deepEqual(found("string_agg(a, ','), count_big(*), stdev(a), stddev(a)", 'sqlserver'), ["string_agg(a, ',')", 'count_big(*)', 'stdev(a)']); assert.deepEqual(found('pg_catalog.sum(a), mine.sum(a)', 'postgresql'), ['pg_catalog.sum(a)']);
});

test('a routine that is declared first and written later is one routine', () => {
  const model = new SqlModel('create or replace package body kit as procedure late(a number); procedure early is begin late(1); end; procedure late(a number) is begin null; end; end;\n/\n', { dialect: 'oracle' }), routine = model.routineOf(first(model, 'call-statement')); assert.ok(routine.node.body); assert.equal(routine.name, 'late');
});

test('names of a large file are found in time', () => {
  const text = `${TABLES}create table p (a int);\n` + Array.from({ length: 2000 }, (_, at) => `select p.name, count(*) as n from person p join visit v on v.person_id = p.id where p.id = ${at} group by p.name order by n;`).join('\n'), started = performance.now(), model = new SqlModel(text, { dialect: 'postgresql' }); let known = 0; for (const node of model.all('name')) if (model.resolve(node).is !== 'unknown') known++;
  assert.equal(known, 12_000); const procedure = new SqlModel(`create procedure q as begin\n${Array.from({ length: 1500 }, (_, at) => `declare @v${at} int = ${at}\nset @v${at} = @v${Math.max(0, at - 3)} + 1`).join('\n')}\nend`, { dialect: 'sqlserver' }); for (const node of procedure.all('variable')) assert.equal(procedure.resolve(node).is, 'variable');
  // Usually about 200 ms; the bound is wide for a busy machine.
  assert.ok(performance.now() - started < 5000);
});
