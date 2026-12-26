'use strict';

// Data sources that are connected, tested or changed at the same time: each waits for its own work only, what changes their list waits for all.
// The connection asked for last is the one that stays, and Disconnect takes back what is not there yet.
// The second half runs the managers against the real workbench; only the driver and the reading of a schema are stand-ins there.

const assert = require('node:assert/strict');
const fs = require('node:fs/promises'), os = require('node:os'), path = require('node:path');
const { EventEmitter } = require('node:events');
const { test } = require('node:test');
const { createSourceQueue, everySource } = require('../src/db/source-queue');
const { createConnectionProfiles } = require('../src/db/connection-profiles');
const { createScopedConnectionProfiles } = require('../src/db/scoped-connection-profiles');
const { createManagedConsoleFiles } = require('../src/db/managed-console-files');
const { MysqlService } = require('../src/db/mysql');
const { registerDatabaseWorkbench } = require('../src/database-workbench');
const { workstation } = require('./sql-file-profiles-host');

const pause = time => new Promise(resolve => { setTimeout(resolve, time); });
const settle = async () => { for (let turn = 0; turn < 5; turn++) await new Promise(resolve => setImmediate(resolve)); };
const { a: A, b: B, c: C } = Object.fromEntries(['a', 'b', 'c'].map(letter => [letter, letter.repeat(8) + '-0000-4000-8000-000000000000']));
const nameOf = id => ({ [A]: 'A', [B]: 'B', [C]: 'C' })[id];
const profile = (id, more) => ({ id, name: nameOf(id), group: '', color: 'none', host: nameOf(id).toLowerCase() + '.test', port: 3306,
  user: 'dev', database: 'app', tls: { mode: 'disabled' }, ...more });
function memento() {
  const values = new Map();
  return { get: (key, fallback) => values.get(key) ?? fallback, async update(key, value) { values.set(key, structuredClone(value)); } };
}
function secretStore() {
  const values = new Map();
  return { get: async key => values.get(key), store: async (key, value) => { values.set(key, value); }, delete: async key => { values.delete(key); } };
}
/** Doors by name. What passes one waits while it is shut. */
function doors() {
  const shut = new Map();
  return { shut(name) { const { promise, resolve } = Promise.withResolvers(), open = () => { shut.delete(name); resolve(); }; shut.set(name, { promise, open }); return open; },
    async pass(name) { await shut.get(name)?.promise; }, openAll() { for (const { open } of [...shut.values()]) open(); } };
}

test('a queue keeps the order of one source, lets others pass, and holds all of them for what concerns every source', async () => {
  const queue = createSourceQueue(), gate = doors(), seen = [];
  const work = (key, name) => queue.run(key, async () => { seen.push(name); await gate.pass(name); seen.push(name + '.'); return name; });
  const openFirst = gate.shut('a1'), openList = gate.shut('all');
  const done = [work('a', 'a1'), work('a', 'a2'), work('b', 'b1'), work(everySource, 'all'), work('b', 'b2'), work('c', 'c1')];
  await settle();
  assert.deepEqual(seen, ['a1', 'b1', 'b1.'], 'b goes on beside a, and nobody passes the work for all sources');
  assert.deepEqual(['a', 'b', 'd', []].map(queue.isFree), [false, false, false, false], 'as what concerns every source is asked for');
  openFirst(); await settle();
  assert.deepEqual(seen.slice(3), ['a1.', 'a2', 'a2.', 'all']);
  openList();
  assert.deepEqual(await Promise.all(done), ['a1', 'a2', 'b1', 'all', 'b2', 'c1']);
  assert.deepEqual(seen.slice(7), ['all.', 'b2', 'c1', 'b2.', 'c1.']);
  const openOne = gate.shut('one'), one = work('a', 'one'); assert.deepEqual(['a', ['b', 'a'], 'b', everySource].map(queue.isFree), [false, false, true, false]);
  openOne(); await one; await settle(); assert.equal(queue.isFree(everySource), true);
});

