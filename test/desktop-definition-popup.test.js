'use strict';

// The window of Quick Definition (desktop/workbench/rocketbrainDefinitionPopup.ts): its head, its list, its keys, and where it stands.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');

const runtime = browserRuntime(), browser = { skip: runtime.skip, timeout: 120_000 }, workbench = path.join(__dirname, '..', 'desktop', 'workbench');
const services = { name: 'code-oss', setup(made) {
  made.onResolve({ filter: /^\.\.\/(?:\.\.|contrib|services)\// }, () => ({ path: 'all', namespace: 'code-oss' }));
  // The code stands in a plain element that keeps what it was asked for.
  made.onLoad({ filter: /.*/, namespace: 'code-oss' }, () => ({ contents: `export const IEditorService = 'editors', ITextModelService = 'texts', IInstantiationService = 'make', ICodeEditorService = 'codeEditors', CodeEditorWidget = 'widget', IEditorProgressService = 'progress', emptyProgressRunner = {};
export class ServiceCollection { constructor(...entries) { this.own = new Map(entries); } }
export const URI = { parse: value => ({ toString: () => value }) };
export const CommandsRegistry = { registerCommand(id, run) { (globalThis.rbCommands ??= {})[id] = run; return { dispose() { delete globalThis.rbCommands[id]; } }; } };`, loader: 'js' }));
} };
const build = async more => (await esbuild.build({ stdin: { contents: "export * from './rocketbrainDefinitionPopup';", resolveDir: workbench, loader: 'ts' }, plugins: [services], bundle: true, write: false, logLevel: 'silent', ...more })).outputFiles[0].text;

const base = { 'editor-background': '#1e1f22', 'editor-foreground': '#bcbec4', 'menu-background': '#2b2d30', 'menu-foreground': '#dfe1e5', 'menu-selectionBackground': '#2e436e', 'menu-selectionForeground': '#dfe1e5', 'input-background': '#2b2d30', 'input-border': '#4e5157', descriptionForeground: '#9da0a8', focusBorder: '#3574f0', 'symbolIcon-interfaceForeground': '#57965c', 'symbolIcon-classForeground': '#548af7' };
async function withWindow(work) {
  const opened = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  try {
    const page = await opened.newPage({ viewport: { width: 1000, height: 700 } }), errors = []; page.on('pageerror', error => errors.push(error.message)); page.setDefaultTimeout(5000);
    await page.setContent(`<!doctype html><style>:root{${Object.entries(base).map(([name, value]) => `--vscode-${name}:${value}`).join(';')}}${fs.readFileSync(path.join(workbench, 'rocketbrainWorkbench.css'), 'utf8')}\nbody{margin:0}.monaco-workbench{position:relative;width:1000px;height:700px;font:13px "Segoe UI";color:#dfe1e5;background:#1e1f22}</style><div class="monaco-workbench rb-workbench"><textarea id="editor" style="position:absolute;left:100px;top:40px"></textarea></div>`);
    await page.addScriptTag({ content: await build({ format: 'iife', globalName: 'popup', platform: 'browser' }) });
    await page.evaluate(() => {
      Object.assign(window, { calls: [], caret: { left: 200, top: 100, height: 20 }, kept: {}, root: document.querySelector('.monaco-workbench') }); const field = document.querySelector('#editor');
      const editor = { getPosition: () => ({ lineNumber: 3, column: 4 }), revealPosition() {}, getScrolledVisiblePosition: () => window.caret, getDomNode: () => ({ getBoundingClientRect: () => ({ left: 0, top: 0 }) }), getModel: () => ({}), focus: () => field.focus() }; field.focus();
      class Widget { constructor(box, options) { this.box = document.createElement('div'); this.box.tabIndex = 0; box.append(this.box); calls.push(['made', options.readOnly, options.lineNumbers]); } getModel() { return this.model; } setModel(model) { this.model = model; } setHiddenAreas(areas) { const hidden = new Set(areas.flatMap(area => Array.from({ length: area.endLineNumber - area.startLineNumber + 1 }, (_, i) => area.startLineNumber + i))); this.box.textContent = this.model.lines.filter((_, index) => !hidden.has(index + 1)).join('\n'); } setPosition() {} setScrollPosition() {} focus() { this.box.focus(); } dispose() { calls.push(['gone']); } }
      window.files = { 'file:///Form.java': ['package shop;', 'interface Form {', '    double area();', '}', 'class Box implements Form {', '    public double area() {', '        return 1;', '    }', '}'] };
      const services = { editors: { openEditor: async input => { calls.push(['open', String(input.resource), input.options.selection]); } }, codeEditors: { getFocusedCodeEditor: () => editor }, make: { createChild: ({ own }) => ({ createInstance: (_, box, options) => { if (!own.has('progress')) throw Error('an editor cannot work with these services'); return new Widget(box, options); }, dispose() { calls.push(['services gone']); } }) },
        texts: { createModelReference: async uri => { const lines = files[String(uri)]; if (!lines) throw Error('no such file'); return { object: { textEditorModel: { lines, getLineCount: () => lines.length } }, dispose: () => calls.push(['let go', String(uri)]) }; } } };
      window.made = popup.connectDefinitions({ root, menu: (point, label, entries) => { window.entries = entries; calls.push(['menu', label, entries.map(entry => [entry.title, entry.key ?? ''])]); }, run: async (...args) => { calls.push(args); }, say: error => calls.push(['error', String(error)]), read: key => kept[key], write: (key, value) => { kept[key] = value; } });
      window.show = rows => rbCommands['rocketbrain.desktop.definitions.show']({ get: id => services[id] }, rows);
    });
    await work(page); assert.deepEqual(errors, []);
  } finally { await opened.close(); }
}
const ROWS = [
  { uri: 'file:///Form.java', line: 3, endLine: 3, at: { line: 3, column: 12 }, name: 'area()', kind: 'method', owner: 'Form', ownerKind: 'interface', detail: 'of shop', where: 'shop-app' },
  { uri: 'file:///Form.java', line: 6, endLine: 8, at: { line: 6, column: 19 }, name: 'area()', kind: 'method', owner: 'Box', ownerKind: 'class', detail: 'of shop', where: 'shop-app' }];
const picture = async (page, name) => { if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, `definition-${name}.png`) }); };
const code = page => page.locator('.rb-qd-code').evaluate(box => box.textContent), text = (page, selector) => page.locator(selector).evaluate(item => item.textContent);

