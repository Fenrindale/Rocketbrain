'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { inspectSql } = require('../src/inspections/sql');
const { isAggregateName } = require('../src/inspections/sql/model/aggregates');
const { hasFunction } = require('../src/inspections/sql/names-functions');
const { isBuiltIn } = require('../src/inspections/sql/types-arguments');
const { DIALECTS, sqlInspectionCases } = require('./helpers/sql-inspection-cases');

// Functions and procedures that nothing makes. The expectations of the cases without a catalog were seen in the original DataGrip, but for those that say otherwise.

const UNKNOWN = 'SqlResolveInspection', MYSQL = ['mysql', 'mariadb'], SOURCES = { 'Choose schema': 'chooseSchema', 'Refresh schema': 'refreshSchema', 'Go to SQL Resolution Scopes': 'openSettings', 'Attach data source': 'attachDataSource' };
const GARDEN = 'create table plant (id int, sort varchar(20));\n', unknown = (dialect, code, props) => ({ id: UNKNOWN, dialect, code: GARDEN + code, shown: 'unknown', ...props }), alone = (dialect, code, props) => ({ id: UNKNOWN, dialect, code, shown: 'unknown', ...props });

sqlInspectionCases('functions that nothing makes', [
  unknown('all', 'select id, «watered»(id) from plant where «needs»(id, 2) = 1 order by «ripe»();', { message: 'no function with the name watered', fixes: SOURCES }),
  unknown('all', 'select upper(sort), Upper(sort), UPPER(sort), count(*), max(«watered»(id)), coalesce(id, 1), replace(sort, \'a\', \'b\') from plant;', { name: 'those of the server are known in any letters' }),
  unknown('all', 'select upper(), upper(1, 2, 3) from plant;', { name: 'the number of arguments does not matter' }),
  unknown('all', 'insert into plant (id) values («watered»(1));\nupdate plant set id = «watered»(id) where «ripe»(id) = 1;\ndelete from plant where id = «watered»(1);', { name: 'statements that write' }),
  unknown(['postgresql', 'sqlserver', 'h2', ...MYSQL], 'create view tall as select «watered»(id) as w from plant;\nselect * from «rows_of»(1) q;', { name: 'views and tables of a function' }),
  unknown(['postgresql', 'sqlserver', 'h2', 'mysql', 'mariadb', 'oracle'], 'select «beds».watered(id) from plant;', { message: 'Nothing here has the name beds', fixes: SOURCES }),
  alone(['postgresql', 'sqlserver', ...MYSQL], 'drop function «watered»;\ndrop function if exists ripe;')
]);

sqlInspectionCases('what a text makes itself', [
  alone(MYSQL, 'create function watered(a int) returns int deterministic return a;\ncreate procedure dig(a int) begin select 1; end;\nselect watered(1), Watered(1), `WATERED`(1), «ripe»(1);\ncall dig(1);\ncall «dug»(1);', { message: 'no function with the name ripe' }),
  alone('postgresql', 'create function watered(a int) returns int language sql as $$ select «ripe»(a) + watered(a) $$;\nselect watered(1), WATERED(1), «"Watered"»(1);\ncreate function garden.dig(a int) returns int language sql as $$ select a $$;\nselect garden.dig(1), «dig»(1), garden.«dug»(1), pg_catalog.upper(\'a\'), pg_catalog.«watered»(1);\nset search_path = garden, public;\nselect dig(1);'),
  alone('sqlserver', 'create function dbo.watered(@a int) returns int as begin return @a + dbo.«ripe»(@a) end;\ngo\nselect dbo.watered(1), dbo.«dug»(1);\nexec «dig» 1;\nexec sp_help;\nexec dbo.watered 1;', { message: 'no function with the name ripe' }),
  alone('oracle', 'create or replace package garden is function watered(a number) return number; procedure dig; end;\n/\nbegin garden.dig(); garden.«dug»(); «watered»(1); end;\n/\ndeclare\n  type t_ids is table of number; l_ids t_ids := t_ids(1, 2); l_one number;\n  function ripe(a number) return number is begin return a; end;\n  cursor c_rows(a number) is select 1 as x from dual;\nbegin\n  l_one := ripe(l_ids(1)) + «late»(1);\n  for r in c_rows(1) loop null; end loop;\nend;\n/', { message: 'no procedure with the name dug' }),
  alone('h2', 'create alias watered for \'java.lang.Math.abs\';\nselect watered(1), «ripe»(1);\ncall «dig»(1);', { message: 'no function with the name ripe' }),
  alone('postgresql', 'create function dig() returns void language plpgsql as $$ declare c cursor (a int) for select 1; begin open c(1); perform «dug»(1); end $$;\ncreate table plant (id int);\ncreate trigger t1 before insert on plant for each row execute function «watch»();', { name: 'cursors with arguments, PERFORM and the function of a trigger' }),
  alone('mysql', 'use garden;\ncreate function watered(a int) returns int deterministic return a;\nselect watered(1), garden.watered(1), garden.«ripe»(1);\nuse field;\nselect «watered»(1), garden.watered(1);', { name: 'USE leads to another schema' })
]);

