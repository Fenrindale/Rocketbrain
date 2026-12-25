'use strict';

// A change of the text and the caret behind it as one step (src/one-step-edit.js) of the window (desktop/workbench/rocketbrainCompletionKeys.ts):
// a key is done before all of it or behind all of it. The text, its steps of undo and the caret are the real ones (helpers/two-sided-editor.js).

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const { WRITE, writeStep } = require('../src/one-step-edit');
const { heldClock, loadList, smallPage } = require('./helpers/suggest-list-page');
const { twoSides } = require('./helpers/two-sided-editor');

const checkout = process.env.ROCKETBRAIN_CODEOSS_SOURCE, real = { skip: checkout ? false : 'set ROCKETBRAIN_CODEOSS_SOURCE to a checkout of the pinned Code OSS' };
let made; const sources = () => made ??= (async () => { const frame = smallPage(); return { frame, list: await loadList(checkout, true) }; })();
const START = 'class Lamp {\n    int one = 1;|\n    int two = 2;\n}\n', PLAIN = START.replace('|', '');
/** An editor for a run that writes something in it. */
async function opened(run, marked = START, options) {
  const { frame, list } = await sources(), clock = heldClock(); try { const page = twoSides({ list, frame, clock }, marked, options); await page.pass(20); return await run(page, page.vscode.window.activeTextEditor, page.vscode); } finally { clock.release(); }
}
/** The change of the tests: a method behind the first field, and its result is chosen. */
const BEHIND = PLAIN.indexOf('\n    int two'), METHOD = '\n    int dim() {\n        return 0;\n    }', RESULT = [BEHIND + METHOD.indexOf('return'), BEHIND + METHOD.indexOf('return') + 'return 0;'.length], change = { start: BEHIND, end: BEHIND, text: METHOD };
const DONE = PLAIN.slice(0, BEHIND) + METHOD.replace('return 0;', '«return 0;»') + PLAIN.slice(BEHIND);

test('the text and what is chosen in it come together, and a key finds either nothing of it or all of it', real, async () => {
  for (const when of [0, 4, 8, 12, 16, 20, 30]) await opened(async (page, editor, vscode) => {
    const run = writeStep(vscode, editor, [change], RESULT); await page.pass(when); const before = page.shown(); assert.ok([START, DONE].includes(before), `${when}: ${before}`);
    page.type('x'); await page.pass(60); const isWritten = await run;
    // The letter came first: the change was meant for another text. Or it replaces what is chosen, as every letter does.
    assert.equal(isWritten, before === DONE, `${when}`); assert.equal(page.shown(), before === DONE ? DONE.replace('«return 0;»', 'x|') : START.replace('|', 'x|'), `${when}`);
  });
});

test('a caret that has left the place keeps its own, and what was written is a step of undo of its own', real, async () => {
  for (const when of [0, 5]) await opened(async (page, editor, vscode) => {
    const run = writeStep(vscode, editor, [change], RESULT, { within: [BEHIND - 4, BEHIND], stopBefore: false }); await page.pass(when); page.press('ArrowDown'); const shown = page.shown(); await page.pass(60);
    assert.equal(await run, true); assert.equal(page.shown(), shown.replace(PLAIN.slice(0, BEHIND), PLAIN.slice(0, BEHIND) + METHOD), `${when}`); page.type('x'); page.undo(); page.undo(); assert.equal(page.text(), PLAIN, `${when}`);
  });
  await opened(async (page, editor, vscode) => { const run = writeStep(vscode, editor, [change], RESULT, { within: [BEHIND - 4, BEHIND] }); await page.pass(60); assert.equal(await run, true); assert.equal(page.shown(), DONE); });
});

test('nothing is written for a text that is gone, nor under a letter that is being composed', real, async () => {
  await opened(async (page, editor, vscode) => {
    const { version } = editor.document, text = editor.document.getText(); page.type('y'); await page.pass(20); const late = writeStep(vscode, editor, [change], RESULT, { text, version }); await page.pass(40); assert.equal(await late, false); assert.equal(await writeStep(vscode, editor, [change], RESULT, { text }), false, 'the places are those of another text');
    page.editor.inComposition = true; const composing = writeStep(vscode, editor, [{ start: 0, end: 0, text: '// a\n' }]); await page.pass(40); assert.equal(await composing, false); assert.equal(page.shown(), START.replace('|', 'y|'));
    page.editor.inComposition = false; const now = writeStep(vscode, editor, [{ start: 0, end: 0, text: '// a\n' }]); await page.pass(40); assert.equal(await now, true); assert.equal(page.shown(), `// a\n${START.replace('|', 'y|')}`);
  });
});

test('without a caret of its own a change leaves the caret with its code, also in another editor than the app', real, async () => {
  for (const appName of ['Rocketbrain', 'another editor']) await opened(async (page, editor, vscode) => {
    const run = async (changes, select, options) => { const written = writeStep(vscode, editor, changes, select, options); await page.pass(80); assert.equal(await written, true); return page.shown(); };
    assert.equal(await run([{ start: 0, end: 5, text: 'final class' }, { start: PLAIN.indexOf('two'), end: PLAIN.indexOf('two') + 3, text: 'three' }]), START.replace('class', 'final class').replace('two', 'three'), appName); page.undo(); await page.pass(40); assert.equal(page.text(), PLAIN);
    // The caret can stand before what it has chosen, and a change of nothing only sets it.
    assert.equal(await run([change], RESULT), DONE, appName); assert.equal(await run([], [RESULT[1], RESULT[0]]), DONE, appName); assert.ok(page.editor.getSelection().getPosition().isBefore(page.editor.getSelection().getSelectionStart()), appName);
  }, START, { appName });
  await opened(async (page, editor, vscode) => { page.commands.delete(WRITE); page.on(WRITE, () => undefined); const run = writeStep(vscode, editor, [change], RESULT); await page.pass(80); assert.equal(await run, true); assert.equal(page.shown(), DONE, 'an editor that the window does not show there'); });
});

test('places move with the changes before them', async () => {
  const codeOss = { name: 'code-oss', setup(build) { build.onResolve({ filter: /^\.\.\/\.\.\// }, () => ({ path: 'all', namespace: 'code-oss' })); build.onLoad({ filter: /.*/, namespace: 'code-oss' }, () => ({ contents: 'export class Range {} export class Selection {}', loader: 'js' })); } }, module = { exports: {} };
  Function('module', 'exports', (await esbuild.build({ entryPoints: [path.join(__dirname, '..', 'desktop', 'workbench', 'rocketbrainCompletionKeys.ts')], bundle: true, write: false, format: 'cjs', logLevel: 'silent', plugins: [codeOss] })).outputFiles[0].text)(module, module.exports);
  const moved = (place, ...changes) => module.exports.movedByStep(place, changes.map(([from, to, size]) => ({ from, to, size })));
  assert.equal(moved(5, [5, 5, 3]), 5); assert.equal(moved(6, [5, 5, 3]), 9); assert.equal(moved(10, [5, 10, 2]), 7); assert.equal(moved(8, [5, 10, 20]), 23); assert.equal(moved(20, [12, 14, 0], [0, 0, 4]), 22);
});
