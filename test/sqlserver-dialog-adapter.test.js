'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createSqlServerDialogAdapter, sqlServerJdbcUrl, driverClass, storageKey } =
  require('../src/db/sqlserver-dialog-adapter');
const { createSqlServerProfileTree } = require('../src/db/sqlserver-profile-tree');
const { createDataSourceDialogSession } = require('../src/db/data-source-dialog-session');

function fixture({ execute } = {}) {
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
      if (execute) return execute(request);
      return { connection: { product: 'Microsoft SQL Server', catalog: 'app', version: '16.0' },
        objects: [], truncated: false };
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

test('SQL Server named instance is carried from the central draft through Test, Apply and reopen', async () => {
  const f = fixture();
  const dialog = createDataSourceDialogSession(f.manager, { engine: 'Microsoft SQL Server',
    sqlServerAdapter: f.adapter });
  const named = { ...f.profile, instance: 'SQLEXPRESS' };
  let view = await dialog.dispatch({ action: 'edit', values: named });
  const expected = 'jdbc:sqlserver://db.example.org\\SQLEXPRESS;databaseName=app;encrypt=true;trustServerCertificate=false';
  assert.equal(view.selected.profile.jdbcUrl, expected);
  view = await dialog.dispatch({ action: 'test', password: 'temporary' });
  assert.equal(view.selected.test.ok, true);
  assert.equal(f.calls[0].credential.url, expected);
  view = await dialog.dispatch({ action: 'apply' });
  assert.equal(view.problem, null);
  const saved = f.adapter.list()[0];
  assert.equal(saved.profile.instance, 'SQLEXPRESS');
  assert.equal(JSON.stringify(f.values.get(storageKey)).includes('temporary'), false);
  const reopened = createDataSourceDialogSession(f.manager, { selectedId: saved.id,
    sqlServerAdapter: f.adapter });
  assert.equal(reopened.snapshot().selected.profile.jdbcUrl, expected);
  assert.throws(() => sqlServerJdbcUrl({ ...saved.profile, port: 1544 }),
    /Clear Instance to connect by port/);
  assert.equal(sqlServerJdbcUrl({ ...saved.profile, instance: '', port: 1544 }),
    'jdbc:sqlserver://db.example.org:1544;databaseName=app;encrypt=true;trustServerCertificate=false');
  await reopened.dispatch({ action: 'edit', values: { port: 1544 } });
  const conflicting = await reopened.dispatch({ action: 'test', password: 'temporary' });
  assert.equal(conflicting.selected.test.ok, false);
  assert.match(conflicting.selected.problems[0].message, /Clear Instance to connect by port/);
  assert.equal(f.calls.length, 1);
  await reopened.dispatch({ action: 'edit', values: { instance: 'SQLEXPRESS;password=leak' } });
  const invalid = await reopened.dispatch({ action: 'test', password: 'temporary' });
  assert.equal(invalid.selected.test.ok, false);
  assert.equal(f.calls.length, 1);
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

test('SQL Server Explorer shows a saved source at the root and opens its catalog', async () => {
  const f = fixture();
  const saved = await f.adapter.save({ profile: { ...f.profile,
    id: require('node:crypto').randomUUID(), connectionType: 'default' } });
  const vscode = { workspace: { isTrusted: true },
    TreeItemCollapsibleState: { None: 0, Collapsed: 1 },
    TreeItem: class { constructor(label, state) { this.label = label; this.collapsibleState = state; } },
    ThemeIcon: class { constructor(id) { this.id = id; } } };
  const tree = createSqlServerProfileTree(vscode, { adapter: f.adapter });
  const node = tree.getChildren()[0];
  assert.equal(node.label, f.profile.name);
  assert.equal(node.kind, 'sqlserver-profile');
  assert.deepEqual(node.command, { command: 'rocketbrain.sqlServer.openSaved',
    title: 'Connect', arguments: [{ profileId: saved.id, revision: saved.revision }] });
  assert.equal(tree.getChildren(node).length, 0);
  vscode.workspace.isTrusted = false;
  assert.deepEqual(tree.getChildren(), []);
});

test('saved SQL Server source opens observed objects, read-only data and query results without persisting credentials', async () => {
  const object = { catalog: 'app', schema: 'user]schema', name: 'order]s', kind: 'TABLE' };
  const f = fixture({ execute: request => {
    if (request.operation === 'catalog') return { connection: { product: 'Microsoft SQL Server',
      catalog: 'app', version: '16.0' }, objects: [object], truncated: false };
    if (request.operation === 'describe') return { columns: [{ name: 'id', typeName: 'int', nullable: false }] };
    if (request.operation === 'query') return { columns: [{ name: 'id' }], rows: [['1']], truncated: false };
    assert.fail('Unexpected JDBC operation');
  } });
  const saved = await f.adapter.save({ profile: { ...f.profile,
    id: require('node:crypto').randomUUID(), connectionType: 'default' } });
  const opened = await f.adapter.openSaved({ id: saved.id, revision: saved.revision, password: 'private-pass' });
  assert.equal(opened.connection.product, 'Microsoft SQL Server');
  assert.equal(opened.objects.length, 1);
  assert.equal(JSON.stringify(opened).includes('private-pass'), false);
  assert.equal(JSON.stringify(f.values.get(storageKey)).includes('private-pass'), false);
  const target = { profileId: saved.id, revision: saved.revision,
    connectionId: opened.connectionId, objectIndex: 0, object };
  const vscode = { workspace: { isTrusted: true },
    TreeItemCollapsibleState: { None: 0, Collapsed: 1 },
    TreeItem: class { constructor(label, state) { this.label = label; this.collapsibleState = state; } },
    ThemeIcon: class { constructor(id) { this.id = id; } } };
  const tree = createSqlServerProfileTree(vscode, { adapter: f.adapter });
  const root = tree.getChildren()[0];
  assert.equal(root.collapsibleState, 1);
  const children = tree.getChildren(root);
  assert.deepEqual(children.slice(0, 3).map(item => item.label),
    ['New Query Console', 'Run Current Query', 'Disconnect']);
  assert.equal(children[3].command.command, 'rocketbrain.sqlServer.openObject');
  assert.deepEqual((await tree.getChildren(children[3])).map(item => item.label), ['id']);
  const request = f.adapter.objectRequest(target);
  assert.equal(request.sql, 'SELECT * FROM [user]]schema].[order]]s]');
  assert.deepEqual((await request.load()).rows, [['1']]);
  assert.equal(f.calls.at(-1).operation, 'query');
  assert.equal(f.calls.at(-1).maxRows, 500);
  assert.deepEqual((await f.adapter.describeObject(target)).columns.map(column => column.name), ['id']);
  assert.deepEqual((await f.adapter.querySaved({ connectionId: opened.connectionId,
    sql: 'SELECT TOP (1) * FROM [user]]schema].[order]]s]' })).rows, [['1']]);
  assert.equal(f.calls.at(-1).credential.password, 'private-pass');
  for (const sql of ['DELETE FROM [user]]schema].[order]]s]',
    'SELECT * INTO copied FROM [user]]schema].[order]]s]',
    'SELECT NEXT VALUE FOR dbo.counter',
    'SELECT * FROM OPENROWSET(BULK \'secret\', SINGLE_BLOB) AS source']) {
    await assert.rejects(f.adapter.querySaved({ connectionId: opened.connectionId, sql }));
  }
  assert.throws(() => f.adapter.objectRequest({ ...target, object: { ...object, name: 'other' } }), /changed/);
  f.adapter.closeSaved();
  assert.equal(f.adapter.session(), null);
  await assert.rejects(request.load(), /connection changed/);
});

test('saved SQL Server source refuses a mismatched product or database and rejects stale Explorer nodes', async () => {
  const f = fixture({ execute: () => ({ connection: { product: 'PostgreSQL', catalog: 'app' }, objects: [] }) });
  const saved = await f.adapter.save({ profile: { ...f.profile,
    id: require('node:crypto').randomUUID(), connectionType: 'default' } });
  await assert.rejects(f.adapter.openSaved({ id: saved.id, revision: saved.revision,
    password: 'secret' }), /did not open the selected database/);
  assert.equal(f.adapter.session(), null);
  await assert.rejects(f.adapter.openSaved({ id: saved.id, revision: 'stale',
    password: 'secret' }), /data source changed/);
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
