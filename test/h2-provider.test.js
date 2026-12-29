'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');
const os = require('node:os');
const { randomUUID } = require('node:crypto');
const { h2Profile, h2JdbcUrl, h2Host } = require('../src/db/h2-jdbc-route');
const { createH2DialogAdapter, storageKey, driverClass } = require('../src/db/h2-dialog-adapter');
const { consoleUrl } = require('../src/db/live/jdbc-source');
const { createH2ProfileTree } = require('../src/db/engine-trees');
const { createDataSourceDialogSession } = require('../src/db/data-source-dialog-session');
const { rowsBelow } = require('./helpers/tree-rows');

const jar = path.resolve('test', 'fixtures', 'approved-h2.jar');
const makeProfile = () => ({ id: randomUUID(), name: 'H2 local', user: 'sa', jar,
  connectionType: 'remote', host: '127.0.0.1', port: 9092, database: 'fixture' });

test('a slow catalog cannot win over a later refresh or replace a connection opened in the meantime', async t => {
  const { createEngineSessions } = require('../src/db/engine-sessions');
  const { createConnectionAttempts } = require('../src/db/connection-attempts');
  const reads = [], row = { id: randomUUID(), revision: randomUUID() };
  const sessions = createEngineSessions({ attempts: createConnectionAttempts('H2'), trusted() {}, stored: () => [row], changed() {},
    read() { const wait = Promise.withResolvers(); reads.push(wait); return wait.promise; },
    project: name => ({ objects: [{ name }] }) });
  t.after(() => sessions.dispose());
  const open = name => sessions.connect(row.id, (_signal, turn) => sessions.put({ ...row, turn }, name));
  const refresh = () => sessions.commands.refreshCatalog(row.id, sessions.commands.status(row.id).connectionId);
  await open('first');
  const first = refresh(), second = refresh();
  reads[0].resolve('too early');
  assert.equal(await first, undefined);
  reads[1].resolve('newest');
  assert.ok(await second);
  assert.equal(sessions.session(row.id).objects[0].name, 'newest');
  const late = refresh();
  await open('reconnected');
  reads[2].resolve('too late');
  assert.equal(await late, undefined);
  assert.equal(sessions.session(row.id).objects[0].name, 'reconnected');
});

test('an H2 server on another computer is reached by name or address, and its database is not opened as read-only for the others', () => {
  const remote = { ...makeProfile(), host: 'DB.example.org', database: '~/shop/Orders 2026' };
  assert.equal(h2JdbcUrl(remote), 'jdbc:h2:tcp://db.example.org:9092/~/shop/Orders 2026;IFEXISTS=TRUE');
  assert.equal(h2JdbcUrl({ ...remote, host: '2001:db8::7', database: 'mem:books' }), 'jdbc:h2:tcp://[2001:db8::7]:9092/mem:books;IFEXISTS=TRUE');
  const only = { ...remote, connectionType: 'url-only', jdbcUrl: 'jdbc:h2:tcp://db.example.org:9092/~/books;IFEXISTS=TRUE' };
  assert.equal(h2JdbcUrl(only), only.jdbcUrl);
  assert.equal(h2Host(only), 'db.example.org');
  assert.equal(h2Host(remote), 'DB.example.org');
  // A server on this computer keeps the option that it always had.
  assert.throws(() => h2Profile({ ...only, jdbcUrl: 'jdbc:h2:tcp://localhost:9092/books;IFEXISTS=TRUE' }), /ACCESS_MODE_DATA=r/);
  for (const host of ['', 'db.example.org/x', 'db:1', 'a b', 'user@db', 'db;INIT=RUNSCRIPT', 'fe80::1%eth0']) assert.throws(() => h2Profile({ ...remote, host }), /host and port of an H2 server/, host);
  for (const database of ['', 'a;INIT=RUNSCRIPT FROM \'x\'', '../secret', 'a/../b', '~', 'a\\b', 'a?b', 'a:b', 'books ']) {
    assert.throws(() => h2Profile({ ...remote, database }), /as the server knows it/, database);
  }
  for (const url of ['jdbc:h2:tcp://db.example.org:9092/books;IFEXISTS=TRUE;INIT=RUNSCRIPT FROM \'http://x\'', 'jdbc:h2:tcp://db.example.org:9092/books',
    'jdbc:h2:tcp://db.example.org:9092/books;IFEXISTS=TRUE;PASSWORD=x', 'jdbc:h2:tcp://db.example.org:9092/books;IFEXISTS=TRUE;TRACE_LEVEL_FILE=3',
    'jdbc:h2:tcp://db.example.org:99999/books;IFEXISTS=TRUE']) assert.throws(() => h2Profile({ ...only, jdbcUrl: url }), { code: 'ROCKETBRAIN_H2_ROUTE' }, url);
});

