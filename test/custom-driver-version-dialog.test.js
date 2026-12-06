'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createJdbcProfiles } = require('../src/db/jdbc-profiles');
const { createCustomDriverDialogAdapter } = require('../src/db/custom-driver-dialog-adapter');
const { createCustomJdbcSourceAdapter } = require('../src/db/custom-jdbc-source-adapter');
const { createDataSourceDialogSession } = require('../src/db/data-source-dialog-session');

const driverId = '11111111-1111-4111-8111-111111111111';
const version1 = '22222222-2222-4222-8222-222222222222';
const version2 = '33333333-3333-4333-8333-333333333333';
const manager = () => ({ list: () => [], async test() {}, async save() {}, async remove() {} });

function fixture() {
  const jar1 = path.resolve(__dirname, 'driver-v1.jar');
  const jar2 = path.resolve(__dirname, 'driver-v2.jar');
  const library2 = path.resolve(__dirname, 'library-v2.jar');
  const records = new Map([['rocketbrain.jdbc.profiles.v1', { version: 2, profiles: [{
    id: driverId, name: 'Fixture JDBC', user: 'reader',
    urlTemplate: 'jdbc:fixture:{database}', selectedVersion: version1, versions: [
      { id: version1, name: 'Initial driver', driverClass: 'fixture.Driver',
        jar: jar1, sha256: 'a'.repeat(64), size: 1024, libraries: [] },
      { id: version2, name: 'Driver 2', driverClass: 'fixture.DriverV2',
        jar: jar2, sha256: 'b'.repeat(64), size: 1024,
        libraries: [{ jar: library2, sha256: 'c'.repeat(64), size: 512 }] }
    ]
  }] }]]);
  const state = { get: key => structuredClone(records.get(key)),
    async update(key, value) { records.set(key, structuredClone(value)); } };
  const api = createJdbcProfiles({ state, isTrusted: () => true,
    getJavaHome: () => { throw Error('Selecting an approved version must not start Java.'); } });
  const adapter = createCustomDriverDialogAdapter(api, { approve: async () => {
    throw Error('Selecting an approved version must not request a new JAR approval.');
  } });
  const sourceAdapter = createCustomJdbcSourceAdapter({ state, driverApi: api });
  const dialog = () => createDataSourceDialogSession(manager(), { driverAdapter: adapter,
    customJdbcAdapter: sourceAdapter });
  return { jar1, jar2, library2, records, state, api, adapter, sourceAdapter, dialog,
    dispose() { sourceAdapter.dispose(); api.dispose(); } };
}

test('approved driver version choice is a draft until Apply and survives reopening', async t => {
  const env = fixture(); t.after(() => env.dispose());
  const source = await env.sourceAdapter.save({ profile: { name: 'Reports', driverId,
    jdbcUrl: 'jdbc:fixture:reports', user: 'reader' } });
  assert.equal(source.driverStatus, 'ready');

  const cancelled = env.dialog();
  await cancelled.dispatch({ action: 'driverSelect', id: driverId });
  let state = await cancelled.dispatch({ action: 'driverSelectVersion', versionId: version2 });
  assert.equal(state.selectedDriver.selectedVersion, version2);
  assert.equal(state.selectedDriver.profile.driverClass, 'fixture.DriverV2');
  assert.equal(state.selectedDriver.profile.jar, env.jar2);
  assert.deepEqual(state.selectedDriver.profile.libraries, [env.library2]);
  assert.equal(state.actions.apply, true);
  assert.equal(env.adapter.list()[0].selectedVersion, version1);
  assert.equal(env.sourceAdapter.list()[0].driverStatus, 'ready');
  assert.deepEqual(await cancelled.dispatch({ action: 'cancel' }), { closed: true, applied: false });
  assert.equal(env.adapter.list()[0].selectedVersion, version1);

  const applied = env.dialog();
  await applied.dispatch({ action: 'driverSelect', id: driverId });
  await applied.dispatch({ action: 'driverSelectVersion', versionId: version2 });
  state = await applied.dispatch({ action: 'driverEdit', values: { name: 'Fixture JDBC 2' } });
  assert.equal(state.selectedDriver.profile.name, 'Fixture JDBC 2');
  state = await applied.dispatch({ action: 'apply' });
  assert.deepEqual(state.lastApply, { attempted: 1, applied: 1, partial: false, failed: false });
  assert.equal(env.adapter.list()[0].selectedVersion, version2);
  assert.equal(env.adapter.list()[0].profile.jar, env.jar2);
  assert.equal(env.sourceAdapter.list()[0].driverStatus, 'changed');
  await assert.rejects(env.sourceAdapter.open({ id: source.id }), /version changed/);

  const restarted = createJdbcProfiles({ state: env.state, isTrusted: () => true,
    getJavaHome: () => null });
  assert.equal(restarted.list()[0].selectedVersion, version2);
  assert.equal(restarted.list()[0].name, 'Fixture JDBC 2');
  restarted.dispose();

  const rollback = env.dialog();
  await rollback.dispatch({ action: 'driverSelect', id: driverId });
  await rollback.dispatch({ action: 'driverSelectVersion', versionId: version1 });
  state = await rollback.dispatch({ action: 'apply' });
  assert.equal(state.lastApply.failed, false);
  assert.equal(env.adapter.list()[0].selectedVersion, version1);
  assert.equal(env.adapter.list()[0].profile.jar, env.jar1);
  assert.equal(env.sourceAdapter.list()[0].driverStatus, 'ready');
});

