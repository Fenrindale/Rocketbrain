'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { hsqldbProfile, hsqldbJdbcUrl } = require('../src/db/hsqldb-jdbc-route');
const { createHSQLDBDialogAdapter, driverClass } =
  require('../src/db/hsqldb-dialog-adapter');
const { consoleUrl } = require('../src/db/live/jdbc-source');
const { providers } = require('../src/db/data-source-provider-catalog');

const jar = path.join(os.tmpdir(), 'approved-hsqldb.jar');
const remote = () => ({ id: randomUUID(), name: 'HSQLDB test', user: 'SA', jar,
  connectionType: 'remote', host: '127.0.0.1', port: 9001, database: 'test' });
async function removeFixture(folder) {
  const actual = await fs.realpath(folder);
  const temporaryRoot = await fs.realpath(os.tmpdir());
  assert.equal(path.dirname(actual), temporaryRoot, 'only a direct child of the test temp folder may be removed');
  assert.match(path.basename(actual), /^rocketbrain-hsql-(?:unit|missing)-[A-Za-z0-9_-]+$/u);
  await fs.rm(folder, { recursive: true, force: true });
}

test('HSQLDB is an explicit provider route and rejects memory and arbitrary URL modes', () => {
  assert.equal(providers.length, 51);
  assert.equal(providers.find(row => row.name === 'HSQLDB').dialogAdapter, 'hsqldb');
  const profile = remote();
  assert.equal(hsqldbJdbcUrl(profile), 'jdbc:hsqldb:hsql://127.0.0.1:9001/test');
  assert.throws(() => hsqldbProfile({ ...profile, connectionType: 'in-memory' }), /In-memory/);
  assert.throws(() => hsqldbProfile({ ...profile, connectionType: 'url-only' }), /URL only/);
  assert.throws(() => hsqldbProfile({ ...profile, host: 'bad/host' }), /host name or IPv4 address of an HSQLDB server/);
  assert.equal(hsqldbJdbcUrl({ ...profile, host: 'DB.example.org', database: 'Shop.2026' }), 'jdbc:hsqldb:hsql://db.example.org:9001/Shop.2026');
  for (const database of ['', 'a;shutdown=true', '../x', 'a/b', ' a']) assert.throws(() => hsqldbProfile({ ...profile, database }), /name of a database/);
  const embedded = { ...profile, connectionType: 'embedded', path: path.join(os.tmpdir(), 'hsql-fixture') };
  assert.match(hsqldbJdbcUrl(embedded), /^jdbc:hsqldb:file:.+;ifexists=true;readonly=true$/);
  assert.doesNotMatch(hsqldbJdbcUrl(embedded), /password|user=/i);
});

