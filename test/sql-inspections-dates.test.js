'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { SqlModel } = require('../src/inspections/sql');
const { SqlDtInspection } = require('../src/inspections/sql/dates');
const { checkFor } = require('../src/inspections/sql/report');
const { marked, unmarked } = require('./helpers/sql-inspection-cases');

// What src/inspections/sql/dates.js finds. The marks « » stand around every number it reports. Every place was seen in the original DataGrip; where ours says less on purpose, the last test tells why.

const ALL = ['mysql', 'mariadb', 'oracle', 'h2'], MYSQL = ['mysql', 'mariadb'];
/** The problems of one value. */
function told(dialect, value) {
  const { text } = unmarked(`select ${value}${dialect === 'oracle' ? ' from dual' : ''};`), model = new SqlModel(text, { dialect }), found = []; assert.ok(model.statements.every(statement => statement.tree), `not understood: ${text}`);
  if (SqlDtInspection.dialects.includes(dialect)) SqlDtInspection.check(checkFor('SqlDtInspection', model, {}, found)); return { found, code: marked(text, found.map(problem => [problem.start, problem.end])).replace(/^select | from dual;$|;$/gu, '') };
}
function cases(title, list) { test(title, async t => { for (const [dialects, ...values] of list) for (const dialect of dialects) for (const value of values) await t.test(`${dialect}: ${value}`, () => { const { found, code } = told(dialect, value); assert.equal(code, value); for (const problem of found) { assert.match(problem.message, /^\S.*\.$/u); assert.equal(problem.shown, undefined); } }); }); }

cases('dates', [
  [ALL, "date '2024-«13»-01'", "date '2024-«00»-01'", "date '2024-04-«31»'", "date '2024-01-«00»'", "date '2024-«13»-«32»'", "date '2024-12-31'", "date '2024-2-3'", "date '2024-2-«30»'", "date '2024-02'", "date ''"],
  [ALL, "date '2024-02-29'", "date '2023-02-«29»'", "date '1900-02-«29»'", "date '2000-02-29'", "date '0000-02-29'"],
  [ALL, ...[31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31].flatMap((length, at) => [`date '2024-${at + 1}-${length}'`, `date '2024-${at + 1}-«${length + 1}»'`])],
  // The numbers count in their order, whatever stands between and behind them.
  [ALL, "date '2024/02/«30»'", "date '2024 «13» 28'", "date '  2024-02-«30»  '", "date '2024-02-«30» 25:00:00'", "date '12/«31»/«2024»'", "date '30-FEB-«2024»'"],
  [ALL, "{d '2024-02-«30»'}", "date N'2024-02-«30»'"], [MYSQL, 'date "2024-02-«30»"'], [['oracle'], "date q'[2024-02-«30»]'", "date '2024.02.«30»'"], [['h2'], "date '2024.02.«30»'"],
  [MYSQL, "date '«12024»-01-01'", "date '9999-01-01'", "date '«10000»-01-01'", "date '-9999-01-01'", "date '-«10000»-01-01'"], [['oracle'], "date '«12024»-01-01'", "date '«-4713»-01-01'", "date '-4712-01-01'"], [['h2'], "date '12024-01-01'", "date '-10000-01-01'"],
  // One number: a whole date for MySQL, a year for Oracle.
  [MYSQL, "date '20240229'", "date '202302«29»'", "date '24«13»01'", "date '«2024»'"], [['oracle'], "date '«20240229»'", "date '2024'"], [['h2'], "date '20240230'"]
]);
cases('times', [
  [ALL, "time '10:«60»:00'", "time '10:00:«60»'", "time '10:«60»'", "time '10:59:59'", "time '10'", "time '9:5:7'", "time '-10:00:00'", "time '10:00:00+25:00'", "{t '10:«61»:00'}"],
  [MYSQL, "time '838:59:59'", "time '«839»:00:00'", "time '1 25:00:00'", "time '1 25:«60»:00'", "time '1 «839»:00:00'", "time '1 «839»'", "time '1059«60»'", "time '10«60»«60»'", "time '«839»0000'", "time '105959'", "time '59'", "time '«60»'", "time '159'", "time '1«60»'", "time '1059'", "time '105«90»'", "time '10600'"],
  [['oracle'], "time '«24»:00:00'", "time '23:59:59.1234567'"], [['h2'], "time '25:00:00'"],
  [MYSQL, "time '10:00:00.123456'", "time '10:00:00.«1234567»'", "time '0:0:0.0000000'", "time '10:00:00,«1234567»'", "time '10:00:00:1234567'", "time '10:00:00.999999'", "time '10:00:00.«1000000»'", "time '«839»:60:00'", "time '10::«60»'", "time '10:00:-60'"], [['oracle', 'h2'], "time '10:00:00,1234567'"], [['oracle'], "time '«24»:«60»:00'", "time '10::60'"], [['h2'], "time '10:00:00.«5»'", "time with time zone '10:«61»:00'"]
]);
cases('dates with a time', [
  // The length of the month does not count here.
  [ALL, "timestamp '2024-02-30 10:00:00'", "timestamp '2024-02-«32» 10:00:00'", "timestamp '2024-«13»-10 10:«60»:«60»'", "timestamp '2024-02-10'", "timestamp '2024-02-10 10:00:00 +25:00'", "timestamp '2024-02-10 10:00:00 Europe/Berlin'", "timestamp '2024/02/10 10:«60»:00'", "timestamp 'now'", "{ts '2024-«13»-10 10:00:00'}"],
  [[...MYSQL, 'oracle'], "timestamp '2024-02-10 «24»:00:00'", "timestamp '2024-02-10T«25»:00:00'", "timestamp '2024-02-10 10:«60»'"], [['h2'], "timestamp '2024-02-10 24:00:00'", "timestamp '2024-02-10T25:61:00'", "timestamp '2024-02-10 10:60'", "timestamp with time zone '2024-«13»-10 10:00:00'"],
  [MYSQL, "timestamp '2024-02-10 10:00:00.«1234567»'", "timestamp '2024-02-10,25:00:00'", "timestamp '2024021010«60»00'", "timestamp '202402101000«60»'", "timestamp '20240210100000'", "timestamp '240210100000'", "timestamp '2402101000«60»'", "timestamp '2024-02-10 «24»:«60»:00'"],
  [['oracle'], "timestamp '2024-02-10 10:00:00.999999999'", "timestamp '2024-02-10 10:00:00.«1000000000»'", "timestamp '2024-02-10 10:00:00.«1234567890»'", "timestamp '2024-02-10,«25»:00:00'", "timestamp '«20240210100000»'"], [['h2'], "timestamp '2024-02-10 10:00:00.1234567890'"]
]);
cases('what is no literal of these types, or gets its numbers later', [
  [ALL, "date '&day'", "date '${day}'", "date ':day'", "date '2024-02-%'", "'2024-02-30'", "cast('2024-02-30' as date)", "interval '61' minute"], [['postgresql'], "date '2024-02-30'", "timestamp '2024-13-01 25:00:00'"], [['sqlserver', 'sqlite'], "'2024-02-30'"]
]);