test('connecting to an H2 server on another computer says first that others can read the connection', async () => {
  const asked = [], make = () => { const { values } = fixture(); return createH2DialogAdapter({ state: { get: key => values.get(key), async update(key, value) { values.set(key, value); } },
    getJavaHome: () => path.resolve('test', 'fixtures', 'jdk'), approve: async () => true, approveSource: async source => { asked.push(source.warning); return false; },
    inspect: async file => ({ jar: file, driverClass, sha256: 'a'.repeat(64), size: 1000, libraries: [], classpathFingerprint: 'b'.repeat(64) }),
    run: async () => assert.fail('connected without the approval') }); };
  const only = { ...makeProfile(), connectionType: 'url-only', jdbcUrl: 'jdbc:h2:tcp://db.example.org:9092/books;IFEXISTS=TRUE' };
  for (const profile of [{ ...makeProfile(), host: 'db.example.org' }, only, makeProfile()]) await assert.rejects(make().test({ profile, password: '' }), /cancelled/);
  assert.match(asked[0], /Java aliases.*not encrypted: others in the network can read what goes to db\.example\.org/u);
  assert.equal(asked[1], asked[0]);
  assert.doesNotMatch(asked[2], /encrypted/u);
});

function fixture() {
  const values = new Map(), calls = [];
  const state = { get: key => values.get(key), async update(key, value) { values.set(key, structuredClone(value)); } };
  let trusted = true, approvals = 0;
  const adapter = createH2DialogAdapter({ state, isTrusted: () => trusted,
    getJavaHome: () => path.resolve('test', 'fixtures', 'jdk'),
    inspect: async (file, name) => {
      assert.equal(file, jar); assert.equal(name, driverClass);
      return { jar: file, driverClass: name, sha256: 'a'.repeat(64), size: 1000,
        libraries: [], classpathFingerprint: 'b'.repeat(64) };
    },
    approve: async () => { approvals++; return true; },
    approveSource: async () => true,
    run: async request => {
      calls.push(structuredClone(request));
      if (request.operation === 'catalog') return { connection: {
        product: 'H2', version: '2.2.224', catalog: 'FIXTURE', schema: 'PUBLIC' },
        objects: [{ catalog: 'FIXTURE', schema: 'PUBLIC', name: 'EVENTS', kind: 'TABLE' }, { catalog: 'FIXTURE', schema: 'PUBLIC', name: 'LATE', kind: 'VIEW' },
          { catalog: 'FIXTURE', schema: 'INFORMATION_SCHEMA', name: 'USERS', kind: 'SYSTEM TABLE' }], truncated: false,
        routines: [{ name: 'EVENTS', type: 'FUNCTION' }, { name: 'POST', type: 'PROCEDURE' }], sequences: [{ name: 'NEXT_ID' }] };
      if (request.operation === 'describe') return { columns: [
        { name: 'ID', typeName: 'INTEGER', nullable: false }] };
      return { columns: [{ name: 'ID', typeName: 'INTEGER' }], rows: [['1']], truncated: false };
    } });
  const manager = { list: () => [], test() { assert.fail('MySQL backend called'); },
    save() { assert.fail('MySQL backend called'); }, remove() { assert.fail('MySQL backend called'); } };
  return { adapter, manager, values, calls, approvals: () => approvals,
    setTrusted(value) { trusted = value; } };
}

