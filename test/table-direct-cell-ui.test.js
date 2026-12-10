'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ResultsView } = require('../src/results');
const { TableEditor } = require('../src/table-editor');
const { browserRuntime } = require('./helpers/browser-runtime');

const runtime = browserRuntime();

function fixture({ initialValue = 'before', valueKind = 'text', afterWritableValue,
  secondRow = false, thirdRow = false, secondEditableColumn = false } = {}) {
  const session = { id: 'owned-table', connectionId: 72, connected: true, readOnly: true,
    autocommit: true, inTransaction: false, outcomeUnknown: false, needsReconnect: false };
  const columns = [
    { name: 'id', type: 'int', kind: 'integer', primaryKey: true, editable: false, nullable: false },
    { name: 'value_text', type: valueKind === 'json' ? 'json' : 'varchar(100)', kind: valueKind,
      primaryKey: false, editable: true, nullable: true }
  ];
  if (secondEditableColumn) columns.push({ name: 'value_extra', type: 'varchar(200)', kind: 'text',
    primaryKey: false, editable: true, nullable: true });
  let sequence = 0, value = initialValue, modeChanges = 0, reviewed = 0, applied = 0, pendingValue;
  const makeResult = () => {
    const modelId = `model-${++sequence}`;
    const rows = [[1, value], ...(secondRow ? [[2, 'second']] : []),
      ...(thirdRow ? [[3, 'third']] : [])].map(([id, text]) =>
      secondEditableColumn ? [id, text, 'extra-' + id] : [id, text]);
    return { columns: columns.map(column => column.name), rows, rowCount: rows.length,
      durationMs: 1, state: { ...session },
      edit: { modelId, table: 'transaction_probe', columns,
        rowIds: rows.map((_, index) => index ? `row-${sequence}-${index + 1}` : `row-${sequence}`), canEdit: true,
        query: { page: 0, pageSize: 200, sort: [], filters: [] } },
      browse: { page: 0, pageSize: 200, sort: [], filters: [], hasNext: false, hasPrevious: false,
        sql: 'SELECT * FROM transaction_probe' } };
  };
  const db = {
    getSessionState: () => ({ ...session }),
    previewTable: async () => {
      if (!session.readOnly && afterWritableValue !== undefined) value = afterWritableValue;
      return makeResult();
    },
    retainTableSnapshot() {}, releaseTableSnapshot() {},
    async setReadOnly(mode) { modeChanges++; session.readOnly = mode; return { ...session }; },
    async setAutocommit(mode) { session.autocommit = mode; return { ...session }; },
    reviewChangeSet({ updates }) {
      reviewed++;
      assert.equal(updates.length, 1);
      pendingValue = updates[0].values.value_text.text;
      assert.ok(['after', 'from-inline'].includes(pendingValue));
      return { reviewId: 'review-1' };
    },
    async applyChangeSet({ reviewId, submitAndCommit }) {
      assert.equal(reviewId, 'review-1');
      assert.equal(submitAndCommit, false);
      applied++;
      value = pendingValue;
      return { committed: true, result: makeResult() };
    }
  };
  return { session, db, get modeChanges() { return modeChanges; },
    get reviewed() { return reviewed; }, get applied() { return applied; } };
}

function host(fixture, browserPage) {
  let receive, sent = Promise.resolve();
  const panel = {
    visible: true,
    webview: {
      cspSource: 'https://rocketbrain.test', html: '',
      asWebviewUri: uri => `https://rocketbrain.test/${path.posix.basename(uri)}`,
      onDidReceiveMessage(callback) { receive = callback; return { dispose() {} }; },
      postMessage(data) {
        if (browserPage.isClosed()) return Promise.resolve(false);
        sent = sent.then(() => browserPage.evaluate(message =>
          window.dispatchEvent(new MessageEvent('message', { data: message })), data))
          .catch(error => { if (!browserPage.isClosed()) throw error; });
        return sent;
      }
    },
    onDidDispose() {}
  };
  const vscode = {
    Uri: { joinPath: (root, ...parts) => path.posix.join(root, ...parts) },
    ViewColumn: { Active: 1 }, workspace: { isTrusted: true },
    window: { createWebviewPanel: () => panel, showErrorMessage: message => { throw Error(message); } }
  };
  let editor;
  const results = new ResultsView(vscode, { extensionUri: '/virtual/rocketbrain', subscriptions: [] }, {
    editAction: (id, message) => editor.handle(id, message)
  });
  editor = new TableEditor({ results,
    connection: () => ({ db: fixture.db, mysql: true, epoch: 1, label: 'Owned MySQL' }),
    trusted: () => true, withSession: async (_id, action) => action() });
  return { panel, results, editor, receive: message => receive(message), posted: () => sent };
}

