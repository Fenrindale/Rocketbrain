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
  assert.equal(editor._defaultPageSize(), 120, 'a chosen size of any kind counts');
  configured = 20000;
  assert.equal(editor._defaultPageSize(), 1000, 'this grid takes 1,000 rows at most');
  configured = 0;
  assert.equal(editor._defaultPageSize(), 1000, 'All opens with as many rows as this grid takes');
  configured = -3;
  assert.equal(editor._defaultPageSize(), 500, 'a size that is none uses the usual one');
  configured = 250;
  assert.equal(editor._defaultPageSize(), 250, 'a supported saved size remains effective');
});

test('profile table DDL hides the general database status and restores it on other editors', async () => {
  const shell = workstation(process.cwd(), new Map());
  const visible = [];
  shell.vscode.window.createStatusBarItem = () => ({
    show() { visible.push(true); }, hide() { visible.push(false); }, dispose() {},
  });
  const api = await registerDatabaseWorkbench(shell.context, shell.vscode, Tree, Tree,
    undefined, undefined, { sampleData: true });
  assert.equal(visible.at(-1), true);
  const ddl = { uri: { scheme: 'rocketbrain-object-source', query: 'rbDdlProfile=Owned Maria',
    toString: () => 'rocketbrain-object-source:/Database/Owned%20Maria/fixture/tables/departments?rbDdlProfile=Owned%20Maria' },
    languageId: 'sql', isClosed: false };
  await shell.vscode.window.showTextDocument(ddl);
  assert.equal(visible.at(-1), false);
  const ordinary = { uri: shell.vscode.Uri.file(__filename), languageId: 'sql', isClosed: false };
  await shell.vscode.window.showTextDocument(ordinary);
  assert.equal(visible.at(-1), true);
  await api.dispose();
});
