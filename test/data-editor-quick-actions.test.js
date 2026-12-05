'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ResultsView } = require('../src/results');
const { browserRuntime } = require('./helpers/browser-runtime');

const runtime = browserRuntime();
test('selected grid cells reveal contextual quick actions and the More settings route',
  { skip: runtime.skip, timeout: 30000 }, async t => {
    const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 950, height: 650 } });
    const errors = [], messages = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.exposeFunction('__postToHost', message => { messages.push(message); });
    await page.route('**/*', route => {
      const asset = route.request().url().split('/').at(-1);
      if (!['results.js', 'results.css'].includes(asset)) return route.abort();
      return route.fulfill({ contentType: asset.endsWith('.js') ? 'application/javascript' : 'text/css',
        body: fs.readFileSync(path.join(__dirname, '../src/ui', asset), 'utf8') });
    });
    const host = new ResultsView({ Uri: { joinPath: (root, ...parts) => path.posix.join(root, ...parts) },
      workspace: { getConfiguration: () => ({ get: (_, fallback) => fallback }) } },
    { extensionUri: '/virtual/rocketbrain', subscriptions: [] });
    const panel = { webview: { cspSource: 'https://rocketbrain.test', html: '',
      asWebviewUri: uri => `https://rocketbrain.test/${path.posix.basename(uri)}` } };
    host.buildWebview(panel, 'table');
    await page.evaluate(() => {
      window.acquireVsCodeApi = () => ({ postMessage: value => window.__postToHost(value),
        getState: () => undefined, setState() {} });
    });
    await page.setContent(panel.webview.html, { waitUntil: 'networkidle' });
    const base = {
      type: 'results', selectedResultId: 1, dataEditorPreferences: host.dataEditorPreferences(),
      history: [{ id: 1, state: 'done', readOnly: true, sourceLabel: 'Fixture', chart: { revision: 17 },
        result: { columns: ['name', 'web', 'file'],
          rows: [['Alpha', 'https://example.test/help', 'file:///C:/tmp/report.txt']], rowCount: 1,
          edit: { modelId: 'model-1', table: 'fixture', rowIds: ['row-1'],
            columns: [{ name: 'name', type: 'varchar(30)' }, { name: 'web', type: 'varchar(255)' },
              { name: 'file', type: 'varchar(255)' }] } } }]
    };
    const send = message => page.evaluate(value => window.dispatchEvent(new MessageEvent('message', { data: value })), message);
    const popup = page.locator('#result-cell-quick-toolbar');
    await send(base);
    assert.equal(await popup.isVisible(), false, 'initial row focus is not a user selection');
    const cells = page.locator('#grid tbody td[data-result-cell]');
    await cells.nth(1).click();
    assert.equal(await popup.isVisible(), true);
    assert.equal(await popup.getByRole('button', { name: 'Open URL' }).isVisible(), true);
    assert.equal(await popup.getByRole('button', { name: 'Related Rows' }).isVisible(), true);
    const cellRect = await cells.nth(1).boundingBox(), popupRect = await popup.boundingBox();
    assert.ok(popupRect.y >= cellRect.y + cellRect.height - 1, 'toolbar is anchored below the selected cell');
    await popup.getByRole('button', { name: 'Open URL' }).click();
    await page.waitForFunction(() => true);
    assert.deepEqual(messages.at(-1), { type: 'openCellQuickLink', id: 1, revision: 17,
      rowNumber: 1, column: 1, modelId: 'model-1', rowId: 'row-1', windowId: undefined,
      linkKind: 'url' });
    assert.equal(await popup.isVisible(), false);

    await cells.nth(2).click();
    await popup.getByRole('button', { name: 'Open File URI' }).click();
    assert.equal(messages.at(-1).linkKind, 'file');
    await cells.nth(0).click();
    await popup.getByRole('button', { name: 'Related Rows' }).click();
    assert.deepEqual(messages.at(-1), { type: 'openRelatedRows', id: 1, modelId: 'model-1', rowId: 'row-1' });
    await cells.nth(0).click();
    await popup.getByRole('button', { name: 'Quick actions options' }).click();
    await popup.getByRole('menuitem', { name: 'Customize This Toolbar' }).click();
    assert.deepEqual(messages.at(-1), { type: 'openCellQuickActionsSettings', id: 1 });
    await cells.nth(0).click();
    await popup.getByRole('button', { name: 'Quick actions options' }).click();
    await popup.getByRole('menuitem', { name: 'Disable This Toolbar' }).click();
    assert.deepEqual(messages.at(-1), { type: 'disableCellQuickActions', id: 1 });

    await send({ ...base, dataEditorPreferences: {
      ...base.dataEditorPreferences, showQuickActionsPopupToolbar: false } });
    await cells.nth(1).click();
    assert.equal(await popup.isVisible(), false, 'Data Editor setting hides the popup');
    await send({ ...base, dataEditorPreferences: {
      ...base.dataEditorPreferences, quickActionRelatedRows: false, quickActionOpenUrl: false,
      quickActionOpenFile: false } });
    await cells.nth(1).click();
    assert.equal(await popup.isVisible(), false, 'customization removes unsupported action slots');
    assert.deepEqual(errors, []);
  });

