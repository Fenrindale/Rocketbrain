'use strict';

// A password goes only to the place it was typed for: not to a copy on another server, not to the new address of a source that connected with the
// old one meanwhile, and not where another window, an older version or a hand changed the record of the project.

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { createDataSourceDialogSession } = require('../src/db/data-source-dialog-session');
const { createConnectionProfiles } = require('../src/db/connection-profiles');
const { registerConnectionProfiles } = require('../src/db/connection-profiles-vscode');
const { createDataGripProjectProfileState } = require('../src/db/datagrip-project-profile-state');
const h2 = require('../src/db/h2-dialog-adapter');
const { driverVersion, h2Source, h2Sources, inspected, jar, jdbcKey, jdbcSources, memory, noManager, passwordsIn, postgresCatalog, postgresSource, secretsOf, wait } = require('./support/source-kit');

/** Duplicates a source, changes the copy and applies both, with a password that was typed for the original. */
async function copyWith(dialog, id, values) {
  await dialog.dispatch({ action: 'duplicate' }); await dialog.dispatch({ action: 'edit', values });
  return dialog.dispatch({ action: 'apply', credentialsById: { [id]: { password: 'typed-for-A' } } });
}
/** A MySQL manager whose servers take each password. */
function mysql() {
  const sent = [], kept = new Map();
  const api = createConnectionProfiles({ state: memory().state, secrets: secretsOf(kept), isTrusted: () => true, connect: async () => 'id', disconnect() {}, getActiveProfile: () => null,
    createService: config => ({ async metadata() { sent.push([config.host, config.password]); return { database: config.database, tables: [], views: [] }; }, async dispose() {},
      async _metadataQuery(sql) { return { rows: sql.startsWith('SELECT VERSION') ? [['8.4', 'app', 'dev@localhost']] : sql.startsWith('SHOW') ? [['Ssl_cipher', '']] : [['app']] }; } }) });
  const save = () => api.save({ profile: { name: 'Local dev', host: '127.0.0.1', port: 3306, user: 'dev', database: 'app', provider: 'mysql', connectionType: 'default', tls: { mode: 'disabled' }, sessionControl: 'single-shared' },
    passwordPolicy: 'forever', rememberPassword: true, password: 'old', verify: true });
  return { api, sent, kept, save };
}

test('a copy gets the password that was typed for the original on the same server only', async () => {
  for (const [values, answer, sent] of [[{ host: 'other.example.org' }, 'asks', []], [{ user: 'other' }, 'asks', []], [{ database: 'other' }, 'connected', [['db.example.org:9092', 'sa', 'typed-for-A']]]]) {
    const f = h2Sources(), row = await f.adapter.save({ profile: h2Source(), passwordPolicy: 'forever' });
    const state = await copyWith(createDataSourceDialogSession(noManager, { h2Adapter: f.adapter, selectedId: row.id }), row.id, values);
    assert.equal(state.problem, null);
    const copy = f.adapter.list().find(item => item.id !== row.id);
    assert.deepEqual([copy.hasSavedPassword, await f.connect(copy.id), f.sent], [answer === 'connected', answer, sent], JSON.stringify(values));
  }
});

test('the password of the original goes by where its draft points to, not by where it was', async () => {
  const f = h2Sources(), row = await f.adapter.save({ profile: h2Source(), passwordPolicy: 'forever' });
  const dialog = createDataSourceDialogSession(noManager, { h2Adapter: f.adapter, selectedId: row.id });
  await dialog.dispatch({ action: 'duplicate' });
  await dialog.dispatch({ action: 'select', id: row.id }); await dialog.dispatch({ action: 'edit', values: { host: 'new.example.org' } });
  const state = await dialog.dispatch({ action: 'apply', credentialsById: { [row.id]: { password: 'typed-for-new' } } });
  assert.equal(state.problem, null);
  assert.deepEqual(f.adapter.list().map(item => [item.profile.host, item.hasSavedPassword]).sort(), [['db.example.org', false], ['new.example.org', true]]);
});

