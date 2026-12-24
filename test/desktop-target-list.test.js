'use strict';

// The list of tests, subjects and implementations at the caret (desktop/workbench/rocketbrainTargetList.ts and its command).

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');

const workbench = path.join(__dirname, '..', 'desktop', 'workbench'), runtime = browserRuntime(), browser = { skip: runtime.skip, timeout: 120_000 };
const contents = `export const ICodeEditorService = 'ICodeEditorService', IEditorService = '', ITextModelService = '', IInstantiationService = '', CodeEditorWidget = class {}, ServiceCollection = class {}, IEditorProgressService = '', emptyProgressRunner = {}, URI = {};
export const CommandsRegistry = { registerCommand(id, run) { (globalThis.rbCommands ??= {})[id] = run; return { dispose() { delete globalThis.rbCommands[id]; } }; } };`;
const codeOss = { name: 'code-oss', setup(build) { build.onResolve({ filter: /^\.\.\/(?:\.\.|contrib|services)\// }, () => ({ path: 'all', namespace: 'code-oss' })); build.onLoad({ filter: /.*/, namespace: 'code-oss' }, () => ({ contents, loader: 'js' })); } };
const colors = { foreground: '#dfe1e5', 'menu-background': '#2b2d30', 'list-activeSelectionBackground': '#2e436e', 'list-activeSelectionForeground': '#fff', 'editor-background': '#191a1c', descriptionForeground: '#868a91', disabledForeground: '#6f737a', 'testing-iconPassed': '#5fad65' };

async function open(t) {
  const started = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => started.close());
  const page = await started.newPage({ viewport: { width: 900, height: 500 }, locale: 'en-US' }), errors = []; page.on('pageerror', error => errors.push(error.message)); t.after(() => assert.deepEqual(errors, []));
  await page.setContent(`<!doctype html><style>${fs.readFileSync(path.join(workbench, 'rocketbrainWorkbench.css'), 'utf8')}:root{${Object.entries(colors).map(([name, value]) => `--vscode-${name}:${value}`).join(';')}}body{margin:0;background:#191a1c}.monaco-workbench{height:500px;font:13px sans-serif;color:var(--vscode-foreground)}</style><div class="monaco-workbench rb-workbench"><textarea id="editor" style="position:absolute;left:100px;top:50px;width:600px;height:300px"></textarea></div>`);
  const { outputFiles } = await esbuild.build({ entryPoints: [path.join(workbench, 'rocketbrainDefinitionPopup.ts')], plugins: [codeOss], bundle: true, write: false, logLevel: 'silent', format: 'iife', globalName: 'made' });
  await page.addScriptTag({ content: outputFiles[0].text });
  await page.evaluate(() => {
    const root = document.querySelector('.monaco-workbench'), node = document.querySelector('#editor'); window.caret = { left: 40, top: 60, height: 20 };
    const editor = { getPosition: () => ({ lineNumber: 1, column: 1 }), getDomNode: () => node, getScrolledVisiblePosition: () => caret }; window.connected = made.connectTargets({ root });
    window.show = request => { window.answer = undefined; node.focus(); window.last = Promise.resolve(rbCommands['rocketbrain.desktop.targets.choose']({ get: () => ({ getFocusedCodeEditor: () => editor, getActiveCodeEditor: () => editor }) }, request)).then(value => { answer = value ?? 'none'; }); };
  });
  const look = () => page.evaluate(() => { const box = document.querySelector('.rb-vision-choose'); if (!box) return undefined; const { left, top, width, height } = box.getBoundingClientRect(); return { title: box.getAttribute('aria-label'), rows: [...box.querySelectorAll('[role="option"]')].map(item => `${item.getAttribute('aria-selected') === 'true' ? '> ' : ''}${[...item.children].map(part => part.textContent).filter(Boolean).join(' | ')}`), foot: box.querySelector('.rb-vision-choose-foot')?.textContent, at: [left, top, width, height].map(Math.round) }; });
  return { page, look, show: request => page.evaluate(value => show(value), request), answer: () => page.evaluate(() => last.then(() => answer)), shot: async name => { if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, `${name}.png`) }); } };
}
const tests = { title: 'Choose Test for Calc (2 found)', create: 'Create New Test…', foot: 'Press Ctrl+Shift+F10 to run selected tests', rows: [{ label: 'CalcTest', detail: '(demo)', where: 'store', isTest: true }, { label: 'TestCalc', detail: '(demo)', where: 'store', isTest: true }] };