test('work for two sources waits for both of them, and a failure is no reason to stop the next', async () => {
  const queue = createSourceQueue(), gate = doors(), seen = [];
  const openA = gate.shut('a'), openB = gate.shut('b');
  const first = queue.run('a', async () => { await gate.pass('a'); throw Error('no answer'); });
  const second = queue.run('b', () => gate.pass('b'));
  const both = queue.run(['a', 'b'], () => { seen.push('both'); }), other = queue.run('c', () => { seen.push('c'); });
  await other; openA();
  await assert.rejects(first, /no answer/); await settle();
  assert.deepEqual(seen, ['c']);
  openB(); await Promise.all([second, both]);
  assert.deepEqual(seen, ['c', 'both']);
});

/**
 * A manager with the sources A, B and C. Its `connect` and `openProfileConsole` refuse what the workbench refuses: a connection that is made
 * while another one or a console is being opened. `log` has what happened, `gate` has a door for each host and one for the consoles of a source.
 */
async function manager(t, { connect, state = memento(), ids = [A, B, C], ...more } = {}) {
  const log = [], gate = doors(), here = { active: undefined, connecting: 0, opening: 0, consoles: new Set() }, secrets = secretStore();
  const api = createConnectionProfiles({ state, secrets, isTrusted: () => true, getActiveProfile: () => here.active && { id: here.active },
    hasProfileConsole: id => here.consoles.has(id),
    connect: connect ?? (async config => {
      const id = ids.find(one => profile(one).host === config.host);
      if (here.connecting || here.opening) throw Object.assign(Error('The workbench is connecting.'), { code: 'ROCKETBRAIN_CONNECTION_CONTEXT' });
      here.connecting++; log.push('connect ' + nameOf(id));
      try { await gate.pass(config.host); if (here.opening) throw Error('A console was opened meanwhile.'); here.active = id; log.push('connected ' + nameOf(id)); }
      finally { here.connecting--; }
    }),
    disconnect: async id => { log.push('disconnect ' + nameOf(id)); here.active = undefined; },
    async openProfileConsole(config, { fileUri }) {
      const id = ids.find(one => profile(one).host === config.host);
      here.opening++; log.push('console ' + nameOf(id));
      try { await gate.pass('console ' + nameOf(id)); here.consoles.add(id); log.push('opened ' + nameOf(id)); return { sessionId: 'of ' + fileUri, uri: fileUri }; }
      finally { here.opening--; }
    },
    createService: config => ({
      async metadata() { log.push('test ' + config.host); await gate.pass(config.host); return { database: config.database, tables: [], views: [] }; },
      async _metadataQuery(sql) { return { rows: sql.startsWith('SELECT VERSION') ? [['8.4', 'app', 'dev']] : [['Ssl_cipher', '']] }; }, async dispose() {} }),
    ...more });
  t.after(() => { gate.openAll(); return api.dispose(); });
  const saved = {};
  for (const id of ids) saved[nameOf(id)] = await api.save({ profile: profile(id), verify: false });
  return { api, log, gate, here, saved, state, secrets };
}

test('a source is tested while another one is still being connected, and the other way round', async t => {
  const { api, log, gate } = await manager(t), open = gate.shut('a.test');
  const connecting = api.connect({ id: A }); await settle();
  assert.equal((await api.test({ profile: profile(B) })).connected, true);
  assert.equal((await api.schemas({ id: C })).length, 1);
  assert.deepEqual(log, ['connect A', 'test b.test', 'test c.test'], 'A is not connected yet');
  open(); await connecting;
  const again = gate.shut('a.test'), testing = api.test({ profile: profile(A) });
  assert.equal((await api.connect({ id: B })).connected, true);
  again(); assert.equal((await testing).connected, true);
});

