'use strict';

// What a console offers before anything is connected: the contents that were read the last time (src/db/source-contents.js), and for what the
// store does not have the older files of names (keptStructures in src/db/sql-suggest-vscode.js). The store is the real one with a folder on the
// disk, and what it holds was read by the real reader from rows as a server gives them.

const assert = require('node:assert/strict');
const fs = require('node:fs/promises'), os = require('node:os'), path = require('node:path');
const { randomUUID } = require('node:crypto');
const { test } = require('node:test');
const { registerDatabaseWorkbench } = require('../src/database-workbench');
const { identifyConnection } = require('../src/db/connection-security');
const { attachCheckMetadata, readMetadata } = require('../src/db/metadata');
const { createManagedConsoleFiles } = require('../src/db/managed-console-files');
const { createSourceContents, targetOf } = require('../src/db/source-contents');
const { suggestSql } = require('../src/db/sql-suggest');
const { keptStructures, registerSqlSuggestions } = require('../src/db/sql-suggest-vscode');
const { registerSQLAnalysis } = require('../src/db/sql-vscode');
const { schemaServer } = require('./helpers/schema-server');
const { workstation } = require('./sql-file-profiles-host');

const pause = time => new Promise(resolve => { setTimeout(resolve, time); });
const profileOf = (more = {}) => ({ id: randomUUID(), name: 'orchard', group: '', color: 'none', host: '127.0.0.1', port: 3306, user: 'app', database: 'orchard', provider: 'mariadb', tls: { mode: 'disabled' }, ssh: null, ...more });
const placeOf = profile => ({ id: profile.id, target: targetOf(profile) });

/** The rows of INFORMATION_SCHEMA by the name of its table. `tables`: { name: { column: type } }, the first column is the key; `keys`: [table, column, other table, its column]. */
function rowsOf(database, tables, keys = []) {
  return { TABLES: Object.keys(tables).map(name => [name, 'BASE TABLE', 'InnoDB', 'utf8mb4_general_ci', '']),
    COLUMNS: Object.entries(tables).flatMap(([table, columns]) => Object.entries(columns).map(([name, type], at) => [table, name, type, 'NO', null, at ? '' : 'PRI', '', at + 1, '', null, null])),
    KEY_COLUMN_USAGE: keys.map(([table, column, other, own]) => [table, `fk_${column}`, column, 1, database, other, own]) };
}
const areaOf = sql => /information_schema\.(\w+)/u.exec(sql)?.[1];
/** A schema as MysqlService.metadata reads it. */
async function schema(database, tables, keys) {
  const rows = rowsOf(database, tables, keys), query = async sql => ({ rows: rows[areaOf(sql)] ?? [] }), catalog = await readMetadata(query, database, 1, undefined, { exactScope: true });
  return attachCheckMetadata(query, Object.assign(catalog, { dialect: 'mariadb', serverVersion: '11.4.2-MariaDB', sqlMode: ['STRICT_TRANS_TABLES'], tableNameCaseSensitive: false, semanticContextObserved: true }));
}
const ORCHARD = ['orchard', { trees: { id: 'int(11)', planted: 'date', row_id: 'int(11)' }, rows: { id: 'int(11)', label: 'varchar(40)' } }, [['trees', 'row_id', 'rows', 'id']]], orchard = () => schema(...ORCHARD);
const frozen = value => { if (value && typeof value === 'object' && !Object.isFrozen(value)) { Object.freeze(value); Object.values(value).forEach(frozen); } return value; };

