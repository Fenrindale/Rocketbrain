'use strict';

// A data source with more tables than are read with their columns at once: a console of it completes and checks as one of a small source does.
// The SQLite console reads a real file through the real workbench; the driver of the other engine is a stand-in that counts what it is asked.

const assert = require('node:assert/strict');
const fs = require('node:fs/promises'), os = require('node:os'), path = require('node:path');
const { randomUUID } = require('node:crypto');
const { before, after, test } = require('node:test');
const { DatabaseSync } = require('node:sqlite');
const { registerDatabaseWorkbench } = require('../src/database-workbench');
const { registerSQLAnalysis } = require('../src/db/sql-vscode');
const { registerSqlSuggestions } = require('../src/db/sql-suggest-vscode');
const { registerLiveCompletion } = require('../src/db/live/console-completion');
const { suggestSql } = require('../src/db/sql-suggest');
const { unreadTables, withColumns } = require('../src/db/named-columns');
const { createManagedConsoleFiles } = require('../src/db/managed-console-files');
const { createLiveConsoles } = require('../src/db/live/live-consoles');
const { createSqliteSource } = require('../src/db/live/sqlite-source');
const { LiveConsoleService } = require('../src/db/live/console-service');
const { workstation } = require('./sql-file-profiles-host');

const pause = time => new Promise(resolve => { setTimeout(resolve, time); });
const COUNT = 5000, WIDTH = 11, nameOf = at => `mt_${String(at).padStart(4, '0')}`;
let folder, file;
before(async () => {
  folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-large-schema-')); file = path.join(folder, 'large.sqlite');
  const db = new DatabaseSync(file), columns = Array.from({ length: WIDTH - 1 }, (_, at) => `c${at} int`).join(', ');
  db.exec('pragma page_size = 512; pragma journal_mode = off; pragma synchronous = off; begin');
  for (let at = 0; at < COUNT; at++) db.exec(`create table ${nameOf(at)}(id integer primary key, ${columns})`);
  db.exec('create table people(id integer primary key, name text not null, "birth day" text); create table "order lines"(id integer, amount real); create view named as select name as shown from people; commit');
  db.close();
});
after(() => fs.rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));

/** Where the editor stands: a text with | at the caret. */
class Position { constructor(line, character) { Object.assign(this, { line, character }); } translate(lines, by) { return new Position(this.line + lines, this.character + by); } isEqual(other) { return this.line === other.line && this.character === other.character; } }

