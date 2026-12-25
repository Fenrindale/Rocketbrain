'use strict';

// Scripts that an inspection could not read right before: commands of a shell between the statements, statements that nobody finished, names in places of their own, search paths that are set
// from elsewhere and the conditional parts of Oracle. Every place was seen in the original DataGrip (_local/qa-0496/sqlinsp/tools/cases.cjs); where ours says less on purpose, the last test tells why.

const assert = require('node:assert/strict');
const test = require('node:test');
const { parseScript, walk } = require('../src/db/syntax');
const { SqlModel, inspectSql } = require('../src/inspections/sql');
const { marked, sqlInspectionCases, unmarked } = require('./helpers/sql-inspection-cases');

const RESOLVE = 'SqlResolveInspection', TOO_LONG = 'SqlStringLengthExceededInspection', MYSQL = ['mysql', 'mariadb'];
/** shown: of every place, where not all are unknown names. */
const names = list => list.map(([dialect, code, shown = 'unknown']) => ({ id: RESOLVE, dialect, code, shown }));

sqlInspectionCases('the commands of the shell of SQLite end with their line', names([
  ['sqlite', '.mode column\ncreate table shelf (id int);\nselect id, «wide» from shelf;\n'],
  ['sqlite', 'create table shelf (id int);\n.headers on\nselect id, «wide» from shelf;\n.width 5 "10;\nselect «deep» from shelf;\n'],
  ['sqlite', "create table shelf (id int);\n.separator \";\"\n.print it's ready\nselect «wide» from shelf;\n"],
  ['sqlite', 'create table shelf (id int);\nselect id, .5, «wide» from shelf where id >\n.5;\n']
]));

sqlInspectionCases('a statement that nobody finished does not take the next one', [
  ...names([
    [[...MYSQL, 'postgresql', 'h2', 'sqlite'], 'create table shelf (id int);\nselect id from shelf\nselect «wide» from shelf;\n'],
    [[...MYSQL, 'oracle', 'sqlite'], 'create table shelf (id int);\nselect id from shelf where\ndelete from shelf where «wide» = 1;\n'],
    [['oracle', 'sqlite'], 'create table shelf (id int);\nupdate shelf set id =\ninsert into shelf (id, «wide») values (1, 2);\n'],
    [['oracle', 'postgresql', 'h2', 'mysql'], 'create table shelf (id int);\ncall ;\nselect «wide» from shelf;\n']
  ]),
  { id: 'SqlWithoutWhereInspection', dialect: [...MYSQL, 'sqlite'], code: 'create table shelf (id int);\nselect id from shelf\n«delete» from shelf;\n' },
  { id: 'SqlWithoutWhereInspection', dialect: 'all', code: 'create table shelf (id int);\ninsert into shelf (id)\nselect id from shelf;\n' }
]);

sqlInspectionCases('IN takes a table without parentheses in SQLite', [
  ...names([
    ['sqlite', 'create table shelf (id int, room int);\ncreate table room (id int);\nselect id from shelf where room in room and id not in room;\nselect id from shelf where room in «hall»;\n'],
    ['sqlite', 'create table shelf (id int);\ncreate view low as select id from shelf where id < 9;\nupdate shelf set id = 1 where id in low;\nselect id in «high» from shelf;\n'],
    // Elsewhere the name after IN is not looked for.
    [['mysql', 'postgresql', 'h2'], 'create table shelf (id int);\nselect id from shelf where id in hall;\n']
  ]),
  { id: 'SqlUnusedCteInspection', dialect: 'sqlite', code: 'create table shelf (id int);\nwith low as (select 1 as id) select id from shelf where id in low;\n' },
  { id: 'SqlUnusedCteInspection', dialect: 'sqlite', code: 'create table shelf (id int);\nwith low as (select 1 as id), «high» as (select 9 as id) select id from shelf where id in low;\n', shown: 'unused' }
]);

sqlInspectionCases('a call in an index is no column with a length', names([
  ['postgresql', "create table shelf (id int);\ncreate function pick(n int) returns int language sql as 'select 1';\ncreate index by_pick on shelf (pick(1));\ncreate index by_wide on shelf (pick(«wide»));\n"],
  ['postgresql', 'create table shelf (id int, title text);\ncreate index by_title on shelf (lower(title), left(title, 3));\ncreate index by_id on shelf (id, «wide»);\ncreate index by_wide on shelf (lower(«wide»));\n'],
  [['oracle', 'sqlite'], 'create table shelf (id int, title varchar(9));\ncreate index by_title on shelf (upper(title));\ncreate index by_wide on shelf (upper(«wide»));\n'],
  [['mysql', 'mariadb'], 'create table shelf (id int, title text);\ncreate index by_title on shelf (title(10));\ncreate index by_wide on shelf («wide»(10));\n']
]));

