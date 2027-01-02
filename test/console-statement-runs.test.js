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
  // The Statements popup of the workbench: Enter takes the row that is chosen when it opens, and a test takes another one or closes it.
  const lists = [], popup = { take: undefined };
  vscode.commands.registerCommand('rocketbrain.desktop.chooseSqlStatement', async ({ statements, selected }) => {
    lists.push(statements.map((row, at) => row.label + (at === selected ? ' *' : ''))); popup.marks = statements.map(row => [row.start, row.end]); await popup.during?.();
    return popup.take === 'none' ? undefined : popup.take ?? selected;
  });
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
  return { ...shell, api, uri, document, execute, sent, read, lists, popup };
}

test('a column named event keeps no second statement with the first, and DELETE without WHERE waits for its user', async t => {
  const { execute, sent, read, warnings, errors, lists, run, uri, vscode } = await consoleOf(t, { dialect: 'sqlserver' }), told = [];
  vscode.commands.registerCommand('rocketbrain.desktop.consoleError', async value => { told.push(value); });
  await execute("create table event (id integer);\ninsert into event values (1), (2);");
  const text = 'create index ix_event on event (id);\ndelete from event;';
  await execute(text, 'create index');
  assert.deepEqual([sent().at(-1), await read('select count(*) from event'), warnings], ['create index ix_event on event (id);', ['2'], []]);
  await execute(text, 'delete');
  assert.deepEqual([sent().at(-1), warnings, told.at(-1), await read('select count(*) from event')], ['create index ix_event on event (id);', [], { resource: uri.toString(), message: 'DELETE has no outer WHERE clause. It may affect every row of the table.', isHeld: true, canSuppress: true }, ['2']]);
  await run('rocketbrain.sql.executeHeldStatement', { resource: uri.toString() }); assert.deepEqual([sent().at(-1), await read('select count(*) from event')], ['delete from event;', ['0']]);
  assert.deepEqual([errors, lists.length], [[], 2]);
});

// DataGrip 2026.3 on 2026-12-26: which rows its Statements popup has, and which of them is chosen when it opens (docs/desktop-04970-trust-menus-execute.md).
test('with more than one statement Execute asks, and the last row runs all of them', async t => {
  const { execute, sent, read, lists, popup, errors, document } = await consoleOf(t), text = 'select 1;\nselect 2;\nselect 3;', taken = () => lists.splice(0);
  await execute(text, 'select 2');
  assert.deepEqual([taken(), popup.marks, sent().splice(0)], [[['select 2 *', 'select 1; select 2; select 3;']], [[10, 18], [0, 29]], ['select 2;']]);
  popup.take = 1; await execute(text, 'select 2'); assert.deepEqual([taken().length, sent().splice(0)], [1, ['select 1;', 'select 2;', 'select 3;']]);
  popup.take = 'none'; await execute(text, 'select 2'); assert.deepEqual([taken().length, sent().splice(0)], [1, []], 'closed without a choice');
  popup.take = undefined;
  // One statement, a selection of several, and a caret in no statement ask nothing.
  await execute('select 4; -- the only one', 'select'); await execute('select 5;\nselect 6;'); await execute('select 7;\n\n\nselect 8;', '7;\n'); await execute('select 9;;', ';;');
  assert.deepEqual([taken(), sent().splice(0)], [[], ['select 4;', 'select 5;', 'select 6;']]);
  // The statement around the caret is the chosen row, between the query inside it and the whole text.
  const inner = 'select (select 2) + 1;\nselect 3;';
  await execute(inner, 'select 2'); popup.take = 0; await execute(inner, 'select 2'); popup.take = undefined;
  assert.deepEqual([taken()[0], sent().splice(0)], [['select 2', 'select (select 2) + 1 *', 'select (select 2) + 1; select 3;'], ['select (select 2) + 1;', 'select 2']]);
  await execute('select 1 union all select 2; select 3;', 'select 1'); assert.deepEqual(taken(), [['select 1', 'select 1 union all select 2 *', 'select 1 union all select 2; select 3;']]); sent().splice(0);
  // A semicolon too many is no statement: nothing is sent for it, and the statements behind it run.
  popup.take = 1; await execute('select 1;;\n;select 2;', 'select 1'); assert.deepEqual([taken(), sent().splice(0), errors], [[['select 1 *', 'select 1;; ;select 2;']], ['select 1;', 'select 2;'], []]);
  // Long texts are cut before they go to the window; what runs is whole.
  popup.take = 1; await execute(`create table long_one (note text);\ninsert into long_one values ('${'x'.repeat(5000)}');`, 'create');
  assert.deepEqual([taken()[0].map(label => label.length <= 401), await read('select length(note) from long_one'), errors], [[true, true], ['5000'], []]); sent().splice(0);
  // A statement that is still being written does not keep the one before it from running, and is told about when all of it is asked for.
  popup.take = undefined; await execute("select 1;\nselect 'open", 'select 1'); assert.deepEqual(sent().splice(0), ['select 1;']);
  popup.take = 1; await execute("select 1;\nselect 'open", 'select 1'); assert.match(errors.splice(0).join(), /not closed/u); assert.deepEqual(sent().splice(0), []);
  // What was typed while the list was open is not run.
  popup.during = () => { document.version++; }; await execute(text, 'select 2'); assert.match(errors.splice(0).join(), /editor changed/u); assert.deepEqual(sent().splice(0), []);
});

