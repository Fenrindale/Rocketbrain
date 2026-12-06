'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createConnectionProfiles } = require('../src/db/connection-profiles');
const { createPostgreSqlPasswordStore } = require('../src/db/postgresql-password-store');
const { promptProfileCredentials } = require('../src/db/connection-profiles-vscode');

const mysql = () => ({ name: 'Lifetime source', group: '', color: 'none', host: '127.0.0.1',
  port: 3306, user: 'dev', database: 'app', tls: { mode: 'disabled' } });
const pgId = '00000000-0000-4000-a000-000000000173';

test('a headless saved source connects without an active-profile callback', async () => {
  const values = new Map(), secrets = new Map();
  let connected = false;
  const manager = createConnectionProfiles({
    state: { get: (key, fallback) => values.get(key) ?? fallback,
      async update(key, value) { values.set(key, structuredClone(value)); } },
    secrets: { async get(key) { return secrets.get(key); },
      async store(key, value) { secrets.set(key, value); },
      async delete(key) { secrets.delete(key); } },
    isTrusted: () => true,
    connect: async () => { connected = true; }
  });
  try {
    const saved = await manager.save({ profile: mysql(), password: 'temporary',
      passwordPolicy: 'forSession', rememberPassword: false, verify: false });
    await manager.connect({ id: saved.id });
    assert.equal(connected, true);
  } finally { await manager.dispose(); }
});

function fixture({ openProfileConsole } = {}) {
  const stateValues = new Map(), secretValues = new Map();
  const state = { get: (key, fallback) => stateValues.get(key) ?? fallback,
    async update(key, value) { stateValues.set(key, structuredClone(value)); } };
  const secrets = { async get(key) { return secretValues.get(key); },
    async store(key, value) { secretValues.set(key, value); },
    async delete(key) { secretValues.delete(key); } };
  let activeId = null, lastPassword, trusted = true;
  const manager = (sessionId = 'editor-run-1') => createConnectionProfiles({ state, secrets,
    sessionId, isTrusted: () => trusted,
    getActiveProfile: () => activeId ? { id: activeId } : null,
    connect: async config => { lastPassword = config.password; },
    disconnect: async () => { activeId = null; },
    openProfileConsole,
    createService: config => ({ async metadata() { return { database: config.database, tables: [], views: [] }; },
      async _metadataQuery(sql) { return { rows: sql.startsWith('SELECT VERSION') ? [['8.4', 'app', 'dev@localhost']] : [['Ssl_cipher', '']] }; },
      async dispose() {} }) });
  return { stateValues, secretValues, state, secrets, manager,
    setActive(id) { activeId = id; }, setTrusted(value) { trusted = value; },
    get lastPassword() { return lastPassword; } };
}

test('MySQL For session survives reuse but expires at disconnect and on a fresh host', async () => {
  const f = fixture(), manager = f.manager();
  const saved = await manager.save({ profile: mysql(), password: 'session-pass',
    passwordPolicy: 'forSession', rememberPassword: false, verify: false });
  assert.equal(saved.passwordPolicy, 'forSession');
  assert.equal(saved.hasAvailablePassword, true);
  assert.equal(f.secretValues.size, 0);
  assert.equal(JSON.stringify([...f.stateValues]).includes('session-pass'), false);
  await manager.connect({ id: saved.id });
  assert.equal(f.lastPassword, 'session-pass');
  f.setActive(saved.id);
  await manager.disconnect();
  assert.equal(manager.list()[0].hasAvailablePassword, false);
  await assert.rejects(manager.connect({ id: saved.id }), /Enter the database password/);
  await manager.connect({ id: saved.id, password: 'new-session' });
  assert.equal(manager.list()[0].hasAvailablePassword, true);
  await manager.dispose();
  const restarted = f.manager('editor-run-2');
  assert.equal(restarted.list()[0].passwordPolicy, 'forSession');
  assert.equal(restarted.list()[0].hasAvailablePassword, false);
  await assert.rejects(restarted.connect({ id: saved.id }), /Enter the database password/);
  await restarted.dispose();
});

