'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { SqlModel, inspectSql } = require('../src/inspections/sql');
const { applied } = require('../src/inspections/sql/report');
const { DIALECTS, sqlInspectionCases } = require('./helpers/sql-inspection-cases');

// Names in the scripts of every day: schemas that a statement sets, tables that are made, renamed and dropped, routines, triggers and statements that are still being typed.
// The expectations of the cases without a catalog were seen in the original DataGrip.

const RED = 'unknown', WEAK = 'weak', MYSQL = ['mysql', 'mariadb'], BOATS = 'create table boat (id int, title varchar(20), length int);\ncreate table crew (id int, boat_id int, name varchar(20));\n';
const cases = (id, dialect, code, props) => ({ id: `${id}Inspection`, dialect, code, ...props }), bare = (dialect, code, props) => cases('SqlResolve', dialect, code, { shown: RED, ...props }), unknown = (dialect, code, props) => bare(dialect, BOATS + code, props);

sqlInspectionCases('the schema that a statement sets', [
  bare(MYSQL, 'create table yard.boat (id int);\nuse yard;\nselect id, «title» from boat;\nuse port;\nselect 1 from «boat»;'), bare('postgresql', 'create table yard.boat (id int);\nset search_path = port, yard;\nselect id, «title» from boat;\nset search_path = port;\nselect 1 from «boat»;'),
  bare('oracle', 'create table yard.boat (id number);\nalter session set current_schema = yard;\nselect id, «title» from boat;'), bare('h2', 'create table yard.boat (id int);\nset schema yard;\nselect id, «title» from boat;'),
  bare('postgresql', 'create table yard.boat (id int);\ncreate function yard.f() returns int language sql as $$ select «title» from boat $$;\ncreate function f() returns int language sql set search_path = yard as $$ select «title» from boat $$;', { name: 'the schema and the option of a routine' }),
  bare('sqlserver', 'create table yard..boat (id int);\nselect id, «title» from yard..boat;')
]);
sqlInspectionCases('schemas', [
  bare('all', 'select 1 from «yard».boat;\ncreate table port.crew (id int);\nselect 1 from port.«boat»;'), bare('postgresql', 'select «id» from «public».boat;\nselect 1 from «public».crew;', { shown: [WEAK, RED, RED] }),
  bare('sqlserver', 'create table dbo.boat (id int);\nselect 1 from dbo.«crew»;'), bare(['postgresql', 'mysql', 'mariadb', 'oracle', 'h2'], 'alter table yard.«boat» add title int;\nselect 1 from yard.«crew»;', { name: 'where the text makes a column' }),
  bare(['postgresql', 'sqlserver'], 'create index i on yard.«boat» («id»);\nselect 1 from yard.«crew»;', { name: 'where the text makes an index', shown: [RED, WEAK, RED] }), bare(['postgresql', 'mysql', 'oracle', 'h2'], 'alter table «yard».boat drop column «id»;\nselect 1 from «yard».crew;', { shown: [RED, WEAK, RED] }),
  bare('postgresql', 'create table boat (id int, kind «yard».kind);\ncreate type port.kind as enum (\'a\');\nalter table boat add k2 port.kind, add k3 port.«size»;', { name: 'of a type' }),
  bare('postgresql', 'create function yard.f() returns int language sql as $$ select 1 $$;\ncreate sequence port.sq;\nselect 1 from yard.«boat»;\nselect 1 from port.«boat»;', { name: 'where the text makes a function and a sequence' }),
  bare('oracle', 'create procedure yard.p is begin null; end;\n/\nselect 1 from yard.«boat»;', { name: 'where the text makes a procedure' }), bare('sqlserver', 'create trigger dbo.tr on database for create_table as select 1;\ngo\nselect 1 from dbo.«boat»;', { name: 'where the text makes a trigger' })
]);
sqlInspectionCases('a table with its schema before a column', [
  bare('all', 'create table yard.boat (id int);\ncreate table crew (id int);\nselect yard.boat.id, yard.boat.«title» from yard.boat as b;\nselect yard.boat.id, «boat».id from crew;'.replace('.boat as b', '.boat b'))
]);
sqlInspectionCases('a function behind a row of PostgreSQL', [
  unknown('postgresql', 'create function knots(boat) returns int language sql as $$ select 1 $$;\ncreate function miles(b boat, days int) returns int language sql as $$ select 1 $$;\nselect b.name, b.count, b.date, b.knots, b.«miles», b.«mast», b.«now» from boat b where b.name = \'a\';\nselect «name», «count» from boat;'),
  unknown('postgresql', 'select s.name, s.«mast» from «ship» s;', { name: 'of a table that nobody knows', shown: [WEAK, RED] }), unknown('postgresql', 'update boat set «name» = 1 where boat.name = \'a\';', { name: 'not where a column is written' })
]);
sqlInspectionCases('words that stand for a value', [
  unknown(['sqlite', 'sqlserver', 'mysql', 'postgresql', 'h2'], "select date '2027-01-01', «date» from boat;")
]);
sqlInspectionCases('what else can be read like a table', [
  bare('oracle', 'create table boat (id number);\ncreate synonym ship for boat;\nselect id, «title» from ship;'), bare('sqlserver', 'create table boat (id int);\ncreate synonym ship for boat;\nselect id, «title» from ship;'),
  bare('postgresql', 'create sequence berths;\nselect last_value, «title» from berths;'), bare('sqlite', "attach 'x.db' as yard;\ncreate table yard.boat (id int);\nselect id, «title» from boat;")
]);
sqlInspectionCases('tables that are renamed or made twice', [
  bare(MYSQL, 'create table boat (id int);\nrename table boat to ship, ship to vessel;\nselect id, «title» from vessel;'), bare('postgresql', 'create table boat (id int);\nalter table boat rename to ship;\nalter table ship rename to vessel;\nselect id, «title» from vessel;'),
  bare('all', 'select 1 from boat;\ncreate table boat (id int);', { name: 'read before it is made' })
]);
sqlInspectionCases('columns that queries make', [
  bare('all', 'create table ship as select * from «boat»;\nselect «id» from ship;\nselect «ship».id from ship;', { name: 'CREATE TABLE of a table that is not known' }), bare('postgresql', 'create view v as select * from w;\ncreate view w as select * from v;\nselect 1 from v;', { name: 'views that are made of one another' }),
  unknown('all', 'with q as (select id, title from boat) select id, title, «length» from q;'), unknown(['mysql', 'postgresql', 'h2'], 'with boat as (select id from boat where length = 1) select id, «length» from boat;', { name: 'a WITH with the name of its table' }),
  unknown('postgresql', 'select * from generate_series(1, 9) as g (n) where g.n = 1 and g.«m» = 2;')
]);

