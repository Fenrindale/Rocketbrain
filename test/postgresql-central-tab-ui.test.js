'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ResultsView } = require('../src/results');
const { browserRuntime } = require('./helpers/browser-runtime');

const runtime = browserRuntime();

test('PostgreSQL object data stays in a read-only central tab and Refresh reloads its rows',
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
    let reads = 0;
    const id = await host.openReadOnlyTable({ key: 'pg-connection-1:pilot.events', table: 'events',
      sql: 'SELECT * FROM "pilot"."events" LIMIT 500', source: 'PostgreSQL fixture',
      load: async () => ({ columns: ['id', 'label'], rows: [[reads + 1, `row-${++reads}`]],
        rowCount: 1, truncated: false, affectedRows: 0, durationMs: 1 }) });
    assert.equal(panel.title, 'events');
    await page.exposeFunction('__postToHost', message => panel.receive(message));
    await page.evaluate(() => { window.acquireVsCodeApi = () => ({
      postMessage: message => window.__postToHost(message), getState: () => undefined, setState() {}
    }); });
    await page.setContent(panel.webview.html, { waitUntil: 'networkidle' });
    await page.getByText('row-1', { exact: true }).waitFor();
    assert.equal(await page.locator('#edit-tools').isVisible(), false);
    assert.equal(await page.getByRole('button', { name: 'Refresh table' }).isEnabled(), true);
    await page.getByRole('button', { name: 'Refresh table' }).click();
    await page.getByText('row-2', { exact: true }).waitFor();
    await page.locator('#grid').evaluate(element => element.dispatchEvent(new KeyboardEvent('keydown',
      { key: 'F5', ctrlKey: true, bubbles: true, cancelable: true })));
    await page.getByText('row-3', { exact: true }).waitFor();
    assert.equal(reads, 3);
    assert.equal(host.tableRecord('pg-connection-1:pilot.events').id, id);
    await page.getByRole('button', { name: 'More table actions' }).click();
    assert.equal(await page.getByRole('button', { name: 'Enable Editing' }).isVisible(), false);
    assert.equal(await page.getByRole('button', { name: 'Submit changes' }).isVisible(), false);
    assert.deepEqual(errors, []);
  });
