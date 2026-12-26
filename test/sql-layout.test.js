'use strict';

// The layout of SQL (src/db/sql-layout): what holds for every statement, the parts of a script around the statements, and the table of the settings. The kinds of statements have files of their own.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { buildSync } = require('esbuild');
const { layout } = require('../src/db/sql-layout');
const { DEFAULTS, PAGE, ROWS, WITHOUT_EFFECT, styleOf } = require('../src/db/sql-layout/options');
const { parseScript } = require('../src/db/syntax');
const { layoutOf, layouts } = require('./helpers/sql-layout-cases');

layouts('Statements stand on lines of their own, and up to three blank lines stay', { dialect: 'postgresql' }, `
select 1; select 2;





select 3
---
select 1;
select 2;



select 3
===
select 1;
select 2 from plant;;select 3
---
select 1;
select 2
from plant;;
select 3
===
begin; insert into plant values (1); commit;
---
begin;
insert into plant
values (1);
commit;
`);

layouts('Comments stay beside what they are about', { dialect: 'postgresql' }, `
select id, -- the number
name -- the name
from plant -- all of them
where id = 1
---
select id,  -- the number
       name -- the name
from plant -- all of them
where id = 1
===
-- first
select 1; -- behind it
/* before the next */ select 2
---
-- first
select 1;
-- behind it
/* before the next */
select 2
===
select /* one */ id from plant /* the table */ where id = 1
---
select /* one */ id
from plant /* the table */
where id = 1
===
select id,
-- a line of its own
name
from plant
---
select id,
-- a line of its own
       name
from plant
`);

layouts('GO ends a batch', { dialect: 'sqlserver' }, `
select 1
go
select 2 from plant
go
---
select 1
go
select 2
from plant
go
===
use garden;
go
create view v as select id from plant
go
---
use garden;
go
create view v as
select id
from plant
go
`);

layouts('The slash of Oracle', { dialect: 'oracle' }, `
begin null; end;
/
select 1 from dual;
---
begin
    null;
end;
/
select 1
from dual;
`);

layouts('A shell command of SQLite and its statements', { dialect: 'sqlite' }, `
create table plant (id integer primary key autoincrement, name text not null collate nocase) strict; insert or ignore into plant (name) values ('oak'); pragma foreign_keys = on;
---
create table plant
(
    id   integer primary key autoincrement,
    name text not null collate nocase
) strict;
insert or ignore into plant (name)
values ('oak');
pragma foreign_keys = on;
`);

test('A statement that nobody understands keeps its blanks, and the others are laid out', () => {
  const text = 'select id from plant; selec   1   , 2; select name from plant where id = 1', done = layout(text, { dialect: 'postgresql' });
  assert.equal(done.text, 'select id\nfrom plant;\nselec   1   , 2;\nselect name\nfrom plant\nwhere id = 1'); assert.deepEqual(done.skipped, []);
  // One that is nested deeper than the reader goes is not touched at all.
  const deep = `select   ${'('.repeat(200)}1${')'.repeat(200)}`, both = layout(`${deep};select   2;`, { dialect: 'postgresql' }); assert.equal(both.text, `${deep};\nselect 2;`); assert.deepEqual(both.skipped, [{ start: 0, end: deep.length, reason: 'unknown' }]);
});

test('A quote or a comment without its end leaves its statement and what follows as they are', () => {
  const of = (text, dialect = 'postgresql') => { const done = layout(text, { dialect }); assert.equal(done.skipped.at(-1).reason, 'open'); assert.equal(done.skipped.at(-1).end, text.length); return [done.text, done.skipped.at(-1).start]; };
  assert.deepEqual(of("select   1;  select 'a"), ["select 1;  select 'a", 13]); assert.deepEqual(of('select   1  /* a'), ['select   1  /* a', 0]);
  assert.deepEqual(of('select 1 from a\nselect 2 from b\nprint \'x', 'sqlserver'), ['select 1\nfrom a\nselect 2\nfrom b\nprint \'x', 32]);
});