sqlInspectionCases('MERGE', [
  unknown(['postgresql', 'sqlserver', 'oracle', 'h2'], 'merge into boat b using «ship» s on (b.id = s.«id») when matched then update set title = s.«knots»;', { name: 'of a table that nobody knows', shown: [RED, WEAK, WEAK] }),
  unknown(['postgresql', 'sqlserver', 'oracle', 'h2'], 'merge into boat b using crew c on (b.id = c.boat_id) when matched then update set b.title = c.name, b.«mast» = 1;', { name: 'the columns with the name of the table' }),
  unknown(['postgresql', 'sqlserver', 'oracle', 'h2'], 'merge into boat b using (select id, title, «mast» from crew) s on (b.id = s.id) when matched then update set title = s.title;', { name: 'the source sees the target' }),
  unknown(['postgresql', 'sqlserver', 'oracle', 'h2'], 'merge into «ship» s using boat b on (b.id = s.«id») when matched then update set «mast» = b.length;', { name: 'into a table that nobody knows', shown: [RED, WEAK, WEAK] })
]);

sqlInspectionCases('names in routines', [
  unknown('oracle', "declare r boat%rowtype; begin insert into boat values r; r.title := sqlerrm; r.«size» := 1; exception when no_data_found then raise; when «nothing_there» then null; when others then r.title := sqlcode || sqlerrm; end;"),
  unknown('oracle', 'create function knots return number is begin return 1; end;\n/\nselect knots, id, «speed» from boat;', { name: 'a function without parentheses' }), unknown('oracle', 'with function one return number is begin return 1; end; procedure two is begin null; end; q as (select id from boat) select one, id, «speed» from q;'),
  unknown('postgresql', 'create function f(f int, b int) returns int language sql as $$ select f.b + f + b $$;', { name: 'a parameter with the name of its routine' }), unknown('postgresql', "create function f() returns int language sql as 'select speed from boat';\ncreate function g() returns int language sql as $$ select «speed» from boat $$;", { name: 'a body in simple quotes' }),
  unknown('postgresql', 'create function f() returns trigger language plpgsql as $$ declare r record; begin select * into r from boat; insert into boat select r.*; insert into boat values (r.*); return new; end $$;', { name: 'the star of a record' }),
  bare('sqlserver', 'declare @one int = 1\ngo\nselect @one, «@two»\ngo\ndeclare @three int; select 1\ngo\nselect «@three»', { name: 'a DECLARE alone in its batch' }),
  unknown(MYSQL, 'create procedure sail() begin end;\ncall sail;\ncall «dock»;'),
  unknown(MYSQL, 'create procedure sail(ship int) begin select 1 from ship; delete from ship; select 1 from «dock»; end;', { name: 'a parameter with the name of a table that nobody knows' }),
  unknown('postgresql', 'create function f(ship int) returns int language plpgsql as $$ begin perform 1 from ship; perform 1 from «dock»; return 1; end $$;', { name: 'a parameter with the name of a table that nobody knows' }),
  unknown(MYSQL, 'create trigger tr before insert on boat for each row begin select new.* from crew; select «dock» from crew; end;', { name: 'the row of a trigger' }),
  unknown('sqlserver', 'create trigger tr on database for create_table as select 1;\ngo\ncreate trigger tr2 on boat for insert as select i.id, d.«speed» from inserted i join deleted d on d.id = i.id;')
]);
sqlInspectionCases('parts of columns', [
  bare('postgresql', 'create type place as (street text, town text);\ncreate table yard (id int, home place, tags text[]);\nupdate yard set home.street = \'a\', home.«land» = \'b\', tags[1] = \'c\', «gate».street = \'d\';\ninsert into yard (id, home.street) values (1, \'a\');')
]);
sqlInspectionCases('SET of PostgreSQL takes no table', [unknown('postgresql', 'update boat set «boat».title = \'a\';\nupdate boat b set «b».title = \'a\', length = b.length;')]);
sqlInspectionCases('changes of a table', [
  unknown('postgresql', 'alter table boat add mast int, add check (mast > 0 and «sail» > 0), alter length type bigint;\nselect mast from boat;'), unknown('sqlserver', 'alter table boat add constraint c1 check (length > 0), default 1 for length, mast int;\nselect mast, «sail» from boat;'),
  unknown('postgresql', 'alter table if exists ship add mast int;\nalter table «ship» add mast int;')
]);

