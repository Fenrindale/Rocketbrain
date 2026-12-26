'use strict';

// Several MySQL and MariaDB data sources that are connected at the same time: what one of them does is no concern of the others.

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const test = require('node:test');
const { setTimeout: delay } = require('node:timers/promises');
const { createPlace } = require('./several-sources-host');
const { schemaServer } = require('./helpers/schema-server');

const PORTS = { A: 3401, B: 3402, C: 3403 }, REFRESH = 'rocketbrain.db.explorer.refresh';
/** A window with three data sources on servers of their own, and Services. `login[name]`: what this server waits for before it lets somebody in. */
async function start(t, { sessionControl } = {}) {
  const login = {}, logins = [], answer = {}, servers = Object.fromEntries(Object.keys(PORTS).map(name => [name, schemaServer({ app: [{ name: `of_${name.toLowerCase()}`, columns: 2 }], information_schema: [], mysql: [] }, { wait: (sql, values) => answer[name]?.(sql, values) })]));
  t.mock.method(require('mysql2'), 'createConnection', options => {
    const name = Object.keys(PORTS).find(key => PORTS[key] === options.port), connection = servers[name].createConnection(options), { connect } = connection;
    connection.connect = done => { logins.push(name); if (login[name]) void login[name].then(() => connect(done)); else connect(done); }; return connection;
  });
  const window = await (await createPlace(t)).open(), { vscode, database, dbConnections, editor } = window, context = { subscriptions: [] };
  for (const [name, port] of Object.entries(PORTS)) await window.addSource({ password: 'word',
    profile: (id = randomUUID()) => ({ id, name, host: 'db.example.test', port, user: 'tester', database: 'app', tls: { mode: 'disabled' }, ...(sessionControl && { sessionControl }) }) });
  require('../src/db/services-vscode').registerDatabaseServices(context, vscode, { database, dbConnections, getMode: () => 'datagrip' });
  t.after(() => context.subscriptions.forEach(subscription => subscription.dispose()));
  const view = editor.views.get('rocketbrain.dbServices'), fronts = [], listening = database.onDidChangeDatabase(({ sourceId, kind }) => fronts.push([kind, [...window.ids].find(([, id]) => id === sourceId)?.[0]])); t.after(() => listening.dispose());
  /** What Services shows: each source with its state, and the labels of its sessions. */
  const services = async () => { const found = {}; for (const row of await view.children()) found[row.label] = [String(row.description).split(' · ')[0], ...(await view.children(row)).map(({ label }) => label)]; return found; };
  return { window, database, servers, login, logins, answer, editor, services, fronts, open: name => servers[name].connections.filter(({ isDestroyed }) => !isDestroyed).length,
    connected: () => Object.keys(PORTS).filter(name => database.sources.isConnected(window.idOf(name))), front: () => [...window.ids].find(([, id]) => id === database.sources.front()?.id)?.[0],
    press: async (command, name) => (await window.watch(async () => window.onRow(command, await window.row(name)))).said };
}

test('three data sources stay connected, and only what happens in front is told to those who follow the front', async t => {
  const h = await start(t), { window, database, fronts, services } = h;
  for (const name of Object.keys(PORTS)) assert.deepEqual(await window.refresh(name), []);
  assert.deepEqual([h.connected(), h.front()], [['A', 'B', 'C'], 'C']); assert.deepEqual(Object.values(await services()).map(([state]) => state), Array(3).fill('Active catalog'));
  fronts.length = 0; await database.sources.refresh(window.idOf('A'), { front: false, force: true }); await window.settled(); assert.deepEqual(fronts, [], 'a read of another source');
  assert.deepEqual(await window.deactivate('B'), []); assert.deepEqual([h.connected(), h.front(), h.open('B'), fronts], [['A', 'C'], 'C', 0, []], 'the end of another source');
  assert.deepEqual(Object.fromEntries(Object.entries(await services()).map(([name, [state]]) => [name, state])), { A: 'Active catalog', B: 'Disconnected', C: 'Active catalog' });
  await database.sources.connect(window.idOf('B'), { front: false }); await window.settled(); assert.deepEqual([h.connected(), h.front(), fronts], [['A', 'B', 'C'], 'C', []]);
  assert.deepEqual(await window.refresh('A'), []); assert.deepEqual([h.front(), fronts.filter(([kind]) => kind !== 'contents').length], ['A', 1], 'another one in front is told once');
  // Nobody comes to the front because the one there was closed.
  await window.deactivate('A'); assert.deepEqual([h.connected(), h.front(), database.liveCatalogIdentity()], [['B', 'C'], undefined, null]);
});

