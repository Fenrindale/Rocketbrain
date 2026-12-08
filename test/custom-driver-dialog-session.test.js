'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createDataSourceDialogSession } = require('../src/db/data-source-dialog-session');

const manager = () => ({ list: () => [], async test() {}, async save() {}, async remove() {} });
function drivers() {
  const saved = new Map(), calls = [];
  const adapter = { calls,
    list: () => [...saved.values()].map(row => structuredClone(row)),
    normalize(profile) {
      if (!profile.name || !profile.driverClass || !profile.jar || !Array.isArray(profile.libraries))
        throw Object.assign(Error('Complete the custom JDBC driver fields.'), { code: 'ROCKETBRAIN_JDBC_DRIVER_DIALOG' });
      return structuredClone(profile);
    },
    async test({ profile, url, user, password }) {
      calls.push({ action: 'test', name: profile.name, url, user, password });
      if (url === 'bad') throw Object.assign(Error('jdbc:fixture://reader:private-pass@host/db failed.'),
        { code: 'ROCKETBRAIN_JDBC_CONNECTION' });
      return { database: 'fixture', serverVersion: '1', product: 'Fixture SQL', objects: 2 };
    },
    async save({ profile, expectedRevision }) {
      calls.push({ action: 'save', profile: structuredClone(profile), expectedRevision });
      const id = profile.id;
      const old = saved.get(id);
      if (old && old.revision !== expectedRevision) throw Error('stale');
      const row = { id, profile: structuredClone(profile), revision: String(Number(old?.revision || 0) + 1) };
      saved.set(id, row);
      return structuredClone(row);
    },
    async remove({ id, expectedRevision }) {
      calls.push({ action: 'remove', id, expectedRevision });
      if (saved.get(id)?.revision !== expectedRevision) throw Error('stale');
      saved.delete(id);
    }
  };
  return adapter;
}

test('central Drivers Add, Test, Apply and Cancel keep credentials out of saved driver state', async () => {
  const adapter = drivers(), dialog = createDataSourceDialogSession(manager(), { driverAdapter: adapter });
  let state = await dialog.dispatch({ action: 'driverAdd' });
  assert.equal(state.section, 'Drivers');
  assert.equal(state.customDrivers.length, 1);
  assert.equal(state.selectedDriver.created, true);
  state = await dialog.dispatch({ action: 'driverEdit', values: { name: 'Fixture Driver',
    driverClass: 'fixture.sql.Driver', jar: 'C:\\drivers\\fixture.jar',
    libraries: ['C:\\drivers\\extra.jar'], urlTemplate: 'jdbc:fixture://{host}/{database}', user: 'reader' } });
  assert.equal(state.selectedDriver.profile.driverClass, 'fixture.sql.Driver');
  state = await dialog.dispatch({ action: 'driverTest', url: 'jdbc:fixture://127.0.0.1/demo',
    user: 'reader', password: 'private-pass' });
  assert.deepEqual(state.selectedDriver.test, { ok: true, database: 'fixture',
    serverVersion: '1', product: 'Fixture SQL', objects: 2 });
  assert.ok(!JSON.stringify(state).includes('private-pass'));
  assert.ok(!JSON.stringify(state).includes('127.0.0.1/demo'));
  assert.equal(adapter.list().length, 0);
  state = await dialog.dispatch({ action: 'apply' });
  assert.equal(state.appliedChanges, 1);
  assert.equal(state.actions.apply, false);
  assert.equal(adapter.list()[0].profile.driverClass, 'fixture.sql.Driver');
  assert.ok(!JSON.stringify(adapter.list()).includes('private-pass'));
  assert.ok(!JSON.stringify(adapter.list()).includes('127.0.0.1/demo'));
  await dialog.dispatch({ action: 'driverEdit', values: { name: 'Unapplied name' } });
  assert.deepEqual(await dialog.dispatch({ action: 'cancel' }), { closed: true, applied: true });
  assert.equal(adapter.list()[0].profile.name, 'Fixture Driver');
});

