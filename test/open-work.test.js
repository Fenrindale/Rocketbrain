'use strict';

// What Drop, Rename and Modify ask before they change an object (assertNoOpenWork in src/database-workbench.js): whether any session of the data
// source holds a transaction, whichever connection it uses. In some session modes the clients of a source share one, in others each has its own.
// test/object-changes-wait.test.js has the statements that wait. The window is the one of the test with real servers
// (test/several-sources-host.js); here the driver is a stand-in, and no database is started.

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const { createPlace } = require('./several-sources-host');
const { schemaServer } = require('./helpers/schema-server');

const PORTS = { A: 3401, B: 3402 }, DROP = 'DROP TABLE trees';
async function start(t, mode) {
  const waits = {}, servers = Object.fromEntries(Object.keys(PORTS).map(name => [name, schemaServer({ app: [{ name: 'trees', columns: 2 }], information_schema: [], mysql: [] }, { wait: sql => waits[name]?.(sql) })]));
  t.mock.method(require('mysql2'), 'createConnection', options => {
    const connection = Object.values(servers)[Object.values(PORTS).indexOf(options.port)].createConnection(options), { query } = connection;
    // The stand-in knows no manual mode. A transaction is open from the moment it is switched on.
    connection.query = connection.execute = (request, done) => query(request === 'SET SESSION autocommit = 0' ? 'START TRANSACTION' : request, done); return connection;
  });
  const window = await (await createPlace(t)).open(), { vscode, database } = window; database.nameConsoles(() => 'console of A');
  for (const [name, port] of Object.entries(PORTS)) await window.addSource({ password: 'word',
    profile: (id = randomUUID()) => ({ id, name, host: 'db.example.test', port, user: 'tester', database: 'app', tls: { mode: 'disabled' }, ...(mode && { sessionControl: mode }) }) });
  const change = (...statements) => database.runCatalogStatements({ statements, assertSource() {} });
  /** Runs a command of a console or an SQL editor. */
  const press = async (document, command) => { await vscode.window.showTextDocument(document); const { said } = await window.watch(() => window.run(command)); assert.deepEqual(said, []); };
  const refused = name => error => error.message === `Commit or roll back the transaction of ${name} before changing database objects.`;
  const dropped = name => servers[name].asked.filter(sql => sql === DROP).length;
  return { window, vscode, database, change, press, refused, dropped, servers, waits };
}
const MODES = [undefined, 'dedicated', 'shared-introspection', 'single-shared'];

for (const mode of MODES) test(`an open transaction of a console refuses a Drop (${mode ?? 'as it always was'})`, async t => {
  const { window, database, change, press, refused, dropped } = await start(t, mode); await window.refresh('A');
  const console = await window.console('A', 'select 1;\n'), idOfA = window.idOf('A'); assert.deepEqual(await window.execute(console), { rows: [[1]] });
  await press(console, 'rocketbrain.beginTransaction');
  assert.deepEqual(database.sources.openWorkOf(idOfA).map(({ kind, inTransaction }) => [kind, inTransaction]), [['console', true]], 'one transaction, however many share it');
  await assert.rejects(change(DROP), refused('console of A')); assert.equal(dropped('A'), 0);
  // The windows about objects of a console, and other parts of the app, ask with the id of the source.
  assert.throws(() => database.assertNoOpenWork(idOfA, [DROP]), refused('console of A')); assert.doesNotThrow(() => database.assertNoOpenWork(window.idOf('B'), [DROP]));
  await press(console, 'rocketbrain.rollback'); assert.equal((await change(DROP)).completed, 1); assert.equal(dropped('A'), 1);
});

for (const mode of MODES.slice(1)) test(`a console keeps its connection, its transaction and its running statement when another source is connected (${mode})`, { timeout: 60000 }, async t => {
  const { window, database, press, servers, waits } = await start(t, mode), idOfA = window.idOf('A'), open = () => servers.A.connections.filter(({ isDestroyed }) => !isDestroyed).length, openB = async () => window.table(async () => window.run('rocketbrain.openTable', await window.row('B', 'app', 'tables', 'trees')));
  await window.refresh('B'); await window.refresh('A'); const console = await window.console('A', 'select 1;\n'); assert.deepEqual(await window.execute(console), { rows: [[1]] }); await press(console, 'rocketbrain.beginTransaction');
  const work = () => database.sources.openWorkOf(idOfA).map(({ kind, inTransaction, connectionId }) => [kind, inTransaction, connectionId]), before = work(); assert.deepEqual(before.map(([kind, isOpen]) => [kind, isOpen]), [['console', true]]);
  const { promise, resolve } = Promise.withResolvers(), begun = Promise.withResolvers(); waits.A = sql => { if (!/^select 1;?$/u.test(sql)) return undefined; begun.resolve(); return promise; };
  const running = window.execute(console); await begun.promise; const { at, error } = await openB(); assert.deepEqual([at, error, database.sources.front().id, database.sources.isConnected(window.idOf('B'))], ['B / app / trees', undefined, idOfA, true]);
  resolve(); assert.deepEqual([await running, work(), window.editor.messages], [{ rows: [[1]] }, before, []], 'it is the same session');
  await press(console, 'rocketbrain.rollback'); assert.deepEqual(work(), []); assert.ok(open() > 0); await window.deactivate('A'); assert.equal(open(), 0, 'and it ends with the console');
});

for (const mode of MODES) test(`so does one of an SQL editor that runs on the source in front (${mode ?? 'as it always was'})`, async t => {
  const { window, vscode, change, press, dropped } = await start(t, mode); await window.refresh('A');
  const editor = await vscode.workspace.openTextDocument({ language: 'sql', content: 'select 1;' }); await vscode.window.showTextDocument(editor); assert.deepEqual(await window.execute(editor), { rows: [[1]] });
  await press(editor, 'rocketbrain.beginTransaction'); await assert.rejects(change(DROP), /^Error: Commit or roll back the transaction of .+ before changing database objects\.$/u); assert.equal(dropped('A'), 0);
  await press(editor, 'rocketbrain.commit'); assert.equal((await change(DROP)).completed, 1);
});

test('so does one of a data tab, which has a connection of its own', async t => {
  const { window, database, change, refused, dropped } = await start(t); await window.refresh('A');
  const { at, error } = await window.table(async () => window.run('rocketbrain.openTable', await window.row('A', 'app', 'tables', 'trees'))); assert.deepEqual([at, error], ['A / app / trees', undefined]);
  const tab = () => database.results().find(record => record.surface === 'table' && !record.closing), idOfA = window.idOf('A');
  const press = async (message, isDone) => { window.editor.press({ id: tab().id, ...message }); for (let turn = 0; !isDone(); turn++) { assert.ok(turn < 400, message.type); await delay(5); } }, hasWork = () => database.sources.openWorkOf(idOfA).length > 0;
  await press({ type: 'setTransactionMode', mode: 'manual' }, hasWork);
  await assert.rejects(change(DROP), refused('trees')); assert.equal(dropped('A'), 0);
  // What only makes a new table waits for nobody.
  assert.equal((await change('CREATE TABLE baskets (id int)')).completed, 1);
  await press({ type: 'rollbackChanges' }, () => !hasWork()); assert.equal((await change(DROP)).completed, 1);
});
