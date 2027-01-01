'use strict';

// The refactorings as the workbench shows them (desktop/workbench/rocketbrainRefactoring.ts): the name that is written in the editor
// and the windows. The editor is a small stand-in with the parts of Monaco that are used; what is changed in the files is tested in
// java-refactoring-windows.test.js.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');
const { classProject, engineFor, take } = require('./helpers/class-project');
const { fakeEditor } = require('./helpers/fake-editor');
const { placeAt, popupRows, refactoringsFor } = require('../src/java/refactor-this');

const workbench = path.join(__dirname, '..', 'desktop', 'workbench'), runtime = browserRuntime(), options = { skip: runtime.skip };
const contents = `export const ICodeEditorService = 'ICodeEditorService', IUndoRedoService = 'undoRedoService';
export const FoldingController = { get: editor => editor.folding };
export const MessageController = { get: editor => ({ showMessage: (text, position) => { editor.told = [text, position]; } }) };
export const CommandsRegistry = { registerCommand(id, run) { (globalThis.rbCommands ??= {})[id] = run; return { dispose() { delete globalThis.rbCommands[id]; } }; }, getCommand: () => undefined };`;
const codeOss = { name: 'code-oss', setup(build) {
  build.onResolve({ filter: /^\.\.\/(?:\.\.|contrib|services)\// }, () => ({ path: 'all', namespace: 'code-oss' }));
  build.onLoad({ filter: /.*/, namespace: 'code-oss' }, () => ({ contents, loader: 'js' }));
} };
const build = async more => (await esbuild.build({ entryPoints: [path.join(workbench, 'rocketbrainRefactoring.ts')], plugins: [codeOss], bundle: true, write: false, logLevel: 'silent', ...more })).outputFiles[0].text;
const colors = { foreground: '#dfe1e5', 'list-activeSelectionBackground': '#2e436e', 'list-activeSelectionForeground': '#fff', 'list-inactiveSelectionBackground': '#393b40', 'editor-background': '#191a1c', 'panel-border': '#2b2d30', 'button-background': '#3574f0', focusBorder: '#3574f0',
  'editorWidget-background': '#2b2d30', 'widget-border': '#43454a', disabledForeground: '#6f737a', descriptionForeground: '#868a91', 'input-background': '#1e1f22', errorForeground: '#f75464' };

async function open(t, text) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 900, height: 700 }, locale: 'en-US' }), errors = []; page.on('pageerror', error => errors.push(error.message)); t.after(() => assert.deepEqual(errors, []));
  await page.setContent(`<!doctype html><style>${fs.readFileSync(path.join(workbench, 'rocketbrainWorkbench.css'), 'utf8')}:root{${Object.entries(colors).map(([name, value]) => `--vscode-${name}:${value}`).join(';')}}body{margin:0;background:#1e1f22;color:#dfe1e5;font:13px "Segoe UI"}</style><div class="monaco-workbench rb-workbench vs-dark" style="position:absolute;inset:0"></div>`);
  await page.addScriptTag({ content: await build({ format: 'iife', globalName: 'made' }) });
  await page.evaluate(([source, text]) => {
    const root = document.querySelector('.monaco-workbench'); let close;
    window.editor = new Function(`return ${source}`)()(text); window.ran = []; window.state = undefined;
    const services = { get: () => ({ getFocusedCodeEditor: () => editor, getActiveCodeEditor: () => editor }) };
    window.connected = made.connectRefactoring({ root, dialogs: { get closeDialog() { return close; }, set closeDialog(value) { close = value; }, focusBack: previous => previous?.focus() }, run: async (id, ...args) => { ran.push([id, ...args]); return window.state; }, say: error => { throw error; } });
    window.call = (name, request) => rbCommands[`rocketbrain.desktop.refactoring.${name}`](services, request);
    // Answers what came out of it when it is over.
    window.begin = request => { window.answer = undefined; window.last = call('inplace', request).then(value => { window.answer = value; return value; }); };
  }, [fakeEditor.toString(), text]);
  // The window asks the extension in a timer of the page, which can be late on a busy computer.
  const see = run => page.evaluate(run), settle = async () => { await page.waitForTimeout(30); await page.evaluate(() => new Promise(done => { setTimeout(() => setTimeout(done, 5), 5); })); };
  return { page, see, settle, begin: request => page.evaluate(value => begin(value), request), done: () => page.evaluate(() => last), type: async word => { await page.evaluate(value => editor.type(value), word); await settle(); }, key: async (key, more) => { const taken = await page.evaluate(([key, more]) => editor.key(key, more), [key, more]); await settle(); return taken; },
    window: async (request, state) => { await page.evaluate(([request, state]) => { window.state = state; window.answer = undefined; window.last = call('window', request).then(value => { window.answer = value; return value; }); }, [request, state]); await page.locator('.rb-rf').waitFor(); await settle(); },
    shot: async name => { if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, `${name}.png`) }); } };
}

const text = 'class A {\n    int a(int x) {\n        return x * 2 + x * 2;\n    }\n}\n';
const line = text.indexOf('        return'), first = text.indexOf('x * 2'), second = text.indexOf('x * 2', first + 1), added = '        int i = x * 2;\n';
const edits = [{ start: line, end: line, text: added }, { start: first, end: first + 5, text: 'i' }, { start: second, end: second + 5, text: 'i' }];
const names = [[line + 12, line + 13], [first + added.length, first + added.length + 1], [second + added.length - 4, second + added.length - 3]];
const variable = { uri: 'file:///p/A.java', kind: 'variable', edits, names, primary: 0, caret: 1, choices: ['i', 'number', 'next'], sign: 'gear', hint: 'Alt+Shift+O opens the options',
  options: [{ id: 'final', label: 'Declare final', start: line + 8, end: line + 8, text: 'final ' }, { id: 'isVar', label: 'Declare var type', start: line + 8, end: line + 11, text: 'var' }, { id: 'no', label: 'Not here', off: true }] };
const body = (name, type = 'int') => `class A {\n    int a(int x) {\n        ${type} ${name} = x * 2;\n        return ${name} + ${name};\n    }\n}\n`;

const settle = r => r.settle();
test('Process Duplicates visits each range in order, keeps the selection and discards choices on cancel or a stale editor', options, async t => {
  const { page, see, done } = await open(t, 'a + b, c + d');
  const start = () => see(() => {
    editor.model.getValueLength = () => editor.text().length;
    editor.revealRangeNearTop = range => { editor.revealed = editor.model.getValueInRange(range); };
    window.last = call('duplicates', { uri: String(editor.model.uri), version: 1, ranges: [[0, 5], [7, 12]] });
  });
  const dialog = page.getByRole('alertdialog', { name: 'Process Duplicates' });
  const click = name => dialog.getByRole('button', { name, exact: true }).click();
  const marked = () => see(() => [editor.revealed, editor.marks('rb-inplace-other')]);
  await start();
  assert.deepEqual(await marked(), ['a + b', ['a + b']]);
  assert.deepEqual(await dialog.locator('.rb-dialog-actions button').allTextContents(), ['Replace', 'Skip', 'All', 'Cancel']);
  assert.equal(await see(() => document.activeElement.innerText), 'Replace');
  assert.ok(await dialog.evaluate(node => [...node.querySelectorAll('.rb-dialog-actions button')].every(button => button.offsetWidth >= 70 && button.scrollWidth <= button.clientWidth)));
  await page.keyboard.press('Enter');
  assert.deepEqual(await marked(), ['c + d', ['c + d']]);
  await click('Skip'); assert.deepEqual(await done(), [0]);
  await start(); await click('Skip'); await click('Replace'); assert.deepEqual(await done(), [1]);
  await start(); await click('Skip'); await click('All'); assert.deepEqual(await done(), [0, 1]);
  await start(); await click('Replace'); await click('Cancel'); assert.equal(await done(), undefined);
  await start(); await page.keyboard.press('Escape'); assert.equal(await done(), undefined);
  assert.deepEqual(await see(() => [editor.text(), editor.chosen(), editor.marks('rb-inplace-other')]), ['a + b, c + d', '', []]);
  await start(); await see(() => editor.type('z')); assert.equal(await done(), undefined);
  await start(); assert.equal(await done(), undefined); assert.equal(await dialog.count(), 0);
});

test('duplicate review opens only folds hiding the current occurrence, including nested folds, and checks the model after waiting', options, async t => {
  const { page, see, done } = await open(t, 'a\nb\nc\nd\ne\nf\ng\nh\ni\nj');
  await see(() => {
    const regions = [[1, 5], [2, 4], [5, 6], [7, 8], [9, 10]].map(([startLineNumber, endLineNumber]) => ({ startLineNumber, endLineNumber, isCollapsed: true }));
    editor.model.getValueLength = () => editor.text().length;
    editor.folding = { getFoldingModel: async () => ({
      getRegionsInside: (_, filter) => regions.filter(filter),
      toggleCollapseState: list => { for (const r of list) r.isCollapsed = !r.isCollapsed; }
    }) };
    editor.revealRangeNearTop = () => { editor.closed = regions.filter(r => r.isCollapsed).map(r => r.startLineNumber); };
    window.review = () => call('duplicates', { uri: String(editor.model.uri), version: 1, ranges: [[4, 10], [14, 15]] });
    window.last = review();
  });
  const dialog = page.getByRole('alertdialog', { name: 'Process Duplicates' });
  await dialog.waitFor();
  assert.deepEqual(await see(() => editor.closed), [5, 7, 9]);
  await dialog.getByRole('button', { name: 'Skip' }).click();
  await dialog.waitFor();
  assert.deepEqual(await see(() => editor.closed), [5, 9]);
  await page.keyboard.press('Escape'); await done();
  await see(() => { window.last = review(); editor.type('z'); });
  assert.equal(await done(), undefined); assert.equal(await dialog.count(), 0);
});

test('the package chooser updates the Move field and asks for validation without closing Move', options, async t => {
  const r = await open(t, text), { page, see } = r;
  page.setDefaultTimeout(3500);
  const pack = { kind: 'field', id: 'package', more: true, value: 'demo', names: ['demo'], packageRoot: '/src' };
  const request = { title: 'Move', width: 440, focus: 'package', check: 'check', token: '1', items: [
    { kind: 'radio', id: 'target', value: 'package', options: [{ id: 'package', label: 'To package', beside: pack }] }] };
  await r.window(request, { names: ['demo', 'sample.api'] });
  await page.keyboard.press('Shift+Enter');
  const box = page.getByRole('dialog', { name: 'Choose Destination Package' });
  assert.deepEqual(await see(() => ran.at(-1)), ['rocketbrain.project.javaDestination', { action: 'packages', root: '/src' }]);
  await box.getByRole('textbox').fill('sample.api'); await page.keyboard.press('Enter');
  await r.settle();
  const values = { target: 'package', package: 'sample.api' };
  assert.deepEqual(await see(() => ran.at(-1)), ['check', '1', values]);
  assert.equal(await see(() => document.activeElement.value), 'sample.api');
  await page.keyboard.press('Enter'); assert.deepEqual(await r.done(), { action: 'refactor', values });
  await r.window({ ...request, focus: 'ok' }, { off: ['package'] });
  assert.equal(await page.getByRole('button', { name: 'Choose Destination Package' }).isDisabled(), true);
});

