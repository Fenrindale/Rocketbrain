'use strict';

// The merge window of Git (desktop/workbench/rocketbrainGitMerge.ts, docs/desktop-05890-merge-window.md): how far a merge has come, and
// the window with the real editors of Code OSS as rocketbrainLocalHistoryConnect.ts makes them. The browser tests need a checkout of the
// pinned Code OSS in ROCKETBRAIN_CODEOSS_SOURCE.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { buildSync } = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');
const { missingCheckout } = require('./helpers/code-oss-bundle');
const { editorScript, editorStyles } = require('./helpers/code-oss-editor');
const { changedWords, merge3, resolveWords } = require('../src/vcs/merge3');
const { resolveImports } = require('../src/vcs/merge-imports');

const workbench = path.join(__dirname, '..', 'desktop', 'workbench'), module_ = { exports: {} };
new Function('module', 'exports', buildSync({ stdin: { contents: "export * from './rocketbrainGitMerge';", resolveDir: workbench, loader: 'ts' }, bundle: true, write: false, format: 'cjs', platform: 'node' }).outputFiles[0].text)(module_, module_.exports);
const { gitMergeAccepted, gitMergeEasy, gitMergeFolds, gitMergeProgress, gitMergeSpots, gitMergeStart, gitMergeWith } = module_.exports;

/** What the extension gives for a file (src/vcs/git-conflicts.js). */
function versionsOf(base, ours, theirs, { ignore = 'none', name = 'Shelf.java' } = {}) {
  const chunks = merge3(base, ours, theirs, ignore).chunks.filter(chunk => chunk.kind !== 'same').map(chunk => {
    const { text } = chunk, isConflict = chunk.kind === 'conflict', simple = isConflict ? resolveWords(text.base, text.ours, text.theirs) : undefined, imports = isConflict ? resolveImports(name, text) : undefined, words = changedWords(chunk, ignore);
    return { ...chunk, ...simple === undefined ? {} : { simple }, ...imports === undefined ? {} : { imports }, ...words ? { words } : {} };
  });
  return { base, ours, theirs, chunks, revision: '3fe48da6', hasDetails: true };
}
const lines = (count, change = {}) => Array.from({ length: count }, (_, index) => index in change ? change[index] : `line ${index}`).filter(line => line !== null).join('\n') + '\n';
// Line 3 is changed on the left and line 12 on the right, 22 is a conflict, 32 one of different words, and 50 went away on the right.
const TEXTS = [lines(60, { 32: 'one two three' }), lines(60, { 3: 'LEFT', 22: 'left 22', 32: 'ONE two three' }), lines(60, { 12: 'RIGHT\nmore', 22: 'right 22', 32: 'one two THREE', 50: null })];

