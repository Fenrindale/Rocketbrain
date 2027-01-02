'use strict';

const test = require('node:test');
const { browserRuntime } = require('./helpers/browser-runtime');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ResultsView } = require('../src/results');
const { tableLayoutConnectionKey } = require('../src/db/result-layouts');
const { browseQuery } = require('../src/db/grid');

// The rows of a grid menu as text: '(row)' when disabled, 'row | shortcut', '-' for a separator, '# group' for a heading.
// Changes the result presentation with DataGrip's result toolbar: View as for Table, Tree, Text and Transpose, and the
// toolbar buttons for Chart, Show Geo Viewer and Compare Data. One record in place of the grid has no button there.
async function showResultAs(page, mode) {
  if (await page.locator('#result-view').inputValue() === mode) return;
  const toolbar = page.getByRole('navigation', { name: 'Result toolbar' });
  const press = name => toolbar.getByRole('button', { name, exact: true }).click();
  if (mode === 'chart') return press('Switch to Chart');
  if (mode === 'record') return page.locator('#result-view').evaluate(select => { select.value = 'record'; select.dispatchEvent(new Event('change')); });
  if (mode === 'map') return press('Show Geo Viewer');
  await press('View as');
  const menu = page.getByRole('menu', { name: 'View as' });
  if (mode === 'transpose') return menu.getByRole('menuitemcheckbox', { name: 'Transpose', exact: true }).click();
  return menu.getByRole('menuitemradio', { name: { grid: 'Table', tree: 'Tree', text: 'Text' }[mode], exact: true }).click();
}

function cellMenuRows(page, id = 'result-cell-menu') {
  return page.evaluate(menuId => [...document.getElementById(menuId).children].map(child => child.getAttribute('role') === 'separator'
    ? (child.textContent ? '# ' + child.textContent : '-')
    : child.tagName !== 'BUTTON' ? '* ' + child.textContent
      : `${child.disabled ? '(' : ''}${child.children[0].textContent}${child.children[1]?.textContent ? ' | ' + child.children[1].textContent : ''}${child.disabled ? ')' : ''}`), id);
}

const runtime = browserRuntime();

test('Database Output opens one live query result in an editor tab and recovers its draft on close', async () => {
  const posted = [], panels = [];
  const uri = value => ({ path: value, toString: () => value });
  const makePanel = () => {
    const panel = { visible: true, webview: {
      cspSource: 'https://webview.test', asWebviewUri: value => value.toString(),
      onDidReceiveMessage(listener) { panel.receive = listener; return { dispose() {} }; },
      postMessage(message) { panel.messages.push(message); return true; }
    }, messages: [], onDidDispose(listener) { panel.onClose = listener; },
    reveal() { panel.revealed = true; }, dispose() { panel.onClose?.(); } };
    panels.push(panel);
    return panel;
  };
  const vscode = {
    Uri: { joinPath: (base, ...parts) => uri([base.path, ...parts].join('/')) },
    ViewColumn: { Active: 1 },
    workspace: { isTrusted: true, getConfiguration: () => ({ get: (_key, fallback) => fallback }) },
    commands: { executeCommand: async (...args) => { posted.push(args); } },
    window: { createWebviewPanel: makePanel, showErrorMessage(message) { throw Error(message); } }
  };
  let host;
  host = new ResultsView(vscode, { extensionUri: uri('file:///extension'), subscriptions: [] }, {
    editAction(id, message) {
      if (message.type === 'draftChanged') host.editState(id,
        { hasDraft: message.count > 0, draftRevision: message.draftRevision });
    }
  });
  const output = makePanel();
  host.resolveWebviewView(output);
  await output.receive({ type: 'ready' });
  const id = host.begin('SELECT id FROM people', 'MySQL console');
  host.finish(id, { columns: ['id'], rows: [[1]], rowCount: 1,
    edit: { modelId: 'people-1', table: 'people', columns: [{ name: 'id' }] } });
  const inline = makePanel();
  inline.inlineResultId = id;
  inline.inlineVisible = inline.inlineReady = true;
  host.inlineViews.set(id, inline);
  host.inlineView = host.view = inline;
  host.viewReady = true;
  host.bindWebviewMessages(inline);
  await inline.receive({ type: 'openResultInEditor', id, draftCount: 1, draftRevision: 1 });
  assert.equal(panels.length, 2, 'an inline local edit cannot leave its webview before the draft message arrives');
  await inline.receive({ type: 'openResultInEditor', id, draftCount: 0, draftRevision: 0 });
  const detached = panels[2];
  assert.equal(host.queryPanels.get(id).panel, detached);
  assert.deepEqual(output.messages.findLast(message => message.type === 'results').visibleResultIds, []);
  await detached.receive({ type: 'ready' });
  assert.deepEqual(detached.messages.findLast(message => message.type === 'results').visibleResultIds, [id]);
  await output.receive({ type: 'closeResult', id });
  assert.equal(host.hasResult(id), true, 'the hidden Output surface cannot close the editor-owned result');
  const draft = { modelId: 'people-1', revision: 1, updates: [['row-1', { id: 2 }]], deletes: [], inserts: [] };
  await detached.receive({ type: 'draftChanged', id, modelId: 'people-1', count: 1,
    draftRevision: 1, localDraft: draft });
  assert.equal(host.history.find(item => item.id === id).hasDraft, true);
  detached.dispose();
  assert.equal(host.queryPanels.has(id), false);
  assert.equal(host.history.find(item => item.id === id).draftRecoveryPending, true);
  assert.deepEqual(output.messages.findLast(message => message.type === 'results').visibleResultIds, undefined);
  assert.deepEqual(host.history.find(item => item.id === id).localDraft, draft);
  const lastDraft = { ...draft, revision: 2, updates: [['row-1', { id: 3 }]] };
  await detached.receive({ type: 'draftChanged', id, modelId: 'people-1', count: 1,
    draftRevision: 2, localDraft: lastDraft });
  assert.deepEqual(host.history.find(item => item.id === id).localDraft, lastDraft,
    'a final draft message from the closing editor is retained for recovery');
  host.releaseAllRetiredQueryPanels(id);
});

test('Full-Text Search… in the menu of a grid is for the data source of the grid, not for the row that is chosen in Database Explorer', async () => {
  const ran = [], uri = value => ({ path: value, toString: () => value }), page = { visible: true, onDidDispose() {}, webview: { cspSource: 'https://webview.test', asWebviewUri: value => value.toString(),
    onDidReceiveMessage(listener) { page.receive = listener; return { dispose() {} }; }, postMessage: () => true } };
  const vscode = { Uri: { joinPath: (base, ...parts) => uri([base.path, ...parts].join('/')) }, ViewColumn: { Active: 1 }, workspace: { isTrusted: true, getConfiguration: () => ({ get: (_key, fallback) => fallback }) },
    commands: { executeCommand: async (...args) => { ran.push(args); } }, window: { showErrorMessage(message) { throw Error(message); } } };
  const host = new ResultsView(vscode, { extensionUri: uri('file:///extension'), subscriptions: [] }); host.resolveWebviewView(page); await page.receive({ type: 'ready' });
  const id = host.begin('SELECT id FROM people', 'MySQL console'); host.finish(id, { columns: ['id'], rows: [[1]], rowCount: 1 }); ran.length = 0;
  await page.receive({ type: 'searchRows', id }); assert.deepEqual(ran.filter(([command]) => command === 'rocketbrain.db.searchRows'), [['rocketbrain.db.searchRows', 'editor']]);
});

test('Closing an editable result tab accepts its first delayed draft and releases retired listeners', async () => {
  const uri = value => ({ path: value, toString: () => value });
  const panels = [];
  let disposedListeners = 0;
  const makePanel = () => {
    const panel = { visible: true, webview: {
      cspSource: 'https://webview.test', asWebviewUri: value => value.toString(),
      onDidReceiveMessage(listener) { panel.receive = listener; return { dispose() { disposedListeners++; } }; },
      postMessage() { return true; }
    }, onDidDispose(listener) { panel.onClose = listener; },
    dispose() { panel.onClose?.(); } };
    panels.push(panel);
    return panel;
  };
  const vscode = {
    Uri: { joinPath: (base, ...parts) => uri([base.path, ...parts].join('/')) },
    ViewColumn: { Active: 1 },
    workspace: { isTrusted: true, getConfiguration: () => ({ get: (_key, fallback) => fallback }) },
    commands: { executeCommand: async () => {} },
    window: { createWebviewPanel: makePanel, showErrorMessage(message) { throw Error(message); } }
  };
  let host;
  host = new ResultsView(vscode, { extensionUri: uri('file:///extension'), subscriptions: [] }, {
    editAction(id, message) {
      if (message.type === 'draftChanged') host.editState(id,
        { hasDraft: message.count > 0, draftRevision: message.draftRevision });
    }
  });
  const output = makePanel();
  host.resolveWebviewView(output);
  await output.receive({ type: 'ready' });
  const id = host.begin('SELECT id FROM people', 'MySQL console');
  host.finish(id, { columns: ['id'], rows: [[1]], rowCount: 1,
    edit: { modelId: 'people-1', table: 'people', canEdit: true, columns: [{ name: 'id' }] } });
  host.editState(id, { readOnly: false });
  await output.receive({ type: 'openResultInEditor', id, draftCount: 0, draftRevision: 0 });
  const detached = panels[1];
  await detached.receive({ type: 'ready' });
  detached.dispose();
  const record = host.history.find(item => item.id === id);
  assert.equal(record.draftRecoveryPending, true, 'closing waits for a queued final draft message');
  assert.equal(host.retiredQueryPanels.get(id).has(detached), true);
  const draft = { modelId: 'people-1', revision: 1, updates: [['row-1', { id: 2 }]], deletes: [], inserts: [] };
  await detached.receive({ type: 'draftChanged', id, modelId: 'people-1', count: 1,
    draftRevision: 1, localDraft: draft });
  assert.deepEqual(record.localDraft, draft);
  assert.equal(record.hasDraft, true);
  host.expireRetiredQueryPanel(id, detached);
  assert.equal(host.retiredQueryPanels.has(id), false);
  assert.equal(disposedListeners, 1, 'the disposed result listener is released');
  assert.equal(record.draftRecoveryPending, true, 'the recovered edit still requires explicit resume or discard');

  const second = host.begin('SELECT id FROM people', 'MySQL console');
  host.finish(second, { columns: ['id'], rows: [[2]], rowCount: 1,
    edit: { modelId: 'people-2', table: 'people', canEdit: true, columns: [{ name: 'id' }] } });
  host.editState(second, { readOnly: false });
  await output.receive({ type: 'openResultInEditor', id: second, draftCount: 0, draftRevision: 0 });
  const clean = panels[2];
  await clean.receive({ type: 'ready' });
  clean.dispose();
  const cleanRecord = host.history.find(item => item.id === second);
  assert.equal(cleanRecord.draftRecoveryPending, true);
  host.expireRetiredQueryPanel(second, clean);
  assert.equal(cleanRecord.draftRecoveryPending, undefined, 'a clean tab becomes usable when the grace window ends');
  assert.equal(host.retiredQueryPanels.has(second), false);
  assert.equal(disposedListeners, 2);

  const third = host.begin('SELECT id FROM people', 'MySQL console');
  host.finish(third, { columns: ['id'], rows: [[3]], rowCount: 1 });
  await output.receive({ type: 'openResultInEditor', id: third, draftCount: 0, draftRevision: 0 });
  const closed = panels[3];
  await closed.receive({ type: 'ready' });
  await closed.receive({ type: 'closeResult', id: third });
  assert.equal(host.hasResult(third), false);
  assert.equal(host.queryPanels.has(third), false);
  assert.equal(disposedListeners, 3, 'closing the result also releases its panel listener');
});

test('Editor result bridge retains a separate grid per SQL result and blocks location changes with drafts', async () => {
  let location = 'editor', active = 'file:///one.sql', sqlChanged;
  const calls = [], copiedPlans = [], openedPlans = [], handlers = new Map();
  const uri = value => ({ path: value, toString: () => value });
  const vscode = {
    Uri: { joinPath: (base, ...parts) => uri([base.path, ...parts].join('/')) },
    window: { get activeTextEditor() { return { document: { uri: uri(active) } }; } },
    env: { clipboard: { writeText: text => copiedPlans.push(text) } },
    workspace: { isTrusted: true,
      onDidChangeTextDocument(handler) { sqlChanged = handler; return { dispose() {} }; },
      getConfiguration: () => ({ get(key, fallback) {
      if (key === 'showResultsIn') return location;
      if (key === 'openResultsInNewTab') return false;
      return fallback;
    }, update(key, value) { if (key === 'showResultsIn') location = value; } }) },
    commands: { registerCommand(id, handler) { handlers.set(id, handler); return { dispose() {} }; },
      async executeCommand(id, value) {
        calls.push([id, value]);
        if (id === 'rocketbrain.desktop.inlineResults.open') return {
          script: 'https://webview.test/results.js', style: 'https://webview.test/results.css',
          cspSource: "'self' https://webview.test" };
        return true;
      } },
  };
  const host = new ResultsView(vscode, { extensionUri: uri('file:///extension'), subscriptions: [],
    workspaceState: { get() {} } });
  const query = (name, sql) => {
    const id = host.begin(sql, name, { sessionId: name, queryEditor: { uri: active, afterLineNumber: 2 } });
    host.finish(id, { columns: ['value'], rows: [[id]], rowCount: 1 });
    return id;
  };
  const first = query('one', 'SELECT 1');
  assert.equal(await host.show({ uri: active, afterLineNumber: 2 }), undefined);
  await handlers.get('rocketbrain.results.inlineMessage')({ token: host.inlineToken, message: { type: 'ready' } });
  assert.equal(calls.filter(([id]) => id === 'rocketbrain.desktop.inlineResults.setHtml').length, 1);
  const panelMessages = [];
  const panel = { visible: true, show() {}, onDidDispose() {}, webview: {
    cspSource: 'https://webview.test', asWebviewUri: value => value.toString(),
    onDidReceiveMessage(listener) { panel.receive = listener; return { dispose() {} }; },
    postMessage(message) { panelMessages.push(message); return true; }
  } };
  host.resolveWebviewView(panel);
  await panel.receive({ type: 'ready' });
  host.editState(first, { hasDraft: true });
  const secondUri = 'file:///two.sql';
  active = secondUri;
  const second = query('two', 'SELECT 2');
  assert.equal(panelMessages.findLast(message => message.type === 'databaseOutput')?.entries.at(-1)?.id, second,
    'Database Output keeps receiving the execution log while the grid is in Editor');
  assert.equal(panelMessages.findLast(message => message.type === 'results')?.outputOnly, true,
    'the visible Database Output panel is log-only while Editor owns the editable grid');
  host.queryPlans.push({ id: 'plan-two', raw: 'PLAN TWO' });
  host.openQueryPlanDiagram = async id => openedPlans.push(id);
  await panel.receive({ type: 'copyDatabasePlan', id: 'plan-two' });
  await panel.receive({ type: 'openDatabasePlanDiagram', id: 'plan-two' });
  await panel.receive({ type: 'manageDatabaseSessions' });
  assert.deepEqual(copiedPlans, ['PLAN TWO']);
  assert.deepEqual(openedPlans, ['plan-two']);
  assert.ok(calls.some(([id]) => id === 'rocketbrain.manageSessions'));
  await panel.receive({ type: 'reviewChanges', id: second });
  await panel.receive({ type: 'closeResult', id: second });
  assert.equal(host.hasResult(second), true, 'an inactive Output panel cannot mutate results');
  await host.focusDatabaseOutput();
  assert.equal(host.view, host.inlineView, 'Alt+8 keeps the inline grid authoritative');
  assert.equal(host.inlineVisible, true, 'the inline draft is not hidden by Database Output');
  assert.equal(host.history.find(item => item.id === first).hasDraft, true);
  assert.ok(panelMessages.some(message => message.type === 'focusDatabaseOutput'));
  await panel.receive({ type: 'clearDatabaseOutput' });
  assert.equal(host.databaseOutput.snapshot().length, 0, 'the visible panel can clear its log directly');
  host.followQueryEditor({ document: { uri: uri(secondUri) } });
  await new Promise(resolve => setImmediate(resolve));
  await handlers.get('rocketbrain.results.inlineMessage')({ token: host.inlineToken, resultId: second,
    message: { type: 'ready' } });
  const snapshots = calls.filter(([id, payload]) => id === 'rocketbrain.desktop.inlineResults.postMessage' &&
    payload?.message?.type === 'results').map(([, payload]) => payload);
  assert.deepEqual(snapshots.at(-1).message.history.map(item => item.id), [first, second],
    'the webview retains both records so it does not prune a draft for the hidden file');
  assert.deepEqual(snapshots.at(-1).message.visibleResultIds, [second]);
  assert.equal(snapshots.at(-1).resultId, second);
  assert.equal(calls.filter(([id]) => id === 'rocketbrain.desktop.inlineResults.setHtml').length, 2,
    'switching files creates a separate grid while retaining the first grid and its local edit state');
  sqlChanged({ document: { uri: uri(secondUri) }, contentChanges: [{
    range: { start: { line: 0 }, end: { line: 0 } }, text: '\n' }] });
  assert.equal(host.queryEditors.get(host.history.find(item => item.id === second)).afterLineNumber, 3,
    'an inserted line above the SQL updates its retained inline anchor');
  assert.equal(host.canChangeLocation('services'), false);
  assert.equal(host.canChangeLocation('databaseOutput'), false);
  assert.equal(host.canChangeLocation('editor'), true);
  assert.equal(host.history.find(item => item.id === first).hasDraft, true);
  await handlers.get('rocketbrain.results.inlineMessage')({ token: 'untrusted',
    message: { type: 'closeResult', id: second } });
  assert.equal(host.hasResult(second), true, 'a command caller without the current webview token cannot forge a grid action');
  location = 'services'; host.onResultsLocationChanged();
  assert.equal(location, 'editor', 'a direct setting edit is reverted while a draft is held in the inline webview');
  await handlers.get('rocketbrain.results.inlineMessage')({ token: host.inlineToken,
    message: { type: 'closeResult', id: second } });
  assert.equal(host.hasResult(second), false, 'the inline Close Result action closes its selected tab');
  assert.equal(host.history.find(item => item.id === first).hasDraft, true,
    'closing another file result keeps its staged draft');
  assert.ok(calls.some(([id]) => id === 'rocketbrain.desktop.inlineResults.hide'),
    'closing the last result in the active file removes its inline zone');
});

test('Editor stacks two statement results in one SQL file without sharing drafts or message authority', async () => {
  const calls = [], handlers = new Map();
  const uri = value => ({ path: value, toString: () => value });
  const vscode = {
    Uri: { joinPath: (base, ...parts) => uri([base.path, ...parts].join('/')) },
    window: { activeTextEditor: { document: { uri: uri('file:///stack.sql') } } },
    workspace: { isTrusted: true, getConfiguration: () => ({ get(key, fallback) {
      if (key === 'showResultsIn') return 'editor';
      if (key === 'openResultsInNewTab') return false;
      return fallback;
    } }) },
    commands: { registerCommand(id, handler) { handlers.set(id, handler); return { dispose() {} }; },
      async executeCommand(id, value) {
        calls.push([id, value]);
        if (id === 'rocketbrain.desktop.inlineResults.open') return {
          script: 'https://webview.test/results.js', style: 'https://webview.test/results.css',
          cspSource: "'self' https://webview.test" };
        return true;
      } },
  };
  const host = new ResultsView(vscode, { extensionUri: uri('file:///extension'), subscriptions: [],
    workspaceState: { get() {} } });
  host.resultsLocation();
  const run = (sql, afterLineNumber) => {
    const owner = { uri: 'file:///stack.sql', afterLineNumber };
    const id = host.begin(sql, 'MySQL console', { sessionId: 'same-session', queryEditor: owner });
    host.finish(id, { columns: ['value'], rows: [[id]], rowCount: 1 });
    return { id, owner };
  };
  const first = run('SELECT 1', 2);
  await host.show(first.owner, first.id);
  await handlers.get('rocketbrain.results.inlineMessage')({ token: host.inlineToken, resultId: first.id,
    message: { type: 'ready' } });
  const second = run('SELECT 2', 5);
  assert.deepEqual(host.history.map(item => item.id), [first.id, second.id],
    'a different SQL statement retains the preceding result even when tab reuse is enabled');
  await host.show(second.owner, second.id);
  await handlers.get('rocketbrain.results.inlineMessage')({ token: host.inlineToken, resultId: second.id,
    message: { type: 'ready' } });
  const opens = calls.filter(([id]) => id === 'rocketbrain.desktop.inlineResults.open').map(([, value]) => value);
  assert.deepEqual(opens.map(value => [value.resultId, value.afterLineNumber]), [[first.id, 2], [second.id, 5]]);
  const snapshots = calls.filter(([id, value]) => id === 'rocketbrain.desktop.inlineResults.postMessage' &&
    value?.message?.type === 'results').map(([, value]) => value);
  assert.deepEqual(snapshots.findLast(value => value.resultId === first.id)?.message.visibleResultIds, [first.id]);
  assert.deepEqual(snapshots.findLast(value => value.resultId === second.id)?.message.visibleResultIds, [second.id]);
  host.editState(first.id, { hasDraft: true });
  await handlers.get('rocketbrain.results.inlineMessage')({ token: host.inlineToken, resultId: first.id,
    message: { type: 'selectResult', id: first.id } });
  assert.equal(host.selectedResultId, first.id, 'clicking the first grid selects its own result');
  await handlers.get('rocketbrain.results.inlineMessage')({ token: host.inlineToken, resultId: first.id,
    message: { type: 'closeResult', id: second.id } });
  assert.equal(host.hasResult(second.id), true, 'one grid cannot close another grid through a forged result id');
  await handlers.get('rocketbrain.results.inlineMessage')({ token: host.inlineToken, resultId: second.id,
    message: { type: 'closeResult', id: second.id } });
  assert.equal(host.hasResult(second.id), false);
  assert.equal(host.history.find(item => item.id === first.id).hasDraft, true);
  assert.ok(host.inlineViews.has(first.id));
  assert.equal(host.inlineViews.has(second.id), false);
  assert.ok(calls.some(([id, value]) => id === 'rocketbrain.desktop.inlineResults.dispose' && value === second.id));
});

test('per-file In-Editor Results toggles independently and retains another SQL file draft', async () => {
  const values = new Map(), calls = [];
  let globalLocation = 'databaseOutput', active = 'file:///first.sql';
  const uri = value => ({ path: value, toString: () => value });
  const workspaceState = {
    get(key, fallback) { return values.get(key) ?? fallback; },
    async update(key, value) { values.set(key, value); }
  };
  const vscode = {
    Uri: { joinPath: (base, ...parts) => uri([base.path, ...parts].join('/')) },
    window: { get activeTextEditor() { return { document: { uri: uri(active) } }; } },
    workspace: { isTrusted: true, getConfiguration: () => ({ get(key, fallback) {
      return key === 'showResultsIn' ? globalLocation : fallback;
    } }) },
    commands: { registerCommand() { return { dispose() {} }; }, async executeCommand(id, value) {
      calls.push([id, value]);
      if (id === 'rocketbrain.desktop.inlineResults.open') return {
        script: 'https://webview.test/results.js', style: 'https://webview.test/results.css',
        cspSource: "'self' https://webview.test" };
      return true;
    } }
  };
  const context = () => ({ extensionUri: uri('file:///extension'), subscriptions: [], workspaceState });
  const host = new ResultsView(vscode, context());
  const run = (name, sql) => {
    const id = host.begin(sql, name, { sessionId: name, queryEditor: { uri: active, afterLineNumber: 2 } });
    host.finish(id, { columns: ['value'], rows: [[name]], rowCount: 1 });
    return id;
  };
  const first = run('first', 'SELECT 1');
  assert.equal(host.resultsLocation(active), 'databaseOutput');
  await host.setInEditorForFile(active, true);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(host.resultsLocation(active), 'editor');
  assert.ok(host.inlineViews.has(first));
  host.editState(first, { hasDraft: true });

  active = 'file:///second.sql';
  host.followQueryEditor(vscode.window.activeTextEditor);
  assert.equal(host.resultsLocation(active), 'databaseOutput');
  const second = run('second', 'SELECT 2');
  await host.setInEditorForFile(active, true);
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(host.inlineViews.has(second));
  host.editState(second, { hasDraft: true });
  assert.equal(host.history.find(item => item.id === first).hasDraft, true);
  await assert.rejects(host.setInEditorForFile(active, false), /pending result changes/);
  host.editState(second, { hasDraft: false });
  await host.setInEditorForFile(active, false);
  assert.equal(host.resultsLocation(active), 'databaseOutput');
  assert.equal(host.inlineViews.get(second).inlineVisible, false);
  assert.ok(calls.some(([id]) => id === 'rocketbrain.desktop.inlineResults.hide'));
  const panelMessages = [];
  host.panelView = { webview: { postMessage(message) { panelMessages.push(message); } } };
  host.send();
  assert.deepEqual(panelMessages.at(-1).visibleResultIds, [second],
    'the ordinary tool window cannot act on an inline grid draft from another file');

  host.editState(second, { hasDraft: true });
  active = 'file:///third.sql';
  await assert.rejects(host.setInEditorForFile(active, true), /tool window/,
    'a retained but disabled inline view must not let another file hide its panel draft');
  assert.equal(host.resultsLocation(active), 'databaseOutput');
  host.editState(second, { hasDraft: false });

  active = 'file:///first.sql';
  host.followQueryEditor(vscode.window.activeTextEditor);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(host.resultsLocation(active), 'editor');
  assert.equal(host.history.find(item => item.id === first).hasDraft, true);
  assert.ok(host.inlineViews.get(first).inlineVisible);
  await assert.rejects(host.setInEditorForFile(active, false), /pending result changes/);
  const reopened = new ResultsView(vscode, context());
  assert.equal(reopened.resultsLocation('file:///first.sql'), 'editor');
  assert.equal(reopened.resultsLocation('file:///second.sql'), 'databaseOutput');

  globalLocation = 'editor';
  const globallyInline = new ResultsView(vscode, context());
  await globallyInline.setInEditorForFile('file:///third.sql', false);
  assert.equal(globallyInline.resultsLocation('file:///third.sql'), 'databaseOutput');
  assert.equal(globallyInline.resultsLocation('file:///fourth.sql'), 'editor');
  await globallyInline.setInEditorForFile('file:///third.sql', true);
  assert.equal(globallyInline.fileResultsLocations.has('file:///third.sql'), false,
    'returning to the global default removes the per-file override');

  globalLocation = 'databaseOutput';
  active = 'file:///tool-window.sql';
  const toolWindow = new ResultsView(vscode, context());
  const toolResult = toolWindow.begin('SELECT 3', 'tool window', { sessionId: 'tool-window',
    queryEditor: { uri: active, afterLineNumber: 2 } });
  toolWindow.finish(toolResult, { columns: ['value'], rows: [[3]], rowCount: 1 });
  toolWindow.editState(toolResult, { hasDraft: true });
  toolWindow.panelView = { webview: { postMessage() {} } };
  active = 'file:///new-file.sql';
  await assert.rejects(toolWindow.setInEditorForFile(active, true), /tool window/,
    'a panel draft cannot be hidden by another file enabling its first inline grid');
  assert.equal(toolWindow.resultsLocation(active), 'databaseOutput');
});

