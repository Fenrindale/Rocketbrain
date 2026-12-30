'use strict';

// The named formats of delimited text (src/db/csv-formats.js): what the setting holds, how rows are written and read, the extractors that
// are made of them, and that the workbench (desktop/workbench/rocketbrainCsvFormats.ts) goes by the same rules.

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const { SETTING, STANDARD, extensionOf, fieldText, formatReader, formatsOf, isUsual, readFormats, rowText } = require('../src/db/csv-formats');
const { createExtractor, listExtractors } = require('../src/db/result-extract');
const { delimitedReader, readerOf } = require('../src/db/data-transfer');

const usual = STANDARD[0], made = (more = {}, id = 'format-one') => ({ ...structuredClone(usual), id, name: 'One', ...more });
const read = (text, format, size = text.length || 1) => { const reader = formatReader(format), rows = []; for (let at = 0; at < text.length; at += size) rows.push(...reader.push(text.slice(at, at + size))); rows.push(...reader.end()); return rows; };

let workbench; const page = async () => {
  if (!workbench) {
    const stub = { name: 'code-oss', setup(build) { build.onResolve({ filter: /^\.\.\/\.\.\// }, () => ({ path: 'all', namespace: 'code-oss' })); build.onLoad({ filter: /.*/, namespace: 'code-oss' }, () => ({ contents: 'export const ConfigurationTarget = { USER: 2 }; export const CommandsRegistry = { registerCommand: () => ({ dispose() {} }) }; export const MenuRegistry = {};', loader: 'js' })); } };
    const { outputFiles: [{ text }] } = await esbuild.build({ entryPoints: [path.join(__dirname, '../desktop/workbench/rocketbrainCsvFormats.ts')], bundle: true, write: false, format: 'cjs', platform: 'node', plugins: [stub], logLevel: 'silent' });
    workbench = { exports: {} }; new Function('module', 'exports', text)(workbench, workbench.exports);
  }
  return workbench.exports;
};

const odd = [undefined, null, 'x', {}, [], [null, 7, { id: 'csv' }, { id: 'other', name: 'Other' }, { id: 'format-', name: 'x' }],
  [{ id: 'csv', name: ' Mine ', valueSeparator: ';', nullText: null }, { id: 'csv', name: 'Twice' }, { id: 'format-a1', name: 'New', valueSeparator: '', rowSeparator: 'x'.repeat(21), nullText: '\\N', prefix: '[', suffix: ']', quotes: [{ left: '<', right: '>' }, { left: '' }, { left: "'", right: "'", escape: '\\' }], quoteValues: 'always', trim: 'yes', header: { valueSeparator: ' ', quotes: [] }, rowHeader: true }],
  [{ id: 'tsv', name: 'Tabs', header: {}, quoteValues: 'sometimes', rowHeader: 1 }, { id: 'format-b', name: 'a\0b' }, { id: 'format-c', name: 'C', header: 'x', prefix: 7, quotes: 'none' }]];

test('the setting is read with care, and without a usable format there are the four of the start', () => {
  for (const value of odd.slice(0, 6)) assert.equal(readFormats(value), STANDARD);
  const [own, added] = readFormats(odd[6]); assert.equal(readFormats(odd[6]).length, 2);
  assert.deepEqual([own.name, own.valueSeparator, own.nullText, own.quotes.length], ['Mine', ';', undefined, 2]);
  assert.deepEqual(added, { id: 'format-a1', name: 'New', valueSeparator: ',', rowSeparator: '\n', nullText: '\\N', prefix: '[', suffix: ']', quotes: [{ left: '<', right: '>', escape: '' }, { left: "'", right: "'", escape: '\\' }], quoteValues: 'always', trim: false,
    header: { valueSeparator: ' ', rowSeparator: '\n', nullText: '\\N', prefix: '', suffix: '', quotes: [], quoteValues: 'needed', trim: false }, rowHeader: true });
  const [tabs, other] = readFormats(odd[7]); assert.deepEqual([tabs.valueSeparator, tabs.header.valueSeparator, tabs.quoteValues, 'rowHeader' in tabs, other.id, 'header' in other, other.quotes.length], ['\t', '\t', 'needed', false, 'format-c', false, 2]);
  assert.equal(formatsOf(undefined), STANDARD); assert.equal(formatsOf({ workspace: { getConfiguration: section => ({ get: key => `${section}.${key}` === SETTING ? odd[7] : undefined }) } }).length, 2);
  assert.deepEqual(STANDARD.map(format => [isUsual(format), isUsual({ ...format, name: 'x' }), isUsual({ ...format, trim: true }), isUsual({ ...format, id: 'format-x' }), extensionOf(format)]), [[true, true, false, false, 'csv'], [true, true, false, false, 'tsv'], [true, true, false, false, 'txt'], [true, true, false, false, 'txt']]);
});

test('values get quotes as in the original', () => {
  const row = ['plain', 'a,b', 'say "x"', "it's", 'two\nlines', '', null, ' b '];
  assert.equal(rowText(row, usual), 'plain,"a,b","say ""x""",it\'s,"two\nlines","",, b \n');
  assert.equal(rowText(row, { ...usual, nullText: undefined }), 'plain,"a,b","say ""x""",it\'s,"two\nlines",,, b \n', 'nothing stands for null, and an empty text is empty too');
  assert.equal(rowText([...row, '\\N'], { ...usual, nullText: '\\N' }), 'plain,"a,b","say ""x""",it\'s,"two\nlines",,\\N, b ,"\\N"\n');
  assert.equal(rowText(row, { ...usual, quoteValues: 'always', nullText: 'null' }), '"plain","a,b","say ""x""","it\'s","two\nlines","",null," b "\n');
  assert.equal(rowText(row, { ...usual, quoteValues: 'never' }), 'plain,a,b,say "x",it\'s,two\nlines,,, b \n');
  assert.equal(rowText(row, { ...usual, trim: true }).slice(-4), ',,b\n');
  assert.equal(rowText(row, { ...usual, quotes: [] }), rowText(row, { ...usual, quoteValues: 'never' }), 'without a pair of quotes there is nothing to write');
  // The first pair is written; a quote inside gets the escape, or is doubled.
  assert.equal(fieldText("it's", { ...usual, quotes: [usual.quotes[1], usual.quotes[0]] }), "'it''s'"); assert.equal(fieldText('a"b', { ...usual, quotes: [{ left: '"', right: '"', escape: '\\' }] }), '"a\\"b"'); assert.equal(fieldText('a<b>', { ...usual, quotes: [{ left: '<', right: '>', escape: '' }] }), '<a<<b>>>');
  assert.equal(rowText(['1', 'a|b'], { ...usual, valueSeparator: ' :: ', rowSeparator: '|', prefix: '(', suffix: ')' }), '(1 :: "a|b")|');
});

test('what a format writes it reads again, also in parts of any size', () => {
  const rows = [['id', 'text', 'more'], ['1', 'a,b;c\td|e', 'say "x"'], ['2', '', null], ['3', "it's\r\ntwo", '\\N'], ['4', ' b ', 'x'], [null, null, null]];
  const formats = [usual, ...STANDARD.slice(1), made({ nullText: '\\N' }), made({ quoteValues: 'always', nullText: 'null' }), made({ valueSeparator: ' :: ', rowSeparator: '\n--\n', prefix: '<row>', suffix: '</row>' }), made({ quotes: [{ left: '<<', right: '>>', escape: '' }] }), made({ prefix: '(', suffix: ')', valueSeparator: ' ' })];
  for (const format of formats) {
    const text = rows.map(row => rowText(row, format)).join('');
    for (const size of [1, 2, 7, text.length]) assert.deepEqual(read(text, format, size), rows, `${JSON.stringify(format)} by ${size}`);
  }
  // An escape is read as what it stands before.
  const escaped = made({ quotes: [{ left: '"', right: '"', escape: '\\' }] }); assert.deepEqual(read(rowText(['a"b', 'c'], escaped), escaped, 1), [['a"b', 'c']]);
});

test('the reader takes every pair of quotes, the ends of lines and what is missing', () => {
  assert.deepEqual(read("'a,b',\"c'd\"\r\n1,2\r3,4", made()), [['a,b', "c'd"], ['1', '2'], ['3', '4']]);
  assert.deepEqual(read('a,b\n\n\n,\nc', made()), [['a', 'b'], [null, null], ['c']], 'an empty line is no row');
  assert.deepEqual(read('a , "b" ,c\n', made({ trim: true })), [['a', 'b', 'c']]); assert.deepEqual(read(' a ,b\n', made()), [[' a ', 'b']]);
  assert.deepEqual(read('a,\n', made({ nullText: undefined })), [['a', '']], 'nothing stands for null'); assert.deepEqual(read('a,\\N,"\\N"\n', made({ nullText: '\\N' })), [['a', null, '\\N']]);
  assert.deepEqual(read('"open, to the end\nof it', made()), [['open, to the end\nof it']]);
  // The header has rules of its own, for the first row alone.
  const headed = made({ prefix: '[', suffix: ']', header: { ...usual, valueSeparator: ';' } }); assert.deepEqual(read('a;b\n[1,2]\n[3,x;y]\n', headed, 3), [['a', 'b'], ['1', '2'], ['3', 'x;y']]);
  const reader = formatReader(made()); reader.push('a, b\n'); reader.end(); assert.equal(reader.padded, true);
});

test('the extractors are made of the formats, and their headers are on where the format says so', () => {
  const ids = [...listExtractors().keys()]; assert.deepEqual(ids.slice(ids.indexOf('csv'), ids.indexOf('csv') + 5), ['csv', 'tsv', 'pipe', 'semicolon', 'csv-groovy']);
  const formats = [STANDARD[1], made({ header: { ...usual, valueSeparator: ';' }, rowHeader: true, valueSeparator: ';', nullText: '-' })], list = listExtractors(formats);
  assert.deepEqual([...list.keys()].filter(id => /^(?:csv|tsv|pipe|semi|format)/.test(id)), ['tsv', 'format-one', 'csv-groovy']); assert.equal(list.get('format-one').label, 'One'); assert.deepEqual(list.get('format-one').on, { columnHeader: true, rowHeader: true });
  const about = { columns: [{ name: 'id' }, { name: 'a;b' }], table: 't' }, write = (id, options) => { const extractor = createExtractor(id, about, { formats, ...options }); return extractor.push([[1, 'x'], [2, null]]) + extractor.end(); };
  assert.equal(write('format-one'), '#;id;"a;b"\n1;1;x\n2;2;-\n'); assert.equal(write('format-one', { columnHeader: false, rowHeader: false }), '1;x\n2;-\n'); assert.equal(write('format-one', { transpose: true }), 'Column;Value (1);Value (2)\nid;1;2\n"a;b";x;-\n'); assert.equal(write('tsv'), '1\tx\n2\t\n');
  for (const id of ['csv', 'pipe', 'format-two', 'constructor']) assert.throws(() => write(id), /Choose a supported data extractor/u, id);
  assert.equal(createExtractor('csv', about).push([[1, '']]), '1,""\n');
});

test('the four are read as before while they are as at first, and by their own rules when they were changed', () => {
  const rows = (options, text) => { const reader = readerOf(options); return [...reader.push(text), ...reader.end()]; }, text = 'a, b \n1,\n';
  const before = delimitedReader({ format: 'csv', trim: true }); assert.deepEqual(rows({}, text), [...before.push(text), ...before.end()]);
  const changed = [{ ...STANDARD[0], nullText: 'b' }]; assert.deepEqual(rows({ format: 'csv', formats: changed }, 'a,b\n'), [['a', null]]); assert.deepEqual(rows({ format: 'csv', formats: changed, trim: true }, text), [['a', null], ['1', '']]);
  // Where the first row is taken for data the rules of the header are left alone.
  const headed = [made({ header: { ...usual, valueSeparator: ';' } })]; assert.deepEqual(rows({ format: 'format-one', formats: headed }, 'a;b\n1,2\n'), [['a', 'b'], ['1', '2']]); assert.deepEqual(rows({ format: 'format-one', formats: headed, header: false }, 'a;b\n1,2\n'), [['a;b'], ['1', '2']]);
});

test('the workbench reads the setting and writes a row as the extension does', async () => {
  const { csvFieldText, csvNewName, csvPreviewText, csvRowText, csvSignOf, csvSignText, csvStandard, readCsvFormats, writeCsvFormats } = await page();
  for (const value of odd) assert.deepEqual(readCsvFormats(value), readFormats(value), JSON.stringify(value));
  assert.deepEqual(csvStandard(), STANDARD); assert.equal(writeCsvFormats(csvStandard()), undefined);
  // What is written is read again as it was, in both places.
  for (const value of odd) { const formats = readFormats(value), kept = JSON.parse(JSON.stringify(writeCsvFormats(formats) ?? null)); assert.deepEqual(readFormats(kept), formats); assert.deepEqual(readCsvFormats(kept), formats); }
  const texts = ['a', 'a,b', 'say "x"', "it's", '', null, ' b ', '\\N', 'x\ny', '<a>'], records = [usual, { ...usual, nullText: undefined }, { ...usual, nullText: '\\N', trim: true }, { ...usual, quoteValues: 'always' }, { ...usual, quoteValues: 'never', prefix: '(', suffix: ')' }, { ...usual, quotes: [] }, { ...usual, quotes: [{ left: '<', right: '>', escape: '\\' }] }];
  for (const record of records) { for (const text of texts) assert.equal(csvFieldText(text, record), fieldText(text, record)); assert.equal(csvRowText(texts, record), rowText(texts, record)); }
  const headed = made({ header: { ...usual }, rowHeader: true, prefix: '[', suffix: ']' }); assert.equal(csvPreviewText(headed, ['a', 'b'], [['1', null]], true), '#,a,b\n[1,1,]\n'); assert.equal(csvPreviewText(usual, ['a', 'b'], [['1', '2']], true), 'a,b\n1,2\n'); assert.equal(csvPreviewText(usual, ['a', 'b'], [['1', '2']], false), '1,2\n');
  const names = [['Newline', '\n'], ['Tab', '\t']]; assert.deepEqual(['\n', '\t', '\r\n', '::', ''].map(sign => csvSignText(sign, names)), ['Newline', 'Tab', '\\r\\n', '::', '']); assert.deepEqual(['Newline', '\\r\\n', '\\t|', '::'].map(text => csvSignOf(text, names)), ['\n', '\r\n', '\t|', '::']);
  assert.deepEqual([csvNewName('TSV', STANDARD), csvNewName('TSV_1', [{ name: 'TSV_1' }, { name: 'TSV_2' }]), csvNewName('mine', [])], ['TSV_1', 'TSV_3', 'mine_1']);
});
