'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ResultsView } = require('../src/results');
const { TableEditor } = require('../src/table-editor');
const { browserRuntime } = require('./helpers/browser-runtime');

const runtime = browserRuntime();

test('a new local draft revision clears a known write error, but not an uncertain outcome', async () => {
  const record = { id: 1, draftRevision: 1, editError: 'Known conflict',
    result: { edit: { modelId: 'current' } } };
  const results = { history: [record], editState(id, patch) { Object.assign(record, patch); } };
  const db = {}, editor = new TableEditor({ results,
    connection: () => ({ mysql: true, db, epoch: 1 }), trusted: () => true });
  editor.contexts.set(1, { db, epoch: 1, sessionId: 'fixture', table: 'items' });
  await editor.handle(1, { type: 'draftChanged', modelId: 'current', count: 1, draftRevision: 1 });
  assert.equal(record.editError, 'Known conflict', 'a duplicate draft frame does not erase a server error');
  await editor.handle(1, { type: 'draftChanged', modelId: 'current', count: 0, draftRevision: 2 });
  assert.equal(record.editError, undefined);
  record.editError = 'Write outcome unknown';
  record.sessionState = { outcomeUnknown: true };
  await editor.handle(1, { type: 'draftChanged', modelId: 'current', count: 1, draftRevision: 3 });
  assert.equal(record.editError, 'Write outcome unknown');
});

