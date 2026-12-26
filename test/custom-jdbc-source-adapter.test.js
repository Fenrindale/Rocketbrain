'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createCustomJdbcSourceAdapter, validSourceJdbcUrl } =
  require('../src/db/custom-jdbc-source-adapter');

const driverId = '11111111-1111-4111-8111-111111111111';
const secondId = '22222222-2222-4222-8222-222222222222';
const versionId = '33333333-3333-4333-8333-333333333333';
const secondVersionId = '44444444-4444-4444-8444-444444444444';
const fingerprint = 'a'.repeat(64);

function fixture() {
  let saved, connected, connectionId, trusted = true, changed = 0;
  const calls = [];
  const drivers = [{ id: driverId, selectedVersion: versionId,
    versions: [{ id: versionId, classpathFingerprint: fingerprint }] },
  { id: secondId, selectedVersion: secondVersionId,
    versions: [{ id: secondVersionId, classpathFingerprint: 'b'.repeat(64) }] }];
  const state = { get: () => saved && structuredClone(saved),
    async update(key, value) { assert.equal(key, 'rocketbrain.jdbc.sources.v1');
      saved = structuredClone(value); } };
  const driverApi = {
    list: () => structuredClone(drivers),
    async testSaved(id, credentials) {
      calls.push({ kind: 'test', id, credentials });
      if (credentials.url.includes('throw')) throw Error('password=private-pass in jdbc:fixture URL');
      return { connection: { catalog: 'catalog', version: '1.0', product: 'Fixture' }, objects: [{ name: 'BOOKS' }] };
    },
    async open(id, credentials) {
      calls.push({ kind: 'open', id, credentials });
      if (credentials.url.includes('throw')) throw Error('password=private-pass in jdbc:fixture URL');
      connected = id;
      connectionId = String(calls.length);
      return { connection: { product: 'Fixture' }, objects: [] };
    },
    active: () => connected && { id: connected },
    connectionId: () => connectionId || null,
    close() { connected = undefined; connectionId = undefined; }
  };
  const adapter = createCustomJdbcSourceAdapter({ state, driverApi, isTrusted: () => trusted,
    changed: () => changed++ });
  return { adapter, driverApi, drivers, calls,
    get saved() { return saved; }, get changed() { return changed; },
    trust(value) { trusted = value; } };
}

const draft = { name: 'Local fixture', driverId, jdbcUrl: 'jdbc:fixture://localhost/demo', user: 'reader' };

test('source URLs reject embedded userinfo, credential properties and unresolved templates', () => {
  assert.equal(validSourceJdbcUrl(draft.jdbcUrl), true);
  assert.equal(validSourceJdbcUrl('jdbc:oracle:thin:@//localhost:1521/orcl'), true);
  for (const url of ['jdbc:fixture://reader:private-pass@localhost/demo',
    'jdbc:fixture://localhost/demo?password=private-pass',
    'jdbc:fixture://localhost/demo;TrustStorePassword=private-pass',
    'jdbc:fixture://localhost/demo?api_key=private-pass',
    'jdbc:fixture://localhost/demo?USER=reader',
    'jdbc:fixture://localhost/demo?%70assword=private-pass',
    'jdbc:oracle:thin:@(DESCRIPTION=(SECURITY=(PASSWORD=private-pass)))',
    'jdbc:oracle:thin:reader/private-pass@localhost:1521/orcl',
    'jdbc:fixture://{host}/demo']) {
    assert.equal(validSourceJdbcUrl(url), false, url);
  }
});

test('saved source pins an approved driver and never persists connection password', async () => {
  const fixtureState = fixture(), { adapter, calls } = fixtureState;
  const tested = await adapter.test({ profile: draft, password: 'private-pass' });
  assert.equal(tested.database, 'catalog');
  assert.equal(adapter.list().length, 0);
  const saved = await adapter.save({ profile: draft });
  assert.equal(saved.engine, 'custom-jdbc');
  assert.equal(saved.profile.driverVersionId, versionId);
  assert.equal(saved.profile.driverFingerprint, fingerprint);
  assert.equal(saved.driverStatus, 'ready');
  assert.ok(!JSON.stringify(fixtureState.saved).includes('private-pass'));
  assert.ok(!JSON.stringify(fixtureState.saved).includes('password'));
  const catalog = await adapter.open({ id: saved.id, password: 'private-pass' });
  assert.equal(catalog.connection.product, 'Fixture');
  assert.equal(adapter.active().id, saved.id);
  assert.deepEqual(calls.map(call => call.id), [driverId, driverId]);
  assert.deepEqual(calls.map(call => call.credentials),
    [{ url: draft.jdbcUrl, user: 'reader', password: 'private-pass' },
      { url: draft.jdbcUrl, user: 'reader', password: 'private-pass' }]);
  fixtureState.driverApi.close();
  assert.equal(adapter.active(), null);
});