sqlInspectionCases('routines of a package that are named without parentheses', [
  alone('oracle', 'create package garden is count_all number; function ripe return number; procedure dig; end;\n/\nbegin garden.dig; garden.count_all := garden.ripe; if garden.ripe > 1 then garden.dig; end if; end;\n/\nselect garden.ripe, garden.«sort» from dual;', { message: 'sort' }),
  alone('oracle', 'create package farm.garden is type t_row is record (id number); type t_ids is table of number; function ripe return number; procedure dig; end;\n/\ndeclare l_ids farm.garden.t_ids := farm.garden.t_ids(1, 2); l_one number; begin farm.garden.dig; l_one := farm.garden.ripe; end;\n/', { name: 'with the schema before it, and the constructor of its type' }),
  alone('oracle', 'create procedure farm.dig is begin null; end;\n/\nbegin farm.dig; farm.dig(); end;\n/', { name: 'a procedure of a schema' })
]);

sqlInspectionCases('text that is still being written', [
  alone(['sqlite', ...MYSQL, 'postgresql', 'oracle', 'h2'], 'call ;', { name: 'CALL without a name' }),
  alone('oracle', 'create package garden is procedure dig\n/\nbegin garden.dig; garden.dig(); end;\n/', { name: 'a package without its end' }),
  alone(MYSQL, 'create procedure dig(\n;\ncall dig;\ncall dig();\ncreate function ripe(a int) returns\n;\nselect ripe(1);', { name: 'a procedure and a function without a body' }),
  alone('postgresql', 'set se\ncreate function ripe(a int) returns int language sql as $$ select a $$;\nselect ripe(1);', { name: 'a statement before the one that makes it' })
]);

sqlInspectionCases('where a routine is looked for', [
  alone('postgresql', 'create schema farm;\ncreate function farm.ripe(a int) returns int language sql as $$ select a $$;\ncreate function farm.f1(a int) returns int set search_path = farm as $$ select ripe(a) $$ language sql;\ncreate function farm.f2(a int) returns int language plpgsql set search_path to farm, public as $$ begin return ripe(a); end $$;\ncreate function farm.f3(a int) returns int language plpgsql set search_path to field as $$ begin return «ripe»(a); end $$;\ncreate function farm.f4(a int) returns int language plpgsql as $$ begin return «ripe»(a); end $$;\nselect «ripe»(1);', { name: 'a function with a search path of its own' }),
  alone('postgresql', 'create schema farm;\nset search_path to farm;\ncreate function farm.ripe(a int) returns int language sql as $$ select a $$;\ncreate function farm.f1(a int) returns int language plpgsql set search_path from current as $$ begin return ripe(a); end $$;', { name: 'the search path that counts at the time' }),
  alone(MYSQL, 'create function ripe(a int) returns int deterministic return a;\nuse farm;\nselect ripe(1);\ncreate function dig(a int) returns int deterministic return ripe(a);\nuse field;\nselect ripe(1), farm.dig(1), «dig»(1);', { name: 'one that was made before any USE is found from everywhere' }),
  alone('postgresql', 'create function ripe(a int) returns int language sql as $$ select a $$;\ncreate schema farm;\nset search_path to farm;\nselect ripe(1);', { name: 'and so before any SET search_path' }),
  alone('sqlserver', 'create table farm.plant (id int);\ncreate synonym farm.tall for farm.plant;\nselect 1 from farm.tall;\nselect 1 from «tall»;', { name: 'a synonym belongs to its schema' }),
  alone('oracle', 'create package farm.garden is procedure dig; end;\n/\ncreate synonym beds for farm.garden;\nbegin beds.dig; beds.dig(); end;\n/', { name: 'the synonym of a package' }),
  alone('postgresql', 'drop function dig(int), ripe(text);\ndrop function «dig»(int);', { name: 'several in one DROP' }),
  alone('sqlserver', 'exec sp_HelpText \'a\';\nexec sp_ExecuteSql N\'select 1\';\nexec Sp_Rename \'a\', \'b\';\nexec xp_CmdShell \'dir\';\nexec «sp_Watered»;', { message: 'no procedure with the name sp_Watered', name: 'the procedures of the server in any letters' }),
  alone('sqlite', 'create table plant (id int);\ncreate view tall as select id from plant;\nselect id from plant where id in plant or id in tall or id not in «gone»;\nwith own as (select 1) select id from plant where id in own;', { message: 'gone', name: 'IN with the name of a table' })
]);

