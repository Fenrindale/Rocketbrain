'use strict';

// The Hierarchy tool window (desktop/workbench/rocketbrainHierarchyWindow.ts) in a browser, with rows as src/java/hierarchy-vscode.js gives
// them, and the search that every drawn tree has (desktop/workbench/rocketbrainGitDialogs.ts).

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { buildSync } = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');

const workbenchDir = path.join(__dirname, '..', 'desktop', 'workbench');
const runtime = browserRuntime();
const colors = { foreground: '#dfe1e5', 'panel-border': '#2b2d30', descriptionForeground: '#868a91', disabledForeground: '#5a5d63', focusBorder: '#3574f0', 'list-activeSelectionBackground': '#2e436e', 'list-activeSelectionForeground': '#fff', 'list-inactiveSelectionBackground': '#393b40',
  'editorError-foreground': '#f75464', errorForeground: '#f75464', 'toolbar-hoverBackground': '#393b40', 'button-background': '#3574f0', 'editorWidget-background': '#2b2d30' };
const module_ = { exports: {} };
new Function('module', 'exports', 'require', buildSync({ entryPoints: [path.join(workbenchDir, 'rocketbrainHierarchyWindow.ts')], bundle: true, format: 'cjs', write: false }).outputFiles[0].text)(module_, module_.exports, require);

const row = (key, name, more = {}) => ({ key, kind: 'method', name, container: 'shop.Till', isLocal: true, ...more });
const trees = {
  callers: row('a', 'ring(int)', { isBase: true, rows: [row('b', 'total', { kind: 'field', more: true }), row('c', 'run()', { usages: 2, more: true }), row('d', 'kept(T)', { more: true, uri: 'file:///shop/Till.java', visibility: 'private', isStatic: true, isFinal: true }), row('z', 'sort(Object[])', { container: 'java.util.Arrays', isLocal: false, more: true })] }),
  callees: row('a', 'ring(int)', { isBase: true, rows: [row('e', 'zero()'), row('f', 'abs(int)')] }),
  class: { key: 'o', kind: 'class', name: 'Object', container: 'java.lang', rows: [{ key: 't', kind: 'class', name: 'Till', container: 'shop', isBase: true, isLocal: true }] },
  subtypes: { key: 't', kind: 'interface', name: 'Till', container: 'shop', isBase: true, isLocal: true, rows: [] }, supertypes: { key: 't', kind: 'class', name: 'Till', container: 'shop', isBase: true, isLocal: true },
  method: { key: 's', kind: 'interface', name: 'Sized', container: 'shop', isBase: true, isLocal: true, rows: [{ key: 'x', kind: 'record', name: 'Box', container: 'shop', mark: '+', isLocal: true }, { key: 'h', kind: 'abstract', name: 'Half', container: 'shop', mark: '-', isLocal: true, more: true }, { key: 'g', kind: 'class', name: 'Gone', container: 'shop', mark: '-', isLocal: true, more: true }] }
};
const below = { d: [row('d1', 'compareTo(Till)', { more: true })], d1: [row('d2', 'main()'), row('d3', 'other()')], h: [{ key: 'w', kind: 'class', name: 'Whole', container: 'shop', mark: '+', isLocal: true }, { key: 'l', kind: 'class', name: 'Lost', container: 'shop', mark: '!', isLocal: true }], z: [row('z1', 'all()', { isLocal: false })] };