test('central table double-click edits in place, Enter stages only, and grid Ctrl+Enter submits',
  { skip: runtime.skip, timeout: 30000 }, async t => {
    const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => {
      const name = route.request().url().split('/').at(-1);
      if (name === 'results.js' || name === 'results.css') return route.fulfill({
        contentType: name.endsWith('.js') ? 'application/javascript' : 'text/css',
        body: fs.readFileSync(path.join(__dirname, '../src/ui', name), 'utf8') });
      return route.abort();
    });
    const data = fixture(), view = host(data, page);
    const id = await view.editor.open({ table: 'transaction_probe', sessionId: data.session.id,
      sql: 'SELECT * FROM transaction_probe', surface: 'table', tableKey: 'transaction_probe' });
    view.results.openTablePanel(id);
    await page.exposeFunction('__postToHost', message => view.receive(message));
    await page.evaluate(() => { window.acquireVsCodeApi = () => ({
      postMessage: message => window.__postToHost(message), getState: () => undefined, setState() {}
    }); });
    await page.setContent(view.panel.webview.html, { waitUntil: 'networkidle' });
    await view.posted();
    const cell = page.locator('#grid tbody tr').first().locator('td').nth(2);
    await cell.waitFor({ state: 'visible' });
    assert.equal(data.session.readOnly, true);
    assert.equal(await cell.textContent(), 'before');
    await cell.dblclick();
    const input = page.locator('#grid td .inline-cell-input');
    await input.waitFor({ state: 'visible' });
    assert.equal(data.session.readOnly, false);
    assert.equal(data.session.autocommit, true);
    assert.equal(data.modeChanges, 1);
    await input.fill('after');
    await input.press('Enter');
    await page.locator('#grid td.modified').waitFor({ state: 'visible' });
    assert.equal(await cell.textContent(), 'after');
    assert.equal(data.reviewed, 0);
    assert.equal(data.applied, 0);
    await cell.focus();
    await cell.press('Control+Enter');
    await page.waitForFunction(() => document.querySelector('#draft-count')?.textContent === '0 staged row changes');
    assert.equal(data.reviewed, 1);
    assert.equal(data.applied, 1);
    assert.equal(data.session.autocommit, true);
    await cell.dblclick();
    await input.waitFor({ state: 'visible' });
    await input.fill('from-inline');
    await input.press('Control+Enter');
    await page.waitForFunction(() => document.querySelector('#draft-count')?.textContent === '0 staged row changes');
    assert.equal(await cell.textContent(), 'from-inline');
    assert.equal(data.reviewed, 2);
    assert.equal(data.applied, 2);
    assert.deepEqual(errors, []);
  });

test('docked Record field opens the guarded implicit cell editor and stages into the retained grid',
  { skip: runtime.skip, timeout: 30000 }, async t => {
    const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => {
      const name = route.request().url().split('/').at(-1);
      if (name === 'results.js' || name === 'results.css') return route.fulfill({
        contentType: name.endsWith('.js') ? 'application/javascript' : 'text/css',
        body: fs.readFileSync(path.join(__dirname, '../src/ui', name), 'utf8') });
      return route.abort();
    });
    const data = fixture(), view = host(data, page);
    const id = await view.editor.open({ table: 'transaction_probe', sessionId: data.session.id,
      sql: 'SELECT * FROM transaction_probe', surface: 'table', tableKey: 'transaction_probe' });
    view.results.openTablePanel(id);
    await page.exposeFunction('__postToHost', message => view.receive(message));
    await page.evaluate(() => { window.acquireVsCodeApi = () => ({
      postMessage: message => window.__postToHost(message), getState: () => undefined, setState() {}
    }); });
    await page.setContent(view.panel.webview.html, { waitUntil: 'networkidle' });
    await view.posted();
    await page.locator('#table-toolbar-record').click();
    const field = page.locator('#result-record-panel').getByRole('button',
      { name: 'Edit row row-1 column value_text' });
    await field.press('Enter');
    await page.locator('#cell-value-dialog').waitFor({ state: 'visible' });
    assert.equal(data.modeChanges, 1, 'the read-only session first receives enableEdit');
    assert.equal(data.session.readOnly, false);
    assert.equal(await page.locator('#grid .inline-cell-input').count(), 0,
      'the panel uses the full guarded editor without replacing the grid cell');
    await page.locator('#cell-value').fill('after');
    await page.getByRole('button', { name: 'Stage Cell' }).click();
    assert.equal(await page.locator('#result-record-panel dd.modified').textContent(), 'after');
    assert.equal(await page.locator('#grid td.modified').textContent(), 'after');
    assert.equal(data.reviewed, 0);
    assert.equal(data.applied, 0);
    assert.deepEqual(errors, []);
  });

