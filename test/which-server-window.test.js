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
  const log = [], servers = Object.fromEntries(Object.keys(PORTS).map(name => [name, schemaServer(structuredClone(SCHEMAS), { answer: sql => {
    log.push(`${name}: ${sql}`); return /^SELECT [^@]*FROM (?:`?\w+`?\.)?`?trees/su.test(sql) ? [[1, `row of ${name}`]] : /^SHOW CREATE TABLE/u.test(sql) ? [['trees', `CREATE TABLE \`trees\` (\n  \`c0\` int NOT NULL COMMENT 'text of ${name}'\n) ENGINE=InnoDB`]]
      // An import writes rows only into a table that can take them back.
      : /^select ENGINE, TABLE_TYPE from information_schema\.TABLES/u.test(sql) ? [['InnoDB', 'BASE TABLE']] : undefined;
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
  // They go on after another source was connected: each text is asked of the server of its own source.
  for (const [work, wanted] of [[() => shown.generate({ mode: 'create' }), /text of A/u], [() => shown.generate({ mode: 'truncate' }), /^truncate table trees;/u], [() => object.write({}), /text of A/u]]) {
    await window.refresh('B'); const from = mark(); assert.match(await work(), wanted); assert.deepEqual(since(from, /SHOW CREATE/u).filter(line => !line.startsWith('A: ')), []);
  }
});

test('a command with a row works on the data source of the row, not on the one that is connected', { timeout: 60000 }, async t => {
  const { window, trees, mark, since } = await start(t); await window.refresh('A'); const row = await trees('A');
  // Both hand on the bare name of the table, so the source of the row comes to the front for them.
  for (const command of ['rocketbrain.openTableSnapshot', 'rocketbrain.db.refreshObjectMetadata']) {
    await window.refresh('B'); await window.settled(); const from = mark(); await window.watch(() => window.run(command, row)); await window.settled();
    assert.equal(window.database.activeConnectionProfile().name, 'A', command); const asked = since(from, /trees|information_schema/u); assert.ok(asked.length > 0 && asked.every(line => line.startsWith('A: ')), command);
  }
  await window.refresh('B'); await window.settled(); const from = mark();
  await window.watch(async () => window.run('rocketbrain.db.refreshObjectMetadata', await trees('B'))); assert.ok(since(from, /information_schema/u).every(line => line.startsWith('B: ')));
  // The rows of a table are not asked of the source in front: that of the row is connected for them.
  assert.deepEqual(await window.table(() => window.run('rocketbrain.openTable', row)), { at: 'A / app / trees', rows: [['1', 'row of A']] }); assert.deepEqual(since(from, /FROM trees/u), ['A: SELECT t.* FROM trees t LIMIT 501']);
});

test('rows for an import or a copy go to the server the window was opened for, or nowhere', { timeout: 90000 }, async t => {
  const { window, change, mark, since, trees } = await start(t), { vscode, editor } = window, folder = await fs.mkdtemp(path.join(require('node:os').tmpdir(), 'rocketbrain-which-')), file = path.join(folder, 'rows.csv'); t.after(() => fs.rm(folder, { recursive: true, force: true }));
  await fs.writeFile(file, 'c0,c1\n2,second\n'); let during = async () => {}; vscode.window.showOpenDialog = async () => { await during('dialog'); return [vscode.Uri.file(file)]; };
  const said = /The settings of this data source were changed\. Select the object again\./u, columns = [{ name: 'c0', type: 'int', from: 'c0' }];
  for (const [command, moment, next = 'A'] of [['importFiles', 'dialog'], ['importFiles', 'asked'], ['importFiles', 'answered'], ['importFiles', 'answered', 'B'], ['copyTable', 'answered'], ['copyTable', 'answered', 'B'], ['importFiles', 'never']]) await t.test(`${command}, changed: ${moment}, then ${next} was refreshed`, async () => {
    await change('A', { port: PORTS.A }); assert.deepEqual(await window.refresh('A'), []); const row = await trees('A'), told = [], id = window.idOf('A'); during = async at => { if (at === moment) { await change('A', { port: PORTS.C }); await window.refresh(next); } };
    editor.answers.set('rocketbrain.desktop.importData', async ({ id: number, from: [from], to = { source: id, schema: 'app' } }) => {
      const ask = async (action, more) => { const answer = await window.run('rocketbrain.db.tree.transfer', { id: number, action, ...more }); if (answer.error) told.push(answer.error); return answer; };
      await ask('places'); await during('asked'); if (command === 'importFiles' && (await ask('target', { from, to: { source: id, schema: 'app' }, name: 'arrivals' })).error) return undefined;
      await during('answered'); return { list: [{ from: { ...from, header: true }, to: { source: id, schema: 'app', table: 'arrivals', existing: false, columns } }] };
    });
    const from = mark(), { said: messages } = await window.watch(() => window.onRow(`rocketbrain.db.tree.${command}`, row)); await window.settled();
    const writes = since(from, /^[ABC]: (?:create|insert|drop)/iu), all = [...told, ...messages].join('\n');
    if (moment === 'never') { assert.deepEqual(writes.map(line => line.slice(0, 15)), ['A: create table', 'A: insert into ']); assert.doesNotMatch(all, said); return; }
    assert.deepEqual(writes, []); assert.match(all, next === 'A' ? said : /The settings of this data source were changed after it was connected/u);
  });
});

test('a definition of a schema that somebody else dropped is an error, and the clipboard keeps its text', { timeout: 60000 }, async t => {
  const { window, servers } = await start(t), { vscode } = window; await window.refresh('A'); await window.schemaCatalog.select(['app', 'other'], window.idOf('A')); await window.settled(); await window.refresh('A'); await window.refresh('B');
  const ways = [['other'], ['other', 'tables']], names = ['copyDdl', 'copyOriginalDdl', 'ddlToConsole'], rows = await Promise.all(ways.map(way => window.row('A', ...way))); vscode.env.clipboard.text = 'before';
  const press = async (name, row) => { const before = vscode.window.activeTextEditor, { said } = await window.watch(() => window.onRow(`rocketbrain.db.tree.${name}`, row)); assert.deepEqual([vscode.env.clipboard.text, vscode.window.activeTextEditor === before], ['before', true], name); return said; };
  servers.A.schemas.other = []; for (const row of rows) for (const name of names) assert.deepEqual(await press(name, row), ['error: There is nothing here to generate a definition of.'], name);
  delete servers.A.schemas.other; for (const row of rows) for (const name of names) assert.deepEqual(await press(name, row), ['error: The schema other is not on the server any more. Refresh the data source in Database Explorer.'], name);
});

test('a statement that a row writes into a console means the table of the row, also when the console works in another schema', { timeout: 90000 }, async t => {
  for (const sessionControl of [undefined, 'shared-introspection', 'single-shared']) await t.test(`sessions: ${sessionControl ?? 'as they are by default'}`, async t => {
    const { window, trees } = await start(t, sessionControl && { sessionControl }), { vscode, editor } = window; await window.refresh('A'); vscode.SnippetString = class { constructor(value) { this.value = value; } };
    const document = await window.console('A', 'select 1;'); await window.execute(document); const inserted = [], { showTextDocument } = vscode.window;
    vscode.window.showTextDocument = async (...values) => { const shown = await showTextDocument(...values); shown.insertSnippet = async ({ value }) => { inserted.push(value); return true; }; return shown; };
    const template = async () => { const { said } = await window.watch(async () => window.onRow('rocketbrain.db.tree.deleteRows', await trees('A'))); return [inserted.splice(0), said]; };
    const shared = Boolean(sessionControl), text = name => [[`\ndelete\nfrom \${1:${name}}\nwhere$2;`], []];
    assert.deepEqual(await template(), text(shared ? 'app.trees' : 'trees'), 'another console can take a common session elsewhere');
    const observed = await window.run('rocketbrain.consoleToolbar.schemaState', document.uri); await window.run('rocketbrain.consoleToolbar.setSchema', { resource: document.uri, observed, schema: 'other' });
    assert.equal(window.database.editorSource(document.uri).database, 'other'); assert.deepEqual(await template(), text('app.trees'));
    // A new console has a session of its own, or the common one.
    editor.answers.set('rocketbrain.desktop.statements', ({ texts }) => ({ key: Object.keys(texts)[0], text: Object.values(texts)[0], console: true }));
    const { said } = await window.watch(async () => window.onRow('rocketbrain.db.tree.drop', await trees('A'))); assert.deepEqual(said, []);
    assert.equal(vscode.window.activeTextEditor.document.getText(), `${shared ? 'use app;\n\n' : ''}drop table trees;\n`);
  });
});

test('a data source that was renamed has its new name in the windows and data tabs that are opened then', { timeout: 60000 }, async t => {
  const { window, change, tab, editData } = await start(t); await window.refresh('A'); await editData('A'); const first = tab().id;
  await change('A', { name: 'Archive' }); window.ids.set('Archive', window.idOf('A'));
  assert.equal(window.database.activeConnectionProfile().name, 'Archive'); assert.deepEqual((await window.treeObjects.dumpOf(await window.row('Archive', 'app', 'tables', 'trees'))).name, 'Archive');
  assert.equal((await editData('Archive')).at, 'Archive / app / trees'); assert.equal(tab().id, first, 'the same tab, with its rows'); assert.match(tab().clientLabel, / \[Archive\]$/u);
});