test('Make inner class of switches fields and opens Choose Class with Shift+Enter or the browse button', options, async t => {
  const r = await open(t, text), { page, see } = r;
  page.setDefaultTimeout(3500);
  const request = { title: 'Move', width: 440, focus: 'package', check: 'check', token: '1', items: [
    { kind: 'radio', id: 'target', value: 'package', options: [
      { id: 'package', label: 'To package', beside: { kind: 'field', id: 'package', more: true, value: 'shop' } },
      { id: 'inner', label: 'Make inner class of', beside: { kind: 'field', id: 'inner', more: true, chooseClass: true, value: '' } }
    ] }] };
  await r.window(request, { off: ['inner'], block: true });
  const button = page.getByRole('button', { name: 'Choose Class', exact: true }), box = page.getByRole('dialog', { name: 'Choose Class', exact: true });
  assert.ok(await button.isDisabled());
  await see(() => { window.state = { off: ['package'], names: ['shop.Order'] }; });
  await page.getByRole('radio', { name: 'Make inner class of' }).check(); await r.settle();
  assert.ok(await page.getByRole('button', { name: 'Choose Destination Package' }).isDisabled());
  assert.ok(await button.isEnabled());
  await page.keyboard.press('Shift+Enter');
  await box.getByRole('textbox').fill('order');
  assert.deepEqual(await box.getByRole('tab').allTextContents(), ['Search by Name', 'Project']);
  await page.keyboard.press('Enter'); await r.settle();
  const values = { target: 'inner', package: 'shop', inner: 'shop.Order' };
  assert.deepEqual(await see(() => ran.at(-1)), ['check', '1', values]);
  await button.click(); await box.getByRole('textbox').fill('missing'); await page.keyboard.press('Escape');
  await page.keyboard.press('Enter'); assert.deepEqual(await r.done(), { action: 'refactor', values });
});

test('Move Static Members searches by name or chooses a class in the Project tree, keeping equal simple names distinct', options, async t => {
  const r = await open(t, text), { page, see } = r;
  page.setDefaultTimeout(3500);
  await r.window({ title: 'Move Static Members', width: 573, focus: 'to', items: [
    { kind: 'field', id: 'to', value: '', more: true, names: ['one.Box'], chooseClass: true }] }, { names: ['one.Box', 'two.Box', 'one.Box.Inner'] });
  const key = text => page.keyboard.press(text);
  const box = page.getByRole('dialog', { name: 'Choose Destination Class' }), ok = box.getByRole('button', { name: 'OK' });
  await key('Shift+Enter');
  assert.deepEqual(await box.evaluate(node => [node.offsetWidth, node.offsetHeight]), [541, 437]);
  assert.equal(await see(() => document.activeElement.getAttribute('aria-label')), 'Class name');
  assert.ok(await ok.isDisabled()); await page.keyboard.type('box');
  assert.deepEqual(await box.getByRole('option').allTextContents(), ['Box(one)', 'Box(two)', 'Inner(one.Box)']);
  await key('ArrowDown'); await key('Enter');
  assert.equal(await see(() => document.activeElement.value), 'two.Box');
  await page.getByRole('button', { name: 'Choose Destination Class' }).click();
  await box.getByRole('tab', { name: 'Project' }).click();
  assert.equal(await see(() => document.activeElement.getAttribute('role')), 'tree');
  assert.ok(await ok.isDisabled());
  await key('Home'); await key('ArrowDown'); await key('ArrowRight');
  await box.locator('[data-key="p:one.Box"]').click();
  assert.ok(await ok.isDisabled());
  await box.locator('[data-key="c:one.Box"]').click();
  assert.ok(await ok.isEnabled()); await key('Enter');
  assert.equal(await see(() => document.activeElement.value), 'one.Box');
  await key('Shift+Enter'); await key('Escape'); await key('Enter');
  assert.deepEqual(await r.done(), { action: 'refactor', values: { to: 'one.Box' } });
});

test('members are chosen in a tree under their classes', options, async t => {
  const r = await open(t, text), { page, see } = r, field = (id, label, more = {}) => ({ id, label, icon: 'symbol-field', visibility: 'private', ...more });
  const groups = [{ id: 'own', label: 'shop.Box', icon: 'symbol-class', rows: [field('b', 'names: List'), field('a', 'count: int', { visibility: 'public', isStatic: true }), field('m', 'kept(): void', { isMissing: true })] }, { id: 'up', label: 'shop.Base', icon: 'symbol-class', rows: [field('o', 'finalize(): void', { isOld: true })] }];
  const request = { title: 'Select Members', width: 750, height: 525, ok: 'OK', help: false, focus: 'members', items: [{ kind: 'list', id: 'template', label: 'Template:', value: 'one', options: [{ id: 'one', label: 'One' }, { id: 'two', label: 'Two', off: true }], more: 'Settings…', beside: 62 }, { kind: 'tree', id: 'members', label: 'Members', many: true, classes: true, missing: true, groups, chosen: ['b'] }], feet: [{ id: 'doc', label: 'Copy JavaDoc' }, { id: 'sign', label: 'Insert @Override', on: true }] };
  const rows = () => see(() => [...document.querySelectorAll('.rb-rf-tree [role=treeitem]')].map(row => `${row.getAttribute('aria-selected') === 'true' ? '* ' : ''}${row.innerText.trim()}`)), tool = label => page.locator(`.rb-rf-tree-tools [aria-label="${label}"]`), ok = page.locator('.rb-rf .rb-dialog-button', { hasText: /^OK$/ });
  await r.window(request); await r.shot('generate-tree');
  assert.deepEqual(await rows(), ['shop.Box', '* names: List', 'count: int', 'kept(): void', 'shop.Base', 'finalize(): void']);
  assert.deepEqual(await see(() => { const { offsetWidth, offsetHeight } = document.querySelector('.rb-rf'); return [offsetWidth, offsetHeight, document.activeElement.getAttribute('role'), document.querySelector('.rb-dialog-help') === null || document.querySelector('.rb-dialog-help').hidden]; }), [750, 525, 'tree', true]);
  assert.equal(await page.locator('.rb-pd-browse button').textContent(), 'Settings…'); assert.equal(await page.locator('.rb-pd-browse button').isDisabled(), true);
  await tool('Alphabetically').click(); assert.deepEqual(await rows(), ['shop.Box', 'count: int', 'kept(): void', '* names: List', 'shop.Base', 'finalize(): void']);
  await tool('Show methods to implement').click(); await tool('Show Classes').click(); assert.deepEqual(await rows(), ['count: int', 'finalize(): void', '* names: List']);
  // A button above the tree leaves the keyboard there.
  assert.equal(await see(() => document.activeElement.getAttribute('role')), 'tree'); await page.keyboard.press('Control+a'); assert.deepEqual(await rows(), ['* count: int', '* finalize(): void', '* names: List']);
  await tool('Show Classes').click(); await tool('Collapse All').click(); assert.deepEqual(await rows(), ['* shop.Box', '* shop.Base']); assert.equal(await ok.isDisabled(), true); await tool('Expand All').click(); assert.equal((await rows()).length, 5);
  await page.locator('.rb-rf-tree [role=treeitem]', { hasText: 'count' }).click(); await page.locator('.rb-rf-tree [role=treeitem]', { hasText: 'names' }).click({ modifiers: ['Control'] }); await page.locator('.rb-rf-feet input').first().click(); assert.equal(await ok.isDisabled(), false);
  await page.locator('.rb-rf-tree [role=tree]').or(page.locator('.rb-rf-tree[role=tree]')).first().focus(); await page.keyboard.press('Enter'); await settle(r);
  assert.deepEqual(await see(() => answer), { action: 'refactor', values: { template: 'one', members: ['a', 'b'], doc: true, sign: true } });
  // Select None goes on without members, where that means something.
  await r.window({ ...request, none: true, items: [{ ...request.items[1], empty: true, classes: false, missing: undefined }] }); assert.equal(await tool('Show Classes').isDisabled(), true); assert.equal(await tool('Show methods to implement').count(), 0);
  await page.locator('.rb-rf .rb-dialog-button', { hasText: 'Select None' }).click(); await settle(r); assert.deepEqual(await see(() => answer), { action: 'refactor', values: { members: [], doc: false, sign: true } });
  // The pages of a wizard.
  await r.window({ title: 'Pages', width: 442, ok: 'Next', back: true, items: [{ kind: 'line', text: 'Choose' }, { kind: 'check', id: 'on', label: 'On', on: true }] }); await r.shot('generate-page'); assert.deepEqual((await page.locator('.rb-rf .rb-dialog-button').allTextContents()).slice(0, 3), ['?', 'Previous', 'Next']);
  await page.locator('.rb-rf .rb-dialog-button', { hasText: 'Previous' }).click(); await settle(r); assert.deepEqual(await see(() => answer), { action: 'back', values: { on: true } });
});

test('the popup of Generate has no numbers', options, async t => {
  const r = await open(t, text), { page, see } = r;
  await page.evaluate(() => { window.answer = 'open'; call('choose', { title: 'Generate', plain: true, rows: [{ label: 'Constructor' }, { label: 'Override Methods…', key: 'Ctrl+O', line: true }, { label: 'Copyright', off: true, line: true }] }).then(value => { window.answer = value; }); }); await page.locator('.rb-numbered').waitFor(); await r.shot('generate-popup');
  assert.equal(await page.locator('.rb-numbered-number').count(), 0); assert.ok(await see(() => document.querySelector('.rb-numbered').offsetWidth) >= 200);
  await page.keyboard.press('2'); assert.equal(await see(() => answer), 'open'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); await r.settle(); assert.equal(await see(() => answer), 1);
});

