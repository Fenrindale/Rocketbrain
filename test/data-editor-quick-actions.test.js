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
    page.setDefaultTimeout(5000);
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
      type: 'results', selectedResultId: 1, workspaceTrusted: true,
      dataEditorPreferences: host.dataEditorPreferences(),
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

    await cells.nth(1).click();
    await cells.nth(1).press('F4');
    assert.equal(messages.at(-1).type, 'openCellQuickLink');
    assert.equal(messages.at(-1).trigger, 'f4');
    assert.equal(messages.at(-1).linkKind, 'url');

    await cells.nth(2).click();
    await popup.getByRole('button', { name: 'Open File URI' }).click();
    assert.equal(messages.at(-1).linkKind, 'file');
    await cells.nth(2).click();
    await cells.nth(2).press('F4');
    assert.equal(messages.at(-1).linkKind, 'file');
    assert.equal(messages.at(-1).trigger, 'f4');
    await cells.nth(0).click();
    await popup.getByRole('button', { name: 'Related Rows' }).click();
    assert.deepEqual(messages.at(-1), { type: 'openRelatedRows', id: 1, modelId: 'model-1', rowId: 'row-1' });
    await cells.nth(0).click();
    await cells.nth(0).press('F4');
    assert.deepEqual(messages.at(-1), { type: 'openRelatedRows', id: 1, modelId: 'model-1', rowId: 'row-1' });
    await cells.nth(0).click();
    await cells.nth(0).press('Escape');
    assert.equal(await popup.isVisible(), false, 'Escape on the selected cell dismisses its popup');
    await cells.nth(0).click();
    await popup.getByRole('button', { name: 'Quick actions options' }).click();
    await popup.getByRole('menuitem', { name: 'Customize This Toolbar' }).click();
    assert.deepEqual(messages.at(-1), { type: 'openCellQuickActionsSettings', id: 1 });
    await cells.nth(0).click();
    await popup.getByRole('button', { name: 'Quick actions options' }).click();
    await popup.getByRole('menuitem', { name: 'Disable This Toolbar' }).click();
    assert.deepEqual(messages.at(-1), { type: 'disableCellQuickActions', id: 1 });

    await send({ ...base, workspaceTrusted: false });
    await cells.nth(1).click();
    assert.equal(await popup.getByRole('button', { name: 'Related Rows' }).isVisible(), true);
    assert.equal(await popup.getByRole('button', { name: 'Open URL' }).count(), 0,
      'untrusted workspace never offers a URL action that the host will reject');
    await cells.nth(2).click();
    assert.equal(await popup.getByRole('button', { name: 'Open File URI' }).count(), 0);
    await send(base);
    await cells.nth(2).click();
    assert.equal(await popup.getByRole('button', { name: 'Open File URI' }).isVisible(), true,
      'granting trust restores the action on the same captured cell');

    await send({ ...base, dataEditorPreferences: {
      ...base.dataEditorPreferences, showQuickActionsPopupToolbar: false } });
    await cells.nth(1).click();
    assert.equal(await popup.isVisible(), false, 'Data Editor setting hides the popup');
    await send({ ...base, dataEditorPreferences: {
      ...base.dataEditorPreferences, quickActionRelatedRows: false, quickActionOpenUrl: false,
      quickActionOpenFile: false } });
    await cells.nth(1).click();
    assert.equal(await popup.isVisible(), false, 'customization removes unsupported action slots');
    await cells.nth(1).press('F4');
    assert.equal(messages.at(-1).linkKind, 'url',
      'F4 remains a separate cell action when its toolbar slot is disabled');
    assert.equal(messages.at(-1).trigger, 'f4');

    await page.setViewportSize({ width: 950, height: 260 });
    const bottom = structuredClone(base);
    bottom.history[0].result.rows = Array.from({ length: 18 }, (_, index) =>
      [`Alpha ${index}`, 'https://example.test/help', 'file:///C:/tmp/report.txt']);
    bottom.history[0].result.edit.rowIds = Array.from({ length: 18 }, (_, index) => `row-${index + 1}`);
    bottom.history[0].result.rowCount = 18;
    await send(bottom);
    await page.locator('#grid').evaluate(element => { element.scrollTop = element.scrollHeight; });
    await page.waitForTimeout(30);
    const lastCell = page.locator('#grid tbody td[data-result-cell]').last();
    await lastCell.click();
    await popup.getByRole('button', { name: 'Quick actions options' }).click();
    const menu = popup.getByRole('menu', { name: 'Quick actions options' });
    assert.equal(await menu.isVisible(), true);
    assert.equal(await menu.evaluate(element => element.classList.contains('opens-up')), true);
    const menuRect = await menu.boundingBox();
    assert.ok(menuRect.y >= 2 && menuRect.y + menuRect.height <= 258,
      'More opens within the viewport for a cell near its bottom edge');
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
  await host.openCellQuickLink(record, cell(0, 'url', { trigger: 'f4' }));
  await host.openCellQuickLink(record, cell(1, 'file', { trigger: 'f4' }));
  await assert.rejects(host.openCellQuickLink(record, cell(0, 'url', { trigger: 'unexpected' })));
  vscode.workspace.isTrusted = false;
  await assert.rejects(host.openCellQuickLink(record, cell(0, 'url')));
  await assert.rejects(host.openCellQuickLink(record, cell(0, 'url', { trigger: 'f4' })));
  assert.equal(opened.length, 2);
  assert.equal(commands.length, 2);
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
  assert.deepEqual(commands, [['rocketbrain.desktop.settingsDialog', { page: 'menus-toolbars', actionGroup: 'Quick Actions Popup Toolbar' }]]);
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

test('host broadcasts trust changes to the result view before link actions are offered', async () => {
  const messages = [];
  let grantTrust;
  const vscode = { Uri: { joinPath: (root, ...parts) => path.posix.join(root, ...parts) },
    workspace: { isTrusted: false,
      getConfiguration: () => ({ get: (_, fallback) => fallback }),
      onDidGrantWorkspaceTrust: listener => { grantTrust = listener; return { dispose() {} }; }
    } };
  const host = new ResultsView(vscode,
    { extensionUri: '/virtual/rocketbrain', subscriptions: [], workspaceState: { get() {} } });
  const panel = { visible: true, onDidDispose() {}, webview: {
    cspSource: 'https://rocketbrain.test', asWebviewUri: uri => uri,
    onDidReceiveMessage: listener => { panel.receive = listener; return { dispose() {} }; },
    postMessage: message => messages.push(message)
  } };
  host.resolveWebviewView(panel);
  await panel.receive({ type: 'ready' });
  const id = host.begin('SELECT 1', 'Fixture');
  host.finish(id, { columns: ['value'], rows: [[1]], rowCount: 1 });
  assert.equal(messages.findLast(message => message.type === 'results').workspaceTrusted, false);
  const tableMessages = [];
  const tableId = host.begin('SELECT value FROM fixture', 'Fixture table',
    { surface: 'table', table: 'fixture', tableKey: 'fixture' });
  host.finish(tableId, { columns: ['value'], rows: [[1]], rowCount: 1 });
  host.tablePanels.set(tableId, { id: tableId, ready: true,
    panel: { webview: { postMessage: message => tableMessages.push(message) } } });
  host.send();
  assert.equal(tableMessages.at(-1).workspaceTrusted, false);
  vscode.workspace.isTrusted = true;
  grantTrust();
  assert.equal(messages.findLast(message => message.type === 'results').workspaceTrusted, true);
  assert.equal(tableMessages.at(-1).workspaceTrusted, true);
});
