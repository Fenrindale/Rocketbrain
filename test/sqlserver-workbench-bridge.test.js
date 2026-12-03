'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { registerDatabaseWorkbench } = require('../src/database-workbench');
const { SchemaTree } = require('../src/db/database-explorer-tree');
const { createSqlServerProfileTree } = require('../src/db/sqlserver-profile-tree');
const { workstation } = require('./sql-file-profiles-host');

test('saved SQL Server profile reaches the registered database Explorer through the workbench API', async () => {
  const shell = workstation(path.resolve(__dirname, 'fixtures'), new Map());
  let explorer;
  shell.vscode.TreeItemCollapsibleState = { None: 0, Collapsed: 1, Expanded: 2 };
  shell.vscode.TreeItem = class { constructor(label, collapsibleState) {
    this.label = label; this.collapsibleState = collapsibleState;
  } };
  shell.vscode.ThemeIcon = class { constructor(id) { this.id = id; } };
  shell.vscode.window.createStatusBarItem = () => ({ show() {}, hide() {}, dispose() {} });
  shell.vscode.window.registerTreeDataProvider = (id, provider) => {
    if (id === 'rocketbrain.databases') explorer = provider;
    return { dispose() {} };
  };
  class ProjectTree { refresh() {} dispose() {} }
  class BoundSchemaTree extends SchemaTree { constructor(state) { super(state, shell.vscode); } }
  const api = await registerDatabaseWorkbench(shell.context, shell.vscode, ProjectTree, BoundSchemaTree,
    () => false, () => false, { sampleData: false, datasetWorkflows: false });
  try {
    assert.ok(explorer, 'The workbench must register its database Explorer provider.');
    assert.equal(explorer.getChildren().some(item => item.kind === 'sqlserver-profile'), false);
    let changed = 0;
    const subscription = explorer.onDidChangeTreeData(() => changed++);
    const source = createSqlServerProfileTree(shell.vscode, { adapter: { list: () => [{
      id: 'saved-sqlserver', revision: 'r1', profile: {
        name: 'SQL Server app', host: 'db.example.org', port: 1433, database: 'app'
      }
    }] } });
    api.attachSqlServerSource(source);
    const node = explorer.getChildren().find(item => item.kind === 'sqlserver-profile');
    assert.ok(node, 'The saved SQL Server profile must appear in the registered Explorer.');
    assert.equal(node.label, 'SQL Server app');
    assert.equal(node.profileId, 'saved-sqlserver');
    assert.equal(changed, 1, 'The Explorer must refresh when its SQL Server source attaches.');
    assert.deepEqual(node.command, { command: 'rocketbrain.desktop.dataSourcesDialog',
      title: 'Edit Data Source', arguments: [{ selectedId: 'saved-sqlserver' }] });
    assert.deepEqual(explorer.getChildren(node), []);
    subscription.dispose();
  } finally {
    await api.dispose();
  }
});
