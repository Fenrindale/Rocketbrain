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
/** A window with two data sources, and `login`: what the servers wait for before they let somebody in. `refusal`: the error nobody gets past. */
async function start(t, more) {
  const server = schemaServer({ app: [{ name: 'trees', columns: 2 }], information_schema: [], mysql: [] }, { answer: sql => server.silent?.test(sql) ? 'nothing' : undefined, wait: (sql, values) => server.wait?.(sql, values) }), own = { login: undefined }, logins = [];
  t.mock.method(require('mysql2'), 'createConnection', options => {
    const connection = server.createConnection(options), { connect } = connection; connection.connect = done => { logins.push(options.port); if (own.refusal) done(own.refusal); else if (own.login) void own.login.then(() => connect(done)); else connect(done); }; return connection;
  });
  const place = await createPlace(t), window = await place.open();
  for (const name of Object.keys(PORTS)) await window.addSource({ password: 'word', profile: () => profileOf(name, more) });
  return Object.assign(own, { place, window, server, logins, press: async (command, name) => (await window.watch(async () => window.onRow(command, await window.row(name)))).said });
}

test('Deactivate on a data source whose connection is still being made beside another one: it is not connected a moment later', async t => {
  const h = await start(t), { window, logins, press } = h, { promise, resolve } = Promise.withResolvers(), begun = logins.length;
  h.login = promise; const first = press(REFRESH, 'A'); while (logins.length === begun) await delay(5);
  const second = press(REFRESH, 'B'); await delay(50); assert.deepEqual(await press('rocketbrain.db.explorer.disconnectSource', 'B'), []);
  h.login = undefined; resolve(); await first; assert.deepEqual(await second, [], 'who ended it needs no message'); await window.settled();
  assert.deepEqual([(await window.source('A')).active, (await window.source('B')).active, logins.includes(PORTS.B, begun)], [true, false, true], 'both were asked at the same time');
  assert.deepEqual(await press(REFRESH, 'B'), []); assert.equal(window.database.activeConnectionProfile().name, 'B', 'asked for again it is connected');
});

