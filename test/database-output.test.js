'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const { ResultsView } = require('../src/results');
const { createDatabaseOutput } = require('../src/db/database-output');

test('Database Output retains bounded execution messages without accumulating rows', () => {
  const output = createDatabaseOutput();
  for (let id = 1; id <= 70; id++) output.begin({ id, source: 'fixture', sql: 'SELECT ' + id });
  output.finish(1, { columns: ['n'], rowCount: 1 });
  const originalBrowse = { sql: 'SELECT `n` FROM `fixture` LIMIT 201 OFFSET 0' };
  output.finish(69, { columns: ['n'], rows: [['row-data']], warningCount: 1, durationMs: 22, browse: originalBrowse });
  output.finish(70, undefined, 'fixture error');
  assert.equal(output.finish(69, { affectedRows: 7, durationMs: 99 }), false);
  assert.equal(output.finish(70, { affectedRows: 0 }), false);
  assert.equal(output.snapshot().length, 60);
  assert.equal(output.snapshot()[0].id, 11);
  const [successful, failed] = output.snapshot().slice(-2);
  assert.equal(successful.status, 'done');
  assert.equal(successful.sql, originalBrowse.sql);
  assert.equal(successful.message, '1 row retrieved starting from 1 in 22 ms\n1 warning');
  assert.equal(Object.hasOwn(successful, 'rows'), false);
  assert.equal(failed.message, 'fixture error');
  output.clear();
  output.finish(70, { affectedRows: 0 });
  assert.deepEqual(output.snapshot(), []);
});

test('Database Output words its lines like DataGrip and keeps the console schema', () => {
  const output = createDatabaseOutput();
  output.begin({ id: 1, source: 'MySQL QA · fixture', sourceLabel: 'MySQL QA', outputSchema: 'fixture', sql: 'SELECT 1' });
  output.begin({ id: 2, source: 'MySQL QA', sql: 'UPDATE t SET a = 1' });
  output.begin({ id: 3, source: 'MySQL QA', sql: 'CREATE TABLE t (a int)' });
  output.begin({ id: 4, source: 'MySQL QA', sql: 'SELECT * FROM t' });
  output.finish(1, { columns: ['n'], rows: [[1], [2], [3]], rowCount: 3, durationMs: 670.4 });
  output.finish(2, { affectedRows: 1, durationMs: 5 });
  output.finish(3, { durationMs: 5 });
  output.finish(4, { columns: ['a'], rows: [[1]], rowCount: 500, truncated: true, browse: { offset: 500 }, durationMs: 9 });
  const [select, update, ddl, page] = output.snapshot();
  assert.equal(select.schema, 'fixture');
  assert.equal(update.schema, undefined);
  assert.equal(select.message, '3 rows retrieved starting from 1 in 670 ms');
  assert.equal(update.message, '1 row affected in 5 ms');
  assert.equal(ddl.message, 'completed in 5 ms');
  assert.equal(page.message, '500 rows retrieved starting from 501 in 9 ms');
  assert.ok(Date.parse(select.finishedAt) >= Date.parse(select.timestamp));
});

test('Database Output splits row timing and writes Connected when a client gets a new server connection', () => {
  const output = createDatabaseOutput();
  for (const id of [1, 2, 3, 4, 5]) output.begin({ id, clientId: id === 5 ? 'other' : 'console', source: 'MySQL QA', sql: 'SELECT ' + id });
  output.finish(1, { columns: ['n'], rows: [[1]], rowCount: 3, durationMs: 670.4, executionMs: 6, fetchingMs: 664,
    state: { connected: true, connectionId: 10 } });
  output.finish(2, { affectedRows: 1, durationMs: 5, executionMs: 5, fetchingMs: 0, state: { connected: true, connectionId: 10 } });
  output.finish(3, { columns: ['n'], rows: [[1]], rowCount: 1, durationMs: 2, state: { connected: true, connectionId: 11 } });
  output.finish(4, undefined, 'Lost', { connected: false, connectionId: null });
  output.finish(5, { columns: ['n'], rows: [[1]], rowCount: 1, durationMs: 2, state: { connected: true, connectionId: 10 } });
  const [first, again, reconnected, lost, other] = output.snapshot();
  assert.equal(first.message, '3 rows retrieved starting from 1 in 670 ms (execution: 6 ms, fetching: 664 ms)');
  assert.equal(again.message, '1 row affected in 5 ms', 'only row results split their time');
  assert.equal(reconnected.message, '1 row retrieved starting from 1 in 2 ms');
  assert.deepEqual([first, again, reconnected, lost, other].map(entry => entry.connected === true), [true, false, true, false, true],
    'the first run and a new connection id are Connected; the same connection and a closed one are not; clients are separate');
  output.clear();
  output.begin({ id: 6, clientId: 'console', source: 'MySQL QA', sql: 'SELECT 6' });
  output.finish(6, { columns: ['n'], rows: [[1]], rowCount: 1, durationMs: 1, state: { connected: true, connectionId: 11 } });
  assert.equal(output.snapshot()[0].connected, undefined, 'Clear All does not repeat Connected for the same connection');
});