test('MariaDB Until restart survives disconnect and host reload but expires at a new editor run', async () => {
  const f = fixture(), manager = f.manager();
  const saved = await manager.save({ profile: { ...mysql(), provider: 'mariadb' },
    password: 'run-pass', passwordPolicy: 'untilRestart', rememberPassword: false, verify: false });
  await manager.connect({ id: saved.id });
  f.setActive(saved.id);
  await manager.disconnect();
  await manager.connect({ id: saved.id });
  assert.equal(f.lastPassword, 'run-pass');
  assert.equal(f.secretValues.size, 1);
  assert.equal(JSON.stringify([...f.stateValues]).includes('run-pass'), false);
  await manager.dispose();
  const reloaded = f.manager('editor-run-1');
  assert.equal(await reloaded.availablePassword(saved.id), true);
  await reloaded.connect({ id: saved.id });
  assert.equal(f.lastPassword, 'run-pass');
  await reloaded.dispose();
  const restarted = f.manager('editor-run-2');
  assert.equal(restarted.list()[0].passwordPolicy, 'untilRestart');
  assert.equal(await restarted.availablePassword(saved.id), false);
  assert.equal(f.secretValues.size, 0);
  await assert.rejects(restarted.connect({ id: saved.id }), /Enter the database password/);
  await restarted.dispose();
});

test('dedicated console retains a successful For session credential but not a failed one', async () => {
  let failOpen = true, openedPassword, openedOptions;
  const f = fixture({ async openProfileConsole(config, options) {
    if (failOpen) throw Error('connection rejected');
    openedPassword = config.password;
    openedOptions = options;
    return { opened: true };
  } });
  const manager = f.manager();
  const saved = await manager.save({ profile: mysql(), password: 'initial',
    passwordPolicy: 'forSession', rememberPassword: false, verify: false });
  manager.expireSessionPassword(saved.id);
  assert.equal(await manager.availablePassword(saved.id), false);
  await assert.rejects(manager.openDedicatedConsole({ id: saved.id, revision: saved.revision,
    password: 'rejected' }), /could not be verified/);
  assert.equal(await manager.availablePassword(saved.id), false);
  failOpen = false;
  assert.deepEqual(await manager.openDedicatedConsole({ id: saved.id, revision: saved.revision,
    password: 'console-pass', right: true, preview: true }), { opened: true });
  assert.equal(openedPassword, 'console-pass');
  assert.equal(openedOptions.right, true);
  assert.equal(openedOptions.preview, true);
  assert.equal(await manager.availablePassword(saved.id), true);
  assert.equal(f.secretValues.size, 0);
  assert.equal(JSON.stringify([...f.stateValues]).includes('console-pass'), false);
  await manager.dispose();
});

test('dedicated console renews Until restart credential only after it opens', async () => {
  let failOpen = true;
  const f = fixture({ async openProfileConsole() {
    if (failOpen) throw Error('connection rejected');
    return { opened: true };
  } });
  const manager = f.manager('editor-run-1');
  const saved = await manager.save({ profile: { ...mysql(), provider: 'mariadb' },
    password: 'initial', passwordPolicy: 'untilRestart', rememberPassword: false, verify: false });
  await assert.rejects(manager.openDedicatedConsole({ id: saved.id, revision: saved.revision,
    password: 'rejected' }), /could not be verified/);
  await manager.dispose();
  const afterFailure = f.manager('editor-run-1');
  await afterFailure.connect({ id: saved.id });
  assert.equal(f.lastPassword, 'initial');
  await afterFailure.dispose();
  failOpen = false;
  const renewed = f.manager('editor-run-1');
  await renewed.openDedicatedConsole({ id: saved.id, revision: saved.revision, password: 'console-run' });
  assert.equal(JSON.stringify([...f.stateValues]).includes('console-run'), false);
  await renewed.dispose();
  const reloaded = f.manager('editor-run-1');
  await reloaded.connect({ id: saved.id });
  assert.equal(f.lastPassword, 'console-run');
  await reloaded.dispose();
});

test('Never prompts at each UI connection and Forever persists only in SecretStorage', async () => {
  const f = fixture(), manager = f.manager();
  const never = await manager.save({ profile: mysql(), passwordPolicy: 'never', verify: false });
  let prompts = 0;
  const vscode = { window: { async showInputBox() { prompts++; return 'one-attempt'; } } };
  await promptProfileCredentials(vscode, never);
  await promptProfileCredentials(vscode, never);
  assert.equal(prompts, 2);
  const forever = await manager.save({ profile: never.profile, expectedRevision: never.revision,
    password: 'forever-pass', passwordPolicy: 'forever', rememberPassword: true });
  assert.equal(f.secretValues.size, 1);
  assert.equal(JSON.stringify([...f.stateValues]).includes('forever-pass'), false);
  await manager.dispose();
  const restarted = f.manager();
  await restarted.connect({ id: forever.id });
  assert.equal(f.lastPassword, 'forever-pass');
  await restarted.dispose();
});

