'use strict';

// The Coverage tool window, its dialogs and the strip in the editor (desktop/workbench/rocketbrainCoverageWindow.ts and
// rocketbrainCoverageConnect.ts) in a browser. The services of Code OSS and the extension host are stand-ins here.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const { browserRuntime } = require('./helpers/browser-runtime');

const workbench = path.join(__dirname, '..', 'desktop', 'workbench'), runtime = browserRuntime(), options = { skip: runtime.skip };
const contents = `export const CommandsRegistry = { registerCommand: (id, run) => { window.commands.set(id, run); return { dispose: () => window.commands.delete(id) }; } };
  ${['ICodeEditorService', 'IConfigurationService', 'IEditorService'].map(name => `export const ${name} = '${name}';`).join('')}`;
const codeOss = { name: 'code-oss', setup(build) {
  build.onResolve({ filter: /^\.\.\/(?:\.\.|contrib|services)\// }, () => ({ path: 'all', namespace: 'code-oss' }));
  build.onLoad({ filter: /.*/, namespace: 'code-oss' }, () => ({ contents, loader: 'js' }));
} };
const bundle = async more => (await esbuild.build({ stdin: { contents: "export * from './rocketbrainCoverageWindow'; export * from './rocketbrainCoverageConnect';", resolveDir: workbench, loader: 'ts' }, bundle: true, write: false, plugins: [codeOss], ...more })).outputFiles[0].text;
let made;
const pure = async () => made ??= await (async () => { const module = { exports: {} }; new Function('module', 'exports', await bundle({ format: 'cjs', platform: 'node' }))(module, module.exports); return module.exports; })();

const classes = [{ name: 'shop.Crate', uri: 'file:///Crate.java', counts: [1, 2, 2, 4, 2, 4, 1, 4], modified: true }, { name: 'shop.wall.Shelf', uri: 'file:///Shelf.java', counts: [1, 1, 1, 1, 1, 1, 0, 0] }, { name: 'shop.wall.Hook', counts: [0, 1, 0, 2, 0, 5, 0, 0] }, { name: 'Main', uri: 'file:///Main.java', counts: [1, 1, 3, 3, 9, 9, 2, 2] }];
const outline = rows => rows.map(row => row.rows ? [row.text, outline(row.rows)] : row.text), cells = row => row.pieces.slice(1).map(piece => piece.text);

test('packages hold their classes and count them together', async () => {
  const { coverageRows } = await pure(), rows = more => coverageRows(classes, { flat: false, changed: false, unfinished: false, ...more });
  assert.deepEqual(outline(rows()), [['shop', [['wall', ['Shelf', 'Hook']], 'Crate']], 'Main']);
  assert.deepEqual(cells(rows()[0]), ['50% (2/4)', '42% (3/7)', '30% (3/10)', '25% (1/4)']); assert.deepEqual(cells(rows()[0].rows[0].rows[0]).at(-1), '100% (0/0)');
  assert.deepEqual(outline(rows({ flat: true })), [['shop', ['Crate']], ['shop.wall', ['Shelf', 'Hook']], 'Main']);
  assert.deepEqual(outline(rows({ changed: true })), [['shop', ['Crate']]]); assert.deepEqual(outline(rows({ unfinished: true })), [['shop', [['wall', ['Hook']], 'Crate']]]);
  assert.deepEqual(outline(rows({ sort: { column: 3, down: false } })), [['shop', [['wall', ['Hook', 'Shelf']], 'Crate']], 'Main']);
  assert.deepEqual(outline(rows({ sort: { column: 0, down: true } })), [['shop', [['wall', ['Shelf', 'Hook']], 'Crate']], 'Main']);
  // Packages with nothing but another package in them stand in one row.
  assert.deepEqual(outline(coverageRows([{ name: 'a.b.c.D', counts: [0, 1, 0, 1, 0, 1, 0, 0] }], { flat: false, changed: false, unfinished: false })), [['a.b.c', ['D']]]);
});

test('the arrows step over lines that ran alike', async () => {
  const { coverageStep, coverageText } = await pure(), lines = [[3, 2, 0, 0], [4, 2, 0, 0], [5, 1, 1, 2], [6, 0, 0, 0], [7, 0, 0, 0], [9, 0, 0, 0]], at = (line, by) => coverageStep(lines, line, by)?.[0];
  assert.deepEqual([at(3, 1), at(4, 1), at(5, 1), at(7, 1), at(9, 1), at(9, -1), at(7, -1), at(3, -1)], [5, 5, 6, 9, undefined, 6, 5, undefined]);
  assert.deepEqual([coverageText(lines[0]), coverageText(lines[2]), coverageText(lines[3])], [['Fully Covered'], ['Partially Covered', 'Covered 1/2 branches'], ['Uncovered']]);
});

// Runs in the page: the services, an editor of plain lines, and what the modules did with them.
function stage() {
  const root = document.querySelector('.monaco-workbench'), store = new Map(), pane = document.querySelector('.pane');
  window.commands = new Map(); window.log = []; window.settings = {}; window.store = store; window.menus = [];
  const event = () => { const all = new Set(), on = listener => { all.add(listener); return { dispose: () => all.delete(listener) }; }; on.fire = value => { for (const listener of all) listener(value); }; return on; };
  const codeEditor = (uri, count) => {
    const box = document.createElement('div'); box.className = 'monaco-editor'; box.style.cssText = 'position:absolute;left:20px;top:420px;width:500px;height:300px'; box.innerHTML = `<div class="margin-view-overlays"></div><div class="view-lines" style="font-family:Consolas;font-size:13px"></div>`;
    const marks = new Map(); let next = 0;
    const draw = () => { const overlay = box.firstElementChild; overlay.replaceChildren(); for (const { list } of marks.values()) for (const { range, options } of list) { const item = document.createElement('div'); item.className = options.linesDecorationsClassName; item.title = options.linesDecorationsTooltip; item.dataset.line = range.startLineNumber; item.style.cssText = `position:absolute;left:40px;top:${(range.startLineNumber - 1) * 20}px;height:20px`; overlay.append(item); } };
    const editor = { isSimpleWidget: false, onDidChangeModel: event(), onDidDispose: event(), onDidScrollChange: event(), model: { uri, getLineCount: () => count }, getModel: () => editor.model && { uri: { toString: () => editor.model.uri }, getLineCount: editor.model.getLineCount },
      getContainerDomNode: () => box, getLayoutInfo: () => ({ decorationsLeft: 40 }), getScrolledVisiblePosition: ({ lineNumber }) => ({ top: (lineNumber - 1) * 20, height: 20 }), getTargetAtClientPoint: (x, y) => ({ position: { lineNumber: Math.floor((y - box.getBoundingClientRect().top) / 20) + 1 } }),
      setPosition: at => log.push(['caret', at.lineNumber]), revealLineInCenterIfOutsideViewport() {},
      createDecorationsCollection: list => { const id = ++next; marks.set(id, { list: structuredClone(list) }); draw(); const own = () => marks.get(id)?.list ?? []; return { getRange: index => own()[index]?.range ?? null, getRanges: () => own().map(item => item.range), clear: () => { marks.delete(id); draw(); } }; },
      // A line typed above moves every mark below it.
      type: line => { for (const { list } of marks.values()) for (const { range } of list) if (range.startLineNumber >= line) range.startLineNumber++; draw(); } };
    box.addEventListener('mousedown', () => log.push(['editor'])); document.body.append(box); return editor;
  };
  window.editor = codeEditor('file:///Crate.java', 12); const add = event(), active = event();
  window.front = { uri: undefined, fire: uri => { front.uri = uri; active.fire(); } };
  const services = { ICodeEditorService: { listCodeEditors: () => [editor], onCodeEditorAdd: add }, IConfigurationService: { updateValue: async (key, value) => { settings[key] = value; } }, IEditorService: { get activeEditor() { return front.uri && { resource: { toString: () => front.uri } }; }, onDidActiveEditorChange: active } };
  const accessor = { get: id => services[id] }, dialogs = { root, closeDialog: undefined, focusBack: previous => previous?.focus() };
  window.state = { suites: [], active: [] }; window.command = (name, ...args) => commands.get(`rocketbrain.desktop.coverage.${name}`)(accessor, ...args);
  const acts = { state: () => state, folder: () => 'D:\\shop\\htmlReport', import: () => { state.suites = [{ id: 'new', name: 'nightly', time: Date.now(), runner: 'JaCoCo' }, ...state.suites]; return ['new']; }, remove: ({ ids }) => { state.suites = state.suites.filter(item => !ids.includes(item.id)); return state.suites; } };
  const run = async (id, ...args) => { if (id === 'rocketbrain.java.coverage.act') { const [{ action, ...more }] = args; if (action !== 'state' && action !== 'folder') log.push([action, more]); return acts[action]?.(more); } log.push([id, ...args]); return id === 'rocketbrain.desktop.pickPath' ? 'D:\\nightly.exec' : undefined; };
  window.cover = made.connectCoverage({ root, dialogs, run, menu: (point, label, entries) => menus.push({ label, entries }), pane: () => pane, say: error => log.push(['say', error.message]), show: async () => { log.push(['show']); cover.update(title, true); }, hide: () => log.push(['hide']), editor: () => log.push(['to editor']),
    changed: () => log.push(['changed']), openFile: (uri, focus) => log.push(['open', uri, focus]), read: key => store.get(key) ?? null, write: (key, value) => store.set(key, value) });
  const title = document.querySelector('.title-actions'); cover.update(title, true);
}

const colors = { foreground: '#dfe1e5', 'panel-border': '#393b40', 'list-activeSelectionBackground': '#2e436e', 'list-activeSelectionForeground': '#dfe1e5', 'list-inactiveSelectionBackground': '#393b40', 'textLink-foreground': '#548af7',
  'editor-background': '#1e1f22', 'editorWidget-background': '#2b2d30', 'button-background': '#3574f0', 'button-foreground': '#fff', 'input-background': '#1e1f22', 'input-foreground': '#dfe1e5', focusBorder: '#3574f0', descriptionForeground: '#868a91' };
async function open(t) {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1300, height: 800 }, locale: 'en-US' }), errors = []; page.on('pageerror', error => errors.push(error.message)); t.after(() => assert.deepEqual(errors, []));
  await page.setContent(`<!doctype html><style>${fs.readFileSync(path.join(workbench, 'rocketbrainWorkbench.css'), 'utf8')}:root{${Object.entries(colors).map(([name, value]) => `--vscode-${name}:${value}`).join(';')}}
    body{margin:0;background:#1e1f22;color:#dfe1e5;font:13px "Segoe UI",sans-serif}.codicon{display:inline-block;min-height:16px}</style><div class="monaco-workbench rb-workbench vs-dark" style="position:relative;height:800px"><button id="before">before</button>
    <div class="part auxiliarybar" style="position:absolute;right:0;top:0;width:640px;height:400px"><div class="composite title" style="display:flex;height:40px"><div class="title-label">Coverage</div><button class="title-actions">x</button></div><div class="pane" style="height:360px"><div class="pane-body" style="position:relative;height:360px"></div></div></div></div>`);
  await page.addScriptTag({ content: await bundle({ format: 'iife', globalName: 'made' }) }); await page.evaluate(stage);
  const dialog = page.locator('.rb-gitd').last();
  const full = { suites: [{ id: 'one', name: 'Till', time: Date.now() - 3 * 60_000, runner: 'JaCoCo' }, { id: 'two', name: 'All', time: Date.now() - 26 * 3600_000, runner: 'JaCoCo' }], active: ['one'], title: 'Till', classes, files: { 'file:///Crate.java': [[3, 2, 0, 0], [5, 1, 1, 2], [6, 0, 0, 0], [40, 0, 0, 0]] } };
  return { page, dialog, full, taken: () => page.evaluate(() => log.splice(0)), logged: count => page.waitForFunction(count => log.length >= count, count), send: (more = {}) => page.evaluate(next => { window.state = next; command('update', next); }, { ...full, ...more }),
    rows: () => page.locator('.rb-cov-row').evaluateAll(list => list.map(row => row.innerText.replace(/\s+/gu, ' ').trim())), button: name => page.locator('.rb-cov .rb-hw-bar').getByRole('button', { name, exact: true }), press: name => dialog.getByRole('button', { name, exact: true }).click(),
    menu: (title, act = false) => page.evaluate(([title, act]) => { const rows = menus.at(-1).entries; if (act) rows.find(row => row.title.startsWith(title)).run(); return rows.map(row => [row.title, row.checked ?? null, !!row.run]); }, [title, act]),
    shot: async name => { if (process.env.RB_PD_SHOTS) await page.screenshot({ path: path.join(process.env.RB_PD_SHOTS, `${name}.png`) }); } };
}

