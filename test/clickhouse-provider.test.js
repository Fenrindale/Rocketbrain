'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { clickhouseProfile, clickhouseJdbcUrl } = require('../src/db/clickhouse-jdbc-route');
const { createClickHouseDialogAdapter, driverClass, storageKey } =
  require('../src/db/clickhouse-dialog-adapter');
const { createDataSourceDialogSession } = require('../src/db/data-source-dialog-session');
const { providers } = require('../src/db/data-source-provider-catalog');

const jar = path.join(os.tmpdir(), 'clickhouse-jdbc-all-dependencies.jar');
const profile = () => ({ id: randomUUID(), name: 'ClickHouse fixture', host: '127.0.0.1',
  port: 8123, database: 'fixture', user: 'default', jar, connectionType: 'default' });
function state() {
  const values = new Map();
  return { values, get: key => values.get(key),
    async update(key, value) { values.set(key, structuredClone(value)); } };
}
const object = { catalog: 'fixture', schema: '', name: 'events', kind: 'TABLE' };
const approved = async (file, requested) => ({ jar: file, driverClass: requested,
  sha256: 'a'.repeat(64), classpathFingerprint: 'b'.repeat(64), size: 123, libraries: [] });

test('ClickHouse central source creates a bounded HTTP JDBC URL without credentials', () => {
  const provider = providers.find(row => row.name === 'ClickHouse');
  assert.equal(provider.dialogAdapter, 'clickhouse');
  assert.equal(clickhouseJdbcUrl(profile()), 'jdbc:clickhouse://127.0.0.1:8123/fixture');
  assert.equal(clickhouseProfile(profile()).authMode, 'user-password');
  assert.equal(clickhouseProfile({ ...profile(), user: '', authMode: 'no-auth' }).user, '');
  assert.equal(clickhouseJdbcUrl({ ...profile(), host: 'build_pc', database: 'my-shop' }), 'jdbc:clickhouse://build_pc:8123/my-shop');
  assert.equal(clickhouseJdbcUrl({ ...profile(), database: '한글 "상점"' }), 'jdbc:clickhouse://127.0.0.1:8123/' + encodeURIComponent('한글 "상점"'));
  for (const database of ['a?b', 'a#b', 'a;b', 'a&b', 'a=b', 'a%20b', 'a/b', 'a\\b', ' a', 'a ', '..', 'two\nlines', '\ud800'])
    assert.throws(() => clickhouseProfile({ ...profile(), database }), /database by its name/);
  for (const change of [
    { database: 'fixture?password=leak' }, { host: 'host/escape' },
    { connectionType: 'url-only' }, { port: 70000 },
    { user: '', authMode: 'user-password' }, { user: 'default', authMode: 'no-auth' },
    { authMode: 'unsupported' }
  ]) assert.throws(() => clickhouseProfile({ ...profile(), ...change }));
});

test('No auth Test, Apply and reconnect retain the mode without user or password', async () => {
  const storage = state(), calls = [];
  const run = async request => {
    calls.push(request);
    if (request.operation === 'catalog') return {
      connection: { product: 'ClickHouse', catalog: 'fixture', version: '25.1' },
      objects: [object], truncated: false
    };
    return { columns: [{ name: 'currentDatabase()' }], rows: [['fixture']], truncated: false };
  };
  const create = () => createClickHouseDialogAdapter({ state: storage,
    getJavaHome: () => os.tmpdir(), inspect: approved, run,
    approve: async () => true, approveSource: async () => true });
  const anonymous = { ...profile(), user: '', authMode: 'no-auth' };
  const first = create();
  assert.equal((await first.test({ profile: anonymous })).database, 'fixture');
  await assert.rejects(first.test({ profile: anonymous, password: 'unexpected' }), /No auth/);
  assert.deepEqual(first.list(), []);
  const saved = await first.save({ profile: anonymous });
  assert.equal(storage.values.get(storageKey).profiles[0].authMode, 'no-auth');
  assert.equal(storage.values.get(storageKey).profiles[0].user, '');
  assert.equal(JSON.stringify(storage.values.get(storageKey)).includes('password'), false);
  first.dispose();
  const reopened = create();
  assert.equal(reopened.list()[0].profile.authMode, 'no-auth');
  assert.equal((await reopened.openSaved({ id: saved.id, revision: saved.revision })).connection.product,
    'ClickHouse');
  assert.ok(calls.every(call => call.credential.authMode === 'no-auth' &&
    call.credential.user === '' && call.credential.password === ''));
  reopened.dispose();
});

