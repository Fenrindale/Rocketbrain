'use strict';

// The three-way merge of src/vcs/merge3.js: chunks, word by word resolution and the base of two added texts.

const assert = require('node:assert/strict');
const test = require('node:test');
const { changedWords, common, merge3, resolveWords, commonBase, linesOf } = require('../src/vcs/merge3');
const { resolveImports } = require('../src/vcs/merge-imports');

/** The result of taking every change that meets no other and every conflict that resolves word by word; left counts the others. */
function resolveSimple(base, ours, theirs) {
  const texts = merge3(base, ours, theirs).chunks.map(({ kind, text }) => kind === 'same' ? text.base : kind === 'theirs' ? text.theirs : kind === 'conflict' ? resolveWords(text.base, text.ours, text.theirs) : text.ours);
  return { text: texts.some(text => text === undefined) ? base : texts.join(''), left: texts.filter(text => text === undefined).length };
}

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

test('blanks that do not count make no difference of their own, and the lines keep the blanks they have', () => {
  const base = 'a\n  return left + right;\nb\n  stay;\nc\n', ours = 'a\n  return  left  +  right;\nb\n    stay;\nc\n', theirs = 'a\n  return right + left;\nb\n  stay;\nc\n';
  const kinds = ignore => merge3(base, ours, theirs, ignore).chunks.filter(chunk => chunk.kind !== 'same').map(chunk => chunk.kind);
  assert.deepEqual([kinds('none'), kinds('trim'), kinds('all')], [['conflict', 'ours'], ['conflict'], ['theirs']]);
  // Only the other side changed the line: the merge takes that side as it stands.
  assert.equal(merge3(base, ours, theirs, 'all').chunks.find(chunk => chunk.kind === 'theirs').text.theirs, '  return right + left;\n');
  // A last line without a line end is the same line, and what comes after it starts a line.
  const [chunk] = merge3('one', 'one\ntwo\n', 'one', 'trim').chunks.filter(item => item.kind !== 'same');
  assert.deepEqual([chunk.kind, chunk.base, chunk.text.ours], ['ours', [1, 1], '\ntwo\n']);
});

test('the words that differ stand by their place in the texts of a chunk', () => {
  const words = (base, ours, theirs, kind = 'conflict', ignore) => changedWords({ kind, text: { base, ours, theirs } }, ignore), cut = (text, list) => list.map(([from, to]) => text.slice(from, to));
  const [base, ours, theirs] = ['return base * count;\n', 'return (base + 1) * count;\n', 'return base * count * 2;\n'], found = words(base, ours, theirs);
  assert.deepEqual([cut(ours, found.ours), cut(theirs, found.theirs)], [['(', ' + 1)'], [' * 2']]);
  assert.deepEqual(cut('int five = 5;', words('int five = 5;', 'int five = 55;', 'int five = 5;', 'ours').base), ['5']);
  // Lines that came or went as a whole have no words of their own, nor have blanks that do not count.
  assert.equal(words('', 'new line\n', '', 'ours'), undefined);
  assert.equal(words('a  b\n', 'a b\n', 'a  b\n', 'ours', 'all'), undefined);
  assert.equal(words('x '.repeat(4000), 'y', 'z'), undefined);
});

test('a conflict of nothing but imports takes what each side added and loses what each took away', () => {
  const text = (...names) => names.map(name => `import ${name};\n`).join(''), of = (base, ours, theirs, file = 'src/Uses.java') => resolveImports(file, { base, ours, theirs });
  assert.equal(of('', text('java.util.Set'), text('java.util.Map')), text('java.util.Map', 'java.util.Set'));
  assert.equal(of(text('a.One', 'a.Two', 'a.Three'), text('a.One', 'a.Three', 'a.Four'), text('a.One', 'a.Two', 'a.Five')), text('a.One', 'a.Five', 'a.Four'));
  assert.equal(of('', 'import static a.B.c;\r\n', 'import static a.D.c;\r\n'), 'import static a.D.c;\r\nimport static a.B.c;\r\n');
  // One simple name from two packages, other text and other languages are left to a person.
  assert.equal(of('', text('java.util.List'), text('java.awt.List')), undefined);
  assert.equal(of('', text('java.util.List'), 'class A {}\n'), undefined);
  assert.equal(of('', text('java.util.List'), text('java.util.Map'), 'notes.txt'), undefined);
  assert.equal(of('', 'import a.b.C as D\n', 'import a.b.E\n', 'src/Uses.kt'), 'import a.b.E\nimport a.b.C as D\n');
  assert.equal(of('', '\n', '\n'), undefined);
});
