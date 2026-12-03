'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ResultsView } = require('../src/results');
const { browserRuntime } = require('./helpers/browser-runtime');

const runtime = browserRuntime();

test('SQLite central table cell opens a reviewed edit and reloads only after confirmed commit',
  { skip: runtime.skip }, async t => {
    const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 900, height: 700 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => {
      const name = route.request().url().split('/').at(-1);
      if (name === 'results.js' || name === 'results.css') return route.fulfill({
        contentType: name.endsWith('.js') ? 'application/javascript' : 'text/css',
        body: fs.readFileSync(path.join(__dirname, '../src/ui', name), 'utf8')
      });
      return route.abort();
    });
    let panel;
    const vscode = {
      Uri: { joinPath: (root, ...parts) => path.posix.join(root, ...parts) },
      ViewColumn: { Active: 1 }, workspace: { isTrusted: true },
      window: {
        showInformationMessage: async () => undefined,
        showErrorMessage: message => { throw Error(message); },
        createWebviewPanel(kind, title, column) {
          let receive;
          panel = { kind, title, column, visible: true, webview: {
            cspSource: 'https://rocketbrain.test', html: '',
            asWebviewUri: uri => `https://rocketbrain.test/${path.posix.basename(uri)}`,
            onDidReceiveMessage: handler => { receive = handler; return { dispose() {} }; },
            postMessage: data => page.evaluate(value =>
              window.dispatchEvent(new MessageEvent('message', { data: value })), data)
          }, onDidDispose() {}, reveal() {}, receive: message => receive(message) };
          return panel;
        }
      }
    };
    const host = new ResultsView(vscode, { extensionUri: '/virtual/rocketbrain', subscriptions: [] }, {});
    let committed = false, reads = 0;
    const edits = [];
    await host.openReadOnlyTable({ key: 'sqlite:owned:sample', table: 'sample',
      sql: 'SELECT * FROM main."sample" LIMIT 501', source: 'Owned SQLite',
      load: async () => { reads++; return { columns: ['id', 'label'],
        rows: [['1', committed ? 'after' : 'before']], rowCount: 1, truncated: false,
        affectedRows: 0, externalEditableColumns: [1] }; },
      editCell: async value => { edits.push(value); committed = true; return { state: 'applied' }; } });
    await page.exposeFunction('__postToHost', message => panel.receive(message));
    await page.evaluate(() => { window.acquireVsCodeApi = () => ({
      postMessage: message => window.__postToHost(message), getState: () => undefined, setState() {}
    }); });
    await page.setContent(panel.webview.html, { waitUntil: 'networkidle' });
    await page.getByText('before', { exact: true }).waitFor();
    assert.equal(await page.locator('#edit-tools').isVisible(), false);
    await page.locator('#grid tbody tr td').nth(2).dblclick();
    await page.getByText('after', { exact: true }).waitFor();
    assert.equal(reads, 2);
    assert.equal(edits.length, 1);
    assert.deepEqual({ rowNumber: edits[0].rowNumber, column: edits[0].column,
      expectedValue: edits[0].expectedValue }, { rowNumber: 1, column: 1, expectedValue: 'before' });
    assert.equal(edits[0].isActive(), false, 'the prior captured result is stale after reload');
    assert.deepEqual(errors, []);
  });