sqlInspectionCases('what looks like the call of an unknown function', [
  unknown('postgresql', 'select id::text, sort from plant group by rollup (id, sort);\nselect * from plant where row (id, sort) = row (1, \'a\') and id = any (array[1]) and exists (select 1);\nselect * from generate_series(1, 3) g, unnest(array[1]) u;'),
  unknown('oracle', 'select id from plant group by cube (id);\nselect xmlelement("a", xmlattributes(id as "b")) from plant;\nselect plant(1) from plant;'),
  unknown('sqlserver', 'select id from plant (nolock) group by rollup (id);\nselect {fn concat(\'a\', \'b\')};\ndeclare @x xml;\nselect @x.value(\'a\', \'int\'), t.c.value(\'a\', \'int\') from @x.nodes(\'a\') t(c);'),
  alone(['mysql', 'mariadb', 'postgresql', 'oracle', 'sqlserver'], '{call dig(1)};\n{call garden.dig(1)};\n{call dig};', { name: 'calls that the driver translates' }),
  alone('sqlite', 'create virtual table notes using fts5(body);\nselect * from pragma_table_info(\'notes\');\nselect value from json_each(\'[1]\');')
]);

const found = (dialect, text, catalog) => inspectSql(text, { dialect, catalog, tools: { [UNKNOWN]: { on: true } }, log: assert.fail }).map(({ start, end }) => text.slice(start, end));
// The original marks these. They are right, or could be: newer servers have them, or somebody may have made them.
test('what the original marks and is not told of here', () => {
  assert.deepEqual(found('sqlserver', 'select greatest(1, 2), json_arrayagg(1), regexp_like(\'a\', \'b\') from (select 1 as a) q; select * from generate_series(1, 5); select sys.fn_hadr_is_primary_replica(\'a\'); exec sp_nobody_knows; exec far..dig;'), []);
  assert.deepEqual(found('sqlite', 'select concat(1, 2), string_agg(1, 2), jsonb(\'1\'), octet_length(\'a\');'), []); assert.deepEqual(found('h2', 'select listagg(\'a\', \',\'), rank() over (order by 1); select * from unnest(array[1]);'), []);
  assert.deepEqual(found('oracle', 'begin dbms_output.put_line(\'a\'); utl_file.fclose(1); apex_util.anything(1); end;\n/\nselect dbms_random.value(1, 5), any_value(1), json_transform(\'{}\', remove \'$.a\') from dual;'), []);
  assert.deepEqual(found('postgresql', 'create function watered(a int) returns int language sql as $$ select a $$; select public.watered(1);'), []); assert.deepEqual(found('sqlserver', 'create function watered(@a int) returns int as begin return @a end;\ngo\nselect dbo.watered(1);'), []);
  assert.deepEqual(found('postgresql', 'create type mood as enum (\'a\'); create type span as range (subtype = int); select mood(\'a\'), span(1, 2);'), []);
});
test('an extension brings functions that nobody here knows', () => {
  assert.deepEqual(found('postgresql', 'select crypt(\'a\', \'b\');'), ['crypt']); assert.deepEqual(found('postgresql', 'create extension if not exists pgcrypto; select crypt(\'a\', \'b\');'), []);
  assert.deepEqual(found('sqlite', 'select spell(1);'), ['spell']); assert.deepEqual(found('sqlite', 'select load_extension(\'x\'); select spell(1);'), []);
});
test('a statement that is not understood may make what is called', () => {
  assert.deepEqual(found('mysql', 'create function watered(a int) returns int garble garble; select watered(1), ripe(1);'), ['ripe']); assert.deepEqual(found('sqlserver', 'alter function farm.ripe(@a int) returns int as\ngo\nselect farm.ripe(1);'), []);
  // These only name one that must be there.
  assert.deepEqual(found('postgresql', 'create event trigger t1 on ddl_command_end execute function dig(); select dig();'), ['dig']); assert.deepEqual(found('postgresql', 'create cast (text as int) with function ripe(text); select ripe(\'a\');'), ['ripe']);
});
test('IN with the name of a table in SQLite', () => {
  // As in FROM: main is known where the text makes the table.
  assert.deepEqual(found('sqlite', 'create table plant (id int); select id from plant where id in main.plant or id in main.gone;'), ['main']);
  assert.deepEqual(found('sqlite', 'select id from plant where id in main.plant or id in main.gone or id in gone;', catalog([], { schema: 'main', database: 'main' })), ['gone', 'gone']);
});
test('the packages of an Oracle console', () => {
  // Without its head nobody knows what else the package has, and one of the database is not in the catalog.
  const body = 'create package body garden is procedure dig is begin null; end; end;\n/\n'; assert.deepEqual(found('oracle', `${body}begin garden.dig; garden.ripe; end;`, catalog([], { schema: 'FARM' })), []);
  assert.deepEqual(found('oracle', 'create package garden is procedure dig; end;\n/\nbegin garden.dig; garden.ripe; end;', catalog([], { schema: 'FARM' })), ['ripe']);
});