test('a numbered popup ends when a key takes the focus away, and does not take it back', options, async t => {
  const { page, see, settle } = await open(t, text), start = plain => page.evaluate(plain => { window.answer = 'open'; window.ended = 0; editor.focus = () => { ended++; }; document.querySelector('#tool')?.remove(); const root = document.querySelector('.monaco-workbench'), tool = document.createElement('input'); tool.id = 'tool'; root.append(tool);
    // What the workbench does with the keys that the popup leaves to it.
    window.onkeydown = event => { if (event.altKey && event.key === '1' || event.ctrlKey && event.key === 'z') tool.focus(); if (event.ctrlKey && event.key === 's') event.preventDefault(); }; call('choose', { title: 'Generate', plain, rows: [{ label: 'Constructor' }, { label: 'Getter' }] }).then(value => { window.answer = value; }); }, plain).then(() => page.locator('.rb-numbered').waitFor());
  for (const plain of [true, false]) for (const key of ['Alt+1', 'Control+z']) { await start(plain); await page.keyboard.press('ArrowDown'); await page.keyboard.press(key); await settle(); assert.deepEqual(await see(() => [answer === undefined, document.querySelectorAll('.rb-numbered').length, document.activeElement.id, ended]), [true, 0, 'tool', 0], `${key}, ${plain}`); }
  // A key that leaves the focus there leaves the popup as well, and so does somebody who takes the focus without a key.
  await start(true); await page.keyboard.press('Control+s'); await settle(); assert.deepEqual(await see(() => [answer, document.querySelectorAll('.rb-numbered').length]), ['open', 1]); await page.keyboard.press('Escape'); await settle(); assert.deepEqual(await see(() => [answer === undefined, ended]), [true, 1]);
  await start(true); await see(() => document.querySelector('#tool').focus()); await settle(); assert.equal(await see(() => document.querySelectorAll('.rb-numbered').length), 1); await page.locator('.rb-numbered-row').nth(1).click(); await settle(); assert.equal(await see(() => answer), 1);
});

test('a list of ways to write something shows each in the text while it is chosen', options, async t => {
  const r = await open(t, text), { page, see } = r, now = () => see(() => editor.getModel().getValue()), before = await now(), at = { startLineNumber: 1, startColumn: 1, endLineNumber: 1, endColumn: 1 };
  const ask = more => page.evaluate(more => { window.answer = 'open'; call('choose', { title: 'Change Modifier', plain: true, uri: editor.getModel().uri.toString(), now: 1, rows: ['public', 'package-private', 'private'].map((label, index) => ({ label, edits: index === 1 ? [] : [{ range: more.at, text: label + ' ' }] })), ...more.request }).then(value => { window.answer = value; }); }, { at, ...more });
  await ask({}); await page.locator('.rb-numbered').waitFor(); assert.equal(await page.locator('.rb-numbered-row[aria-selected="true"]').textContent(), 'package-private'); assert.equal(await now(), before);
  await page.keyboard.press('ArrowDown'); assert.equal(await now(), `private ${before}`); await page.keyboard.press('ArrowDown'); assert.equal(await now(), `public ${before}`); await page.keyboard.press('Escape'); await r.settle(); assert.deepEqual([await now(), await see(() => answer)], [before, undefined]);
  // Who asked writes the chosen one, so that it is one step to undo.
  await ask({}); await page.keyboard.press('ArrowUp'); await page.keyboard.press('Enter'); await r.settle(); assert.deepEqual([await now(), await see(() => answer)], [before, 0]);
  await ask({ request: { uri: 'file:///other' } }); await page.keyboard.press('ArrowDown'); assert.equal(await now(), before, 'another file is in front'); await page.keyboard.press('Escape');
});

test('two changes after each other become one that names the first text', async () => {
  const module_ = { exports: {} }; new Function('module', 'exports', 'require', await build({ format: 'cjs' }))(module_, module_.exports, require);
  const { composeInplace, refactorCode, validRefactorWindow } = module_.exports, apply = (value, list) => [...list].sort((a, b) => b.start - a.start).reduce((now, edit) => now.slice(0, edit.start) + edit.text + now.slice(edit.end), value);
  const then = [...names.map(([start, end]) => ({ start, end, text: 'total' })), { start: line + 8, end: line + 8, text: 'final ' }];
  const single = composeInplace(text, edits, then);
  assert.equal(apply(text, single), apply(apply(text, edits), then)); assert.equal(apply(text, single), body('total', 'final int'));
  assert.deepEqual(composeInplace('abc', [{ start: 1, end: 2, text: 'x' }], [{ start: 1, end: 2, text: 'b' }]), []);
  assert.equal(validRefactorWindow({ title: 'A', width: 300, items: [{ kind: 'line', text: 'a' }] }), true); assert.equal(validRefactorWindow({ title: 'A', items: [] }), false); assert.equal(typeof refactorCode, 'function');
});

test('the name is written in the editor: all places follow, Enter keeps it as one step', options, async t => {
  const r = await open(t, text), { page, see } = r;
  const before = await see(() => structuredClone(editor.getRawOptions())); assert.equal(before.quickSuggestions.other, 'on');
  await r.begin(variable);
  assert.equal(await see(() => editor.text()), body('i')); assert.equal(await see(() => editor.chosen()), 'i'); const quiet = await see(() => structuredClone(editor.getRawOptions())); assert.deepEqual([quiet.quickSuggestions.other, quiet.suggestOnTriggerCharacters, quiet.parameterHints.enabled, quiet.occurrencesHighlight], ['off', false, false, 'off']);
  assert.deepEqual(await page.locator('.rb-inplace-row').allTextContents(), ['i', 'number', 'next']); assert.equal(await page.locator('.rb-inplace-hint').textContent(), 'Alt+Shift+O opens the options');
  await r.shot('inplace');
  await r.type('su');
  assert.equal(await see(() => editor.text()), body('su')); assert.deepEqual(await see(() => editor.marks('rb-inplace-other')), ['su', 'su']); assert.equal(await page.locator('.rb-inplace-row').count(), 0);
  assert.equal(await r.key('Enter'), true);
  assert.deepEqual(await r.done(), { action: 'done', name: 'su', options: [] });
  assert.equal(await see(() => editor.text()), body('su')); assert.ok((await see(() => editor.caret())).includes('return |su + su'));
  assert.equal(await page.locator('.rb-inplace-list').count(), 0); assert.deepEqual(await see(() => editor.marks('rb-inplace-name')), []);
  assert.deepEqual(await see(() => structuredClone(editor.getRawOptions())), before, 'lists and hints open by themselves again');
  await see(() => editor.model.undo()); assert.equal(await see(() => editor.text()), text, 'one step back');
});

test('what was written for the change alone goes back with it', options, async t => {
  const start = text.replace('x * 2;', 'x * 2');
  for (const isJoined of [true, false]) {
    const r = await open(t, start), { see } = r; await see(() => { const at = editor.model.getPositionAt(editor.text().indexOf('\n    }')), { lineNumber, column } = at; editor.executeEdits('', [{ range: { startLineNumber: lineNumber, startColumn: column, endLineNumber: lineNumber, endColumn: column }, text: ';' }]); editor.pushUndoStop(); });
    assert.equal(await see(() => editor.text()), text); await r.begin({ ...variable, isJoined }); await r.type('su'); await r.key('Enter'); await r.done(); assert.equal(await see(() => editor.text()), body('su'));
    await see(() => editor.model.undo()); assert.equal(await see(() => editor.text()), isJoined ? start : text);
    // Escape takes back the change, and who wrote the rest does so with that.
    await see(() => editor.model.getValue()); if (!isJoined) { await r.begin({ ...variable, isJoined: true }); await r.key('Escape'); await r.done(); assert.equal(await see(() => editor.text()), text); }
  }
});

test('no name is written into another text than the one its places belong to', options, async t => {
  const r = await open(t, text), version = await r.see(() => editor.getModel().getVersionId()); await r.begin({ ...variable, version: version + 1 }); await r.done(); assert.equal(await r.see(() => answer === undefined && editor.getModel().getValue()), text);
  await r.begin({ ...variable, version }); await r.settle(); assert.equal(await r.see(() => editor.getModel().getValue()), body('i')); await r.key('Escape'); await r.done(); assert.equal(await r.see(() => editor.getModel().getValue()), text);
});

test('names are chosen with the arrows, and Escape takes everything back', options, async t => {
  const r = await open(t, text), { page, see } = r;
  await r.begin(variable); await r.key('ArrowDown');
  assert.equal(await see(() => editor.text()), body('number')); assert.equal(await page.locator('.rb-inplace-row.rb-selected').textContent(), 'number');
  await r.key('ArrowDown'); assert.equal(await see(() => editor.text()), body('next')); await r.key('ArrowDown'); assert.equal(await see(() => editor.text()), body('i'));
  await page.locator('.rb-inplace-row', { hasText: 'number' }).click(); assert.equal(await see(() => editor.text()), body('number'));
  await r.key('Escape'); assert.equal((await r.done()).action, 'cancel'); assert.equal(await see(() => editor.text()), text);
  // A name that can't be one is no name.
  await r.begin(variable); await r.type('1x'); await r.key('Enter'); assert.equal((await r.done()).action, 'cancel'); assert.equal(await see(() => editor.text()), text);
});

test('the options change words of the new line, and go with it in one step', options, async t => {
  const r = await open(t, text), { page, see } = r, box = name => page.getByRole('checkbox', { name });
  await r.begin(variable); await r.key('o', { altKey: true, shiftKey: true, code: 'KeyO' });
  await page.locator('.rb-inplace-options').waitFor(); await r.shot('inplace-options'); assert.equal(await box('Not here').isDisabled(), true);
  await box('Declare final').check(); assert.equal(await see(() => editor.text()), body('i', 'final int'));
  await box('Declare var type').check(); assert.equal(await see(() => editor.text()), body('i', 'final var'));
  await box('Declare var type').uncheck(); assert.equal(await see(() => editor.text()), body('i', 'final int'));
  await r.key('Enter'); assert.deepEqual(await r.done(), { action: 'done', name: 'i', options: ['final'] }); assert.equal(await see(() => editor.text()), body('i', 'final int'));
  await see(() => editor.model.undo()); assert.equal(await see(() => editor.text()), text);
  // An option that was on the last time is on from the beginning.
  await r.begin({ ...variable, options: [{ ...variable.options[0], on: true }] }); assert.equal(await see(() => editor.text()), body('i', 'final int')); await r.key('Escape'); await r.done(); assert.equal(await see(() => editor.text()), text);
});

test('the same key once more: the window or the options. Another refactoring takes the name first', options, async t => {
  const r = await open(t, text), { page, see } = r, again = kind => page.evaluate(value => call('again', { kind: value }), kind);
  assert.equal(await again('variable'), false, 'nothing is written');
  await r.begin(variable); assert.equal(await again('variable'), true); await page.locator('.rb-inplace-options').waitFor(); await r.key('Escape'); await r.done();
  await r.begin({ ...variable, kind: 'constant', window: true }); await r.type('sum'); assert.equal(await again('constant'), true);
  assert.deepEqual(await r.done(), { action: 'more', name: 'sum', options: [] }); assert.equal(await see(() => editor.text()), text, 'the window starts from the old text');
  await r.begin(variable); await r.type('sum'); assert.equal(await again('rename'), false); assert.equal((await r.done()).action, 'done'); assert.equal(await see(() => editor.text()), body('sum'));
});

