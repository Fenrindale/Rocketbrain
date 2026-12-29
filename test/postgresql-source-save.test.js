'use strict';

// Saving and testing a PostgreSQL source in the data source window: how often it asks, and what it says when it cannot go on.

const assert = require('node:assert/strict');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { test } = require('node:test');
const { createDataSourceDialogSession } = require('../src/db/data-source-dialog-session');
const { registerJdbc } = require('../src/db/jdbc-vscode');
const { safeJdbcError, withEngineSentence } = require('../src/db/jdbc-safe-error');
const { rowsBelow } = require('./helpers/tree-rows');

const jar = path.resolve('postgresql.jar'), key = 'rocketbrain.jdbc.profiles.v1', id = randomUUID();
const saved = { id, name: 'Shop', user: 'reader', selectedVersion: id, versions: [{ id, name: 'Driver', jar, driverClass: 'org.postgresql.Driver', sha256: 'b'.repeat(64), size: 1024, libraries: [] }],
  postgresql: { host: '127.0.0.1', port: 5432, database: 'shop', schema: 'public', tls: 'loopback' } };

function own({ profiles = [], approves = true, type = [], store = async () => {}, notice = async () => {}, sources } = {}) {
  const values = new Map([[key, { version: 2, profiles }]]), kept = new Map(), commands = new Map(), said = [], none = { dispose() {} }, plans = new Map(), calls = []; let explorer;
  const api = registerJdbc({ env: { sessionId: 'run' }, workspace: { isTrusted: true, getConfiguration: () => ({ get: () => null }), registerTextDocumentContentProvider: () => none },
    commands: { registerCommand(name, run) { commands.set(name, run); return none; }, executeCommand: async () => undefined },
    window: { async showWarningMessage() { calls.push('approve'); return approves ? 'Approve Exact JARs' : undefined; }, async showErrorMessage(text) { said.push(text); }, showInformationMessage: notice,
      async showInputBox() { return type.shift(); }, withProgress: (_options, work) => work({}, { isCancellationRequested: false, onCancellationRequested: () => none }) },
    ProgressLocation: {}, TreeItemCollapsibleState: {}, ThemeIcon: class {}, TreeItem: class {} },
  { workspaceState: { get: (name, fallback) => structuredClone(values.get(name)) ?? fallback, async update(name, value) { values.set(name, structuredClone(value)); } },
    secrets: { get: async name => kept.get(name), async store(name, value) { await store(); kept.set(name, value); }, async delete(name) { kept.delete(name); } }, subscriptions: [] },
  { attachJdbcSource(tree) { explorer = tree; }, refreshDatabaseExplorer() {} }, { getJavaHome: () => path.resolve('jdk'), sources });
  let active;
  if (!sources) Object.assign(api, {
    async prepare(plan) { const made = randomUUID(); plans.set(made, plan); return { ...plan, id: made, classpathFingerprint: plan.jar === jar ? api.list().find(item => item.id === id)?.classpathFingerprint ?? 'a'.repeat(64) : 'c'.repeat(64), sha256: 'b'.repeat(64), libraries: [] }; },
    async testPrepared(made, { password }) { calls.push('test'); assert.ok(plans.has(made)); if (password !== 'right') throw Object.assign(Error('refused'), { code: 'ROCKETBRAIN_JDBC_SERVER', sqlState: '28P01' }); return { connection: { catalog: 'shop', version: '18' } }; },
    async save(made) { calls.push('save'); const plan = plans.get(made); values.get(key).profiles.push({ ...saved, id: made, name: plan.name, user: plan.user, postgresql: plan.postgresql }); return { id: made }; },
    async open(profile) { active = { id: profile }; return { connection: { product: 'PostgreSQL' } }; }, active: () => active, close() { calls.push('close'); active = undefined; } });
  const profile = { name: 'New', host: '127.0.0.1', port: 5432, user: 'reader', database: 'shop', schema: 'public', postgresqlTls: 'loopback', ca: '', jar, connectionType: 'default' };
  return { api, explorer, adapter: api.dialogAdapter, profile, calls, said, kept, run: (name, ...args) => commands.get(name)(...args) };
}

