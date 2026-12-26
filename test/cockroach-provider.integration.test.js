'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createCockroachDialogAdapter } = require('../src/db/cockroach-dialog-adapter');
const { consoleQuery } = require('./support/live-console');
const { cockroachProfile, cockroachJdbcUrl } = require('../src/db/cockroach-jdbc-route');
const { createDataSourceDialogSession } = require('../src/db/data-source-dialog-session');
const { providerFor } = require('../src/db/data-source-provider-catalog');

const fixture = { java: process.env.ROCKETBRAIN_COCKROACH_JAVA_HOME,
  jar: process.env.ROCKETBRAIN_COCKROACH_JDBC_JAR,
  port: Number(process.env.ROCKETBRAIN_COCKROACH_PORT || 0) };

test('CockroachDB named provider uses a separate bounded JDBC contract', () => {
  assert.equal(providerFor('CockroachDB').dialogAdapter, 'cockroach');
  const base = { id: randomUUID(), name: 'Owned CockroachDB', host: '127.0.0.1',
    port: 26757, database: 'rb_owned_102', schema: 'public', user: 'root',
    jar: path.resolve('fixtures', 'postgresql.jar'), connectionType: 'default',
    authMode: 'no-auth', tlsMode: 'loopback' };
  const profile = cockroachProfile(base);
  assert.match(cockroachJdbcUrl(profile), /^jdbc:postgresql:\/\/127\.0\.0\.1:26757\/rb_owned_102\?/u);
  assert.throws(() => cockroachProfile({ ...base, host: 'example.com' }), /example\.com is another computer.*SSH\/SSL page/);
  assert.throws(() => cockroachProfile({ ...base, connectionType: 'url-only' }), /Only default/);
  assert.throws(() => cockroachProfile({ ...base, authMode: 'pgpass' }), /local PostgreSQL/);
  const far = { ...base, host: 'crdb.example.com', database: 'My-Shop', schema: 'Sales' }, ca = path.resolve('fixtures', 'ca.crt');
  assert.match(cockroachJdbcUrl({ ...far, tlsMode: 'disable' }), /^jdbc:postgresql:\/\/crdb\.example\.com:26757\/My-Shop\?currentSchema=%22Sales%22&sslmode=disable&/u);
  assert.match(cockroachJdbcUrl({ ...far, tlsMode: 'require' }), /sslmode=require&(?!.*sslfactory)/u);
  assert.match(cockroachJdbcUrl({ ...far, tlsMode: 'verify-full' }), /sslmode=verify-full&.*sslfactory=org\.postgresql\.ssl\.DefaultJavaSSLFactory/u);
  assert.match(cockroachJdbcUrl({ ...far, tlsMode: 'verify-ca', ca }), /sslmode=verify-ca&(?!.*sslfactory).*sslrootcert=/u);
  assert.match(cockroachJdbcUrl({ ...far, tlsMode: 'require', ca }), /sslmode=require&(?!.*ssl(?:factory|rootcert))/u);
  assert.equal(cockroachProfile({ ...far, tlsMode: 'require', ca }).ca, ca);
  for (const share of ['\\\\files\\ca.crt', '//files/ca.crt']) assert.throws(() => cockroachProfile({ ...far, tlsMode: 'verify-full', ca: share }), /whole path/);
  assert.throws(() => cockroachProfile({ ...far, tlsMode: 'verify-full', ca: 'ca.crt' }), /whole path/);
  assert.throws(() => cockroachProfile({ ...far, tlsMode: 'none' }), /SSH\/SSL page/);
});

test('a PostgreSQL wire endpoint must identify as CockroachDB before Test succeeds', async () => {
  const values = new Map(), jar = path.resolve('test', 'fixtures', 'pgjdbc.jar');
  const profile = { id: randomUUID(), name: 'Wrong product', host: '127.0.0.1',
    port: 26257, database: 'defaultdb', schema: 'public', user: 'root', jar,
    connectionType: 'default', authMode: 'no-auth', tlsMode: 'loopback' };
  let closed = false;
  const adapter = createCockroachDialogAdapter({
    state: { get: key => values.get(key), update: async (key, value) => values.set(key, value) },
    getJavaHome: () => path.resolve('test', 'jdk'), approve: async () => true,
    approveSource: async () => true,
    inspect: async () => ({ jar, driverClass: 'org.postgresql.Driver',
      sha256: 'a'.repeat(64), classpathFingerprint: 'b'.repeat(64), size: 1024,
      libraries: [] }),
    open: async () => ({ catalog: { connection: { product: 'PostgreSQL', version: '16.0',
      catalog: 'defaultdb', schema: 'public' }, objects: [] },
    run: async () => ({ rows: [['PostgreSQL 16.0']] }), close: async () => { closed = true; } })
  });
  await assert.rejects(adapter.test({ profile, password: '' }), /did not identify itself as CockroachDB/);
  assert.equal(closed, true);
  await adapter.dispose();
});