async function open(t, saved = {}) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 460, height: 420 }, locale: 'en-US' }), failures = [], css = fs.readFileSync(path.join(workbenchDir, 'rocketbrainWorkbench.css'), 'utf8');
  page.on('pageerror', error => failures.push(String(error)));
  await page.setContent(`<style>:root{${Object.entries(colors).map(([name, value]) => `--vscode-${name}:${value}`).join(';')}}body{margin:0;background:#1e1f22;color:#dfe1e5;font:13px Segoe UI}${css}</style>
    <div class="monaco-workbench rb-workbench" style="position:absolute;inset:0;display:flex;flex-direction:column"><div class="part"><div class="title" style="display:flex;height:40px"><span class="title-label">Hierarchy</span><span><button id="options"></button></span></div></div><div class="pane" style="flex:1;position:relative"><div class="pane-body" style="height:380px"></div></div></div>`);
  await page.addScriptTag({ content: buildSync({ stdin: { contents: "export * from './rocketbrainHierarchyWindow'; export { showRecordedMenu } from './rocketbrainToolWindowLayouts'; export { openTreeSearch } from './rocketbrainGitDialogs';", resolveDir: workbenchDir, loader: 'ts' }, bundle: true, format: 'iife', globalName: 'made', write: false }).outputFiles[0].text });
  await page.evaluate(([saved, trees, below]) => {
    const root = document.querySelector('.monaco-workbench'), store = new Map(Object.entries(saved)); window.commands = {}; window.seen = { ran: [], editor: 0, hidden: 0, shown: 0, store }; let close;
    const answer = { 'rocketbrain.java.hierarchy.tree': ({ view }) => trees[view], 'rocketbrain.java.hierarchy.rows': ({ key }) => below[key] ?? [], 'rocketbrain.java.hierarchy.browse': () => 'D:\\picked.txt' };
    const update = () => made_.update(document.querySelector('#options'), true);
    const made_ = window.hierarchy = made.connectHierarchy({ root, dialogs: { root, get closeDialog() { return close; }, set closeDialog(value) { close = value; }, focusBack: previous => previous?.focus() }, run: async (id, ...args) => { seen.ran.push([id, ...args]); return structuredClone(answer[id]?.(...args)); },
      command: (id, run) => { commands[id] = run; return { dispose() {} }; }, menu: (point, label, entries) => { made.showRecordedMenu(root, point, label, entries); }, pane: () => document.querySelector('.pane'), say: error => { throw error; }, show: async () => { seen.shown++; update(); }, hide: () => { seen.hidden++; }, editor: () => { seen.editor++; }, folder: () => 'D:\\shop\\', gitState: uri => uri.endsWith('Till.java') ? 'M' : '', resource: uri => ({ uri }), rowKeys: () => key => ({ 'rocketbrain.git.rowTracked': true, 'rocketbrain.git.rowChanged': true, isWorkspaceTrusted: true, workspaceFolderCount: 1 })[key],
      read: key => store.get(key) ?? null, write: (key, value) => store.set(key, value) });
    update();
  }, [saved, trees, below]);
  t.after(() => assert.deepEqual(failures, []));
  // "v" and ">" are the arrows, "*" the element the tree is about.
  const rows = () => page.locator('.rb-gitw-row').evaluateAll(list => list.map(row => `${' '.repeat(Number(row.getAttribute('aria-level')) - 1)}${row.getAttribute('aria-expanded') === 'true' ? 'v ' : row.getAttribute('aria-expanded') === 'false' ? '> ' : ''}${row.matches('.rb-hw-base') ? '*' : ''}${row.matches('.rb-hw-defined') ? '+' : row.matches('.rb-hw-inherited') ? '-' : row.matches('.rb-hw-missing') ? '!' : ''}${[...row.children].filter(part => !part.matches('.rb-gitw-twisty, .rb-gitw-icon')).map(part => part.textContent).join('')}`));
  const ran = async name => (await page.evaluate(() => seen.ran)).filter(([id]) => id === `rocketbrain.java.${name}`).map(([, ...args]) => args[0]);
  return { page, rows, ran, seen: name => page.evaluate(name => seen[name], name), button: name => page.getByRole('button', { name, exact: true }), tabs: () => page.getByRole('tab').allTextContents(), picked: () => page.locator('.rb-gitw-row[aria-selected="true"]').getAttribute('data-key'),
    begin: async (id, kind, name, view) => { await page.evaluate(start => commands['rocketbrain.desktop.hierarchy.show'](start), { id, kind, name, view }); await page.locator('.rb-hw-base').first().waitFor(); },
    settled: async expected => { for (let count = 0; count < 100; count++) { if (JSON.stringify(await rows()) === JSON.stringify(expected)) return; await page.waitForTimeout(20); } assert.deepEqual(await rows(), expected); },
    menu: () => page.locator('[role^="menuitem"]').evaluateAll(list => list.filter(item => item.offsetParent).map(item => `${item.disabled ? '-' : '+'}${item.getAttribute('aria-checked') === 'true' ? '✓' : ''}${item.textContent}`)),
    shot: async name => { if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, `${name}.png`) }); } };
}