sqlInspectionCases('NOT NULL without a name', [cases('SqlIdentifier', ['mysql', 'mariadb', 'postgresql', 'sqlserver', 'h2'], 'alter table boat add not null;', { shown: [] }), cases('SqlIdentifier', ['sqlite', 'oracle'], 'alter table boat add «not» null;')]);

sqlInspectionCases('HAVING', [
  cases('SqlAggregates', 'all', `${BOATS}select boat_id from crew group by boat_id «having» boat_id > 1;`), cases('SqlAggregates', ['postgresql', 'oracle', 'sqlserver'], `${BOATS}select boat_id from crew group by rollup (boat_id) having boat_id > 1;`, { name: 'above totals' }),
  cases('SqlAggregates', MYSQL, `${BOATS}select boat_id from crew group by boat_id with rollup having boat_id > 1;`, { name: 'above totals' })
]);
sqlInspectionCases('DELETE without a condition for the table it empties', [
  cases('SqlJoinWithoutOn', MYSQL, `${BOATS}delete crew from crew «join» boat where boat.id = 1;\ndelete crew from crew join boat where crew.boat_id = boat.id;`), cases('SqlJoinWithoutOn', MYSQL, `${BOATS}delete c from crew c join boat b where c.id = b.id and b.id = 1;`, { name: 'by its alias' })
]);
sqlInspectionCases('functions that return a record', [cases('PgSelectFromProcedure', 'postgresql', 'create function trips() returns record language sql as $$ select 1, 2 $$;\nselect * from trips() t («day», «miles»);\nselect * from trips() t (day int, miles);', {
  fixes: { 'Add type element': 'create function trips() returns record language sql as $$ select 1, 2 $$;\nselect * from trips() t (day int, miles);\nselect * from trips() t (day int, miles);' }
})]);
const SAIL = body => `${BOATS}create procedure sail(id number, ship number) is begin\n${body}\nend;`;
sqlInspectionCases('a parameter with the name of a column', [
  cases('SqlMisleadingReference', 'oracle', SAIL('for x in (select «id» from (select «id» from boat)) loop null; end loop;')), cases('SqlMisleadingReference', 'oracle', SAIL('for x in (select ship from (select length as ship from boat)) loop null; end loop;'), { name: 'a name that only a query gives' }),
  cases('SqlMisleadingReference', 'oracle', SAIL('for x in (with q (ship) as (select length from boat) select ship from q) loop null; end loop;'), { name: 'a name that only a WITH gives' })
]);

