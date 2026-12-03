'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { oracleJdbcEndpoint } = require('../src/db/oracle-jdbc-endpoint');
const { createOracleDialogAdapter, storageKey } = require('../src/db/oracle-dialog-adapter');
const { createOracleProfileTree } = require('../src/db/oracle-profile-tree');
const { validateOracleSelect } = require('../src/db/oracle-read-query');
const { SchemaTree } = require('../src/db/database-explorer-tree');
const { createDataSourceDialogSession } = require('../src/db/data-source-dialog-session');

const jar = path.resolve('owned-oracle-driver.jar');
const digest = 'a'.repeat(64);
const fingerprint = 'b'.repeat(64);
const driver = { jar, sha256: digest, size: 1024, classpathFingerprint: fingerprint,
  driverClass: 'oracle.jdbc.OracleDriver', libraries: [] };
const profile = (id = randomUUID()) => ({ id, name: 'Owned Oracle', host: 'db.example.test', port: 1521,
  connectionType: 'sid', sid: 'ORCL', user: 'developer', jar });
const manager = () => ({ list: () => [], test() { assert.fail('MySQL test was called'); },
  save() { assert.fail('MySQL save was called'); }, remove() { assert.fail('MySQL remove was called'); } });

function fixture(catalogProduct = 'Oracle') {
  const data = new Map(), calls = { approve: 0, examine: 0, run: [] };
  let trusted = true, allowed = true;
  const state = { get: (key, fallback) => data.get(key) ?? fallback,
    async update(key, value) { data.set(key, structuredClone(value)); } };
  const adapter = createOracleDialogAdapter({ state, isTrusted: () => trusted,
    getJavaHome: () => path.resolve('owned-jdk'),
    async approve(plan) { calls.approve++; assert.equal(plan.sha256, digest); return allowed; },
    async examine(file, className) { calls.examine++; assert.equal(file, jar);
      assert.equal(className, 'oracle.jdbc.OracleDriver'); return driver; },
    async run(request) { calls.run.push(request);
      if (request.operation === 'query') return { columns: [{ name: 'ID' }], rows: [['7']], truncated: false };
      return { connection: { product: catalogProduct, version: '23.1', catalog: 'ORCL' },
        objects: [{ catalog: 'ORCL', schema: 'DEVELOPER', name: 'TASKS', kind: 'TABLE' }], truncated: false }; } });
  return { state, data, calls, adapter, setTrusted(value) { trusted = value; },
    setAllowed(value) { allowed = value; } };
}

test('Oracle SID and Service name generate distinct Thin URLs; unsupported modes and URL injection fail', () => {
  assert.equal(oracleJdbcEndpoint(profile()), 'jdbc:oracle:thin:@db.example.test:1521:ORCL');
  assert.equal(oracleJdbcEndpoint({ ...profile(), connectionType: 'service', service: 'app.example.test' }),
    'jdbc:oracle:thin:@//db.example.test:1521/app.example.test');
  for (const type of ['tns', 'long', 'url-only', 'oci'])
    assert.throws(() => oracleJdbcEndpoint({ ...profile(), connectionType: type }), /SID or Service name/);
  assert.throws(() => oracleJdbcEndpoint({ ...profile(), host: 'db.example.test/evil' }), /one Oracle host/);
  assert.throws(() => oracleJdbcEndpoint({ ...profile(), sid: 'ORCL?user=other' }), /one Oracle SID/);
  assert.throws(() => oracleJdbcEndpoint({ ...profile(), port: 65536 }), /listener port/);
});

test('central Oracle Test uses a reviewed exact JAR and password only in memory; Apply persists profile', async () => {
  const f = fixture(), dialog = createDataSourceDialogSession(manager(), { oracleAdapter: f.adapter, engine: 'Oracle' });
  let view = dialog.snapshot();
  assert.equal(view.selected.engine, 'oracle');
  assert.equal(view.selected.profile.jdbcUrl, 'jdbc:oracle:thin:@127.0.0.1:1521:ORCL');
  const { id, ...values } = profile(view.selected.profile.id);
  view = await dialog.dispatch({ action: 'edit', values });
  assert.equal(view.selected.profile.name, 'Owned Oracle');
  view = await dialog.dispatch({ action: 'test', password: 'ephemeral' });
  assert.equal(view.selected.test.ok, true);
  assert.equal(f.calls.run[0].credential.url, 'jdbc:oracle:thin:@db.example.test:1521:ORCL');
  assert.equal(f.calls.run[0].credential.password, 'ephemeral');
  assert.equal(f.adapter.list().length, 0);
  view = await dialog.dispatch({ action: 'apply' });
  assert.equal(view.appliedChanges, 1);
  assert.equal(f.calls.approve, 1);
  const saved = f.adapter.list()[0];
  assert.equal(saved.profile.sha256, digest);
  assert.equal(saved.profile.classpathFingerprint, fingerprint);
  assert.equal(saved.profile.password, undefined);
  assert.equal(JSON.stringify(f.data.get(storageKey)).includes('ephemeral'), false);
  await dialog.dispatch({ action: 'cancel' });
  const reopened = createDataSourceDialogSession(manager(), { oracleAdapter: f.adapter });
  assert.equal(reopened.snapshot().selected.profile.name, 'Owned Oracle');
  await reopened.dispatch({ action: 'cancel' });
});