test('a PostgreSQL and a MySQL copy on another server are not even checked with it', async () => {
  const source = postgresSource(), sent = [], plans = new Map(), at = jdbcSources({ profiles: [source], run: async () => assert.fail('nothing connects') });
  // The check before a source is saved runs in a Java process of its own.
  at.api.prepare = async plan => { const id = randomUUID(); plans.set(id, plan); return { ...plan, id, classpathFingerprint: 'a'.repeat(64), sha256: 'b'.repeat(64), libraries: [] }; };
  at.api.testPrepared = async (id, { password }) => { sent.push([plans.get(id).postgresql.host, password]); return { connection: { catalog: 'shop', version: '18' } }; };
  at.api.save = async id => { const { name, user, postgresql } = plans.get(id); at.values.get(jdbcKey).profiles.push({ ...postgresSource(), id, name, user, postgresql }); return { id }; };
  const row = at.adapter.list()[0];
  await at.adapter.save({ profile: row.profile, expectedRevision: row.revision, passwordPolicy: 'forever', rememberPassword: true });
  await copyWith(createDataSourceDialogSession(noManager, { jdbcAdapter: at.adapter, selectedId: source.id }), source.id, { host: 'other.example.org', postgresqlTls: 'disable' });
  const copy = at.adapter.list().find(item => item.id !== source.id); at.api.dispose();
  assert.deepEqual([copy.profile.host, copy.hasSavedPassword, sent.filter(([host]) => host !== '127.0.0.1')], ['other.example.org', false, []]);
  const own = mysql(), saved = await own.save(); own.sent.length = 0;
  await copyWith(createDataSourceDialogSession(own.api, { selectedId: saved.id }), saved.id, { host: 'other.example.org' });
  await own.api.dispose?.();
  assert.deepEqual([own.sent.filter(([host]) => host !== '127.0.0.1'), [...own.kept.values()].includes('typed-for-A')], [[], false]);
});

test('a password that was typed for a saved source is kept by OK, as the Save box says', async () => {
  for (const before of ['old', undefined]) {
    const f = h2Sources(), row = await f.adapter.save({ profile: h2Source(), password: before, passwordPolicy: 'forever' });
    const dialog = createDataSourceDialogSession(noManager, { h2Adapter: f.adapter, selectedId: row.id });
    assert.equal((await dialog.dispatch({ action: 'test', password: 'new' })).selected.test.ok, true); f.sent.length = 0;
    assert.equal((await dialog.dispatch({ action: 'ok', credentialsById: { [row.id]: { password: 'new' } } })).closed, true);
    assert.deepEqual([await f.connect(row.id), f.sent.map(item => item[2]), passwordsIn(f.kept)], ['connected', ['new'], ['new']]);
  }
  const f = h2Sources(), row = await f.adapter.save({ profile: h2Source(), passwordPolicy: 'never' });
  await createDataSourceDialogSession(noManager, { h2Adapter: f.adapter, selectedId: row.id }).dispatch({ action: 'ok', credentialsById: { [row.id]: { password: 'new' } } });
  assert.deepEqual([f.adapter.list()[0].revision, f.kept.size], [row.revision, 0], 'Never: nothing changed');
  const own = mysql(), saved = await own.save(), dialog = createDataSourceDialogSession(own.api, { selectedId: saved.id });
  await dialog.dispatch({ action: 'ok', credentialsById: { [saved.id]: { password: 'new' } } });
  await own.api.dispose?.();
  assert.deepEqual([...own.kept.values()], ['new'], 'MySQL');
});

/** A server that answers only when it is told to, or when its connect is stopped. */
function slowServer() {
  const s = { sent: [], stopped: 0 };
  s.run = ({ credential, signal }) => { s.sent.push([credential.url.replace(/\?.*/u, ''), credential.password]); if (s.isQuick) return Promise.resolve(postgresCatalog);
    return new Promise((resolve, reject) => { s.answer = () => resolve(postgresCatalog); signal?.addEventListener('abort', () => { s.stopped++; reject(Object.assign(Error('stopped'), { code: 'ROCKETBRAIN_JDBC_CANCELLED' })); }, { once: true }); }); };
  s.asked = async () => { for (let tries = 0; !s.answer && tries < 400; tries++) await wait(2); assert.ok(s.answer, 'the connect began'); };
  return s;
}