test('immediate-submit setting sends one completed cell edit and preserves an existing draft',
  { skip: runtime.skip, timeout: 30000 }, async t => {
    const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
    const pageErrors = [], actions = [], values = new Map();
    page.on('pageerror', error => pageErrors.push(error.message));
    await page.route('**/*', route => {
      const asset = route.request().url().split('/').at(-1);
      if (!['results.js', 'results.css'].includes(asset)) return route.abort();
      return route.fulfill({ contentType: asset.endsWith('.js') ? 'application/javascript' : 'text/css',
        body: fs.readFileSync(path.join(__dirname, '../src/ui', asset), 'utf8') });
    });
    let changed, panel, host, failNextSubmit = true;
    const vscode = {
      Uri: { joinPath: (root, ...parts) => path.posix.join(root, ...parts) }, ViewColumn: { Active: 1 },
      workspace: { isTrusted: true,
        getConfiguration: () => ({ get: (key, fallback) => values.has(key) ? values.get(key) : fallback }),
        onDidChangeConfiguration: listener => { changed = listener; return { dispose() {} }; } },
      window: { showErrorMessage: message => pageErrors.push(message), createWebviewPanel() {
        let receive;
        panel = { visible: true, onDidDispose() {}, receive: message => receive(message), webview: {
          cspSource: 'https://rocketbrain.test', html: '',
          asWebviewUri: uri => `https://rocketbrain.test/${path.posix.basename(uri)}`,
          onDidReceiveMessage: listener => { receive = listener; return { dispose() {} }; },
          postMessage: message => page.evaluate(payload =>
            window.dispatchEvent(new MessageEvent('message', { data: payload })), message)
        } };
        return panel;
      } }
    };
    host = new ResultsView(vscode, { extensionUri: '/virtual/rocketbrain', subscriptions: [] },
      { editAction: async (id, message) => {
        actions.push(message);
        if (message.type === 'draftChanged') {
          const current = host.history.find(record => record.id === id);
          host.editState(id, { hasDraft: message.count > 0, draftRevision: message.draftRevision,
            ...(message.draftRevision > (current.draftRevision || 0) && !current.sessionState?.outcomeUnknown
              ? { editError: undefined } : {}) });
        } else if (message.type === 'submitChanges') {
          host.editState(id, { editResponseId: message.requestId,
            editError: failNextSubmit ? 'Simulated server conflict' : undefined });
          failNextSubmit = false;
        } else if (message.requestId) host.editState(id, { editResponseId: message.requestId });
      } });
    const id = host.begin('SELECT * FROM items', 'fixture',
      { surface: 'table', table: 'items', tableKey: 'items', sessionId: 'fixture', readOnly: false });
    const query = { page: 0, pageSize: 25, sort: [], filters: [] };
    host.finish(id, { columns: ['id', 'label'], rows: [[1, 'one']], rowCount: 1, durationMs: 1,
      browse: { ...query, pageable: true, hasPrevious: false, hasNext: false },
      edit: { table: 'items', modelId: 'items-model', rowIds: ['one'], canEdit: true,
        columns: [{ name: 'id', kind: 'integer', type: 'int', primaryKey: true },
          { name: 'label', kind: 'text', type: 'varchar(40)', editable: true, nullable: true }], query }
    }, undefined, { connected: true, autocommit: false, readOnly: false });
    host.openTablePanel(id);
    await page.exposeFunction('__postToHost', message => panel.receive(message));
    await page.evaluate(() => {
      window.acquireVsCodeApi = () => ({ postMessage: message => window.__postToHost(message),
        getState: () => undefined, setState() {} });
    });
    await page.setContent(panel.webview.html, { waitUntil: 'networkidle' });
    host.send();
    await page.locator('td[role="button"][aria-label$="column label"]').first()
      .waitFor({ state: 'visible', timeout: 5000 });
    async function edit(value) {
      await page.locator('td[role="button"][aria-label$="column label"]').first().dblclick();
      const inline = page.locator('.inline-cell-input');
      if (await inline.count()) {
        await inline.fill(value, { timeout: 5000 });
        await inline.press('Enter', { timeout: 5000 });
      } else {
        await page.locator('#cell-value').fill(value, { timeout: 5000 });
        await page.getByRole('button', { name: 'Stage Cell', exact: true }).click({ timeout: 5000 });
      }
      await page.waitForFunction(() => document.getElementById('draft-count').textContent.includes('1 staged'));
    }
    await edit('staged');
    assert.deepEqual(actions.map(action => action.type), ['draftChanged']);
    values.set('dataEditor.submitChangesImmediately', true);
    changed({ affectsConfiguration: key => key === 'rocketbrain.database.dataEditor' });
    await page.waitForFunction(() => document.getElementById('edit-status').textContent.includes('submit pending changes'));
    await edit('replaced draft');
    assert.equal(actions.filter(action => action.type === 'submitChanges').length, 0,
      'enabling immediate submission must not send a pre-existing local draft');
    await page.evaluate(() => document.getElementById('discard').click());
    await page.waitForFunction(() => document.getElementById('draft-count').textContent.includes('0 staged'));
    await edit('submit now');
    await page.waitForTimeout(100);
    const submitted = actions.filter(action => action.type === 'submitChanges');
    assert.equal(submitted.length, 1);
    assert.deepEqual(submitted[0].changes,
      { updates: [{ rowId: 'one', values: { label: { kind: 'value', text: 'submit now' } } }],
        deletes: [], inserts: [] });
    assert.equal(actions.at(-2).type, 'draftChanged', 'recovery snapshot must precede the write request');
    await page.waitForFunction(() => document.getElementById('edit-status').textContent.includes('Simulated server conflict'));
    assert.match(await page.locator('#draft-count').innerText(), /1 staged/,
      'a failed write keeps the local draft');
    await page.evaluate(() => document.getElementById('discard').click());
    await page.waitForFunction(() => document.getElementById('draft-count').textContent.includes('0 staged') &&
      !document.getElementById('edit-status').textContent.includes('Simulated server conflict'));
    await edit('submit after recovery');
    await page.waitForTimeout(100);
    const retried = actions.filter(action => action.type === 'submitChanges');
    assert.equal(retried.length, 2, 'a completed edit after an explicit discard submits again');
    assert.equal(retried[1].changes.updates[0].values.label.text, 'submit after recovery');
    assert.deepEqual(pageErrors, []);
  });