test('a schema change invalidates only the MySQL consoles of its source', async t => {
  const { window } = await start(t), { database } = window;
  const a = await window.console('A', 'select 1;'), b = await window.console('B', 'select 1;');
  const keys = () => [database.profileCatalog.key(a), database.profileCatalog.key(b)];
  const [first, second] = keys();
  assert.ok(first && second);
  database.consoleObjectsChanged(window.idOf('A'));
  assert.notEqual(keys()[0], first);
  assert.equal(keys()[1], second);
  const [current] = keys();
  database.consoleObjectsChanged();
  assert.notEqual(keys()[0], current);
  assert.notEqual(keys()[1], second);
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

test('with a data source that is removed goes what was kept of it, and nothing of the others', async t => {
  const { place, window } = await start(t), { dbConnections } = window; for (const name of ['A', 'B']) { await window.refresh(name); await window.deactivate(name); }
  const kept = async () => { await delay(100); return (await place.disk()).filter(({ name }) => name.includes('source-contents') && !name.endsWith('.json')).length; }; assert.equal(await kept(), 2);
  const { id, revision, profile } = dbConnections.list().find(row => row.profile.name === 'A'); await dbConnections.save({ profile: { ...profile, name: 'AA' }, expectedRevision: revision, password: 'word', rememberPassword: true }); assert.equal(await kept(), 2, 'a changed one keeps its own');
  await dbConnections.remove({ id, expectedRevision: revision + 1 }); assert.equal(await kept(), 1); assert.equal((await window.source('B')).count, '1 of 3');
  // Also when that is the first thing after a start.
  await window.close(); const next = await place.open(), last = next.dbConnections.list().find(row => row.profile.name === 'B'); assert.equal(await kept(), 1); await next.dbConnections.remove({ id: last.id, expectedRevision: last.revision }); assert.equal(await kept(), 0);
});

test('a Refresh whose question for the password is closed says nothing', async t => {
  const { window, logins, press } = await start(t), profile = { ...profileOf('B'), name: 'C' }; await window.dbConnections.save({ profile, rememberPassword: false }); window.ids.set('C', profile.id); const before = logins.length;
  assert.deepEqual([await press(REFRESH, 'C'), logins.length - before, (await window.source('C')).active], [[], 0, false]);
});

test('Deactivate closes the box that asks for the password, and what is typed there reaches nobody', async t => {
  const { window, logins, press } = await start(t), profile = { ...profileOf('B'), name: 'C' }, { editor } = window; await window.dbConnections.save({ profile, rememberPassword: false }); window.ids.set('C', profile.id); const before = logins.length;
  const box = Promise.withResolvers(), answer = Promise.withResolvers(), closed = []; editor.answers.set('inputBox', () => { box.resolve(); return answer.promise; });
  const { showInputBox } = window.vscode.window; window.vscode.window.showInputBox = async (options, token) => { token?.onCancellationRequested(() => closed.push(options.title)); return showInputBox(options, token); };
  const reading = press(REFRESH, 'C'); await box.promise; assert.deepEqual(closed, []);
  assert.deepEqual(await press('rocketbrain.db.explorer.disconnectSource', 'C'), []); assert.deepEqual([await reading, closed], [[], ['C']]);
  answer.resolve('word'); await delay(50); await window.settled(); assert.deepEqual([logins.length - before, (await window.source('C')).active, editor.messages], [0, false, []]);
  // Asked for again the box is there again, and its answer counts.
  editor.answers.set('inputBox', () => 'word'); assert.deepEqual(await press(REFRESH, 'C'), []); assert.deepEqual([(await window.source('C')).active, closed.length], [true, 1]);
});

test('Execute in a console whose server closed the connection tells how to go on', async t => {
  const { window, server } = await start(t), document = await window.console('A', 'select 1;\n'); assert.deepEqual(await window.execute(document), { rows: [[1]] });
  for (const connection of server.connections) if (!connection.isDestroyed) connection.emit('error', Object.assign(Error('closed'), { code: 'PROTOCOL_CONNECTION_LOST', fatal: true }));
  const { error } = await window.execute(document); assert.match(error, /This console has lost its connection to the server\. Use Reconnect Console Session, then run the statement again\.$/u);
  const { contributes } = require('../package.json'); assert.ok(contributes.commands.some(({ command, title }) => command === 'rocketbrain.reconnectSession' && title === 'Reconnect Console Session'));
  window.editor.choose = ({ choices }) => choices.find(choice => choice === 'Start New Session');
  await window.vscode.window.showTextDocument(document); await window.run('rocketbrain.reconnectSession'); assert.deepEqual(await window.execute(document), { rows: [[1]] });
});

test('a source that is refreshed while another one is still read does not wait for it, and both are read', async t => {
  const { window, press, server } = await start(t), { schemaCatalog, database, editor } = window, id = window.idOf('A'); server.schemas.other = [{ name: 'stones', columns: 1 }];
  await window.refresh('A'); await schemaCatalog.select(['app', 'other'], id); await window.settled(); await window.deactivate('A');
  const held = Promise.withResolvers(), begun = Promise.withResolvers(); server.wait = (sql, values) => { if (!/^SELECT TABLE_NAME, TABLE_TYPE/u.test(sql) || !values.includes('other')) return undefined; begun.resolve(); return held.promise; };
  const first = press(REFRESH, 'A'); await begun.promise; const second = press(REFRESH, 'B'); await delay(100);
  assert.deepEqual([await second, database.sources.front().id, database.sources.phaseOf(id), database.sources.phaseOf(window.idOf('B'))], [[], window.idOf('B'), 'reading', 'connected']);
  held.resolve(); assert.deepEqual(await first, []); await window.settled(); assert.deepEqual([database.sources.front().id, editor.messages], [window.idOf('B'), []]);
  assert.deepEqual((await database.sources.load(id, 'other')).tables.map(({ name }) => name), ['stones'], 'what was read of the first one stays');
});

test('the stop button ends a read of a source whose console shares its connection, and the console goes on', async t => {
  const { window, server, press } = await start(t, { sessionControl: 'single-shared' }), { database } = window, READ = /information_schema\.COLUMNS/u; await window.refresh('A');
  const document = await window.console('A', 'select 1;\n'); assert.deepEqual(await window.execute(document), { rows: [[1]] }); const id = window.idOf('A'), { db } = database.sources.record(id), present = [...server.connections], ended = () => present.filter(connection => connection.isDestroyed).length, before = ended();
  server.silent = READ; const reading = press(REFRESH, 'A'); for (let turn = 0; turn < 400 && !server.connections.some(connection => connection.waiting); turn++) await delay(5);
  assert.equal(await window.run('rocketbrain.connections.stopSourceActivity', id), true); assert.deepEqual(await reading, [], 'who ended it needs no message'); await window.settled(); server.silent = undefined;
  assert.deepEqual([database.sources.record(id).db === db, server.asked.filter(sql => sql.startsWith('KILL')).length, ended()], [true, 1, before]);
  assert.deepEqual(await window.execute(document), { rows: [[1]] }); assert.deepEqual(await press(REFRESH, 'A'), []); assert.deepEqual(window.editor.messages, []);
});

test('after the settings of a connected source were changed nothing goes to the server it had, until Refresh connects the new one', async t => {
  const { window, server, press } = await start(t), { database, dbConnections } = window, DROP = 'DROP TABLE trees', CHANGED = /The settings of this data source were changed after it was connected/u, nothing = () => assert.fail('nothing may run'); await window.refresh('A'); const id = window.idOf('A');
  const change = more => { const { revision, profile } = dbConnections.list().find(row => row.id === id); return dbConnections.save({ profile: { ...profile, ...more }, expectedRevision: revision, password: 'word', rememberPassword: true }); };
  await change({ name: 'Other name' }); await database.lendCatalogService(async () => {}, { assertSource() {}, sourceId: id });
  await change({ name: 'A', port: PORTS.B }); const asked = server.asked.length;
  for (const sourceId of [id, undefined]) for (const call of [() => database.runCatalogStatements({ statements: [DROP], assertSource() {}, sourceId }), () => database.lendCatalogService(nothing, { assertSource() {}, writes: true, sourceId }), () => database.withDatabaseAdmin(nothing, { sourceId })]) await assert.rejects(call, CHANGED);
  assert.throws(() => database.openMysqlObjectData({ name: 'trees', schema: 'app', kind: 'table' }, undefined, { sourceId: id }), CHANGED); assert.equal(server.asked.length, asked);
  assert.deepEqual(await press(REFRESH, 'A'), []); assert.equal(database.sources.record(id).db._options.port, PORTS.B); assert.equal((await database.runCatalogStatements({ statements: [DROP], assertSource() {}, sourceId: id })).completed, 1);
});

test('a window about an object whose source cannot be connected leaves the failure to the balloon of the source', async t => {
  const h = await start(t), { window, press } = h, { dbConnections } = window; await window.refresh('A'); const table = await window.row('A', 'app', 'tables', 'trees'), { id, revision, profile } = dbConnections.list().find(row => row.profile.name === 'A');
  // It is connected anew, as its settings lead elsewhere by now.
  await dbConnections.save({ profile: { ...profile, port: PORTS.B }, expectedRevision: revision, password: 'word', rememberPassword: true }); h.refusal = Object.assign(Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED', errno: -4078, syscall: 'connect', fatal: true });
  const { said } = await window.watch(() => window.run('rocketbrain.db.openObjectSource', table)); assert.deepEqual(said, ['error: A: Connection refused: connect.']);
  h.refusal = undefined; assert.deepEqual(await press(REFRESH, 'A'), []); assert.equal(window.database.sources.record(id).db._options.port, PORTS.B);
});
