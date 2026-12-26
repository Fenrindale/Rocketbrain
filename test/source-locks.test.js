'use strict';

// What waits for what, by data source: the consoles of one go on while another is read or changed, a read of one keeps nobody out who reads as
// well, and who gives the id of a data source gets that one or an error (src/database-workbench.js, src/db/catalog-refresh.js). The window is the
// one of the test with real servers (test/several-sources-host.js); here the driver is a stand-in, and no database is started.

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const { createPlace } = require('./several-sources-host');
const { schemaServer } = require('./helpers/schema-server');

const PORTS = { A: 3401, B: 3402 }, DROP = 'DROP TABLE trees', SLOW = /^select 2/u, READ = /^SELECT TABLE_NAME, TABLE_TYPE/u, BUSY = /^Error: Finish the current database operation/u;
async function until(isSo, what = '') { for (let turn = 0; !isSo(); turn++) { assert.ok(turn < 400, `${what} did not come`); await delay(5); } }

/** A window with two data sources. `hold(name, pattern)` keeps the statements that fit waiting at the server, until `goOn()` of what it answers. */
async function start(t, more = {}) {
  const held = {}, servers = Object.fromEntries(Object.keys(PORTS).map(name => [name, schemaServer({ app: [{ name: 'trees', columns: 2 }], information_schema: [], mysql: [], stock: [{ name: 'boxes', columns: 1 }] },
    { answer: (sql, values) => held[name]?.(sql, values) })]));
  t.mock.method(require('mysql2'), 'createConnection', options => Object.values(servers)[Object.values(PORTS).indexOf(options.port)].createConnection(options));
  const window = await (await createPlace(t)).open(), { vscode, database } = window; database.nameConsoles(() => 'console');
  for (const [name, port] of Object.entries(PORTS)) await window.addSource({ password: 'word', profile: (id = randomUUID()) => ({ id, name, host: 'db.example.test', port, user: 'tester', database: 'app', tls: { mode: 'disabled' }, ...more }) });
  const asked = (name, pattern) => servers[name].asked.filter(sql => typeof pattern === 'string' ? sql === pattern : pattern.test(sql)).length;
  const hold = (name, pattern) => {
    let isHeld = true; held[name] = sql => isHeld && (typeof pattern === 'string' ? sql === pattern : pattern.test(sql)) ? 'nothing' : undefined;
    const waiting = () => servers[name].connections.filter(connection => connection.waiting && !connection.isDestroyed);
    return { begun: () => until(() => waiting().length, String(pattern)),
      goOn() { isHeld = false; for (const connection of waiting()) { const { waiting: stream } = connection; connection.waiting = undefined; stream.emit('fields', [{ name: 'f0' }]); stream.emit('result', ['1']); stream.emit('end'); } } };
  };
  const change = (statement, sourceId) => database.runCatalogStatements({ statements: [statement], assertSource() {}, sourceId });
  /** A console of the source that ran something already, so it is connected. */
  const consoleOf = async (name, text = 'select 2;\n') => { const document = await window.console(name, 'select 1;\n'); assert.deepEqual(await window.execute(document), { rows: [[1]] }); window.editor.change(document, text); return document; };
  return { window, vscode, database, servers, held, asked, hold, change, consoleOf };
}

test('a console of one data source runs on while another one is read and changed, and the other way round', async t => {
  const { window, database, asked, hold, change, consoleOf } = await start(t); await window.refresh('A'); const console = await consoleOf('B');
  // Its statement is at the server of B. Nothing of A has to wait for that.
  const query = hold('B', SLOW), running = window.execute(console); await query.begun();
  const before = asked('A', READ); await window.run('rocketbrain.db.forceRefreshMetadata'); assert.equal(asked('A', READ), before + 1);
  assert.equal((await change(DROP)).completed, 1); assert.deepEqual([asked('A', DROP), asked('B', DROP)], [1, 0]);
  query.goOn(); assert.deepEqual(await running, { rows: [['1']] });
  // Nor has the console to wait while A is changed or read.
  const drop = hold('A', DROP), dropping = change(DROP); await drop.begun(); assert.deepEqual(await window.execute(console), { rows: [[1]] }); drop.goOn(); assert.equal((await dropping).completed, 1);
  const read = hold('A', READ), reading = window.run('rocketbrain.db.forceRefreshMetadata'); await read.begun(); assert.deepEqual(await window.execute(console), { rows: [[1]] }); read.goOn(); await reading;
  assert.deepEqual([window.editor.messages, database.activeConnectionProfile().name], [[], 'A']);
});