test('the Database Output command opens the native result container on its Output tab', async () => {
  const commands = [], messages = [], show = [];
  let receive;
  const vscode = {
    Uri: { joinPath: (...parts) => path.posix.join(...parts) },
    commands: { executeCommand: async name => commands.push(name) },
    window: { showErrorMessage: message => assert.fail(message) }
  };
  const results = new ResultsView(vscode, { extensionUri: '/extension', subscriptions: [] });
  const id = results.begin('SELECT example', 'MariaDB');
  results.finish(id, undefined, 'Unknown column');
  const view = {
    visible: true,
    show: preserveFocus => show.push(preserveFocus),
    onDidDispose() {},
    webview: {
      cspSource: 'https://rocketbrain.test', asWebviewUri: uri => uri,
      postMessage: message => messages.push(structuredClone(message)),
      onDidReceiveMessage: handler => { receive = handler; return { dispose() {} }; }
    }
  };
  results.resolveWebviewView(view);
  await results.focusDatabaseOutput();
  assert.deepEqual(commands, ['rocketbrain.results.focus']);
  assert.deepEqual(show, [false]);
  assert.notEqual(messages.at(-1).type, 'focusDatabaseOutput');
  await receive({ type: 'ready' });
  const output = messages.findLast(message => message.type === 'databaseOutput');
  assert.equal(output.entries[0].message, 'Unknown column');
  assert.equal(messages.at(-1).type, 'focusDatabaseOutput');
  await receive({ type: 'clearDatabaseOutput' });
  assert.deepEqual(messages.at(-1).entries, []);
  assert.equal(results.history.length, 1);
  await results.focus();
  assert.equal(messages.at(-1).type, 'focusResults');
});

test('Services chooses the exact SQL client output and leaves a new client empty', async () => {
  const messages = [];
  let receive;
  const vscode = {
    Uri: { joinPath: (...parts) => path.posix.join(...parts) },
    commands: { executeCommand: async () => undefined },
    window: { showErrorMessage: message => assert.fail(message) }
  };
  const results = new ResultsView(vscode, { extensionUri: '/extension', subscriptions: [] });
  const view = { visible: true, show() {}, onDidDispose() {}, webview: {
    cspSource: 'https://rocketbrain.test', asWebviewUri: uri => uri,
    postMessage: message => messages.push(structuredClone(message)),
    onDidReceiveMessage: handler => { receive = handler; return { dispose() {} }; }
  } };
  results.resolveWebviewView(view);
  await receive({ type: 'ready' });
  const first = results.begin('SELECT 1', 'First source · session-a',
    { sessionId: 'session-a', queryEditor: { uri: 'file:/a.sql' } });
  results.finish(first, { columns: ['value'], rows: [[1]], rowCount: 1 });
  const second = results.begin('SELECT 2', 'Second source · session-b',
    { sessionId: 'session-b', queryEditor: { uri: 'file:/b.sql' } });
  results.finish(second, { columns: ['value'], rows: [[2]], rowCount: 1 });
  await results.focusDatabaseOutput({ kind: 'client', sessionId: 'session-b', uri: 'file:/b.sql',
    label: 'b.sql', sourceLabel: 'Second source' });
  const selected = messages.findLast(message => message.type === 'databaseOutput');
  assert.equal(selected.activeClientId, results.history[1].clientId);
  assert.deepEqual(selected.selectedClient, { id: results.history[1].clientId,
    label: 'b.sql', sourceLabel: 'Second source' });
  assert.equal(selected.selectClient, true);

  await results.focusDatabaseOutput({ kind: 'client', sessionId: 'session-c', uri: 'file:/new.sql',
    label: 'new.sql', sourceLabel: 'Third source' });
  const empty = messages.findLast(message => message.type === 'databaseOutput');
  assert.match(empty.activeClientId, /^[a-f0-9]{16}$/);
  assert.equal(empty.selectedClient.label, 'new.sql');
  assert.equal(empty.entries.some(entry => entry.clientId === empty.activeClientId), false);
  results.begin('SELECT 3', 'Third source · session-c',
    { sessionId: 'session-c', queryEditor: { uri: 'file:/new.sql' } });
  const firstExecution = messages.findLast(message => message.type === 'databaseOutput');
  assert.equal(firstExecution.selectClient, false);
  assert.equal(firstExecution.selectedClient.id, firstExecution.activeClientId);
  assert.equal(firstExecution.selectedClient.label, 'new.sql');
  assert.throws(() => results.focusDatabaseOutput({ kind: 'client', sessionId: 'session-b',
    resultId: 999, label: 'missing table' }), /table result changed/i);
  assert.throws(() => results.focusDatabaseOutput({ kind: 'client', sessionId: 'session-a',
    resultId: second, label: 'wrong session table' }), /table result changed/i);
  assert.throws(() => results.focusDatabaseOutput({ kind: 'client', uri: 'file:/a.sql',
    label: 'a.sql' }), /current database client/i);
});

