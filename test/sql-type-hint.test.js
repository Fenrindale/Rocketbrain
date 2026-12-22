'use strict';

// Type Info in a SQL editor at the places that were pressed in DataGrip 2026.3 (docs/desktop-04850-editor-keys.md): a SQLite console
// with crate(id integer, label text), and a MySQL file without a data source.

const assert = require('node:assert/strict');
const test = require('node:test');
const { typeHints } = require('../src/db/sql-type-hint');

const CRATE = [{ name: 'id', type: 'INTEGER' }, { name: 'label', type: 'TEXT' }], BOTH = '(id:integer, label:text)';
const columnsOf = ({ table }) => table.toLowerCase() === 'crate' ? CRATE : undefined;
const at = (text, caret, dialect = 'sqlite') => typeHints(text, caret, { dialect, columnsOf: dialect === 'sqlite' ? columnsOf : undefined });
const labels = list => list.map(item => item.label), types = list => list.map(item => item.type);

test('the expressions around the caret, the smallest first', () => {
  const c = 'select c.id from crate c;', d = 'select x.n from (select 1 as n) x;', w = 'with a as (select 1 as n) select n from a;', j = 'select c.id, p.id from crate c join crate p on p.id = c.id;', joined = 'crate c join crate p on p.id = c.id', i = "insert into crate (id, label) values (1, 'a');";
  const long = "select 'one two three four five six seven eight nine ten eleven twelve' || label || 'one two three four five' from crate;";
  const places = [
    ['select id, label from crate;', 8, ['id', 'select id, label from crate']], ['select id, label from crate;', 24, ['crate', 'from crate', 'select id, label from crate']], ['select id, label from crate;', 3, ['select id, label from crate']],
    // Right behind a name it still counts, behind a comma or a space it doesn't.
    ['select id, label from crate;', 9, ['id', 'select id, label from crate']], ['select id, label from crate;', 10, ['select id, label from crate']], ['select id  , label from crate;', 10, ['select id  , label from crate']],
    ['select 1;', 8, ['1', 'select 1']], ['select count(*) from crate;', 15, ['count(*)', 'select count(*) from crate']], ['select id + 2 from crate;', 9, ['id', 'id + 2', 'select id + 2 from crate']],
    ['select 1 + 2.5;', 7, ['1', '1 + 2.5', 'select 1 + 2.5']], ['select count(*), max(label) from crate;', 9, ['count', 'count(*)', 'select count(*), max(label) from crate']],
    [c, 10, ['c.id', c.slice(0, -1)]], [c, 7, ['c', 'c.id', c.slice(0, -1)]], [c, 18, ['crate', 'crate c', 'from crate c', c.slice(0, -1)]], [c, 23, ['crate c', 'from crate c', c.slice(0, -1)]],
    [d, 24, ['1', '1 as n', 'select 1 as n', '(select 1 as n)', '(select 1 as n) x', 'from (select 1 as n) x', d.slice(0, -1)]], [d, 32, ['(select 1 as n) x', 'from (select 1 as n) x', d.slice(0, -1)]],
    ['select id as code from crate;', 7, ['id', 'id as code', 'select id as code from crate']], ['select id as code, label from crate;', 13, ['id as code', 'select id as code, label from crate']],
    ['select (1 + 2) * 3;', 8, ['1', '1 + 2', '(1 + 2)', '(1 + 2) * 3', 'select (1 + 2) * 3']], ['select id in (1, 2) from crate;', 14, ['1', '(1, 2)', 'id in (1, 2)', 'select id in (1, 2) from crate']],
    [w, 18, ['1', '1 as n', 'select 1 as n', 'a as (select 1 as n)', w.slice(0, -1)]], [w, 33, ['n', 'select n from a', w.slice(0, -1)]], [w, 40, ['a', 'from a', 'select n from a', w.slice(0, -1)]],
    ['select id from crate order by label;', 31, ['label', 'select id from crate order by label']], ['select id, 5 from crate limit 3;', 30, ['3', 'select id, 5 from crate limit 3']],
    [j, 34, [joined, `from ${joined}`, j.slice(0, -1)]], [j, 39, ['crate', 'crate p', joined, `from ${joined}`, j.slice(0, -1)]],
    [i, 19, ['id', 'crate (id, label)']], [i, 13, ['crate', 'crate (id, label)']], [i, 38, ['1', "(1, 'a')", "values (1, 'a')"]], [i, 30, ["values (1, 'a')"]],
    ['delete from crate where id = 3;', 13, ['crate']], ['delete from crate where id = 3;', 24, ['id', 'id = 3']], ["update crate set label = 'x' where id = 3;", 17, ['label']], ["update crate set label = 'x' where id = 3;", 0, []],
    ['select id from crate union select 2;', 34, ['2', 'select 2', 'select id from crate union select 2']], ['select 1 union select 2 union select 3;', 14, ['select 1 union select 2 union select 3']],
    ['select crate.* from crate;', 13, ['crate.*', 'select crate.* from crate']], ['select crate.* from crate;', 8, ['crate', 'crate.*', 'select crate.* from crate']],
    ['select id\nfrom crate;', 8, ['id', 'select id ...']], [long, 73, ["'one two three four five six seven eight nine ten eleven twelve' || label", `${long.slice(7, 107)} ...`, `${long.slice(0, 100)} ...`]],
    ['select id from crate where label is not null;', 30, ['label', 'label is not null', 'from crate where label is not null', 'select id from crate where label is not null']],
    ['select id from crate where label is null;', 36, ['null', 'label is null', 'from crate where label is null', 'select id from crate where label is null']],
    ['select id as code, label from crate where id > 1;', 36, ['from crate where id > 1', 'select id as code, label from crate where id > 1']],
    ['select exists (select 1 from crate);', 7, ['exists', 'exists (select 1 from crate)', 'select exists (select 1 from crate)']], ['select (select label from crate);', 7, ['(select label from crate)', 'select (select label from crate)']],
    ['select current_date;', 7, ['current_date', 'current_date', 'select current_date']], ['select row_number() over () from crate;', 7, ['row_number', 'row_number() over ()', 'select row_number() over () from crate']],
    ['create table t (a int);', 16, []], ['\n\nselect 1;', 0, []], ['-- id\nselect 1;', 3, []]
  ];
  for (const [text, caret, expected] of places) assert.deepEqual(labels(at(text, caret)), expected, `${text} @${caret}`);
});