test('what changes a data source goes alone there: its consoles and its reads come before or after it', async t => {
  const { window, asked, hold, change, consoleOf } = await start(t); await window.refresh('A'); const console = await consoleOf('A');
  const query = hold('A', SLOW), running = window.execute(console); await query.begun();
  await assert.rejects(change(DROP), BUSY); assert.equal(asked('A', DROP), 0); query.goOn(); assert.deepEqual(await running, { rows: [['1']] });
  const drop = hold('A', DROP), dropping = change(DROP); await drop.begun(); assert.match((await window.execute(console)).error, /Finish the schema operation/u);
  await assert.rejects(change(DROP), BUSY); const told = await window.watch(() => window.run('rocketbrain.db.forceRefreshMetadata')); assert.match(told.said.join(), /Finish the current database operation/u);
  drop.goOn(); assert.equal((await dropping).completed, 1); assert.equal(asked('A', DROP), 1);
  // A read of the schema keeps out what would change it, and no console.
  const read = hold('A', READ), reading = window.run('rocketbrain.db.forceRefreshMetadata'); await read.begun();
  await assert.rejects(change(DROP), BUSY); assert.deepEqual(await window.execute(console), { rows: [[1]] }); read.goOn(); await reading;
  assert.equal((await change(DROP)).completed, 1);
});

test('who only reads a data source waits for no console, no read and no other reader', async t => {
  const { window, database, hold, consoleOf } = await start(t); await window.refresh('A'); const console = await consoleOf('A');
  const ask = async sourceId => [await database.lendCatalogService(async db => db.engine ?? 'mysql', { assertSource() {}, sourceId }), await database.withDatabaseAdmin(({ guard }) => guard(), { sourceId })];
  const query = hold('A', SLOW), running = window.execute(console); await query.begun(); assert.deepEqual(await ask(), ['mysql', true]); assert.deepEqual(await ask(window.idOf('A')), ['mysql', true]);
  // What runs on the server goes alone.
  await assert.rejects(database.withDatabaseAdmin(() => assert.fail('nothing may run'), { write: true }), BUSY); query.goOn(); await running;
  const read = hold('A', READ), reading = window.run('rocketbrain.db.forceRefreshMetadata'); await read.begun(); assert.deepEqual(await ask(window.idOf('A')), ['mysql', true]); read.goOn(); await reading;
  let finish; const lent = database.withDatabaseAdmin(() => new Promise(resolve => { finish = resolve; })); assert.equal(await database.withDatabaseAdmin(() => 'beside it'), 'beside it'); finish('done'); assert.equal(await lent, 'done');
});

test('a second Refresh of a data source is not refused, and a Refresh reads every schema that is shown', async t => {
  const { window, database, servers, held, asked, hold } = await start(t); await window.refresh('A'); const id = window.idOf('A'), told = [], schemas = () => servers.A.asked.length;
  database.onDidChangeDatabase(({ sourceId, kind, schema, metadata, mysql }) => told.push([sourceId === id, kind, schema, mysql, metadata.tables.map(table => table.name)]));
  const read = hold('A', READ), refresh = () => window.run('rocketbrain.db.forceRefreshMetadata'), begun = asked('A', READ), both = [refresh()]; await read.begun(); servers.A.schemas.app.push({ name: 'rows', columns: 1 }); both.push(refresh(), refresh());
  read.goOn(); await Promise.all(both); assert.equal(asked('A', READ), begun + 2, 'those who came later share one read');
  assert.deepEqual(told.at(-1), [true, 'contents', 'app', true, ['trees', 'rows']]); assert.deepEqual(window.editor.messages, []);
  await window.schemaCatalog.select(['app', 'stock']); await window.settled(); const before = asked('A', READ); servers.A.schemas.stock.push({ name: 'crates', columns: 1 });
  await refresh(); assert.equal(asked('A', READ), before + 2); assert.deepEqual(database.sources.peek(id, 'stock').tables.map(table => table.name), ['boxes', 'crates']);
  // One schema that cannot be read leaves the others as they are now, and the user is told which one it is.
  servers.A.schemas.app.push({ name: 'leaves', columns: 1 }); held.A = (sql, [schema]) => schema === 'stock' && /information_schema/u.test(sql) ? Object.assign(Error('marker of the server'), { code: 'ER_MARKER' }) : undefined; told.length = 0; const count = schemas();
  const { said } = await window.watch(refresh); assert.ok(schemas() > count); assert.equal(said.length, 1); assert.match(said[0], /^warning: Metadata refresh · stock could not be read/u); assert.doesNotMatch(said[0], /marker of the server/u);
  assert.deepEqual([told.length, told.at(-1).at(-1).includes('leaves'), Boolean(database.sources.staleReason(id, 'stock')), database.sources.staleReason(id, 'app')], [1, true, true, undefined]);
});

