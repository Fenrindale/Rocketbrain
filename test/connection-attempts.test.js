'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { registerConnectionProfiles } = require('../src/db/connection-profiles-vscode');
const { createConnectionAttempts } = require('../src/db/connection-attempts');
const { keepSession } = require('../src/db/kept-session');
const { createLiveConsoles } = require('../src/db/live/live-consoles');
const { createJdbcSearch } = require('../src/db/jdbc-search');

const cancelled = { code: 'ROCKETBRAIN_JDBC_CANCELLED' }, turn = () => new Promise(resolve => setImmediate(resolve));
/** Work that only ends when it is told to, like a server that does not answer. */
const hang = signal => new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));

test('running work ends with one error when it is stopped, and work of another source goes on', async () => {
  const attempts = createConnectionAttempts('Example'); let finish;
  const first = attempts.run('a', hang), second = attempts.run('b', () => new Promise(resolve => { finish = resolve; }));
  assert.equal(attempts.pending('a'), true);
  attempts.stop('a');
  await assert.rejects(first, { ...cancelled, message: 'The connection to Example was cancelled.' });
  assert.equal(attempts.pending('a'), false);
  assert.equal(attempts.pending('b'), true);
  finish('there');
  assert.equal(await second, 'there');
  assert.equal(attempts.pending('b'), false);
  const late = attempts.run('a', () => new Promise(resolve => { finish = resolve; }));
  attempts.stop();
  finish('too late');
  await assert.rejects(late, cancelled);
  await assert.rejects(attempts.run('a', async () => { throw Error('refused'); }), { message: 'refused' });
  attempts.stop('a');
  assert.equal(await attempts.run('a', async () => 'again'), 'again');
});

// Each engine: its adapter, a source, and what its driver says of the connection. The two that keep a session get it from `open`.
const jar = path.resolve('driver.jar'), remote = { host: 'localhost', database: 'shop', user: 'reader', jar };
const engines = [
  ['H2', 'h2', 'createH2DialogAdapter', { ...remote, connectionType: 'remote', port: 9092 }, { product: 'H2', version: '2.4', catalog: 'SHOP', schema: 'PUBLIC' }],
  ['HSQLDB', 'hsqldb', 'createHSQLDBDialogAdapter', { ...remote, connectionType: 'remote', port: 9001 }, { product: 'HSQL Database Engine', version: '2.7', catalog: 'PUBLIC', schema: 'PUBLIC' }],
  ['Derby', 'derby', 'createDerbyDialogAdapter', { ...remote, connectionType: 'remote', port: 1527, jar: path.resolve('derbytools.jar') }, { product: 'Apache Derby', version: '10.17', catalog: '', schema: 'READER' }],
  ['CockroachDB', 'cockroach', 'createCockroachDialogAdapter', { ...remote, connectionType: 'default', port: 26257, schema: 'public', authMode: 'no-auth', tlsMode: 'loopback' }, { product: 'PostgreSQL', version: '16', catalog: 'shop', schema: 'public' }],
  ['Firebird', 'firebird', 'createFirebirdDialogAdapter', { ...remote, connectionType: 'default', port: 3050 }, { product: 'Firebird 5.0', version: '5.0.4', catalog: '' }],
  ['ClickHouse', 'clickhouse', 'createClickHouseDialogAdapter', { ...remote, connectionType: 'default', port: 8123 }, { product: 'ClickHouse', version: '25.1', catalog: 'shop' }],
  ['SQL Server', 'sqlserver', 'createSqlServerDialogAdapter', { ...remote, connectionType: 'default', port: 1433 }, { product: 'Microsoft SQL Server', version: '16.0', catalog: 'shop' }],
  ['Oracle', 'oracle', 'createOracleDialogAdapter', { host: 'localhost', port: 1521, connectionType: 'service', service: 'shop', user: 'reader', jar }, { product: 'Oracle', version: '23.1', catalog: '' }]
];