test('the marks of the last run stay while the list is open, and when it is closed without a choice', async t => {
  const { vscode, execute, popup, document, errors } = await consoleOf(t), [editor] = vscode.window.visibleTextEditors, drawn = new Map(), seen = [];
  Object.assign(vscode, { Range: class { constructor(start, end) { Object.assign(this, { start, end }); } }, ThemeColor: class {} });
  vscode.window.createTextEditorDecorationType = options => ({ kind: Object.keys(options)[0], dispose() {} });
  // The desktop draws the check marks itself.
  vscode.commands.registerCommand('rocketbrain.desktop.consoleMarks', async ({ done }) => { drawn.set('done', done); return true; });
  editor.setDecorations = ({ kind }, list) => drawn.set(kind, list.map(range => (range.range ?? range).start.line));
  document.lineAt = line => { const text = document.text.split('\n')[line]; return { text, range: { end: { line, character: text.length } } }; };
  const text = 'select 1;\nselect 2;', marks = () => [drawn.get('done'), drawn.get('after')], run = at => execute(text, at);
  popup.during = () => { seen.push(marks()); };
  await run('select 2'); assert.deepEqual(marks(), [[1], [1]]);
  // The text of this console is given anew for each run and not typed, which alone would take the marks away.
  popup.take = 'none'; await run('select 1'); assert.deepEqual(marks(), [[1], [1]]);
  popup.take = undefined; await run('select 1'); assert.deepEqual(marks(), [[0], [0]]);
  assert.deepEqual([seen.slice(1), errors], [[[[1], [1]], [[1], [1]]], []]);
});

test('a failed statement ends the run of the whole text, and Smallest statement asks nothing', async t => {
  const { execute, sent, popup } = await consoleOf(t); popup.take = 1;
  await execute('select 1;\nselect * from missing;\nselect 3;', 'select 1').catch(() => {}); assert.deepEqual(sent(), ['select 1;', 'select * from missing;']);
  const other = await consoleOf(t, { settings: { executeCaretInside: 'Smallest statement' } });
  await other.execute('select 1;\nselect 2;', 'select 2'); assert.deepEqual([other.lists, other.sent()], [[], ['select 2;']]);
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
  assert.deepEqual([opened, sent().slice(-2)], [['#1=<null>'], ['select * from orders where id = 5;', 'select * from orders where id = 5;']], 'the same statement keeps its value');
  cancels = true;
  await execute(remove, 'delete');
  assert.deepEqual([opened.slice(1), await read('select count(*) from orders')], [['#1=5'], ['3']], 'the window opens with the last value, and nothing ran');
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
  assert.deepEqual([opened.at(-1), sent().at(-1)], ["label='kept', #1=7", "select 'kept', 1 from orders;"]);
  // Several statements of a selection: one window asks for all of them, and a ? of each is one of its own.
  typed = { 1: '5', 2: '7' };
  const both = `${select}\n${remove}`, ran = ['select * from orders where id = 5;', 'delete from orders where id = 7;'];
  await execute(both);
  assert.deepEqual([opened.length, opened.at(-1), sent().slice(-2)], [7, '#1=1, #2=<null>', ran]);
  await execute(both); assert.deepEqual([opened.length, sent().slice(-4)], [7, [...ran, ...ran]], 'the same run keeps its values');
  // The lines of a console may end as Windows ends them, and empty ones may stand between two statements.
  await execute(`${select}\r\n${remove}`); await execute(`${select}\n\n  ${remove}`); assert.deepEqual([opened.length, sent().slice(-4), errors.length], [7, [...ran, ...ran], 0]);
  cancels = true; await execute(`${remove}\r\n\r\n${select}`); assert.deepEqual([opened.length, sent().slice(-2)], [8, ran], 'nothing of a run that was cancelled is sent');
  assert.deepEqual([errors, warnings], [[], []]);
});