const catalog = (routines, props) => ({ database: 'garden', tables: [{ name: 'plant', kind: 'table', columns: [{ name: 'id', type: 'int' }] }], views: [], routines, complete: true, coverage: { tables: 'loaded', columns: 'loaded', routines: 'loaded' }, ...props });
const OWN = [{ name: 'watered', type: 'FUNCTION' }, { name: 'dig', type: 'PROCEDURE' }];
test('the routines of a MySQL schema are known when all of them were read', () => {
  const text = 'select watered(id), Watered(1), garden.watered(1), upper(\'a\'), ripe(1), garden.ripe(2) from plant; call dig; call dig(1); call dug; call dug(1); drop function ripe;', most = ['ripe', 'ripe', 'dug', 'dug', 'ripe'];
  for (const dialect of MYSQL) assert.deepEqual(found(dialect, text, catalog(OWN)), most);
  // A part of them, a kept copy of the schema, or one that nobody has read yet.
  for (const props of [{ complete: false }, { coverage: { tables: 'loaded', columns: 'loaded', routines: 'unavailable' } }, { coverage: {}, complete: false }]) assert.deepEqual(found('mysql', text, catalog(OWN, props)), []);
  // Those of another schema are not read, and a MySQL connection may lead to MariaDB.
  assert.deepEqual(found('mysql', 'select field.ripe(1), sys.format_bytes(1), json_detailed(\'{}\') from plant; use field; select ripe(1);', catalog(OWN)), []); assert.deepEqual(found('mysql', 'create function ripe(a int) returns int deterministic return a; select ripe(1);', catalog(OWN)), []);
});
test('other data sources tell only what nobody can have made', () => {
  const text = 'select watered(id) from plant;', nobody = catalog([], { coverage: { tables: 'loaded', columns: 'loaded' } });
  for (const dialect of ['postgresql', 'oracle', 'h2']) assert.deepEqual(found(dialect, text, nobody), []); for (const props of [{}, { complete: false }]) for (const dialect of ['sqlite', 'sqlserver']) assert.deepEqual(found(dialect, text, { ...nobody, ...props }), ['watered']);
  assert.deepEqual(found('sqlserver', 'select dbo.watered(1), watered.dig(1) from watered(1) w; exec watered; drop function watered;', nobody), []);
});

test('the names that a server has', () => {
  const has = (dialect, name, quoted) => hasFunction(dialect, { value: name, quoted }); for (const dialect of DIALECTS) for (const name of ['abs', 'count', 'Lower', 'REPLACE']) assert.ok(has(dialect, name), `${dialect} ${name}`); assert.ok(!has('mysql', 'watered') && !has('generic', 'abs'));
  assert.ok(has('postgresql', 'lower', '"') && !has('postgresql', 'LOWER', '"')); for (const dialect of ['oracle', 'h2']) assert.ok(has(dialect, 'LOWER', '"') && !has(dialect, 'lower', '"')); assert.ok(has('mysql', 'Lower', '`') && has('sqlserver', 'Lower', '['));
  const { about, names } = require('../src/inspections/sql/functions.json'); assert.match(about, /PostgreSQL \(P\)/u); const seen = new Map(); for (const [letters, lines] of Object.entries(names)) { assert.match(letters, /^L?M?A?P?O?S?H?$/u); const own = lines.join(' ').split(' '); assert.deepEqual(own, [...own].sort(), letters); for (const name of own) { assert.ok(!seen.has(name), `${name} stands in ${seen.get(name)} and ${letters}`); seen.set(name, letters); } }
  // The lists of the aggregates and of the arguments are parts of it.
  for (const dialect of DIALECTS) for (const name of seen.keys()) if (isAggregateName(name, dialect) || isBuiltIn(dialect, name.toUpperCase())) assert.ok(has(dialect, name), `${dialect} ${name}`);
});
