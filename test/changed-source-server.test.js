'use strict';

// Which server gets a statement after the settings of a data source lead to another one. Two stand-in servers have the same schema and table
// and are told apart by their port; each statement is kept with the server it reached.

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { createPlace } = require('./several-sources-host');
const { schemaServer } = require('./helpers/schema-server');

const PORTS = { A: 3401, C: 3403 }, SCHEMAS = { app: [{ name: 'trees', columns: 2 }], information_schema: [], mysql: [] }, EDIT = 'rocketbrain.db.tree.editData';

async function start(t, more = {}) {
  const log = [], servers = Object.fromEntries(Object.keys(PORTS).map(name => [name, schemaServer(SCHEMAS, { answer: sql => {
    log.push(`${name}: ${sql}`); return /^SELECT [^@]*FROM (?:`?\w+`?\.)?`?trees/su.test(sql) ? [[1, `row of ${name}`]] : undefined;
  } })]));
  t.mock.method(require('mysql2'), 'createConnection', options => servers[Object.keys(PORTS).find(name => PORTS[name] === options.port)].createConnection(options));
  const window = await (await createPlace(t)).open();
  await window.addSource({ password: 'word', profile: () => ({ id: randomUUID(), name: 'A', host: 'db.example.test', port: PORTS.A, user: 'tester', database: 'app', tls: { mode: 'disabled' }, ...more }) });
  /** OK in the window of the data source with these settings. */
  const change = async settings => {
    const { revision, profile } = window.dbConnections.list().find(row => row.id === window.idOf('A'));
    await window.dbConnections.save({ profile: { ...profile, ...settings }, expectedRevision: revision, password: 'word', rememberPassword: true }); await window.settled();
  };
  const trees = () => window.row('A', 'app', 'tables', 'trees');
  return { window, servers, change, trees, tabs: () => window.database.results().filter(item => item.surface === 'table' && !item.closing), editData: () => window.table(async () => window.onRow(EDIT, await trees())),
    mark: () => log.length, since: (from, wanted) => log.slice(from).filter(line => wanted.test(line)).map(line => line.replace(/\s+/gu, ' ')) };
}

test('a console that is opened after the address was changed runs on the new server, also where consoles share the connection of Database Explorer', { timeout: 120000 }, async t => {
  for (const sessionControl of ['single-shared', 'shared-introspection', undefined]) await t.test(`sessions: ${sessionControl ?? 'as they are by default'}`, async t => {
    const { window, change, mark, since } = await start(t, sessionControl && { sessionControl });
    await window.refresh('A'); await change({ port: PORTS.C });
    const document = await window.console('A', 'select 1 as marker;\n'), from = mark();
    assert.deepEqual(await window.execute(document), { rows: [[1]] });
    assert.deepEqual(since(from, /marker/u), ['C: select 1 as marker;']);
  });
});

test('a console still shares the connection of Database Explorer while nothing of the way was changed', { timeout: 60000 }, async t => {
  const { window, servers, change } = await start(t, { sessionControl: 'single-shared' }), open = () => servers.A.connections.filter(connection => !connection.isDestroyed).length;
  await window.refresh('A'); await change({ group: 'work' });
  const before = open(); assert.deepEqual(await window.execute(await window.console('A', 'select 1 as marker;\n')), { rows: [[1]] }); assert.equal(open(), before);
});

test('Refresh after the address or the user was changed reads over a new connection', { timeout: 60000 }, async t => {
  const { window, servers, change, mark, since } = await start(t), live = name => servers[name].connections.filter(connection => !connection.isDestroyed); await window.refresh('A');
  await change({ port: PORTS.C }); const from = mark(); assert.deepEqual(await window.refresh('A'), []);
  assert.deepEqual(since(from, /^A: SELECT TABLE_NAME/u), []); assert.notDeepEqual(since(from, /^C: SELECT TABLE_NAME/u), []); assert.deepEqual(live('A'), []); assert.equal(live('C').length, 1);
  await change({ user: 'other' }); assert.deepEqual(await window.refresh('A'), []); assert.deepEqual(live('C').map(connection => connection.options.user), ['other']);
});

test('Edit Data on a row of the new server shows its rows, not the tab of the server before', { timeout: 60000 }, async t => {
  const { window, change, tabs, editData, mark, since } = await start(t); await window.refresh('A');
  assert.deepEqual(await editData(), { at: 'A / app / trees', rows: [['1', 'row of A']] }); const [{ id }] = tabs();
  const again = mark(); await editData(); assert.equal(tabs()[0].id, id); assert.deepEqual(since(again, /trees t/u), [], 'the same server: the tab stays as it is');
  await change({ port: PORTS.C }); assert.deepEqual(await window.refresh('A'), []);
  const from = mark(); assert.deepEqual(await editData(), { at: 'A / app / trees', rows: [['1', 'row of C']] });
  assert.deepEqual(since(from, /trees t/u).map(line => line.slice(0, 2)), ['C:']); assert.equal(tabs().length, 1, 'the tab of the old server is closed');
});

test('a data tab with an open transaction on the server before comes to the front and says so', { timeout: 60000 }, async t => {
  const { window, servers, change, trees, tabs, editData, mark, since } = await start(t); await window.refresh('A'); await editData();
  const session = servers.A.connections.findLast(connection => !connection.isDestroyed), [{ id }] = tabs();
  await change({ port: PORTS.C }); await window.refresh('A');
  const { LiveTables } = require('../src/live-table'), { _state } = LiveTables.prototype; let isOpen = true;
  t.mock.method(LiveTables.prototype, '_state', function (item) { const state = _state.call(this, item); return state && isOpen ? { ...state, inTransaction: true } : state; });
  const from = mark(), { said } = await window.watch(async () => window.onRow(EDIT, await trees()));
  assert.match(said.join('\n'), /^error: (?:Database Explorer: )?This table is still open with the rows of the server its data source had before, and has changes that are not committed\./u);
  assert.equal(tabs()[0].id, id); assert.equal(tabs()[0].result.rows[0][1], 'row of A'); assert.deepEqual(since(from, /trees t/u), []); assert.equal(session.isDestroyed, false);
  isOpen = false; assert.deepEqual(await editData(), { at: 'A / app / trees', rows: [['1', 'row of C']] });
});