test('the id of a data source leads to that one or to an error, and never to the one in front', async t => {
  const { window, database, servers, change } = await start(t); await window.refresh('A'); const counts = () => Object.values(servers).map(({ asked }) => asked.length), before = counts(), nothing = () => assert.fail('nothing may run');
  const calls = sourceId => [() => change(DROP, sourceId), () => database.lendCatalogService(nothing, { assertSource() {}, sourceId }), () => database.lendCatalogService(nothing, { assertSource() {}, writes: true, sourceId }),
    () => database.withDatabaseAdmin(nothing, { sourceId }), () => database.withDatabaseAdmin(nothing, { write: true, sourceId }), () => database.applyCatalogCreate({ sourceId, assertSource() {} })];
  for (const call of calls(randomUUID())) await assert.rejects(call, /^Error: This data source was removed\. Choose an existing data source\.$/u);
  // B is saved and has no connection.
  for (const call of calls(window.idOf('B'))) await assert.rejects(call, /^Error: Connect the data source in Database Explorer first\.$/u);
  assert.deepEqual(counts(), before); assert.equal((await change(DROP, window.idOf('A').toUpperCase())).completed, 1); assert.equal(servers.B.asked.length, before[1]);
});

test('each window that works alone on a data source keeps the others out while it does, and lets them in when it ended or failed', async t => {
  const { window, database, change, consoleOf } = await start(t); await window.refresh('A'); const other = await consoleOf('B', 'select 1;\n'), { MysqlService } = require('../src/db/mysql'), isRunning = () => window.editor.contexts.get('rocketbrain.sqlRunning');
  // [what is called, the method of the service it runs, what it is given]
  const epoch = database.sources.record(window.idOf('A')).epoch, calls = [['listSchemaObjects', 'listSchemaObjects'], ['listSchemaPrograms', 'listSchemaPrograms'], ['analyzeSchemaPrograms', 'analyzeSchemaPrograms', { routines: [] }], ['previewSchemaMigration', 'previewSchemaMigration', {}],
    ['previewSchemaRebuild', 'previewSchemaRebuild', {}], ['listSchemaRecoveries', 'listSchemaRecoveries'], ['recoverSchemaRebuild', 'recoverSchemaRebuild', { connectionEpoch: epoch }], ['applySchemaRename', 'applySchemaRename', { connectionEpoch: epoch }], ['explainQueryPlan', 'explainQueryPlan', 'select 1']];
  for (const [name, method, given] of calls) for (const isFine of [true, false]) {
    const { promise, resolve } = Promise.withResolvers(), { promise: begun, resolve: begin } = Promise.withResolvers();
    const mock = t.mock.method(MysqlService.prototype, method, async () => { begin(); await promise; if (isFine) return {}; throw Error('It failed.'); }), call = database[name](given); call.catch(() => {}); await begun;
    await assert.rejects(change(DROP), BUSY, name); assert.equal(isRunning(), true, name); assert.deepEqual(await window.execute(other), { rows: [[1]] }, name);
    resolve(); if (isFine) await call; else await assert.rejects(call, /It failed/u); mock.mock.restore(); assert.equal(isRunning(), false, name); assert.equal((await change(DROP)).completed, 1, name);
  }
});

test('Deactivate waits for what runs in its own data source only', async t => {
  const { window, hold, consoleOf } = await start(t); await window.refresh('A'); const own = await consoleOf('A'), other = await consoleOf('B');
  const query = hold('A', SLOW), running = window.execute(own); await query.begun();
  const press = async () => (await window.watch(async () => window.run('rocketbrain.db.explorer.disconnectSource', await window.row('A')))).said; assert.match((await press()).join(), /Finish the database operation before disconnecting/u); assert.equal((await window.source('A')).active, true);
  query.goOn(); await running; const elsewhere = hold('B', SLOW), going = window.execute(other); await elsewhere.begun();
  assert.deepEqual(await press(), []); assert.equal(window.database.sources.isConnected(window.idOf('A')), false);
  elsewhere.goOn(); assert.deepEqual(await going, { rows: [['1']] });
});

test('a console of its own connection does not hold up that another data source is connected', async t => {
  const { window, hold, consoleOf } = await start(t); await window.refresh('A'); const own = await consoleOf('A'), query = hold('A', SLOW), running = window.execute(own); await query.begun();
  const { said } = await window.watch(async () => window.run('rocketbrain.db.explorer.refresh', await window.row('B'))); assert.deepEqual(said, []); assert.equal((await window.source('B')).active, true);
  query.goOn(); assert.deepEqual(await running, { rows: [['1']] });
});