test('a merge keeps the state and the place of each change while others are settled', () => {
  const versions = versionsOf(...TEXTS), start = gitMergeStart(versions, 'none');
  assert.deepEqual(versions.chunks.map(chunk => chunk.kind), ['ours', 'theirs', 'conflict', 'conflict', 'theirs']);
  assert.deepEqual(start.parts, [{ left: 'open', right: 'none', lines: [3, 4] }, { left: 'none', right: 'open', lines: [12, 13] }, { left: 'open', right: 'open', lines: [22, 23] }, { left: 'open', right: 'open', lines: [32, 33] }, { left: 'none', right: 'open', lines: [50, 51] }]);
  assert.deepEqual([start.text === TEXTS[0], gitMergeProgress(start)], [true, { done: 0, all: 5 }]);
  // The changes that meet nothing, then the conflicts that resolve word by word; each is a choice of the caller.
  const indexes = how => gitMergeEasy(versions, start.parts, how).map(item => item.index);
  assert.deepEqual([indexes({ changes: true }), indexes({ simple: true }), indexes({ changes: true, simple: true }), indexes({ imports: true })], [[0, 1, 4], [3], [0, 1, 3, 4], []]);
  const next = gitMergeWith(start, gitMergeEasy(versions, start.parts, { changes: true, simple: true }));
  assert.equal(next.text, lines(60, { 3: 'LEFT', 12: 'RIGHT\nmore', 32: 'ONE two THREE', 50: null }));
  assert.deepEqual(next.parts.map(part => part.lines), [[3, 4], [12, 14], [23, 24], [33, 34], [51, 51]]);
  assert.deepEqual([gitMergeProgress(next), next.parts[2]], [{ done: 4, all: 5 }, { left: 'open', right: 'open', lines: [23, 24] }]);
  // Nothing easy is left, and a conflict that took one side is no simple one any more.
  assert.deepEqual(gitMergeEasy(versions, next.parts, { changes: true, simple: true }), []);
  assert.deepEqual(gitMergeEasy(versions, start.parts.map(part => ({ ...part, right: 'ignored' })), { simple: true }), []);
  const accepted = gitMergeAccepted(versions, 'theirs', 'none');
  assert.deepEqual([accepted.text === TEXTS[2], gitMergeProgress(accepted), accepted.parts[0], accepted.parts[2]], [true, { done: 5, all: 5 }, { left: 'ignored', right: 'none', lines: [3, 4] }, { left: 'ignored', right: 'applied', lines: [23, 24] }]);
});

test('words stand on their lines, and what is far from every change folds on the three sides together', () => {
  assert.deepEqual(gitMergeSpots('ab\r\ncd ef\n', [[1, 6], [7, 9]], 10), [[10, 1, 2], [11, 0, 2], [11, 3, 5]]);
  assert.deepEqual(gitMergeSpots('', [], 0), []);
  const at = (ours, result, theirs) => ({ ours, result, theirs }), places = [at([20, 21], [20, 21], [20, 22]), at([30, 31], [30, 31], [31, 32])], counts = { ours: 60, result: 60, theirs: 61 };
  assert.deepEqual(gitMergeFolds(places, counts, 3), { parts: { ours: [[0, 17], [24, 27], [34, 60]], result: [[0, 17], [24, 27], [34, 60]], theirs: [[0, 17], [25, 28], [35, 61]] }, ids: [0, 1, 2] });
  // One line is no gain, a part that was opened stays open, and without a change nothing folds.
  assert.deepEqual(gitMergeFolds(places, counts, 4).ids, [0, 2]);
  assert.deepEqual(gitMergeFolds(places, counts, 3, new Set([1])).ids, [0, 2]);
  assert.deepEqual(gitMergeFolds([], counts, 3), { parts: { ours: [], result: [], theirs: [] }, ids: [] });
});

