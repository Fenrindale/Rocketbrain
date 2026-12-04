'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { DatabaseService } = require('../src/db/service');
const { registerDatabaseWorkbench } = require('../src/database-workbench');
const { OPTIONS, normalizeDatabaseOutputOption } = require('../src/db/output-open-policy');
const { workstation } = require('./sql-file-profiles-host');

class Tree { refresh() {} dispose() {} }

test('DataGrip auto-open choices distinguish result sets, execution errors, and ordinary log output', async () => {
  assert.deepEqual(OPTIONS, ['allOutput', 'queryOutputErrorsAndResultSets',
    'errorsAndResultSets', 'resultSets', 'never']);
  assert.equal(normalizeDatabaseOutputOption('unsupported'), 'allOutput');
  const expected = {
    allOutput: { rows: 1, empty: 1, error: 1 },
    queryOutputErrorsAndResultSets: { rows: 1, empty: 0, error: 1 },
    errorsAndResultSets: { rows: 1, empty: 0, error: 1 },
    resultSets: { rows: 1, empty: 0, error: 0 },
    never: { rows: 0, empty: 0, error: 0 }
  };
  const originalQuery = DatabaseService.prototype.query;
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-output-policy-'));
  const sqlFile = path.join(directory, 'query.sql');
  await fs.writeFile(sqlFile, 'SELECT 1;\n');
  let nextOutcome;
  DatabaseService.prototype.query = async () => {
    if (nextOutcome === 'error') throw Error('fixture execution error');
    if (nextOutcome === 'rows') return { columns: ['value'], rows: [[1]], rowCount: 1 };
    return { columns: [], rows: [], affectedRows: 1 };
  };
  try {
    for (const policy of OPTIONS) {
      const shell = workstation(directory, new Map());
      const getConfiguration = shell.vscode.workspace.getConfiguration;
      shell.vscode.workspace.getConfiguration = (...args) => ({
        get: (key, fallback) => args[0] === 'rocketbrain.database' &&
          key === 'openToolWindowAfterQueryExecution' ? policy : getConfiguration(...args).get(key, fallback)
      });
      const executeCommand = shell.vscode.commands.executeCommand.bind(shell.vscode.commands);
      let revealed = 0;
      shell.vscode.commands.executeCommand = async (command, ...args) => {
        if (command === 'rocketbrain.results.focus') revealed++;
        return executeCommand(command, ...args);
      };
      const workbench = await registerDatabaseWorkbench(shell.context, shell.vscode, Tree, Tree);
      try {
        const document = await shell.vscode.workspace.openTextDocument(shell.vscode.Uri.file(sqlFile));
        await shell.vscode.window.showTextDocument(document);
        for (const outcome of ['rows', 'empty', 'error']) {
          nextOutcome = outcome;
          const before = revealed;
          const id = await shell.run('rocketbrain.runQuery');
          const record = workbench.results().find(item => item.id === id);
          assert.equal(record?.state, outcome === 'error' ? 'error' : 'done', JSON.stringify(shell.errors));
          assert.deepEqual(shell.errors, [], `${policy}: ${outcome} must not fail before the result exists`);
          assert.equal(revealed - before, expected[policy][outcome], `${policy}: ${outcome}`);
        }
        if (policy === 'never') {
          assert.equal(workbench.results().some(item => item.state === 'done'), true);
          assert.equal(workbench.results().some(item => item.state === 'error'), true,
            'automatic hiding must not discard the failed execution');
          const before = revealed;
          await shell.run('rocketbrain.showDatabaseOutput');
          assert.equal(revealed - before, 1, 'Alt+8/manual Output stays available under Never');
        }
      } finally { await workbench.dispose(); }
    }
  } finally {
    DatabaseService.prototype.query = originalQuery;
    const actual = await fs.realpath(directory);
    assert.equal(path.dirname(actual), await fs.realpath(os.tmpdir()));
    assert.match(path.basename(actual), /^rocketbrain-output-policy-/);
    await fs.rm(actual, { recursive: true, force: true });
  }
});

test('SQL editor toolbar commands change only the active file result location', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-inline-file-'));
  const values = new Map(), shell = workstation(directory, values);
  const contexts = new Map();
  const execute = shell.vscode.commands.executeCommand.bind(shell.vscode.commands);
  shell.vscode.commands.executeCommand = (id, ...args) => {
    if (id === 'setContext') contexts.set(args[0], args[1]);
    return execute(id, ...args);
  };
  const files = ['first.sql', 'second.sql'].map(name => path.join(directory, name));
  let workbench;
  try {
    await Promise.all(files.map(file => fs.writeFile(file, 'SELECT 1;\n')));
    workbench = await registerDatabaseWorkbench(shell.context, shell.vscode, Tree, Tree);
    const documents = await Promise.all(files.map(file => shell.vscode.workspace.openTextDocument(shell.vscode.Uri.file(file))));
    await shell.vscode.window.showTextDocument(documents[0]);
    assert.equal(contexts.get('rocketbrain.sqlInEditorResults'), false);
    await shell.run('rocketbrain.results.enableInEditorForFile', documents[0].uri);
    assert.equal(contexts.get('rocketbrain.sqlInEditorResults'), true);
    assert.deepEqual(values.get('rocketbrain.database.fileResultsLocations'), [[documents[0].uri.toString(), true]]);
    await shell.vscode.window.showTextDocument(documents[1]);
    assert.equal(contexts.get('rocketbrain.sqlInEditorResults'), false);
    await shell.run('rocketbrain.results.enableInEditorForFile', documents[0].uri);
    assert.match(shell.errors.at(-1), /Activate this SQL editor/);
    assert.deepEqual(values.get('rocketbrain.database.fileResultsLocations'), [[documents[0].uri.toString(), true]]);
    await shell.vscode.window.showTextDocument(documents[0]);
    await shell.run('rocketbrain.results.disableInEditorForFile', documents[0].uri);
    assert.equal(contexts.get('rocketbrain.sqlInEditorResults'), false);
    assert.deepEqual(values.get('rocketbrain.database.fileResultsLocations'), []);
  } finally {
    await workbench?.dispose();
    const actual = await fs.realpath(directory);
    assert.equal(path.dirname(actual), await fs.realpath(os.tmpdir()));
    assert.match(path.basename(actual), /^rocketbrain-inline-file-/);
    await fs.rm(actual, { recursive: true, force: true });
  }
});
