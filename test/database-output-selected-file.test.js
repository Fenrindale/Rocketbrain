'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { ResultsView } = require('../src/results');
const { browserRuntime } = require('./helpers/browser-runtime');

const runtime = browserRuntime();
const editor = uri => ({ document: { uri: { toString: () => uri } } });
const result = value => ({ columns: ['value'], rows: [[value]], rowCount: 1 });

test('a background completion keeps the selected file when enabled and selects the finisher when disabled', async () => {
  const messages = [];
  let onEditorChange, selectedOnly = true, selectedEditor = editor('file:/a.sql');
  const vscode = {
    Uri: { joinPath: (root, ...parts) => path.posix.join(root, ...parts) },
    workspace: { getConfiguration: () => ({ get: (key, fallback) =>
      key === 'activateOutputOnlyForSelectedFile' ? selectedOnly : fallback }) },
    commands: { executeCommand: async () => undefined },
    window: { get activeTextEditor() { return selectedEditor; },
      onDidChangeActiveTextEditor(handler) { onEditorChange = handler; return { dispose() {} }; },
      showErrorMessage(message) { assert.fail(message); } }
  };
  const host = new ResultsView(vscode, { extensionUri: '/extension', subscriptions: [] },
    { querySessionForEditor: current => current.document.uri.toString() === 'file:/a.sql' ? 'a' : 'b' });
  let receive;
  host.resolveWebviewView({ visible: true, show() {}, onDidDispose() {}, webview: {
    cspSource: 'https://rocketbrain.test', asWebviewUri: uri => uri,
    postMessage(message) { messages.push(structuredClone(message)); },
    onDidReceiveMessage(handler) { receive = handler; return { dispose() {} }; }
  } });
  await receive({ type: 'ready' });

  const a = host.begin('SELECT A', 'Source A', { sessionId: 'a', queryEditor: { uri: 'file:/a.sql' } });
  selectedEditor = editor('file:/b.sql'); onEditorChange(selectedEditor);
  const b = host.begin('SELECT B', 'Source B', { sessionId: 'b', queryEditor: { uri: 'file:/b.sql' } });
  host.finish(b, result('B'));
  const aClient = host.history.find(item => item.id === a).clientId;
  const bClient = host.history.find(item => item.id === b).clientId;
  assert.equal(host.activeClientId, bClient);
  host.finish(a, result('A'));
  assert.equal(host.activeClientId, bClient, 'enabled keeps the editor selected while A completes');
  assert.equal(messages.findLast(item => item.type === 'databaseOutput').selectCompletedClient, undefined);

  const background = host.begin('SELECT A2', 'Source A', { sessionId: 'a', queryEditor: { uri: 'file:/a.sql' } });
  assert.equal(host.activeClientId, bClient, 'starting a background query does not take the selected client');
  assert.equal(host.activeResult().id, b, 'the selected result tab also stays on B');
  assert.equal(messages.findLast(item => item.type === 'results').showResults, undefined);
  selectedOnly = false;
  host.finish(background, result('A2'));
  assert.equal(host.activeClientId, aClient);
  const switched = messages.findLast(item => item.type === 'databaseOutput');
  assert.equal(switched.activeClientId, aClient);
  assert.equal(switched.selectCompletedClient, true);

  await host.focusDatabaseOutput({ kind: 'client', sessionId: 'b', uri: 'file:/b.sql',
    label: 'b.sql', sourceLabel: 'Source B' });
  assert.equal(host.outputClient.id, bClient);
  const again = host.begin('UPDATE A', 'Source A', { sessionId: 'a', queryEditor: { uri: 'file:/a.sql' } });
  host.finish(again, { columns: [], rows: [], affectedRows: 1 });
  assert.equal(host.activeClientId, aClient);
  assert.equal(host.outputClient, undefined, 'completion replaces a manually selected client when disabled');
  assert.equal(messages.findLast(item => item.type === 'databaseOutput').selectCompletedClient, true);
});