// ---- The window with the editors of Code OSS ----
const runtime = browserRuntime(), skip = missingCheckout ?? (runtime.skip || false), shots = process.env.RB_PD_SHOTS;
const MORE = `
import { IMarkerDecorationsService } from './editor/common/services/markerDecorations.js';
import { IModelService } from './editor/common/services/model.js';
import { ModelService } from './editor/common/services/modelService.js';
import { ITextModelService } from './editor/common/services/resolverService.js';
import { ITextResourcePropertiesService } from './editor/common/services/textResourceConfiguration.js';
import { IDiffProviderFactoryService } from './editor/browser/widget/diffEditor/diffProviderFactoryService.js';
import { DefaultLinesDiffComputer } from './editor/common/diff/defaultLinesDiffComputer/defaultLinesDiffComputer.js';
import { IAccessibilitySignalService } from './platform/accessibilitySignal/browser/accessibilitySignalService.js';
import { IClipboardService } from './platform/clipboard/common/clipboardService.js';
import { IContextMenuService } from './platform/contextview/browser/contextView.js';
import { CommandsRegistry } from './platform/commands/common/commands.js';
import { IHoverService } from './platform/hover/browser/hover.js';
import { IEditorService } from './workbench/services/editor/common/editorService.js';
import { connectLocalHistoryWindows } from './rocketbrain/rocketbrainLocalHistoryConnect.js';
export { gitMergeStart } from './rocketbrain/rocketbrainGitMerge.js';
export const settings = {};
configuration.getValue = key => settings[key];
services.set(ITextResourcePropertiesService, loose({ getEOL: () => '\\n' })); services.set(IModelService, instantiation.createInstance(ModelService));
services.set(ITextModelService, loose({ createModelReference: async () => { throw Error('no such document'); } }));
for (const id of [IAccessibilitySignalService, IContextMenuService, IMarkerDecorationsService]) services.set(id, loose());
services.set(IHoverService, loose({ setupManagedHover: () => ({ dispose() {}, update() {} }), setupDelayedHover: () => ({ dispose() {} }) }));
services.set(IClipboardService, loose({ readText: async () => window.clipboardText ?? '' }));
services.set(IEditorService, loose({ openEditor: async input => { window.seen.push(['jump', input.resource.path, input.options.selection.startLineNumber]); } }));
// The usual provider asks a worker.
services.set(IDiffProviderFactoryService, { createDiffProvider: () => ({ onDidChange: () => ({ dispose() {} }), computeDiff: async (original, modified) => {
  const { changes, moves, hitTimeout } = new DefaultLinesDiffComputer().computeDiff(original.getLinesContent(), modified.getLinesContent(), { ignoreTrimWhitespace: false, maxComputationTimeMs: 0, computeMoves: false });
  return { changes, moves, quitEarly: hitTimeout, identical: !changes.length };
} }) });
const undoing = services.get(IUndoRedoService);
export const undo = address => undoing.undo(URI.parse(address)), redo = address => undoing.redo(URI.parse(address));
export const models = () => services.get(IModelService).getModels();
export const steps = address => undoing.getElements(URI.parse(address)).past.length;
export function connect(root) {
  connectLocalHistoryWindows({ dialogs: { root, closeDialog: undefined, focusBack: undefined, menu() {} }, styles: '', run: async () => undefined, window: async ({ bounds }) => {
    const box = document.createElement('div'); box.className = 'monaco-workbench vs-dark merge-window'; box.style.cssText = 'position:fixed;left:0;top:0;width:' + bounds.width + 'px;height:' + bounds.height + 'px;background:#191a1c'; root.append(box);
    return { container: box, window, onUnload: () => ({ dispose() {} }), whenStylesHaveLoaded: Promise.resolve(), dispose() { box.remove(); } };
  } });
  return request => instantiation.invokeFunction(CommandsRegistry.getCommand('rocketbrain.desktop.gitMergeWindow').handler, request);
}
`;
const vs = missingCheckout ? '' : path.join(path.resolve(process.env.ROCKETBRAIN_CODEOSS_SOURCE), 'src', 'vs');
// Our modules stand in vs/workbench/browser, two folders below vs.
const own = { name: 'rocketbrain', setup(build) {
  build.onResolve({ filter: /^\.\/rocketbrain\// }, args => ({ path: path.join(workbench, path.basename(args.path).replace(/\.js$/u, '.ts')) }));
  build.onResolve({ filter: /^\.\// }, args => path.resolve(args.resolveDir) === path.resolve(workbench) ? { path: path.join(workbench, args.path.replace(/\.js$/u, '.ts')) } : undefined);
  build.onResolve({ filter: /^\.\.\// }, args => path.resolve(args.resolveDir) === path.resolve(workbench) ? build.resolve(`./${path.posix.join('workbench/browser', args.path)}`, { resolveDir: vs, kind: args.kind }) : undefined);
} };

let browser, script;
test.before(async () => { if (skip) return; browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); script = await editorScript({ more: MORE, plugins: [own], own: /^(?:editor|platform|nls|amdX|workbench\/services\/editor\/common\/editorService)/u }); });
test.after(() => browser?.close());

// The input of an editor and what is drawn behind its lines, whose style sheets the checkout has not.
const STYLES = `
.monaco-editor .ime-text-area, .monaco-editor .native-edit-context { position: absolute; margin: 0; padding: 0; border: 0; outline: none; overflow: hidden; opacity: 0; resize: none; z-index: -10; }
.monaco-editor .view-overlays > div { position: absolute; width: 100%; } .monaco-editor .view-overlays .cdr { position: absolute; height: 100%; }
.monaco-editor .margin-view-overlays .cldr { position: absolute; height: 100%; } .monaco-editor .view-zones, .monaco-editor .margin-view-zones { position: absolute; }
.monaco-diff-editor .line-insert { background: rgba(92, 180, 92, .2); } .monaco-diff-editor .line-delete { background: rgba(232, 92, 92, .2); }
`;
const MERGE = '.merge-window', RESULT = '.rb-gitm-editor:nth-child(3)';
async function open(t, { texts = TEXTS, settings = {}, name = 'src/Shelf.java' } = {}) {
  const page = await browser.newPage({ viewport: { width: 1000, height: 700 } }), errors = []; page.on('pageerror', error => errors.push(error.stack)); t.after(() => page.close());
  await page.setContent('<!DOCTYPE html><div class="monaco-workbench rb-workbench vs-dark" style="position:absolute;inset:0;background:#191a1c;color:#bcbec4;font:13px \'Segoe UI\'"></div>');
  await page.addStyleTag({ content: `${editorStyles}${STYLES}\n${fs.readFileSync(path.join(workbench, 'rocketbrainWorkbench.css'), 'utf8')}` });
  await page.addScriptTag({ content: script });
  await page.exposeFunction('versionsOf', ignore => versionsOf(...texts, { ignore, name }));
  await page.evaluate(([settings, name]) => {
    Object.assign(code.settings, settings); window.seen = []; window.run = code.connect(document.querySelector('.monaco-workbench'));
    const commit = (id, subject) => ({ id, subject, author: 'Ada', email: 'ada@example.test', time: '2026-01-02T03:04:05Z', message: `${subject}\n\nWhy ${subject}.` });
    window.merge = async kept => {
      const versions = await window.versionsOf(kept?.ignore ?? 'none'); window.outcome = undefined;
      void window.run({ path: name, full: `C:\\shop\\${name.replaceAll('/', '\\')}`, names: { ours: 'Yours (main)', theirs: 'Theirs (long)' }, versions, kept, read: ignore => window.versionsOf(ignore),
        accept: async side => { window.seen.push(['accept', side]); }, save: async text => { window.seen.push(['save', text]); },
        commits: async (side, isAll) => { window.seen.push(['commits', side, isAll]); return { commits: isAll ? [commit('a'.repeat(40), 'Second'), commit('b'.repeat(40), 'First')] : [commit('a'.repeat(40), 'Second')], isCut: false }; },
        files: async id => [{ path: id.startsWith('a') ? 'src/Shelf.java' : 'other/Notes.txt', status: 'M' }], diff: (file, id) => window.seen.push(['diff', file.path, id.slice(0, 2)]), date: () => 'then' }).then(outcome => { window.outcome = outcome; });
    };
    window.resultAddress = () => code.models().find(model => model.uri.path.startsWith('/result/'))?.uri.toString();
    window.resultText = () => code.models().find(model => model.uri.path.startsWith('/result/'))?.getValue();
    window.frames2 = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  }, [settings, name]);
  await page.evaluate('window.merge()'); await page.waitForSelector(`${MERGE} .rb-gitm-panes .view-line`); await page.evaluate('window.frames2()');
  const press = label => page.click(`${MERGE} .rb-gitm-tool[aria-label="${label}"]`);
  return { page, errors, press, result: () => page.evaluate('window.resultText()'), count: () => page.textContent(`${MERGE} .rb-gitm-count`),
    async menu(...names) { await press('Settings'); for (const name of names) await page.locator('.rb-tool-window-context-menu [role^=menuitem]', { hasText: name }).first().click(); },
    async answer(title, button) { const box = `.rb-gitd[aria-label="${title}"]`; await page.waitForSelector(box); await page.locator(`${box} .rb-dialog-button`, { hasText: button }).click(); await page.waitForFunction(box => !document.querySelector(box), box); },
    undo: () => page.evaluate('code.undo(window.resultAddress())'), redo: () => page.evaluate('code.redo(window.resultAddress())'),
    picture: file => shots && page.screenshot({ path: path.join(shots, `${file}.png`) }) };
}

test('each step of the merge window is one step of Undo, with the text and what was settled', { skip, timeout: 120000 }, async t => {
  const { page, press, result, count, undo, redo, picture, errors } = await open(t), take = index => page.locator(`${MERGE} .rb-gitm-actions-left .rb-gitm-take`).nth(index);
  assert.deepEqual([await result() === TEXTS[0], await count()], [true, '3 changes, 2 conflicts']); await picture('merge-start');
  await take(0).click(); const first = lines(60, { 3: 'LEFT', 32: 'one two three' });
  assert.deepEqual([await result(), await count()], [first, '2 changes, 2 conflicts']);
  await press('Resolve Simple Conflicts'); const easy = lines(60, { 3: 'LEFT', 12: 'RIGHT\nmore', 32: 'ONE two THREE', 50: null });
  assert.deepEqual([await result(), await count()], [easy, 'No changes, 1 conflict']);
  // An ignored side changes no text, and is a step too.
  await page.locator(`${MERGE} .rb-gitm-actions-right .rb-gitm-skip`).first().click(); assert.equal(await count(), 'No changes, 1 conflict');
  await take(0).click(); const all = easy.replace('line 22\n', 'left 22\n'); assert.deepEqual([await result(), await count()], [all, 'All conflicts resolved']); await picture('merge-done');
  // What is settled has a dotted line above and below in the colour of its kind.
  for (const kind of ['modified', 'conflict']) await page.waitForSelector(`${MERGE} ${RESULT} .rb-gitm-settled-top.rb-gitm-${kind}`, { state: 'attached' });
  assert.deepEqual(await page.evaluate(() => ['modified', 'conflict'].map(kind => { const style = getComputedStyle(document.querySelector(`.merge-window .rb-gitm-editor:nth-child(3) .rb-gitm-settled-top.rb-gitm-${kind}`)); return [style.borderTopStyle, style.borderTopWidth, style.borderTopColor]; })), [['dotted', '1px', 'rgba(86, 142, 232, 0.9)'], ['dotted', '1px', 'rgba(232, 92, 92, 0.9)']]);
  for (const [text, said] of [[easy, 'No changes, 1 conflict'], [easy, 'No changes, 1 conflict'], [first, '2 changes, 2 conflicts'], [TEXTS[0], '3 changes, 2 conflicts']]) { await undo(); assert.deepEqual([await result(), await count()], [text, said]); }
  for (const [text, said] of [[first, '2 changes, 2 conflicts'], [easy, 'No changes, 1 conflict'], [easy, 'No changes, 1 conflict'], [all, 'All conflicts resolved']]) { await redo(); assert.deepEqual([await result(), await count()], [text, said]); }
  // Text that is typed between the changes moves the ones below it, and a change still goes to its place.
  await undo(); await undo(); await page.evaluate(() => { const model = code.models().find(item => item.uri.path.startsWith('/result/')); model.pushStackElement(); model.pushEditOperations(null, [{ range: { startLineNumber: 1, startColumn: 1, endLineNumber: 1, endColumn: 1 }, text: 'typed\ntyped\n' }], () => null); model.pushStackElement(); });
  await page.evaluate('window.frames2()'); await take(0).click(); assert.equal(await result(), `typed\ntyped\n${all}`);
  await undo(); await undo(); assert.equal(await result(), easy);
  assert.deepEqual(errors, []);
});

test('Collapse Unchanged Fragments leaves the lines around the changes, a wave opens its part, and the sides scroll together', { skip, timeout: 120000 }, async t => {
  const { page, press, errors, picture } = await open(t), numbers = side => page.$$eval(`${MERGE} .rb-gitm-editor:nth-child(${side}) .line-numbers`, list => list.map(node => Number(node.textContent)).filter(Boolean).sort((a, b) => a - b));
  await press('Collapse Unchanged Fragments'); await page.evaluate('window.frames2()'); await picture('merge-folded');
  const near = (...ranges) => ranges.flatMap(([from, to]) => Array.from({ length: to - from + 1 }, (_, index) => from + index));
  // Changes at 4, 13, 23, 33 and 51 with three lines around; line 1 stays, as it is alone.
  const upper = async side => (await numbers(side)).filter(line => line < 32);
  assert.deepEqual([await upper(3), await upper(5)], [near([1, 7], [10, 16], [20, 26], [30, 31]), near([1, 7], [10, 17], [21, 27], [31, 31])]);
  const waves = await page.$$eval(`${MERGE} ${RESULT} .rb-gitm-fold`, list => list.map(node => node.title).slice(0, 3)); assert.deepEqual(waves, ['2 lines, press to show them', '3 lines, press to show them', '3 lines, press to show them']);
  assert.ok(await page.locator(`${MERGE} .rb-gitm-gap .rb-gitm-wave`).count() >= 4);
  assert.equal(await page.getAttribute(`${MERGE} .rb-gitm-tool[aria-label="Collapse Unchanged Fragments"]`, 'aria-pressed'), 'true');
  await page.locator(`${MERGE} ${RESULT} .rb-gitm-fold`).nth(1).click(); await page.evaluate('window.frames2()');
  assert.deepEqual([await upper(3), await upper(5)], [near([1, 7], [10, 26], [30, 31]), near([1, 7], [10, 27], [31, 31])]);
  // At the end of the result the other sides stand at their ends.
  const box = await page.locator(`${MERGE} ${RESULT}`).boundingBox(); await page.mouse.move(box.x + 100, box.y + 100); for (let turn = 0; turn < 12; turn++) { await page.mouse.wheel(0, 400); await page.waitForTimeout(30); } await page.evaluate('window.frames2()');
  assert.deepEqual([(await numbers(1)).at(-1), (await numbers(3)).at(-1), (await numbers(5)).at(-1)], [54, 54, 54]);
  await press('Collapse Unchanged Fragments'); await page.evaluate('window.frames2()'); assert.equal(await page.locator(`${MERGE} .rb-gitm-fold`).count(), 0);
  assert.deepEqual(errors, []);
});

test('Compare Contents shows two of the texts beside each other, and the result can be changed there', { skip, timeout: 120000 }, async t => {
  const { page, press, result, picture, errors } = await open(t), compare = async name => { await press('Compare Contents'); await page.locator('.rb-tool-window-context-menu [role^=menuitem]', { hasText: name }).click(); await page.waitForSelector('.rb-gitm-compare'); await page.waitForFunction(() => /difference/i.test(document.querySelector('.rb-gitm-compare .rb-lh-differences').textContent)); };
  const seen = () => page.evaluate(() => [...document.querySelectorAll('.rb-gitm-compare .rb-lh-what, .rb-gitm-compare .rb-lh-differences')].map(node => node.textContent)), close = async () => { await page.locator('.rb-gitm-compare .rb-gitw-tool').first().focus(); await page.keyboard.press('Escape'); await page.waitForFunction(() => !document.querySelector('.rb-gitm-compare')); };
  await press('Compare Contents'); assert.deepEqual(await page.$$eval('.rb-tool-window-context-menu [role^=menuitem]', list => list.map(node => node.textContent.trim())), ['Left and Middle', 'Right and Middle', 'Left and Right', 'Base and Left', 'Base and Middle', 'Base and Right']);
  await page.keyboard.press('Escape');
  await compare('Base and Right'); assert.deepEqual(await seen(), ['4 differences', 'Base version', 'Changes from server (revision 3fe48da6)']); await picture('merge-compare'); await close();
  await compare('Left and Middle'); assert.deepEqual(await seen(), ['3 differences', 'Your version', 'Result']);
  await page.evaluate(() => { const model = code.models().find(item => item.uri.path.startsWith('/result/')); model.pushEditOperations(null, [{ range: { startLineNumber: 60, startColumn: 1, endLineNumber: 60, endColumn: 1 }, text: 'own ' }], () => null); });
  await page.waitForFunction(() => document.querySelector('.rb-gitm-compare .rb-lh-differences').textContent === '4 differences'); await close();
  assert.match(await result(), /\nown line 59\n$/); assert.equal(await page.locator(MERGE).count(), 1);
  // F4 goes to the line in the file.
  await compare('Base and Left'); await page.locator('.rb-gitm-compare .rb-gitw-tool').first().focus(); await page.keyboard.press('F4'); assert.deepEqual((await page.evaluate('window.seen')).map(item => item.slice(0, 2)), [['jump', '/C:/shop/src/Shelf.java']]); await close();
  assert.deepEqual(errors, []);
});

test('blanks that do not count start the file over after a question, and Highlighting Differences takes the words away', { skip, timeout: 120000 }, async t => {
  const base = lines(20, { 5: '  left + right', 10: 'a b c' }), { page, menu, answer, count, result, press, errors } = await open(t, { texts: [base, lines(20, { 5: '    left  +  right', 10: 'A b c' }), lines(20, { 5: '  right + left', 10: 'a b C' })] });
  const words = () => page.locator(`${MERGE} .rb-gitm-word`).count();
  assert.deepEqual([await count(), await words() > 0], ['No changes, 2 conflicts', true]);
  await menu('Lines'); await page.evaluate('window.frames2()'); assert.equal(await words(), 0); await menu('Words'); await page.evaluate('window.frames2()'); assert.ok(await words() > 0);
  // Nothing was done yet: there is nothing to ask.
  await menu('Ignore whitespaces'); await page.waitForFunction(() => /^1 change, 1 conflict$/.test(document.querySelector('.rb-gitm-count').textContent));
  await press('Apply All Non-Conflicting Changes'); assert.match(await result(), / {2}right \+ left\n/);
  await menu('None'); await answer('Update Highlighting Settings', 'Continue Merge'); assert.equal(await count(), 'No changes, 1 conflict');
  await menu('None'); await answer('Update Highlighting Settings', 'Discard Changes and Restart Merge'); await page.waitForFunction(() => /2 conflicts/.test(document.querySelector('.rb-gitm-count').textContent));
  assert.equal(await result(), base); assert.equal(await page.evaluate('code.models().length'), 3);
  assert.deepEqual(errors, []);
});

test('a window that closes gives back how far the merge is, Accept and Save and Close say what became of the file', { skip, timeout: 120000 }, async t => {
  const { page, press, count, result, answer, errors } = await open(t), over = async () => { await page.waitForFunction(() => !document.querySelector('.merge-window') && window.outcome); return page.evaluate(() => ({ isResolved: window.outcome.isResolved, done: window.outcome.kept.parts.map(part => `${part.left}/${part.right}`).join(' ') })); };
  const button = name => page.locator(`${MERGE} .rb-gitm-footer .rb-dialog-button`, { hasText: name }).click(), again = async kept => { await page.evaluate(`window.merge(${kept ? 'window.outcome.kept' : ''})`); await page.waitForSelector(`${MERGE} .rb-gitm-panes .view-line`); await page.evaluate('window.frames2()'); };
  await press('Apply All Non-Conflicting Changes'); const text = await result(), half = 'applied/none none/applied open/open open/open none/applied';
  await page.locator(`${MERGE} .rb-gitm-tool`).first().focus(); await page.locator(`${MERGE} .rb-gitm-footer .rb-dialog-button`).first().focus(); await page.keyboard.press('Escape');
  assert.deepEqual([await over(), await page.evaluate('code.models().length'), await page.evaluate('window.seen')], [{ isResolved: false, done: half }, 0, []]);
  await again(true); assert.deepEqual([await result(), await count()], [text, 'No changes, 2 conflicts']);
  await button('Save and Close'); assert.deepEqual([await over(), await page.evaluate('window.seen')], [{ isResolved: false, done: half }, [['save', text]]]);
  await again(true); await button('Apply Changes'); await answer('Unprocessed Changes', 'Save Current Result'); assert.deepEqual(await over(), { isResolved: true, done: half.replaceAll('open', 'ignored') });
  await again(false); await button('Accept Left'); assert.deepEqual([await over(), (await page.evaluate('window.seen')).at(-1)], [{ isResolved: true, done: 'applied/none none/ignored applied/ignored applied/ignored none/ignored' }, ['accept', 'ours']]);
  assert.deepEqual(errors, []);
});

test('Show Details lists the commits of a side with their files, and the settings apply what needs no choice', { skip, timeout: 120000 }, async t => {
  const { page, result, count, picture, errors } = await open(t, { texts: ['class A {\n  int one;\n}\n', 'import java.util.Set;\nclass A {\n  int one;\n}\n', 'import java.util.Map;\nclass A {\n  int one;\n  int two;\n}\n'], settings: { 'rocketbrain.merge.applyNonConflicting': true, 'rocketbrain.merge.resolveImports': true } });
  assert.deepEqual([await result(), await count()], ['import java.util.Map;\nimport java.util.Set;\nclass A {\n  int one;\n  int two;\n}\n', 'All conflicts resolved']);
  await page.locator(`${MERGE} .rb-gitm-details`).nth(1).click(); const box = '.rb-gitd[aria-label="Changes from long"]'; await page.waitForSelector(`${box} .rb-gitd-rebase-row`);
  const rows = () => page.$$eval(`${box} .rb-gitd-rebase-row`, list => list.map(node => node.textContent)), files = () => page.$$eval(`${box} .rb-gitw-row .rb-gitw-text`, list => list.map(node => node.textContent));
  await page.waitForFunction(box => document.querySelector(`${box} .rb-gitw-row`), box); await picture('merge-details');
  assert.deepEqual([await rows(), await files(), await page.textContent(`${box} .rb-gitd-rebase-details`)], [['Second'], ['src', 'Shelf.java'], 'Second\n\nWhy Second.aaaaaaaa Ada <ada@example.test> then']);
  await page.locator(`${box} .rb-gitw-tool[aria-label="Show Diff"]`).click(); assert.deepEqual(await page.evaluate('window.seen'), [['commits', 'theirs', false], ['diff', 'src/Shelf.java', 'aa']]);
  await page.locator(`${box} label`, { hasText: 'Filter by conflicted file' }).click(); await page.waitForFunction(box => document.querySelectorAll(`${box} .rb-gitd-rebase-row`).length === 2, box);
  await page.locator(`${box} .rb-gitd-rebase-row`).nth(1).click(); await page.waitForFunction(box => /Notes\.txt/.test(document.querySelector(box).textContent), box);
  await page.locator(`${box} .rb-dialog-button`).last().click(); await page.waitForFunction(box => !document.querySelector(box), box); assert.equal(await page.locator(MERGE).count(), 1);
  assert.deepEqual(errors, []);
});