test('rectangular Revert Selected keeps edits outside the range and preserves single-cell and Discard Draft',
  { skip: runtime.skip, timeout: 60000 }, async t => {
    const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => {
      const name = route.request().url().split('/').at(-1);
      if (name === 'results.js' || name === 'results.css') return route.fulfill({
        contentType: name.endsWith('.js') ? 'application/javascript' : 'text/css',
        body: fs.readFileSync(path.join(__dirname, '../src/ui', name), 'utf8') });
      return route.abort();
    });
    const data = fixture({ secondRow: true, thirdRow: true, secondEditableColumn: true });
    const view = host(data, page);
    const id = await view.editor.open({ table: 'transaction_probe', sessionId: data.session.id,
      sql: 'SELECT * FROM transaction_probe', surface: 'table', tableKey: 'transaction_probe' });
    view.results.openTablePanel(id);
    await page.exposeFunction('__postToHost', message => view.receive(message));
    await page.evaluate(() => { window.acquireVsCodeApi = () => ({
      postMessage: message => window.__postToHost(message), getState: () => undefined, setState() {}
    }); });
    await page.setContent(view.panel.webview.html, { waitUntil: 'networkidle' });
    await view.posted();
    const cell = (row, column) => page.locator('#grid tbody tr').nth(row).locator('td').nth(column);
    async function stage(row, column, value) {
      await cell(row, column).dblclick();
      const input = page.locator('#grid td .inline-cell-input');
      await input.fill(value);
      await input.press('Enter');
      await cell(row, column).locator('.inline-cell-input').waitFor({ state: 'detached' });
    }
    async function stageRange(prefix) {
      await stage(0, 2, prefix + '-a');
      await stage(0, 3, prefix + '-b');
      await stage(1, 2, prefix + '-c');
      await stage(1, 3, prefix + '-d');
      await cell(0, 2).click();
      await cell(1, 3).click({ modifiers: ['Shift'] });
      assert.equal(await page.locator('#grid td.result-cell-range-selected').count(), 4,
        'the selected rectangle spans both rows and unlike column types');
    }
    await stage(2, 2, 'outside');
    await stageRange('toolbar');
    assert.equal(await page.locator('#grid td.modified').count(), 5);
    await page.locator('#table-compact-actions [data-command="revert-selected"]').click();
    assert.equal(await page.locator('#grid td.modified').count(), 1);
    assert.equal(await cell(2, 2).textContent(), 'outside');
    assert.match(await page.locator('#draft-count').textContent(), /1 staged/);
    await stageRange('keyboard');
    await cell(1, 3).press('Control+Alt+z');
    assert.equal(await page.locator('#grid td.modified').count(), 1);
    assert.equal(await cell(2, 2).textContent(), 'outside');
    await stage(0, 2, 'single');
    await cell(0, 2).click();
    await cell(0, 2).press('Control+Alt+z');
    assert.equal(await page.locator('#grid td.modified').count(), 1);
    assert.equal(await cell(2, 2).textContent(), 'outside');
    await page.locator('#table-toolbar-more-toggle').click();
    await page.locator('#discard').click();
    assert.equal(await page.locator('#grid td.modified').count(), 0);
    assert.match(await page.locator('#draft-count').textContent(), /0 staged/);
    assert.deepEqual(errors, []);
  });

