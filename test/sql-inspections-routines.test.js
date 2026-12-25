'use strict';

const assert = require('node:assert/strict');
const os = require('node:os');
const test = require('node:test');
const { INSPECTIONS, SqlModel, inspectSql } = require('../src/inspections/sql');
const { DIALECTS, marked, sqlInspectionCases, unmarked } = require('./helpers/sql-inspection-cases');

// The rest of what src/inspections/sql/routines*.js finds: fixes, options, and what the data source has to do with it. The places without options were seen in the original DataGrip.

const GOTO = 'SqlGotoInspection', SPACE = 'MysqlSpaceAfterFunctionNameInspection', PATH = 'MysqlLoadDataPathInspection', NESTED = 'MysqlParsingInspection', EFFECTS = 'SqlSideEffectsInspection';
const LOOPS = (back, out, over) => `create procedure hop @n int as begin\n  again: print 'a'; while @n = 1 begin if @n = 2 ${out}; end\n  if @n = 3 ${over}; if @n = 4 ${back}; over_there: print 'b'; outside: print 'c';\nend`;

sqlInspectionCases('the fixes of MySQL', [
  { id: SPACE, dialect: 'mysql', code: 'select max« »(price), min(price) from shelf;', fixes: { 'Remove whitespace': 'select max(price), min(price) from shelf;' } },
  { id: SPACE, dialect: 'mysql', code: 'select count«\n  »(*) from shelf;', fixes: { 'Remove whitespace': 'select count(*) from shelf;' } },
  { id: SPACE, dialect: ['mariadb', 'postgresql'], name: 'others take the blank', code: 'select max (price) from shelf;' },
  { id: PATH, dialect: ['mysql', 'mariadb'], shown: 'weak', code: "load data infile «'~/shelf.csv'» into table shelf;", fixes: { 'Expand tilde': `load data infile '${os.homedir().replaceAll('\\', '\\\\')}/shelf.csv' into table shelf;` } },
  { id: NESTED, dialect: ['mysql', 'mariadb'], shown: 'weak', message: 'UNION', code: 'select 1 union (select 2 «union» select 3);', fixes: {} }
]);
// The original answers with the usual option alone; the others follow from their names.
sqlInspectionCases('the options of GOTO', [
  { id: GOTO, dialect: 'sqlserver', code: LOOPS('«goto again»', '«goto outside»', 'goto over_there') },
  { id: GOTO, dialect: 'sqlserver', options: { mode: 'BACKWARD' }, name: 'back', code: LOOPS('«goto again»', 'goto outside', 'goto over_there') },
  { id: GOTO, dialect: 'sqlserver', options: { mode: 'LOOP' }, name: 'out of a loop', code: LOOPS('goto again', '«goto outside»', 'goto over_there') },
  { id: GOTO, dialect: 'sqlserver', options: { mode: 'ALL' }, name: 'all', code: LOOPS('«goto again»', '«goto outside»', '«goto over_there»') }
]);

test('nested unions are nothing to tell where the server can read them', () => {
  const told = (serverVersion, dialect) => inspectSql('select 1 union (select 2 union select 3);', { dialect, catalog: { dialect, serverVersion, tables: [] }, tools: { [NESTED]: { on: true } } }).length;
  assert.deepEqual(['5.7.44-log', '8.0.36', '9.1.0', undefined, 'unknown'].map(version => told(version, 'mysql')), [1, 0, 0, 1, 1]); assert.deepEqual(['10.3.39-MariaDB', '10.4.0-MariaDB', '5.5.5-10.11.6-MariaDB-1', '11.4.2-MariaDB'].map(version => told(version, 'mariadb')), [1, 0, 0, 0]);
});

test('statements that change something in a data source that is read-only', () => {
  const check = (dialect, code) => {
    const { text } = unmarked(code), find = readOnly => inspectSql(text, { dialect, readOnly, tools: { [EFFECTS]: { on: true } }, log: assert.fail }), found = find(true); assert.equal(marked(text, found.map(({ start, end }) => [start, end])), code, dialect);
    assert.deepEqual(find(false), []); for (const { message, shown, fixes } of found) { assert.match(message, /^This [A-Z ]+ changes data or structure, .*\.$/u); assert.equal(shown, undefined); assert.deepEqual(fixes, []); }
  };
  for (const dialect of DIALECTS) check(dialect, "«create table shelf (id int, title varchar(9))»; «insert into shelf values (1, 'a')»; «update shelf set id = 2»; select id from shelf; «delete from shelf where id = 2»; «drop table shelf»;");
  check('mysql', 'with a as (select 1) select * from a; «truncate shelf»; «rename table shelf to board»; explain delete from shelf; create temporary table few (id int); «replace into shelf values (1)»; begin; commit; select 1 into @one;');
  check('postgresql', 'with gone as («delete from shelf returning id») select id from gone; explain delete from shelf; explain (analyze) «delete from shelf»; explain analyze select 1; «select id into copy_of from shelf»; select id into temp few from shelf;');
  // Of a routine that is made here nothing runs, but the block does.
  check('postgresql', 'do $$ begin «delete from shelf»; perform 1; end $$; «create function clear() returns void as $$ begin delete from shelf; end $$ language plpgsql»;');
  check('sqlserver', 'declare @few table (id int); insert into @few values (1); insert into #few values (1); update #few set id = 2; if 1 = 1 «delete from shelf»; «select id into board from shelf»; select id into #few from shelf;');
  check('oracle', '«create or replace package body kit is procedure clear is begin delete from shelf; end; end;»\n/\nbegin «insert into shelf select * from board»; end;\n/');
});

