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
const { createPostgreSqlPasswordStore } = require('../src/db/postgresql-password-store');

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

function sqliteRecord(f, name = 'legacy') {
  return { version: 1, profiles: [{ id: randomUUID(), name,
    file: path.join(f.folder, 'example.sqlite'), connectionType: 'default',
    revision: randomUUID() }] };
}

const approvedBy = (jar, driverClass) => ({ jar, sha256: 'a'.repeat(64), size: 1, driverClass, classpathFingerprint: 'b'.repeat(64), libraries: [] });
function h2Record(f, name) {
  const jar = path.join(f.folder, 'h2.jar');
  return { version: 1, profiles: [{ id: randomUUID(), name, user: 'sa', jar, connectionType: 'remote', host: 'localhost', port: 9092, database: 'books', revision: randomUUID(), approved: approvedBy(jar, 'org.h2.Driver') }] };
}
function jdbcRecord(f, name) {
  const id = randomUUID();
  return { version: 2, profiles: [{ id, name, selectedVersion: id, versions: [{ ...approvedBy(path.join(f.folder, 'own.jar'), 'demo.Driver'), classpathFingerprint: undefined, id, name: 'Initial driver' }] }] };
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
  assert.equal(freshDefault.get('rocketbrain.database.profiles.v1')[0].profile.id, profile.id);
  assert.equal(freshDefault.get('rocketbrain.database.profiles.v1')[0].rememberPassword, false);
  assert.notEqual(freshDefault.get('rocketbrain.database.secretScope.v1'),
    first.get('rocketbrain.database.secretScope.v1'));
  const reopened = await createDataGripProjectProfileState(f);
  assert.equal(reopened.get('rocketbrain.database.profiles.v1')[0].profile.id, profile.id);
  for (const state of [first, second, freshDefault]) {
    assert.equal(f.workspaceState.get(migrationKey + '.' + state.scopeId), 'complete');
  }
});

test('Java-first legacy metadata remains visible in a later default project without sharing credentials', async t => {
  const f = await fixture(t);
  const profile = normalizeProfile({ id: randomUUID(), name: 'Previously visible', host: '127.0.0.1',
    port: 3306, user: 'dev', database: 'app', tls: { mode: 'disabled' } });
  f.values.set('rocketbrain.database.profiles.v1', [
    { profile, revision: 1, rememberPassword: true }]);
  f.values.set('rocketbrain.database.secretScope.v1', 'legacy-java-scope');
  const javaRoot = await createDataGripProjectProfileState(f);
  const defaultProject = await createDataGripProjectProfileState({ ...f, projectRoot: null });
  assert.equal(defaultProject.get('rocketbrain.database.profiles.v1')[0].profile.name, 'Previously visible');
  assert.equal(defaultProject.get('rocketbrain.database.profiles.v1')[0].rememberPassword, false);
  assert.notEqual(javaRoot.get('rocketbrain.database.secretScope.v1'),
    defaultProject.get('rocketbrain.database.secretScope.v1'));
  await defaultProject.update('rocketbrain.database.profiles.v1', []);
  assert.equal(javaRoot.get('rocketbrain.database.profiles.v1').length, 1,
    'future edits to default must not remove a project-root profile');
});

test('opening default first leaves one ordinary project eligible for legacy migration', async t => {
  const f = await fixture(t);
  f.values.set('rocketbrain.sqlite.profiles.v1', sqliteRecord(f));
  const defaultProject = await createDataGripProjectProfileState({ ...f, projectRoot: null });
  const first = await createDataGripProjectProfileState(f);
  const second = await createDataGripProjectProfileState({ ...f, projectRoot: f.second });
  assert.equal(defaultProject.get('rocketbrain.sqlite.profiles.v1').profiles.length, 1);
  assert.equal(first.get('rocketbrain.sqlite.profiles.v1').profiles.length, 1);
  assert.equal(second.get('rocketbrain.sqlite.profiles.v1'), undefined);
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
    assert.deepEqual(secretReads, [], 'a migrated profile with password storage disabled must not read any secret');
  } finally { await manager.dispose(); }
  await assert.rejects(second.update('rocketbrain.database.secretScope.v1', 'copied-legacy-scope'),
    /credential scope cannot be changed/);
});

