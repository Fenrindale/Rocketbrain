'use strict';

// Data sources that are connected, disconnected and changed in one window, as its rows and its dialog do it. What each of the parts does by
// itself is in test/profile-queue.test.js; here they work together. The window is the one of the test with real servers
// (test/several-sources-host.js); here the driver is a stand-in, and no database is started.

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const { createPlace } = require('./several-sources-host');
const { schemaServer } = require('./helpers/schema-server');

const PORTS = { A: 3401, B: 3402 }, REFRESH = 'rocketbrain.db.explorer.refresh';
const profileOf = (name, more) => ({ id: randomUUID(), name, host: 'db.example.test', port: PORTS[name], user: 'tester', database: 'app', tls: { mode: 'disabled' }, ...more });
/** A window with two data sources, and `login`: what the servers wait for before they let somebody in. */
async function start(t) {
  const server = schemaServer({ app: [{ name: 'trees', columns: 2 }], information_schema: [], mysql: [] }), own = { login: undefined }, logins = [];
  t.mock.method(require('mysql2'), 'createConnection', options => {
    const connection = server.createConnection(options), { connect } = connection; connection.connect = done => { logins.push(options.port); if (own.login) void own.login.then(() => connect(done)); else connect(done); }; return connection;
  });
  const window = await (await createPlace(t)).open();
  for (const name of Object.keys(PORTS)) await window.addSource({ password: 'word', profile: () => profileOf(name) });
  return Object.assign(own, { window, logins, press: async (command, name) => (await window.watch(async () => window.onRow(command, await window.row(name)))).said });
}

test('Deactivate on a data source whose connection still waits for its turn: it is not connected a moment later', async t => {
  const h = await start(t), { window, logins, press } = h, { promise, resolve } = Promise.withResolvers(), begun = logins.length;
  h.login = promise; const first = press(REFRESH, 'A'); while (logins.length === begun) await delay(5);
  const second = press(REFRESH, 'B'); await delay(50); assert.deepEqual(await press('rocketbrain.db.explorer.disconnectSource', 'B'), []);
  h.login = undefined; resolve(); await first; assert.deepEqual(await second, ['error: Rocketbrain: This data source was disconnected before its connection was ready.']); await window.settled();
  assert.deepEqual([(await window.source('A')).active, (await window.source('B')).active, logins.includes(PORTS.B, begun)], [true, false, false]);
  assert.deepEqual(await press(REFRESH, 'B'), []); assert.equal(window.database.activeConnectionProfile().name, 'B', 'asked for again it is connected');
});

test('a console without a connection is checked again when its data source is changed', async t => {
  const { window } = await start(t), { database, dbConnections } = window; await window.refresh('A'); await window.console('A', 'select c0 from trees;\n'); window.editor.close(window.vscode.window.activeTextEditor.document);
  await window.deactivate('A'); const document = await window.consoleFile('A'); await window.namesOf(document);
  const rowOf = name => dbConnections.list().find(row => row.profile.name === name), checks = async work => { let count = 0; const listening = database.onDidChangeProfileSessions(() => { count++; }); try { await work(); await delay(50); } finally { listening.dispose(); } return count; };
  const change = more => { const { revision, profile } = rowOf('A'); return dbConnections.save({ profile: { ...profile, ...more }, expectedRevision: revision, password: 'word', rememberPassword: true }); };
  assert.ok(database.profileCatalog.key(document)); assert.ok(await checks(() => change({ host: 'other.example.test' })) > 0); assert.equal(database.profileCatalog.key(document), undefined, 'nothing is known of the other server');
  assert.equal(database.isSavedSource(rowOf('A').id), true); const { id, revision } = rowOf('A'); assert.ok(await checks(() => dbConnections.remove({ id, expectedRevision: revision })) > 0); assert.equal(database.isSavedSource(id), false);
  // Without such a console there is nothing to check.
  window.editor.close(document); assert.equal(await checks(async () => { const { profile, revision } = rowOf('B'); await dbConnections.save({ profile: { ...profile, host: 'other.example.test' }, expectedRevision: revision, password: 'word', rememberPassword: true }); }), 0);
});