const NAMES = ['SqlMisleadingReference', 'SqlShadowingAlias', 'SqlShouldBeInGroupBy', 'SqlAggregates', 'SqlCheckUsingColumns', 'SqlIdentifier', 'SqlJoinWithoutOn', 'SqlDropIndexedColumn', 'PgSelectFromProcedure', 'SqlResolve', 'SqlAmbiguousColumn'].map(id => `${id}Inspection`), ALL_ON = Object.fromEntries(NAMES.map(id => [id, { on: true }]));
const said = (dialect, text, catalog) => inspectSql(text, { dialect, catalog, tools: ALL_ON, log: assert.fail }).map(({ start, end }) => text.slice(start, end));
const table = (schema, name, ...columns) => ({ schema, name, kind: 'table', columns: columns.map(column => ({ name: column, type: 'integer' })) });
// The original marks these. The statements are right, or somebody is still typing them.
test('what is not told of', () => {
  assert.deepEqual(said('postgresql', `${BOATS}with recursive r as (select id from crew) search depth first by id set line cycle id set isLoop using path select id, line, isLoop, path from r;`), []);
  assert.deepEqual(said('postgresql', `${BOATS}create function f() returns trigger language plpgsql as $$ begin insert into boat select new.*; return new; end $$;`), []);
  for (const dialect of MYSQL) assert.deepEqual(said(dialect, `${BOATS}select k, id from (select 'k', "id" from boat) x;`), []);
  for (const dialect of DIALECTS) {
    assert.deepEqual(said(dialect, 'create table boat (id int);\ndrop table boat;\ncreate table boat (id int, title varchar(9));\nselect id, title, length from boat;'), ['length']);
    for (const half of ['select id, t. from boat t where t.id = 1;', 'select t. from boat t;', 'select id from boat t where t. and id = 1;', 'select id, t.\nfrom boat t;', 'update boat set title = boat. where id = 1;', 'select id from boat t order by t. ;', 'select id, from boat;', 'select id from boat where id = ;', 'select id from boat join ;', "select 'x from boat;"])
      assert.deepEqual(said(dialect, `${BOATS}${half}\nselect id from boat;`), [], `${dialect}: ${half}`);
  }
});
test('what a half typed declaration makes is known', () => {
  const inProcedure = body => `${BOATS}create procedure sail() begin ${body} end;`;
  assert.deepEqual(said('mysql', inProcedure('declare knots int; set knots = 1; set miles = 2; select miles, knots from boat;')), ['miles']);
  assert.deepEqual(said('mysql', inProcedure('declare knots, miles set knots = 1; select miles, knots from boat;')), []);
});
test('a data source of which only a part was read', () => {
  const tables = [table('public', 'boat', 'id'), table('yard', 'crew', 'id')];
  assert.deepEqual(said('postgresql', 'select mast from boat; select 1 from ship; select 1 from yard.ship; select 1 from port.ship;', { tables }), ['mast', 'ship', 'ship']);
  assert.deepEqual(said('postgresql', 'select mast from boat; select 1 from ship; insert into ship values (1);', { tables, complete: false }), ['mast']); assert.deepEqual(said('postgresql', 'set search_path = port, public; select id from boat; select 1 from ship;', { tables }), []);
});
test('USE goes to a database that was not read', () => {
  const text = 'use port;\nselect mast from boat;\nselect 1 from ship;\nuse yard;\nselect mast from boat;'; assert.deepEqual(said('sqlserver', text, { database: 'Yard', tables: [table('dbo', 'boat', 'id')] }), ['mast']); assert.deepEqual(said('mysql', text, { database: 'yard', tables: [table('yard', 'boat', 'id')] }), ['mast']);
});
test('a catalog with gaps breaks nothing', () => { assert.deepEqual(said('mysql', 'select id from boat; select b.id from b;', { database: null, tables: [{ name: 'boat', columns: null }, { schema: '', name: 'b', columns: [{ name: 'id' }, {}, null] }, null, {}], views: null, routines: [null] }), []); });
test('a fix writes the line ends of the text', () => {
  const text = 'create table boat (id int, title varchar(20));\r\nselect title, count(*)\r\nfrom boat\r\norder by 2;', [{ fixes }] = inspectSql(text, { dialect: 'postgresql', tools: { SqlShouldBeInGroupByInspection: { on: true } } });
  assert.equal(applied(text, fixes[0].edits), 'create table boat (id int, title varchar(20));\r\nselect title, count(*)\r\nfrom boat\r\ngroup by title\r\norder by 2;');
});
test('long texts are looked through in time', () => {
  const many = (count, make, between = '\n') => Array.from({ length: count }, (_, at) => make(at)).join(between), texts = {
    console: many(2000, at => `select t${at % 50}.id, title from t${at % 50} join u on u.id = t${at % 50}.id where nothing = ${at};`), values: `${BOATS}insert into boat (id, title) values\n${many(5000, at => `(${at}, 'x${at}')`, ',\n')};`,
    changes: `create table t (id int);${many(1200, at => `alter table t add c${at} int;`)}select c1199 from t;`, half: many(2000, at => `select id a b from where t${at} = ;`)
  };
  for (const dialect of DIALECTS) for (const [name, text] of Object.entries(texts)) { const from = performance.now(); said(dialect, text); const took = performance.now() - from; assert.ok(took < 3000, `${name} of ${dialect}: ${took} ms`); }
  const variables = 1500, body = many(variables, at => `v${at} := v${at * 7 % variables} + a; select id into v${at} from boat where id = a;`), inFunction = `${BOATS}create function f(a int) returns int language plpgsql as $$ declare ${many(variables, at => `v${at} int;`, ' ')} begin ${body} end $$;`;
  const from = performance.now(); assert.deepEqual(said('postgresql', inFunction), []); assert.ok(performance.now() - from < 3000);
});
test('texts that are cut anywhere throw nothing', () => {
  const text = `${BOATS}with q as (select b.id, b.title x from boat b join crew c on c.boat_id = b.id) select q.id, count(*) from q group by q.id having q.id > 1; create trigger tr before insert on boat for each row begin set new.id = old.id; end; declare @v int; alter table boat add mast int, drop length; merge into boat b using crew c on (b.id = c.id) when matched then update set title = c.name;`;
  for (const dialect of DIALECTS) for (let end = 0; end < text.length; end += 3) { said(dialect, text.slice(0, end)); new SqlModel(text.slice(end), { dialect }).levels({ parent: undefined }); }
});
