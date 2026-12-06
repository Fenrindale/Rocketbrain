'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createDataSourceDialogSession } = require('../src/db/data-source-dialog-session');
const { createCustomJdbcSourceAdapter } = require('../src/db/custom-jdbc-source-adapter');

const driverId = '33333333-3333-4333-8333-333333333333';
const manager = () => ({ list: () => [], async test() {}, async save() {}, async remove() {} });
function backends() {
  const stored = new Map(), events = [];
  let driver = { id: driverId, revision: 'd1', profile: { id: driverId,
    name: 'Fixture JDBC', driverClass: 'fixture.sql.Driver', jar: 'C:\\fixture.jar',
    libraries: [], urlTemplate: 'jdbc:fixture:{database}', user: 'reader' } };
  const driverAdapter = {
    list: () => driver ? [structuredClone(driver)] : [],
    normalize: profile => profile,
    async remove({ id, expectedRevision }) {
      assert.equal(id, driverId); assert.equal(expectedRevision, 'd1');
      events.push('driver-remove'); driver = null;
    }
  };
  const sourceAdapter = {
    list: () => [...stored.values()].map(item => structuredClone(item)),
    normalize(profile) {
      if (!profile.driverId || !profile.jdbcUrl.startsWith('jdbc:fixture:'))
        throw Object.assign(Error('Complete the JDBC source URL.'), { code: 'ROCKETBRAIN_JDBC_SOURCE' });
      return structuredClone(profile);
    },
    async test({ profile, password }) {
      events.push('source-test');
      assert.equal(profile.driverId, driverId);
      assert.equal(password, 'one-time-secret');
      return { database: 'fixture', serverVersion: '1' };
    },
    async save({ profile, expectedRevision }) {
      const previous = stored.get(profile.id);
      assert.equal(expectedRevision, previous?.revision);
      const row = { id: profile.id, profile: structuredClone(profile), revision: previous ? 's2' : 's1',
        engine: 'custom-jdbc', driverStatus: 'ready', hasSavedPassword: false };
      stored.set(profile.id, row); events.push('source-save');
      return structuredClone(row);
    },
    async remove({ id, expectedRevision }) {
      assert.equal(stored.get(id)?.revision, expectedRevision);
      stored.delete(id); events.push('source-remove');
    }
  };
  return { driverAdapter, sourceAdapter, events, stored };
}

test('central custom JDBC source Test, Apply and Cancel keep connection credentials ephemeral', async () => {
  const { driverAdapter, sourceAdapter, events, stored } = backends();
  const dialog = createDataSourceDialogSession(manager(), { driverAdapter, customJdbcAdapter: sourceAdapter });
  let state = await dialog.dispatch({ action: 'addCustomSource', driverId });
  assert.equal(state.selected.engine, 'custom-jdbc');
  assert.equal(state.selected.profile.driverId, driverId);
  state = await dialog.dispatch({ action: 'edit', values: {
    name: 'Reports', jdbcUrl: 'jdbc:fixture:reports', user: 'reader' } });
  state = await dialog.dispatch({ action: 'test', password: 'one-time-secret' });
  assert.equal(state.selected.test.ok, true);
  assert.equal(stored.size, 0);
  assert.ok(!JSON.stringify(state).includes('one-time-secret'));
  state = await dialog.dispatch({ action: 'apply' });
  assert.equal(state.selected.profile.name, 'Reports');
  assert.equal(state.dataSources[0].driverStatus, 'ready');
  assert.equal(stored.size, 1);
  assert.ok(!JSON.stringify([...stored.values()]).includes('one-time-secret'));
  await dialog.dispatch({ action: 'edit', values: { name: 'Unapplied' } });
  assert.deepEqual(await dialog.dispatch({ action: 'cancel' }), { closed: true, applied: true });
  assert.equal([...stored.values()][0].profile.name, 'Reports');
  assert.deepEqual(events, ['source-test', 'source-save']);
});

test('linked custom JDBC source must be removed before its driver, in that order', async () => {
  const { driverAdapter, sourceAdapter, events } = backends();
  const source = { id: '44444444-4444-4444-8444-444444444444',
    name: 'Reports', driverId, jdbcUrl: 'jdbc:fixture:reports', user: 'reader' };
  await sourceAdapter.save({ profile: source });
  events.length = 0;
  const dialog = createDataSourceDialogSession(manager(), { driverAdapter, customJdbcAdapter: sourceAdapter });
  await dialog.dispatch({ action: 'driverSelect', id: driverId });
  await dialog.dispatch({ action: 'driverRemove' });
  let state = await dialog.dispatch({ action: 'apply' });
  assert.equal(state.lastApply.failed, true);
  assert.match(state.problem.message, /Remove or reassign data sources/);
  assert.equal(sourceAdapter.list().length, 1);
  assert.equal(driverAdapter.list().length, 1);
  await dialog.dispatch({ action: 'select', id: source.id });
  await dialog.dispatch({ action: 'remove' });
  state = await dialog.dispatch({ action: 'apply' });
  assert.equal(state.lastApply.failed, false);
  assert.deepEqual(events, ['source-remove', 'driver-remove']);
});

