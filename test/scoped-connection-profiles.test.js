'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createConnectionProfiles } = require('../src/db/connection-profiles');
const { createScopedConnectionProfiles } = require('../src/db/scoped-connection-profiles');

function fakeManager(ids) {
  const calls = [], listeners = new Set();
  const manager = { calls, listeners, list: () => ids.map(id => ({ id, revision: 1,
    profile: { id, name: id, group: '', database: 'test' } })),
  onDidChange(listener) { listeners.add(listener); return { dispose() { listeners.delete(listener); } }; },
  datasetProfileSource: {
    list: () => ids.map(id => ({ id, revision: 1 })),
    assertCurrent: binding => { calls.push(['assertCurrent', binding.id]); },
    withProfile: (binding, action) => { calls.push(['withProfile', binding.id]); return action({ id: binding.id }); }
  } };
  for (const method of ['save', 'test', 'connect', 'remove', 'duplicate', 'schemas',
    'openDedicatedConsole', 'captureSchemaComparisonOrigin', 'reviewTlsTrust',
    'reconnectReviewedTlsTrust', 'availablePassword', 'expireSessionPassword',
    'disconnect', 'federatedSelect', 'reviewProfileImport', 'importProfiles',
    'exportProfiles', 'dispose']) {
    manager[method] = request => { calls.push([method, request]); return method; };
  }
  return manager;
}

test('a saved global source routes editing, connecting, deleting and datasets to the global manager', async () => {
  const project = fakeManager(['project-id']), global = fakeManager(['global-id']);
  const manager = createScopedConnectionProfiles({ project, global,
    activeProfile: () => ({ id: 'global-id' }) });
  assert.deepEqual(manager.list().map(row => [row.id, row.scope]),
    [['project-id', 'project'], ['global-id', 'global']]);
  assert.equal(manager.save({ profile: { id: 'global-id' } }), 'save');
  assert.equal(manager.test({ profile: { id: 'global-id' } }), 'test');
  assert.equal(manager.connect({ id: 'global-id' }), 'connect');
  assert.equal(manager.openDedicatedConsole({ id: 'global-id' }), 'openDedicatedConsole');
  assert.equal(manager.remove({ id: 'global-id' }), 'remove');
  assert.equal(manager.disconnect(), 'disconnect');
  assert.equal(manager.datasetProfileSource.withProfile({ id: 'global-id' }, value => value.id), 'global-id');
  assert.deepEqual(manager.datasetProfileSource.list().map(row => row.scope), ['project', 'global']);
  assert.deepEqual(global.calls.map(call => call[0]),
    ['save', 'test', 'connect', 'openDedicatedConsole', 'remove', 'disconnect', 'withProfile']);
  assert.equal(project.calls.length, 0);
  await manager.dispose();
});

test('new and legacy JSON sources stay project scoped; change events merge and dispose', () => {
  const project = fakeManager(['project-id']), global = fakeManager(['global-id']);
  const manager = createScopedConnectionProfiles({ project, global });
  manager.save({ profile: { id: 'new-id' } });
  manager.reviewProfileImport({ format: 'legacy' });
  manager.importProfiles({ format: 'legacy' });
  manager.importGlobalProfiles({ format: 'zip' });
  assert.deepEqual(project.calls.map(call => call[0]), ['save', 'reviewProfileImport', 'importProfiles']);
  assert.deepEqual(global.calls.map(call => call[0]), ['importProfiles']);
  let changes = 0;
  const subscription = manager.onDidChange(() => { changes++; });
  for (const listener of project.listeners) listener();
  for (const listener of global.listeners) listener();
  assert.equal(changes, 2);
  subscription.dispose();
  assert.equal(project.listeners.size, 0);
  assert.equal(global.listeners.size, 0);
});

test('a staged copy with changed credentials stays in its original global scope', () => {
  const project = fakeManager(['project-id']), global = fakeManager(['global-id']);
  const manager = createScopedConnectionProfiles({ project, global });
  const request = { profile: { id: 'new-copy-id' }, duplicateSourceId: 'global-id',
    password: 'new-secret', passwordPolicy: 'forever' };
  assert.equal(manager.save(request), 'save');
  assert.deepEqual(project.calls, []);
  assert.equal(global.calls[0][0], 'save');
  assert.equal(global.calls[0][1].duplicateSourceId, undefined);
  assert.equal(global.calls[0][1].password, 'new-secret');
  assert.throws(() => manager.save({ ...request, duplicateSourceId: 'missing-id' }),
    /original data source no longer exists/);
  assert.deepEqual(project.calls, []);

  const collision = createScopedConnectionProfiles({
    project: fakeManager(['new-copy-id']), global: fakeManager(['global-id']) });
  assert.throws(() => collision.save(request), /different scope/);
});

test('duplicate IDs and mixed-scope federated queries fail before an ambiguous operation', () => {
  const project = fakeManager(['same']), global = fakeManager(['same']);
  const ambiguous = createScopedConnectionProfiles({ project, global });
  assert.throws(() => ambiguous.list(), /both project and global/);
  assert.throws(() => ambiguous.connect({ id: 'same' }), /both project and global/);
  assert.equal(project.calls.length + global.calls.length, 0);

  const scoped = createScopedConnectionProfiles({ project: fakeManager(['local']),
    global: fakeManager(['shared']) });
  assert.throws(() => scoped.federatedSelect({ sources: [{ id: 'local' }, { id: 'shared' }] }),
    /across project and global/);
});

function memento() {
  const values = new Map();
  return { get: (key, fallback) => values.has(key) ? structuredClone(values.get(key)) : fallback,
    async update(key, value) { values.set(key, structuredClone(value)); } };
}

function connectionManager(state) {
  return createConnectionProfiles({ state, isTrusted: () => true,
    secrets: { get: async () => undefined, store: async () => {}, delete: async () => {} },
    connect: async () => {}, disconnect: async () => {},
    createService: () => { throw Error('This test must not connect to a database.'); } });
}

test('imported global metadata survives manager recreation and appears beside a project source', async () => {
  const projectState = memento(), globalState = memento();
  const content = profile => ({ format: 'RocketbrainConnectionProfiles', version: 1,
    credentialsIncluded: false, profiles: [profile] });
  const profile = name => ({ name, group: '', color: 'none', host: '127.0.0.1', port: 3306,
    user: 'demo', database: 'fixture', tls: { mode: 'disabled' }, ssh: null });
  let project = connectionManager(projectState), global = connectionManager(globalState);
  let scoped = createScopedConnectionProfiles({ project, global });
  assert.equal((await scoped.importGlobalProfiles(content(profile('Shared MySQL')))).imported, 1);
  assert.equal((await scoped.importProfiles(content(profile('Local MariaDB')))).imported, 1);
  assert.deepEqual(scoped.list().map(row => row.scope), ['project', 'global']);
  await scoped.dispose();

  project = connectionManager(projectState);
  global = connectionManager(globalState);
  scoped = createScopedConnectionProfiles({ project, global });
  assert.deepEqual(scoped.list().map(row => [row.profile.name, row.scope]),
    [['Local MariaDB', 'project'], ['Shared MySQL', 'global']]);
  assert.equal(scoped.exportProfiles().profiles.length, 1,
    'The legacy JSON export keeps its project scope.');
  assert.equal(scoped.exportGlobalProfiles().profiles.length, 1);
  await scoped.dispose();
});
