'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createSqlServerDialogAdapter, sqlServerJdbcUrl, driverClass, storageKey } =
  require('../src/db/sqlserver-dialog-adapter');
const { createSqlServerProfileTree } = require('../src/db/sqlserver-profile-tree');
const { createDataSourceDialogSession } = require('../src/db/data-source-dialog-session');

function fixture() {
  const values = new Map(), calls = [];
  const state = { get: key => values.get(key), async update(key, value) { values.set(key, structuredClone(value)); } };
  let trusted = true, approvals = 0;
  const jar = path.resolve('test', 'fixtures', 'approved-mssql-jdbc.jar');
  const adapter = createSqlServerDialogAdapter({ state, isTrusted: () => trusted,
    getJavaHome: () => path.resolve('test', 'fixtures', 'jdk'),
    inspect: async (file, name) => {
      assert.equal(file, jar); assert.equal(name, driverClass);
      return { jar: file, driverClass: name, sha256: 'a'.repeat(64), size: 1200,
        libraries: [], classpathFingerprint: 'b'.repeat(64) };
    },
    approve: async plan => { approvals++; assert.equal(plan.jar, jar); return true; },
    run: async request => {
      calls.push(structuredClone(request));
      if (request.credential.password === 'bad') throw Error('Authentication rejected.');
      return { connection: { catalog: 'app', version: '16.0' } };
    } });
  const manager = { list: () => [], test() { assert.fail('MySQL backend called'); },
    save() { assert.fail('MySQL backend called'); }, remove() { assert.fail('MySQL backend called'); } };
  const profile = { name: 'SQL Server dev', host: 'db.example.org', port: 1433,
    database: 'app', user: 'reader', jar };
  return { adapter, manager, values, calls, profile, jar,
    approvals: () => approvals, setTrusted: value => { trusted = value; } };
}

test('SQL Server central draft Test, Apply, reopen, edit and Cancel keep passwords transient', async () => {
  const f = fixture();
  const session = createDataSourceDialogSession(f.manager, { engine: 'Microsoft SQL Server',
    sqlServerAdapter: f.adapter });
  let view = session.snapshot();
  assert.equal(view.selected.engine, 'sqlserver');
  assert.equal(view.selected.profile.port, 1433);
  assert.equal(view.selected.passwordPolicy, 'never');
  assert.equal(view.selected.profile.jdbcUrl,
    'jdbc:sqlserver://localhost:1433;encrypt=true;trustServerCertificate=false');
  assert.equal(view.drivers.find(row => row.name === 'Microsoft SQL Server').dialogAdapter, 'sqlserver');
  view = await session.dispatch({ action: 'edit', values: f.profile });
  assert.equal(view.selected.profile.jdbcUrl,
    'jdbc:sqlserver://db.example.org:1433;databaseName=app;encrypt=true;trustServerCertificate=false');
  view = await session.dispatch({ action: 'test', password: 'one-time-secret' });
  assert.equal(view.selected.test.ok, true);
  assert.equal(view.selected.test.serverVersion, '16.0');
  assert.equal(f.adapter.list().length, 0);
  assert.equal(f.calls[0].operation, 'catalog');
  assert.equal(f.calls[0].credential.password, 'one-time-secret');
  assert.equal(f.calls[0].credential.url.includes('one-time-secret'), false);
  view = await session.dispatch({ action: 'apply' });
  assert.equal(view.problem, null);
  assert.equal(f.approvals(), 1);
  assert.equal(f.adapter.list().length, 1);
  assert.equal(JSON.stringify(f.values.get(storageKey)).includes('one-time-secret'), false);
  assert.equal(JSON.stringify(f.adapter.list()).includes('sha256'), false);
  const saved = f.adapter.list()[0];
  await session.dispatch({ action: 'edit', values: { name: 'Discarded rename' } });
  assert.deepEqual(await session.dispatch({ action: 'cancel' }), { closed: true, applied: true });
  const reopened = createDataSourceDialogSession(f.manager, { selectedId: saved.id, sqlServerAdapter: f.adapter });
  assert.equal(reopened.snapshot().selected.profile.name, 'SQL Server dev');
  await reopened.dispatch({ action: 'edit', values: { name: 'SQL Server staging' } });
  view = await reopened.dispatch({ action: 'apply' });
  assert.equal(view.problem, null);
  assert.equal(f.adapter.list()[0].profile.name, 'SQL Server staging');
  assert.equal(f.approvals(), 1);
});