test('a read-only source runs what only reads, holds back the rest, and runs it when its user says so in the bar', async t => {
  const { api, uri, vscode, document, execute, sent, read, run } = await consoleOf(t), told = [];
  vscode.commands.registerCommand('rocketbrain.desktop.consoleError', async value => { told.push(value); });
  await execute('create table box (id integer);\ninsert into box values (1);'); sent().length = 0; told.length = 0;
  const [{ profileId, profile }] = api.profileSessionList(), id = profileId ?? profile.id, { DEFAULTS } = require('../src/db/source-options');
  await api.sourceOptions.set(id, { ...DEFAULTS, readOnly: true });
  await execute('select id from box;'); assert.deepEqual([sent().splice(0), told.filter(value => value.isHeld)], [['select id from box;'], []]);
  // Of several statements the first that may write ends the run.
  await execute('select 1;\ninsert into box values (2);\nselect 2;').catch(() => {});
  assert.deepEqual([sent().splice(0), await read('select count(*) from box')], [['select 1;'], ['1']]);
  assert.match(told.at(-1).message, /read-only/u); assert.equal(told.at(-1).isHeld, true);
  await run('rocketbrain.sql.executeHeldStatement', { resource: uri.toString() });
  assert.deepEqual([sent().splice(0), await read('select count(*) from box')], [['insert into box values (2);'], ['2']]);
  await assert.rejects(async () => { await run('rocketbrain.sql.executeHeldStatement', { resource: uri.toString() }); if (sent().length === 0) throw Error('held'); }, 'it runs once');
  // A text that changed is not what was held back.
  await execute('delete from box where id = 1;').catch(() => {}); document.version++; sent().length = 0;
  await run('rocketbrain.sql.executeHeldStatement', { resource: uri.toString() }).catch(() => {}); assert.deepEqual([sent(), await read('select count(*) from box')], [[], ['2']]);
  await api.sourceOptions.set(id, { ...DEFAULTS }); await execute('delete from box where id = 1;'); assert.deepEqual(await read('select count(*) from box'), ['1']);
});

