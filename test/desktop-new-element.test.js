'use strict';

// The New list, the name popup and their dialogs (desktop/workbench/rocketbrainNewElement.ts) in a browser, and New in the menus.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { buildSync } = require('esbuild');
const { createWorkbench } = require('./support/desktop-workbench-harness.js');
const { browserRuntime } = require('./helpers/browser-runtime');
const { listRows } = require('../src/project-new-elements');

const workbenchDir = path.join(__dirname, '..', 'desktop', 'workbench');
const runtime = browserRuntime();
const colors = { foreground: '#dfe1e5', 'menu-background': '#2b2d30', 'panel-border': '#43454a', 'list-activeSelectionBackground': '#2e436e', 'list-activeSelectionForeground': '#dfe1e5',
  descriptionForeground: '#868a91', disabledForeground: '#6f737a', 'input-placeholderForeground': '#6f737a', 'editor-background': '#2b2d30', 'button-background': '#3574f0', 'button-foreground': '#fff',
  'button-secondaryBackground': '#2b2d30', 'button-secondaryForeground': '#dfe1e5', 'inputValidation-errorBackground': '#5e2c31', 'inputValidation-errorBorder': '#db5c5c', 'input-background': '#1e1f22', 'input-foreground': '#dfe1e5' };

async function open(t) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1000, height: 800 } });
  const script = buildSync({ stdin: { contents: "export * from './rocketbrainNewElement'; export { keepDialogFocus } from './rocketbrainGitDialogs';", resolveDir: workbenchDir, loader: 'ts' }, bundle: true, write: false, format: 'iife', globalName: 'made' }).outputFiles[0].text;
  const css = fs.readFileSync(path.join(workbenchDir, 'rocketbrainWorkbench.css'), 'utf8');
  await page.setContent(`<style>:root{${Object.entries(colors).map(([name, value]) => `--vscode-${name}:${value}`).join(';')}}body{margin:0;background:#1e1f22;font:13px "Segoe UI"}${css}</style>
    <div class="monaco-workbench rb-workbench" style="height:800px;overflow:auto"><div class="monaco-list" tabindex="0" style="position:absolute;left:40px;top:60px;width:240px;height:300px">
    <div class="monaco-list-row focused" style="height:22px;padding-left:30px"><span class="monaco-icon-label">demo</span></div></div></div>`);
  await page.addScriptTag({ content: script });
  await page.evaluate(() => {
    const root = document.querySelector('.monaco-workbench');
    window.host = { root, closeDialog: undefined, element: (tag, name) => { const item = document.createElement(tag); item.className = name; return item; } };
    window.results = []; window.asked = [];
    window.list = request => { void made.showNewListPopup(host, request).then(id => results.push(id ?? null)); };
    window.ask = (request, answers) => { void made.showNewNamePopup(host, request, async (name, kind, typing) => { asked.push([name, kind, typing]); return answers[name] ?? {}; }).then(done => results.push(done)); };
    document.querySelector('.monaco-list').focus();
  });
  const shot = async name => { if (process.env.RB_NEW_SHOTS) await page.screenshot({ path: path.join(process.env.RB_NEW_SHOTS, `${name}.png`) }); };
  const box = selector => page.locator(selector).first().boundingBox();
  return { page, shot, box, results: () => page.evaluate(() => results), asked: () => page.evaluate(() => asked) };
}

test('the New list opens under the tree row, narrows while typing and takes a row', { skip: runtime.skip }, async t => {
  const view = await open(t), { page } = view;
  const rows = listRows('java', {});
  await page.evaluate(rows => list({ title: 'New', search: 'Search file type', rows }), rows);
  await view.shot('list-directory');
  const popup = await view.box('.rb-new-popup'), icon = await view.box('.monaco-icon-label');
  assert.equal(popup.width, 274);
  assert.equal(Math.round(popup.height), 414, 'fifteen rows as recorded');
  assert.equal(Math.round(popup.x), Math.round(icon.x));
  assert.equal(popup.y, 82);
  assert.equal(await page.locator('.rb-new-row').count(), rows.length);
  assert.equal(await page.locator('.rb-new-label').evaluateAll(labels => labels.filter(label => label.scrollWidth > label.clientWidth).length), 0, 'no label is cut');
  assert.equal(await page.locator('.rb-new-row').nth(1).locator('.rb-new-shortcut').textContent(), 'Ctrl+Alt+Shift+Insert');
  await page.keyboard.type('java');
  assert.deepEqual(await page.locator('.rb-new-row .rb-new-label').allTextContents(), ['JavaScript File']);
  await page.keyboard.press('Enter');
  assert.deepEqual(await view.results(), ['javascript']);
  assert.equal(await page.evaluate(() => document.activeElement.className), 'monaco-list', 'the tree gets the focus back');
});

