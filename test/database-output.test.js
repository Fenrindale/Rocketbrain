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