test('verified TLS source approval is tied to the root CA bytes, including changes during approval', async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-cockroach-ca-'));
  assert.equal(path.dirname(directory), os.tmpdir());
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const ca = path.join(directory, 'root.crt');
  fs.writeFileSync(ca, 'first owned root CA');
  const jar = path.resolve('test', 'fixtures', 'pgjdbc.jar');
  const profile = { id: randomUUID(), name: 'Owned TLS fixture', host: 'localhost',
    port: 26257, database: 'defaultdb', schema: 'public', user: 'root', jar,
    connectionType: 'default', authMode: 'no-auth', tlsMode: 'verify-full', ca };
  let approvals = 0, opens = 0, changeDuringApproval = false, source;
  const adapter = createCockroachDialogAdapter({
    state: { get: () => undefined, update: async () => {} },
    getJavaHome: () => path.resolve('test', 'jdk'), approve: async () => true,
    approveSource: async asked => {
      approvals++; source = asked;
      if (changeDuringApproval) fs.writeFileSync(ca, 'changed while approval was open');
      return true;
    },
    inspect: async () => ({ jar, driverClass: 'org.postgresql.Driver',
      sha256: 'a'.repeat(64), classpathFingerprint: 'b'.repeat(64), size: 1024, libraries: [] }),
    open: async () => {
      opens++;
      return { catalog: { connection: { product: 'PostgreSQL',
        catalog: 'defaultdb', schema: 'public' }, objects: [] },
        run: async () => ({ rows: [['CockroachDB fixture']] }), close: async () => {} };
    }
  });
  t.after(() => adapter.dispose());
  await adapter.test({ profile });
  assert.equal(approvals, 1);
  fs.writeFileSync(ca, 'second owned root CA');
  await adapter.test({ profile });
  assert.equal(approvals, 2, 'replacing a CA at the same path requires renewed approval');
  assert.equal(opens, 2);
  fs.writeFileSync(ca, 'third owned root CA');
  changeDuringApproval = true;
  await assert.rejects(adapter.test({ profile }), /changed during approval/);
  assert.equal(approvals, 3);
  assert.equal(opens, 2, 'a CA changed during approval cannot reach the JDBC connector');
  changeDuringApproval = false;
  fs.rmSync(ca);
  await assert.rejects(adapter.test({ profile }));
  assert.equal(opens, 2);
  await adapter.test({ profile: { ...profile, tlsMode: 'require' } });
  assert.equal(opens, 3, 'Require does not read the CA file that stays in its field');
  assert.equal(source.ca, undefined, 'and does not say that it checks with it');
});

test('concurrent CockroachDB opens, close and disposal retain exactly one owned JDBC session', async () => {
  const values = new Map(), closed = [];
  const jar = path.resolve('test', 'fixtures', 'pgjdbc.jar');
  const profile = { id: randomUUID(), name: 'Concurrent source', host: '127.0.0.1',
    port: 26257, database: 'defaultdb', schema: 'public', user: 'root', jar,
    connectionType: 'default', authMode: 'no-auth', tlsMode: 'loopback' };
  let made = 0;
  const adapter = createCockroachDialogAdapter({
    state: { get: key => values.get(key), update: async (key, value) => values.set(key, value) },
    getJavaHome: () => path.resolve('test', 'jdk'), approve: async () => true,
    approveSource: async () => true,
    inspect: async () => ({ jar, driverClass: 'org.postgresql.Driver',
      sha256: 'a'.repeat(64), classpathFingerprint: 'b'.repeat(64), size: 1024, libraries: [] }),
    open: async () => {
      const number = ++made;
      await new Promise(resolve => setTimeout(resolve, number === 1 ? 25 : 5));
      return { catalog: { connection: { product: 'PostgreSQL',
        catalog: 'defaultdb', schema: 'public' }, objects: [] },
      run: async () => ({ rows: [['CockroachDB fixture']] }),
      close: async () => { closed.push(number); } };
    }
  });
  try {
    const saved = await adapter.save({ profile, rememberPassword: false });
    const target = { id: saved.id, revision: saved.revision };
    const [first, second] = await Promise.all([adapter.openSaved(target), adapter.openSaved(target)]);
    assert.equal(made, 2);
    assert.deepEqual(closed, [1], 'the first connection closes before the second takes ownership');
    assert.equal(adapter.session().connectionId, second.connectionId);
    assert.notEqual(first.connectionId, second.connectionId);
    const closing = adapter.closeSaved();
    const third = adapter.openSaved(target);
    await closing;
    const last = await third;
    assert.deepEqual(closed, [1, 2], 'close cannot detach a newer queued connection');
    assert.equal(adapter.session().connectionId, last.connectionId);
  } finally { await adapter.dispose(); }
  assert.deepEqual(closed, [1, 2, 3], 'disposal closes the final owned connection');
});

