'use strict';

// Custom Number Formats and Custom Date/Time Formats of Settings > Database > Data Editor and Viewer.
// The numbers and dates here are those a table showed in DataGrip 2026.3 with the same settings.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { formatSample, formattedNumber, formattedTime, gridFormats, numberPattern, timePattern } = require('../src/db/grid-formats');
const { temporalColumns } = require('../src/db/result-analysis');

const formats = values => gridFormats((name, usual) => Object.hasOwn(values, name) ? values[name] : usual);
const numbers = values => { const { number } = formats(values); return value => formattedNumber(number, value); };
const times = (kind, pattern) => { const name = { datetime: 'dateTimePattern', datetimeZone: 'dateTimeZonePattern', time: 'timePattern', timeZone: 'timeZonePattern', date: 'datePattern' }[kind];
  const format = formats({ [name + 'Enabled']: true, [name]: pattern })[kind]; return value => formattedTime(format, value); };

test('the default page leaves every value as it comes', () => {
  assert.equal(formats({}), undefined);
  assert.equal(formats({ groupingSeparator: ',', numberPattern: '#,##0', datePattern: 'dd.MM.yy' }), undefined, 'a value behind a clear box is not used');
  assert.equal(formats({ groupingSeparatorEnabled: true }), undefined, 'there is no separator to draw');
  assert.equal(formats({ numberPatternEnabled: true }), undefined);
});

test('separators change the look of whole and decimal numbers and keep all their digits', () => {
  const comma = numbers({ groupingSeparatorEnabled: true, groupingSeparator: ',' });
  assert.deepEqual(['1234567', '1234567.8900', 123456789.123, '-1234.5', '-123', '0', '12345678901234567890.10', ''].map(comma),
    ['1,234,567', '1,234,567.8900', '123,456,789.123', '-1,234.5', '-123', '0', '12,345,678,901,234,567,890.10', undefined]);
  const german = numbers({ decimalSeparator: ',', groupingSeparatorEnabled: true, groupingSeparator: '.' });
  assert.deepEqual(['1234567.8900', '-0.5000', '7'].map(german), ['1.234.567,8900', '-0,5000', '7']);
  assert.equal(numbers({ decimalSeparator: ',' })('1234567.89'), '1234567,89');
  assert.equal(numbers({ groupingSeparatorEnabled: true, groupingSeparator: '$&' })('1234'), '1$234', 'one character, and it is no pattern of a replacement');
});

test('an exponent is written out, and infinity and NaN have the words of the page', () => {
  const plain = numbers({ infinity: '\u221e', nan: 'none' });
  assert.deepEqual([1.234e-6, '1.234E-6', '1.5e3', '1e21', '-2.5E+2', Infinity, '-Infinity', 'inf', 'NaN'].map(plain),
    ['0.000001234', '0.000001234', '1500', '1000000000000000000000', '-250', '\u221e', '-\u221e', '\u221e', 'none']);
  assert.deepEqual(['abc', '1,5', '0x10', '--1', '1e9999', '.'].map(plain), Array(6).fill(undefined), 'what is no number stays as it is');
});

test('a number pattern sets groups and the text around a number, not its decimal digits', () => {
  const pattern = (numberPattern, rest = {}) => numbers({ numberPatternEnabled: true, numberPattern, ...rest });
  assert.deepEqual(['1234567', '1234.5', '-0.5000'].map(pattern('0.000')), ['1234567', '1234.5', '-0.5000'], 'no groups in the pattern');
  assert.deepEqual(['1234567', '1234.5'].map(pattern('#,##0.0')), ['1,234,567', '1,234.5'], 'groups though Grouping separator is off');
  assert.deepEqual(['1234567', '1234.5'].map(pattern("#,###0.0'u'")), ['123,4567u', '1234.5u']);
  assert.equal(pattern('0', { groupingSeparatorEnabled: true, groupingSeparator: ',' })('1234567'), '1234567', 'the pattern decides about the groups');
  const german = { decimalSeparator: ',', groupingSeparatorEnabled: true, groupingSeparator: '.' };
  assert.equal(pattern('#.##0,00', german)('1234567.8900'), '1.234.567,8900');
  assert.equal(formats({ numberPatternEnabled: true, numberPattern: '#,##0.00', ...german }), undefined, 'a wrong pattern leaves the numbers alone');
  assert.deepEqual(['7', '-7'].map(pattern("$0;($0)")), ['$7', '($7)']);
  assert.deepEqual(['0.256', '12', '0.00005', '-1.5'].map(pattern('0%')), ['25.6%', '1200%', '0.005%', '-150%']);
  assert.deepEqual(['0.5', '12', '0'].map(pattern('#.00')), ['.5', '12', '0'], '# shows no zero before the point');
  assert.equal(pattern('0000')('12'), '0012');
  assert.equal(pattern("''0")('5'), "'5");
});

test('a pattern that cannot be read says so', () => {
  for (const wrong of ['0.0.0', '#0#', '0.#0', '#,##0,', 'abc', "0'a", '0a0', '0E0', '#'.repeat(101)]) assert.throws(() => numberPattern(wrong, '.', ','), /^Error: Invalid pattern: ./u, wrong);
  for (const wrong of ['', '   ', 'YYYY-MM-dd', 'yyyy-MM-dd I', "HH 'h", 'SSSSSSSSSS', 'XXXX', 'y'.repeat(101)]) assert.throws(() => timePattern(wrong), /^Error: Invalid pattern: ./u, wrong);
  assert.throws(() => timePattern('YYYY'), /Use y for the year/u);
});

