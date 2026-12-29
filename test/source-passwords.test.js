'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { test } = require('node:test');
const { createH2DialogAdapter } = require('../src/db/h2-dialog-adapter');
const { createHSQLDBDialogAdapter } = require('../src/db/hsqldb-dialog-adapter');
const { createDerbyDialogAdapter } = require('../src/db/derby-dialog-adapter');
const { createCockroachDialogAdapter } = require('../src/db/cockroach-dialog-adapter');
const { createFirebirdDialogAdapter } = require('../src/db/firebird-dialog-adapter');
const { createClickHouseDialogAdapter } = require('../src/db/clickhouse-dialog-adapter');
const { createOracleDialogAdapter } = require('../src/db/oracle-dialog-adapter');
const { createSqlServerDialogAdapter } = require('../src/db/sqlserver-dialog-adapter');
const { createCustomJdbcSourceAdapter } = require('../src/db/custom-jdbc-source-adapter');
const { withSourcePasswords } = require('../src/db/source-passwords');
const { openSavedSource, connectWithPassword } = require('../src/db/source-password-prompt');
const { loginRefused } = require('../src/db/login-refused');
const { withEngineSentence } = require('../src/db/jdbc-safe-error');

const jar = path.resolve('test', 'fixtures', 'approved.jar'), digest = 'a'.repeat(64);
const memory = () => {
  const values = new Map();
  return { values, state: { get: key => structuredClone(values.get(key)), async update(key, value) { values.set(key, structuredClone(value)); } } };
};
/** The passwords in the secret storage, each of which stands beside the mark of the place it was typed for. */
const passwordsIn = kept => [...kept.values()].map(value => JSON.parse(value)[1]);
const wrongPassword = () => withEngineSentence(Object.assign(Error('failed'), { code: 'ROCKETBRAIN_JDBC_SERVER', sqlState: '28000' }), '[28000][28000] Wrong user name or password');

/** H2 sources whose servers take one password each, with an editor that can be closed and opened again. */
function fixture({ secrets: withSecrets = true } = {}) {
  const profiles = memory(), project = memory(), kept = new Map(), sent = [], reads = [];
  const secrets = { async get(key) { reads.push(key); return kept.get(key); }, async store(key, value) { kept.set(key, value); }, async delete(key) { kept.delete(key); } };
  const f = { kept, sent, reads, project, profiles, secrets, accepted: 'right', trusted: true, failure: undefined };
  f.open = (sessionId = 'run-1') => createH2DialogAdapter({ state: profiles.state, isTrusted: () => f.trusted, getJavaHome: () => path.resolve('jdk'),
    inspect: async file => ({ jar: file, driverClass: 'org.h2.Driver', sha256: digest, size: 1000, libraries: [], classpathFingerprint: 'b'.repeat(64) }),
    approve: async () => !f.refusesDriver, approveSource: async () => true, passwords: { state: project.state, sessionId, ...(withSecrets && { secrets }) },
    async run({ credential }) {
      sent.push([credential.url.split('/')[2], credential.user, credential.password]);
      if (f.failure) throw f.failure;
      if (credential.password !== f.accepted) throw wrongPassword();
      return { connection: { product: 'H2', version: '2.2.224', catalog: 'BOOKS', schema: 'PUBLIC' }, objects: [], truncated: false };
    } });
  f.adapter = f.open();
  f.notes = () => JSON.stringify([...profiles.values, ...project.values]);
  f.save = (more = {}, options = {}) => f.adapter.save({ profile: { ...source(), ...more }, ...options });
  return f;
}
const source = () => ({ id: randomUUID(), name: 'Books', user: 'sa', jar, connectionType: 'remote', host: '127.0.0.1', port: 9092, database: 'books' });
const openRow = (adapter, row, password) => adapter.openSaved({ id: row.id, revision: row.revision, password });

