'use strict';

// Virtual foreign keys, columns and views on a PostgreSQL server of their own (docs/desktop-05920-virtual-objects.md): what they do for the user, and that the server never hears of them.

const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createJdbcSource } = require('../src/db/live/jdbc-source');
const { createLiveConsoles } = require('../src/db/live/live-consoles');
const { LiveGrid } = require('../src/live-grid');
const { LiveTables } = require('../src/live-table');
const { ResultsView } = require('../src/results');
const { createVirtualObjects } = require('../src/db/virtual-objects-vscode');
const { parseExternal, contentsOf } = require('../src/db/virtual-objects');
const { suggestSql } = require('../src/db/sql-suggest');

const { ROCKETBRAIN_JDBC_JAVA_HOME: javaHome, ROCKETBRAIN_POSTGRES_TEST_BIN: bin, ROCKETBRAIN_POSTGRES_TEST_JAR: jar } = process.env, skip = (!bin || !jar || !javaHome) && 'needs PostgreSQL and its driver';
const nothing = { dispose() {} };

async function start(t) {
  const { startPostgreSqlFixture } = require('./helpers/postgresql-fixture'), fixture = await startPostgreSqlFixture(bin); t.after(() => fixture.close());
  await fixture.ownerQuery(`create table pilot.shelf (id integer primary key, label text); create table pilot.book (id integer primary key, title text); create table pilot.loan (nr integer primary key, book_id integer, shelf_id integer, days integer);
    create schema crm; create table crm.note (id integer primary key, body text); insert into crm.note values (1, 'first');
    insert into pilot.shelf values (1, 'top'), (2, 'low'); insert into pilot.book values (1, 'Dune'), (2, 'Emma'); insert into pilot.loan values (10, 2, 1, 14), (11, 1, 2, 3);
    alter table pilot.loan owner to rb_fixture; grant usage on schema crm to rb_fixture; grant create on schema pilot to rb_fixture; grant select, insert, update, delete on all tables in schema pilot, crm to rb_fixture;`);
  const { route, auth } = fixture, folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rocketbrain-virtual-pg-')), file = path.join(folder, 'external-data-one.xml'), sources = [], said = [];
  const vscode = { Uri: { joinPath: (base, ...parts) => path.posix.join(base, ...parts), file: fsPath => ({ scheme: 'file', fsPath }) }, env: {}, ViewColumn: { Active: -1 }, commands: { executeCommand: async () => undefined }, ThemeIcon: class {}, ThemeColor: class {}, RelativePattern: class {},
    EventEmitter: class { constructor() { this.listeners = new Set(); this.event = listener => { this.listeners.add(listener); return { dispose: () => this.listeners.delete(listener) }; }; } fire(value) { for (const listener of this.listeners) listener(value); } dispose() { this.listeners.clear(); } },
    workspace: { isTrusted: true, textDocuments: [], getConfiguration: () => ({ get: (_key, usual) => usual }), createFileSystemWatcher: () => ({ onDidChange: () => nothing, onDidCreate: () => nothing, onDidDelete: () => nothing, dispose() {} }) },
    window: { showErrorMessage: message => { throw Error(message); }, showWarningMessage: async message => { said.push(message); }, showInformationMessage: async message => { said.push(message); }, showSaveDialog: async () => ({ fsPath: file }),
      createWebviewPanel: title => ({ title, reveal() {}, dispose() {}, onDidDispose: () => nothing, onDidChangeViewState: () => nothing, webview: { html: '', asWebviewUri: uri => uri, onDidReceiveMessage: () => nothing, postMessage: async () => true } }) } };
  let grid, tables;
  const host = new ResultsView(vscode, { extensionUri: '/virtual/rocketbrain', subscriptions: [], workspaceState: { get: () => undefined, update: async () => {} } }, { resultPaged: id => tables.paged(id), resultClosed: id => tables.closed(id), leaveGridChanges: id => grid.leaveChanges(id) });
  grid = new LiveGrid({ results: host, ask: async () => false }); tables = new LiveTables({ results: host, grid, pageSize: () => 50 });
  const credential = { url: `jdbc:postgresql://${route.host}:${route.port}/${route.database}?currentSchema=pilot`, user: auth.user, password: auth.password }, profile = { jar, sha256: createHash('sha256').update(fs.readFileSync(jar)).digest('hex'), driverClass: 'org.postgresql.Driver', libraries: [] };
  const jdbc = { dialogAdapter: { list: () => [{ id: 'one', engine: 'postgresql', revision: 1, profile: { name: 'one', schema: 'pilot', database: route.database } }] }, active: id => ({ id }), connectionId: () => 'c1', consoleRoute: () => ({ profile, credential, database: 'pilot' }), catalog: () => ({ connection: { schema: 'pilot', catalog: route.database } }), close() {} };
  const live = createLiveConsoles({ execute: async () => undefined, database: { openLiveTable: input => tables.open(input) }, sources: { source: given => { const source = createJdbcSource({ ...given, engine: 'postgresql', dialect: 'postgresql', getJavaHome: () => javaHome }); sources.push(source); return source; } }, sqliteTree: { forget() {} }, isTrusted: () => true, sqliteAdapter: { list: () => [] }, jdbc });
  const memory = new Map(), objects = createVirtualObjects(vscode, { sources: { has: () => false }, live: () => live, memento: { get: key => memory.get(key), update: async (key, value) => { memory.set(key, value); } }, folder: () => folder,
    openQuery: (id, view) => live.openTable(live.find(id), { ...view, kind: 'virtual view' }) });
  grid.attachVirtualObjects(objects);
  t.after(async () => { objects.dispose(); await tables.dispose(); for (const source of sources) await source.close(); fs.rmSync(folder, { recursive: true, force: true }); });
  const record = id => host.history.find(item => item.id === id), open = async (name, schema = 'pilot') => record(await live.openTable(live.find('one'), { name, schema, kind: 'table' }));
  /** Everything that a definition of these tables says on the server. */
  const definitions = async () => (await fixture.ownerQuery(`select n.nspname, c.relname, c.relkind, a.attname, format_type(a.atttypid, a.atttypmod), a.attgenerated from pg_class c join pg_namespace n on n.oid = c.relnamespace left join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
      where n.nspname in ('pilot', 'crm') order by 1, 2, a.attnum; select conrelid::regclass, conname, contype from pg_constraint where connamespace in ('pilot'::regnamespace, 'crm'::regnamespace) order by 1, 2;`)).trim();
  return { fixture, file, said, host, tables, grid, live, objects, open, record, definitions, read: () => contentsOf(parseExternal(fs.readFileSync(file, 'utf8'))), output: () => host.databaseOutput.snapshot().map(entry => entry.sql).filter(Boolean) };
}

