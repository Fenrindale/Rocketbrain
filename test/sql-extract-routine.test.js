'use strict';

// Extract Routine (Ctrl+Alt+M) of MySQL files, against what DataGrip 2026.3 did with the same text
// (docs/desktop-04670-extract-routine.md).

const test = require('node:test');
const assert = require('node:assert/strict');
const { DEFAULT_NAME, ExtractHint, NOT_EXPRESSION, NOT_PRIMITIVE, extractRoutineEdits, prepareExtractRoutine, routineSignature } = require('../src/db/sql-extract-routine');

const lead = '-- a note\nselect 1;\n';
// A line whose values come from a derived table: n is a number, s is text.
const line = body => `${lead}select ${body} from (select 2 as n, 'a' as s) t;\n`;
/** The signature after the routine's name for the expression written as `body`, or the message. */
function signature(body, options) {
  const text = line(body), start = lead.length + 7;
  try { return routineSignature(prepareExtractRoutine(text, { start, end: start + body.length }, options).plan).replace(`create function ${DEFAULT_NAME}`, ''); }
  catch (error) { if (error instanceof ExtractHint) return error.message; throw error; }
}
const applied = (text, edits) => [...edits].sort((a, b) => b.start - a.start).reduce((out, edit) => out.slice(0, edit.start) + edit.text + out.slice(edit.end), text);

test('the type of the routine follows the expression as DataGrip wrote it', () => {
  const seen = {
    "'a'": '() returns varchar', '1.5': '() returns decimal', '3': '() returns int', '1e3': '() returns decimal', '-1.5': '() returns decimal',
    '12345678901234': '() returns int', '0x0F': '() returns int', "x'0F'": '() returns varchar', "b'1'": '() returns varchar',
    'true': '() returns tinyint', 'false': '() returns tinyint', 'null': '() returns ',
    // The left side of + - * / decides, and a text on it counts as a number.
    'n + 0.5': '(n int) returns int', '0.5 + n': '(n int) returns decimal', 'n / 2': '(n int) returns int', '2 * 0.5': '() returns int',
    "'a' + 1": '() returns int', 'n % 2': '(n int) returns int', '-n': '(n int) returns int', '(n + 1)': '(n int) returns int',
    'n << 1': '(n int) returns int', 'n & 1': '(n int) returns int', 'n | 1': '(n int) returns int', 'n ^ 1': '(n int) returns int',
    'n > 1': '(n int) returns tinyint', "s = 'a'": '(s varchar) returns tinyint', '!n': '(n int) returns tinyint', 'not n': '(n int) returns tinyint',
    'n <=> 1': '(n int) returns tinyint', 'n is not null': '(n int) returns tinyint', 'n is true': '(n int) returns tinyint',
    'n not in (1)': '(n int) returns tinyint', 'n between 1 and 2': '(n int) returns tinyint', "s not like 'a'": '(s varchar) returns tinyint',
    'exists(select 1)': '() returns tinyint',
    'cast(n as char)': '(n int) returns char', 'cast(s as decimal(5, 2))': '(s varchar) returns decimal(5,2)', 'cast(n as char(10))': '(n int) returns char(10)',
    'cast(n as double)': '(n int) returns double', 'convert(n, char)': '(n int) returns varchar', 'convert(s using utf8mb4)': '(s varchar) returns varchar',
    'now() + interval 1 day': '() returns int'
  };
  for (const [body, want] of Object.entries(seen)) assert.equal(signature(body), want, body);
});

test('functions return the types DataGrip gave them', () => {
  const seen = {
    "concat(s, 'b')": '(s varchar) returns varchar', 'upper(s)': '(s varchar) returns varchar', 'now()': '() returns varchar', 'count(*)': '() returns int',
    'count(distinct n)': '(n int) returns int', 'sum(n)': '(n int) returns int', 'sum(1.5)': '() returns decimal', 'max(s)': '(s varchar) returns varchar',
    'min(n)': '(n int) returns int', 'avg(n)': '(n int) returns decimal', 'abs(n)': '(n int) returns decimal', 'round(1.55, 1)': '() returns int',
    'coalesce(n, 1)': '(n int) returns decimal', "coalesce(s, 'x')": '(s varchar) returns varchar', 'ifnull(n, 0)': '(n int) returns decimal',
    "ifnull(s, 'x')": '(s varchar) returns varchar', 'if(n > 1, n, 0)': '(n int) returns decimal', "greatest(s, 'b')": '(s varchar) returns varchar',
    'left(s, 1)': '(s varchar) returns varchar', 'mod(n, 2)': '(n int) returns int', "position('a' in s)": '(s varchar) returns int',
    'date(now())': '() returns date', 'curtime()': '() returns time', 'current_date': '() returns date', 'current_timestamp': '() returns timestamp',
    'timestamp(now())': '() returns datetime', 'date_add(now(), interval 1 day)': '() returns date', 'timestampdiff(day, now(), now())': '() returns int',
    "json_object('a', 1)": '() returns json', 'database()': '() returns varchar', 'group_concat(s)': '(s varchar) returns varchar'
  };
  for (const [body, want] of Object.entries(seen)) assert.equal(signature(body), want, body);
});