test('the window without data offers to open a report', options, async t => {
  const view = await open(t), { page } = view; await view.shot('cov-empty'); assert.equal(await page.locator('.rb-cov').innerText(), 'Open a coverage report from disk'); assert.equal(await page.locator('.rb-terminal-tab').count(), 0);
  await page.locator('.rb-cov-link').click(); await view.logged(3); assert.deepEqual(await view.taken(), [['rocketbrain.desktop.pickPath', { open: '', title: 'Choose a Coverage Report' }], ['import', { files: ['D:\\nightly.exec'] }], ['show', { ids: ['new'] }]]);
});

test('the table shows packages and classes, sorts them and follows the editor', options, async t => {
  const view = await open(t), { page } = view; await view.send({ activate: true }); await view.logged(2); assert.deepEqual(await view.taken(), [['show'], ['changed']]); await view.shot('cov-table');
  assert.deepEqual(await view.rows(), ['shop 50% (2/4) 42% (3/7) 30% (3/10) 25% (1/4)', 'wall 50% (1/2) 33% (1/3) 16% (1/6) 100% (0/0)', 'Crate 50% (1/2) 50% (2/4) 50% (2/4) 25% (1/4)', 'Main 100% (1/1) 100% (3/3) 100% (9/9) 100% (2/2)']);
  assert.deepEqual(await page.locator('.rb-cov-head > div').allInnerTexts(), ['Element', 'Class, %', 'Method, %', 'Line, %', 'Branch, %']); assert.equal(await page.locator('.rb-terminal-tab').innerText(), 'Till');
  // The numbers stand under their heads.
  const left = selector => page.locator(selector).evaluateAll(list => list.map(item => Math.round(item.getBoundingClientRect().left))); const heads = await left('.rb-cov-head > .rb-cov-cell'), cells = (await left('.rb-cov-row .rb-cov-cell')).slice(0, 4);
  assert.ok(heads.every((x, index) => Math.abs(x - cells[index]) <= 2), `${heads} | ${cells}`);
  const head = page.locator('.rb-cov-head > div'); await head.nth(3).click(); assert.deepEqual((await view.rows()).map(row => row.split(' ')[0]), ['shop', 'wall', 'Crate', 'Main']); await head.nth(3).click(); assert.deepEqual((await view.rows()).map(row => row.split(' ')[0]), ['Main', 'shop', 'Crate', 'wall']); assert.equal(await head.nth(3).getAttribute('aria-sort'), 'descending');
  // A head that has no room for its words is cut inside its column.
  assert.equal(await page.locator('.rb-cov-title').count(), 5); assert.ok(await page.locator('.rb-cov-title').evaluateAll(list => list.every(item => getComputedStyle(item).textOverflow === 'ellipsis' && item.getBoundingClientRect().right <= item.closest('.rb-cov-cell, .rb-cov-head > div').getBoundingClientRect().right + 1)));
  // Dragged to the left, a column becomes wider, and stays so.
  const grip = await page.locator('.rb-cov-grip').first().boundingBox(); await page.mouse.move(grip.x + 3, grip.y + 8); await page.mouse.down(); await page.mouse.move(grip.x - 17, grip.y + 8, { steps: 4 }); await page.mouse.up(); assert.deepEqual((await page.evaluate(() => JSON.parse([...store.values()][0]))).widths, [74, 65, 73, 79]); assert.equal((await view.rows())[0].split(' ')[0], 'Main');
  // The class of the file in front is chosen when that is wished for.
  await view.button('Always Select Opened Element').click(); await page.evaluate(() => front.fire('file:///Shelf.java')); assert.match(await page.locator('.rb-cov-row[aria-selected=true]').innerText(), /^Shelf/u);
  await view.taken(); await page.locator('.rb-cov .rb-gitw-tree').focus(); await page.keyboard.press('F4'); await page.keyboard.press('Escape'); assert.deepEqual(await view.taken(), [['open', 'file:///Shelf.java', true], ['to editor']]);
  await page.locator('.rb-cov-row', { hasText: 'Crate' }).click(); assert.deepEqual(await view.taken(), []); await view.button('Navigate with Single Click').click(); await page.locator('.rb-cov-row', { hasText: 'Main' }).click(); assert.deepEqual(await view.taken(), [['open', 'file:///Main.java', false]]);
  await view.button('Flatten Packages').click(); assert.deepEqual((await view.rows()).map(row => row.split(' ')[0]), ['Main', 'shop', 'Crate', 'shop.wall', 'Shelf', 'Hook']);
  await page.locator('.rb-terminal-tab-close').click(); await view.logged(2); assert.deepEqual(await view.taken(), [['hide'], ['hide', {}]]);
});