function fixture([label, file, create, profile, connection]) {
  const { [create]: make } = require(`../src/db/${file}-dialog-adapter`), values = new Map(), at = { silent: false, waiting: [], stopped: 0, sessions: 0, made: 0 };
  const table = { catalog: connection.catalog, schema: connection.schema ?? '', name: 'BOOKS', kind: 'TABLE' }, catalog = { connection, objects: [table], truncated: false };
  // The process of a driver: it ends when its signal says so. `silent` is true, or the port of the server that does not answer.
  const answer = async (what, signal, { url } = {}) => {
    assert.ok(signal instanceof AbortSignal, `${label} can stop: ${what}`);
    signal.throwIfAborted();
    if (at.silent === true || at.silent && url?.includes(':' + at.silent)) { at.waiting.push(what); try { await Promise.race([hang(signal), new Promise(resolve => { at.release = resolve; })]); } finally { at.stopped += signal.aborted; } }
  };
  const run = async ({ operation, sql, signal, credential }) => {
    if (at.testing) return catalog;
    await answer(operation, signal, credential);
    if (operation === 'catalog') return catalog;
    if (operation === 'describe') return { columns: [{ name: 'ID' }] };
    return { columns: [{ name: 'X' }], rows: [[/version\(\)/u.test(sql) ? 'CockroachDB CCL v25' : 'shop']], truncated: false };
  };
  const plan = (file, driverClass, _signal, libraries = []) => ({ jar: file, driverClass, sha256: 'a'.repeat(64), size: 1000, classpathFingerprint: 'b'.repeat(64),
    libraries: libraries.map(item => ({ jar: item, sha256: 'c'.repeat(64), size: 1000 })) });
  const adapter = make({ state: { get: key => values.get(key), async update(key, value) { values.set(key, structuredClone(value)); } }, getJavaHome: () => path.resolve('jdk'),
    approve: async () => true, approveSource: async () => true, inspect: async (...given) => plan(...given), examine: async (...given) => plan(...given), run,
    async open({ signal, credential }) { await answer('open', signal, credential); at.sessions++; at.made++; return { catalog, ended: () => false, run, async close() { at.sessions--; } }; } });
  const save = async (name, more) => adapter.save({ profile: { ...profile, id: randomUUID(), name, ...more } });
  const open = row => adapter.openSaved({ id: row.id, revision: row.revision, password: file === 'cockroach' ? '' : 'long-password' });
  const target = id => { const now = adapter.session(id); return { ...now, profileId: now.profileId ?? now.id, objectIndex: 0, object: table, ...table }; };
  // Oracle calls it by another name.
  adapter.session ??= adapter.active;
  return { adapter, at, open, save, target };
}
const waits = async at => { for (let tries = 0; !at.waiting.length && tries < 200; tries++) await turn(); assert.equal(at.waiting.length, 1); };

for (const engine of engines) test(`Disconnect ends a connection to ${engine[0]} that is still being made`, async t => {
  const { adapter, at, open, save } = fixture(engine), row = await save('Shop'), other = await save('Other');
  t.after(() => adapter.dispose());
  for (const stop of [() => adapter.closeSaved(), () => adapter.stopConnecting(row.id)]) {
    Object.assign(at, { silent: true, waiting: [], stopped: 0 });
    const connecting = assert.rejects(open(row), cancelled);
    await waits(at);
    adapter.stopConnecting(other.id);
    await turn();
    assert.equal(at.stopped, 0, 'it is not the source that was meant');
    await stop();
    await connecting;
    assert.equal(at.stopped, 1, 'the process of the driver was told to end');
    assert.ok(!adapter.session(), 'nothing is connected afterwards');
    assert.equal(at.sessions, 0);
  }
  at.silent = false;
  assert.ok(await open(row), 'it connects again when it is asked to');
  assert.ok(adapter.session());
  // The source is changed, or removed, or the window closed, while it connects.
  for (const [source, end] of [[other, () => adapter.save({ profile: { ...other.profile, name: 'Another name' }, expectedRevision: other.revision })],
    [row, () => adapter.remove({ id: row.id, expectedRevision: row.revision })], [null, () => adapter.dispose()]]) {
    Object.assign(at, { silent: true, waiting: [], stopped: 0 });
    const ended = assert.rejects(open(source ?? adapter.list()[0]), cancelled);
    await waits(at);
    await end();
    await ended;
    assert.equal(at.stopped, 1);
  }
});