test('the messages name the number and what may stand there', () => {
  for (const [dialect, value, message] of [
    ['oracle', "date '2024-13-01'", 'There is no month 13: a date is written as year-month-day.'], ['oracle', "date '2024-04-31'", 'There is no day 31 in this month.'], ['oracle', "date '2024-01-32'", 'There is no day 32 in a month.'], ['oracle', "date '-5000-01-01'", 'The year -5000 is not between -4712 and 9999.'],
    ['oracle', "time '24:00:00'", 'The hours go up to 23, not to 24.'], ['mysql', "time '900:00:00'", 'The hours go up to 838, not to 900.'], ['mysql', "time '1 900:00:00'", 'The hours go up to 814, not to 900.'], ['h2', "time '10:60:00'", 'There is no minute 60.'], ['h2', "time '10:00:60'", 'There is no second 60.']
  ]) assert.deepEqual(told(dialect, value).found.map(problem => problem.message), [message]);
});
test('ours stays quiet where the original marks a right number or guesses', () => {
  // MySQL takes points between the numbers, and a time with its date; the date of a joined moment the original reads at the wrong digits.
  for (const value of ["date '2024.02.28'", "time '2024-02-10 10:00:00'", "timestamp '2024.02.10 10:00:00'", "timestamp '20240210'", "timestamp '20240232100000'"]) assert.deepEqual(told('mysql', value).found, []);
  // A part that is put in later leaves the other numbers in an unknown order.
  for (const dialect of ALL) for (const value of ["date '2024-&m-30'", "date '2024-13-%'"]) assert.deepEqual(told(dialect, value).found, []);
});
test('escapes and line ends keep the places', () => {
  for (const value of ["date '2024-«13»-''1'", "date '2024\\-«13»-01'"]) assert.equal(told('mysql', value).code, value); assert.equal(told('h2', "1,\r\n  date '2024-«13»-01'").code, "1,\r\n  date '2024-«13»-01'");
});
