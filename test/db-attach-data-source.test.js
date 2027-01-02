'use strict';

// Attach Data Source on an SQL file of the Files window in DataGrip mode (docs/desktop-04120-attach-data-source.md).

const assert = require('node:assert/strict');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { randomUUID } = require('node:crypto');
const { registerDatabaseWorkbench } = require('../src/database-workbench');
const { registerAttachDataSource, placedSources, toolbarRows, attachRows, fittingSources, enginesOfDialect, enginesOfEngine, COMMAND, ALL } = require('../src/db/attach-data-source-vscode');
const { workstation } = require('./sql-file-profiles-host');

class Tree { refresh() {} dispose() {} }
const spec = name => {
  const line = fs.readFileSync(path.join(__dirname, '../desktop/workbench/rocketbrainTitlebarMenu.ts'), 'utf8').split('\n').find(text => text.startsWith(`export const ${name}`));
  return JSON.parse(line.slice(line.indexOf(' = [') + 3).replace(/;\s*$/u, ''));
};

test('Attach Data Source stands on SQL files of Files, after More Run/Debug between two lines', () => {
  const items = spec('datagripContextMenuSpec').find(item => item.place === 'files-file').items;
  const at = items.findIndex(row => row.t === 'Attach Data Source');
  assert.deepEqual(items[at], { t: 'Attach Data Source', c: COMMAND, w: 'rocketbrain.files.sqlFile' });
  assert.equal(items[at - 2].t, 'More Run/Debug');
  assert.equal(items[at - 1], '-');
  assert.equal(items[at + 1], '-');
  assert.equal(items[at + 2].t, 'Open in Right Split');
  const command = JSON.parse(fs.readFileSync(path.join(__dirname, '../package.json'), 'utf8')).contributes.commands.find(row => row.command === COMMAND);
  assert.equal(command?.title, 'Attach Data Source');
});

// Since 0.415.0 the rows above All are the data sources that fit the file's dialect, not the one in focus
// (docs/desktop-04150-attached-file-toolbar.md).
test('Data Sources shows the data sources that fit the dialect of the file, then All with every data source under a line', () => {
  const sources = [{ id: 'b', name: 'second.sqlite', engine: 'sqlite' }, { id: 'a', name: 'maria', engine: 'mariadb' }, { id: 'c', name: 'shop', engine: 'mysql' }];
  assert.deepEqual(attachRows(sources, fittingSources(sources, enginesOfDialect('MySQL'))), [{ id: 'source:a', label: 'maria', icon: 'database' },
    { id: 'source:c', label: 'shop', icon: 'database' },
    { id: ALL, label: 'All', separator: true, rows: [{ id: 'source:b', label: 'second.sqlite', icon: 'database' }, { id: 'source:a', label: 'maria', icon: 'database' },
      { id: 'source:c', label: 'shop', icon: 'database' }] }]);
  assert.deepEqual(fittingSources(sources, enginesOfDialect('SQLite')).map(row => row.name), ['second.sqlite']);
  assert.deepEqual(fittingSources(sources, enginesOfDialect('MariaDB')).map(row => row.name), ['maria', 'shop']);
  assert.deepEqual(fittingSources(sources, enginesOfEngine('sqlite'), { id: 'B' }), [], 'the data source the file is on is left out');
  for (const id of [undefined, 'GenericSQL', 'Snowflake', 'toString']) assert.equal(enginesOfDialect(id), undefined, String(id));
  assert.deepEqual(attachRows(sources, []).map(row => row.label), ['All']);
  assert.equal(attachRows(sources, []).at(-1).separator, undefined, 'no line when All stands alone');
});