/** The workbench with its SQL analysis and completion, as src/extension.js puts them together. */
async function workbench(t) {
  const place = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-large-console-')), problems = new Map();
  const shell = workstation(place, new Map()), { vscode } = shell, edited = new vscode.EventEmitter(), plain = class { constructor(...values) { this.values = values; } };
  const nothing = () => new Proxy({}, { get: (_, key) => key === 'then' || typeof key === 'symbol' ? undefined : () => ({ dispose() {} }) });
  const quiet = part => new Proxy(part, { get: (target, key) => key in target ? target[key] : typeof key === 'string' && /^(?:on|register|create)[A-Z]/u.test(key) ? () => nothing() : undefined });
  shell.context.extensionUri = vscode.Uri.file(place);
  vscode.Uri.joinPath = (root, ...parts) => vscode.Uri.file(path.join(root.fsPath, ...parts));
  vscode.window.createStatusBarItem = vscode.window.createTreeView = nothing;
  vscode.workspace.onDidChangeTextDocument = edited.event;
  Object.assign(vscode, { workspace: quiet(vscode.workspace), window: quiet(vscode.window),
    languages: quiet({ createDiagnosticCollection: () => ({ set: (uri, list) => problems.set(uri.toString(), list), delete: uri => problems.delete(uri.toString()), clear: () => problems.clear(), dispose() {} }) }),
    CompletionItem: class { constructor(label, kind) { Object.assign(this, { label, kind }); } }, CompletionList: class { constructor(items, isIncomplete) { Object.assign(this, { items, isIncomplete }); } }, CompletionItemKind: {}, SnippetString: plain, WorkspaceEdit: plain, CodeActionKind: {},
    DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2 }, Range: class { constructor(start, end) { Object.assign(this, { start, end }); } }, Diagnostic: class { constructor(range, message, severity) { Object.assign(this, { range, message, severity }); } } });
  class Tree { refresh() {} dispose() {} onDidChangeTreeData() { return { dispose() {} }; } }
  const api = await registerDatabaseWorkbench(shell.context, vscode, require('../src/project-tree').ProjectTree, Tree, undefined, undefined, { desktop: true, sampleData: false, datasetWorkflows: false });
  const changes = new vscode.EventEmitter(); api.onDidChangeDatabase(value => changes.fire(value));
  const analysis = registerSQLAnalysis(shell.context, vscode, { catalog: api.databaseCatalog, catalogSnapshot: api.catalogSnapshot, onDidChangeDatabase: changes.event, isProfileConsole: api.isProfileSql,
    onDidChangeSqlFileProfile: api.onDidChangeSqlFileProfile, profileCatalog: api.profileCatalog, liveDialect: api.liveConsoleDialect, onDidChangeProfileSessions: api.onDidChangeProfileSessions, desktop: true });
  t.after(() => changes.dispose());
  const suggestions = registerSqlSuggestions(vscode, { dialectOf: api.liveConsoleDialect, catalogOf: analysis.catalogOf });
  t.after(async () => { suggestions.dispose(); analysis.dispose(); await api.dispose(); await fs.rm(place, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });
  const files = createManagedConsoleFiles({ scheme: 'file', fsPath: path.join(place, 'global-storage') });
  async function console(id, connect) {
    const name = await files.createConsole(id); await fs.writeFile(name, 'select 1;');
    const uri = vscode.Uri.file(name); await connect(uri);
    const document = Object.assign(await vscode.workspace.openTextDocument(uri), { text: '',
      offsetAt({ line, character }) { return this.text.split('\n').slice(0, line).reduce((sum, item) => sum + item.length + 1, 0) + character; },
      positionAt(offset) { const lines = this.text.slice(0, offset).split('\n'); return new Position(lines.length - 1, lines.at(-1).length); } });
    await vscode.window.showTextDocument(document);
    const type = text => { document.text = text; document.version++; edited.fire({ document, contentChanges: [] }); };
    const marks = () => (problems.get(uri.toString()) ?? []).map(item => `${item.code}: ${document.text.slice(document.offsetAt(item.range.start), document.offsetAt(item.range.end))}`);
    // The catalog is read once nobody asked for 350 ms.
    for (let turn = 0; turn < 40 && !analysis.consoleCatalog(document); turn++) await pause(450);
    const labels = list => Object.assign(list.items.map(item => item.label.label), { isIncomplete: list.isIncomplete }), ask = at => suggestions.provideCompletionItems(document, document.positionAt(at));
    return { document, type, marks, labels, ask,
      /** What is offered at | after the text was typed: the labels, each with what stands behind it. As at the next letter, where the columns came late. */
      async offers(marked) {
        const at = marked.indexOf('|'), text = marked.replace('|', ''); type(text);
        let list = await ask(at); for (let turn = 0; turn < 60 && list.isIncomplete && unreadTables(analysis.consoleCatalog(document), text).length; turn++) { await pause(100); list = await ask(at); }
        return labels(list);
      },
      /** The marks of a text once the columns of its tables are read, which takes a new process without a session, and nothing changes them any more. */
      async check(text) {
        type(text); await pause(300);
        for (let turn = 0; turn < 150 && unreadTables(analysis.consoleCatalog(document), text).length; turn++) await pause(100);
        for (let last; last !== marks().join();) { last = marks().join(); await pause(400); }
        return marks();
      } };
  }
  return { api, analysis, shell, vscode, console, changes };
}

/** A console of the SQLite file, connected as from Database Explorer, or only shown while Database Explorer has the file open. */
async function sqliteConsole(t, { isConnected = true } = {}) {
  const host = await workbench(t), id = randomUUID();
  const consoles = createLiveConsoles({ execute: async () => {}, database: host.api, sqliteAdapter: { list: () => [{ id, revision: 1, profile: { name: 'large', file } }] } });
  host.api.attachConsoleConnector({ available: one => Boolean(consoles.find(one)), dialect: one => consoles.find(one)?.dialect, catalogKey: consoles.catalogKey, catalog: consoles.catalog, columnsOf: consoles.columnsOf, connect: async () => true });
  return { ...host, consoles, ...await host.console(id, async uri => { if (isConnected) await consoles.openConsole(consoles.find(id), { fileUri: uri.toString() }); }) };
}