test('Test and Apply keep passwords transient; Connect verifies database and staleness', async () => {
  const storage = state(), calls = [], warnings = [];
  const run = async request => {
    calls.push(request);
    if (request.operation === 'catalog') return {
      connection: { product: 'ClickHouse', catalog: 'fixture', version: '25.1' },
      objects: [object, { ...object, catalog: 'other', schema: 'fixture', name: 'private' }], truncated: false
    };
    if (request.operation === 'describe') return { columns: [{ name: 'id', typeName: 'UInt64' }] };
    if (request.sql === 'SELECT currentDatabase()')
      return { columns: [{ name: 'currentDatabase()' }], rows: [['fixture']], truncated: false };
    return { columns: [{ name: 'id' }], rows: [['1']], truncated: false };
  };
  const adapter = createClickHouseDialogAdapter({
    state: storage, getJavaHome: () => os.tmpdir(), inspect: approved, run,
    approve: async () => true, approveSource: async source => { warnings.push(source); return true; }
  });
  const draft = profile();
  assert.equal((await adapter.test({ profile: draft, password: 'temporary' })).database, 'fixture');
  assert.deepEqual(adapter.list(), []);
  const saved = await adapter.save({ profile: draft });
  assert.equal(storage.values.get(storageKey).profiles[0].approved.driverClass, driverClass);
  assert.equal(JSON.stringify(storage.values.get(storageKey)).includes('temporary'), false);
  const opened = await adapter.openSaved({ id: saved.id, revision: saved.revision, password: '' });
  assert.deepEqual(opened.objects.map(row => row.name), ['events']);
  const target = { profileId: saved.id, revision: saved.revision,
    connectionId: opened.connectionId, objectIndex: 0, object: opened.objects[0] };
  assert.equal((await adapter.objectRequest(target).load()).rows[0][0], '1');
  const route = { id: opened.profileId, revision: opened.revision };
  assert.match(adapter.consoleRoute(route).credential.url, /^jdbc:clickhouse:/);
  assert.ok(calls.every(call => call.profile.driverClass === driverClass));
  assert.ok(warnings[0].warning.includes('can invoke server-side code'));
  adapter.closeSaved();
  assert.throws(() => adapter.consoleRoute(route), /Connect to the ClickHouse/);
  adapter.dispose();
});

test('a database other than the requested one is rejected', async () => {
  const adapter = createClickHouseDialogAdapter({
    state: state(), getJavaHome: () => os.tmpdir(), inspect: approved,
    approve: async () => true, approveSource: async () => true,
    run: async request => request.operation === 'catalog'
      ? { connection: { product: 'ClickHouse' }, objects: [object], truncated: false }
      : { columns: [{ name: 'currentDatabase()' }], rows: [['wrong']], truncated: false }
  });
  await assert.rejects(adapter.test({ profile: profile(), password: '' }), /requested database/);
  adapter.dispose();
});

test('central Test, Apply, Cancel, and reopen preserve ClickHouse source identity', async () => {
  const rows = new Map();
  const mysql = { list: () => [], test() { assert.fail('MySQL backend called'); },
    save() { assert.fail('MySQL backend called'); },
    remove() { assert.fail('MySQL backend called'); } };
  const adapter = {
    list: () => [...rows.values()].map(row => structuredClone(row)),
    normalize: clickhouseProfile,
    async test({ profile: candidate, password }) {
      assert.equal(password, candidate.authMode === 'no-auth' ? undefined : '');
      return { database: candidate.database, serverVersion: '25.1' };
    },
    async save({ profile: candidate, rememberPassword }) {
      assert.equal(rememberPassword, false);
      const row = { id: candidate.id, profile: clickhouseProfile(candidate), revision: randomUUID(),
        engine: 'clickhouse', hasSavedPassword: false };
      rows.set(row.id, row); return structuredClone(row);
    }
  };
  const dialog = createDataSourceDialogSession(mysql, { engine: 'ClickHouse', clickhouseAdapter: adapter });
  assert.equal(dialog.snapshot().selected.profile.port, 8123);
  let view = await dialog.dispatch({ action: 'edit', values: { database: 'fixture', jar } });
  assert.equal(view.selected.profile.jdbcUrl, 'jdbc:clickhouse://localhost:8123/fixture');
  view = await dialog.dispatch({ action: 'test', password: '' });
  assert.equal(view.selected.test.ok, true);
  assert.equal(rows.size, 0);
  await dialog.dispatch({ action: 'apply' });
  const id = [...rows.keys()][0];
  await dialog.dispatch({ action: 'edit', values: { name: 'discarded' } });
  assert.deepEqual(await dialog.dispatch({ action: 'cancel' }), { closed: true, applied: true });
  const reopened = createDataSourceDialogSession(mysql, { selectedId: id, clickhouseAdapter: adapter });
  assert.equal(reopened.snapshot().selected.engine, 'clickhouse');
  assert.equal(reopened.snapshot().selected.profile.name, 'New ClickHouse Data Source');
  reopened.dispose();

  const anonymous = createDataSourceDialogSession(mysql, { engine: 'ClickHouse', clickhouseAdapter: adapter });
  view = await anonymous.dispatch({ action: 'edit', values: {
    database: 'fixture', jar, authMode: 'no-auth' } });
  assert.equal(view.selected.profile.authMode, 'no-auth');
  assert.equal(view.selected.profile.user, '');
  view = await anonymous.dispatch({ action: 'test' });
  assert.equal(view.selected.test.ok, true);
  await anonymous.dispatch({ action: 'apply' });
  const anonymousId = [...rows.keys()].find(key => key !== id);
  const anonymousReopen = createDataSourceDialogSession(mysql,
    { selectedId: anonymousId, clickhouseAdapter: adapter });
  assert.equal(anonymousReopen.snapshot().selected.profile.authMode, 'no-auth');
  assert.equal(anonymousReopen.snapshot().selected.profile.user, '');
  view = await anonymousReopen.dispatch({ action: 'edit', values: { authMode: 'user-password' } });
  assert.equal(view.selected.profile.user, 'default');
  view = await anonymousReopen.dispatch({ action: 'test', password: '' });
  assert.equal(view.selected.test.ok, true);
  await anonymousReopen.dispatch({ action: 'apply' });
  const restored = createDataSourceDialogSession(mysql,
    { selectedId: anonymousId, clickhouseAdapter: adapter });
  assert.equal(restored.snapshot().selected.profile.authMode, 'user-password');
  restored.dispose();
});