test('Cancel, denied approval, trust change, unsupported auth policy and stale revision do not persist', async () => {
  const f = fixture(), dialog = createDataSourceDialogSession(manager(), { oracleAdapter: f.adapter, engine: 'Oracle' });
  const { id, ...values } = profile(dialog.snapshot().selected.profile.id);
  await dialog.dispatch({ action: 'edit', values });
  await assert.rejects(dialog.dispatch({ action: 'passwordPolicy', value: 'forever' }), /not stored/);
  f.setAllowed(false);
  const failed = await dialog.dispatch({ action: 'test', password: 'secret' });
  assert.equal(failed.selected.test.ok, false);
  assert.match(failed.selected.problems[0].message, /approval was cancelled/);
  await dialog.dispatch({ action: 'cancel' });
  assert.equal(f.adapter.list().length, 0);

  f.setAllowed(true);
  const saved = await f.adapter.save({ profile: profile() });
  await assert.rejects(f.adapter.remove({ id: saved.id, expectedRevision: randomUUID() }), /changed/);
  f.setTrusted(false);
  await assert.rejects(f.adapter.openSaved({ id: saved.id, revision: saved.revision, password: 'secret' }), /Trust/);
  assert.equal(f.adapter.list().length, 1);
});

test('saved Oracle Explorer first node connects with a fresh password and shows returned catalog objects', async () => {
  const f = fixture();
  const saved = await f.adapter.save({ profile: profile() });
  const vscode = { workspace: { isTrusted: true }, EventEmitter: class { event = () => ({ dispose() {} });
    fire() {} dispose() {} }, TreeItem: class { constructor(label, collapsibleState) {
    this.label = label; this.collapsibleState = collapsibleState; } },
  ThemeIcon: class { constructor(id) { this.id = id; } }, TreeItemCollapsibleState: { None: 0, Collapsed: 1 } };
  const tree = createOracleProfileTree(vscode, { adapter: f.adapter });
  const explorer = new SchemaTree({ desktop: true, mysql: null, sampleData: null }, vscode);
  explorer.attachOracleSource(tree);
  let [node] = tree.getChildren();
  assert.equal(explorer.getChildren()[0].id, node.id);
  assert.equal(node.kind, 'oracle-profile');
  assert.equal(node.command.command, 'rocketbrain.oracle.openSaved');
  assert.match(node.description, /Oracle · SID/);
  await f.adapter.openSaved({ id: saved.id, revision: saved.revision, password: 'fresh' });
  assert.equal(f.calls.run.at(-1).credential.password, 'fresh');
  [node] = tree.getChildren();
  assert.equal(node.command, undefined);
  assert.equal(tree.getChildren(node)[0].label, 'TASKS');
  assert.equal(explorer.getChildren(node)[0].label, 'TASKS');
  const table = tree.getChildren(node)[0];
  assert.equal(table.command.command, 'rocketbrain.oracle.openObject');
  assert.equal(table.contextValue, 'rocketbrain.oracleTable');
  const request = f.adapter.objectRequest(table.objectTarget);
  assert.equal(request.sql, 'SELECT * FROM DEVELOPER.TASKS');
  assert.deepEqual((await request.load()).rows, [['7']]);
  assert.equal(f.calls.run.at(-1).credential.password, 'fresh');
  await f.adapter.remove({ id: saved.id, expectedRevision: saved.revision });
  assert.equal(tree.getChildren().length, 0);
});