test('table clients on one session keep separate output identities', async () => {
  const results = new ResultsView({ commands: { executeCommand: async () => undefined } },
    { subscriptions: [] });
  const first = results.begin('SELECT * FROM a', 'One · app.a', { sessionId: 'session-1', table: 'a' });
  const second = results.begin('SELECT * FROM b', 'One · app.b', { sessionId: 'session-1', table: 'b' });
  assert.notEqual(results.history[0].clientId, results.history[1].clientId);
  results.recordTableBrowse(first, { browse: { sql: 'SELECT id FROM a' } });
  results.recordTableBrowse(second, { browse: { sql: 'SELECT id FROM b' } });
  await results.focusDatabaseOutput({ kind: 'client', sessionId: 'session-1',
    resultId: second, label: 'app.b', sourceLabel: 'One' });
  assert.equal(results.activeClientId, results.history[1].clientId);
  assert.equal(results.databaseOutput.snapshot().filter(entry =>
    entry.clientId === results.activeClientId).length, 2);
  assert.throws(() => results.focusDatabaseOutput({ kind: 'client', sessionId: 'session-2',
    resultId: second, label: 'app.b' }), /table result changed/i);
});

test('one SQL file rebound to another session keeps separate logs and retained output', async () => {
  let currentSession = 'session-a';
  const results = new ResultsView({ commands: { executeCommand: async () => undefined } },
    { subscriptions: [] }, { querySessionForEditor: () => currentSession });
  const uri = 'file:/shared.sql';
  const first = results.begin('SELECT A', 'Source A · session-a',
    { sessionId: 'session-a', queryEditor: { uri } });
  results.finish(first, { rowCount: 1, columns: ['value'], rows: [[1]] });
  const second = results.begin('SELECT B', 'Source B · session-b',
    { sessionId: 'session-b', queryEditor: { uri } });
  results.finish(second, { rowCount: 1, columns: ['value'], rows: [[2]] });
  const [a, b] = results.databaseOutput.snapshot();
  assert.notEqual(a.clientId, b.clientId);
  assert.equal(a.clientUri, uri);
  assert.equal(a.sessionId, 'session-a');
  await results.publishQueryPlan({ raw: 'plan A' }, { sourceUri: uri, sessionId: 'session-a',
    clientLabel: 'shared.sql', sourceLabel: 'Source A' });
  await results.publishQueryPlan({ raw: 'plan B' }, { sourceUri: uri, sessionId: 'session-b',
    clientLabel: 'shared.sql', sourceLabel: 'Source B' });
  assert.deepEqual(results.queryPlans.map(plan => plan.clientId), [a.clientId, b.clientId]);
  currentSession = 'session-a';
  results.followQueryEditor({ document: { uri: { toString: () => uri } } });
  assert.equal(results.activeClientId, a.clientId);
  currentSession = 'session-b';
  results.followQueryEditor({ document: { uri: { toString: () => uri } } });
  assert.equal(results.activeClientId, b.clientId);
  results.history.splice(results.history.findIndex(item => item.id === first), 1);
  await results.focusDatabaseOutput({ kind: 'client', sessionId: 'session-a', uri,
    label: 'shared.sql', sourceLabel: 'Source A' });
  assert.equal(results.activeClientId, a.clientId);
  assert.deepEqual(results.databaseOutput.snapshot().filter(entry =>
    entry.clientId === results.activeClientId).map(entry => entry.sql), ['SELECT A']);
});

