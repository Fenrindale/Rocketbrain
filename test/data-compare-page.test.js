'use strict';

// The tab of Compare Data in a real browser, with its extension side behind it.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { createDataCompare } = require('../src/data-compare-vscode');
const { browserRuntime } = require('./helpers/browser-runtime');

const runtime = browserRuntime(), one = { columns: ['a', 'b', 'c'], numeric: [0, 2], rows: [[1, 'x', 10], [2, 'y', 20], [3, 'z', 30], [4, 'w', 40], [6, null, 60]] };
const ui = name => fs.readFileSync(path.join(__dirname, '../src/ui', name), 'utf8');

/** The panel of the extension, and the page that stands in it. */
function host(grids) {
  const ran = [], panels = [], lists = []; let pick = () => undefined;
  const vscode = { Uri: { joinPath: (...parts) => parts.join('/') }, ViewColumn: { Active: -1 }, ThemeIcon: class { constructor(id) { this.id = id; } }, commands: { executeCommand: async command => { ran.push(command); } },
    window: { showQuickPick: async (items, options) => { lists.push([items.map(({ label }) => label), options]); return pick(items); },
      createWebviewPanel: (_type, title) => { const panel = { title, revealed: 0, reveal() { panel.revealed++; }, onDidDispose: gone => { panel.gone = gone; }, dispose: () => panel.gone(), webview: { cspSource: 'x', asWebviewUri: uri => uri, onDidReceiveMessage: hear => { panel.hear = hear; }, postMessage: async message => { panel.sent?.(message); } } }; panels.push(panel); return panel; } } };
  return { ran, panels, lists, compare: createDataCompare(vscode, { extensionUri: 'ext', grids: () => grids }), choose: action => { pick = action; } };
}
const grid = (id, name, more = {}) => ({ id, name, read: () => ({ ...one, ...more }) });

test('the list names the grid itself first, and one tab serves every comparison', async () => {
  const h = host([grid(1, 'Result 1'), grid(2, 'Result 2'), grid(3, 'box [shop.sqlite]')]);
  h.choose(items => items[2]); await h.compare.compare(2);
  assert.deepEqual(h.lists[0], [['*Result 2', 'Result 1', 'box [shop.sqlite]'], { title: 'Data Grids', placeHolder: undefined }]); assert.equal(h.panels[0].title, 'Result 2 vs box [shop.sqlite]');
  const sent = []; h.panels[0].sent = message => sent.push(message); await h.panels[0].hear({ type: 'ready' });
  h.choose(items => items[1]); await h.compare.compare(2); assert.equal(h.panels.length, 1); assert.equal(h.panels[0].title, 'Result 2 vs Result 1'); assert.equal(h.panels[0].revealed, 1); assert.equal(sent.length, 2);
  h.choose(() => undefined); await h.compare.compare(2); assert.equal(sent.length, 2);
  const alone = host([grid(1, 'Result 1')]); await alone.compare.compare(1); assert.deepEqual(alone.lists[0], [[], { title: 'Data Grids', placeHolder: 'Nothing here' }]); assert.equal(alone.panels.length, 0);
  h.panels[0].dispose(); h.choose(items => items[1]); await h.compare.compare(2); assert.equal(h.panels.length, 2);
});

