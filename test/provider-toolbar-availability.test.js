'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { registerConnectionProfiles } = require('../src/db/connection-profiles-vscode');

const disposable = { dispose() {} };

test('Explorer toolbar opens central settings for a selected source, and a SQLite source has consoles', async () => {
  const sqliteId = '11111111-1111-4111-8111-111111111111';
  const revision = '22222222-2222-4222-8222-222222222222';
  const state = new Map([['rocketbrain.sqlite.profiles.v1', { version: 1, profiles: [{
    id: sqliteId, revision, name: 'Local SQLite', connectionType: 'default',
    file: path.resolve('test', 'fixtures', 'provider-toolbar.sqlite')
  }] }]]);
  const commands = new Map(), contexts = new Map(), centralCalls = [], errors = [], openedTables = [];
  const consolesOpened = [];
  let activeFile = null;
  let selected = { kind: 'sqlite-profile', profileId: sqliteId }, selectionChanged;
  const view = { visible: false, activeItem: undefined, onDidChangeActiveItem: () => disposable,
    onDidChangeVisibility: () => disposable, dispose() {} };
  const vscode = {
    workspace: { isTrusted: true }, ViewColumn: { Active: 1 },
    EventEmitter: class { event = () => disposable; fire() {} dispose() {} },
    TreeItemCollapsibleState: { None: 0, Collapsed: 1 },
    commands: {
      registerCommand(id, handler) { commands.set(id, handler); return disposable; },
      executeCommand(id, ...args) {
        if (id === 'setContext') { contexts.set(args[0], args[1]); return; }
        if (id === 'rocketbrain.desktop.dataSourcesDialog') {
          centralCalls.push(args[0]); return { opened: true };
        }
        return commands.get(id)?.(...args);
      }
    },
    window: { createTreeView: () => view, showQuickPick: () => assert.fail('No MySQL choice is available.'),
      showErrorMessage: message => { errors.push(message); } }
  };
  const context = { subscriptions: [], workspaceState: {
    get: (key, fallback) => state.get(key) ?? fallback,
    async update(key, value) { state.set(key, structuredClone(value)); }
  }, secrets: { async get() {}, async store() {}, async delete() {} } };
  const database = { connectMysql() {}, disconnectMysql() {}, activeConnectionProfile: () => null,
    onDidChangeDatabase: () => disposable, selectedDatabaseExplorerItem: () => selected,
    async openReadOnlyTableData(request) { openedTables.push(request); return request.load(); },
    onDidChangeDatabaseTreeSelection(listener) { selectionChanged = listener; return disposable; } };
  const sqlite = { file: () => activeFile,
    source: () => activeFile && { snapshotSha256: 'owned-sha' },
    async open(file) { activeFile = file; return { snapshotSha256: 'owned-sha' }; },
    async catalog() { return { objects: [{ name: 'probe', kind: 'table', columns: 2 }] }; },
    async readTable() { return { columns: ['id'], rows: [['1']], rowCount: 1, truncated: false, durationMs: 1 }; } };
  const api = registerConnectionProfiles(context, vscode, { database, desktop: true, sqlite });
  try {
    commands.set('rocketbrain.db.files.openDefaultConsole', value => { consolesOpened.push(value); return 'sqlite-console'; });
    assert.equal(contexts.get('rocketbrain.hasDatabaseProfiles'), true);
    assert.equal(contexts.get('rocketbrain.dedicatedConsoleAvailable'), true);
    const toolbar = require('../package.json').contributes.menus['view/title']
      .find(row => row.command === 'rocketbrain.connections.openDedicatedConsole' &&
        row.when.includes('view == rocketbrain.databases'));
    assert.match(toolbar.when, /rocketbrain\.dedicatedConsoleAvailable/);
    assert.doesNotMatch(toolbar.when, /rocketbrain\.hasDatabaseProfiles/);
    await vscode.commands.executeCommand('rocketbrain.connections.edit');
    assert.deepEqual(centralCalls, [{ selectedId: sqliteId }]);
    selected = { kind: 'sqlserver-profile', profileId: 'sqlserver-id' };
    selectionChanged();
    assert.equal(contexts.get('rocketbrain.dedicatedConsoleAvailable'), false);
    await vscode.commands.executeCommand('rocketbrain.connections.edit');
    selected = { kind: 'oracle-profile', profileId: 'oracle-id' };
    selectionChanged();
    await vscode.commands.executeCommand('rocketbrain.connections.edit');
    selected = undefined;
    selectionChanged();
    await vscode.commands.executeCommand('rocketbrain.connections.edit');
    assert.deepEqual(centralCalls.slice(1), [{ selectedId: 'sqlserver-id' },
      { selectedId: 'oracle-id' }, {}]);
    await vscode.commands.executeCommand('rocketbrain.connections.openDedicatedConsole');
    assert.match(errors[0], /Add a data source before opening a query console/);
    selected = { kind: 'sqlite-profile', profileId: sqliteId, profileRevision: revision };
    assert.equal(await vscode.commands.executeCommand('rocketbrain.connections.openFocusedDatabaseObject'), 'sqlite-console');
    assert.deepEqual(consolesOpened, [{ profileId: sqliteId }]);
    activeFile = path.resolve('test', 'fixtures', 'provider-toolbar.sqlite');
    const objectTarget = { profileId: sqliteId, revision,
      objectIndex: 0, object: { name: 'probe', kind: 'table' }, snapshotSha256: 'owned-sha' };
    selected = { kind: 'sqlite-object', objectTarget, command: { command: 'rocketbrain.sqlite.openSavedObject', arguments: [objectTarget] } };
    assert.deepEqual((await vscode.commands.executeCommand('rocketbrain.connections.openFocusedDatabaseObject')).rows,
      [['1']]);
    assert.equal(openedTables.length, 1);
    assert.equal(openedTables[0].sql, 'SELECT * FROM main."probe" LIMIT 501');
  } finally { await api.dispose(); }
});