const TWICE = 'create table plant (id number);\nwith function twice(n number) return number is begin return n * 2; end;\n', DELETE = 'Delete query definition';
sqlInspectionCases('a query behind a function of the same WITH', [
  { id: 'SqlUnusedCteInspection', dialect: 'oracle', code: `${TWICE}  «low» as (select 1 as id from dual),\n  high as (select 2 as id from dual)\nselect twice(id) from high;\n/\n`, shown: 'unused',
    fixes: { [DELETE]: `${TWICE}  high as (select 2 as id from dual)\nselect twice(id) from high;\n/\n` } },
  { id: 'SqlUnusedCteInspection', dialect: 'oracle', code: `${TWICE}  high as (select 2 as id from dual),\n  «low» as (select 1 as id from dual)\nselect twice(id) from high;\n/\n`, shown: 'unused' },
  { id: 'SqlUnusedCteInspection', dialect: 'oracle', code: `${TWICE}  «low» as (select 1 as id from dual)\nselect twice(id) from plant;\n/\n`, shown: 'unused' }
]);

sqlInspectionCases('a key over an expression has no names of columns', [
  { id: 'SqlMissingColumnAliasesInspection', dialect: 'mysql', code: 'create table t (a varchar(9), key k ((lower(a)))) as select «1»;\nselect «1» from t;\n' }
]);

const PACKAGE = 'create table shelf (id int);\ncreate or replace package stock is\n  most number := 9;\n  procedure count_all;\n  function total return number;\nend;\n/\n';
sqlInspectionCases('what a package of Oracle has is called without parentheses, too', names([
  ['oracle', `${PACKAGE}select stock.total, stock.most, stock.«missing» from shelf;\n`],
  ['oracle', `${PACKAGE}declare\n  v number := stock.total;\nbegin\n  stock.count_all;\n  v := stock.total + stock.most;\n  v := stock.«missing»;\n  stock.«empty»;\nend;\n/\n`],
  ['oracle', 'create table shelf (id int);\ncreate package shop.stock is\n  function total return number;\nend;\n/\nselect shop.stock.total, shop.stock.«missing» from shelf;\n']
]));

test('the model itself knows them as routines', () => {
  const text = `${PACKAGE}declare\n  v number := stock.total;\nbegin\n  stock.count_all;\n  v := stock.missing + stock.most;\nend;\n/\n`, model = new SqlModel(text, { dialect: 'oracle' });
  assert.deepEqual(model.all('name').map(node => [text.slice(node.start, node.end), model.resolve(node).is]), [['stock.total', 'routine'], ['stock.count_all', 'routine'], ['v', 'variable'], ['stock.missing', 'unknown'], ['stock.most', 'variable']]);
});

const SCHEMAS = 'create schema store;\ncreate table store.shelf (id int);\ncreate table room (floor int);\n';
sqlInspectionCases('the search path of a database counts, and that of a role does not', names([
  ['postgresql', `${SCHEMAS}alter system set search_path to store;\nselect id from shelf;\nselect floor from room;\n`],
  ['postgresql', `${SCHEMAS}alter role clerk set search_path to store;\nselect «id» from «shelf»;\nselect floor from room;\n`, ['weak', 'unknown']],
  ['postgresql', `${SCHEMAS}select set_config('search_path', 'store', false);\nselect «id» from «shelf»;\nselect floor from room;\n`, ['weak', 'unknown']]
]));

