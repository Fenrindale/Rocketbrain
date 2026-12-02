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
  assert.equal(successful.message, '1 row returned · 1 warning · 22 ms');
  assert.equal(Object.hasOwn(successful, 'rows'), false);
  assert.equal(failed.message, 'fixture error');
  output.clear();
  output.finish(70, { affectedRows: 0 });
  assert.deepEqual(output.snapshot(), []);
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
