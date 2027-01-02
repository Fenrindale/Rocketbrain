'use strict';

// The tab of a MySQL or MariaDB table whose data source is not connected yet: it is there at once, connects by itself, and says in its own place what went
// wrong. The second half looks at a whole window (test/several-sources-host.js) with a stand-in driver, where three servers are told apart by their port.

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { setImmediate: turn, setTimeout: delay } = require('node:timers/promises');
const { MysqlTables } = require('../src/db/live/mysql-tables');
// A tunnel that takes as long as a test wants. The manager of the profiles takes this function when it is loaded.
let slowTunnel, tunnels = 0; require('../src/db/connection-tunnel').openTunnel = async (_ssh, target) => { tunnels++; await slowTunnel?.promise; return { endpoint: { host: '127.0.0.1', port: target.port }, dispose: async () => {} }; };
const { createPlace } = require('./several-sources-host');
const { schemaServer } = require('./helpers/schema-server');

const CANCELLED = { code: 'ROCKETBRAIN_CANCELLED' };
/** A connection as MysqlTables takes it: `open` are its sessions, `ended` how often it was closed, and `door` holds each new session up. */
function connection({ door } = {}) {
  const open = new Set(), db = { open, ended: 0, asked: [], clientSessionId: (kind, id) => `${kind}:${id}`, getSessionControl: () => 'dedicated',
    getSessionState: id => { if (id !== 'default' && !open.has(id)) throw Error('Open this console first.'); return { connected: true, inTransaction: false }; },
    async openSession(id, { readOnly }) { await door; if (db.failure) throw db.failure; open.add(id); return { connected: true, readOnly, database: 'app' }; },
    async query(sql) { db.asked.push(sql); return { columns: ['id'], rows: [[1]] }; }, cancel: async id => { db.asked.push(`cancel ${id}`); return true; }, async closeSession(id) { open.delete(id); } };
  return db;
}

test('a table without a connection gets one when it is opened, and then all that a connected one has', async () => {
  const tables = new MysqlTables(), db = connection(), service = tables.later(async () => db);
  assert.throws(() => service.getSessionState(), /not connected/u); assert.throws(() => service.query('SELECT 1', {}), /not connected/u); assert.equal(service.cancel(), false, 'nothing runs yet');
  assert.equal((await service.openSession()).database, 'app'); assert.deepEqual([service.getSessionState().connected, tables.users.get(db), db.open.size], [true, 1, 1]);
  assert.deepEqual((await service.query('SELECT 1', { maxRows: 5 })).rows, [[1]]); await service.cancel(); assert.deepEqual(db.asked, ['SELECT 1', 'cancel table:live-table-1']);
  await service.dispose(); await service.dispose(); assert.deepEqual([tables.users.size, db.open.size], [0, 0]);
});

test('closing or cancelling while it connects ends the waiting at once, and a connection that comes all the same is not used', async () => {
  for (const [how, message] of [['cancel', /The connection was cancelled\./u], ['dispose', /This table is closed/u]]) {
    const tables = new MysqlTables(), db = connection(), { promise, resolve } = Promise.withResolvers(); let signal;
    const service = tables.later(given => { signal = given; return promise; }), opening = assert.rejects(service.openSession(), { ...CANCELLED, message });
    await turn(); await service[how](); await opening; assert.equal(signal.aborted, true, how); resolve(db); await turn(); assert.deepEqual([tables.users.size, db.open.size], [0, 0], how);
    // Load Data after Cancel connects anew. A closed tab does not come back.
    if (how === 'cancel') { assert.equal((await service.openSession()).database, 'app'); await service.dispose(); } else await assert.rejects(service.openSession(), CANCELLED);
  }
});

