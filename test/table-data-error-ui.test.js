'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ResultsView } = require('../src/results');
const { browserRuntime } = require('./helpers/browser-runtime');

const runtime = browserRuntime();

test('a failed central table preview renders its error and Retry action',
  { skip: runtime.skip }, async t => {
    const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1100, height: 750 } });
    const errors = [], actions = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => {
      const name = route.request().url().split('/').at(-1);
      if (name === 'results.js' || name === 'results.css') {
        return route.fulfill({ contentType: name.endsWith('.js') ? 'application/javascript' : 'text/css',
          body: fs.readFileSync(path.join(__dirname, '../src/ui', name), 'utf8') });
      }
      return route.abort();
    });
    let receive, lastPost = Promise.resolve();
    const panel = {
      visible: true,
      webview: {
        cspSource: 'https://rocketbrain.test', html: '',
        asWebviewUri: uri => `https://rocketbrain.test/${path.posix.basename(uri)}`,
        onDidReceiveMessage(callback) { receive = callback; return { dispose() {} }; },
        postMessage(data) {
          lastPost = lastPost.then(() => page.evaluate(message =>
            window.dispatchEvent(new MessageEvent('message', { data: message })), data));
          return lastPost;
        }
      },
      onDidDispose() {}
    };
    const vscode = {
      Uri: { joinPath: (root, ...parts) => path.posix.join(root, ...parts) },
      ViewColumn: { Active: 1 }, workspace: { isTrusted: true },
      window: { createWebviewPanel: () => panel, showErrorMessage: message => { throw Error(message); } }
    };
    const host = new ResultsView(vscode, { extensionUri: '/virtual/rocketbrain', subscriptions: [] }, {
      editAction(id, message) { actions.push({ id, type: message.type }); host.editState(id, { editResponseId: message.requestId }); }
    });
    const id = host.begin('SELECT * FROM `people`', 'Owned DB · people',
      { surface: 'table', tableKey: 'people', table: 'people', sessionId: 'table-1' });
    host.finish(id, undefined, 'Table is unavailable');
    host.openTablePanel(id);
    await page.exposeFunction('__postToHost', message => receive(message));
    await page.evaluate(() => { window.acquireVsCodeApi = () => ({
      postMessage: message => window.__postToHost(message), getState: () => undefined, setState() {}
    }); });
    await page.setContent(panel.webview.html, { waitUntil: 'networkidle' });
    await lastPost;
    const retry = page.getByRole('button', { name: 'Retry Table Load' });
    await retry.waitFor({ state: 'visible', timeout: 10000 });
    assert.equal(await page.locator('#message').textContent(), 'Table is unavailable');
    await retry.click();
    assert.deepEqual(actions, [{ id, type: 'reloadTable' }]);
    assert.deepEqual(errors, []);
  });
