'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { INSPECTIONS, inspectSql } = require('../src/inspections/sql');
const { DIALECTS, sqlInspectionCases } = require('./helpers/sql-inspection-cases');

// The expectations were seen in the original DataGrip; where a fix of ours leaves another text, the case says why.

const ELSE = 'SqlRedundantElseNullInspection', CTE = 'SqlUnusedCteInspection', TYPE = 'SqlDeprecateTypeInspection', GOTO = 'SqlGotoInspection';

sqlInspectionCases('ELSE NULL', [
  { id: ELSE, dialect: 'all', shown: 'unused', code: "select case when n > 1 then 'many' «else null» end from box;", fixes: { 'Delete element': "select case when n > 1 then 'many' end from box;" } },
  { id: ELSE, dialect: 'all', shown: 'unused', name: 'a comment between the two words goes with them', code: 'update box set n = case n when 1 then 2 «else /* none */ null» end;', fixes: { 'Delete element': 'update box set n = case n when 1 then 2 end;' } },
  { id: ELSE, dialect: 'all', shown: 'unused', name: 'a line of its own', code: 'select case\n    when n = 1 then 2\n    «else null»\n  end\nfrom box;', fixes: { 'Delete element': 'select case\n    when n = 1 then 2\n  end\nfrom box;' } },
  { id: ELSE, dialect: 'all', name: 'not NULL alone', code: 'select case when n = 1 then 2 else (null) end, case when n = 1 then 2 else 0 end, case when n = 1 then 2 end from box;' },
  { id: ELSE, dialect: 'all', name: 'inside another CASE nothing is said, in its queries neither', code: 'select case when n = 1 then case when n = 2 then 3 else null end when n = 4 then (select case when n = 5 then 6 else null end from box) else 7 end from box;' }
]);

sqlInspectionCases('a WITH query that nothing uses', [
  { id: CTE, dialect: 'all', shown: 'unused', message: 'spare', code: 'with one as (select 1 as n), «spare» as (select 2 as n), three as (select 3 as n) select one.n from one, three;', fixes: { 'Delete query definition': 'with one as (select 1 as n), three as (select 3 as n) select one.n from one, three;' } },
  { id: CTE, dialect: 'all', shown: 'unused', name: 'the last one takes the comma before it', code: 'with one as (select 1 as n),\n     «last» as (select 2 as n)\nselect n from one;', fixes: { 'Delete query definition': 'with one as (select 1 as n)\nselect n from one;' } },
  // The original leaves the word WITH behind, and the statement cannot run any more.
  { id: CTE, dialect: 'all', shown: 'unused', name: 'the only one takes WITH along', code: 'with «lone» as (select 1 as n) select n from box;', fixes: { 'Delete query definition': 'select n from box;' } },
  { id: CTE, dialect: ['mysql', 'postgresql', 'sqlite'], shown: 'unused', name: 'with recursive', code: 'with recursive «lone» as (select 1 as n) select n from box;', fixes: { 'Delete query definition': 'select n from box;' } },
  { id: CTE, dialect: 'all', name: 'used by another one, by itself, or in a subquery', code: 'with one as (select 1 as n), two as (select n from one) select n from box where n in (select n from two);' },
  { id: CTE, dialect: 'all', shown: 'unused', name: 'a table of a schema is not the query', code: 'with «box» as (select 1 as n) select n from main.box;' },
  { id: CTE, dialect: ['postgresql', 'sqlite', 'sqlserver', 'mysql'], name: 'the WITH of an UPDATE is not looked at', code: 'with one as (select 1 as n) update box set n = 1;' },
  { id: CTE, dialect: 'postgresql', shown: 'unused', name: 'quoted names keep their case', code: 'with «"Box"» as (select 1 as n) select n from Box;' },
  { id: CTE, dialect: 'oracle', name: 'other names are compared without it', code: 'with Lone as (select 1 as n from dual) select n from LONE;' },
  { id: CTE, dialect: ['mysql', 'mariadb', 'postgresql', 'oracle', 'sqlserver', 'h2'], shown: 'unused', name: 'a query before it cannot mean it', code: 'with early as (select n from late), «late» as (select 1 as n) select n from early;' },
  { id: CTE, dialect: 'sqlite', name: 'but in SQLite it can', code: 'with early as (select n from late), late as (select 1 as n) select n from early;' },
  { id: CTE, dialect: ['mysql', 'mariadb', 'postgresql', 'h2'], shown: 'unused', name: 'its own query means a table with the name', code: 'with «q» as (select n from q) select n from box;' },
  { id: CTE, dialect: ['sqlite', 'mysql', 'mariadb', 'postgresql', 'oracle', 'sqlserver'], name: 'an inner WITH with the same name counts for the outer one, too', code: 'with q as (select 1 as n) select n from (with q as (select 2 as n) select n from q) x;' },
  { id: CTE, dialect: 'h2', shown: 'unused', name: 'where H2 expects no WITH, its names do not count', code: 'with «q» as (select 1 as n) select n from (with q as (select 2 as n) select n from q) x;' },
  { id: CTE, dialect: 'postgresql', name: 'one that changes rows, and a name that may be a whole row', code: 'with gone as (delete from box returning n) select 1 as k;\nwith q as (select 1 as n) select q from box;' },
  { id: CTE, dialect: ['mysql', 'sqlite'], shown: 'unused', code: 'with «q» as (select 1 as n) select q from box;' }
]);