test('central Drivers removal is deferred and stale driver revisions block Apply', async () => {
  const adapter = drivers();
  const original = { id: '11111111-1111-4111-8111-111111111111', name: 'Saved',
    driverClass: 'fixture.sql.Driver', jar: 'C:\\drivers\\fixture.jar', libraries: [],
    urlTemplate: 'jdbc:fixture:{database}', user: '' };
  await adapter.save({ profile: original });
  const cancel = createDataSourceDialogSession(manager(), { driverAdapter: adapter });
  await cancel.dispatch({ action: 'driverSelect', id: original.id });
  await cancel.dispatch({ action: 'driverRemove' });
  assert.equal(adapter.list().length, 1);
  await cancel.dispatch({ action: 'cancel' });
  assert.equal(adapter.list().length, 1);

  const stale = createDataSourceDialogSession(manager(), { driverAdapter: adapter });
  await stale.dispatch({ action: 'driverSelect', id: original.id });
  await stale.dispatch({ action: 'driverEdit', values: { user: 'changed' } });
  await adapter.save({ profile: { ...original, user: 'external' }, expectedRevision: '1' });
  const state = await stale.dispatch({ action: 'apply' });
  assert.equal(state.lastApply.failed, true);
  assert.match(state.problem.message, /changed/);
  assert.equal(adapter.list()[0].profile.user, 'external');
});

test('JDBC driver test errors do not expose worker URL or password in dialog state', async () => {
  const dialog = createDataSourceDialogSession(manager(), { driverAdapter: drivers() });
  await dialog.dispatch({ action: 'driverAdd' });
  const state = await dialog.dispatch({ action: 'driverTest', url: 'bad',
    user: 'reader', password: 'private-pass' });
  assert.equal(state.selectedDriver.test.ok, false);
  assert.match(state.selectedDriver.test.problem.message, /connection failed/i);
  assert.deepEqual(state.selectedDriver.test.diagnostics, {
    dbms: 'JDBC', code: 'ROCKETBRAIN_JDBC_CONNECTION', message: state.selectedDriver.test.problem.message
  });
  assert.ok(!JSON.stringify(state).includes('private-pass'));
  assert.ok(!JSON.stringify(state).includes('jdbc:fixture:'));
});

test('driver failure reports SQLSTATE without driver text, userinfo, URL properties or version suffix', async () => {
  const secret = 'private-test-credential';
  const adapter = drivers();
  adapter.test = async () => { throw Object.assign(Error('rejected ' + secret), {
    code: 'ROCKETBRAIN_JDBC_SERVER', sqlState: '28P01', serverVersion: '16.5-' + secret
  }); };
  const dialog = createDataSourceDialogSession(manager(), { driverAdapter: adapter });
  await dialog.dispatch({ action: 'driverAdd' });
  for (const [url, endpoint] of [
    ['jdbc:postgresql://[::1]:5432/db?token=' + secret, '[::1]:5432'],
    ['jdbc:postgresql://user:' + secret + '@localhost:5432/db', undefined],
    ['jdbc:fixture:file:/private/' + secret, undefined]
  ]) {
    const state = await dialog.dispatch({ action: 'driverTest', url, user: 'reader', password: secret });
    assert.deepEqual(state.selectedDriver.test.diagnostics, {
      dbms: 'JDBC', ...(endpoint && { endpoint }), code: 'ROCKETBRAIN_JDBC_SERVER',
      sqlState: '28P01', serverVersion: '16.5', message: 'The JDBC operation failed (SQLSTATE 28P01).'
    });
    assert.equal(JSON.stringify(state).includes(secret), false);
  }
});

test('Drivers Duplicate creates an unsaved independent driver without changing the source', async () => {
  const adapter = drivers();
  const original = { id: '22222222-2222-4222-8222-222222222222', name: 'Fixture',
    driverClass: 'fixture.sql.Driver', jar: 'C:\\drivers\\fixture.jar', libraries: [],
    urlTemplate: 'jdbc:fixture:{database}', user: 'reader' };
  await adapter.save({ profile: original });
  const dialog = createDataSourceDialogSession(manager(), { driverAdapter: adapter });
  await dialog.dispatch({ action: 'driverSelect', id: original.id });
  let state = await dialog.dispatch({ action: 'driverDuplicate' });
  assert.equal(state.selectedDriver.profile.name, 'Fixture (2)');
  assert.notEqual(state.selectedDriver.profile.id, original.id);
  assert.equal(state.selectedDriver.created, true);
  assert.equal(adapter.list().length, 1);
  state = await dialog.dispatch({ action: 'apply' });
  assert.equal(adapter.list().length, 2);
  assert.equal(adapter.list()[0].profile.name, 'Fixture');
  assert.equal(state.selectedDriver.profile.name, 'Fixture (2)');
});
