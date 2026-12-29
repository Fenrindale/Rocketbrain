'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { firebirdProfile, firebirdJdbcUrl } = require('../src/db/firebird-jdbc-route');
const { createFirebirdDialogAdapter, driverClass, storageKey } =
  require('../src/db/firebird-dialog-adapter');
const { createDataSourceDialogSession } = require('../src/db/data-source-dialog-session');
const { providers } = require('../src/db/data-source-provider-catalog');

const jar = path.join(os.tmpdir(), 'jaybird-full-test.jar');
const profile = () => ({ id: randomUUID(), name: 'Firebird fixture', host: '127.0.0.1',
  port: 3050, database: 'fixture', user: 'SYSDBA', jar, connectionType: 'default' });
const state = () => {
  const values = new Map();
  return { values, get: key => values.get(key),
    async update(key, value) { values.set(key, structuredClone(value)); } };
};
const observed = { catalog: '', schema: '', name: 'EVENTS', kind: 'TABLE' };

test('Firebird is a Basic central provider with a credential-free TCP endpoint', () => {
  assert.equal(providers.length, 51);
  const provider = providers.find(row => row.name === 'Firebird');
  assert.equal(provider.referenceTier, 'basic');
  assert.equal(provider.dialogAdapter, 'firebird');
  assert.equal(firebirdJdbcUrl(profile()), 'jdbc:firebird://127.0.0.1:3050/fixture');
  assert.equal(firebirdJdbcUrl({ ...profile(), database: 'C:/db/sample.fdb' }),
    'jdbc:firebird://127.0.0.1:3050/C:/db/sample.fdb');
  // The names the server of Firebird 5.0.4 opened through Jaybird 6.0.7, as they were written.
  for (const database of ['My Shop', 'SHOP', '상점', '한글 상점', 'D:/data/My Shop 2.fdb', 'D:\\data\\old shop.gdb', '/srv/data/한글 상점', 'shop #1 @ 100%'])
    assert.equal(firebirdJdbcUrl({ ...profile(), database }), 'jdbc:firebird://127.0.0.1:3050/' + database);
  for (const database of ['fixture?user=evil', 'fixture;user=evil', ' fixture', 'fixture ', 'other:fixture', 'other/3051:fixture', 'two\nlines', '\ud800'])
    assert.throws(() => firebirdProfile({ ...profile(), database }), /database as an alias or as its full path/);
  assert.equal(firebirdProfile({ ...profile(), host: 'BUILD_PC' }).host, 'build_pc');
  assert.throws(() => firebirdProfile({ ...profile(), host: 'host/escape' }), /host/);
  assert.throws(() => firebirdProfile({ ...profile(), connectionType: 'url-only' }), /host/);
});

test('Firebird Test is transient; Apply stores only profile and exact JAR; stale targets cannot run', async () => {
  const storage = state(), calls = [];
  const inspect = async (file, requested) => ({ jar: file, driverClass: requested,
    sha256: 'a'.repeat(64), classpathFingerprint: 'b'.repeat(64), size: 123, libraries: [] });
  const run = async request => {
    calls.push(request);
    if (request.operation === 'catalog') return { connection: { product: 'Firebird', version: '5.0.4',
      catalog: '' }, objects: [observed], truncated: false };
    if (request.operation === 'describe') return { columns: [{ name: 'ID', typeName: 'INTEGER' }] };
    return { columns: [{ name: 'ID' }], rows: [['1']], truncated: false };
  };
  const adapter = createFirebirdDialogAdapter({ state: storage, getJavaHome: () => os.tmpdir(),
    inspect, run, approve: async () => true, approveSource: async () => true });
  const draft = profile();
  assert.equal((await adapter.test({ profile: draft, password: 'transient' })).serverVersion, '5.0.4');
  assert.deepEqual(adapter.list(), []);
  const saved = await adapter.save({ profile: draft });
  assert.equal(JSON.stringify(storage.values.get(storageKey)).includes('transient'), false);
  assert.equal(storage.values.get(storageKey).profiles[0].approved.driverClass, driverClass);
  const opened = await adapter.openSaved({ id: saved.id, revision: saved.revision, password: 'transient' });
  assert.equal(opened.objects[0].name, 'EVENTS');
  const target = { profileId: saved.id, revision: saved.revision,
    connectionId: opened.connectionId, objectIndex: 0, object: opened.objects[0] };
  assert.equal((await adapter.describeObject(target)).columns[0].name, 'ID');
  assert.equal((await adapter.objectRequest(target).load()).rows[0][0], '1');
  const route = { id: opened.profileId, revision: opened.revision };
  assert.equal(adapter.consoleRoute(route).credential.url, firebirdJdbcUrl(draft));
  assert.ok(calls.every(call => call.profile.driverClass === driverClass));
  assert.ok(calls.filter(call => call.operation === 'query').every(call => call.credential.url === firebirdJdbcUrl(draft)));
  adapter.closeSaved();
  assert.throws(() => adapter.consoleRoute(route), /Connect to the Firebird/);
  assert.throws(() => adapter.objectRequest(target), /connection changed/);
  adapter.dispose();
});