test('Rename and parameters leave the text to the extension; typing elsewhere ends the name', options, async t => {
  const r = await open(t, text), { page, see } = r, all = [...text.matchAll(/\bx\b/gu)].map(({ index }) => [index, index + 1]);
  await r.begin({ uri: 'file:///p/A.java', kind: 'rename', window: true, edits: [], names: all, primary: 1, sign: 'rename', back: true });
  await r.type('value'); assert.equal(await see(() => editor.text()), text.replace(/\bx\b/gu, 'value')); await r.key('Tab');
  assert.deepEqual(await r.done(), { action: 'done', name: 'value', options: [] }); assert.equal(await see(() => editor.text()), text);
  await r.begin({ ...variable, sign: 'delegate', options: [{ id: 'delegate', label: 'Delegate', again: true }] }); await r.key('o', { altKey: true, shiftKey: true, code: 'KeyO' });
  assert.deepEqual(await r.done(), { action: 'option', name: 'i', options: [], changed: 'delegate' }); assert.equal(await see(() => editor.text()), text);
  await r.begin(variable); await r.type('sum'); await see(() => { editor.type('!', { start: 0, end: 0 }); });
  assert.equal((await r.done()).action, 'done'); assert.equal(await see(() => editor.text()), `!${body('sum')}`);
  // Another file is in front by now.
  assert.equal(await page.evaluate(request => call('inplace', { ...request, uri: 'file:///p/B.java' }), variable) ?? null, null);
  assert.equal(await page.evaluate(() => call('hint', { message: 'Not here.' })), true); assert.equal((await see(() => editor.told))[0], 'Not here.');
});

/** Rename of the x of the second line of `text`: the parameter and its two uses. */
const renamed = { uri: 'file:///p/A.java', kind: 'rename', window: true, edits: [], names: [...text.matchAll(/\bx\b/gu)].map(({ index }) => [index, index + 1]), primary: 1, sign: 'rename', back: true };

test('Ctrl+A chooses the name and not the whole text', { ...options, timeout: 60000 }, async t => {
  const r = await open(t, text), { see } = r, all = () => r.key('a', { ctrlKey: true, code: 'KeyA' });
  await r.begin(renamed); assert.equal(await all(), true, 'the editor does not get the key'); assert.equal(await see(() => editor.chosen()), 'x');
  await r.type('va'); assert.equal(await all(), true); assert.equal(await see(() => editor.chosen()), 'va'); await r.type('load'); assert.equal(await see(() => editor.text()), text.replace(/\bx\b/gu, 'load'));
  await r.key('Enter'); assert.deepEqual(await r.done(), { action: 'done', name: 'load', options: [] }); assert.equal(await see(() => editor.text()), text);
  // Other keys and a caret that is somewhere else are for the editor. A key that writes no Latin letter is told by its place.
  await r.begin(renamed); assert.equal(await r.key('q', { ctrlKey: true, code: 'KeyA' }), false); assert.equal(await r.key('A', { ctrlKey: true, shiftKey: true, code: 'KeyA' }), false); assert.equal(await r.key('\u0444', { ctrlKey: true, code: 'KeyA' }), true);
  await see(() => editor.setPosition({ lineNumber: 1, column: 3 })); assert.equal(await all(), false); await r.key('Escape'); await r.done();
});

test('what is typed over more than the name ends it without a wrong name', { ...options, timeout: 60000 }, async t => {
  const r = await open(t, text), { see } = r, over = (from, to) => r.page.evaluate(([start, end]) => { const { model } = editor, a = model.getPositionAt(start), b = model.getPositionAt(end); editor.setSelection({ startLineNumber: a.lineNumber, startColumn: a.column, endLineNumber: b.lineNumber, endColumn: b.column }); }, [from, to]);
  const at = renamed.names[1][0], line = text.lastIndexOf('\n', at) + 1;
  // Shift+Home and a letter: no name is left, and the other places have the old one again.
  await r.begin(renamed); await r.type('va'); const now = await see(() => editor.text()), start = now.lastIndexOf('\n', now.indexOf('return')) + 1, end = now.indexOf('va', start) + 2; await over(start, end); await r.type('q');
  assert.deepEqual(await r.done(), { action: 'cancel', name: '', options: [] }); assert.equal(await see(() => editor.text()), `${text.slice(0, line)}q${text.slice(at + 1)}`);
  // The whole text.
  const whole = await open(t, text); await whole.begin(renamed); await whole.page.evaluate(() => editor.setSelection(editor.model.getFullModelRange())); await whole.type('load'); assert.equal((await whole.done()).action, 'cancel'); assert.equal(await whole.see(() => editor.text()), 'load');
});

test('a sign too many that is taken away goes on with the name, and what is typed behind it stays', { ...options, timeout: 60000 }, async t => {
  const r = await open(t, text), { see } = r, back = () => see(() => editor.trigger('keyboard', 'deleteLeft', {}));
  await r.begin(renamed); await back(); await back(); await back(); await r.type('sum'); await r.key('Enter');
  assert.deepEqual(await r.done(), { action: 'done', name: 'sum', options: [] }); assert.equal(await see(() => editor.text()), text);
  // Behind the name in its own line: the new letter stays. Rename looks for the old name in the text, so the places have it again.
  await r.begin(renamed); await r.type('sum'); await see(() => { const place = editor.model.getValue().indexOf(' * 2;'); editor.type('9', { start: place + 4, end: place + 4 }); });
  assert.deepEqual(await r.done(), { action: 'done', name: 'sum', options: [] }); assert.equal(await see(() => editor.text()), text.replace(' * 2;', ' * 29;'));
});

test('no empty box stands below a name without proposals', options, async t => {
  // The editor writes how a widget is shown on the element itself.
  const r = await open(t, text), list = r.page.locator('.rb-inplace-list'), show = () => r.page.evaluate(() => { document.querySelector('.rb-inplace-list').style.display = 'block'; });
  await r.begin(renamed); await list.waitFor({ state: 'attached' }); await show(); assert.equal(await list.isVisible(), false); await r.key('Escape'); await r.done();
  await r.begin(variable); await show(); assert.equal(await list.isVisible(), true); await r.key('Escape'); await r.done();
});

test('Table alias: the comment sign stands after the name, and Escape keeps the name as it is', options, async t => {
  const r = await open(t, text), { page, see } = r, alias = { ...variable, kind: 'alias', choices: undefined, hint: undefined, sign: 'comments', keep: true };
  await r.begin(alias); assert.equal(await see(() => editor.text()), body('i')); assert.deepEqual(await see(() => editor.signs()), [['rb-inplace-sign rb-inplace-comments', '\u2009\u2009//\u2009']]);
  await r.shot('inplace-alias');
  await r.type('su'); await r.key('Escape');
  assert.deepEqual(await r.done(), { action: 'done', name: 'su', options: [] }); assert.equal(await see(() => editor.text()), body('su'));
  await see(() => editor.model.undo()); assert.equal(await see(() => editor.text()), text, 'one step back');
  await r.begin(alias); await r.key('Escape'); assert.equal((await r.done()).action, 'done'); assert.equal(await see(() => editor.text()), body('i'));
  // DataGrip leaves the alias selected.
  const selected = () => see(() => editor.getModel().getValueInRange(editor.getSelection())); await r.begin({ ...alias, isSelected: true }); await r.type('sum'); await r.key('Enter'); await r.done(); assert.equal(await selected(), 'sum');
  await r.begin(alias); await r.key('Enter'); await r.done(); assert.equal(await selected(), '');
});

test('a constant shows its declaration above the name', options, async t => {
  const r = await open(t, text), { page } = r;
  await r.begin({ ...variable, kind: 'constant', window: true, balloon: [line + 8, line + added.length - 1], options: [{ id: 'move', label: 'Move to another class', off: true }] });
  assert.equal(await page.locator('.rb-inplace-code').textContent(), 'int i = x * 2;'); assert.equal(await page.getByRole('checkbox', { name: 'Move to another class' }).isDisabled(), true);
  await r.type('sum'); assert.equal(await page.locator('.rb-inplace-code').textContent(), 'int sum = x * 2;'); await r.shot('inplace-balloon'); await r.key('Escape'); await r.done();
});

const signature = { title: 'Change Signature', width: 593, preview: true, focus: 'parameters', check: 'check', token: '7', items: [
  { kind: 'row', items: [{ kind: 'list', id: 'visibility', label: 'Visibility:', value: 'public', options: [{ id: 'public', label: 'public' }, { id: 'private', label: 'private' }], width: 137 }, { kind: 'field', id: 'type', label: 'Return type:', value: 'int', code: true, width: 200 }, { kind: 'field', id: 'name', label: 'Name:', value: 'twice', code: true, width: 200 }] },
  { kind: 'tabs', height: 170, tabs: [{ label: 'Parameters', items: [{ kind: 'parameters', id: 'parameters', rows: [{ from: 0, type: 'int', name: 'value' }, { from: 1, type: 'String', name: 'name' }] }] }, { label: 'Exceptions', items: [{ kind: 'types', id: 'exceptions', label: 'Type:', rows: ['IOException'] }] }] },
  { kind: 'row', items: [{ kind: 'label', text: 'Method calls:' }, { kind: 'radio', id: 'calls', value: 'change', row: true, options: [{ id: 'change', label: 'Modify' }, { id: 'delegate', label: 'Delegate via overloading method' }] }] }, { kind: 'line', text: 'Signature Preview' }, { kind: 'code', id: 'code', height: 90 }] };

test('Change Signature: parameters with the keyboard, exceptions, the preview and what is wrong', options, async t => {
  const r = await open(t, text), { page, see, settle } = r, rows = () => page.locator('.rb-rf-row').evaluateAll(list => list.map(row => [...row.children].map(part => part.querySelector('input')?.value ?? part.textContent).join('|')));
  await r.window(signature, { code: 'public int twice(int value)' });
  assert.equal(await page.locator('.rb-rf').evaluate(dialog => dialog.offsetWidth), 593); assert.equal(await page.locator('.rb-rf-code').textContent(), 'public int twice(int value)');
  assert.deepEqual(await page.locator('.rb-rf-code .rb-sql-preview-keyword').allTextContents(), ['public', 'int', 'int']); assert.equal(await page.locator('.rb-rf-code .rb-sql-preview-keyword').first().evaluate(word => getComputedStyle(word).color), 'rgb(86, 156, 214)');
  assert.equal(await page.locator('.rb-rf-rows[role="listbox"]').evaluate(list => list === document.activeElement), true);
  await page.keyboard.press('ArrowDown'); assert.deepEqual(await rows(), ['int|value', 'String|name']); await page.keyboard.press('Alt+ArrowDown'); assert.equal((await rows())[0], 'String|name');
  await page.keyboard.press('Alt+Insert'); await page.keyboard.type('long'); await page.keyboard.press('Tab'); await page.keyboard.type('times'); await page.keyboard.press('Tab'); await page.keyboard.type('2L'); await settle();
  const seen = await page.locator('.rb-rf-open').evaluate(row => { const list = row.parentElement.getBoundingClientRect(), own = row.getBoundingClientRect(); return own.bottom <= list.bottom + 1; }); assert.equal(seen, true, 'the opened row can be seen'); await r.shot('signature');
  const [, token, values] = (await see(() => ran)).at(-1);
  assert.equal(token, '7'); assert.deepEqual(values.parameters, [{ from: 1, type: 'String', name: 'name' }, { from: 0, type: 'int', name: 'value' }, { from: -1, type: 'long', name: 'times', value: '2L' }]);
  // What the extension finds wrong stands in the window and keeps it open.
  await see(() => { window.state = { error: 'A parameter has no type.', block: true }; }); await page.getByLabel('Name:').first().fill('thrice'); await settle();
  assert.equal(await page.getByRole('button', { name: 'Refactor' }).isDisabled(), true); assert.equal(await page.getByRole('button', { name: 'Preview' }).isDisabled(), true); assert.ok((await page.locator('.rb-rf').textContent()).includes('A parameter has no type.'));
  await see(() => { window.state = { code: 'x', off: ['visibility'] }; }); await page.getByRole('tab', { name: 'Exceptions' }).click(); await page.getByRole('textbox', { name: 'Type:', exact: true }).focus(); await page.keyboard.press('Alt+Insert'); await page.keyboard.type('Oops'); await settle();
  assert.equal(await page.getByRole('combobox').first().isDisabled(), true); await page.getByText('Delegate via overloading method').click(); await settle(); await r.shot('signature-exceptions');
  await page.getByRole('button', { name: 'Preview' }).click(); const { action, values: all } = await r.done();
  assert.deepEqual([action, all.name, all.exceptions, all.calls, all.parameters.length], ['preview', 'thrice', ['IOException', 'Oops'], 'delegate', 3]); assert.equal(await page.locator('.rb-rf').count(), 0);
});

