'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const manifest = require('../package.json');
const { storageKey, driverClass } = require('../src/db/sqlserver-dialog-adapter');
const { registerConnectionProfiles } = require('../src/db/connection-profiles-vscode');

const commandId = 'rocketbrain.db.explorer.openSelectedDefaultConsole';
const disposed = { dispose() {} };

test('F4 is bound only to a selected DataGrip Database Explorer source', () => {
  assert.ok(manifest.contributes.commands.some(row => row.command === commandId));
  const keys = manifest.contributes.keybindings.filter(row => row.key.toLowerCase() === 'f4');
  assert.equal(keys.length, 1);
  assert.equal(keys[0].command, commandId);
  for (const clause of ['rocketbrain.workspaceMode == datagrip',
    'focusedView == rocketbrain.databases', 'listFocus',
    'rocketbrain.db.explorer.consoleSourceSelected', '!inputFocus', '!inQuickOpen']) {
    assert.ok(keys[0].when.includes(clause), clause);
  }
});

test('registered command publishes selection context and opens the default console of the selected source', async () => {
  const id = '11111111-1111-4111-8111-111111111111', serverId = '22222222-2222-4222-8222-222222222222', serverRevision = '33333333-3333-4333-8333-333333333333', jar = require('node:path').resolve('test', 'fixtures', 'approved-mssql-jdbc.jar');
  const server = { id: serverId, revision: serverRevision, name: 'Reports', host: 'db.example.org', port: 1433, database: 'app', user: 'reader', jar, connectionType: 'default',
    approved: { jar, sha256: 'a'.repeat(64), size: 1200, driverClass, libraries: [], classpathFingerprint: 'b'.repeat(64) } };
  const state = new Map([[storageKey, { version: 1, profiles: [server] }], ['rocketbrain.database.profiles.v1', [{
    profile: { id, name: 'MySQL dev', group: '', color: 'none', host: '127.0.0.1',
      port: 3306, user: 'dev', database: 'app', tls: { mode: 'disabled' }, ssh: null },
    revision: 1, rememberPassword: false
  }]]]);
  const commands = new Map(), contexts = new Map(), calls = [];
  let selected = { kind: 'profile', id: `profile:${id}`, profileId: id, profileRevision: 1 };
  let selectionChanged;
  const view = { visible: false, activeItem: undefined, onDidChangeActiveItem: () => disposed,
    onDidChangeVisibility: () => disposed, dispose() {} };
  const vscode = { workspace: { isTrusted: true }, ViewColumn: { Active: 1 },
    EventEmitter: class { event = () => disposed; fire() {} dispose() {} },
    TreeItemCollapsibleState: { None: 0, Collapsed: 1 },
    commands: { registerCommand(command, action) { commands.set(command, action); return disposed; },
      executeCommand(command, ...args) {
        if (command === 'setContext') { contexts.set(args[0], args[1]); return; }
        if (command === 'rocketbrain.db.files.openDefaultConsole') {
          calls.push(args[0]); return 'opened-console';
        }
        return commands.get(command)?.(...args);
      } },
    window: { createTreeView: () => view, showErrorMessage: message => assert.fail(message) } };
  const context = { subscriptions: [], workspaceState: {
    get: (key, fallback) => state.get(key) ?? fallback,
    async update(key, value) { state.set(key, structuredClone(value)); }
  }, secrets: { async get() {}, async store() {}, async delete() {} } };
  const database = { connectMysql() {}, disconnectMysql() {}, activeConnectionProfile: () => null,
    onDidChangeDatabase: () => disposed, selectedDatabaseExplorerItem: () => selected,
    onDidChangeDatabaseTreeSelection(listener) { selectionChanged = listener; return disposed; } };
  const api = registerConnectionProfiles(context, vscode, { database, desktop: true,
    getMode: () => 'datagrip' });
  try {
    assert.equal(contexts.get('rocketbrain.db.explorer.consoleSourceSelected'), true);
    assert.equal(await vscode.commands.executeCommand(commandId), 'opened-console');
    assert.deepEqual(calls, [{ profileId: id, profileRevision: 1 }]);
    // A source of another engine goes the same way, also while it is not connected.
    selected = { kind: 'sqlserver-profile', id: `sqlserver-profile:${serverId}`, profileId: serverId, profileRevision: serverRevision };
    selectionChanged();
    assert.equal(contexts.get('rocketbrain.db.explorer.consoleSourceSelected'), true);
    await vscode.commands.executeCommand(commandId);
    assert.deepEqual(calls.at(-1), { profileId: serverId, profileRevision: serverRevision });
    selected = { kind: 'table', id: 'table:orders' };
    selectionChanged();
    assert.equal(contexts.get('rocketbrain.db.explorer.consoleSourceSelected'), false);
    assert.equal(await vscode.commands.executeCommand(commandId), undefined);
    const sqlite = { kind: 'sqlite-profile', profileId: id }, key = 'rocketbrain.db.explorer.sqliteSourcesSelected';
    assert.equal(contexts.get(key), false);
    selected = sqlite;
    selectionChanged();
    assert.equal(contexts.get(key), true);
    database.selectedDatabaseExplorerItems = () => [sqlite, { kind: 'sqlite-profile', profileId: serverId }];
    selectionChanged();
    assert.equal(contexts.get(key), true);
    database.selectedDatabaseExplorerItems = () => [sqlite, { kind: 'source-schema' }];
    selectionChanged();
    assert.equal(contexts.get(key), false);
  } finally { await api.dispose(); }
});