test('PostgreSQL: an address that is saved while the source connects ends the connect, whose password is not kept for the new one', async () => {
  for (const change of [{ host: 'localhost' }, { port: 6000 }, { user: 'other' }]) {
    const source = postgresSource(), s = slowServer(), at = jdbcSources({ profiles: [source], type: ['typed-for-old'], run: s.run });
    const save = (more, row = at.adapter.list()[0]) => at.adapter.save({ profile: { ...row.profile, ...more }, expectedRevision: row.revision, passwordPolicy: 'forever', rememberPassword: true });
    await save();
    const connecting = at.run('rocketbrain.jdbc.openProfile', source.id); await s.asked();
    const saving = save(change).then(() => 'saved');
    const outcome = await Promise.race([saving, wait(3000).then(() => 'still waiting for the server')]);
    s.answer(); await connecting; await saving;
    const now = at.adapter.list()[0]; s.isQuick = true; s.sent.length = 0;
    await at.run('rocketbrain.jdbc.openProfile', source.id); at.api.dispose();
    assert.deepEqual([outcome, s.stopped, now.hasSavedPassword, at.kept.size, s.sent, at.said], ['saved', 1, false, 0, [], []], JSON.stringify(change));
  }
});

test('PostgreSQL never reuses a saved password after another window moves the profile to a different server', async t => {
  for (const policy of ['forSession', 'untilRestart', 'forever']) {
    const calls = [], at = jdbcSources({ profiles: [postgresSource()], run: async options => { calls.push(options.credential.url); return postgresCatalog; } });
    t.after(() => at.api.dispose());
    const [before] = at.adapter.list();
    await at.adapter.save({ profile: before.profile, expectedRevision: before.revision, password: 'for-original',
      passwordPolicy: policy, rememberPassword: policy === 'forever' });
    at.values.get(jdbcKey).profiles[0].postgresql.port++;
    const [moved] = at.adapter.list();
    await assert.rejects(at.adapter.openSaved({ id: moved.id, revision: moved.revision }), { passwordNeeded: true });
    await assert.rejects(at.adapter.test({ profile: moved.profile }), /Enter a PostgreSQL password/);
    await at.run('rocketbrain.jdbc.openProfile', moved.id);
    assert.deepEqual(calls, []);
    assert.equal(at.asked.length, 1);
  }
});

test('a password prompt cannot send its answer to a different PostgreSQL or custom JDBC endpoint', async t => {
  const source = postgresSource(), id = randomUUID(), driver = { id, name: 'Own', selectedVersion: id, versions: [driverVersion(id, 'org.example.Driver')] };
  const question = Promise.withResolvers(), asked = Promise.withResolvers(), calls = [];
  const at = jdbcSources({ profiles: [source, driver], type: { shift() { asked.resolve(); return question.promise; } },
    run: async options => { calls.push(options.credential.url); return postgresCatalog; } });
  t.after(() => at.api.dispose());
  const sources = at.api.dialogSourceAdapter;
  const row = await sources.save({ profile: { name: 'Own source', driverId: id, jdbcUrl: 'jdbc:own://one.example.org/shop', user: 'sa' } });
  const pg = at.run('rocketbrain.jdbc.openProfile', source.id);
  await asked.promise;
  const custom = at.run('rocketbrain.jdbc.openSource', { sourceId: row.id });
  assert.equal(at.asked.length, 2);
  source.postgresql.port++;
  await sources.save({ profile: { ...row.profile, jdbcUrl: 'jdbc:own://two.example.org/shop' }, expectedRevision: row.revision });
  question.resolve('typed-for-old');
  await Promise.all([pg, custom]);
  assert.deepEqual(calls, []);
  assert.equal(at.api.active(), null);
});