test('several definitions are gone through in a ring', browser, () => withWindow(async page => {
  await page.evaluate(rows => show(rows), ROWS); await page.waitForFunction(() => document.querySelector('.rb-qd-code')?.textContent);
  const at = await page.locator('.rb-qd').boundingBox(); assert.deepEqual(at, { x: 200, y: 120, width: 600, height: 400 }); assert.equal((await page.locator('.rb-qd-head').boundingBox()).height, 40);
  assert.deepEqual([await text(page, '.rb-qd-choice .rb-qd-name'), await text(page, '.rb-qd-from'), await text(page, '.rb-qd-count'), await code(page)], ['Formof shop', 'shop-app', '1/2', '    double area();']);
  assert.equal(await page.evaluate(() => document.activeElement.parentElement.className), 'rb-qd-code', 'the code has the focus');
  await page.keyboard.press('ArrowRight'); assert.deepEqual([await text(page, '.rb-qd-count'), await code(page)], ['2/2', '    public double area() {\n        return 1;\n    }']);
  await page.locator('[aria-label=Next]').click(); assert.equal(await text(page, '.rb-qd-count'), '1/2'); await page.keyboard.press('ArrowLeft'); assert.equal(await text(page, '.rb-qd-count'), '2/2');
  // The same question leaves the window as it is.
  await page.evaluate(rows => show(rows), ROWS); await page.keyboard.press('Control+Shift+I'); assert.equal(await page.locator('.rb-qd').count(), 1); assert.equal(await text(page, '.rb-qd-count'), '2/2');
  await page.locator('.rb-qd-choice').click(); assert.deepEqual(await page.locator('.rb-qd-row').evaluateAll(rows => rows.map(row => [row.textContent, row.getAttribute('aria-selected'), row.offsetHeight])), [['Formof shopshop-app', 'false', 28], ['Boxof shopshop-app', 'true', 28]]);
  await picture(page, 'list'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); assert.equal(await text(page, '.rb-qd-count'), '1/2'); assert.equal(await page.locator('.rb-qd-list').count(), 0);
  await page.locator('.rb-qd-choice').click(); await page.keyboard.press('Escape'); assert.deepEqual([await page.locator('.rb-qd-list').count(), await page.locator('.rb-qd').count()], [0, 1], 'Escape closes the list first');
  await page.keyboard.press('Escape'); assert.equal(await page.locator('.rb-qd').count(), 0); assert.equal(await page.evaluate(() => document.activeElement.id), 'editor');
  assert.deepEqual(await page.evaluate(() => calls), [['made', true, 'off'], ['gone'], ['services gone'], ['let go', 'file:///Form.java']]);
}));