test('Disconnect during a secret read prevents that connection from starting and leaves another login alone', async () => {
  const f = fixture(), first = await f.save({}, { password: 'right', passwordPolicy: 'forever' });
  const second = await f.save({ name: 'Other', port: 9093 }, { password: 'right', passwordPolicy: 'forSession' });
  const started = Promise.withResolvers(), finish = Promise.withResolvers();
  const read = f.secrets.get;
  f.secrets.get = async key => { started.resolve(); await finish.promise; return read(key); };
  const connecting = openRow(f.adapter, first);
  await started.promise;
  f.adapter.closeSaved(first.id);
  await openRow(f.adapter, second);
  finish.resolve();
  await assert.rejects(connecting, { code: 'ROCKETBRAIN_JDBC_CANCELLED' });
  assert.deepEqual(f.sent.map(item => item[0]), ['127.0.0.1:9093']);
  assert.equal(f.adapter.status(first.id), null);
  assert.equal(f.adapter.status(second.id).profileId, second.id);
  await f.adapter.dispose();
});

test('Forever keeps a password in the secret storage only, and connects with it after a restart', async () => {
  const f = fixture();
  const row = await f.save({}, { password: 'right', passwordPolicy: 'forever' });
  assert.deepEqual([row.passwordPolicy, row.hasSavedPassword, row.hasAvailablePassword], ['forever', true, true]);
  assert.deepEqual(passwordsIn(f.kept), ['right']);
  assert.equal(f.notes().includes('right'), false);
  // The record of the sources is one that older versions read: nothing new may stand in it.
  assert.equal(f.notes().includes('assword'), true);
  assert.equal(JSON.stringify([...f.profiles.values]).includes('assword'), false);
  f.adapter.dispose(); f.adapter = f.open('run-2');
  await openRow(f.adapter, f.adapter.list()[0]);
  assert.deepEqual(f.sent.at(-1), ['127.0.0.1:9092', 'sa', 'right']);
  assert.equal(f.adapter.session().profileId, row.id);
  await f.adapter.remove({ id: row.id, expectedRevision: row.revision });
  assert.equal(f.kept.size, 0);
});

test('Apply works before there is a password, and the first connection keeps the one that the server took', async () => {
  const f = fixture(), row = await f.save({}, { passwordPolicy: 'forever' });
  assert.deepEqual([row.passwordPolicy, row.hasSavedPassword, row.hasAvailablePassword], ['forever', false, false]);
  await assert.rejects(openRow(f.adapter, row), error => error.passwordNeeded === true && /password of Books/.test(error.message));
  await assert.rejects(openRow(f.adapter, row, 'mistyped'), { sqlState: '28000' });
  assert.equal(f.kept.size, 0, 'a refused password is not kept');
  await openRow(f.adapter, row, 'right');
  assert.deepEqual(passwordsIn(f.kept), ['right']);
  assert.equal(f.adapter.list()[0].hasSavedPassword, true);
});

test('For session ends with the connection, Until restart with the program, and Never keeps nothing', async () => {
  const f = fixture();
  let row = await f.save({}, { password: 'right', passwordPolicy: 'forSession' });
  await openRow(f.adapter, row);
  assert.equal(f.kept.size, 0);
  f.adapter.closeSaved();
  assert.equal(f.adapter.list()[0].hasAvailablePassword, false);
  await openRow(f.adapter, row, 'right');
  assert.equal(f.adapter.list()[0].hasAvailablePassword, true);
  // Each source keeps its own connection and password lifetime.
  const other = await f.save({ name: 'Other', port: 9093 }, { password: 'right', passwordPolicy: 'never' });
  await openRow(f.adapter, other, 'right');
  assert.equal(f.adapter.list().find(item => item.id === row.id).hasAvailablePassword, true);
  assert.equal(f.adapter.list().find(item => item.id === other.id).hasAvailablePassword, false);
  const second = f.adapter.status(other.id);
  f.adapter.closeSaved(row.id);
  assert.equal(f.adapter.list().find(item => item.id === row.id).hasAvailablePassword, false);
  assert.deepEqual(f.adapter.status(other.id), second);

  row = await f.adapter.save({ profile: row.profile, expectedRevision: row.revision, password: 'right', passwordPolicy: 'untilRestart' });
  assert.equal(f.notes().includes('"right"'), false);
  f.adapter.dispose(); f.adapter = f.open('run-1');
  await openRow(f.adapter, row);
  f.adapter.dispose(); f.adapter = f.open('run-2');
  await assert.rejects(openRow(f.adapter, row), { passwordNeeded: true });
  assert.equal(f.adapter.list().find(item => item.id === row.id).passwordPolicy, 'untilRestart');
  assert.equal(f.kept.size, 0);
});

