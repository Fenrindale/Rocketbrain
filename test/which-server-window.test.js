'use strict';

// Which server gets a statement after the settings of a data source lead to another one, or while another data source is connected. Three stand-in
// servers have the same schemas and tables and are told apart by their port; each statement is kept with the server it reached.

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs/promises'), path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
// The window of SQL Generator is drawn by the workbench. The test asks for its text in its place.
const generated = []; require('../src/db/sql-generator-window-vscode').registerSqlGeneratorWindow = () => ({ async show(target) { generated.push(target); } });
const { createPlace } = require('./several-sources-host');
const { schemaServer } = require('./helpers/schema-server');

const PORTS = { A: 3401, B: 3402, C: 3403 }, SCHEMAS = { app: [{ name: 'trees', columns: 2 }], other: [{ name: 'trees', columns: 2 }], information_schema: [], mysql: [] };
const EDIT = 'rocketbrain.db.tree.editData', MOVED = /^error: (?:Rocketbrain: )?The settings of this data source were changed after it was connected\. Refresh it in Database Explorer first\.$/u;

/** A window with the data sources A and B. `since(mark(), wanted)`: the statements that were sent meanwhile, as 'C: SELECT ...'. */
async function start(t, more = {}) {
  const log = [], servers = Object.fromEntries(Object.keys(PORTS).map(name => [name, schemaServer(SCHEMAS, { answer: sql => {
    log.push(`${name}: ${sql}`); return /^SELECT [^@]*FROM (?:`?\w+`?\.)?`?trees/su.test(sql) ? [[1, `row of ${name}`]] : /^SHOW CREATE TABLE/u.test(sql) ? [['trees', `CREATE TABLE \`trees\` (\n  \`c0\` int NOT NULL COMMENT 'text of ${name}'\n) ENGINE=InnoDB`]] : undefined;
  } })]));
  t.mock.method(require('mysql2'), 'createConnection', options => servers[Object.keys(PORTS).find(name => PORTS[name] === options.port)].createConnection(options));
  const window = await (await createPlace(t)).open();
  for (const name of ['A', 'B']) await window.addSource({ password: 'word', profile: () => ({ id: randomUUID(), name, host: 'db.example.test', port: PORTS[name], user: 'tester', database: 'app', tls: { mode: 'disabled' }, ...more }) });
  /** OK in the window of a data source with these settings. */
  const change = async (name, settings) => {
    const { revision, profile } = window.dbConnections.list().find(row => row.id === window.idOf(name));
    await window.dbConnections.save({ profile: { ...profile, ...settings }, expectedRevision: revision, password: 'word', rememberPassword: true }); await window.settled();
  };
  const tab = () => window.database.results().find(item => item.surface === 'table' && !item.closing), trees = name => window.row(name, 'app', 'tables', 'trees');
  return { window, servers, change, tab, trees, editData: async name => window.table(async () => window.onRow(EDIT, await trees(name))),
    mark: () => log.length, since: (from, wanted) => log.slice(from).filter(line => wanted.test(line)).map(line => line.replace(/\s+/gu, ' ')) };
}

test('a console that is opened after the settings were changed runs on the new server, also where consoles share the connection of Database Explorer', { timeout: 120000 }, async t => {
  for (const sessionControl of ['single-shared', 'shared-introspection', undefined]) await t.test(`sessions: ${sessionControl ?? 'as they are by default'}`, async t => {
    const { window, change, mark, since } = await start(t, sessionControl && { sessionControl });
    await window.refresh('A'); await change('A', { port: PORTS.C });
    const document = await window.console('A', 'select 1 as marker;\n'), from = mark();
    assert.deepEqual(await window.execute(document), { rows: [[1]] });
    assert.deepEqual(since(from, /marker/u), ['C: select 1 as marker;']);
    // The connection of Database Explorer is there as long as its rows, and the console stays where it is when that one follows.
    assert.deepEqual(await window.refresh('A'), []);
    const later = mark(); await window.execute(document); assert.deepEqual(since(later, /marker/u), ['C: select 1 as marker;']);
  });
});