test('a field, its radio groups, and the parameters of an extracted method', options, async t => {
  const r = await open(t, text), { page, settle } = r;
  await r.window({ title: 'Introduce Field', width: 346, ok: 'OK', focus: 'name', items: [{ kind: 'field', id: 'name', label: 'Name:', value: 'sum', names: ['sum', 'i'] }, { kind: 'row', items: [{ kind: 'radio', id: 'place', label: 'Initialize in', value: 'method', options: [{ id: 'method', label: 'Current method' }, { id: 'declaration', label: 'Field declaration', off: true }] },
    { kind: 'radio', id: 'visibility', label: 'Visibility', value: 'private', options: ['private', 'package', 'protected', 'public'].map(id => ({ id, label: id })) }] }, { kind: 'check', id: 'final', label: 'Declare final', on: false }] });
  const tops = await page.locator('.rb-rf-radio').evaluateAll(list => list.map(group => Math.round(group.getBoundingClientRect().top))); assert.equal(tops[0], tops[1], 'both groups begin at the same height'); await r.shot('field');
  assert.equal(await page.getByRole('radio', { name: 'Field declaration' }).isDisabled(), true); assert.equal(await page.getByLabel('Name:').evaluate(input => input === document.activeElement), true);
  await page.keyboard.type('total'); await page.getByRole('radio', { name: 'public' }).check(); await page.keyboard.press('Enter');
  assert.deepEqual(await r.done(), { action: 'refactor', values: { name: 'total', place: 'method', visibility: 'public', final: false } });

  await r.window({ title: 'Extract Method', width: 540, items: [{ kind: 'slots', id: 'slots', height: 150, rows: [{ from: 0, type: 'int', name: 'x', on: true }, { from: 1, type: 'int', name: 'y', on: true }] }] });
  await page.getByRole('textbox', { name: 'Name' }).nth(1).fill('times'); await page.keyboard.press('Alt+ArrowUp'); await page.getByRole('checkbox', { name: 'Pass x' }).uncheck(); await settle(); await r.shot('slots');
  await page.getByRole('button', { name: 'Refactor' }).click();
  assert.deepEqual((await r.done()).values.slots, [{ from: 1, type: 'int', name: 'times', on: true }, { from: 0, type: 'int', name: 'x', on: false }]);
  await r.window({ title: 'Inline Method', width: 427, items: [{ kind: 'radio', id: 'scope', value: 'all', options: [{ id: 'all', label: 'All' }, { id: 'one', label: 'One' }] }, { kind: 'check', id: 'comments', label: 'Search in comments and strings', off: true }] });
  await page.keyboard.press('Escape'); assert.equal(await r.done() ?? null, null);
});

/** The window of a class refactoring as the extension asks for it. */
async function asked(t, kind, at) { const project = classProject(t, at); await project.run(kind, ...at.replies ?? []); return project.seen.windows.at(-1); }
const sized = page => page.locator('.rb-rf').evaluate(dialog => dialog.offsetWidth);

test('Move Instance Method focuses the instance list, with Visibility at its right', options, async t => {
  const r = await open(t, text), { page } = r;
  page.setDefaultTimeout(3500);
  const file = 'shop/Source.java', own = {
    [file]: 'package shop;\npublic final class Source { public int total(Target target, int n) { return target.base() + n; } public int run() { return total(new Target(), 40); } }',
    'shop/Target.java': 'package shop;\npublic final class Target { public int base() { return 2; } }'
  };
  const request = await asked(t, 'move', { file, own, caret: 'total(', from: 1 });
  assert.equal(request?.title, 'Move Instance Method');
  await r.window(request, {});
  const list = page.getByRole('listbox'), visibility = page.getByRole('group', { name: 'Visibility' });
  assert.equal(await sized(page), 440);
  assert.ok(await list.evaluate(node => node === document.activeElement));
  assert.equal(await list.getByRole('option', { selected: true }).textContent(), 'Target target');
  assert.ok((await visibility.boundingBox()).x > (await list.boundingBox()).x);
  assert.ok(await visibility.getByLabel('Escalate').isChecked());
  assert.ok(await visibility.getByLabel('Private').isDisabled());
  assert.ok(!await page.getByLabel('Open in editor').isChecked());
  await page.getByLabel('Open in editor').check();
  await page.getByRole('button', { name: 'Preview', exact: true }).click();
  const answer = await r.done();
  assert.ok(answer.action === 'preview' && answer.values.open && answer.values.visibility === 'escalate');
});

test('F6 on a non-static inner class shows the outer instance and the parameter name', options, async t => {
  const r = await open(t, text), { page, see } = r;
  page.setDefaultTimeout(3500);
  const file = 'shop/Invoice.java', own = { [file]: 'package shop;\npublic class Invoice {\n    int total;\n    public class Line { public Line(int n) { total = n; } }\n}\n' };
  const request = await asked(t, 'move', { file, own, caret: 'class Line', from: 7 });
  assert.equal(request.title, 'Move Inner to Upper Level');
  await r.window(request, {});
  const dialog = page.getByRole('dialog', { name: request.title }), outer = dialog.getByLabel("Pass outer class' instance as a parameter");
  const field = dialog.getByLabel('Parameter name:'), preview = dialog.getByRole('button', { name: 'Preview' });
  assert.equal(await sized(page), 440);
  assert.ok(await outer.isChecked()); assert.equal(await field.inputValue(), 'invoice'); assert.ok(await field.isEnabled());
  await see(() => { window.state = { off: ['parameter'], block: true }; });
  await outer.uncheck(); await r.settle();
  assert.ok(await field.isDisabled() && await preview.isDisabled());
  await see(() => { window.state = { off: [] }; });
  await outer.check(); await r.settle();
  assert.ok(await field.isEnabled() && await preview.isEnabled());
  await preview.click(); const answer = await r.done();
  assert.ok(answer.action === 'preview' && answer.values.outer && answer.values.parameter === 'invoice');
});

test('Move Inner to Upper Level shows the package picker and disables the outer parameter for a static class', options, async t => {
  const r = await open(t, text), { page } = r;
  page.setDefaultTimeout(3500);
  const file = 'shop/Order.java', own = { [file]: 'package shop;\npublic class Order {\n    public static class Parcel {}\n}\n' };
  const request = await asked(t, 'move', { file, own, caret: 'class Parcel', from: 8, replies: [v => v] });
  assert.equal(request.title, 'Move Inner to Upper Level');
  await r.window(request, {});
  assert.equal(await sized(page), 440);
  assert.equal(await page.evaluate(() => document.activeElement.value), 'Parcel');
  const dialog = page.getByRole('dialog', { name: request.title });
  assert.ok(await dialog.getByLabel("Pass outer class' instance as a parameter").isDisabled());
  assert.ok(await dialog.getByLabel('Parameter name:').isDisabled());
  await dialog.getByLabel('Package name:', { exact: true }).press('Shift+Enter');
  await page.getByRole('dialog', { name: 'Choose Destination Package' }).waitFor();
  await page.keyboard.press('Escape');
  await dialog.getByLabel('Open in editor').check();
  await dialog.getByRole('button', { name: 'Preview' }).click();
  const result = await r.done();
  assert.equal(result.action, 'preview'); assert.ok(result.values.open && !result.values.outer);
});

test('Extract Interface and Superclass: members with the keyboard, and Make Abstract only for chosen ones', options, async t => {
  const r = await open(t, text), { page, see, settle } = r, request = await asked(t, 'extractInterface', { caret: 'class Crate', from: 7 }), row = name => page.locator('.rb-rf-members tbody tr').filter({ hasText: name });
  await r.window(request); assert.equal(await sized(page), 530); await r.shot('extract-interface');
  assert.deepEqual(await page.locator('.rb-rf-members th').allTextContents(), ['', 'Member', 'Make Abstract']); assert.equal(await page.getByLabel('Interface name:').evaluate(input => input === document.activeElement && input.selectionEnd - input.selectionStart === input.value.length), true);
  assert.deepEqual(await row('doubled').locator('input').evaluateAll(list => list.map(input => [input.checked, input.disabled])), [[false, false], [true, true]]);
  await page.locator('.rb-rf-members').focus(); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Shift+ArrowDown'); await page.keyboard.press(' '); await settle();
  const [, , values] = (await see(() => ran)).at(-1); assert.deepEqual(values.members.on.map(id => id.split(' ')[0]), ['method', 'method']); assert.equal(values.members.second.length, 1);
  await page.keyboard.press('Escape'); assert.equal(await r.done() ?? null, null);

  await r.window(await asked(t, 'extractSuperclass', { caret: 'class Crate', from: 7 }), { signs: {} }); assert.equal(await sized(page), 582);
  assert.equal(await row('doubled').locator('input').nth(1).isDisabled(), true); await row('doubled').locator('input').first().check(); await settle(); assert.equal(await row('doubled').locator('input').nth(1).isDisabled(), false);
  // The extension answers which members don't fit.
  const weight = (await see(() => ran)).at(-1)[2].members.on[0]; await see(() => { window.state = undefined; }); await page.evaluate(id => { window.state = { signs: { [id]: { sign: 'error', note: 'Used by \'fill\'' } } }; }, weight);
  await row('doubled').locator('input').nth(1).check(); await settle(); const sign = row('doubled').locator('.rb-rf-sign'); assert.deepEqual(await sign.evaluate(mark => [mark.title, mark.classList.contains('codicon-error')]), ['Used by \'fill\'', true]); await r.shot('extract-superclass');
  await see(() => { window.state = {}; }); await row('words').locator('input').first().check(); await settle(); assert.equal(await sign.evaluate(mark => mark.className), 'rb-rf-sign');
  await page.getByRole('button', { name: 'Refactor', exact: true }).click(); assert.equal((await r.done()).values.members.second.length, 1);
});