for (const isConnected of [true, false]) test(`the last of 5,000 tables is completed and checked as the first is, in a console ${isConnected ? 'with' : 'without'} a session`, async t => {
  const { document, analysis, offers, check, shell } = await sqliteConsole(t, { isConnected });
  assert.equal(analysis.consoleCatalog(document).tables.length, COUNT + 2);
  const tables = await offers('select id, name from pe|');
  assert.equal(tables[0], 'people');
  assert.equal(tables.isIncomplete, true, 'the next letter asks again');
  assert.deepEqual((await offers('select * from mt_4999|')).slice(0, 1), ['mt_4999']);
  assert.ok((await offers('select * from mt_01|')).includes('mt_0123'));
  // The columns of the table that the statement names are there at once.
  assert.deepEqual((await offers('select na| from people')).slice(0, 3), ['id', 'name', 'birth day']);
  assert.ok((await offers('select o.| from "order lines" o')).includes('amount'));
  assert.deepEqual(await check('select nope from people;'), ['sql.name.column: nope']);
  assert.deepEqual(await check('select * from nothere;'), ['sql.name.table: nothere']);
  assert.deepEqual(await check('select c9, nope from mt_4998;'), ['sql.name.column: nope']);
  assert.deepEqual(await check('select name, "birth day" from people join mt_4997 on c1 = people.id; select shown from named; select amount from "order lines"; select c3 from mt_0001;'), []);
  assert.deepEqual(shell.errors, []);
});

test('what was read by name is there again after the catalog was read anew', async t => {
  const { document, analysis, check, type, changes } = await sqliteConsole(t), columnsOf = name => analysis.consoleCatalog(document).tables.find(table => table.name === name).columns.map(column => column.name);
  assert.deepEqual(columnsOf('people'), []);
  assert.equal(unreadTables(analysis.consoleCatalog(document), 'select 1 from people, mt_0001').join(), 'people');
  await check('select id from people;');
  assert.deepEqual(columnsOf('people'), ['id', 'name', 'birth day']);
  const before = analysis.consoleCatalog(document);
  // Database Explorer was refreshed: the catalog stays until the new one is there, which comes with the columns of the tables in use.
  changes.fire({}); type('select id, name from people;');
  for (let turn = 0; turn < 40 && analysis.consoleCatalog(document).loadedAt === before.loadedAt; turn++) await pause(450);
  assert.notEqual(analysis.consoleCatalog(document).loadedAt, before.loadedAt);
  assert.deepEqual(columnsOf('people'), ['id', 'name', 'birth day']);
  assert.deepEqual(columnsOf('mt_4999'), []);
});

test('an answer of the SQLite process is short, and all of them together are the whole schema', async t => {
  const connection = await createSqliteSource({ file }).connect({});
  t.after(() => connection.close());
  const { tables, truncated } = await connection.tables({ schema: 'main', limit: 100000 });
  assert.deepEqual([tables.length, truncated, new Set(tables.map(item => item.name)).size, tables.at(-1).name], [COUNT + 3, false, COUNT + 3, 'people']);
  assert.deepEqual((await connection.tables({ schema: 'main', limit: 4500 })).tables.map(item => item.name), tables.slice(0, 4500).map(item => item.name));
  const all = await connection.columns({ schema: 'main', limit: 1e6 });
  assert.deepEqual([all.columns.length, all.truncated, new Set(all.columns.map(item => `${item.table}.${item.name}`)).size], [COUNT * WIDTH + 6, false, COUNT * WIDTH + 6]);
  const some = await connection.columns({ schema: 'main', limit: 5005 });
  assert.equal(some.truncated, true);
  assert.deepEqual([some.columns.length, some.columns.length % WIDTH], [5005, 0]);
  assert.equal((await connection.columns({ schema: 'main', limit: 5000 })).columns.length, 5005, 'a table comes with all its columns');
  assert.deepEqual((await connection.columns({ schema: 'main', table: 'people' })).columns.map(item => [item.name, item.nullable, item.primaryKey]), [['id', true, true], ['name', false, false], ['birth day', true, false]]);
  assert.deepEqual((await connection.columns({ schema: 'main', table: 'nothere' })), { columns: [], truncated: false });
  // While the parts come in, the editor has its time.
  const service = new LiveConsoleService(createSqliteSource({ file })); t.after(() => service.dispose());
  const catalog = await service.metadata();
  assert.deepEqual([catalog.coverage, catalog.complete], [{ tables: 'loaded', columns: 'partial' }, false]);
  const whole = await service.metadata(undefined, { all: true });
  assert.deepEqual([whole.coverage, whole.complete, whole.tables.at(-1).columns.length], [{ tables: 'loaded', columns: 'loaded', foreignKeys: 'loaded' }, true, 3]);
});

