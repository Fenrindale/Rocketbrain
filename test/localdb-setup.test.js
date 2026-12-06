'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { normalizeLocalDbDraft, localDbUrlTemplate, parseLocalDbInstances,
  findLocalDbUtility, executeUtility, discoverLocalDbInstances, createLocalDbSetupAdapter } = require('../src/db/localdb-setup');
const { createDataSourceDialogSession } = require('../src/db/data-source-dialog-session');
const { providerFor } = require('../src/db/data-source-provider-catalog');

const draft = (overrides = {}) => ({ id: '11111111-1111-4111-8111-111111111111',
  name: 'Local development', connectionType: 'default', instance: 'MSSQLLocalDB',
  database: 'master', authMode: 'windows', user: '', domain: '', jdbcUrl: '', ...overrides });

test('LocalDB is a separate setup route and never a Microsoft JDBC TCP alias', () => {
  const local = providerFor('Microsoft SQL Server LocalDB');
  assert.equal(local.dialogAdapter, 'localdb');
  assert.equal(local.rocketbrainDialogStatus, 'localdb-setup-only');
  assert.equal(providerFor('Microsoft SQL Server').dialogAdapter, 'sqlserver');
  assert.equal(localDbUrlTemplate(draft()), '');
  assert.deepEqual(normalizeLocalDbDraft(draft()), draft());
  assert.throws(() => normalizeLocalDbDraft(draft({ instance: 'remote\\SQLEXPRESS' })), /local instance/);
  assert.throws(() => normalizeLocalDbDraft(draft({ connectionType: 'url-only',
    jdbcUrl: 'jdbc:jtds:sqlserver://./master;password=secret' })), /without credentials/);
  assert.throws(() => normalizeLocalDbDraft(draft({ authMode: 'domain', user: 'alice' })), /domain/);
});

test('LocalDB discovery uses only bounded read-only info and reports missing installation', async () => {
  assert.deepEqual(parseLocalDbInstances('MSSQLLocalDB\r\nExample\r\nExample\r\n'),
    ['MSSQLLocalDB', 'Example']);
  assert.deepEqual(await discoverLocalDbInstances({ platform: 'linux' }),
    { available: false, instances: [], reason: 'LocalDB instance discovery requires Windows.' });
  assert.deepEqual(await discoverLocalDbInstances({ platform: 'win32', findExecutable: async () => null }),
    { available: false, instances: [], reason: 'SQL Server LocalDB is not installed for this Windows account.' });
  const calls = [];
  const found = await discoverLocalDbInstances({ platform: 'win32', findExecutable: async () => 'C:\\SqlLocalDB.exe',
    execute: async (exe, args) => { calls.push({ exe, args }); return { exitCode: 0, stdout: 'MSSQLLocalDB\nSample\n' }; } });
  assert.deepEqual(found, { available: true, instances: ['MSSQLLocalDB', 'Sample'] });
  assert.deepEqual(calls, [{ exe: 'C:\\SqlLocalDB.exe', args: ['info'] }]);
  const paths = [];
  const executable = await findLocalDbUtility({ programFiles: 'C:\\Program Files',
    readDir: async () => ['x', '150', '170', '160'],
    stat: async file => { paths.push(file); return { isFile: () => file.includes('\\160\\') }; } });
  assert.match(executable, /\\160\\Tools\\Binn\\SqlLocalDB\.exe$/);
  assert.equal(paths.length, 2);
});

test('LocalDB utility rejects a stalled process, excessive output and undecodable names', async () => {
  const child = onLaunch => ({ launch(_exe, args, options) {
    assert.deepEqual(args, ['info']); assert.equal(options.shell, false);
    const process = new EventEmitter(); process.stdout = new EventEmitter();
    process.kill = () => { process.killed = true; };
    onLaunch(process); return process;
  } });
  let stalled;
  await assert.rejects(executeUtility('C:\\SqlLocalDB.exe', ['info'],
    { launch: child(process => { stalled = process; }).launch, timeoutMs: 10 }), /timed out/);
  assert.equal(stalled.killed, true);
  let over;
  await assert.rejects(executeUtility('C:\\SqlLocalDB.exe', ['info'],
    { launch: child(process => { over = process; queueMicrotask(() => process.stdout.emit('data', Buffer.alloc(32769))); }).launch }), /exceeded/);
  assert.equal(over.killed, true);
  await assert.rejects(executeUtility('C:\\SqlLocalDB.exe', ['info'],
    { launch: child(process => { queueMicrotask(() => { process.stdout.emit('data', Buffer.from([0xff])); process.emit('close', 0); }); }).launch }), /encoding/);
});

test('LocalDB setup draft does not save and blocks mixed Apply before any other profile mutation', async () => {
  const calls = [];
  const manager = { list: () => [], test: async () => { calls.push('test'); },
    save: async () => { calls.push('save'); }, remove: async () => { calls.push('remove'); } };
  const adapter = createLocalDbSetupAdapter({ discover: async () => ({ available: true, instances: ['MSSQLLocalDB'] }) });
  const session = createDataSourceDialogSession(manager, { engine: 'localdb', localDbAdapter: adapter });
  let state = session.snapshot();
  assert.equal(state.selected.engine, 'localdb');
  assert.equal(state.selected.profile.jdbcUrl, '');
  assert.deepEqual([state.actions.test, state.actions.apply, state.actions.ok], [false, false, false]);
  assert.deepEqual(await adapter.discover(), { available: true, instances: ['MSSQLLocalDB'] });
  state = await session.dispatch({ action: 'edit', values: { database: 'sample' } });
  assert.equal(state.selected.profile.database, 'sample');
  assert.equal(state.actions.apply, false);
  state = await session.dispatch({ action: 'add', provider: 'MySQL' });
  assert.equal(state.selected.engine, 'mysql');
  state = await session.dispatch({ action: 'apply' });
  assert.match(state.problem.message, /LocalDB is a setup preview/);
  assert.deepEqual(calls, []);
  assert.equal(manager.list().length, 0);
  await session.dispatch({ action: 'cancel' });
  assert.throws(() => adapter.save({ profile: draft() }), /No source was saved/);
});