test('Where a quote is missing further above, no text is taken for words', () => {
  for (const text of ["select 'a from t; insert into l values ('x; y  z');", "insert into t values ('a\n  b');\nselect   1;\nselect 'x", "update t set a = where b = 1;\nselect 'x"]) { const done = layout(text, { dialect: 'postgresql' }); assert.equal(done.text, text); assert.deepEqual(done.edits, []); }
});

test('Only the lines between two places are laid out, and what stands before them keeps its place', () => {
  const only = (dialect, marked) => { const from = marked.indexOf('['), to = marked.indexOf(']') - 1; return layoutOf(marked.replace('[', '').replace(']', ''), { dialect, from, to }); };
  assert.equal(only('postgresql', 'select   1;\n[select   id,name from plant where id=1;]\nselect   2;'), 'select   1;\nselect id, name\nfrom plant\nwhere id = 1;\nselect   2;');
  assert.equal(only('postgresql', 'select   id, name\nfrom   plant\n[where   id = 1 and   bed = 2]\norder   by id'), 'select   id, name\nfrom   plant\nwhere id = 1\n  and bed = 2\norder   by id');
  assert.equal(only('postgresql', 'select   id from plant p   join bed b [on   p.bed = b.id] where   p.id = 1'), 'select   id from plant p   join bed b on p.bed = b.id where   p.id = 1');
  assert.equal(only('mysql', 'create table plant\n(\n  id   int,\n[  name   varchar(10)  not null,]\n  bed   int\n);'), 'create table plant\n(\n  id   int,\n  name varchar(10) not null,\n  bed   int\n);');
});

test('The ends of the lines stay those of the text, and the places of the edits are places in it', () => {
  const text = 'select id,\r\nname from plant;\r\nselec 1;\r\nselect 2 from plant', done = layout(text, { dialect: 'postgresql' }); assert.equal(done.text, 'select id,\r\n       name\r\nfrom plant;\r\nselec 1;\r\nselect 2\r\nfrom plant');
  let out = '', last = 0; for (const edit of done.edits) { out += text.slice(last, edit.start) + edit.text; last = edit.end; } assert.equal(out + text.slice(last), done.text); assert.deepEqual(done.skipped, []);
  const from = text.indexOf('select 2'); assert.equal(layout(text, { dialect: 'postgresql', from }).text, 'select id,\r\nname from plant;\r\nselec 1;\r\nselect 2\r\nfrom plant');
});

test('No comment is lost, and none goes to another word', () => {
  const words = ['select', 'id', ',', 'name', 'from', 'plant', 'p', 'join', 'bed', 'b', 'on', 'p.id', '=', 'b.id', 'where', 'p.id', 'in', '(', '1', ',', '2', ')', 'and', 'exists', '(', 'select', '1', 'from', 'spot', ')', 'order', 'by', 'id'];
  for (let at = 0; at <= words.length; at++) for (const comment of ['/* one */', '-- one\n', '\n-- one\n', '\n/* one */\n']) {
    const text = [...words.slice(0, at), comment, ...words.slice(at)].join(' '), own = layoutOf(text, { dialect: 'postgresql', isUnstable: true }), before = words.slice(0, at).join('').replace(/\s/g, ''); assert.equal(own.slice(0, own.indexOf(comment.trim())).replace(/\s/g, ''), before, own);
  }
});

test('A line breaks before 121 columns', () => {
  const text = `select ${Array.from({ length: 40 }, (_, index) => `name_${index}`).join(' + ')} from plant where name in (${Array.from({ length: 40 }, (_, index) => `'kind ${index}'`).join(', ')})`;
  const lines = layoutOf(text, { dialect: 'postgresql' }).split('\n'); assert.ok(lines.length > 8); for (const line of lines) assert.ok(line.length <= 120, `${line.length}: ${line}`);
});