test('a source that is removed or saved ends its connect, also one with an own driver, and nothing is told', async () => {
  const id = randomUUID(), driver = { id, name: 'Own', user: '', selectedVersion: id, versions: [driverVersion(id, 'org.example.Driver')] };
  for (const what of ['a PostgreSQL source is removed', 'an own source is saved', 'an own source is removed']) {
    const source = postgresSource(), s = slowServer(), at = jdbcSources({ profiles: [source, driver], type: ['typed'], run: s.run }), sources = at.api.dialogSourceAdapter;
    const own = await sources.save({ profile: { name: 'Own source', driverId: id, jdbcUrl: 'jdbc:own://one.example.org/shop', user: 'sa' }, passwordPolicy: 'never' }) ?? sources.list()[0];
    const isOwn = what.includes('own'), row = isOwn ? own : at.adapter.list()[0];
    const connecting = isOwn ? at.run('rocketbrain.jdbc.openSource', { sourceId: own.id }) : at.run('rocketbrain.jdbc.openProfile', source.id); await s.asked();
    const work = (what.endsWith('removed') ? (isOwn ? sources : at.adapter).remove({ id: row.id, expectedRevision: row.revision }) :
      sources.save({ profile: { ...own.profile, jdbcUrl: 'jdbc:own://two.example.org/shop' }, expectedRevision: own.revision, passwordPolicy: 'never' })).then(() => 'done');
    const outcome = await Promise.race([work, wait(3000).then(() => 'still waiting for the server')]);
    s.answer(); await connecting; await work; at.api.dispose();
    assert.deepEqual([outcome, s.stopped, at.said], ['done', 1, []], what);
  }
});

test('where the record of the sources was changed by others, a kept password is not sent, and the new place asks for its own', async () => {
  for (const passwordPolicy of ['forever', 'untilRestart', 'forSession']) {
    const f = h2Sources(), row = await f.adapter.save({ profile: h2Source(), password: 'typed-for-A', passwordPolicy });
    assert.equal(await f.connect(row.id), 'connected'); f.sent.length = 0;
    const record = f.profiles.values.get(h2.storageKey); record.profiles[0].host = 'other.example.org'; record.profiles[0].revision = randomUUID();
    const now = f.adapter.list()[0];
    assert.deepEqual([now.hasSavedPassword, now.hasAvailablePassword, now.passwordPolicy], [false, false, passwordPolicy], passwordPolicy);
    assert.equal(await f.connect(row.id), 'asks', passwordPolicy);
    await f.adapter.test({ profile: now.profile });
    assert.deepEqual(f.sent.map(item => item[2]), [''], 'Test Connection sends none either');
    await f.adapter.openSaved({ id: now.id, revision: now.revision, password: 'typed-for-B' }); f.sent.length = 0;
    assert.equal(await f.connect(row.id), 'connected', passwordPolicy);
    assert.deepEqual([f.sent, f.adapter.list()[0].hasAvailablePassword], [[['other.example.org:9092', 'sa', 'typed-for-B']], true], passwordPolicy);
  }
});

test('two windows of one project share what the Save boxes say, and leave the lines of each other alone', async () => {
  const shared = { profiles: memory(), notes: memory(), kept: new Map(), sent: [] };
  shared.notes.state.scope = 'project';
  const one = h2Sources(shared), other = h2Sources(shared);
  const first = await one.adapter.save({ profile: h2Source({ name: 'First' }), password: 'typed', passwordPolicy: 'forever' });
  const second = await other.adapter.save({ profile: h2Source({ name: 'Second', port: 9093 }), password: 'typed', passwordPolicy: 'untilRestart' });
  assert.deepEqual([first.id, second.id].map(id => [one, other].map(window => window.adapter.list().find(row => row.id === id).passwordPolicy)), [['forever', 'forever'], ['untilRestart', 'untilRestart']]);
  assert.equal(await other.connect(first.id), 'connected');
  // What another window keeps for a new address is nothing for a window that still has the old one.
  const [row] = one.adapter.list(), record = structuredClone(shared.profiles.values.get(h2.storageKey));
  await other.adapter.save({ profile: { ...row.profile, host: 'other.example.org' }, expectedRevision: row.revision, password: 'typed-for-other', passwordPolicy: 'forever' });
  shared.profiles.values.set(h2.storageKey, record); shared.sent.length = 0;
  assert.deepEqual([await one.connect(first.id), shared.sent], ['asks', []]);
});

