'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const manifest = require('../package.json');
const { isConsoleSource, openSelectedExplorerDefaultConsole } =
  require('../src/db/explorer-default-console');
const { registerConnectionProfiles } = require('../src/db/connection-profiles-vscode');

const commandId = 'rocketbrain.db.explorer.openSelectedDefaultConsole';
const disposed = { dispose() {} };

function setup(kind, { activeAtStart = false } = {}) {
  const id = 'source', revision = 'revision-1', calls = [];
  let current = { kind, id: `${kind}:${id}`, profileId: id, profileRevision: revision };
  let live = activeAtStart ? { id, profileId: id, revision } : null;
  const row = { id, revision, engine: 'postgresql', profile: { driverId: 'driver' } };
  const adapter = { list: () => [row], active: () => live, session: () => live };
  const jdbc = { dialogAdapter: adapter, dialogSourceAdapter: { list: () => [], active: () => null },
    active: () => live };
  if (kind === 'jdbc-profile') current.id = `jdbc-profile:${id}`;
  const deps = { selected: () => current, mode: () => 'datagrip', trusted: () => true,
    manager: adapter, jdbc, sqlServer: adapter, oracle: adapter, clickhouse: adapter,
    async execute(command, ...args) {
      calls.push([command, ...args]);
      if (command.endsWith('.openSaved') || command === 'rocketbrain.jdbc.openProfile') {
        live = { id, profileId: id, revision };
        return { catalog: true };
      }
      return 'opened-console';
    } };
  return { deps, calls, row, get current() { return current; },
    set current(value) { current = value; }, set active(value) { live = value; } };
}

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
  assert.equal(isConsoleSource({ kind: 'table', profileId: 'source', id: 'table:source' }), false);
  assert.equal(isConsoleSource({ kind: 'profile', profileId: 'source', id: 'profile:source' }), true);
});

for (const [kind, open, query] of [
  ['jdbc-profile', 'rocketbrain.jdbc.openProfile', 'rocketbrain.jdbc.openDefaultQuery'],
  ['sqlserver-profile', 'rocketbrain.sqlServer.openSaved', 'rocketbrain.sqlServer.openDefaultQuery'],
  ['oracle-profile', 'rocketbrain.oracle.openSaved', 'rocketbrain.oracle.openDefaultQuery'],
  ['clickhouse-profile', 'rocketbrain.clickhouse.openSaved', 'rocketbrain.clickhouse.openDefaultQuery']
]) {
  test(`F4 connects the selected ${kind} source and opens its console`, async () => {
    const fixture = setup(kind);
    assert.equal(await openSelectedExplorerDefaultConsole(fixture.deps), 'opened-console');
    assert.deepEqual(fixture.calls.map(call => call[0]), [open, query]);
    assert.deepEqual(fixture.calls[0][1], { profileId: 'source', revision: 'revision-1' });
    assert.deepEqual(fixture.calls[1][1], { profileId: 'source', revision: 'revision-1' });
    fixture.calls.length = 0;
    assert.equal(await openSelectedExplorerDefaultConsole(fixture.deps), 'opened-console');
    assert.deepEqual(fixture.calls, [[query, { profileId: 'source', revision: 'revision-1' }]]);
  });
}

test('F4 routes a saved MySQL or MariaDB source to its default console with no source picker', async () => {
  const fixture = setup('profile');
  assert.equal(await openSelectedExplorerDefaultConsole(fixture.deps), 'opened-console');
  assert.deepEqual(fixture.calls, [['rocketbrain.db.files.openDefaultConsole',
    { profileId: 'source', profileRevision: 'revision-1' }]]);
});

test('F4 routes an approved custom JDBC source using its source identity and revision', async () => {
  const fixture = setup('jdbc-profile');
  fixture.current = { kind: 'jdbc-profile', id: 'jdbc-source:source', profileId: 'driver',
    sourceId: 'source', sourceRevision: 'revision-1' };
  fixture.deps.jdbc.dialogSourceAdapter = {
    list: () => [fixture.row], active: () => fixture.deps.jdbc.dialogSourceAdapter.opened || null
  };
  fixture.deps.execute = async (command, ...args) => {
    fixture.calls.push([command, ...args]);
    if (command === 'rocketbrain.jdbc.openSource') {
      fixture.deps.jdbc.dialogSourceAdapter.opened = { id: 'source', revision: 'revision-1' };
      return { catalog: true };
    }
    return 'opened-console';
  };
  assert.equal(await openSelectedExplorerDefaultConsole(fixture.deps), 'opened-console');
  assert.deepEqual(fixture.calls, [['rocketbrain.jdbc.openSource', { sourceId: 'source', revision: 'revision-1' }],
    ['rocketbrain.jdbc.openDefaultQuery', { sourceId: 'source', revision: 'revision-1' }]]);
});

test('F4 refuses stale revisions, changed selection, untrusted workspaces and other nodes', async () => {
  const fixture = setup('sqlserver-profile');
  fixture.current.profileRevision = 'stale';
  await assert.rejects(openSelectedExplorerDefaultConsole(fixture.deps), /data source changed/);
  assert.equal(fixture.calls.length, 0);
  fixture.current.profileRevision = 'revision-1';
  fixture.deps.execute = async (command, ...args) => {
    fixture.calls.push([command, ...args]);
    fixture.current = { ...fixture.current, id: 'sqlserver-profile:other', profileId: 'other' };
    return { catalog: true };
  };
  await assert.rejects(openSelectedExplorerDefaultConsole(fixture.deps), /data source changed/);
  assert.deepEqual(fixture.calls.map(call => call[0]), ['rocketbrain.sqlServer.openSaved']);
  fixture.calls.length = 0;
  fixture.deps.mode = () => 'intellij';
  assert.equal(await openSelectedExplorerDefaultConsole(fixture.deps), undefined);
  fixture.deps.mode = () => 'datagrip';
  fixture.deps.trusted = () => false;
  assert.equal(await openSelectedExplorerDefaultConsole(fixture.deps), undefined);
  fixture.deps.trusted = () => true;
  fixture.current = { kind: 'table', id: 'table:source', profileId: 'source' };
  assert.equal(await openSelectedExplorerDefaultConsole(fixture.deps), undefined);
  assert.equal(fixture.calls.length, 0);
});

test('registered command publishes selection context and opens the selected MySQL default console', async () => {
  const id = '11111111-1111-4111-8111-111111111111';
  const state = new Map([['rocketbrain.database.profiles.v1', [{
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
    selected = { kind: 'table', id: 'table:orders' };
    selectionChanged();
    assert.equal(contexts.get('rocketbrain.db.explorer.consoleSourceSelected'), false);
    assert.equal(await vscode.commands.executeCommand(commandId), undefined);
  } finally { await api.dispose(); }
});