test('Long lists, long chains and deep nests are laid out in a moment', () => {
  const time = (text, dialect, options) => { const started = process.hrtime.bigint(), done = layout(text, { dialect, options }); const took = Number(process.hrtime.bigint() - started) / 1e6; assert.ok(took < 5000, `${took} ms: ${text.slice(0, 60)}`); return done; };
  const lines = Array.from({ length: 1300 }, (_, index) => `select id, name\nfrom plant p join bed b on p.bed = b.id where p.id = ${index}\nand b.id > 5;`).join('\n\n'); assert.equal(time(lines, 'postgresql').skipped.length, 0);
  assert.deepEqual(time(`insert into plant values ${Array.from({ length: 5000 }, (_, index) => `(${index}, 'oak')`).join(', ')}`, 'mysql').skipped, []);
  assert.deepEqual(time(`select ${Array.from({ length: 5000 }, (_, index) => `c${index}`).join(', ')} from plant`, 'oracle').skipped, []); assert.deepEqual(time(`select id from plant ${'join bed b on a = b '.repeat(3000)}`, 'postgresql').skipped, []);
  assert.deepEqual(time(`select ${'(a + '.repeat(40)}1${')'.repeat(40)} from plant`, 'postgresql').skipped, []); assert.deepEqual(time(`select id from plant where ${'a = 1 and '.repeat(1900)} b = 2`, 'postgresql').skipped, []);
  // What the reader does not follow any more stays as it is.
  for (const text of [`select ${'('.repeat(3000)}1${')'.repeat(3000)}`, `select ${'a + '.repeat(3000)}1`, `select ${'case when a then '.repeat(3000)}1${' end'.repeat(3000)}`, `${'select a from ('.repeat(3000)}select 1${') q'.repeat(3000)}`]) { const done = time(text, 'postgresql'); assert.equal(done.text, text); assert.equal(done.skipped.length, 1); }
});

test('The tokens of a statement are the same behind its layout, also those that would grow together', () => {
  for (const [dialect, text] of [['mysql', 'select a- -1, b - - 1, a--1 from t'], ['postgresql', "select a operator(pg_catalog.+) b, a <-> b, '{}'::jsonb -> 'a' ->> 'b', :name, $1, e'\\n' from t"], ['oracle', "select q'[it's]', :a, a.b@far, t.*, 1. from t"], ['sqlserver', 'select @a, @@rowcount, #t.a, [a b].[c] from #t'], ['postgresql', "select 'a'\n'b' from t"]]) {
    const words = own => parseScript(own, { dialect }).tokens.map(({ kind, value }) => `${kind} ${value}`); assert.deepEqual(words(layoutOf(text, { dialect, isUnstable: true })), words(text), text);
  }
});

test('The table of the settings is that of the page', () => {
  const { outputFiles } = buildSync({ stdin: { contents: "export { sqlCodeStyleTables, sqlRowsWithoutEffect } from './rocketbrainSqlCodeStylePage';", resolveDir: path.join(__dirname, '..', 'desktop', 'workbench'), loader: 'ts' }, bundle: true, write: false, format: 'cjs', platform: 'node' }), page = {};
  new Function('module', outputFiles[0].text)(page); const { sqlCodeStyleTables, sqlRowsWithoutEffect } = page.exports; assert.deepEqual(sqlCodeStyleTables, PAGE); assert.deepEqual([...sqlRowsWithoutEffect], [...WITHOUT_EFFECT]);
  const fields = ROWS.map(([, field]) => field); assert.equal(new Set(fields).size, fields.length, 'each row has a field of its own'); for (const field of WITHOUT_EFFECT) assert.ok(fields.includes(field), field);
});

