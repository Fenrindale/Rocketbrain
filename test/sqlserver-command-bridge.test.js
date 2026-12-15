'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { registerConnectionProfiles } = require('../src/db/connection-profiles-vscode');
const { storageKey, driverClass } = require('../src/db/sqlserver-dialog-adapter');
const { rowsBelow } = require('./helpers/tree-rows');

test('central SQL Server profile commands reach Explorer, table tab and query consoles', async () => {
  const id = randomUUID(), revision = randomUUID(), jar = path.resolve('test', 'fixtures', 'approved-mssql-jdbc.jar');
  const object = { catalog: 'app', schema: 'dbo', name: 'people', kind: 'TABLE' };
  const saved = { id, revision, name: 'SQL Server app', host: 'db.example.org', port: 1433,
    database: 'app', user: 'reader', jar, connectionType: 'default',
    approved: { jar, sha256: 'a'.repeat(64), size: 1200, driverClass,
      libraries: [], classpathFingerprint: 'b'.repeat(64) } };
  const values = new Map([[storageKey, { version: 1, profiles: [saved] }]]);
  const commands = new Map(), errors = [], files = [], consoles = [];
  const noop = () => ({ dispose() {} });
  let tree, focused, opened, passwordUsed, disconnected = false, tableRequest;
  const vscode = {
    Uri: { file: file => ({ scheme: 'file', fsPath: file, toString: () => 'file:' + file }) },
    workspace: { isTrusted: true, onDidCloseTextDocument: noop },
    EventEmitter: class { event = noop; fire() {} dispose() {} },
    TreeItem: class { constructor(label, state) { this.label = label; this.collapsibleState = state; } },
    ThemeIcon: class { constructor(id) { this.id = id; } },
    TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
    commands: { registerCommand(name, handler) { commands.set(name, handler); return noop(); },
      executeCommand(name, ...args) {
        if (name.startsWith('rocketbrain.db.files.')) { files.push([name.slice('rocketbrain.db.files.'.length), args[0]]); return 'console-file'; }
        return commands.get(name)?.(...args);
      } },
    window: { registerTreeDataProvider: noop, createTreeView: () => ({ visible: true,
      onDidChangeActiveItem: noop, onDidChangeVisibility: noop, dispose() {} }),
      async showErrorMessage(message) { errors.push(message); },
      async showInputBox() { return 'one-time-secret'; } }
  };
  const context = { subscriptions: [], workspaceState: {
    get: (key, fallback) => values.get(key) ?? fallback,
    async update(key, value) { values.set(key, structuredClone(value)); }
  }, secrets: { async get() {}, async store() {}, async delete() {} } };
  const database = { connectMysql() { assert.fail('SQL Server must not connect to MySQL'); },
    disconnectMysql() {}, activeConnectionProfile: () => null, onDidChangeDatabase: noop,
    attachSqlServerSource(source) { tree = source; },
    selectedDatabaseExplorerItem: () => focused,
    refreshDatabaseExplorer() {},
    openJdbcTableData(request) { tableRequest = request; return 'central-table'; },
    async openLiveConsole(config, options) { consoles.push({ config, options }); return 'console'; },
    async disconnectProfileSource(profileId) { assert.equal(profileId, id); return { state: 'disconnected' }; } };
  const api = registerConnectionProfiles(context, vscode, { database, desktop: true,
    getMode: () => 'datagrip' });
  try {
    const adapter = api.sqlServerDialogAdapter;
    adapter.openSaved = async input => {
      passwordUsed = input.password;
      opened = { profileId: id, revision, connectionId: randomUUID(),
        connection: { product: 'Microsoft SQL Server', catalog: 'app' }, objects: [object] };
      return opened;
    };
    adapter.session = () => opened || null;
    adapter.objectRequest = target => {
      assert.equal(target.connectionId, opened.connectionId);
      return { key: 'table', table: 'people', sql: 'SELECT * FROM [dbo].[people]',
        source: 'SQL Server app', load: async () => ({ columns: [{ name: 'id' }], rows: [['1']] }) };
    };
    adapter.consoleRoute = target => {
      assert.deepEqual(target, { id, revision });
      return { profile: { name: 'fixture' }, credential: { url: 'jdbc:sqlserver:fixture', user: 'reader', password: passwordUsed }, database: 'app' };
    };
    adapter.closeSaved = () => { disconnected = true; opened = undefined; };
    focused = tree.getChildren()[0];
    assert.equal(await vscode.commands.executeCommand('rocketbrain.sqlServer.openSaved',
      { profileId: id, revision }), opened);
    assert.equal(passwordUsed, 'one-time-secret');
    assert.equal(JSON.stringify(values.get(storageKey)).includes(passwordUsed), false);
    focused = tree.getChildren()[0];
    const children = await rowsBelow(tree, focused);
    focused = children.find(node => node.kind === 'sqlserver-object');
    assert.equal(focused.label, 'people');
    assert.equal(await vscode.commands.executeCommand('rocketbrain.connections.openFocusedDatabaseObject'),
      'central-table');
    assert.equal(tableRequest.table, 'people');
    focused = tree.getChildren()[0];
    await vscode.commands.executeCommand('rocketbrain.connections.openFocusedDatabaseObject');
    assert.equal(await vscode.commands.executeCommand('rocketbrain.sqlServer.newQuery'), 'console-file');
    await vscode.commands.executeCommand('rocketbrain.db.explorer.openSelectedDefaultConsole');
    assert.deepEqual(files.map(([name, value]) => [name, value.profileId]), [['openDefaultConsole', id], ['newConsole', id], ['openDefaultConsole', id]]);
    files.length = 0;
    // The console file opens with a connection of its own, on the dialect of the engine.
    const open = more => vscode.commands.executeCommand('rocketbrain.connections.openDedicatedConsole',
      { profileId: id, fileUri: 'file:///console.sql', ...more });
    assert.equal(await open({ shown: true, quiet: true }), 'console');
    const { config, options } = consoles[0];
    assert.deepEqual([config.profile, config.dialect, config.routeKey], [{ id, name: 'SQL Server app' }, 'sqlserver', `sqlserver:${id}:${revision}`]);
    assert.deepEqual(options, { fileUri: 'file:///console.sql', right: false, preview: false, shown: true });
    focused = tree.getChildren()[0];
    await vscode.commands.executeCommand('rocketbrain.connections.disconnectSelectedSource');
    assert.equal(disconnected, true);
    // Once the data source is closed, only an action of the user asks for its password again.
    assert.equal(await open({ quiet: true }), undefined);
    assert.equal(opened, undefined);
    assert.equal(await open({}), 'console');
    assert.equal(opened.profileId, id);
    assert.equal(consoles.length, 2);
    assert.deepEqual(errors, []);
  } finally { await api.dispose(); }
});