test('a password that the server refused is not sent again, stays until a new one is taken, and is then replaced', async () => {
  const f = fixture(), row = await f.save({}, { password: 'right', passwordPolicy: 'forever' });
  f.accepted = 'changed';
  await assert.rejects(openRow(f.adapter, row), { sqlState: '28000' });
  const before = f.sent.length;
  await assert.rejects(openRow(f.adapter, row), { passwordNeeded: true });
  assert.equal(f.sent.length, before, 'three attempts can lock an account');
  assert.deepEqual([f.adapter.list()[0].hasSavedPassword, f.adapter.list()[0].hasAvailablePassword], [true, false]);
  assert.deepEqual(passwordsIn(f.kept), ['right']);
  await openRow(f.adapter, row, 'changed');
  assert.deepEqual(passwordsIn(f.kept), ['changed']);
  await openRow(f.adapter, row);
  // A server that is away says nothing about the password.
  f.failure = Object.assign(Error('refused'), { code: 'ECONNREFUSED' });
  await assert.rejects(openRow(f.adapter, row), { code: 'ECONNREFUSED' });
  assert.equal(f.adapter.list()[0].hasAvailablePassword, true);
});

test('a refused password stays refused when the source is only renamed, and a test that the server takes ends it', async () => {
  for (const passwordPolicy of ['forever', 'untilRestart', 'forSession']) {
    const f = fixture();
    let row = await f.save({}, { password: 'right', passwordPolicy });
    f.accepted = 'changed';
    await assert.rejects(openRow(f.adapter, row), { sqlState: '28000' });
    row = await f.adapter.save({ profile: { ...row.profile, name: 'Library' }, expectedRevision: row.revision, passwordPolicy });
    const before = f.sent.length;
    await assert.rejects(openRow(f.adapter, row), { passwordNeeded: true }, passwordPolicy);
    assert.equal(f.sent.length, before, passwordPolicy);
    f.accepted = 'right';
    await f.adapter.test({ profile: row.profile });
    await openRow(f.adapter, row);
    assert.deepEqual(f.sent.at(-1), ['127.0.0.1:9092', 'sa', 'right'], passwordPolicy);
  }
});

test('lines of sources that are gone do not push out the newest ones', async () => {
  const { state } = memory(), kept = new Map(), left = Array.from({ length: 20 }, () => randomUUID()), id = randomUUID();
  const secrets = { get: async key => kept.get(key), store: async (key, value) => kept.set(key, value), delete: async key => kept.delete(key) };
  await state.update('rocketbrain.h2.passwords.v1', { version: 1, scope: randomUUID(), saved: left, policies: Object.fromEntries(left.map(id => [id, 'forever'])) });
  const make = sessionId => createH2DialogAdapter({ state, passwords: { state, secrets, sessionId }, approve: async () => true, approveSource: async () => true, getJavaHome: () => path.resolve('jdk'),
    inspect: async file => ({ jar: file, driverClass: 'org.h2.Driver', sha256: digest, size: 1000, libraries: [], classpathFingerprint: 'b'.repeat(64) }) });
  await make('run-1').save({ profile: { ...source(), id }, password: 'right', passwordPolicy: 'forever' });
  assert.deepEqual(make('run-2').list().map(row => [row.id, row.passwordPolicy, row.hasSavedPassword]), [[id, 'forever', true]]);
  const lines = state.get('rocketbrain.h2.passwords.v1');
  await state.update('rocketbrain.h2.passwords.v1', { ...lines, saved: [...left, id], policies: Object.fromEntries([...left, id].map(each => [each, 'forever'])) });
  assert.deepEqual(make('run-3').list().map(row => [row.id, row.passwordPolicy, row.hasSavedPassword]), [[id, 'forever', true]], 'a list that is too long');
  await state.update('rocketbrain.h2.passwords.v1', { ...lines, saved: left, policies: Object.fromEntries(left.map(each => [each, 'forever'])) });
  const [row] = make('run-3').list();
  await make('run-3').save({ profile: row.profile, expectedRevision: row.revision, password: 'right', passwordPolicy: 'untilRestart' });
  assert.equal(make('run-3').list()[0].passwordPolicy, 'untilRestart');
  await state.update('rocketbrain.h2.passwords.v1', { ...lines, policies: Object.fromEntries([...left, id].map(each => [each, 'untilRestart'])) });
  assert.equal(make('run-3').list()[0].passwordPolicy, 'untilRestart', 'and one with another period');
});