test('the New list of an editor or DataGrip has a title, and typing there is a speed search', { skip: runtime.skip }, async t => {
  const view = await open(t), { page } = view;
  await page.evaluate(rows => list({ title: 'New', rows }), listRows('database', {}));
  await view.shot('list-database');
  assert.equal(await page.locator('.rb-new-title').textContent(), 'New');
  assert.equal(await page.locator('.rb-new-separator').count(), 2);
  assert.equal(Math.round((await view.box('.rb-new-popup')).height), 209);
  await page.keyboard.press('ArrowUp');
  assert.equal(await page.locator('.rb-new-row[aria-selected=true] .rb-new-label').textContent(), 'Data Source in Path', 'Up from the first row goes round to the last one');
  await page.keyboard.type('mark');
  assert.equal(await page.locator('.rb-new-title').textContent(), 'mark');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.rb-new-row').count(), 6, 'the first Escape ends the search');
  await page.keyboard.press('Escape');
  assert.deepEqual(await view.results(), [null]);
});

test('the name popup keeps the focus in the field while the arrows choose the kind', { skip: runtime.skip }, async t => {
  const view = await open(t), { page } = view;
  const kinds = ['Class', 'Interface', 'Record', 'Enum', 'Annotation', 'Exception'].map(label => ({ label, icon: 'symbol-class/blue' }));
  await page.evaluate(kinds => ask({ token: 1, title: 'New Java Class', icon: 'symbol-class/blue', kinds }, { Made: { done: true }, App: { error: 'App is there' } }), kinds);
  await view.shot('name-java');
  const popup = await view.box('.rb-new-popup');
  assert.deepEqual([popup.width, Math.round(popup.height)], [343, 228]);
  assert.ok(Math.abs(popup.x + popup.width / 2 - 500) <= 1 && Math.abs(popup.y + popup.height / 2 - 400) <= 1, 'in the middle of the window');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.type('App');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.rb-new-tip:not([hidden])');
  await view.shot('name-refused');
  assert.equal(await page.locator('.rb-new-tip').textContent(), 'App is there');
  assert.equal(await page.locator('.rb-new-name').inputValue(), 'App');
  await page.locator('.rb-new-name').fill('Made');
  assert.equal(await page.locator('.rb-new-tip').isHidden(), true);
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => results.length === 1);
  assert.deepEqual(await view.results(), [true]);
  assert.deepEqual(await view.asked(), [['App', 1, false], ['Made', 1, false]]);
});

test('fixed names, the directory offers and the live package check', { skip: runtime.skip }, async t => {
  const view = await open(t), { page } = view;
  await page.evaluate(() => ask({ token: 1, title: 'New Markdown File', icon: 'markdown/blue', kinds: [{ label: 'Markdown file', icon: 'markdown/blue' }, { label: 'README.md', icon: 'markdown/blue', value: 'README.md' }] }, {}));
  assert.equal(Math.round((await view.box('.rb-new-popup')).height), 132);
  await page.keyboard.press('ArrowDown');
  assert.equal(await page.locator('.rb-new-name').inputValue(), 'README.md');
  await page.keyboard.press('ArrowUp');
  assert.equal(await page.locator('.rb-new-name').inputValue(), '');
  await page.keyboard.press('Escape');
  await page.evaluate(() => ask({ token: 2, title: 'New Directory', heading: 'Maven source directories', kinds: [{ label: 'main\\resources', value: 'main\\resources', icon: 'folder/green' },
    { label: 'test\\java', value: 'test\\java', icon: 'folder/green' }, { label: 'test\\resources', value: 'test\\resources', icon: 'folder/green' }] }, {}));
  await view.shot('name-directory');
  assert.ok(Math.abs((await view.box('.rb-new-popup')).height - 175) <= 6);
  assert.equal(await page.locator('.rb-new-row[aria-selected=true]').count(), 0);
  await page.keyboard.press('ArrowDown');
  assert.equal(await page.locator('.rb-new-name').inputValue(), 'main\\resources');
  await page.keyboard.press('Escape');
  await page.evaluate(() => ask({ token: 3, title: 'New Package', value: 'demo.', live: true }, { 'demo.a': { note: 'The package is there' } }));
  assert.equal(Math.round((await view.box('.rb-new-popup')).height), 79);
  await page.keyboard.type('a');
  await page.waitForSelector('.rb-new-tip:not([hidden])');
  assert.equal(await page.locator('.rb-new-refused').count(), 0, 'a note does not mark the field');
  await page.keyboard.press('Escape');
  await page.evaluate(() => ask({ token: 4, title: 'New Kotlin Script File', icon: 'file-code/violet', width: 411, note: 'Runs on its own.', kinds: [{ label: '.main.kts' }, { label: '.kts' }] }, {}));
  await view.shot('name-script');
  const popup = await view.box('.rb-new-popup');
  assert.deepEqual([popup.width, Math.round(popup.height)], [411, 162]);
});