sqlInspectionCases('$IF of Oracle, and what stands behind the type of a result', [
  ...names([['oracle', 'create table shelf (id int);\ncreate or replace package body stock is\n  procedure fill is\n    n number;\n  begin\n    $if $$old $then\n      select «wide» into n from shelf;\n    $else\n      select «deep» into n from shelf;\n    $end\n    select id into n from shelf;\n  end;\nend;\n/\n']]),
  { id: TOO_LONG, dialect: 'oracle', code: "create or replace package body stock is\n  $if $$old $then\n  procedure fill is\n    v varchar2(2);\n  begin\n    v := «'abc'»;\n  end;\n  $end\n  procedure clear is\n    v varchar2(2);\n  begin\n    v := «'abcd'»;\n  end;\nend;\n/\n", shown: 'warning' },
  { id: TOO_LONG, dialect: 'oracle', code: "create or replace function title(a in varchar2 character set any_cs) return varchar2 character set a%charset is\n  v varchar2(2);\nbegin\n  v := «'abc'»;\n  return v;\nend;\n/\n", shown: 'warning' },
  { id: 'SqlUnusedVariableInspection', dialect: 'oracle', code: 'create or replace procedure fill is\n  $if $$old $then\n  n number := 1;\n  $else\n  n number := 2;\n  $end\n  «m» number;\nbegin\n  dbms_output.put_line(n);\nend;\n/\n', shown: 'unused' }
]);

sqlInspectionCases('ALTER … goes on where the next line begins with DROP', names([
  ['postgresql', 'create table shelf (id int, room int generated always as identity);\nalter table shelf alter column room\ndrop identity if exists;\nalter table shelf alter column id\ndrop default, alter column «wide»\ndrop not null;\nselect room, «deep» from shelf;\n'],
  ['oracle', 'create table shelf (id int);\ntruncate table shelf\ndrop storage;\nselect id, «deep» from shelf;\n'], [['mysql'], 'create table shelf (id int);\nshow\ncreate table shelf;\nanalyze table shelf\ndrop histogram on id;\nselect id, «deep» from shelf;\n']
]));

/** The statements of a text, each with whether it was understood. */
const parts = (dialect, text) => parseScript(text, { dialect }).statements.filter(({ start, end }) => end > start).map(({ tree, start, end }) => `${tree ? '' : '? '}${text.slice(start, end).trim()}`);
test('where a statement ends that is not finished', () => {
  for (const [dialects, text, wanted] of [
    [['sqlite', ...MYSQL, 'postgresql', 'oracle', 'h2'], 'call ;\nselect 1', ['? call', 'select 1']],
    [['sqlite', ...MYSQL, 'postgresql', 'oracle', 'h2'], 'update shelf set\ninsert into shelf (id) values (1)', ['? update shelf set', 'insert into shelf (id) values (1)']],
    [['sqlite', ...MYSQL, 'postgresql', 'oracle', 'h2'], 'select id from shelf where id = \ncreate table room (id int)', ['? select id from shelf where id =', 'create table room (id int)']],
    [['sqlite'], '.mode csv\nselect 1;\n.import x.csv shelf\nselect 2', ['select 1', 'select 2']],
    // A name behind ON, a point or ALTER TABLE is still to be typed: the CREATE, DROP or ALTER in the next line is none.
    [['sqlite', ...MYSQL, 'postgresql', 'oracle', 'h2'], 'create index by_id on\ncreate table room (id int)', ['? create index by_id on', 'create table room (id int)']],
    [['sqlite', ...MYSQL, 'postgresql', 'oracle', 'h2'], 'select id from shelf.\ncreate table room (id int)', ['? select id from shelf.', 'create table room (id int)']],
    [['sqlite', ...MYSQL, 'postgresql', 'oracle', 'h2'], 'alter table shelf\nalter table room add wide int', ['? alter table shelf', 'alter table room add wide int']],
    [['sqlite', ...MYSQL, 'postgresql', 'oracle', 'h2'], 'alter table shelf\ndrop view low', ['? alter table shelf', 'drop view low']],
    [['sqlite'], 'create table shelf (id int, unique (id) on hold);\ncreate table room (id int references shelf (id) on hold)', ['create table shelf (id int, unique (id) on hold)', '? create table room (id int references shelf (id) on hold)']],
    [['oracle'], 'create function make(id number) return self as', ['create function make(id number) return self as']]
  ]) for (const dialect of dialects) assert.deepEqual(parts(dialect, text), wanted, `${dialect}: ${text}`);
});
test('a line that begins with the word of a statement does not cut a right one', () => {
  for (const [dialects, ...texts] of [
    [['sqlite', ...MYSQL, 'postgresql', 'oracle', 'h2', 'sqlserver'], 'insert into shelf (id)\nselect id from room', 'create view low as\nselect id from shelf', 'with low as (\nselect 1 as id)\nselect id from low\nunion all\nselect id from shelf', 'create table room (\nid int references shelf (id) on\ndelete cascade\non update cascade)', 'update\nshelf set id = 1'],
    [['postgresql', 'oracle', 'mysql', 'h2'], 'grant select,\ninsert,\nupdate\non shelf to clerk'], [['postgresql'], 'alter extension tools\ndrop view low', 'alter publication news\ndrop table shelf', 'alter operator family few using btree\ndrop function 1 (int)', 'alter table shelf alter column view\ndrop default', 'alter view low\nalter column id drop default', 'create rule both as on insert to shelf do also (\ninsert into room (id) values (new.id);\nupdate room set id = 1;\n)', 'select id from shelf for\nupdate', 'insert into shelf (id) values (1) on conflict (id) do\nupdate set id = 2', 'create policy own on shelf for\nselect to clerk using (id = 1)', 'create trigger seen after insert or\nupdate or\ndelete on shelf for each row execute function note()', 'explain analyze\nupdate shelf set id = 1'],
    [['mysql'], 'insert into shelf (id) values (1) on duplicate key\nupdate id = 2', 'create event tidy on schedule every 1 day do\ndelete from shelf', 'create procedure fill()\ninsert into shelf values (1)'], [['oracle'], 'merge into shelf using room on (shelf.id = room.id)\nwhen matched then\nupdate set title = 1\ndelete where id = 2', 'explain plan for\nselect id from shelf', 'grant\ncreate table,\ncreate view\nto clerk']
  ]) for (const dialect of dialects) for (const text of texts) assert.equal(parts(dialect, text).length, 1, `${dialect}: ${text}`);
});