test('the types in a SQLite console', () => {
  const calls = { 'count(*)': 'integer', 'max(label)': 'text', 'sum(id)': 'integer', 'avg(id)': 'integer', 'length(label)': 'integer', 'upper(label)': 'text', 'abs(id)': 'real', "coalesce(label, 'x')": 'text', 'now()': 'unknown', 'nothing()': 'unknown', "date('now')": 'text', 'round(2.5)': 'real',
    'cast(id as text)': 'text', 'cast(id as decimal(10,2))': 'decimal(10,2)', 'avg(label)': 'text', 'sum(label)': 'text', 'min(id)': 'real', 'total(id)': 'integer', 'group_concat(label)': 'text', 'lower(label)': 'text', 'substr(label, 1)': 'text', 'trim(label)': 'text', 'replace(label, 1, 2)': 'text',
    'hex(id)': 'integer', 'random()': 'integer', 'typeof(id)': 'text', 'ifnull(id, 1)': 'real', 'nullif(id, 1)': 'real', 'instr(label, 1)': 'integer', "printf('a')": 'text', 'quote(id)': 'integer', "strftime('a')": 'text', 'julianday(id)': 'text', "datetime('a')": 'text', "time('a')": 'text',
    'last_insert_rowid()': 'integer', 'changes()': 'integer', 'iif(id, label, 1)': 'text', 'char(65)': 'text', 'unicode(label)': 'integer', 'zeroblob(1)': 'any', 'row_number() over ()': 'integer', 'json_extract(label, 1)': 'numeric', 'max(id, 2)': 'real', 'coalesce(null, label)': '<null>', 'sqlite_version()': 'text',
    'total_changes()': 'integer', 'rank() over ()': 'integer', 'ntile(2) over ()': 'integer', 'lag(label) over ()': 'text', 'first_value(label) over ()': 'text', 'percent_rank() over ()': 'real', 'json(label)': 'numeric', 'json_array(1)': 'numeric', 'json_object(label, 1)': 'numeric',
    'json_array_length(label)': 'integer', 'json_valid(label)': 'integer', 'json_type(label)': 'text', "concat('a', 1)": 'any', "format('a')": 'text', 'unixepoch()': 'text', 'sign(id)': 'integer', 'ceil(id)': 'real', 'sqrt(id)': 'real', 'pow(id, 2)': 'real', 'ltrim(label)': 'text', 'soundex(label)': 'text',
    'likely(id)': 'integer', 'min(label)': 'text', 'total(label)': 'text', 'abs(label)': 'real', 'round(id)': 'real', 'hex(label)': 'text', 'nullif(label, 1)': 'text', 'substring(label, 1)': 'text', 'timediff(1, 2)': 'any', 'typeof(1)': 'text', 'date(id)': 'text' };
  for (const [call, type] of Object.entries(calls)) { const list = at(`select ${call} from crate;`, 7); assert.deepEqual([list[1].label, list[0].type, list[1].type], [call, type, type]); }
  const places = [
    ['select id, label from crate;', 8, 0, 'integer'], ['select id, label from crate;', 13, 0, 'text'], ['select id + 2 from crate;', 10, 0, 'integer'], ['select 1 + 2.5;', 12, 0, 'real'], ['select 1 + 2.5;', 9, 0, 'integer'], ['select 2.5 + 1;', 11, 0, 'real'], ['select null + 1;', 12, 0, 'integer'],
    ["select 'word';", 9, 0, 'text'], ["select label || 'x' from crate;", 13, 0, 'text'], ['select id || 2 from crate;', 10, 0, 'text'], ['select id = 3 from crate;', 10, 0, 'integer'], ['select id > 1 and id < 9 from crate;', 14, 0, 'unknown'], ["select 'a' like 'b';", 11, 0, 'integer'],
    ["select case when id = 1 then 'a' else label end from crate;", 7, 0, 'unknown'], ['select null;', 7, 0, '<null>'], ['select id is null from crate;', 10, 0, 'integer'], ['select not id from crate;', 7, 0, 'integer'], ['select id in (1, 2) from crate;', 10, 0, 'integer'], ['select id between 1 and 2 from crate;', 10, 0, 'integer'],
    ['select exists (select 1 from crate);', 7, 0, 'integer'], ['select -id from crate;', 7, 0, 'integer'], ['select ~1;', 7, 0, 'unknown'], ['select true;', 7, 0, 'integer'], ['select current_date;', 7, 1, 'numeric'], ['select current_timestamp;', 7, 1, 'numeric'], ['select :a;', 7, 0, 'unknown'], ['select id collate nocase from crate;', 10, 0, 'unknown'],
    ['select nothing from crate;', 10, 0, 'unknown'], ['select (1 + 2) * 3;', 8, 2, 'integer'], ["update crate set label = 'x' where id = 3;", 17, 0, 'text'],
    // Tables and queries.
    ['select id, label from crate;', 24, 0, BOTH], ['select id, label from crate;', 3, 0, BOTH], ['select * from crate;', 7, 0, BOTH], ['select crate.* from crate;', 8, 0, BOTH], ['select crate.* from crate;', 13, 0, BOTH], ['select (select label from crate);', 7, 0, '(label:text)'],
    ['select x.n from (select 1 as n) x;', 7, 0, 'x(n:integer)'], ['select x.n from (select 1 as n) x;', 7, 1, 'integer'], ['select x.n from (select 1 as n) x;', 24, 1, 'integer'], ['select x.n from (select 1 as n) x;', 24, 3, '(n:integer)'], ['select x.n from (select 1 as n) x;', 32, 0, 'x(n:integer)'],
    ['select c.id from crate c;', 7, 0, `c${BOTH}`], ['select c.id from crate c;', 18, 0, BOTH], ['select c.id from crate c;', 18, 1, `c${BOTH}`], ['select c.id from crate c;', 23, 0, `c${BOTH}`], ['select id as code, label from crate where id > 1;', 36, 0, BOTH],
    ['with a as (select 1 as n) select n from a;', 33, 0, 'integer'], ['with a as (select 1 as n) select n from a;', 40, 0, 'a(n:integer)'], ['with a as (select 1 as n) select n from a;', 40, 1, 'a(n:integer)'],
    ['select id from crate order by label;', 31, 0, 'text'], ['select id from crate order by label;', 31, 1, '(id:integer)'], ['select id in (1, 2) from crate;', 14, 1, '(column1:integer, column2:integer)'],
    ['select c.id, p.id from crate c join crate p on p.id = c.id;', 34, 0, '(id:integer, label:text, id:integer, label:text)'], ['select c.id, p.id from crate c join crate p on p.id = c.id;', 39, 1, `p${BOTH}`],
    ["insert into crate (id, label) values (1, 'a');", 19, 0, 'integer'], ["insert into crate (id, label) values (1, 'a');", 13, 0, BOTH], ["insert into crate (id, label) values (1, 'a');", 13, 1, BOTH], ["insert into crate (id, label) values (1, 'a');", 30, 0, '(column1:integer, column2:text)'], ['delete from crate where id = 3;', 13, 0, BOTH],
    ['select id from crate union select 2;', 34, 2, '(id:integer)'], ['select 1 union select 2 union select 3;', 14, 0, '(1:integer)'], ['select 1 + 2.5;', 1, 0, '(1 + 2.5:integer)'], ['select count(*), upper(label), id from crate;', 1, 0, '(count(*):integer, upper(label):text, id:integer)'],
    ['select id, (select label from crate) as l from crate;', 1, 0, '(id:integer, l:text)'], ['select * from nowhere;', 15, 0, 'nowhere()'], ['select * from nowhere;', 7, 0, 'nowhere()'], ['select nowhere.x from crate;', 8, 0, 'unknown']
  ];
  for (const [text, caret, index, type] of places) assert.equal(at(text, caret)[index]?.type, type, `${text} @${caret} #${index}`);
});

