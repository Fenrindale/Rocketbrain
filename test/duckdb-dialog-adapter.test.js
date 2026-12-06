'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { createDuckDbDialogAdapter, storageKey } = require('../src/db/duckdb-dialog-adapter');
const { createDataSourceDialogSession } = require('../src/db/data-source-dialog-session');
const { registerConnectionProfiles } = require('../src/db/connection-profiles-vscode');
const { SchemaTree } = require('../src/db/database-explorer-tree');

const client = path.resolve('test', 'duckdb.exe');
const file = path.resolve('test', 'owned.duckdb');
const profile = (id = randomUUID()) => ({ id, name: 'Owned DuckDB', client, file,
  connectionType: 'default' });
const state = () => {
  const data = new Map();
  return { get: (key, fallback) => data.get(key) ?? fallback,
    update: async (key, value) => { data.set(key, structuredClone(value)); } };
};
const manager = () => ({ list: () => [], test: () => assert.fail('MySQL must not be used'),
  save: () => assert.fail('MySQL must not be used'), remove: () => assert.fail('MySQL must not be used') });

test('DuckDB central Test and Apply verify a local read-only session without disturbing editor state', async () => {
  const owned = state(), opened = [];
  const adapter = createDuckDbDialogAdapter({ state: owned,
    openDatabase: async (binary, database) => {
      opened.push([binary, database]);
      return { source: { name: 'owned', version: '1.5.6' } };
    } });
  const dialog = createDataSourceDialogSession(manager(), { duckDbAdapter: adapter });
  let snapshot = await dialog.dispatch({ action: 'add', provider: 'DuckDB' });
  assert.equal(snapshot.selected.engine, 'duckdb');
  assert.equal(snapshot.selected.passwordPolicy, 'never');
  snapshot = await dialog.dispatch({ action: 'edit', values: { name: 'Owned DuckDB', client, file } });
  snapshot = await dialog.dispatch({ action: 'test' });
  assert.deepEqual(snapshot.selected.test, { ok: true, database: 'owned', serverVersion: '1.5.6' });
  assert.equal(adapter.list().length, 0);
  snapshot = await dialog.dispatch({ action: 'apply' });
  assert.equal(snapshot.appliedChanges, 1);
  assert.equal(adapter.list()[0].profile.client, client);
  assert.equal(opened.length, 2);
  await dialog.dispatch({ action: 'cancel' });
  const reopened = createDataSourceDialogSession(manager(), { duckDbAdapter: adapter });
  assert.equal(reopened.snapshot().selected.profile.file, file);
  await reopened.dispatch({ action: 'cancel' });
  adapter.dispose();
});

test('DuckDB central path rejects unsafe URLs, stale edits and untrusted access', async () => {
  const owned = state();
  let trusted = true;
  const adapter = createDuckDbDialogAdapter({ state: owned, isTrusted: () => trusted,
    openDatabase: async () => ({ source: { name: 'owned', version: '1.5.6' } }) });
  const id = randomUUID();
  await assert.rejects(adapter.save({ profile: { ...profile(id), connectionType: 'url-only' } }), /DuckDB JDBC URL/);
  await assert.rejects(adapter.save({ profile: { ...profile(id), file: 'relative.duckdb' } }), /absolute local/);
  const dialog = createDataSourceDialogSession(manager(), { duckDbAdapter: adapter });
  await dialog.dispatch({ action: 'add', provider: 'DuckDB' });
  await assert.rejects(dialog.dispatch({ action: 'edit', values: { connectionType: 'remote' } }), /default, In-memory or URL only/);
  await dialog.dispatch({ action: 'edit', values: { connectionType: 'url-only' } });
  await assert.rejects(dialog.dispatch({ action: 'edit', values: { file } }), /instead of File/);
  await dialog.dispatch({ action: 'cancel' });
  const saved = await adapter.save({ profile: profile(id) });
  await assert.rejects(adapter.remove({ id, expectedRevision: randomUUID() }), /changed/);
  await assert.rejects(adapter.save({ profile: profile(id), expectedRevision: randomUUID() }), /changed/);
  trusted = false;
  await assert.rejects(adapter.test({ profile: profile(id) }), /Trust the workspace/);
  await assert.rejects(adapter.save({ profile: profile(id), expectedRevision: saved.revision }), /Trust the workspace/);
  assert.equal(adapter.list().length, 1);
  adapter.dispose();
});