test('names of the tabs, texts of the rows, the order and the filter', () => {
  const { hierarchyTitle, hierarchyText, hierarchyRows, hierarchyExport } = module_.exports;
  assert.deepEqual(['class', 'supertypes', 'subtypes', 'callers', 'callees', 'method'].map(view => hierarchyTitle(view, 'A')), ['Class A', 'Supertypes of A', 'Subtypes of A', 'Callers of A', 'Callees of A', 'Method A']);
  assert.equal(hierarchyText(trees.callers.rows[1]), 'run() (2 usages) (shop.Till)'); assert.equal(hierarchyText({ key: 'n', name: 'one', container: '', kind: 'field' }), 'one');
  const names = list => list.flatMap(item => [item.text.replace(/ \(shop.*$/u, ''), ...names(item.rows ?? [])]), tree = structuredClone(trees.method);
  assert.deepEqual(names(hierarchyRows([trees.callers], { sorted: true, filter: false })), ['ring(int)', 'kept(T)', 'run() (2 usages)', 'sort(Object[]) (java.util.Arrays)', 'total']);
  // A type without the method stays as long as one below it has it.
  tree.rows[1].rows = below.h; tree.rows[1].more = tree.rows[2].more = false; assert.deepEqual(names(hierarchyRows([tree], { sorted: false, filter: true })), ['Sized', 'Box', 'Half', 'Whole', 'Lost']); assert.deepEqual(names(hierarchyRows([tree], { sorted: false, filter: false })), ['Sized', 'Box', 'Half', 'Whole', 'Lost', 'Gone']);
  const shown = hierarchyRows([tree], { sorted: false, filter: false }); assert.equal(hierarchyExport(shown, new Set()), 'Box (shop)\nHalf (shop)\n    Whole (shop)\n    Lost (shop)\nGone (shop)'); assert.equal(hierarchyExport(shown, new Set(['h'])), 'Box (shop)\nHalf (shop)\nGone (shop)');
});

test('callers: arrows, opening, the other view, order and menu', { skip: runtime.skip }, async t => {
  const r = await open(t), { page, rows, ran, button, settled } = r;
  assert.equal(await page.locator('.rb-gitw-blank').isVisible(), true);
  await r.begin(1, 'call', 'ring', 'callers'); assert.deepEqual(await r.tabs(), ['Callers of ring']); assert.equal(await r.picked(), 'a');
  // A row of the project without callers loses its arrow. The library keeps it.
  await settled(['v *ring(int) (shop.Till)', ' total (shop.Till)', ' run() (2 usages) (shop.Till)', ' > kept(T) (shop.Till)', ' > sort(Object[]) (java.util.Arrays)']); assert.equal((await ran('hierarchy.rows')).some(({ key }) => key === 'z'), false); await r.shot('hierarchy-callers');
  assert.equal(await page.locator('.rb-gitw-tree').evaluate(tree => tree === document.activeElement), true);
  // What stands alone below a row is opened with it.
  for (const key of ['ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowRight']) await page.keyboard.press(key);
  await settled(['v *ring(int) (shop.Till)', ' total (shop.Till)', ' run() (2 usages) (shop.Till)', ' v kept(T) (shop.Till)', '  v compareTo(Till) (shop.Till)', '   main() (shop.Till)', '   other() (shop.Till)', ' > sort(Object[]) (java.util.Arrays)']);
  await page.keyboard.press('Enter'); await page.keyboard.press('Shift+Enter'); assert.deepEqual((await ran('hierarchy.open')).map(({ id, key, focus, beside, callers }) => [id, key, focus, beside, callers]), [[1, 'd', true, false, true], [1, 'd', true, true, true]]);
  await page.keyboard.press('Control+Alt+h'); assert.deepEqual(await ran('hierarchy.base'), [{ id: 1, key: 'd' }]); await page.keyboard.press('Alt+F7'); await page.waitForTimeout(50); assert.equal((await ran('findUsages')).length, 1);
  await page.keyboard.press('Escape'); assert.equal(await r.seen('editor'), 1);
  await page.locator('.rb-gitw-row[data-key="d"]').click({ button: 'right' });
  assert.deepEqual(await r.menu(), ['+Base on This Method', '+Jump to Source', '+Find Usages', '+Refactor', '+Open in Right Split', '+Open In', '+Reformat Code', '+Optimize Imports', '+Delete…', '+Local History', '+Git', '+Compare With…', '+Compare File with Editor']);
  // The rows of Project for the file, those of the editor for the element: it is opened first.
  const pick = async (title, name) => { await page.locator('[role^="menuitem"]').filter({ hasText: new RegExp(`^${title}$`, 'u') }).hover(); await page.locator('[role^="menuitem"]').filter({ hasText: new RegExp(`^${name}`, 'u') }).last().click(); await page.waitForTimeout(30); }, last = async count => (await r.seen('ran')).slice(-count);
  await pick('Git', 'Show Diff'); assert.deepEqual(await last(1), [['rocketbrain.desktop.git', 'fileDiff', { uri: 'file:///shop/Till.java' }]]);
  await page.locator('.rb-gitw-row[data-key="d"]').click({ button: 'right' }); await pick('Refactor', 'Change Signature'); assert.deepEqual((await last(2)).map(([id]) => id), ['rocketbrain.java.hierarchy.open', 'rocketbrain.java.changeSignature']);
  await page.locator('.rb-gitw-row[data-key="d"]').click(); await page.keyboard.press('Control+Alt+l'); assert.deepEqual(await last(1), [['rocketbrain.project.reformatCode', { resourceUri: { uri: 'file:///shop/Till.java' } }]]); await page.keyboard.press('F6'); await page.waitForTimeout(30); assert.deepEqual((await last(1))[0][0], 'rocketbrain.java.moveSelected');
  assert.deepEqual(await page.locator('.rb-gitw-row[data-key="d"]').evaluate(line => [line.querySelector('.rb-gitw-badge').title, line.matches('.rb-sw-static.rb-sw-final'), line.querySelector('.rb-gitw-text span span').style.color]), ['private', true, 'var(--vscode-gitDecoration-modifiedResourceForeground)']);
  // A library and a file that is not known to the window have none of them.
  await page.locator('.rb-gitw-row[data-key="z"]').click({ button: 'right' }); assert.deepEqual((await r.menu()).filter(text => text.startsWith('-')), ['-Reformat Code', '-Optimize Imports', '-Delete…', '-Compare With…', '-Compare File with Editor']); await page.keyboard.press('Escape');
  // The pressed button, the tab and the rows change together.
  await button('Callee Methods Hierarchy').click(); await settled(['v *ring(int) (shop.Till)', ' zero() (shop.Till)', ' abs(int) (shop.Till)']); assert.deepEqual(await r.tabs(), ['Callees of ring']);
  assert.deepEqual([await button('Callee Methods Hierarchy').getAttribute('aria-pressed'), await button('Caller Methods Hierarchy').getAttribute('aria-pressed'), await button('Class Hierarchy').isVisible()], ['true', 'false', false]);
  await button('Alphabetically').click(); assert.deepEqual(await rows(), ['v *ring(int) (shop.Till)', ' abs(int) (shop.Till)', ' zero() (shop.Till)']); assert.equal(await page.locator('.rb-gitw-tree').evaluate(tree => tree === document.activeElement), true, 'the bar leaves the focus in the tree');
  await button('Scope: All').click(); assert.deepEqual(await r.menu(), ['+Production', '+Tests', '+✓All', '+This Class', '+This Module', '+Configure…']); await page.getByRole('menuitemcheckbox', { name: 'This Class' }).click(); assert.equal((await ran('hierarchy.tree')).at(-1).scope, 'class'); assert.equal(await button('Scope: This Class').isVisible(), true);
  // The choices are kept, the pressed view is not.
  assert.deepEqual(JSON.parse((await page.evaluate(() => [...seen.store.values()]))[0]), { sorted: true, filter: false, single: false, scope: 'class', path: '' });
});

test('one tab that is not pinned; a method shows marks; the text of the window', { skip: runtime.skip }, async t => {
  const r = await open(t), { page, button, settled, ran } = r;
  await r.begin(1, 'type', 'Till', 'class'); await r.begin(2, 'method', 'size', 'method'); assert.deepEqual(await r.tabs(), ['Method size']); assert.deepEqual(await ran('hierarchy.close'), [1]);
  const all = ['v *Sized (shop)', ' +Box (shop)', ' > -Half (shop)', ' -Gone (shop)']; await settled(all); assert.equal(await page.locator('.rb-hw-legend').isVisible(), true);
  await button('Hide Types That Do Not Declare the Method').click(); await settled(all.slice(0, 3)); await button('Hide Types That Do Not Declare the Method').click(); await settled(all);
  await button('Expand All').click(); await settled(['v *Sized (shop)', ' +Box (shop)', ' v -Half (shop)', '  +Whole (shop)', '  !Lost (shop)', ' -Gone (shop)']); await r.shot('hierarchy-method');
  await button('Export to Text File').click(); assert.deepEqual([await page.getByRole('textbox', { name: 'Export to file' }).inputValue(), await page.getByRole('textbox', { name: 'Text to export' }).inputValue()], ['D:\\shop\\hierarchy.txt', 'Box (shop)\nHalf (shop)\n    Whole (shop)\n    Lost (shop)\nGone (shop)']); await r.shot('hierarchy-export');
  await button('Browse').click(); await page.getByRole('textbox', { name: 'Export to file' }).and(page.locator('input')).evaluate(input => new Promise(resolve => { const wait = () => input.value === 'D:\\picked.txt' ? resolve() : setTimeout(wait, 10); wait(); })); await button('Save').click();
  await page.waitForTimeout(50); assert.equal((await ran('hierarchy.save'))[0].path, 'D:\\picked.txt');
  await button('Collapse All').click(); await settled(all);
  await button('Pin Tab').click(); await r.begin(3, 'type', 'Till', 'subtypes'); assert.deepEqual(await r.tabs(), ['Method size', 'Subtypes of Till']); assert.deepEqual([await button('Class Hierarchy').isDisabled(), await page.locator('.rb-hw-legend').isVisible()], [true, false], 'an interface has no class hierarchy');
  await page.getByRole('tab', { name: 'Method size' }).click(); await settled(all);
  await button('Navigate with Single Click').click(); await page.locator('.rb-gitw-row[data-key="x"]').click(); await page.waitForTimeout(50); assert.deepEqual((await ran('hierarchy.open')).map(({ key, focus }) => [key, focus]), [['x', false]]);
  await page.getByRole('button', { name: 'Close', exact: true }).click(); assert.deepEqual(await r.tabs(), ['Subtypes of Till']); assert.equal(await r.seen('hidden'), 0);
  await page.evaluate(() => commands['rocketbrain.desktop.hierarchy.closeAll']()); assert.deepEqual(await r.tabs(), []); assert.equal(await r.seen('hidden'), 1); assert.equal(await page.locator('.rb-gitw-blank').isVisible(), true);
});

test('typing looks for a row', { skip: runtime.skip }, async t => {
  const r = await open(t), { page } = r, box = page.locator('.rb-problems-speed-search'); await r.begin(1, 'call', 'ring', 'callers');
  await page.keyboard.press('k'); await page.keyboard.press('e'); assert.equal(await box.isVisible(), true); assert.equal(await r.picked(), 'd'); await r.shot('tree-search');
  await page.keyboard.press('Backspace'); await page.keyboard.press('Backspace'); await page.keyboard.press('r'); assert.match(await r.picked(), /^[adcz]$/u);
  await page.keyboard.press('Escape'); assert.equal(await box.count(), 0); assert.equal(await r.seen('editor'), 0, 'Escape closes the search first');
  // The row of the tool window's menu opens it as well.
  await page.evaluate(() => made.openTreeSearch(document.querySelector('.pane'))); assert.equal(await box.isVisible(), true);
});