async function folderOf(t) { const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-kept-completion-')); t.after(() => fs.rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })); return folder; }
/** A window that read these schemas of a source and was closed again: { schema: catalog }. */
async function readBefore(root, profile, schemas) { const contents = createSourceContents({ root }); for (const [name, catalog] of Object.entries(schemas)) await contents.put(placeOf(profile), name, catalog, contents.begin()); await contents.dispose(); }

/** The files of the older kind, in a folder on the disk as the editor has it. */
function structuresIn(folder, options) {
  const uri = file => ({ fsPath: file }), vscode = { Uri: { joinPath: (root, name) => uri(path.join(root.fsPath, name)) }, workspace: { fs: { readFile: ({ fsPath }) => fs.readFile(fsPath), writeFile: ({ fsPath }, bytes) => fs.writeFile(fsPath, bytes), createDirectory: ({ fsPath }) => fs.mkdir(fsPath, { recursive: true }), delete: ({ fsPath }) => fs.rm(fsPath) } } };
  const own = path.join(folder, 'sql-structures'); return Object.assign(keptStructures(vscode, uri(own), options), { files: () => fs.readdir(own).catch(() => []) });
}
const names = catalog => catalog?.tables.map(item => item.name);

test('the offline list retains user types, sequences and table macros without storing their definitions', async t => {
  const folder = await folderOf(t), id = randomUUID();
  await structuresIn(folder).keep(id, { dialect: 'duckdb', database: 'main',
    types: [{ name: 'status', definition: 'unused' }], sequences: [{ name: 'next_id', start: 8 }],
    routines: [{ name: 'records', type: 'FUNCTION', table: true, body: 'unused' }] });
  const catalog = await structuresIn(folder).read(id);
  assert.deepEqual(catalog.types, [{ name: 'status' }]);
  assert.deepEqual(catalog.sequences, [{ name: 'next_id' }]);
  assert.deepEqual(catalog.routines, [{ name: 'records', type: 'FUNCTION', table: true }]);
  const offered = sql => suggestSql(sql, sql.length, { dialect: 'duckdb', catalog }).items.map(item => item.insert);
  assert.ok(offered('select a::st').includes('status'));
  assert.ok(offered('select * from rec').includes('records($0)'));
  assert.ok(!offered('select rec').includes('records($0)'));
});

test('the store answers for the default schema of a source, also in the next window, with its types and keys', async t => {
  const folder = await folderOf(t), root = path.join(folder, 'source-contents'), profile = profileOf(), find = id => id === profile.id ? profile : undefined;
  await structuresIn(folder).keep(profile.id, { dialect: 'mariadb', database: 'orchard', tables: [{ name: 'gone_since', columns: [] }] });
  await readBefore(root, profile, { cellar: await schema('cellar', { casks: { id: 'int(11)' } }), orchard: await orchard() });
  const contents = createSourceContents({ root }), structures = structuresIn(folder, { contents, profileOf: find }); t.after(() => contents.dispose());
  // Nobody writes into what the store hands out: it is the same object for all.
  const catalog = frozen(await structures.read(profile.id)); assert.equal(await contents.schema(placeOf(profile), 'orchard'), catalog);
  assert.deepEqual([names(catalog), catalog.dialect, catalog.database], [['trees', 'rows'], 'mariadb', 'orchard'], 'not what an older version had written, nor another schema');
  const offered = marked => suggestSql(marked.replace('|', ''), marked.indexOf('|'), { dialect: 'mariadb', catalog }).items;
  assert.deepEqual(offered('select | from trees').slice(0, 3).map(item => [item.label, item.type]), [['id', 'int(11)'], ['planted', 'date'], ['row_id', 'int(11)']]);
  assert.deepEqual(offered('select * from trees t join |').filter(item => item.kind === 'join').map(item => item.insert), ['orchard.`rows` r on t.row_id = r.id']);
  // What is read meanwhile is there at the next key, as the store is asked each time.
  await contents.put(placeOf(profile), 'orchard', await schema('orchard', { trees: { id: 'int(11)' }, tools: { id: 'int(11)' } }), contents.begin()); assert.deepEqual(names(await structures.read(profile.id)), ['trees', 'tools']);
  profile.database = 'cellar'; assert.deepEqual(names(await structures.read(profile.id)), ['casks']);
});

test('names that the store could not write are kept in the older file, until it can', async t => {
  const { rename } = fs; let isFull = false; t.mock.method(fs, 'rename', async (from, to) => { if (isFull && to.endsWith('.json.gz')) throw Object.assign(Error('no space left'), { code: 'ENOSPC' }); return rename(from, to); });
  for (const [what, options] of [['too large', { limits: { schema: 500 } }], ['a full disk', {}]]) {
    const folder = await folderOf(t), root = path.join(folder, 'source-contents'), profile = profileOf(), find = () => profile, catalog = await orchard(); isFull = !options.limits;
    await structuresIn(folder).keep(profile.id, await schema('orchard', { trees: { id: 'int(11)' } }));
    // The store has the schema in its memory, and still writes when the names are to be kept.
    const said = [], contents = createSourceContents({ root, ...options, log: line => said.push(line) }), structures = structuresIn(folder, { contents, profileOf: find });
    void contents.put(placeOf(profile), 'orchard', catalog, contents.begin()); await structures.keep(profile.id, catalog); await contents.dispose(); assert.equal(said.length, 1, what);
    const next = createSourceContents({ root }), later = structuresIn(folder, { contents: next, profileOf: find }); assert.deepEqual([names(await later.read(profile.id)), (await later.files()).length], [['trees', 'rows'], 1], what);
    isFull = false; const again = await orchard(); void next.put(placeOf(profile), 'orchard', again, next.begin()); await later.keep(profile.id, again); assert.deepEqual(await later.files(), [], 'not a second time'); await next.dispose();
  }
});

test('what the store has on the disk is not kept a second time, so a source with another host shows nothing old', async t => {
  const folder = await folderOf(t), root = path.join(folder, 'source-contents'), profile = profileOf(), find = () => profile, catalog = await orchard();
  await structuresIn(folder).keep(profile.id, catalog);
  const contents = createSourceContents({ root }), structures = structuresIn(folder, { contents, profileOf: find }); t.after(() => contents.dispose());
  // The first start with a store: only the file of the older version knows the source.
  assert.deepEqual([names(await structures.read(profile.id)), (await structures.files()).length], [['trees', 'rows'], 1]);
  const again = await orchard(); await contents.put(placeOf(profile), 'orchard', again, contents.begin()); await structures.keep(profile.id, again);
  assert.deepEqual(await structures.files(), []); assert.deepEqual(names(await structures.read(profile.id)), ['trees', 'rows']);
  profile.host = 'db.example.test'; assert.equal(await structures.read(profile.id), undefined, 'in this window'); assert.equal(await structuresIn(folder, { contents, profileOf: find }).read(profile.id), undefined, 'and in the next one');
  profile.host = '127.0.0.1'; assert.deepEqual(names(await structures.read(profile.id)), ['trees', 'rows'], 'the contents of the first host are still there');
});

test('a source that the store does not know, or cannot tell of, is completed from its own file as before', async t => {
  const folder = await folderOf(t), catalog = await orchard(), id = randomUUID(), next = options => structuresIn(folder, options);
  const contents = createSourceContents({ root: path.join(folder, 'source-contents') }); t.after(() => contents.dispose());
  await next({ contents, profileOf: () => undefined }).keep(id, { ...catalog, dialect: 'sqlite' });
  assert.deepEqual(names(await next({ contents, profileOf: () => undefined }).read(id)), ['trees', 'rows'], 'a data source of another engine');
  assert.deepEqual(names(await next({ contents, profileOf: () => profileOf({ id, database: '' }) }).read(id)), ['trees', 'rows'], 'no default schema');
  const broken = { schema: async () => { throw Error('The disk does not answer.'); }, has: async () => { throw Error('The disk does not answer.'); } }, failing = next({ contents: broken, profileOf: () => profileOf({ id }) });
  assert.deepEqual(names(await failing.read(id)), ['trees', 'rows']); await failing.keep(id, await schema('orchard', { tools: { id: 'int(11)' } })); assert.deepEqual(names(await next().read(id)), ['tools']);
  assert.deepEqual(names(await next({ contents, profileOf() { throw Error('The window closes.'); } }).read(id)), ['tools']);
});

/** Where the editor stands. */
class Position { constructor(line, character) { Object.assign(this, { line, character }); } translate(lines, by) { return new Position(this.line + lines, this.character + by); } isEqual(other) { return this.line === other.line && this.character === other.character; } }

/** A window with the workbench, its SQL analysis and the completion as src/extension.js puts them together, over the storage in `folder`. */
async function windowOver(t, folder, profile) {
  const shell = workstation(folder, new Map()), { vscode } = shell, edited = new vscode.EventEmitter(), problems = new Map(), plain = class { constructor(...values) { this.values = values; } }, asked = [];
  const nothing = () => new Proxy({}, { get: (_, key) => key === 'then' || typeof key === 'symbol' ? undefined : () => ({ dispose() {} }) });
  const quiet = part => new Proxy(part, { get: (target, key) => key in target ? target[key] : typeof key === 'string' && /^(?:on|register|create)[A-Z]/u.test(key) ? () => nothing() : undefined });
  shell.context.extensionUri = vscode.Uri.file(folder); vscode.Uri.joinPath = (root, ...parts) => vscode.Uri.file(path.join(root.fsPath, ...parts));
  vscode.window.createStatusBarItem = vscode.window.createTreeView = nothing; vscode.workspace.onDidChangeTextDocument = edited.event;
  vscode.workspace.fs = { readFile: ({ fsPath }) => fs.readFile(fsPath), writeFile: ({ fsPath }, bytes) => fs.writeFile(fsPath, bytes), createDirectory: ({ fsPath }) => fs.mkdir(fsPath, { recursive: true }), delete: ({ fsPath }) => fs.rm(fsPath) };
  Object.assign(vscode, { workspace: quiet(vscode.workspace), window: quiet(vscode.window),
    languages: quiet({ createDiagnosticCollection: () => ({ set: (uri, list) => problems.set(uri.toString(), list), delete: uri => problems.delete(uri.toString()), clear: () => problems.clear(), dispose() {} }) }),
    CompletionItem: class { constructor(label, kind) { Object.assign(this, { label, kind }); } }, CompletionList: class { constructor(items, isIncomplete) { Object.assign(this, { items, isIncomplete }); } }, CompletionItemKind: { Field: 'Field', Struct: 'Struct', Reference: 'Reference' }, SnippetString: plain, WorkspaceEdit: plain, CodeActionKind: {},
    DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2 }, Range: class { constructor(start, end) { Object.assign(this, { start, end }); } }, Diagnostic: class { constructor(range, message, severity) { Object.assign(this, { range, message, severity }); } } });
  class Tree { refresh() {} dispose() {} onDidChangeTreeData() { return { dispose() {} }; } }
  const contents = createSourceContents({ root: path.join(folder, 'source-contents') }), saved = id => id === profile.id ? profile : undefined;
  const api = await registerDatabaseWorkbench(shell.context, vscode, require('../src/project-tree').ProjectTree, Tree, undefined, undefined, { desktop: true, sampleData: false, datasetWorkflows: false, contents, profileOf: saved });
  api.attachConsoleConnector({ available: id => Boolean(saved(id)), dialect: () => undefined, catalogKey: () => undefined, catalog: async () => undefined, columnsOf: async () => new Map(), async connect() { asked.push('connect'); } });
  const analysis = registerSQLAnalysis(shell.context, vscode, { catalog: api.databaseCatalog, catalogSnapshot: api.catalogSnapshot, onDidChangeDatabase: api.onDidChangeDatabase, isProfileConsole: api.isProfileSql,
    onDidChangeSqlFileProfile: api.onDidChangeSqlFileProfile, profileCatalog: api.profileCatalog, liveDialect: api.liveConsoleDialect, onDidChangeProfileSessions: api.onDidChangeProfileSessions, desktop: true });
  const suggestions = registerSqlSuggestions(vscode, { dialectOf: document => api.liveConsoleDialect(document) ?? 'mysql', sourceOf: () => profile.name, idOf: document => api.consoleSourceId(document), catalogOf: analysis.catalogOf,
    folder: vscode.Uri.joinPath(shell.context.globalStorageUri, 'sql-structures'), contents, profileOf: saved });
  let closing; const close = () => closing ??= (async () => { suggestions.dispose(); analysis.dispose(); await api.dispose(); await contents.dispose(); })(); t.after(close);
  const file = await createManagedConsoleFiles({ scheme: 'file', fsPath: path.join(folder, 'global-storage') }).createConsole(profile.id); await fs.writeFile(file, 'select 1;');
  const uri = vscode.Uri.file(file), document = Object.assign(await vscode.workspace.openTextDocument(uri), { text: '',
    offsetAt({ line, character }) { return this.text.split('\n').slice(0, line).reduce((sum, item) => sum + item.length + 1, 0) + character; },
    positionAt(offset) { const lines = this.text.slice(0, offset).split('\n'); return new Position(lines.length - 1, lines.at(-1).length); } });
  await vscode.window.showTextDocument(document);
  const type = text => { document.text = text; document.version++; edited.fire({ document, contentChanges: [] }); };
  return { api, analysis, contents, document, shell, asked, close,
    /** What stands at | in the list, once the text was typed. */
    async offers(marked) { const at = marked.indexOf('|'); type(marked.replace('|', '')); return (await suggestions.provideCompletionItems(document, document.positionAt(at))).items; },
    /** The marks of a text, once nothing changes them any more. */
    async check(text) {
      type(text); const marks = () => (problems.get(uri.toString()) ?? []).map(item => `${item.code}: ${text.slice(document.offsetAt(item.range.start), document.offsetAt(item.range.end))}`);
      for (let last; last !== marks().join();) { last = marks().join(); await pause(700); } return marks();
    } };
}