test('the refusal, EditorConfig and Resource Bundle dialogs', { skip: runtime.skip }, async t => {
  const view = await open(t), { page } = view;
  await page.evaluate(() => { void made.showRefusalDialog(host, 'Cannot Create File', "'a?b.txt' cannot be a file name.").then(() => results.push('closed')); });
  await view.shot('refusal');
  assert.equal((await view.box('.rb-new-refusal')).width, 370);
  await page.keyboard.press('Enter');
  assert.deepEqual(await view.results(), ['closed']);
  await page.evaluate(() => { void made.showEditorConfigDialog(host).then(value => results.push(value)); });
  await view.shot('editorconfig');
  assert.equal((await view.box('.rb-new-dialog')).width, 450);
  assert.equal(await page.locator('.rb-new-dialog input:disabled').count(), 20);
  await page.getByText('EditorConfig standard').click();
  await page.getByRole('button', { name: 'OK' }).click();
  await page.waitForFunction(() => results.length === 2);
  assert.deepEqual((await view.results())[1], { root: true, standard: true });
  await page.evaluate(() => { void made.showResourceBundleDialog(host, ['en', 'ko']).then(value => results.push(value)); });
  await view.shot('bundle');
  assert.equal((await view.box('.rb-new-dialog')).width, 397);
  assert.equal(await page.getByRole('button', { name: 'OK' }).isDisabled(), true);
  await page.locator('.rb-new-bundle-name input').fill('messages');
  await page.getByRole('button', { name: 'Add All' }).click();
  await page.getByRole('button', { name: 'Add Locale' }).click();
  await page.keyboard.type('pt-BR');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'OK' }).click();
  await page.waitForFunction(() => results.length === 3);
  assert.deepEqual((await view.results())[2], { name: 'messages', xml: false, locales: ['', 'en', 'ko', 'pt_BR'] });
});

test('the keys a dialog does not use do not reach the window behind it', { skip: runtime.skip }, async t => {
  const view = await open(t), { page } = view, seen = () => page.evaluate(() => window.seen.splice(0));
  await page.evaluate(() => { window.seen = []; window.addEventListener('keydown', event => seen.push(event.key)); window.kept = made.keepDialogFocus(host.root); });
  await page.keyboard.press('Control+a'); assert.deepEqual(await seen(), ['Control', 'a'], 'the window itself has its keys');
  await page.evaluate(() => { void made.showRefusalDialog(host, 'Cannot Create File', "'a?b.txt' cannot be a file name.").then(() => results.push('closed')); });
  for (const key of ['Control+a', 'Control+z', 'Alt+1', 'F5', 'Delete', 'x']) await page.keyboard.press(key);
  assert.deepEqual(await seen(), []); assert.deepEqual(await view.results(), [], 'and none of them closes it');
  await page.keyboard.press('Space'); assert.deepEqual(await view.results(), ['closed'], 'the space bar presses the button');
  await seen(); await page.evaluate(() => { void made.showEditorConfigDialog(host).then(value => results.push(value)); });
  await page.getByText('EditorConfig standard').click(); await seen();
  for (const key of ['Control+a', 'Control+Shift+z', 'Alt+7', 'Shift+F12', 'F5']) await page.keyboard.press(key);
  assert.deepEqual((await seen()).filter(key => !['Control', 'Shift', 'Alt'].includes(key)), []);
  await page.keyboard.press('Escape');
  // A message that Code OSS draws lets Select All through by itself.
  await page.evaluate(() => { const block = document.createElement('div'); block.className = 'monaco-dialog-modal-block'; block.innerHTML = '<div class="dialog-shadow"><div class="monaco-dialog-box" aria-modal="true"><button>Go on</button></div></div>'; host.root.append(block); block.querySelector('button').focus(); });
  await seen(); for (const key of ['Control+a', 'Control+z', 'Alt+1', 'F5']) await page.keyboard.press(key);
  assert.deepEqual((await seen()).filter(key => !['Control', 'Alt'].includes(key)), []); await page.keyboard.press('Escape'); assert.deepEqual(await seen(), ['Escape'], 'Escape goes on to the message');
  await page.evaluate(() => document.querySelector('.monaco-dialog-modal-block').remove());
  // A field keeps what the keys do in a field.
  await page.evaluate(() => { void made.showResourceBundleDialog(host, ['en']).then(value => results.push(value)); });
  await page.locator('.rb-new-bundle-name input').fill('messages'); await seen(); await page.keyboard.press('Control+a'); await page.keyboard.type('texts');
  assert.equal(await page.locator('.rb-new-bundle-name input').inputValue(), 'texts'); await page.keyboard.press('Control+z'); assert.notEqual(await page.locator('.rb-new-bundle-name input').inputValue(), 'texts'); await page.keyboard.press('Alt+1');
  assert.deepEqual((await seen()).filter(key => ['a', 'z', '1'].includes(key)), []);
});