test('query plans follow their SQL editor and remain bounded in the shared Database Output view', async () => {
  const commands = [], messages = [];
  let activeEditorChanged, receive;
  const vscode = {
    Uri: { joinPath: (...parts) => path.posix.join(...parts) },
    commands: { executeCommand: async name => commands.push(name) },
    window: {
      onDidChangeActiveTextEditor(handler) { activeEditorChanged = handler; return { dispose() {} }; },
      showErrorMessage: message => assert.fail(message)
    }
  };
  const results = new ResultsView(vscode, { extensionUri: '/extension', subscriptions: [] });
  const view = { visible: true, show() {}, onDidDispose() {}, webview: {
    cspSource: 'https://rocketbrain.test', asWebviewUri: uri => uri,
    postMessage: message => messages.push(structuredClone(message)),
    onDidReceiveMessage: handler => { receive = handler; return { dispose() {} }; }
  } };
  results.resolveWebviewView(view);
  await receive({ type: 'ready' });
  const first = await results.publishQueryPlan({ raw: '{"query_block":{}}', nodes: [{ id: 'n1', name: 'Table scan' }] },
    { sourceUri: 'file:/a.sql', clientLabel: 'Console A' });
  assert.equal(commands.at(-1), 'rocketbrain.results.focus');
  assert.equal(messages.at(-1).type, 'focusQueryPlan');
  assert.equal(messages.findLast(item => item.type === 'queryPlans').entries[0].id, first);
  // A SQLite plan keeps its own Params, Raw Desc, properties and the program of EXPLAIN for Raw.
  await results.publishQueryPlan({ raw: 'addr\topcode', engine: 'sqlite', rawTable: { columns: ['addr', 'opcode'], rows: [['0', 'Init']] },
    nodes: [{ id: 'node-0', parentId: null, depth: 0, name: 'Select', params: '', desc: '', properties: [{ label: 'Operation', value: 'select' }] },
      { id: 'node-1', parentId: 'node-0', depth: 1, name: 'Full Scan', params: 'table: r;', desc: 'SCAN r', properties: [{ label: 'Table', value: 'r' }] }] }, { sourceUri: 'file:/c.sql', clientLabel: 'Console C' });
  const sqlite = results.queryPlans.at(-1);
  assert.deepEqual([sqlite.engine, sqlite.nodes[1].params, sqlite.nodes[1].desc, sqlite.nodes[1].properties, sqlite.rawTable.rows], ['sqlite', 'table: r;', 'SCAN r', [{ label: 'Table', value: 'r' }], [['0', 'Init']]]);
  await results.publishQueryPlan({ raw: 'plan B' }, { sourceUri: 'file:/b.sql', clientLabel: 'Console B' });
  const secondClientId = results.activeClientId;
  activeEditorChanged({ document: { uri: { toString: () => 'file:/a.sql' } } });
  assert.equal(results.activeClientId, results.queryPlans[0].clientId);
  activeEditorChanged({ document: { uri: { toString: () => 'file:/b.sql' } } });
  assert.equal(messages.findLast(item => item.type === 'queryPlans').activeClientId, secondClientId);
  for (let index = 0; index < 8; index++) {
    await results.publishQueryPlan({ raw: 'plan ' + index }, { sourceUri: 'file:/b.sql', clientLabel: 'Console B' });
  }
  assert.equal(results.queryPlans.length, 8);
  assert.equal(results.queryPlans.some(item => item.id === first), false);
  activeEditorChanged({ document: { uri: { toString: () => 'file:/a.sql' } } });
  assert.equal(results.activeClientId, secondClientId);
});