/** A driver with `count` tables in the order in which JDBC gives them, which stops in the middle of one as the worker does. It gives no columns before `held` ends. */
function driver(count, { width = 4, most = Infinity, held } = {}) {
  const asked = [], names = [...Array.from({ length: count }, (_, at) => nameOf(at)), 'people', 'zoo'];
  const columnsOf = table => table === 'people' ? ['id', 'name'] : table === 'zoo' ? ['id', 'cage'] : Array.from({ length: width }, (_, at) => `c${at}`);
  const cut = (list, limit) => ({ truncated: list.length > limit, list: list.slice(0, limit) });
  const connect = async () => ({ server: { product: 'PostgreSQL', version: '17.2' }, closed: () => false, onLost() {}, async close() {}, async run() { return { results: [] }; },
    state: () => ({ open: true, autocommit: true, inTransaction: false, isolation: 'READ COMMITTED', catalog: 'shop', schema: 'public' }),
    async tables({ limit }) { asked.push('tables'); const { list, truncated } = cut(names, Math.min(limit, most)); return { tables: list.map(name => ({ name, kind: 'TABLE' })), truncated }; },
    async columns({ table, limit = 20000 }) {
      asked.push(table ?? '*'); await held;
      const { list, truncated } = cut((table ? [table] : names).flatMap(name => columnsOf(name).map(column => ({ table: name, name: column, typeName: 'int4' }))), limit);
      return { columns: list, truncated };
    } });
  return { asked, source: { engine: 'postgresql', dialect: 'postgresql', switches: 'schema', database: 'shop', connect } };
}
async function postgresConsole(t, given) {
  const host = await workbench(t), id = randomUUID();
  return { ...host, ...await host.console(id, uri => host.api.openLiveConsole({ profile: { id, name: 'shop' }, label: 'shop', endpoint: 'here', routeKey: 'postgresql:shop', dialect: 'postgresql', createService: reporters => new LiveConsoleService(given.source, reporters), changed() {} }, { fileUri: uri.toString() })) };
}

test('the consoles over JDBC read all names and ask for the columns of a table by its name, once', async t => {
  const given = driver(20000), { offers, check, type, document } = await postgresConsole(t, given);
  assert.deepEqual(given.asked, ['tables'], 'not the columns of every table');
  assert.equal((await offers('select * from pe|'))[0], 'people');
  assert.deepEqual((await offers('select | from people')).slice(0, 2), ['id', 'name']);
  assert.deepEqual(await check('select nope from people;'), ['sql.name.column: nope']);
  assert.deepEqual(await check('select id from nothere;'), ['sql.name.table: nothere']);
  assert.deepEqual(await check('select cage, id from zoo;'), []);
  // Nothing is asked at a key.
  for (let at = 0; at < 20; at++) { type(`select id, ${at} from people;`); await offers(`select id, ${at}| from people`); }
  assert.deepEqual(given.asked, ['tables', 'people', 'zoo']);
  assert.ok(document.version > 40);
});

test('a list that waits for the columns of a table comes also when the user has typed on meanwhile', async t => {
  let come; const given = driver(20000, { held: new Promise(resolve => { come = resolve; }) }), { type, ask, labels } = await postgresConsole(t, given);
  type('select n from people'); const list = ask('select n'.length);
  await pause(50); type('select na from people'); come();
  assert.deepEqual(labels(await list).slice(0, 2), ['id', 'name'], 'the editor narrows it down to "na"');
});

test('a data source that is busy holds up no list, and gives its columns at a later letter', async t => {
  let come; const given = driver(20000, { held: new Promise(resolve => { come = resolve; }) }), { type, ask, labels, offers } = await postgresConsole(t, given), started = performance.now();
  type('select n from people'); const first = await Promise.race([ask('select n'.length), pause(10000)]); assert.ok(first, 'a list without them');
  assert.deepEqual([labels(first).includes('people'), labels(first).includes('name'), first.isIncomplete], [true, false, true]); assert.ok(performance.now() - started < 5000);
  // What was waited for once is not waited for again at each letter.
  const again = performance.now(); type('select na from people'); assert.equal((await ask('select na'.length)).isIncomplete, true); assert.ok(performance.now() - again < 500);
  come(); await pause(100); assert.deepEqual((await offers('select nam| from people')).slice(0, 2), ['id', 'name']); assert.deepEqual(given.asked, ['tables', 'people']);
});

test('a table in the middle of which the reading stopped is not taken for whole', async t => {
  const given = driver(5000, { width: 11 }), service = new LiveConsoleService(given.source); t.after(() => service.dispose());
  const catalog = await service.metadata('public'), last = catalog.tables.filter(table => table.columns.length).at(-1);
  assert.equal(last.columns.length, 11);
  assert.deepEqual(catalog.tables.filter(table => table.unread).length, COUNT + 2 - Math.floor(50000 / 11));
  const again = await service.metadata('public', { named: ['people', 'gone'] });
  assert.deepEqual(again.tables.filter(table => table.name >= 'people').map(table => [table.name, table.unread, table.columns.map(column => `${column.ordinal} ${column.name}`)]), [['people', undefined, ['1 id', '2 name']], ['zoo', true, []]]);
});