for (const engine of engines) test(`two ${engine[0]} sources: independent connections, same table name, reverse completion order`, async t => {
  const { adapter, at, open, save, target } = fixture(engine), first = await save('First'), second = await save('Second', { port: 4711 }), opened = () => { const now = adapter.session(); return now ? now.profileId ?? now.id : undefined; };
  t.after(() => adapter.dispose());
  await open(first);
  at.silent = 4711;
  const connecting = open(second).catch(error => error);
  await waits(at);
  await adapter.closeSaved(first.id);
  await turn();
  assert.deepEqual([at.stopped, opened()], [0, undefined]);
  adapter.stopConnecting(second.id);
  assert.equal((await connecting).code, cancelled.code);
  // The second one is asked for first and answers last.
  Object.assign(at, { silent: 4711, waiting: [], stopped: 0 });
  const slow = open(second).catch(error => error);
  await waits(at);
  await open(first);
  assert.equal(opened(), first.id, 'it does not wait for the server that does not answer');
  at.silent = false; at.release();
  assert.ok(!((await slow) instanceof Error));
  assert.equal(opened(), first.id);
  const live = createLiveConsoles({ adapters: { [engine[1]]: adapter }, database: {} });
  const search = createJdbcSearch({ live, trusted: () => true, execute: (_command, request) => request });
  const one = target(first.id), two = target(second.id);
  assert.notEqual(one.connectionId, two.connectionId);
  assert.deepEqual(live.rows().map(row => row.active()), [true, true]);
  assert.match(live.find(second.id).route().credential.url, /:4711/u);
  assert.doesNotMatch(live.find(first.id).route().credential.url, /:4711/u);
  assert.ok(!JSON.stringify([one, two]).includes('long-password'));
  const matches = search.search('books');
  assert.deepEqual(matches.map(item => item.source), ['First', 'Second']);
  for (const [index, request] of [one, two].entries()) {
    const at = search.open(matches[index].target);
    assert.equal(at.connectionId, request.connectionId);
    assert.equal(at.profileId, request.profileId);
    assert.equal((await adapter.describeObject(at)).columns[0].name, 'ID');
  }
  await live.refresh(live.find(second.id));
  assert.throws(() => search.open(matches[1].target), /changed/u);
  assert.equal(search.open(matches[0].target).connectionId, one.connectionId);
  await live.close(live.find(first.id));
  assert.equal(opened(), second.id);
  assert.equal(adapter.status(first.id), null);
  assert.deepEqual(search.search('books').map(item => item.source), ['Second']);
  await adapter.remove({ id: second.id, expectedRevision: second.revision });
  assert.equal(opened(), undefined);
  assert.equal(at.sessions, 0);
});

for (const engine of engines) test(`Disconnect ends what is being read from ${engine[0]}`, async t => {
  const { adapter, at, open, save, target } = fixture(engine);
  t.after(() => adapter.dispose());
  await open(await save('Shop'));
  at.silent = true;
  const reading = assert.rejects(adapter.describeObject(target()));
  await waits(at);
  const from = Date.now();
  await adapter.closeSaved();
  await reading;
  assert.equal(at.stopped, 1);
  assert.ok(Date.now() - from < 5000);
  assert.equal(at.sessions, 0);
});

for (const engine of engines) test(`a ${engine[0]} source that is opened twice is connected, without an error`, async t => {
  const { adapter, at, open, save } = fixture(engine), row = await save('Shop');
  t.after(() => adapter.dispose());
  assert.ok((await Promise.all([open(row), open(row)])).every(Boolean));
  const now = adapter.session();
  assert.equal(now.profileId ?? now.id, row.id);
  await turn();
  assert.equal(at.sessions, at.made ? 1 : 0, 'a kept session has nobody who closes the other one');
});