test('a source with open consoles takes another name, folder and colour, and no other server', async t => {
  const named = [], { api, here, saved } = await manager(t, { nameProfileConsoles: (...call) => named.push(call) }); here.consoles.add(A);
  const next = await api.save({ profile: { ...profile(A), name: 'Shop', group: 'Work', color: 'green', comment: 'the till' }, expectedRevision: saved.A.revision, verify: false });
  assert.deepEqual([next.profile.name, next.profile.group, next.profile.color, next.revision, named], ['Shop', 'Work', 'green', saved.A.revision + 1, [[A, 'Shop']]]);
  await assert.rejects(api.save({ profile: { ...next.profile, host: 'z.test' }, expectedRevision: next.revision, verify: false }), /dedicated SQL sessions/u);
  here.consoles.clear(); assert.equal((await api.save({ profile: { ...next.profile, host: 'z.test' }, expectedRevision: next.revision, verify: false })).profile.host, 'z.test'); assert.equal(named.length, 1, 'the name is the same');
});

test('two sources connected one right after the other are both connected, in that order', async t => {
  const { api, log, gate, here } = await manager(t), open = gate.shut('a.test');
  const both = [api.connect({ id: A }), api.connect({ id: B })];
  await settle(); assert.deepEqual(log, ['connect A']);
  open();
  assert.deepEqual((await Promise.all(both)).map(row => [row.connected, row.profile.name]), [[true, 'A'], [true, 'B']]);
  assert.deepEqual([log, here.active], [['connect A', 'connected A', 'connect B', 'connected B'], B]);
});

test('a source that does not answer holds up no other one', async t => {
  const { api, gate, here } = await manager(t), open = gate.shut('a.test');
  const failing = api.test({ profile: profile(A) }), waiting = api.connect({ id: A });
  await api.connect({ id: B });
  assert.equal(here.active, B);
  assert.equal((await api.openDedicatedConsole({ id: C, revision: 1, fileUri: 'file:///c.sql' })).sessionId, 'of file:///c.sql');
  open(); await failing;
  await assert.rejects(waiting, /another one that was asked for later is connected already/); assert.equal(here.active, B);
});

test('the source asked for last stays connected, however long an earlier one takes', async t => {
  const tunnels = [], shut = doors(), { api, log, here, saved, gate } = await manager(t, {
    createTunnel: async () => { tunnels.push('asked'); await shut.pass('tunnel'); return { endpoint: { host: '127.0.0.1', port: 1 }, dispose: async () => { tunnels.push('closed'); } }; } });
  const ssh = { host: 'jump.test', port: 22, user: 'dev', privateKeyPath: path.resolve('id_test'), knownHostsPath: path.resolve('known_hosts') };
  await api.save({ profile: profile(A, { ssh }), expectedRevision: saved.A.revision, verify: false });
  // Behind a slow tunnel; the later one may also come out of the dialog, which saves and connects.
  for (const later of [() => api.connect({ id: B }), () => api.save({ profile: profile(B), expectedRevision: api.list().find(row => row.id === B).revision, verify: false, connectAfterSave: true })]) {
    const openTunnel = shut.shut('tunnel'), slow = api.connect({ id: A }); slow.catch(() => {}); await settle(); assert.deepEqual(tunnels.splice(0), ['asked']);
    assert.equal((await later()).connected, true); openTunnel();
    await assert.rejects(slow, /another one that was asked for later/); assert.deepEqual([here.active, tunnels.splice(0)], [B, ['closed']]); here.active = undefined;
  }
  // One that fails takes nothing away from the one before.
  log.length = 0; const open = gate.shut('c.test'), testing = api.test({ profile: profile(C) }), before = api.connect({ id: C }); await assert.rejects(api.connect({ id: B, database: 'x'.repeat(65) }), /valid schema/);
  open(); await testing; assert.equal((await before).connected, true); assert.equal(here.active, C);
});