test('nothing is said of a name where the names are not all known', async t => {
  const given = driver(30, { most: 20 }), { check, document, analysis } = await postgresConsole(t, given);
  assert.deepEqual(analysis.consoleCatalog(document).coverage, { tables: 'partial', columns: 'loaded' });
  assert.deepEqual(await check('select * from people; select nope from mt_0001;'), []);
});

test('of very many names the closest to what is typed are offered, quickly, and what was chosen lately first', () => {
  const tables = [...Array.from({ length: 60000 }, (_, at) => ({ name: `bin_${at}`, columns: [], unread: true })), { name: 'Shape', columns: [] }, { name: 'old_shape', columns: [] }, { name: 'sum_hall_pet', columns: [] }], catalog = { database: 'main', tables, views: [], coverage: { tables: 'loaded', columns: 'partial' } };
  const at = (marked, more) => suggestSql(marked.replace('|', ''), marked.indexOf('|'), { dialect: 'sqlite', catalog, ...more });
  assert.deepEqual(at('select * from sha|').items.slice(0, 3).map(item => item.label), ['Shape', 'old_shape', 'sum_hall_pet']);
  const all = at('select * from |'); assert.ok(all.items.length < 2100); assert.equal(all.isWhole, false);
  assert.equal(at('select * from bin_5|').isWhole, false);
  assert.equal(at('select * from |', { lately: new Set(['bin_59999']) }).items[0].label, 'bin_59999');
  assert.ok(at('select * from Shape s join bin_59|').items.some(item => item.label === 'bin_59123'));
  const started = performance.now(); for (let key = 0; key < 20; key++) at(`select * from bin_${key}|`);
  assert.ok(performance.now() - started < 2000, `${performance.now() - started} ms for 20 keys`);
  // A small source is offered whole, as before.
  assert.equal(suggestSql('select * from s', 15, { dialect: 'sqlite', catalog: { ...catalog, tables: tables.slice(-3) } }).isWhole, true);
});

test('the names of a text are found in and out of quotes, and the catalog with new columns is another one', () => {
  const catalog = { dialect: 'postgresql', coverage: { tables: 'loaded', columns: 'partial' }, tables: [{ name: 'People', columns: [], unread: true }, { name: 'order "x" lines', columns: [], unread: true }, { name: 'read', columns: [{ name: 'id' }] }], views: [{ name: 'two words', columns: [], unread: true }] };
  assert.deepEqual(unreadTables(catalog, 'select * from people, "order ""x"" lines", [two words], read'), ['People', 'order "x" lines', 'two words']);
  assert.deepEqual(unreadTables({ ...catalog, coverage: { tables: 'loaded', columns: 'loaded' } }, 'people'), []);
  const some = withColumns(catalog, new Map([['People', [{ name: 'id' }]]]));
  assert.deepEqual([some.tables[0], some.coverage.columns, catalog.tables[0].columns, unreadTables(some, 'people "two words"')], [{ name: 'People', columns: [{ name: 'id' }] }, 'partial', [], ['two words']]);
  const all = withColumns(some, new Map([['order "x" lines', []], ['two words', []]]));
  assert.deepEqual([all.coverage.columns, all.complete], ['loaded', true]);
});

test('the completion of the extension asks for the columns too, and again at the next letter where there are more names', async t => {
  let provider; const given = driver(20000), host = await workbench(t), id = randomUUID();
  const own = await host.console(id, uri => host.api.openLiveConsole({ profile: { id, name: 'shop' }, label: 'shop', endpoint: 'here', routeKey: 'postgresql:shop', dialect: 'postgresql', createService: reporters => new LiveConsoleService(given.source, reporters), changed() {} }, { fileUri: uri.toString() }));
  registerLiveCompletion(Object.assign(Object.create(host.vscode), { languages: { registerCompletionItemProvider: (_, value) => { provider = value; return { dispose() {} }; } } }), { dialectOf: host.api.liveConsoleDialect, catalogOf: host.analysis.consoleCatalog });
  const offers = async text => { own.type(text); const { items, isIncomplete } = await provider.provideCompletionItems(own.document, own.document.positionAt(text.length)); return [items[0]?.label, isIncomplete]; };
  assert.deepEqual(await offers('select * from mt_'), ['mt_0000', true]);
  assert.deepEqual(await offers('select * from pe'), ['people', false]);
});