test('closing the open source leaves the connect of another one alone', async () => {
  const other = { ...structuredClone(saved), id: randomUUID(), name: 'Other', postgresql: { ...saved.postgresql, database: 'other' } };
  const at = own({ profiles: [structuredClone(saved), other], sources: { run: ({ credential, signal }) => credential.url.includes('/shop') ? Promise.resolve({ connection: { product: 'PostgreSQL' }, objects: [] }) :
    new Promise((resolve, reject) => { at.answer = () => resolve({ connection: { product: 'PostgreSQL' }, objects: [] }); signal.addEventListener('abort', () => reject(Error('stopped')), { once: true }); }) } });
  const open = name => { const row = at.adapter.list().find(item => item.profile.name === name); return at.adapter.openSaved({ id: row.id, revision: row.revision, password: 'right' }); };
  await open('Shop');
  const connecting = open('Other');
  for (let tries = 0; !at.answer && tries < 100; tries++) await new Promise(resolve => setImmediate(resolve));
  at.adapter.stopConnecting(id); at.api.close();
  assert.equal(at.api.active(), null);
  at.answer(); await connecting;
  assert.equal(at.api.active().id, other.id);
  at.api.dispose();
});

test('a new source with a password to keep is checked and saved with one approval of its driver', async () => {
  const at = own();
  const row = await at.adapter.save({ profile: at.profile, password: 'right', passwordPolicy: 'forever', rememberPassword: true, verify: true });
  assert.deepEqual(at.calls, ['approve', 'test', 'save']);
  assert.deepEqual([row.profile.name, row.hasSavedPassword, at.kept.size], ['New', true, 1]);
  await at.adapter.test({ profile: row.profile });
  assert.equal(at.calls.at(-1), 'test', 'the approved server still receives the saved password');
  at.api.dispose();
  const wrong = own();
  await assert.rejects(wrong.adapter.save({ profile: wrong.profile, password: 'wrong', passwordPolicy: 'forever', rememberPassword: true, verify: true }), { sqlState: '28P01' });
  assert.deepEqual([wrong.calls, wrong.adapter.list().length, wrong.kept.size], [['approve', 'test'], 0, 0], 'nothing is kept of a password that the server refuses');
  wrong.api.dispose();
});

test('Test Connection says that the password is missing, and that the driver was not approved', async () => {
  const at = own({ profiles: [structuredClone(saved)], approves: false }), manager = { list: () => [], async test() {}, async save() {}, async remove() {} };
  const dialog = createDataSourceDialogSession(manager, { jdbcAdapter: at.adapter, selectedId: id });
  const words = async more => (await dialog.dispatch({ action: 'test', ...more })).selected.test.diagnostics.message;
  assert.equal(await words(), 'Enter a PostgreSQL password for this test.');
  await dialog.dispatch({ action: 'edit', values: { port: 5433 } });
  assert.equal(await words({ password: 'right' }), 'The PostgreSQL driver approval was cancelled.');
  at.api.dispose();
});

test('Disconnect on the row of a source that is still connecting ends it, and no error is told', async () => {
  const at = own({ profiles: [structuredClone(saved)], type: ['right'], sources: { run: ({ signal }) => new Promise((_resolve, reject) => {
    at.asked = true; signal.addEventListener('abort', () => reject(Object.assign(Error('stopped'), { code: 'ROCKETBRAIN_JDBC_CANCELLED' })), { once: true }); }) } });
  const connecting = at.run('rocketbrain.jdbc.openProfile', id);
  for (let tries = 0; !at.asked && tries < 100; tries++) await new Promise(resolve => setImmediate(resolve));
  at.adapter.stopConnecting(randomUUID());
  at.adapter.stopConnecting(id);
  assert.equal(await Promise.race([connecting, new Promise(resolve => setTimeout(resolve, 2000, 'still connecting').unref())]), undefined);
  assert.deepEqual([at.asked, at.said, at.api.active()], [true, [], null]);
  at.api.dispose();
});

test('a connection whose password cannot be kept is closed again, and the reason is told', async () => {
  const at = own({ profiles: [structuredClone(saved)], type: ['right'], store: async () => { throw Error('no key store'); } });
  const row = at.adapter.list()[0];
  await at.adapter.save({ profile: row.profile, expectedRevision: row.revision, passwordPolicy: 'forever', rememberPassword: true });
  await at.run('rocketbrain.jdbc.openProfile', id);
  assert.equal(at.said.length, 1);
  assert.equal(at.api.active(), undefined);
  assert.deepEqual(at.calls, ['close']);
  at.api.dispose();
});