test('NULL and JSON cells retain the full value editor after direct grid opening',
  { skip: runtime.skip, timeout: 30000 }, async t => {
    const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
    t.after(() => browser.close());
    const page = await browser.newPage();
    await page.route('**/*', route => {
      const name = route.request().url().split('/').at(-1);
      if (name === 'results.js' || name === 'results.css') return route.fulfill({
        contentType: name.endsWith('.js') ? 'application/javascript' : 'text/css',
        body: fs.readFileSync(path.join(__dirname, '../src/ui', name), 'utf8') });
      return route.abort();
    });
    const data = fixture({ initialValue: null, valueKind: 'json' }), view = host(data, page);
    const id = await view.editor.open({ table: 'transaction_probe', sessionId: data.session.id,
      sql: 'SELECT * FROM transaction_probe', surface: 'table', tableKey: 'transaction_probe' });
    view.results.openTablePanel(id);
    await page.exposeFunction('__postToHost', message => view.receive(message));
    await page.evaluate(() => { window.acquireVsCodeApi = () => ({
      postMessage: message => window.__postToHost(message), getState: () => undefined, setState() {}
    }); });
    await page.setContent(view.panel.webview.html, { waitUntil: 'networkidle' });
    await view.posted();
    await page.locator('#grid tbody tr').first().locator('td').nth(2).dblclick();
    await page.locator('#cell-editor').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#grid .inline-cell-input').count(), 0);
    assert.equal(await page.locator('#cell-null').isChecked(), true);
    assert.equal(data.session.autocommit, true);
    assert.equal(data.reviewed, 0);
    assert.equal(data.applied, 0);
    await page.locator('#cancel-cell').click();
  });

test('implicit edit rejects stale row or value before enabling write mode', async () => {
  const data = fixture();
  const records = [];
  const results = {
    history: records,
    begin() { records.push({ id: 1, state: 'running', readOnly: true, surface: 'table' }); return 1; },
    finish(id, result) { Object.assign(records.find(row => row.id === id),
      { result, state: 'done', sessionState: result.state }); },
    editState(id, patch) { Object.assign(records.find(row => row.id === id), patch); }
  };
  const editor = new TableEditor({ results,
    connection: () => ({ db: data.db, mysql: true, epoch: 1, label: 'Owned MySQL' }),
    trusted: () => true, withSession: async (_id, action) => action() });
  const id = await editor.open({ table: 'transaction_probe', sessionId: data.session.id,
    sql: 'SELECT * FROM transaction_probe', surface: 'table' });
  const model = records[0].result.edit;
  await editor.handle(id, { type: 'enableEdit', requestId: 'stale', implicitCell: {
    modelId: model.modelId, rowId: model.rowIds[0], rowIndex: 0, columnIndex: 1,
    column: 'value_text', expectedValue: 'different'
  } });
  assert.match(records[0].editError, /row, column or value changed/);
  assert.equal(data.modeChanges, 0);
  assert.equal(data.session.readOnly, true);
});