sqlInspectionCases('old types of SQL Server', [
  { id: TYPE, dialect: 'sqlserver', message: 'varchar(max)', code: 'create table note (id int, body «text» not null);', fixes: { 'Replace deprecated type': 'create table note (id int, body varchar(max) not null);' } },
  { id: TYPE, dialect: 'sqlserver', name: 'everywhere a type may stand', code: "alter table note add photo «image» null\ndeclare @a «ntext»\nselect cast(body as «NText»), try_convert(«image», body) from note" },
  { id: TYPE, dialect: 'sqlserver', name: 'not in a table variable, and not for a type of somebody', code: 'declare @rows table (body text), @own [text], @other dbo.text;\nselect text from note' },
  { id: TYPE, dialect: 'oracle', message: 'clob', code: 'create table note (id number, body «long» not null);', fixes: { 'Replace deprecated type': 'create table note (id number, body clob not null);' } },
  { id: TYPE, dialect: 'oracle', name: 'in routines', code: 'create or replace function f(a «long», b sys.varchar2) return «long» is c «LONG» := a; subtype big is «long»; begin return cast(c as «long»); end;\n/' },
  { id: TYPE, dialect: 'oracle', name: 'not in a record or a collection, and not LONG RAW', code: 'declare type one is record (a long, b number); type many is table of long; c long raw; begin null; end;\n/' },
  { id: TYPE, dialect: ['mysql', 'postgresql', 'sqlite', 'h2'], code: 'create table note (id int, body text, more long);' }
]);

const LABELS = "declare @i int = 0\nagain:\nset @i = @i + 1\nif @i < 3 «goto again»\nwhile @i < 9\nbegin\n  set @i = @i + 1\n  if @i = 7 «goto done»\nend\ngoto done\nprint 'never'\ndone:\nprint 'done'";
sqlInspectionCases('GOTO', [
  { id: GOTO, dialect: 'sqlserver', code: LABELS, fixes: {} },
  { id: GOTO, dialect: 'sqlserver', options: { mode: 'LOOP' }, code: LABELS.replace('«goto again»', 'goto again') },
  { id: GOTO, dialect: 'sqlserver', options: { mode: 'BACKWARD' }, code: LABELS.replace('«goto done»', 'goto done') },
  { id: GOTO, dialect: 'sqlserver', options: { mode: 'ALL' }, code: LABELS.replace('\ngoto done', '\n«goto done»') },
  { id: GOTO, dialect: 'sqlserver', name: 'a label that does not exist, and one of another batch', code: 'here:\nprint 1\ngoto nowhere\ngo\ngoto here' },
  { id: GOTO, dialect: 'oracle', code: 'begin\n  for i in 1 .. 3 loop\n    if i = 2 then «goto finish»; end if;\n  end loop;\n  <<finish>>\n  null;\nend;' }
]);

test('plain SQL without a dialect is not inspected', () => { const text = 'select case when a = 1 then 2 else null end from box;'; assert.equal(inspectSql(text, { dialect: 'generic' }).length, 0); assert.equal(inspectSql(text, { dialect: 'something new' }).length, 0); assert.equal(inspectSql(text, { dialect: 'sqlite' }).filter(problem => problem.id === ELSE).length, 1); });