test('host rechecks current cell snapshot and only opens guarded HTTP, HTTPS, and local file URI actions', async () => {
  const values = new Map();
  const opened = [], commands = [];
  const vscode = { Uri: { parse: text => ({ text }), joinPath: (root, ...parts) => path.posix.join(root, ...parts) },
    env: { openExternal: async uri => { opened.push(uri.text); return true; } },
    commands: { executeCommand: async (...args) => { commands.push(args); } },
    workspace: { isTrusted: true, getConfiguration: () => ({
      get: (key, fallback) => values.has(key) ? values.get(key) : fallback }) } };
  const host = new ResultsView(vscode, { subscriptions: [], workspaceState: { get() {} } });
  const id = host.begin('SELECT web, file FROM fixture', 'Fixture', { readOnly: true });
  host.finish(id, { columns: ['web', 'file', 'bad', 'credentials', 'remote-file'],
    rows: [['https://example.test/help', 'file:///C:/tmp/report.txt', 'javascript:alert(1)',
      'https://user:secret@example.test/', 'file://remote/share/report.txt']], rowCount: 1,
    edit: { modelId: 'model-1', rowIds: ['row-1'] } });
  const record = host.history.find(item => item.id === id);
  const cell = (column, linkKind, overrides = {}) => ({ revision: record.chart.revision,
    rowNumber: 1, column, modelId: 'model-1', rowId: 'row-1', linkKind, ...overrides });
  await host.openCellQuickLink(record, cell(0, 'url'));
  await host.openCellQuickLink(record, cell(1, 'file'));
  assert.deepEqual(opened, ['https://example.test/help']);
  assert.deepEqual(commands, [['revealFileInOS', { text: 'file:///C:/tmp/report.txt' }]]);
  for (const input of [cell(0, 'url', { revision: record.chart.revision - 1 }),
    cell(0, 'url', { rowId: 'wrong-row' }), cell(0, 'url', { column: 99 }),
    cell(2, 'url'), cell(3, 'url'), cell(4, 'file'), cell(0, 'file')]) {
    await assert.rejects(host.openCellQuickLink(record, input));
  }
  values.set('dataEditor.quickActionOpenUrl', false);
  await assert.rejects(host.openCellQuickLink(record, cell(0, 'url')));
  values.set('dataEditor.showQuickActionsPopupToolbar', false);
  await assert.rejects(host.openCellQuickLink(record, cell(1, 'file')));
  vscode.workspace.isTrusted = false;
  await assert.rejects(host.openCellQuickLink(record, cell(0, 'url')));
  assert.equal(opened.length, 1);
  assert.equal(commands.length, 1);
});

test('popup Customize and Disable messages use the active result and stored Data Editor preferences', async () => {
  const values = new Map(), commands = [], updates = [];
  const vscode = { Uri: { joinPath: (root, ...parts) => path.posix.join(root, ...parts) },
    workspace: { isTrusted: true, getConfiguration: () => ({
      get: (key, fallback) => values.has(key) ? values.get(key) : fallback,
      update: async (key, value, scope) => { updates.push([key, value, scope]); values.set(key, value); }
    }) },
    commands: { executeCommand: async (...args) => { commands.push(args); } },
    window: { showErrorMessage: message => { throw Error(message); } }
  };
  const host = new ResultsView(vscode,
    { extensionUri: '/virtual/rocketbrain', subscriptions: [], workspaceState: { get() {} } });
  const panel = { visible: true, onDidDispose() {}, webview: {
    cspSource: 'https://rocketbrain.test', asWebviewUri: uri => uri,
    onDidReceiveMessage: listener => { panel.receive = listener; return { dispose() {} }; },
    postMessage() {}
  } };
  host.resolveWebviewView(panel);
  await panel.receive({ type: 'ready' });
  const id = host.begin('SELECT 1', 'Fixture');
  host.finish(id, { columns: ['value'], rows: [[1]], rowCount: 1 });
  await panel.receive({ type: 'openCellQuickActionsSettings', id });
  assert.deepEqual(commands, [['rocketbrain.desktop.settingsDialog', { page: 'quick-actions-popup-toolbar' }]]);
  values.set('dataEditor.customizeQuickActionsPopupToolbar', false);
  await panel.receive({ type: 'openCellQuickActionsSettings', id });
  assert.equal(commands.length, 1);
  await panel.receive({ type: 'disableCellQuickActions', id });
  assert.deepEqual(updates, [['dataEditor.showQuickActionsPopupToolbar', false, true]]);
  await panel.receive({ type: 'disableCellQuickActions', id });
  assert.equal(updates.length, 1);
  await panel.receive({ type: 'disableCellQuickActions', id: id + 1 });
  assert.equal(updates.length, 1);
});