test('what DataGrip refused is refused with its words', () => {
  for (const body of ["case when n > 1 then 'x' else 'y' end", 'cast(n as signed)', 'cast(n as unsigned)', 'n div 2', 'n mod 2', '(select 1)', 'binary s',
    'n and 1', 'n xor 1', '~n', 's collate utf8mb4_bin', 'sysdate()', "json_extract('{}', '$')"]) assert.equal(signature(body), NOT_PRIMITIVE, body);
  for (const body of ["s regexp 'a'", "s rlike 'a'", "date '2020-01-01'"]) assert.equal(signature(body), NOT_EXPRESSION, body);
  assert.equal(NOT_PRIMITIVE, 'Only expressions of primitive types are supported');
  assert.equal(NOT_EXPRESSION, 'Selected fragment must be a valid expression');
  // A whole statement, or part of an expression, is not one.
  const text = line('n * 2 + 1');
  assert.throws(() => prepareExtractRoutine(text, { start: lead.length, end: text.length - 1 }), { message: NOT_EXPRESSION });
  assert.throws(() => prepareExtractRoutine(text, { start: lead.length + 9, end: lead.length + 16 }), { message: NOT_EXPRESSION });
});

test('columns become parameters once, in the order they are first written', () => {
  assert.equal(signature('n + length(s)'), '(n int, s varchar) returns int');
  assert.equal(signature('n + n'), '(n int) returns int');
  assert.equal(signature('t.n + 1'), '(n int) returns int');
  // A column that no table here has stays in the routine as written.
  assert.equal(signature('price * 2'), '() returns int');
  // Spaces around the selection don't count.
  const text = line('n * 2'), start = lead.length + 6;
  assert.equal(routineSignature(prepareExtractRoutine(text, { start, end: start + 7 }).plan), `create function ${DEFAULT_NAME}(n int) returns int`);
});

test('columns of the catalog have their own types; other schemas are left alone', () => {
  const columnType = ({ schema, table, column }) => schema === undefined && table === 'lamps' && { watts: 'int(11)', label: 'varchar(80)' }[column];
  const text = `${lead}select watts * 2, concat(label, '!'), l.watts from lamps l;\n`, at = part => { const start = text.indexOf(part); return { start, end: start + part.length }; };
  assert.equal(routineSignature(prepareExtractRoutine(text, at('watts * 2'), { columnType }).plan), `create function ${DEFAULT_NAME}(watts int(11)) returns int(11)`);
  assert.equal(routineSignature(prepareExtractRoutine(text, at("concat(label, '!')"), { columnType }).plan), `create function ${DEFAULT_NAME}(label varchar(80)) returns varchar`);
  assert.equal(routineSignature(prepareExtractRoutine(text, at('watts * 2')).plan), `create function ${DEFAULT_NAME}() returns int`);
  const other = `${lead}select watts * 2 from shop.lamps, items;\n`, start = other.indexOf('watts');
  assert.equal(routineSignature(prepareExtractRoutine(other, { start, end: start + 9 }, { columnType }).plan), `create function ${DEFAULT_NAME}() returns int`);
});

test('at the caret the expressions around it are offered, the smallest first', () => {
  const text = `${lead}select n * 2 + 1 from (select 2 as n) t;\n`, at = lead.length + 7;
  const { choices } = prepareExtractRoutine(text, { start: at, end: at });
  assert.deepEqual(choices.map(item => item.label), ['n', 'n * 2', 'n * 2 + 1']);
  assert.deepEqual(choices.map(item => text.slice(item.start, item.end)), ['n', 'n * 2', 'n * 2 + 1']);
  assert.equal(routineSignature(choices[2].plan()), `create function ${DEFAULT_NAME}(n int) returns int`);
  // One expression there is taken at once.
  const one = `${lead}select 3;\n`;
  assert.equal(prepareExtractRoutine(one, { start: one.length - 3, end: one.length - 3 }).plan.expression, '3');
  assert.throws(() => prepareExtractRoutine(one, { start: 0, end: 0 }), { message: NOT_EXPRESSION });
});