test('a delayed older Connect cannot replace the newest Firebird source or revive a disconnect', async () => {
  const storage = state(), requests = new Map(), sourceWarnings = [];
  const inspect = async (file, requested) => ({ jar: file, driverClass: requested,
    sha256: 'a'.repeat(64), classpathFingerprint: 'b'.repeat(64), size: 123, libraries: [] });
  let arrived, needed = 1;
  let arrivals = new Promise(resolve => { arrived = resolve; });
  const run = ({ credential }) => new Promise(resolve => {
    requests.set(credential.url, resolve);
    if (requests.size === needed) arrived();
  });
  const adapter = createFirebirdDialogAdapter({ state: storage, getJavaHome: () => os.tmpdir(),
    inspect, run, approve: async () => true,
    approveSource: async source => { sourceWarnings.push(source.warning); return true; } });
  const a = profile(), b = { ...profile(), name: 'Other Firebird', database: 'other' };
  const savedA = await adapter.save({ profile: a });
  const savedB = await adapter.save({ profile: b });
  const openA = adapter.openSaved({ id: savedA.id, revision: savedA.revision, password: 'A' });
  await arrivals;
  needed = 2;
  arrivals = new Promise(resolve => { arrived = resolve; });
  const openB = adapter.openSaved({ id: savedB.id, revision: savedB.revision, password: 'B' });
  await arrivals;
  assert.equal(requests.size, 2);
  const catalog = { connection: { product: 'Firebird', version: '5.0.4' },
    objects: [observed], truncated: false };
  requests.get(firebirdJdbcUrl(b))(catalog);
  const openedB = await openB;
  requests.get(firebirdJdbcUrl(a))(catalog);
  const openedA = await openA;
  assert.equal(adapter.session(savedA.id).connectionId, openedA.connectionId);
  assert.notEqual(openedA.connectionId, openedB.connectionId);
  assert.equal(adapter.session().profileId, savedB.id);
  assert.equal(adapter.session().connectionId, openedB.connectionId);
  assert.ok(sourceWarnings.every(warning =>
    warning.includes('No verified TLS or SSH') && warning.includes('do not assume this connection is encrypted') &&
    warning.includes('least-privilege database account')));

  requests.clear();
  needed = 1;
  arrivals = new Promise(resolve => { arrived = resolve; });
  const reconnectA = adapter.openSaved({ id: savedA.id, revision: savedA.revision, password: 'A' });
  await arrivals;
  adapter.closeSaved(savedA.id);
  requests.get(firebirdJdbcUrl(a))(catalog);
  await assert.rejects(reconnectA, { code: 'ROCKETBRAIN_JDBC_CANCELLED' });
  assert.equal(adapter.session(savedA.id), null);
  assert.equal(adapter.session().connectionId, openedB.connectionId);
  adapter.closeSaved(savedB.id);
  assert.equal(adapter.session(), null);
  adapter.dispose();
});

test('Firebird central dialog Test, Apply, Cancel and reopen preserve provider identity', async () => {
  const rows = new Map();
  const mysql = { list: () => [], test() { assert.fail('MySQL backend must not run'); },
    save() { assert.fail('MySQL backend must not run'); }, remove() { assert.fail('MySQL backend must not run'); } };
  const adapter = { list: () => [...rows.values()].map(row => structuredClone(row)),
    normalize: firebirdProfile,
    async test({ profile: candidate }) { return { database: candidate.database, serverVersion: '5.0.4' }; },
    async save({ profile: candidate, rememberPassword }) {
      assert.equal(rememberPassword, false);
      const saved = { id: candidate.id, profile: firebirdProfile(candidate), revision: randomUUID(),
        engine: 'firebird', hasSavedPassword: false };
      rows.set(saved.id, saved);
      return structuredClone(saved);
    },
    async remove() { assert.fail('No removal requested'); } };
  const dialog = createDataSourceDialogSession(mysql, { engine: 'Firebird', firebirdAdapter: adapter });
  let view = dialog.snapshot();
  assert.equal(view.selected.engine, 'firebird');
  assert.equal(view.selected.profile.port, 3050);
  view = await dialog.dispatch({ action: 'edit', values: { database: 'fixture', jar } });
  assert.equal(view.selected.profile.jdbcUrl, 'jdbc:firebird://localhost:3050/fixture');
  view = await dialog.dispatch({ action: 'test', password: 'transient' });
  assert.equal(view.selected.test.ok, true);
  assert.equal(rows.size, 0);
  view = await dialog.dispatch({ action: 'apply' });
  assert.equal(rows.size, 1);
  const id = [...rows.keys()][0];
  await dialog.dispatch({ action: 'edit', values: { name: 'Discarded' } });
  assert.deepEqual(await dialog.dispatch({ action: 'cancel' }), { closed: true, applied: true });
  const reopened = createDataSourceDialogSession(mysql, { selectedId: id, firebirdAdapter: adapter });
  assert.equal(reopened.snapshot().selected.engine, 'firebird');
  assert.equal(reopened.snapshot().selected.profile.name, 'New Firebird Data Source');
  reopened.dispose();
});