test('a kept password follows the source to another name or database, and never to another server, user or protection', async () => {
  const f = fixture();
  let row = await f.save({}, { password: 'right', passwordPolicy: 'forever' });
  row = await f.adapter.save({ profile: { ...row.profile, name: 'Library', database: 'library' }, expectedRevision: row.revision, passwordPolicy: 'forever' });
  assert.equal(row.hasSavedPassword, true);
  assert.equal((await f.adapter.test({ profile: { ...row.profile, database: 'third' } })).database, 'BOOKS');
  await assert.rejects(f.adapter.test({ profile: { ...row.profile, host: 'elsewhere.example.org' } }), { sqlState: '28000' });
  assert.deepEqual(f.sent.at(-1), ['elsewhere.example.org:9092', 'sa', '']);
  row = await f.adapter.save({ profile: { ...row.profile, host: 'elsewhere.example.org' }, expectedRevision: row.revision, passwordPolicy: 'forever' });
  assert.deepEqual([row.passwordPolicy, row.hasSavedPassword, f.kept.size], ['forever', false, 0]);
});

test('a source that is not saved leaves the kept password as it was', async () => {
  const f = fixture(), row = await f.save({}, { password: 'right', passwordPolicy: 'forever' });
  await assert.rejects(f.adapter.save({ profile: row.profile, expectedRevision: randomUUID(), password: 'other', passwordPolicy: 'never' }), /changed/);
  await assert.rejects(f.adapter.save({ profile: { ...row.profile, port: 0 }, expectedRevision: row.revision, password: 'other', passwordPolicy: 'never' }), /port of an H2 server/);
  await assert.rejects(f.adapter.remove({ id: row.id, expectedRevision: randomUUID() }), /changed/);
  assert.deepEqual(passwordsIn(f.kept), ['right']);
  assert.equal(f.adapter.list()[0].passwordPolicy, 'forever');
  f.refusesDriver = true;
  await assert.rejects(f.save({ name: 'New' }, { password: 'typed', passwordPolicy: 'forever' }), /approval was cancelled/);
  assert.deepEqual(passwordsIn(f.kept), ['right']);
});

test('nothing is read from the secret storage before the folder is trusted', async () => {
  const f = fixture(), row = await f.save({}, { password: 'right', passwordPolicy: 'forever' });
  f.reads.length = 0; f.trusted = false;
  await assert.rejects(openRow(f.adapter, row), /Trust the workspace/);
  await assert.rejects(f.adapter.test({ profile: row.profile }), /Trust the workspace/);
  await assert.rejects(f.adapter.save({ profile: row.profile, expectedRevision: row.revision, passwordPolicy: 'never' }), /Trust the workspace/);
  await assert.rejects(f.adapter.remove({ id: row.id, expectedRevision: row.revision }), /Trust the workspace/);
  assert.deepEqual(f.reads, []);
  assert.equal(f.kept.size, 1);
});

test('without a secret storage the window offers no choice, and a source without this store still refuses to keep one', async () => {
  const f = fixture({ secrets: false });
  assert.equal(f.adapter.storesPasswords, false);
  await assert.rejects(f.save({}, { password: 'right', passwordPolicy: 'forever' }), /unavailable/);
  const plain = createH2DialogAdapter({ state: memory().state, inspect: async () => assert.fail('inspected') });
  assert.equal(plain.storesPasswords, undefined);
  await assert.rejects(plain.save({ profile: source(), rememberPassword: true }), /Choose Never/);
});