const TREES = [['id', 'int(11)'], ['planted', 'date'], ['row_id', 'int(11)']];
async function columnsOffered(offers) { return (await offers('select | from trees')).slice(0, 3).map(item => [item.label.label, item.label.description]); }

test('a console completes and checks with what was read before the window was opened, and nothing is connected for it', async t => {
  const folder = await folderOf(t), profile = profileOf(); await readBefore(path.join(folder, 'source-contents'), profile, { orchard: await orchard() });
  const { offers, check, asked, api, shell, contents, document, analysis } = await windowOver(t, folder, profile);
  // The first list comes from the store, before the console itself has a catalog.
  const [first] = await offers('select * from tr|'); assert.deepEqual([first.label, first.kind], [{ label: 'trees', detail: ' (orchard)', description: 'orchard' }, 'Struct']);
  assert.deepEqual(await columnsOffered(offers), TREES); frozen(await contents.schema(placeOf(profile), 'orchard'));
  // The checks have the same names: only what is not there is marked.
  assert.deepEqual(await check('select picked from trees; select * from ladders;'), ['sql.name.column: picked', 'sql.name.table: ladders']);
  assert.deepEqual(await check('select planted, row_id from trees; select t.id, r.label from trees t join `rows` r on t.row_id = r.id;'), []);
  assert.notEqual(analysis.catalogOf(document), undefined); assert.deepEqual(await columnsOffered(offers), TREES);
  assert.deepEqual([asked, api.profileSessionList().length, shell.errors], [[], 0, []]);
  // Another host: nothing is known of it, so nothing is offered and nothing is marked.
  profile.host = 'db.example.test'; assert.deepEqual((await offers('select * from tr|')).filter(item => item.kind === 'Struct'), []); assert.deepEqual(await check('select picked from trees; select * from ladders;'), []);
});