test('a changed or removed driver keeps its source visible but blocks reuse', async () => {
  const { adapter, drivers } = fixture();
  const saved = await adapter.save({ profile: draft });
  drivers[0].selectedVersion = secondVersionId;
  drivers[0].versions.push({ id: secondVersionId, classpathFingerprint: 'c'.repeat(64) });
  assert.equal(adapter.list()[0].driverStatus, 'changed');
  await assert.rejects(adapter.test({ profile: saved.profile }), /version changed/);
  await assert.rejects(adapter.open({ id: saved.id }), /version changed/);
  await assert.rejects(adapter.save({ profile: saved.profile,
    expectedRevision: saved.revision }), /version changed/);
  await assert.rejects(adapter.save({ profile: saved.profile,
    expectedRevision: saved.revision, rebindDriver: true }), /Test this exact data source/);
  const reviewed = await adapter.test({ profile: saved.profile, rebindDriver: true });
  assert.equal(reviewed.product, 'Fixture');
  assert.match(reviewed.rebindProof, /^[a-f0-9-]{36}$/u);
  const renewed = await adapter.save({ profile: saved.profile,
    expectedRevision: saved.revision, rebindDriver: true, rebindProof: reviewed.rebindProof });
  assert.equal(renewed.driverStatus, 'ready');
  assert.equal(renewed.profile.driverVersionId, secondVersionId);
  assert.equal(renewed.profile.driverFingerprint, 'c'.repeat(64));
  await adapter.open({ id: renewed.id });
  drivers.shift();
  assert.equal(adapter.list()[0].driverStatus, 'missing');
  await assert.rejects(adapter.open({ id: saved.id }), /driver was removed/);
  const rebound = await adapter.save({ profile: { ...renewed.profile, driverId: secondId },
    expectedRevision: renewed.revision });
  assert.equal(rebound.driverStatus, 'ready');
  assert.equal(rebound.profile.driverVersionId, secondVersionId);
});

test('rebind proof requires a successful exact-draft test and is consumed once', async () => {
  const sample = fixture(), { adapter, drivers, driverApi } = sample;
  const saved = await adapter.save({ profile: draft });
  drivers[0].selectedVersion = secondVersionId;
  drivers[0].versions.push({ id: secondVersionId, classpathFingerprint: 'c'.repeat(64) });
  driverApi.testSaved = async () => { throw Error('password=private-pass'); };
  await assert.rejects(adapter.test({ profile: saved.profile, password: 'private-pass',
    rebindDriver: true }), /connection test failed/);
  await assert.rejects(adapter.save({ profile: saved.profile, expectedRevision: saved.revision,
    rebindDriver: true }), /Test this exact data source/);
  driverApi.testSaved = async () => ({ connection: { catalog: 'db', version: '2', product: 'Fixture' },
    objects: [] });
  const proof = (await adapter.test({ profile: saved.profile, rebindDriver: true })).rebindProof;
  const renamed = { ...saved.profile, name: 'Changed after Test' };
  await assert.rejects(adapter.save({ profile: renamed, expectedRevision: saved.revision,
    rebindDriver: true, rebindProof: proof }), /Test this exact data source/);
  await assert.rejects(adapter.save({ profile: saved.profile, expectedRevision: saved.revision,
    rebindDriver: true, rebindProof: proof }), /Test this exact data source/);
  const nextProof = (await adapter.test({ profile: renamed, rebindDriver: true })).rebindProof;
  const rebound = await adapter.save({ profile: renamed, expectedRevision: saved.revision,
    rebindDriver: true, rebindProof: nextProof });
  assert.equal(rebound.profile.name, 'Changed after Test');
  assert.equal(rebound.driverStatus, 'ready');
  await assert.rejects(adapter.save({ profile: renamed, expectedRevision: rebound.revision,
    rebindDriver: true, rebindProof: nextProof }), /Test this exact data source/);
  assert.ok(!JSON.stringify(sample.saved).includes(nextProof));
});

test('rebind proof cannot follow a driver change or source revision change after Test', async () => {
  const sample = fixture(), { adapter, drivers } = sample;
  const saved = await adapter.save({ profile: draft });
  drivers[0].selectedVersion = secondVersionId;
  drivers[0].versions.push({ id: secondVersionId, classpathFingerprint: 'c'.repeat(64) });
  const proof = (await adapter.test({ profile: saved.profile, rebindDriver: true })).rebindProof;
  drivers[0].versions[1].classpathFingerprint = 'd'.repeat(64);
  await assert.rejects(adapter.save({ profile: saved.profile, expectedRevision: saved.revision,
    rebindDriver: true, rebindProof: proof }), /Test this exact data source/);
  const fresh = (await adapter.test({ profile: saved.profile, rebindDriver: true })).rebindProof;
  const external = await adapter.save({ profile: { ...saved.profile, driverId: secondId },
    expectedRevision: saved.revision });
  await assert.rejects(adapter.save({ profile: saved.profile, expectedRevision: saved.revision,
    rebindDriver: true, rebindProof: fresh }), /changed/);
  assert.equal(external.driverStatus, 'ready');
});