test('a connect that is overtaken takes nothing away from the one that was asked for later', () => {
  const attempts = createConnectionAttempts('Example'), open = { id: 'a', revision: 1, turn: 5 };
  assert.equal(attempts.overtaken(undefined, { id: 'a', revision: 1 }, 1), false);
  assert.equal(attempts.overtaken(open, { id: 'b', revision: 1 }, 6), false);
  assert.equal(attempts.overtaken(open, { id: 'a', revision: 1 }, 4), true);
  for (const other of [{ id: 'b', revision: 1 }, { id: 'a', revision: 2 }]) assert.throws(() => attempts.overtaken(open, other, 4), { message: 'A newer Example connection was made in the meantime. Connect again to use this data source.' });
});

test('a kept connection that is closed ends what runs in it, also a new connection to a server that came back', async () => {
  let made = 0;
  const lost = () => Object.assign(Error('gone'), { code: 'ROCKETBRAIN_JDBC_SERVER', sqlState: '08006' }), signals = [];
  const session = await keepSession(async signal => {
    signals.push(signal);
    if (++made > 1) await hang(signal);
    return { catalog: {}, async close() {}, async run({ operation, signal: end }) { if (operation === 'lost') throw lost(); await hang(end); } };
  });
  const reading = assert.rejects(session.run({ operation: 'query' })), joining = assert.rejects(session.run({ operation: 'lost' }));
  for (let tries = 0; made < 2 && tries < 100; tries++) await turn();
  await session.close();
  await Promise.all([reading, joining]);
  assert.equal(made, 2);
  assert.equal(signals[0], undefined, 'the first connection has no signal of its own');
  assert.ok(signals[1].aborted);
});

test('Deactivate on the row of a source that is still connecting ends it, and no error is told', async t => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-attempts-')), id = randomUUID(), revision = randomUUID(), values = new Map(), commands = new Map(), said = [], none = () => ({ dispose() {} });
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const vscode = { workspace: { isTrusted: true, onDidCloseTextDocument: none }, EventEmitter: class { event = none; fire() {} dispose() {} }, TreeItem: class {}, ThemeIcon: class {}, TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
    commands: { registerCommand(name, handler) { commands.set(name, handler); return none(); }, executeCommand: async (name, ...args) => commands.get(name)?.(...args) },
    window: { registerTreeDataProvider: none, createTreeView: () => ({ visible: true, onDidChangeActiveItem: none, onDidChangeVisibility: none, dispose() {} }), async showInputBox() { return 'long-password'; }, async showErrorMessage(text) { said.push(text); } } };
  const context = { subscriptions: [], workspaceState: { get: (key, fallback) => values.get(key) ?? fallback, async update(key, value) { values.set(key, structuredClone(value)); } }, secrets: { async get() {}, async store() {}, async delete() {} } };
  const database = { connectMysql() {}, disconnectMysql() {}, activeConnectionProfile: () => null, onDidChangeDatabase: none, refreshDatabaseExplorer() {}, selectedDatabaseExplorerItem: () => undefined };
  const api = registerConnectionProfiles(context, vscode, { database, desktop: true });
  t.after(() => api.dispose());
  const { storageKey } = require('../src/db/h2-dialog-adapter'), driver = path.join(folder, 'h2.jar');
  values.set(storageKey, { version: 1, profiles: [{ id, revision, name: 'Shop', connectionType: 'remote', host: 'localhost', port: 9092, database: 'shop', user: 'sa', jar: driver,
    approved: { jar: driver, sha256: 'a'.repeat(64), size: 1000, driverClass: 'org.h2.Driver', classpathFingerprint: 'b'.repeat(64), libraries: [] } }] });
  const adapter = api.h2DialogAdapter, stop = adapter.stopConnecting, stopped = [];
  assert.equal(adapter.list().length, 1);
  let end; adapter.openSaved = () => new Promise((_resolve, reject) => { end = reject; });
  adapter.stopConnecting = one => { stopped.push(one); stop(one); end(Object.assign(Error('The connection to H2 was cancelled.'), cancelled)); };
  const connecting = commands.get('rocketbrain.h2.openSaved')({ profileId: id, revision });
  for (let tries = 0; !end && tries < 100; tries++) await turn();
  await commands.get('rocketbrain.connections.disconnectSelectedSource')({ kind: 'h2-profile', profileId: id });
  assert.equal(await connecting, undefined);
  assert.deepEqual([...new Set(stopped)], [id]);
  assert.deepEqual(said, []);
});