test('each engine that asks for a password can keep it', () => {
  const passwords = { state: memory().state, sessionId: 'run', secrets: { get() {}, store() {}, delete() {} } };
  for (const create of [createH2DialogAdapter, createHSQLDBDialogAdapter, createDerbyDialogAdapter, createCockroachDialogAdapter, createFirebirdDialogAdapter,
    createClickHouseDialogAdapter, createOracleDialogAdapter, createSqlServerDialogAdapter]) {
    assert.equal(create({ state: memory().state, passwords }).storesPasswords, true, create.name);
    assert.equal(create({ state: memory().state }).storesPasswords, undefined, create.name);
  }
});

test('a cluster without a password is opened with none, also where one was typed before', async () => {
  const { state } = memory(), kept = new Map(), sent = [];
  const secrets = { get: async key => kept.get(key), store: async (key, value) => kept.set(key, value), delete: async key => kept.delete(key) };
  const adapter = createCockroachDialogAdapter({ state, approve: async () => true, approveSource: async () => true, getJavaHome: () => path.resolve('jdk'),
    inspect: async file => ({ jar: file, driverClass: 'org.postgresql.Driver', sha256: digest, size: 1000, libraries: [], classpathFingerprint: 'b'.repeat(64) }),
    passwords: { state, secrets, sessionId: 'run' }, open: async ({ credential }) => { sent.push(credential.password);
      return { catalog: { connection: { product: 'PostgreSQL', catalog: 'defaultdb', schema: 'public' }, objects: [] }, run: async () => ({ rows: [['CockroachDB CCL v25']] }), async close() {} }; } });
  const row = await adapter.save({ profile: { id: randomUUID(), name: 'Cluster', host: 'localhost', port: 26257, database: 'defaultdb', schema: 'public', user: 'root', jar,
    connectionType: 'default', authMode: 'no-auth', tlsMode: 'loopback' }, password: 'typed', passwordPolicy: 'forever' });
  assert.deepEqual([row.passwordPolicy, kept.size], ['never', 0]);
  await adapter.openSaved({ id: row.id, revision: row.revision });
  assert.deepEqual(sent, ['']);
  await adapter.dispose();
});

test('a source with a driver of its own keeps its password in the same way', async () => {
  const { state } = memory(), project = memory(), kept = new Map(), sent = [], driverId = randomUUID(), versionId = randomUUID();
  let active;
  const driverApi = { list: () => [{ id: driverId, selectedVersion: versionId, versions: [{ id: versionId, classpathFingerprint: digest }] }],
    async testSaved() {}, async open(_id, credential) { sent.push(credential.password); if (credential.password !== 'right') throw wrongPassword(); active = { id: driverId }; return { connection: {}, objects: [] }; },
    active: () => active, connectionId: () => 'one', close() { active = undefined; } };
  const secrets = { get: async key => kept.get(key), store: async (key, value) => kept.set(key, value), delete: async key => kept.delete(key) };
  const adapter = withSourcePasswords(createCustomJdbcSourceAdapter({ state, driverApi }), { engine: 'custom-jdbc', label: 'JDBC', passwords: { state: project.state, secrets, sessionId: 'run' } });
  const row = await adapter.save({ profile: { id: randomUUID(), name: 'Own', driverId, jdbcUrl: 'jdbc:own://db.example.org/a', user: 'reader' }, password: 'wrong', passwordPolicy: 'forever' });
  await assert.rejects(adapter.open({ id: row.id }), error => loginRefused(error));
  await assert.rejects(adapter.open({ id: row.id }), { passwordNeeded: true });
  await adapter.open({ id: row.id, password: 'right' });
  await adapter.open({ id: row.id });
  assert.deepEqual(sent, ['wrong', 'right', 'right']);
  assert.deepEqual(passwordsIn(kept), ['right']);
  // PostgreSQL takes the connection over without a word to this adapter. For session is over then.
  const again = await adapter.save({ profile: row.profile, expectedRevision: row.revision, password: 'right', passwordPolicy: 'forSession' });
  await adapter.open({ id: again.id });
  await adapter.open({ id: again.id });
  active = { id: 'a PostgreSQL source' };
  await assert.rejects(adapter.open({ id: again.id }), { passwordNeeded: true });
});