test('rebind Test rejects a driver version switch during the connection attempt', async () => {
  const { adapter, drivers, driverApi } = fixture();
  const saved = await adapter.save({ profile: draft });
  drivers[0].selectedVersion = secondVersionId;
  drivers[0].versions.push({ id: secondVersionId, classpathFingerprint: 'c'.repeat(64) });
  driverApi.testSaved = async () => {
    drivers[0].versions[1].classpathFingerprint = 'd'.repeat(64);
    return { connection: { catalog: 'db', version: '2', product: 'Fixture' }, objects: [] };
  };
  await assert.rejects(adapter.test({ profile: saved.profile, rebindDriver: true }),
    /changed during the test/);
  await assert.rejects(adapter.save({ profile: saved.profile, expectedRevision: saved.revision,
    rebindDriver: true }), /Test this exact data source/);
});

test('source revisions, removal and workspace trust protect persisted rows', async () => {
  const sample = fixture(), { adapter } = sample;
  const saved = await adapter.save({ profile: draft });
  const renamed = await adapter.save({ profile: { ...saved.profile, name: 'Renamed' },
    expectedRevision: saved.revision });
  await assert.rejects(adapter.remove({ id: renamed.id, expectedRevision: saved.revision }), /changed/);
  sample.trust(false);
  assert.throws(() => adapter.list(), /Trust/);
  await assert.rejects(adapter.remove({ id: renamed.id, expectedRevision: renamed.revision }), /Trust/);
  sample.trust(true);
  await adapter.remove({ id: renamed.id, expectedRevision: renamed.revision });
  assert.equal(adapter.list().length, 0);
});

test('raw driver exceptions never expose JDBC URL or password through source API', async () => {
  const { adapter } = fixture();
  const risky = { ...draft, jdbcUrl: 'jdbc:fixture://localhost/throw' };
  await assert.rejects(adapter.test({ profile: risky, password: 'private-pass' }), error =>
    error.code === 'ROCKETBRAIN_JDBC_SOURCE' && !error.message.includes('private-pass') &&
    !error.message.includes('jdbc:fixture:'));
  const saved = await adapter.save({ profile: risky });
  await assert.rejects(adapter.open({ id: saved.id, password: 'private-pass' }), error =>
    error.code === 'ROCKETBRAIN_JDBC_SOURCE' && !error.message.includes('private-pass') &&
    !error.message.includes('jdbc:fixture:'));
});

test('an opened JDBC connection closes if workspace trust disappears after the driver returns', async () => {
  const sample = fixture(), { adapter, driverApi } = sample;
  const saved = await adapter.save({ profile: draft });
  const open = driverApi.open;
  driverApi.open = async (...args) => {
    const catalog = await open(...args);
    sample.trust(false);
    return catalog;
  };
  await assert.rejects(adapter.open({ id: saved.id }), /Trust/);
  assert.equal(driverApi.connectionId(), null);
  sample.trust(true);
  assert.equal(adapter.active(), null);
});

test('two sources of one driver: Disconnect ends the connect of its own source only', async () => {
  const f = fixture(), rows = [];
  for (const name of ['One', 'Two']) rows.push(await f.adapter.save({ profile: { name, driverId, jdbcUrl: 'jdbc:fixture:' + name, user: 'reader' } }));
  f.driverApi.open = (_id, _credentials, { signal }) => new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(Error('stopped')), { once: true }));
  const over = [], [one, two] = rows.map(({ id, revision, profile }) => f.adapter.openSaved({ id, revision, password: 'secret' }).catch(error => { over.push([profile.name, error.code]); }));
  f.adapter.stopConnecting(rows[0].id); await one; await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(over, [['One', 'ROCKETBRAIN_JDBC_CANCELLED']]);
  f.adapter.stopConnecting(rows[1].id); await two;
  assert.deepEqual(over[1], ['Two', 'ROCKETBRAIN_JDBC_CANCELLED']);
});

test('a cancelled JDBC attempt stays a cancellation without exposing driver errors', async () => {
  const sample = fixture(), { adapter, driverApi } = sample;
  const saved = await adapter.save({ profile: draft });
  driverApi.testSaved = async () => { throw Error('password=private-pass'); };
  driverApi.open = async () => { throw Error('password=private-pass'); };
  const controller = new AbortController();
  controller.abort();
  for (const action of [
    () => adapter.test({ profile: saved.profile, password: 'private-pass', signal: controller.signal }),
    () => adapter.open({ id: saved.id, password: 'private-pass', signal: controller.signal })
  ]) {
    await assert.rejects(action(), error => error.code === 'ROCKETBRAIN_JDBC_CANCELLED' &&
      !error.message.includes('private-pass'));
  }
});