test('Database Output client dropdown follows completion policy after a manual selection',
  { skip: runtime.skip, timeout: 45000 }, async t => {
    const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1100, height: 700 } });
    const errors = [], unexpected = [];
    page.on('pageerror', error => errors.push(error.stack || error.message));
    await page.route('**/*', async route => {
      const name = route.request().url().split('/').at(-1);
      if (name === 'results.js' || name === 'results.css') {
        await route.fulfill({ contentType: name.endsWith('.js') ? 'application/javascript' : 'text/css',
          body: fs.readFileSync(path.join(__dirname, '../src/ui', name), 'utf8') });
      } else { unexpected.push(route.request().url()); await route.abort(); }
    });
    let receive, editorChange, selectedOnly = true, selectedEditor = editor('file:/a.sql');
    let delivery = Promise.resolve();
    const vscode = {
      Uri: { joinPath: (root, ...parts) => path.posix.join(root, ...parts) },
      workspace: { getConfiguration: () => ({ get: (key, fallback) =>
        key === 'activateOutputOnlyForSelectedFile' ? selectedOnly : fallback }) },
      commands: { executeCommand: async () => undefined },
      window: { get activeTextEditor() { return selectedEditor; },
        onDidChangeActiveTextEditor(handler) { editorChange = handler; return { dispose() {} }; },
        showErrorMessage(message) { assert.fail(message); } }
    };
    const host = new ResultsView(vscode, { extensionUri: '/extension', subscriptions: [] },
      { querySessionForEditor: current => current.document.uri.toString() === 'file:/a.sql' ? 'a' : 'b' });
    const view = { visible: true, show() {}, onDidDispose() {}, webview: {
      cspSource: 'https://rocketbrain.test',
      asWebviewUri: uri => 'https://rocketbrain.test/' + path.posix.basename(uri),
      onDidReceiveMessage(handler) { receive = handler; return { dispose() {} }; },
      postMessage(message) {
        delivery = delivery.then(() => page.evaluate(data =>
          window.dispatchEvent(new MessageEvent('message', { data })), message));
        return delivery;
      }
    } };
    host.resolveWebviewView(view);
    await page.exposeFunction('__postToHost', message => receive(message));
    await page.evaluate(() => { window.acquireVsCodeApi = () => ({
      postMessage: message => window.__postToHost(message), getState: () => undefined, setState() {}
    }); });
    await page.setContent(view.webview.html, { waitUntil: 'networkidle' });
    await delivery;

    const a = host.begin('SELECT A', 'Source A', { sessionId: 'a', queryEditor: { uri: 'file:/a.sql' } });
    host.finish(a, result('A'));
    selectedEditor = editor('file:/b.sql'); editorChange(selectedEditor);
    const b = host.begin('SELECT B', 'Source B', { sessionId: 'b', queryEditor: { uri: 'file:/b.sql' } });
    host.finish(b, result('B'));
    await delivery;
    const aClient = host.history.find(item => item.id === a).clientId;
    const bClient = host.history.find(item => item.id === b).clientId;
    const chooseClient = async id => {
      await page.locator('#database-output-client-button').click();
      const label = await page.locator('#database-output-client option[value="' + id + '"]').textContent();
      await page.getByRole('menu', { name: 'Choose Output Client' }).getByRole('menuitemradio', { name: label, exact: true }).click();
    };
    await chooseClient(bClient);
    const pending = host.begin('UPDATE A', 'Source A', { sessionId: 'a', queryEditor: { uri: 'file:/a.sql' } });
    await delivery;
    assert.equal(await page.locator('#database-output-client').inputValue(), bClient);
    host.finish(pending, { columns: [], rows: [], affectedRows: 1 });
    await delivery;
    assert.equal(await page.locator('#database-output-client').inputValue(), bClient,
      'checked: a background completion keeps the manually selected console');

    selectedOnly = false;
    await chooseClient(bClient);
    const next = host.begin('UPDATE A2', 'Source A', { sessionId: 'a', queryEditor: { uri: 'file:/a.sql' } });
    await delivery;
    assert.equal(await page.locator('#database-output-client').inputValue(), bClient);
    host.finish(next, { columns: [], rows: [], affectedRows: 1 });
    await delivery;
    assert.equal(await page.locator('#database-output-client').inputValue(), 'active',
      'unchecked: a chosen console is replaced with the completed console');
    assert.equal(host.activeClientId, aClient);
    assert.equal(await page.locator('#database-output-log li').count(), 3);
    assert.deepEqual(errors, []);
    assert.deepEqual(unexpected, []);
  });