test('H2 route keeps three supported modes bounded and refuses ephemeral in-memory success', () => {
  const base = makeProfile();
  assert.equal(h2JdbcUrl(base), 'jdbc:h2:tcp://127.0.0.1:9092/fixture;IFEXISTS=TRUE;ACCESS_MODE_DATA=r');
  assert.equal(h2JdbcUrl({ ...base, connectionType: 'url-only',
    jdbcUrl: 'jdbc:h2:tcp://localhost:9092/fixture;IFEXISTS=TRUE;ACCESS_MODE_DATA=r' }),
    'jdbc:h2:tcp://localhost:9092/fixture;IFEXISTS=TRUE;ACCESS_MODE_DATA=r');
  const file = path.resolve('test', 'fixtures', 'fixture.mv.db');
  assert.equal(h2JdbcUrl({ ...base, connectionType: 'embedded', file }),
    'jdbc:h2:file:' + file.slice(0, -'.mv.db'.length) + ';IFEXISTS=TRUE;ACCESS_MODE_DATA=r');
  assert.throws(() => h2Profile({ ...base, connectionType: 'in-memory' }), /persistent JDBC worker/);
  assert.throws(() => h2Profile({ ...base, connectionType: 'url-only',
    jdbcUrl: 'jdbc:h2:mem:fixture' }), /URL only/);
  assert.throws(() => h2Profile({ ...base, connectionType: 'url-only',
    jdbcUrl: 'jdbc:h2:tcp://localhost:9092/fixture;INIT=RUNSCRIPT FROM /tmp/x' }), /side effects/);
  assert.throws(() => h2Profile({ ...base, connectionType: 'url-only',
    jdbcUrl: 'jdbc:h2:tcp://localhost:9092/fixture;PASSWORD=secret' }), /side effects/);
});

test('H2 central dialog Test, Apply, Cancel, reopen and the console route keep passwords transient', async () => {
  const f = fixture(), dialog = createDataSourceDialogSession(f.manager, { engine: 'H2', h2Adapter: f.adapter });
  let view = dialog.snapshot();
  assert.equal(view.selected.engine, 'h2');
  assert.equal(view.selected.profile.connectionType, 'remote');
  assert.equal(view.selected.profile.port, 9092);
  assert.equal(view.drivers.find(row => row.name === 'H2').dialogAdapter, 'h2');
  const { id: _id, ...values } = makeProfile();
  view = await dialog.dispatch({ action: 'edit', values });
  assert.equal(view.selected.profile.jdbcUrl, 'jdbc:h2:tcp://127.0.0.1:9092/fixture;IFEXISTS=TRUE;ACCESS_MODE_DATA=r');
  view = await dialog.dispatch({ action: 'test' });
  assert.equal(view.selected.test.ok, true, 'the untouched empty password field must Test');
  view = await dialog.dispatch({ action: 'test', password: 'one-time-secret' });
  assert.equal(view.selected.test.ok, true);
  assert.equal(f.adapter.list().length, 0);
  view = await dialog.dispatch({ action: 'apply' });
  assert.equal(view.problem, null);
  assert.equal(f.approvals(), 1);
  assert.equal(f.adapter.list().length, 1);
  assert.equal(JSON.stringify(f.values.get(storageKey)).includes('one-time-secret'), false);
  const saved = f.adapter.list()[0];
  const opened = await f.adapter.openSaved({ id: saved.id, revision: saved.revision, password: '' });
  assert.deepEqual(opened.objects.map(item => [item.name, item.kind]), [['EVENTS', 'TABLE'], ['LATE', 'VIEW']], 'views are listed too, tables of the system are not');
  const route = f.adapter.consoleRoute({ id: saved.id, revision: saved.revision });
  assert.equal(consoleUrl(route.credential.url), 'jdbc:h2:tcp://127.0.0.1:9092/fixture;IFEXISTS=TRUE', 'a console can write');
  assert.throws(() => f.adapter.consoleRoute({ id: saved.id, revision: randomUUID() }), /Connect to the H2/);
  assert.equal(f.calls.at(-1).credential.url, 'jdbc:h2:tcp://127.0.0.1:9092/fixture;IFEXISTS=TRUE;ACCESS_MODE_DATA=r');
  await dialog.dispatch({ action: 'edit', values: { name: 'Discarded' } });
  assert.deepEqual(await dialog.dispatch({ action: 'cancel' }), { closed: true, applied: true });
  assert.equal(f.adapter.list()[0].profile.name, 'H2 local');
  await assert.rejects(f.adapter.save({ profile: saved.profile, expectedRevision: 'stale' }), /changed/);
  f.setTrusted(false);
  await assert.rejects(f.adapter.test({ profile: saved.profile, password: '' }), /Trust the workspace/);
});

