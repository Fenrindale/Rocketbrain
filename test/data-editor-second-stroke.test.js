'use strict';

// A letter on a cell of a grid that DataGrip's way writes into: it opens the cell with itself, unless it ends a shortcut of two strokes
// such as Ctrl+Alt+X, F, whose first stroke went on to the main window.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { ResultsView } = require('../src/results');
const { browserRuntime } = require('./helpers/browser-runtime');

const runtime = browserRuntime();

test('the letter that ends a shortcut of two strokes is not written into the cell', { skip: runtime.skip, timeout: 60000 }, async t => {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true }); t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1000, height: 700 } }), errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => {
    const asset = route.request().url().split('/').at(-1); if (!['results.js', 'results.css'].includes(asset)) return route.abort();
    return route.fulfill({ contentType: asset.endsWith('.js') ? 'application/javascript' : 'text/css', body: fs.readFileSync(path.join(__dirname, '../src/ui', asset), 'utf8') });
  });
  let panel, frame; const none = () => ({ dispose() {} });
  const vscode = { Uri: { joinPath: (root, ...parts) => path.posix.join(root, ...parts) }, ViewColumn: { Active: 1 }, workspace: { isTrusted: true, getConfiguration: () => ({ get: (_key, fallback) => fallback }), onDidChangeConfiguration: none },
    window: { showErrorMessage: message => errors.push(message), createWebviewPanel() {
      let receive; panel = { visible: true, onDidDispose() {}, receive: message => receive?.(message), webview: { cspSource: 'https://rocketbrain.test', html: '', asWebviewUri: uri => `https://rocketbrain.test/${path.posix.basename(uri)}`, onDidReceiveMessage: listener => { receive = listener; return none(); },
        postMessage: async message => frame?.evaluate(data => { window.dispatchEvent(new MessageEvent('message', { data })); }, message) } }; return panel;
    } } };
  const host = new ResultsView(vscode, { extensionUri: '/virtual/rocketbrain', subscriptions: [] }, { editAction: async () => {} });
  const id = host.begin('SELECT * FROM items', 'fixture', { surface: 'table', table: 'items', tableKey: 'items', sessionId: 'fixture', readOnly: false }), query = { page: 0, pageSize: 25, sort: [], filters: [] };
  host.finish(id, { columns: ['id', 'label'], rows: [[1, 'one']], rowCount: 1, durationMs: 1, browse: { ...query, pageable: true, hasPrevious: false, hasNext: false },
    edit: { direct: true, table: 'items', modelId: 'm', rowIds: ['one'], canEdit: true, columns: [{ name: 'id', kind: 'integer', type: 'int', primaryKey: true }, { name: 'label', kind: 'text', type: 'varchar(40)', editable: true, nullable: true }], query } }, undefined, { connected: true, autocommit: false, readOnly: false });
  host.openTablePanel(id);
  // The page stands in a frame, which hands every key that reaches its window on to the main window, as that of Code OSS does. The main
  // window waits for the second stroke of a shortcut, and the command of this one puts the focus into a dialog. The listener of the frame is
  // the first one: with Ctrl it prevents C, V, X, Z, Y, P, F and S, so that the browser does nothing with them, and hands them on all the same.
  await page.exposeFunction('toHost', message => panel.receive(message));
  await page.addInitScript(() => {
    if (window === parent) return; window.acquireVsCodeApi = () => ({ postMessage: message => window.toHost(message), getState: () => undefined, setState() {} });
    window.addEventListener('keydown', event => {
      if ((event.ctrlKey || event.metaKey) && [67, 86, 88, 90, 89, 80, 70, 83].includes(event.keyCode)) event.preventDefault();
      parent.postMessage({ code: event.code, both: event.ctrlKey && event.altKey }, '*');
    });
  });
  await page.setContent('<input id="dialog"><iframe style="border:0;width:980px;height:640px"></iframe>');
  await page.evaluate(html => {
    Object.assign(window, { heard: [], ran: 0, shortcut: true, first: false });
    addEventListener('message', ({ data }) => { heard.push(data.code); if (/^(?:Control|Alt)/u.test(data.code)) return; if (window.first && data.code === 'KeyF') { ran++; document.getElementById('dialog').focus(); } window.first = window.shortcut && data.both && ['KeyX', 'KeyG'].includes(data.code); });
    document.querySelector('iframe').srcdoc = html;
  }, panel.webview.html);
  await page.waitForFunction(() => document.querySelector('iframe').contentDocument?.getElementById('grid')); frame = page.frames()[1]; await frame.waitForLoadState('load'); host.send();
  const cell = frame.locator('td[role="button"][aria-label$="column label"]').first(), open = () => frame.evaluate(() => document.querySelector('.inline-cell-input')?.value), text = () => cell.evaluate(item => item.textContent); await cell.waitFor({ state: 'visible', timeout: 10000 });
  const start = async shortcut => { if (await open() !== undefined) await page.keyboard.press('Escape'); await page.evaluate(shortcut => { Object.assign(window, { shortcut, first: false, ran: 0 }); heard.length = 0; document.activeElement.blur(); }, shortcut); await cell.click(); assert.equal(await open(), undefined); };

  await start(true); await page.keyboard.press('Control+Alt+x'); await page.keyboard.press('f'); await page.waitForFunction(() => window.ran === 1);
  await page.waitForTimeout(400); assert.equal(await open(), undefined, 'the shortcut runs, and the cell stays closed'); assert.equal(await text(), 'one'); assert.equal(await page.evaluate(() => document.activeElement.id), 'dialog');
  // The same with a first stroke that the frame leaves alone.
  await start(true); await page.keyboard.press('Control+Alt+g'); await page.keyboard.press('f'); await page.waitForFunction(() => window.ran === 1);
  await page.waitForTimeout(400); assert.equal(await open(), undefined); assert.equal(await text(), 'one');
  // Where the first stroke begins no shortcut the letter opens the cell a moment later, or with the next key, which goes to its editor.
  await start(false); await page.keyboard.press('Control+Alt+x'); await page.keyboard.press('f'); await frame.waitForSelector('.inline-cell-input'); assert.deepEqual([await open(), await page.evaluate(() => ran)], ['f', 0]);
  await start(false); await page.keyboard.press('Control+Alt+x'); await page.keyboard.type('fig'); assert.equal(await open(), 'fig');
  await start(false); await page.keyboard.press('Control+Alt+x'); await page.keyboard.press('f'); await page.keyboard.press('Escape'); assert.equal(await open(), undefined); assert.equal(await text(), 'one');
  // Any other letter opens it at once and stays in the page. What the frame told of the one before may come late.
  await page.waitForFunction(() => heard.includes('KeyF')); await start(true); await page.keyboard.press('f'); assert.deepEqual([await open(), await page.evaluate(() => heard)], ['f', []]);
  await start(false); await page.keyboard.press('Control+Alt+x'); await page.keyboard.press('f'); await page.keyboard.press('Enter'); assert.equal(await open(), undefined); assert.equal(await text(), 'f');
  assert.deepEqual(errors, []);
});