test('cell context and Value Editor expose SQL expression mode, same-type range and literal conversion',
  { skip: runtime.skip, timeout: 30000 }, async t => {
    const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => {
      const name = route.request().url().split('/').at(-1);
      if (name === 'results.js' || name === 'results.css') return route.fulfill({
        contentType: name.endsWith('.js') ? 'application/javascript' : 'text/css',
        body: fs.readFileSync(path.join(__dirname, '../src/ui', name), 'utf8') });
      return route.abort();
    });
    const data = fixture({ secondRow: true }), view = host(data, page);
    const id = await view.editor.open({ table: 'transaction_probe', sessionId: data.session.id,
      sql: 'SELECT * FROM transaction_probe', surface: 'table', tableKey: 'transaction_probe' });
    view.results.openTablePanel(id);
    await page.exposeFunction('__postToHost', message => view.receive(message));
    await page.evaluate(() => { window.acquireVsCodeApi = () => ({
      postMessage: message => window.__postToHost(message), getState: () => undefined, setState() {}
    }); });
    await page.setContent(view.panel.webview.html, { waitUntil: 'networkidle' });
    await view.posted();
    const cells = page.locator('#grid tbody tr td:nth-child(3)');
    await cells.first().click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Edit as SQL Expression' }).click();
    await page.locator('#cell-editor').waitFor({ state: 'visible' });
    assert.equal(await page.locator('#cell-sql-expression').getAttribute('aria-pressed'), 'true');
    await page.locator('#cell-value').fill("CONCAT(value_text, '_x')");
    await page.locator('#cell-editor button[type=submit]').click();
    await page.locator('#grid td.sql-expression').first().waitFor({ state: 'visible' });
    assert.equal(await cells.first().textContent(), "CONCAT(value_text, '_x')");
    await cells.first().click();
    await cells.nth(1).click({ modifiers: ['Shift'] });
    assert.equal(await page.locator('#grid td.result-cell-range-selected').count(), 2);
    await cells.nth(1).click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Set SQL Expression' }).click();
    await page.getByRole('menuitem', { name: 'UUID()', exact: true }).click();
    assert.equal(await page.locator('#grid td.sql-expression').count(), 2);
    assert.deepEqual(await cells.allTextContents(), ['UUID()', 'UUID()']);
    await cells.first().click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Convert to Literal' }).click();
    assert.equal(await page.locator('#grid td.sql-expression').count(), 1);
    await cells.first().click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Open in Value Editor' }).click();
    await page.locator('#cell-value-dialog').waitFor({ state: 'visible' });
    await page.locator('#cell-sql-expression').click();
    assert.equal(await page.locator('#cell-sql-expression').getAttribute('aria-pressed'), 'true');
    const expressionMenu = page.getByRole('menu', { name: 'Value Editor SQL expression actions' });
    await page.locator('#cell-value').fill("CONCAT(value_text, '_menu')");
    await page.locator('#cell-value').click({ button: 'right' });
    await expressionMenu.getByRole('menuitem', { name: 'Convert to Literal' }).click();
    assert.equal(await page.locator('#cell-sql-expression').getAttribute('aria-pressed'), 'false');
    assert.equal(await page.locator('#cell-value').inputValue(), "CONCAT(value_text, '_menu')");
    await page.locator('#cell-value').click({ button: 'right' });
    await expressionMenu.getByRole('menuitem', { name: 'Edit as SQL Expression' }).click();
    assert.equal(await page.locator('#cell-sql-expression').getAttribute('aria-pressed'), 'true');
    await page.locator('#cell-value').click({ button: 'right' });
    await expressionMenu.getByRole('menuitem', { name: 'Set SQL Expression' }).click();
    await expressionMenu.getByRole('menuitem', { name: 'Generate UUID' }).click();
    assert.equal(await page.locator('#cell-value').inputValue(), 'UUID()');
    await page.locator('#cell-value').click({ button: 'right' });
    await expressionMenu.getByRole('menuitem', { name: 'Edit as SQL Expression' }).press('Escape');
    assert.equal(await page.locator('#cell-value-dialog').isVisible(), true);
    assert.equal(await expressionMenu.isHidden(), true);
    await page.locator('#cancel-cell').click();
    assert.equal(await page.locator('#grid td.sql-expression').count(), 1);
    // Ctrl+Alt+Shift+M opens the same Value Editor from the focused cell.
    await cells.first().focus();
    await page.keyboard.press('Control+Alt+Shift+M');
    await page.locator('#cell-value-dialog').waitFor({ state: 'visible' });
    await page.locator('#cancel-cell').click();
    assert.deepEqual(errors, []);
  });

test('a changed row after the writable refresh is not reopened for editing', async () => {
  const data = fixture({ afterWritableValue: 'someone else changed it' });
  const records = [];
  const results = {
    history: records,
    begin() { records.push({ id: 1, state: 'running', readOnly: true, surface: 'table' }); return 1; },
    finish(id, result) { Object.assign(records.find(row => row.id === id),
      { result, state: 'done', sessionState: result.state }); },
    editState(id, patch) { Object.assign(records.find(row => row.id === id), patch); }
  };
  const editor = new TableEditor({ results,
    connection: () => ({ db: data.db, mysql: true, epoch: 1, label: 'Owned MySQL' }),
    trusted: () => true, withSession: async (_id, action) => action() });
  const id = await editor.open({ table: 'transaction_probe', sessionId: data.session.id,
    sql: 'SELECT * FROM transaction_probe', surface: 'table' });
  const model = records[0].result.edit;
  await editor.handle(id, { type: 'enableEdit', requestId: 'current', implicitCell: {
    modelId: model.modelId, rowId: model.rowIds[0], rowIndex: 0, columnIndex: 1,
    column: 'value_text', expectedValue: 'before'
  } });
  assert.equal(records[0].resumeCellEdit, undefined);
  assert.match(records[0].editMessage, /selected row or value changed/);
  assert.equal(records[0].result.rows[0][1], 'someone else changed it');
  assert.equal(data.reviewed, 0);
  assert.equal(data.applied, 0);
});
