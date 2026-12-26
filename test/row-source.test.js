'use strict';

// A row of Database Explorer is answered by its own data source (src/db/row-source.js): Find Usages, Full-text Search, the bookmarks and New Query
// Console, asked with the real tree and the real database workbench. Two servers have tables of the same names. Only what a server answers is a stand-in.

const assert = require('node:assert/strict');
const fs = require('node:fs/promises'), os = require('node:os'), path = require('node:path');
const { randomUUID } = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { test } = require('node:test');
const { registerDatabaseWorkbench } = require('../src/database-workbench');
const { ProjectTree } = require('../src/project-tree');
const { SchemaTree } = require('../src/db/database-explorer-tree');
const { MysqlService } = require('../src/db/mysql');
const { identifyConnection } = require('../src/db/connection-security');
const { createProfileTree } = require('../src/db/profile-session-view');
const { createSqliteProfileTree } = require('../src/db/sqlite-profile-tree');
const { createLiveConsoles } = require('../src/db/live/live-consoles');
const { registerDataGripFiles } = require('../src/db/datagrip-files-vscode');
const { registerFullTextSearch } = require('../src/db/full-text-search-vscode');
const { registerSqlUsages } = require('../src/db/sql-usages-vscode');
const { rowSource } = require('../src/db/row-source');
const { upwards } = require('../src/db/tree-place');
const { KEY, registerTreeKeys } = require('../src/db/tree-keys-vscode');
const { workstation } = require('./sql-file-profiles-host');

const NOWHERE = 'rocketbrain.desktop.editorHint', WINDOW = 'rocketbrain.desktop.findUsagesWindow', TOGGLE = 'rocketbrain.bookmarks.toggleResource';
const crate = { name: 'crate', kind: 'table', columns: [{ name: 'id', type: 'int', primaryKey: true, nullable: false }, { name: 'label', type: 'varchar(40)', nullable: true }], indexes: [], foreignKeys: [], checks: [] };
/** What both servers say of their schema `shop`, and each statement of a full-text search with the port of the server that got it. */
const catalog = () => ({ dialect: 'mysql', serverVersion: '8.4.0', sqlMode: '', database: 'shop', loadedAt: '2026-01-01T00:00:00.000Z', tables: [structuredClone(crate)], views: [], triggers: [] });
const searched = [];
MysqlService.prototype.connectMetadata = async () => {}; MysqlService.prototype.metadata = async () => catalog();
MysqlService.prototype.searchRows = async function (statements, { each }) { statements.forEach((sql, at) => { searched.push([this._options.port, sql]); each(at, { rows: [[1, 'a']], truncated: false }); }); };