test('disposal waits for a CockroachDB connection in flight and closes it once', async () => {
  const values = new Map(), closed = [];
  const jar = path.resolve('test', 'fixtures', 'pgjdbc.jar');
  const profile = { id: randomUUID(), name: 'Disposal source', host: '127.0.0.1',
    port: 26257, database: 'defaultdb', schema: 'public', user: 'root', jar,
    connectionType: 'default', authMode: 'no-auth', tlsMode: 'loopback' };
  let started, release;
  const entered = new Promise(resolve => { started = resolve; });
  const gate = new Promise(resolve => { release = resolve; });
  const adapter = createCockroachDialogAdapter({
    state: { get: key => values.get(key), update: async (key, value) => values.set(key, value) },
    getJavaHome: () => path.resolve('test', 'jdk'), approve: async () => true,
    approveSource: async () => true,
    inspect: async () => ({ jar, driverClass: 'org.postgresql.Driver',
      sha256: 'a'.repeat(64), classpathFingerprint: 'b'.repeat(64), size: 1024, libraries: [] }),
    open: async () => {
      started();
      await gate;
      return { catalog: { connection: { product: 'PostgreSQL',
        catalog: 'defaultdb', schema: 'public' }, objects: [] },
      run: async () => ({ rows: [['CockroachDB fixture']] }),
      close: async () => { closed.push(1); } };
    }
  });
  const saved = await adapter.save({ profile, rememberPassword: false });
  const opening = adapter.openSaved({ id: saved.id, revision: saved.revision });
  await entered;
  const disposal = adapter.dispose();
  release();
  await assert.rejects(opening, { code: 'ROCKETBRAIN_JDBC_CANCELLED' });
  await disposal;
  assert.deepEqual(closed, [1]);
});

test('central Add, Test, Apply, Explorer and SQL read owned CockroachDB',
  { skip: !fixture.java || !fixture.jar || !fixture.port, timeout: 90000 }, async t => {
    const values = new Map();
    const state = { get: key => values.get(key), update: async (key, value) => values.set(key, value) };
    let adapter, dialog;
    t.after(async () => { dialog?.dispose(); if (adapter) await adapter.dispose(); });
    adapter = createCockroachDialogAdapter({ state, getJavaHome: () => fixture.java,
      approve: async () => true, approveSource: async () => true });
    const manager = { list: () => [], test: async () => {}, save: async () => {}, remove: async () => {} };
    dialog = createDataSourceDialogSession(manager, { engine: 'CockroachDB', cockroachAdapter: adapter });
    let snapshot = await dialog.dispatch({ action: 'edit', values: {
      port: fixture.port, jar: fixture.jar, database: 'rb_owned_102' } });
    assert.equal(snapshot.selected.engine, 'cockroach');
    snapshot = await dialog.dispatch({ action: 'test', password: '' });
    assert.equal(snapshot.selected.test?.ok, true, JSON.stringify({ test: snapshot.selected.test,
      problem: snapshot.problem, problems: snapshot.selected.problems }));
    snapshot = await dialog.dispatch({ action: 'apply' });
    assert.equal(snapshot.problem, null);
    const saved = adapter.list()[0];
    assert.ok(saved);
    const opened = await adapter.openSaved({ id: saved.id, revision: saved.revision, password: '' });
    const index = opened.objects.findIndex(object => object.name === 'sample');
    assert.ok(index >= 0, JSON.stringify(opened.objects));
    const target = { profileId: saved.id, revision: saved.revision,
      connectionId: opened.connectionId, objectIndex: index, object: opened.objects[index] };
    const request = adapter.objectRequest(target);
    assert.deepEqual((await request.load()).rows, [['1', 'alpha'], ['2', 'beta']]);
    assert.ok((await adapter.describeObject(target)).columns.some(column => column.name === 'id'));
    assert.deepEqual((await consoleQuery(adapter, 'cockroach', opened, 'SELECT id, label FROM public.sample ORDER BY id', { javaHome: fixture.java })).rows,
    [['1', 'alpha'], ['2', 'beta']]);
    await adapter.closeSaved();
    assert.throws(() => adapter.consoleRoute({ id: opened.profileId, revision: opened.revision }), /Connect to the/);
  });
