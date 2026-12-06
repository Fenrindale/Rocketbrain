'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { spawn } = require('node:child_process');
const { createDerbyDialogAdapter } = require('../src/db/derby-dialog-adapter');
const { createDataSourceDialogSession } = require('../src/db/data-source-dialog-session');
const { derbyProfile, derbyJdbcUrl, derbyLibraries } = require('../src/db/derby-jdbc-route');
const { providerFor } = require('../src/db/data-source-provider-catalog');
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
  assert.throws(() => derbyProfile({ ...remote, host: 'example.com' }), /loopback/);
});

test('central dialog and persistent Embedded Derby session', { skip: !enabled, timeout: 90000 }, async t => {
  const root = await fs.realpath(os.tmpdir());
  const directory = await fs.mkdtemp(path.join(root, 'rocketbrain-derby-owned-'));
  let adapter, dialog;
  assert.equal(path.dirname(directory), root);
  assert.ok(path.basename(directory).startsWith('rocketbrain-derby-owned-'));
  t.after(async () => {
    dialog?.dispose();
    if (adapter) await adapter.closeSaved().catch(() => {});
    adapter?.dispose();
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
  adapter = createDerbyDialogAdapter({ state, getJavaHome: () => javaHome,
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
  const result = await adapter.querySaved({ connectionId: opened.connectionId,
    sql: 'SELECT ID, LABEL FROM APP.SAMPLE ORDER BY ID' });
  assert.deepEqual(result.rows, [['1', 'alpha'], ['2', 'beta']]);
  await assert.rejects(adapter.querySaved({ connectionId: opened.connectionId,
    sql: 'SELECT MISSING FROM APP.SAMPLE' }));
  await assert.rejects(adapter.querySaved({ connectionId: opened.connectionId,
    sql: 'DELETE FROM APP.SAMPLE' }));
  assert.deepEqual((await adapter.querySaved({ connectionId: opened.connectionId,
    sql: 'SELECT ID, LABEL FROM APP.SAMPLE ORDER BY ID' })).rows, result.rows);
  await adapter.closeSaved();
  await assert.rejects(adapter.querySaved({ connectionId: opened.connectionId,
    sql: 'SELECT ID FROM APP.SAMPLE' }), /connection changed/);
  const reopened = await adapter.openSaved({ id: saved.id, revision: saved.revision, password: '' });
  assert.notEqual(reopened.connectionId, opened.connectionId);
  assert.deepEqual((await adapter.querySaved({ connectionId: reopened.connectionId,
    sql: 'SELECT ID, LABEL FROM APP.SAMPLE ORDER BY ID' })).rows, result.rows);
  await adapter.closeSaved();
  const remoteProfile = { id: randomUUID(), name: 'Owned Derby Remote', user: 'APP',
    jar: path.join(directory, 'derbytools.jar'), connectionType: 'remote',
    host: '127.0.0.1', port: 1527, database: 'owned-db' };
  await assert.rejects(adapter.test({ profile: remoteProfile, password: '' }), /read-only session/);
  await assert.rejects(adapter.save({ profile: remoteProfile }), /read-only session/);
});
