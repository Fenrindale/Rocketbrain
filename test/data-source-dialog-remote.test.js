'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { test } = require('node:test');
const { createDataSourceDialogSession } = require('../src/db/data-source-dialog-session');
const { createDataSourceTemplates } = require('../src/db/data-source-templates');
const { createDataGripProjectProfileState } = require('../src/db/datagrip-project-profile-state');
const { postgresqlRoute } = require('../src/db/postgresql-jdbc');
const { withSourcePasswords } = require('../src/db/source-passwords');
const { createSqlServerDialogAdapter, sqlServerJdbcUrl } = require('../src/db/sqlserver-dialog-adapter');
const { createH2DialogAdapter } = require('../src/db/h2-dialog-adapter');

const jar = path.resolve('test', 'fixtures', 'approved.jar'), ca = path.resolve('company-ca.pem');
const manager = () => ({ list: () => [], test() { assert.fail('MySQL was used'); }, save() { assert.fail('MySQL was used'); }, remove() { assert.fail('MySQL was used'); } });

/** An adapter that keeps its sources in memory and says what it was given. */
function adapter(engine, { normalize = profile => profile } = {}) {
  const saved = new Map(), calls = [];
  return { calls, saved, normalize, list: () => [...saved.values()].map(row => structuredClone(row)),
    async test(request) { calls.push(['test', request]); return { database: 'app', serverVersion: '1' }; },
    async save({ profile, expectedRevision, ...request }) {
      calls.push(['save', { profile, ...request }]);
      if (saved.get(profile.id)?.revision !== (expectedRevision ?? undefined)) throw Error('changed');
      saved.set(profile.id, { id: profile.id, profile: structuredClone(profile), revision: randomUUID(), engine, hasSavedPassword: false });
      return this.list().find(row => row.id === profile.id);
    },
    async remove({ id }) { saved.delete(id); return { removed: true }; } };
}
const postgres = () => adapter('postgresql', { normalize: profile => postgresqlRoute({ ...profile, tls: profile.postgresqlTls, jdbcUrl: profile.connectionType === 'url-only' ? profile.jdbcUrl : undefined }) });
const open = (engine, key, one) => createDataSourceDialogSession(manager(), { engine, [key]: one });
const edit = async (dialog, values) => (await dialog.dispatch({ action: 'edit', values })).selected;

test('a new data source of each server engine starts with localhost', () => {
  const start = [['PostgreSQL', 'jdbcAdapter'], ['Oracle', 'oracleAdapter'], ['H2', 'h2Adapter'], ['HSQLDB', 'hsqldbAdapter'], ['Apache Derby', 'derbyAdapter'], ['CockroachDB', 'cockroachAdapter'],
    ['Firebird', 'firebirdAdapter'], ['ClickHouse', 'clickhouseAdapter'], ['Amazon DynamoDB', 'dynamoDbLocalAdapter'], ['Microsoft SQL Server', 'sqlServerAdapter']];
  for (const [name, key] of start) {
    const { selected } = open(name, key, adapter(name)).snapshot();
    assert.equal(selected.profile.host, 'localhost', name);
    assert.equal(selected.protection, undefined, name);
  }
});

test('a new data source starts with the values of the original, and a second one with the same name gets a number', async () => {
  const adapters = { h2Adapter: adapter('h2'), hsqldbAdapter: adapter('hsqldb'), derbyAdapter: adapter('derby'), cockroachAdapter: adapter('cockroach'), oracleAdapter: adapter('oracle'),
    sqlServerAdapter: adapter('sqlserver'), jdbcAdapter: postgres() };
  const dialog = createDataSourceDialogSession(manager(), { engine: 'Oracle', ...adapters }), first = dialog.snapshot().selected.profile;
  assert.deepEqual([first.name, first.sid], ['@localhost', 'XE']);
  const add = async provider => (await dialog.dispatch({ action: 'add', provider })).selected.profile;
  assert.equal((await add('Microsoft SQL Server')).name, '@localhost [2]');
  const h2 = await add('H2'), cluster = await add('CockroachDB'), hsqldb = await add('HSQLDB'), derby = await add('Apache Derby');
  assert.deepEqual([h2.name, h2.database, h2.connectionType], ['default@localhost', 'default', 'remote']);
  assert.deepEqual([cluster.name, cluster.authMode], ['defaultdb@localhost', 'user-password']);
  assert.deepEqual([hsqldb.name, hsqldb.connectionType, hsqldb.database, derby.name, derby.connectionType], ['HSQLDB (Local)', 'embedded', '', 'Apache Derby (Embedded)', 'embedded']);
  assert.deepEqual([(await add('PostgreSQL')).name, (await add('PostgreSQL')).name, (await add('PostgreSQL')).name], ['postgres@localhost', 'postgres@localhost [2]', 'postgres@localhost [3]']);
  assert.equal((await dialog.dispatch({ action: 'duplicate' })).selected.profile.name, 'postgres@localhost [4]');
});

