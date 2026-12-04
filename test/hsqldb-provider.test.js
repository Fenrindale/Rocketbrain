'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { hsqldbProfile, hsqldbJdbcUrl } = require('../src/db/hsqldb-jdbc-route');
const { createHSQLDBDialogAdapter, validateHSQLDBSelect, driverClass } =
  require('../src/db/hsqldb-dialog-adapter');
const { providers } = require('../src/db/data-source-provider-catalog');

const jar = path.join(os.tmpdir(), 'approved-hsqldb.jar');
const remote = () => ({ id: randomUUID(), name: 'HSQLDB test', user: 'SA', jar,
  connectionType: 'remote', host: '127.0.0.1', port: 9001, database: 'test' });

test('HSQLDB is an explicit provider route and rejects memory and arbitrary URL modes', () => {
  assert.equal(providers.length, 51);
  assert.equal(providers.find(row => row.name === 'HSQLDB').dialogAdapter, 'hsqldb');
  const profile = remote();
  assert.equal(hsqldbJdbcUrl(profile), 'jdbc:hsqldb:hsql://127.0.0.1:9001/test');
  assert.throws(() => hsqldbProfile({ ...profile, connectionType: 'in-memory' }), /In-memory/);
  assert.throws(() => hsqldbProfile({ ...profile, connectionType: 'url-only' }), /URL only/);
  assert.throws(() => hsqldbProfile({ ...profile, host: 'bad/host' }), /server host/);
  assert.throws(() => hsqldbProfile({ ...profile, host: 'db.example.org' }), /loopback/);
  const embedded = { ...profile, connectionType: 'embedded', path: path.join(os.tmpdir(), 'hsql-fixture') };
  assert.match(hsqldbJdbcUrl(embedded), /^jdbc:hsqldb:file:.+;ifexists=true;readonly=true$/);
  assert.doesNotMatch(hsqldbJdbcUrl(embedded), /password|user=/i);
});

test('HSQLDB Test, Apply, Explorer metadata, query and Cancel keep credentials transient', async t => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-hsql-unit-'));
  t.after(() => fs.rm(folder, { recursive: true, force: true }));
  await fs.writeFile(path.join(folder, 'sample.properties'), 'version=2.7.4\n');
  await fs.writeFile(path.join(folder, 'sample.script'), 'CREATE SCHEMA PUBLIC AUTHORIZATION DBA\n');
  const stateMap = new Map();
  const state = { get: key => stateMap.get(key), async update(key, value) { stateMap.set(key, structuredClone(value)); } };
  const operations = [];
  const inspect = async (file, requested) => ({ jar: file, driverClass: requested,
    sha256: 'a'.repeat(64), classpathFingerprint: 'b'.repeat(64), size: 123, libraries: [] });
  const run = async request => {
    operations.push(request);
    if (request.operation === 'catalog') return { connection: { product: 'HSQL Database Engine',
      version: '2.7.4', catalog: 'PUBLIC' }, objects: [{ catalog: 'PUBLIC', schema: 'PUBLIC',
      name: 'EVENTS', kind: 'TABLE' }], truncated: false };
    if (request.operation === 'describe') return { columns: [{ name: 'ID', typeName: 'INTEGER' }] };
    return { columns: [{ name: 'ID' }], rows: [['1']], truncated: false };
  };
  const adapter = createHSQLDBDialogAdapter({ state, getJavaHome: () => folder,
    inspect, run, approve: async () => true, approveSource: async () => true });
  const profile = { ...remote(), connectionType: 'embedded', path: folder, database: 'sample' };
  assert.equal((await adapter.test({ profile, password: 'transient' })).serverVersion, '2.7.4');
  assert.deepEqual(adapter.list(), []);
  const saved = await adapter.save({ profile });
  assert.equal(JSON.stringify([...stateMap.values()]).includes('transient'), false);
  const opened = await adapter.openSaved({ id: saved.id, revision: saved.revision, password: 'transient' });
  assert.equal(opened.objects[0].name, 'EVENTS');
  const target = { profileId: saved.id, revision: saved.revision, connectionId: opened.connectionId,
    objectIndex: 0, object: opened.objects[0] };
  assert.equal((await adapter.describeObject(target)).columns[0].name, 'ID');
  assert.equal((await adapter.objectRequest(target).load()).rows[0][0], '1');
  assert.equal((await adapter.querySaved({ connectionId: opened.connectionId,
    sql: 'SELECT ID FROM PUBLIC.EVENTS WHERE ID = 1;' })).rows[0][0], '1');
  assert.ok(operations.every(request => request.profile.driverClass === driverClass));
  assert.ok(operations.filter(request => request.operation === 'query').every(request =>
    request.credential.url.includes('readonly=true')));
  assert.throws(() => validateHSQLDBSelect('DELETE FROM PUBLIC.EVENTS', opened.objects), /read-only|SELECT/i);
  await fs.appendFile(path.join(folder, 'sample.script'), 'CHANGED\n');
  await assert.rejects(adapter.querySaved({ connectionId: opened.connectionId,
    sql: 'SELECT ID FROM PUBLIC.EVENTS;' }), /changed since approval/);
  assert.equal(adapter.session(), null);
  adapter.closeSaved();
  assert.equal(adapter.session(), null);
  await assert.rejects(adapter.querySaved({ connectionId: opened.connectionId,
    sql: 'SELECT ID FROM PUBLIC.EVENTS' }), /connection changed/);
  adapter.dispose();
});

test('HSQLDB missing embedded file fails without creating a source', async t => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-hsql-missing-'));
  t.after(() => fs.rm(folder, { recursive: true, force: true }));
  const profile = { ...remote(), connectionType: 'embedded', path: folder, database: 'missing' };
  const state = { get: () => undefined, async update() { assert.fail('No source should be persisted'); } };
  const adapter = createHSQLDBDialogAdapter({ state, getJavaHome: () => folder,
    inspect: async () => assert.fail('Driver must not run for a missing file') });
  await assert.rejects(adapter.test({ profile, password: '' }), /existing local HSQLDB/);
  await assert.rejects(adapter.save({ profile }), /existing local HSQLDB/);
  assert.deepEqual(await fs.readdir(folder), []);
  adapter.dispose();
});
