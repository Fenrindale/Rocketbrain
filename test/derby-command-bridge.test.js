'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { registerConnectionProfiles } = require('../src/db/connection-profiles-vscode');
const { storageKey } = require('../src/db/derby-dialog-adapter');
const { derbyDriverClass } = require('../src/db/derby-jdbc-route');
const { rowsBelow } = require('./helpers/tree-rows');

test('central Derby tree actions route Connect, Edit, Duplicate, consoles and table result', async () => {
  const id = randomUUID(), revision = randomUUID(), jar = path.resolve('test', 'fixtures', 'derbytools.jar');
  const object = { catalog: '', schema: 'APP', name: 'EVENTS', kind: 'TABLE' };
  const saved = { id, revision, name: 'Derby fixture', user: 'APP', jar, connectionType: 'embedded',
    path: path.resolve('test', 'fixtures', 'owned-derby'),
    approved: { jar, sha256: 'a'.repeat(64), size: 1200,
      driverClass: 'org.apache.derby.jdbc.EmbeddedDriver',
      libraries: ['derby.jar', 'derbyshared.jar'].map(name => ({
        jar: path.join(path.dirname(jar), name), sha256: 'c'.repeat(64), size: 1200 })),
      classpathFingerprint: 'b'.repeat(64) } };
  assert.equal(derbyDriverClass(saved), saved.approved.driverClass);
  const values = new Map([[storageKey, { version: 1, profiles: [saved] }]]);
  const commands = new Map(), dialogs = [], newConsoles = [], consoles = [], said = [];
  const noop = () => ({ dispose() {} });
  let tree, focused, opened, tableRequest, disconnected = false;
  const vscode = {
    workspace: { isTrusted: true, onDidCloseTextDocument: noop },
    EventEmitter: class { event = noop; fire() {} dispose() {} },
    TreeItem: class { constructor(label, state) { this.label = label; this.collapsibleState = state; } },
    ThemeIcon: class { constructor(name) { this.id = name; } },
    TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
    commands: { registerCommand(name, handler) { commands.set(name, handler); return noop(); },
      executeCommand(name, ...args) {
        if (name === 'rocketbrain.desktop.dataSourcesDialog') { dialogs.push(args[0]); return 'central-dialog'; }
        if (name === 'rocketbrain.db.files.newConsole') { newConsoles.push(args[0]); return 'new-console'; }
        return commands.get(name)?.(...args);
      } },
    window: { registerTreeDataProvider: noop, createTreeView: () => ({ visible: true,
      onDidChangeActiveItem: noop, onDidChangeVisibility: noop, dispose() {} }),
      async showInputBox() { return ''; }, showErrorMessage(text) { said.push(text); return new Promise(() => {}); } }
  };
  const context = { subscriptions: [], workspaceState: {
    get: (key, fallback) => values.get(key) ?? fallback,
    async update(key, value) { values.set(key, structuredClone(value)); }
  }, secrets: { async get() {}, async store() {}, async delete() {} } };
  const database = { connectMysql() { assert.fail('Derby must not connect through MySQL'); },
    disconnectMysql() {}, activeConnectionProfile: () => null, onDidChangeDatabase: noop,
    attachDerbySource(source) { tree = source; },
    selectedDatabaseExplorerItem: () => focused,
    refreshDatabaseExplorer() {},
    openJdbcTableData(request) { tableRequest = request; return 'central-table'; },
    async openLiveConsole(config, options) { consoles.push({ config, options }); return 'console'; } };
  const api = registerConnectionProfiles(context, vscode, { database, desktop: true });
  try {
    const adapter = api.derbyDialogAdapter;
    adapter.openSaved = async () => { throw Error('The server is away.'); };
    focused = tree.getChildren()[0];
    // The notice stands until somebody closes it. A console that waits for the connection goes on.
    assert.equal(await Promise.race([vscode.commands.executeCommand('rocketbrain.derby.openSaved', focused), new Promise(resolve => setTimeout(resolve, 2000, 'still waiting').unref())]), undefined);
    assert.deepEqual(said, ['Rocketbrain: The server is away.']);
    adapter.openSaved = async input => {
      assert.equal(input.password, '');
      opened = { profileId: id, revision, connectionId: randomUUID(),
        connection: { product: 'Apache Derby', catalog: null, schema: 'APP' }, objects: [object] };
      return opened;
    };
    adapter.session = () => opened || null;
    adapter.objectRequest = target => {
      assert.equal(target.connectionId, opened.connectionId);
      return { key: 'table', table: 'EVENTS', sql: 'SELECT * FROM "APP"."EVENTS"',
        source: 'Derby fixture', load: async () => ({ columns: [{ name: 'ID' }], rows: [['1']] }) };
    };
    adapter.consoleRoute = target => {
      assert.deepEqual(target, { id, revision });
      return { profile: { name: 'fixture' }, credential: { url: 'jdbc:fixture', user: 'sa', password: '' }, database: '' };
    };
    adapter.closeSaved = () => { disconnected = true; opened = undefined; };
    focused = tree.getChildren()[0];
    assert.equal(await vscode.commands.executeCommand('rocketbrain.connections.editSelectedSource', focused), 'central-dialog');
    assert.deepEqual(dialogs.at(-1), { selectedId: id });
    assert.equal(await vscode.commands.executeCommand('rocketbrain.connections.duplicateSelectedSource', focused), 'central-dialog');
    assert.deepEqual(dialogs.at(-1), { selectedId: id, startDuplicate: true });
    assert.equal(await vscode.commands.executeCommand('rocketbrain.derby.openSaved', focused), opened);
    focused = tree.getChildren()[0];
    const children = await rowsBelow(tree, focused);
    assert.equal(children.find(node => node.kind === 'derby-object').label, 'EVENTS');
    assert.equal(await vscode.commands.executeCommand('rocketbrain.derby.openObject',
      children.find(node => node.kind === 'derby-object')), 'central-table');
    assert.equal(tableRequest.table, 'EVENTS');
    assert.equal(await vscode.commands.executeCommand('rocketbrain.derby.newQuery'), 'new-console');
    assert.deepEqual(newConsoles, [{ profileId: id }]);
    // The console file opens with a connection of its own, on the dialect of the engine.
    assert.equal(await vscode.commands.executeCommand('rocketbrain.connections.openDedicatedConsole',
      { profileId: id, fileUri: 'file:///console.sql', shown: true, quiet: true }), 'console');
    const [{ config, options }] = consoles;
    assert.deepEqual([config.profile, config.dialect, config.routeKey], [{ id, name: 'Derby fixture' }, 'derby', `derby:${id}:${revision}`]);
    assert.deepEqual(options, { fileUri: 'file:///console.sql', right: false, preview: false, shown: true });
    await vscode.commands.executeCommand('rocketbrain.derby.disconnect');
    assert.equal(disconnected, true);
    // Opening a console file quietly asks for nothing, so it waits for its first statement.
    assert.equal(await vscode.commands.executeCommand('rocketbrain.connections.openDedicatedConsole',
      { profileId: id, fileUri: 'file:///console.sql', quiet: true }), undefined);
    assert.equal(consoles.length, 1);
  } finally { await api.dispose(); }
});