test('Pull Members Up, Push Members Down, Move and Encapsulate Fields stand as recorded', options, async t => {
  const r = await open(t, text), { page, settle } = r;
  for (const [kind, at, width, name] of [['pullUp', { file: 'shop/Sack.java', caret: 'void tear', from: 6 }, 582, 'pull-up'], ['pushDown', { caret: 'void fill', from: 6 }, 582, 'push-down'], ['move', { caret: 'both(int', from: 1 }, 573, 'move-members'], ['move', { caret: 'class Crate', from: 7 }, 440, 'move-class'], ['safeDelete', { caret: 'void fill', from: 6 }, 449, 'safe-delete'],
    ['safeDelete', { caret: 'void fill', from: 6, replies: [values => values, () => undefined] }, undefined, 'usages-detected']]) {
    await r.window(await asked(t, kind, at)); if (width) assert.equal(await sized(page), width, name); await r.shot(name);
    assert.equal(await page.locator('.rb-rf').evaluate(dialog => [...dialog.querySelectorAll('*')].some(part => part.getBoundingClientRect().right > dialog.getBoundingClientRect().right + 1)), false, `${name}: nothing stands outside`);
    await page.keyboard.press('Escape'); await r.done();
  }
  await r.window(await asked(t, 'encapsulate', { caret: 'label = "one"', from: 1 })); const fields = page.locator('.rb-rf-members tbody tr'), label = fields.filter({ hasText: 'label' });
  assert.equal(await label.locator('input[type="checkbox"]').isChecked(), true); assert.equal(await page.getByLabel('Getter of label: String').isDisabled(), false); assert.equal(await fields.filter({ hasText: 'weight' }).locator('input[type="text"]').first().isDisabled(), true);
  await page.getByLabel('Getter of label: String').fill('label'); await page.getByRole('radio', { name: 'Protected' }).nth(1).check(); await settle(); await r.shot('encapsulate'); await page.getByRole('button', { name: 'Refactor', exact: true }).click();
  const { values } = await r.done(); assert.deepEqual(values.fields.filter(item => item.on).map(({ getter, setter }) => [getter, setter]), [['label', 'setLabel']]); assert.equal(values.method, 'protected');
});

test('names that follow a class are ticked in a table above the file they stand in', options, async t => {
  const r = await open(t, text), { page, see, settle } = r, lines = Array.from({ length: 81 }, (_, index) => index === 40 ? 'class TallCrate extends Crate {' : `// line ${index + 20}`), source = lines.join('\n'), start = source.indexOf('TallCrate');
  const row = (id, word, name, next, file, more) => ({ id, word, name, next, file, first: 1, text: `package demo;\n\nclass ${name.split('.').at(-1)} {\n}\n`, start: 21, end: 21 + name.split('.').at(-1).length, ...more });
  const request = { title: 'Rename Inheritors', width: 750, height: 525, ok: 'OK', focus: 'names', help: false, check: 'say', token: '1', items: [{ kind: 'label', text: 'Rename inheritors with the following names to:' }, { kind: 'renames', id: 'names', head: 'Inheritor name', height: 156, rows: [row('0', 'class', 'demo.OldCrate', 'OldTrunk', 'OldCrate.java'), row('1', 'class', 'demo.TallCrate', 'TallTrunk', 'TallCrate.java', { first: 20, text: source, start, end: start + 9 }), ...Array.from({ length: 8 }, (_, index) => row(String(index + 2), 'interface', `demo.Crate${index}`, `Trunk${index}`, `Crate${index}.java`))] }] };
  await r.window(request, {}); const rows = page.locator('.rb-rf-renames tbody tr'), file = page.locator('.rb-rf-renames-file'), mark = page.locator('.rb-rf-renames-mark'), ticked = () => page.locator('.rb-rf-renames input[type="checkbox"]').evaluateAll(list => list.map(item => item.checked)); await r.shot('rename-inheritors');
  assert.deepEqual([await page.locator('.rb-rf-renames th').allTextContents(), await rows.count(), (await ticked()).some(Boolean), await rows.nth(0).locator('.rb-rf-renames-name').textContent(), await file.textContent(), await mark.textContent()], [['', 'Inheritor name', 'Rename to'], 10, false, 'class demo.OldCrate', 'OldCrate.java', 'OldCrate']);
  assert.equal(await page.getByRole('group', { name: 'Inheritor name' }).evaluate(box => box === document.activeElement), true);
  // The next row shows its own file, with the name in the middle and the numbers of its lines.
  await page.keyboard.press('ArrowDown'); await settle(); assert.deepEqual([await file.textContent(), await mark.textContent(), (await page.locator('.rb-rf-renames-numbers').textContent()).split('\n').slice(0, 2)], ['TallCrate.java', 'TallCrate', ['20', '21']]); await r.shot('rename-inheritors-second');
  assert.equal(await see(() => { const box = document.querySelector('.rb-rf-renames-code').getBoundingClientRect(), own = document.querySelector('.rb-rf-renames-mark').getBoundingClientRect(); return own.top > box.top + 20 && own.bottom < box.bottom - 20 && own.left > box.left && box.bottom <= document.querySelector('.rb-rf').getBoundingClientRect().bottom - 40; }), true);
  await page.keyboard.press(' '); assert.deepEqual((await ticked()).slice(0, 3), [false, true, false]);
  // Its new name can be written over, and what is no name is told.
  await page.keyboard.press('F2'); await page.keyboard.type('HighTrunk'); await settle(); assert.deepEqual((await see(() => ran.at(-1))).at(-1).names, [{ id: '1', next: 'HighTrunk' }]);
  await see(() => { window.state = { error: "'1x' can't be a name in Java.", block: true }; }); await page.keyboard.type('!'); await settle(); assert.equal(await page.getByRole('button', { name: 'OK', exact: true }).isDisabled(), true); await see(() => { window.state = {}; }); await page.keyboard.press('Backspace'); await settle();
  await page.getByRole('button', { name: 'Select all', exact: true }).click(); assert.equal((await ticked()).every(Boolean), true); await page.getByRole('button', { name: 'Unselect all', exact: true }).click(); assert.equal((await ticked()).some(Boolean), false);
  await rows.nth(0).locator('input[type="checkbox"]').check(); await rows.nth(1).locator('input[type="checkbox"]').check(); await settle(); assert.equal(await file.textContent(), 'TallCrate.java'); await page.getByRole('button', { name: 'OK', exact: true }).click();
  assert.deepEqual((await r.done()).values.names, [{ id: '0', next: 'OldTrunk' }, { id: '1', next: 'HighTrunk' }]);
  await r.window(request, {}); await page.keyboard.press('Escape'); assert.equal(await r.done(), undefined);
});

test('Make Static, Convert To Instance Method and Invert Boolean stand as recorded', options, async t => {
  const r = await open(t, text), { page, see, settle } = r, part = (name, selector) => page.locator(selector).filter({ hasText: name });
  await r.window(await asked(t, 'makeStatic', { caret: 'doubled(int', from: 1 }), { off: ['slots'] }); await settle(); assert.equal(await sized(page), 314); await r.shot('make-static');
  // The table of the fields is gray until it is asked for.
  const table = page.locator('.rb-rf-table'), states = () => table.locator('input, select').evaluateAll(list => list.map(item => item.disabled)); assert.deepEqual(await states(), [true, true, true]); assert.equal(await page.getByRole('button', { name: 'Refactor', exact: true }).evaluate(button => button === document.activeElement), true);
  await see(() => { window.state = {}; }); await page.getByRole('checkbox', { name: 'Add parameters for fields:' }).check(); await settle(); assert.deepEqual(await states(), [false, false, false]);
  await table.getByRole('textbox', { name: 'Name' }).fill('heavy'); await settle(); await page.getByRole('button', { name: 'Refactor', exact: true }).click();
  assert.deepEqual((await r.done()).values, { object: true, name: 'crate', fields: true, slots: [{ from: 0, type: 'int', name: 'heavy', on: true }], delegate: false });

  const request = await asked(t, 'makeInstance', { caret: 'both(int', from: 1 }), [, { items: [list] }] = request.items; list.options.unshift({ id: '0', label: 'Crate from' }, { id: '1', label: 'Sack to' }); list.value = '0';
  await r.window(request); assert.equal(await sized(page), 314); const rows = page.getByRole('listbox', { name: 'Instance' }); assert.equal(await rows.evaluate(box => box === document.activeElement), true); await r.shot('make-instance');
  const chosen = () => rows.locator('[aria-selected="true"]').textContent(); assert.equal(await chosen(), 'Crate from'); await page.keyboard.press('ArrowDown'); assert.equal(await chosen(), 'Sack to'); await page.keyboard.press('End'); assert.equal(await chosen(), 'this / new Crate()');
  await part('Crate from', '.rb-rf-choice').click(); assert.equal(await chosen(), 'Crate from'); await page.getByRole('radio', { name: 'Public' }).check(); await page.getByRole('button', { name: 'Refactor', exact: true }).click(); assert.deepEqual((await r.done()).values, { target: '0', visibility: 'public' });

  const flag = { file: 'Flag.java', own: { 'Flag.java': 'class Flag {\n    boolean open;\n    boolean ready(boolean quick) { boolean known = quick; return known; }\n}\n' } };
  for (const [caret, width, name] of [['open;', 325, 'open'], ['ready(', 355, 'ready'], ['quick)', 355, 'quick'], ['known =', 371, 'known']]) {
    await r.window(await asked(t, 'invertBoolean', { ...flag, caret, from: 1 })); assert.equal(await sized(page), width, name); await r.shot(`invert-${name}`);
    assert.equal(await page.locator('.rb-rf input').evaluate(input => input === document.activeElement && input.value.slice(input.selectionStart, input.selectionEnd)), name); await page.keyboard.press('Escape'); await r.done();
  }
});