async function explorer(t) {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-row-source-')), shell = workstation(folder, new Map()), { vscode } = shell, calls = [], view = { visible: true, activeItem: undefined, selection: [] };
  const nothing = own => new Proxy(own ?? {}, { get: (target, key) => key in target ? target[key] : key === 'then' || typeof key === 'symbol' ? undefined : () => ({ dispose() {} }) });
  const quiet = part => new Proxy(part, { get: (target, key) => key in target ? target[key] : typeof key === 'string' && /^(?:on|register|create)[A-Z]/u.test(key) ? () => nothing() : undefined });
  shell.context.extensionUri = vscode.Uri.file(folder);
  vscode.Uri.joinPath = (root, ...parts) => vscode.Uri.file(path.join(root.fsPath, ...parts));
  vscode.window.createStatusBarItem = () => nothing(); vscode.window.createTreeView = id => id === 'rocketbrain.databases' ? nothing(view) : nothing();
  vscode.window.withProgress = (_, run) => run({ report() {} }, { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) });
  const execute = vscode.commands.executeCommand.bind(vscode.commands);
  vscode.commands.executeCommand = async (id, ...args) => { if (!/^(?:rocketbrain\.(?:desktop|bookmarks|connections)\.|setContext)/u.test(id)) return execute(id, ...args); calls.push([id, ...args]); return undefined; };
  Object.assign(vscode, { workspace: quiet(vscode.workspace), window: quiet(vscode.window), languages: quiet(vscode.languages),
    TreeItem: class { constructor(label, collapsibleState) { Object.assign(this, { label, collapsibleState }); } }, TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
    ThemeIcon: class { constructor(id) { this.id = id; } }, ThemeColor: class { constructor(id) { this.id = id; } } });

  const api = await registerDatabaseWorkbench(shell.context, vscode, ProjectTree, SchemaTree, undefined, undefined, { desktop: true, sampleData: false, datasetWorkflows: false });

  // Two servers and a file, saved as data sources. The first server stands in a folder.
  const saved = ['lamps', 'crates'].map((name, at) => ({ id: randomUUID(), revision: 'r1', scope: 'project', profile: { name, group: at ? '' : 'home', color: 'none', host: '127.0.0.1', port: 3401 + at, user: 'tester', database: 'shop', tls: { mode: 'off' } } }));
  for (const row of saved) row.profile.id = row.id;
  const file = path.join(folder, 'kept.sqlite'), kept = { id: randomUUID(), revision: 'r1', profile: { name: 'kept', file } }, db = new DatabaseSync(file);
  db.exec('create table crate(id integer primary key, label text)'); db.close();
  const sqliteAdapter = { list: () => [kept] }, changes = new vscode.EventEmitter();
  api.attachSavedConnectionTree(createProfileTree(vscode, { changes: changes.event, listProfiles: () => saved, activeProfile: api.activeConnectionProfile, listSessions: () => [] }));
  api.attachSqliteSource(createSqliteProfileTree(vscode, { adapter: sqliteAdapter, options: api.explorerViewOptions.read }));
  const liveConsoles = createLiveConsoles({ execute: async () => {}, database: api, sqliteAdapter }), dbConnections = { list: () => saved, liveConsoles, onDidChange: changes.event }, live = () => liveConsoles;
  const drops = [registerSqlUsages(vscode, { context: { globalState: { get: () => undefined, update: async () => {} } }, database: api, live }),
    registerTreeKeys(vscode, { database: api, dbConnections, treeObjects: {}, definitions: {} })];
  const fullText = registerFullTextSearch(vscode, { context: { globalState: { get: () => undefined, update: async () => {} } }, database: api, live, definition: async () => undefined, nameOf: id => saved.find(row => row.id === id)?.profile.name });
  const files = registerDataGripFiles(shell.context, vscode, { database: api, dbConnections });
  t.after(async () => { for (const drop of [...drops, fullText, files]) drop.dispose(); await api.dispose(); await fs.rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });

  /** The row that is reached through the labels of `names`, opened one after the other. */
  async function row(...names) {
    let found, rows = await api.databaseExplorerChildren();
    for (const name of names) { found = rows.find(item => (item.label?.label ?? item.label) === name); assert.ok(found, `${name} among ${rows.map(item => item.label)}`); rows = await api.databaseExplorerChildren(found) ?? []; }
    return found;
  }
  const messages = () => shell.errors.splice(0), take = id => { const found = calls.filter(call => call[0] === id); calls.length = 0; return found; };
  return { api, vscode, view, saved, kept, row, fullText, files, liveConsoles, messages, take, run: (id, ...args) => vscode.commands.executeCommand(id, ...args),
    choose(item) { view.activeItem = item; view.selection = item ? [item] : []; },
    connect: ({ id, profile }) => api.connectMysql(identifyConnection({ host: profile.host, port: profile.port, user: profile.user, password: '', database: profile.database }, { ...profile, id })) };
}
const missing = name => `${name} is not connected in Database Explorer. Connect it there first.`;

test('every row below a data source names it, and a folder of data sources names none', async t => {
  const h = await explorer(t), [lamps, crates] = h.saved;
  await h.connect(lamps);
  const column = await h.row('home', 'lamps', 'shop', 'tables', 'crate', 'columns', 'label');
  for (const at of upwards(column)) assert.deepEqual([rowSource(at)?.id, rowSource(at)?.name], at.folderPath || at.kind === 'group' ? [undefined, undefined] : [lamps.id, 'lamps'], at.kind);
  assert.equal(rowSource(await h.row('home')), undefined);
  assert.equal(rowSource(await h.row('crates')).id, crates.id); assert.equal(rowSource(await h.row('kept', 'main', 'tables', 'crate')).id, h.kept.id);
  assert.equal(rowSource(undefined), undefined);
  // So do the rows of every other engine, whatever stands in its name.
  for (const kind of [...h.liveConsoles.kinds, 'duckdb-profile', 'dynamodb-local-profile', 'workspace-profile']) {
    const row = { kind, label: 'cellar', profileId: 'one' }; assert.deepEqual(rowSource({ kind: 'source-schema', label: 'main', parent: row }), { id: 'one', name: 'cellar', row }, kind);
  }
});

