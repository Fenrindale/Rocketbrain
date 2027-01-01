'use strict';

// The menus of a page in a frame (a result, TODO, Compare Data, a diagram) go with the focus. A key that leads out of the page is told to the main
// window, which puts the focus elsewhere, and a press beside the page is told to nobody in it: the page sees only that the focus left. The focus
// has to stay where it went. Here every page stands in a frame beside a field, which stands for a tool window. The frame is of another site and so
// of another process, as in Code OSS. A focus() that a page runs a moment after the focus left it would take it back.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { createDataCompare } = require('../src/data-compare-vscode');
const { buildDiagram, defaultLayout } = require('../src/db/schema-erd');
const { diagramHtml } = require('../src/db/schema-erd-view');
const { todoTreeRows } = require('../src/db/todo-tree');
const { webviewHtml } = require('../src/db/todo-webview');
const { ResultsView } = require('../src/results');
const { browserRuntime } = require('./helpers/browser-runtime');

const runtime = browserRuntime(), options = { skip: runtime.skip, timeout: 120000 };
let shared; const browser = () => shared ??= runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true, args: ['--site-per-process'] }); test.after(async () => { await (await shared)?.close(); });

/** The page of html in a frame of a window. first shows something in it; tell sends the page a message, sent takes what it has sent. */
async function open(t, html, first) {
  const page = await (await browser()).newPage({ viewport: { width: 1000, height: 640 } }), errors = []; page.setDefaultTimeout(5000); page.on('pageerror', error => errors.push(error.message)); t.after(async () => { await page.close(); assert.deepEqual(errors, []); });
  await page.route('https://rocketbrain.test/**', route => {
    const asset = path.posix.basename(new URL(route.request().url()).pathname); if (asset === 'window') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><input id="tool" style="display:block"><iframe style="border:0;width:980px;height:560px" src="https://page.test/"></iframe>' });
    const file = path.join(__dirname, '../src/ui', asset);
    return fs.existsSync(file) ? route.fulfill({ contentType: asset.endsWith('.js') ? 'application/javascript' : 'text/css', body: fs.readFileSync(file, 'utf8') }) : route.abort();
  });
  await page.route('https://page.test/**', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: html }));
  await page.addInitScript(() => {
    window.sent = []; window.acquireVsCodeApi = () => ({ postMessage: message => { window.sent.push(message); }, getState: () => undefined, setState() {} });
    // As the frame of Code OSS does: the main window hears the keys that reach the window of the page.
    if (parent !== window) window.addEventListener('keydown', event => { if (event.altKey && event.code === 'Digit1') parent.postMessage('Alt+1', '*'); });
  });
  await page.goto('https://rocketbrain.test/window');
  await page.evaluate(() => { window.addEventListener('message', ({ data }) => { if (data === 'Alt+1') document.getElementById('tool').focus(); }); });
  const frame = await (await page.locator('iframe').elementHandle()).contentFrame(); await frame.waitForLoadState('load'); await frame.waitForFunction(() => window.sent && document.readyState === 'complete');
  const tell = message => frame.evaluate(data => window.dispatchEvent(new MessageEvent('message', { data })), message); await first({ page, frame, tell });
  // Both sides have heard of each other after a turn of each.
  const settled = async () => { for (const side of [page, frame, page, frame, page]) await side.evaluate(() => new Promise(done => requestAnimationFrame(() => setTimeout(() => setTimeout(done, 10), 10)))); };
  return { page, frame, tell, settled, focused: () => page.evaluate(() => document.activeElement.id || document.activeElement.tagName), seen: selector => frame.locator(selector).evaluateAll(all => all.filter(item => item.getClientRects().length).length), sent: () => frame.evaluate(() => window.sent.splice(0)) };
}