test('Disconnect takes back a connection that is still being prepared, and closes one whose login is under way', async t => {
  const { api, log, gate, here } = await manager(t);
  // The test of A holds up the connection of A.
  let open = gate.shut('a.test'); const testing = api.test({ profile: profile(A) }), waiting = api.connect({ id: A }); waiting.catch(() => {}); await settle();
  assert.deepEqual(await api.disconnect(), { disconnected: true }); open(); await testing;
  await assert.rejects(waiting, /disconnected before its connection was ready/); assert.equal(here.active, undefined);
  log.length = 0; open = gate.shut('a.test'); const connecting = api.connect({ id: A }); connecting.catch(() => {}); await settle(); assert.deepEqual(log, ['connect A']);
  const closing = api.disconnect(); await settle(); open(); assert.deepEqual(await closing, { disconnected: true });
  assert.deepEqual([here.active, log], [undefined, ['connect A', 'connected A', 'disconnect A']]);
  // Of one source: the others go on, and who asks for it again gets a new connection.
  open = gate.shut('b.test'); const first = api.connect({ id: B }), second = api.connect({ id: A }); second.catch(() => {}); await settle();
  api.withdraw(A); const again = api.connect({ id: A }); open();
  assert.equal((await first).connected, true); await assert.rejects(second, /disconnected before/); assert.equal((await again).connected, true); assert.equal(here.active, A);
});

test('Disconnect does not wait for a test of the source', async t => {
  const { api, gate, here } = await manager(t); await api.connect({ id: A });
  const open = gate.shut('a.test'), testing = api.test({ profile: profile(A) }); await settle();
  assert.deepEqual([await api.disconnect(), here.active], [{ disconnected: true }, undefined]);
  open(); assert.equal((await testing).connected, true);
});

test('each source has its own row of consoles: the second waits for the first of the same source only', async t => {
  const { api, log, gate } = await manager(t), openA = gate.shut('console A'), openB = gate.shut('console B');
  const consoleOf = (id, file) => api.openDedicatedConsole({ id, revision: 1, fileUri: 'file:///' + file });
  const asked = [consoleOf(A, 'a1.sql'), consoleOf(A, 'a2.sql'), consoleOf(B, 'b1.sql'), consoleOf(B, 'b2.sql')];
  await settle();
  assert.deepEqual(log, ['console A', 'console B'], 'one is being opened and one waits, for each source');
  openB(); await settle();
  assert.deepEqual(log, ['console A', 'console B', 'opened B', 'console B', 'opened B']);
  openA();
  assert.deepEqual((await Promise.all(asked)).map(row => row.sessionId), ['a1', 'a2', 'b1', 'b2'].map(name => `of file:///${name}.sql`));
});

test('a console waits for the connection of its source, and no connection is replaced while a console is being opened', async t => {
  const { api, log, gate } = await manager(t), openA = gate.shut('a.test'), openConsole = gate.shut('console A');
  const asked = [api.connect({ id: A }), api.openDedicatedConsole({ id: A, revision: 1, fileUri: 'file:///a.sql' })];
  await settle(); assert.deepEqual(log, ['connect A']);
  openA(); await settle(); assert.deepEqual(log.splice(0), ['connect A', 'connected A', 'console A']);
  asked.push(api.connect({ id: B })); await settle(); assert.deepEqual(log, []);
  openConsole(); await Promise.all(asked);
  assert.deepEqual(log, ['opened A', 'connect B', 'connected B']);
});

test('removing, copying and importing wait for every source, saving for its own, and what is asked after them sees the new list', async t => {
  const { api, log, gate, saved } = await manager(t), open = gate.shut('a.test');
  const connecting = api.connect({ id: A }), rows = () => api.list().map(row => row.profile.name);
  const saving = api.save({ profile: profile(B, { name: 'B2', host: 'c.test' }), expectedRevision: saved.B.revision, verify: false });
  const removing = api.remove({ id: C, expectedRevision: saved.C.revision }), copying = api.duplicate({ id: A, revision: saved.A.revision });
  const importing = api.importProfiles({ format: 'RocketbrainConnectionProfiles', version: 1, credentialsIncluded: false, profiles: [{ ...profile(C, { name: 'D' }), id: undefined }] });
  const late = api.connect({ id: C }), testing = api.test({ profile: profile(B) });
  late.catch(() => {});
  await settle();
  assert.deepEqual([rows(), log], [['A', 'B2', 'C'], ['connect A']], 'only B has changed while A is being connected, and nobody overtakes the others');
  open();
  assert.equal((await connecting).connected, true, 'the change of another source does not make this connection fail');
  assert.equal((await saving).revision, saved.B.revision + 1);
  await Promise.all([removing, copying, importing, testing]);
  assert.deepEqual(rows(), ['A', 'A (copy)', 'B2', 'D']);
  await assert.rejects(late, /Choose a saved connection/, 'C was removed before its turn came');
});