test('Find Usages of a row reads the source of the row, and says so when another one is connected', async t => {
  const h = await explorer(t), [lamps, crates] = h.saved, names = ['shop', 'tables', 'crate'];
  (await h.vscode.workspace.openTextDocument(await h.files.newConsole({ profileId: lamps.id }))).text = 'select label from crate;\n';
  await h.connect(lamps);
  const table = await h.row('home', 'lamps', ...names), column = await h.row('home', 'lamps', ...names, 'columns', 'label'), usages = async row => { await h.run('rocketbrain.sql.findUsages', row); return h.take(WINDOW).map(([, shown]) => [shown.title, shown.detail, shown.places.length]); };
  assert.deepEqual([await usages(table), await usages(column)], [[['shop.crate in Project Files', 'shop [lamps]', 1]], [['shop.crate.label in Project Files', 'shop.crate [lamps]', 1]]]);

  await h.connect(crates);
  for (const row of [table, column]) for (const command of ['findUsages', 'showUsages', 'findUsages.settings']) {
    await h.run(`rocketbrain.sql.${command}`, row);
    assert.deepEqual([h.messages(), h.take(WINDOW)], [[`Find Usages: ${missing('lamps')}`], []], command);
  }
  // The same table of the connected server has no usage: the console belongs to the other one.
  await h.run('rocketbrain.sql.findUsages', await h.row('crates', ...names));
  assert.deepEqual([h.messages(), h.take('rocketbrain.desktop.findNothing').length], [[], 1]);
  // A file reads itself, whatever is connected.
  await h.run('rocketbrain.sql.findUsages.settings', await h.row('kept', 'main', 'tables', 'crate'));
  assert.deepEqual([h.messages(), h.take('rocketbrain.desktop.projectItemDialog').map(([, form]) => form.subject.name)], [[], ['crate']]);
  // A source that is only shown here, such as a DuckDB file, has no answer rather than the one of the server.
  const duck = { kind: 'duckdb-profile', label: 'pond', profileId: randomUUID() }, main = { kind: 'source-schema', label: 'main', parent: duck };
  await h.run('rocketbrain.sql.findUsages', { kind: 'duckdb-object', label: 'crate', objectTarget: { object: { schema: 'main', name: 'crate', kind: 'table' } }, parent: main });
  assert.deepEqual([h.messages(), h.take(NOWHERE).length], [[], 1]);
});

test('Find Usages does not take a table of another schema for the one with its name in the connected schema', async t => {
  const h = await explorer(t), [lamps] = h.saved;
  await h.connect(lamps);
  h.api.attachSchemaCatalog({ onDidChange: () => ({ dispose() {} }), selection: () => ({ schemas: ['shop', 'shop_test'] }), visibleSchemas: async () => ({ names: ['shop', 'shop_test'], kinds: [{ kind: 'table', label: 'Tables' }] }), list: async () => ({ items: [{ name: 'crate', kind: 'table' }] }), currentOffer: () => undefined });
  const other = await h.row('home', 'lamps', 'shop_test', 'tables', 'crate'); assert.deepEqual([other.kind, other.schemaName], ['catalogObject', 'shop_test']);
  h.take(NOWHERE);
  await h.run('rocketbrain.sql.findUsages.settings', other);
  assert.deepEqual([h.messages(), h.take(NOWHERE).length], [[], 1]);
  await h.run('rocketbrain.sql.findUsages.settings', await h.row('home', 'lamps', 'shop', 'tables', 'crate'));
  assert.equal(h.take('rocketbrain.desktop.projectItemDialog').length, 1);
});

test('Full-text Search asks the server of the chosen rows, and no other one after a change of the connection', async t => {
  const h = await explorer(t), [lamps, crates] = h.saved, request = (facts, picked = facts.chosen) => ({ token: facts.token, picked, text: 'a', mode: 'contains', columns: 'all', limit: 10 });
  await h.connect(lamps);
  const table = await h.row('home', 'lamps', 'shop', 'tables', 'crate'); h.choose(table);
  const facts = await h.fullText.start();
  assert.deepEqual([facts.sources.map(({ id, name, schemas }) => [id, name, schemas]), facts.chosen], [[[lamps.id, 'lamps', [{ name: 'shop', tables: [{ name: 'crate', kind: 'table' }] }]]], [{ source: lamps.id }]]);
  assert.deepEqual(await h.fullText.search(request(facts)), { found: 1 });
  assert.deepEqual(searched.splice(0).map(([port]) => port), [lamps.profile.port]);
  const [[, shown]] = h.take(WINDOW), { command, args } = shown.places[0].table; assert.equal(shown.places[0].table.source, 'lamps');

  await h.connect(crates);
  // The rows of the window, its results and Rerun all belong to the first server.
  for (const ask of [() => h.fullText.start(), () => h.fullText.start(table), () => h.fullText.start(undefined, true), () => h.fullText.search(request(facts)), () => h.run(shown.again, { id: shown.id }), () => h.run(command, ...args)]) await assert.rejects(async () => ask(), { message: missing('lamps') });
  assert.deepEqual(searched, []);
  h.choose(await h.row('home', 'lamps')); await assert.rejects(h.fullText.start(), { message: missing('lamps') });
  // Rows of both: the one that is not connected is not searched under the name of the other.
  h.view.selection = [await h.row('crates', 'shop'), table]; await assert.rejects(h.fullText.start(), { message: missing('lamps') });
  h.choose(await h.row('crates')); const second = await h.fullText.start(); assert.deepEqual(second.sources.map(item => [item.id, item.name]), [[crates.id, 'crates']]);
  await h.fullText.search(request(second)); assert.deepEqual(searched.splice(0).map(([port]) => port), [crates.profile.port]);
});