test('only the answer about a user or a password counts as a refused login', () => {
  const said = (state, sentence) => withEngineSentence(Object.assign(Error('failed'), { code: 'ROCKETBRAIN_JDBC_SERVER', sqlState: state }), `[${state}] ${sentence}`);
  for (const error of [said('28P01', 'FATAL: password authentication failed for user "reader"'), said('28000', 'Wrong user name or password'), said('28000', 'Your user name and password are not defined. [SQLState:28000, ISC error code:335544472]'), said('S0001', '[18456] Login failed for user'),
    Object.assign(Error('ORA-01017: invalid credential'), { vendorCode: 1017 }), said('08004', 'Connection authentication failure occurred.  Reason: Invalid authentication..'),
    withEngineSentence(Error('failed'), 'Code: 516. DB::Exception: default: Authentication failed'), said('28000', 'FATAL: LDAP authentication failed for user "reader"'), Object.assign(Error('safe'), { connectionDiagnostic: said('28P01', 'FATAL: password') })]) {
    assert.equal(loginRefused(error), true, error.message);
  }
  for (const error of [undefined, Error('Login'), said('08001', 'Connection refused'), said('3D000', 'FATAL: database "x" does not exist'), said('08004', 'The connection was refused because the database was not found.'),
    said('28000', 'Use of database at location X.FDB is not allowed by server configuration [SQLState:28000, ISC error code:335544831]'),
    said('28000', 'Incompatible wire encryption levels requested on client and server [SQLState:28000, ISC error code:335545064]'),
    said('28000', 'FATAL: no pg_hba.conf entry for host "10.0.0.7", user "reader", database "app", no encryption'), said('28000', 'FATAL: role "reader" is not permitted to log in'),
    said('28000', 'FATAL: pg_hba.conf rejects connection for host "10.0.0.7", user "reader", database "app", no encryption'), said('28000', '치명적오류: 이 컴퓨터의 연결은 pg_hba.conf 파일에 없습니다')]) {
    assert.equal(loginRefused(error), false, error?.message);
  }
});

test('connecting asks for a password only when none is kept, and again while the server refuses it', async () => {
  const f = fixture(), answers = [], asked = [];
  const vscode = { window: { async showInputBox(options) { asked.push(options); return answers.shift(); } } };
  const open = row => openSavedSource({ vscode, adapter: f.adapter, label: 'H2', target: { profileId: row.id, revision: row.revision } });
  const row = await f.save({}, { passwordPolicy: 'forever' });
  answers.push('wrong', 'right');
  await open(row);
  assert.equal(f.adapter.session().profileId, row.id);
  assert.deepEqual(asked.map(item => item.title), ['H2 Password · Books', 'H2 Password · Books']);
  assert.ok(asked.every(item => item.password === true && item.ignoreFocusOut === true && /secret storage/.test(item.prompt)));
  assert.doesNotMatch(asked[0].prompt, /did not take/);
  assert.match(asked[1].prompt, /did not take this user name and password: \[28000\]\[28000\] Wrong user name or password\. Enter/);
  assert.equal(JSON.stringify(asked).includes('wrong'), false);
  asked.length = 0;
  await open(f.adapter.list()[0]);
  assert.deepEqual(asked, []);
  // The server has another password now. Cancelling leaves the old one where it is.
  f.accepted = 'changed';
  assert.equal(await open(f.adapter.list()[0]), undefined);
  assert.match(asked[0].prompt, /did not take/);
  assert.deepEqual(passwordsIn(f.kept), ['right']);
  // Another failure ends it: a new password would not help.
  f.failure = Object.assign(Error('no route'), { code: 'EHOSTUNREACH' });
  answers.push('changed');
  await assert.rejects(open(f.adapter.list()[0]), { code: 'EHOSTUNREACH' });
  await assert.rejects(open({ id: randomUUID(), revision: row.revision }), /changed/);
  assert.equal(await connectWithPassword({ vscode, label: 'x', row: { profile: { authMode: 'no-auth' } }, connect: async password => password }), '');
});