test('the routine goes above the statement and the call takes the place of the expression', () => {
  const three = `${lead}SELECT 3;\n`, at = three.indexOf('3;');
  const first = extractRoutineEdits(prepareExtractRoutine(three, { start: at, end: at + 1 }).plan, { name: 'seven', parameters: [] });
  const after = applied(three, first.edits);
  assert.equal(after, `${lead}create function seven() returns int\nbegin\n    return 3;\nend;\n\nSELECT seven();\n`);
  assert.equal(after.slice(first.call.start, first.call.end), 'seven()');

  const text = `${lead}select n + length(s) from (select 2 as n, 'a' as s) t;\n`, start = text.indexOf('n + length(s)');
  const { plan } = prepareExtractRoutine(text, { start, end: start + 13 });
  assert.equal(plan.name, DEFAULT_NAME);
  // Moved up, s comes first in the signature and in the call.
  const second = extractRoutineEdits(plan, { name: 'f2', parameters: [plan.parameters[1], plan.parameters[0]] });
  const done = applied(text, second.edits);
  assert.equal(done, `${lead}create function f2(s varchar, n int) returns int\nbegin\n    return n + length(s);\nend;\n\nselect f2(s, n) from (select 2 as n, 'a' as s) t;\n`);
  assert.equal(done.slice(second.call.start, second.call.end), 'f2(s, n)');
  // A parameter with another name is written so in the routine; the call keeps the column. Windows line ends stay.
  const renamed = extractRoutineEdits(plan, { name: DEFAULT_NAME, parameters: [{ ...plan.parameters[0], name: 'm' }, plan.parameters[1]], eol: '\r\n' });
  assert.equal(renamed.edits[0].text, `create function ${DEFAULT_NAME}(m int, s varchar) returns int\r\nbegin\r\n    return m + length(s);\r\nend;\r\n\r\n`);
  assert.equal(renamed.edits[1].text, `${DEFAULT_NAME}(n, s)`);
});

test('names that MySQL would not read bare are quoted', () => {
  const text = `${lead}select 3;\n`, at = text.indexOf('3;'), { plan } = prepareExtractRoutine(text, { start: at, end: at + 1 });
  assert.equal(routineSignature(plan, { name: 'my fn' }), 'create function `my fn`() returns int');
  assert.equal(routineSignature(plan, { name: 'select' }), 'create function `select`() returns int');
  assert.equal(routineSignature(plan, { name: '' }), 'create function ``() returns int');
});

test('the bodies of stored programs are not taken apart', () => {
  const text = `${lead}create procedure p() begin select 1 + 2; end;\nselect 4;\n`, at = text.indexOf('1 + 2');
  assert.throws(() => prepareExtractRoutine(text, { start: at, end: at + 5 }), { message: NOT_EXPRESSION });
  const four = text.indexOf('4;');
  assert.equal(prepareExtractRoutine(text, { start: four, end: four + 1 }).plan.insertAt, text.indexOf('select 4'));
});

test('expressions of other clauses and statements', () => {
  const text = `${lead}update lamps set watts = watts + 1 where label = 'x' order by watts desc;\n`;
  const columnType = ({ table, column }) => table === 'lamps' && { watts: 'int', label: 'varchar(80)' }[column];
  const at = part => { const start = text.indexOf(part); return { start, end: start + part.length }; };
  assert.equal(routineSignature(prepareExtractRoutine(text, at('watts + 1'), { columnType }).plan), `create function ${DEFAULT_NAME}(watts int) returns int`);
  assert.equal(routineSignature(prepareExtractRoutine(text, at("label = 'x'"), { columnType }).plan), `create function ${DEFAULT_NAME}(label varchar(80)) returns tinyint`);
  const joined = `${lead}select a.n + b.n from (select 1 as n) a join (select 2.5 as n) b on a.n = b.n group by a.n;\n`, start = joined.indexOf('a.n + b.n');
  const { plan } = prepareExtractRoutine(joined, { start, end: start + 9 });
  assert.deepEqual(plan.parameters.map(item => [item.name, item.type, item.argument]), [['n', 'int', 'a.n'], ['n', 'decimal', 'b.n']]);
  // An argument of a call is an expression of its own; a number column of the catalog counts as a number.
  const inside = line('if(n > 1, n, 0)'), inner = inside.indexOf('n > 1');
  assert.equal(routineSignature(prepareExtractRoutine(inside, { start: inner, end: inner + 5 }).plan), `create function ${DEFAULT_NAME}(n int) returns tinyint`);
  const priced = `${lead}select price * 2 from lamps;\n`, from = priced.indexOf('price');
  assert.equal(routineSignature(prepareExtractRoutine(priced, { start: from, end: from + 9 }, { columnType: () => 'double unsigned' }).plan), `create function ${DEFAULT_NAME}(price double unsigned) returns double unsigned`);
});
