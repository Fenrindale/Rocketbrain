'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { RECORD_KEY, createDataGripGlobalProfileState } = require('../src/db/datagrip-global-profile-state');
const { normalizeProfile } = require('../src/db/connection-profiles');

const uuid = 'a724d7e4-b1a1-4142-b2a2-f1a9dc8b9901';
const secretScope = 'b724d7e4-b1a1-4142-b2a2-f1a9dc8b9901';
const profile = () => normalizeProfile({ id: uuid, name: 'Imported MySQL', group: '',
  provider: 'mysql', host: '127.0.0.1', port: 3306, database: 'sample', user: '' },
{ allowUnconfigured: true });
const row = () => ({ profile: profile(), revision: 1, passwordPolicy: 'never',
  rememberPassword: false, verifiedAt: null, observed: null });
const driver = () => ({ id: 'mysql.8', provider: 'mysql', name: 'MySQL Connector/J',
  className: 'com.mysql.cj.jdbc.Driver' });

function memento() {
  const values = new Map();
  const updates = [];
  let fail = false;
  return { values, updates, setFail(value) { fail = value; },
    get(key, fallback) { return values.get(key) ?? fallback; },
    async update(key, value) {
      if (fail) throw Error('synthetic global storage failure');
      updates.push([key, structuredClone(value)]);
      values.set(key, structuredClone(value));
    } };
}

test('global profiles and nonexecuting driver descriptions persist together once', async () => {
  const storage = memento();
  const state = createDataGripGlobalProfileState(storage);
  await state.update('rocketbrain.database.secretScope.v1', secretScope);
  state.stageDrivers([driver()]);
  await state.update('rocketbrain.database.profiles.v1', [row()]);
  assert.equal(storage.updates.length, 1);
  assert.equal(storage.updates[0][0], RECORD_KEY);
  const reopened = createDataGripGlobalProfileState(storage);
  assert.equal(reopened.get('rocketbrain.database.secretScope.v1'), secretScope);
  assert.equal(reopened.get('rocketbrain.database.profiles.v1').length, 1);
  assert.equal(reopened.get('rocketbrain.database.profiles.v1')[0].profile.user, '');
  assert.deepEqual(reopened.listDrivers(), [driver()]);
});

test('cancelled stage and failed commit do not publish global sources or drivers', async () => {
  const storage = memento();
  const state = createDataGripGlobalProfileState(storage);
  state.stageDrivers([driver()]);
  state.clearStaged();
  assert.equal(storage.updates.length, 0);
  await state.update('rocketbrain.database.secretScope.v1', secretScope);
  state.stageDrivers([driver()]);
  storage.setFail(true);
  await assert.rejects(state.update('rocketbrain.database.profiles.v1', [row()]),
    /synthetic global storage failure/);
  assert.equal(storage.updates.length, 0);
  assert.deepEqual(state.listDrivers(), []);
  assert.deepEqual(state.get('rocketbrain.database.profiles.v1'), []);
});

test('stale another-window write and sensitive driver fields are refused', async () => {
  const storage = memento();
  const state = createDataGripGlobalProfileState(storage);
  storage.values.set(RECORD_KEY, { version: 1, secretScope: null, profiles: [], drivers: [driver()] });
  await assert.rejects(state.applyDrivers([]), /changed in another window/);
  assert.throws(() => state.stageDrivers([{ ...driver(), password: 'synthetic' }]),
    /sensitive fields/);
});