test('a PostgreSQL server on another computer asks for a choice, and the window says what each choice protects', async () => {
  const jdbcAdapter = postgres(), dialog = open('PostgreSQL', 'jdbcAdapter', jdbcAdapter);
  let selected = await edit(dialog, { name: 'Shop', user: 'reader', jar, host: 'db.example.org', database: 'My-Shop', schema: 'Sales Data' });
  assert.equal(selected.protection.level, 'choose');
  let state = await dialog.dispatch({ action: 'apply' });
  assert.match(state.problem.message, /db\.example\.org is another computer.*SSH\/SSL page/);
  assert.equal(jdbcAdapter.saved.size, 0, 'nothing is saved, and nobody was connected');
  const levels = {};
  for (const mode of ['disable', 'require', 'verify-ca', 'verify-full']) {
    selected = await edit(dialog, { postgresqlTls: mode });
    levels[mode] = selected.protection.level;
    assert.match(selected.protection.text, /db\.example\.org/);
  }
  assert.deepEqual(levels, { disable: 'open', require: 'unchecked', 'verify-ca': 'checked', 'verify-full': 'checked' });
  assert.match(selected.protection.text, /Java runtime/);
  selected = await edit(dialog, { ca });
  assert.match(selected.protection.text, /the CA file/);
  // The file stays where the mode does not read it, and the window says that it does nothing there.
  selected = await edit(dialog, { postgresqlTls: 'require' });
  assert.equal(selected.profile.ca, ca);
  assert.match(selected.protection.text, /not checked, also not with the CA file/);
  state = await dialog.dispatch({ action: 'apply' });
  assert.equal(state.problem, null);
  assert.deepEqual([...jdbcAdapter.saved.values()].map(({ profile }) => [profile.host, profile.database, profile.schema, profile.postgresqlTls, profile.ca]), [['db.example.org', 'My-Shop', 'Sales Data', 'require', ca]]);
});

test('the options of a PostgreSQL URL fill the page, are edited in the URL, and do not get lost', async () => {
  const jdbcAdapter = postgres(), dialog = open('PostgreSQL', 'jdbcAdapter', jdbcAdapter);
  await edit(dialog, { name: 'Shop', user: 'reader', jar, connectionType: 'url-only' });
  const url = 'jdbc:postgresql://db.example.org/Shop?sslmode=verify-ca&sslrootcert=' + encodeURIComponent(ca) + '&currentSchema=Sales&ApplicationName=Shop';
  let selected = await edit(dialog, { jdbcUrl: url });
  assert.deepEqual([selected.profile.host, selected.profile.port, selected.profile.database, selected.profile.schema, selected.profile.postgresqlTls, selected.profile.ca],
    ['db.example.org', 5432, 'Shop', 'Sales', 'verify-ca', ca]);
  assert.deepEqual(selected.urlFields, ['schema', 'postgresqlTls', 'ca']);
  await assert.rejects(edit(dialog, { postgresqlTls: 'disable' }), /has the option sslmode\. Edit it there/);
  await assert.rejects(edit(dialog, { schema: 'public' }), /currentSchema/);
  await assert.rejects(edit(dialog, { jdbcUrl: url + '&sslMode=disable' }), /as sslmode/);
  await assert.rejects(edit(dialog, { connectionType: 'default' }), /Only URL only keeps ApplicationName/);
  assert.equal(dialog.snapshot().selected.profile.jdbcUrl, url);
  assert.equal((await dialog.dispatch({ action: 'apply' })).problem, null);
  assert.equal([...jdbcAdapter.saved.values()][0].profile.jdbcUrl, url);
  // A mode of the URL without a file leaves the file to the page.
  selected = await edit(dialog, { jdbcUrl: 'jdbc:postgresql://db.example.org:5432/Shop?sslmode=verify-full' });
  assert.deepEqual(selected.urlFields, ['postgresqlTls']);
  selected = await edit(dialog, { ca: '' });
  assert.equal(selected.profile.ca, '');
  selected = await edit(dialog, { connectionType: 'default' });
  assert.equal(selected.profile.jdbcUrl, 'jdbc:postgresql://db.example.org:5432/Shop');
  assert.equal(selected.profile.postgresqlTls, 'verify-full');
});