/** Every menu: [name, selector, how it opens]. */
async function goes(t, view, menus) {
  const { page, frame } = view;
  for (const [name, selector, show] of menus) await t.test(name, async () => {
    const start = async () => { await page.focus('#tool'); await show(view); await frame.locator(selector).first().waitFor(); await view.settled(); assert.deepEqual([await view.seen(selector), await view.focused()], [1, 'IFRAME'], 'it opens and stays'); await view.sent(); };
    const left = async why => { await view.settled(); assert.deepEqual([await view.seen(selector), await view.focused(), (await view.sent()).filter(({ type }) => type !== 'gridStatus').map(({ type }) => type)], [0, 'tool', []], why); };
    await start(); await page.keyboard.press('Alt+Digit1'); await page.waitForFunction(() => document.activeElement.id === 'tool'); await left('a key');
    await start(); await page.click('#tool'); await left('a press beside the page');
    await start(); await page.keyboard.press('Escape'); await view.settled(); assert.deepEqual([await view.seen(selector), await view.focused()], [0, 'IFRAME'], 'Escape stays in the page');
  });
}

async function result(t, central) {
  const host = new ResultsView({ Uri: { joinPath: (...parts) => path.posix.join(...parts) }, workspace: { getConfiguration: () => ({ get: (_key, fallback) => fallback }) } }, { extensionUri: '/virtual', subscriptions: [] });
  const view = { webview: { cspSource: 'https://rocketbrain.test', html: '', asWebviewUri: uri => `https://rocketbrain.test/${path.posix.basename(uri)}` } }; host.buildWebview(view, central ? 'table' : 'output', !central);
  const query = { page: 0, pageSize: 10, sort: [], filters: [] }, columns = [{ name: 'n', kind: 'integer', type: 'int', primaryKey: true }, { name: 'label', kind: 'text', type: 'varchar(40)', editable: true, nullable: true }];
  const message = { type: 'results', selectedResultId: 1, workspaceTrusted: true, dataEditorPreferences: host.dataEditorPreferences(), history: [{ id: 1, state: 'done', sql: 'SELECT * FROM t', sourceLabel: 'Fixture', hasQueryEditor: !central, chart: { revision: 1, integer: [0] },
      result: { columns: ['n', 'label'], rows: [[1, 'one'], [2, 'two'], [3, 'three']], rowCount: 3, ...central && { browse: { ...query, pageable: true, hasPrevious: false, hasNext: true }, edit: { table: 't', modelId: 'm', rowIds: ['a', 'b', 'c'], columns, query, canEdit: true } } } }] };
  return { message, ...await open(t, view.webview.html, async ({ frame, tell }) => { await tell(message); await frame.locator('#grid tbody td[data-result-cell]').first().waitFor(); }) };
}
const cell = (frame, at = 1) => frame.locator('#grid tbody td[data-result-cell]').nth(at), right = { button: 'right' }, documentation = async ({ page, frame }) => { await cell(frame).click(); await page.keyboard.press('Control+q'); };
const documentationMenu = async view => { await documentation(view); await view.frame.click('.result-value-doc-more'); };