test('the windows that make an object or a function stand as recorded', options, async t => {
  const refs = { file: 'demo/Refs.java', own: { 'demo/Refs.java': `package demo;

public class Refs extends Base implements Comparable<Refs> {
    int count;

    static class Below {
    }

    void add() {
    }

    int twice(int value) {
        return value * 2;
    }

    int use() {
        return twice(count);
    }

    boolean isEmpty() {
        return count == 0;
    }

    public int compareTo(Refs other) {
        return count - other.count;
    }

    void reset() {
        count = 0;
    }
}
`, 'demo/Base.java': 'package demo;\n\npublic class Base implements Runnable {\n    public void run() {\n    }\n\n    void reset() {\n    }\n\n    int size() {\n        return 0;\n    }\n}\n' } };
  const r = await open(t, text), { page, settle } = r, outside = () => page.locator('.rb-rf').evaluate(dialog => [...dialog.querySelectorAll('*')].filter(part => part.getBoundingClientRect().right > dialog.getBoundingClientRect().right + 1).map(part => part.className));
  for (const [kind, at, size, name, state] of [['parameterObject', { caret: 'twice(int', from: 1 }, [440, 850], 'parameter-object', { error: 'A name is missing.', block: true, off: ['innerName', 'existingName', 'escalate', 'accessors'] }], ['extractDelegate', { caret: 'class Refs', from: 7 }, [573, 579], 'extract-delegate', { error: 'Choose what goes into the new class.', block: true }],
    ['delegation', { caret: 'class Refs', from: 7 }, [446, 482], 'delegation', {}], ['methodObject', { caret: 'value * 2', select: 'value * 2', engine: engineFor('int', ['int value']) }, [540, 659], 'method-object', { error: 'A name is missing.', block: true, off: ['methodName'], code: 'private class  {\n    public (int value){}\n}' }],
    ['functionalVariable', { caret: 'value * 2', select: 'value * 2', engine: engineFor('int', ['int value']) }, [540, 507], 'functional-variable', { code: '(int) -> int' }]]) {
    await page.setViewportSize({ width: 900, height: 1000 });
    await r.window(await asked(t, kind, { ...refs, ...at }), state); await settle(); await r.shot(name); const box = await page.locator('.rb-rf').boundingBox();
    assert.equal(box.width, size[0], name); if (size[1]) assert.ok(Math.abs(box.height - size[1]) < 50, `${name}: ${box.height} high`); assert.deepEqual(await outside(), [], `${name}: nothing stands outside`); await page.keyboard.press('Escape'); await r.done();
  }
});

test('the question about the base method has a second button that can be off', options, async t => {
  const r = await open(t, text), { page } = r, request = { title: 'Super Method Found', width: 441, ok: 'Base Method', preview: 'Current Method', previewOff: true, focus: 'ok', items: [{ kind: 'label', text: 'Till.total(int) overrides a method of class p.Desk.' }, { kind: 'label', text: 'Change the base method?' }] };
  await r.window(request); await r.shot('super-method');
  assert.deepEqual(await page.locator('.rb-rf button').evaluateAll(all => all.filter(item => item.textContent !== '?').map(item => [item.textContent, item.disabled, item === document.activeElement])), [['Base Method', false, true], ['Current Method', true, false], ['Cancel', false, false]]);
  await page.keyboard.press('Enter'); assert.equal((await r.done()).action, 'refactor');
});
test('Move has a box beside its buttons, and Refactor This is chosen with a number', options, async t => {
  const r = await open(t, text), { page, settle } = r; await r.window(await asked(t, 'move', { caret: 'class Crate', from: 7 }));
  const foot = page.locator('.rb-rf-foot'), [left, button] = await Promise.all([foot.boundingBox(), page.getByRole('button', { name: 'Refactor', exact: true }).boundingBox()]); assert.ok(left.x + left.width < button.x && Math.abs(left.y + left.height / 2 - button.y - button.height / 2) < 3);
  await foot.locator('input').check(); await page.locator('.rb-rf input[type="text"]').first().fill('store'); await settle(); await page.keyboard.press('Enter'); const { values } = await r.done(); assert.deepEqual([values.package, values.open], ['store', true]);

  const source = 'class A {\n    int a(int x) {\n        return x;\n    }\n}\n', rows = popupRows(refactoringsFor(placeAt(source, source.indexOf('a(int'), source.indexOf('a(int'), source.indexOf('a(int')), { symbol: 'method', hasSubtypes: false }));
  await page.evaluate(() => { editor.getDomNode = () => editor.node; editor.getScrolledVisiblePosition = () => ({ left: 60, top: 40, height: 20 }); });
  const choose = () => page.evaluate(value => { window.answer = undefined; window.last = call('choose', { title: 'Refactor This', rows: value }).then(index => { window.answer = index; return index ?? null; }); }, rows);
  await choose(); await settle(); await r.shot('refactor-this'); assert.equal(await page.locator('.rb-numbered-row[aria-selected="true"] .rb-numbered-label').textContent(), 'Rename…'); assert.equal(await page.locator('.rb-numbered-title').textContent(), 'Extract/Introduce');
  await page.keyboard.press('2'); assert.equal(await r.done(), 1); assert.equal(await page.locator('.rb-numbered').count(), 0);
  // A row that can't be used is stepped over, and neither its number nor a click takes it.
  assert.ok(rows.every(row => !row.off)); const off = 2; rows[off].off = true; await choose(); await settle(); if (off < 10) await page.keyboard.press(String((off + 1) % 10)); await page.locator('.rb-numbered-row').nth(off).click({ force: true }); assert.equal(await page.locator('.rb-numbered').count(), 1);
  await page.keyboard.press('End'); await page.keyboard.press('ArrowDown'); assert.equal(await page.locator('.rb-numbered-row[aria-selected="true"]').getAttribute('id'), 'rb-numbered-0'); await page.keyboard.press('Escape'); assert.equal(await r.done(), null); assert.equal(await page.evaluate(() => document.activeElement === editor.node), true);
});

test('Create Test: a notice with a button, a table whose rows change, and a field that is set', options, async t => {
  const r = await open(t, text), { page, see } = r, row = (id, label, more = {}) => ({ id, label, icon: 'symbol-method', visibility: 'public', ...more }), rows = [row('a', 'add(one: int, two: int): int'), row('b', 'words(text: String): String', { isStatic: true, visibility: 'package' }), row('c', 'base(): int', { isOverriding: true })];
  const check = (id, label, gap = 162) => ({ kind: 'row', gap: 8, items: [{ kind: 'label', text: gap === 162 && id === 'setUp' ? 'Generate:' : id === 'inherited' ? 'Generate test methods for:' : '', width: 162 }, { kind: 'check', id, label }] });
  const request = { title: 'Create Test', width: 458, height: 548, ok: 'OK', focus: 'name', check: 'check', token: '1', items: [{ kind: 'list', id: 'library', label: 'Testing library:', beside: 162, value: 'JUnit3', options: ['Groovy JUnit', 'JUnit3', 'JUnit5'].map((id, index) => ({ id, label: id, off: !index })) },
    { kind: 'notice', id: 'missing', button: 'Fix' }, { kind: 'field', id: 'name', label: 'Class name:', beside: 162, value: 'CalcTest' }, { kind: 'field', id: 'superclass', label: 'Superclass:', beside: 162, value: '', names: ['junit.framework.TestCase'], more: true }, { kind: 'field', id: 'package', label: 'Destination package:', beside: 162, value: 'demo', names: ['demo'], more: true },
    check('setUp', 'setUp/@Before'), check('tearDown', 'tearDown/@After'), check('inherited', 'Show inherited methods'), { kind: 'members', id: 'members', height: 90, fill: true, rows }] };
  await r.window(request, { rows: { members: rows } });
  const shape = () => see(() => { const box = name => document.querySelector(name)?.getBoundingClientRect(), dialog = box('.rb-rf'), table = box('.rb-rf-members'), notice = document.querySelector('.rb-rf-notice'); return { dialog: [Math.round(dialog.width), Math.round(dialog.height)], table: Math.round(table.height), notice: notice.hidden ? '' : notice.innerText.trim().replace(/\s+/gu, ' '), off: notice.querySelector('button').disabled, rows: [...document.querySelectorAll('.rb-rf-members tbody .rb-rf-words')].map(item => item.textContent), on: [...document.querySelectorAll('.rb-rf-members tbody input')].map(item => item.checked), parent: document.querySelector('input[aria-label="Superclass:"]').value, over: document.querySelector('.rb-rf-body').scrollHeight - document.querySelector('.rb-rf-body').clientHeight }; });
  const plain = await shape(); assert.equal(plain.notice, ''); assert.deepEqual(plain.rows, rows.map(item => item.label)); assert.deepEqual(plain.on, [false, false, false]); assert.equal(plain.over, 0); assert.equal(await see(() => document.activeElement.value), 'CalcTest');
  // The boxes stand under each other, beside their labels.
  assert.equal(await see(() => new Set([...document.querySelectorAll('.rb-rf-body > .rb-rf-line .rb-dialog-choice-input')].map(item => Math.round(item.getBoundingClientRect().left))).size), 1);
  await page.click('.rb-rf-members tbody tr:nth-child(2) input');
  await see(() => { state = { rows: { members: [...document.querySelectorAll('.rb-rf-members tbody .rb-rf-words')].map((item, index) => ({ id: 'abc'[index], label: item.textContent, icon: 'symbol-method' })).concat({ id: 'd', label: 'kept(): int', icon: 'symbol-method' }) }, set: { superclass: 'junit.framework.TestCase' }, notices: { missing: { text: 'JUnit3 library not found in the module' } } }; });
  await page.click('text=Show inherited methods'); await r.settle(); const more = await shape(); assert.deepEqual(more.rows.at(-1), 'kept(): int'); assert.deepEqual(more.on, [false, true, false, false]); assert.equal(more.parent, 'junit.framework.TestCase'); assert.equal(more.notice, 'JUnit3 library not found in the module Fix');
  // The window stays as large as it was; the table gets smaller.
  assert.deepEqual(more.dialog, plain.dialog); assert.ok(more.table < plain.table, `${more.table} ${plain.table}`); assert.equal(more.over, 0); await r.shot('create-test');
  await see(() => { ran.length = 0; state = { notices: { missing: { text: 'Adding JUnit3 to the module…', isBusy: true } } }; }); await page.click('.rb-rf-notice button'); await r.settle(); const busy = await shape(); assert.equal(busy.off, true); assert.match(busy.notice, /^Adding JUnit3/u); assert.equal(await see(() => ran.find(([, , values]) => values?.pressed)?.[2].pressed ?? ran.map(item => JSON.stringify(item)).join()), 'missing');
  await see(() => { state = { notices: { missing: { text: 'no button', hasButton: false } } }; }); await page.click('text=tearDown/@After'); await r.settle(); assert.equal((await shape()).notice, 'no button');
  await see(() => { state = {}; }); await page.click('text=setUp/@Before'); await r.settle(); assert.equal((await shape()).notice, '');
  await page.click('.rb-rf .rb-dialog-button:has-text("OK")'); const { values } = await r.done(); assert.deepEqual(values.members.on, ['b']); assert.equal(values.library, 'JUnit3'); assert.equal(values.setUp, true); assert.equal(values.missing, undefined);
});