test('changed driver version requires an explicit source rebind before Test and Apply', async () => {
  const { driverAdapter, sourceAdapter } = backends();
  const source = { id: '55555555-5555-4555-8555-555555555555',
    name: 'Reports', driverId, jdbcUrl: 'jdbc:fixture:reports', user: 'reader' };
  await sourceAdapter.save({ profile: source });
  const originalList = sourceAdapter.list;
  sourceAdapter.list = () => originalList().map(row => ({ ...row, driverStatus: 'changed' }));
  let tested = false, saved = false;
  sourceAdapter.test = async request => {
    assert.equal(request.rebindDriver, true); tested = true;
    return { database: 'fixture', serverVersion: '2', rebindProof: 'opaque-proof' };
  };
  const originalSave = sourceAdapter.save;
  sourceAdapter.save = async request => {
    assert.equal(request.rebindDriver, true); saved = true;
    assert.equal(request.rebindProof, 'opaque-proof');
    return originalSave(request);
  };
  const dialog = createDataSourceDialogSession(manager(), { driverAdapter, customJdbcAdapter: sourceAdapter,
    selectedId: source.id });
  let state = await dialog.dispatch({ action: 'rebindCustomSource' });
  assert.equal(state.selected.rebindDriver, true);
  state = await dialog.dispatch({ action: 'apply' });
  assert.equal(state.lastApply.failed, true);
  assert.match(state.problem.message, /Test the changed JDBC driver/);
  assert.equal(saved, false);
  state = await dialog.dispatch({ action: 'test' });
  assert.equal(state.selected.test.ok, true);
  assert.ok(!JSON.stringify(state).includes('opaque-proof'));
  state = await dialog.dispatch({ action: 'apply' });
  assert.equal(state.lastApply.failed, false);
  assert.equal(tested, true);
  assert.equal(saved, true);
});

test('dialog and source adapter require a successful exact-draft Test before rebind Apply', async () => {
  const v1 = '66666666-6666-4666-8666-666666666666';
  const v2 = '77777777-7777-4777-8777-777777777777';
  const drivers = [{ id: driverId, selectedVersion: v1, versions: [
    { id: v1, classpathFingerprint: 'a'.repeat(64) },
    { id: v2, classpathFingerprint: 'b'.repeat(64) }
  ] }];
  const data = new Map();
  const state = { get: key => structuredClone(data.get(key)),
    async update(key, value) { data.set(key, structuredClone(value)); } };
  let tests = 0;
  const api = { list: () => structuredClone(drivers),
    async testSaved(_id, credential) {
      tests++;
      assert.equal(credential.password, 'one-time-secret');
      return { connection: { catalog: 'fixture', version: '2', product: 'Fixture SQL' }, objects: [] };
    },
    async open() {}, active: () => null, connectionId: () => null, close() {} };
  const sourceAdapter = createCustomJdbcSourceAdapter({ state, driverApi: api });
  const driverAdapter = { list: () => [{ id: driverId, revision: 'd1',
    profile: { id: driverId, name: 'Fixture JDBC', user: 'reader', urlTemplate: 'jdbc:fixture:{database}' } }] };
  const source = await sourceAdapter.save({ profile: { name: 'Reports', driverId,
    jdbcUrl: 'jdbc:fixture://localhost/reports', user: 'reader' } });
  drivers[0].selectedVersion = v2;
  const dialog = createDataSourceDialogSession(manager(), { driverAdapter,
    customJdbcAdapter: sourceAdapter, selectedId: source.id });
  let view = await dialog.dispatch({ action: 'rebindCustomSource' });
  assert.equal(view.selected.driverStatus, 'changed');
  view = await dialog.dispatch({ action: 'ok' });
  assert.equal(view.lastApply.failed, true);
  assert.match(view.problem.message, /Test the changed JDBC driver/);
  assert.equal(sourceAdapter.list()[0].profile.driverVersionId, v1);
  view = await dialog.dispatch({ action: 'apply' });
  assert.equal(view.lastApply.failed, true);
  assert.match(view.problem.message, /Test the changed JDBC driver/);
  assert.equal(sourceAdapter.list()[0].profile.driverVersionId, v1);
  view = await dialog.dispatch({ action: 'test', password: 'one-time-secret' });
  assert.equal(view.selected.test.ok, true);
  assert.ok(!JSON.stringify(view).includes('one-time-secret'));
  assert.ok(!JSON.stringify(view).includes('rebindProof'));
  await dialog.dispatch({ action: 'edit', values: { name: 'Reports Edited' } });
  view = await dialog.dispatch({ action: 'apply' });
  assert.equal(view.lastApply.failed, true);
  assert.equal(sourceAdapter.list()[0].profile.name, 'Reports');
  await dialog.dispatch({ action: 'test', password: 'one-time-secret' });
  view = await dialog.dispatch({ action: 'apply' });
  assert.equal(view.lastApply.failed, false);
  assert.equal(view.selected.driverStatus, 'ready');
  assert.equal(view.selected.profile.name, 'Reports Edited');
  assert.equal(view.selected.profile.driverVersionId, v2);
  assert.equal(tests, 2);
  assert.ok(!JSON.stringify(data.get('rocketbrain.jdbc.sources.v1')).includes('one-time-secret'));
});