test('DuckDB mode changes route local URL and memory targets without reusing a file draft', async () => {
  const owned = state(), opened = [];
  const adapter = createDuckDbDialogAdapter({ state: owned, openDatabase: async (binary, target) => {
    opened.push([binary, target]);
    return { source: { name: target === ':memory:' ? 'memory' : 'owned', version: '1.5.6' } };
  } });
  const dialog = createDataSourceDialogSession(manager(), { duckDbAdapter: adapter });
  await dialog.dispatch({ action: 'add', provider: 'DuckDB' });
  await dialog.dispatch({ action: 'edit', values: { name: 'Scratch', client } });
  let view = await dialog.dispatch({ action: 'edit', values: { connectionType: 'in-memory' } });
  assert.equal(view.selected.profile.file, ':memory:');
  view = await dialog.dispatch({ action: 'test' });
  assert.equal(view.selected.test.database, 'memory');
  await dialog.dispatch({ action: 'apply' });
  assert.equal(adapter.list()[0].profile.connectionType, 'in-memory');
  assert.deepEqual(opened.slice(0, 2), [[client, ':memory:'], [client, ':memory:']]);

  view = await dialog.dispatch({ action: 'edit', values: { connectionType: 'url-only' } });
  assert.equal(view.selected.profile.jdbcUrl, 'jdbc:duckdb:');
  await dialog.dispatch({ action: 'edit', values: { jdbcUrl: 'jdbc:duckdb:' + file } });
  await dialog.dispatch({ action: 'apply' });
  assert.equal(adapter.list()[0].profile.file, file);
  assert.equal(adapter.list()[0].profile.jdbcUrl, 'jdbc:duckdb:' + file);
  assert.deepEqual(opened.at(-1), [client, file]);

  await assert.rejects(adapter.test({ profile: { ...profile(), connectionType: 'url-only',
    jdbcUrl: 'jdbc:duckdb:../relative.duckdb' } }), /absolute local/);
  await assert.rejects(adapter.test({ profile: { ...profile(), connectionType: 'url-only',
    jdbcUrl: 'jdbc:duckdb:' + file + '?access_mode=read_write' } }), /without URL options/);
  await dialog.dispatch({ action: 'cancel' });
  adapter.dispose();
});