test('driver reset discards a version draft and stale version catalogs block Apply', async t => {
  const env = fixture(); t.after(() => env.dispose());
  const dialog = env.dialog();
  await dialog.dispatch({ action: 'driverSelect', id: driverId });
  await dialog.dispatch({ action: 'driverSelectVersion', versionId: version2 });
  let state = await dialog.dispatch({ action: 'driverResetChanges' });
  assert.equal(state.selectedDriver.selectedVersion, version1);
  assert.equal(state.actions.apply, false);
  await dialog.dispatch({ action: 'driverSelectVersion', versionId: version2 });

  const stored = env.records.get('rocketbrain.jdbc.profiles.v1');
  stored.profiles[0].versions[1].jar = path.resolve(__dirname, 'same-digest-other-location.jar');
  await env.state.update('rocketbrain.jdbc.profiles.v1', stored);
  state = await dialog.dispatch({ action: 'apply' });
  assert.equal(state.lastApply.failed, true);
  assert.equal(state.lastApply.applied, 0);
  assert.match(state.problem.message, /changed/);
  assert.equal(env.adapter.list()[0].selectedVersion, version1);
  assert.equal(env.adapter.list()[0].versions[1].jar,
    path.resolve(__dirname, 'same-digest-other-location.jar'));
});

test('one Apply cannot change a driver version and rebind its source using the old test proof', async t => {
  const oldVersion = '44444444-4444-4444-8444-444444444444';
  const versions = [oldVersion, version1, version2].map((id, index) => ({
    id, name: `Version ${index}`, driverClass: `fixture.Driver${index}`,
    jar: path.resolve(__dirname, `driver-v${index}.jar`), libraries: [],
    classpathFingerprint: String(index).repeat(64)
  }));
  let selectedVersion = oldVersion, driverRevision = 'driver-r1', driverSaves = 0, sourceTests = 0;
  const records = new Map();
  const state = { get: key => structuredClone(records.get(key)),
    async update(key, value) { records.set(key, structuredClone(value)); } };
  const driverApi = { list: () => [{ id: driverId, selectedVersion, versions }],
    async testSaved() {
      sourceTests++;
      return { connection: { catalog: 'fixture', version: '1', product: 'Fixture' }, objects: [] };
    },
    async open() {}, active: () => null, connectionId: () => null, close() {} };
  const sourceAdapter = createCustomJdbcSourceAdapter({ state, driverApi });
  t.after(() => sourceAdapter.dispose());
  const driverAdapter = {
    list() {
      const selected = versions.find(item => item.id === selectedVersion);
      return [{ id: driverId, revision: driverRevision, selectedVersion, versions,
        profile: { id: driverId, name: 'Fixture JDBC', driverClass: selected.driverClass,
          jar: selected.jar, libraries: [], user: 'reader', urlTemplate: 'jdbc:fixture:{database}' } }];
    },
    normalize: profile => structuredClone(profile),
    async save({ selectedVersion: next }) {
      driverSaves++;
      selectedVersion = next;
      driverRevision = 'driver-r2';
      return this.list()[0];
    }
  };
  const source = await sourceAdapter.save({ profile: { name: 'Reports', driverId,
    jdbcUrl: 'jdbc:fixture:reports', user: 'reader' } });
  selectedVersion = version1;
  const dialog = createDataSourceDialogSession(manager(), {
    driverAdapter, customJdbcAdapter: sourceAdapter, selectedId: source.id });
  await dialog.dispatch({ action: 'driverSelect', id: driverId });
  await dialog.dispatch({ action: 'driverSelectVersion', versionId: version2 });
  await dialog.dispatch({ action: 'select', id: source.id });
  await dialog.dispatch({ action: 'rebindCustomSource' });
  let result = await dialog.dispatch({ action: 'test' });
  assert.equal(result.selected.test.ok, true);
  assert.equal(sourceTests, 1);
  result = await dialog.dispatch({ action: 'apply' });
  assert.deepEqual(result.lastApply, { attempted: 2, applied: 0, partial: false, failed: true });
  assert.match(result.problem.message, /cannot be applied together/);
  assert.equal(result.selected.rebindDriver, true, 'the source draft remains available');
  assert.equal(result.selected.test.ok, true);
  assert.equal(result.customDrivers.find(item => item.id === driverId).dirty, true);
  assert.equal(driverSaves, 0);
  assert.equal(selectedVersion, version1);
  assert.equal(sourceAdapter.list()[0].profile.driverVersionId, oldVersion);

  await dialog.dispatch({ action: 'driverSelect', id: driverId });
  await dialog.dispatch({ action: 'driverResetChanges' });
  await dialog.dispatch({ action: 'select', id: source.id });
  result = await dialog.dispatch({ action: 'apply' });
  assert.equal(result.lastApply.failed, false);
  assert.equal(sourceAdapter.list()[0].profile.driverVersionId, version1);
  assert.equal(sourceTests, 1, 'the unchanged approved version retains the exact test proof');
});

