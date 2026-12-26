'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { test } = require('node:test');
const { registerJdbc, expirePreviousPasswordOnOpen } = require('../src/db/jdbc-vscode');
const { createDataSourceDialogSession } = require('../src/db/data-source-dialog-session');

const id = '00000000-0000-4000-a000-000000000073';
const profileKey = 'rocketbrain.jdbc.profiles.v1';

test('PostgreSQL central Test, Forever Apply, reconnect, Never, Cancel and removal use SecretStorage', async () => {
  const stored = new Map([[profileKey, { version: 2, profiles: [{ id, name: 'Postgres', user: 'reader',
    selectedVersion: id, versions: [{ id, name: 'Initial driver', jar: path.resolve('postgresql.jar'),
      driverClass: 'org.postgresql.Driver', sha256: 'b'.repeat(64), size: 1024, libraries: [] }],
    postgresql: { host: '127.0.0.1', port: 5432, database: 'postgres', schema: 'public', tls: 'loopback' } }] }]]);
  const osSecrets = new Map(), calls = [], commands = new Map(), disposable = { dispose() {} };
  const context = { workspaceState: { get: key => structuredClone(stored.get(key)),
    async update(key, value) { stored.set(key, structuredClone(value)); } },
    secrets: { get: key => osSecrets.get(key), async store(key, value) { osSecrets.set(key, value); },
      async delete(key) { osSecrets.delete(key); } }, subscriptions: [] };
  const vscode = { workspace: { isTrusted: true, getConfiguration: () => ({ get: () => null }),
    registerTextDocumentContentProvider: () => disposable },
  commands: { registerCommand(name, handler) { commands.set(name, handler); return disposable; },
    executeCommand: async () => undefined },
  window: { async showWarningMessage() { return 'Approve Exact JARs'; },
    async showInputBox({ title }) { if (title === 'JDBC Password') assert.fail('saved password must be reused'); return 'reader'; },
    async showInformationMessage() {}, async showErrorMessage(message) { assert.fail(message); },
    withProgress(_options, action) { return action({}, { isCancellationRequested: false,
      onCancellationRequested: () => disposable }); } },
  ProgressLocation: { Notification: 1 }, TreeItemCollapsibleState: { Collapsed: 1, None: 0 },
  ThemeIcon: class {}, TreeItem: class {} };
  const makeApi = () => {
    const api = registerJdbc(vscode, context, { attachJdbcSource() {}, refreshDatabaseExplorer() {} });
    api.prepare = async () => ({ id, jar: path.resolve('postgresql.jar'), driverClass: 'org.postgresql.Driver',
      classpathFingerprint: 'a'.repeat(64), sha256: 'b'.repeat(64), libraries: [] });
    api.testPrepared = async (_id, input) => { calls.push(['test', input.password]);
      return { connection: { catalog: 'postgres', version: '17.0' } }; };
    return api;
  };
  let api = makeApi();
  let row = api.dialogAdapter.list()[0];
  assert.equal(row.hasSavedPassword, false, 'old profiles migrate to Never');
  const manager = { list: () => [], async test() {}, async save() {}, async remove() {} };
  let dialog = createDataSourceDialogSession(manager, { jdbcAdapter: api.dialogAdapter, selectedId: id });
  await dialog.dispatch({ action: 'passwordPolicy', value: 'forever' });
  let state = await dialog.dispatch({ action: 'test', password: 'test-only' });
  assert.equal(state.selected.test.ok, true);
  assert.equal(osSecrets.size, 0, 'Test must not save a credential');
  state = await dialog.dispatch({ action: 'apply', credentialsById: { [id]: { password: 'saved-value' } } });
  assert.equal(state.selected.hasSavedPassword, true);
  assert.equal(state.selected.passwordPolicy, 'forever');
  assert.equal(osSecrets.size, 1);
  assert.equal(JSON.stringify([...stored]).includes('saved-value'), false);
  assert.deepEqual(calls, [['test', 'test-only'], ['test', 'saved-value']]);
  row = api.dialogAdapter.list()[0];
  await dialog.dispatch({ action: 'edit', values: { name: 'Discarded' } });
  await dialog.dispatch({ action: 'cancel' });
  assert.equal(api.dialogAdapter.list()[0].profile.name, 'Postgres');
  api.dispose();
  api = makeApi();
  row = api.dialogAdapter.list()[0];
  assert.equal(row.hasSavedPassword, true);
  const reused = await api.dialogAdapter.test({ profile: row.profile });
  assert.equal(reused.database, 'postgres');
  let opened;
  api.open = async (_id, credential) => { opened = credential; return { connection: { product: 'PostgreSQL' } }; };
  await commands.get('rocketbrain.jdbc.openProfile')(id);
  assert.equal(opened.password, 'saved-value');
  dialog = createDataSourceDialogSession(manager, { jdbcAdapter: api.dialogAdapter, selectedId: id });
  await dialog.dispatch({ action: 'passwordPolicy', value: 'never' });
  state = await dialog.dispatch({ action: 'apply' });
  assert.equal(state.selected.hasSavedPassword, false);
  assert.equal(osSecrets.size, 0);
  dialog = createDataSourceDialogSession(manager, { jdbcAdapter: api.dialogAdapter, selectedId: id });
  await dialog.dispatch({ action: 'passwordPolicy', value: 'forever' });
  state = await dialog.dispatch({ action: 'apply', credentialsById: { [id]: { password: 'second-value' } } });
  assert.equal(state.selected.hasSavedPassword, true);
  row = api.dialogAdapter.list()[0];
  await assert.rejects(api.dialogAdapter.remove({ id, expectedRevision: 'stale' }), /changed/);
  assert.equal(osSecrets.size, 1, 'rejected removal keeps the saved credential');
  await api.dialogAdapter.remove({ id, expectedRevision: row.revision });
  assert.equal(osSecrets.size, 0);
  assert.equal(api.dialogAdapter.list().length, 0);
  api.dispose();
});