test('a console shares the connection of Database Explorer while that leads to the server and the schema of its settings', { timeout: 60000 }, async t => {
  // Another group leads to no other place, another default schema does.
  for (const [settings, isShared] of [[undefined, true], [{ group: 'work' }, true], [{ database: 'other' }, false]]) await t.test(JSON.stringify(settings) ?? 'nothing changed', async t => {
    const { window, servers, change } = await start(t, { sessionControl: 'single-shared' }), open = () => servers.A.connections.filter(connection => !connection.isDestroyed).length;
    await window.refresh('A'); if (settings) await change('A', settings);
    const before = open(); assert.deepEqual(await window.execute(await window.console('A', 'select 1 as marker;\n')), { rows: [[1]] }); assert.equal(open() === before, isShared);
  });
});

test('Edit Data on a row of the new server shows its rows, not the tab of the server before', { timeout: 60000 }, async t => {
  const { window, change, tab, editData, mark, since } = await start(t); await window.refresh('A');
  assert.deepEqual(await editData('A'), { at: 'A / app / trees', rows: [['1', 'row of A']] }); const first = tab().id;
  const again = mark(); await editData('A'); assert.equal(tab().id, first); assert.deepEqual(since(again, /trees t/u), [], 'the same server: the tab stays as it is');
  await change('A', { port: PORTS.C }); assert.deepEqual(await window.refresh('A'), []);
  const from = mark(); assert.deepEqual(await editData('A'), { at: 'A / app / trees', rows: [['1', 'row of C']] });
  assert.deepEqual(since(from, /trees t/u), ['C: SELECT t.* FROM trees t LIMIT 501']);
  assert.equal(window.database.results().filter(item => item.surface === 'table').length, 1, 'the tab of the old server is closed');
  // Another data source comes between: the tab is still that of the same server.
  const second = tab().id; await window.refresh('B'); await window.refresh('A'); await editData('A'); assert.equal(tab().id, second);
});

test('a data tab with an open transaction on the server before comes to the front and says so', { timeout: 60000 }, async t => {
  const { window, servers, change, tab, editData, mark, since } = await start(t), { editor } = window; await window.refresh('A'); await editData('A');
  // What was submitted in Manual mode waits for Commit.
  const session = servers.A.connections.findLast(connection => !connection.isDestroyed), { id } = tab(); session.status = 1;
  editor.press({ type: 'setTransactionMode', mode: 'manual', id }); await delay(100); assert.equal(tab().sessionState.inTransaction, true);
  await change('A', { port: PORTS.C }); await window.refresh('A');
  const OPEN = /^error: This table is still open with the rows of the server its data source had before, and has changes that are not committed\./u;
  for (const how of ['open', 'closed']) {
    if (how === 'closed') { editor.press({ type: 'closeResult', id: tab().id }); await delay(100); assert.equal(tab(), undefined); }
    const from = mark(), { said } = await window.watch(async () => window.onRow(EDIT, await window.row('A', 'app', 'tables', 'trees'))); await delay(200);
    assert.match(said.join('\n'), OPEN, how); assert.equal(tab().result.rows[0][1], 'row of A', how); assert.deepEqual(since(from, /^C: SELECT t\./u), [], how); assert.equal(session.isDestroyed, false);
  }
  editor.press({ type: 'rollbackChanges', id: tab().id }); await delay(200); assert.equal(tab().sessionState.inTransaction, false);
  assert.deepEqual(await editData('A'), { at: 'A / app / trees', rows: [['1', 'row of C']] });
});