test('testing a drafted approved version uses its existing approval without a new JAR review', async t => {
  const env = fixture(); t.after(() => env.dispose());
  const dialog = env.dialog();
  await dialog.dispatch({ action: 'driverSelect', id: driverId });
  const state = await dialog.dispatch({ action: 'driverSelectVersion', versionId: version2 });
  const calls = [];
  const originalTestApprovedVersion = env.api.testApprovedVersion;
  env.api.testSaved = () => { throw Error('The saved active version is not the selected draft.'); };
  env.api.testApprovedVersion = async (id, versionId, input, options) => {
    calls.push({ id, versionId, input, options });
    return { connection: { catalog: 'fixture', version: '1', product: 'JDBC' }, objects: [] };
  };
  const result = await env.adapter.test({ profile: state.selectedDriver.profile,
    url: 'jdbc:fixture:reports', user: 'reader', password: 'secret' });
  assert.equal(result.database, 'fixture');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].versionId, version2);
  assert.equal(calls[0].id, driverId);
  assert.equal(calls[0].input.url, 'jdbc:fixture:reports');
  assert.equal(typeof calls[0].options.expectedRevision, 'string');
  assert.equal(env.adapter.list()[0].selectedVersion, version1);
  env.api.testApprovedVersion = originalTestApprovedVersion;
  await assert.rejects(env.api.testApprovedVersion(driverId, version2,
    { url: 'jdbc:fixture:reports', user: 'reader', password: 'secret' },
    { expectedRevision: 'stale' }), /changed/);
});

test('a documented but unimplemented provider does not inherit custom JDBC version actions', async () => {
  const dialog = createDataSourceDialogSession(manager());
  const before = dialog.snapshot();
  const trino = before.drivers.find(item => item.name === 'Trino');
  assert.equal(trino.rocketbrainDialogStatus, 'unavailable');
  const state = await dialog.dispatch({ action: 'driver', id: trino.id });
  assert.equal(state.selectedDriver, null);
  assert.equal(state.actions.test, false);
  await assert.rejects(dialog.dispatch({ action: 'driverSelectVersion', versionId: version1 }),
    /saved custom JDBC driver/);
  dialog.dispose();
});