test('File > New and the tree menus list New for their place and hand over the row', async () => {
  const workbench = createWorkbench('intellij');
  const { menuRegistry: registry } = workbench;
  const title = item => item.command?.title ?? (typeof item.title === 'string' ? item.title : item.title?.value);
  const rows = (menu, values) => registry.getMenuItems(menu)
    .filter(item => !item.when || item.when.evaluate({ getValue: key => key in values ? values[key] : workbench.contextValue(key) }))
    .sort((a, b) => String(a.group ?? '').localeCompare(String(b.group ?? '')) || (a.order ?? 0) - (b.order ?? 0));
  const sub = (menu, name, values) => rows(menu, values).find(item => item.submenu !== undefined && title(item) === name).submenu;
  const tree = viewItem => ({ view: 'rocketbrain.project', viewItem });
  const listed = viewItem => rows(sub('view-item-context', 'New', tree(viewItem)), tree(viewItem)).map(title);
  const common = ['JavaScript File', 'TypeScript File', 'HTML File', 'Stylesheet', 'Dockerfile', 'Docker Compose File', 'HTTP Request', 'OpenAPI Specification', 'EditorConfig File', 'Resource Bundle', 'Markdown File'];
  const source = ['Java Class', 'Kotlin Class/File', 'File', 'Scratch File', 'Package', 'package-info.java', 'module-info.java', ...common], directory = ['File', 'Scratch File', 'Directory', 'Kotlin Script', ...common];
  assert.deepEqual(listed('rocketbrain.project.directory.source'), source);
  assert.deepEqual(listed('rocketbrain.project.file.source'), source);
  assert.deepEqual(listed('rocketbrain.project.directory'), directory);
  assert.deepEqual(listed('rocketbrain.project.file'), directory);
  assert.deepEqual(listed('rocketbrain.project.directory.root'), ['Module…', ...directory]);
});

test('a row with rows opens its own list beside it, and a row there ends the popup (Attach Data Source > All)', { skip: runtime.skip }, async t => {
  const view = await open(t), { page } = view;
  const source = (id, label) => ({ id, label, icon: 'database' });
  await page.evaluate(rows => list({ title: 'Data Sources', width: 251, rows }), [source('source:a', 'maria'),
    { id: 'all', label: 'All', rows: [source('source:b', 'second.sqlite'), source('source:a', 'maria'), source('source:c', 'observe.sqlite')] }]);
  await view.shot('list-inner');
  assert.equal(await page.locator('.rb-new-row[aria-selected=true] .rb-new-label').textContent(), 'maria');
  assert.equal(await page.locator('.rb-new-more').count(), 1, 'only All has the arrow');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.locator('.rb-new-inner .rb-new-row').count(), 3);
  const all = await page.locator('.rb-new-row').nth(1).boundingBox(), side = await view.box('.rb-new-inner');
  assert.ok(side.x >= all.x + all.width, 'beside the All row');
  assert.equal(await page.locator('.rb-new-inner .rb-new-row[aria-selected=true] .rb-new-label').textContent(), 'second.sqlite');
  await page.keyboard.press('ArrowLeft');
  assert.equal(await page.locator('.rb-new-inner').count(), 0, 'Left closes it');
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('.rb-new-inner').count(), 1, 'Enter on All opens it');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  assert.deepEqual(await view.results(), ['source:c']);
  assert.equal(await page.locator('.rb-new-popup').count(), 0);
  assert.equal(await page.evaluate(() => document.activeElement.className), 'monaco-list');
  // At the right end of the window, as under the toolbar's data source button, the list opens on the left of the popup.
  const right = await page.evaluate(() => innerWidth - 170);
  await page.evaluate(([rows, x]) => list({ title: 'Data Sources', width: 160, rows, at: { x, y: 120 } }), [[{ id: 'detach', label: 'Detach Data Source', icon: 'close' },
    { id: 'all', label: 'All', rows: [source('source:b', 'second.sqlite'), source('source:c', 'observe.sqlite')] }], right]);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowRight');
  const outer = await view.box('.rb-new-popup:not(.rb-new-inner)'), left = await view.box('.rb-new-inner');
  assert.ok(left.x + left.width <= outer.x, 'on the left of the popup');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
});
