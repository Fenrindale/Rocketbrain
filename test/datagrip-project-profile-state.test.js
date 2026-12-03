'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { createDataGripProjectProfileState, profileKeys, migrationKey } =
  require('../src/db/datagrip-project-profile-state');
const { createConnectionProfiles, normalizeProfile } = require('../src/db/connection-profiles');

async function fixture(t) {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-project-sources-'));
  t.after(() => fs.rm(folder, { recursive: true, force: true }));
  const storageDirectory = path.join(folder, 'app-storage');
  const first = path.join(folder, 'first');
  const second = path.join(folder, 'second');
  await Promise.all([fs.mkdir(first), fs.mkdir(second)]);
  const values = new Map();
  const workspaceState = {
    get: (key, fallback) => values.has(key) ? structuredClone(values.get(key)) : fallback,
    async update(key, value) { values.set(key, structuredClone(value)); }
  };
  return { folder, storageDirectory, first, second, projectRoot: first, values, workspaceState };
}

test('legacy metadata migrates once, while secrets and another project stay isolated', async t => {
  const f = await fixture(t);
  const profile = normalizeProfile({ id: randomUUID(), name: 'Legacy MySQL', host: '127.0.0.1',
    port: 3306, user: 'dev', database: 'app', tls: { mode: 'disabled' } });
  f.values.set('rocketbrain.database.profiles.v1', [
    { profile, revision: 1, rememberPassword: true }]);
  f.values.set('rocketbrain.database.secretScope.v1', 'existing-secret-scope');
  f.values.set('rocketbrain.h2.profiles.v1', { version: 1, profiles: [] });
  const secrets = new Map([['rocketbrain.database.existing-secret-scope.' + profile.id, 'private-password']]);

  const first = await createDataGripProjectProfileState(f);
  assert.equal(first.get('rocketbrain.database.profiles.v1')[0].profile.name, 'Legacy MySQL');
  assert.equal(first.get('rocketbrain.database.secretScope.v1'), 'datagrip-' + first.scopeId);
  assert.equal(first.get('rocketbrain.database.profiles.v1')[0].rememberPassword, false);
  assert.equal((await fs.readFile(first.recordPath, 'utf8')).includes('private-password'), false);
  const manager = createConnectionProfiles({ state: first, secrets: {
    get: async key => secrets.get(key), store: async (key, value) => secrets.set(key, value),
    delete: async key => secrets.delete(key)
  }, isTrusted: () => true, connect: async () => {}, disconnect: async () => {},
  getActiveProfile: () => null });
  assert.equal(manager.list()[0].profile.name, 'Legacy MySQL');
  assert.equal(manager.list()[0].hasSavedPassword, false);
  await manager.dispose();
  assert.equal(secrets.size, 1, 'migration must not copy or remove Secret Storage values');

  const second = await createDataGripProjectProfileState({ ...f, projectRoot: f.second });
  assert.equal(second.get('rocketbrain.database.profiles.v1'), undefined);
  assert.notEqual(second.recordPath, first.recordPath);
  const freshDefault = await createDataGripProjectProfileState({ ...f, projectRoot: null });
  assert.equal(freshDefault.get('rocketbrain.database.profiles.v1'), undefined);
  const reopened = await createDataGripProjectProfileState(f);
  assert.equal(reopened.get('rocketbrain.database.profiles.v1')[0].profile.id, profile.id);
  assert.equal(f.workspaceState.get(migrationKey).scopeIds.length, 3);
});

