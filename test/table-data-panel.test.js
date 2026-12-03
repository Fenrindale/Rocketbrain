'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { ResultsView } = require('../src/results');

function surface() {
  const messages = [];
  let receive, onDispose;
  const view = {
    visible: true, reveals: 0, disposed: false,
    webview: {
      cspSource: 'https://rocketbrain.test', html: '', asWebviewUri: value => value,
      postMessage: message => { messages.push(message); return Promise.resolve(true); },
      onDidReceiveMessage: callback => { receive = callback; return { dispose() {} }; }
    },
    onDidDispose: callback => { onDispose = callback; },
    reveal() { this.reveals++; },
    dispose() { if (!this.disposed) { this.disposed = true; onDispose?.(); } },
    async receive(message) { await receive(message); },
    messages
  };
  return view;
}

test('table data owns its central panel and draft while SQL results stay in Database Output', async () => {
  const panels = [], edited = [], closed = [], panelClosed = [];
  const vscode = {
    Uri: { joinPath: (base, ...parts) => path.posix.join(base, ...parts) },
    ViewColumn: { Active: 1 },
    workspace: { isTrusted: true },
    window: { createWebviewPanel: (kind, title, column) => {
      const panel = surface(); Object.assign(panel, { kind, title, column }); panels.push(panel); return panel;
    }, showErrorMessage: error => { throw Error(error); } }
  };
  const results = new ResultsView(vscode, { extensionUri: '/extension', subscriptions: [] }, {
    editAction: async (id, message) => {
      edited.push({ id, type: message.type });
      if (message.type === 'draftChanged') results.editState(id, {
        hasDraft: message.count > 0, draftRevision: message.draftRevision
      });
    },
    resultClosed: id => closed.push(id), tablePanelClosed: record => {
      panelClosed.push(record.id);
      record.draftRecoveryPending = true;
    }
  });
  const output = surface();
  results.resolveWebviewView(output);
  await output.receive({ type: 'ready' });
  const tableId = results.begin('SELECT * FROM `people` LIMIT 200;', 'Owned DB · people',
    { surface: 'table', tableKey: 'catalog:people', table: 'people', sessionId: 'table-1' });
  results.finish(tableId, { columns: ['id', 'name'], rows: [[1, 'Ada']], edit: { modelId: 'model-1', columns: [] } });
  assert.equal(results.databaseOutput.snapshot().length, 0);
  assert.deepEqual(output.messages.filter(message => message.type === 'results').at(-1).history, []);

  const panel = results.openTablePanel(tableId);
  assert.equal(panel.kind, 'rocketbrain.tableData');
  assert.equal(panel.title, 'people');
  assert.equal(panel.column.viewColumn, 1);
  assert.match(panel.webview.html, /data-result-surface="table"/);
  await panel.receive({ type: 'ready' });
  assert.deepEqual(panel.messages.filter(message => message.type === 'results').at(-1).history.map(row => row.id), [tableId]);
  assert.equal(results.openTablePanel(tableId), panel);
  assert.equal(panel.reveals, 1);

  const queryId = results.begin('SELECT 2', 'Owned DB console', { sessionId: 'console-1' });
  results.finish(queryId, { columns: ['value'], rows: [[2]] });
  assert.deepEqual(output.messages.filter(message => message.type === 'results').at(-1).history.map(row => row.id), [queryId]);
  assert.deepEqual(panel.messages.filter(message => message.type === 'results').at(-1).history.map(row => row.id), [tableId]);
  await panel.receive({ type: 'draftChanged', id: queryId, modelId: 'model-1', count: 1, draftRevision: 1 });
  assert.deepEqual(edited, []);

  const draft = { modelId: 'model-1', updates: [['row-1', { name: { kind: 'value', text: 'Grace' } }]],
    deletes: [], inserts: [], next: 0, revision: 1 };
  panel.visible = false;
  await panel.receive({ type: 'draftChanged', id: tableId, modelId: 'model-1', count: 1, draftRevision: 1, localDraft: draft });
  assert.deepEqual(edited, [{ id: tableId, type: 'draftChanged' }]);
  assert.deepEqual(results.tableRecord('catalog:people').localDraft, draft);
  panel.dispose();
  assert.deepEqual(panelClosed, [tableId]);
  assert.equal(results.tableRecord('catalog:people').id, tableId);
  const reopened = results.openTablePanel(tableId);
  await reopened.receive({ type: 'ready' });
  assert.equal(results.tableRecord('catalog:people').draftRecoveryPending, true);
  reopened.dispose();
  const latest = results.openTablePanel(tableId);
  await latest.receive({ type: 'ready' });
  const delayed = { ...draft, revision: 2, updates: [['row-1', { name: { kind: 'value', text: 'Later' } }]] };
  await panel.receive({ type: 'draftChanged', id: tableId, modelId: 'model-1', count: 1, draftRevision: 2, localDraft: delayed });
  assert.deepEqual(results.tableRecord('catalog:people').localDraft, delayed,
    'a state message already sent by the old panel can arrive after repeated reopening');
  assert.equal(results.tableRecord('catalog:people').draftRecoveryPending, true);
  assert.deepEqual(latest.messages.filter(message => message.type === 'results').at(-1).history[0].localDraft, delayed);
  await latest.receive({ type: 'resumeRecoveredDraft', id: tableId, modelId: 'model-1', draftRevision: 2 });
  assert.equal(results.tableRecord('catalog:people').draftRecoveryPending, undefined);
  await panel.receive({ type: 'draftChanged', id: tableId, modelId: 'model-1', count: 0, draftRevision: 3 });
  assert.deepEqual(results.tableRecord('catalog:people').localDraft, delayed,
    'the retired panel cannot overwrite the draft after a new panel takes ownership');
  results.dropTableResult(tableId);
  assert.equal(latest.disposed, true);
  assert.deepEqual(panelClosed, [tableId, tableId], 'programmatic cleanup does not trigger another close action');
  assert.deepEqual(closed, [tableId]);
  assert.deepEqual(output.messages.filter(message => message.type === 'results').at(-1).history.map(row => row.id), [queryId]);
});
