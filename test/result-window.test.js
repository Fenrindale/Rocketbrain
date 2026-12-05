'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { ResultsView } = require('../src/results');
const { TableEditor } = require('../src/table-editor');

function harness(location = 'databaseOutput') {
  const settings = { showResultsIn: location, resultToolWindowViewMode: 'window',
    moveFocusToToolWindowInWindowMode: false };
  const handlers = new Map(), calls = [], panelMessages = [], windowMessages = [];
  let panelReceive, results, token;
  const uri = (path = '/extension') => ({ path, toString() { return `file://${path}`; } });
  const vscode = {
    Uri: { joinPath: (base, ...parts) => uri(`${base.path}/${parts.join('/')}`) },
    workspace: { isTrusted: true, getConfiguration: () => ({ get: (key, fallback) => settings[key] ?? fallback }) },
    window: { showErrorMessage: message => assert.fail(message) },
    commands: {
      registerCommand(name, handler) { handlers.set(name, handler); return { dispose() { handlers.delete(name); } }; },
      async executeCommand(name, ...args) {
        calls.push([name, ...args]);
        if (name === 'rocketbrain.desktop.resultsWindow.open') {
          token = args[0].token;
          return { script: 'https://resources.example/results.js', style: 'https://resources.example/results.css',
            cspSource: 'https://resources.example' };
        }
        if (name === 'rocketbrain.desktop.resultsWindow.postMessage') {
          windowMessages.push(structuredClone(args[0].message)); return true;
        }
        if (name === 'rocketbrain.desktop.resultsWindow.close') {
          await handlers.get('rocketbrain.results.windowClosed')(args[0]); return true;
        }
        return handlers.get(name)?.(...args);
      },
    },
  };
  results = new ResultsView(vscode, { extensionUri: uri(), subscriptions: [] }, {
    editAction(id, message) {
      if (message.type === 'draftChanged') results.editState(id,
        { hasDraft: message.count > 0, draftRevision: message.draftRevision });
    },
  });
  const panel = { visible: true, show() {}, onDidDispose() { return { dispose() {} }; }, webview: {
    cspSource: 'https://resources.example', asWebviewUri: value => value.toString(),
    postMessage: message => { panelMessages.push(structuredClone(message)); return true; },
    onDidReceiveMessage: handler => { panelReceive = handler; return { dispose() {} }; },
  } };
  results.resolveWebviewView(panel);
  return { settings, calls, results, panelMessages, windowMessages,
    readyPanel: () => panelReceive({ type: 'ready' }),
    message: (value, selectedToken = token) => handlers.get('rocketbrain.results.windowMessage')({ token: selectedToken, message: value }),
    closeByUser: () => handlers.get('rocketbrain.results.windowClosed')(token),
    get token() { return token; },
  };
}

for (const location of ['databaseOutput', 'services']) {
  test(`Window result host in ${location} keeps query focus policy and restores a grid draft`, async () => {
    const h = harness(location);
    await h.readyPanel();
    const id = h.results.begin('SELECT id FROM sample', 'fixture', { readOnly: false });
    h.results.finish(id, { columns: ['id'], rows: [[1]], rowCount: 1 });
    h.results.history[0].result.edit = { modelId: 'sample:1', table: 'sample', columns: [] };
    await h.results.show(undefined, undefined, { automatic: true });
    assert.equal(h.calls.find(call => call[0] === 'rocketbrain.desktop.resultsWindow.open')[1].focus, false);
    assert.equal(h.calls.some(call => call[0] === 'rocketbrain.results.focus'), false);
    await h.message({ type: 'ready' });
    const localDraft = { modelId: 'sample:1', lastApplied: undefined, revision: 1,
      updates: [['1', { id: 2 }]], deletes: [], inserts: [], next: 0 };
    await h.message({ type: 'draftChanged', id, modelId: 'sample:1', count: 1,
      draftRevision: 1, localDraft });
    assert.equal(h.results.history[0].hasDraft, true);
    assert.deepEqual(h.results.history[0].localDraft, localDraft);
    await h.closeByUser();
    const restored = h.panelMessages.findLast(message => message.type === 'results');
    assert.equal(restored.history[0].draftRecoveryPending, true);
    assert.deepEqual(restored.history[0].localDraft, localDraft);
    assert.equal(h.results.history[0].state, 'done');
    await h.results.show(undefined, undefined, { automatic: true });
    await h.message({ type: 'ready' });
    assert.deepEqual(h.windowMessages.findLast(message => message.type === 'results').history[0].localDraft, localDraft);
    h.settings.moveFocusToToolWindowInWindowMode = true;
    await h.results.show(undefined, undefined, { automatic: true });
    assert.equal(h.calls.findLast(call => call[0] === 'rocketbrain.desktop.resultsWindow.open')[1].focus, true);
    h.settings.resultToolWindowViewMode = 'dock-pinned';
    await h.results.onWindowModeChanged();
    assert.equal(h.results.windowView, null);
    assert.deepEqual(h.results.history[0].localDraft, localDraft);
  });
}

