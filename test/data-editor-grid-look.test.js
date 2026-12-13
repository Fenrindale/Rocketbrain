'use strict';

// Appearance & Behavior > Data Editor and Viewer in the result grid: the grid's own font while Use custom font is on, every second shown
// row shaded, and true and false drawn as boxes in a column typed as a boolean.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ResultsView } = require('../src/results');
const { browserRuntime } = require('./helpers/browser-runtime');

const runtime = browserRuntime();
test('the result grid takes the Data Editor and Viewer font, shaded rows and boolean boxes when they are applied',
  { skip: runtime.skip, timeout: 30000 }, async t => {
    const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
    t.after(() => browser.close());
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => {
      const asset = route.request().url().split('/').at(-1);
      if (asset === 'results.js' || asset === 'results.css') {
        return route.fulfill({ contentType: asset.endsWith('.js') ? 'application/javascript' : 'text/css',
          body: fs.readFileSync(path.join(__dirname, '../src/ui', asset), 'utf8') });
      }
      return route.abort();
    });
    const values = new Map();
    let configurationChanged;
    let receive;
    let posted = Promise.resolve();
    const vscode = {
      Uri: { joinPath: (root, ...parts) => path.posix.join(root, ...parts) },
      workspace: {
        isTrusted: true,
        getConfiguration: () => ({ get: (key, fallback) => values.has(key) ? values.get(key) : fallback }),
        onDidChangeConfiguration: listener => { configurationChanged = listener; return { dispose() {} }; }
      },
      window: { showErrorMessage: message => { throw Error(message); } }
    };
    const panel = { visible: true, onDidDispose() {}, webview: {
      cspSource: 'https://rocketbrain.test', html: '',
      asWebviewUri: uri => `https://rocketbrain.test/${path.posix.basename(uri)}`,
      onDidReceiveMessage: callback => { receive = callback; return { dispose() {} }; },
      postMessage(message) {
        posted = posted.then(() => page.evaluate(payload =>
          window.dispatchEvent(new MessageEvent('message', { data: payload })), message));
        return posted;
      }
    } };
    const host = new ResultsView(vscode, { extensionUri: '/virtual/rocketbrain', subscriptions: [],
      workspaceState: { get() {} } });
    host.resolveWebviewView(panel);
    await page.exposeFunction('__postToHost', message => receive(message));
    await page.evaluate(() => {
      window.__savedState = {};
      window.acquireVsCodeApi = () => ({
        postMessage: message => window.__postToHost(message),
        getState: () => window.__savedState,
        setState: state => { window.__savedState = structuredClone(state); }
      });
    });
    await page.setContent(panel.webview.html, { waitUntil: 'networkidle' });
    const table = name => {
      const id = host.begin(`SELECT * FROM ${name}`, 'DB', { readOnly: false });
      const query = { page: 0, pageSize: 25, sort: [], filters: [] };
      host.finish(id, { columns: ['id', 'label', 'active'], rows: [[1, 'One', 1], [2, 'Two', 0], [3, 'Three', 1], [4, 'Four', 0]], rowCount: 4,
        browse: { ...query, pageable: true, hasPrevious: false, hasNext: false },
        edit: { table: name, modelId: `model-${id}`, rowIds: ['one', 'two', 'three', 'four'], canEdit: true,
          columns: [{ name: 'id', kind: 'integer', type: 'int', primaryKey: true },
            { name: 'label', kind: 'text', type: 'varchar(40)', editable: true, nullable: true },
            { name: 'active', kind: 'integer', type: 'tinyint(1)', editable: true }], query } });
      return id;
    };
    const id = table('look_table');
    await posted;
    await page.getByRole('tab', { name: `Result ${id}`, exact: true }).click();
    const look = () => page.evaluate(() => {
      const cell = document.querySelector('#grid td[data-result-cell]');
      return { font: document.body.dataset.gridFont, alternate: document.body.dataset.gridAlternateRows,
        shaded: [...document.querySelectorAll('#grid tbody tr')].map(row => row.classList.contains('result-row-alternate')),
        family: getComputedStyle(cell).fontFamily, size: getComputedStyle(cell).fontSize,
        boxes: [...document.querySelectorAll('#grid td.result-boolean')].map(cell =>
          [cell.querySelector('.result-boolean-box').dataset.checked, cell.textContent]) };
    });
    const before = await look();
    assert.deepEqual([before.font, before.alternate, before.boxes], ['editor', 'false', []]);
    assert.doesNotMatch(before.family, /Courier New/);
    assert.deepEqual(before.shaded, [false, true, false, true], 'every second shown row is marked; the shade waits for the setting');

    values.set('dataEditor.customFont', true);
    values.set('dataEditor.fontFamily', 'Courier New');
    values.set('dataEditor.fontSize', 19);
    values.set('dataEditor.lineHeight', 1.5);
    values.set('dataEditor.alternateRowColors', true);
    values.set('dataEditor.booleanDisplay', 'checkboxes');
    configurationChanged({ affectsConfiguration: key => key === 'rocketbrain.database.dataEditor' });
    await posted;
    const after = await look();
    assert.deepEqual([after.font, after.alternate, after.size], ['custom', 'true', '19px']);
    assert.match(after.family, /^"Courier New"/);
    assert.deepEqual(after.boxes, [['true', '1'], ['false', '0'], ['true', '1'], ['false', '0']]);
    const shade = await page.evaluate(() => getComputedStyle(document.querySelector('#grid tbody tr.result-row-alternate > td')).backgroundImage);
    assert.match(shade, /linear-gradient/);

    // A console query has no table columns, only the MySQL field metadata: TINYINT(1) arrives as type 1 with length 1 (installed 0.277.0
    // showed 1 and 0 here). A comparison such as id > 2 arrives as type 8 and stays a number.
    const query = host.begin('SELECT id, active, id > 2 AS later FROM look_table', 'DB', { readOnly: true });
    host.finish(query, { columns: ['id', 'active', 'later'], rows: [[1, 1, 0], [2, 0, 0], [3, 1, 1]], rowCount: 3,
      fields: [{ name: 'id', type: 3, length: 11 }, { name: 'active', type: 1, length: 1 }, { name: 'later', type: 8, length: 1 }] });
    await posted;
    await page.getByRole('tab', { name: `Result ${query}`, exact: true }).click();
    const queried = await look();
    assert.deepEqual(queried.boxes, [['true', '1'], ['false', '0'], ['true', '1']]);
    assert.deepEqual(errors, []);
  });