test('a data source gets another name while its console has an open transaction', async t => {
  const h = await start(t), { window, database, editor, services } = h, id = window.idOf('A'); await window.refresh('A');
  const console = await window.console('A', 'select 1;\n'); assert.deepEqual(await window.execute(console), { rows: [[1]] }); await window.vscode.window.showTextDocument(console); await window.run('rocketbrain.beginTransaction', console.uri);
  const work = () => database.sources.openWorkOf(id).length, before = work(); assert.equal(before > 0, true); const open = h.open('A');
  editor.answers.set('rocketbrain.desktop.projectItemDialog', async ({ name }) => ({ action: 'ok', name: name.value + ' shop' }));
  assert.deepEqual(await h.press('rocketbrain.connections.renameSelectedSource', 'A'), []); await window.settled();
  const shown = await services(); assert.deepEqual([Object.keys(shown), work(), h.open('A')], [['A shop', 'B', 'C'], before, open]);
  assert.deepEqual(await window.execute(console), { rows: [[1]] }); assert.equal(database.sources.record(id).label, 'A shop · app'); await window.run('rocketbrain.rollback', console.uri); assert.equal(work(), 0);
});

test('a slow server holds up nobody, and a source that was asked for before comes too late for the front', async t => {
  const h = await start(t), { window, login, logins } = h, { promise, resolve } = Promise.withResolvers(), begun = logins.length; login.A = promise;
  const first = h.press(REFRESH, 'A'); for (let turn = 0; turn < 400 && logins.length === begun; turn++) await delay(5);
  assert.deepEqual([await h.press(REFRESH, 'B'), h.connected(), h.front()], [[], ['B'], 'B']);
  resolve(); assert.deepEqual(await first, []); await window.settled(); assert.deepEqual([h.connected(), h.front()], [['A', 'B'], 'B'], 'the user went on to B meanwhile');
});

for (const mode of [undefined, 'shared-introspection', 'single-shared']) test(`a transaction of a console goes on while others are connected, read and closed (${mode ?? 'as it always was'})`, async t => {
  const h = await start(t, { sessionControl: mode }), { window, database, editor, services } = h, asked = []; editor.choose = ({ choices, message }) => { asked.push(message ?? choices); return undefined; };
  await window.refresh('A'); const console = await window.console('A', 'select 1;\n'); assert.deepEqual(await window.execute(console), { rows: [[1]] });
  await window.vscode.window.showTextDocument(console); await window.run('rocketbrain.beginTransaction', console.uri); const id = window.idOf('A'), work = () => database.sources.openWorkOf(id).map(({ inTransaction, connectionId }) => [inTransaction, connectionId]), before = work(); assert.equal(before.length, 1);
  for (const name of ['B', 'C']) assert.deepEqual(await window.refresh(name), []); await window.deactivate('C');
  assert.deepEqual([work(), asked, h.connected()], [before, [], ['A', 'B']]); const { A, B } = await services(); assert.equal(A.length > 1, true); assert.match(A[0], /connected$/iu); assert.equal(B.includes(A[1]), false, 'its session stands below A');
  assert.deepEqual(await window.execute(console), { rows: [[1]] }); await window.run('rocketbrain.rollback', console.uri); assert.deepEqual(work(), []);
});

test('the rows of a table go from one data source to another one', async t => {
  const h = await start(t), { window, servers } = h; for (const name of ['A', 'B']) await window.refresh(name);
  const { treeObjects } = window, from = { kind: 'table', source: window.idOf('A'), schema: 'app', table: 'of_a' }, to = { source: window.idOf('B'), schema: 'app' };
  const { error } = await treeObjects.transfer({ action: 'target', from, to, name: 'copied' }); assert.doesNotMatch(String(error), /can be connected at a time/u); assert.ok(servers.A.asked.length && servers.B.asked.length);
});

test('a password for the session is kept as long as something of its source is connected', async t => {
  const h = await start(t), { window, editor } = h, { dbConnections } = window, asked = [];
  for (const name of ['A', 'B']) { const { revision, profile } = dbConnections.list().find(row => row.profile.name === name); await dbConnections.save({ profile, expectedRevision: revision, password: 'word', passwordPolicy: 'forSession' }); }
  editor.answers.set('inputBox', ({ title }) => { asked.push(title); return 'word'; }); const has = name => dbConnections.list().find(row => row.profile.name === name).hasAvailablePassword;
  for (const name of ['A', 'B']) await window.refresh(name); assert.deepEqual([h.connected(), asked, has('A'), has('B')], [['A', 'B'], [], true, true], 'B in front takes nothing from A');
  await window.deactivate('A'); assert.deepEqual([has('A'), has('B')], [false, true]); await window.refresh('A'); assert.deepEqual([asked.length, h.connected()], [1, ['A', 'B']]);
});

test('each data source has twelve consoles with a connection, whatever the others have', async t => {
  const h = await start(t), { window, editor } = h, run = async name => {
    await window.run('rocketbrain.db.files.newConsole', { profileId: window.idOf(name) }); const { document } = window.vscode.window.activeTextEditor; editor.change(document, 'select 1;\n'); await document.save();
    const { result, said } = await window.watch(() => window.execute(document)); return [result?.error, ...said].filter(Boolean).join(' ');
  };
  await window.refresh('A'); await window.refresh('B');
  for (let count = 0; count < 12; count++) assert.equal(await run('A'), '', String(count));
  assert.match(await run('A'), /Close an unused query console before opening another/u); assert.equal(await run('B'), '');
  assert.equal(window.database.profileSessionList().length, 13);
});