test('blocks, queries and values that nobody closed take no longer than others', () => {
  // Each of them doubled the time once, so forty would never end. A script with many a BEGIN; … COMMIT; may just have the wrong dialect.
  const open = [['sqlserver', 'create procedure fill @a int as\n', 'if @a = 1\nbegin\nset @a = 2\n'], ['sqlserver', '', 'begin try\nselect 1\n'], ['mysql', 'create procedure fill(a int)\nbegin\n', 'while a do\nset a = 1;\n'], ['oracle', 'create procedure fill(a int) is\nbegin\n', 'declare\nn int;\nbegin\nn := a;\n'],
    ['postgresql', 'do $$ begin\n', 'if true then\nnull;\n', '$$'], ['postgresql', 'select ', '((select 1, '], ['h2', '', '(select * from ('], ['mysql', 'select ', 'cast((select '], ['sqlserver', '', 'BEGIN;\nINSERT INTO shelf (id) VALUES (1);\nCOMMIT;\n', '', 2000]];
  for (const [dialect, head, part, end = '', count = 40] of open) { const began = performance.now(); parseScript(head + part.repeat(count) + end, { dialect }); assert.ok(performance.now() - began < 5000, `${dialect}: ${part}`); }
  // The two inner blocks take the END of the outer ones, and what stands in all three is read.
  const { statements } = parseScript(`create procedure fill @a int as\n${'if @a = 1\nbegin\nset @a = 2\n'.repeat(3)}end\nend\ndelete from shelf\n`, { dialect: 'sqlserver' }); assert.deepEqual(statements.map(({ tree }) => tree?.kind), ['create-routine']);
  const kinds = []; walk(statements[0].tree, ({ kind }) => { kinds.push(kind); }); assert.deepEqual(['set', 'if', 'unknown', 'delete'].map(kind => kinds.filter(item => item === kind).length), [3, 2, 2, 1]);
});

/** The marked code of what one inspection finds. */
const found = (id, dialect, text) => marked(text, inspectSql(text, { dialect, tools: { [id]: { on: true, options: {} } }, log: line => assert.fail(line) }).map(problem => [problem.start, problem.end]));

