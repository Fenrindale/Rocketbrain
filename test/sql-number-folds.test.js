'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { sqlNumberFolds } = require('../src/db/sql-number-folds');
const { registerDefaultFolds } = require('../src/java/default-folds-vscode');

test('SQL folds group the original decimal and hexadecimal digits at UTF-16 offsets', () => {
  const text = "select -123456, 12345, 0000123, +123456789012345678901,\r\n'🪐', 0xabcdef, 0x12345678, 0XCAFEBABE, 0b10101010, 123456::int";
  const rows = sqlNumberFolds(text, 'generic');
  assert.deepEqual(rows.map(r => [text.split('\r\n')[r.startLine].slice(r.startCharacter, r.endCharacter), r.placeholder]), [
    ['123456', '123_456'], ['0000123', '0_000_123'], ['123456789012345678901', '123_456_789_012_345_678_901'],
    ['0xabcdef', '0xab_cdef'], ['0x12345678', '0x1234_5678'], ['123456', '123_456']
  ]);
  assert.equal(rows[3].startCharacter, 6);
});

test('SQL folds omit parameters, names, fractional and exponential literals, strings, comments and COPY data', () => {
  for (const [dialect, text] of [
    ['generic', '123456., .123456, 123456.0, 123456e7, 1e123456, 123456_7, 123_456789, 123456x, q123456, :123456, ?123456, $123456'],
    ['postgresql', "select $txt$123456$txt$, E'123456', \"123456\", /* 123456 */ '123456' -- 123456"],
    ['postgresql', 'copy books from stdin;\n123456\n\\.\n'],
    ['mysql', "select `123456`, '123456', 'a\\'123456' # 123456"],
    ['sqlserver', 'select [123456], @n123456'],
    ['oracle', "select q'[123456]' from dual"],
    ['sqlite', "select 123456, 'unfinished"]
  ]) assert.deepEqual(sqlNumberFolds(text, dialect), [], text);
  assert.deepEqual(sqlNumberFolds('123456 ' + ' '.repeat(256 * 1024)), []);
  assert.equal(sqlNumberFolds('123456,'.repeat(2300)).length, 2000);
});

test('SQL folds only read the document and its dialect and modes when enabled', () => {
  let reads = 0, modes = 0;
  const doc = { uri: 'file:///test.sql', version: 42, languageId: 'sql', getText() { reads++; return "select 'x\\', 123456;"; } };
  const workspace = { textDocuments: [doc], getConfiguration: () => ({ get: () => false }) };
  const api = registerDefaultFolds({ subscriptions: [] }, { workspace, commands: { registerCommand() {} } });
  api.setSqlContext({ dialectOf: () => 'mysql', modesOf: () => { modes++; return ['NO_BACKSLASH_ESCAPES']; } });
  assert.deepEqual(api.answer(doc.uri), { version: 42, folds: [] });
  assert.deepEqual([reads, modes], [0, 0]);
  assert.deepEqual(api.answer(doc.uri, { numericUnderscores: true }).folds.map(r => r.placeholder), ['123_456']);
  assert.deepEqual([reads, modes], [1, 1]);
});
