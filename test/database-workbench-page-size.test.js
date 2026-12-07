'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { registerDatabaseWorkbench } = require('../src/database-workbench');
const { TableEditor } = require('../src/table-editor');
const { workstation } = require('./sql-file-profiles-host');

class Tree { refresh() {} dispose() {} }

test('registered database workbench opens new tables at 500 rows unless the user chose another size', async () => {
  const shell = workstation(process.cwd(), new Map());
  shell.vscode.window.createStatusBarItem = () => ({ show() {}, hide() {}, dispose() {} });
  let configured;
  shell.vscode.workspace.getConfiguration = () => ({
    get: (key, fallback) => key === 'dataEditor.pageSize' && configured !== undefined ? configured : fallback
  });
  await registerDatabaseWorkbench(shell.context, shell.vscode, Tree, Tree,
    undefined, undefined, { sampleData: false });
  const editor = shell.context.subscriptions.find(item => item instanceof TableEditor);
  assert.ok(editor, 'the workbench registered its table editor');
  assert.equal(editor._defaultPageSize(), 500);
  configured = 120;
  assert.equal(editor._defaultPageSize(), 500, 'unsupported saved sizes use the supported default');
  configured = 250;
  assert.equal(editor._defaultPageSize(), 250, 'a supported saved size remains effective');
});
