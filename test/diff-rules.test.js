'use strict';

// Ignore Differences and Highlighting Differences of a comparison (desktop/workbench/rocketbrainDiffRules.ts, docs/desktop-04990-git-and-execute.md),
// with the real difference classes of the pinned Code OSS.
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), { test } = require('node:test');
const { codeOssBundle, missingCheckout } = require('./helpers/code-oss-bundle');

const load = async () => {
  const text = await codeOssBundle(fs.readFileSync(path.join(__dirname, '..', 'desktop', 'workbench', 'rocketbrainDiffRules.ts'), 'utf8').replaceAll("'../../", "'./"), { own: /^editor\/common\/(?:diff|core)\//u });
  const context = vm.createContext({ console, setTimeout, clearTimeout, performance, URL, TextDecoder, TextEncoder, queueMicrotask }); vm.runInContext(`${text}\nglobalThis.code = code;`, context); return context.code;
};
const lines = text => text.split('\n'), plain = value => JSON.parse(JSON.stringify(value));
const drawn = changes => plain(changes.map(change => [[change.original.startLineNumber, change.original.endLineNumberExclusive], [change.modified.startLineNumber, change.modified.endLineNumberExclusive]]));
/** The marked text of each part of the changes, left and right. */
const marked = (changes, left, right) => { const of = (text, r) => { const at = (line, column) => text.slice(0, line - 1).reduce((sum, one) => sum + one.length + 1, 0) + column - 1; return text.join('\n').slice(at(r.startLineNumber, r.startColumn), at(r.endLineNumber, r.endColumn)); };
  return changes.map(change => (change.innerChanges ?? []).map(part => [of(left, part.originalRange), of(right, part.modifiedRange)])); };

test('blanks, empty lines, line breaks and imports make no difference when they are left out', { skip: missingCheckout }, async () => {
  const { differencesBy } = await load(), by = (left, right, ignore) => { const a = lines(left), b = lines(right), { changes } = differencesBy(a, b, ignore, 0); return [drawn(changes), plain(marked(changes, a, b))]; };
  const left = 'int  a = 1;\nint b=2;\nint c = 3;', right = '  int a=1;\nint b = 20;\n\nint c = 3;';
  assert.deepEqual(by(left, right, 'blanks')[0], [[[2, 3], [2, 4]]], 'only the second line, and the empty one');
  assert.deepEqual(by(left, right, 'lines'), [[[[2, 3], [2, 3]]], [[['', '0']]]]);
  assert.deepEqual(by('a b\n\n\nc', 'a  b\nc', 'lines')[0], []); assert.deepEqual(by('a b\n\n\nc', 'a  b\nc', 'blanks')[0], [[[2, 4], [2, 2]]]);
  assert.deepEqual(by('\n\n', '', 'lines')[0], []); assert.deepEqual(by('', 'one\ntwo', 'lines')[0], [[[1, 2], [1, 3]]]);
  // A call that was wrapped, and another import.
  const plainCall = 'import a.B;\n\nclass C {\n  int x = sum(1, 2);\n  int y = 1;\n}', wrapped = 'import a.B;\nimport static d.E.*;\n\nclass C {\n  int x = sum(1,\n      2);\n  int y = 2;\n}';
  assert.deepEqual(by(plainCall, wrapped, 'formatting')[0], [[[5, 6], [7, 8]]]); assert.deepEqual(by(plainCall, wrapped, 'lines')[0].length > 1, true);
  assert.deepEqual(by('important = 1\nx', 'important = 2\nx', 'formatting')[0], [[[1, 2], [1, 2]]], 'no import');
});

test('the parts of a difference stand where the text has them, also between blanks', { skip: missingCheckout }, async () => {
  const { differencesBy } = await load(), a = lines('  return  first + second;'), b = lines('return first  +  third;'), { changes } = differencesBy(a, b, 'blanks', 0);
  assert.deepEqual(plain(marked(changes, a, b)), [[['second', 'third']]]);
  // A part that only one side has is an empty place on the other one, behind the text before it.
  const c = lines('call( one );'), d = lines('call( one, two );'), more = differencesBy(c, d, 'blanks', 0).changes; assert.deepEqual(plain(marked(more, c, d)), [[['', ', two']]]);
  assert.deepEqual(plain(more[0].innerChanges[0].originalRange), { startLineNumber: 1, startColumn: 10, endLineNumber: 1, endColumn: 10 });
});

test('split changes and characters', { skip: missingCheckout }, async () => {
  const { differencesBy, splitChange, byCharacters } = await load(), a = lines('int one = 1;\nint two = 2;\nint three = 3;\nend'), b = lines('int one = 10;\nint two = 20;\nint three = 30;\nend');
  const { changes } = differencesBy(a, b, 'blanks', 0); assert.deepEqual(drawn(changes), [[[1, 4], [1, 4]]]);
  const split = changes.flatMap(change => splitChange(change, a, b)); assert.deepEqual(drawn(split), [[[1, 2], [1, 2]], [[2, 3], [2, 3]], [[3, 4], [3, 4]]]);
  assert.deepEqual(plain(marked(split, a, b)), [[['', '0']], [['', '0']], [['', '0']]]);
  const e = lines('  second(1);'), f = lines('  secant(1);'), word = differencesBy(e, f, 'blanks', 0).changes; assert.deepEqual(plain(marked(word, e, f)), [[['ond', 'ant']]]);
  assert.deepEqual(plain(marked(word.map(change => byCharacters(change, e, f)), e, f)), [[['o', 'a'], ['d', 't']]]);
  // One part over several lines stays one difference, and nothing is lost of the change.
  const c = lines('a\nb\nc\nd'), d = lines('a\nX\nY\nZ\nd'), one = differencesBy(c, d, 'blanks', 0).changes.flatMap(change => splitChange(change, c, d)); assert.deepEqual([one[0].original.startLineNumber, one.at(-1).original.endLineNumberExclusive, one[0].modified.startLineNumber, one.at(-1).modified.endLineNumberExclusive], [2, 4, 2, 5]);
});

test('the comparison asks Code OSS where it can, and again when a rule changes', { skip: missingCheckout }, async () => {
  const { DiffRulesProvider, differencesBy } = await load(), asked = [], usual = { onDidChange: () => ({ dispose() {} }), computeDiff: async (...args) => { asked.push(args[2]); return { identical: false, quitEarly: false, moves: [], changes: differencesBy(args[0].getLinesContent(), args[1].getLinesContent(), 'blanks', 0).changes }; } };
  const model = text => ({ isDisposed: () => false, getVersionId: () => 1, getValue: () => text, getLinesContent: () => lines(text) }), provider = new DiffRulesProvider(usual), a = model('one 1\ntwo 2'), b = model('one  10\ntwo 20'), options = { ignoreTrimWhitespace: false, maxComputationTimeMs: 0, computeMoves: false }, ask = () => provider.computeDiff(a, b, options, { isCancellationRequested: false });
  let news = 0; provider.onDidChange(() => { news++; });
  assert.equal((await ask()).changes.length, 1); assert.equal(asked.length, 1);
  provider.set({ ignore: 'none', words: 'lines' }); await ask(); assert.deepEqual([news, asked.length], [1, 2]); provider.set({ ignore: 'none', words: 'lines' }); assert.equal(news, 1, 'the same rules are no news');
  provider.set({ ignore: 'trim', words: 'split' }); assert.deepEqual([(await ask()).changes.length, asked.length], [2, 3]);
  provider.set({ ignore: 'lines', words: 'split' }); assert.deepEqual([(await ask()).changes.length, asked.length], [2, 3], 'made here');
  assert.equal((await provider.computeDiff(model('a b'), model('a  b'), options, { isCancellationRequested: false })).changes.length, 0);
});