test('editing a database endpoint cannot carry a temporary password to another host', async () => {
  const f = fixture(), manager = f.manager();
  const saved = await manager.save({ profile: mysql(), password: 'private-run',
    passwordPolicy: 'untilRestart', rememberPassword: false, verify: false });
  await assert.rejects(manager.save({ profile: { ...saved.profile, host: 'other.example' },
    expectedRevision: saved.revision, passwordPolicy: 'untilRestart', rememberPassword: false,
    verify: false }), /Enter a database password/);
  assert.equal(manager.list()[0].profile.host, '127.0.0.1');
  await manager.dispose();
});

test('changing SSH or TLS connection identity requires a fresh temporary password', async () => {
  const f = fixture(), manager = f.manager();
  const saved = await manager.save({ profile: mysql(), password: 'private-run',
    passwordPolicy: 'untilRestart', rememberPassword: false, verify: false });
  for (const profile of [
    { ...saved.profile, tls: { mode: 'verify', serverName: 'db.example.com' } },
    { ...saved.profile, ssh: { host: 'jump.example.com', port: 22, user: 'dev',
      authentication: 'password', hostFingerprint: `SHA256:${'A'.repeat(43)}` } }
  ]) {
    await assert.rejects(manager.save({ profile, expectedRevision: saved.revision,
      passwordPolicy: 'untilRestart', rememberPassword: false, verify: false }),
    /Enter a database password/);
  }
  assert.equal(manager.list()[0].profile.ssh, null);
  assert.equal(manager.list()[0].profile.tls.mode, 'disabled');
  await manager.dispose();
});

test('trust loss still lets a disconnected source expire its session password', async () => {
  const f = fixture(), manager = f.manager();
  const saved = await manager.save({ profile: mysql(), password: 'session-pass',
    passwordPolicy: 'forSession', rememberPassword: false, verify: false });
  f.setTrusted(false);
  assert.equal(manager.expireSessionPassword(saved.id), true);
  f.setTrusted(true);
  assert.equal(await manager.availablePassword(saved.id), false);
  await manager.dispose();
});

test('PostgreSQL session and run policies keep secrets out of persistent state', async () => {
  const f = fixture(), store = createPostgreSqlPasswordStore(f.state, f.secrets,
    { sessionId: 'editor-run-1' });
  await store.withPolicyChange(pgId, 'forSession', 'session-pg', async () => {});
  assert.equal(store.policy(pgId), 'forSession');
  assert.equal(await store.read(pgId), 'session-pg');
  assert.equal(f.secretValues.size, 0);
  store.expireSession(pgId);
  assert.equal(await store.read(pgId), undefined);
  await store.rememberForConnection(pgId, 'next-pg');
  assert.equal(await store.read(pgId), 'next-pg');
  await store.withPolicyChange(pgId, 'untilRestart', 'run-pg', async () => {});
  store.expireSession(pgId);
  assert.equal(await store.read(pgId), 'run-pg');
  assert.equal(f.secretValues.size, 1);
  assert.equal(JSON.stringify([...f.stateValues]).includes('run-pg'), false);
  store.close();
  const reloaded = createPostgreSqlPasswordStore(f.state, f.secrets,
    { sessionId: 'editor-run-1' });
  assert.equal(await reloaded.read(pgId), 'run-pg');
  const restarted = createPostgreSqlPasswordStore(f.state, f.secrets,
    { sessionId: 'editor-run-2' });
  assert.equal(restarted.policy(pgId), 'untilRestart');
  assert.equal(await restarted.read(pgId), undefined);
  assert.equal(restarted.availablePassword(pgId), false);
  assert.equal(f.secretValues.size, 0);
});

test('PostgreSQL temporary policy change rolls back when profile save fails', async () => {
  const f = fixture(), store = createPostgreSqlPasswordStore(f.state, f.secrets,
    { sessionId: 'editor-run-1' });
  await store.withPolicyChange(pgId, 'untilRestart', 'original', async () => {});
  await assert.rejects(store.withPolicyChange(pgId, 'forSession', 'replacement', async () => {
    throw Error('profile save failed');
  }), /profile save failed/);
  assert.equal(store.policy(pgId), 'untilRestart');
  assert.equal(await store.read(pgId), 'original');
  assert.equal(JSON.stringify([...f.stateValues]).includes('original'), false);
});