test('H2 Explorer uses saved source and observed table identity', async () => {
  const f = fixture(), saved = await f.adapter.save({ profile: makeProfile() });
  const vscode = { workspace: { isTrusted: true },
    TreeItemCollapsibleState: { None: 0, Collapsed: 1 },
    TreeItem: class { constructor(label, state) { this.label = label; this.collapsibleState = state; } },
    ThemeIcon: class { constructor(id) { this.id = id; } } };
  const tree = createH2ProfileTree(vscode, { adapter: f.adapter });
  const node = tree.getChildren()[0];
  assert.equal(node.kind, 'h2-profile');
  assert.equal(node.command.command, 'rocketbrain.h2.openSaved');
  assert.equal(tree.getChildren(node).length, 0);
  await f.adapter.openSaved({ id: saved.id, revision: saved.revision, password: '' });
  const active = tree.getChildren()[0], children = await rowsBelow(tree, active);
  assert.deepEqual(children.filter(child => child.kind === 'source-name').map(child => [child.label, child.elementKind, child.command, child.objectTarget]),
    [['EVENTS', 'routine', undefined, undefined], ['POST', 'routine', undefined, undefined], ['NEXT_ID', 'sequence', undefined, undefined]]);
  f.adapter.session().routines[0].name = 'changed';
  assert.equal(f.adapter.session().routines[0].name, 'EVENTS');
  assert.deepEqual(children.filter(child => child.kind === 'h2-object').map(child => [child.label, child.objectTarget.objectIndex]), [['EVENTS', 0], ['LATE', 1]]);
  assert.equal(children.find(child => child.kind === 'h2-object').label, 'EVENTS');
  const object = children.find(child => child.kind === 'h2-object');
  const request = f.adapter.objectRequest(object.objectTarget);
  const report = await request.load();
  assert.deepEqual(report.rows, [['1']]);
  assert.match(request.sql, /^SELECT \* FROM "PUBLIC"\."EVENTS"$/);
  f.adapter.closeSaved();
  assert.throws(() => f.adapter.objectRequest(object.objectTarget), /connection changed/);
});

