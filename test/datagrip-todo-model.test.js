'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { DEFAULT_PATTERNS, normalizePatterns, normalizeFilters, safePattern, scanTodoText } =
  require('../src/db/todo-model');

test('TODO scans SQL comments and ignores quoted SQL text and ordinary code', () => {
  const rows = scanTodoText("SELECT '-- TODO fake'; -- TODO real\n/* FIXME join order */ SELECT 1;\nSELECT 1--2;",
    'query.sql', DEFAULT_PATTERNS);
  assert.deepEqual(rows.map(row => [row.line, row.patternId, row.text]), [
    [1, 'todo', 'TODO real'], [2, 'fixme', 'FIXME join order']
  ]);
  assert.deepEqual(['a.pks', 'B.TRG', 'c.vw', 'd.pkbx'].map(name => scanTodoText('SELECT TODO -- TODO real', name, DEFAULT_PATTERNS)[0].column), [16, 16, 16, 8]);
});

test('TODO does not mistake a line inside a multiline SQL string for a comment', () => {
  const rows = scanTodoText("SELECT 'first line\n-- TODO inside string\nlast line';\n-- TODO outside string",
    'query.sql', DEFAULT_PATTERNS);
  assert.deepEqual(rows.map(row => row.text), ['TODO outside string']);
});

test('TODO recognizes MySQL hash comments without scanning hashes inside SQL strings', () => {
  const rows = scanTodoText("SELECT '# TODO string'; # FIXME server query\n# TODO index",
    'mysql.sql', DEFAULT_PATTERNS);
  assert.deepEqual(rows.map(row => row.text), ['FIXME server query', 'TODO index']);
});

test('TODO pattern and named filter settings reject duplicates, stale ids and unsafe regular expressions', () => {
  const patterns = normalizePatterns([...DEFAULT_PATTERNS,
    { id: 'optimize', pattern: '\\bOPTIMIZE\\b.*', icon: 'star', caseSensitive: true }]);
  assert.deepEqual(normalizeFilters([{ name: 'Optimization', patterns: ['optimize'] }], patterns),
    [{ name: 'Optimization', patterns: ['optimize'] }]);
  assert.throws(() => normalizeFilters([{ name: 'Optimization', patterns: ['missing'] }], patterns));
  assert.throws(() => normalizePatterns([patterns[0], patterns[0]]));
  assert.equal(safePattern('(a+)+$'), false);
  assert.equal(safePattern('a?a?a?a?b'), false, 'adjacent optional atoms must be bounded');
  assert.equal(safePattern('a?b'), true, 'one optional atom remains available');
  assert.equal(safePattern('('), false);
});

test('TODO respects pattern case and filter selection and includes an indented comment continuation', () => {
  const patterns = [...DEFAULT_PATTERNS,
    { id: 'optimize', pattern: '\\bOPTIMIZE\\b.*', icon: 'star', caseSensitive: true }];
  const text = '-- optimize lower\n-- OPTIMIZE plan\n--    Check index\n-- TODO follow-up';
  const rows = scanTodoText(text, 'table.sql', patterns,
    { filterPatternIds: new Set(['optimize']) });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].text, 'OPTIMIZE plan\nCheck index');
  assert.equal(scanTodoText(text, 'table.sql', patterns, { multiline: false }).length, 2);
});

test('TODO searches only comments in supported attached source formats', () => {
  assert.deepEqual(scanTodoText('const x = "// TODO string"; // TODO code', 'page.js', DEFAULT_PATTERNS)
    .map(row => row.text), ['TODO code']);
  assert.deepEqual(scanTodoText('<!-- FIXME docs -->', 'README.md', DEFAULT_PATTERNS)
    .map(row => row.text), ['FIXME docs']);
  // A text without comments is all words, as IntelliJ IDEA has it.
  assert.deepEqual(scanTodoText('TODO plain text', 'notes.txt', DEFAULT_PATTERNS).map(row => row.text), ['TODO plain text']);
  assert.deepEqual(scanTodoText('TODO plain text', 'notes.bin', DEFAULT_PATTERNS), []);
});