test('a single definition has its own name, and can be opened', browser, () => withWindow(async page => {
  await page.evaluate(([row]) => { caret.top = 660; show([row]); }, ROWS); await page.waitForFunction(() => document.querySelector('.rb-qd-code')?.textContent);
  const at = await page.locator('.rb-qd').boundingBox(); assert.equal(at.y, 260, 'above the line when there is no room below it'); assert.equal((await page.locator('.rb-qd-head').boundingBox()).height, 31);
  assert.deepEqual([await text(page, '.rb-qd-from'), await text(page, '.rb-qd-count'), await page.locator('.rb-qd-choice').count(), await page.locator('[aria-label=Next]').isDisabled()], ['area()shop-app', '1/1', 0, true]);
  await picture(page, 'one'); await page.locator('[aria-label="Show Options Menu"]').click(); assert.deepEqual(await page.evaluate(() => calls.at(-1)), ['menu', 'Definition', [['Open in Find Tool Window', ''], ['Edit Source', 'F4']]]);
  await page.evaluate(() => entries[0].run()); assert.equal(await page.locator('.rb-qd').count(), 0); const [command, usages, isNew] = await page.evaluate(() => calls.at(-1)); assert.deepEqual([command, usages.title, usages.places, isNew], ['rocketbrain.desktop.findUsagesWindow', 'Implementations of area()', [{ uri: 'file:///Form.java', line: 3, column: 12, endLine: 3, endColumn: 16, type: 'Unclassified' }], true]);
  await page.evaluate(([row]) => show([row]), ROWS); await page.waitForFunction(() => document.querySelector('.rb-qd-code')?.textContent); await page.keyboard.press('F4'); assert.equal(await page.locator('.rb-qd').count(), 0);
  assert.deepEqual(await page.evaluate(() => calls.at(-1)), ['open', 'file:///Form.java', { startLineNumber: 3, startColumn: 12 }]);
}));

test('the window keeps its size, and goes when something else is clicked', browser, () => withWindow(async page => {
  await page.evaluate(rows => show(rows), ROWS); await page.waitForFunction(() => document.querySelector('.rb-qd-code')?.textContent); await page.mouse.move(797, 517); await page.mouse.down(); await page.mouse.move(737, 457, { steps: 4 }); await page.mouse.up();
  await page.mouse.click(40, 600); assert.equal(await page.locator('.rb-qd').count(), 0); const size = JSON.parse(await page.evaluate(() => kept['rocketbrain.workbench.definitionSize'])); assert.ok(size.width < 560 && size.height < 360, JSON.stringify(size));
  await page.evaluate(rows => show(rows), ROWS); const next = await page.locator('.rb-qd').boundingBox(); assert.deepEqual([next.width, next.height], [size.width, size.height]);
  // A definition that can't be read closes the window and says why.
  await page.evaluate(([row]) => show([{ ...row, uri: 'file:///Gone.java' }]), ROWS); await page.waitForFunction(() => calls.some(call => call[0] === 'error')); assert.equal(await page.locator('.rb-qd').count(), 0);
  for (const wrong of [undefined, [], [{}], [{ uri: 'a', line: 3, endLine: 1 }]]) await page.evaluate(rows => show(rows), wrong); assert.equal(await page.locator('.rb-qd').count(), 0);
  await page.evaluate(rows => { show(rows); made.dispose(); }, ROWS); assert.equal(await page.locator('.rb-qd').count(), 0);
}));

test('an object of a data source has its own icon and command, and no place without one', browser, () => withWindow(async page => {
  const lamp = { uri: 'file:///Form.java', line: 1, endLine: 4, at: { line: 1, column: 1 }, name: 'lamp', kind: 'table', icon: 'table', opens: 'rocketbrain.db.definition.open', where: '' };
  await page.evaluate(row => show([row]), lamp); await page.waitForFunction(() => document.querySelector('.rb-qd-code')?.textContent);
  assert.deepEqual([await text(page, '.rb-qd-from'), await page.locator('.rb-qd-from .codicon-table').count(), await page.locator('.rb-qd-from .codicon-folder').count()], ['lamp', 1, 0]);
  await page.keyboard.press('F4'); assert.deepEqual(await page.evaluate(() => calls.at(-1)), ['rocketbrain.db.definition.open', 'file:///Form.java']); assert.equal(await page.locator('.rb-qd').count(), 0);
  await page.evaluate(row => show([{ ...row, where: 'lamps.sqlite' }]), lamp); await page.waitForFunction(() => document.querySelector('.rb-qd-code')?.textContent); assert.equal(await text(page, '.rb-qd-from'), 'lamplamps.sqlite');
}));
