'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ResultsView } = require('../src/results');
const { browserRuntime } = require('./helpers/browser-runtime');

test('Data Editor settings declare the window scope used by the shared results view', () => {
  const properties = require('../package.json').contributes.configuration.properties;
  for (const key of ['pageSize', 'filterHistorySize', 'localFilterByDefault', 'sortViaOrderBy']) {
    assert.equal(properties[`rocketbrain.database.dataEditor.${key}`].scope, 'window');
  }
});

test('Data Editor settings are validated and sent to active results when Apply changes configuration', () => {
  const values = new Map([
    ['dataEditor.filterHistorySize', 2],
    ['dataEditor.localFilterByDefault', true],
    ['dataEditor.sortViaOrderBy', false]
  ]);
  let changed;
  const messages = [];
  const vscode = { workspace: {
    getConfiguration: () => ({ get: (key, fallback) => values.has(key) ? values.get(key) : fallback }),
    onDidChangeConfiguration: listener => { changed = listener; return { dispose() {} }; }
  } };
  const view = new ResultsView(vscode, { subscriptions: [], workspaceState: { get() {} } });
  view.panelView = { webview: { postMessage: message => messages.push(message) } };
  view.send();
  assert.deepEqual(messages.at(-1).dataEditorPreferences,
    { filterHistorySize: 2, localFilterByDefault: true, sortViaOrderBy: false });
  values.set('dataEditor.filterHistorySize', 1000);
  values.set('dataEditor.localFilterByDefault', 'true');
  values.set('dataEditor.sortViaOrderBy', false);
  changed({ affectsConfiguration: key => key === 'rocketbrain.database.dataEditor' });
  assert.deepEqual(messages.at(-1).dataEditorPreferences,
    { filterHistorySize: 20, localFilterByDefault: false, sortViaOrderBy: false });
});

const runtime = browserRuntime();
test('new grids use Data Editor defaults while current grid choices survive Apply',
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
    const values = new Map([
      ['dataEditor.filterHistorySize', 2],
      ['dataEditor.localFilterByDefault', true],
      ['dataEditor.sortViaOrderBy', false]
    ]);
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
      window.__savedState = { filterBarHistory: [['fixture',
        { where: ['id=1', 'id=2', 'id=3'], order: ['id ASC', 'id DESC', 'label ASC'] }]] };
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
      host.finish(id, { columns: ['id', 'label'], rows: [[1, 'One'], [2, 'Two']], rowCount: 2,
        browse: { ...query, pageable: true, hasPrevious: false, hasNext: false },
        edit: { table: name, modelId: `model-${id}`, rowIds: ['one', 'two'], canEdit: true,
          columns: [{ name: 'id', kind: 'integer', type: 'int', primaryKey: true },
            { name: 'label', kind: 'text', type: 'varchar(40)', editable: true, nullable: true }], query } });
      return id;
    };
    const first = table('first_table');
    await posted;
    await page.getByRole('tab', { name: `Result ${first}`, exact: true }).click();
    assert.equal(await page.getByRole('button', { name: 'Enable Local Filter' }).getAttribute('aria-pressed'), 'true');
    assert.equal(await page.getByRole('checkbox', { name: 'Sort via ORDER BY' }).isChecked(), false);
    assert.deepEqual(await page.evaluate(() => window.__savedState.filterBarHistory[0][1]),
      { where: ['id=1', 'id=2'], order: ['id ASC', 'id DESC'] });

    await page.getByRole('button', { name: 'Enable Local Filter' }).click();
    await page.getByRole('checkbox', { name: 'Sort via ORDER BY' }).check();
    values.set('dataEditor.filterHistorySize', 0);
    values.set('dataEditor.localFilterByDefault', false);
    values.set('dataEditor.sortViaOrderBy', false);
    configurationChanged({ affectsConfiguration: key => key === 'rocketbrain.database.dataEditor' });
    await posted;
    assert.equal(await page.getByRole('button', { name: 'Enable Local Filter' }).getAttribute('aria-pressed'), 'false');
    assert.equal(await page.getByRole('checkbox', { name: 'Sort via ORDER BY' }).isChecked(), true);
    assert.deepEqual(await page.evaluate(() => window.__savedState.filterBarHistory), []);

    const second = table('second_table');
    await posted;
    await page.getByRole('tab', { name: `Result ${second}`, exact: true }).click();
    assert.equal(await page.getByRole('button', { name: 'Enable Local Filter' }).getAttribute('aria-pressed'), 'false');
    assert.equal(await page.getByRole('checkbox', { name: 'Sort via ORDER BY' }).isChecked(), false);
    assert.deepEqual(errors, []);
  });
