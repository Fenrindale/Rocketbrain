'use strict';

// The ids of the database sessions in src/database-workbench.js. The SQL editors and tables of a data source may share one session, and then they
// name it by the same id. That id belongs to this source alone, and an id nobody works with leads to no server at all: never to the one that
// Database Explorer happens to be connected to. The window is the one of the test with real servers (test/several-sources-host.js); here the
// driver is a stand-in, and no database is started.

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { createPlace } = require('./several-sources-host');
const { schemaServer } = require('./helpers/schema-server');

const PORTS = { A: 3401, B: 3402 };
/** A window with the sources A and B on servers of their own. `mode`: which of their clients share a session. */
async function start(t, mode) {
  const servers = Object.fromEntries(Object.keys(PORTS).map(name => [name, schemaServer({ app: [{ name: 'trees', columns: 2 }], information_schema: [], mysql: [] })]));
  t.mock.method(require('mysql2'), 'createConnection', options => Object.values(servers)[Object.values(PORTS).indexOf(options.port)].createConnection(options));
  const window = await (await createPlace(t)).open();
  for (const [name, port] of Object.entries(PORTS)) await window.addSource({ password: 'word',
    profile: (id = randomUUID()) => ({ id, name, host: 'db.example.test', port, user: 'tester', database: 'app', tls: { mode: 'disabled' }, ...(mode && { sessionControl: mode }) }) });
  const { vscode, database } = window;
  /** The session of an SQL editor. */
  const sessionOf = async document => { await vscode.window.showTextDocument(document); return database.sessionState()?.id; };
  /** An SQL editor that runs on whatever Database Explorer is connected to. */
  const editor = async text => {
    const document = await vscode.workspace.openTextDocument({ language: 'sql', content: text }); await vscode.window.showTextDocument(document);
    const { error } = await window.execute(document); assert.equal(error, undefined); return document;
  };
  return { window, servers, database, editor, sessionOf };
}

for (const mode of ['single-shared', 'shared-introspection']) test(`the shared session of a data source has an id of its own (${mode})`, async t => {
  const { window, database, editor, sessionOf } = await start(t, mode), idOf = name => database.sources.record(window.idOf(name)).db.sharedSessionId;
  await window.refresh('A'); const own = idOf('A'), one = await editor('select 1;'), other = await editor('select 2;');
  assert.deepEqual([await sessionOf(one), await sessionOf(other)], [own, own], 'both editors work in it');
  await window.refresh('B'); const others = idOf('B'); assert.notEqual(others, own); assert.equal(await sessionOf(one), own, 'it goes on beside the one of the other source');
  // Two editors work in it, so Deactivate asks.
  window.editor.choose = ({ choices }) => choices.find(choice => choice === 'Disconnect Data Source');
  await window.deactivate('A'); assert.equal(await sessionOf(one), undefined, 'the session ended with its connection');
  await window.refresh('A'); assert.ok(![own, others].includes(idOf('A')), 'another connection is another session');
});

test('a session nobody works in is an error, and nothing reaches the server in front', async t => {
  const { window, servers, database, editor, sessionOf } = await start(t, 'shared-introspection');
  await window.refresh('A'); const old = await sessionOf(await editor('select 1;')); assert.match(old, /^source-/u);
  await window.refresh('B'); await window.deactivate('A'); const before = servers.B.asked.length;
  for (const id of [old, 'default', 'console-99', 'source-99']) await assert.rejects(database.closeConsoleSession(id), /^Error: This database session is closed\. Open the console or the table again\.$/u, id);
  await assert.rejects(database.closeConsoleSession('profile-console-99'), /^Error: The dedicated database session is closed\.$/u);
  assert.equal(servers.B.asked.length, before);
});