test('what one window read over its connection completes a console of the next one, while the server is gone', async t => {
  const folder = await folderOf(t), profile = profileOf(), rows = rowsOf(...ORCHARD), server = schemaServer({ orchard: [] }, { database: 'orchard', answer: sql => ['TABLES', 'COLUMNS', 'KEY_COLUMN_USAGE'].includes(areaOf(sql)) ? rows[areaOf(sql)] : undefined });
  const driver = t.mock.method(require('mysql2'), 'createConnection', server.createConnection), before = await windowOver(t, folder, profile);
  await before.api.connectMysql(identifyConnection({ host: profile.host, port: profile.port, user: profile.user, database: profile.database, password: 'example' }, profile));
  assert.deepEqual(await columnsOffered(before.offers), TREES); await before.close();
  driver.mock.mockImplementation(() => { throw Error('The server is gone.'); }); const calls = driver.mock.callCount(), after = await windowOver(t, folder, profile);
  assert.equal((await after.offers('select * from tr|'))[0].label.label, 'trees'); assert.deepEqual(await columnsOffered(after.offers), TREES);
  assert.deepEqual((await after.offers('select * from trees t join |')).filter(item => item.kind === 'Reference').map(item => item.insertText), ['orchard.`rows` r on t.row_id = r.id']);
  assert.deepEqual(await after.check('select planted, picked from trees;'), ['sql.name.column: picked']);
  assert.deepEqual([driver.mock.callCount(), after.asked, after.shell.errors], [calls, [], []]);
});