test('Oracle console accepts only observed simple table SELECT and expires with its connection', async () => {
  const f = fixture();
  const saved = await f.adapter.save({ profile: profile() });
  await f.adapter.openSaved({ id: saved.id, revision: saved.revision, password: 'one-time' });
  const connectionId = f.adapter.active().connectionId;
  const report = await f.adapter.querySaved({ connectionId, sql: 'SELECT ID FROM DEVELOPER.TASKS;' });
  assert.deepEqual(report.rows, [['7']]);
  assert.equal(f.calls.run.at(-1).operation, 'query');
  assert.equal(f.calls.run.at(-1).sql, 'SELECT ID FROM DEVELOPER.TASKS');
  assert.equal(f.calls.run.at(-1).profile.sha256, digest);
  assert.equal(f.calls.run.at(-1).credential.password, 'one-time');
  assert.equal(JSON.stringify(f.data.get(storageKey)).includes('one-time'), false);
  for (const sql of ['DELETE FROM DEVELOPER.TASKS', 'CALL HACK()',
    'SELECT HACK() FROM DEVELOPER.TASKS',
    'SELECT * FROM DEVELOPER.UNKNOWN', 'SELECT * FROM DEVELOPER.TASKS WHERE ID=1',
    'SELECT * FROM DEVELOPER.TASKS@REMOTE',
    'SELECT /* comment */ * FROM DEVELOPER.TASKS',
    'SELECT * FROM DEVELOPER.TASKS -- comment',
    'SELECT * FROM DEVELOPER.TASKS; DELETE FROM DEVELOPER.TASKS',
    'SELECT * FROM DEVELOPER.TASKS;;']) {
    await assert.rejects(f.adapter.querySaved({ connectionId, sql }), error =>
      typeof error.code === 'string' && error.code.startsWith('ROCKETBRAIN_'));
  }
  assert.equal(f.calls.run.filter(item => item.operation === 'query').length, 1);
  f.adapter.closeSaved();
  await assert.rejects(f.adapter.querySaved({ connectionId, sql: 'SELECT * FROM DEVELOPER.TASKS' }), /changed/);
  assert.equal(f.adapter.active(), null);
});

test('Oracle profile refuses a driver that reaches a different database product', async () => {
  const f = fixture('MariaDB');
  const saved = await f.adapter.save({ profile: profile() });
  await assert.rejects(f.adapter.openSaved({ id: saved.id, revision: saved.revision, password: 'ephemeral' }),
    /did not report an Oracle database/);
  assert.equal(f.adapter.active(), null);
});

test('Oracle projection rejects views, unobserved tables and executable SQL expressions', () => {
  const objects = [{ schema: 'HR', name: 'PEOPLE', kind: 'TABLE' },
    { schema: 'HR', name: 'ACTIVE', kind: 'VIEW' }];
  assert.equal(validateOracleSelect('SELECT ID, NAME FROM HR.PEOPLE', objects).object.name, 'PEOPLE');
  assert.equal(validateOracleSelect(' SELECT ID FROM HR.PEOPLE;\n', objects).sql,
    'SELECT ID FROM HR.PEOPLE');
  for (const sql of ['SELECT * FROM HR.ACTIVE', 'SELECT * FROM HR.MISSING',
    'SELECT NEXTVAL FROM HR.PEOPLE WHERE 1=1', 'SELECT DBMS_LOCK.SLEEP(1) FROM HR.PEOPLE',
    'SELECT * FROM HR.PEOPLE FOR UPDATE', 'SELECT * FROM HR.PEOPLE; DROP TABLE HR.PEOPLE']) {
    assert.throws(() => validateOracleSelect(sql, objects));
  }
});

test('Oracle service type edit keeps computed URL and strips the old SID', async () => {
  const f = fixture(), dialog = createDataSourceDialogSession(manager(), { oracleAdapter: f.adapter, engine: 'Oracle' });
  let view = await dialog.dispatch({ action: 'edit', values: { connectionType: 'service', service: 'app.example.test',
    user: 'developer', jar } });
  assert.equal(view.selected.profile.sid, undefined);
  assert.equal(view.selected.profile.jdbcUrl, 'jdbc:oracle:thin:@//127.0.0.1:1521/app.example.test');
  view = await dialog.dispatch({ action: 'test', password: 'ephemeral' });
  assert.equal(view.selected.test.ok, true);
  assert.equal(f.calls.run[0].credential.url, 'jdbc:oracle:thin:@//127.0.0.1:1521/app.example.test');
  await assert.rejects(dialog.dispatch({ action: 'edit', values: { jdbcUrl: 'jdbc:oracle:thin:@evil' } }), /unsupported/);
  await dialog.dispatch({ action: 'cancel' });
});
