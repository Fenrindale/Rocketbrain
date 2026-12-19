'use strict';

// The three-way merge of src/vcs/merge3.js: chunks, word by word resolution and the base of two added texts.

const assert = require('node:assert/strict');
const test = require('node:test');
const { common, merge3, resolveSimple, resolveWords, commonBase, linesOf } = require('../src/vcs/merge3');

const lines = (...list) => list.map(line => `${line}\n`).join('');
const kinds = merged => merged.chunks.map(chunk => chunk.kind);

test('the common subsequence is a longest one and keeps the order', () => {
  const pairs = common('abcabba'.split(''), 'cbabac'.split(''));
  assert.equal(pairs.length, 4);
  for (let index = 1; index < pairs.length; index++) assert.ok(pairs[index][0] > pairs[index - 1][0] && pairs[index][1] > pairs[index - 1][1]);
  assert.deepEqual(common([], ['x']), []);
  assert.deepEqual(common(['x', 'y'], ['x', 'y']), [[0, 0], [1, 1]]);
});

test('changes of one side are taken, the same change on both sides is taken once, and changes that meet conflict', () => {
  const base = lines('one', 'two', 'three', 'four', 'five');
  const ours = lines('one', 'TWO', 'three', 'four', 'five', 'six');
  const theirs = lines('zero', 'one', 'two', 'three', 'FOUR', 'five', 'six');
  const merged = merge3(base, ours, theirs);
  assert.deepEqual(kinds(merged), ['theirs', 'same', 'ours', 'same', 'theirs', 'same', 'both']);
  assert.equal(merged.conflicts, 0);
  assert.deepEqual(resolveSimple(base, ours, theirs), { text: lines('zero', 'one', 'TWO', 'three', 'FOUR', 'five', 'six'), left: 0 });

  const clash = merge3(base, lines('one', 'two', 'drei', 'four', 'five'), lines('one', 'two', 'tres', 'four', 'five'));
  assert.deepEqual(kinds(clash), ['same', 'conflict', 'same']);
  assert.deepEqual(clash.chunks[1].text, { base: 'three\n', ours: 'drei\n', theirs: 'tres\n' });
  assert.deepEqual(resolveSimple(base, lines('one', 'two', 'drei', 'four', 'five'), lines('one', 'two', 'tres', 'four', 'five')), { text: base, left: 1 });
});

test('a conflict whose sides changed different words of a line resolves word by word', () => {
  assert.equal(resolveWords('int fifth = 5;\n', 'long fifth = 5;\n', 'int fifth = 55;\n'), 'long fifth = 55;\n');
  assert.equal(resolveWords('a b c\n', 'a x c\n', 'a y c\n'), undefined);
  const base = lines('class A {', '  int fifth = 5;', '}'), ours = lines('class A {', '  long fifth = 5;', '}'), theirs = lines('class A {', '  int fifth = 55;', '}');
  assert.equal(merge3(base, ours, theirs).conflicts, 1);
  assert.deepEqual(resolveSimple(base, ours, theirs), { text: lines('class A {', '  long fifth = 55;', '}'), left: 0 });
});

test('two added texts take their common lines as the base, and line ends stay as they are', () => {
  const ours = 'package demo;\r\nint fifth = 55;\r\nint sixth = 6;\r\n', theirs = 'package demo;\r\nint fifth = 5;\r\nint sixth = 6;\r\n';
  const base = commonBase(ours, theirs);
  assert.equal(base, 'package demo;\r\nint sixth = 6;\r\n');
  const merged = merge3(base, ours, theirs);
  assert.deepEqual(kinds(merged), ['same', 'conflict', 'same']);
  assert.deepEqual(merged.chunks[1].text, { base: '', ours: 'int fifth = 55;\r\n', theirs: 'int fifth = 5;\r\n' });
  assert.deepEqual(linesOf('a\r\nb'), ['a\r\n', 'b']);
  assert.deepEqual(linesOf(''), []);
});

// Changes on lines next to each other meet, as they do in Git; word by word only the lines that both sides changed stay.
test('long texts with many changes finish', () => {
  const base = Array.from({ length: 3000 }, (_, index) => `line ${index}`), ours = base.map((line, index) => index % 7 ? line : `${line} ours`), theirs = base.map((line, index) => index % 11 ? line : `${line} theirs`);
  const merged = merge3(lines(...base), lines(...ours), lines(...theirs));
  assert.ok(merged.conflicts > 39);
  assert.equal(resolveSimple(lines(...base), lines(...ours), lines(...theirs)).left, Math.floor(2999 / 77) + 1);
});