test('the menus of a result go with the focus and leave it where it went', options, async t => {
  const view = await result(t, false);
  await goes(t, view, [
    ['a right click on a value', '#result-cell-menu', ({ frame }) => cell(frame).click(right)],
    ['a right click on a column', '#result-header-menu', ({ frame }) => frame.locator('#grid th[data-result-column]').nth(1).click(right)],
    ['its second list', '#result-cell-submenu', async ({ page, frame }) => { await cell(frame).click(right); await frame.locator('#result-cell-menu [aria-haspopup=menu]:enabled').first().focus(); await page.keyboard.press('ArrowRight'); }],
    ['the second list of a column', '#result-header-submenu', async ({ page, frame }) => { await frame.locator('#grid th[data-result-column]').first().click(right); await frame.locator('#result-header-menu [aria-haspopup=menu]:enabled').first().focus(); await page.keyboard.press('ArrowRight'); }],
    ['the local filter of a column', '#result-local-filter-popup', ({ frame }) => frame.locator('.result-local-filter-icon').nth(1).click()],
    ['Data Extractors', '#result-extractor-popup', ({ frame }) => frame.click('#output-extractor')],
    ['a menu of the toolbar', '#result-toolbar-menu', ({ frame }) => frame.click('#output-view-as')],
    ['Quick Documentation of a value', '.result-value-doc', documentation],
    ['its More menu', '.result-value-doc-menu', documentationMenu], ['the statement of a result', '#result-query-sql-popup', ({ frame }) => frame.click('#show-result-sql')],
  ]);
});
test('the menus of a table go with the focus and leave it where it went', options, async t => {
  const view = await result(t, true);
  await goes(t, view, [
    ['the tools that find no room', '#table-toolbar-more', ({ frame }) => frame.click('#table-toolbar-more-toggle')],
    ['the count of rows', '#row-count-menu', ({ frame }) => frame.click('#row-count-button')],
    ['the place of the paging', '#row-count-position-menu', ({ frame }) => frame.click('#row-count-more')],
  ]);
});
test('a menu over the rows stays when they are drawn again', options, async t => {
  const view = await result(t, false), { page, frame, tell, message, settled } = view, down = async times => { for (let at = 0; at < times; at++) await page.keyboard.press('ArrowDown'); };
  // What is open, where it stands, what has the keys and what is typed in it.
  const shown = () => frame.evaluate(() => [...document.querySelectorAll('[role=menu], #result-local-filter-popup, .result-value-doc')].filter(item => item.getClientRects().length).map(item => { const { x, y } = item.getBoundingClientRect(), active = document.activeElement; return [item.id || item.className, Math.round(x), Math.round(y), item.scrollTop, item.contains(active) ? active.value + active.textContent + active.checked + active.selectionStart : '']; }));
  const again = async change => { const next = structuredClone(message); change?.(next.history[0]); await tell(next); await settled(); }, head = at => frame.locator('#grid th[data-result-column]').nth(at), into = async selector => { await frame.locator(selector + ' [aria-haspopup=menu]:enabled').first().focus(); await page.keyboard.press('ArrowRight'); };
  for (const [name, count, show, back] of [
    ['the menu of a cell', 1, async () => { await cell(frame).click(right); await down(3); }, 'one'],
    ['its second list', 2, async () => { await cell(frame).click(right); await into('#result-cell-menu'); await down(2); }, 'one'],
    ['the menu of a column', 1, async () => { await head(1).click(right); await down(4); }],
    ['its display types', 2, async () => { await head(0).click(right); await into('#result-header-menu'); await down(1); }],
    ['the local filter', 1, async () => { await frame.locator('.result-local-filter-icon').nth(1).click(); await page.keyboard.type('two'); await page.keyboard.press('ArrowLeft'); }],
    ['a value of the local filter', 1, async () => { await frame.locator('.result-local-filter-icon').nth(1).click(); await frame.locator('#result-local-filter-values input').nth(1).focus(); }],
    ['the extractors', 1, () => frame.click('#output-extractor')],
    ['Quick Documentation', 1, () => documentation(view)]
  ]) await t.test(name, async () => {
    await show(); await settled(); const before = await shown(); assert.equal(before.length, count); await again(); await again(); assert.deepEqual(await shown(), before);
    if (back) { for (let at = 0; at < count; at++) await page.keyboard.press('Escape'); assert.deepEqual([await shown(), await frame.evaluate(() => document.activeElement.textContent)], [[], back], 'Escape leads back to the cell'); }
    // Rows of another statement, or none at all, take it away.
    else for (let at = 0; at < count; at++) await page.keyboard.press('Escape');
    if (/^the (?:menu|local)/u.test(name)) { await show(); await again(record => { record.result.columns = ['other', 'names']; record.result.rows = []; }); assert.deepEqual(await shown(), []); await again(); }
  });
  // A row still does its work, on the record that has come meanwhile.
  await cell(frame).click(right); await again(record => { record.result.rows[0][1] = 'new'; }); await frame.getByRole('menuitem', { name: /^Copy Ctrl/u }).first().waitFor(); await frame.locator('#result-cell-menu button').filter({ hasText: 'Show Record View' }).click(); await settled(); assert.match(await frame.locator('#grid').textContent(), /new/u);
});
test('Quick Documentation of a value stays while the window of its font size has the focus', options, async t => {
  const view = await result(t, false), { page, frame, tell } = view, size = () => frame.evaluate(() => document.body.style.getPropertyValue('--documentation-font-size'));
  await documentationMenu(view); await frame.locator('.result-value-doc-menu button', { hasText: 'Adjust Font Size' }).click(); assert.deepEqual((await view.sent()).filter(({ type }) => type === 'documentationOption').map(({ name }) => name), ['fontSize']);
  // The window is one of the main window, and a step of its slider is told to the page.
  await page.focus('#tool'); await view.settled(); await tell({ type: 'documentationOptions', documentation: { popupFirst: true, onHover: true, fontSize: 18 } }); assert.deepEqual([await view.seen('.result-value-doc'), await view.seen('.result-value-doc-menu'), await size(), await view.focused()], [1, 0, '18px', 'tool']);
  // Its end gives the focus back, and from then on the documentation goes with it as before.
  await page.focus('iframe'); await view.settled(); assert.equal(await view.seen('.result-value-doc'), 1); await page.focus('#tool'); await view.settled(); assert.deepEqual([await view.seen('.result-value-doc'), await view.focused()], [0, 'tool']);
  // A choice of the size that never came to a window keeps nothing open later.
  await documentationMenu(view); await frame.locator('.result-value-doc-menu button', { hasText: 'Adjust Font Size' }).click(); await page.keyboard.press('Escape'); await view.settled(); assert.equal(await view.seen('.result-value-doc'), 0); await documentation(view); await page.focus('#tool'); await view.settled(); assert.equal(await view.seen('.result-value-doc'), 0);
});
test('Quick Documentation of a value goes when a key led from the window of its font size to another place', options, async t => {
  const view = await result(t, false), { page, frame, tell } = view, shown = () => view.seen('.result-value-doc'), later = () => page.waitForTimeout(400);
  const size = async () => { await documentationMenu(view); await frame.locator('.result-value-doc-menu button', { hasText: 'Adjust Font Size' }).click(); await page.focus('#tool'); await view.settled(); assert.equal(await shown(), 1); };
  // Escape: the focus is on its way back when the page hears that the window is gone.
  await size(); await tell({ type: 'documentationSized' }); await page.focus('iframe'); await later(); assert.equal(await shown(), 1); await page.keyboard.press('Escape'); await view.settled(); assert.deepEqual([await shown(), await view.focused()], [0, 'IFRAME']);
  await size(); await tell({ type: 'documentationSized' }); await later(); assert.deepEqual([await shown(), await view.focused()], [0, 'tool']);
});
test('a page hears that the window of the font size is gone, and not before', async () => {
  let receive, end; const sent = [], ran = [], none = () => ({ dispose() {} });
  const vscode = { Uri: { joinPath: (...parts) => path.posix.join(...parts) }, commands: { executeCommand: (...args) => { ran.push(args); return new Promise(done => { end = done; }); } }, workspace: { isTrusted: true, getConfiguration: () => ({ get: (_key, fallback) => fallback }), onDidChangeConfiguration: none }, window: { showErrorMessage: message => { throw Error(message); } } };
  const host = new ResultsView(vscode, { extensionUri: '/virtual', subscriptions: [] }, {});
  host.resolveWebviewView({ visible: true, show() {}, onDidDispose() {}, onDidChangeVisibility: none, webview: { cspSource: 'x', asWebviewUri: String, onDidReceiveMessage: listener => { receive = listener; return none(); }, postMessage: async message => { sent.push(message.type); } } });
  const id = host.begin('select 1', 'fixture', {}); host.finish(id, { columns: ['a'], rows: [[1]], rowCount: 1, durationMs: 1 }); const gone = () => sent.filter(type => type === 'documentationSized').length;
  const answered = receive({ type: 'documentationOption', id, name: 'fontSize', x: 1, y: 2 }); await new Promise(setImmediate); assert.deepEqual([ran.at(-1), gone()], [['rocketbrain.sql.documentationFontSize', { x: 1, y: 2 }], 0]);
  end(); await answered; assert.equal(gone(), 1); const mark = receive({ type: 'documentationOption', id, name: 'onHover' }); await new Promise(setImmediate); end(); await mark; assert.equal(gone(), 1);
});