test('only the classes of the branch are listed, and a balloon says so once', options, async t => {
  const view = await open(t), { page } = view; await view.send({ base: 'origin/main' }); await page.locator('.rb-cov-balloon').waitFor(); await view.shot('cov-balloon'); assert.deepEqual((await view.rows()).map(row => row.split(' ')[0]), ['shop', 'Crate']);
  await page.getByRole('button', { name: 'Got It' }).click(); assert.equal(await page.locator('.rb-cov-balloon').count(), 0); await view.send({ base: 'origin/main' }); assert.equal(await page.locator('.rb-cov-balloon').count(), 0);
  await view.button('Filter').click(); assert.deepEqual(await view.menu(''), [['Show Only Modified Classes (Relative to origin/main Branch)', true, true], ['Hide Fully Covered Classes', false, true]]);
  await view.menu('Show Only', true); assert.equal((await view.rows()).length, 4); await view.menu('Hide Fully', true); assert.deepEqual((await view.rows()).map(row => row.split(' ')[0]), ['shop', 'wall', 'Crate']);
  await view.send({ base: 'origin/main', classes: [classes[3]] }); assert.equal(await page.locator('.rb-cov-empty').innerText(), 'No class passes the filter.');
  // Without a branch to compare with there is nothing to choose.
  await view.send({}); await view.button('Filter').click(); assert.deepEqual((await view.menu(''))[0], ['Show Only Modified Classes', false, false]);
  // Several suites have no report.
  assert.equal(await view.button('Generate Coverage Report…').isVisible(), true); await view.send({ active: ['one', 'two'] }); assert.equal(await page.locator('.rb-cov .rb-hw-bar [aria-label^="Generate"]').isVisible(), false);
});