test('what the inspections of routines ask of the reader', () => {
  const kinds = (dialect, text) => { const model = new SqlModel(text, { dialect }); return model.statements.map(({ tree }) => tree?.kind); };
  assert.deepEqual(kinds('sqlserver', "create function one() returns int as begin return 1; end\nselect 1;"), ['create-routine', 'query']);
  assert.deepEqual(kinds('mysql', 'create table few (select 1 as a); create table more (id int) (select 1 as b); explain (select 1);'), ['create-table', 'create-table', 'explain']);
  const inside = new SqlModel("create procedure fill() begin load data infile 'a' into table shelf; end;", { dialect: 'mysql' }); assert.equal(inside.all('load-data').length, 1); assert.equal(inside.all('unknown').length, 0);
  const [trigger] = new SqlModel('create or replace trigger named before update on shelf referencing new as fresh old stale for each row begin null; end;\n/', { dialect: 'oracle' }).all('create-trigger');
  assert.deepEqual(['NEW', 'OLD'].map(row => [trigger.renamed[row].word.value, trigger.renamed[row].name.value]), [['new', 'fresh'], ['old', 'stale']]);
});

test('words that PL/SQL takes for no name are left alone', () => {
  const told = name => inspectSql(`create or replace procedure p is ${name} number; begin null; end;\n/`, { dialect: 'oracle', tools: { SqlUnusedVariableInspection: { on: true } } }).length;
  assert.deepEqual(['order', 'size', 'mode', 'type'].map(told), [0, 0, 0, 0]); assert.deepEqual(['"order"', 'level', 'amount'].map(told), [1, 1, 1]);
});

test('big and odd texts take no long time and break nothing', () => {
  const ids = Object.keys(require('../src/inspections/sql/routines')); for (const id of ids) assert.equal(INSPECTIONS[id].check instanceof Function, true); const many = (count, make) => Array.from({ length: count }, (_, at) => make(at)).join('');
  const look = (dialect, text) => { const from = performance.now(), found = inspectSql(text, { dialect, readOnly: true, tools: Object.fromEntries(ids.map(id => [id, { on: true }])), log: assert.fail }); assert.ok(performance.now() - from < 5000, `${dialect} ${Math.round(performance.now() - from)} ms`); return found.length; };
  look('oracle', `create or replace procedure p is ${many(1000, at => `v${at} int; `)} begin ${many(1000, at => `v${at} := v${at * 7 % 1000} + 1; `)} end;\n/\n`);
  assert.ok(look('sqlserver', many(400, at => `declare @a${at} int; select @a${at % 20} = 1;\ngo\n`)) > 300);
  assert.ok(look('sqlserver', `create procedure p @x int as begin ${many(500, at => `a${at}: print '1'; if @x = 1 goto a${499 - at}; `)} end`) >= 250);
  look('oracle', `create or replace function f return number is cursor c is select 1 from dual; begin ${'if a = 1 then loop '.repeat(100)} fetch c into x; exit when b = 1; ${'end loop; end if; '.repeat(100)} end;\n/\n`);
  // Texts that stop in the middle.
  for (const [dialect, text] of [['oracle', 'create or replace procedure p is cursor c is select 1 from dual; begin open c; if a = 1 then goto x; <<x>> close c; end if; end;'], ['postgresql', 'create trigger t before insert on b for each row when (old.a = 1) execute function f(); create function f() returns trigger as $$ declare a int; begin commit; return old; end $$ language plpgsql;'],
    ['sqlserver', 'create trigger t on b after insert as begin declare c cursor for select * from deleted; open c; begin try rollback; end try begin catch goto x; end catch x: close c; end'], ['mysql', "create procedure p() begin declare a int; declare c cursor for (select 1 union (select 2 union select 3)); l: loop leave l; end loop; load data infile '~/a' into table b; select max (a); end;"]]) for (let end = 0; end <= text.length; end += 3) look(dialect, text.slice(0, end));
});