test('matching legacy profile IDs in two projects cannot reuse either saved password', async t => {
  const f = await fixture(t);
  const profile = normalizeProfile({ id: randomUUID(), name: 'Shared ID', host: '127.0.0.1',
    port: 3306, user: 'dev', database: 'app', tls: { mode: 'disabled' } });
  const legacy = new Map([
    ['rocketbrain.database.profiles.v1', [{ profile, revision: 1, rememberPassword: true }]],
    ['rocketbrain.database.secretScope.v1', 'copied-legacy-scope']
  ]);
  const oldKey = 'rocketbrain.database.copied-legacy-scope.' + profile.id;
  const secrets = new Map([[oldKey, 'legacy-password']]);
  f.values.set('rocketbrain.database.profiles.v1', structuredClone(legacy.get('rocketbrain.database.profiles.v1')));
  f.values.set('rocketbrain.database.secretScope.v1', 'copied-legacy-scope');
  const separateWorkspace = {
    get: (key, fallback) => legacy.has(key) ? structuredClone(legacy.get(key)) : fallback,
    async update(key, value) { legacy.set(key, structuredClone(value)); }
  };
  const first = await createDataGripProjectProfileState(f);
  const second = await createDataGripProjectProfileState({ ...f, projectRoot: f.second,
    workspaceState: separateWorkspace });
  assert.notEqual(first.get('rocketbrain.database.secretScope.v1'),
    second.get('rocketbrain.database.secretScope.v1'));
  assert.equal(first.get('rocketbrain.database.profiles.v1')[0].rememberPassword, false);
  assert.equal(second.get('rocketbrain.database.profiles.v1')[0].rememberPassword, false);
  assert.equal(secrets.has('rocketbrain.database.' + second.get('rocketbrain.database.secretScope.v1') +
    '.' + profile.id), false);
  assert.equal(secrets.get(oldKey), 'legacy-password');
  const secretReads = [];
  let connectedPassword;
  const manager = createConnectionProfiles({ state: second, secrets: {
    async get(key) { secretReads.push(key); return secrets.get(key); },
    async store(key, value) { secrets.set(key, value); },
    async delete(key) { secrets.delete(key); }
  }, isTrusted: () => true, getActiveProfile: () => null,
  async connect(config) { connectedPassword = config.password; }, async disconnect() {} });
  try {
    await manager.connect({ id: profile.id });
    assert.equal(connectedPassword, '');
    assert.deepEqual(secretReads, ['rocketbrain.database.' +
      second.get('rocketbrain.database.secretScope.v1') + '.' + profile.id]);
  } finally { await manager.dispose(); }
  await assert.rejects(second.update('rocketbrain.database.secretScope.v1', 'copied-legacy-scope'),
    /credential scope cannot be changed/);
});

test('project updates survive restart, serialize, and reject an older window', async t => {
  const f = await fixture(t);
  const first = await createDataGripProjectProfileState(f);
  const stale = await createDataGripProjectProfileState(f);
  await Promise.all([
    first.update('rocketbrain.sqlite.profiles.v1', { version: 1, profiles: [{ name: 'first' }] }),
    first.update('rocketbrain.h2.profiles.v1', { version: 1, profiles: [{ name: 'second' }] })
  ]);
  await assert.rejects(stale.update('rocketbrain.oracle.profiles.v1', { version: 1, profiles: [] }),
    /changed in another window/);
  const reopened = await createDataGripProjectProfileState(f);
  assert.equal(reopened.get('rocketbrain.sqlite.profiles.v1').profiles[0].name, 'first');
  assert.equal(reopened.get('rocketbrain.h2.profiles.v1').profiles[0].name, 'second');
  assert.equal(reopened.get('rocketbrain.oracle.profiles.v1'), undefined);
});

test('simultaneous first opens agree on one project record without replacing profiles', async t => {
  const f = await fixture(t);
  f.values.set('rocketbrain.h2.profiles.v1', { version: 1, profiles: [{ name: 'legacy' }] });
  const [left, right] = await Promise.all([
    createDataGripProjectProfileState(f), createDataGripProjectProfileState(f)
  ]);
  assert.equal(left.recordPath, right.recordPath);
  assert.equal(left.get('rocketbrain.h2.profiles.v1').profiles[0].name, 'legacy');
  assert.equal(right.get('rocketbrain.h2.profiles.v1').profiles[0].name, 'legacy');
});

test('a cancelled project switch does not alter sources and a missing record cannot silently reset them', async t => {
  const f = await fixture(t);
  const first = await createDataGripProjectProfileState(f);
  await first.update('rocketbrain.jdbc.profiles.v1', { version: 2, profiles: [{ name: 'reviewed' }] });
  // Open Project cancellation never creates another project state; the current
  // project remains active until a new window/reload chooses its root.
  const cancelled = await createDataGripProjectProfileState(f);
  assert.equal(cancelled.recordPath, first.recordPath);
  assert.equal(cancelled.get('rocketbrain.jdbc.profiles.v1').profiles[0].name, 'reviewed');
  await fs.unlink(first.recordPath);
  await assert.rejects(createDataGripProjectProfileState(f), /record is missing/);
});