test('the chosen data source is attached to the SQL file of the row; an empty choice or another file attaches nothing', async t => {
  const routes = new Map(), errors = [], asked = [], attached = [];
  let answer;
  const vscode = { workspace: { isTrusted: true }, window: { showErrorMessage: async message => { errors.push(message); } },
    commands: { registerCommand: (id, run) => { routes.set(id, run); return { dispose() {} }; },
      executeCommand: async (id, request) => { asked.push([id, request]); return answer; } } };
  const sources = [{ id: 'b', name: 'second.sqlite', engine: 'sqlite' }, { id: 'a', name: 'maria', engine: 'mariadb' }];
  let mode = 'datagrip', refreshed = 0;
  const made = registerAttachDataSource(vscode, { getMode: () => mode, sources: () => sources, fileDialect: uri => /\/notes\.(?:sql|pks)$/u.test(uri.path) ? 'MySQL' : undefined,
    database: { attachSqlFile: async (uri, source) => { attached.push([uri.path, source]); return { state: 'attached' }; } }, refresh: () => refreshed++ });
  t.after(() => made.dispose());
  const row = name => ({ resourceUri: { scheme: 'file', path: `/d:/work/${name}`, fsPath: `d:\\work\\${name}` } });
  answer = 'source:b';
  assert.deepEqual(await routes.get(COMMAND)(row('notes.sql')), { state: 'attached' });
  assert.deepEqual(asked[0], ['rocketbrain.desktop.newListPopup', { title: 'Data Sources', width: 251, rows: attachRows(sources, [sources[1]]) }]);
  assert.deepEqual(attached, [['/d:/work/notes.sql', { id: 'b', name: 'second.sqlite' }]]);
  assert.equal(refreshed, 1);
  assert.deepEqual(await routes.get(COMMAND)(row('notes.pks')), { state: 'attached' }, 'a package of Oracle is an SQL file as well'); assert.deepEqual(attached.pop(), ['/d:/work/notes.pks', { id: 'b', name: 'second.sqlite' }]);
  answer = undefined;
  assert.equal(await routes.get(COMMAND)(row('notes.sql')), undefined);
  await routes.get(COMMAND)(row('.gitignore'));
  mode = 'intellij';
  await routes.get(COMMAND)(row('notes.sql'));
  assert.equal(attached.length, 1);
  assert.deepEqual(errors, ['Attach Data Source: Select an SQL file in Files.', 'Attach Data Source: Attach Data Source is a DataGrip mode action.']);
});

test('one data source is attached to all chosen SQL files, and only one that fits each of them stands first', async t => {
  const routes = new Map(), errors = [], asked = [], attached = [], row = name => ({ resourceUri: { scheme: 'file', path: `/d:/work/${name}`, fsPath: `d:\\work\\${name}` } });
  const vscode = { workspace: { isTrusted: true }, window: { showErrorMessage: async message => { errors.push(message); } },
    commands: { registerCommand: (id, run) => { routes.set(id, run); return { dispose() {} }; }, executeCommand: async (id, request) => { asked.push(request.rows.map(item => item.label)); return 'source:b'; } } };
  const rows = [row('lite.sql'), row('any.sql')], made = registerAttachDataSource(vscode, { getMode: () => 'datagrip', sources: () => [{ id: 'b', name: 'second.sqlite', engine: 'sqlite' }, { id: 'a', name: 'maria', engine: 'mariadb' }],
    fileDialect: uri => ({ 'lite.sql': 'SQLite', 'my.sql': 'MySQL' })[uri.path.split('/').at(-1)], filesSelection: () => rows, database: { attachSqlFile: async uri => { attached.push(uri.path); return { state: 'attached' }; } } });
  t.after(() => made.dispose());
  await routes.get(COMMAND)(rows[1]); assert.deepEqual([attached.splice(0), asked.at(-1)], [['/d:/work/lite.sql', '/d:/work/any.sql'], asked.at(-1)]); assert.equal(asked.at(-1)[0], 'second.sqlite');
  await routes.get(COMMAND)(row('other.sql')); assert.deepEqual(attached.splice(0), ['/d:/work/other.sql'], 'the menu of a row that is not chosen');
  rows[1] = row('my.sql'); await routes.get(COMMAND)(); assert.deepEqual([attached.splice(0).length, asked.at(-1)], [2, ['All']], 'none fits both');
  rows[1] = row('notes.txt'); await routes.get(COMMAND)(); assert.deepEqual([attached, errors], [[], ['Attach Data Source: Select an SQL file in Files.']]);
});