test('A setting of a wrong type or name is not taken', () => {
  const style = styleOf({ QUERY_EL_LINE: '101', SET_ALIGN_EQUAL_SIGN: 1, KEYWORD_CASE: 1.5, nothing: 1, SELECT_EL_WRAP: 0 }); assert.equal(style.QUERY_EL_LINE, DEFAULTS.QUERY_EL_LINE); assert.equal(style.SET_ALIGN_EQUAL_SIGN, true); assert.equal(style.KEYWORD_CASE, DEFAULTS.KEYWORD_CASE); assert.equal('nothing' in style, false); assert.equal(style.SELECT_EL_WRAP, 0);
  assert.equal(layout('create table t (a int)', { dialect: 'mysql', indent: { size: 2 } }).text, 'create table t\n(\n  a int\n)'); assert.equal(layout('create table t (a int)', { dialect: 'mysql', indent: { size: 4, tabSize: 4, useTabs: true } }).text, 'create table t\n(\n\ta int\n)');
});

layouts('What people leave unfinished, and what is written close together', { dialect: 'postgresql', isBroken: true }, `
select id from plant where bed = 5 and order by name
---
select id
from plant
where bed = 5 and
order by name
===
select id from where bed = 1
---
select id
from where bed = 1
===
set search_path to garden,public
---
set search_path to garden,public
===
create function one() returns int as $$ select 1 $$ language sql set search_path to garden,public stable
---
create function one() returns int as
$$
select 1
$$ language sql set search_path to garden,public
                stable
===
insert into plant (the_name_of_the_plant, the_place_where_it_stands, the_day_when_it_was_set, the_height_of_the_plant, color) values (1, 2, 3, 4, 5)
---
insert into plant (the_name_of_the_plant, the_place_where_it_stands, the_day_when_it_was_set, the_height_of_the_plant,
                   color)
values (1, 2, 3, 4, 5)
`);

layouts('A break within a type goes, one behind its comma stays', { dialect: 'postgresql' }, `
create table bed (kind varchar
(20), size decimal(9,
2))
---
create table bed
(
    kind varchar(20),
    size decimal(9,
             2)
)
`);

layouts('AGAINST is a function, and what stands behind its text are keywords', { dialect: 'mysql', options: { BUILT_IN_CASE: 2 }, isWorded: true }, `
select id from plant where match(name) against ('oak' in boolean mode)
---
select id
from plant
where MATCH(name) AGAINST('oak' in boolean mode)
`);

layouts('The columns of a right are no types', { dialect: 'mysql', options: { TYPE_CASE: 2 }, isWorded: true }, `
grant select (id, date), update (text) on garden.plant to 'solo'@'localhost'
---
grant select (id, date), update (text) on garden.plant to 'solo'@'localhost'
`);

layouts('A type that is a table is one statement', { dialect: 'oracle' }, `
create or replace type leaves is table of varchar2(20) not null; select 1 from dual;
---
create or replace type leaves is table of varchar2(20) not null;
select 1
from dual;
`);

test('Auto-Indent Lines moves the lines and nothing in them', () => {
  const text = "create table plant (\nid int,\n        name   varchar(40)  not null\n);\nselect id,name\n      from plant\n   where id=1   and name='x';", { text: own } = layout(text, { dialect: 'postgresql', isIndent: true });
  assert.deepEqual(own.split('\n').map(line => line.trim()), text.split('\n').map(line => line.trim())); assert.equal(layout(own, { dialect: 'postgresql', isIndent: true }).text, own);
  assert.deepEqual(own.split('\n').map(line => line.search(/\S/)), [0, 4, 4, 0, 0, 0, 0]);
});

test('Whether a backslash ends a text is a matter of the server', () => {
  const text = "select 'C:\\'  as disk,  'x'  as name", lay = modes => layout(text, { dialect: 'mysql', modes });
  assert.equal(lay({ plainBackslash: true }).text, "select 'C:\\' as disk, 'x' as name"); assert.deepEqual([lay(undefined).text, lay(undefined).skipped.length], [text, 1]);
});