test('notes that cannot be written leave everything as it was, and changes at the same time keep each other', async () => {
  const notes = memory(), { update } = notes.state; let fails = 0;
  notes.state.update = async (key, value) => { await wait(2); if (fails-- > 0) throw Error('The disk is full.'); return update(key, value); };
  const f = h2Sources({ notes }), names = ['One', 'Two', 'Three'];
  await Promise.all(names.map((name, index) => f.adapter.save({ profile: h2Source({ name, port: 9100 + index }), password: name, passwordPolicy: 'forever' })));
  assert.deepEqual(f.adapter.list().map(row => row.hasSavedPassword), [true, true, true]);
  const [row] = f.adapter.list(); fails = 1;
  await assert.rejects(f.adapter.save({ profile: row.profile, expectedRevision: row.revision, passwordPolicy: 'never' }), /disk is full/);
  assert.deepEqual(f.adapter.list().map(item => [item.passwordPolicy, item.hasSavedPassword]), names.map(() => ['forever', true]));
  assert.deepEqual(passwordsIn(f.kept).sort(), ['One', 'Three', 'Two']);
});

/** A computer with one project record. Each window has a state of its own: one without a folder gets a new one whenever a project in it is closed. */
async function computer(t) {
  const storageDirectory = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-password-places-'))), kept = new Map(), application = memory(), sent = [], id = randomUUID();
  t.after(() => fs.rm(storageDirectory, { recursive: true, force: true }));
  const none = () => ({ dispose() {} }), approved = { jar, sha256: 'a'.repeat(64), size: 1200, driverClass: h2.driverClass, libraries: [], classpathFingerprint: 'b'.repeat(64) };
  return { sent, async open(workspace) {
    const profileState = await createDataGripProjectProfileState({ storageDirectory, workspaceState: workspace.state, projectRoot: null }), commands = new Map(), asked = [];
    if (!profileState.get(h2.storageKey)) await profileState.update(h2.storageKey, { version: 1, profiles: [{ ...h2Source({ id, name: 'Shop' }), revision: randomUUID(), approved }] });
    const vscode = { env: { sessionId: randomUUID() }, workspace: { isTrusted: true, onDidCloseTextDocument: none, getConfiguration: () => ({ get() {} }) }, EventEmitter: class { event = none; fire() {} dispose() {} },
      TreeItem: class {}, ThemeIcon: class {}, TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
      commands: { registerCommand(name, work) { commands.set(name, work); return none(); }, executeCommand: async (name, ...args) => commands.get(name)?.(...args) },
      window: { registerTreeDataProvider: none, createTreeView: () => ({ visible: true, onDidChangeActiveItem: none, onDidChangeSelection: none, onDidChangeVisibility: none, dispose() {} }),
        async showInputBox({ title }) { asked.push(title); return undefined; }, async showWarningMessage(_text, _options, answer) { return answer; }, async showErrorMessage(text) { asked.push(text); } } };
    const connect = async ({ credential }) => { sent.push([credential.url.split('/')[2], credential.password]); return { connection: { product: 'H2', catalog: 'BOOKS' }, objects: [] }; };
    const api = registerConnectionProfiles({ subscriptions: [], workspaceState: workspace.state, globalState: application.state, secrets: secretsOf(kept) }, vscode, { profileState, desktop: true, getMode: () => 'datagrip', getJavaHome: () => path.resolve('jdk'),
      database: { connectMysql() {}, disconnectMysql() {}, activeConnectionProfile: () => null, onDidChangeDatabase: none, refreshDatabaseExplorer() {} }, sources: { run: connect, dispose() {} } });
    t.after(() => api.dispose());
    const act = request => commands.get('rocketbrain.connections.dialogAction')(request), look = () => commands.get('rocketbrain.connections.dialogOpen')({ selectedId: id });
    return { asked, look, connect: () => commands.get('rocketbrain.h2.openSaved')({ profileId: id, revision: profileState.get(h2.storageKey).profiles[0].revision }),
      async edit(actions, password) { const { sessionId } = await look(); for (const action of actions) await act({ sessionId, ...action });
        assert.equal((await act({ sessionId, action: 'ok', credentialsById: password === undefined ? {} : { [id]: { password } } }))?.closed, true); } };
  } };
}
test('Forever belongs to the project: it holds in another window of it, where another host asks again for all of them', async t => {
  const pc = await computer(t), here = memory(), first = await pc.open(here);
  await first.edit([{ action: 'passwordPolicy', value: 'forever' }], 'typed');
  const later = await pc.open(memory()), { selected } = await later.look(); await later.connect();
  assert.deepEqual([selected.passwordPolicy, selected.hasSavedPassword, later.asked, pc.sent], ['forever', true, [], [['db.example.org:9092', 'typed']]]);
  assert.equal([...here.values.keys()].some(key => /password/iu.test(key)), false, 'nothing about it stands in the state of the window');
  await later.edit([{ action: 'edit', values: { host: 'other.example.org' } }]); pc.sent.length = 0;
  const again = await pc.open(here); await again.connect();
  assert.deepEqual([again.asked, pc.sent], [['H2 Password · Shop'], []]);
});