test('the console button follows the selected data source', async () => {
  const mysqlId = '33333333-3333-4333-8333-333333333333';
  const sqliteId = '44444444-4444-4444-8444-444444444444';
  const state = new Map([
    ['rocketbrain.database.profiles.v1', [{ profile: { id: mysqlId, name: 'MySQL dev',
      group: '', color: 'none', host: '127.0.0.1', port: 3306, user: 'dev', database: 'app',
      tls: { mode: 'disabled' }, ssh: null }, revision: 1, rememberPassword: false }]],
    ['rocketbrain.sqlite.profiles.v1', { version: 1, profiles: [{ id: sqliteId,
      revision: '55555555-5555-4555-8555-555555555555', name: 'SQLite local',
      connectionType: 'default', file: path.resolve('test', 'fixtures', 'mixed-provider.sqlite') }] }]
  ]);
  const contexts = new Map(), commands = new Map(), errors = [];
  let selected = { kind: 'sqlite-profile', profileId: sqliteId }, selectionChanged;
  const view = { visible: false, activeItem: undefined, onDidChangeActiveItem: () => disposable,
    onDidChangeVisibility: () => disposable, dispose() {} };
  const vscode = { workspace: { isTrusted: true }, ViewColumn: { Active: 1 },
    EventEmitter: class { event = () => disposable; fire() {} dispose() {} },
    TreeItemCollapsibleState: { None: 0, Collapsed: 1 },
    commands: { registerCommand(id, handler) { commands.set(id, handler); return disposable; },
      executeCommand(id, ...args) {
        if (id === 'setContext') { contexts.set(args[0], args[1]); return; }
        return commands.get(id)?.(...args);
      } },
    window: { createTreeView: () => view,
      showQuickPick: () => assert.fail('An unsupported source must not choose another MySQL profile.'),
      showErrorMessage: message => { errors.push(message); } } };
  const context = { subscriptions: [], workspaceState: {
    get: (key, fallback) => state.get(key) ?? fallback,
    async update(key, value) { state.set(key, structuredClone(value)); }
  }, secrets: { async get() {}, async store() {}, async delete() {} } };
  const database = { connectMysql() {}, disconnectMysql() {}, activeConnectionProfile: () => null,
    onDidChangeDatabase: () => disposable, selectedDatabaseExplorerItem: () => selected,
    selectedDatabaseProfileId: () => selected?.kind === 'profile' ? selected.profileId : undefined,
    onDidChangeDatabaseTreeSelection(listener) { selectionChanged = listener; return disposable; } };
  const sqlite = { file: () => null, source: () => null };
  const api = registerConnectionProfiles(context, vscode, { database, desktop: true, sqlite });
  try {
    assert.equal(api.list().length, 1);
    assert.equal(contexts.get('rocketbrain.hasDatabaseProfiles'), true);
    assert.equal(contexts.get('rocketbrain.dedicatedConsoleAvailable'), true);
    const asked = [];
    commands.set('rocketbrain.db.files.newConsole', value => { asked.push(value); });
    await vscode.commands.executeCommand('rocketbrain.connections.openDedicatedConsole', { profileId: sqliteId });
    await vscode.commands.executeCommand('rocketbrain.connections.openDedicatedConsole');
    assert.deepEqual(asked, [{ profileId: sqliteId }, { profileId: sqliteId }]);
    selected = { kind: 'duckdb-profile', profileId: 'duckdb-id' };
    selectionChanged();
    assert.equal(contexts.get('rocketbrain.dedicatedConsoleAvailable'), false);
    await vscode.commands.executeCommand('rocketbrain.connections.openDedicatedConsole');
    assert.match(errors.at(-1), /Open this data source from Database Explorer/u);
    selected = { kind: 'profile', profileId: mysqlId };
    selectionChanged();
    assert.equal(contexts.get('rocketbrain.dedicatedConsoleAvailable'), true);
    selected = undefined;
    selectionChanged();
    assert.equal(contexts.get('rocketbrain.dedicatedConsoleAvailable'), true);
  } finally { await api.dispose(); }
});