test('differences are drawn on both sides, and the arrows, the tick and Tolerance work', { skip: runtime.skip }, async t => {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const tab = await browser.newPage({ viewport: { width: 920, height: 420 } }), problems = []; tab.on('pageerror', error => problems.push(error.message));
  const wide = { columns: ['a', 'm', 'b', 'c'], numeric: [0, 3], rows: [[1, 'n', 'x', 10], [3, 'n', 'z', 30.4], [4, 'n', 'w', 40], [6, 'n', null, 60], [7, 'n', 'q', 70]] };
  const h = host([{ id: 1, name: 'Result 1', read: () => one }, { id: 2, name: 'Result 2', read: () => wide }]); h.choose(items => items[1]);
  await tab.exposeFunction('toHost', message => h.panels[0].hear(message));
  await h.compare.compare(2); h.panels[0].sent = message => tab.evaluate(value => window.postMessage(value, '*'), message);
  const html = h.panels[0].webview.html.replace(/<meta http-equiv[^>]*>/u, '').replace(/<link[^>]*>/u, () => `<style>:root{--vscode-foreground:#ddd;--vscode-editor-background:#1a1b1d;--vscode-sideBar-background:#2b2d30;--vscode-font-size:13px;--vscode-font-family:sans-serif;--vscode-editor-font-family:monospace;--vscode-editor-font-size:13px;--vscode-focusBorder:#3574f0;--vscode-menu-background:#2b2d30}${ui('data-compare.css')}</style>`)
    .replace(/<script[^>]*><\/script>/u, () => `<script>window.acquireVsCodeApi = () => ({ postMessage: message => window.toHost(message) });${ui('data-compare.js')}</script>`);
  await tab.setContent(html); await tab.locator('#left .row:not(.head)').first().waitFor();
  const look = () => tab.evaluate(() => ['left', 'right'].map(id => [...document.querySelectorAll(`#${id} .row:not(.head)`)].map(row => [row.className.replace('row', '').trim(), [...row.querySelectorAll('.cell')].map(cell => cell.textContent).join(' '), [...row.querySelectorAll('.changed')].map(cell => cell.textContent).join()])));
  assert.deepEqual(await look(), [[['', '1 n x 10', ''], ['modified', '3 n z 30.4', ''], ['', '4 n w 40', ''], ['', '6 n <null> 60', ''], ['deleted', '7 n q 70', '']], [['', '1 x 10', ''], ['modified', '2 y 20', ''], ['modified', '3 z 30', ''], ['', '4 w 40', ''], ['', '6 <null> 60', '']]]);
  assert.deepEqual(await tab.locator('.head .extra').allTextContents(), ['m']); assert.deepEqual(await tab.locator('#band path').evaluateAll(paths => paths.map(path => path.getAttribute('class'))), ['modified', 'deleted']); assert.equal(await tab.locator('#right .rule.deleted').count(), 1);
  if (process.env.RB_PD_SHOTS) await tab.screenshot({ path: path.join(process.env.RB_PD_SHOTS, 'compare-1.png') });
  const chosen = () => tab.locator('.chosen').evaluateAll(cells => cells.map(cell => `${cell.closest('.side').id} ${cell.textContent}`)), off = () => tab.locator('#toolbar button:disabled').evaluateAll(buttons => buttons.map(button => button.id));
  assert.deepEqual(await off(), ['previous', 'source']);
  await tab.locator('#next').click(); assert.deepEqual(await chosen(), ['left 3']); await tab.keyboard.press('F7'); assert.deepEqual(await chosen(), ['left 7']); assert.deepEqual(await off(), ['next', 'source']);
  await tab.keyboard.press('Shift+F7'); assert.deepEqual(await chosen(), ['left 3']); await tab.keyboard.press('ArrowRight'); await tab.keyboard.press('End'); assert.deepEqual(await chosen(), ['left 30.4']);
  await tab.locator('#tolerance').fill('1'); await tab.locator('#left .same').waitFor(); const now = await look(); assert.deepEqual([now[0][1], now[1][1], now[1][2]], [['same', '3 n z 30.4', '30.4'], ['inserted', '2 y 20', ''], ['same', '3 z 30', '30']]);
  if (process.env.RB_PD_SHOTS) await tab.screenshot({ path: path.join(process.env.RB_PD_SHOTS, 'compare-2.png') });
  await tab.locator('#tolerance').fill('0'); await tab.locator('#detect').click(); await tab.locator('#settings').click(); assert.ok(await tab.locator('#menu').isVisible()); await tab.keyboard.press('Escape'); assert.ok(!await tab.locator('#menu').isVisible());
  await tab.locator('#settings').click(); await tab.locator('#separate').click(); await tab.waitForTimeout(50); assert.deepEqual(h.ran, ['workbench.action.moveEditorToNewWindow']);
  // A long grid draws only what is in view, and both sides move together.
  const many = { columns: ['n', 'v'], numeric: [0], rows: Array.from({ length: 5000 }, (_none, at) => [at, `row ${at}`]) }, fewer = { ...many, rows: many.rows.filter(([n]) => n < 100 || n >= 140) };
  h.compare.show({ name: 'many', read: () => many }, { name: 'fewer', read: () => fewer }); await tab.waitForFunction(() => document.getElementById('name-left').textContent === 'many');
  await tab.locator('#detect').click(); await tab.evaluate(() => { document.getElementById('left').scrollTop = 2000 * 27; }); await tab.waitForFunction(() => document.getElementById('right').scrollTop > 0); await tab.waitForTimeout(50);
  assert.ok(await tab.locator('.row').count() < 90); assert.equal(await tab.evaluate(() => Math.round((document.getElementById('left').scrollTop - document.getElementById('right').scrollTop) / 27)), 40);
  assert.deepEqual(problems, []);
});