test('new data asks before it takes the place of other data', options, async t => {
  const view = await open(t), { page, dialog } = view, ask = () => page.evaluate(() => { window.answer = undefined; void command('ask', 'Till').then(how => { window.answer = [how ?? null]; }); }), answered = async () => { await page.waitForFunction(() => window.answer); return page.evaluate(() => window.answer[0]); };
  for (const [name, how] of [['Replace Active Suites', 'replace'], ['Add to Active Suites', 'add'], ['Do Not Apply Collected Coverage', 'ignore']]) { await ask(); await dialog.waitFor(); if (how === 'replace') await view.shot('cov-question'); await view.press(name); assert.equal(await answered(), how); }
  assert.deepEqual(await page.evaluate(() => settings), {}); await ask(); await dialog.waitFor(); await page.keyboard.press('Escape'); assert.equal(await answered(), null);
  await ask(); await dialog.getByLabel("Don't ask again").check(); await view.press('Add to Active Suites'); assert.equal(await answered(), 'add'); assert.deepEqual(await page.evaluate(() => settings), { 'rocketbrain.java.coverage.whenGathered': 'add' });
});

test('the recorded suites are chosen, removed and taken from a file', options, async t => {
  const view = await open(t), { page, dialog } = view; await view.send(); await view.taken(); const manage = () => page.evaluate(() => { void command('manage'); });
  await manage(); await dialog.waitFor(); await view.shot('cov-suites'); const lines = () => dialog.locator('.rb-gitw-row').allInnerTexts().then(list => list.map(text => text.trim()));
  assert.deepEqual(await lines(), ['JaCoCo Coverage', 'Till (3 minutes ago)', 'All (1 day ago)']); assert.deepEqual(await dialog.locator('.rb-gitw-row').evaluateAll(list => list.map(row => [...row.querySelectorAll('input')].filter(box => getComputedStyle(box).visibility !== 'hidden' && box.offsetParent).length)), [0, 1, 1]); assert.deepEqual(await dialog.locator('.rb-dialog-actions button').allInnerTexts(), ['Show Selected', 'No Coverage', 'Cancel']);
  const remove = dialog.getByRole('button', { name: 'Remove', exact: true }); assert.equal(await remove.isDisabled(), true); await dialog.locator('.rb-cov-suite', { hasText: 'All' }).locator('.rb-gitw-text').click(); await remove.click(); await view.logged(1); assert.deepEqual(await view.taken(), [['remove', { ids: ['two'], files: false }]]); assert.equal((await lines()).length, 2);
  await dialog.getByRole('button', { name: 'Add', exact: true }).click(); await view.logged(2); await view.taken(); await page.waitForFunction(() => document.querySelectorAll('.rb-cov-suite').length === 2);
  await dialog.locator('.rb-cov-suite', { hasText: 'nightly' }).locator('input').check(); await view.press('Show Selected'); await view.logged(1); assert.deepEqual(await view.taken(), [['show', { ids: ['new', 'one'] }]]);
  await manage(); await dialog.waitFor(); await view.press('No Coverage'); await view.logged(1); assert.deepEqual(await view.taken(), [['show', { ids: [] }]]);
});