test('a statement that changes every row is held back in the bar, and "Execute and Suppress" writes the comment that keeps it from being asked about again', async t => {
  const { api, uri, vscode, document, execute, sent, read, run, warnings } = await consoleOf(t), told = [], resource = uri.toString();
  vscode.commands.registerCommand('rocketbrain.desktop.consoleError', async value => { told.push(value); });
  vscode.Range = class { constructor(start, end) { Object.assign(this, { start, end }); } }; vscode.WorkspaceEdit = class { edits = []; replace(place, range, text) { this.edits.push({ range, text }); } };
  const offset = ({ line, character }) => document.text.split('\n').slice(0, line).join('\n').length + (line ? 1 : 0) + character;
  vscode.workspace.applyEdit = async ({ edits }) => { for (const { range, text } of edits) document.text = document.text.slice(0, offset(range.start)) + text + document.text.slice(offset(range.end)); document.version++; return true; };
  await execute('create table jar (id integer);\ninsert into jar values (1), (2);'); sent().length = 0; told.length = 0;
  // The first of a run that changes every row ends it; what stands before it ran.
  await execute('select 1;\nupdate jar set id = 5;\nselect 2;').catch(() => {}); assert.deepEqual([sent().splice(0), told.at(-1).canSuppress, await read('select id from jar')], [['select 1;'], true, ['1', '2']]);
  // A changed text is not what was held back.
  document.version++; await run('rocketbrain.sql.executeHeldStatement', { resource }).catch(() => {}); assert.deepEqual(sent().splice(0), []);
  const text = 'select 1;\n  update jar set id = 6;'; await execute(text, 'update').catch(() => {}); assert.deepEqual(sent().splice(0), []);
  await run('rocketbrain.sql.executeHeldStatement', { resource, suppress: true });
  assert.deepEqual([sent().splice(0), document.text, await read('select id from jar')], [['update jar set id = 6;'], 'select 1;\n  -- noinspection SqlWithoutWhere\n  update jar set id = 6;', ['6', '6']]);
  told.length = 0; await execute(document.text, 'update'); assert.deepEqual([sent().splice(0), told.filter(value => value.isHeld)], [['-- noinspection SqlWithoutWhere\n  update jar set id = 6;'], []]);
  // A console of Windows with one line: nothing in its text tells of the line end that the editor gives the comment.
  const plain = vscode.workspace.applyEdit; vscode.workspace.applyEdit = async edit => { const isDone = await plain(edit); document.text = document.text.replace(/\r?\n/g, '\r\n'); return isDone; };
  await execute('update jar set id = 7;').catch(() => {}); assert.deepEqual(sent().splice(0), []); await run('rocketbrain.sql.executeHeldStatement', { resource, suppress: true });
  assert.deepEqual([sent().splice(0), document.text, await read('select id from jar')], [['update jar set id = 7;'], '-- noinspection SqlWithoutWhere\r\nupdate jar set id = 7;', ['7', '7']]); vscode.workspace.applyEdit = plain;
  await execute('-- All of them\nupdate jar set id = 7;').catch(() => {}); await run('rocketbrain.sql.executeHeldStatement', { resource, suppress: true }); assert.deepEqual([sent().splice(0).length, document.text, await read('select id from jar')], [1, '-- All of them\n-- noinspection SqlWithoutWhere\nupdate jar set id = 7;', ['7', '7']]);
  // Of a read-only source both questions are asked, one after the other.
  const [{ profileId, profile }] = api.profileSessionList(), id = profileId ?? profile.id, { DEFAULTS } = require('../src/db/source-options'); await api.sourceOptions.set(id, { ...DEFAULTS, readOnly: true });
  await execute('delete from jar;').catch(() => {}); assert.match(told.at(-1).message, /read-only/u); await run('rocketbrain.sql.executeHeldStatement', { resource }).catch(() => {}); assert.match(told.at(-1).message, /^DELETE has no outer WHERE/u); assert.deepEqual(sent().splice(0), []);
  await run('rocketbrain.sql.executeHeldStatement', { resource }); assert.deepEqual([sent().splice(0), await read('select count(*) from jar'), warnings], [['delete from jar;'], ['0'], []]);
});

test('without the check box nothing is held back', async t => {
  const { execute, sent } = await consoleOf(t, { settings: { warnUnsafeQueries: false } }); await execute('create table jar (id integer);'); await execute('delete from jar;'); assert.equal(sent().at(-1), 'delete from jar;');
});

test('the comment before a statement is the title of its result', () => {
  const { isQuietBefore, titleBefore } = require('../src/db/statement-comments'), title = text => titleBefore(text, text.search(/(?:select|delete) /u));
  for (const [text, wanted] of [['/* Books */ select 1', 'Books'], ['-- Books\nselect 1', 'Books'], ['# Books of today \r\nselect 1', 'Books of today'], ['/*\n * Books\n * and shelves\n */\nselect 1', 'Books'], ['-- one\n-- two\nselect 1', 'two'], ['-- Books\n-- noinspection SqlResolve\nselect 1', 'Books'],
    ['-- Books\n\nselect 1', undefined], ['-- ------\nselect 1', undefined], ['select 1', undefined], ['update x set a = 1;\nselect 1', undefined], ['/*+ full(b) */ select 1', undefined], [`-- ${'x'.repeat(200)}\nselect 1`, 'x'.repeat(80)], ['-- a\tb\nselect 1', 'a b']]) assert.equal(title(text), wanted, text);
  const quiet = text => isQuietBefore(text, text.search(/delete /u), 'SqlWithoutWhere');
  for (const [text, wanted] of [['-- noinspection SqlWithoutWhere\ndelete from a', true], ['-- noinspection SqlResolve, SqlWithoutWhere\n-- more\n\ndelete from a', true], ['-- noinspection ALL\ndelete from a', true], ['-- noinspection SqlWithoutWhereForFile\n\nselect 1;\ndelete from a', true],
    ['-- noinspection SqlResolve\ndelete from a', false], ['-- noinspection SqlWithoutWhere\nselect 1;\ndelete from a', false], ['select 1;\n-- noinspection SqlWithoutWhereForFile\nselect 2;\ndelete from a', false]]) assert.equal(quiet(text), wanted, text);
});
