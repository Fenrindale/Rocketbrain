'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { registerStreamImports } = require('../src/db/import-stream-vscode');

test('grid import keeps its selected table and connection through source review', async () => {
  const commands = new Map();
  const choices = [];
  const errors = [];
  let inspected;
  let prepared;
  const vscode = {
    ProgressLocation: { Notification: 1 },
    workspace: {
      isTrusted: true,
      registerTextDocumentContentProvider: () => ({ dispose() {} }),
      openTextDocument: async uri => ({ uri })
    },
    Uri: { parse: value => ({ path: value.split(':')[1] }) },
    commands: { registerCommand(name, handler) { commands.set(name, handler); return { dispose() {} }; } },
    window: {
      showOpenDialog: async () => [{ scheme: 'file', authority: '', fsPath: 'C:/owned.csv' }],
      withProgress: async (_options, run) => run({ report() {} }, { isCancellationRequested: false }),
      showQuickPick: async (items, options) => { choices.push(options.title); return items[0]; },
      showInputBox: async () => '',
      showTextDocument: async () => {},
      showWarningMessage: async () => undefined,
      showErrorMessage: message => { errors.push(message); }
    }
  };
  const imports = registerStreamImports({}, vscode, {
    tables: () => [{ name: 'records' }, { name: 'other' }],
    inspect: async input => { inspected = input; return { width: 0, headers: [], tableColumns: [] }; },
    prepare: async input => {
      prepared = input;
      return { reviewId: 'review', expiresAt: Date.now() + 60000, sql: 'INSERT INTO records VALUES (?)',
        fileName: 'owned.csv', database: 'sample', table: input.table, rowCount: 1, batchRows: 1, batchBytes: 128,
        sourceSha256: 'fixture', duplicatePolicy: input.duplicatePolicy, mapping: [] };
    },
    discard: async () => {},
  });
  try {
    await commands.get('rocketbrain.import.stream')({ table: 'records', connectionEpoch: 9 });
    assert.equal(inspected.table, 'records');
    assert.equal(prepared.table, 'records');
    assert.equal(inspected.connectionEpoch, 9);
    assert.equal(prepared.connectionEpoch, 9);
    assert.equal(choices.includes('Target InnoDB table'), false);
    inspected = undefined;
    await commands.get('rocketbrain.import.stream')({ table: 'missing', connectionEpoch: 9 });
    assert.equal(inspected, undefined);
    assert.match(errors.at(-1), /selected InnoDB table is no longer available/);
  } finally { await imports.dispose(); }
});