test('corruption and failed replacement preserve the last committed project data sources', async t => {
  const f = await fixture(t);
  const initial = await createDataGripProjectProfileState(f);
  await initial.update('rocketbrain.oracle.profiles.v1', { version: 1, profiles: [{ name: 'old' }] });
  const original = await fs.readFile(initial.recordPath, 'utf8');
  const failingFileSystem = { ...fs, async rename() { throw Error('simulated write failure'); } };
  const failing = await createDataGripProjectProfileState({ ...f, fileSystem: failingFileSystem });
  await assert.rejects(failing.update('rocketbrain.oracle.profiles.v1',
    { version: 1, profiles: [{ name: 'new' }] }), /simulated write failure/);
  assert.equal(await fs.readFile(initial.recordPath, 'utf8'), original);
  await assert.rejects(fs.lstat(initial.recordPath + '.lock'), { code: 'ENOENT' });
  assert.equal((await createDataGripProjectProfileState(f)).get('rocketbrain.oracle.profiles.v1')
    .profiles[0].name, 'old');
  await fs.writeFile(initial.recordPath, '{}');
  await assert.rejects(createDataGripProjectProfileState(f), /does not match this project/);
  assert.equal(await fs.readFile(initial.recordPath, 'utf8'), '{}');
});

test('an interrupted legacy marker write resumes from the committed project file', async t => {
  const f = await fixture(t);
  f.values.set('rocketbrain.sqlite.profiles.v1', { version: 1, profiles: [{ name: 'legacy' }] });
  const blockedState = { get: f.workspaceState.get,
    async update(key, value) {
      if (key === migrationKey) throw Error('interrupted workspace marker write');
      return f.workspaceState.update(key, value);
    } };
  await assert.rejects(createDataGripProjectProfileState({ ...f, workspaceState: blockedState }),
    /interrupted workspace marker write/);
  const resumed = await createDataGripProjectProfileState(f);
  assert.equal(resumed.get('rocketbrain.sqlite.profiles.v1').profiles[0].name, 'legacy');
  assert.ok(f.workspaceState.get(migrationKey).scopeIds.includes(resumed.scopeId));
});

test('a held write lock and linked storage path fail closed without losing profiles', async t => {
  const f = await fixture(t);
  const state = await createDataGripProjectProfileState(f);
  const lock = state.recordPath + '.lock';
  await fs.writeFile(lock, '', { flag: 'wx' });
  await assert.rejects(state.update('rocketbrain.oracle.profiles.v1',
    { version: 1, profiles: [{ name: 'blocked' }] }), /locked by another window/);
  assert.equal(state.get('rocketbrain.oracle.profiles.v1'), undefined);
  await fs.unlink(lock);
  await state.update('rocketbrain.oracle.profiles.v1', { version: 1, profiles: [{ name: 'saved' }] });
  assert.equal(state.get('rocketbrain.oracle.profiles.v1').profiles[0].name, 'saved');

  const linkedFileSystem = { ...fs, async lstat(candidate) {
    if (path.resolve(candidate) === path.resolve(f.storageDirectory)) {
      return { isDirectory: () => true, isSymbolicLink: () => true };
    }
    return fs.lstat(candidate);
  } };
  await assert.rejects(createDataGripProjectProfileState({ ...f, fileSystem: linkedFileSystem }),
    /link or junction/);
});

test('only declared data source metadata keys enter a project record', async t => {
  const f = await fixture(t);
  const state = await createDataGripProjectProfileState(f);
  assert.equal(profileKeys.length, 7);
  assert.throws(() => state.get('rocketbrain.workspaceMode'), /Unknown project data source setting/);
  await assert.rejects(state.update('rocketbrain.workspaceMode', 'datagrip'),
    /Unknown project data source setting/);
  assert.equal(f.workspaceState.get('rocketbrain.workspaceMode'), undefined);
});