test('the Output pane Tx button switches its client console through the console transaction commands', async () => {
  const calls = [], shown = [];
  const document = { uri: { toString: () => 'file:/console.sql' }, isClosed: false };
  const observed = { id: 'session-a', connectionEpoch: 1, connectionId: 7, autocommit: true };
  const vscode = {
    Uri: { joinPath: (...parts) => path.posix.join(...parts) },
    workspace: { isTrusted: true, textDocuments: [document], getConfiguration: () => ({ get: (_key, fallback) => fallback }) },
    window: { activeTextEditor: undefined, visibleTextEditors: [{ document, viewColumn: 2 }],
      showTextDocument: async (target, options) => { shown.push([target, options]); vscode.window.activeTextEditor = { document: target }; },
      showErrorMessage: message => assert.fail(message) },
    commands: { executeCommand: async (name, argument) => {
      calls.push([name, argument]);
      return name === 'rocketbrain.consoleToolbar.transactionState' ? observed : { ...observed, autocommit: argument.enabled };
    } }
  };
  const results = new ResultsView(vscode, { extensionUri: '/extension', subscriptions: [] });
  results.clientSessions = () => [{ uri: 'file:/console.sql', sessionId: 'session-a', autocommit: true, inTransaction: false, connected: true, running: false }];
  const id = results.begin('SELECT 1;', 'MySQL QA · fixture', { sessionId: 'session-a', outputSchema: 'fixture',
    queryEditor: { uri: 'file:/console.sql' } });
  results.finish(id, { columns: ['n'], rows: [[1]], rowCount: 1, state: { autocommit: true } });
  const { clientId } = results.history[0];
  assert.deepEqual(results.clientSessionStates(), { [clientId]: { autocommit: true, inTransaction: false, connected: true, running: false } });
  assert.equal(results.databaseOutput.snapshot()[0].sql, 'SELECT 1', 'Output leaves the semicolon out');
  assert.equal(results.databaseOutput.snapshot()[0].schema, 'fixture');
  await results.setOutputTransactionMode(clientId, 'manual');
  assert.deepEqual(shown, [[document, { preserveFocus: true, preview: false, viewColumn: 2 }]], 'the console becomes active without taking focus');
  assert.deepEqual(calls, [['rocketbrain.consoleToolbar.transactionState', document.uri],
    ['rocketbrain.consoleToolbar.setAutocommit', { resource: document.uri, observed, enabled: false }]]);
  assert.equal(results.history.find(record => record.id === id).sessionState.autocommit, false);
  document.isClosed = true;
  await assert.rejects(results.setOutputTransactionMode(clientId, 'auto'), /Open the client console/);
});

test('Output says what a statement did, and when a transaction changes', () => {
  const output = createDatabaseOutput(), client = { clientId: 'a', clientLabel: 'console [shop]', source: 'shop' };
  output.note({ ...client, id: 'n1' }, 'Manual transaction mode ON', { connected: true, connectionId: 4 });
  for (const [id, sql, result] of [[1, 'create table box(id int);', { durationMs: 1 }], [2, "insert into box values (1)", { durationMs: 1038.2, affectedRows: 1 }], [3, 'delete from box where id = 9;', { durationMs: 2, affectedRows: 0 }]]) {
    output.begin({ ...client, id, sql });
    output.finish(id, { columns: [], rows: [], affectedRows: 0, ...result, state: { connected: true, connectionId: 4 } });
  }
  output.note({ ...client, id: 'n2' }, 'transaction committed: @console [shop]', { connected: true, connectionId: 4 });
  const lines = output.snapshot();
  assert.deepEqual(lines.map(entry => entry.message), ['Manual transaction mode ON', 'completed in 1 ms', '1 row affected in 1 s 38 ms', '0 rows affected in 2 ms', 'transaction committed: @console [shop]']);
  assert.deepEqual(lines.map(entry => entry.connected), [true, undefined, undefined, undefined, undefined]);
});

test('a result tab is named after the table of its rows and gives way to the next result only', () => {
  const vscode = { window: {}, workspace: { getConfiguration: () => ({ get: (key, fallback) => key === 'openResultsInNewTab' ? false : fallback }) } };
  const results = new ResultsView(vscode, { extensionUri: '/extension', subscriptions: [] });
  const options = { sessionId: 'a', queryEditor: { uri: 'file:/console.sql' }, clientName: 'console [shop]' };
  const fields = [{ name: 'id', schema: 'main', originalTable: 'box' }, { name: 'n', schema: 'main', originalTable: 'box' }];
  const rows = { columns: ['id', 'n'], rows: [[1, 2]], rowCount: 1, fields };
  const first = results.begin('select id, n from box', 'shop', options);
  results.finish(first, rows);
  assert.equal(results.history[0].tableLabel, 'main.box');
  assert.equal(results.history[0].clientLabel, 'console [shop]');
  const failed = results.begin('select * from nowhere', 'shop', options);
  results.finish(failed, undefined, '[1] [SQLITE_ERROR] SQL logic error (no such table: nowhere)', undefined, 12);
  assert.deepEqual(results.history.map(record => record.id), [first, failed], 'an error leaves the tab of the last result');
  assert.equal(results.history[1].elapsedMs, 12);
  const next = results.begin('select id from box join rack on true', 'shop', options);
  assert.ok(results.hasResult(first), 'the tab stays while the next statement runs');
  results.finish(next, rows);
  assert.equal(results.hasResult(first), false);
  assert.equal(results.history.at(-1).tableLabel, undefined, 'a join has no table of its own');
  results.finish(results.begin('select id, 1 as n from box', 'shop', options), { ...rows, fields: [fields[0], { name: 'n', schema: '', originalTable: '' }] });
  assert.equal(results.history.at(-1).tableLabel, undefined, 'an expression belongs to no table');
});