test('closing the result window retains a running query and its explicit cancellation', async () => {
  const h = harness();
  let cancelled = 0;
  const id = h.results.begin('SELECT SLEEP(1)', 'fixture', { cancelQuery: () => { cancelled++; } });
  await h.results.show(undefined, undefined, { automatic: true });
  await h.message({ type: 'ready' });
  await h.closeByUser();
  assert.equal(h.results.history[0].state, 'running');
  assert.equal(cancelled, 0);
  await h.results.show(undefined, undefined, { automatic: true });
  await h.message({ type: 'ready' });
  await h.message({ type: 'cancelResultQuery', id });
  assert.equal(cancelled, 1);
});

test('a last draft message from the closed Window cannot disappear during reopening', async () => {
  const h = harness();
  const id = h.results.begin('SELECT id FROM sample', 'fixture', { readOnly: false });
  h.results.finish(id, { columns: ['id'], rows: [[1]], rowCount: 1 });
  h.results.history[0].result.edit = { modelId: 'sample:1', table: 'sample', columns: [] };
  await h.results.show(undefined, undefined, { automatic: true });
  await h.message({ type: 'ready' });
  const retiredToken = h.token;
  await h.closeByUser();
  await h.results.show(undefined, undefined, { automatic: true });
  await h.message({ type: 'ready' });
  const draft = { modelId: 'sample:1', revision: 1, updates: [['1', { id: 2 }]], deletes: [], inserts: [] };
  await h.message({ type: 'draftChanged', id, modelId: 'sample:1', count: 1,
    draftRevision: 1, localDraft: draft }, retiredToken);
  assert.deepEqual(h.results.history[0].localDraft, draft);
  assert.equal(h.results.history[0].draftRecoveryPending, true);
  assert.deepEqual(h.windowMessages.findLast(message => message.type === 'results').history[0].localDraft, draft);
  await h.message({ type: 'resumeRecoveredDraft', id, modelId: 'sample:1', draftRevision: 1 });
  assert.equal(h.results.history[0].draftRecoveryPending, undefined);
  await h.message({ type: 'draftChanged', id, modelId: 'sample:1', count: 0,
    draftRevision: 2, localDraft: null }, retiredToken);
  assert.deepEqual(h.results.history[0].localDraft, draft, 'resumed drafts reject stale retired-window clears');
});

test('a retained Window draft cannot submit through an old connection after reconnect', async () => {
  const h = harness();
  const id = h.results.begin('SELECT id FROM sample', 'fixture', { readOnly: false });
  h.results.finish(id, { columns: ['id'], rows: [[1]], rowCount: 1 });
  const record = h.results.history[0];
  record.result.edit = { modelId: 'old-model', table: 'sample', columns: [] };
  await h.results.show(undefined, undefined, { automatic: true });
  await h.message({ type: 'ready' });
  await h.message({ type: 'draftChanged', id, modelId: 'old-model', count: 1, draftRevision: 1,
    localDraft: { modelId: 'old-model', revision: 1, updates: [['1', { id: 2 }]], deletes: [], inserts: [] } });
  await h.closeByUser();
  const oldDb = { getSessionState: () => ({ connected: false }) }, newDb = {};
  let current = { mysql: true, epoch: 2, db: newDb };
  const editor = new TableEditor({ results: h.results, connection: () => current,
    trusted: () => true, withSession: () => assert.fail('A stale draft reached the new database') });
  editor.contexts.set(id, { db: oldDb, epoch: 1, sessionId: 'old-session', table: 'sample' });
  await editor.handle(id, { type: 'submitChanges', modelId: 'old-model', draftRevision: 1,
    changes: { updates: [{ rowId: '1', values: { id: 2 } }], deletes: [], inserts: [] } });
  assert.match(record.editError, /inactive connection/i);
  assert.equal(record.editExpired, true);
  assert.equal(record.hasDraft, true);
  assert.equal(record.localDraft.updates[0][1].id, 2);
  await h.results.show(undefined, undefined, { automatic: true });
  await h.message({ type: 'ready' });
  await h.message({ type: 'draftChanged', id, modelId: 'replacement-model', count: 0,
    draftRevision: 0, localDraft: null });
  assert.equal(record.localDraft.modelId, 'old-model', 'a stale or unrelated model cannot erase the retained draft');
  record.localDraft = undefined;
  assert.equal(h.results.canOpenResultsWindow(), false, 'a draft without a transferable snapshot blocks host changes');
  current = { mysql: true, epoch: 3, db: {} };
});
