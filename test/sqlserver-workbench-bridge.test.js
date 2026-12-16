'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');
const os = require('node:os');
const { registerDatabaseWorkbench } = require('../src/database-workbench');
const { SchemaTree } = require('../src/db/database-explorer-tree');
const { createSqlServerProfileTree } = require('../src/db/engine-trees');
const { workstation } = require('./sql-file-profiles-host');
const { DatabaseSync } = require('node:sqlite');
const { LiveConsoleService } = require('../src/db/live/console-service');
const { createSqliteSource } = require('../src/db/live/sqlite-source');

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
  class BoundSchemaTree extends SchemaTree { constructor(state, _vscode, options) { super(state, shell.vscode, options); } }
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

test('Run in a console file connects it to its own data source', async t => {
  const folder = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-live-console-')));
  const profileId = '4cd0c83a-629e-4870-852b-98a12f8ca589', database = path.join(folder, 'live.sqlite');
  const seed = new DatabaseSync(database); seed.exec("CREATE TABLE city(name TEXT); INSERT INTO city VALUES ('Busan')"); seed.close();
  const shell = workstation(folder, new Map()), nothing = { dispose() {} };
  shell.vscode.window.createStatusBarItem = () => ({ show() {}, hide() {}, dispose() {} });
  shell.vscode.window.createTreeView = () => ({ onDidChangeSelection: () => nothing, onDidChangeVisibility: () => nothing, onDidExpandElement: () => nothing, onDidCollapseElement: () => nothing,
    onDidChangeActiveItem: () => nothing, selection: [], dispose() {} });
  // The Project window is not part of this.
  class ProjectTree { constructor() { return new Proxy({}, { get: () => () => undefined }); } }
  class BoundSchemaTree extends SchemaTree { constructor(state, _vscode, options) { super(state, shell.vscode, options); } }
  const api = await registerDatabaseWorkbench(shell.context, shell.vscode, ProjectTree, BoundSchemaTree,
    () => false, () => false, { sampleData: false, datasetWorkflows: false, desktop: true });
  t.after(async () => { await api.dispose(); await fs.rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });
  const asked = [];
  const open = async () => {
    const file = path.join(folder, 'global-storage', 'query-consoles', profileId, 'console.sql');
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, "UPDATE city SET name = 'Daegu' WHERE name = 'Busan';\n");
    const document = await shell.vscode.workspace.openTextDocument(shell.vscode.Uri.file(file));
    await shell.vscode.window.showTextDocument(document);
    return document;
  };
  const connect = async uri => {
    asked.push(uri.toString());
    return api.openLiveConsole({ profile: { id: profileId, name: 'Local' }, label: 'Local', endpoint: database, routeKey: 'sqlite', dialect: 'sqlite',
      createService: reporters => new LiveConsoleService(createSqliteSource({ file: database }), reporters) }, { fileUri: uri.toString(), shown: true });
  };
  api.attachConsoleConnector({ available: id => id === profileId, dialect: () => 'sqlite', connect });
  const document = await open();
  // Before it is connected the console knows what its data source shows, and doesn't connect for it.
  assert.equal(api.profileCatalog.key(document), undefined);
  let source = 'one'; const read = []; const connector = { available: id => id === profileId, dialect: () => 'sqlite', connect, catalogKey: id => id === profileId ? source : undefined, catalog: async id => { read.push(id); return { database: 'main', tables: [{ name: 'city' }] }; } };
  api.attachConsoleConnector(connector);
  const before = api.profileCatalog.key(document); assert.match(before, /"source".*"one"/u); assert.equal((await api.profileCatalog.read(document)).tables[0].name, 'city'); assert.deepEqual(read, [profileId]);
  source = 'two'; assert.notEqual(api.profileCatalog.key(document), before); source = undefined; assert.equal(api.profileCatalog.key(document), undefined); source = 'one'; assert.deepEqual(asked, []);
  await shell.run('rocketbrain.runQuery');
  assert.match(api.profileCatalog.key(document), /"main"/u); assert.ok(!api.profileCatalog.key(document).includes('source')); assert.deepEqual((await api.profileCatalog.read(document)).tables.map(item => item.name), ['city']); assert.equal(read.length, 1);
  assert.deepEqual(shell.errors, []);
  assert.deepEqual(asked, [document.uri.toString()]);
  assert.equal(api.liveConsoleDialect(document), 'sqlite');
  const after = new DatabaseSync(database, { readOnly: true });
  assert.equal(after.prepare('SELECT name FROM city').get().name, 'Daegu');
  after.close();
});