test('a JDBC user override gets a fresh password without reading or replacing the configured account secret', async () => {
  const scope = '00000000-0000-4000-a000-000000000074';
  const secretKey = `rocketbrain.jdbc.postgresql.${scope}.${id}`;
  const stored = new Map([
    [profileKey, { version: 2, profiles: [{ id, name: 'Postgres', user: 'reader',
      selectedVersion: id, versions: [{ id, name: 'Driver', jar: path.resolve('postgresql.jar'),
        driverClass: 'org.postgresql.Driver', sha256: 'b'.repeat(64), size: 1024, libraries: [] }],
      postgresql: { host: '127.0.0.1', port: 5432, database: 'postgres', schema: 'public', tls: 'loopback' } }] }],
    ['rocketbrain.jdbc.postgresqlSecretScope.v1', scope],
    ['rocketbrain.jdbc.postgresqlSavedPasswords.v1', [id]],
    ['rocketbrain.jdbc.postgresqlPasswordPolicies.v1', { [id]: 'forever' }]
  ]);
  const secrets = new Map([[secretKey, 'reader-secret']]);
  const commands = new Map(), opens = [], passwordPrompts = [];
  let selectedUser = 'other';
  // Another user can be entered from the list of the approved drivers.
  const pick = async items => items.find(item => item.item) ?? items[0];
  const disposable = { dispose() {} };
  const vscode = { workspace: { isTrusted: true, getConfiguration: () => ({ get: () => null }),
    registerTextDocumentContentProvider: () => disposable },
  commands: { registerCommand(name, handler) { commands.set(name, handler); return disposable; },
    executeCommand: async () => undefined },
  window: { showQuickPick: pick, async showInputBox({ title }) {
    if (title === 'JDBC User Name') return selectedUser;
    if (title === 'JDBC Password · Postgres') { passwordPrompts.push(selectedUser); return 'override-secret'; }
    assert.fail(`Unexpected prompt: ${title}`);
  }, async showInformationMessage() {}, async showErrorMessage(message) { assert.fail(message); },
    withProgress(_options, action) { return action({}, { isCancellationRequested: false,
      onCancellationRequested: () => disposable }); } },
  env: { sessionId: 'session-074' },
  ProgressLocation: { Notification: 1 }, TreeItemCollapsibleState: { Collapsed: 1, None: 0 },
  ThemeIcon: class {}, TreeItem: class {} };
  const context = { workspaceState: { get: key => structuredClone(stored.get(key)),
    async update(key, value) { stored.set(key, structuredClone(value)); } },
  secrets: { get: async key => secrets.get(key), async store(key, value) { secrets.set(key, value); },
    async delete(key) { secrets.delete(key); } }, subscriptions: [] };
  const api = registerJdbc(vscode, context, { attachJdbcSource() {}, refreshDatabaseExplorer() {} });
  api.open = async (_id, credential) => { opens.push(credential); return { connection: { product: 'PostgreSQL' } }; };
  await commands.get('rocketbrain.jdbc.profiles')();
  assert.deepEqual(opens[0], { url: '', user: 'other', password: 'override-secret' });
  assert.deepEqual(passwordPrompts, ['other']);
  assert.equal(secrets.get(secretKey), 'reader-secret');
  selectedUser = 'reader';
  await commands.get('rocketbrain.jdbc.openProfile')(id);
  assert.deepEqual(opens[1], { url: '', user: 'reader', password: 'reader-secret' });
  assert.deepEqual(passwordPrompts, ['other']);
  api.dispose();
});

test('all JDBC opens expire a prior session password only after a successful source switch', async () => {
  let active = 'pg-source', fail = false;
  const expired = [];
  const api = { active: () => active && { id: active }, async open(id) {
    if (fail) throw Error('Connection refused');
    active = id; return { connection: { product: 'Fixture' } };
  } };
  expirePreviousPasswordOnOpen(api, { expireSession: id => expired.push(id) });
  fail = true;
  await assert.rejects(api.open('custom-source'), /Connection refused/);
  assert.deepEqual(expired, []);
  fail = false;
  await api.open('custom-source');
  assert.deepEqual(expired, ['pg-source']);
  await api.open('another-source');
  assert.deepEqual(expired, ['pg-source', 'custom-source']);
});