test('the driver is approved once: not again by the next test, by OK or for the saved source, but for another server', async () => {
  const at = own(), draft = { ...at.profile, id: randomUUID() }, asked = () => at.calls.filter(call => call === 'approve').length;
  await at.adapter.test({ profile: draft, password: 'right' });
  await assert.rejects(at.adapter.test({ profile: draft, password: 'wrong' }), { sqlState: '28P01' });
  await at.adapter.save({ profile: draft, password: 'right', passwordPolicy: 'never' });
  assert.equal(asked(), 1);
  await at.adapter.test({ profile: { ...draft, port: 5433 }, password: 'right' });
  assert.equal(asked(), 2, 'the question tells how the connection to this server is protected');
  at.api.dispose();
  const known = own({ profiles: [structuredClone(saved)] }), row = known.adapter.list()[0];
  await known.adapter.test({ profile: row.profile, password: 'right' });
  assert.deepEqual(known.calls, ['test'], 'these JARs were approved when the source was saved');
  await known.adapter.test({ profile: { ...row.profile, jar: path.resolve('newer.jar') }, password: 'right' });
  assert.deepEqual(known.calls, ['test', 'approve', 'test']);
  known.api.dispose();
});

test('a connection is there for its consoles while the notice about it still stands', async () => {
  const at = own({ profiles: [structuredClone(saved)], type: ['right'], notice: () => new Promise(() => {}) });
  const opened = await Promise.race([at.run('rocketbrain.jdbc.openProfile', id), new Promise(resolve => setTimeout(resolve, 2000, 'still waiting').unref())]);
  assert.equal(opened.connection?.product, 'PostgreSQL');
  at.api.dispose();
});

test('a source is renamed and another one removed while a third is still being connected, and a refusal says why', async () => {
  const ids = [id, randomUUID(), randomUUID()], names = ['Shop', 'Stock', 'Old']; let answer;
  const profiles = ids.map((own, at) => ({ ...structuredClone(saved), id: own, name: names[at] }));
  const at = own({ profiles, type: ['right'], sources: { find: () => undefined, run: () => new Promise(resolve => { answer = () => resolve({ connection: { product: 'PostgreSQL', catalog: 'shop', schema: 'public', version: '18' }, objects: [] }); }) } });
  const row = name => at.adapter.list().find(item => item.profile.name === name);
  const connecting = at.run('rocketbrain.jdbc.openProfile', id);
  while (!answer) await new Promise(resolve => setImmediate(resolve));
  const renamed = at.adapter.save({ profile: { ...row('Stock').profile, name: 'Store' }, expectedRevision: row('Stock').revision, passwordPolicy: 'never' });
  const removed = at.adapter.remove({ id: ids[2], expectedRevision: row('Old').revision });
  answer();
  assert.equal((await connecting).connection.product, 'PostgreSQL');
  assert.equal((await renamed).profile.name, 'Store');
  await removed;
  assert.deepEqual(at.adapter.list().map(item => item.profile.name), ['Shop', 'Store']);
  assert.equal(at.api.active().id, id);
  const twice = await at.adapter.save({ profile: { ...row('Store').profile, name: 'Shop' }, expectedRevision: row('Store').revision, passwordPolicy: 'never' }).catch(error => error);
  assert.equal(safeJdbcError(twice), 'Choose a unique JDBC profile name.');
  assert.deepEqual(at.said, []);
  at.api.dispose();
});

test('a table that cannot be read says what the driver said', async () => {
  const at = own({ profiles: [structuredClone(saved)], type: ['right'], sources: { find: () => undefined, async run({ operation }) {
    if (operation === 'catalog') return { connection: { product: 'PostgreSQL', catalog: 'shop', schema: 'public', version: '18' }, objects: [{ catalog: 'shop', schema: 'public', name: 'books', kind: 'TABLE' }] };
    throw withEngineSentence(Object.assign(Error('The JDBC operation failed (SQLSTATE 08001).'), { code: 'ROCKETBRAIN_JDBC_SERVER', sqlState: '08001' }), '[08001] Connection to 127.0.0.1:5432 refused.');
  } } });
  await at.run('rocketbrain.jdbc.openProfile', id);
  const [table] = (await rowsBelow(at.explorer, at.explorer.getChildren()[0])).filter(row => row.kind === 'jdbc-object');
  await assert.rejects(async () => at.explorer.getChildren(table), { message: '[08001] Connection to 127.0.0.1:5432 refused.' });
  at.api.dispose();
});