test('only what the profile has switched on runs', () => {
  const text = 'with lone as (select 1 as n) select case when a = 1 then 2 else null end from box;', ids = tools => inspectSql(text, { dialect: 'mysql', tools }).map(problem => problem.id);
  assert.deepEqual(ids(undefined).filter(id => id === CTE || id === ELSE), [CTE, ELSE]); assert.deepEqual(ids({ [ELSE]: { on: true, options: {} } }), [ELSE]); assert.deepEqual(ids({ [ELSE]: { on: false }, [CTE]: { on: true } }), [CTE]); assert.deepEqual(ids({}), []);
});

test('an inspection that breaks loses only its own result, and the log hears of it once', t => {
  const broken = 'SqlBrokenInspection', lines = [], text = 'select case when a = 1 then 2 else null end from box;'; t.after(() => { delete INSPECTIONS[broken]; });
  INSPECTIONS[broken] = { check({ report }) { report([0, 6], 'Half done.'); throw Error('out of order'); } };
  for (let turn = 0; turn < 2; turn++) assert.deepEqual(inspectSql(text, { dialect: 'h2', log: line => lines.push(line) }).map(problem => problem.id).filter(id => id === ELSE || id === broken), [ELSE]);
  assert.equal(lines.length, 1); assert.match(lines[0], /SqlBrokenInspection.*out of order/su);
});

test('a fix whose edits touch each other is not offered, and an option has to be a known one', t => {
  const id = 'SqlTriedInspection'; t.after(() => { delete INSPECTIONS[id]; }); const run = check => { INSPECTIONS[id] = { options: { usual: 3 }, check }; const lines = []; return { found: inspectSql('select 1;', { dialect: 'h2', tools: { [id]: { on: true, options: {} } }, log: line => lines.push(line) }), lines }; };
  const { found: [problem] } = run(({ report, option }) => report([0, 6], `The usual value is ${option('usual')}.`, { fixes: [{ name: 'Both', edits: [[0, 4, ''], [2, 6, '']] }, undefined, { name: 'Ordered', edits: [[7, 8, '2'], [0, 6, 'SELECT']] }, { name: 'Open something', action: 'open', data: { at: 1 } }] }));
  assert.equal(problem.message, 'The usual value is 3.'); assert.deepEqual(problem.fixes, [{ name: 'Ordered', edits: [[0, 6, 'SELECT'], [7, 8, '2']] }, { name: 'Open something', action: 'open', data: { at: 1 } }]);
  const wrong = run(({ option }) => option('other')); assert.deepEqual(wrong.found, []); assert.match(wrong.lines[0], /has no option other/u);
});

const CASE = 'case when a = 1 then 2 else null end', quiet = (code, dialect) => inspectSql(code.replaceAll('CASE', CASE), { dialect, tools: { [ELSE]: { on: true } } }).map(problem => code.replaceAll('CASE', CASE).slice(0, problem.start).split('\n').length);
test('a noinspection comment keeps the next statement quiet', () => {
  for (const dialect of DIALECTS) {
    assert.deepEqual(quiet('select CASE from t;\n-- noinspection SqlRedundantElseNull\nselect CASE from t;\nselect CASE from t;', dialect), [1, 4], dialect);
    assert.deepEqual(quiet('select 1;\n-- noinspection SqlResolve, SqlRedundantElseNull\n\n-- more words\nselect CASE from t;\n-- noinspection ALL\nselect CASE from t;', dialect), [], dialect);
    // Another name, the long name of the inspection, words behind it, another sort of comment.
    assert.deepEqual(quiet('select 1;\n-- noinspection SqlResolve\nselect CASE from t;\n-- noinspection SqlRedundantElseNullInspection\nselect CASE from t;\n-- noinspection SqlRedundantElseNull for a reason\nselect CASE from t;\n/* noinspection SqlRedundantElseNull */\nselect CASE from t;', dialect), [3, 5, 7, 9], dialect);
    assert.deepEqual(quiet('-- noinspection SqlRedundantElseNullForFile\nselect CASE from t;\nselect CASE from t;', dialect), [], dialect); assert.deepEqual(quiet('select 1;\n-- noinspection SqlRedundantElseNullForFile\nselect CASE from t;', dialect), [3], dialect);
  }
  assert.deepEqual(quiet('select 1;\n# noinspection SqlRedundantElseNull\nselect CASE from t;', 'mysql'), []);
  assert.deepEqual(quiet('create procedure p as\nbegin\n  -- noinspection SqlRedundantElseNull\n  select CASE from t;\n  select CASE from t;\nend', 'sqlserver'), [5]);
});
