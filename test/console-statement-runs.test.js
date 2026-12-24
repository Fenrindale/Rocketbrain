'use strict';

// Execute in a console of the desktop app, from the text and the caret to the SQLite file behind it: what is sent, what is asked before,
// and which values go into it.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { registerDatabaseWorkbench } = require('../src/database-workbench');
const { createManagedConsoleFiles } = require('../src/db/managed-console-files');
const { LiveConsoleService } = require('../src/db/live/console-service');
const { createSqliteSource } = require('../src/db/live/sqlite-source');
const { workstation } = require('./sql-file-profiles-host');

class Tree {
  setScopes() {}
  constructor() { this.onDidChangeTreeData = this.onDidDraw = () => ({ dispose() {} }); this.options = {}; this.viewMode = 'project'; }
  refresh() {} dispose() {} restoreState() {} setActivateCommand() {}
  getState() { return { scopes: [], fileNesting: {} }; }
  views() { return [{ id: 'project', label: 'Project' }]; }
  getChildren() { return []; }
}

/** A console on a SQLite file. `dialect` is how its text is read, `settings` what is set under rocketbrain.database. */
async function consoleOf(t, { dialect = 'sqlite', settings = {} } = {}) {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-console-runs-')), shell = workstation(folder, new Map()), { vscode } = shell;
  vscode.window.createStatusBarItem = () => ({ show() {}, hide() {}, dispose() {} });
  vscode.window.createTreeView = () => ({ visible: true, selection: [], onDidChangeActiveItem: () => ({ dispose() {} }), onDidChangeVisibility: () => ({ dispose() {} }), dispose() {} });
  vscode.workspace.getConfiguration = section => ({ get: (key, fallback) => section === 'rocketbrain.database' && Object.hasOwn(settings, key) ? settings[key] : fallback });
  const api = await registerDatabaseWorkbench(shell.context, vscode, Tree, Tree, undefined, undefined, { desktop: true, sampleData: false });
  t.after(async () => { await api.dispose(); await fs.rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });
  const ran = [], sent = () => ran;
  const id = randomUUID(), file = await createManagedConsoleFiles({ scheme: 'file', fsPath: path.join(folder, 'global-storage') }).createConsole(id);
  await fs.writeFile(file, 'select 1;\n');
  const uri = vscode.Uri.file(file), source = { ...createSqliteSource({ file: path.join(folder, 'runs.sqlite') }), dialect };
  await api.openLiveConsole({ profile: { id, name: 'runs.sqlite' }, label: 'runs.sqlite', endpoint: 'runs.sqlite', routeKey: `sqlite:${id}:1`, dialect,
    createService: reporters => {
      const service = new LiveConsoleService(source, reporters), { query } = service;
      // Only Execute sends a statement as its user wrote it; what `read` asks for is not one of them.
      service.query = function (sql, options) { if (options.direct) ran.push(sql); return query.call(this, sql, options); };
      return service;
    } }, { fileUri: uri.toString() });
  const document = await vscode.workspace.openTextDocument(uri), editor = await vscode.window.showTextDocument(document);
  /** Execute with the caret in `text` behind the first `at`, or with all of it selected. */
  const execute = (text, at) => {
    document.text = text; document.version++;
    const caret = at === undefined ? text.length : text.indexOf(at) + at.length;
    editor.selection = at === undefined ? { isEmpty: false, start: 0, end: text.length, active: text.length } : { isEmpty: true, start: caret, end: caret, active: caret };
    return shell.run('rocketbrain.runQuery');
  };
  const read = async sql => (await api.evaluateInConsole(document, sql)).rows.map(row => row.map(String).join('|'));
  return { ...shell, api, uri, execute, sent, read };
}

test('a column named event keeps no second statement with the first, and DELETE without WHERE is asked about', async t => {
  const { execute, sent, read, warnings, errors } = await consoleOf(t, { dialect: 'sqlserver' });
  await execute("create table event (id integer);\ninsert into event values (1), (2);");
  const text = 'create index ix_event on event (id);\ndelete from event;';
  await execute(text, 'create index');
  assert.deepEqual([sent().at(-1), await read('select count(*) from event'), warnings], ['create index ix_event on event (id);', ['2'], []]);
  await execute(text, 'delete');
  assert.deepEqual([sent().at(-1), warnings.map(item => item.message), await read('select count(*) from event')], ['delete from event;', ['DELETE has no outer WHERE clause.'], ['0']]);
  assert.deepEqual(errors, []);
});

test('without the review a `?` is asked for in each statement, and a name only once', async t => {
  const { vscode, uri, execute, sent, read, run, errors, warnings } = await consoleOf(t, { settings: { reviewParameters: false } });
  await execute("create table orders (id integer, label text);\ninsert into orders values (5, 'kept'), (6, 'gone'), (7, 'kept');");
  // The Parameters window of the workbench: it shows the rows it is given, takes what is typed and confirms.
  const opened = [];
  let typed = {}, cancels = false;
  vscode.commands.registerCommand('rocketbrain.desktop.parametersDialog', async ({ sql }) => {
    const { reviewId, rows } = await run('rocketbrain.sql.inspectParameters', { resource: uri, sql });
    opened.push(rows.map(row => `${row.name}=${row.displayValue}`).join(', '));
    if (cancels) { await run('rocketbrain.sql.cancelParameters', { reviewId }); return false; }
    for (const [key, value] of Object.entries(typed)) if (rows.some(row => row.key === key)) await run('rocketbrain.sql.setParameterValue', { reviewId, key, value });
    return run('rocketbrain.sql.confirmParameters', { reviewId });
  });
  const select = 'select * from orders where id = ?;', remove = 'delete from orders where id = ?;', named = 'select :label, ? from orders;';
  typed = { 1: '5' };
  await execute(select, 'select');
  await execute(select, 'select');
  assert.deepEqual([opened, sent().slice(-2)], [['1=<null>'], ['select * from orders where id = 5;', 'select * from orders where id = 5;']], 'the same statement keeps its value');
  cancels = true;
  await execute(remove, 'delete');
  assert.deepEqual([opened.slice(1), await read('select count(*) from orders')], [['1=5'], ['3']], 'the window opens with the last value, and nothing ran');
  cancels = false; typed = { 1: '6' };
  await execute(remove, 'delete');
  assert.deepEqual([opened.length, sent().at(-1), await read('select id from orders order by 1')], [3, 'delete from orders where id = 6;', ['5', '7']]);
  // The values were given for the DELETE since then.
  typed = { 1: '7' };
  await execute(select, 'select');
  assert.deepEqual([opened.length, sent().at(-1)], [4, 'select * from orders where id = 7;']);
  // A name means the same everywhere; beside a new ? it stands in the window with its value.
  typed = { label: "'kept'", 1: '1' };
  await execute('select count(*) from orders where label = :label;', 'select');
  await execute('delete from orders where label <> :label;', 'delete');
  assert.deepEqual([opened.slice(4), sent().at(-1)], [['label=<null>'], "delete from orders where label <> 'kept';"]);
  await execute(named, 'select');
  assert.deepEqual([opened.at(-1), sent().at(-1)], ["label='kept', 1=7", "select 'kept', 1 from orders;"]);
  // Several statements of a selection: each brings its own.
  typed = { 1: '5' };
  await execute(`${select}\n${remove}`);
  assert.deepEqual([opened.length, sent().slice(-2)], [8, ['select * from orders where id = 5;', 'delete from orders where id = 5;']]);
  assert.deepEqual([errors, warnings], [[], []]);
});
