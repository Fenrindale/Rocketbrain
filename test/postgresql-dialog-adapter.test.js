'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');
const os = require('node:os');
const { registerJdbc } = require('../src/db/jdbc-vscode');

test('central PostgreSQL adapter lists and edits an approved profile without storing credentials', async t => {
  const storage = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-postgres-default-'));
  t.after(() => fs.rm(storage, { recursive: true, force: true }));
  const profileKey = 'rocketbrain.jdbc.profiles.v1';
  const sourceKey = 'rocketbrain.jdbc.sources.v1';
  const id = '00000000-0000-4000-a000-000000000023';
  let saved = { version: 2, profiles: [{ id, name: 'Postgres', user: 'reader', selectedVersion: id,
    versions: [{ id, name: 'Initial driver', jar: path.resolve('postgresql.jar'),
      driverClass: 'org.postgresql.Driver', sha256: 'b'.repeat(64), size: 1024, libraries: [] }],
    postgresql: { host: '127.0.0.1', port: 5432, database: 'postgres', schema: 'public', tls: 'loopback' } }] };
  const commands = new Map(), disposable = { dispose() {} };
  let refreshes = 0, explorerSource;
  const vscode = {
    Uri: { file: file => ({ scheme: 'file', fsPath: file, toString: () => 'file:' + file }) },
    workspace: { isTrusted: true, getConfiguration: () => ({ get: () => null }),
      registerTextDocumentContentProvider: () => disposable,
      async openTextDocument(uri) { return { uri, languageId: 'sql' }; } },
    languages: { async setTextDocumentLanguage(document, languageId) {
      document.languageId = languageId; return document;
    } },
    commands: { registerCommand(name, handler) { commands.set(name, handler); return disposable; },
      executeCommand: () => undefined },
    window: { async showOpenDialog() { return [{ scheme: 'file', authority: '', fsPath: path.resolve('selected.jar') }]; },
      async showTextDocument(document) { this.activeTextEditor = { document }; },
      async showErrorMessage(message) { assert.fail(message); } },
    TreeItemCollapsibleState: { Collapsed: 1, None: 0 }, ThemeIcon: class {},
    TreeItem: class { constructor(label, collapsibleState) { this.label = label; this.collapsibleState = collapsibleState; } }
  };
  const metadata = new Map();
  const context = { globalStorageUri: vscode.Uri.file(storage), workspaceState: { get(key, fallback) {
    return key === profileKey ? structuredClone(saved) :
      metadata.has(key) ? structuredClone(metadata.get(key)) : fallback;
  }, async update(key, value) {
    if (key === profileKey) saved = structuredClone(value);
    else metadata.set(key, structuredClone(value));
  } }, subscriptions: [] };
  const api = registerJdbc(vscode, context, { attachJdbcSource(source) { explorerSource = source; },
    refreshDatabaseExplorer() { refreshes++; } });
  assert.equal(context.workspaceState.get(sourceKey), undefined);
  const adapter = api.dialogAdapter;
  assert.equal(adapter.list().length, 1);
  const original = adapter.list()[0];
  assert.equal(original.profile.user, 'reader');
  assert.equal(original.profile.jar, path.resolve('postgresql.jar'));
  assert.equal(await commands.get('rocketbrain.jdbc.dialogPickDriverJar')(), path.resolve('selected.jar'));
  const beforeSaveRefreshes = refreshes;
  assert.throws(() => adapter.normalize({ ...original.profile, host: 'remote.example.com' }), /verified PostgreSQL TLS/);
  assert.throws(() => adapter.normalize({ ...original.profile, jar: 'driver.jar' }), /absolute local driver JAR/);
  const changed = await adapter.save({ profile: { ...original.profile, name: 'Warehouse', database: 'warehouse' },
    expectedRevision: original.revision });
  assert.equal(changed.profile.name, 'Warehouse');
  assert.equal(changed.profile.database, 'warehouse');
  assert.equal(saved.profiles[0].postgresql.database, 'warehouse');
  const sourceNode = explorerSource.getChildren().find(item => item.label === 'Warehouse');
  assert.equal(sourceNode.contextValue, 'rocketbrain.jdbcProfile');
  assert.equal(sourceNode.profileRevision, changed.revision);
  assert.deepEqual(sourceNode.command, { command: 'rocketbrain.jdbc.openProfile',
    title: 'Connect', arguments: [changed.id] });
  assert.equal(refreshes, beforeSaveRefreshes + 1);
  assert.equal(JSON.stringify(saved).includes('password'), false);
  assert.throws(() => adapter.normalize({ ...changed.profile, connectionType: 'url-only',
    jdbcUrl: 'jdbc:postgresql://127.0.0.1:5432/warehouse?sslmode=disable' }), /without credentials or URL options/);
  const urlOnly = await adapter.save({ profile: { ...changed.profile, connectionType: 'url-only',
    jdbcUrl: 'jdbc:postgresql://127.0.0.1:5433/reports', port: 5433, database: 'reports' },
    expectedRevision: changed.revision });
  assert.equal(urlOnly.profile.connectionType, 'url-only');
  assert.equal(urlOnly.profile.jdbcUrl, 'jdbc:postgresql://127.0.0.1:5433/reports');
  assert.equal(saved.profiles[0].postgresql.connectionType, 'url-only');
  assert.equal(saved.profiles[0].postgresql.port, 5433);
  assert.equal(JSON.stringify(saved).includes('password'), false);
  const openCalls = [];
  api.open = async (profileId, credential) => {
    openCalls.push({ profileId, credential });
    return { connection: { product: 'PostgreSQL', catalog: 'reports' }, objects: [] };
  };
  await assert.rejects(adapter.openSaved({ id: urlOnly.id, revision: original.revision,
    password: 'temporary' }), /changed/);
  await assert.rejects(adapter.openSaved({ id: urlOnly.id, revision: urlOnly.revision }), /Enter the PostgreSQL password/);
  const opened = await adapter.openSaved({ id: urlOnly.id, revision: urlOnly.revision,
    password: 'temporary' });
  assert.equal(opened.connection.catalog, 'reports');
  assert.deepEqual(openCalls, [{ profileId: urlOnly.id,
    credential: { url: '', user: 'reader', password: 'temporary' } }]);
  assert.equal(JSON.stringify(saved).includes('temporary'), false);
  api.active = () => ({ id: urlOnly.id, name: 'Warehouse' });
  api.connectionId = () => 'postgres-fixture-connection';
  api.catalog = () => ({ objects: [
    { catalog: 'reports', schema: 'public', name: 'events', kind: 'TABLE' },
    { catalog: 'reports', schema: 'public', name: 'active_events', kind: 'VIEW' }
  ] });
  api.supportsPostgreSqlPlans = () => true;
  const connected = explorerSource.getChildren().find(item => item.label === 'Warehouse');
  const firstDefault = await commands.get('rocketbrain.jdbc.openDefaultQuery')({
    profileId: urlOnly.id, revision: urlOnly.revision });
  const secondDefault = await commands.get('rocketbrain.jdbc.openDefaultQuery')({
    profileId: urlOnly.id, revision: urlOnly.revision });
  assert.equal(secondDefault, firstDefault);
  assert.equal(vscode.window.activeTextEditor.document.languageId, 'rocketbrain-jdbc');
  const objects = explorerSource.getChildren(connected);
  assert.equal(objects[0].command.command, 'rocketbrain.jdbc.newQuery');
  assert.equal(objects[1].contextValue, 'rocketbrain.jdbcObjectTable');
  assert.equal(objects[1].command, undefined, 'selecting a row must not open its data before double-click or F4');
  assert.equal(objects[2].contextValue, 'rocketbrain.jdbcObjectView');
  assert.equal(objects[2].command, undefined);
  await assert.rejects(adapter.save({ profile: { ...changed.profile, name: 'Stale' },
    expectedRevision: original.revision }), /changed/);
  await adapter.save({ profile: { ...urlOnly.profile, name: 'Warehouse Updated' },
    expectedRevision: urlOnly.revision });
  const errors = [];
  vscode.window.showErrorMessage = async message => { errors.push(message); };
  api.query = () => assert.fail('A changed source must not execute SQL.');
  assert.equal(await commands.get('rocketbrain.jdbc.run')(), undefined);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /data source changed/u);
  assert.equal(await commands.get('rocketbrain.jdbc.openDefaultQuery')({
    profileId: urlOnly.id, revision: urlOnly.revision }), undefined);
  assert.equal(errors.length, 2);
  assert.match(errors[1], /data source changed/u);
  assert.equal(await commands.get('rocketbrain.jdbc.openProfile')({
    profileId: urlOnly.id, revision: urlOnly.revision }), undefined);
  assert.match(errors.at(-1), /data source changed/u);
  api.dispose();
  const reopened = registerJdbc(vscode, context, { attachJdbcSource() {}, refreshDatabaseExplorer() {} });
  assert.equal(reopened.dialogAdapter.list()[0].profile.jdbcUrl,
    'jdbc:postgresql://127.0.0.1:5433/reports');
  reopened.dispose();
});