test('an attached SQL file names its data source and opens a session of it as a console does; another data source closes that session', async t => {
  const folder = await fsp.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-attach-'));
  t.after(() => fsp.rm(folder, { recursive: true, force: true }));
  const file = path.join(folder, 'notes.sql');
  await fsp.writeFile(file, 'select 2;\n');
  const shell = workstation(folder, new Map());
  shell.vscode.window.createStatusBarItem = () => ({ show() {}, hide() {}, dispose() {} });
  const api = await registerDatabaseWorkbench(shell.context, shell.vscode, Tree, Tree, undefined, undefined, { sampleData: false });
  t.after(() => api.dispose());
  const [first, second] = [randomUUID(), randomUUID()];
  api.attachConsoleConnector({ available: id => [first, second].includes(id), dialect: () => 'sqlite', catalogKey: () => undefined,
    catalog: async () => ({}), connect: async () => undefined });
  const uri = shell.vscode.Uri.file(file);
  await assert.rejects(api.attachSqlFile(shell.vscode.Uri.file(path.join(folder, 'notes.txt')), { id: first, name: 'one.sqlite' }), /SQL file/);
  await assert.rejects(api.attachSqlFile(uri, { id: randomUUID(), name: 'gone' }), /saved data source/);
  assert.deepEqual(await api.attachSqlFile(uri, { id: first, name: 'one.sqlite' }), { state: 'attached', uri: uri.toString(), profileId: first });
  const document = await shell.vscode.workspace.openTextDocument(uri);
  assert.equal(api.isProfileSql(document), true);
  assert.deepEqual(api.describeEditorFile(uri), { kind: 'query', profileId: first, label: 'one.sqlite', fileName: 'notes.sql', database: '' });

  const closed = [];
  const source = (id, name) => ({ profile: { id, name }, label: name, endpoint: 'file', routeKey: `sqlite:${id}`, dialect: 'sqlite',
    createService: () => ({ openSession: async () => ({ database: 'main' }), dispose: async () => { closed.push(name); },
      getSessionState: () => ({ connected: true, database: 'main', connectionId: 1, readOnly: false, autocommit: true, inTransaction: false,
        outcomeUnknown: false, needsReconnect: false }) }) });
  await assert.rejects(api.openLiveConsole(source(second, 'two.sqlite'), { fileUri: uri.toString(), shown: true }), 'a session of another data source is refused');
  // Two at once: one is the session of the file, and the other ends at once instead of taking its place.
  const [opened, late] = await Promise.allSettled([api.openLiveConsole(source(first, 'one.sqlite'), { fileUri: uri.toString(), shown: true }), api.openLiveConsole(source(first, 'late'), { fileUri: uri.toString(), shown: true })]).then(made => [made[0].value, made[1]]);
  assert.match(late.reason.message, /already has a live session/u); assert.deepEqual(closed.splice(0), ['late']);
  assert.equal(opened.uri, uri.toString());
  assert.equal(api.describeEditorFile(uri).database, 'main');
  assert.deepEqual(await api.attachSqlFile(uri, { id: first, name: 'one.sqlite' }), { state: 'attached', uri: uri.toString(), profileId: first }, 'the same data source again changes nothing');
  assert.deepEqual(closed, []);
  assert.deepEqual(await api.attachSqlFile(uri, { id: second, name: 'two.sqlite' }), { state: 'attached', uri: uri.toString(), profileId: second });
  assert.deepEqual(closed, ['one.sqlite']);
  assert.deepEqual(api.describeEditorFile(uri), { kind: 'query', profileId: second, label: 'two.sqlite', fileName: 'notes.sql', database: '' });
  assert.deepEqual(shell.errors, []);
});

test('the lists follow Database Explorer, with the sources of a folder under a line behind the others', () => {
  const source = (id, engine = 'postgresql') => ({ id, name: `${id}.pg`, engine }), listed = [{ id: 'two', folder: '' }, { id: 'one', folder: '' }, { id: 'in', folder: 'Shelves' }, { id: 'far', folder: 'Yard' }];
  const placed = placedSources([source('far'), source('IN'), source('new'), source('one'), source('two', 'mysql')], listed), marked = rows => rows.map(row => `${row.separator ? '— ' : ''}${row.label}`);
  assert.deepEqual(placed.map(item => item.id), ['two', 'one', 'new', 'IN', 'far']);
  const rows = toolbarRows(placed, fittingSources(placed, ['postgresql']), true); assert.deepEqual(marked(rows), ['Detach Data Source', 'one.pg', 'new.pg', '— IN.pg', '— far.pg', '— All']); assert.deepEqual(marked(rows.at(-1).rows), ['two.pg', 'one.pg', 'new.pg', '— IN.pg', '— far.pg']);
  assert.deepEqual(marked(attachRows(placed.slice(3), [])[0].rows), ['IN.pg', '— far.pg'], 'no line at the top');
  assert.deepEqual(placedSources([source('a'), source('b')]), [source('a'), source('b')], 'before the explorer was shown');
});