test('SQL Server rejects URL injection, unsupported modes, stale edits and workspace distrust', async () => {
  const f = fixture();
  const session = createDataSourceDialogSession(f.manager, { engine: 'Microsoft SQL Server',
    sqlServerAdapter: f.adapter });
  await assert.rejects(session.dispatch({ action: 'edit', values: { jdbcUrl: 'jdbc:sqlserver://other' } }),
    /unsupported/);
  await assert.rejects(session.dispatch({ action: 'edit', values: { connectionType: 'url-only' } }),
    /Only default SQL Server/);
  await assert.rejects(session.dispatch({ action: 'passwordPolicy', value: 'forever' }),
    /passwords are not stored/);
  await session.dispatch({ action: 'edit', values: f.profile });
  const failed = await session.dispatch({ action: 'test', password: 'bad' });
  assert.equal(failed.selected.test.ok, false);
  assert.equal(f.adapter.list().length, 0);
  const saved = await f.adapter.save({ profile: { ...f.profile, id: session.snapshot().selectedId,
    connectionType: 'default' } });
  await assert.rejects(f.adapter.save({ profile: saved.profile, expectedRevision: 'stale' }), /changed/);
  assert.throws(() => sqlServerJdbcUrl({ ...saved.profile, database: 'app;password=leak' }), /SQL Server host/);
  f.setTrusted(false);
  await assert.rejects(f.adapter.test({ profile: saved.profile, password: 'secret' }), /Trust the workspace/);
  assert.equal(f.adapter.list().length, 1);
});

test('SQL Server Explorer shows a saved source at the root and opens its central settings', async () => {
  const f = fixture();
  const saved = await f.adapter.save({ profile: { ...f.profile,
    id: require('node:crypto').randomUUID(), connectionType: 'default' } });
  const vscode = { workspace: { isTrusted: true },
    TreeItemCollapsibleState: { None: 0 },
    TreeItem: class { constructor(label, state) { this.label = label; this.collapsibleState = state; } },
    ThemeIcon: class { constructor(id) { this.id = id; } } };
  const tree = createSqlServerProfileTree(vscode, { adapter: f.adapter });
  const node = tree.getChildren()[0];
  assert.equal(node.label, f.profile.name);
  assert.equal(node.kind, 'sqlserver-profile');
  assert.deepEqual(node.command, { command: 'rocketbrain.desktop.dataSourcesDialog',
    title: 'Edit Data Source', arguments: [{ selectedId: saved.id }] });
  assert.equal(tree.getChildren(node).length, 0);
  vscode.workspace.isTrusted = false;
  assert.deepEqual(tree.getChildren(), []);
});

test('SQL Server cannot save without a local driver approval or retain a password', async () => {
  const f = fixture();
  const id = require('node:crypto').randomUUID();
  await assert.rejects(f.adapter.save({ profile: { ...f.profile, id, jar: '',
    connectionType: 'default' } }), /absolute local Microsoft JDBC/);
  await assert.rejects(f.adapter.save({ profile: { ...f.profile, id,
    connectionType: 'default' }, rememberPassword: true }), /passwords are not stored/);
  const denied = createSqlServerDialogAdapter({ state: {
    get: key => f.values.get(key), update: async (key, value) => { f.values.set(key, structuredClone(value)); }
  }, getJavaHome: () => path.resolve('test', 'fixtures', 'jdk'),
  inspect: async () => ({ jar: f.jar, driverClass, sha256: 'a'.repeat(64), size: 1200,
    libraries: [], classpathFingerprint: 'b'.repeat(64) }),
  approve: async () => false });
  await assert.rejects(denied.save({ profile: { ...f.profile, id,
    connectionType: 'default' } }), /approval was cancelled/);
  assert.equal(denied.list().length, 0);
});

test('SQL Server JDBC driver accepts a local absolute JAR and rejects UNC, device and drive-relative paths', () => {
  const f = fixture();
  const id = require('node:crypto').randomUUID();
  const local = f.adapter.normalize({ ...f.profile, id, connectionType: 'default' });
  assert.equal(local.jar, path.normalize(f.jar));
  for (const jar of [
    '\\\\server\\share\\driver.jar',
    '//server/share/driver.jar',
    '\\\\?\\UNC\\server\\share\\driver.jar',
    '\\\\?\\C:\\jdbc\\driver.jar',
    '\\\\.\\C:\\jdbc\\driver.jar',
    'C:driver.jar'
  ]) {
    assert.throws(() => f.adapter.normalize({ ...f.profile, id, jar,
      connectionType: 'default' }), /absolute local Microsoft JDBC driver JAR/, jar);
  }
});