test('a data source is saved while another one is being connected, but not beside its own work or another change of the list', async t => {
  const { api, gate, saved } = await manager(t), open = gate.shut('a.test'), connecting = api.connect({ id: A }), rows = () => api.list().map(row => row.profile.name); await settle();
  const saveAs = (id, name, more) => api.save({ profile: profile(id, { name, ...more }), expectedRevision: saved[nameOf(id)].revision, verify: false });
  await saveAs(B, 'B2'); assert.deepEqual(rows(), ['A', 'B2', 'C']);
  const own = saveAs(A, 'A2'), after = saveAs(C, 'C2'); await settle(); assert.deepEqual(rows(), ['A', 'B2', 'C'], 'A waits for its connection, and C for the change before it');
  open(); await connecting; await Promise.all([own, after]); assert.deepEqual(rows(), ['A2', 'B2', 'C2']);
});

test('an import that was reviewed before a waiting change is asked for again', async t => {
  const { api, gate, saved } = await manager(t), open = gate.shut('a.test'), connecting = api.connect({ id: A });
  const content = api.exportProfiles(), review = api.reviewProfileImport(content);
  const saving = api.save({ profile: profile(B, { name: 'B2' }), expectedRevision: saved.B.revision, verify: false });
  const importing = api.importProfiles(content, { review, strategy: 'skip' });
  open(); await Promise.all([connecting, saving]);
  await assert.rejects(importing, /Review the import again/);
});

test('two actions that need the same source share one connection, a later wish does not', async t => {
  const { api, log, gate, here } = await manager(t), open = gate.shut('a.test');
  const shared = [api.connect({ id: A }), api.connect({ id: A })], next = [api.connect({ id: B }), api.connect({ id: A })];
  open(); await Promise.all([...shared, ...next]);
  assert.deepEqual([log.filter(line => line.startsWith('connect ')), here.active], [['connect A', 'connect B', 'connect A'], A]);
  log.length = 0;
  const reopen = gate.shut('a.test'), before = api.connect({ id: A }), closing = api.disconnect(), after = api.connect({ id: A });
  before.catch(() => {}); reopen(); await Promise.all([closing, after]);
  await assert.rejects(before, /disconnected before its connection was ready/);
  assert.deepEqual(log, ['disconnect A', 'connect A', 'connected A']);
});

test('Disconnect closes the source that was active when it was asked for, not the one connected meanwhile', async t => {
  const { api, log, gate, here } = await manager(t);
  await api.connect({ id: A });
  const open = gate.shut('b.test'), connecting = api.connect({ id: B });
  await settle();
  const closing = api.disconnect();
  open(); await connecting;
  assert.deepEqual(await closing, { disconnected: true });
  assert.deepEqual([here.active, log.includes('disconnect A')], [B, false]);
});

test('isConnected decides what may be changed while a source is connected', async t => {
  const connected = new Set([B]), { api, log, saved } = await manager(t, { isConnected: id => connected.has(id) });
  const locked = id => ({ profile: profile(id, { writeProtection: { connectionReadOnly: true } }), expectedRevision: 1, verify: false });
  await assert.rejects(api.save(locked(B)), /Disconnect this profile before changing its write protection/);
  assert.equal((await api.save(locked(A))).revision, 2);
  await assert.rejects(api.remove({ id: B, expectedRevision: 1 }), /Disconnect the active profile/);
  await api.remove({ id: B, expectedRevision: 1, disconnect: true });
  await api.remove({ id: C, expectedRevision: saved.C.revision });
  assert.deepEqual([log, api.list().map(row => row.id)], [['disconnect B'], [A]], 'the source is named to who closes it');
});