test('Full-text Search keeps to the source of the file in front and of the row whose menu was used', async t => {
  const h = await explorer(t), [lamps, crates] = h.saved, open = async id => { await h.vscode.window.showTextDocument(await h.vscode.workspace.openTextDocument(await h.files.newConsole({ profileId: id }))); };
  await h.connect(crates); h.choose(undefined);
  await open(lamps.id); await assert.rejects(h.fullText.start(), { message: missing('lamps') });
  await open(crates.id); assert.deepEqual((await h.fullText.start()).chosen, [{ source: crates.id }]);
  await open(h.kept.id); assert.deepEqual((await h.fullText.start()).chosen, [{ source: h.kept.id }]);
  // A source it cannot read is named when it is the one that was asked for. With a file in front the file counts.
  const duck = { kind: 'duckdb-profile', label: 'pond', profileId: randomUUID() }, unfit = { message: 'Full-text Search is not available for pond.' };
  await assert.rejects(h.fullText.start(duck), unfit);
  h.choose(duck); assert.deepEqual((await h.fullText.start()).chosen, [{ source: h.kept.id }]);
  h.vscode.window.activeTextEditor = undefined; await assert.rejects(h.fullText.start(), unfit);
  // Without a row and a file the one connected source is searched, as before.
  h.choose(undefined); assert.deepEqual((await h.fullText.start()).chosen, [{ source: crates.id }]);
});

const SEARCH = 'rocketbrain.db.searchRows', SEARCHED = 'rocketbrain.desktop.fullTextSearchWindow';
test('Full-text Search from a console or a grid asks its source, whatever row is chosen in Database Explorer', async t => {
  const h = await explorer(t), [lamps, crates] = h.saved, opened = () => h.take(SEARCHED).map(([, { sources }]) => sources.map(source => source.name)), show = async id => { await h.vscode.window.showTextDocument(await h.vscode.workspace.openTextDocument(await h.files.newConsole({ profileId: id }))); };
  await h.connect(lamps); h.choose(await h.row('crates')); h.take(SEARCHED);
  await show(lamps.id); await h.run(SEARCH, 'editor'); assert.deepEqual([h.messages(), opened()], [[], [['lamps']]]);
  // A page with a grid is no text editor: the one connected source is meant.
  h.vscode.window.activeTextEditor = undefined; await h.run(SEARCH, 'editor'); assert.deepEqual([h.messages(), opened()], [[], [['lamps']]]);
  // The key in the tree and its menu mean the row.
  for (const target of [undefined, h.view.activeItem]) await assert.rejects(h.run(SEARCH, target), { message: missing('crates') });
  // Where nothing tells the source of the grid, the row is better than nothing.
  await h.api.disconnectMysql(); h.choose(await h.row('kept')); await h.run(SEARCH, 'editor'); assert.deepEqual([h.messages(), opened()], [[], [['kept']]]);
  await show(crates.id); await assert.rejects(h.run(SEARCH, 'editor'), { message: missing('crates') }); assert.deepEqual(opened(), []);
});

test('Full-text Search of a second row searches that row, and Settings of the Find window what was searched last', async t => {
  const h = await explorer(t), [lamps] = h.saved, opened = () => h.take(SEARCHED).map(([, { sources }]) => sources.map(source => source.schemas.flatMap(schema => schema.tables.map(table => table.name)).join()));
  await h.connect(lamps); const table = await h.row('home', 'lamps', 'shop', 'tables', 'crate'), other = await h.row('kept'); assert.ok(table.id && other.id); h.take(SEARCHED);
  for (const [target, tables] of [[table, 'crate'], [other, 'sqlite_master,crate'], [{ id: '1' }, 'sqlite_master,crate'], [{ again: true }, 'sqlite_master,crate'], [table, 'crate']]) {
    if (target.kind) h.choose(target); await h.run(SEARCH, target); assert.deepEqual([h.messages(), opened()], [[], [[tables]]]);
  }
});