test('HSQLDB Test, Apply, Explorer metadata, query and Cancel keep credentials transient', async t => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-hsql-unit-'));
  t.after(() => removeFixture(folder));
  await fs.writeFile(path.join(folder, 'sample.properties'), 'version=2.7.4\n');
  await fs.writeFile(path.join(folder, 'sample.script'), 'CREATE SCHEMA PUBLIC AUTHORIZATION DBA\n');
  const stateMap = new Map();
  const state = { get: key => stateMap.get(key), async update(key, value) { stateMap.set(key, structuredClone(value)); } };
  const operations = [];
  let fullReads = 0;
  const fileSystem = Object.assign({}, fs, { open: async (...args) => {
    fullReads++;
    return fs.open(...args);
  } });
  const inspect = async (file, requested) => ({ jar: file, driverClass: requested,
    sha256: 'a'.repeat(64), classpathFingerprint: 'b'.repeat(64), size: 123, libraries: [] });
  const run = async request => {
    operations.push(request);
    if (request.operation === 'catalog') return { connection: { product: 'HSQL Database Engine',
      version: '2.7.4', catalog: 'PUBLIC' }, objects: [{ catalog: 'PUBLIC', schema: 'PUBLIC',
      name: 'EVENTS', kind: 'TABLE' }, { catalog: 'PUBLIC', schema: 'PUBLIC', name: 'LATE', kind: 'VIEW' }], truncated: false };
    if (request.operation === 'describe') return { columns: [{ name: 'ID', typeName: 'INTEGER' }] };
    return { columns: [{ name: 'ID' }], rows: [['1']], truncated: false };
  };
  const adapter = createHSQLDBDialogAdapter({ state, getJavaHome: () => folder,
    inspect, run, fileSystem, approve: async () => true, approveSource: async () => true });
  const profile = { ...remote(), connectionType: 'embedded', path: folder, database: 'sample' };
  assert.equal((await adapter.test({ profile, password: 'transient' })).serverVersion, '2.7.4');
  assert.deepEqual(adapter.list(), []);
  const saved = await adapter.save({ profile });
  assert.equal(JSON.stringify([...stateMap.values()]).includes('transient'), false);
  const opened = await adapter.openSaved({ id: saved.id, revision: saved.revision, password: 'transient' });
  const readsAtOpen = fullReads;
  assert.deepEqual(opened.objects.map(item => [item.name, item.kind]), [['EVENTS', 'TABLE'], ['LATE', 'VIEW']]);
  const target = { profileId: saved.id, revision: saved.revision, connectionId: opened.connectionId,
    objectIndex: 0, object: opened.objects[0] };
  assert.equal((await adapter.describeObject(target)).columns[0].name, 'ID');
  assert.equal((await adapter.objectRequest(target).load()).rows[0][0], '1');
  assert.equal(fullReads, readsAtOpen, 'reading a table does not read the database files');
  assert.ok(operations.every(request => request.profile.driverClass === driverClass));
  assert.ok(operations.filter(request => request.operation === 'query').every(request =>
    request.credential.url.includes('readonly=true')));
  const route = { id: saved.id, revision: saved.revision };
  assert.match(consoleUrl(adapter.consoleRoute(route).credential.url), /^jdbc:hsqldb:file:(?!.*readonly).*;shutdown=true$/u);
  await fs.appendFile(path.join(folder, 'sample.script'), 'CHANGED\n');
  assert.equal((await adapter.objectRequest(target).load()).rows[0][0], '1', 'a console may change the files');
  adapter.closeSaved();
  assert.equal(adapter.session(), null);
  assert.throws(() => adapter.consoleRoute(route), /Connect to the HSQLDB/);
  adapter.dispose();
});

test('HSQLDB missing embedded file fails without creating a source', async t => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-hsql-missing-'));
  t.after(() => removeFixture(folder));
  const profile = { ...remote(), connectionType: 'embedded', path: folder, database: 'missing' };
  const state = { get: () => undefined, async update() { assert.fail('No source should be persisted'); } };
  const adapter = createHSQLDBDialogAdapter({ state, getJavaHome: () => folder,
    inspect: async () => assert.fail('Driver must not run for a missing file') });
  await assert.rejects(adapter.test({ profile, password: '' }), /existing local HSQLDB/);
  await assert.rejects(adapter.save({ profile }), /existing local HSQLDB/);
  assert.deepEqual(await fs.readdir(folder), []);
  adapter.dispose();
});

test('editing a saved HSQLDB source rechecks the exact driver and approves changed bytes', async () => {
  const stateMap = new Map();
  const state = { get: key => stateMap.get(key),
    async update(key, value) { stateMap.set(key, structuredClone(value)); } };
  let digest = 'a', approvals = 0;
  const inspect = async (file, requested) => {
    if (!digest) throw Error('Driver JAR is missing');
    return { jar: file, driverClass: requested, sha256: digest.repeat(64),
      classpathFingerprint: digest.repeat(64), size: 123, libraries: [] };
  };
  const adapter = createHSQLDBDialogAdapter({ state, getJavaHome: () => os.tmpdir(), inspect,
    approve: async () => { approvals++; return true; } });
  const profile = remote();
  const first = await adapter.save({ profile });
  assert.equal(approvals, 1);
  digest = 'b';
  const second = await adapter.save({ profile: { ...profile, name: 'Changed HSQLDB' },
    expectedRevision: first.revision });
  assert.equal(approvals, 2);
  assert.equal(adapter.list()[0].profile.name, 'Changed HSQLDB');
  digest = null;
  await assert.rejects(adapter.save({ profile: { ...profile, name: 'Missing JAR' },
    expectedRevision: second.revision }), /Driver JAR is missing/);
  assert.equal(adapter.list()[0].profile.name, 'Changed HSQLDB');
  adapter.dispose();
});