test('tests of a class with a row for a new one', browser, async t => {
  const { page, look, show, answer, shot } = await open(t); await show(tests); const list = await look(); await shot('targets-tests');
  assert.equal(list.title, tests.title); assert.deepEqual(list.rows, ['> CalcTest | (demo) | store', 'TestCalc | (demo) | store', 'Create New Test…']); assert.equal(list.foot, tests.foot); assert.deepEqual(list.at.slice(0, 2), [140, 130]); assert.ok(list.at[2] >= 234 && list.at[2] < 420, String(list.at)); assert.ok(list.at[3] < 160, String(list.at));
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); assert.deepEqual(await answer(), { row: 1 }); assert.equal(await look(), undefined); assert.equal(await page.evaluate(() => document.activeElement.id), 'editor');
  await show(tests); await page.keyboard.press('Control+Shift+F10'); assert.deepEqual(await answer(), { run: 0 });
  // Going up from the first row leads to the last one, which can't be run.
  await show(tests); await page.keyboard.press('ArrowUp'); await page.keyboard.press('Control+Shift+F10'); assert.ok(await look()); await page.keyboard.press('Enter'); assert.deepEqual(await answer(), { create: true });
  await show(tests); await page.click('.rb-vision-choose-all'); assert.deepEqual(await answer(), { find: true });
  await show(tests); await page.click('text=TestCalc'); assert.deepEqual(await answer(), { row: 1 }); await show(tests); await page.keyboard.press('Escape'); assert.equal(await answer(), 'none');
  await show(tests); await page.mouse.click(20, 20); assert.equal(await answer(), 'none'); assert.equal(await look(), undefined);
});

test('an empty list, a list without more rows, and one above the caret', browser, async t => {
  const { page, look, show, answer } = await open(t); await show({ title: 'Choose Test for Calc (0 found)', rows: [], create: 'Create New Test…' }); const empty = await look();
  assert.deepEqual(empty.rows, ['> Create New Test…']); assert.equal(empty.foot, undefined); assert.ok(empty.at[3] < 80, String(empty.at)); assert.equal(await page.evaluate(() => document.querySelector('.rb-vision-choose-all').disabled), true); await page.keyboard.press('Enter'); assert.deepEqual(await answer(), { create: true });
  await page.evaluate(() => { caret = { left: 40, top: 390, height: 20 }; }); await show({ title: 'Choose Implementation of Shape (3 found)', rows: ['Circle', 'Square', 'Line'].map(label => ({ label, isLibrary: label === 'Line' })) }); const above = await look();
  // As wide as its longest text.
  assert.equal(above.rows.length, 3); assert.ok(above.at[2] >= 300 && above.at[2] < 420, String(above.at)); assert.equal(await page.evaluate(() => [...document.querySelectorAll('.rb-vision-choose-library')].map(item => item.textContent).join()), 'Line'); assert.equal(above.at[1] + above.at[3], 440); await page.keyboard.press('Control+Shift+F10'); assert.ok(await look());
  // A second list takes the place of the first one.
  await page.evaluate(() => { window.first = last; show({ title: 'Other', rows: [{ label: 'One' }] }); }); assert.equal((await look()).title, 'Other'); await page.evaluate(() => connected.dispose()); assert.equal(await look(), undefined);
  await assert.rejects(page.evaluate(() => { const run = rbCommands['rocketbrain.desktop.targets.choose']; return run({}, { title: 'x', rows: [] }); }));
});

test('Choose Target of Related Symbol: a grey heading above the rows, the title alone in the head', browser, async t => {
  const { page, look, show, answer, shot } = await open(t); await page.evaluate(() => { caret = { left: 40, top: 60, height: 20 }; });
  await show({ title: 'Choose Target', caption: 'Tested classes', withoutFind: true, rows: [{ label: 'CalcFixes', detail: '(CalcFixes.java)' }, { label: 'Calc', detail: '(Calc.java)' }] }); await shot('targets-related');
  const list = await look(); assert.deepEqual(list.rows, ['> CalcFixes | (CalcFixes.java)', 'Calc | (Calc.java)']);
  assert.deepEqual(await page.evaluate(() => { const caption = document.querySelector('.rb-vision-choose-caption'), first = document.querySelector('.rb-vision-choose-row');
    return [caption.textContent, caption.getAttribute('role'), caption.getBoundingClientRect().bottom <= first.getBoundingClientRect().top, getComputedStyle(caption).textAlign, document.querySelectorAll('.rb-vision-choose-all').length]; }),
    ['Tested classes', null, true, 'center', 0]);
  // The heading is no row: Down goes from the first class to the second one.
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); assert.deepEqual(await answer(), { row: 1 });
});