test('the menus of TODO go with the focus and leave it where it went', options, async t => {
  const files = [{ id: 'a', name: 'Steps.java', root: { id: 'r', label: 'work' }, folders: [], items: [{ index: 'a0', line: 3, source: 'TODO count again', column: 0, length: 16 }] }], rows = todoTreeRows(files, { tab: 'project' }).map(({ shown, ...row }) => row);
  const view = await open(t, webviewHtml({ cspSource: "'self'" }), async ({ frame, tell }) => { await tell({ type: 'results', tab: 'project', selected: 'summary', rows, canPrevious: false, canNext: false, scopes: [], scopeId: 'all', filters: ['Todo'], filter: '', singleClick: false, preview: false, modules: false, packages: true, flatten: false }); await frame.waitForSelector('.row'); });
  await goes(t, view, [['Filter TODO Items', '#menu', ({ frame }) => frame.click('#filter')], ['View Options', '#menu', ({ frame }) => frame.click('#options')], ['a right click on a row', '#menu', ({ frame }) => frame.locator('.row').last().click(right)]]);
});

test('the menu of Compare Data goes with the focus and leaves it where it went', options, async t => {
  const panels = [], one = { columns: ['a'], numeric: [0], rows: [[1], [2]] };
  const vscode = { Uri: { joinPath: (...parts) => parts.join('/') }, ViewColumn: { Active: -1 }, ThemeIcon: class {}, commands: { async executeCommand() {} }, window: { createWebviewPanel: () => { const panel = { reveal() {}, onDidDispose() {}, webview: { cspSource: 'https://rocketbrain.test', asWebviewUri: uri => `https://rocketbrain.test/${path.posix.basename(uri)}`, onDidReceiveMessage: hear => { panel.hear = hear; }, async postMessage(message) { panel.sent = message; } } }; panels.push(panel); return panel; } } };
  createDataCompare(vscode, { extensionUri: 'ext', grids: () => [] }).show({ name: 'one', read: () => one }, { name: 'two', read: () => one });
  const view = await open(t, panels[0].webview.html, async ({ frame, tell }) => { await panels[0].hear({ type: 'ready' }); await tell(panels[0].sent); await frame.locator('#left .row:not(.head)').first().waitFor(); });
  await goes(t, view, [['Settings', '#menu', ({ frame }) => frame.click('#settings')]]);
});

test('the menus of a diagram go with the focus and leave it where it went', options, async t => {
  const diagram = buildDiagram({ database: 'fixture', tables: [{ name: 'parent', kind: 'table', columns: [{ name: 'id', type: 'int', primaryKey: true, nullable: false }] }], views: [], coverage: { foreignKeys: 'loaded' } }, {}), layout = defaultLayout(diagram);
  const view = await open(t, diagramHtml('testlocaldiagram'), async ({ frame, tell }) => { await tell({ type: 'diagram', token: 'test', diagram, layout, defaultLayout: layout, logicalAvailable: false }); await frame.locator('#export').waitFor(); });
  await goes(t, view, [['Export Diagram', '#export-menu', ({ frame }) => frame.click('#export')], ['the menu of the canvas', '.rows', ({ frame }) => frame.locator('#diagram').click({ button: 'right', position: { x: 6, y: 6 } })]]);
});