test('ours stays quiet where a file may bring the name, or the original reads a right text wrong', () => {
  // What .read and .load bring is not known, so a missing name may be there; what the tables of the script have is known all the same.
  for (const code of ['.read tables.sql\ncreate table shelf (id int);\nselect my_sum(id), «wide» from shelf;\nselect id from hall;\n', '.load ./my_sums\ncreate table shelf (id int);\nselect my_sum(id), «wide» from shelf;\n']) assert.equal(found(RESOLVE, 'sqlite', unmarked(code).text), code);
  // A function that gives rows is right after IN.
  assert.equal(found(RESOLVE, 'sqlite', "create table shelf (id int);\nselect id from shelf where id in json_each('[1]');\n").includes('«'), false);
  // The name of the database is not in the script, but its path counts.
  assert.equal(found(RESOLVE, 'postgresql', `${SCHEMAS}alter database shop set search_path to store;\nselect id from shelf;\n`), `${SCHEMAS}alter database shop set search_path to store;\nselect id from shelf;\n`);
  // The path that FROM CURRENT keeps is the one of whoever makes the function: no schema named "from".
  const text = `${SCHEMAS}set search_path to store;\ncreate function count_all() returns int language plpgsql set search_path from current as $$ begin perform id from shelf; return 1; end $$;\n`; assert.equal(found(RESOLVE, 'postgresql', text), text);
  // Which columns new and old have in a rule is not read; the statements in its parenthesis are none of their own.
  const rule = 'create table shelf (id int);\ncreate table room (id int);\ncreate rule both as on insert to shelf do also (\n  insert into room (id) values (new.id);\n  update room set id = 1;\n);\n'; for (const id of [RESOLVE, 'SqlWithoutWhereInspection']) assert.equal(found(id, 'postgresql', rule), rule);
  // Code behind a RETURN that stands in one branch of $IF is not dead.
  const branches = 'create or replace function total return number is\nbegin\n  $if $$old $then\n    return 1;\n  $else\n    return 2;\n  $end\nend;\n/\n'; for (const id of ['SqlUnreachableCodeInspection', 'SqlMissingReturnInspection']) assert.equal(found(id, 'oracle', branches), branches);
});

test('ours begins the next statement also where the original takes its first word for a name', () => {
  for (const [id, dialects, code] of [
    [RESOLVE, ['oracle'], 'create table shelf (id int);\nselect id from shelf\nselect «wide» from shelf;\n'], ['SqlWithoutWhereInspection', ['postgresql', 'oracle', 'h2'], 'create table shelf (id int);\nselect id from shelf\n«delete» from shelf;\n'],
    [RESOLVE, ['postgresql', 'h2'], 'create table shelf (id int);\nselect id from shelf where\ndelete from shelf where «wide» = 1;\n'], [RESOLVE, ['sqlite', ...MYSQL, 'postgresql', 'oracle', 'h2'], 'create table shelf (id int);\ncreate index by_id on\ncreate table room (wide int);\nselect wide, «deep» from room;\n'], [RESOLVE, [...MYSQL, 'postgresql', 'h2'], 'create table shelf (id int);\nupdate shelf set id =\ninsert into shelf (id, «wide») values (1, 2);\n']
  ]) for (const dialect of dialects) assert.equal(found(id, dialect, unmarked(code).text), code, dialect);
});

test('the dates in the bounds of partitions are read', () => {
  for (const [dialects, code] of [
    [['oracle'], "create table shelf (day date) partition by range (day) (\n  partition p1 values less than (date '2026-02-«30»'),\n  partition p2 values less than (date '2026-02-28'),\n  partition p3 values less than (maxvalue)\n);\n"],
    [['oracle'], "create table shelf (day date) partition by list (day) (partition p1 values (date '2026-«13»-01'), partition p2 values (default));\n"],
    [['oracle'], "alter table shelf add partition p4 values less than (date '2026-02-«31»');\nalter table shelf split partition p1 at (date '2026-02-«31»') into (partition p5, partition p6);\n"],
    [['oracle'], "create index by_day on shelf (day) global partition by range (day) (partition q1 values less than (timestamp '2026-«13»-01 00:00:00'));\n"],
    [['mysql', 'mariadb'], "create table shelf (day date) partition by range columns (day) (partition p1 values less than (date '2026-02-«30»'), partition p2 values less than maxvalue);\n"],
    [['mysql', 'mariadb'], "create table shelf (day date) partition by range (to_days(day)) (partition p1 values less than (to_days(date '2026-«13»-01')));\n"],
    [['mysql', 'mariadb'], "alter table shelf add partition (partition p3 values in (date '2026-01-01', date '2026-04-«31»'));\n"]
  ]) for (const dialect of dialects) { const { text } = unmarked(code), model = new SqlModel(text, { dialect }); for (const { tree } of model.statements) assert.ok(tree, code); assert.equal(found('SqlDtInspection', dialect, text), code); }
});