test('inline grid keeps a staged row while another SQL file and Output are shown',
  { skip: runtime.skip, timeout: 15000 }, async t => {
    const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
    t.after(() => browser.close());
    const page = await browser.newPage();
    await page.route('**/*', async route => {
      const name = path.posix.basename(new URL(route.request().url()).pathname);
      if (name !== 'results.js' && name !== 'results.css') return route.abort();
      await route.fulfill({ status: 200, contentType: name.endsWith('.js') ? 'application/javascript' : 'text/css',
        body: fs.readFileSync(path.join(__dirname, '../src/ui', name), 'utf8') });
    });
    const host = new ResultsView({ Uri: { joinPath: (base, ...parts) => path.posix.join(base, ...parts) } },
      { extensionUri: '/virtual', subscriptions: [] });
    const view = { webview: { cspSource: 'https://rocketbrain.test',
      asWebviewUri: value => `https://rocketbrain.test/assets/${path.posix.basename(value)}` } };
    host.buildWebview(view, 'inline');
    await page.evaluate(() => {
      window.__sent = [];
      window.acquireVsCodeApi = () => ({ postMessage: value => window.__sent.push(value) });
    });
    await page.setContent(view.webview.html, { waitUntil: 'networkidle' });
    const first = { id: 1, sql: 'SELECT id, label FROM one', source: 'one', state: 'done', readOnly: false,
      result: { columns: ['id', 'label'], rows: [[1, 'before']], rowCount: 1,
        state: { connected: true, readOnly: false, autocommit: false },
        edit: { modelId: 'one-model', table: 'one', canEdit: true, rowIds: ['row-one'],
          columns: [{ name: 'id', type: 'int', editable: false },
            { name: 'label', type: 'varchar(40)', editable: true }] } } };
    const second = { id: 2, sql: 'SELECT 2', source: 'two', state: 'done', readOnly: true,
      result: { columns: ['value'], rows: [[2]], rowCount: 1 } };
    const send = (visibleResultIds, outputOnly = false) => page.evaluate(payload =>
      window.dispatchEvent(new MessageEvent('message', { data: payload })),
      { type: 'results', history: [first, second], visibleResultIds,
        selectedResultId: visibleResultIds[0], outputOnly });
    await send([1]);
    await page.locator('#add-row').click();
    await page.waitForFunction(() => window.__sent.some(message => message.type === 'draftChanged' && message.id === 1 && message.count === 1));
    assert.match(await page.locator('#draft-count').textContent(), /1 staged row changes/);
    await send([2]);
    assert.equal(await page.locator('#query-result-1').count(), 0);
    assert.equal(await page.locator('#query-result-2').count(), 1);
    await send([1], true);
    assert.equal(await page.locator('#add-row').isVisible(), false, 'Database Output is log-only in Editor mode');
    await send([1]);
    assert.match(await page.locator('#draft-count').textContent(), /1 staged row changes/,
      'the staged edit survives a different file and the separate Output pane');
  });

test('Editor defers its first inline grid while an unanchored panel result owns a draft', async () => {
  let panelReady;
  const commands = [];
  const uri = value => ({ path: value, toString: () => value });
  const vscode = {
    Uri: { joinPath: (base, ...parts) => uri([base.path, ...parts].join('/')) },
    workspace: { getConfiguration: () => ({ get: (key, fallback) =>
      key === 'showResultsIn' ? 'editor' : fallback }) },
    window: { activeTextEditor: { document: { uri: uri('file:///other.sql') } } },
    commands: { async executeCommand(id) {
      commands.push(id);
      if (id === 'rocketbrain.desktop.inlineResults.open') return {
        script: 'https://webview.test/results.js', style: 'https://webview.test/results.css',
        cspSource: "'self' https://webview.test" };
      return true;
    } }
  };
  const host = new ResultsView(vscode, { extensionUri: uri('file:///extension'), subscriptions: [],
    workspaceState: { get() {} } });
  const panel = { visible: true, show() {}, onDidDispose() {}, webview: {
    cspSource: 'https://webview.test', asWebviewUri: value => value.toString(),
    onDidReceiveMessage(handler) { panelReady = handler; return { dispose() {} }; },
    postMessage() { return true; }
  } };
  host.resolveWebviewView(panel);
  await panelReady({ type: 'ready' });
  await host.show();
  const first = host.begin('SELECT id FROM writable_table', 'writable console', {
    readOnly: false, queryEditor: { uri: 'file:///original.sql' }, sessionId: 'writable' });
  host.finish(first, { columns: ['id'], rows: [[1]], edit: { modelId: 'writable-result' } });
  host.editState(first, { hasDraft: true });
  const anchor = { uri: 'file:///other.sql', afterLineNumber: 2 };
  const second = host.begin('SELECT 2', 'read-only console', { queryEditor: anchor, sessionId: 'read-only' });
  host.finish(second, { columns: ['value'], rows: [[2]] });
  await host.show(anchor);
  assert.equal(host.inlineView, null, 'the second query cannot replace the panel webview that owns a draft');
  assert.equal(host.view, panel);
  assert.equal(host.history.find(item => item.id === first).hasDraft, true);
  assert.equal(commands.filter(id => id === 'rocketbrain.desktop.inlineResults.open').length, 0);
  const retained = host.history.find(item => item.id === first);
  retained.readOnly = true;
  host.editState(first, { hasDraft: false });
  await host.show(anchor);
  assert.ok(host.inlineView, 'Editor can become active after the panel result is no longer protected');
  assert.equal(commands.filter(id => id === 'rocketbrain.desktop.inlineResults.open').length, 1);
});

test('a newly running anchored query can create its first Editor grid while Output is already open', async () => {
  const calls = [];
  const uri = value => ({ path: value, toString: () => value });
  const vscode = {
    Uri: { joinPath: (base, ...parts) => uri([base.path, ...parts].join('/')) },
    window: { activeTextEditor: { document: { uri: uri('file:///console.sql') } } },
    workspace: { getConfiguration: () => ({ get: (key, fallback) =>
      key === 'showResultsIn' ? 'editor' : fallback }) },
    commands: { async executeCommand(id, request) { calls.push([id, request]);
      if (id === 'rocketbrain.desktop.inlineResults.open') return {
        script: 'https://webview.test/results.js', style: 'https://webview.test/results.css',
        cspSource: "'self' https://webview.test" };
      return true;
    } },
  };
  const host = new ResultsView(vscode, { extensionUri: uri('file:///extension'), subscriptions: [],
    workspaceState: { get() {} } });
  const panel = { visible: true, show() {}, onDidDispose() {}, webview: {
    cspSource: 'https://webview.test', asWebviewUri: value => value.toString(),
    onDidReceiveMessage() { return { dispose() {} }; }, postMessage() { return true; }
  } };
  host.resolveWebviewView(panel);
  const anchor = { uri: 'file:///console.sql', afterLineNumber: 2 };
  const id = host.begin('SELECT 1', 'MySQL console', { queryEditor: anchor, sessionId: 'console' });
  assert.equal(host.history.find(item => item.id === id).state, 'running');
  await host.show(anchor, id);
  assert.ok(host.inlineViews.has(id), 'the new running record does not count as a pre-existing panel draft');
  assert.ok(calls.some(([name, value]) => name === 'rocketbrain.desktop.inlineResults.open' && value.resultId === id));
});

test('DataGrip query result setting reuses an unpinned tab per SQL editor and session', () => {
  let newTabs = false;
  const closed = [];
  const vscode = { workspace: { getConfiguration(section) {
    assert.ok(['rocketbrain.database', 'rocketbrain.editor'].includes(section), section);
    return { get(key, fallback) {
      if (key === 'activateOutputOnlyForSelectedFile') return true;
      if (key === 'showResultsIn') return 'databaseOutput';
      if (key.startsWith('dataEditor.') || key.startsWith('documentation') || key === 'csvFormats') return fallback;
      assert.equal(key, 'openResultsInNewTab'); return newTabs ?? fallback;
    } };
  } } };
  const host = new ResultsView(vscode, { subscriptions: [] }, { resultClosed: id => closed.push(id) });
  const editor = { uri: 'file:///console.sql' };
  const otherEditor = { uri: 'file:///other.sql' };
  const result = value => ({ columns: ['v'], rows: [[value]], rowCount: 1, durationMs: 1 });
  const run = (sql, options = {}) => {
    const id = host.begin(sql, 'MySQL console', { queryEditor: editor, sessionId: 'session-a', ...options });
    host.finish(id, result(id));
    return id;
  };

  const first = run('SELECT 1');
  const second = run('SELECT 2');
  assert.deepEqual(host.history.map(item => item.id), [second]);
  assert.deepEqual(closed, [first]);
  assert.equal(host.activeResult().id, second);
  assert.equal(host.databaseOutput.snapshot().length, 2, 'execution output is retained independently of result tabs');

  host.setResultTab(second, { pinned: true });
  const third = run('SELECT 3');
  const fourth = run('SELECT 4');
  assert.deepEqual(host.history.map(item => item.id), [second, fourth]);
  assert.deepEqual(closed, [first, third]);
  assert.equal(host.history[0].tabPinned, true);

  const other = run('SELECT 5', { queryEditor: otherEditor });
  assert.deepEqual(host.history.map(item => item.id), [second, fourth, other]);
  const otherSession = run('SELECT 6', { sessionId: 'session-b' });
  assert.deepEqual(host.history.map(item => item.id), [second, fourth, other, otherSession]);

  newTabs = true;
  const separated = run('SELECT 7');
  assert.deepEqual(host.history.map(item => item.id), [second, fourth, other, otherSession, separated]);
  newTabs = false;
  const write = run('UPDATE t SET v = 8');
  assert.ok(host.hasResult(separated), 'a write statement does not replace a SELECT result');
  assert.ok(host.hasResult(write));
});

test('the statements of one run keep a tab each, and the next run takes them over', () => {
  const host = new ResultsView({ workspace: { getConfiguration: () => ({ get: () => false }) } }, { subscriptions: [] });
  const query = (sql, run, more) => { const id = host.begin(sql, 'fixture', { queryEditor: { uri: 'file:///query.sql' }, sessionId: 'session-a', run, ...more }); host.finish(id, { columns: ['v'], rows: [[1]], rowCount: 1, durationMs: 1 }); return id; };
  const ids = () => host.history.map(item => item.id), one = {}, two = {}, three = {}, four = {};
  const first = [1, 2, 3].map(n => query('SELECT ' + n, one)); assert.deepEqual(ids(), first);
  const second = [1, 2, 3].map(n => query('SELECT ' + n, two)); assert.deepEqual(ids(), second, 'the same run again has as many tabs as before');
  const single = query('SELECT 4', three); assert.deepEqual(ids(), [second[1], second[2], single]);
  const longer = [5, 6].map(n => query('SELECT ' + n, four)); assert.deepEqual(ids(), [second[2], ...longer], 'the tab of the last run goes first, then those before it');
  host.setResultTab(longer[0], { pinned: true }); const fresh = query('SELECT 7', {}); assert.deepEqual(ids(), [second[2], longer[0], fresh]);
});

test('a run of many statements keeps all its tabs', () => {
  const host = new ResultsView({ workspace: { getConfiguration: () => ({ get: () => false }) } }, { subscriptions: [] }), run = {};
  const list = Array.from({ length: 24 }, (_, n) => { const id = host.begin('SELECT ' + n, 'fixture', { queryEditor: { uri: 'file:///query.sql' }, sessionId: 'session-a', run }); host.finish(id, { columns: ['v'], rows: [[n]], rowCount: 1, durationMs: 1 }); return id; });
  assert.deepEqual(host.history.map(item => item.id), list);
});

test('query result reuse keeps table previews, script captures, and drafts separate', () => {
  const host = new ResultsView({ workspace: { getConfiguration: () => ({ get: () => false }) } },
    { subscriptions: [] });
  const options = { queryEditor: { uri: 'file:///query.sql' }, sessionId: 'session-a' };
  const result = { columns: ['v'], rows: [[1]], rowCount: 1, durationMs: 1 };
  const table = host.begin('SELECT * FROM t', 'fixture', { ...options, table: 't' });
  host.finish(table, { ...result, edit: { modelId: 'table-model' } });
  const script = host.begin('SELECT 2', 'fixture', { ...options,
    scriptCapture: { resultId: 100, index: 0 } });
  host.finish(script, result);
  const draft = host.begin('SELECT 3', 'fixture', options);
  host.finish(draft, result);
  host.editState(draft, { hasDraft: true });
  const next = host.begin('SELECT 4', 'fixture', options);
  assert.deepEqual(host.history.map(item => item.id), [table, script, draft, next]);
});

test('query cancellation is one-shot and belongs to the selected running result in the current trusted view', async () => {
  const calls = [], messages = [];
  const vscode = {
    Uri: { joinPath: (...parts) => path.posix.join(...parts) },
    workspace: { isTrusted: true },
    window: { showErrorMessage: message => assert.fail(message) }
  };
  const host = new ResultsView(vscode, { extensionUri: '/virtual', subscriptions: [] });
  function resolve() {
    const view = { visible: true, onDidDispose() {}, webview: {
      cspSource: 'https://rocketbrain.test', asWebviewUri: uri => uri,
      postMessage: message => messages.push(structuredClone(message)),
      onDidReceiveMessage: handler => { view.receive = handler; return { dispose() {} }; }
    } };
    host.resolveWebviewView(view);
    return view;
  }
  const priorView = resolve();
  const query = (sql, sessionId) => host.begin(sql, 'MySQL', { sessionId, cancelQuery: () => calls.push(sessionId) });
  const first = query('SELECT 1', 'first-console');
  const second = query('SELECT 2', 'second-console');
  const stop = (view, id) => view.receive({ type: 'cancelResultQuery', id, sessionId: 'untrusted-webview-value' });
  await stop(priorView, second);
  await priorView.receive({ type: 'ready' });
  await stop(priorView, first);
  assert.deepEqual(calls, []);

  const currentView = resolve();
  await currentView.receive({ type: 'ready' });
  const state = messages.findLast(item => item.type === 'results');
  assert.equal(state.history.find(item => item.id === second).canCancelQuery, true);
  await stop(priorView, second);
  currentView.visible = false;
  await stop(currentView, second);
  currentView.visible = true;
  vscode.workspace.isTrusted = false;
  await stop(currentView, second);
  vscode.workspace.isTrusted = true;
  assert.deepEqual(calls, []);

  await Promise.all([stop(currentView, second), stop(currentView, second)]);
  assert.deepEqual(calls, ['second-console']);
  assert.deepEqual(messages.at(-1), { type: 'resultQueryNoLongerCancellable', id: second });
  host.endQueryCancellation(first);
  await currentView.receive({ type: 'selectResult', id: first });
  await stop(currentView, first);
  host.finish(first, { columns: ['n'], rows: [[1]] });
  await stop(currentView, first);
  assert.deepEqual(calls, ['second-console']);
});

test('result file export rechecks the original snapshot after the save dialog', async () => {
  let receive, chooseFile;
  const errors = [], writes = [];
  const vscode = {
    Uri: { joinPath: (base, ...parts) => path.posix.join(base, ...parts), file: value => value },
    window: { showSaveDialog: () => new Promise(resolve => { chooseFile = resolve; }), showErrorMessage: message => errors.push(message) },
    workspace: { fs: { writeFile: async (uri, data) => writes.push({ uri, data }) } }
  };
  const view = new ResultsView(vscode, { extensionUri: '/virtual', subscriptions: [] });
  view.resolveWebviewView({
    webview: { cspSource: 'https://rocketbrain.test', asWebviewUri: uri => uri, postMessage() {},
      onDidReceiveMessage: handler => { receive = handler; return { dispose() {} }; } },
    onDidDispose() {}
  });
  const result = { columns: ['name'], rows: [['before']] };
  const id = view.begin('SELECT name FROM people', 'MySQL');
  view.finish(id, result);
  const request = receive({ type: 'export', id, format: 'json' });
  assert.equal(typeof chooseFile, 'function');
  view.finish(id, { ...result, rows: [['after']] });
  chooseFile('/virtual/output.json');
  await request;
  assert.equal(writes.length, 0);
  assert.match(errors[0], /result changed while choosing a file/);
  view.editState(id, { hasDraft: true });
  assert.throws(() => view.exportSnapshot(id, 'json'), /apply or discard drafts/);
});

test('table browse adds its generated SQL to Database Output without replacing the original query', () => {
  const host = new ResultsView({}, { subscriptions: [] });
  const id = host.begin('SELECT * FROM bar_table', 'MySQL');
  host.finish(id, { columns: ['id'], rows: [[1]], rowCount: 1 });
  const sql = 'SELECT `id` FROM `fixture`.`bar_table` WHERE `label` = ? ORDER BY `id` DESC LIMIT 26 OFFSET 0';
  assert.equal(host.recordTableBrowse(id, { columns: ['id'], rows: [[1]], rowCount: 1,
    browse: { sql } }), true);
  const entries = host.databaseOutput.snapshot();
  assert.equal(entries.length, 2);
  assert.equal(entries[0].sql, 'SELECT * FROM bar_table');
  assert.equal(entries[1].sql, sql);
  assert.equal(entries[1].status, 'done');
  assert.equal(entries[1].clientId, entries[0].clientId);
});

