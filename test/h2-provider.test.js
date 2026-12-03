'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');
const os = require('node:os');
const { randomUUID } = require('node:crypto');
const { h2Profile, h2JdbcUrl } = require('../src/db/h2-jdbc-route');
const { createH2DialogAdapter, validateH2Select, storageKey, driverClass } = require('../src/db/h2-dialog-adapter');
const { createH2ProfileTree } = require('../src/db/h2-profile-tree');
const { createDataSourceDialogSession } = require('../src/db/data-source-dialog-session');

const jar = path.resolve('test', 'fixtures', 'approved-h2.jar');
const makeProfile = () => ({ id: randomUUID(), name: 'H2 local', user: 'sa', jar,
  connectionType: 'remote', host: '127.0.0.1', port: 9092, database: 'fixture' });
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
        objects: [{ catalog: 'FIXTURE', schema: 'PUBLIC', name: 'EVENTS', kind: 'TABLE' }], truncated: false };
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
  assert.throws(() => h2Profile({ ...base, connectionType: 'remote', host: 'db.example.org' }), /loopback/);
  assert.throws(() => h2Profile({ ...base, connectionType: 'url-only',
    jdbcUrl: 'jdbc:h2:mem:fixture' }), /URL only/);
  assert.throws(() => h2Profile({ ...base, connectionType: 'url-only',
    jdbcUrl: 'jdbc:h2:tcp://localhost:9092/fixture;INIT=RUNSCRIPT FROM /tmp/x' }), /side effects/);
  assert.throws(() => h2Profile({ ...base, connectionType: 'url-only',
    jdbcUrl: 'jdbc:h2:tcp://localhost:9092/fixture;PASSWORD=secret' }), /side effects/);
});

test('H2 central dialog Test, Apply, Cancel, reopen and read-only query keep passwords transient', async () => {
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
  assert.equal(opened.objects.length, 1);
  const report = await f.adapter.querySaved({ connectionId: opened.connectionId, sql: 'SELECT ID FROM EVENTS;' });
  assert.deepEqual(report.rows, [['1']]);
  assert.throws(() => validateH2Select('UPDATE EVENTS SET ID=2'), /read-only|SELECT/i);
  assert.throws(() => validateH2Select('SELECT NEXT VALUE FOR S'), /simple SELECT/);
  assert.throws(() => validateH2Select('SELECT FILE_READ(\'secret\') FROM EVENTS'), /simple SELECT/);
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
  const active = tree.getChildren()[0], children = tree.getChildren(active);
  assert.equal(children.find(child => child.kind === 'h2-object').label, 'EVENTS');
  const object = children.find(child => child.kind === 'h2-object');
  const request = f.adapter.objectRequest(object.objectTarget);
  const report = await request.load();
  assert.deepEqual(report.rows, [['1']]);
  assert.match(request.sql, /^SELECT \* FROM "PUBLIC"\."EVENTS"$/);
  f.adapter.closeSaved();
  assert.throws(() => f.adapter.objectRequest(object.objectTarget), /connection changed/);
});

test('H2 URL-only file requires a real file and reapproves its exact bytes after a change', async () => {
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
    assert.match(approvals[0].sha256, /^[a-f0-9]{64}$/);
    const saved = await adapter.save({ profile });
    const opened = await adapter.openSaved({ id: saved.id, revision: saved.revision, password: '' });
    assert.equal(approvals.length, 1, 'unchanged file reuses its approval');
    await fs.writeFile(file, 'changed version');
    await assert.rejects(adapter.querySaved({ connectionId: opened.connectionId,
      sql: 'SELECT ID FROM EVENTS' }), /changed since approval/);
    await adapter.openSaved({ id: saved.id, revision: saved.revision, password: '' });
    assert.equal(approvals.length, 2, 'changed SHA-256 requires a new explicit approval');
    assert.notEqual(approvals[0].sha256, approvals[1].sha256);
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
  for (const name of ['rocketbrain.h2.openSaved', 'rocketbrain.h2.newQuery',
    'rocketbrain.h2.openObject', 'rocketbrain.h2.disconnect',
    'rocketbrain.connections.editSelectedSource', 'rocketbrain.connections.duplicateSelectedSource']) {
    assert.ok(commands.has(name), name);
    assert.ok(manifest.contributes.menus['view/item/context'].some(item => item.command === name &&
      /h2(?:Profile|Object)/u.test(item.when)), name);
  }
});