test('dates and times take the patterns of their own kind', () => {
  assert.equal(times('date', 'dd.MM.yy')('2026-03-04'), '04.03.26');
  assert.equal(times('time', 'HH.mm')('13:05:09'), '13.05');
  assert.equal(times('datetime', 'dd/MM/yyyy HH:mm')('2026-03-04 13:05:09'), '04/03/2026 13:05');
  assert.equal(times('datetime', "EEE, d MMMM yyyy 'at' h:mm a")('2026-03-04T00:05:09'), 'Wed, 4 March 2026 at 12:05 AM');
  assert.equal(times('datetime', 'D HH:mm:ss.SSS')('2026-12-31 13:05:09.123456'), '365 13:05:09.123');
  assert.equal(times('date', 'D')('0050-02-01'), '32', 'a year below 100 is itself');
  assert.equal(times('datetimeZone', 'yyyy-MM-dd HH:mm:ss Z')('2026-03-04 13:05:09+09'), '2026-03-04 13:05:09 +0900');
  assert.equal(times('datetimeZone', 'HH:mm XXX')('2026-03-04 13:05:09Z'), '13:05 Z');
  assert.equal(times('timeZone', 'HH:mm xxx')('13:05:09-03:30'), '13:05 -03:30');
  assert.equal(formats({ datePatternEnabled: true, datePattern: 'dd I' }), undefined, 'a wrong pattern leaves the dates alone');
});

test('a value without the asked part, or that is no date, stays as it is', () => {
  const date = times('date', 'dd.MM.yy');
  assert.deepEqual(['0000-00-00', '2026-02-30', '2026-13-01', 'infinity', '', '2026-3-4'].map(date), Array(6).fill(undefined));
  assert.deepEqual(['100:00:00', '-01:00:00', '24:00:00'].map(times('time', 'HH')), Array(3).fill(undefined));
  assert.equal(times('time', 'yyyy HH')('13:05:09'), undefined);
  assert.equal(times('datetime', 'HH Z')('2026-03-04 13:05:09'), undefined, 'the server named no time zone');
});

test('the sample beside a pattern follows the page', () => {
  const sample = (pattern, more) => formatSample({ kind: 'number', pattern, decimal: '.', group: '', ...more });
  assert.deepEqual(sample('#,##0.00'), { text: '123,456,789.12' });
  assert.deepEqual(sample('0.0000'), { text: '123456789.1230' });
  assert.deepEqual(sample('#.##0,00', { decimal: ',', group: '.' }), { text: '123.456.789,12' });
  assert.deepEqual(sample('', { group: ',' }), { text: '123,456,789.123' });
  assert.match(sample('#,##0.00', { decimal: ',', group: '.' }).problem, /^Invalid pattern: there are several decimal|^Invalid pattern: /u);
  const now = new Date(2026, 2, 4, 13, 5, 9, 7);
  assert.deepEqual(formatSample({ kind: 'date', pattern: 'dd.MM.yy' }, now), { text: '04.03.26' });
  assert.deepEqual(formatSample({ kind: 'datetime', pattern: 'yyyy-MM-dd HH:mm:ss.SSS' }, now), { text: '2026-03-04 13:05:09.007' });
  assert.match(formatSample({ kind: 'timeZone', pattern: 'HH:mm Z' }, now).text, /^13:05 [+-]\d{4}$/u);
  assert.match(formatSample({ kind: 'date', pattern: 'HH' }, now).problem, /a date does not have/u);
  assert.match(formatSample({ kind: 'date', pattern: 'yyyy I' }, now).problem, /the letter I has no meaning/u);
  assert.match(formatSample({ kind: 'other', pattern: 'y' }).problem, /unknown/u);
  assert.match(formatSample().problem, /no text/u);
});

test('the kind of a date column comes from its type by name, then by number', () => {
  const result = { columns: ['a', 'b', 'c', 'd', 'e', 'f'], rows: [], fields: [{ type: 10 }, { type: 11 }, { type: 12 }, { type: 7 }, { type: 253 }, { type: 13 }] };
  assert.deepEqual(temporalColumns(result), { 0: 'date', 1: 'time', 2: 'datetime', 3: 'datetime' });
  const named = ['date', 'time(3)', 'timestamp(6)', 'timestamptz', 'timestamp with time zone', 'time with time zone', 'TIMESTAMP(6) WITH LOCAL TIME ZONE', 'datetimeoffset(7)',
    'datetime2', 'timestamp without time zone', 'timetz', 'varchar(20)', 'interval', 'daterange'];
  assert.deepEqual(Object.values(temporalColumns({ columns: named, rows: [], edit: { columns: named.map(type => ({ type })) } })),
    ['date', 'time', 'datetime', 'datetimeZone', 'datetimeZone', 'timeZone', 'datetimeZone', 'datetimeZone', 'datetime', 'datetime', 'timeZone']);
  assert.deepEqual(temporalColumns({ columns: ['a', 'b', 'c'], rows: [], fields: [{ type: 'timestamptz', jdbcType: 93 }, { jdbcType: 91 }, { type: 'x', jdbcType: 2014 }] }),
    { 0: 'datetimeZone', 1: 'date', 2: 'datetimeZone' });
  assert.deepEqual(temporalColumns({ columns: ['a'], rows: [['2026-03-04']] }), {}, 'a text that looks like a date is text');
});

test('the page of the grid draws with the same two functions', () => {
  const page = fs.readFileSync(path.join(__dirname, '../src/ui/results.js'), 'utf8');
  for (const own of [formattedNumber, formattedTime]) {
    assert.ok(page.includes(own.toString().split('\n').map(line => line && '  ' + line).join('\n')), own.name + ' of src/ui/results.js differs from src/db/grid-formats.js');
  }
});
