'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');
const os = require('node:os');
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
    const quickSource = new BoundSchemaTree({ desktop: true }).quickSourceItems()
      .find(item => item.label === 'Microsoft SQL Server');
    assert.deepEqual(quickSource.command, { command: 'rocketbrain.desktop.dataSourcesDialog',
      title: 'Microsoft SQL Server', arguments: [{ engine: 'Microsoft SQL Server' }] });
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
    assert.deepEqual(node.command, { command: 'rocketbrain.sqlServer.openSaved',
      title: 'Connect', arguments: [{ profileId: 'saved-sqlserver', revision: 'r1' }] });
    assert.deepEqual(explorer.getChildren(node), []);
    subscription.dispose();
  } finally {
    await api.dispose();
  }
});

test('Ctrl+Enter query command delegates an attached SQL Server console before MySQL routing', async () => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-sqlserver-console-'));
  const file = path.join(folder, 'query.sql');
  await fs.writeFile(file, 'SELECT 1;\n');
  const shell = workstation(folder, new Map());
  shell.vscode.window.createStatusBarItem = () => ({ show() {}, hide() {}, dispose() {} });
  class ProjectTree { refresh() {} dispose() {} }
  class BoundSchemaTree extends SchemaTree { constructor(state) { super(state, shell.vscode); } }
  const api = await registerDatabaseWorkbench(shell.context, shell.vscode, ProjectTree, BoundSchemaTree,
    () => false, () => false, { sampleData: false, datasetWorkflows: false });
  try {
    const document = await shell.vscode.workspace.openTextDocument(shell.vscode.Uri.file(file));
    await shell.vscode.window.showTextDocument(document);
    let received;
    api.attachSqlServerQueryRunner(async editor => {
      received = editor;
      return { handled: true, result: 'sqlserver-result' };
    });
    assert.equal(await shell.run('rocketbrain.runQuery'), 'sqlserver-result');
    assert.equal(received.document, document);
    assert.deepEqual(shell.errors, []);
  } finally {
    await api.dispose();
    assert.equal(path.dirname(folder), path.resolve(os.tmpdir()));
    await fs.rm(folder, { recursive: true, force: true });
  }
});

test('an unbound provider default SQL file cannot fall through to the active MySQL runner', async () => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-provider-file-'));
  const file = path.join(folder, 'global-storage', 'provider-query-consoles', 'sqlserver',
    '4cd0c83a-629e-4870-852b-98a12f8ca589', 'console.sql');
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, 'SELECT 1;\n');
  const shell = workstation(folder, new Map());
  shell.vscode.window.createStatusBarItem = () => ({ show() {}, hide() {}, dispose() {} });
  class ProjectTree { refresh() {} dispose() {} }
  class BoundSchemaTree extends SchemaTree { constructor(state) { super(state, shell.vscode); } }
  const api = await registerDatabaseWorkbench(shell.context, shell.vscode, ProjectTree, BoundSchemaTree,
    () => false, () => false, { sampleData: false, datasetWorkflows: false });
  try {
    const document = await shell.vscode.workspace.openTextDocument(shell.vscode.Uri.file(file));
    await shell.vscode.window.showTextDocument(document);
    assert.equal(await shell.run('rocketbrain.runQuery'), undefined);
    assert.match(shell.errors.at(-1), /from Database Explorer to bind its current data source/u);
    api.attachSqlServerQueryRunner(async () => ({ handled: true, result: 'bound-provider-result' }));
    assert.equal(await shell.run('rocketbrain.runQuery'), 'bound-provider-result');
    assert.equal(shell.errors.length, 1);
  } finally {
    await api.dispose();
    await fs.rm(folder, { recursive: true, force: true });
  }
});
