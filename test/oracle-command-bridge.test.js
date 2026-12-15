'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { registerConnectionProfiles } = require('../src/db/connection-profiles-vscode');
const { storageKey } = require('../src/db/oracle-dialog-adapter');
const manifest = require('../package.json');
const { rowsBelow } = require('./helpers/tree-rows');

test('Oracle Explorer profile opens its tables and its query consoles', async () => {
  const id = randomUUID(), revision = randomUUID();
  const jar = path.resolve('test', 'fixtures', 'approved-oracle-jdbc.jar');
  const object = { catalog: 'ORCL', schema: 'DEVELOPER', name: 'TASKS', kind: 'TABLE' };
  const saved = { id, revision, name: 'Oracle app', host: 'db.example.test', port: 1521,
    connectionType: 'sid', sid: 'ORCL', user: 'reader', jar, sha256: 'a'.repeat(64),
    size: 1200, classpathFingerprint: 'b'.repeat(64) };
  const values = new Map([[storageKey, { version: 1, profiles: [saved] }]]);
  const commands = new Map(), errors = [], files = [], consoles = [];
  const noop = () => ({ dispose() {} });
  let tree, focused, opened, passwordUsed, disconnected = false, tableRequest;
  const vscode = {
    Uri: { file: file => ({ scheme: 'file', fsPath: file, toString: () => 'file:' + file }) },
    workspace: { isTrusted: true, onDidCloseTextDocument: noop },
    EventEmitter: class { event = noop; fire() {} dispose() {} },
    TreeItem: class { constructor(label, state) { this.label = label; this.collapsibleState = state; } },
    ThemeIcon: class { constructor(name) { this.id = name; } },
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
  const database = { connectMysql() { assert.fail('Oracle must not connect to MySQL'); },
    disconnectMysql() {}, activeConnectionProfile: () => null, onDidChangeDatabase: noop,
    attachOracleSource(source) { tree = source; },
    selectedDatabaseExplorerItem: () => focused,
    refreshDatabaseExplorer() {},
    openJdbcTableData(request) { tableRequest = request; return 'central-table'; },
    async openLiveConsole(config, options) { consoles.push({ config, options }); return 'console'; },
    async disconnectProfileSource(profileId) { assert.equal(profileId, id); return { state: 'disconnected' }; } };
  const api = registerConnectionProfiles(context, vscode, { database, desktop: true,
    getMode: () => 'datagrip' });
  try {
    const adapter = api.oracleDialogAdapter;
    adapter.openSaved = async input => {
      passwordUsed = input.password;
      opened = { id, revision, connectionId: randomUUID(),
        catalog: { connection: { product: 'Oracle' }, objects: [object] } };
      return opened;
    };
    adapter.active = () => opened || null;
    adapter.objectRequest = target => {
      assert.equal(target.connectionId, opened.connectionId);
      return { key: 'table', table: 'TASKS', sql: 'SELECT * FROM DEVELOPER.TASKS',
        source: 'Oracle app', load: async () => ({ columns: [{ name: 'ID' }], rows: [['7']] }) };
    };
    adapter.consoleRoute = target => {
      assert.deepEqual(target, { id, revision });
      return { profile: { name: 'fixture' }, credential: { url: 'jdbc:oracle:thin:fixture', user: 'reader', password: passwordUsed }, database: 'DEVELOPER' };
    };
    adapter.closeSaved = () => { disconnected = true; opened = undefined; };
    focused = tree.getChildren()[0];
    assert.equal(await vscode.commands.executeCommand('rocketbrain.oracle.openSaved',
      { profileId: id, revision }), opened);
    assert.equal(passwordUsed, 'one-time-secret');
    assert.equal(JSON.stringify(values.get(storageKey)).includes(passwordUsed), false);
    focused = tree.getChildren()[0];
    const table = (await rowsBelow(tree, focused)).find(row => row.kind === 'oracle-object');
    assert.equal(table.contextValue, 'rocketbrain.oracleObject');
    focused = table;
    assert.equal(await vscode.commands.executeCommand('rocketbrain.connections.openFocusedDatabaseObject'),
      'central-table');
    assert.equal(tableRequest.table, 'TASKS');
    assert.equal(await vscode.commands.executeCommand('rocketbrain.oracle.openObject', table), 'central-table');
    focused = tree.getChildren()[0];
    await vscode.commands.executeCommand('rocketbrain.connections.openFocusedDatabaseObject');
    await vscode.commands.executeCommand('rocketbrain.connections.openDedicatedConsole');
    assert.equal(await vscode.commands.executeCommand('rocketbrain.oracle.newQuery'), 'console-file');
    assert.deepEqual(files.map(([name, value]) => [name, value.profileId]), [['openDefaultConsole', id], ['newConsole', id], ['newConsole', id]]);
    files.length = 0;
    // The console file opens with a connection of its own, on the dialect of the engine.
    const open = more => vscode.commands.executeCommand('rocketbrain.connections.openDedicatedConsole',
      { profileId: id, fileUri: 'file:///console.sql', ...more });
    assert.equal(await open({ shown: true, quiet: true }), 'console');
    const { config, options } = consoles[0];
    assert.deepEqual([config.profile, config.dialect, config.routeKey], [{ id, name: 'Oracle app' }, 'oracle', `oracle:${id}:${revision}`]);
    assert.deepEqual(options, { fileUri: 'file:///console.sql', right: false, preview: false, shown: true });
    const itemMenus = manifest.contributes.menus['view/item/context'];
    for (const name of ['rocketbrain.oracle.openObject', 'rocketbrain.db.explorer.newConsole', 'rocketbrain.db.explorer.disconnectSource']) {
      assert.ok(manifest.contributes.commands.some(item => item.command === name));
      assert.ok(itemMenus.some(item => item.command === name && item.when.includes('rocketbrain.databases')));
    }
    focused = tree.getChildren()[0];
    await vscode.commands.executeCommand('rocketbrain.connections.disconnectSelectedSource');
    assert.equal(disconnected, true);
    // Once the data source is closed, only an action of the user asks for its password again.
    assert.equal(await open({ quiet: true }), undefined);
    assert.equal(opened, undefined);
    assert.equal(await open({}), 'console');
    assert.equal(opened.id, id);
    assert.equal(consoles.length, 2);
    assert.deepEqual(errors, []);
  } finally { await api.dispose(); }
});