test('until Refresh nothing begins on the server before: neither rows nor windows nor changes', { timeout: 60000 }, async t => {
  const { window, change, trees, editData, mark, since } = await start(t), { database } = window; await window.refresh('A');
  // A file without a data source of its own runs over the connection of Database Explorer. One that runs there already goes on.
  const files = []; for (const name of ['before', 'after']) { const file = path.join(window.vscode.workspace.workspaceFolders[0].uri.fsPath, `${name}.sql`); await fs.writeFile(file, 'select 1 as marker;\n'); files.push(await window.vscode.workspace.openTextDocument(file)); }
  assert.deepEqual(await window.execute(files[0]), { rows: [[1]] });
  await change('A', { port: PORTS.C }); const row = await trees('A'), from = mark();
  assert.match((await editData('A')).error, MOVED, 'F4'); window.select(row);
  assert.match((await window.table(() => window.run('rocketbrain.connections.openFocusedDatabaseObject'))).error, MOVED, 'Enter');
  for (const work of [() => window.run('rocketbrain.openTableSnapshot', 'trees'), () => database.previewSchemaRename({ kind: 'table', table: 'trees', newName: 'woods' }), () => database.captureSchemaSnapshot(),
    () => database.withTableTransfer(async () => assert.fail('it got a connection')), () => database.inspectStreamImport({ file: files[0].uri.fsPath, format: 'csv', table: 'trees' })]) {
    const { said } = await window.watch(work); assert.equal(said.length, 1, String(work)); assert.match(said[0], MOVED, String(work));
  }
  assert.match((await window.execute(files[1])).error, MOVED, 'a file that has no session there yet'); assert.deepEqual(since(from, /marker|trees/u), []);
  assert.deepEqual(await window.execute(files[0]), { rows: [[1]] }); assert.deepEqual(since(from, /marker/u), ['A: select 1 as marker;']);
  await window.refresh('A'); assert.deepEqual((await window.table(async () => { window.select(await trees('A')); await window.run('rocketbrain.connections.openFocusedDatabaseObject'); })).rows, [['1', 'row of C']]);
});

test('SQL Generator and Dump to DDL of a data source write nothing of the one that is connected in its place', { timeout: 60000 }, async t => {
  const { window, trees, mark, since } = await start(t); await window.refresh('A'); const row = await trees('A');
  await window.onRow('rocketbrain.db.tree.sqlGenerator', row); const shown = generated.at(-1), [object] = (await window.treeObjects.dumpOf(row)).objects;
  assert.match(await shown.generate({ mode: 'create' }), /text of A/u); assert.match(await object.write({}), /text of A/u);
  await window.refresh('B'); const from = mark(), CHANGED = /^The selected database catalog is disconnected or changed\. Refresh and select it again\.$/u;
  for (const work of [() => shown.generate({ mode: 'create' }), () => shown.generate({ mode: 'truncate' }), () => object.write({})]) await assert.rejects(async () => work(), error => CHANGED.test(error.message));
  assert.deepEqual(since(from, /SHOW CREATE/u), []);
});

test('a command with a row works on the data source of the row, not on the one that is connected', { timeout: 60000 }, async t => {
  const { window, trees, mark, since } = await start(t); await window.refresh('A'); const row = await trees('A'); await window.refresh('B'); const from = mark();
  for (const command of ['rocketbrain.openTableSnapshot', 'rocketbrain.db.refreshObjectMetadata', 'rocketbrain.openTable']) {
    const { said } = await window.watch(() => window.run(command, row)); await window.settled(); assert.match(said.join('\n'), /changed/u, command);
  }
  assert.deepEqual(since(from, /trees/u), []);
  await window.watch(async () => window.run('rocketbrain.db.refreshObjectMetadata', await trees('B'))); assert.ok(since(from, /information_schema/u).every(line => line.startsWith('B: ')));
});

test('a data source that was renamed has its new name in the windows and data tabs that are opened then', { timeout: 60000 }, async t => {
  const { window, change, tab, editData } = await start(t); await window.refresh('A'); await editData('A'); const first = tab().id;
  await change('A', { name: 'Archive' }); window.ids.set('Archive', window.idOf('A'));
  assert.equal(window.database.activeConnectionProfile().name, 'Archive'); assert.deepEqual((await window.treeObjects.dumpOf(await window.row('Archive', 'app', 'tables', 'trees'))).name, 'Archive');
  assert.equal((await editData('Archive')).at, 'Archive / app / trees'); assert.equal(tab().id, first, 'the same tab, with its rows'); assert.match(tab().clientLabel, / \[Archive\]$/u);
});