test('the report asks for its folder', options, async t => {
  const view = await open(t), { page, dialog } = view; await view.send(); await view.taken(); await view.button('Generate Coverage Report…').click(); await dialog.waitFor(); await view.shot('cov-report'); assert.match(await dialog.innerText(), /Generate Coverage Report for: 'Till'/u);
  const folder = dialog.getByLabel('Output directory', { exact: true }); assert.equal(await folder.inputValue(), 'D:\\shop\\htmlReport'); await folder.fill(''); assert.equal(await dialog.getByRole('button', { name: 'Save' }).isDisabled(), true); await folder.fill('D:\\pages'); await dialog.getByLabel('Open generated HTML in browser').check(); await view.press('Save'); await view.logged(1);
  assert.deepEqual(await view.taken(), [['generate', { folder: 'D:\\pages', open: true }]]); await view.button('Generate Coverage Report…').click(); await dialog.waitFor(); assert.equal(await folder.inputValue(), 'D:\\pages');
});

test('a strip beside the lines says how they ran', options, async t => {
  const view = await open(t), { page } = view; await view.send(); await view.taken(); const strip = page.locator('.rb-cov-line'), looks = () => strip.evaluateAll(list => list.map(item => `${item.dataset.line} ${item.className.split('rb-cov-').at(-1)} ${item.title}`));
  assert.deepEqual(await looks(), ['3 full Fully Covered', '5 part Partially Covered, Covered 1/2 branches', '6 none Uncovered']); assert.equal(await strip.first().evaluate(item => item.offsetWidth), 8);
  await strip.nth(1).click(); const popup = page.locator('.rb-cov-popup'); await view.shot('cov-line'); assert.match(await popup.innerText(), /Partially Covered\nCovered 1\/2 branches$/u); assert.deepEqual(await view.taken(), []);
  await popup.getByRole('button', { name: 'Next Coverage Mark' }).click(); assert.match(await popup.innerText(), /Uncovered$/u); assert.equal(await popup.getByRole('button', { name: 'Next Coverage Mark' }).isDisabled(), true); assert.deepEqual(await view.taken(), [['caret', 6]]);
  await page.keyboard.press('Escape'); assert.equal(await popup.count(), 0);
  // The marks move along with the text, and what they say with them.
  await page.evaluate(() => editor.type(4)); await strip.nth(1).click(); assert.match(await popup.innerText(), /branches$/u); await popup.getByRole('button', { name: 'Previous Coverage Mark' }).click(); assert.deepEqual(await view.taken(), [['caret', 3]]);
  await popup.getByRole('button', { name: 'Hide coverage' }).click(); await view.logged(1); assert.deepEqual(await view.taken(), [['hide', {}]]); assert.equal(await popup.count(), 0);
  // Another file has its own lines, or none.
  await page.evaluate(() => { editor.model = { uri: 'file:///Other.java', getLineCount: () => 5 }; editor.onDidChangeModel.fire(); }); assert.equal(await strip.count(), 0); await page.evaluate(() => { editor.model = { uri: 'file:///Crate.java', getLineCount: () => 12 }; editor.onDidChangeModel.fire(); }); assert.equal(await strip.count(), 3);
  await view.send({ active: [], classes: undefined, files: undefined }); assert.equal(await strip.count(), 0); assert.equal(await page.evaluate(() => cover.suites), 0);
});