test('the password of a session is kept as long as its source is connected', async t => {
  const connected = new Set(), { api, saved } = await manager(t, { isConnected: id => connected.has(id), connect: async () => {}, getActiveProfile: () => ({ id: A }) });
  const kept = await api.save({ profile: profile(A), expectedRevision: saved.A.revision, password: 'for-now', passwordPolicy: 'forSession', rememberPassword: false, verify: false });
  connected.add(A); await api.connect({ id: B });
  assert.equal(await api.availablePassword(kept.id), true);
  connected.delete(A); await api.connect({ id: B });
  assert.equal(await api.availablePassword(kept.id), false);
});

test('a console that waits for its turn still finds the password of the session, which is forgotten behind it', async t => {
  for (const lose of [({ api }) => api.connect({ id: B }), ({ api }) => api.disconnect(), ({ api, here }) => { here.active = undefined; assert.equal(api.expireSessionPassword(A), false, 'not at once'); }]) {
    const all = await manager(t), { api, gate, here, saved } = all; let changes = 0;
    const { revision } = await api.save({ profile: profile(A), expectedRevision: saved.A.revision, password: 'for-now', passwordPolicy: 'forSession', rememberPassword: false, verify: false }); await api.connect({ id: A });
    const open = gate.shut('a.test'), testing = api.test({ profile: profile(A) }), opening = api.openDedicatedConsole({ id: A, revision, fileUri: 'file:///a.sql' }); await settle();
    await lose(all); open(); await testing; assert.equal((await opening).sessionId, 'of file:///a.sql'); await settle();
    assert.equal(await api.availablePassword(A), true, 'the console has it now');
    // Without a console nothing keeps it, once the work of the source is over.
    here.consoles.clear(); const last = gate.shut('a.test'), work = api.test({ profile: profile(A) }); await settle(); api.expireSessionPassword(A); assert.equal(await api.availablePassword(A), true);
    last(); await work; api.onDidChange(() => { changes++; }); await settle(); assert.equal(await api.availablePassword(A), false); assert.ok(changes, 'the rows of the sources are told'); assert.equal(api.expireSessionPassword(A), false);
  }
});

test('closing the manager ends what waits, without a connection', async t => {
  const { api, log, gate } = await manager(t), open = gate.shut('a.test');
  const asked = [api.connect({ id: A }), api.test({ profile: profile(A) }), api.connect({ id: B })], answers = Promise.allSettled(asked);
  await settle(); const closing = api.dispose(); open(); await closing;
  assert.deepEqual((await answers).map(row => /closed/.test(row.reason?.message)), [true, true, true]);
  assert.deepEqual(log, ['connect A', 'connected A']);
});

class Tree { refresh() {} dispose() {} onDidChangeTreeData() { return { dispose() {} }; } }
/** The driver of a server that takes every login once the door of its host is open. It answers each statement with one row. */
const driverBehind = (gate, made) => options => {
  const connection = Object.assign(new EventEmitter(), { options, threadId: 7, destroy() {}, end(done) { done?.(); }, pause() {}, resume() {},
    connect(done) { made.push(options.host); gate.pass('login ' + options.host).then(() => done()); },
    execute: request => connection.query(request),
    query(request, answer) {
      if (typeof request === 'string') return queueMicrotask(() => answer(null, { affectedRows: 0, serverStatus: 2 }));
      const query = new EventEmitter();
      queueMicrotask(() => { query.emit('fields', [{ name: 'one' }]); query.emit('result', [1]); query.emit('end'); });
      return query;
    } });
  return connection;
};

