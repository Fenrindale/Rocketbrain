'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { spawn } = require('node:child_process');
const { createDerbyDialogAdapter } = require('../src/db/derby-dialog-adapter');
const { createJdbcSources } = require('../src/db/live/jdbc-source');
const { LiveConsoleService } = require('../src/db/live/console-service');
const { createDataSourceDialogSession } = require('../src/db/data-source-dialog-session');
const { derbyProfile, derbyJdbcUrl, derbyLibraries } = require('../src/db/derby-jdbc-route');
const { providerFor } = require('../src/db/data-source-provider-catalog');
const { safeJdbcError } = require('../src/db/jdbc-safe-error');
const { randomUUID } = require('node:crypto');

const fixtureJars = process.env.ROCKETBRAIN_DERBY_JARS_DIR;
const javaHome = process.env.ROCKETBRAIN_JAVA_HOME;
const enabled = Boolean(fixtureJars && javaHome);

test('Derby named provider, URL and artifact route', () => {
  assert.equal(providerFor('Apache Derby').dialogAdapter, 'derby');
  const base = { id: randomUUID(), name: 'Owned Derby', user: 'APP',
    jar: path.resolve('fixtures', 'derbytools.jar') };
  const embedded = derbyProfile({ ...base, connectionType: 'embedded', path: path.resolve('fixtures', 'owned-db') });
  assert.match(derbyJdbcUrl(embedded), /^jdbc:derby:/);
  assert.deepEqual(derbyLibraries(embedded).map(file => path.basename(file)), ['derby.jar', 'derbyshared.jar']);
  const remote = derbyProfile({ ...base, connectionType: 'remote', host: '127.0.0.1', port: 1527, database: 'owned' });
  assert.equal(derbyJdbcUrl(remote), 'jdbc:derby://127.0.0.1:1527/owned');
  assert.deepEqual(derbyLibraries(remote).map(file => path.basename(file)), ['derbyclient.jar', 'derbyshared.jar']);
  assert.equal(derbyJdbcUrl({ ...remote, host: 'DB.example.com', database: 'shop/Orders' }), 'jdbc:derby://db.example.com:1527/shop/Orders');
  assert.throws(() => derbyProfile({ ...remote, host: 'example.com/x' }), /Derby server/);
  for (const database of ['', 'owned;create=true', '../owned', 'a/../b']) assert.throws(() => derbyProfile({ ...remote, database }), /as the server knows it/);
});

test('central dialog and persistent Embedded Derby session', { skip: !enabled, timeout: 90000 }, async t => {
  const root = await fs.realpath(os.tmpdir());
  const directory = await fs.mkdtemp(path.join(root, 'rocketbrain-derby-owned-'));
  // The file belongs to one process: Database Explorer and the consoles share it, as in the program.
  const sources = createJdbcSources({ getJavaHome: () => javaHome });
  async function consoleQuery(opened, sql) {
    const service = new LiveConsoleService(sources.source({ engine: 'derby', dialect: 'derby', ...adapter.consoleRoute({ id: opened.profileId, revision: opened.revision }) }));
    try { await service.openSession('console', { readOnly: false }); return await service.query(sql, { sessionId: 'console' }); } finally { await service.dispose(); }
  }
  let adapter, dialog;
  assert.equal(path.dirname(directory), root);
  assert.ok(path.basename(directory).startsWith('rocketbrain-derby-owned-'));
  t.after(async () => {
    dialog?.dispose();
    try { await adapter?.closeSaved(); } catch { /* It was closed before. */ }
    adapter?.dispose();
    await sources.dispose();
    const actual = await fs.realpath(directory).catch(() => directory);
    assert.equal(actual, directory);
    await fs.rm(directory, { recursive: true, force: true });
  });
  for (const artifact of ['derbytools', 'derby', 'derbyshared'])
    await fs.copyFile(path.join(fixtureJars, artifact + '.jar'), path.join(directory, artifact + '.jar'));
  const db = path.join(directory, 'owned-db');
  const java = path.join(javaHome, 'bin', process.platform === 'win32' ? 'java.exe' : 'java');
  const classpath = ['derbytools', 'derby', 'derbyshared']
    .map(name => path.join(directory, name + '.jar')).join(path.delimiter);
  const fixtureSource = path.join(__dirname, 'fixtures', 'DerbyFixture.java');
  const seed = spawn(java, ['--class-path', classpath, fixtureSource, db],
    { cwd: directory, windowsHide: true, stdio: ['ignore', 'ignore', 'ignore'] });
  assert.equal(await new Promise((resolve, reject) => {
    seed.once('error', reject); seed.once('exit', resolve);
  }), 0);
  const stateValues = new Map();
  const state = { get: key => stateValues.get(key), update: async (key, value) => stateValues.set(key, value) };
  adapter = createDerbyDialogAdapter({ state, getJavaHome: () => javaHome, open: sources.openSession,
    approve: async () => true, approveSource: async () => true });
  const manager = { list: () => [], test: async () => {}, save: async () => {}, remove: async () => {} };
  dialog = createDataSourceDialogSession(manager, { engine: 'Apache Derby', derbyAdapter: adapter });
  let snapshot = await dialog.dispatch({ action: 'edit', values: {
    connectionType: 'embedded', path: db, jar: path.join(directory, 'derbytools.jar') } });
  assert.equal(snapshot.selected.engine, 'derby');
  snapshot = await dialog.dispatch({ action: 'test', password: '' });
  assert.equal(snapshot.selected.test.ok, true);
  await dialog.dispatch({ action: 'apply' });
  const saved = adapter.list()[0];
  assert.ok(saved);
  const opened = await adapter.openSaved({ id: saved.id, revision: saved.revision, password: '' });
  assert.ok(opened.objects.some(object => object.name === 'SAMPLE'));
  const result = await consoleQuery(opened, 'SELECT ID, LABEL FROM APP.SAMPLE ORDER BY ID');
  assert.deepEqual(result.rows, [['1', 'alpha'], ['2', 'beta']]);
  await assert.rejects(consoleQuery(opened, 'SELECT MISSING FROM APP.SAMPLE'));
  assert.deepEqual((await consoleQuery(opened, 'SELECT ID, LABEL FROM APP.SAMPLE ORDER BY ID')).rows, result.rows);
  await adapter.closeSaved();
  assert.throws(() => adapter.consoleRoute({ id: opened.profileId, revision: opened.revision }), /Connect to the/);
  const reopened = await adapter.openSaved({ id: saved.id, revision: saved.revision, password: '' });
  assert.notEqual(reopened.connectionId, opened.connectionId);
  assert.deepEqual((await consoleQuery(reopened, 'SELECT ID, LABEL FROM APP.SAMPLE ORDER BY ID')).rows, result.rows);
  await adapter.closeSaved();
  const remoteProfile = { id: randomUUID(), name: 'Owned Derby Remote', user: 'APP',
    jar: path.join(directory, 'derbytools.jar'), connectionType: 'remote',
    host: '127.0.0.1', port: 1, database: 'owned-db' };
  await fs.copyFile(path.join(fixtureJars, 'derbyclient.jar'), path.join(directory, 'derbyclient.jar'));
  // No server listens there: the network client says so, and the source can be saved for later.
  await assert.rejects(adapter.test({ profile: remoteProfile, password: '' }), error => error.sqlState === '08001' && /Error connecting to server 127\.0\.0\.1/u.test(safeJdbcError(error)));
  assert.equal((await adapter.save({ profile: remoteProfile })).profile.host, '127.0.0.1');
});