test('virtual objects work on a PostgreSQL source, and its server never hears of them', { skip, timeout: 240000 }, async t => {
  const h = await start(t), { objects, open, host, grid, tables, live, definitions, said } = h, before = await definitions(), at = { schema: 'pilot', name: 'loan' };
  // The relation of a JOIN is kept, with the database in front of the schema as the original writes it.
  assert.equal(await objects.storeRelation('one', { schema: 'pilot', table: 'loan', from: ['book_id'], target: 'book', to: ['id'] }), true); assert.match(said.pop(), /loan_book_fk/u);
  const database = h.fixture.route.database; assert.deepEqual(h.read().tables.map(({ path: own, keys }) => [own, keys.map(({ name, target, from, to }) => [name, target, from, to])]), [[[database, 'pilot', 'loan'], [['loan_book_fk', [database, 'pilot', 'book'], ['book_id'], ['id']]]]]);

  // Completion of a JOIN takes it, and the rule by name finds the shelf.
  const catalog = await objects.catalogOf('one', 'pilot'), text = 'select * from loan l join '; assert.ok(catalog.tables.find(table => table.name === 'loan').foreignKeys.length === 0);
  const offered = suggestSql(text, text.length, { dialect: 'postgresql', catalog: objects.withKeys(catalog, 'one') }).items.map(item => item.insert ?? item.label); for (const [table, column] of [['book', 'book_id'], ['shelf', 'shelf_id']]) assert.ok(offered.some(item => new RegExp(`^(?:pilot\\.)?${table}\\b.* on .*${column}`, 'iu').test(item)), `${table}: ${offered.slice(0, 6).join(' | ')}`);

  // F4 in the rows of the table goes to the row of the other one.
  const loan = await open('loan'); assert.deepEqual([loan.error, loan.result.columns, loan.result.rows.length], [undefined, ['nr', 'book_id', 'shelf_id', 'days'], 2]);
  const related = (column, row, target) => grid.related(loan.id, { modelId: loan.result.edit.modelId, column, rowIds: [loan.result.edit.rowIds[row]], target }), row = loan.result.rows.findIndex(([nr]) => nr === '10');
  await related(1, row); const book = host.history.find(item => item.tableName === 'book'); assert.deepEqual(book.result.rows, [['2', 'Emma']]); await related(2, row); assert.deepEqual(host.history.find(item => item.tableName === 'shelf').result.rows, [['1', 'top']]);

  // A virtual column appears in the open table, is sorted and asked for, and stays out of what is written.
  await objects.change('one', [{ kind: 'column', address: { catalog: database, ...at }, after: { name: 'Weeks Left', expression: "round(days / 7.0, 1) || ' w'" } }], { quiet: true });
  for (const end = Date.now() + 15000; loan.result.columns.length < 5 && Date.now() < end;) await new Promise(resolve => setTimeout(resolve, 30));
  assert.deepEqual([loan.gridError, loan.result.columns.at(-1), loan.result.rows[row].at(-1)], [undefined, 'Weeks Left', '2.0 w']); assert.equal(loan.result.edit.columns.at(-1).kind, 'text');
  await tables.handle(loan.id, { type: 'queryTable', where: `"Weeks Left" = '2.0 w' and days > 5`, order: '"Weeks Left"' }); assert.deepEqual([loan.gridError, loan.result.rows.map(([nr]) => nr)], [undefined, ['10']]);
  await tables.handle(loan.id, { type: 'submitChanges', requestId: 'r1', changes: { updates: [{ rowId: loan.result.edit.rowIds[0], values: { days: '21' } }], inserts: [{ values: { nr: '12', days: '14' } }], deletes: [] } });
  assert.deepEqual([loan.gridError, loan.result.rows.map(([nr]) => nr)], [undefined, ['12']]); assert.equal((await h.fixture.ownerQuery('select string_agg(nr || $$:$$ || days, $$,$$ order by nr) from pilot.loan')).trim(), '10:21,11:3,12:14');

  // Two columns of one name, which no engine takes in brackets on every server, and the tables of the schema the view stands in.
  const view = (schema, name, query) => objects.openView('one', { schema, view: { name, query } }).then(h.record), pairs = await view('pilot', 'pairs', 'select l.nr, b.id, s.id from loan l join book b on b.id = l.book_id join shelf s on s.id = l.shelf_id order by l.nr;');
  assert.deepEqual([pairs.error, pairs.result.columns, pairs.result.rows, pairs.result.edit?.canEdit ?? false], [undefined, ['nr', 'id', 'id'], [['10', '2', '1'], ['11', '1', '2']], false]);
  const notes = await view('crm', 'notes', 'select body from note'); assert.deepEqual([notes.error, notes.result.rows], [undefined, [['first']]]);
  await assert.rejects(view('pilot', 'bad', 'with gone as (delete from loan returning nr) select * from gone'), /only reads rows/u);

  // The table and a column get other names on the server: what is in the file follows, and the key still leads to its table.
  await live.lend(live.find('one'), service => service.openSession('a', { readOnly: false }).then(async () => { for (const sql of ['alter table pilot.loan rename column book_id to volume', 'alter table pilot.loan rename to borrowed']) await service.query(sql, { sessionId: 'a', allowUnboundedDml: true }); }));
  await objects.renamed('one', { kind: 'column', schema: 'pilot', name: 'book_id', table: 'loan' }, 'volume'); await objects.renamed('one', { kind: 'table', schema: 'pilot', name: 'loan' }, 'borrowed');
  assert.deepEqual(h.read().tables.map(({ path: own, keys, columns }) => [own.at(-1), keys[0].from, columns[0].name]), [['borrowed', ['volume'], 'Weeks Left']]);
  const renamed = await live.schemaOf('one', 'pilot'), own = objects.viewOf('one', renamed).tables; assert.deepEqual([own.get('borrowed').keys.map(key => key.table), own.has('loan')], [['book'], false]);

  // On the server only the new names are new, and no statement that changed anything knew a virtual object.
  assert.equal((await definitions()).replaceAll('borrowed', 'loan').replaceAll('volume', 'book_id').split(/\r?\n/u).sort().join('\n'), before.split(/\r?\n/u).sort().join('\n'));
  assert.ok(!h.output().some(sql => /^\s*(?:insert|update|delete|alter|create)\b/iu.test(sql) && /Weeks|loan_book_fk|pairs|notes/u.test(sql)));
});