test('each engine finds the password of a source again, however its address was typed, and never after it was moved', async () => {
  const server = { host: 'DB.example.org', port: 7777, database: 'shop', user: 'reader', connectionType: 'remote' }, own = { ...server, connectionType: 'default' };
  for (const [engine, make, driverClass, profile] of [
    ['h2', 'createH2DialogAdapter', 'org.h2.Driver', server], ['hsqldb', 'createHSQLDBDialogAdapter', 'org.hsqldb.jdbc.JDBCDriver', server],
    ['derby', 'createDerbyDialogAdapter', 'org.apache.derby.jdbc.ClientDriver', { ...server, jar: path.resolve('derbytools.jar') }],
    ['cockroach', 'createCockroachDialogAdapter', 'org.postgresql.Driver', { ...own, schema: 'public', tlsMode: 'require', authMode: 'user-password' }],
    ['firebird', 'createFirebirdDialogAdapter', 'org.firebirdsql.jdbc.FBDriver', { ...own, database: 'C:\\data\\shop.fdb' }],
    ['clickhouse', 'createClickHouseDialogAdapter', 'com.clickhouse.jdbc.ClickHouseDriver', { ...own, authMode: 'user-password' }],
    ['oracle', 'createOracleDialogAdapter', 'oracle.jdbc.OracleDriver', { ...own, connectionType: 'service', service: 'shop.example.org' }],
    ['sqlserver', 'createSqlServerDialogAdapter', 'com.microsoft.sqlserver.jdbc.SQLServerDriver', { ...own, instance: '' }]]) {
    const kept = new Map(), { state } = memory(), adapter = require(`../src/db/${engine}-dialog-adapter`)[make]({ state, isTrusted: () => true, getJavaHome: () => path.resolve('jdk'),
      approve: async () => true, approveSource: async () => true, inspect: inspected(driverClass), examine: inspected(driverClass), passwords: { state: memory().state, sessionId: 'run', secrets: secretsOf(kept) } });
    let row = await adapter.save({ profile: { id: randomUUID(), name: 'Shop', jar, ...profile }, password: 'typed', passwordPolicy: 'forever' });
    assert.equal(row.hasSavedPassword, true, engine);
    row = await adapter.save({ profile: { ...row.profile, name: 'Store' }, expectedRevision: row.revision, passwordPolicy: 'forever' });
    assert.deepEqual([row.profile.name, row.hasSavedPassword, passwordsIn(kept)], ['Store', true, ['typed']], engine);
    row = await adapter.save({ profile: { ...row.profile, port: 7778 }, expectedRevision: row.revision, passwordPolicy: 'forever' });
    assert.deepEqual([row.hasSavedPassword, kept.size], [false, 0], engine);
    await adapter.dispose?.();
  }
});