/** The managers of the project's and the global sources on the real workbench, wired as in src/db/connection-profiles-vscode.js. */
async function onWorkbench(t) {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-profile-queue-')), shell = workstation(folder, new Map()), { vscode } = shell, gate = doors(), made = [];
  const nothing = () => new Proxy({}, { get: (_, key) => key === 'then' || typeof key === 'symbol' ? undefined : () => ({ dispose() {} }) });
  const quiet = part => new Proxy(part, { get: (target, key) => key in target ? target[key] : typeof key === 'string' && /^(?:on|register|create)[A-Z]/u.test(key) ? () => nothing() : undefined });
  shell.context.extensionUri = vscode.Uri.file(folder);
  vscode.Uri.joinPath = (root, ...parts) => vscode.Uri.file(path.join(root.fsPath, ...parts));
  vscode.window.createStatusBarItem = vscode.window.createTreeView = nothing;
  Object.assign(vscode, { workspace: quiet(vscode.workspace), window: quiet(vscode.window), languages: quiet(vscode.languages) });
  t.mock.method(require('mysql2'), 'createConnection', driverBehind(gate, made));
  t.mock.method(MysqlService.prototype, 'metadata', async function () {
    const { host, database } = this._options;
    await gate.pass(host); return { database, tables: [], views: [], routines: [], triggers: [], foreignKeys: [], warnings: [] };
  });
  const api = await registerDatabaseWorkbench(shell.context, vscode, require('../src/project-tree').ProjectTree, Tree, undefined, undefined, { desktop: true, sampleData: false, datasetWorkflows: false });
  const options = { secrets: secretStore(), connect: api.connectMysql, disconnect: api.disconnectMysql, getActiveProfile: api.activeConnectionProfile, isTrusted: () => true,
    createService: config => new MysqlService(config), openProfileConsole: api.openProfileConsole, hasProfileConsole: api.hasProfileConsole, applySessionMode: api.applySessionMode };
  const project = createConnectionProfiles({ state: memento(), ...options }), global = createConnectionProfiles({ state: memento(), ...options });
  const manager = createScopedConnectionProfiles({ project, global, activeProfile: api.activeConnectionProfile });
  t.after(async () => { gate.openAll(); await manager.dispose(); await api.dispose(); await fs.rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });
  for (const id of [A, B]) await project.save({ profile: profile(id), verify: false });
  await global.save({ profile: profile(C), verify: false });
  const files = createManagedConsoleFiles({ scheme: 'file', fsPath: path.join(folder, 'global-storage') });
  return { api, manager, gate, made, /** A new console file of a source, and what opens it. */ async console(id) {
    const file = await files.createConsole(id), request = { id, revision: 1, fileUri: vscode.Uri.file(file).toString(), shown: true };
    await fs.writeFile(file, 'select 1;');
    return () => manager.openDedicatedConsole(request);
  } };
}

test('the workbench takes two sources one right after the other, also one of the project and a global one', async t => {
  const { api, manager, gate } = await onWorkbench(t);
  for (const [first, second] of [[A, B], [B, C]]) {
    const open = gate.shut(profile(first).host), both = [manager.connect({ id: first }), manager.connect({ id: second })];
    await settle(); open();
    assert.deepEqual((await Promise.all(both)).map(row => row.connected), [true, true]);
    assert.equal(api.activeConnectionProfile().id, second);
  }
});

test('the workbench opens a console of one source while another source is being connected', async t => {
  const { api, manager, gate, console } = await onWorkbench(t), ofB = await console(B), ofC = await console(C);
  // The workbench refuses to replace its connection while the login of a console is under way, whoever came first.
  const open = gate.shut('a.test'), logins = ['b', 'c'].map(name => gate.shut(`login ${name}.test`)), connecting = manager.connect({ id: A }), opening = [ofB(), ofC()];
  await pause(50); open(); await pause(50); for (const login of logins) login();
  assert.equal((await connecting).connected, true);
  assert.deepEqual((await Promise.all(opening)).map(row => row.profile.name), ['B', 'C']);
  assert.deepEqual(api.profileSessionList().map(row => row.profileId).sort(), [B, C]);
  assert.equal(api.activeConnectionProfile().id, A);
  const login = gate.shut('login c.test'), last = [(await console(C))()];
  await pause(50); last.push(manager.connect({ id: B }));
  await pause(50); login();
  assert.deepEqual((await Promise.all(last)).map(row => row.sessionId ? row.profile.name : row.connected), ['C', true]);
  assert.equal(api.activeConnectionProfile().id, B);
});

test('a statement in a console that is just being opened goes on with its session', async t => {
  const { api, gate, made, console } = await onWorkbench(t), open = await console(A), login = gate.shut('login a.test');
  const opened = open(); await settle();
  const again = open(); await settle(); login();
  assert.equal((await again).sessionId, (await opened).sessionId);
  assert.deepEqual([made, api.profileSessionList().length], [['a.test'], 1]);
});
