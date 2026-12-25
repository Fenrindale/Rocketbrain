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
    async openLiveTable(request) { openedTables.push(request); return 'table'; },
    onDidChangeDatabaseTreeSelection(listener) { selectionChanged = listener; return disposable; } };
  const sqlite = { file: () => null };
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
    const objectTarget = { profileId: sqliteId, revision, object: { name: 'probe', kind: 'table' } };
    selected = { kind: 'sqlite-object', objectTarget, command: { command: 'rocketbrain.sqlite.openSavedObject', arguments: [objectTarget] } };
    assert.equal(await vscode.commands.executeCommand('rocketbrain.connections.openFocusedDatabaseObject'), 'table');
    assert.equal(openedTables.length, 1);
    assert.deepEqual([openedTables[0].table, openedTables[0].schema, openedTables[0].dialect, openedTables[0].source], ['probe', 'main', 'sqlite', { id: sqliteId, name: 'Local SQLite' }]);
    // A table of a PostgreSQL profile knows what it stands for, but its row has no command of its own.
    commands.set('rocketbrain.jdbc.openObjectData', row => row.label);
    selected = { kind: 'jdbc-object', label: 'events', contextValue: 'rocketbrain.jdbcObjectTable', objectTarget: { object: { name: 'events', schema: 'public', kind: 'TABLE' } } };
    assert.equal(await vscode.commands.executeCommand('rocketbrain.connections.openFocusedDatabaseObject'), 'events');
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

test('without its last data source the workbench is told that there is none, so that Services says how to add one', async () => {
  const id = '66666666-6666-4666-8666-666666666666', state = new Map([['rocketbrain.sqlite.profiles.v1', { version: 1, profiles: [{ id,
    revision: '77777777-7777-4777-8777-777777777777', name: 'Only one', connectionType: 'default', file: path.resolve('test', 'fixtures', 'only.sqlite') }] }]]), told = [];
  class EventEmitter { listeners = new Set(); event = listener => { this.listeners.add(listener); return { dispose: () => this.listeners.delete(listener) }; }; fire(value) { for (const listener of [...this.listeners]) listener(value); } dispose() { this.listeners.clear(); } }
  const view = { visible: false, onDidChangeActiveItem: () => disposable, onDidChangeVisibility: () => disposable, dispose() {} };
  const vscode = { workspace: { isTrusted: true }, ViewColumn: { Active: 1 }, EventEmitter, TreeItemCollapsibleState: { None: 0, Collapsed: 1 },
    commands: { registerCommand: () => disposable, executeCommand(command, key, value) { if (command === 'setContext' && key === 'rocketbrain.hasDatabaseProfiles') told.push(value); } }, window: { createTreeView: () => view } };
  const context = { subscriptions: [], workspaceState: { get: (key, fallback) => state.get(key) ?? fallback, async update(key, value) { state.set(key, structuredClone(value)); } }, secrets: { async get() {}, async store() {}, async delete() {} } };
  const sessions = new EventEmitter(), database = { connectMysql() {}, disconnectMysql() {}, activeConnectionProfile: () => null, onDidChangeDatabase: () => disposable, profileSessionList: () => [], onDidChangeProfileSessions: sessions.event };
  const api = registerConnectionProfiles(context, vscode, { database, desktop: true, sqlite: { file: () => null } });
  try {
    sessions.fire(); sessions.fire(); assert.deepEqual(told, [true]);
    // As Remove Data Source of Database Explorer does it.
    await api.liveConsoles.remove(api.liveConsoles.find(id));
    assert.deepEqual([api.liveConsoles.rows(), told], [[], [true, false]]);
    const { when } = require('../package.json').contributes.viewsWelcome.find(row => row.view === 'rocketbrain.dbServices');
    assert.match(when, /!rocketbrain\.hasDatabaseProfiles/u);
  } finally { await api.dispose(); }
});