test('project updates survive restart, serialize, and reject an older window', async t => {
  const f = await fixture(t);
  const first = await createDataGripProjectProfileState(f);
  const stale = await createDataGripProjectProfileState(f);
  await Promise.all([
    first.update('rocketbrain.sqlite.profiles.v1', sqliteRecord(f, 'first')),
    first.update('rocketbrain.h2.profiles.v1', h2Record(f, 'second'))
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
  f.values.set('rocketbrain.sqlite.profiles.v1', sqliteRecord(f));
  const [left, right] = await Promise.all([
    createDataGripProjectProfileState(f), createDataGripProjectProfileState(f)
  ]);
  assert.equal(left.recordPath, right.recordPath);
  assert.equal(left.get('rocketbrain.sqlite.profiles.v1').profiles[0].name, 'legacy');
  assert.equal(right.get('rocketbrain.sqlite.profiles.v1').profiles[0].name, 'legacy');
});

test('different project first opens serialize legacy ownership and retain separate complete markers', async t => {
  const f = await fixture(t);
  f.values.set('rocketbrain.sqlite.profiles.v1', sqliteRecord(f));
  const [first, second] = await Promise.all([
    createDataGripProjectProfileState(f),
    createDataGripProjectProfileState({ ...f, projectRoot: f.second })
  ]);
  const migrated = [first, second].filter(state => state.get('rocketbrain.sqlite.profiles.v1'));
  assert.equal(migrated.length, 1, 'only one ordinary project can claim legacy metadata');
  assert.equal(f.workspaceState.get(migrationKey + '.' + first.scopeId), 'complete');
  assert.equal(f.workspaceState.get(migrationKey + '.' + second.scopeId), 'complete');
  await fs.unlink(first.recordPath);
  await assert.rejects(createDataGripProjectProfileState(f), /record is missing/);
  assert.equal((await createDataGripProjectProfileState({ ...f, projectRoot: f.second }))
    .recordPath, second.recordPath);
});

test('legacy provider records are reduced to supported metadata before project storage', async t => {
  const f = await fixture(t);
  const jar = path.join(f.folder, 'driver.jar');
  const approval = driverClass => ({ jar, sha256: 'a'.repeat(64), size: 1024,
    classpathFingerprint: 'b'.repeat(64), driverClass, libraries: [] });
  const sqlite = sqliteRecord(f);
  sqlite.profiles[0].legacyOnly = 'discard-me';
  const sqlserver = { version: 1, profiles: [{ id: randomUUID(), name: 'SQL Server',
    host: 'localhost', port: 1433, database: 'app', user: 'sa', jar,
    connectionType: 'default', revision: randomUUID(),
    approved: approval('com.microsoft.sqlserver.jdbc.SQLServerDriver'),
    legacyOnly: 'discard-me' }] };
  const oracle = { version: 1, profiles: [{ id: randomUUID(), name: 'Oracle',
    host: 'localhost', port: 1521, service: 'APP', connectionType: 'service',
    user: 'app', jar, sha256: 'a'.repeat(64), size: 1024,
    classpathFingerprint: 'b'.repeat(64), revision: randomUUID(),
    legacyOnly: 'discard-me' }] };
  const h2 = { version: 1, profiles: [{ id: randomUUID(), name: 'H2', user: 'sa',
    jar, connectionType: 'remote', host: 'localhost', port: 9092, database: 'app',
    revision: randomUUID(), approved: approval('org.h2.Driver'),
    legacyOnly: 'discard-me' }] };
  const jdbcId = randomUUID();
  const jdbc = { version: 1, profiles: [{ id: jdbcId, name: 'Custom JDBC',
    jar, sha256: 'a'.repeat(64), size: 1024, driverClass: 'example.Driver',
    libraries: [], legacyOnly: 'discard-me' }] };
  for (const [key, value] of Object.entries({
    'rocketbrain.jdbc.profiles.v1': jdbc,
    'rocketbrain.sqlite.profiles.v1': sqlite,
    'rocketbrain.sqlserver.profiles.v1': sqlserver,
    'rocketbrain.oracle.profiles.v1': oracle,
    'rocketbrain.h2.profiles.v1': h2
  })) f.values.set(key, value);
  const project = await createDataGripProjectProfileState(f);
  const stored = await fs.readFile(project.recordPath, 'utf8');
  assert.equal(stored.includes('discard-me'), false);
  for (const key of ['rocketbrain.jdbc.profiles.v1', 'rocketbrain.sqlite.profiles.v1',
    'rocketbrain.sqlserver.profiles.v1', 'rocketbrain.oracle.profiles.v1',
    'rocketbrain.h2.profiles.v1']) {
    assert.equal(project.get(key).profiles.length, 1, key);
  }
  assert.equal(project.get('rocketbrain.jdbc.profiles.v1').version, 2);
});

test('unexpected legacy credential fields and URL credentials never enter project files', async t => {
  const f = await fixture(t);
  const clean = normalizeProfile({ id: randomUUID(), name: 'Legacy MySQL', host: '127.0.0.1',
    port: 3306, user: 'dev', database: 'app', tls: { mode: 'disabled' } });
  const cases = [
    { profile: { ...clean, password: 'synthetic-secret' }, revision: 1 },
    { profile: { ...clean, dbPassword: 'synthetic-secret' }, revision: 1 },
    { profile: clean, revision: 1, observed: { nested: { token: 'synthetic-secret' } } },
    { profile: { ...clean, jdbcUrl: 'jdbc:mysql://dev:synthetic-secret@localhost/app' }, revision: 1 },
    { profile: { ...clean, extraMetadata: 'synthetic-secret' }, revision: 1 }
  ];
  for (const row of cases) {
    f.values.set('rocketbrain.database.profiles.v1', [row]);
    await assert.rejects(createDataGripProjectProfileState(f), /legacy data source|legacy data source metadata/i);
    const files = await fs.readdir(path.join(f.storageDirectory, 'datagrip-project-sources'));
    assert.equal(files.some(name => name.endsWith('.json')), false);
  }
  f.values.set('rocketbrain.database.profiles.v1', [{ profile: clean, revision: 1 }]);
  f.values.set('rocketbrain.jdbc.profiles.v1', { version: 1, profiles: [{
    id: randomUUID(), name: 'Invalid JDBC class', jar: path.join(f.folder, 'driver.jar'),
    sha256: 'a'.repeat(64), size: 1024, driverClass: 'not a Java class', libraries: []
  }] });
  await assert.rejects(createDataGripProjectProfileState(f), /legacy data source metadata/i);
  assert.equal((await fs.readdir(path.join(f.storageDirectory, 'datagrip-project-sources')))
    .some(name => name.endsWith('.json')), false);
  f.values.delete('rocketbrain.jdbc.profiles.v1');
  f.values.set('rocketbrain.database.profiles.v1',
    [{ profile: clean, revision: 1, extraMetadata: 'synthetic-secret' }]);
  const recovered = await createDataGripProjectProfileState(f);
  assert.equal(recovered.get('rocketbrain.database.profiles.v1')[0].profile.id, clean.id);
  assert.equal((await fs.readFile(recovered.recordPath, 'utf8')).includes('synthetic-secret'), false);
});

test('a cancelled project switch does not alter sources and a missing record cannot silently reset them', async t => {
  const f = await fixture(t);
  const first = await createDataGripProjectProfileState(f);
  await first.update('rocketbrain.jdbc.profiles.v1', jdbcRecord(f, 'reviewed'));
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
  await initial.update('rocketbrain.sqlite.profiles.v1', sqliteRecord(f, 'old'));
  const original = await fs.readFile(initial.recordPath, 'utf8');
  const failingFileSystem = { ...fs, async rename() { throw Error('simulated write failure'); } };
  const failing = await createDataGripProjectProfileState({ ...f, fileSystem: failingFileSystem });
  await assert.rejects(failing.update('rocketbrain.oracle.profiles.v1',
    { version: 1, profiles: [{ name: 'new' }] }), /simulated write failure/);
  assert.equal(await fs.readFile(initial.recordPath, 'utf8'), original);
  await assert.rejects(fs.lstat(initial.recordPath + '.lock'), { code: 'ENOENT' });
  assert.equal((await createDataGripProjectProfileState(f)).get('rocketbrain.sqlite.profiles.v1')
    .profiles[0].name, 'old');
  await fs.writeFile(initial.recordPath, '{}');
  await assert.rejects(createDataGripProjectProfileState(f), error => {
    assert.match(error.message, /does not match this project/);
    assert.equal(error.recordPath, initial.recordPath);
    return true;
  });
  assert.equal(await fs.readFile(initial.recordPath, 'utf8'), '{}');
});

test('Windows transient rename denial retries the atomic project record replacement',
  { skip: process.platform !== 'win32' }, async t => {
    const f = await fixture(t);
    const original = await createDataGripProjectProfileState(f);
    let attempts = 0;
    const transientFileSystem = { ...fs, async rename(source, target) {
      attempts++;
      if (attempts <= 2) throw Object.assign(Error('temporary file sharing denial'), { code: 'EPERM' });
      return fs.rename(source, target);
    } };
    const state = await createDataGripProjectProfileState({ ...f, fileSystem: transientFileSystem });
    await state.update('rocketbrain.oracle.profiles.v1', { version: 1, profiles: [{ name: 'saved' }] });
    assert.equal(attempts, 3);
    assert.equal(JSON.parse(await fs.readFile(original.recordPath, 'utf8'))
      .values['rocketbrain.oracle.profiles.v1'].profiles[0].name, 'saved');
    await assert.rejects(fs.lstat(original.recordPath + '.lock'), { code: 'ENOENT' });
  });

test('Windows permanent rename denial and changed records fail without overwriting project data',
  { skip: process.platform !== 'win32' }, async t => {
    const f = await fixture(t);
    const initial = await createDataGripProjectProfileState(f);
    const committed = await fs.readFile(initial.recordPath, 'utf8');
    let attempts = 0;
    const deniedFileSystem = { ...fs, async rename() {
      attempts++;
      throw Object.assign(Error('file access denied'), { code: 'EACCES' });
    } };
    const denied = await createDataGripProjectProfileState({ ...f, fileSystem: deniedFileSystem });
    await assert.rejects(denied.update('rocketbrain.oracle.profiles.v1',
      { version: 1, profiles: [{ name: 'blocked' }] }), { code: 'EACCES' });
    assert.equal(attempts, 6);
    assert.equal(await fs.readFile(initial.recordPath, 'utf8'), committed);
    await assert.rejects(fs.lstat(initial.recordPath + '.lock'), { code: 'ENOENT' });

    const changed = JSON.parse(committed);
    changed.values['rocketbrain.oracle.profiles.v1'] = { version: 1, profiles: [{ name: 'external' }] };
    const external = JSON.stringify(changed, null, 2) + '\n';
    const racedFileSystem = { ...fs, async rename() {
      await fs.writeFile(initial.recordPath, external);
      throw Object.assign(Error('temporary file sharing denial'), { code: 'EPERM' });
    } };
    const raced = await createDataGripProjectProfileState({ ...f, fileSystem: racedFileSystem });
    await assert.rejects(raced.update('rocketbrain.oracle.profiles.v1',
      { version: 1, profiles: [{ name: 'ours' }] }),
    { code: 'ROCKETBRAIN_DATAGRIP_PROJECT_PROFILES_STALE' });
    assert.equal(await fs.readFile(initial.recordPath, 'utf8'), external);
    await assert.rejects(fs.lstat(initial.recordPath + '.lock'), { code: 'ENOENT' });
  });

test('an interrupted legacy marker write resumes from the committed project file', async t => {
  const f = await fixture(t);
  f.values.set('rocketbrain.sqlite.profiles.v1', sqliteRecord(f));
  const blockedState = { get: f.workspaceState.get,
    async update(key, value) {
      if (key.startsWith(migrationKey + '.') && value === 'complete') {
        throw Error('interrupted workspace marker write');
      }
      return f.workspaceState.update(key, value);
    } };
  await assert.rejects(createDataGripProjectProfileState({ ...f, workspaceState: blockedState }),
    /interrupted workspace marker write/);
  const resumed = await createDataGripProjectProfileState(f);
  assert.equal(resumed.get('rocketbrain.sqlite.profiles.v1').profiles[0].name, 'legacy');
  assert.equal(f.workspaceState.get(migrationKey + '.' + resumed.scopeId), 'complete');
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
  assert.equal(profileKeys.length, 19);
  assert.throws(() => state.get('rocketbrain.workspaceMode'), /Unknown project data source setting/);
  await assert.rejects(state.update('rocketbrain.workspaceMode', 'datagrip'),
    /Unknown project data source setting/);
  assert.equal(f.workspaceState.get('rocketbrain.workspaceMode'), undefined);
});

test('every database adapter receives its declared project metadata key on first open and after restart', async t => {
  const f = await fixture(t);
  const collectionKeys = profileKeys.filter(key =>
    /^(?:rocketbrain\.(?:duckdb|hsqldb|derby|cockroach|firebird|clickhouse|dynamodbLocal)\.profiles\.v1)$/u.test(key));
  assert.equal(collectionKeys.length, 7);
  for (const key of collectionKeys) f.values.set(key, { version: 1, profiles: [] });
  f.values.set('rocketbrain.jdbc.sources.v1', { version: 1, sources: [] });
  f.values.set('rocketbrain.jdbc.logSettings.v1', { version: 1, entries: [] });

  const state = await createDataGripProjectProfileState(f);
  for (const key of collectionKeys) assert.deepEqual(state.get(key), { version: 1, profiles: [] });
  assert.deepEqual(state.get('rocketbrain.jdbc.sources.v1'), { version: 1, sources: [] });
  assert.deepEqual(state.get('rocketbrain.jdbc.logSettings.v1'), { version: 1, entries: [] });
  const reopened = await createDataGripProjectProfileState(f);
  for (const key of collectionKeys) assert.deepEqual(reopened.get(key), { version: 1, profiles: [] });
  await assert.rejects(reopened.update('rocketbrain.jdbc.sources.v1',
    { version: 1, sources: [{ password: 'private-password' }] }),
  /credential field/);
  assert.equal((await fs.readFile(state.recordPath, 'utf8')).includes('private-password'), false);
});

test('new provider migration projects known fields and keeps valid names that resemble URL options', async t => {
  const f = await fixture(t);
  const id = randomUUID(), revision = randomUUID();
  const profile = { id, name: 'db?user=qa', host: '127.0.0.1', port: 8000,
    region: 'us-east-1', connectionType: 'default', authMode: 'no-auth', revision };
  f.values.set('rocketbrain.dynamodbLocal.profiles.v1', { version: 1,
    profiles: [{ ...profile, memo: 'private-password' }] });
  const state = await createDataGripProjectProfileState(f);
  assert.deepEqual(state.get('rocketbrain.dynamodbLocal.profiles.v1'),
    { version: 1, profiles: [profile] });
  const saved = await fs.readFile(state.recordPath, 'utf8');
  assert.equal(saved.includes('private-password'), false);
  assert.equal(saved.includes('db?user=qa'), true);
  const reopened = await createDataGripProjectProfileState(f);
  assert.equal(reopened.get('rocketbrain.dynamodbLocal.profiles.v1').profiles[0].name,
    'db?user=qa');
  await assert.rejects(reopened.update('rocketbrain.dynamodbLocal.profiles.v1',
    { version: 1, profiles: [{ ...profile, password: 'private-password' }] }),
  /credential field/);
  assert.equal((await fs.readFile(state.recordPath, 'utf8')).includes('private-password'), false);
});

test('PostgreSQL legacy credentials cannot cross project scopes during migration', async t => {
  const f = await fixture(t);
  const id = randomUUID(), legacyScope = randomUUID();
  const scopeKey = 'rocketbrain.jdbc.postgresqlSecretScope.v1';
  const savedKey = 'rocketbrain.jdbc.postgresqlSavedPasswords.v1';
  const policiesKey = 'rocketbrain.jdbc.postgresqlPasswordPolicies.v1';
  f.values.set(scopeKey, legacyScope);
  f.values.set(savedKey, [id]);
  f.values.set(policiesKey, { [id]: 'forever' });
  const legacySecretKey = `rocketbrain.jdbc.postgresql.${legacyScope}.${id}`;
  const secretValues = new Map([[legacySecretKey, 'legacy-password']]);
  let secretReads = 0;
  const secrets = {
    async get(key) { secretReads++; return secretValues.get(key); },
    async store(key, value) { secretValues.set(key, value); },
    async delete(key) { secretValues.delete(key); }
  };

  const ordinary = await createDataGripProjectProfileState(f);
  const defaultProject = await createDataGripProjectProfileState({ ...f, projectRoot: null });
  const other = await createDataGripProjectProfileState({ ...f, projectRoot: f.second });
  const scopes = [ordinary, defaultProject, other].map(state => state.get(scopeKey));
  assert.equal(new Set(scopes).size, 3);
  assert.equal(scopes.includes(legacyScope), false);
  for (const state of [ordinary, defaultProject, other]) {
    assert.equal(state.get(savedKey), undefined);
    assert.equal(state.get(policiesKey), undefined);
    const store = createPostgreSqlPasswordStore(state, secrets, { sessionId: 'new-session' });
    assert.equal(await store.read(id), undefined);
    assert.equal((await fs.readFile(state.recordPath, 'utf8')).includes(legacyScope), false);
  }
  assert.equal(secretReads, 0);
  assert.equal(secretValues.get(legacySecretKey), 'legacy-password',
    'legacy SecretStorage must remain untouched for older installations');
});

test('project PostgreSQL password metadata loads and persists without writing passwords to the project record', async t => {
  const f = await fixture(t);
  const state = await createDataGripProjectProfileState(f);
  const values = new Map();
  const secrets = {
    get: async key => values.get(key),
    store: async (key, value) => { values.set(key, value); },
    delete: async key => { values.delete(key); }
  };
  const id = randomUUID();
  const store = createPostgreSqlPasswordStore(state, secrets, { sessionId: 'test-session' });
  await store.withPolicyChange(id, 'forever', 'private-password', async () => true);
  assert.equal(await store.read(id), 'private-password');
  assert.equal((await fs.readFile(state.recordPath, 'utf8')).includes('private-password'), false);

  const reopened = await createDataGripProjectProfileState(f);
  const restored = createPostgreSqlPasswordStore(reopened, secrets, { sessionId: 'next-session' });
  assert.equal(await restored.read(id), 'private-password');
  await assert.rejects(reopened.update('rocketbrain.jdbc.postgresqlSavedPasswords.v1',
    ['private-password']), /PostgreSQL password metadata is invalid/);
  await assert.rejects(reopened.update('rocketbrain.jdbc.postgresqlSecretScope.v1', randomUUID()),
    /credential scope cannot be changed/);
});

test('version 1 projects with a shared PostgreSQL scope upgrade separately and keep new passwords', async t => {
  const f = await fixture(t);
  const id = randomUUID(), legacyScope = randomUUID();
  const scopeKey = 'rocketbrain.jdbc.postgresqlSecretScope.v1';
  const savedKey = 'rocketbrain.jdbc.postgresqlSavedPasswords.v1';
  const policiesKey = 'rocketbrain.jdbc.postgresqlPasswordPolicies.v1';
  const first = await createDataGripProjectProfileState(f);
  const defaultProject = await createDataGripProjectProfileState({ ...f, projectRoot: null });
  for (const state of [first, defaultProject]) {
    const record = JSON.parse(await fs.readFile(state.recordPath, 'utf8'));
    record.version = 1;
    record.values[scopeKey] = legacyScope;
    record.values[savedKey] = [id];
    record.values[policiesKey] = { [id]: 'forever' };
    await fs.writeFile(state.recordPath, JSON.stringify(record, null, 2) + '\n');
  }
  const oldKey = `rocketbrain.jdbc.postgresql.${legacyScope}.${id}`;
  const secretValues = new Map([[oldKey, 'legacy-password']]);
  let reads = 0;
  const secrets = {
    async get(key) { reads++; return secretValues.get(key); },
    async store(key, value) { secretValues.set(key, value); },
    async delete(key) { secretValues.delete(key); }
  };

  const [left, right] = await Promise.all([
    createDataGripProjectProfileState(f), createDataGripProjectProfileState(f)
  ]);
  const upgradedDefault = await createDataGripProjectProfileState({ ...f, projectRoot: null });
  assert.equal(left.get(scopeKey), right.get(scopeKey), 'simultaneous opens share one upgraded record');
  assert.notEqual(left.get(scopeKey), legacyScope);
  assert.notEqual(upgradedDefault.get(scopeKey), legacyScope);
  assert.notEqual(left.get(scopeKey), upgradedDefault.get(scopeKey));
  for (const state of [left, upgradedDefault]) {
    assert.equal(state.get(savedKey), undefined);
    assert.equal(state.get(policiesKey), undefined);
    assert.equal(JSON.parse(await fs.readFile(state.recordPath, 'utf8')).version, 2);
    const store = createPostgreSqlPasswordStore(state, secrets, { sessionId: 'new-session' });
    assert.equal(await store.read(id), undefined);
  }
  assert.equal(reads, 0, 'upgraded records must not read the old SecretStorage namespace');
  assert.equal(secretValues.get(oldKey), 'legacy-password');

  const store = createPostgreSqlPasswordStore(left, secrets, { sessionId: 'new-session' });
  await store.withPolicyChange(id, 'forever', 'project-password', async () => true);
  const reopened = await createDataGripProjectProfileState(f);
  const restored = createPostgreSqlPasswordStore(reopened, secrets, { sessionId: 'later-session' });
  assert.equal(reopened.get(scopeKey), left.get(scopeKey));
  assert.equal(await restored.read(id), 'project-password');
  assert.equal(secretValues.get(oldKey), 'legacy-password');
});