test('actual result Webview renders database values as text and routes history/copy/export correctly', { skip: runtime.skip, timeout: 120000 }, async (t) => {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const pageErrors = [];
  const unexpectedRequests = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.route('**/*', async route => {
    const url = route.request().url();
    const asset = url === 'https://rocketbrain.test/assets/results.js' ? 'results.js'
      : url === 'https://rocketbrain.test/assets/results.css' ? 'results.css' : null;
    if (asset) {
      await route.fulfill({ status: 200, contentType: asset.endsWith('.js') ? 'application/javascript' : 'text/css', body: fs.readFileSync(path.join(__dirname, '../src/ui', asset), 'utf8') });
    } else {
      unexpectedRequests.push(url);
      await route.abort();
    }
  });

  let receiveMessage;
  let lastPost = Promise.resolve();
  let clipboard = '';
  let relatedSelection;
  let openedDefinition;
  let statementSelection;
  const diagramPanels = [];
  let browsed;
  const streamedFrom = [];
  const writes = [];
  const memories = new Map();
  const vscode = {
    Uri: { joinPath: (base, ...parts) => path.posix.join(base, ...parts), file: value => value },
    env: { clipboard: { writeText: async text => { clipboard = text; } } },
    commands: { async executeCommand(command, selection) { statementSelection = { command, ...selection }; } },
    window: { createWebviewPanel: (type, title) => {
      const panel = { type, title, reveals: 0, webview: { html: '' }, onDidDispose() {}, reveal() { this.reveals++; } };
      diagramPanels.push(panel);
      return panel;
    }, showSaveDialog: async options => '/virtual/' + options.defaultUri,
      showInputBox: async options => options.title.startsWith('Rename') ? 'Quarterly results' : 'Compound search',
      showWarningMessage: async () => undefined, showErrorMessage: message => { throw new Error(message); } },
    workspace: { isTrusted: true, fs: { writeFile: async (uri, data) => { writes.push({ uri, data, text: data.toString('utf8') }); } } },
  };
  const host = new ResultsView(vscode, {
    extensionUri: '/virtual/rocketbrain', subscriptions: [], workspaceState: {
      get: key => memories.get(key),
      async update(key, value) { memories.set(key, structuredClone(value)); }
    }
  }, { openObjectDefinition: (catalog, target, assertCurrent) => {
    assertCurrent();
    openedDefinition = { catalog, target };
  }, relatedAction: (id, selection) => { relatedSelection = { id, ...selection }; }, relatedReturn: id => {
    const origin = host.history.find(record => record.id === id)?.relatedOrigin;
    if (origin) return host.activateResult(origin.id, origin);
  }, datasetAction: async (id, input) => {
    input.assertFresh();
    host.editState(id, { editResponseId: input.requestId, bulkDraft: {
      id: 'comparison-bulk', modelId: input.modelId, draftRevision: input.draftRevision, ...input.changes
    } });
  }, streamImportAction: async record => { streamedFrom.push({ id: record.id, table: record.result.edit.table }); },
    editAction: (id, message) => {
    if (message.type === 'draftChanged') host.editState(id, { hasDraft: message.count > 0, draftRevision: message.draftRevision, review: undefined });
    if (message.type === 'reviewChanges') host.editState(id, {
      editResponseId: message.requestId, review: { reviewId: 'fixture-sql-review', statements: [{ sql: 'UPDATE fixture SET note = ?', parameters: [null] }] }
    });
    if (['applyChanges', 'submitChanges', 'submitCommitChanges'].includes(message.type)) host.editState(id, {
      editResponseId: message.requestId, review: undefined, hasDraft: false,
      lastAppliedReviewId: message.reviewId || 'fixture-direct-submit'
    });
    if (message.type === 'browseTable') {
      const record = host.history.find(item => item.id === id), result = record.result, prior = result.edit;
      browsed = browseQuery({ name: prior.table, columns: prior.columns }, message.query, 'fixture');
      host.finish(id, { ...result, edit: { ...prior, modelId: prior.modelId + '-next', query: browsed.query },
        browse: { ...result.browse, ...browsed.query } });
      host.editState(id, { editResponseId: message.requestId });
    }
  } });
  const fakeView = {
    visible: true,
    show() {},
    webview: {
      cspSource: 'https://rocketbrain.test',
      asWebviewUri: uri => `https://rocketbrain.test/assets/${path.posix.basename(uri)}`,
      onDidReceiveMessage: handler => { receiveMessage = handler; return { dispose() {} }; },
      postMessage: data => {
        lastPost = lastPost.then(() => page.evaluate(payload => window.dispatchEvent(new MessageEvent('message', { data: payload })), data));
        return lastPost;
      },
    },
    onDidDispose() {},
  };
  host.resolveWebviewView(fakeView);
  await lastPost;
  await page.exposeFunction('__postToHost', async message => receiveMessage(message));
  page.on('pageerror', error => console.log('PAGEERROR', error.message, error.stack?.split('\n')[1]));
  await page.evaluate(() => {
    window.__sent = [];
    window.__completed = [];
    window.acquireVsCodeApi = () => ({
      postMessage(message) {
        window.__sent.push(message);
        return window.__postToHost(message).then(() => { window.__completed.push(message); });
      },
    });
  });
  await page.setContent(fakeView.webview.html, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__completed.some(message => message.type === 'ready'));
  await lastPost;
  assert.equal(await page.locator('#copy').isDisabled(), true);
  assert.equal(await page.locator('#export').isDisabled(), true);
  assert.equal(await page.getByRole('button', { name: 'SQL', exact: true }).count(), 0);

  const attack = '<img src="https://attacker.invalid/steal" onerror="window.__xss=true">';
  const heading = '<svg onload="window.__xss=true">column</svg>';
  const longText = `${'long text '.repeat(1600)}\ncomma, and "quoted" text`;
  const firstId = host.begin("SELECT '<payload>' AS test", '<b>MySQL source</b>');
  const firstResult = { columns: [heading, 'nullable', 'details', 'formula'], rows: [[attack, null, longText, '=1+1']],
    fields: [253, 6, 253, 253].map(type => ({ type, characterSet: 45 })), rowCount: 1, truncated: true, durationMs: 2.35 };
  host.finish(firstId, firstResult);
  await lastPost;

  await t.test('Open in Editor Tab button uses the current completed result', async () => {
    let opened;
    const original = host.openQueryPanel;
    host.openQueryPanel = id => { opened = id; };
    try {
      const button = page.getByRole('button', { name: 'Open in Editor Tab' });
      assert.equal(await button.isEnabled(), true);
      await button.click();
      await lastPost;
      assert.equal(opened, firstId);
    } finally { host.openQueryPanel = original; }
  });

  await t.test('a narrow Database Output panel shows the first SQL row', async () => {
    await page.setViewportSize({ width: 660, height: 300 });
    try {
      await page.locator('#result-content').evaluate(element => { element.scrollTop = 0; });
      const row = await page.locator('#grid tbody tr').first().boundingBox();
      assert.ok(row && row.y >= 0 && row.y + row.height <= 300, 'The first query row is cut off.');
      assert.equal(await page.locator('#status').isVisible(), false);
    } finally {
      await page.setViewportSize({ width: 1280, height: 800 });
    }
  });

  await t.test('HTML-like cells, column titles and source labels stay literal; NULL and full long values remain accessible', async () => {
    assert.equal(await page.locator('#source').textContent(), '<b>MySQL source</b>');
    assert.equal(await page.locator('thead th').nth(1).textContent(), heading);
    assert.equal(await page.locator('tbody td').nth(1).textContent(), attack);
    assert.equal(await page.locator('tbody td.null').textContent(), '<null>');
    assert.equal(await page.locator('tbody td').nth(3).textContent(), longText.replace('\n', '⏎'));
    assert.equal(await page.locator('tbody td').nth(3).getAttribute('title'), longText);
    assert.equal(await page.locator('#grid img, #grid svg, #source b').count(), 0);
    assert.equal(await page.evaluate(() => window.__xss), undefined);
    assert.match(await page.locator('#status').textContent(), /1 row .*limit reached.*2\.4 ms.*read only/);
    assert.equal(await page.locator('#copy').isDisabled(), false);
  });

  await t.test('Database Output groups client choices by data source without interpreting their labels as HTML', async () => {
    const button = page.locator('#database-output-client-button');
    assert.match(await button.textContent(), /^.+\d+ ms▾$/);
    // The client button comes before Open Client in Editor at the right end of the row, as in DataGrip.
    assert.equal(await button.evaluate(element => element.nextElementSibling.id), 'focus-query-editor');
    // In the tool window the row is DataGrip's whole Database Output header: the title first, then Output and the result
    // tabs, and Options and Hide after Open Client in Editor. The Group Tabs button stands in their place when it is on.
    const header = await page.locator('#database-output-tabs > *').evaluateAll(items => items.map(item => item.id || item.className));
    assert.deepEqual(header.slice(0, 4), ['database-output-title', 'database-output-tab-combo', 'database-output-show-output', 'tabs']);
    assert.equal(await page.locator('#database-output-tab-combo').isVisible(), false);
    assert.deepEqual(header.slice(-4), ['database-output-client-button', 'focus-query-editor', 'database-output-options', 'database-output-hide']);
    assert.equal(await page.locator('#database-output-title').textContent(), 'Database Output');
    // In a narrow tool window the row keeps one line: the result tabs scroll and their titles do not wrap.
    await page.setViewportSize({ width: 470, height: 800 });
    const rowHeight = await page.locator('#database-output-tabs').evaluate(row => Math.round(row.getBoundingClientRect().height));
    const tabHeights = await page.locator('#tabs [role="tab"]').evaluateAll(tabs => tabs.map(tab => Math.round(tab.getBoundingClientRect().height)));
    assert.ok(rowHeight <= 36, 'header row ' + rowHeight);
    assert.ok(tabHeights.every(height => height <= 26), 'tab heights ' + tabHeights);
    await page.setViewportSize({ width: 1280, height: 800 });
    const options = page.getByRole('button', { name: 'Options', exact: true });
    assert.equal(await options.getAttribute('aria-haspopup'), 'menu');
    assert.equal(await page.getByRole('button', { name: 'Hide', exact: true }).getAttribute('aria-keyshortcuts'), 'Shift+Escape');
    const box = await options.boundingBox();
    await options.click();
    await page.waitForFunction(() => window.__completed.some(message => message.type === 'toolWindowOptions'));
    // The workbench opens the Options menu under the button, from the view's coordinates.
    assert.deepEqual(statementSelection, { command: 'rocketbrain.desktop.toolWindowOptions', x: Math.round(box.x), y: Math.round(box.y + box.height) });
    await page.getByRole('button', { name: 'Hide', exact: true }).click();
    await page.waitForFunction(() => window.__completed.some(message => message.type === 'hideToolWindow'));
    assert.deepEqual(statementSelection, { command: 'rocketbrain.desktop.hideToolWindow' });
    await button.click();
    const menu = page.getByRole('menu', { name: 'Choose Output Client' });
    const rowsNow = () => menu.locator(':scope > *').evaluateAll(rows => rows.filter(row => row.getAttribute('role') === 'separator' || row.getClientRects().length).map(row => row.getAttribute('role') === 'separator'
      ? row.textContent || '-' : row.querySelector('.result-toolbar-menu-label').textContent + (row.getAttribute('aria-checked') === 'true' ? ' ✓' : '')));
    const rows = await rowsNow(), focused = () => page.evaluate(() => document.activeElement.querySelector('.result-toolbar-menu-label')?.textContent);
    assert.equal(rows[0], '<b>MySQL source</b>');
    assert.equal(rows.length, 4);
    assert.match(rows[1], / ✓$/);
    assert.deepEqual(rows.slice(2), ['-', 'Manage sessions…']);
    assert.equal(await menu.locator('b').count(), 0);
    // A data source folds its clients: Left goes to it and folds it, Right opens it, and so do Enter and a press.
    const client = rows[1].replace(' ✓', ''), folded = [rows[0], '-', 'Manage sessions…'], head = menu.locator('.result-toolbar-menu-fold');
    assert.equal(await focused(), client); await page.keyboard.press('ArrowLeft'); assert.equal(await focused(), rows[0]); assert.deepEqual(await rowsNow(), rows);
    await page.keyboard.press('ArrowLeft'); assert.deepEqual(await rowsNow(), folded); assert.equal(await head.getAttribute('aria-expanded'), 'false');
    await page.keyboard.press('ArrowDown'); assert.equal(await focused(), 'Manage sessions…', 'a folded client is passed over'); await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowRight'); assert.deepEqual(await rowsNow(), rows); await page.keyboard.press('Enter'); assert.deepEqual(await rowsNow(), folded); await head.click(); assert.deepEqual(await rowsNow(), rows); assert.equal(await menu.count(), 1);
    await head.click(); await page.keyboard.press('Escape');
    assert.equal(await menu.count(), 0);
    await button.click(); assert.deepEqual(await rowsNow(), rows, 'it opens unfolded again'); await page.keyboard.press('Escape');
  });

  await t.test('Database Output writes DataGrip\'s log lines with its pane toolbars without changing the retained result', async () => {
    await host.focusDatabaseOutput();
    await page.locator('#database-output').waitFor();
    assert.equal(await page.locator('#grid').isVisible(), false);
    const log = page.locator('#database-output-log');
    assert.equal(await log.locator('.database-output-sql').textContent(), "SELECT '<payload>' AS test");
    // "[2026-12-11 10:27:09:042] main> SELECT …" then "[…] 1 row retrieved starting from 1 in 2 ms", timestamps on by default.
    assert.match(await log.locator('.database-output-statement').textContent(),
      /^\[\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}:\d{3}\] <b>MySQL source<\/b>> SELECT '<payload>' AS test$/);
    assert.match(await log.locator('.database-output-message').textContent(), /^\[[^\]]+\] 1 row retrieved starting from 1 in 2 ms$/);
    // The further lines of a statement begin two columns behind the time.
    const entries = host.databaseOutput.snapshot;
    host.databaseOutput.snapshot = () => entries.call(host.databaseOutput).map(entry => ({ ...entry, sql: 'SELECT 1\nFROM dual\r\n  LIMIT 1' }));
    host.sendDatabaseOutput();
    await log.locator('.database-output-sql', { hasText: 'FROM dual' }).waitFor();
    assert.equal(await log.locator('.database-output-sql').textContent(), 'SELECT 1\n' + ' '.repeat(28) + 'FROM dual\n' + ' '.repeat(30) + 'LIMIT 1');
    host.databaseOutput.snapshot = entries;
    host.sendDatabaseOutput();
    await log.locator('.database-output-sql', { hasText: 'payload' }).waitFor();
    assert.equal(await log.locator('b').count(), 0);
    assert.equal(await log.evaluate(element => getComputedStyle(element).whiteSpace), 'pre');
    const names = selector => page.locator(selector + ' button').evaluateAll(buttons => buttons
      .filter(button => button.getClientRects().length).map(button => button.getAttribute('aria-label') + (button.disabled ? ' (disabled)' : '')));
    assert.deepEqual(await names('#database-output-controls'), ['Tx: Auto (disabled)', 'Cancel Running Statements (disabled)', 'Restore Default Layout']);
    assert.deepEqual(await names('#database-output-side'), ['Soft-Wrap', 'Scroll to End', 'Print… (disabled)', 'Clear All']);
    // The selected title row tab is filled and outlined, as DataGrip's selected content tab; the others are plain.
    const tabLook = selector => page.locator(selector).evaluate(element => { const style = getComputedStyle(element);
      return [style.backgroundColor !== 'rgba(0, 0, 0, 0)', style.borderTopColor !== 'rgba(0, 0, 0, 0)']; });
    assert.deepEqual(await tabLook('#database-output-show-output'), [true, true], 'Output is marked while its pane shows');
    assert.deepEqual(await tabLook('#tabs button.active'), [false, false], 'the result tab is plain while Output shows');
    const controls = await page.locator('#database-output-controls').boundingBox(), side = await page.locator('#database-output-side').boundingBox();
    const logBox = await log.boundingBox();
    assert.ok(controls.y + controls.height <= logBox.y + 1, 'the Tx row sits above the log');
    assert.ok(side.x >= logBox.x + logBox.width - 1 && side.height > side.width, 'the vertical toolbar runs down the right edge');
    const softWrap = page.getByRole('button', { name: 'Soft-Wrap', exact: true });
    await softWrap.click();
    assert.equal(await softWrap.getAttribute('aria-pressed'), 'true');
    assert.equal(await log.evaluate(element => getComputedStyle(element).whiteSpace), 'pre-wrap');
    await page.getByRole('button', { name: 'Restore Default Layout', exact: true }).click();
    assert.equal(await softWrap.getAttribute('aria-pressed'), 'false');
    assert.equal(await log.evaluate(element => getComputedStyle(element).whiteSpace), 'pre');
    assert.equal(await page.locator('#database-output-empty').isVisible(), false);
    await page.getByRole('button', { name: 'Clear All', exact: true }).click();
    await page.waitForFunction(() => !document.querySelector('#database-output-log li'));
    assert.equal(await page.getByRole('button', { name: 'Clear All', exact: true }).isDisabled(), true);
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'database-output', 'focus stays in the Output pane');
    await page.locator('#tabs [role="tab"].active').click();
    await page.locator('#grid').waitFor();
    assert.deepEqual(await tabLook('#tabs button.active'), [true, true], 'the shown result tab is marked');
    assert.deepEqual(await tabLook('#database-output-show-output'), [false, false]);
    assert.equal(await page.locator('tbody td').nth(1).textContent(), attack);
  });

  await t.test('Query Plan shares the Output header, keeps server text literal, and opens session management from the client selector', async () => {
    const raw = '<svg onload="window.__xss=true">plan</svg>';
    await host.publishQueryPlan({ raw, engine: 'mysql', measured: true, nodes: [{ id: 'node-1', depth: 0,
      name: '<img src=x onerror="window.__xss=true">', costs: [
        { key: 'cost', label: 'Cost', value: '1.25' },
        { key: 'estimated_first_row_cost', label: 'Estimated first-row cost', value: '0.3' }],
      rows: [{ key: 'estimated_rows', label: 'Estimated output rows', value: '17' }],
      actual: [{ key: 'actual_rows', label: 'Observed rows per loop', value: '7' }],
      tags: [{ label: 'Index', value: 'idx_customer' }, { label: 'Select ID', value: '1' }],
      expressions: [{ label: 'Filter', value: 'id > 0' }] },
      { id: 'node-2', parentId: 'node-1', depth: 1, name: 'Table access',
        costs: [{ key: 'cost', label: 'Cost', value: '0.8' }] }] },
    { sourceUri: '<b>MySQL source</b>', clientLabel: 'Fixture console', queryFingerprint: 'a'.repeat(64) });
    await lastPost;
    assert.equal(await page.locator('#database-query-plan').isVisible(), true);
    assert.deepEqual(await page.locator('#database-plan-table [role=columnheader]').allTextContents(),
      ['Operation', 'Params', 'Rows', 'Actual Rows', 'Raw Desc']);
    const tableBounds = await page.locator('#database-plan-table').boundingBox();
    const detailBounds = await page.locator('#database-plan-details').boundingBox();
    assert.ok(tableBounds && detailBounds && detailBounds.x >= tableBounds.x + tableBounds.width - 1);
    assert.deepEqual(await page.locator('#database-plan-tree li').first().locator('[role=gridcell]').allTextContents(),
      ['▾<img src=x onerror="window.__xss=true">', 'Index: idx_customer', '17', '7', 'Select ID: 1 · Filter: id > 0']);
    assert.match(await page.locator('#database-plan-title').textContent(), /Explain Analyse/);
    assert.equal(await page.locator('#database-query-plan svg, #database-query-plan img').count(), 0);
    await page.locator('#database-plan-tree li').first().getByRole('button', { name: 'Collapse' }).click();
    assert.equal(await page.locator('#database-plan-tree li').count(), 1);
    await page.locator('#database-plan-tree li').first().getByRole('button', { name: 'Expand' }).click();
    assert.equal(await page.locator('#database-plan-tree li').count(), 2);
    await page.locator('#database-plan-tree li').nth(1).click();
    assert.equal(await page.locator('#database-plan-details strong').textContent(), 'Table access');
    assert.deepEqual(await page.locator('#database-plan-details th').allTextContents(), ['Property', 'Value']);
    assert.deepEqual(await page.locator('#database-plan-details tbody tr').first().locator('td').allTextContents(), ['Cost', '0.8']);
    await page.locator('#database-plan-tree li').first().getByRole('button', { name: 'Collapse' }).click();
    assert.equal(await page.locator('#database-plan-tree li').count(), 1);
    assert.equal(await page.locator('#database-plan-tree li').first().getAttribute('aria-selected'), 'true');
    assert.deepEqual(await page.locator('#database-plan-details tbody tr').first().locator('td').allTextContents(), ['Cost', '1.25']);
    await page.locator('#database-plan-tree li').first().getByRole('button', { name: 'Expand' }).click();
    await page.getByRole('button', { name: 'Flame Graph', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Total Cost' }).click();
    assert.equal(await page.locator('#database-plan-flame .database-plan-flame-segment').count(), 2);
    assert.equal(await page.locator('#database-plan-inner-tabs').isVisible(), true);
    await page.getByRole('button', { name: 'Flame Graph', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Startup Cost' }).click();
    assert.equal(await page.locator('#database-plan-flame .database-plan-flame-segment').count(), 1);
    await page.getByRole('button', { name: 'Raw', exact: true }).click();
    assert.equal(await page.locator('#database-plan-raw td').textContent(), raw);
    assert.equal(await page.locator('#database-plan-inner-tabs [role=tab]').count(), 4);
    assert.equal(await page.getByRole('button', { name: 'Raw', exact: true }).getAttribute('aria-pressed'), 'true');
    await page.getByRole('button', { name: 'Raw', exact: true }).click();
    assert.equal(await page.locator('#database-plan-tree').isVisible(), true);
    await page.getByRole('button', { name: 'Show Diagram…' }).click();
    await page.waitForFunction(() => window.__completed.some(message => message.type === 'openDatabasePlanDiagram'));
    assert.equal(diagramPanels.length, 1);
    assert.equal(diagramPanels[0].type, 'rocketbrain.queryPlanDiagram');
    assert.match(diagramPanels[0].webview.html, /Query plan operator diagram/);
    assert.doesNotMatch(diagramPanels[0].webview.html, /<img src=x/);
    await page.locator('#database-query-plan').focus();
    await page.keyboard.press('Control+Alt+Shift+U');
    await page.waitForFunction(() => window.__completed.filter(message => message.type === 'openDatabasePlanDiagram').length === 2);
    assert.equal(diagramPanels.length, 1);
    assert.equal(diagramPanels[0].reveals, 1);
    await page.getByRole('button', { name: 'Copy Original Query Plan' }).click();
    await page.waitForFunction(() => window.__completed.some(message => message.type === 'copyDatabasePlan'));
    assert.equal(clipboard, raw);
    await page.locator('#database-output-client-button').click();
    await page.getByRole('menuitem', { name: 'Manage sessions…', exact: true }).click();
    await page.waitForFunction(() => window.__completed.some(message => message.type === 'manageDatabaseSessions'));
    assert.equal(statementSelection.command, 'rocketbrain.manageSessions');
    assert.equal(await page.locator('#database-output-client').inputValue(), 'active');
    await page.locator('#tabs [role="tab"].active').click();
    assert.equal(await page.locator('#grid').isVisible(), true);
  });

  await t.test('the result SQL popup shows literal text and copies the selected capture', async () => {
    const query = page.getByRole('dialog', { name: 'Query that produced this result' });
    const show = page.getByRole('button', { name: 'SQL', exact: true });
    assert.equal(await query.isVisible(), false);
    await show.click();
    assert.equal(await query.isVisible(), true);
    assert.equal(await query.locator('pre').textContent(), "SELECT '<payload>' AS test");
    assert.equal(await query.locator('payload').count(), 0);
    assert.equal(await query.getByRole('button', { name: 'Run Query Again' }).isDisabled(), true);
    assert.equal(await query.getByRole('button', { name: 'Locate in Source' }).isDisabled(), true);
    assert.equal(await show.getAttribute('aria-expanded'), 'true');
    await query.getByRole('button', { name: 'Copy Query' }).click();
    await page.waitForFunction(() => window.__completed.some(message => message.type === 'copyResultSql'));
    assert.equal(clipboard, "SELECT '<payload>' AS test");
    assert.equal(await query.isVisible(), false);
    assert.equal(await show.getAttribute('aria-expanded'), 'false');
    await show.click();
    await page.keyboard.press('Escape');
    assert.equal(await query.isVisible(), false);
    assert.equal(await show.evaluate(element => element === document.activeElement), true);
  });

  await t.test('Copy TSV and Export Data invoke the actual host handlers with the selected result and preserve CSV quoting', async () => {
    // The toolbar's extractor button opens Data Extractors; Export Table to Clipboard writes the whole result with it.
    await page.getByRole('button', { name: 'CSV', exact: true }).click();
    await page.getByRole('menu', { name: 'Data Extractors' }).getByRole('menuitemradio', { name: 'TSV', exact: true }).click();
    assert.equal(await page.getByRole('button', { name: 'TSV', exact: true })
      .evaluate(button => button === document.activeElement), true);
    await page.locator('#grid [data-result-cell]').first().click({ button: 'right' });
    await page.getByRole('menu', { name: 'Result cell actions' })
      .getByRole('menuitem', { name: 'Export Table to Clipboard', exact: true }).click();
    await page.waitForFunction(id => window.__completed.some(message => message.type === 'copy' && message.id === id), firstId);
    // TSV quotes a value with quotes in it and doubles them, as DataGrip does.
    assert.ok(clipboard.startsWith(`"${attack.replaceAll('"', '""')}"\t\t`), clipboard.slice(0, 80));
    assert.equal(clipboard.includes('\tnullable\t'), false, 'no header row by default');
    assert.ok(clipboard.endsWith('\t=1+1'), clipboard.slice(-20));
    await page.getByRole('button', { name: 'TSV', exact: true }).click();
    await page.getByRole('menu', { name: 'Data Extractors' }).getByRole('menuitemradio', { name: 'CSV', exact: true }).first().click();
    assert.equal(await page.getByRole('button', { name: 'CSV', exact: true }).isVisible(), true);
    // Export Data asks the workbench's window, which gets the result.
    const exported = []; host.exportGrid = grid => { exported.push(grid); };
    await page.getByRole('button', { name: 'Export Data…' }).click();
    await page.waitForFunction(id => window.__completed.some(message => message.type === 'exportData' && message.id === id), firstId);
    assert.deepEqual(exported.map(({ name, shown, table, rows }) => [name, shown, table, rows.length]), [['result', `Result ${firstId}`, 'MY_TABLE', firstResult.rows.length]]);
    // The button beside it takes the rows to a table.
    host.copyGrid = grid => { exported.push(grid); };
    await page.getByRole('button', { name: 'Copy to Database…' }).click();
    await page.waitForFunction(id => window.__completed.some(message => message.type === 'copyDatabase' && message.id === id), firstId);
    assert.deepEqual([exported.length, exported[1].rows.length, typeof exported[1].sql, exported[1].all], [2, firstResult.rows.length, 'string', !firstResult.truncated]);
  });

  await t.test('the grid toolbar and cell menu act on the current cell and captured row', async () => {
    const longCell = page.locator('#grid [data-result-cell]').nth(2);
    await longCell.click();
    await longCell.click({ button: 'right' });
    await page.getByRole('menu', { name: 'Result cell actions' }).getByRole('menuitem', { name: 'Copy Ctrl+C', exact: true }).click();
    await page.waitForFunction(() => window.__completed.some(message => message.type === 'copySelection' && message.column === 2));
    assert.equal(clipboard, longText);
    const formula = page.locator('#grid [data-result-cell]').nth(3);
    await formula.click({ button: 'right' });
    const menu = page.getByRole('menu', { name: 'Result cell actions' });
    assert.equal(await menu.isVisible(), true);
    // A query result offers DataGrip's cell menu without the table editor's Filter by; rows it cannot run are disabled.
    assert.deepEqual(await cellMenuRows(page), ['(Edit | Enter)', 'Show Record View | Ctrl+Shift+Enter',
      'Open in Value Editor | Shift+Enter', 'Show Aggregate View', '-', '(Revert Selected | Ctrl+Alt+Z)',
      '(Set Highlighting Language…)', '-', '(Edit as SQL Expression)', '(Set SQL Expression | ›)', '(Load File…)', '-',
      'Copy | Ctrl+C', 'Change Data Extractor (CSV)', 'Copy Aggregation Result (SUM) | Ctrl+Shift+C', '-',
      '(Add Row | Alt+Insert)', '(Delete Row | Ctrl+Y)', '(Clone Row | Ctrl+D)', '-', 'Go To | ›',
      'Full-Text Search… | Ctrl+Alt+Shift+F', 'Export Table to Clipboard', '-', 'Set Local Filter', 'Local Filter By Cell Value',
      '-', 'Quick Documentation | Ctrl+Q']);
    assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Show Record ViewCtrl+Shift+Enter');
    for (let step = 0; step < 3; step++) await page.keyboard.press('ArrowDown');
    assert.equal(await menu.getByRole('menuitem', { name: 'Copy Ctrl+C', exact: true })
      .evaluate(item => item === document.activeElement), true, 'ArrowDown skips the disabled rows');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => window.__completed.filter(message => message.type === 'copySelection' &&
      message.column === 3).length > 0);
    assert.equal(await formula.evaluate(cell => cell === document.activeElement), true);
    await formula.press('Shift+F10');
    assert.equal(await menu.isVisible(), true);
    await page.keyboard.press('Escape');
    assert.equal(await menu.isVisible(), false);
    assert.equal(await formula.evaluate(cell => cell === document.activeElement), true);
    await showResultAs(page, 'record');
    assert.match(await page.locator('#result-row-status').textContent(), /Row 1.*1 of 1/);
    await showResultAs(page, 'grid');
    const record = host.history.find(entry => entry.id === firstId);
    await assert.rejects(host.copySelection(record, { revision: record.chart.revision - 1, row: 0 }), /changed/);
    await assert.rejects(host.copySelection(record, { revision: record.chart.revision, row: 0, column: 99 }), /from the captured result/);
  });

  await t.test('alternate views present the captured records safely and navigate within the current preview', async () => {
    host.finish(firstId, { ...firstResult, rows: [...firstResult.rows, ['Second', null, '', '']], rowCount: 2 });
    await lastPost;
    await showResultAs(page, 'record');
    assert.match(await page.locator('#result-row-status').textContent(), /Row 1.*1 of 2/);
    assert.equal(await page.locator('.result-fields dd').first().textContent(), attack);
    await page.locator('#result-row-next').click();
    assert.equal(await page.locator('.result-fields dd').first().textContent(), 'Second');
    assert.equal(await page.locator('#result-row-next').isDisabled(), true);
    await showResultAs(page, 'tree');
    assert.equal(await page.locator('#grid details').count(), 2);
    await page.locator('#grid summary').first().click();
    await page.locator('#grid details dd').first().waitFor();
    assert.equal(await page.locator('#grid details dd').first().textContent(), attack);
    await showResultAs(page, 'text');
    assert.ok((await page.locator('#grid pre').textContent()).includes(JSON.stringify(attack)));
    assert.ok((await page.locator('#grid pre').textContent()).includes('\tnull\t'));
    await showResultAs(page, 'transpose');
    assert.deepEqual(await page.locator('#grid thead th').allTextContents(), ['Column', 'Row 1', 'Row 2']);
    assert.equal(await page.locator('#grid tbody th').first().textContent(), heading);
    assert.equal(await page.locator('#grid img, #grid svg').count(), 0);
    assert.equal(await page.evaluate(() => window.__xss), undefined);
    await showResultAs(page, 'grid');
    host.finish(firstId, firstResult);
    await lastPost;
  });

  await t.test('column display settings pin, hide, reorder and resize by ordinal while exports retain every source column', async () => {
    await page.setViewportSize({ width: 420, height: 800 });
    await page.locator('#result-columns').click();
    await page.getByRole('checkbox', { name: 'Pin column 4 formula' }).check();
    await page.getByRole('checkbox', { name: 'Show column 3 details' }).uncheck();
    const width = page.getByRole('spinbutton', { name: 'Column 4 width in pixels' });
    await width.fill('260');
    await width.press('Tab');
    await page.getByRole('button', { name: 'Move column 2 earlier' }).click();
    assert.deepEqual(await page.locator('#grid thead th').allTextContents(), ['', 'formula', 'nullable', heading]);
    assert.equal(await page.locator('th.result-pinned').evaluate(cell => cell.getBoundingClientRect().width), 260);
    const before = await page.locator('th.result-pinned').evaluate(cell => cell.getBoundingClientRect().left);
    await page.locator('#grid').evaluate(grid => { grid.scrollLeft = 200; });
    assert.equal(await page.locator('th.result-pinned').evaluate(cell => cell.getBoundingClientRect().left), before);
    await page.locator('#result-column-cancel').click();

    await page.locator('#result-columns').click();
    await page.locator('#result-column-reset').click();
    await page.locator('#result-column-restore-order').click();
    await page.locator('#result-column-show-matching').click();
    await page.getByRole('checkbox', { name: 'Pin column 4 formula' }).uncheck();
    await page.locator('#result-column-cancel').click();
    await page.setViewportSize({ width: 1280, height: 800 });
  });

  await t.test('Manage Columns searches, changes matching visibility, moves with Alt+Up, and header menu sizes columns', async () => {
    const grid = page.locator('#grid');
    await page.getByRole('button', { name: 'Manage Columns' }).click();
    const dialog = page.getByRole('dialog', { name: 'Manage Columns' });
    await page.locator('#result-column-search').fill('details');
    assert.equal(await dialog.getByRole('option').count(), 1);
    await dialog.getByRole('button', { name: 'Hide Matching' }).click();
    assert.deepEqual(await grid.locator('thead th').allTextContents(), ['', heading, 'nullable', 'formula']);
    assert.equal(await page.locator('#result-columns').evaluate(element => element.classList.contains('has-hidden-columns')), true);
    await dialog.getByRole('button', { name: 'Show Matching' }).click();
    const detail = dialog.getByRole('option', { name: 'details' });
    await detail.click({ button: 'right' });
    await dialog.getByRole('menuitem', { name: 'Copy Column Name' }).click();
    await page.waitForFunction(() => window.__completed.some(message => message.type === 'copyColumnInfo'));
    assert.equal(clipboard, 'details');
    await detail.focus();
    await page.keyboard.press('Alt+ArrowUp');
    assert.deepEqual(await grid.locator('thead th').allTextContents(), ['', heading, 'details', 'nullable', 'formula']);
    await dialog.getByRole('button', { name: 'Restore Original Column Order' }).click();
    await dialog.getByRole('button', { name: 'Hide Matching' }).click();
    await detail.focus();
    await page.keyboard.press('Enter');
    assert.equal(await dialog.isVisible(), false);
    assert.deepEqual(await grid.locator('thead th').allTextContents(), ['', heading, 'nullable', 'details', 'formula']);

    await grid.locator('thead th').nth(2).click({ button: 'right' });
    const menu = page.getByRole('menu', { name: 'Column header actions' });
    await menu.getByRole('menuitem', { name: 'Pin Column', exact: true }).click();
    assert.equal(await grid.locator('th.result-pinned').count(), 1);
    await grid.locator('thead th').nth(2).click({ button: 'right' });
    await menu.getByRole('menuitem', { name: 'Unpin All Columns' }).click();
    const defaultWidth = await grid.locator('thead th').nth(2).evaluate(element => element.style.width);
    await grid.locator('thead th').nth(2).click({ button: 'right' });
    await menu.getByRole('menuitem', { name: 'Fit Columns to Window' }).click();
    const fittedWidth = await grid.locator('thead th').nth(2).evaluate(element => element.style.width);
    assert.ok(Number.parseInt(fittedWidth) >= 96 && fittedWidth !== defaultWidth);
    await grid.locator('thead th').nth(2).click({ button: 'right' });
    await menu.getByRole('menuitem', { name: 'Reset Columns Width' }).click();
    assert.equal(await grid.locator('thead th').nth(2).evaluate(element => element.style.width), defaultWidth);
    await grid.locator('thead th').nth(2).click({ button: 'right' });
    await menu.getByRole('menuitem', { name: 'Manage Columns' }).click();
    assert.equal(await dialog.isVisible(), true);
    await dialog.getByRole('button', { name: 'Close Manage Columns' }).click();
    await page.locator('#result-columns').focus();
    await page.keyboard.press('Control+F12');
    assert.equal(await dialog.isVisible(), true);
    await dialog.getByRole('button', { name: 'Close Manage Columns' }).click();
    await page.setViewportSize({ width: 430, height: 800 });
    await page.locator('#result-columns').click();
    await dialog.getByRole('checkbox', { name: `Pin column 1 ${heading}` }).check();
    assert.equal(await dialog.getByRole('checkbox', { name: 'Pin column 2 nullable' }).isDisabled(), true);
    await dialog.getByRole('checkbox', { name: `Pin column 1 ${heading}` }).uncheck();
    await dialog.getByRole('button', { name: 'Close Manage Columns' }).click();
    await page.setViewportSize({ width: 1280, height: 800 });
  });

  await t.test('the column header menu follows DataGrip: rows, order and states, sorting, Select Column and Clear Sorting', async () => {
    const grid = page.locator('#grid');
    const menu = page.getByRole('menu', { name: 'Column header actions' });
    const rows = () => menu.evaluate(element => [...element.children].map(child => child.getAttribute('role') === 'separator'
      ? (child.textContent ? '# ' + child.textContent : '-')
      : `${child.disabled ? '(' : ''}${child.children[0].textContent}${child.children[1] ? ' | ' + child.children[1].textContent : ''}${child.disabled ? ')' : ''}`));
    await grid.locator('thead th').nth(2).click({ button: 'right' });
    assert.deepEqual(await rows(), ['Copy Column Name', 'Select Column | Ctrl+W', '-', 'Pin Column', 'Pin Columns Up to Here', '-',
      'Hide Column', 'Hide Other Columns', 'Manage Columns… | Ctrl+F12', '-', 'Fit Columns to Window', 'Reset Columns Width | Ctrl+Alt+Shift+Up',
      '# ORDER BY', 'Ascending | Alt+Shift+Up', 'Descending | Alt+Shift+Down', '# Add to ORDER BY', '(Ascending | Alt+Click)',
      '(Descending | Alt+Double Click)', '-', 'Set Local Filter', '-', '(Clear Sorting | Ctrl+Alt+Shift+Backspace)', '-', '(Set Highlighting Language…)']);
    assert.equal(await menu.getByRole('menuitem', { name: 'Copy Column Name' }).evaluate(item => item === document.activeElement), true);
    await page.keyboard.press('End');
    assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Set Local Filter', 'End skips the disabled rows');
    await page.keyboard.press('Home');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => window.__completed.some(message => message.type === 'copyColumnInfo' && message.column === 1));
    assert.equal(clipboard, 'nullable');

    // A query result sorts its loaded rows: ORDER BY Ascending marks the column and Clear Sorting removes it.
    await grid.locator('thead th').nth(2).click({ button: 'right' });
    await menu.getByRole('menuitem', { name: 'Ascending Alt+Shift+Up' }).click();
    assert.equal(await grid.locator('thead th').nth(2).locator('.result-sort-indicator').getAttribute('data-direction'), 'asc');
    await grid.locator('thead th').nth(2).click({ button: 'right' });
    assert.equal(await menu.getByRole('menuitem', { name: 'Ascending Alt+Shift+Up' }).isDisabled(), true, 'already ascending');
    assert.equal(await menu.getByRole('menuitem', { name: 'Clear Sorting' }).isDisabled(), false);
    assert.equal(await menu.getByRole('menuitem', { name: 'Ascending', exact: true }).isDisabled(), true, 'a sorted column is not added again');
    await page.keyboard.press('Escape');
    await grid.locator('thead th').nth(3).click({ button: 'right' });
    await menu.getByRole('menuitem', { name: 'Ascending Alt+Click' }).click();
    assert.deepEqual(await grid.locator('thead .result-sort-indicator').evaluateAll(marks => marks.map(mark => mark.dataset.level)),
      ['', '1', '2', '']);
    // Ctrl+Alt+Shift+Backspace clears the sorting of the selected cell's column and keeps the other one.
    await grid.locator('[data-result-cell][data-result-column="1"]').first().click();
    await page.keyboard.press('Control+Alt+Shift+Backspace');
    assert.deepEqual(await grid.locator('thead .result-sort-indicator').evaluateAll(marks => marks.map(mark => mark.dataset.direction)),
      ['none', 'none', 'asc', 'none']);
    await grid.locator('thead th').nth(3).click({ button: 'right' });
    await menu.getByRole('menuitem', { name: 'Clear Sorting' }).click();
    assert.deepEqual(await grid.locator('thead .result-sort-indicator').evaluateAll(marks => marks.map(mark => mark.dataset.direction)),
      ['none', 'none', 'none', 'none']);
    // Alt+Shift+Down sorts the selected cell's column descending.
    await grid.locator('[data-result-cell][data-result-column="2"]').first().click();
    await page.keyboard.press('Alt+Shift+ArrowDown');
    assert.equal(await grid.locator('thead th').nth(3).locator('.result-sort-indicator').getAttribute('data-direction'), 'desc');
    await page.keyboard.press('Control+Alt+Shift+Backspace');

    // Select Column marks every loaded cell of the column; Ctrl+C copies the column; a click on a cell ends it.
    host.finish(firstId, { ...firstResult, rows: [...firstResult.rows, ['Second', null, '', '=2']], rowCount: 2 });
    await lastPost;
    await grid.locator('[data-result-cell][data-result-column="3"]').first().click();
    await page.keyboard.press('Control+w');
    assert.equal(await grid.locator('td.result-cell-range-selected').count(), await grid.locator('tbody tr:not([hidden])').count());
    assert.equal(await grid.locator('td.result-cell-range-selected[data-result-column="3"]').count(),
      await grid.locator('td.result-cell-range-selected').count());
    const selectedRows = await grid.locator('td.result-cell-range-selected').count();
    assert.equal(selectedRows, 2);
    await page.keyboard.press('Control+c');
    await page.waitForFunction(() => window.__completed.some(message => message.type === 'copySelection' && Array.isArray(message.rows)));
    assert.equal(clipboard, "'=1+1\n'=2");
    const twoRows = host.history.find(entry => entry.id === firstId);
    await host.copySelection(twoRows, { revision: twoRows.chart.revision, rows: [1, 0], column: 0 });
    assert.equal(clipboard, `Second\n${attack}`, 'in the order the grid shows the rows');
    await assert.rejects(host.copySelection(twoRows, { revision: twoRows.chart.revision, rows: [0, 2], column: 0 }), /Choose a column/);
    await assert.rejects(host.copySelection(twoRows, { revision: twoRows.chart.revision, rows: [0], column: 4 }), /Choose a column/);
    await grid.locator('[data-result-cell][data-result-column="0"]').first().click();
    assert.equal(await grid.locator('td.result-cell-range-selected').count(), 0);
    host.finish(firstId, firstResult);
    await lastPost;

    // Hide Column adds Show All Columns; a pinned column offers Unpin Column and Unpin All Columns.
    await grid.locator('thead th').nth(2).click({ button: 'right' });
    await menu.getByRole('menuitem', { name: 'Hide Column' }).click();
    assert.equal(await grid.locator('thead th').count(), 4);
    assert.equal(await page.evaluate(() => document.activeElement?.hasAttribute('data-result-cell')), true, 'the grid has the focus again');
    await grid.locator('thead th').nth(1).click({ button: 'right' });
    await menu.getByRole('menuitem', { name: 'Pin Column', exact: true }).click();
    await grid.locator('thead th').nth(1).click({ button: 'right' });
    const pinned = await rows();
    assert.deepEqual(pinned.slice(3, 10), ['Unpin Column', 'Unpin All Columns', '-', 'Hide Column', 'Hide Other Columns', 'Show All Columns',
      'Manage Columns… | Ctrl+F12']);
    await menu.getByRole('menuitem', { name: 'Show All Columns' }).click();
    assert.equal(await grid.locator('thead th').count(), 5);
    await grid.locator('thead th').nth(2).click({ button: 'right' });
    assert.deepEqual((await rows()).slice(3, 6), ['Pin Column', 'Pin Columns Up to Here', 'Unpin All Columns']);
    await menu.getByRole('menuitem', { name: 'Unpin All Columns' }).click();
    assert.equal(await grid.locator('th.result-pinned').count(), 0);

    // A short Database Output panel keeps the whole menu inside the panel and scrolls it.
    await page.setViewportSize({ width: 1280, height: 320 });
    await grid.locator('thead th').nth(2).click({ button: 'right' });
    const box = await menu.boundingBox();
    assert.ok(box.y >= 0 && box.y + box.height <= 320, JSON.stringify(box));
    await page.keyboard.press('End');
    const last = await page.evaluate(() => { const b = document.activeElement.getBoundingClientRect(); return [document.activeElement.textContent, b.top, b.bottom]; });
    assert.equal(last[0], 'Set Local Filter');
    assert.ok(last[1] >= box.y && last[2] <= box.y + box.height, 'the focused row is scrolled into view');
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 1280, height: 800 });
  });

  const errorText = '<img src=x onerror="window.__errorXss=true"> Query failed';
  const secondId = host.begin('SELECT missing', 'MySQL');
  host.finish(secondId, undefined, errorText);
  await lastPost;
  await t.test('errors are text, clear the grid and disable result actions; history restores an earlier result', async () => {
    assert.equal(await page.locator('#message').textContent(), errorText);
    // The result toolbar keeps SQL in its place, disabled, as DataGrip shows unavailable toolbar actions.
    assert.equal(await page.getByRole('button', { name: 'SQL', exact: true }).isDisabled(), true);
    assert.equal(await page.locator('#message').getAttribute('class'), 'error');
    assert.equal(await page.locator('#message img').count(), 0);
    assert.equal(await page.evaluate(() => window.__errorXss), undefined);
    assert.equal(await page.locator('#grid table').count(), 0);
    assert.equal(await page.locator('#copy').isDisabled(), true);
    assert.equal(await page.locator('#export').isDisabled(), true);
    await page.getByRole('tab', { name: `Result ${firstId}`, exact: true }).click();
    assert.equal(await page.locator('tbody td.null').textContent(), '<null>');
    assert.equal(await page.getByRole('tab', { name: `Result ${firstId}`, exact: true }).getAttribute('aria-selected'), 'true');
    assert.equal(await page.locator('#copy').isDisabled(), false);
  });

  const thirdId = host.begin('SELECT 1 WHERE false', 'Offline demo');
  await lastPost;
  await t.test('running and empty results have distinct states; refreshing a running result preserves a deliberately selected older tab', async () => {
    assert.match(await page.locator('#message').textContent(), /Running query/);
    assert.equal(await page.locator('#copy').isDisabled(), true);
    await page.getByRole('tab', { name: `Result ${firstId}`, exact: true }).click();
    host.finish(thirdId, { columns: ['empty'], rows: [], rowCount: 0, truncated: false, durationMs: 0.1 });
    await lastPost;
    assert.equal(await page.getByRole('tab', { name: `Result ${firstId}`, exact: true }).getAttribute('aria-selected'), 'true');
    await page.getByRole('tab', { name: `Result ${thirdId}`, exact: true }).click();
    assert.equal(await page.locator('#message').textContent(), 'Query completed. No rows returned.');
    assert.equal(await page.locator('thead th').nth(1).textContent(), 'empty');
    assert.equal(await page.locator('tbody tr').count(), 0);
    assert.equal(await page.locator('#copy').isDisabled(), false);
    await page.getByRole('button', { name: 'SQL', exact: true }).click();
    assert.equal(await page.locator('#result-query-sql-text').textContent(), 'SELECT 1 WHERE false');
    await page.getByRole('tab', { name: `Result ${firstId}`, exact: true }).click();
    assert.equal(await page.getByRole('dialog', { name: 'Query that produced this result' }).isVisible(), false);
    assert.equal(await page.getByRole('button', { name: 'SQL', exact: true }).getAttribute('aria-expanded'), 'false');
    await page.getByRole('tab', { name: `Result ${thirdId}`, exact: true }).click();
  });

  await t.test('write results show affected rows and manual transaction state without a read-only label', async () => {
    const id = host.begin('UPDATE tasks SET done = 1', 'test · console-2', { readOnly: false, sessionId: 'console-2' });
    host.finish(id, { columns: [], rows: [], rowCount: 0, affectedRows: 2, warningCount: 1, durationMs: 1, state: { autocommit: false, inTransaction: true } });
    await lastPost;
    assert.equal(await page.locator('#message').textContent(), 'Statement completed. 2 rows affected.');
    assert.match(await page.locator('#status').textContent(), /2 rows affected.*writes.*manual commit.*transaction.*1 warnings/);
    assert.doesNotMatch(await page.locator('#status').textContent(), /read only/);
  });

  await t.test('an interrupted write preserves the unknown outcome and does not invite blind retry', async () => {
    const id = host.begin('UPDATE tasks SET done = 1', 'test · console-2', { readOnly: false });
    host.finish(id, undefined, 'Connection lost.', { outcomeUnknown: true, needsReconnect: true });
    await lastPost;
    assert.match(await page.locator('#message').textContent(), /write may have completed.*Inspect the database before retrying/);
    assert.match(await page.locator('#status').textContent(), /Write outcome unknown/);
    assert.equal(await page.locator('#export').isDisabled(), true);
  });

  await t.test('history is bounded to forty records', async () => {
    for (let count = 0; count < 42; count++) {
      const id = host.begin('SELECT 1', 'Offline demo');
      host.finish(id, { columns: ['n'], rows: [[1]], rowCount: 1, truncated: false, durationMs: 1 });
    }
    await lastPost;
    assert.equal(await page.locator('#tabs button').count(), 40);
    assert.equal(await page.getByRole('tab', { name: `Result ${firstId}`, exact: true }).count(), 0);
  });

  await t.test('Grid and Record send only the captured row identity when following a foreign key', async () => {
    const id = host.begin('SELECT id FROM employees', 'Read-only table');
    host.finish(id,{columns:['id'],rows:[[1]],rowCount:1,durationMs:1,
      state:{readOnly:true,autocommit:true},edit:{
        modelId:'captured-relation',table:'employees',rowIds:['saved-employee'],columns:[{name:'id',type:'int'}]
      }});
    await lastPost;
    for (const mode of ['grid','record']) {
      await showResultAs(page, mode);
      if (mode === 'grid') {
        const hit = await page.getByRole('button',{name:'Open related rows for row 1'}).evaluate(button => {
          const rect = button.getBoundingClientRect();
          const target = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
          return { clickable: target === button || button.contains(target),
            button: rect.toJSON(), target: target?.outerHTML.slice(0, 120) };
        });
        assert.equal(hit.clickable, true, JSON.stringify(hit));
      }
      await page.getByRole('button',{name:'Open related rows for row 1'}).click();
      await page.waitForFunction(value => window.__completed.filter(message => message.type==='openRelatedRows' && message.id===value.id).length >= value.count,
        {id,count:mode==='grid'?1:2});
      assert.deepEqual(relatedSelection,{id,modelId:'captured-relation',rowId:'saved-employee'});
    }
    await page.locator('#tabs [role="tab"][aria-selected="true"] .result-tab-close').click();
    await page.waitForFunction(value => window.__completed.some(message => message.type==='closeResult' && message.id===value),id);
    await lastPost;
  });

  await t.test('related previews return to the exact retained record row', async () => {
    const source = host.begin('SELECT name FROM departments', 'Source table');
    host.finish(source, { columns: ['name'], rows: [['first source'], ['second source']], rowCount: 2, durationMs: 1,
      state: { readOnly: true, autocommit: true }, edit: { modelId: 'source-related', table: 'departments',
        rowIds: ['first-id', 'second-id'], columns: [{ name: 'name', type: 'varchar(64)' }] } });
    await lastPost;
    await showResultAs(page, 'record');
    assert.equal(await page.locator('.result-fields dd').first().textContent(), 'first source');
    const target = host.begin('SELECT name FROM employees', 'Related table', {
      relatedOrigin: { id: source, modelId: 'source-related', rowId: 'second-id' }
    });
    host.finish(target, { columns: ['name'], rows: [['related']], rowCount: 1, durationMs: 1 });
    await lastPost;
    await page.getByRole('button', { name: 'Back to Source Row' }).click();
    await page.waitForFunction(() => document.querySelector('.result-fields dd')?.textContent === 'second source');
    assert.equal(await page.getByRole('button', { name: 'Back to Source Row' }).count(), 0);
  });

  await t.test('Grid keyboard movement follows visible columns and retains focus across result refreshes', async () => {
    const id = host.begin('SELECT id, label, note FROM grid_keyboard', 'Keyboard fixture');
    host.finish(id, { columns: ['id', 'label', 'note'], rows: [[1, 'One', 'Other'], [2, 'Two', 'Last']],
      rowCount: 2, durationMs: 1 });
    await lastPost;
    const cell = page.locator('#grid td[data-result-cell]');
    const focused = page.locator('#grid td[data-result-cell]:focus');
    assert.equal(await cell.and(page.locator('[tabindex="0"]')).count(), 1);
    await cell.first().focus();
    await page.keyboard.press('ArrowRight');
    assert.equal(await focused.textContent(), 'One');
    await page.keyboard.press('ArrowDown');
    assert.equal(await focused.textContent(), 'Two');
    await page.keyboard.press('End');
    assert.equal(await focused.textContent(), 'Last');
    await page.keyboard.press('Home');
    assert.equal(await focused.textContent(), '2');
    await page.keyboard.press('ArrowLeft');
    assert.equal(await focused.textContent(), '2');
    host.editState(id, { editMessage: 'Retained focus' });
    await lastPost;
    assert.equal(await focused.textContent(), '2');
    await showResultAs(page, 'record');
    assert.equal(await page.locator('#grid dd').first().textContent(), '2');
    await showResultAs(page, 'grid');
    await page.locator('#result-columns').click();
    await page.getByRole('checkbox', { name: 'Show column 2 label' }).uncheck();
    await page.getByRole('checkbox', { name: 'Pin column 3 note' }).check();
    await page.locator('#result-column-cancel').click();
    await cell.first().focus();
    await page.keyboard.press('Home');
    assert.equal(await focused.textContent(), 'Other');
    await page.keyboard.press('ArrowRight');
    assert.equal(await focused.textContent(), '1');
    await page.keyboard.press('ArrowUp');
    assert.equal(await focused.textContent(), '1');
    assert.equal(await cell.and(page.locator('[tabindex="0"]')).count(), 1);
  });

  await t.test('a grid selects rows times columns with the mouse and the keys, as DataGrip does', async () => {
    const id = host.begin('SELECT c, a, b, d FROM grid_selection', 'Selection fixture');
    const numbers = { type: 8, characterSet: 63 };
    host.finish(id, { columns: ['c', 'a', 'b', 'd'], fields: [numbers, numbers, { type: 253, characterSet: 45 }, numbers],
      rows: [['10', '1', 'x', '5'], ['20', '2', 'y', '6'], ['30', '3', 'z', '7'], ['40', '4', 'w', '8']], rowCount: 4, durationMs: 1 });
    await lastPost;
    const grid = page.locator('#grid'), corner = grid.locator('th.row-number'), head = column => grid.locator('thead th').nth(column);
    const rowHead = row => grid.locator('tbody tr').nth(row - 1).locator('td.row-number'), cell = (row, column) => grid.locator('tbody tr').nth(row - 1).locator('td').nth(column);
    // What the status bar is told: the sum, how many cells in how many rows, and the place; and what is filled on screen.
    const sees = async (value, count, rows, place, label) => {
      const wanted = [value, count, rows, ...place].join();
      await page.waitForFunction(wanted => window.__gridSeen() === wanted, wanted, { timeout: 3000 }).catch(async () => assert.equal(await page.evaluate(() => window.__gridSeen()), wanted, label));
      const filled = await grid.evaluate(grid => { const table = grid.querySelector('table'); return grid.querySelectorAll(table.classList.contains('result-grid-ranged') ? 'td.result-cell-range-selected' : 'td.result-cell-selected').length; });
      assert.equal(filled, count, label);
    };
    await page.evaluate(() => { window.__gridSeen = () => { const status = window.__completed.findLast(message => message.type === 'gridStatus')?.status; return status && [status.value, status.cells, status.rows, status.row, status.column].join(); }; });
    const nothing = ['Not enough values', 0, 0, [0, 0]];
    const run = async steps => { for (const [label, act, ...seen] of steps) { await act(); await sees(...seen, label); } };
    const key = name => () => page.keyboard.press(name), press = (target, ...modifiers) => () => target.click({ modifiers });
    assert.deepEqual(await cell(1, 1).evaluate(cell => [getComputedStyle(cell).textAlign, cell.classList.contains('numeric')]), ['right', true], 'numbers that arrive as text stand at the right end too');
    assert.equal(await cell(1, 3).evaluate(cell => cell.classList.contains('numeric')), false);
    await run([
      ['a cell', press(cell(1, 1)), '10', 1, 1, [1, 1]],
      ['Shift+Right', key('Shift+ArrowRight'), '11', 2, 1, [1, 1]],
      ['Shift+Down', key('Shift+ArrowDown'), '33', 4, 2, [1, 1]],
      ['Left', key('ArrowLeft'), '20', 1, 1, [2, 1]],
      ['Ctrl+A', key('Control+a'), '136', 16, 4, [1, 1]],
      ['Down after Ctrl+A', key('ArrowDown'), '30', 1, 1, [3, 1]],
      ['Shift+End', key('Shift+End'), '40', 4, 1, [3, 1]],
      ['Home', key('Home'), '30', 1, 1, [3, 1]],
      ['Ctrl+End', key('Control+End'), '40', 1, 1, [4, 1]],
      ['Ctrl+Home', key('Control+Home'), '10', 1, 1, [1, 1]],
      ['PageDown', key('PageDown'), '40', 1, 1, [4, 1]],
      ['Shift+PageUp', key('Shift+PageUp'), '100', 4, 4, [1, 1]],
      ['a cell again', press(cell(3, 2)), '3', 1, 1, [3, 2]],
      ['Shift+click back', press(cell(1, 1), 'Shift'), '66', 6, 3, [1, 1]],
      ['Down goes from the cell clicked last', key('ArrowDown'), '20', 1, 1, [2, 1]],
      ['another', press(cell(1, 1)), '10', 1, 1, [1, 1]],
      ['Ctrl+click joins row and column', press(cell(3, 2), 'Control'), '44', 4, 2, [1, 1]],
      ['Shift+click starts from there', press(cell(4, 3), 'Shift'), '7', 4, 2, [3, 2]],
      ['a cell', press(cell(3, 2)), '3', 1, 1, [3, 2]],
      ['join', press(cell(1, 1), 'Control'), '44', 4, 2, [1, 1]],
      ['Ctrl+click again takes away', press(cell(1, 1), 'Control'), '3', 1, 1, [3, 2]],
      ['Right goes from the cell clicked last', key('ArrowRight'), '1', 1, 1, [1, 2]],
      ['a row number', press(rowHead(2)), '28', 4, 1, [2, 1]],
      ['Shift+click a row number', press(rowHead(4), 'Shift'), '120', 12, 3, [2, 1]],
      ['Ctrl+click a row number', press(rowHead(1), 'Control'), '136', 16, 4, [1, 1]],
      ['and again', press(rowHead(3), 'Control'), '96', 12, 3, [1, 1]],
      ['a row number', press(rowHead(2)), '28', 4, 1, [2, 1]],
      ['Shift+Down takes the next row', key('Shift+ArrowDown'), '68', 8, 2, [2, 1]],
      ['a row number', press(rowHead(2)), '28', 4, 1, [2, 1]],
      ['Shift+Right leaves the first column', key('Shift+ArrowRight'), '8', 3, 1, [2, 2]],
      ['a column head', press(head(1)), '100', 4, 4, [1, 1]],
      ['Shift+click a head', press(head(3), 'Shift'), '110', 12, 4, [1, 1]],
      ['Ctrl+click a head', press(head(2), 'Control'), '100', 8, 4, [1, 1]],
      ['a column head', press(head(1)), '100', 4, 4, [1, 1]],
      ['Ctrl+click the only one', press(head(1), 'Control'), ...nothing],
      ['a column head', press(head(1)), '100', 4, 4, [1, 1]],
      ['Shift+Right', key('Shift+ArrowRight'), '110', 8, 4, [1, 1]],
      ['Down leaves one cell', key('ArrowDown'), '2', 1, 1, [2, 2]],
      ['the corner', press(corner), '136', 16, 4, [1, 1]],
      ['Shift+Up', key('Shift+ArrowUp'), '84', 12, 3, [1, 1]],
      ['the corner', press(corner), '136', 16, 4, [1, 1]],
      ['the corner again', press(corner), ...nothing],
      ['a cell', press(cell(3, 2)), '3', 1, 1, [3, 2]],
      ['Shift+Space', key('Shift+Space'), '40', 4, 1, [3, 1]],
      ['Right', key('ArrowRight'), '3', 1, 1, [3, 2]],
      ['Ctrl+Space', key('Control+Space'), '10', 4, 4, [1, 2]],
      ['Down', key('ArrowDown'), '2', 1, 1, [2, 2]],
      ['Ctrl+W, the column', key('Control+w'), '10', 4, 4, [1, 2]],
      ['Ctrl+W, the row', key('Control+w'), '28', 4, 1, [2, 1]],
      ['Ctrl+W, everything', key('Control+w'), '136', 16, 4, [1, 1]],
      ['Ctrl+Shift+W, the row', key('Control+Shift+w'), '28', 4, 1, [2, 1]],
      ['Ctrl+Shift+W, the column', key('Control+Shift+w'), '10', 4, 4, [1, 2]],
      ['Ctrl+Shift+W, the cell', key('Control+Shift+w'), '2', 1, 1, [2, 2]],
      ['a cell', press(cell(1, 1)), '10', 1, 1, [1, 1]],
      ['dragging over cells', () => cell(2, 2).hover().then(() => page.mouse.down()).then(() => cell(3, 3).hover()).then(() => cell(4, 4).hover()).then(() => page.mouse.up()), '30', 9, 3, [2, 2]],
      ['dragging over row numbers', () => rowHead(3).hover().then(() => page.mouse.down()).then(() => rowHead(2).hover()).then(() => page.mouse.up()), '68', 8, 2, [2, 1]],
      ['moving without the button does nothing', () => cell(1, 1).hover(), '68', 8, 2, [2, 1]]
    ]);
    assert.equal(await page.evaluate(() => String(getSelection())), '', 'dragging selects no text');
    assert.equal(await grid.locator('tr.result-row-selected[aria-selected="true"]').count(), 2);
    // Drawing the grid again keeps what is selected; the menu opened inside of it too.
    host.editState(id, { editMessage: 'Drawn again' });
    await lastPost;
    await sees('68', 8, 2, [2, 1], 'drawn again');
    await cell(3, 2).click({ button: 'right' });
    await page.locator('#result-cell-menu').waitFor();
    await page.keyboard.press('Escape');
    await sees('68', 8, 2, [2, 1], 'a menu inside of the selection');
    // Several columns are copied with the chosen data extractor, one column as one value a line.
    const record = host.history.find(entry => entry.id === id), { revision } = record.chart;
    await cell(1, 2).click();
    await cell(3, 1).click({ modifiers: ['Control'] });
    await page.keyboard.press('Control+c');
    await page.waitForFunction(id => window.__completed.some(message => message.id === id && message.type === 'copySelection' && message.columns), id);
    assert.deepEqual(await page.evaluate(id => { const { rows, columns } = window.__completed.findLast(message => message.id === id && message.type === 'copySelection'); return { rows, columns }; }, id), { rows: [0, 2], columns: [0, 1] });
    assert.equal(clipboard, '10,1\n30,3');
    await assert.rejects(host.copySelection(record, { revision, rows: [0], columns: [4] }), /Choose rows and columns/);
    await assert.rejects(host.copySelection(record, { revision, rows: [0, 0], columns: [1, 2] }), /Choose rows and columns/);
  });

  await t.test('Windows grid shortcuts and revision-zero Documentation keep staged cells available', async () => {
    const catalogIdentity = { connection: 'grid-keys', database: 'sample', epoch: 1 };
    const id = host.begin('SELECT id, label, note FROM grid_keys', 'Grid shortcuts', { readOnly: false, catalogIdentity });
    host.finish(id, { columns: ['id', 'label', 'note'], rows: [[1, 'Apple', 'First'], [2, 'Pear', 'Second']],
      rowCount: 2, durationMs: 1, edit: { modelId: 'grid-keys', table: 'grid_keys', canEdit: true,
        rowIds: ['one', 'two'], columns: [
          { name: 'id', type: 'int', editable: false },
          { name: 'label', type: 'varchar(40)', editable: true, required: false },
          { name: 'note', type: 'varchar(40)', editable: true, nullable: true }
        ] } });
    // Some retained result surfaces start at revision zero. Keep that value valid in both entry routes.
    host.history.find(item => item.id === id).chart.revision = 0;
    host.send();
    await lastPost;
    assert.equal(host.history.find(item => item.id === id).chart.revision, 0);
    const grid = page.locator('#grid');
    const edited = (row, column) => grid.getByRole('button', { name: 'Edit row ' + row + ' column ' + column });
    const { keyboard } = page;
    const sent = type => page.evaluate(({ id, type }) => window.__sent.filter(item => item.id === id && item.type === type), { id, type });
    await page.evaluate(() => {
      window.__resultForwardedKeys = [];
      window.addEventListener('keydown', event => {
        if (event.ctrlKey || event.altKey || event.shiftKey || event.metaKey) {
          window.__resultForwardedKeys.push([event.code, event.ctrlKey, event.altKey, event.shiftKey, event.metaKey].join('/'));
        }
      });
    });
    const forwarded = () => page.evaluate(() => window.__resultForwardedKeys);

    await edited('one', 'label').press('Control+g');
    const rowPicker = page.locator('#result-row-picker[open]');
    await rowPicker.locator('input').fill('2:3');
    await keyboard.press('Control+Enter');
    assert.equal(await rowPicker.isVisible(), true);
    await keyboard.press('Enter');
    assert.equal(await rowPicker.isVisible(), false);
    assert.equal(await grid.locator(':focus').textContent(), 'Second');
    await keyboard.press('Alt+Shift+b');
    assert.deepEqual((await sent('revealResultObject')).map(message => message.column), [2]);
    assert.ok(!(await forwarded()).some(key => /^Key[GB]\//.test(key)));
    await keyboard.press('Control+c');
    await page.waitForFunction(id => window.__completed.some(message => message.id === id && message.type === 'copySelection'), id);
    assert.equal(clipboard, 'Second');
    // Ctrl+Q shows the value below the cell, as DataGrip 2026.3 does; the link turns it to the transposed form and back,
    // and Ctrl+Q again opens the Documentation tool window.
    await keyboard.press('Control+q');
    const valueDoc = page.locator('.result-value-doc'), cellsOf = () => valueDoc.locator('tr').evaluateAll(rows => rows.map(row => [...row.cells].map(item => item.textContent)));
    assert.equal(await valueDoc.locator('pre').textContent(), 'Second');
    assert.deepEqual(await sent('documentResultCell'), []);
    await valueDoc.getByRole('link', { name: 'Transposed mode' }).click();
    const transposed = await cellsOf();
    assert.deepEqual([transposed[0], transposed.map(line => line[0]).slice(1), transposed.at(-1)], [['Column', 'Value (1)'], ['id', 'label', 'note'], ['note', 'Second']]);
    await valueDoc.getByRole('link', { name: 'Regular mode' }).click();
    assert.equal(await valueDoc.locator('pre').textContent(), 'Second');
    // More lists the rows DataGrip 2026.3 lists there; Escape closes the menu and leaves the popup.
    await valueDoc.getByRole('button', { name: 'More' }).click();
    const moreMenu = page.getByRole('menu', { name: 'More' });
    assert.deepEqual(await moreMenu.locator('button').evaluateAll(items => items.map(item => [item.querySelector('.title').textContent, item.disabled, item.getAttribute('aria-checked')])),
      [['Open in Documentation Tool Window', false, null], ['Show Documentation Popup First', false, 'true'], ['Show on Mouse Move', false, 'true'],
        ['Adjust Font Size…', false, null], ['Back', true, null], ['Forward', true, null]]);
    // A press on a mark asks the extension and leaves the menu open; its answer turns the mark and sets the size of the popup.
    await moreMenu.getByRole('menuitemcheckbox', { name: 'Show on Mouse Move' }).click();
    assert.deepEqual((await sent('documentationOption')).map(message => [message.name, Number.isFinite(message.x), Number.isFinite(message.y)]), [['onHover', true, true]]);
    assert.equal(await moreMenu.count(), 1);
    assert.equal(await moreMenu.locator('[data-option="onHover"]').getAttribute('aria-checked'), 'false', 'the mark turns at the press');
    const answer = documentation => page.evaluate(documentation => window.postMessage({ type: 'documentationOptions', documentation }, '*'), documentation);
    await answer({ popupFirst: true, onHover: false, fontSize: 18 });
    await page.waitForFunction(() => getComputedStyle(document.querySelector('.result-value-doc')).fontSize === '18px');
    assert.equal(await moreMenu.locator('[data-option="onHover"]').getAttribute('aria-checked'), 'false');
    await answer({ popupFirst: true, onHover: true, fontSize: 13 });
    await page.waitForFunction(() => document.querySelector('[data-option="onHover"]')?.getAttribute('aria-checked') === 'true');
    await keyboard.press('Escape');
    assert.equal(await moreMenu.count(), 0);
    assert.equal(await valueDoc.count(), 1);
    await keyboard.press('Control+q');
    assert.equal(await valueDoc.count(), 0);
    await page.waitForFunction(id => window.__completed.some(message => message.id === id && message.type === 'documentResultCell'), id);
    // The tool window gets what the popup showed, under the range of the cells.
    const { view: secondView, ...secondCell } = statementSelection;
    assert.deepEqual(secondCell, { command: 'rocketbrain.sql.documentationFromGrid',
      resultId: id, revision: host.history.find(item => item.id === id).chart.revision,
      rowNumber: 2, column: 2, columnName: 'note', columnType: 'varchar(40)',
      sourceLabel: 'Grid shortcuts', value: 'Second' });
    assert.deepEqual([secondView.range, secondView.single, secondView.mode, secondView.regular, secondView.transposed.head],
      ['[2x3]', 'Second', 'regular', { head: ['note'], rows: [['Second']] }, ['Column', 'Value (1)']]);
    const selectedCell = host.history.find(item => item.id === id);
    assert.throws(() => host.captureCellDocumentation(selectedCell, {
      revision: selectedCell.chart.revision - 1, rowNumber: 2, column: 2,
      modelId: 'grid-keys', rowId: 'two' }), /changed/);
    assert.equal(await edited('one', 'note').count(), 1, 'grid remains after Documentation');
    const previousTrust = vscode.workspace.isTrusted;
    vscode.workspace.isTrusted = true;
    try {
      await keyboard.press('Control+Alt+b');
      await page.waitForFunction(id => window.__completed.some(message => message.id === id && message.type === 'openResultObjectDefinition'), id);
      assert.deepEqual(openedDefinition, { catalog: catalogIdentity, target: { schema: 'sample', name: 'grid_keys', column: 'note' } });
      assert.ok(!(await forwarded()).some(key => /^Key[BC]\//.test(key)));
      assert.equal(await edited('one', 'note').count(), 1, 'grid remains after source action');
    } finally { vscode.workspace.isTrusted = previousTrust; }
    await edited('one', 'note').press('Control+Alt+n');
    assert.equal(await edited('one', 'note').textContent(), '<null>');
    await edited('one', 'label').press('Control+Alt+d');
    assert.equal(await edited('one', 'label').textContent(), '<default>');
    await edited('one', 'note').press('Control+Alt+z');
    await edited('one', 'label').press('Control+Alt+z');
    assert.equal(await edited('one', 'note').textContent(), 'First');
    assert.equal(await edited('one', 'label').textContent(), 'Apple');

    const menu = page.getByRole('menu', { name: 'Result cell actions' });
    await edited('one', 'label').press('Control+Shift+F10');
    assert.equal(await menu.isVisible(), false);
    await edited('one', 'label').press('Shift+F10');
    assert.equal(await menu.isVisible(), true);
    const focusedMenuItem = menu.locator(':focus');
    const initialMenuFocus = await focusedMenuItem.textContent();
    await keyboard.press('Control+Alt+ArrowDown');
    assert.equal(await focusedMenuItem.textContent(), initialMenuFocus);
    await keyboard.press('ArrowDown');
    assert.notEqual(await focusedMenuItem.textContent(), initialMenuFocus);
    await keyboard.press('Escape');

    await edited('one', 'label').press('Shift+F10');
    await menu.getByRole('menuitem', { name: 'Quick Documentation Ctrl+Q', exact: true }).click();
    assert.equal(await valueDoc.locator('pre').textContent(), 'Apple');
    await keyboard.press('Escape');
    assert.equal(await valueDoc.count(), 0);
    // Open in Documentation Tool Window does what Ctrl+Q again does.
    await edited('one', 'label').press('Control+q');
    await valueDoc.getByRole('button', { name: 'More' }).click();
    await page.getByRole('menuitem', { name: 'Open in Documentation Tool Window' }).click();
    assert.equal(await valueDoc.count(), 0);
    await page.waitForFunction(id => window.__completed.filter(message => message.id === id &&
      message.type === 'documentResultCell').length === 2, id);
    const { view: firstView, ...firstCell } = statementSelection;
    assert.deepEqual(firstCell, { command: 'rocketbrain.sql.documentationFromGrid',
      resultId: id, revision: host.history.find(item => item.id === id).chart.revision,
      rowNumber: 1, column: 1, columnName: 'label', columnType: 'varchar(40)',
      sourceLabel: 'Grid shortcuts', value: 'Apple' });
    assert.equal(firstView.range, '[1x2]');
    // The cells of a column: a table under the name of the column, below the last of them.
    await edited('one', 'label').press('Control+Space');
    await edited('one', 'label').press('Control+q');
    const column = await cellsOf(), below = await page.evaluate(() => [document.querySelector('.result-value-doc').getBoundingClientRect().top,
      Math.max(...[...document.querySelectorAll('[data-result-cell]')].map(item => item.getBoundingClientRect().bottom))]);
    assert.deepEqual([column.length, column[0], column[1]], [3, ['label'], ['Apple']]);
    assert.ok(Math.abs(below[0] - below[1]) < 1, String(below));
    await keyboard.press('Escape');
    assert.equal(await valueDoc.count(), 0);

    await edited('one', 'label').press('Control+F12');
    assert.equal(await page.getByRole('dialog', { name: 'Manage Columns' }).isVisible(), true);
    await page.locator('#result-column-search').fill('note');
    await page.getByRole('option', { name: 'note' }).focus();
    await keyboard.press('Control+Enter');
    assert.equal(await page.locator('#result-column-picker').isVisible(), true);
    await keyboard.press('Enter');
    assert.equal(await page.locator('#result-column-picker').isVisible(), false);
    assert.equal(await grid.locator(':focus').textContent(), 'First');

    await keyboard.press('Control+f');
    const query = page.locator('#result-find-input');
    await query.fill('e');
    const initialMatch = await page.locator('#result-find-status').textContent();
    assert.match(initialMatch, /of 3 matches/);
    await keyboard.press('Control+Enter');
    await keyboard.press('Control+Alt+Shift+Enter');
    assert.equal(await page.locator('#result-find-status').textContent(), initialMatch);
    await keyboard.press('Enter');
    assert.notEqual(await page.locator('#result-find-status').textContent(), initialMatch);
    await keyboard.press('Shift+Enter');
    assert.equal(await page.locator('#result-find-status').textContent(), initialMatch);
    await keyboard.press('Alt+8');
    await keyboard.press('Control+Alt+Shift+f');
    const shellKeys = await forwarded();
    assert.ok(shellKeys.includes('F10/true/false/true/false'));
    assert.ok(shellKeys.includes('Digit8/false/true/false/false'));
    assert.ok(shellKeys.includes('KeyF/true/true/true/false'));
    assert.ok(!shellKeys.includes('F10/false/false/true/false'));
    assert.ok(!shellKeys.some(key => key.startsWith('Enter/true/')));
    assert.equal((await sent('reviewChanges')).length, 0);
    assert.equal((await sent('submitCommitChanges')).length, 0);
    await query.fill('SECOND');
    assert.equal(await page.locator('#result-find-status').textContent(), '1 of 1 matches');
    await keyboard.press('Escape');
    assert.equal(await grid.locator(':focus').textContent(), 'Second');

    const stage = async (row, column, value) => {
      await edited(row, column).press('Shift+Enter');
      const valueEditor = page.locator('#cell-value-dialog');
      assert.equal(await valueEditor.isVisible(), true);
      const input = valueEditor.locator('#cell-value');
      await input.fill(value);
      const keysBefore = (await forwarded()).length;
      const draftsBefore = (await sent('draftChanged')).length;
      await keyboard.press('Alt+8');
      await keyboard.press('Shift+Escape');
      const keysWhileEditing = (await forwarded()).slice(keysBefore);
      assert.ok(!keysWhileEditing.includes('Digit8/false/true/false/false'));
      assert.ok(!keysWhileEditing.includes('Escape/false/false/true/false'));
      assert.equal(await input.evaluate(element => document.activeElement === element), true);
      assert.equal(await input.inputValue(), value);
      assert.equal((await sent('draftChanged')).length, draftsBefore);
      await keyboard.press('Control+Enter');
      assert.equal(await valueEditor.isVisible(), false);
      assert.equal(await edited(row, column).textContent(), value);
      assert.equal((await sent('draftChanged')).length, draftsBefore + 1);
    };
    await stage('one', 'label', 'Apples');
    await stage('one', 'note', 'Stays staged');
    await edited('one', 'label').press('Control+Alt+z');
    assert.equal(await edited('one', 'label').textContent(), 'Apple');
    assert.equal(await edited('one', 'note').textContent(), 'Stays staged');
    await lastPost;

    await keyboard.press('Control+Enter');
    await page.waitForFunction(id => window.__completed.some(message => message.id === id && message.type === 'submitChanges'), id);
    assert.equal((await sent('reviewChanges')).length, 0);
    assert.deepEqual((await sent('submitChanges'))[0].changes.updates, [
      { rowId: 'one', values: { note: { kind: 'value', text: 'Stays staged' } } }
    ]);
    assert.equal((await sent('applyChanges')).length, 0);
    assert.equal((await sent('commitChanges')).length, 0);
    await lastPost;

    await edited('one', 'note').press('Alt+Insert');
    assert.equal(await grid.locator('tr.inserted').count(), 1);
    assert.equal(await grid.locator('tr.inserted :focus').count(), 1);
    await keyboard.press('Alt+Delete');
    assert.equal(await grid.locator('tr.inserted').count(), 0);
    await edited('two', 'label').press('Shift+Space');
    assert.equal(await grid.locator('tr[aria-selected="true"]').count(), 1);
    await keyboard.press('Control+y');
    assert.equal(await grid.locator('tr.deleted').count(), 1);
    await keyboard.press('Control+Alt+z');
    assert.equal(await grid.locator('tr.deleted').count(), 0);
    host.editState(id, { readOnly: true, hasDraft: false });
    await lastPost;
  });

  await t.test('SQL NULL, Cancel, Escape and successful Stage restore the right grid or record cell', async () => {
    const columns = [{name: 'id', type: 'int', editable: false},
      {name: 'label', type: 'varchar(40)', editable: true, nullable: false},
      {name: 'note', type: 'varchar(40)', editable: true, nullable: true}];
    const id = host.begin('SELECT id, label, note FROM edit_keyboard', 'Editor fixture', { readOnly: false });
    const sample = { columns: columns.map(column => column.name), rows: [[1, 'One', null], [2, 'Two', 'note']],
      rowCount: 2, durationMs: 1, edit: { modelId: 'keyboard-first', table: 'edit_keyboard', canEdit: true,
        columns, rowIds: ['one', 'two'] } };
    host.finish(id, sample);
    await lastPost;
    const editor = page.locator('#cell-editor');
    const focused = page.locator(':focus');
    const edited = (...key) => page.getByRole('button', { name: 'Edit row ' + key[0] + ' column ' + key[1] });
    const changesSent = () => page.evaluate(id => window.__sent.filter(message => message.id === id && message.type === 'draftChanged').length, id);
    const initial = await changesSent();

    await page.setViewportSize({ width: 660, height: 300 });
    try {
      await page.locator('#result-content').evaluate(element => { element.scrollTop = 0; });
      const firstEditableRow = await page.locator('#grid tbody tr').first().boundingBox();
      assert.ok(firstEditableRow && firstEditableRow.y + firstEditableRow.height <= 300, 'The first editable table row is cut off.');
      const sections = await page.locator('#result-content').evaluate(content =>
        [...content.children].filter(element => element.getClientRects().length &&
          getComputedStyle(element).display !== 'none').map(element => ({
          id: element.id, top: element.getBoundingClientRect().top,
          bottom: element.getBoundingClientRect().bottom
        })));
      for (let index = 1; index < sections.length; index++) {
        assert.ok(sections[index - 1].bottom <= sections[index].top + 1,
          `${sections[index - 1].id} overlaps ${sections[index].id} in a narrow panel.`);
      }
      await edited('one', 'label').click({ button: 'right' });
      await page.getByRole('menu', { name: 'Result cell actions' }).getByRole('menuitem', { name: 'Edit Enter', exact: true }).click();
      assert.equal(await editor.isVisible(), true);
      await editor.getByRole('button', { name: 'Cancel' }).click();
    } finally {
      await page.setViewportSize({ width: 1280, height: 800 });
    }

    await edited('one', 'note').press('F2');
    assert.equal(await focused.getAttribute('id'), 'cell-null');
    assert.equal(await page.locator('#cell-value').isDisabled(), true);
    await page.keyboard.press('Escape');
    assert.equal(await editor.isVisible(), false);
    assert.equal(await focused.getAttribute('aria-label'), 'Edit row one column note');

    await edited('one', 'label').click({ button: 'right' });
    await page.getByRole('menu', { name: 'Result cell actions' }).getByRole('menuitem', { name: 'Edit Enter', exact: true }).click();
    assert.equal(await page.locator('#copy-cell').isDisabled(), true);
    await page.locator('#cell-value').fill('discard this');
    await page.keyboard.press('Shift+Escape');
    assert.equal(await editor.isVisible(), true);
    await page.evaluate(() => window.dispatchEvent(new MessageEvent('message', { data: { type: 'focusDatabaseOutput' } })));
    assert.equal(await page.locator('#database-output').isVisible(), false);
    assert.equal(await page.locator('#cell-value').inputValue(), 'discard this');
    await page.locator('#cell-value').dispatchEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true });
    assert.equal(await editor.isVisible(), true);
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    assert.equal(await focused.getAttribute('aria-label'), 'Edit row one column label');
    assert.equal(await edited('one', 'label').textContent(), 'One');
    assert.equal(await changesSent(), initial);

    await showResultAs(page, 'record');
    await edited('one', 'label').press('F2');
    await page.locator('#cell-value').fill('staged by keyboard');
    await page.getByRole('button', { name: 'Stage Cell' }).click();
    assert.equal(await focused.getAttribute('aria-label'), 'Edit row one column label');
    assert.equal(await focused.textContent(), 'staged by keyboard');
    assert.equal(await changesSent(), initial + 1);
    await edited('one', 'note').press('Enter');
    await page.keyboard.press('Escape');
    assert.equal(await focused.getAttribute('aria-label'), 'Edit row one column note');
    assert.equal(await changesSent(), initial + 1);

    await edited('one', 'label').press('F2');
    host.finish(id, { ...sample, edit: { ...sample.edit, modelId: 'keyboard-reloaded', rowIds: ['new-one', 'new-two'] } });
    await lastPost;
    assert.equal(await editor.isVisible(), false);
    assert.equal(await focused.getAttribute('role'), 'tab');
    assert.equal(await changesSent(), initial + 1);
    host.editState(id, { readOnly: true, hasDraft: false });
    await lastPost;
  });

  await t.test('Grid and Record share staged cells and review; a named table retains display settings after reopening', async () => {
    const connection = tableLayoutConnectionKey({ host: 'localhost', database: 'fixture', user: 'test' });
    const table = 'records';
    const allColumns = [
      { name: 'id', type: 'int', primaryKey: true, editable: false, insertable: false, nullable: false },
      { name: 'label', type: 'varchar(100)', editable: true, insertable: true, nullable: false },
      { name: 'note', type: 'varchar(100)', editable: true, insertable: true, nullable: true }
    ];
    const sample = {
      columns: allColumns.map(column => column.name), rows: [[1, 'First', 'original'], [2, 'Second', null]],
      rowCount: 2, durationMs: 1, edit: { modelId: 'model-a', table, canEdit: true, columns: allColumns, rowIds: ['a', 'b'] }
    };
    const id = host.begin('SELECT * FROM records', 'fixture', { tableLayoutConnection: connection, table, readOnly: false });
    host.finish(id, sample);
    await lastPost;
    await page.getByRole('button', { name: 'Import Large File…' }).click();
    assert.equal(await page.evaluate(() => window.__sent.some(message => message.type === 'streamImport')), true,
      'large import button must send its action');
    await page.waitForFunction(id => window.__completed.some(message => message.type === 'streamImport' && message.id === id), id);
    await lastPost;
    assert.deepEqual(streamedFrom.at(-1), { id, table });

    await showResultAs(page, 'record');
    assert.equal(await page.getByRole('button', { name: 'Edit row a column id' }).count(), 0);
    await page.getByRole('button', { name: 'Edit row a column label' }).press('Enter');
    await page.locator('#cell-value').fill('Draft Record');
    await page.getByRole('button', { name: 'Stage Cell' }).click();
    assert.equal(await page.locator('.result-record dd.modified').textContent(), 'Draft Record');
    assert.equal(await page.locator('#result-view option[value=tree]').isDisabled(), true);
    assert.equal(await page.locator('#result-view option[value=text]').isDisabled(), true);
    assert.equal(await page.locator('#result-view option[value=transpose]').isDisabled(), true);
    assert.equal(await page.locator('#export').isDisabled(), true);
    assert.equal(await page.locator('#copy').isDisabled(), true);
    await showResultAs(page, 'grid');
    assert.equal(await page.getByRole('button', { name: 'Edit row a column label' }).textContent(), 'Draft Record');
    await page.getByRole('button', { name: 'Edit row a column note' }).press('F2');
    await page.locator('#cell-null').check();
    await page.getByRole('button', { name: 'Stage Cell' }).click();
    await showResultAs(page, 'record');
    assert.equal(await page.getByRole('button', { name: 'Edit row a column note' }).textContent(), '<null>');
    await page.locator('#result-row-next').click();
    assert.equal(await page.getByRole('button', { name: 'Edit row b column label' }).textContent(), 'Second');

    await page.getByRole('navigation', { name: 'Result toolbar' }).getByRole('button', { name: 'Add Row', exact: true }).click();
    assert.match(await page.locator('#result-row-status').textContent(), /New row 1.*local draft/);
    assert.equal(await page.getByRole('button', { name: 'Edit new row new-1 column label' }).textContent(), '<null>');
    await page.getByRole('button', { name: 'Delete new row new-1' }).click();
    await page.getByRole('button', { name: 'Delete row b' }).click();
    assert.match(await page.locator('#result-row-status').textContent(), /deletion staged/);
    await page.getByRole('button', { name: 'Restore row b' }).click();
    await page.getByRole('navigation', { name: 'Result toolbar' }).getByRole('button', { name: 'Preview Pending Changes', exact: true }).click();
    await page.locator('#review-panel').waitFor({ state: 'visible' });
    const review = await page.evaluate(id => window.__sent.find(message => message.id === id && message.type === 'reviewChanges'), id);
    assert.deepEqual(review.changes, { updates: [{ rowId: 'a', values: {
      label: { kind: 'value', text: 'Draft Record' }, note: { kind: 'null' }
    } }], deletes: [], inserts: [] });
    await showResultAs(page, 'grid');
    assert.equal(await page.locator('#review-panel').isVisible(), true);
    await page.locator('#discard').click();
    await page.waitForFunction(() => !document.getElementById('export').disabled);

    await page.locator('#result-columns').click();
    await page.getByRole('checkbox', { name: 'Pin column 2 label' }).check();
    await page.getByRole('checkbox', { name: 'Show column 3 note' }).uncheck();
    const width = page.getByRole('spinbutton', { name: 'Column 2 width in pixels' });
    await width.fill('245');
    await width.press('Tab');
    await page.waitForFunction(() => window.__completed.some(message =>
      message.type === 'saveLayout' && message.columns.some(column => column.name === 'label' && column.width === 245)));
    await page.locator('#result-column-cancel').click();
    await lastPost;
    host.editState(id, { readOnly: true });
    await lastPost;
    await page.locator('#tabs [role="tab"][aria-selected="true"] .result-tab-close').click();
    await page.getByRole('tab', { name: `Result ${id}`, exact: true }).waitFor({ state: 'detached' });

    const reopened = host.begin('SELECT * FROM records', 'fixture, renamed connection', { tableLayoutConnection: connection, table });
    const reordered = ['extra', 'note', 'id', 'label'];
    host.finish(reopened, { ...sample, columns: reordered, rows: [['new', 'original', 1, 'First']],
      edit: { ...sample.edit, modelId: 'model-b', rowIds: ['other'], columns: reordered.map(name => allColumns.find(column => column.name === name) || { name, type: 'text' }) } });
    await lastPost;
    assert.deepEqual(await page.locator('thead th').allTextContents(), ['', 'label', 'id', 'extra']);
    assert.equal(await page.locator('th.result-pinned').evaluate(cell => cell.getBoundingClientRect().width), 245);
  });

  await t.test('captured chart draws a grouped measure, pages categories and exports exact aggregates', async () => {
    const result = {
      columns: ['Category', 'Money'], fields: [{ type: 253 }, { type: 246 }], truncated: true,
      rows: [['Store', '12345678901234567890.000000000000001'], ['Store', '-12345678901234567889.999999999999998'],
        ['Store', '0.000000000000001'], [null, null], ...Array.from({ length: 26 }, (_, index) => ['Shop ' + index, '4.25'])],
      rowCount: 30, durationMs: 1.5
    };
    const id = host.begin('SELECT category, amount FROM totals', 'DB');
    host.finish(id, result);
    await lastPost;
    await showResultAs(page, 'chart');
    await page.locator('.chart-data tbody td').last().waitFor();
    assert.equal(await page.locator('.chart-data tbody td').last().textContent(), '30');
    await page.locator('#chart-category').selectOption('0');
    await page.locator('#chart-operation').selectOption('sum');
    await page.getByText('0.000000000000004', { exact: true }).waitFor();
    assert.match(await page.locator('#chart-status').textContent(), /30 captured rows.*28 plotted categories.*preview can omit other rows/);
    assert.deepEqual(await page.locator('.chart-data tbody tr').nth(1).locator('td').allTextContents(), ['NULL', '1', '0', '<null>']);
    await page.locator('#chart-shape').selectOption('line');
    assert.ok(await page.locator('.result-chart-canvas').evaluate(canvas => canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data.some(value => value > 0)));
    await page.getByRole('button', { name: 'Next Categories' }).click();
    assert.equal(await page.locator('.chart-data tbody tr').count(), 4);
    assert.match(await page.locator('.chart-navigation').textContent(), /25–28 of 28 categories/);
    await page.getByRole('button', { name: 'Export Chart Data' }).click();
    await page.waitForFunction(() => window.__completed.some(message => message.type === 'exportAnalysis'));
    assert.equal(writes.at(-1).uri, '/virtual/query-analysis.json');
    const exported = JSON.parse(writes.at(-1).text);
    assert.equal(exported.groups.length, 28);
    assert.equal(exported.groups[0].value, '0.000000000000004');
    assert.equal(exported.truncated, true);
  });

  await t.test('captured map draws an offline basemap, separates SRIDs and opens the selected captured row', async () => {
    const fields = [{ type: 253 }, { type: 255 }];
    const rows = [['east coast', '{"x":127,"y":37}'], ['north coast', '{"x":129,"y":41}'],
      ['local grid', '{"x":12,"y":8}'], ['unmapped', null]];
    const spatial = [
      { row: 0, cells: { 1: { srid: 4326, node: { type: 1, coordinates: [127, 37] } } } },
      { row: 1, cells: { 1: { srid: 4326, node: { type: 1, coordinates: [129, 41] } } } },
      { row: 2, cells: { 1: { srid: 0, node: { type: 1, coordinates: [12, 8] } } } }
    ];
    const id = host.begin('SELECT label, geom FROM samples', 'DB');
    host.finish(id, { columns: ['label', 'geom <map>'], fields, rows, spatial, rowCount: rows.length, durationMs: 1 });
    await showResultAs(page, 'map');
    const canvas = page.locator('.result-map-canvas');
    await canvas.waitFor();
    assert.match(await page.locator('.map-status').first().textContent(), /3 of 4 captured rows mapped.*1 SQL NULL/);
    assert.ok(await canvas.evaluate(surface => surface.getContext('2d').getImageData(0, 0, surface.width, surface.height).data.some(value => value > 0)));
    assert.equal(await page.getByLabel('Feature').locator('option').count(), 2);
    await page.getByRole('button', { name: 'World', exact: true }).click();
    await canvas.focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Home');
    const marker = await canvas.evaluate(surface => {
      const width = surface.clientWidth, height = surface.clientHeight;
      const scale = Math.min((width - 52) / 2, (height - 46) / 4);
      return { x: width / 2 + scale, y: height / 2 - 2 * scale };
    });
    await canvas.click({ position: marker });
    assert.equal(await page.getByLabel('Feature').inputValue(), '1');
    await page.getByRole('button', { name: 'Open Record' }).click();
    assert.match(await page.locator('#result-row-status').textContent(), /Row 2 · 2 of 4 captured/);
    assert.match(await page.locator('#grid').textContent(), /north coast/);
    await showResultAs(page, 'map');
    await page.getByLabel('Coordinates').selectOption('cartesian');
    assert.equal(await page.getByLabel('Feature').locator('option').count(), 1);
    assert.equal(await page.getByRole('button', { name: 'World', exact: true }).count(), 0);
    await page.getByRole('button', { name: 'Open Record' }).click();
    assert.match(await page.locator('#grid').textContent(), /local grid/);
    const record = host.history.find(result => result.id === id);
    assert.throws(() => host.mapSnapshot(id, 1, record.chart.revision - 1), /current captured result/);
    host.editState(id, { hasDraft: true });
    assert.throws(() => host.mapSnapshot(id, 1), /apply or discard drafts/);
    host.editState(id, { hasDraft: false });
  });

  await t.test('typed editors stage original line endings, exact JSON text and binary bytes as one ordinary draft', async () => {
    const columns = [
      { name: 'body', type: 'longtext', kind: 'text', editable: true, nullable: true },
      { name: 'config', type: 'json', kind: 'json', editable: true, nullable: true },
      { name: 'payload', type: 'blob', kind: 'binary', editable: true, nullable: true }
    ];
    const original = 'first\r\nsecond\rthird\nfourth\0tail';
    const exactText = 'edited\r\nsecond\rthird\nfourth\0끝';
    const exactJson = '{\n  "exact":9007199254740993, "optional":null\n}';
    const id = host.begin('SELECT * FROM editor_types', 'DB', { readOnly: false });
    host.finish(id, { columns: columns.map(column => column.name), rows: [[original, null, '0x00ff'], ['old\r\ntext\r\n', 'null', null]], rowCount: 2,
      durationMs: 1, edit: { table: 'editor_types', modelId: 'type-model', canEdit: true, columns, rowIds: ['typed', 'crlf'] } });
    await lastPost;
    await page.getByRole('button', { name: 'Edit row typed column body' }).press('F2');
    assert.equal(await page.locator('#cell-format').inputValue(), 'escaped');
    assert.equal(await page.locator('#cell-value').inputValue(), JSON.stringify(original));
    await page.locator('#cell-value').fill(JSON.stringify(exactText));
    await page.getByRole('button', { name: 'Stage Cell' }).click();
    await showResultAs(page, 'record');
    await page.getByRole('button', { name: 'Edit row typed column config' }).press('Enter');
    assert.equal(await page.locator('#cell-null').isChecked(), true);
    await page.locator('#cell-null').uncheck();
    await page.locator('#cell-value').fill('{bad json}');
    await page.getByRole('button', { name: 'Stage Cell' }).click();
    assert.match(await page.locator('#cell-error').textContent(), /Enter valid JSON/);
    await page.locator('#cell-value').fill(exactJson);
    await page.getByRole('button', { name: 'Stage Cell' }).click();
    await page.getByRole('button', { name: 'Edit row typed column payload' }).press('Enter');
    await page.locator('#cell-format').selectOption('base64');
    assert.equal(await page.locator('#cell-value').inputValue(), 'AP8=');
    await page.locator('#cell-value').fill('AA0K/w==');
    await page.locator('#cell-format').selectOption('hex');
    assert.equal(await page.locator('#cell-value').inputValue(), '0x000d0aff');
    await page.locator('#cell-value').fill('0xf');
    await page.getByRole('button', { name: 'Stage Cell' }).click();
    assert.match(await page.locator('#cell-error').textContent(), /even number/);
    await page.locator('#cell-value').fill('0x00 0D\n0a FF');
    await page.getByRole('button', { name: 'Stage Cell' }).click();
    await page.locator('#result-row-next').click();
    await page.getByRole('button', { name: 'Edit row crlf column body' }).press('Enter');
    assert.equal(await page.locator('#cell-format').inputValue(), 'crlf');
    assert.equal(await page.locator('#cell-value').inputValue(), 'old\ntext\n');
    await page.locator('#cell-value').fill('new\ntext\n');
    await page.getByRole('button', { name: 'Stage Cell' }).click();
    assert.equal(await page.locator('#result-view option[value=chart]').isDisabled(), true);
    await page.getByRole('navigation', { name: 'Result toolbar' }).getByRole('button', { name: 'Preview Pending Changes', exact: true }).click();
    await page.locator('#review-panel').waitFor({ state: 'visible' });
    const review = await page.evaluate(id => window.__sent.find(message => message.type === 'reviewChanges' && message.id === id), id);
    assert.deepEqual(review.changes.updates[0].values, {
      body: { kind: 'value', text: exactText }, config: { kind: 'value', text: exactJson }, payload: { kind: 'value', text: '0x000d0aff' }
    });
    assert.equal(review.changes.updates[1].values.body.text, 'new\r\ntext\r\n');
  });

  await t.test('Compare Data asks the extension, which knows the open grids', async () => {
    const one = host.begin('SELECT number FROM changes', 'Source result'); host.finish(one, { columns: ['number', 'new_text'], rows: [[1, 'changed'], [2, null]], rowCount: 2, durationMs: 1 });
    const other = host.begin('SELECT id FROM example', 'Other result'); host.finish(other, { columns: ['id'], rows: [[1]], rowCount: 1, durationMs: 1 });
    await lastPost; await page.getByRole('tab', { name: `Result ${one}`, exact: true }).click();
    const asked = []; host.compareData = id => { asked.push(id); }; await page.getByRole('button', { name: 'Compare Data', exact: true }).click();
    for (let turn = 0; turn < 40 && !asked.length; turn++) await page.waitForTimeout(25);
    assert.deepEqual(asked, [one]); const grids = host.comparableGrids(), own = grids.find(({ id }) => id === one); assert.ok(grids.some(({ id }) => id === other));
    assert.equal(own.name, `Result ${one}`); assert.deepEqual(own.read(), { columns: ['number', 'new_text'], rows: [[1, 'changed'], [2, null]], numeric: [0] });
  });

  await t.test('the Database Output result toolbar follows DataGrip: order, View as, Options, Coloring, tab menu and keys', async () => {
    const first = host.begin('SELECT n, label FROM toolbar_rows', 'Toolbar');
    host.finish(first, { columns: ['n', 'label'], rows: [[1, 'one'], [2, 'two']], rowCount: 2, durationMs: 1 });
    const second = host.begin('SELECT 2 AS n', 'Toolbar');
    host.finish(second, { columns: ['n'], rows: [[2]], rowCount: 1, durationMs: 1 });
    await lastPost;
    await page.getByRole('tab', { name: `Result ${first}`, exact: true }).click();
    const toolbar = page.getByRole('navigation', { name: 'Result toolbar' });
    const button = name => toolbar.getByRole('button', { name, exact: true });
    const menuRows = menu => menu.evaluate(element => [...element.children].map(row => row.getAttribute('role') === 'separator'
      ? row.textContent || '-'
      : row.querySelector('.result-toolbar-menu-label').textContent +
        (row.querySelector('.result-header-menu-shortcut') ? ' | ' + row.querySelector('.result-header-menu-shortcut').textContent : '') +
        (row.querySelector('.result-header-menu-arrow') ? ' ›' : '') + (row.getAttribute('aria-checked') === 'true' ? ' ✓' : '') +
        (row.disabled ? ' (disabled)' : '')));
    const focusedName = () => page.evaluate(() => document.activeElement.getAttribute('aria-label') ||
      document.activeElement.querySelector?.('.result-toolbar-menu-label')?.textContent || document.activeElement.id);
    // One row in the original order. As in DataGrip, a result that cannot be edited has no Add Row … Submit, Tx or DDL;
    // other actions it cannot run stay in place, disabled.
    assert.deepEqual(await toolbar.evaluate(nav => [...nav.querySelectorAll('button')].filter(item => item.getClientRects().length)
      .map(item => (item.getAttribute('aria-label') || item.textContent.trim()) + (item.disabled ? ' (disabled)' : ''))), [
      'Switch to Table', 'Switch to Chart', 'Reload Page (disabled)', 'Table Result Auto Refresh (disabled)',
      'Cancel Running Statements (disabled)', 'Pin Tab',
      'Find on Current Page', 'Table Result Local Filter', 'Record View', 'Table Coloring Options', 'Show Geo Viewer (disabled)',
      'SQL', 'Open in Editor Tab', 'CSV', 'Export Data…', 'Copy to Database…', 'Compare Data', 'Manage Columns…',
      'View as', 'Show Options Menu']);
    assert.equal(await button('Switch to Table').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator('#result-toolbar').isVisible(), false);

    // View as: Transpose, then Table, Tree and Text, with the focus on the first row.
    await button('View as').click();
    const viewAs = page.getByRole('menu', { name: 'View as' });
    assert.deepEqual(await menuRows(viewAs), ['Transpose', '-', 'Table ✓', 'Tree', 'Text']);
    assert.equal(await focusedName(), 'Transpose');
    // T is Transpose, T and E are Text; the row behind Table is Tree.
    await page.keyboard.type('te');
    assert.equal(await focusedName(), 'Text');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('#result-view').inputValue(), 'tree');
    assert.equal(await viewAs.count(), 0);
    assert.equal(await focusedName(), 'View as');
    await button('View as').click();
    assert.deepEqual(await menuRows(viewAs), ['Transpose', '-', 'Table', 'Tree ✓', 'Text']);
    await viewAs.getByRole('menuitemradio', { name: 'Table', exact: true }).click();
    assert.equal(await page.locator('#result-view').inputValue(), 'grid');
    await button('Switch to Chart').click();
    assert.equal(await page.locator('#result-view').inputValue(), 'chart');
    assert.equal(await button('Switch to Chart').getAttribute('aria-pressed'), 'true');
    await button('Switch to Table').click();
    assert.equal(await page.locator('#result-view').inputValue(), 'grid');

    // Show Options Menu: the original rows; View Query opens the query popup and the settings row opens Data Views settings.
    await page.locator('#grid [data-result-cell]').first().click();
    await button('Show Options Menu').click();
    const options = page.getByRole('menu', { name: 'Options' });
    assert.deepEqual(await menuRows(options), ['Show Value Editor | Shift+Enter', 'Show Aggregate View', '-',
      'Paste Format › (disabled)', '-', 'Reset View (disabled)', '-', 'View Query', 'Copy Query to Console (disabled)',
      'Copy Query to Clipboard', 'Open Data Views Settings…']);
    await options.getByRole('menuitem', { name: 'View Query', exact: true }).click();
    assert.equal(await page.getByRole('dialog', { name: 'Query that produced this result' }).isVisible(), true);
    await page.keyboard.press('Escape');
    await button('Show Options Menu').click();
    await options.getByRole('menuitem', { name: 'Open Data Views Settings…', exact: true }).click();
    await page.waitForFunction(() => window.__completed.some(message => message.type === 'openDataViewsSettings'));
    assert.deepEqual(statementSelection, { command: 'rocketbrain.desktop.settingsDialog', page: 'data-editor-viewer' });

    // Table Coloring Options and the outside click that closes a toolbar popup.
    await button('Table Coloring Options').click();
    const coloring = page.getByRole('menu', { name: 'Table Coloring Options' });
    assert.deepEqual(await menuRows(coloring), ['Table Color Mapping', 'Off ✓', 'Sequential', 'Diverging',
      'Options', 'Each Column Independently (disabled)', 'Whole Table (disabled)', '-', 'Color Boolean Columns (disabled)']);
    // Sequential shades the numeric column by value; the label column stays plain.
    await coloring.getByRole('menuitemradio', { name: 'Sequential', exact: true }).click();
    assert.deepEqual(await page.locator('#grid tbody td[data-coloring]').evaluateAll(cells => cells.map(cell =>
      [cell.dataset.resultColumn, cell.textContent, cell.style.backgroundColor.includes('45%') || cell.style.backgroundColor.includes('0.45')])),
      [['0', '1', false], ['0', '2', true]]);
    assert.equal(await button('Table Coloring Options').getAttribute('aria-pressed'), 'true');
    await button('Table Coloring Options').click();
    assert.deepEqual(await menuRows(coloring), ['Table Color Mapping', 'Off', 'Sequential ✓', 'Diverging',
      'Options', 'Each Column Independently ✓', 'Whole Table', '-', 'Color Boolean Columns ✓']);
    await coloring.getByRole('menuitemradio', { name: 'Off', exact: true }).click();
    assert.equal(await page.locator('#grid tbody td[data-coloring]').count(), 0);
    await button('Table Coloring Options').click();
    await page.keyboard.press('Escape');
    assert.equal(await coloring.count(), 0);
    assert.equal(await focusedName(), 'Table Coloring Options');
    await button('Table Coloring Options').click();
    await page.locator('#grid [data-result-cell]').nth(1).click();
    assert.equal(await coloring.count(), 0);

    // A narrow panel keeps the right part and moves the left part's last actions behind », as IntelliJ toolbars do.
    await page.setViewportSize({ width: 460, height: 800 });
    await page.waitForFunction(() => !document.getElementById('output-toolbar-overflow').hidden);
    assert.equal(await toolbar.evaluate(nav => nav.scrollWidth <= nav.clientWidth + 1), true);
    assert.equal(await button('Show Options Menu').isVisible(), true);
    await button('Show more actions').click();
    const more = page.getByRole('menu', { name: 'More actions' });
    const overflowed = await menuRows(more);
    assert.ok(overflowed.includes('Record View') && overflowed.at(-1) === 'Show Geo Viewer (disabled)', overflowed.join(', '));
    await more.getByRole('menuitemcheckbox', { name: 'Record View', exact: true }).click();
    assert.equal(await page.locator('#result-side-panel').isVisible(), true);
    await page.locator('#side-panel-hide').click();
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.waitForFunction(() => document.getElementById('output-toolbar-overflow').hidden);

    // The result tab menu, then Alt+Right, Alt+Left, Alt+Down and Ctrl+Shift+F4 as in DataGrip.
    await page.getByRole('tab', { name: `Result ${first}`, exact: true }).click({ button: 'right' });
    const tabMenu = page.getByRole('menu', { name: 'Result tab actions' });
    assert.deepEqual(await menuRows(tabMenu), ['Rename Tab', '-', 'Close Tab | Ctrl+Shift+F4', 'Close All Tabs', 'Close Other Tabs', '-',
      'Pin Tab', '-', 'Select Next Tab | Alt+Right', 'Select Previous Tab | Alt+Left', 'Show List of Tabs | Alt+Down']);
    await page.keyboard.press('Escape');
    assert.equal(await tabMenu.count(), 0);
    // Output's tab menu has only the close and select rows, as in DataGrip.
    await page.locator('#database-output-show-output').click({ button: 'right' });
    const outputTabMenu = page.getByRole('menu', { name: 'Output tab actions' });
    assert.deepEqual(await menuRows(outputTabMenu), ['Close All Tabs', 'Close Other Tabs', '-', 'Select Next Tab | Alt+Right',
      'Select Previous Tab | Alt+Left', 'Show List of Tabs | Alt+Down']);
    await page.keyboard.press('Escape');
    assert.equal(await outputTabMenu.count(), 0);
    await page.locator('#grid [data-result-cell]').first().click();
    await page.keyboard.press('Alt+ArrowRight');
    assert.equal(await page.getByRole('tab', { name: `Result ${second}`, exact: true }).getAttribute('aria-selected'), 'true');
    assert.equal(await page.evaluate(() => document.getElementById('result-content').contains(document.activeElement)), true);
    await page.keyboard.press('Alt+ArrowLeft');
    assert.equal(await page.getByRole('tab', { name: `Result ${first}`, exact: true }).getAttribute('aria-selected'), 'true');
    await page.keyboard.press('Alt+ArrowDown');
    const list = page.getByRole('menu', { name: 'Tabs' });
    assert.ok((await menuRows(list)).includes(`Result ${first} ✓`));
    // Output is a tab of the same Database Output row, so the list starts with it and Alt+Left/Right go through it.
    assert.equal((await menuRows(list))[0], 'Output');
    await page.keyboard.press('Escape');
    assert.equal(await list.count(), 0);
    await page.locator('#database-output-show-output').click();
    await page.locator('#database-output').waitFor();
    assert.equal(await page.locator('#database-output-tabs #tabs').isVisible(), true);
    await page.keyboard.press('Alt+ArrowRight');
    await page.locator('#result-content').waitFor();
    assert.equal(await page.locator('#tabs [role="tab"]').first().getAttribute('aria-selected'), 'true');
    await page.keyboard.press('Alt+ArrowLeft');
    await page.locator('#database-output').waitFor();
    await page.getByRole('tab', { name: `Result ${first}`, exact: true }).click();
    await page.locator('#grid [data-result-cell]').first().click();
    await page.keyboard.press('Control+Shift+F4');
    await page.waitForFunction(id => window.__completed.some(message => message.type === 'closeResult' && message.id === id), first);
    await page.getByRole('tab', { name: `Result ${first}`, exact: true }).waitFor({ state: 'detached' });
    await page.locator(`#query-result-${second} .result-tab-close`).click();
    await page.waitForFunction(id => window.__completed.some(message => message.type === 'closeResult' && message.id === id), second);
  });

  await t.test('a Database Output query result pages with DataGrip\'s floating paging bar', async () => {
    const rows = Array.from({ length: 500 }, (_, index) => [index + 1]);
    const id = host.begin('SELECT n FROM many_rows', 'Paging');
    host.finish(id, { columns: ['n'], rows, rowCount: rows.length, truncated: true, durationMs: 1 });
    await lastPost;
    await page.getByRole('tab', { name: `Result ${id}`, exact: true }).click();
    const bar = page.locator('#browse-pagination'), size = page.locator('#query-page-size'), total = page.locator('#query-row-total');
    const visibleRows = () => page.locator('#grid tbody tr:visible').count();
    const rowsOf = menu => menu.evaluate(element => [...element.children].map(row => row.getAttribute('role') === 'separator'
      ? row.textContent || '-' : row.querySelector('.result-toolbar-menu-label').textContent +
        (row.getAttribute('aria-checked') === 'true' ? ' ✓' : '') + (row.disabled ? ' (disabled)' : '')));
    // A full capture of the default 500 rows reads like DataGrip's first page of a longer result.
    assert.equal(await bar.isVisible(), true);
    assert.equal(await page.locator('#query-page-toggle').isVisible(), false);
    assert.equal(await size.textContent(), '1-500 ▾');
    assert.equal(await total.textContent(), 'of 501+');
    assert.deepEqual(await bar.evaluate(element => [...element.children].filter(item => item.tagName === 'BUTTON' && item.getClientRects().length)
      .map(item => item.getAttribute('aria-label') + (item.disabled ? ' (disabled)' : ''))),
      ['First Page (disabled)', 'Previous Page (disabled)', 'Page Size', 'Count Rows (disabled)', 'Next Page (disabled)', 'Last Page (disabled)', 'More']);
    assert.equal(await visibleRows(), 500);
    await size.click();
    const sizes = page.getByRole('menu', { name: 'Page Size' });
    assert.deepEqual(await rowsOf(sizes), ['Page Size', '10', '100', '250', '500 Default ✓', '1,000', 'All', 'Custom…', '-', 'Set as Default']);
    await sizes.getByRole('menuitemradio', { name: '100', exact: true }).click();
    assert.equal(await size.textContent(), '1-100 ▾');
    assert.equal(await visibleRows(), 100);
    await page.locator('#page-next').click();
    assert.equal(await size.textContent(), '101-200 ▾');
    assert.equal(await page.locator('#grid tbody tr:visible').first().locator('td.row-number').innerText(), '101');
    await page.locator('#query-page-last').click();
    assert.equal(await size.textContent(), '401-500 ▾');
    assert.equal(await page.locator('#page-next').isDisabled(), true);
    assert.equal(await page.evaluate(() => Boolean(document.activeElement.closest('#grid tbody'))), true,
      'Last Page turns disabled under the pointer and hands focus to the grid');
    await page.locator('#query-page-first').click();
    assert.equal(await size.textContent(), '1-100 ▾');
    await size.click();
    assert.equal(await sizes.getByRole('menuitem', { name: 'Set as Default', exact: true }).isDisabled(), false);
    // An update from the host for the same result leaves the popup open.
    host.send();
    await lastPost;
    assert.equal(await sizes.isVisible(), true);
    await page.keyboard.press('Escape');
    // The ⋮ menu moves the bar, as in DataGrip.
    await page.locator('#query-paging-more').click();
    const positions = page.getByRole('menu', { name: 'Paging position' });
    assert.deepEqual(await rowsOf(positions), ['Move This Paging To Left', 'Move This Paging To Right', 'Move This Paging To Editor Toolbar']);
    await page.keyboard.press('Escape');
    // Rows that fit one page show only their count.
    const small = host.begin('SELECT 1 AS n UNION ALL SELECT 2', 'Paging');
    host.finish(small, { columns: ['n'], rows: [[1], [2]], rowCount: 2, durationMs: 1 });
    await lastPost;
    await page.getByRole('tab', { name: `Result ${small}`, exact: true }).click();
    assert.equal(await size.textContent(), '2 rows ▾');
    assert.equal(await page.locator('#page-next').isVisible(), false);
    assert.equal(await total.isVisible(), false);
    assert.equal(await page.locator('#query-paging-more').isVisible(), true);
    const single = host.begin('SELECT 1 AS n', 'Paging');
    host.finish(single, { columns: ['n'], rows: [[1]], rowCount: 1, durationMs: 1 });
    await lastPost;
    await page.getByRole('tab', { name: `Result ${single}`, exact: true }).click();
    assert.equal(await size.textContent(), '1 row ▾', 'one row reads in the singular');
    // DataGrip's page buttons run the statement again and read that page from the server; Output logs each read.
    const reads = [];
    const all = Array.from({ length: 1200 }, (_, index) => [index + 1]);
    const pageOf = (skip, maxRows, skipRows = skip < 0 ? all.length + skip : skip) => ({ columns: ['n'], rows: all.slice(skipRows, skipRows + maxRows),
      rowCount: Math.min(maxRows, Math.max(0, all.length - skipRows)), truncated: skipRows + maxRows < all.length,
      totalRowCount: all.length, durationMs: 4, executionMs: 1, fetchingMs: 3, startRow: skipRows + 1,
      state: { connected: true, connectionId: 7 } });
    const counts = [];
    const served = host.begin('SELECT n FROM twelve_hundred_served', 'Paging', { fetchPage: async (skipRows, maxRows) => {
      reads.push([skipRows, maxRows]); return pageOf(skipRows, maxRows);
    }, countRows: { sql: 'SELECT COUNT(*) FROM twelve_hundred_served', run: async () => {
      counts.push(1); return { columns: ['COUNT(*)'], rows: [[1200]], rowCount: 1, durationMs: 3, state: { connected: true, connectionId: 7 } };
    } } });
    host.finish(served, { ...pageOf(0, 500), startRow: undefined, totalRowCount: undefined });
    await lastPost;
    await page.getByRole('tab', { name: `Result ${served}`, exact: true }).click();
    await size.click();
    await page.getByRole('menu', { name: 'Page Size' }).getByRole('menuitemradio', { name: /^500/ }).click();
    assert.equal(await size.textContent(), '1-500 ▾');
    assert.equal(await total.textContent(), 'of 501+');
    assert.equal(await page.locator('#page-next').isDisabled(), false);
    // The count is unknown until Count Rows runs DataGrip's COUNT statement on the server. Last Page does not need it.
    assert.equal(await page.locator('#query-page-last').isDisabled(), false);
    assert.equal(await total.isDisabled(), false);
    await total.click();
    await page.waitForFunction(() => document.querySelector('#query-row-total')?.textContent === 'of 1,200');
    assert.equal(counts.length, 1);
    assert.deepEqual([host.databaseOutput.snapshot().at(-1).sql, host.databaseOutput.snapshot().at(-1).message],
      ['SELECT COUNT(*) FROM twelve_hundred_served', 'completed in 3 ms']);
    assert.equal(await page.locator('#query-page-last').isDisabled(), false);
    const firstRow = () => page.locator('#grid tbody tr:visible').first().locator('td.row-number').innerText();
    await page.locator('#page-next').click();
    await page.waitForFunction(() => document.querySelector('#query-page-size')?.textContent === '501-1,000 ▾');
    assert.deepEqual(reads, [[500, 500]]);
    assert.equal(await firstRow(), '501');
    assert.equal(await page.locator('#grid tbody tr:visible').first().locator('td').nth(1).innerText(), '501');
    assert.equal(await total.textContent(), 'of 1,200');
    assert.equal(await page.locator('#query-page-first').isDisabled(), false);
    assert.equal(host.databaseOutput.snapshot().at(-1).message, '500 rows retrieved starting from 501 in 4 ms (execution: 1 ms, fetching: 3 ms)');
    assert.equal(host.databaseOutput.snapshot().at(-1).sql, 'SELECT n FROM twelve_hundred_served');
    await page.locator('#query-page-last').click();
    // The last page holds the last 500 rows: the statement is read to its end.
    await page.waitForFunction(() => document.querySelector('#query-page-size')?.textContent === '701-1,200 ▾');
    assert.deepEqual(reads.at(-1), [-500, 500]);
    assert.equal(await page.locator('#grid tbody tr:visible').count(), 500);
    assert.equal(await total.textContent(), 'of 1,200');
    assert.equal(await page.locator('#page-next').isDisabled(), true);
    assert.equal(await page.locator('#query-page-last').isDisabled(), true);
    assert.equal(host.databaseOutput.snapshot().at(-1).message, '500 rows retrieved starting from -500 in 4 ms (execution: 1 ms, fetching: 3 ms)');
    // The pages before it keep their size and end at the first row.
    await page.locator('#page-previous').click();
    await page.waitForFunction(() => document.querySelector('#query-page-size')?.textContent === '201-700 ▾');
    assert.deepEqual(reads.at(-1), [200, 500]);
    await page.locator('#page-previous').click();
    await page.waitForFunction(() => document.querySelector('#query-page-size')?.textContent === '1-500 ▾');
    assert.deepEqual(reads.at(-1), [0, 500]);
    assert.equal(await firstRow(), '1');
    // Within the rows on hand a smaller page moves without reading the server again.
    await size.click();
    await page.getByRole('menu', { name: 'Page Size' }).getByRole('menuitemradio', { name: '100', exact: true }).click();
    await page.locator('#page-next').click();
    assert.equal(await size.textContent(), '101-200 ▾');
    assert.equal(reads.length, 4);
    // When the client read the rows past the page, Count Rows shows the whole count, as DataGrip's `of 501+` → `of 1,200`.
    const counted = host.begin('SELECT n FROM twelve_hundred', 'Paging');
    host.finish(counted, { columns: ['n'], rows, rowCount: rows.length, truncated: true, totalRowCount: 1200, durationMs: 1 });
    await lastPost;
    await page.getByRole('tab', { name: `Result ${counted}`, exact: true }).click();
    assert.equal(await total.textContent(), 'of 501+');
    assert.equal(await total.isDisabled(), false);
    await total.click();
    assert.equal(await total.textContent(), 'of 1,200');
  });

  await t.test('naming and pinning a tab stays visible while a captured statement opens by exact index', async () => {
    const id = host.begin('SELECT 1; SELECT 2;', 'Script');
    host.finish(id, { columns: ['Statement'], rows: [[1], [2]], rowCount: 2, durationMs: 1,
      scriptStatements: [{ index: 0, label: 'Statement 1 · SELECT 1' }, { index: 1, label: 'Statement 2 · SELECT 2' }] });
    await lastPost;
    await page.getByRole('tab', { name: `Result ${id}`, exact: true }).click();
    // The result tab's own menu renames, pins and closes it, as DataGrip's content tab menu does.
    const tabMenu = async name => {
      await page.getByRole('tab', { selected: true }).click({ button: 'right' });
      await page.getByRole('menu', { name: 'Result tab actions' }).getByRole('menuitem', { name, exact: true }).click();
    };
    await tabMenu('Rename Tab');
    await page.getByRole('tab', { name: 'Quarterly results', exact: true }).waitFor();
    await tabMenu('Pin Tab');
    await page.getByRole('tab', { name: 'Quarterly results (pinned)', exact: true }).waitFor();
    await page.locator('#script-result-selection').selectOption('1');
    await page.getByRole('button', { name: 'Open Captured Statement' }).click();
    await page.waitForFunction(() => window.__completed.some(message => message.type === 'openScriptStatement'));
    assert.deepEqual(statementSelection, { command: 'rocketbrain.sql.openScriptResult', resultId: id, index: 1 });
    await tabMenu('Close Tab Ctrl+Shift+F4');
    await page.waitForFunction(id => window.__completed.some(message => message.type === 'closeResult' && message.id === id), id);
    assert.ok(await page.getByRole('tab', { name: 'Quarterly results (pinned)', exact: true }).isVisible());
    await tabMenu('Unpin Tab');
    await page.getByRole('tab', { name: 'Quarterly results', exact: true }).waitFor();
  });

  await t.test('stored procedure result chooser opens output parameters through the procedure route', async () => {
    const id = host.begin('CALL sample(?, @output)', 'Procedure');
    host.finish(id, { columns: ['Result set'], rows: [[1]], rowCount: 1, durationMs: 1, captureKind: 'procedure',
      procedureOutputAvailable: true, scriptStatements: [{ index: 0, label: 'Result set 1 · 1 row(s)' },
        { index: 1, label: 'Output parameters · 1' }] });
    await lastPost;
    await page.getByRole('tab', { name: `Result ${id}`, exact: true }).click();
    const selector = page.getByRole('combobox', { name: 'Procedure results' });
    assert.deepEqual(await selector.locator('option').allTextContents(), ['Result set 1 · 1 row(s)', 'Output parameters · 1']);
    await selector.selectOption('1');
    await page.getByRole('button', { name: 'Open Result', exact: true }).click();
    await page.waitForFunction(id => window.__completed.some(message => message.type === 'openScriptStatement' && message.id === id), id);
    assert.deepEqual(statementSelection, { command: 'rocketbrain.db.openProcedureResult', resultId: id, index: 1 });
  });

  await t.test('Webview builds grouped filters from typed column search and reloads an applied named preset', async () => {
    const table = 'preset_table';
    const connection = tableLayoutConnectionKey({ host: 'localhost', database: 'fixture', user: 'reader' });
    const id = host.begin('SELECT * FROM preset_table', 'DB', { tableLayoutConnection: connection, table });
    const columns = [{ name: 'id', kind: 'integer', type: 'int', primaryKey: true },
      { name: 'label', kind: 'text', type: 'varchar(60)', editable: true, nullable: true }];
    const query = { page: 0, pageSize: 25, sort: [], filters: [] };
    host.finish(id, { columns: ['id', 'label'], rows: [[1, 'x_%']], rowCount: 1, durationMs: 1,
      browse: { ...query, pageable: true, hasPrevious: false, hasNext: false },
      edit: { table, modelId: 'filters-model', rowIds: ['r'], columns, query } });
    await lastPost;
    await page.getByRole('tab', { name: `Result ${id}`, exact: true }).click();
    await page.getByRole('button', { name: 'Sort and Filter' }).click();
    await page.getByRole('button', { name: 'Add Filter Group' }).click();
    await page.getByRole('textbox', { name: 'Filter value 1.1', exact: true }).fill('1');
    await page.getByRole('button', { name: 'Add group in group 1', exact: true }).click();
    await page.getByRole('combobox', { name: 'Filter group 1.2 mode', exact: true }).selectOption('and');
    await page.getByRole('textbox', { name: 'Filter value 1.2.1', exact: true }).fill('2');
    await page.locator('#browse-search-column').selectOption('label');
    await page.getByRole('textbox', { name: 'Column search value', exact: true }).fill('_%');
    await page.getByRole('button', { name: 'Add Search Rule' }).click();
    await page.getByRole('button', { name: 'Apply Sort and Filters' }).click();
    await page.waitForFunction(id => window.__completed.some(message => message.type === 'browseTable' && message.id === id), id);
    assert.deepEqual(browsed.parameters, ['1', '2', '%=_=%%']);
    assert.ok(browsed.sql.includes("WHERE (`id` = ? OR (`id` = ?)) AND `label` LIKE ? ESCAPE '='"));
    await page.getByRole('button', { name: 'Save Applied Filters' }).click();
    await page.locator('#saved-filter option[value="Compound search"]').waitFor({ state: 'attached' });
    await page.getByRole('button', { name: 'Clear Sort and Filters' }).click();
    await page.getByRole('button', { name: 'Save Applied Filters' }).waitFor();
    await page.locator('#saved-filter').selectOption('Compound search');
    await page.getByRole('button', { name: 'Load Filter' }).click();
    assert.equal(await page.getByRole('textbox', { name: 'Filter value 1.2.1' }).inputValue(), '2');
    assert.equal(await page.getByRole('textbox', { name: 'Filter value 2' }).inputValue(), '_%');
  });

  await t.test('table headers sort on the server and the cell menu filters by a retained value', async () => {
    const id = host.begin('SELECT * FROM orders', 'DB');
    const columns = [{ name: 'id', kind: 'integer', type: 'int', primaryKey: true },
      { name: 'label', kind: 'text', type: 'varchar(40)', editable: true, nullable: true }];
    const query = { page: 0, pageSize: 25, sort: [], filters: [] };
    host.finish(id, { columns: ['id', 'label'], rows: [[1, 'a_%'], [2, null]], rowCount: 2, durationMs: 1,
      browse: { ...query, pageable: true, hasPrevious: false, hasNext: false },
      edit: { table: 'orders', modelId: 'sort-menu-model', rowIds: ['one', 'two'], columns, query } });
    await lastPost;
    await page.getByRole('tab', { name: `Result ${id}`, exact: true }).click();
    const count = async () => page.evaluate(resultId =>
      window.__completed.filter(message => message.type === 'browseTable' && message.id === resultId).length, id);
    let completed = await count();
    const waitForBrowse = async () => {
      await page.waitForFunction(({ resultId, previous }) =>
        window.__completed.filter(message => message.type === 'browseTable' && message.id === resultId).length > previous,
      { resultId: id, previous: completed });
      completed = await count();
      await lastPost;
    };

    await page.getByRole('button', { name: 'Sort id' }).click();
    await waitForBrowse();
    assert.deepEqual(browsed.query.sort, [{ column: 'id', direction: 'asc' }]);
    await page.getByRole('button', { name: 'Sort label' }).click({ modifiers: ['Alt'] });
    await waitForBrowse();
    assert.deepEqual(browsed.query.sort, [{ column: 'id', direction: 'asc' }, { column: 'label', direction: 'asc' }]);
    await page.getByRole('button', { name: 'Sort id' }).click();
    await waitForBrowse();
    assert.deepEqual(browsed.query.sort, [{ column: 'id', direction: 'desc' }]);
    await page.getByRole('button', { name: 'Sort id' }).click();
    await waitForBrowse();
    assert.deepEqual(browsed.query.sort, []);

    // Alt+Shift+Down sorts the cell's column through ORDER BY, and the grid keeps the focus when the new rows arrive.
    await page.locator('#grid tbody tr').first().locator('td').nth(2).click();
    await page.keyboard.press('Alt+Shift+ArrowDown');
    await waitForBrowse();
    assert.deepEqual(browsed.query.sort, [{ column: 'label', direction: 'desc' }]);
    assert.equal(await page.evaluate(() => document.activeElement?.hasAttribute('data-result-cell')), true);
    await page.keyboard.press('Control+Alt+Shift+Backspace');
    await waitForBrowse();
    assert.deepEqual(browsed.query.sort, []);

    await page.locator('#grid tbody tr').first().locator('td').nth(2).click({ button: 'right' });
    await page.getByRole('menuitem', { name: /Filter by/ }).click();
    assert.deepEqual(await cellMenuRows(page, 'result-cell-submenu'), ['label IS NULL', 'label IS NOT NULL', '-',
      "label = 'a_%'", 'label = ...', "label <> 'a_%'", 'label <> ...', "label > 'a_%'", 'label > ...', "label < 'a_%'",
      'label < ...', "label LIKE '%a_%%'", 'label LIKE ...', "label NOT LIKE '%a_%%'", 'label NOT LIKE ...']);
    await page.getByRole('menuitem', { name: "label = 'a_%'", exact: true }).click();
    await waitForBrowse();
    assert.deepEqual(browsed.query.filters, [
      { column: 'label', operator: 'eq', value: { kind: 'value', text: 'a_%' } }
    ]);
    assert.deepEqual(browsed.parameters, ['a_%']);
    await page.locator('#grid tbody tr').first().locator('td').nth(2).click({ button: 'right' });
    await page.getByRole('menuitem', { name: /Filter by/ }).click();
    await page.getByRole('menuitem', { name: "label LIKE '%a_%%'", exact: true }).click();
    await waitForBrowse();
    assert.deepEqual(browsed.query.filters.at(-1), {
      column: 'label', operator: 'contains', value: { kind: 'value', text: 'a_%' }
    });
    assert.equal(browsed.parameters.at(-1), '%a=_=%%', 'LIKE wildcard characters are escaped as literal cell text');
    // The grid kept the focus, so the cell's quick toolbar is up; Escape closes it before the next row is used.
    await page.keyboard.press('Escape');
    await page.locator('#grid tbody tr').nth(1).locator('td').nth(2).click({ button: 'right' });
    await page.getByRole('menuitem', { name: /Filter by/ }).click();
    assert.equal(await page.getByRole('menuitem', { name: "label = 'a_%'" }).count(), 0, 'a NULL cell has no value rows');
    await page.getByRole('menuitem', { name: 'label IS NULL', exact: true }).click();
    await waitForBrowse();
    assert.deepEqual(browsed.query.filters.at(-1), { column: 'label', operator: 'isNull' });

    host.editState(id, { editBusy: true });
    await lastPost;
    assert.equal(await page.getByRole('button', { name: 'Sort id' }).isDisabled(), true);
    await page.locator('#grid tbody tr').first().locator('td').nth(2).click({ button: 'right' });
    assert.equal(await page.getByRole('menuitem', { name: /Filter by/ }).isDisabled(), true, 'a busy table offers no filter');
  });

  await t.test('WHERE and ORDER BY bar binds values, retains history, and switches header sorting to loaded rows', async () => {
    const id = host.begin('SELECT * FROM bar_table', 'DB', { readOnly: false });
    const columns = [{ name: 'id', kind: 'integer', type: 'int', primaryKey: true },
      { name: 'label', kind: 'text', type: 'varchar(40)', editable: true, nullable: true }];
    const query = { page: 0, pageSize: 25, sort: [], filters: [] };
    host.finish(id, { columns: ['id', 'label'], rows: [[1, 'beta'], [2, 'alpha']], rowCount: 2, durationMs: 1,
      browse: { ...query, pageable: true, hasPrevious: false, hasNext: false },
      edit: { table: 'bar_table', modelId: 'bar-model', rowIds: ['one', 'two'], columns, query, canEdit: true } });
    await lastPost;
    await page.getByRole('tab', { name: `Result ${id}`, exact: true }).click();
    const sentBrowse = () => page.evaluate(resultId => window.__completed.filter(message =>
      message.id === resultId && message.type === 'browseTable').length, id);
    const before = await sentBrowse();
    await page.getByRole('textbox', { name: 'WHERE condition' }).fill("label LIKE 'a%'");
    await page.getByRole('textbox', { name: 'ORDER BY columns' }).fill('label DESC');
    await page.getByRole('textbox', { name: 'ORDER BY columns' }).press('Enter');
    await page.waitForFunction(({ resultId, prior }) => window.__completed.filter(message =>
      message.id === resultId && message.type === 'browseTable').length > prior, { resultId: id, prior: before });
    await lastPost;
    assert.deepEqual(browsed.query.filters, [{ column: 'label', operator: 'startsWith', value: { kind: 'value', text: 'a' } }]);
    assert.deepEqual(browsed.query.sort, [{ column: 'label', direction: 'desc' }]);
    assert.deepEqual(browsed.parameters, ['a%']);
    assert.match(browsed.sql, /WHERE `label` LIKE \? ESCAPE '=' ORDER BY `label` DESC/);
    await page.waitForFunction(() => [...document.querySelectorAll('#browse-where-history option')]
      .some(option => option.value === "label LIKE 'a%'"));
    assert.equal(await page.getByRole('combobox', { name: 'ORDER BY history' }).locator('option[value="label DESC"]').count(), 1);

    const priorInvalid = await sentBrowse();
    await page.getByRole('textbox', { name: 'WHERE condition' }).fill("label = 'x'; DROP TABLE bar_table");
    await page.getByRole('textbox', { name: 'WHERE condition' }).press('Enter');
    assert.match(await page.locator('#browse-query-error').textContent(), /column comparisons/);
    assert.equal(await sentBrowse(), priorInvalid, 'unsupported SQL never reaches table browsing');

    await page.getByRole('textbox', { name: 'WHERE condition' }).fill("label = 'O''Brien'");
    await page.getByRole('textbox', { name: 'WHERE condition' }).press('Enter');
    await page.waitForFunction(({ resultId, prior }) => window.__completed.filter(message =>
      message.id === resultId && message.type === 'browseTable').length > prior,
    { resultId: id, prior: priorInvalid });
    await lastPost;
    assert.deepEqual(browsed.parameters, ["O'Brien"]);
    assert.ok(!browsed.sql.includes("O'Brien"), 'the literal stays out of the generated SQL');

    const priorHistory = await sentBrowse();
    await page.getByRole('combobox', { name: 'WHERE history' }).selectOption("label LIKE 'a%'");
    await page.waitForFunction(({ resultId, prior }) => window.__completed.filter(message =>
      message.id === resultId && message.type === 'browseTable').length > prior,
    { resultId: id, prior: priorHistory });
    await lastPost;
    const beforeLocalSort = await sentBrowse();
    await page.getByRole('checkbox', { name: 'Sort via ORDER BY' }).uncheck();
    await page.getByRole('button', { name: 'Sort label' }).click();
    assert.equal(await sentBrowse(), beforeLocalSort, 'local header sorting sends no SELECT');
    assert.deepEqual(await page.locator('#grid tbody tr td:nth-child(3)').allTextContents(), ['alpha', 'beta']);

    await page.getByRole('button', { name: 'Edit row one column label' }).press('Enter');
    await page.locator('#cell-value').fill('aardvark');
    await page.locator('#cell-editor').getByRole('button', { name: 'Stage Cell' }).click();
    await lastPost;
    await page.getByRole('button', { name: 'Sort label' }).click();
    assert.equal(await sentBrowse(), beforeLocalSort, 'sorting during a staged edit remains local');
    assert.equal(await page.getByRole('button', { name: 'Apply WHERE and ORDER BY' }).isDisabled(), true);
    await page.getByRole('button', { name: 'Preview Pending Changes' }).click();
    await page.waitForFunction(resultId => window.__sent.some(message =>
      message.id === resultId && message.type === 'reviewChanges' &&
      message.changes.updates.some(update => update.rowId === 'one' && update.values.label.text === 'aardvark')), id);
  });

  await t.test('header funnel filters loaded values immediately, retains conditions on toggle, and keeps staged edits visible', async () => {
    const id = host.begin('SELECT id, label FROM local_demo', 'DB');
    host.finish(id, { columns: ['id', 'label'], rows: [[1, 'red'], [2, 'blue'], [3, 'red'], [4, null]],
      rowCount: 4, durationMs: 1 });
    await lastPost;
    await page.getByRole('tab', { name: `Result ${id}`, exact: true }).click();
    const visibleRows = () => page.locator('#grid tbody tr:visible').count();
    const sentBrowse = resultId => page.evaluate(value => window.__sent.filter(message =>
      message.id === value && message.type === 'browseTable').length, resultId);
    assert.equal(await visibleRows(), 4);
    assert.equal(await page.getByRole('button', { name: 'Local Filter label' }).isVisible(), true,
      'the header funnel is available before enabling the toolbar local filter');
    await page.getByRole('button', { name: 'Local Filter label' }).click();
    assert.equal(await page.getByRole('dialog', { name: "Local Filter For 'label'" }).isVisible(), true);
    assert.equal(await page.getByRole('checkbox', { name: 'Include blue' }).isChecked(), false);
    assert.equal(await page.locator('#result-local-filter-values label').filter({ hasText: 'red' })
      .locator('.result-local-filter-count').textContent(), '2');
    await page.getByRole('checkbox', { name: 'Include blue' }).check();
    assert.equal(await visibleRows(), 1, 'selecting one value filters rows without Apply');
    assert.equal(await page.getByRole('dialog', { name: "Local Filter For 'label'" }).isVisible(), true,
      'the popup stays open after the selection');
    assert.equal(await page.locator('#result-local-filter-summary').textContent(), 'Number of matches 1');
    await page.getByRole('checkbox', { name: 'Include red' }).check();
    assert.equal(await visibleRows(), 3);
    await page.getByRole('checkbox', { name: 'Include blue' }).uncheck();
    assert.equal(await visibleRows(), 2);
    await page.getByRole('searchbox', { name: 'Search loaded values' }).fill('bl');
    assert.equal(await page.locator('#result-local-filter-values label').count(), 1,
      'Search narrows the displayed value choices');
    assert.equal(await visibleRows(), 2, 'searching choices does not change the applied filter');
    await page.getByRole('searchbox', { name: 'Search loaded values' }).press('Escape');
    assert.equal(await page.locator('#result-local-filter-popup').isVisible(), false);
    assert.equal(await visibleRows(), 2, 'Escape keeps the selected filter');
    await page.getByRole('button', { name: 'Local Filter id' }).click();
    await page.getByRole('checkbox', { name: 'Include 1' }).check();
    assert.equal(await visibleRows(), 1, 'different columns combine on the loaded rows');
    assert.equal(await sentBrowse(id), 0, 'query results do not send a server filter request');
    await page.getByRole('button', { name: 'Table Result Local Filter' }).click();
    assert.equal(await visibleRows(), 4);
    await page.getByRole('button', { name: 'Table Result Local Filter' }).click();
    assert.equal(await visibleRows(), 1, 'toggling the local filter retains both conditions');
    await page.getByRole('button', { name: 'Local Filter id' }).click();
    await page.getByRole('checkbox', { name: 'Include 1' }).uncheck();
    await page.getByRole('dialog', { name: "Local Filter For 'id'" }).press('Escape');
    await page.getByRole('button', { name: 'Local Filter label' }).click();
    await page.getByRole('checkbox', { name: 'Include red' }).uncheck();
    assert.equal(await visibleRows(), 4);

    const tableId = host.begin('SELECT id, label FROM local_table', 'DB', { readOnly: false });
    const columns = [{ name: 'id', kind: 'integer', type: 'int', primaryKey: true },
      { name: 'label', kind: 'text', type: 'varchar(40)', editable: true, nullable: true }];
    const query = { page: 0, pageSize: 25, sort: [], filters: [] };
    host.finish(tableId, { columns: ['id', 'label'], rows: [[1, 'One'], [2, 'Two']], rowCount: 2,
      durationMs: 1, browse: { ...query, pageable: true, hasPrevious: false, hasNext: false },
      edit: { table: 'local_table', modelId: 'local-model', rowIds: ['one', 'two'], columns,
        query, canEdit: true } });
    await lastPost;
    await page.getByRole('tab', { name: `Result ${tableId}`, exact: true }).click();
    await page.getByRole('button', { name: 'Local Filter label' }).click();
    await page.getByRole('checkbox', { name: 'Include One' }).check();
    assert.equal(await visibleRows(), 1);
    await page.getByRole('button', { name: 'Edit row one column label' }).press('Enter');
    await page.locator('#cell-value').fill('Other');
    await page.locator('#cell-editor').getByRole('button', { name: 'Stage Cell' }).click();
    await lastPost;
    assert.equal(await visibleRows(), 1, 'the edited row remains visible even when its draft does not match');
    assert.equal(await page.getByRole('button', { name: 'Local Filter label' }).isDisabled(), false);
    await page.getByRole('button', { name: 'Local Filter label' }).click();
    await page.getByRole('searchbox', { name: 'Search loaded values' }).fill('No match');
    assert.equal(await page.locator('#result-local-filter-values label').count(), 0);
    await page.getByRole('searchbox', { name: 'Search loaded values' }).press('Escape');
    assert.equal(await visibleRows(), 1, 'the staged row remains visible after changing the local filter');
    assert.equal(await page.locator('#grid tbody tr:visible').first().locator('td').nth(2).textContent(), 'Other');
    await page.getByRole('button', { name: 'Preview Pending Changes' }).click();
    await page.waitForFunction(resultId => window.__sent.some(message =>
      message.id === resultId && message.type === 'reviewChanges' &&
      message.changes.updates.some(update => update.rowId === 'one' && update.values.label.text === 'Other')), tableId);
    await page.getByRole('button', { name: 'Table Result Local Filter' }).click();
    assert.equal(await visibleRows(), 2, 'a user can still reveal all rows while drafts are staged');
    assert.equal(await page.getByRole('button', { name: 'Table Result Local Filter' }).isDisabled(), false);
    await page.getByRole('button', { name: 'Table Result Local Filter' }).click();
    assert.equal(await visibleRows(), 1, 'the staged row remains visible when local conditions are restored');
    assert.equal(await sentBrowse(tableId), 0);
  });

  await t.test('Change Display Type shows an integer column as UTC timestamps and keeps the original menu open', async () => {
    const id = host.begin('SELECT score, city FROM people', 'DB');
    host.finish(id, { columns: ['score', 'city'], rows: [[30, 'Seoul'], [1700000000123, 'Busan'], [null, 'Daegu']], rowCount: 3,
      fields: [{ type: 8, characterSet: 63 }, { type: 253, characterSet: 45 }], durationMs: 1 });
    await lastPost;
    await page.getByRole('tab', { name: `Result ${id}`, exact: true }).click();
    const grid = page.locator('#grid'), menu = page.getByRole('menu', { name: 'Column header actions' });
    const cells = () => grid.locator('td[data-result-column="0"]').allTextContents();
    await grid.locator('thead th').nth(2).click({ button: 'right' });
    assert.equal(await menu.getByRole('menuitem', { name: /Change Display Type/ }).count(), 0, 'a text column has no display types');
    await page.keyboard.press('Escape');
    await grid.locator('thead th').nth(1).click({ button: 'right' });
    const parent = menu.getByRole('menuitem', { name: /Change Display Type/ });
    assert.equal(await menu.evaluate(element => element.lastElementChild.textContent), 'Change Display Type›');
    await page.keyboard.press('End');
    await page.keyboard.press('ArrowRight');
    const submenu = page.getByRole('menu', { name: 'Change Display Type' });
    assert.deepEqual(await submenu.getByRole('menuitemradio').allTextContents(), ['✓Number', 'Timestamp (Seconds)',
      'Timestamp (Milliseconds)', 'Timestamp (Microseconds)']);
    assert.equal(await page.evaluate(() => document.activeElement.textContent), '✓Number');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    assert.equal((await cells())[0], '1970-01-01 00:00:30.000');
    assert.equal((await cells())[2], '<null>');
    assert.equal(await submenu.isVisible(), true, 'the menus stay open with the new check');
    assert.equal(await submenu.getByRole('menuitemradio', { checked: true }).textContent(), '✓Timestamp (Seconds)');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    assert.equal((await cells())[1], '2023-11-14 22:13:20.123');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    assert.equal((await cells())[0], '1970-01-01 00:00:00.000');
    assert.equal(await grid.locator('td[data-result-column="0"]').first().evaluate(cell => cell.classList.contains('numeric')), false);
    // Escape closes the submenu first, then the menu.
    await page.keyboard.press('Escape');
    assert.equal(await submenu.count(), 0);
    assert.equal(await parent.evaluate(element => element === document.activeElement), true);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Home');
    await page.keyboard.press('Enter');
    assert.equal((await cells())[0], '30');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    assert.equal(await menu.isVisible(), false);

    // The header's right border resizes the column by dragging and fits it to its values on a double-click.
    const header = grid.locator('thead th').nth(1), handle = header.locator('.result-column-resizer');
    const before = (await header.boundingBox()).width;
    const box = await handle.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2, { steps: 4 });
    await page.mouse.up();
    assert.equal(Math.round((await grid.locator('thead th').nth(1).boundingBox()).width), Math.round(before) + 60);
    await grid.locator('thead th').nth(1).locator('.result-column-resizer').dblclick();
    const fitted = Math.round((await grid.locator('thead th').nth(1).boundingBox()).width);
    assert.ok(fitted >= 96 && fitted < Math.round(before), 'short values shrink the column to its header');
    assert.equal(await menu.isVisible(), false, 'the border does not open the header menu or sort');
    assert.equal(await grid.locator('thead th').nth(1).locator('.result-sort-indicator').getAttribute('data-direction'), 'none');
    // Timestamps are wider than the header, so the fit widens the column until no value is cut off.
    await grid.locator('thead th').nth(1).click({ button: 'right' });
    await page.keyboard.press('End');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await grid.locator('thead th').nth(1).locator('.result-column-resizer').dblclick();
    assert.ok(Math.round((await grid.locator('thead th').nth(1).boundingBox()).width) > fitted);
    assert.deepEqual(await grid.locator('td[data-result-column="0"]').evaluateAll(cells =>
      cells.filter(cell => cell.scrollWidth > cell.clientWidth).map(cell => cell.textContent)), []);
    assert.equal(await page.evaluate(() => getSelection().toString()), '', 'a double-click on the border selects no header text');
  });

  await t.test('Change Display Type in a narrow, short panel keeps its row in view, and the view gives the focus back to the grid', async () => {
    const size = page.viewportSize();
    const id = host.begin('SELECT score, city FROM people', 'DB');
    host.finish(id, { columns: ['score', 'city'], rows: [[30, 'Seoul'], [10, 'Busan']], rowCount: 2,
      fields: [{ type: 8, characterSet: 63 }, { type: 253, characterSet: 45 }], durationMs: 1 });
    await lastPost;
    await page.getByRole('tab', { name: `Result ${id}`, exact: true }).click();
    await page.setViewportSize({ width: 460, height: 320 });
    try {
      const grid = page.locator('#grid'), menu = page.getByRole('menu', { name: 'Column header actions' });
      const submenu = page.getByRole('menu', { name: 'Change Display Type' });
      const parent = menu.getByRole('menuitem', { name: /Change Display Type/ });
      const inView = () => page.evaluate(() => {
        const row = document.querySelector('#result-header-menu [aria-haspopup="menu"]').getBoundingClientRect();
        const box = document.getElementById('result-header-menu').getBoundingClientRect();
        return row.top >= box.top && row.bottom <= box.bottom;
      });
      await grid.locator('thead th').nth(1).click({ button: 'right' });
      await parent.hover();
      assert.equal(await submenu.isVisible(), true);
      // Neither side has room for the submenu, so it keeps to the right and leaves the row's name visible.
      const [label, sub] = await Promise.all([parent.locator('span').first().boundingBox(), submenu.boundingBox()]);
      assert.ok(label.x + label.width <= sub.x, `the submenu at ${sub.x} covers the row name ending at ${label.x + label.width}`);
      await submenu.getByRole('menuitemradio', { name: 'Timestamp (Seconds)' }).click();
      assert.equal(await submenu.getByRole('menuitemradio', { checked: true }).textContent(), '✓Timestamp (Seconds)');
      assert.equal(await inView(), true, 'the menu drawn again keeps the chosen row in view');
      assert.equal(await grid.locator('td[data-result-column="0"]').first().textContent(), '1970-01-01 00:00:30.000');
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape');
      assert.equal(await menu.isVisible(), false);
      // A dialog closed over a maximized tool window gives the view the focus with no element in it.
      assert.equal(await page.evaluate(async () => {
        document.activeElement.blur();
        window.dispatchEvent(new Event('focus'));
        await new Promise(resolve => setTimeout(resolve, 20));
        return document.activeElement.id;
      }), 'grid', 'no cell is selected yet');
      // Focus that went into a control of the view stays there.
      assert.equal(await page.evaluate(async () => {
        // In a narrow panel the local filter button is behind »; View as stays in the row.
        const button = document.getElementById('output-view-as');
        button.focus();
        window.dispatchEvent(new Event('focus'));
        await new Promise(resolve => setTimeout(resolve, 20));
        return document.activeElement === button;
      }), true);
    } finally {
      await page.setViewportSize(size);
    }
  });
  await t.test('the cell menu follows DataGrip: groups, submenus, keys, Filter by, Clone Row and Data Extractors', async () => {
    const id = host.begin('SELECT * FROM people', 'DB', { readOnly: false });
    const columns = [{ name: 'id', kind: 'integer', type: 'int', primaryKey: true, autoIncrement: true, insertable: false },
      { name: 'city', kind: 'text', type: 'varchar(40)', editable: true, nullable: true, insertable: true },
      { name: 'score', kind: 'integer', type: 'int', editable: true, nullable: true, insertable: true }];
    const query = { page: 0, pageSize: 25, sort: [], filters: [] };
    host.finish(id, { columns: ['id', 'city', 'score'], rows: [[1, 'Seoul', 30], [2, 'Busan', 10], [3, 'Daegu', 20]],
      rowCount: 3, durationMs: 1, browse: { ...query, pageable: true, hasPrevious: false, hasNext: false },
      edit: { table: 'people', modelId: 'cell-menu-model', canEdit: true, rowIds: ['one', 'two', 'three'], columns, query } });
    await lastPost;
    await page.getByRole('tab', { name: `Result ${id}`, exact: true }).click();
    const { keyboard } = page;
    const grid = page.locator('#grid'), menu = page.getByRole('menu', { name: 'Result cell actions' });
    const cell = (row, column) => grid.locator('tbody tr').nth(row).locator('[data-result-cell]').nth(column);
    const focused = () => page.evaluate(() => document.activeElement?.textContent);

    await cell(0, 1).click({ button: 'right' });
    assert.deepEqual(await cellMenuRows(page), ['Edit | Enter', 'Show Record View | Ctrl+Shift+Enter',
      'Open in Value Editor | Shift+Enter', 'Show Aggregate View', '-', '(Revert Selected | Ctrl+Alt+Z)',
      '(Set Highlighting Language…)', '-', 'Edit as SQL Expression', 'Set SQL Expression | ›', '(Load File…)', '-',
      'Copy | Ctrl+C', 'Change Data Extractor (CSV)', 'Copy Aggregation Result (SUM) | Ctrl+Shift+C', '-',
      'Add Row | Alt+Insert', 'Delete Row | Ctrl+Y', 'Clone Row | Ctrl+D', '-', 'Go To | ›', 'Filter by | ›',
      'Full-Text Search… | Ctrl+Alt+Shift+F', 'Export Table to Clipboard', '-', 'Set Local Filter', 'Local Filter By Cell Value',
      '-', 'Quick Documentation | Ctrl+Q']);
    assert.equal(await focused(), 'EditEnter');
    await keyboard.press('End');
    assert.equal(await focused(), 'Quick DocumentationCtrl+Q');
    // Right opens a submenu with its first row focused; Escape and Left go back to the row that opened it.
    await menu.getByRole('menuitem', { name: /^Set SQL Expression/ }).focus();
    await keyboard.press('ArrowRight');
    const expressions = page.getByRole('menu', { name: 'Set SQL Expression' });
    assert.equal(await expressions.isVisible(), true);
    assert.deepEqual(await cellMenuRows(page, 'result-cell-submenu'), ['NULL | Ctrl+Alt+N', 'DEFAULT | Ctrl+Alt+D', 'UUID()']);
    assert.equal(await focused(), 'NULLCtrl+Alt+N');
    await keyboard.press('ArrowDown');
    assert.equal(await focused(), 'DEFAULTCtrl+Alt+D');
    await keyboard.press('Escape');
    assert.equal(await expressions.count(), 0);
    assert.equal(await menu.isVisible(), true);
    assert.equal(await focused(), 'Set SQL Expression›');
    // Hovering Go To opens its submenu beside the row; hovering another row closes it.
    await menu.getByRole('menuitem', { name: /^Go To/ }).hover();
    const goTo = page.getByRole('menu', { name: 'Go To' });
    assert.equal(await goTo.isVisible(), true);
    assert.deepEqual(await cellMenuRows(page, 'result-cell-submenu'), ['(Navigation Bar | Alt+Home)',
      'Database Explorer | Alt+Shift+B', 'DDL | Ctrl+Alt+B', 'Row… | Ctrl+G', '-', '(Related Rows | F4)', '(Open URL | F4)',
      '(Open File URI | F4)']);
    const beside = await page.evaluate(() => document.getElementById('result-cell-submenu').getBoundingClientRect().left -
      [...document.querySelectorAll('#result-cell-menu button')].find(item => item.textContent.startsWith('Go To')).getBoundingClientRect().right);
    assert.ok(Math.abs(beside) <= 4, 'the submenu opens at the right edge of its row');
    await menu.getByRole('menuitem', { name: 'Copy Ctrl+C', exact: true }).hover();
    assert.equal(await goTo.count(), 0);
    await menu.getByRole('menuitem', { name: /^Go To/ }).focus();
    await keyboard.press('ArrowRight');
    await keyboard.press('ArrowLeft');
    assert.equal(await goTo.count(), 0);
    assert.equal(await focused(), 'Go To›');
    await keyboard.press('Escape');
    assert.equal(await menu.isVisible(), false);
    assert.equal(await cell(0, 1).evaluate(element => element === document.activeElement), true);

    // Filter by "..." puts the condition in the WHERE field with the caret between the quotes.
    await cell(1, 1).click({ button: 'right' });
    await menu.getByRole('menuitem', { name: /^Filter by/ }).click();
    await page.getByRole('menuitem', { name: 'city <> ...', exact: true }).click();
    assert.equal(await menu.isVisible(), false);
    assert.deepEqual(await page.locator('#browse-where').evaluate(input =>
      [input.value, input.selectionStart, input === document.activeElement]), ["city <> ''", 9, true]);
    await page.locator('#browse-where').fill('');

    // Local Filter By Cell Value keeps the loaded rows with the cell's value and marks the column's funnel.
    await cell(1, 1).click({ button: 'right' });
    await menu.getByRole('menuitem', { name: 'Local Filter By Cell Value', exact: true }).click();
    assert.equal(await grid.locator('tbody tr:not([hidden])').count(), 1);
    assert.equal(await grid.locator('tbody tr:not([hidden])').locator('[data-result-cell]').nth(1).textContent(), 'Busan');
    assert.equal(await page.getByRole('button', { name: 'Local Filter city' }).getAttribute('aria-pressed'), 'true');
    await page.getByRole('button', { name: 'Local Filter city' }).click();
    await page.getByRole('checkbox', { name: 'Include Busan' }).uncheck();
    await keyboard.press('Escape');
    assert.equal(await grid.locator('tbody tr:not([hidden])').count(), 3);

    // Clone Row adds the row's values at the end, leaves the generated key to the database and moves to the same column.
    await cell(1, 1).click({ button: 'right' });
    await menu.getByRole('menuitem', { name: 'Clone Row Ctrl+D', exact: true }).click();
    assert.equal(await grid.locator('tbody tr').count(), 4);
    const clone = grid.locator('tbody tr').last();
    assert.deepEqual(await clone.locator('[data-result-cell]').allTextContents().then(values => values.slice(1)), ['Busan', '10']);
    assert.equal(await clone.locator('[data-result-cell]').nth(1).evaluate(element => element === document.activeElement), true);
    await clone.locator('[data-result-cell]').nth(1).click({ button: 'right' });
    assert.equal(await menu.getByRole('menuitem', { name: 'Revert Selected Ctrl+Alt+Z', exact: true }).isDisabled(), false);
    await keyboard.press('Escape');
    await keyboard.press('Shift+Space');
    await keyboard.press('Control+Alt+z');
    assert.equal(await grid.locator('tbody tr').count(), 3);
    // The reverted new row is gone; the focus stays in the grid on the last row, in the first column, where Shift+Space had put it.
    assert.equal(await cell(2, 0).evaluate(element => element === document.activeElement), true);
    await cell(2, 2).click();
    await keyboard.press('Control+d');
    assert.equal(await grid.locator('tbody tr').count(), 4);
    assert.deepEqual(await grid.locator('tbody tr').last().locator('[data-result-cell]').allTextContents().then(values => values.slice(1)),
      ['Daegu', '20']);
    await keyboard.press('Shift+Space');
    await keyboard.press('Control+Alt+z');
    assert.equal(await grid.locator('tbody tr').count(), 3);
    await lastPost;

    // Change Data Extractor opens the Data Extractors popup; the choice names the row and is what Export Table to Clipboard writes.
    await cell(0, 1).click({ button: 'right' });
    await menu.getByRole('menuitem', { name: 'Change Data Extractor (CSV)', exact: true }).click();
    const extractors = page.getByRole('menu', { name: 'Data Extractors' });
    assert.equal(await extractors.isVisible(), true);
    assert.deepEqual(await extractors.evaluate(popup => [...popup.children].map(child => child.tagName !== 'BUTTON'
      ? (child.getAttribute('role') === 'separator' ? (child.textContent ? '# ' + child.textContent : '-') : '* ' + child.textContent)
      : `${child.disabled ? '(' : ''}${child.children[0].textContent}${child.children[1].textContent}${child.disabled ? ')' : ''}`)), [
      '* Data Extractors', '# Built-in', 'SQL Inserts', 'SQL Updates', 'Where Clause', '-', '✓Skip Computed Columns',
      'Skip Generated Columns', '# CSV', '✓CSV', 'TSV', 'Pipe-separated', 'Semicolon-separated', 'Configure CSV Formats…',
      '# Scripted', 'CSV', 'HTML (groovy)', '(HTML (js))', 'JSON', 'Markdown', 'One-row', 'Pretty', 'Python-DataFrame',
      'SQL-Insert-Multirow', 'SQL-Insert-Statements', 'XML', '-', '(Go to Scripts Directory)',
      '* Binary extractors (like Excel XLSX) are available in "Export Data" action']);
    assert.equal(await focused(), '✓CSV');
    await keyboard.press('ArrowDown');
    assert.equal(await focused(), 'TSV');
    await keyboard.press('Enter');
    assert.equal(await extractors.count(), 0);
    assert.equal(await cell(0, 1).evaluate(element => element === document.activeElement), true);
    await page.waitForFunction(resultId => window.__completed.some(message => message.id === resultId &&
      message.type === 'setDataExtractor' && message.extractor === 'tsv'), id);
    await cell(0, 1).click({ button: 'right' });
    await menu.getByRole('menuitem', { name: 'Export Table to Clipboard', exact: true }).click();
    await page.waitForFunction(resultId => window.__completed.some(message => message.id === resultId &&
      message.type === 'copy' && message.extractor === 'tsv'), id);
    assert.equal(clipboard, '1\tSeoul\t30\n2\tBusan\t10\n3\tDaegu\t20');

    // Ctrl+Shift+C copies the SUM of the selected cells, Shift+Enter opens the value editor and Ctrl+Shift+Enter the record view.
    await cell(0, 2).click();
    await keyboard.press('Control+Shift+c');
    await page.waitForFunction(resultId => window.__completed.some(message => message.id === resultId &&
      message.type === 'copyAggregate'), id);
    assert.equal(clipboard, '30');

    // The status bar hears of the selection: the chosen aggregate, how much is selected and the cell it began with.
    const told = async (aggregator, value, place, cells = 1, rows = 1) => {
      await page.waitForFunction(text => { const last = window.__completed.findLast(message => message.type === 'gridStatus')?.status; return last && [last.aggregator, last.value, last.row, last.column, last.cells, last.rows].join() === text; },
        [aggregator, value, place, cells, rows].join(), { timeout: 5000 }).catch(async () => assert.deepEqual(await page.evaluate(() => window.__completed.findLast(message => message.type === 'gridStatus')?.status), [aggregator, value, place, cells, rows]));
    };
    await told('SUM', '30', [1, 3]);
    await cell(2, 2).click({ modifiers: ['Shift'] });
    await told('SUM', '60', [1, 3], 3, 3);
    const act = action => page.evaluate(action => window.postMessage({ type: 'gridStatusAction', action }, '*'), action);
    await act('AVG');
    await told('AVG', '20', [1, 3], 3, 3);
    await act('COEFFICIENT_OF_VARIATION');
    await told('COEFFICIENT_OF_VARIATION', '40.82%', [1, 3], 3, 3);
    await cell(1, 1).click();
    await told('COEFFICIENT_OF_VARIATION', 'Not enough values', [2, 2]);
    await keyboard.press('Shift+Space');
    await act('SUM');
    await told('SUM', '12', [2, 1], 3, 1);
    // Go to Row reads row:column. Either may be left out, a number past the end is the last one, and other text goes nowhere.
    const focusedCell = () => page.evaluate(() => [document.activeElement.closest('tr')?.sectionRowIndex, document.activeElement.cellIndex]);
    for (const [text, place] of [['3:1', [2, 1]], ['1', [0, 1]], [':3', [0, 3]], ['99:99', [2, 3]], ['x', [2, 3]], [' 2 : 2 ', [1, 2]]]) {
      await act('goToRow');
      await page.locator('#result-row-picker[open]').waitFor();
      assert.equal(await page.locator('#result-row-choice').inputValue(), '');
      await page.locator('#result-row-choice').fill(text);
      await page.getByRole('dialog', { name: 'Go to Row' }).getByRole('button', { name: 'OK' }).click();
      assert.deepEqual(await focusedCell(), place, text);
    }
    await cell(0, 1).click();
    await keyboard.press('Shift+Enter');
    assert.equal(await page.locator('#cell-value-dialog').evaluate(dialog => dialog.open), true);
    await keyboard.press('Escape');
    assert.equal(await page.locator('#cell-value-dialog').evaluate(dialog => dialog.open), false);
    await cell(0, 1).click();
    await keyboard.press('Control+Shift+Enter');
    assert.equal(await page.locator('#result-view').inputValue(), 'record');
    await showResultAs(page, 'grid');

    // NOT LIKE filters the table on the server with the cell's value as literal text.
    await cell(0, 1).click({ button: 'right' });
    await menu.getByRole('menuitem', { name: /^Filter by/ }).click();
    await page.getByRole('menuitem', { name: "city NOT LIKE '%Seoul%'", exact: true }).click();
    await page.waitForFunction(() => window.__completed.some(message => message.type === 'browseTable' &&
      message.query?.filters?.some(rule => rule.operator === 'notContains')));
    assert.deepEqual(browsed.query.filters, [{ column: 'city', operator: 'notContains', value: { kind: 'value', text: 'Seoul' } }]);
    assert.deepEqual(browsed.parameters, ['%Seoul%']);
    await lastPost;
    assert.equal(await page.locator('#browse-where').inputValue(), "city NOT LIKE '%Seoul%'");
  });

  assert.deepEqual(pageErrors, []);
  assert.deepEqual(unexpectedRequests, []);
});