test('a data source from a template shows what the options of its URL say', async () => {
  const values = new Map(), templateAdapter = createDataSourceTemplates({ state: { get: (key, fallback) => values.get(key) ?? fallback, async update(key, value) { values.set(key, structuredClone(value)); } } });
  const dialog = createDataSourceDialogSession(manager(), { engine: 'PostgreSQL', jdbcAdapter: postgres(), templateAdapter });
  await edit(dialog, { name: 'Shop', user: 'reader', jar, connectionType: 'url-only' });
  await edit(dialog, { jdbcUrl: 'jdbc:postgresql://db.example.org/Shop?sslmode=require&currentSchema=Sales' });
  await dialog.dispatch({ action: 'templateSave', name: 'Shops' });
  const { selected } = await dialog.dispatch({ action: 'templateCreateSource' });
  assert.deepEqual([selected.profile.schema, selected.profile.postgresqlTls, selected.protection.level], ['Sales', 'require', 'unchecked']);
});

test('the certificate of a SQL Server is checked until the user says to trust it', async () => {
  const values = new Map(), urls = [];
  const sqlServerAdapter = createSqlServerDialogAdapter({ state: { get: key => values.get(key), async update(key, value) { values.set(key, structuredClone(value)); } }, getJavaHome: () => path.resolve('jdk'),
    approve: async () => true, inspect: async file => ({ jar: file, driverClass: 'com.microsoft.sqlserver.jdbc.SQLServerDriver', sha256: 'a'.repeat(64), size: 1000, libraries: [], classpathFingerprint: 'b'.repeat(64) }),
    async run({ credential }) { urls.push(credential.url); return { connection: { product: 'Microsoft SQL Server', catalog: 'Shop Data', version: '16' }, objects: [] }; } });
  const dialog = open('Microsoft SQL Server', 'sqlServerAdapter', sqlServerAdapter);
  let selected = await edit(dialog, { name: 'Shop', host: 'db.example.org', user: 'reader', jar, database: 'shop data' });
  assert.equal(selected.protection.level, 'checked');
  assert.equal((await dialog.dispatch({ action: 'test', password: 'x' })).selected.test.ok, true);
  selected = await edit(dialog, { trustServerCertificate: true });
  assert.equal(selected.protection.level, 'unchecked');
  await assert.rejects(edit(dialog, { trustServerCertificate: 'yes' }), /Choose whether to trust/);
  await dialog.dispatch({ action: 'test', password: 'x' });
  assert.deepEqual(urls, ['jdbc:sqlserver://db.example.org:1433;databaseName={shop data};encrypt=true;trustServerCertificate=false',
    'jdbc:sqlserver://db.example.org:1433;databaseName={shop data};encrypt=true;trustServerCertificate=true']);
  await dialog.dispatch({ action: 'apply' });
  assert.equal(sqlServerAdapter.list()[0].profile.trustServerCertificate, true);
  // A source from before this choice, and one that takes it back, have no such field.
  selected = await edit(dialog, { trustServerCertificate: false });
  await dialog.dispatch({ action: 'apply' });
  assert.equal('trustServerCertificate' in sqlServerAdapter.list()[0].profile, false);
  for (const database of ['a}b', 'a;b', 'a{b', 'a=b', ' a']) assert.throws(() => sqlServerJdbcUrl({ host: 'db', port: 1433, database }), /database/, database);
});

test('the window says which engines do not protect a connection to another computer', async () => {
  for (const [name, key, values] of [['H2', 'h2Adapter', {}], ['HSQLDB', 'hsqldbAdapter', { connectionType: 'remote' }], ['Apache Derby', 'derbyAdapter', { connectionType: 'remote' }], ['CockroachDB', 'cockroachAdapter', { tlsMode: 'disable' }]]) {
    const dialog = open(name, key, adapter(name));
    if (values.connectionType) await edit(dialog, values);
    const selected = await edit(dialog, { ...values, host: 'db.example.org' });
    assert.equal(selected.protection.level, 'open', name);
    assert.match(selected.protection.text, /not encrypted.*db\.example\.org/, name);
  }
  for (const [name, key, text] of [['Firebird', 'firebirdAdapter', /db\.example\.org is encrypted unless the server is older than Firebird 3 or its encryption is switched off/], ['Oracle', 'oracleAdapter', /db\.example\.org is only encrypted if the server wants it/]]) {
    const selected = await edit(open(name, key, adapter(name)), { host: 'db.example.org' });
    assert.equal(selected.protection.level, 'open', name);
    assert.match(selected.protection.text, text, name);
  }
  const h2 = open('H2', 'h2Adapter', adapter('h2'));
  await edit(h2, { connectionType: 'url-only' });
  assert.equal((await edit(h2, { jdbcUrl: 'jdbc:h2:tcp://db.example.org:9092/books;IFEXISTS=TRUE' })).protection.level, 'open');
  assert.equal((await edit(h2, { jdbcUrl: 'jdbc:h2:tcp://localhost:9092/books;IFEXISTS=TRUE;ACCESS_MODE_DATA=r' })).protection, undefined);
});