test('Full-text Search with a console or a file of a removed data source in front says that it was removed', async t => {
  const h = await explorer(t), [lamps, crates] = h.saved; h.api.attachConsoleConnector({ available: id => h.saved.some(row => row.id === id), dialect: () => undefined, catalog: async () => undefined, columnsOf: async () => new Map(), connect: async () => false });
  await h.connect(lamps); h.choose(undefined);
  await h.vscode.window.showTextDocument(await h.vscode.workspace.openTextDocument(await h.files.newConsole({ profileId: crates.id })));
  await assert.rejects(h.fullText.start(), { message: missing('crates') });
  h.saved.pop(); await assert.rejects(h.fullText.start(), { message: 'The data source of this console was removed.' });
  const file = h.vscode.Uri.file(path.join(path.dirname(h.kept.profile.file), 'report.sql')); await fs.writeFile(file.fsPath, 'select 1;\n');
  await h.api.attachSqlFile(file, { id: lamps.id, name: 'lamps' }); await h.vscode.window.showTextDocument(await h.vscode.workspace.openTextDocument(file));
  assert.deepEqual((await h.fullText.start()).chosen, [{ source: lamps.id }]);
  h.saved.pop(); await assert.rejects(h.fullText.start(), { message: 'The data source of this SQL file was removed.' });
});

test('a bookmark of a row keeps its source and opens nothing on another server', async t => {
  const h = await explorer(t), [lamps, crates] = h.saved, table = 'crate';
  await h.connect(lamps);
  const row = await h.row('home', 'lamps', 'shop', 'tables', table);
  await h.connect(crates);
  h.choose(row); await h.run(KEY + 'bookmark');
  const [[, { databaseRow: mark }]] = h.take(TOGGLE); assert.deepEqual([mark.source, mark.sourceName, mark.schema, mark.name], [lamps.id, 'lamps', 'shop', table]);
  const opened = []; h.api.openMysqlObjectData = async object => { opened.push(object); };
  await h.run(KEY + 'openBookmark', mark); assert.deepEqual([h.messages(), opened], [[missing('lamps')], []]);
  await h.run(KEY + 'openBookmark', { ...mark, source: crates.id, sourceName: 'crates' }); assert.deepEqual([h.messages(), opened], [[], [{ schema: 'shop', name: table, kind: 'table' }]]);
  h.saved.shift(); await h.run(KEY + 'openBookmark', mark); assert.deepEqual(h.messages(), ['lamps is not among the data sources any more.']);
  // The rows of a connection that is not among the saved sources stand below a row of its own. They get no bookmark of the connected one either.
  await h.connect({ id: randomUUID(), profile: { ...lamps.profile, name: 'guest' } }); const guest = await h.row('guest · shop', 'shop', 'tables', table);
  await h.connect(crates); h.choose(guest); await h.run(KEY + 'bookmark'); assert.deepEqual([h.messages(), h.take(TOGGLE)], [['This data source was removed or changed. Refresh Database Explorer.'], []]);
});

test('New Query Console belongs to the source above the chosen row, whichever is connected', async t => {
  const h = await explorer(t), [lamps, crates] = h.saved, focused = row => { h.choose(row); return h.files.sourceInFocus()?.name; };
  await h.connect(lamps);
  const rows = [await h.row('home', 'lamps', 'shop'), await h.row('home', 'lamps', 'shop', 'tables', 'crate', 'columns', 'label')];
  await h.connect(crates);
  for (const row of [...rows, await h.row('home', 'lamps')]) assert.equal(focused(row), 'lamps', row.kind);
  assert.equal(focused(await h.row('crates', 'shop')), 'crates'); assert.equal(focused(await h.row('kept', 'main', 'tables')), 'kept');
  // A DuckDB source has no console of this kind, so the connected server does not stand in for it, also not for a row inside it.
  const duck = { kind: 'duckdb-profile', label: 'pond', profileId: randomUUID() };
  assert.equal(focused(duck), undefined); assert.equal(focused({ kind: 'source-schema', label: 'main', parent: duck }), undefined);
  assert.equal(focused(await h.row('home')), 'crates', 'a folder leaves it to the connected source');
});