test('the types in a MySQL file', () => {
  const rows = { '1': 'int', '2.5': 'decimal', "'word'": 'varchar', '1 + 2': 'int', '1 + 2.5': 'int', '7 / 2': 'int', '7 div 2': 'unknown', '1 = 2': 'tinyint', true: 'tinyint', null: '<null>', 'now()': 'varchar', current_date: 'date', 'count(*)': 'int', "length('a')": 'int', "concat('a', 'b')": 'varchar', "upper('a')": 'varchar',
    'sum(1)': 'int', 'avg(1)': 'decimal', "coalesce(null, 'x')": '<null>', "case when 1 then 'a' end": 'unknown', 'cast(1 as char(5))': 'char(5)', "date '2020-01-01'": 'date', '1 and 2': 'unknown', 'not 1': 'tinyint', '1 is null': 'tinyint', 'if(1, 2, 3)': 'decimal', 'abs(1)': 'decimal', 'max(1)': 'int', 'interval 1 day + now()': 'int' };
  for (const [code, type] of Object.entries(rows)) for (const dialect of ['mysql', 'mariadb']) { const own = at(`select ${code};`, 7, dialect).find(item => item.label === code); assert.equal(own?.type, type, code); }
  assert.equal(at('select x.n from (select 1 as n, 2.5 as m) x;', 7, 'mysql')[0].type, 'x(n:int, m:decimal)');
});

test('a file without a data source, and a text that has no tree', () => {
  const text = 'select box.amount\nfrom (select 3 * 4 as amount) box;';
  assert.deepEqual(labels(at(text, 31, 'generic')), ['3', '3 * 4', '3 * 4 as amount', 'select 3 * 4 as amount', '(select 3 * 4 as amount)', '(select 3 * 4 as amount) box', 'from (select 3 * 4 as amount) box', 'select box.amount ...']);
  assert.deepEqual(types(at(text, 7, 'generic')).slice(0, 2), ['box(amount:integer)', 'integer']);
  assert.deepEqual(at('select from where', 8), []); assert.deepEqual(at('', 0), []); assert.deepEqual(at('select 1;', 9), []);
  // A query that names itself, and a WITH that hides a table, end.
  assert.equal(at('with recursive r as (select 1 as n union all select n + 1 from r) select n from r;', 73)[0].type, 'integer');
  assert.equal(at('with crate as (select 1.5 as id) select id from crate;', 40)[0].type, 'real');
});