test('saved DuckDB source opens the real DuckDB query command path with revision guard', async () => {
  const owned = state(), entry = profile(), revision = randomUUID();
  await owned.update(storageKey, { version: 1, profiles: [{ ...entry, revision }] });
  const commands = new Map(), opened = [], errors = [], noOp = () => ({ dispose() {} });
  commands.set('rocketbrain.duckdb.newQuery', async () => 'duckdb-sql-editor');
  const vscode = { workspace: { isTrusted: true },
    EventEmitter: class { event = noOp; fire() {} dispose() {} },
    TreeItem: class { constructor(label, collapsibleState) { this.label = label; this.collapsibleState = collapsibleState; } },
    ThemeIcon: class { constructor(id) { this.id = id; } },
    TreeItemCollapsibleState: { Expanded: 2, Collapsed: 1, None: 0 },
    commands: { registerCommand(id, action) { commands.set(id, action); return noOp(); },
      executeCommand(id, ...args) { return commands.get(id)?.(...args); } },
    window: { registerTreeDataProvider: noOp, showErrorMessage(message) { errors.push(message); } } };
  const context = { subscriptions: [], workspaceState: owned,
    secrets: { async get() {}, async store() { assert.fail('No password'); }, async delete() {} } };
  let duckDbSource, published;
  const database = { connectMysql() { assert.fail('No MySQL'); }, disconnectMysql() {},
    activeConnectionProfile: () => null, onDidChangeDatabase: noOp,
    attachDuckDbSource(source) { duckDbSource = source; },
    async openReadOnlyTableData(request) { published = await request.load(); return 'common-result-tab'; } };
  let bound, closedStale = 0;
  const duckdb = { async open(binary, databaseFile) {
    opened.push([binary, databaseFile]); return { name: 'owned', version: '1.5.6',
      client: binary, path: databaseFile, sessionToken: opened.length };
  }, bindSavedProfile(target, source) { bound = { ...target, sessionToken: source.sessionToken }; },
  savedSession() { return bound; },
  closeIfSession(token) { if (token === 99) { closedStale++; return true; } return false; },
  async catalog() { return { objects: [{ schema: 'main', name: 'events', kind: 'table' }], truncated: false }; },
  async describe() { return { columns: [{ name: 'id', type: 'BIGINT', nullable: false }], truncated: false }; },
  async query() { return { columns: [{ name: 'id', type: 'BIGINT' }], rows: [['7']], truncated: false }; } };
  const api = registerConnectionProfiles(context, vscode, { database, duckdb });
  try {
    const home = await vscode.commands.executeCommand('rocketbrain.connections.homeState');
    assert.equal(home.providers.find(item => item.name === 'DuckDB').available, true);
    const explorer = new SchemaTree({ desktop: true, mysql: null, sampleData: null, profile: null }, vscode);
    explorer.attachConnectionTree(api.tree);
    const saved = explorer.getChildren().find(item => item.kind === 'duckdb-profile');
    assert.equal(saved?.label, entry.name);
    assert.match(saved.description, /DuckDB.*owned\.duckdb.*read-only/);
    assert.deepEqual(saved.command.arguments, [{ profileId: entry.id, revision }]);
    assert.equal(await vscode.commands.executeCommand(saved.command.command,...saved.command.arguments),
      'duckdb-sql-editor');
    assert.deepEqual(opened, [[client, file]]);
    explorer.attachDuckDbSource(duckDbSource);
    const active = explorer.getChildren().find(item => item.kind === 'duckdb-profile');
    const schema = (await explorer.getChildren(active)).find(item => item.kind === 'duckdb-schema');
    const kind = (await explorer.getChildren(schema))[0];
    const object = (await explorer.getChildren(kind))[0];
    assert.equal(await vscode.commands.executeCommand(object.command.command, ...object.command.arguments),
      'common-result-tab');
    assert.deepEqual(published.rows, [['7']]);
    assert.equal(await vscode.commands.executeCommand('rocketbrain.duckdb.openSavedQuery',
      { profileId: entry.id, revision: randomUUID() }), undefined);
    assert.match(errors.at(-1), /changed/);
    let finishOpen;
    bound = undefined;
    duckdb.open = (binary, databaseFile) => new Promise(resolve => {
      finishOpen = () => resolve({ name: 'owned', version: '1.5.6',
        client: binary, path: databaseFile, sessionToken: 99 });
    });
    const pending = vscode.commands.executeCommand('rocketbrain.duckdb.openSavedQuery',
      { profileId: entry.id, revision });
    assert.equal(typeof finishOpen, 'function');
    await owned.update(storageKey, { version: 1, profiles: [{ ...entry, revision: randomUUID() }] });
    finishOpen();
    assert.equal(await pending, undefined);
    assert.match(errors.at(-1), /changed while opening/);
    assert.equal(bound, undefined);
    assert.equal(closedStale, 1);
    const latestRevision = owned.get(storageKey).profiles[0].revision;
    bound = { profileId: entry.id, revision: latestRevision, name: entry.name,
      profileClient: client, profileFile: file, sessionToken: 99 };
    let closed = 0;
    duckdb.close = () => { closed++; bound = undefined; };
    await api.duckDbDialogAdapter.remove({ id: entry.id, expectedRevision: latestRevision });
    assert.equal(closed, 1);
    assert.equal(bound, undefined);
    vscode.workspace.isTrusted = false;
    assert.equal(api.tree.getChildren().some(item => item.kind === 'duckdb-profile'), false);
    explorer.dispose();
  } finally { await api.dispose(); }
});