test('query result tabs support manual keyboard activation and route focus to the selected origin', { skip: runtime.skip, timeout: 30000 }, async t => {
  const browser = await runtime.chromium.launch({ executablePath: runtime.executablePath, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('https://rocketbrain.test/assets/*', route => {
    const asset = path.posix.basename(new URL(route.request().url()).pathname);
    return route.fulfill({ contentType: asset.endsWith('.js') ? 'application/javascript' : 'text/css',
      body: fs.readFileSync(path.join(__dirname, '../src/ui', asset), 'utf8') });
  });
  let receive, writes = Promise.resolve();
  const sources = [], cancelled = [];
  let activeEditorChanged;
  const v = { Uri: { joinPath: (...parts) => path.posix.join(...parts) },
    commands: { async executeCommand(command) { assert.equal(command, 'rocketbrain.results.focus'); } },
    workspace: { isTrusted: true },
    window: { showErrorMessage: message => errors.push(message),
      onDidChangeActiveTextEditor(handler) { activeEditorChanged = handler; return { dispose() {} }; } } };
  const host = new ResultsView(v, { extensionUri: '/virtual', subscriptions: [], workspaceState: { get() {} } },
    { focusQueryEditor: target => { sources.push(target); } });
  const fakeView = { visible: true, onDidDispose() {}, show(preserveFocus) { assert.equal(preserveFocus, false); },
    webview: { cspSource: 'https://rocketbrain.test',
      asWebviewUri: uri => 'https://rocketbrain.test/assets/' + path.posix.basename(uri),
      postMessage(data) {
        writes = writes.then(() => page.evaluate(payload => window.dispatchEvent(new MessageEvent('message', { data: payload })), data));
        return writes;
      },
      onDidReceiveMessage(handler) { receive = handler; return { dispose() {} }; }
    }
  };
  host.resolveWebviewView(fakeView);
  await writes;
  await page.exposeFunction('__keyboardHost', message => receive(message));
  await page.evaluate(() => {
    window.__focusReturns = 0;
    window.__selectedResult = undefined;
    window.acquireVsCodeApi = () => ({ postMessage: async message => {
      await window.__keyboardHost(message);
      if (message.type === 'focusQueryEditor') window.__focusReturns++;
      if (message.type === 'selectResult') window.__selectedResult = message.id;
    } });
  });
  await page.setContent(fakeView.webview.html);
  const first = host.begin('SELECT 1', 'MySQL', { queryEditor: { uri: 'file:/first.sql', viewColumn: 1 } });
  host.finish(first, { columns: ['n'], rows: [[1]], rowCount: 1 });
  const last = host.begin('SELECT 2', 'MariaDB', { queryEditor: { uri: 'file:/last.sql', viewColumn: 2 } });
  host.finish(last, { columns: ['n'], rows: [[2]], rowCount: 1 });
  await host.focusDatabaseOutput();
  const chooseClient = async name => {
    await page.locator('#database-output-client-button').click();
    await page.getByRole('menu', { name: 'Choose Output Client' }).getByRole('menuitemradio', { name, exact: true }).click();
  };
  assert.equal(await page.locator('#database-output-log li').count(), 1);
  assert.match(await page.locator('#database-output-log').textContent(), /MariaDB/);
  // The result tabs stay in the Output row while the output is shown, as in DataGrip's Database Output title row.
  assert.equal(await page.locator('#database-output-tabs #tabs [role="tab"]').count(), 2);
  assert.equal(await page.locator('#tabs').isVisible(), true);
  await chooseClient(host.history.find(record => record.id === first).clientLabel || 'MySQL');
  assert.equal(await page.locator('#database-output-log li').count(), 1);
  assert.match(await page.locator('#database-output-log').textContent(), /MySQL/);
  await page.locator('#tabs [role="tab"].active').click();
  assert.equal(await page.locator('#query-result-' + first).getAttribute('aria-selected'), 'true');
  activeEditorChanged({ document: { uri: { toString: () => 'file:/first.sql' } } });
  await writes;
  assert.equal(await page.locator('#query-result-' + first).getAttribute('aria-selected'), 'true');
  activeEditorChanged({ document: { uri: { toString: () => 'file:/last.sql' } } });
  await writes;
  assert.equal(await page.locator('#query-result-' + last).getAttribute('aria-selected'), 'true');
  const tabs = page.getByRole('tab');
  await tabs.nth(1).waitFor();
  await host.focus();
  assert.equal(await page.locator(':focus').getAttribute('id'), 'query-result-' + last);
  assert.equal(await tabs.nth(1).getAttribute('aria-selected'), 'true');
  await page.keyboard.press('Home');
  assert.equal(await page.locator(':focus').getAttribute('id'), 'query-result-' + first);
  assert.equal(await tabs.nth(0).getAttribute('aria-selected'), 'false');
  host.send();
  await writes;
  assert.equal(await page.locator(':focus').getAttribute('id'), 'query-result-' + first);
  await page.keyboard.press('Space');
  assert.equal(await tabs.nth(0).getAttribute('aria-selected'), 'true');
  assert.equal(await page.getByRole('tabpanel', { name: 'Result ' + first }).getAttribute('id'), 'result-content');
  await page.waitForFunction(id => window.__selectedResult === id, first);
  await host.returnToQuery();
  await page.locator('#focus-query-editor').click();
  await page.waitForFunction(() => window.__focusReturns === 1);
  assert.deepEqual(sources, [{ uri: 'file:/first.sql', viewColumn: 1 }, { uri: 'file:/first.sql', viewColumn: 1 }]);
  await tabs.nth(0).focus();
  await page.keyboard.press('ArrowLeft');
  assert.equal(await page.locator(':focus').getAttribute('id'), 'query-result-' + last);
  await page.keyboard.press('Enter');
  assert.equal(await tabs.nth(1).getAttribute('aria-selected'), 'true');
  await page.keyboard.press('Tab');
  assert.equal(await page.locator(':focus').getAttribute('role'), 'tabpanel');
  const reruns = [];
  host.rerunResultSql = async id => reruns.push(id);
  const sqlButton = page.getByRole('button', { name: 'SQL', exact: true });
  const sqlPopup = page.getByRole('dialog', { name: 'Query that produced this result' });
  await sqlButton.click();
  assert.equal(await sqlPopup.locator('pre').textContent(), 'SELECT 2');
  await sqlPopup.getByRole('button', { name: 'Run Query Again' }).click();
  await page.waitForFunction(() => window.__focusReturns === 1);
  assert.deepEqual(reruns, [last]);
  assert.equal(await sqlPopup.isVisible(), false);
  await sqlButton.click();
  await sqlPopup.getByRole('button', { name: 'Locate in Source' }).click();
  await page.waitForFunction(() => window.__focusReturns === 2);
  assert.deepEqual(sources.at(-1), { uri: 'file:/last.sql', viewColumn: 2 });
  const running = host.begin('SELECT SLEEP(4)', 'Second session', { cancelQuery: () => cancelled.push('Second session') });
  const cancel = page.getByRole('button', { name: 'Cancel Query' });
  await cancel.waitFor();
  await page.locator('#grid').press('F2');
  await page.keyboard.press('Control+Shift+F2');
  assert.deepEqual(cancelled, []);
  await page.keyboard.press('Control+F2');
  await cancel.waitFor({ state: 'hidden' });
  assert.deepEqual(cancelled, ['Second session']);
  await page.keyboard.press('Control+F2');
  assert.deepEqual(cancelled, ['Second session']);
  host.finish(running, undefined, 'Cancellation requested.', { needsReconnect: true });
  await page.getByRole('status').filter({ hasText: /Cancellation requested/ }).waitFor();
  // Group Tabs shows Output and the result tabs as one button titled with the selected tab; its list switches tabs.
  const stored = new Map([['rocketbrain.results.groupTabs', true]]);
  host.context.globalState = { get: key => stored.get(key), update: async (key, value) => { stored.set(key, value); } };
  host.send();
  await writes;
  const combo = page.locator('#database-output-tab-combo');
  await combo.waitFor();
  assert.equal(await page.locator('#database-output-show-output').isVisible(), false);
  assert.equal(await page.locator('#database-output-tabs > #tabs').isVisible(), false);
  assert.match(await combo.textContent(), /^Result \d+ ▾$/);
  assert.equal(await combo.getAttribute('title'), await page.locator('#tabs [role="tab"][aria-selected="true"]').getAttribute('title'));
  await combo.click();
  const tabList = page.getByRole('menu', { name: 'Tabs' });
  const listRows = await tabList.locator('[role^="menuitem"]').evaluateAll(rows => rows.map(row => row.querySelector('.result-toolbar-menu-label').textContent));
  assert.equal(listRows[0], 'Output');
  assert.equal(listRows.length, 4);
  await tabList.locator('[role^="menuitem"]').first().click();
  await page.locator('#database-output').waitFor();
  await page.waitForFunction(() => document.getElementById('database-output-tab-combo').textContent === 'Output ▾');
  stored.set('rocketbrain.results.groupTabs', false);
  host.send();
  await writes;
  await page.waitForFunction(() => document.body.dataset.groupTabs === 'false');
  assert.equal(await combo.isVisible(), false);
  assert.equal(await page.locator('#database-output-show-output').isVisible(), true);
  // Close All in the Database Output Options menu closes the result tabs; Output stays.
  assert.equal(await page.locator('#tabs [role="tab"]').count(), 3);
  assert.equal(await host.closeAllResultTabs(), true);
  await writes;
  await page.waitForFunction(() => !document.querySelector('#tabs [role="tab"]'));
  assert.equal(host.history.length, 0);
  assert.equal(await page.locator('#database-output-show-output').isVisible(), true);
  assert.deepEqual(errors, []);
});

test('Group Tabs in the Database Output Options menu is kept for every project and sets its context key', async () => {
  const stored = new Map(), contexts = [], posts = [];
  const v = { commands: { async executeCommand(...args) { contexts.push(args); } } };
  const host = new ResultsView(v, { subscriptions: [], workspaceState: { get() {} },
    globalState: { get: key => stored.get(key), update: async (key, value) => { stored.set(key, value); } } });
  host.panelView = { webview: { postMessage: message => { posts.push(message); return Promise.resolve(true); } } };
  assert.equal(host.outputGroupTabs(), false);
  assert.equal(await host.toggleOutputGroupTabs(), true);
  assert.equal(stored.get('rocketbrain.results.groupTabs'), true);
  assert.deepEqual(contexts.at(-1), ['setContext', 'rocketbrain.results.groupTabs', true]);
  assert.equal(posts.at(-1).groupTabs, true);
  assert.equal(await host.toggleOutputGroupTabs(), false);
  assert.deepEqual(contexts.at(-1), ['setContext', 'rocketbrain.results.groupTabs', false]);
  assert.equal(posts.at(-1).groupTabs, false);
});

test('the selected result can return to its query while the result view reloads', async () => {
  const sources = [];
  const view = new ResultsView({}, { workspaceState: { get() {} } }, {
    focusQueryEditor: source => sources.push(source)
  });
  const first = { uri: 'file:/first.sql', viewColumn: 1 };
  const second = { uri: 'file:/second.sql', viewColumn: 2 };
  const firstId = view.begin('SELECT 1', 'MySQL', { queryEditor: first });
  const secondId = view.begin('SELECT 2', 'MariaDB', { queryEditor: second });
  await view.returnToQuery();
  await view.activateResult(firstId);
  await view.returnToQuery();
  await view.activateResult(secondId);
  await view.returnToQuery();
  assert.deepEqual(sources, [second, first, second]);
});

test('SQL popup rerun selects the captured statement in its original session and refuses ambiguous or stale sources', async () => {
  const uri = 'file:/console.sql';
  let source = 'SELECT 1;\nSELECT 2;\nSELECT 2;';
  let session = 'console-a';
  const commands = [];
  const document = { uri: { toString: () => uri }, languageId: 'sql', version: 1, isClosed: false,
    getText(selection) { return selection ? source.slice(selection.start.offset, selection.end.offset) : source; },
    positionAt(offset) { return { offset, line: source.slice(0, offset).split('\n').length - 1 }; } };
  const editor = { document };
  const vscode = { workspace: { isTrusted: true }, window: { activeTextEditor: editor },
    Selection: class { constructor(start, end) { this.start = start; this.end = end; } },
    commands: { async executeCommand(command, target) {
      commands.push({ command, target, sql: document.getText(editor.selection) });
    } } };
  const host = new ResultsView(vscode, { workspaceState: { get() {} } }, {
    focusQueryEditor: async owner => assert.equal(owner.uri, uri),
    querySessionForEditor: () => session
  });
  const id = host.begin('SELECT 2;', 'MySQL', { sessionId: 'console-a',
    queryEditor: { uri, afterLineNumber: 3 } });
  host.finish(id, { columns: ['n'], rows: [[2]], rowCount: 1 });
  await host.rerunResultSql(id);
  assert.deepEqual(commands, [{ command: 'rocketbrain.runQuery', target: document.uri, sql: 'SELECT 2;' }]);
  assert.equal(editor.selection.start.line, 2, 'the original line chooses one of the duplicate statements');
  session = 'console-b';
  await assert.rejects(host.rerunResultSql(id), /database session changed/);
  assert.equal(commands.length, 1);
  session = 'console-a';
  source = 'SELECT 1;\nSELECT 3;';
  document.version++;
  await assert.rejects(host.rerunResultSql(id), /missing or ambiguous/);
  assert.equal(commands.length, 1);
  const longId = host.begin('SELECT ' + 'x'.repeat(4000), 'MySQL', { sessionId: 'console-a',
    queryEditor: { uri } });
  host.finish(longId, { columns: ['n'], rows: [[1]], rowCount: 1 });
  assert.equal(host.history.find(item => item.id === longId).sqlTruncated, true);
  await assert.rejects(host.rerunResultSql(longId), /cannot be rerun/);
  assert.equal(commands.length, 1);
});
