'use strict';

// Caret, breakpoints, bookmarks and folds behind a step of a thousand edits and more (desktop/many-edits.cjs). With a checkout of the pinned Code OSS in ROCKETBRAIN_CODEOSS_SOURCE the patched
// text buffer runs below the real text and view model.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const manyEdits = require('../desktop/many-edits.cjs');
const { loadTyping, openTyping } = require('./helpers/typing-editor');

const { files, patchText, patchSource } = manyEdits, checkout = process.env.ROCKETBRAIN_CODEOSS_SOURCE, real = { skip: checkout ? false : 'set ROCKETBRAIN_CODEOSS_SOURCE to a checkout of the pinned Code OSS' };

test('the source is changed where the pinned text has the place once, and the build writes it', () => {
  for (const file of files) {
    const source = file.edits.map(([before]) => before).join('\n// next\n'); assert.equal(patchText(file, source), file.edits.map(([, after]) => after).join('\n// next\n'));
    assert.throws(() => patchText(file, source + source), /missing or repeated/u); assert.throws(() => patchSource(file, source), /Unexpected original/u);
  }
  const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8'), patcher = read('desktop/patch-workbench.cjs'), manifest = read('scripts/source-patch-manifest.cjs');
  for (const file of files) assert.ok(manifest.includes(`'${file.sourcePath}'`), file.sourcePath);
  assert.match(patcher, /patchManyEditsSource\(file, fs\.readFileSync/u); assert.match(patcher, /for \(const \{ name, text \} of manyEdits\) fs\.writeFileSync\(name, text\);/u);
});

let typing; const typed = () => typing ??= loadTyping(checkout, [manyEdits]);

/** The line and font transformations called by the background tokenizer, without starting a worker. */
function tokenizer() {
  const source = file => patchSource(file, fs.readFileSync(path.join(checkout, file.sourcePath), 'utf8'));
  const controller = source(files.find(file => file.sourcePath.endsWith('/textMateWorkerTokenizerController.ts')));
  const method = controller.match(/\tprivate _stringEditFromChanges\([^]*?\n\t\}/u)?.[0];
  assert.ok(method);
  const contents = source(files.find(file => file.sourcePath.endsWith('/textModelStringEdit.ts'))) + `
    export { MonotonousIndexTransformer } from '../../../workbench/services/textMate/browser/indexTransformer.js';
    export class Fonts { ${method} }`;
  const { outputFiles } = require('esbuild').buildSync({ stdin: { contents, loader: 'ts', resolveDir: path.join(checkout, 'src/vs/editor/common/model') },
    write: false, bundle: true, platform: 'node', format: 'cjs', tsconfigRaw: { compilerOptions: { experimentalDecorators: true } } });
  const own = { exports: {} };
  new Function('module', 'exports', 'require', outputFiles[0].text)(own, own.exports, require);
  return own.exports;
}

test('pending TextMate batches follow the actual edits, including multiple changes of one line and merged events', real, () => {
  const { linesLengthEditFromModelContentChange: lengths, MonotonousIndexTransformer, Fonts } = tokenizer();
  const fonts = new Fonts(), change = (a, b, text) => ({ range: { startLineNumber: a, endLineNumber: b }, text });
  const check = (count, changes) => {
    const original = Array.from({ length: count }, (_, i) => i), expected = original.slice();
    for (const { range, text } of changes) expected.splice(range.startLineNumber - 1, range.endLineNumber - range.startLineNumber + 1, ...text.split(/\r\n|\r|\n/u).map(() => null));
    const made = lengths(changes), indices = MonotonousIndexTransformer.fromMany([made]);
    assert.deepEqual(made.applyArray(original, null), expected);
    const positions = new Map(expected.map((n, i) => [n, i]));
    for (const i of original) assert.equal(indices.transform(i), positions.get(i));
  };
  check(10, []);
  check(10, [change(8, 9, ''), change(5, 5, 'x'), change(3, 3, 'a\nb\nc'), change(3, 3, '\r\n')]);
  check(10, [change(1, 2, '\n\n'), change(10, 11, ''), change(3, 6, '\r')]);
  const events = [{ changes: [{ rangeOffset: 6, rangeLength: 1, text: 'Z' }, { rangeOffset: 1, rangeLength: 2, text: '\r\nnew' }] },
    { changes: [{ rangeOffset: 3, rangeLength: 3, text: 'Y' }] }];
  assert.equal(fonts._stringEditFromChanges(events).apply('abcdefg'), 'a\r\nYdefZ');
  const many = Array.from({ length: 24000 }, (_, i) => ({ ...change(1501 - Math.floor(i / 16), 1501 - Math.floor(i / 16), i % 16 < 6 ? '\n  ' : ' '), rangeOffset: 24000 - i, rangeLength: 0 }));
  const start = performance.now(), result = lengths(many);
  assert.deepEqual(result.applyArray(Array.from({ length: 1502 }, (_, i) => i), null), [0, ...Array(10500).fill(null), 1501]);
  for (let i = 0; i < 100; ++i) assert.equal(lengths(many), result);
  assert.equal(fonts._stringEditFromChanges([{ changes: many }]).apply('a'.repeat(24001)).length, 24001 + 24000 + 18000);
  assert.ok(performance.now() - start < 2000);
});
/** A decoration as a breakpoint has it: the whole line, and it does not grow. */
const mark = (model, line) => model.deltaDecorations([], [{ range: { startLineNumber: line, startColumn: 1, endLineNumber: line, endColumn: model.getLineMaxColumn(line) }, options: { description: 'breakpoint', stickiness: 1 } }])[0];
const lineOf = (model, id) => { const range = model.getDecorationRange(id); assert.equal(range.startLineNumber, range.endLineNumber); return model.getLineContent(range.startLineNumber).trim(); };
const at = (line, from, to = from, text = '') => ({ range: { startLineNumber: line, startColumn: from, endLineNumber: line, endColumn: to }, text, forceMoveMarkers: true });

test('two thousand lines get another indent: caret and breakpoints stay on theirs, also when it is taken back and done again', real, async () => {
  const lines = Array.from({ length: 2000 }, (_, index) => `  sum += ${index};`), { editor, model, undo } = openTyping(await typed(), `class A {\n${lines.join('\n').replace('  sum += 700;', '  sum| += 700;')}\n}\n`), text = model.getValue();
  const marks = [4, 900, 1999].map(line => [mark(model, line), model.getLineContent(line).trim()]), stay = () => { for (const [id, own] of marks) assert.equal(lineOf(model, id), own); };
  editor.pushUndoStop(); editor.executeEdits('formatEditsCommand', lines.map((_, index) => at(index + 2, 1, 3, '    '))); editor.pushUndoStop();
  assert.equal(model.getValue(), text.replace(/^ {2}/gmu, '    ')); assert.deepEqual([model.getLineContent(editor.getPosition().lineNumber), editor.getPosition().column], ['    sum += 700;', 8]); stay();
  undo(); assert.equal(model.getValue(), text); assert.equal(model.getLineContent(editor.getPosition().lineNumber), '  sum += 700;'); stay();
});

test('every second line gets an empty one before it', real, async () => {
  const { editor, model } = openTyping(await typed(), `|${Array.from({ length: 4000 }, (_, index) => `run(${index});`).join('\n')}`), marks = [10, 2000, 3999].map(line => [mark(model, line), model.getLineContent(line)]);
  editor.executeEdits('formatEditsCommand', Array.from({ length: 1999 }, (_, index) => at(index * 2 + 3, 1, 1, '\n'))); assert.equal(model.getLineCount(), 5999); for (const [id, own] of marks) assert.equal(lineOf(model, id), own);
});

test('a line of a great length that is broken at many places costs no more than before, and what lies far apart stays apart', real, async () => {
  const count = 30_000, { editor, model } = openTyping(await typed(), `|run(0);\n${'a = 1; '.repeat(count)}\nrun(1);`), text = model.getValue(), last = mark(model, 3), changed = []; model.onDidChangeContent(event => { changed.push(event.changes.length); });
  const start = performance.now(); editor.pushUndoStop(); editor.executeEdits('formatEditsCommand', Array.from({ length: count - 1 }, (_, index) => at(2, index * 7 + 7, index * 7 + 8, '\n'))); editor.pushUndoStop();
  assert.ok(performance.now() - start < 2000); assert.equal(model.getValue(), text.replace(/; a/gu, ';\na')); assert.equal(lineOf(model, last), 'run(1);'); assert.ok(changed[0] > 100 && changed[0] < 1000, String(changed));
  model.undo(); assert.equal(model.getValue(), text);
});