test('H2 URL-only file requires a real file, which its consoles may change', async () => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-h2-'));
  const file = path.join(folder, 'fixture.mv.db');
  try {
    await fs.writeFile(file, 'first version');
    const values = new Map(), approvals = [];
    const state = { get: key => values.get(key), async update(key, value) { values.set(key, structuredClone(value)); } };
    const adapter = createH2DialogAdapter({ state, getJavaHome: () => path.resolve('test', 'fixtures', 'jdk'),
      inspect: async (jarPath, name) => ({ jar: jarPath, driverClass: name,
        sha256: 'a'.repeat(64), size: 1000, libraries: [], classpathFingerprint: 'b'.repeat(64) }),
      approve: async () => true, approveSource: async source => { approvals.push(source); return true; },
      run: async request => request.operation === 'catalog' ? { connection: {
        product: 'H2', version: '2.2.224', catalog: 'FIXTURE', schema: 'PUBLIC' },
        objects: [{ catalog: 'FIXTURE', schema: 'PUBLIC', name: 'EVENTS', kind: 'TABLE' }] } :
        { columns: [{ name: 'ID' }], rows: [['1']] } });
    const profile = { ...makeProfile(), connectionType: 'url-only',
      jdbcUrl: `JDBC:H2:FILE:${file.slice(0, -'.mv.db'.length)};IFEXISTS=TRUE;ACCESS_MODE_DATA=r` };
    await adapter.test({ profile });
    assert.equal(approvals.length, 1);
    assert.equal(approvals[0].file, await fs.realpath(file));
    const saved = await adapter.save({ profile });
    await adapter.openSaved({ id: saved.id, revision: saved.revision, password: '' });
    await fs.writeFile(file, 'changed by a statement');
    await adapter.openSaved({ id: saved.id, revision: saved.revision, password: '' });
    assert.equal(approvals.length, 1, 'the file was approved, whatever its consoles write to it');
    adapter.dispose();
  } finally { await fs.unlink(file); await fs.rmdir(folder); }
});

test('H2 accepts a regular file alias resolved to another spelling but rejects link components', async () => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-h2-alias-'));
  const file = path.join(folder, 'fixture.mv.db');
  const alias = path.join(folder, 'FIXTUR~1.MV.DB');
  let link = false, calls = 0;
  try {
    await fs.writeFile(file, 'regular database bytes');
    const fileSystem = {
      async lstat(candidate) {
        if (path.resolve(candidate) === alias) return { isSymbolicLink: () => link };
        return fs.lstat(candidate);
      },
      async realpath(candidate) {
        if (path.resolve(candidate) === alias) return file;
        return fs.realpath(candidate);
      },
      stat: fs.stat, open: fs.open
    };
    const adapter = createH2DialogAdapter({ state: { get: () => undefined, update: async () => {} },
      getJavaHome: () => path.resolve('test', 'fixtures', 'jdk'), fileSystem,
      inspect: async (jarPath, name) => ({ jar: jarPath, driverClass: name,
        sha256: 'a'.repeat(64), size: 1000, libraries: [], classpathFingerprint: 'b'.repeat(64) }),
      approve: async () => true, approveSource: async () => true,
      run: async () => { calls++; return { connection: { product: 'H2', version: '2.2.224' }, objects: [] }; } });
    const profile = { ...makeProfile(), connectionType: 'embedded', file: alias };
    assert.equal((await adapter.test({ profile })).serverVersion, '2.2.224');
    assert.equal(calls, 1);
    link = true;
    await assert.rejects(adapter.test({ profile }), /contains a link/);
    assert.equal(calls, 1, 'a link must fail before JDBC opens');
    adapter.dispose();
  } finally { await fs.unlink(file); await fs.rmdir(folder); }
});

test('H2 Explorer context actions are declared at the H2 profile and table', () => {
  const manifest = require('../package.json');
  const commands = new Set(manifest.contributes.commands.map(item => item.command));
  for (const name of ['rocketbrain.h2.openObject', 'rocketbrain.db.explorer.newConsole', 'rocketbrain.db.explorer.refresh', 'rocketbrain.db.explorer.disconnectSource',
    'rocketbrain.db.explorer.properties', 'rocketbrain.db.explorer.duplicateSource', 'rocketbrain.db.explorer.removeSource']) {
    assert.ok(commands.has(name), name);
    assert.ok(manifest.contributes.menus['view/item/context'].some(item => item.command === name &&
      /rocketbrain\.h2Object|\|h2\|/u.test(item.when)), name);
  }
});