test('Extract Routine: a box in each parameter row, the chosen row with its name and type, and the signature in SQL words', options, async t => {
  const r = await open(t, text), { page } = r;
  const rows = [{ from: 0, name: 'n', type: 'int', on: true }, { from: 1, name: 's', type: 'varchar', on: true }];
  const request = { title: 'Extract Routine', width: 540, ok: 'OK', help: false, focus: 'name', check: 'rocketbrain.sql.extractRoutine.check', token: '1',
    items: [{ kind: 'field', id: 'name', label: 'Name:', value: 'my_function' }, { kind: 'line', text: 'Parameters' }, { kind: 'picks', id: 'parameters', rows, height: 142 },
      { kind: 'line', text: 'Signature Preview' }, { kind: 'code', id: 'code', height: 176, sql: true }] };
  await r.window(request, { code: 'create function my_function(n int, s varchar) returns int', block: false });
  assert.equal(await page.getByRole('button', { name: 'Help' }).count(), 0);
  assert.equal(await page.getByLabel('Name:').evaluate(input => input === document.activeElement), true);
  // Rows show their box only until one is chosen; Up and Down stay off until then.
  assert.equal(await page.locator('.rb-rf-pick input[type="text"]').count(), 0);
  assert.deepEqual(await page.locator('.rb-rf-picks .rb-rf-tools button').evaluateAll(list => list.map(button => button.disabled)), [true, true]);
  assert.deepEqual(await page.locator('.rb-rf-code .rb-sql-preview-keyword').allTextContents(), ['create', 'function', 'int', 'varchar', 'returns', 'int']);
  await page.locator('.rb-rf-pick').nth(1).click({ position: { x: 200, y: 8 } });
  assert.equal(await page.locator('.rb-rf-open input[data-part="name"]').evaluate(input => input === document.activeElement && input.value), 's');
  assert.equal(await page.getByLabel('Type:').evaluate(input => input.readOnly && input.value), 'varchar');
  assert.deepEqual(await page.locator('.rb-rf-picks .rb-rf-tools button').evaluateAll(list => list.map(button => button.disabled)), [false, true]);
  await page.keyboard.press('Alt+ArrowUp'); await page.keyboard.type('2'); await page.locator('.rb-rf-pick').nth(1).getByRole('checkbox').uncheck(); await r.settle(); await r.shot('extract-routine');
  assert.deepEqual(await page.evaluate(() => ran.at(-1).slice(1)), ['1', { name: 'my_function', parameters: [{ from: 1, name: 's2', on: true }, { from: 0, name: 'n', on: false }] }]);
  await page.getByRole('button', { name: 'OK' }).click();
  assert.deepEqual((await r.done()).values.parameters, [{ from: 1, name: 's2', on: true }, { from: 0, name: 'n', on: false }]);
  // Without columns the list says so, and OK stays off while the check says the name is missing.
  await r.window({ ...request, items: request.items.map(item => item.kind === 'picks' ? { ...item, rows: [] } : item) }, { code: 'create function ``() returns int', block: true });
  assert.equal(await page.locator('.rb-rf-picks').getByText('Nothing to show').count(), 1);
  assert.equal(await page.getByRole('button', { name: 'OK' }).isDisabled(), true);
  await page.keyboard.press('Escape'); assert.equal(await r.done() ?? null, null);
});

test('Change Class Signature: a table whose third column comes with a new row, with the keyboard, the buttons and what is wrong', options, async t => {
  const r = await open(t, text), { page, see } = r, request = (rows, more = {}) => ({ title: 'Change Class Signature', width: 466, preview: true, help: false, focus: 'parameters', check: 'check', token: 'token', items: [{ kind: 'label', text: 'Change signature of ', code: 'shop.Crate', tail: '.' }, { kind: 'typeParameters', id: 'parameters', label: 'Parameters:', rows, height: 142 }], ...more });
  const place = selector => see(`(() => { const outer = document.querySelector('.rb-rf').getBoundingClientRect(); return [...document.querySelectorAll(${JSON.stringify(selector)})].map(node => { const { x, y, width, height } = node.getBoundingClientRect(); return [x - outer.x, y - outer.y, width, height].map(Math.round).join(' '); }); })()`);
  const table = () => see(() => [...document.querySelectorAll('.rb-rf-grid tr')].map(row => `${row.classList.contains('rb-selected') ? '* ' : ''}${[...row.children].map(cell => cell.querySelector('input')?.value ?? cell.textContent).join(' | ')}`)), focus = () => see(() => document.activeElement.getAttribute('aria-label')), buttons = () => see(() => [...document.querySelectorAll('.rb-rf-tools button')].map(button => `${button.getAttribute('aria-label')}${button.disabled ? ' off' : ''}`));
  const key = async (...keys) => { for (const one of keys) await page.keyboard.press(one); await settle(r); }, asked = () => see(() => ran.at(-1)[2].parameters);

  // An empty table has the two columns only, and takes the keys.
  await r.window(request([])); await r.shot('class-signature-empty');
  assert.deepEqual(await place('.rb-rf'), ['0 0 466 305']); assert.deepEqual(await place('.rb-rf-label'), ['12 54 442 18']); assert.deepEqual(await place('.rb-rf-generics > .rb-rf-caption'), ['12 84 442 18']); assert.deepEqual(await place('.rb-rf-generics > .rb-rf-list'), ['12 107 442 142']); assert.deepEqual(await place('.rb-rf-tools'), ['13 108 440 25']); assert.deepEqual(await place('.rb-rf-grid th'), ['13 133 159 25', '172 133 281 25']); assert.equal((await place('.rb-rf .rb-dialog-actions > button')).at(-1), '382 266 72 28');
  assert.equal(await page.locator('.rb-rf-label').innerText(), 'Change signature of shop.Crate.'); assert.match(await see(() => getComputedStyle(document.querySelector('.rb-rf-label > span')).fontFamily), /mono/iu); assert.deepEqual(await table(), ['Name | Extends']); assert.equal(await page.locator('.rb-rf-nothing').innerText(), 'Nothing to show');
  assert.deepEqual(await see(() => [...document.querySelectorAll('.rb-rf .rb-dialog-actions > button')].map(button => button.textContent)), ['Refactor', 'Preview', 'Cancel']); assert.deepEqual(await buttons(), ['Add', 'Remove off', 'Up off', 'Down off']); assert.equal(await focus(), 'Parameters'); assert.deepEqual(await asked(), []);
  await key('Alt+Insert'); assert.deepEqual(await table(), ['Name | Extends | Default Value', '*  |  | ']); assert.equal(await focus(), 'Name'); assert.deepEqual(await place('.rb-rf-grid th'), ['13 133 70 25', '83 133 181 25', '264 133 189 25']); assert.deepEqual(await place('.rb-rf-grid tbody tr'), ['13 158 440 26']); assert.deepEqual(await place('.rb-rf-generics > .rb-rf-list'), ['12 107 442 142']); assert.deepEqual(await buttons(), ['Add', 'Remove', 'Up off', 'Down off']); await r.shot('class-signature-new');
  await key('Alt+Delete'); assert.deepEqual(await table(), ['Name | Extends']); assert.equal(await focus(), 'Parameters'); await key('Escape'); assert.equal(await see(() => answer), undefined);

  // What there was has no default value; the keys keep to the column.
  await r.window(request([{ from: 0, name: 'T', bound: 'java.lang.Number & java.lang.Runnable' }, { from: 1, name: 'K', bound: '' }])); await r.shot('class-signature-rows');
  assert.deepEqual(await table(), ['Name | Extends', '* T | java.lang.Number & java.lang.Runnable', 'K | ']); assert.equal(await focus(), 'Name'); assert.deepEqual(await buttons(), ['Add', 'Remove', 'Up off', 'Down']); assert.deepEqual(await place('.rb-rf-grid tbody tr'), ['13 158 440 26', '13 184 440 26']);
  await page.locator('.rb-rf-tools [aria-label="Add"]').click(); await page.keyboard.type(' N '); await key('Tab'); await page.keyboard.type('Object'); await key('Tab'); await page.keyboard.type('String'); await settle(r);
  assert.deepEqual(await table(), ['Name | Extends | Default Value', 'T | java.lang.Number & java.lang.Runnable | ', 'K |  | ', '*  N  | Object | String']); assert.deepEqual(await see(() => [...document.querySelectorAll('.rb-rf-grid tbody tr')].map(row => row.querySelectorAll('input').length)), [2, 2, 3]);
  await key('ArrowUp'); assert.equal(await focus(), 'Name', 'the row above has no default value'); await page.locator('.rb-rf-grid [aria-label="Extends"]').nth(1).click(); await page.keyboard.type('T'); await key('Alt+ArrowUp'); assert.equal(await focus(), 'Extends'); await key('Alt+ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'Alt+ArrowUp');
  assert.deepEqual(await table(), ['Name | Extends | Default Value', 'K | T | ', '*  N  | Object | String', 'T | java.lang.Number & java.lang.Runnable | ']); assert.deepEqual(await asked(), [{ from: 1, name: 'K', bound: 'T' }, { from: -1, name: 'N', bound: 'Object', value: 'String' }, { from: 0, name: 'T', bound: 'java.lang.Number & java.lang.Runnable' }]);
  // Something is wrong: neither button goes on, and the window makes room for the line that says it.
  await see(() => { state = { error: '\'N\' has no default value.', block: true }; }); await page.locator('.rb-rf-grid [aria-label="Default Value"]').fill(''); await settle(r); await r.shot('class-signature-wrong'); assert.equal(await page.locator('.rb-rf .rb-gitd-error').innerText(), '\'N\' has no default value.'); assert.deepEqual(await place('.rb-rf-generics > .rb-rf-list'), ['12 107 442 142']); assert.equal(await page.locator('.rb-rf .rb-dialog-button', { hasText: 'Preview' }).isDisabled(), true); await key('Enter'); assert.equal(await see(() => answer), undefined);
  await see(() => { state = undefined; }); await page.locator('.rb-rf-tools [aria-label="Remove"]').click(); await settle(r); assert.deepEqual(await table(), ['Name | Extends', 'K | T', '* T | java.lang.Number & java.lang.Runnable']); await key('Enter');
  assert.deepEqual(await see(() => answer), { action: 'refactor', values: { parameters: [{ from: 1, name: 'K', bound: 'T' }, { from: 0, name: 'T', bound: 'java.lang.Number & java.lang.Runnable' }] } });
});

test('Rename leaves the caret in the name when it is not to be selected', options, async t => {
  const text = 'class A { int seats; int two() { return seats; } }', r = await open(t, text), names = [...text.matchAll(/\bseats\b/gu)].map(({ index }) => [index, index + 5]), request = { uri: 'file:///p/A.java', kind: 'rename', window: true, edits: [], names, primary: 0, sign: 'rename', back: true };
  const now = () => r.see(() => { const { startColumn, endColumn } = editor.getSelection(); return [startColumn, endColumn]; });
  await r.see(() => editor.setPosition({ lineNumber: 1, column: 17 })); await r.begin({ ...request, keepsCaret: true }); assert.deepEqual(await now(), [17, 17]); await r.key('Escape'); assert.equal((await r.done()).action, 'cancel');
  await r.see(() => editor.setPosition({ lineNumber: 1, column: 17 })); await r.begin(request); assert.deepEqual(await now(), [15, 20]); await r.key('Escape');
});