test('closing a table while its own session is opened gives the connection back', async () => {
  const { promise, resolve } = Promise.withResolvers(), tables = new MysqlTables(), db = connection({ door: promise }), service = tables.later(async () => db), opening = assert.rejects(service.openSession(), CANCELLED);
  await turn(); assert.equal(tables.users.get(db), 1); let isClosed = false; await tables.retire(db, async () => { isClosed = true; }); await service.dispose(); await opening;
  assert.deepEqual([tables.users.size, isClosed], [0, true], 'also one that waits for its last table'); resolve();
});

test('a table whose connection or session failed tries it again, with a connection of its own choice', async () => {
  const tables = new MysqlTables(), bad = connection(), good = connection(), answers = [Error('refused'), bad, good]; bad.failure = Error('too many connections');
  const service = tables.later(async () => { const answer = answers.shift(); if (answer instanceof Error) throw answer; return answer; });
  await assert.rejects(service.openSession(), /refused/u); await assert.rejects(service.openSession(), /too many/u); await turn(); assert.equal(tables.users.size, 0);
  await service.openSession(); assert.deepEqual([...tables.users], [[good, 1]]);
});

// --- a whole window ---

const PORTS = { A: 3401, B: 3402, C: 3403 }, EDIT = 'rocketbrain.db.tree.editData', OPEN = 'rocketbrain.openTable', TREES = /^SELECT [^@]*FROM (?:`?\w+`?\.)?`?trees/su;
const TREE = 'CREATE TABLE `trees` (\n  `c0` int(11) NOT NULL,\n  `c1` varchar(20) DEFAULT NULL,\n  PRIMARY KEY (`c0`)\n) ENGINE=InnoDB';
const refused = () => Object.assign(Error('connect ECONNREFUSED 10.0.0.1:3401'), { code: 'ECONNREFUSED', errno: -4078, syscall: 'connect', fatal: true });
const denied = () => Object.assign(Error("Access denied for user 'tester'@'10.0.0.2' (using password: YES)"), { code: 'ER_ACCESS_DENIED_ERROR', errno: 1045, sqlState: '28000', sqlMessage: 'Access denied', fatal: true });
/**
 * A window with the data sources A and B. Each server has the table trees in the schemas app and other, whose only row names both. `doors[name]` holds up who connects to
 * a server, `refusals[name]` is the error nobody gets past, `logins` has the servers in their order, `asked` each question for rows with its server. With a `definition` the
 * rows can be changed.
 */
async function start(t, more) {
  const doors = {}, refusals = {}, logins = [], asked = [], nameOf = port => Object.keys(PORTS).find(name => PORTS[name] === port), SCHEMAS = { app: [{ name: 'trees', columns: 2 }], other: [{ name: 'trees', columns: 2 }], information_schema: [], mysql: [] };
  const servers = Object.fromEntries(Object.keys(PORTS).map(name => [name, schemaServer(SCHEMAS, { answer: (sql, _values, connection) => {
    if (/^SHOW CREATE TABLE/u.test(sql) && own.definition) return [['trees', own.definition]];
    if (!TREES.test(sql)) return undefined; asked.push(`${name}: ${sql.replace(/\s+/gu, ' ')}`); return [[1, `${name} ${/(\w+)`?\.`?trees/u.exec(sql)?.[1] ?? connection.options.database}`]];
  } })]));
  t.mock.method(require('mysql2'), 'createConnection', options => {
    const name = nameOf(options.port), connection = servers[name].createConnection(options), { connect } = connection;
    connection.connect = async done => { logins.push(name); await doors[name]; if (refusals[name]) done(refusals[name]); else connect(done); }; return connection;
  });
  const place = await createPlace(t), window = await place.open();
  for (const name of ['A', 'B']) await window.addSource({ password: 'word', profile: () => ({ id: randomUUID(), name, host: 'db.example.test', port: PORTS[name], user: 'tester', database: 'app', tls: { mode: 'disabled' }, ...more }) });
  const own = { place, window, doors, refusals, logins, asked, servers, database: window.database, tabs: () => window.database.results().filter(item => item.surface === 'table' && !item.closing),
    row: (name, schema = 'app') => window.row(name, schema, 'tables', 'trees'), open: async (name, schema, command = OPEN) => window.table(async () => window.onRow(command, await own.row(name, schema))),
    /** Reads both schemas of a source and ends its connection: its rows are there without one. */
    async keep(name) { await window.refresh(name); await window.schemaCatalog.select(['app', 'other'], window.idOf(name)); await window.settled(); await window.refresh(name); await window.deactivate(name); logins.length = asked.length = 0; },
    change: async (name, settings) => { const { revision, profile } = window.dbConnections.list().find(row => row.id === window.idOf(name)); await window.dbConnections.save({ profile: { ...profile, ...settings }, expectedRevision: revision, password: 'word', rememberPassword: true }); await window.settled(); },
    /** Load Data in the tab in front. */
    again: async () => { window.editor.press({ type: 'reloadTable', id: own.tabs().at(-1).id }); await own.until(() => own.tabs().at(-1).state !== 'running'); return own.tabs().at(-1); },
    async until(is) { for (let count = 0; !is(); count++) { if (count > 600) throw Error('It does not happen.'); await delay(10); } await delay(20); } };
  return own;
}
const open = connections => connections.filter(({ isDestroyed }) => !isDestroyed).length;

test('a table of a source without a connection has its tab at once, and its rows when the server answers', { timeout: 60000 }, async t => {
  const h = await start(t), { window, logins, database } = h; await h.keep('A'); const door = Promise.withResolvers(); h.doors.A = door.promise;
  const row = await h.row('A'), opening = window.table(() => window.onRow(OPEN, row)); await h.until(() => logins.length > 0);
  assert.deepEqual(h.tabs().map(({ tableName, tableSchema, sourceLabel, state }) => [tableName, tableSchema, sourceLabel, state]), [['trees', 'app', 'A', 'running']]); assert.equal(database.sources.phaseOf(window.idOf('A')), 'connecting');
  door.resolve(); assert.deepEqual(await opening, { at: 'A / app / trees', rows: [['1', 'A app']] }); assert.deepEqual(window.editor.messages, []);
  // The same table again is the same tab, and nothing is asked for it.
  h.asked.length = 0; const [{ id }] = h.tabs(); await h.open('A'); assert.deepEqual([h.tabs().map(tab => tab.id), h.asked], [[id], []]);
});

test('a table opens from the source and the schema of its row, whichever source is connected', { timeout: 60000 }, async t => {
  const h = await start(t), { window, database } = h; await h.keep('A'); await h.keep('B'); await window.refresh('B'); h.asked.length = 0;
  for (const [name, schema] of [['A', 'other'], ['A', 'app'], ['B', 'other']]) assert.deepEqual(await h.open(name, schema), { at: `${name} / ${schema} / trees`, rows: [['1', `${name} ${schema}`]] });
  assert.deepEqual(h.asked.map(line => line.replace(/LIMIT.*/u, '').trim()), ['A: SELECT t.* FROM other.trees t', 'A: SELECT t.* FROM trees t', 'B: SELECT t.* FROM other.trees t']); assert.equal(h.tabs().length, 3, 'each has a tab of its own');
  // { sourceId, schema, name, kind } says the same without a row.
  assert.deepEqual(await window.table(() => window.run(OPEN, { sourceId: window.idOf('A'), schema: 'other', name: 'trees', kind: 'table' })), { at: 'A / other / trees', rows: [['1', 'A other']] }); assert.equal(h.tabs().length, 3);
  const { said } = await window.watch(() => window.run(OPEN, { sourceId: randomUUID(), schema: 'app', name: 'trees', kind: 'table' })); assert.equal(said.length, 1); assert.equal(h.tabs().length, 3, 'a source nobody knows is not the one in front'); assert.ok(database.sources.front());
});

for (const sessionControl of ['single-shared', 'shared-introspection']) test(`a tab stays at its table when a console takes their common session to another schema (${sessionControl})`, { timeout: 60000 }, async t => {
  const h = await start(t, { sessionControl }), { window } = h; await h.keep('A'); await window.refresh('A'); const document = await window.console('A', 'select 1;'); await window.execute(document);
  assert.deepEqual(await h.open('A'), { at: 'A / app / trees', rows: [['1', 'A app']] });
  const observed = await window.run('rocketbrain.consoleToolbar.schemaState', document.uri); await window.run('rocketbrain.consoleToolbar.setSchema', { resource: document.uri, observed, schema: 'other' });
  assert.equal(window.database.editorSource(document.uri).database, 'other'); h.asked.length = 0;
  assert.deepEqual([(await h.again()).result.rows.map(row => row.map(String)), h.asked.map(line => line.replace(/LIMIT.*/u, '').trim())], [[['1', 'A app']], ['A: SELECT t.* FROM app.trees t']]);
});

test('a double click or Enter opens the chosen table, also of a source without a connection and of another schema', { timeout: 60000 }, async t => {
  const h = await start(t), { window } = h, { contexts } = window.editor; await h.keep('A'); window.select(await h.row('A', 'other'));
  assert.deepEqual(['databaseTableSelected', 'databaseObjectDataSelected', 'databaseSourceConnected', 'databaseSourceKnown', 'databaseSourceWritable'].map(key => contexts.get(`rocketbrain.${key}`)), [true, true, false, true, true]);
  assert.deepEqual(await window.table(() => window.run('rocketbrain.openSelectedTable')), { at: 'A / other / trees', rows: [['1', 'A other']] }); assert.equal(contexts.get('rocketbrain.databaseSourceConnected'), true);
  window.select(await window.row('A', 'other')); assert.equal(contexts.get('rocketbrain.databaseTableSelected'), false);
});

test('Deactivate stays on when a statement ends while the tree is drawn again', { timeout: 60000 }, async t => {
  const h = await start(t), { window } = h, { contexts, views } = window.editor, isOn = () => contexts.get('rocketbrain.databaseSourceConnected'), view = views.get('rocketbrain.databases');
  await window.refresh('A'); const document = await window.console('A', 'select 1;'), row = await window.row('A'); window.select(row); await delay(200); assert.equal(isOn(), true);
  // No row is chosen until the view has them all again. Then it is the same one, and the view tells of no change.
  view.activeItem = undefined; window.database.refreshDatabaseExplorer(); await window.execute(document); await delay(150); assert.equal(isOn(), true); view.activeItem = row; await delay(400); assert.equal(isOn(), true);
  await window.run('rocketbrain.db.explorer.disconnectSource', row); await delay(400); assert.equal(isOn(), false);
});

test('a stopped server is told in the tab, and Load Data connects when it is there again', { timeout: 60000 }, async t => {
  const h = await start(t), { window } = h; await h.keep('A'); h.refusals.A = refused();
  assert.deepEqual(await h.open('A'), { at: 'A / app / trees', error: 'Connection refused: connect.' }); assert.equal((await h.again()).error, 'Connection refused: connect.');
  assert.deepEqual([h.tabs().length, open(h.servers.A.connections)], [1, 0]); assert.doesNotMatch(JSON.stringify(h.tabs()), /10\.0\.0\.1/u, 'the address is not told');
  h.refusals.A = undefined; const tab = await h.again(); assert.deepEqual([tab.state, tab.error, tab.result.rows[0][1]], ['done', undefined, 'A app']); assert.equal(h.tabs().length, 1);
  assert.deepEqual(window.trouble, []);
});

test('a refused password and a closed box for it are told in the tab, and the box is there again with Load Data', { timeout: 60000 }, async t => {
  const h = await start(t), { window } = h, { editor } = window; await h.keep('A'); h.refusals.A = denied();
  const { at, error } = await h.open('A'); assert.equal(at, 'A / app / trees'); assert.match(error, /^\[28000\]/u); assert.doesNotMatch(error, /tester|10\.0/u);
  h.refusals.A = undefined; const { revision, profile } = window.dbConnections.list().find(row => row.id === window.idOf('A')); await window.dbConnections.save({ profile, expectedRevision: revision, forgetPassword: true, rememberPassword: false }); await window.settled();
  h.logins.length = 0; const boxes = () => editor.asked.filter(({ id }) => id === 'inputBox').length, before = boxes(); let tab = await h.again();
  assert.deepEqual([boxes() - before, tab.state, h.logins], [1, 'error', []]); assert.match(tab.error, /not connected/u); assert.deepEqual(editor.messages.filter(({ message }) => /not connected/u.test(message)), [], 'the tab alone says it');
  editor.answers.set('inputBox', () => 'word'); tab = await h.again(); assert.deepEqual([boxes() - before, tab.result?.rows[0][1]], [2, 'A app']);
});

test('a tab that is closed while it connects leaves nothing behind', { timeout: 60000 }, async t => {
  const h = await start(t), { window, database } = h; await h.keep('A'); const door = Promise.withResolvers(); h.doors.A = door.promise; const row = await h.row('A');
  const opening = window.watch(() => window.onRow(OPEN, row)); await h.until(() => h.logins.length > 0); window.editor.press({ type: 'closeResult', id: h.tabs()[0].id });
  assert.deepEqual((await opening).said, []); assert.deepEqual(h.tabs(), []); door.resolve(); await window.settled(); assert.deepEqual([h.asked, database.sourceSessions(window.idOf('A')), window.editor.messages], [[], [], []]);
  h.doors.A = undefined; assert.deepEqual((await h.open('A')).rows, [['1', 'A app']]);
});

test('Cancel and a closed tab end the connection itself, unless somebody else waits for it', { timeout: 60000 }, async t => {
  const h = await start(t), { window, database } = h, { editor } = window; await h.keep('A'); await h.keep('B'); await window.refresh('B'); const phase = () => database.sources.phaseOf(window.idOf('A')), row = await h.row('A');
  const begin = async () => { const door = Promise.withResolvers(); h.doors.A = door.promise; h.logins.length = 0; const opening = window.watch(() => window.onRow(OPEN, row)); await h.until(() => h.logins.length > 0); assert.equal(phase(), 'connecting'); return { door, opening }; };
  for (const [type, left] of [['cancelResultQuery', [['error', 'The connection was cancelled.']]], ['closeResult', []]]) {
    const { door, opening } = await begin(); editor.press({ type, id: h.tabs()[0].id }); assert.deepEqual((await opening).said, []); await h.until(() => phase() !== 'connecting'); door.resolve(); await window.settled();
    assert.deepEqual([h.tabs().map(({ state, error }) => [state, error]), phase(), open(h.servers.A.connections), database.activeConnectionProfile().name, h.asked], [left, 'kept', 0, 'B', []], type);
    if (left.length) { editor.press({ type: 'closeResult', id: h.tabs()[0].id }); await delay(50); }
  }
  // Refresh waits for the same attempt: it goes on, and the source is connected and read.
  const { door, opening } = await begin(), reading = database.sources.refresh(window.idOf('A')); await delay(20); editor.press({ type: 'closeResult', id: h.tabs()[0].id }); await opening; assert.equal(phase(), 'connecting');
  door.resolve(); assert.ok((await reading).read.length); await window.settled(); assert.deepEqual([phase(), h.tabs(), h.asked], ['connected', [], []]);
});

test('Deactivate ends the connection a tab waits for, and the tab says so until Load Data', { timeout: 60000 }, async t => {
  const h = await start(t), { window, database } = h; await h.keep('A'); const door = Promise.withResolvers(); h.doors.A = door.promise; const row = await h.row('A');
  const opening = window.watch(() => window.onRow(OPEN, row)); await h.until(() => h.logins.length > 0); assert.deepEqual(await window.deactivate('A'), []); assert.deepEqual((await opening).said, []);
  door.resolve(); await window.settled(); assert.deepEqual([h.tabs().map(({ state, error }) => [state, error]), h.asked, database.sources.phaseOf(window.idOf('A')), open(h.servers.A.connections)],
    [[['error', 'This data source was disconnected before its connection was ready.']], [], 'kept', 0]);
  assert.equal((await h.again()).result.rows[0][1], 'A app');
});

test('a WHERE that is typed while its source connects is no reason to connect it again, and stands there for Load Data', { timeout: 90000 }, async t => {
  const query = (id, more) => ({ type: 'queryTable', id, where: 'c0 = 1', order: 'c1', requestId: randomUUID(), ...more }), ends = { cancel: h => h.window.editor.press({ type: 'cancelResultQuery', id: h.tabs()[0].id }), deactivate: h => h.window.deactivate('A'), refused: h => { h.refusals.A = refused(); }, denied: h => { h.refusals.A = denied(); } };
  // The page sends it at once, or behind the attempt it waited for.
  for (const [how, end] of Object.entries(ends)) for (const isLate of [false, true]) await t.test(`${how}${isLate ? ', sent behind it' : ''}`, async t => {
    const h = await start(t), { window } = h, { editor } = window; await h.keep('A'); const door = Promise.withResolvers(); h.doors.A = door.promise; const row = await h.row('A');
    const opening = window.watch(() => window.onRow(OPEN, row)); await h.until(() => h.logins.length > 0); const { id } = h.tabs()[0]; if (!isLate) editor.press(query(id));
    await end(h); door.resolve(); await opening; await h.until(() => h.tabs()[0].state === 'error'); if (isLate) editor.press(query(id, { waited: true })); await delay(100); await window.settled(); const [tab] = h.tabs();
    assert.deepEqual([h.logins, h.asked, tab.state, tab.tableQuery.where, tab.tableQuery.order], [['A'], [], 'error', 'c0 = 1', 'c1']);
    h.refusals.A = undefined; assert.equal((await h.again()).state, 'done'); assert.deepEqual(h.asked.map(line => line.replace(/ LIMIT.*/u, '')), ['A: SELECT t.* FROM trees t WHERE c0 = 1 ORDER BY c1']);
    // Enter in the field of a tab without rows asks for them.
    await window.deactivate('A'); h.refusals.A = refused(); await h.open('A'); await h.until(() => h.tabs()[0].state === 'error'); h.refusals.A = undefined; editor.press(query(h.tabs()[0].id)); await h.until(() => h.tabs()[0].state === 'done');
  });
});

test('an action goes on when its source is connected later than one that was asked for after it', { timeout: 90000 }, async t => {
  t.after(() => { slowTunnel = undefined; }); const h = await start(t, { ssh: { host: 'jump.example.test', port: 22, user: 'solo', knownHostsPath: path.resolve('known_hosts') } }), { window } = h, { editor } = window; await h.keep('A'); await h.keep('B');
  for (const command of ['rocketbrain.db.tree.drop', 'rocketbrain.db.tree.truncate', 'rocketbrain.db.explorer.refresh']) {
    const tunnel = slowTunnel = Promise.withResolvers(), row = await h.row('A'), count = tunnels;
    const acting = window.watch(() => window.onRow(command, row)); await h.until(() => tunnels > count); slowTunnel = undefined;
    assert.deepEqual((await h.open('B')).rows, [['1', 'B app']], command); tunnel.resolve(); const { said, asked } = await acting; await window.settled();
    assert.deepEqual(said, [], command); assert.deepEqual(['A', 'B'].map(name => window.database.sources.isConnected(window.idOf(name))), [true, true], command);
    // Drop and Truncate ask with the statement for their own source.
    if (!command.endsWith('refresh')) assert.match(asked.find(({ id }) => id === 'rocketbrain.desktop.statements').args[0].title, /\[A\]$/u, command);
    editor.press({ type: 'closeResult', id: h.tabs()[0].id }); for (const name of ['A', 'B']) await window.deactivate(name); await window.settled();
  }
  // Who ends it himself knows it.
  const tunnel = slowTunnel = Promise.withResolvers(), count = tunnels, row = await h.row('A'), acting = window.watch(() => window.onRow('rocketbrain.db.tree.drop', row)); await h.until(() => tunnels > count); slowTunnel = undefined;
  await window.deactivate('A'); tunnel.resolve(); assert.deepEqual((await acting).said, []);
});

test('a connection that fails under OK of the Modify window is told in that window alone', { timeout: 60000 }, async t => {
  const h = await start(t), { window } = h, { editor } = window; h.definition = TREE; await window.refresh('A'); const answers = [], ran = () => h.servers.A.asked.filter(sql => /^alter/iu.test(sql.sql ?? sql));
  editor.answers.set('rocketbrain.desktop.tableEditor', async ({ id, model }) => {
    const changed = structuredClone(model); changed.columns[1].name = 'title'; await window.deactivate('A'); h.refusals.A = refused(); editor.messages.length = 0;
    const press = async () => answers.push(await window.run('rocketbrain.db.tree.editorApply', { id, model: changed, settings: {} })); await press(); assert.deepEqual(editor.messages, []); assert.equal(ran().length, 0);
    // The window stays open, and OK connects again.
    h.refusals.A = undefined; await press(); return { state: 'applied' };
  });
  await window.watch(async () => window.onRow('rocketbrain.db.tree.modify', await h.row('A'))); assert.match(answers[0].error, /refused the connection/u); assert.deepEqual([answers[1], ran().length, editor.messages], [{ state: 'applied' }, 1, []]);
});

test('who opens a table while its tab connects without a question gets the question', { timeout: 60000 }, async t => {
  const h = await start(t), { window } = h, { editor, database } = window; await h.keep('A'); const row = await h.row('A'), sourceId = window.idOf('A'), quietly = () => database.openMysqlObjectData({ name: 'trees', schema: 'app', kind: 'table' }, undefined, { sourceId, quiet: true });
  const { revision, profile } = window.dbConnections.list().find(item => item.id === sourceId); await window.dbConnections.save({ profile, expectedRevision: revision, forgetPassword: true, rememberPassword: false }); await window.settled();
  const boxes = () => editor.asked.filter(({ id }) => id === 'inputBox').length, ended = () => h.until(() => h.tabs()[0]?.state !== 'running'), close = async () => { editor.press({ type: 'closeResult', id: h.tabs()[0].id }); await window.settled(); }; editor.answers.set('inputBox', () => 'word');
  // As it is brought back after a start (restored-tables.js), nobody asked for it.
  let before = boxes(); h.logins.length = 0; await quietly(); await ended(); assert.deepEqual([boxes() - before, h.tabs().map(({ state, error }) => [state, error]), h.logins], [0, [['error', 'Connect this data source first. It asks for a password.']], []]); await close();
  before = boxes(); const restoring = quietly(); await window.onRow(OPEN, row); await restoring; await ended(); assert.deepEqual([boxes() - before, h.tabs().map(({ state, result }) => [state, result?.rows[0][1]])], [1, [['done', 'A app']]]);
});

test('Deactivate asks before it closes a data tab with changes that were not submitted', { timeout: 60000 }, async t => {
  const h = await start(t), { window } = h, { editor } = window; h.definition = TREE; await window.refresh('A'); await h.open('A'); const [{ id, result }] = h.tabs(), row = await window.row('A'), LOST = 'Changes in data tabs that are not submitted will be lost.';
  const draft = async count => { editor.press({ type: 'draftChanged', id, modelId: result.edit?.modelId, count, draftRevision: count + 1 }); await delay(20); assert.equal(h.tabs()[0].hasDraft, count > 0); }, asked = () => editor.messages.splice(0).map(({ message, detail }) => [message, detail]);
  await draft(2); editor.messages.length = 0;
  for (const command of ['rocketbrain.db.explorer.disconnectSource', 'rocketbrain.disconnect']) {
    await window.watch(() => window.run(command, row)); const isDirect = command === 'rocketbrain.disconnect';
    assert.match(JSON.stringify(asked()), isDirect ? /Submit or discard the changes in the data tabs/u : /Disconnect A\?.*not submitted will be lost/u); assert.deepEqual(h.tabs().map(({ hasDraft, state }) => [hasDraft, state]), [[true, 'done']], command);
  }
  editor.choose = () => 'Disconnect Data Source'; await window.watch(() => window.run('rocketbrain.db.explorer.disconnectSource', row)); assert.deepEqual([asked(), h.tabs()], [[['Disconnect A?', LOST]], []]); editor.choose = undefined;
  // One without changes closes as before.
  await h.open('A'); editor.messages.length = 0; assert.deepEqual(await window.deactivate('A'), []); assert.deepEqual([asked(), h.tabs()], [[], []]);
});

test('after the settings were changed no row and no tab of the server before reaches the new one', { timeout: 60000 }, async t => {
  const h = await start(t), { window } = h; await h.keep('A'); const old = await h.row('A'); h.refusals.A = refused(); await h.open('A'); await h.change('A', { port: PORTS.C }); h.refusals.A = undefined; h.logins.length = 0;
  assert.match((await h.again()).error, /settings of this data source were changed since this tab was opened/u);
  const { said } = await window.watch(() => window.run(OPEN, old)); assert.match(said.join('\n'), /changed since this row was read/u); assert.deepEqual([h.logins, h.asked], [[], []]);
  await window.refresh('A'); assert.deepEqual(await h.open('A'), { at: 'A / app / trees', rows: [['1', 'C app']] }); assert.deepEqual(h.tabs().map(({ state }) => state), ['done'], 'the tab of the old server is gone');
});

test('settings that are changed while a tab connects end it, and no statement goes to the new server', { timeout: 60000 }, async t => {
  const h = await start(t), { window } = h; await h.keep('A'); const door = Promise.withResolvers(); h.doors.A = door.promise; const row = await h.row('A');
  const opening = window.table(() => window.onRow(OPEN, row)); await h.until(() => h.logins.length > 0); await h.change('A', { port: PORTS.C }); door.resolve();
  const { error, rows } = await opening; assert.equal(rows, undefined); assert.ok(error); assert.deepEqual(h.asked, []);
});

test('the DDL of a tab comes from its own source and schema, whichever source is in front, and from no other server', { timeout: 60000 }, async t => {
  const h = await start(t), { window } = h, { editor } = window; await h.keep('A'); await h.keep('B'); await h.open('A', 'other'); const ddl = async () => {
    const { length } = editor.messages; editor.press({ type: 'openResultObjectDefinition', id: h.tabs()[0].id }); await delay(200); await window.settled(); return editor.messages.slice(length).map(({ message }) => message); };
  await window.refresh('B'); h.logins.length = 0; assert.deepEqual(await ddl(), []);
  const created = name => h.servers[name].asked.filter(sql => /^SHOW CREATE/u.test(sql)); assert.match(window.vscode.window.activeTextEditor.document.getText(), /trees/u);
  assert.deepEqual([created('A').filter(sql => !sql.endsWith('`other`.`trees`')), created('B'), h.logins.includes('B')], [[], [], false]);
  await h.change('A', { port: PORTS.C }); h.logins.length = 0; editor.vscode.window.activeTextEditor = undefined; h.asked.length = 0;
  assert.match((await ddl()).join('\n'), /server this data source had before its settings were changed/u); assert.deepEqual(h.logins, []);
});