test('the Save box of an engine has all its choices where its passwords are kept', async () => {
  const values = new Map(), kept = new Map();
  const state = { get: key => values.get(key), async update(key, value) { values.set(key, structuredClone(value)); } };
  const secrets = { get: async key => kept.get(key), store: async (key, value) => kept.set(key, value), delete: async key => kept.delete(key) };
  const make = passwords => createH2DialogAdapter({ state, passwords, approve: async () => true, approveSource: async () => true, getJavaHome: () => path.resolve('jdk'),
    inspect: async file => ({ jar: file, driverClass: 'org.h2.Driver', sha256: 'a'.repeat(64), size: 1000, libraries: [], classpathFingerprint: 'b'.repeat(64) }) });
  const enabled = snapshot => snapshot.passwordPolicies.filter(item => item.enabled).map(item => item.id), passwords = () => [...kept.values()].map(value => JSON.parse(value)[1]);
  const plain = open('H2', 'h2Adapter', make());
  assert.deepEqual(enabled(plain.snapshot()), ['never']);
  assert.equal(plain.snapshot().selected.passwordPolicy, 'never');
  await assert.rejects(plain.dispatch({ action: 'passwordPolicy', value: 'forever' }), /H2 passwords are not stored by this dialog/);
  const h2Adapter = make({ state, secrets, sessionId: 'run' }), dialog = open('H2', 'h2Adapter', h2Adapter);
  assert.deepEqual(enabled(dialog.snapshot()), ['never', 'untilRestart', 'forSession', 'forever']);
  assert.equal(dialog.snapshot().selected.passwordPolicy, 'forever');
  // A copy of a source that is not saved yet starts with the choice that was made there.
  const early = open('H2', 'h2Adapter', h2Adapter);
  await early.dispatch({ action: 'passwordPolicy', value: 'forSession' });
  assert.equal((await early.dispatch({ action: 'duplicate' })).selected.passwordPolicy, 'forSession');
  await edit(dialog, { name: 'Books', jar });
  let result = await dialog.dispatch({ action: 'apply', credentialsById: { [dialog.snapshot().selectedId]: { password: 'typed' } } });
  assert.equal(result.problem, null);
  assert.deepEqual([result.selected.passwordPolicy, result.selected.hasSavedPassword, passwords()], ['forever', true, ['typed']]);
  assert.equal(JSON.stringify([result, ...values]).includes('typed'), false);
  // Duplicate takes the password with it, as long as the copy means the same server.
  await dialog.dispatch({ action: 'duplicate' });
  result = await dialog.dispatch({ action: 'apply' });
  assert.equal(result.problem, null);
  assert.deepEqual(passwords(), ['typed', 'typed']);
  await dialog.dispatch({ action: 'duplicate' });
  await edit(dialog, { host: 'other.example.org' });
  result = await dialog.dispatch({ action: 'apply' });
  assert.equal(result.problem, null);
  assert.deepEqual([result.selected.passwordPolicy, result.selected.hasSavedPassword, kept.size], ['forever', false, 2]);
});

test('OK closes the window also where no password was typed, and not where the server refuses the one that was', async () => {
  const values = new Map(), kept = new Map();
  const state = { get: key => values.get(key), async update(key, value) { values.set(key, structuredClone(value)); } };
  const secrets = { get: async key => kept.get(key), store: async (key, value) => kept.set(key, value), delete: async key => kept.delete(key) };
  const sqlServerAdapter = createSqlServerDialogAdapter({ state, passwords: { state, secrets, sessionId: 'run' }, approve: async () => true, getJavaHome: () => path.resolve('jdk'),
    inspect: async file => ({ jar: file, driverClass: 'com.microsoft.sqlserver.jdbc.SQLServerDriver', sha256: 'a'.repeat(64), size: 1000, libraries: [], classpathFingerprint: 'b'.repeat(64) }),
    async run() { throw Object.assign(Error('[S0001][18456] Login failed for user'), { vendorCode: 18456 }); } });
  const connectSaved = ({ id, revision, credential }) => sqlServerAdapter.openSaved({ id, revision, password: credential.password });
  const start = () => createDataSourceDialogSession(manager(), { engine: 'Microsoft SQL Server', sqlServerAdapter, connectSaved });
  let dialog = start();
  await edit(dialog, { name: 'Shop', user: 'reader', jar });
  assert.deepEqual(await dialog.dispatch({ action: 'ok' }), { closed: true, applied: true });
  assert.deepEqual(sqlServerAdapter.list().map(row => [row.profile.name, row.passwordPolicy, row.hasSavedPassword]), [['Shop', 'forever', false]]);
  dialog = start();
  await edit(dialog, { name: 'Other', user: 'reader', jar });
  const failed = await dialog.dispatch({ action: 'ok', credentialsById: { [dialog.snapshot().selectedId]: { password: 'wrong' } } });
  assert.deepEqual([failed.closed, failed.lastApply.connectionFailed, failed.problem.kind], [undefined, true, 'connection']);
});

test('an engine without a password has no choice in the Save box', async () => {
  const values = new Map(), state = { get: key => values.get(key), async update(key, value) { values.set(key, value); } };
  const secrets = { async get() {}, async store() {}, async delete() {} };
  const one = withSourcePasswords(adapter('cockroach'), { engine: 'cockroach', label: 'CockroachDB', passwords: { state, secrets } });
  const dialog = open('CockroachDB', 'cockroachAdapter', one);
  const enabled = () => dialog.snapshot().passwordPolicies.filter(item => item.enabled).length;
  assert.equal(enabled(), 4);
  await edit(dialog, { authMode: 'no-auth' });
  assert.equal(enabled(), 1);
});

test('the data sources of a project keep what was chosen for another computer', async t => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-remote-sources-')), projectRoot = path.join(folder, 'project'), kept = new Map();
  t.after(() => fs.rm(folder, { recursive: true, force: true }));
  await fs.mkdir(projectRoot);
  const workspaceState = { get: (key, fallback) => kept.get(key) ?? fallback, async update(key, value) { kept.set(key, structuredClone(value)); } };
  const make = () => createDataGripProjectProfileState({ folder, storageDirectory: path.join(folder, 'app-storage'), projectRoot, workspaceState });
  const approved = driverClass => ({ jar, sha256: 'a'.repeat(64), size: 1000, driverClass, libraries: [], classpathFingerprint: 'b'.repeat(64) });
  const common = () => ({ id: randomUUID(), revision: randomUUID(), name: 'Shop', user: 'reader', jar, host: 'db.example.org', connectionType: 'default' });
  const route = postgresqlRoute({ connectionType: 'url-only', tls: 'verify-ca', ca, schema: 'Sales Data', jdbcUrl: 'jdbc:postgresql://db.example.org:5432/My-Shop?sslmode=verify-ca&ApplicationName=Shop' }), id = randomUUID();
  const records = {
    'rocketbrain.jdbc.profiles.v1': { version: 2, profiles: [{ id, name: 'Shop', user: 'reader', selectedVersion: id, versions: [{ id, name: 'Driver', ...approved('org.postgresql.Driver'), classpathFingerprint: undefined }], postgresql: route }] },
    'rocketbrain.sqlserver.profiles.v1': { version: 1, profiles: [{ ...common(), port: 1433, instance: '', database: 'Shop Data', trustServerCertificate: true, approved: approved('com.microsoft.sqlserver.jdbc.SQLServerDriver') }] },
    'rocketbrain.h2.profiles.v1': { version: 1, profiles: [{ ...common(), connectionType: 'remote', port: 9092, database: '~/books', approved: approved('org.h2.Driver') }] },
    'rocketbrain.cockroach.profiles.v1': { version: 1, profiles: [{ ...common(), port: 26257, database: 'My-Shop', schema: 'public', tlsMode: 'require', authMode: 'user-password', approved: approved('org.postgresql.Driver') }] }
  };
  const first = await make();
  for (const [key, value] of Object.entries(records)) await first.update(key, value);
  const second = await make(), [postgres] = second.get('rocketbrain.jdbc.profiles.v1').profiles, one = key => second.get(key).profiles[0];
  assert.deepEqual([postgres.postgresql.tls, postgres.postgresql.ca, postgres.postgresql.schema, postgres.postgresql.jdbcUrl], ['verify-ca', ca, 'Sales Data', route.jdbcUrl]);
  assert.equal(one('rocketbrain.sqlserver.profiles.v1').trustServerCertificate, true);
  assert.deepEqual([one('rocketbrain.h2.profiles.v1').host, one('rocketbrain.h2.profiles.v1').database], ['db.example.org', '~/books']);
  assert.deepEqual([one('rocketbrain.cockroach.profiles.v1').tlsMode, one('rocketbrain.cockroach.profiles.v1').database], ['require', 'My-Shop']);
});
