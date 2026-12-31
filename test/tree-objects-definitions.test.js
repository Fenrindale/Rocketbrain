'use strict';

// Quick Definition of a row of Database Explorer and of a word of a console (docs/desktop-04920-explorer-row-keys.md), asked the way the
// key asks: through the commands of src/db/tree-keys-vscode.js and src/db/sql-quick-definition-vscode.js, with the tree, the usages, the
// data sources and the writers of the application behind them. Stand-ins are the editor and what a JDBC driver or a MariaDB server answers.
// Go to DDL and the templates of SQL Scripts read the same rows, so they are asked here too, as actions of src/db/tree-objects-vscode.js.

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { DatabaseSync } = require('node:sqlite');
const { SchemaTree } = require('../src/db/database-explorer-tree');
const { createSqliteProfileTree } = require('../src/db/sqlite-profile-tree');
const { createHSQLDBProfileTree, createSqlServerProfileTree } = require('../src/db/engine-trees');
const { registerJdbc } = require('../src/db/jdbc-vscode');
const { createDataSourcePlaces } = require('../src/db/data-source-places');
const { defaults } = require('../src/db/explorer-view-options');
const { createLiveConsoles } = require('../src/db/live/live-consoles');
const { switchOf } = require('../src/db/live/jdbc-source');
const { createTreeObjects } = require('../src/db/tree-objects-vscode');
const { registerSqlUsages } = require('../src/db/sql-usages-vscode');
const { COMMAND, registerSqlQuickDefinition } = require('../src/db/sql-quick-definition-vscode');
const { SCHEME, registerDefinitionPopup } = require('../src/db/definition-popup-vscode');
const { KEY, registerTreeKeys } = require('../src/db/tree-keys-vscode');
const { mysqlScript } = require('../src/db/managed-table-definition');
const { jdbcTable } = require('../src/db/jdbc-ddl');

class EventEmitter { constructor() { this.event = () => ({ dispose() {} }); } fire() {} dispose() {} }
class TreeItem { constructor(label, collapsibleState) { this.label = label; this.collapsibleState = collapsibleState; } }
class ThemeIcon { constructor(id) { this.id = id; } }

/**
 * The modules that answer Ctrl+Shift+I, put together as src/extension.js does. `wire(vscode)` gives { database, dbConnections, objectSources }.
 * A console is a document whose address names its data source.
 */
function desk(t, wire) {
  const commands = new Map(), providers = new Map(), shown = [], told = [];
  const vscode = { EventEmitter, TreeItem, ThemeIcon, SnippetString: class { constructor(value) { this.value = value; } }, TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
    Uri: { from: ({ scheme, path: place, query }) => ({ toString: () => `${scheme}:${place}?${query}` }) },
    workspace: { isTrusted: true, textDocuments: [], registerTextDocumentContentProvider(scheme, provider) { providers.set(scheme, provider); return { dispose: () => providers.delete(scheme) }; } },
    window: { activeTextEditor: undefined, showErrorMessage: async text => { told.push(text); }, showInformationMessage: async text => { told.push(text); }, showWarningMessage: async text => { told.push(text); },
      withProgress: (_options, work) => work({ report() {} }, { isCancellationRequested: false, onCancellationRequested: () => ({ dispose() {} }) }) }, ProgressLocation: { Notification: 15 },
    commands: { registerCommand(id, run) { commands.set(id, run); return { dispose: () => commands.delete(id) }; },
      async executeCommand(id, ...args) { if (commands.has(id)) return commands.get(id)(...args); if (id === 'rocketbrain.desktop.definitions.show') shown.push(args[0][0]); return undefined; } } };
  const { database, dbConnections, objectSources = {} } = wire(vscode), treeObjects = createTreeObjects(vscode, { database, dbConnections, objectSources });
  const usages = registerSqlUsages(vscode, { context: { globalState: { get: () => undefined, update: async () => {} } }, database, live: () => dbConnections.liveConsoles }), definitions = registerDefinitionPopup(vscode);
  const drops = [usages, definitions, registerSqlQuickDefinition(vscode, { lookUp: usages.underCaret, treeObjects, definitions }), registerTreeKeys(vscode, { database, dbConnections, treeObjects, definitions })];
  t.after(() => { for (const drop of drops) drop.dispose(); });
  // What the key ends with: the statement in the popup, or the message, marked with "!".
  const answer = () => { const [entry] = shown.splice(0), messages = told.splice(0); return entry ? providers.get(SCHEME).provideTextDocumentContent(entry.uri) : `! ${messages.join(' ')}`; };
  return { vscode, treeObjects,
    async onRow(row) { await commands.get(KEY + 'definition')(row); return answer(); },
    /** The caret stands in `word` of `text`, in a console of the data source `id`. */
    async onWord(id, text, word) {
      const caret = text.indexOf(word) + 1, active = { line: 0, character: caret, isEqual(other) { return other === this; } };
      const document = { uri: { scheme: 'file', source: id, toString: () => `file:///consoles/${id}.sql` }, languageId: 'sql', version: 1, isClosed: false, getText: () => text, offsetAt: () => caret };
      vscode.window.activeTextEditor = { document, selection: { active } };
      await commands.get(COMMAND)(); return answer();
    } };
}

const below = async (tree, row) => (await Promise.all((await tree.getChildren(row)).map(async child => [child, ...await below(tree, child)]))).flat();
const trail = row => { const names = []; for (let at = row; at; at = at.parent) names.unshift(String(at.label?.label ?? at.label)); return names.join(' > '); };

/**
 * What a driver answers about the tables of its schemas, to the tree and to a console alike. `schemas`: { schema: { table: { kind, columns, keys } } }.
 * `at` is where a connection works: its schema and, where the driver names one, its catalog, which the driver then names with every table.
 * The engine says which of the two its consoles change (src/db/live/jdbc-source.js).
 */
function driven(id, name, engine, at, schemas) {
  const objects = Object.entries(schemas).flatMap(([schema, tables]) => Object.entries(tables).map(([table, { kind = 'BASE TABLE' }]) => ({ ...at.catalog && { catalog: at.catalog }, schema, name: table, kind })));
  const saved = { id, revision: 'r1', profile: { name, schema: at.catalog ?? at.schema } }, shown = { hidden: [], connection: 'c1' }, inside = schema => object => !schema || object.schema === schema;
  const adapter = { list: () => [saved], closeSaved() {}, consoleRoute: () => ({ profile: {}, credential: {}, database: at.catalog ?? at.schema }),
    // Database Explorer keeps what it read; a table made since then is not among its rows. `hidden` has the name of such a table, alone or behind its schema.
    // `connection` names the connection the source has now: the rows of an earlier one belong to a session that is gone.
    session: () => ({ profileId: id, revision: 'r1', connectionId: shown.connection, connection: at, objects: objects.filter(object => !shown.hidden.includes(object.name) && !shown.hidden.includes(`${object.schema}.${object.name}`)) }),
    describeObject: async ({ object }) => { const { columns, keys = [], indexes = [], viewDefinition } = schemas[object.schema][object.name]; return { columns, keys, indexes, viewDefinition }; } };
  const connection = { state: () => ({ open: true, ...at }), server: { version: '2' }, closed: () => false, close: async () => {},
    tables: async ({ schema }) => ({ tables: objects.filter(inside(schema)).map(object => ({ name: object.name, kind: object.kind })), truncated: false }),
    columns: async ({ schema }) => ({ columns: objects.filter(inside(schema)).flatMap(object => schemas[object.schema][object.name].columns.map(column => ({ table: object.name, ...column }))) }) };
  return { adapter, shown, source: { engine, dialect: engine, switches: switchOf(engine), connect: async () => connection } };
}

/** Database Explorer with a SQLite file and two data sources of JDBC drivers. One of them stands in a folder of data sources. */
async function explorer(t, options = () => defaults) {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-definitions-')), file = path.join(folder, 'shelves.sqlite'), db = new DatabaseSync(file);
  db.exec(`create table shelf(id integer primary key, title text not null default 'none');
    create view titles as select title, id from shelf;
    create virtual table memo using fts5(body, mark unindexed);
    create virtual table area using rtree(id, low, high)`);
  db.close();
  t.after(() => fs.rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const text = { name: 'TITLE', typeName: 'CHARACTER VARYING', precision: 40, defaultValue: "'none'" }, number = { name: 'ID', typeName: 'INTEGER', nullable: false };
  // The one catalog of HSQLDB is called PUBLIC like its first schema, and every table names it, also those of another schema.
  const driver = driven('driven', 'driven source', 'hsqldb', { catalog: 'PUBLIC', schema: 'PUBLIC' }, {
    PUBLIC: { SHELF: { columns: [number, text], keys: [{ name: 'SHELF_PK', primary: true, columns: ['ID'] }] }, SHELF_OLD: { columns: [number] }, SHELF_LENT: { columns: [number] }, FRESH: { columns: [number] }, TITLES: { kind: 'VIEW', columns: [text], viewDefinition: 'SELECT TITLE FROM PUBLIC.SHELF' } },
    SPARE: { SHELF: { columns: [{ name: 'CODE', typeName: 'INTEGER' }] }, BARE: { columns: [] } } });
  driver.shown.hidden.push('FRESH');
  // SQL Server can keep an index on a view.
  const served = driven('served', 'served source', 'sqlserver', { catalog: 'STORE' }, { dbo: { SHELF: { columns: [number] }, STOCK: { columns: [number] }, SOLD: { kind: 'VIEW', columns: [number], indexes: [{ name: 'SOLD_ID', columns: ['ID'] }] } },
    sales: { STOCK: { columns: [number], keys: [{ name: 'STOCK_PK', primary: true, columns: ['ID'] }] } } }), drivers = { hsqldb: driver, sqlserver: served };
  // Go to DDL hands the editor what to show: the statement and the place of the caret in it.
  let live, tree; const opened = [], objectSources = { openSourceDefinition: async ({ object, read }) => { opened.push({ object, ...await read() }); }, locateSourceDefinition: async ({ object, read }) => ({ object, ...await read() }) };
  const h = desk(t, vscode => {
    const lite ={ list: () => [{ id: 'lite', revision: 'r1', profile: { id: 'lite', name: 'shelves.sqlite', file } }] }, sqlite = createSqliteProfileTree(vscode, { adapter: lite, options });
    tree = new SchemaTree({ desktop: true, mysql: false, sampleData: false }, vscode, options);
    tree.attachSqliteSource(sqlite); tree.attachHSQLDBSource(createHSQLDBProfileTree(vscode, { adapter: driver.adapter, options })); tree.attachSqlServerSource(createSqlServerProfileTree(vscode, { adapter: served.adapter, options }));
    tree.places = createDataSourcePlaces({ get: () => ({ order: [], folders: { driven: 'work/kept' } }), update: async () => {} });
    const database = { databaseExplorerChildren: row => tree.getChildren(row), selectedDatabaseExplorerItem: () => undefined,
      describeEditorFile: uri => ({ kind: 'console', profileId: uri.source }), liveConsoleDialect: document => live.find(document.uri.source)?.dialect,
      // A console without a session reads what its data source holds, as sourceCatalog of src/database-workbench.js does.
      profileCatalog: { key: document => live.catalogKey(document.uri.source), read: document => live.catalog(document.uri.source) } };
    live = createLiveConsoles({ execute: vscode.commands.executeCommand, database, sources: { source: ({ engine }) => drivers[engine].source }, sqliteTree: sqlite, sqliteAdapter: lite, adapters: { hsqldb: driver.adapter, sqlserver: served.adapter } });
    t.after(() => tree.dispose());
    return { database, dbConnections: { liveConsoles: live }, objectSources, sqlite };
  });
  const rows = await below(tree, undefined), row = place => { const found = rows.find(item => trail(item) === place); assert.ok(found, `${place} is a row`); return found; };
  /** What a template of SQL Scripts writes into the console of the data source of a row. */
  const template = async (kind, item) => {
    const written = [];
    h.vscode.window.activeTextEditor = { document: { languageId: 'sql', lineCount: 1, lineAt: () => ({ text: '', range: {} }) }, insertSnippet: async snippet => { written.push(snippet.value); return true; } };
    await h.treeObjects[kind](item); return written.join('\n');
  };
  return { ...h, tree, rows, row, driver, opened, template };
}

test('SQLite: a column shows its own statement, in the tree and in a console, and a column of a view shows the view', async t => {
  const { onRow, onWord, row, tree } = await explorer(t), at = place => onRow(row(`shelves.sqlite > main > ${place}`));
  const title = "alter table shelf\n    add title text default 'none' not null;\n\n", view = 'CREATE VIEW titles as select title, id from shelf;\n\n';
  assert.equal(await at('tables > shelf > columns > title'), title);
  assert.equal(await at('tables > shelf > columns > id'), 'alter table shelf\n    add id integer;\n\n');
  assert.equal(await at('views > titles > columns > title'), view);
  assert.equal(await at('views > titles'), view);
  // The file's list of objects and a virtual table are tables of the tree, so their columns have a statement too.
  assert.equal(await at('tables > sqlite_master > columns > tbl_name'), 'alter table sqlite_master\n    add tbl_name TEXT;\n\n');
  assert.equal(await at('virtual tables > memo > columns > body'), 'alter table memo\n    add body;\n\n');
  assert.equal(await at('virtual tables > memo > columns > mark'), 'alter table memo\n    add mark;\n\n', 'a word for the module is no type');
  assert.equal(await at('virtual tables > area > columns > low'), 'alter table area\n    add low REAL;\n\n');
  assert.match(await at('tables > sqlite_master'), /^create table main\.sqlite_master\n/u);
  // The same in a console of the file.
  assert.equal(await onWord('lite', 'select title from shelf', 'title'), title);
  assert.equal(await onWord('lite', 'select title from titles', 'title'), view);
  assert.equal(await onWord('lite', 'select t.id from titles t where t.title is null', 'title'), view);
  assert.equal(await onWord('lite', 'update shelf set title = 1', 'title'), title);
  assert.equal(await onWord('lite', 'select title from titles', 'titles'), view);
  assert.match(await onWord('lite', 'select title from shelf', 'shelf'), /^create table main\.shelf\n\(\n {4}id {4}integer\n/u);
  assert.equal(await onWord('lite', 'select mark from memo', 'mark'), 'alter table memo\n    add mark;\n\n');
  assert.equal(await onWord('lite', 'select title from shelf', 'from'), '! No SQL definition is available at the cursor.');
  // Quick Documentation of the same row reads the same column.
  const documented = await tree.sqliteSource.rowDocumentation(row('shelves.sqlite > main > tables > sqlite_master > columns > tbl_name'));
  assert.equal(documented.code, 'alter table sqlite_master\n    add tbl_name TEXT;');
});

test('a JDBC source: a word of a console gets the row of its table, which tells what the driver knows of it', async t => {
  const { onRow, onWord, row, treeObjects, driver } = await explorer(t), at = place => onRow(row(`work > kept > driven source > ${place}`));
  const title = "alter table SHELF\n    add TITLE CHARACTER VARYING(40) default 'none';\n\n";
  const table = "create table PUBLIC.SHELF\n(\n    ID    INTEGER not null\n        constraint SHELF_PK\n            primary key,\n    TITLE CHARACTER VARYING(40) default 'none'\n);\n\n";
  assert.equal(await at('PUBLIC > tables > SHELF > columns > TITLE'), title);
  assert.equal(await at('PUBLIC > tables > SHELF'), table);
  assert.equal(await onWord('driven', 'select TITLE from SHELF', 'TITLE'), title);
  assert.equal(await onWord('driven', 'select TITLE from SHELF', 'SHELF'), table);
  assert.equal(await onWord('driven', 'select s.ID from SHELF s', 'ID'), 'alter table SHELF\n    add ID INTEGER not null;\n\n', 'the table of the schema the console works in, not the one of that name in SPARE');
  assert.equal(await onWord('driven', 'select ID from SHELF_OLD', 'SHELF_OLD'), 'create table PUBLIC.SHELF_OLD\n(\n    ID INTEGER not null\n);\n\n');
  const view = 'create view PUBLIC.TITLES (TITLE) as\nSELECT TITLE FROM PUBLIC.SHELF\n;\n\n';
  assert.equal(await onWord('driven', 'select TITLE from TITLES', 'TITLES'), view);
  assert.equal(await onWord('driven', 'select TITLE from TITLES', 'TITLE'), view);
  assert.equal(await at('PUBLIC > views > TITLES'), view);
  assert.equal(await at('PUBLIC > views > TITLES > columns > TITLE'), view);
  const missing = '! Quick Definition: FRESH is not among the tables Database Explorer shows of this data source. Refresh Database Explorer.';
  assert.equal(await onWord('driven', 'select ID from FRESH', 'FRESH'), missing);
  assert.equal(await onWord('driven', 'select ID from FRESH', 'ID'), missing);
  driver.shown.hidden.push('SHELF', 'SHELF_OLD', 'SHELF_LENT', 'TITLES');
  assert.match(await onWord('driven', 'select TITLE from SHELF', 'SHELF'), /^! Quick Definition: SHELF is not among the tables/u, 'nothing is written for a table without a row');
  driver.shown.hidden.length = 0;
  // Nor is a table of the console's schema that has no row yet the table of its name in another schema.
  driver.shown.hidden.push('PUBLIC.SHELF');
  assert.match(await onWord('driven', 'select TITLE from SHELF', 'SHELF'), /^! Quick Definition: SHELF is not among the tables/u, 'SPARE.SHELF is another table');
  assert.match(await onWord('driven', 'select s.ID from SHELF s', 'ID'), /^! Quick Definition: SHELF is not among the tables/u);
  driver.shown.hidden.length = 0;
  // A console of SQL Server works in a catalog, and the tree shows the schemas in it: the table is the one of that name, written with the schema of its row.
  assert.equal(await onWord('served', 'select ID from SHELF', 'SHELF'), 'create table dbo.SHELF\n(\n    ID INTEGER not null\n);\n\n');
  assert.equal(await onWord('served', 'select ID from SHELF', 'ID'), 'alter table SHELF\n    add ID INTEGER not null;\n\n');
  assert.equal(await onWord('served', 'select ID from STOCK', 'STOCK'), '! Quick Definition: More than one schema of this data source has a table STOCK.', 'the word does not say which of the two');
  // Dump to DDL Data Source of a column writes its table, which the row of the column stands below.
  const dump = await treeObjects.dumpOf(row('work > kept > driven source > PUBLIC > tables > SHELF > columns > TITLE'));
  assert.deepEqual(dump.objects.map(object => object.name), ['SHELF']); assert.equal(await dump.objects[0].write(), table);
  assert.throws(() => jdbcTable({ name: 'SHELF', detail: {}, dialect: 'hsqldb' }), /has not read the table SHELF/u);
});

test('a JDBC source: the row of a table is found wherever the view options put it', async t => {
  const options = () => ({ ...defaults, databasesAndSchemas: true, groupSchemaObjects: false, objectsByPrefix: true, elementsUnderSchema: true });
  const { onRow, onWord, row, treeObjects } = await explorer(t, options);
  assert.ok(row('work > kept > driven source > schemas > PUBLIC > SHELF_ > SHELF_OLD'), 'the tables stand in a folder of their names, below a folder of the schemas');
  assert.equal(await onWord('driven', 'select ID from SHELF_OLD', 'SHELF_OLD'), 'create table PUBLIC.SHELF_OLD\n(\n    ID INTEGER not null\n);\n\n');
  assert.equal(await onWord('driven', 'select TITLE from SHELF', 'TITLE'), "alter table SHELF\n    add TITLE CHARACTER VARYING(40) default 'none';\n\n");
  // A key that stands below its schema has no row of its table above it, so its table is found by its name too.
  const key = row('work > kept > driven source > schemas > PUBLIC > keys > SHELF_PK');
  assert.equal(await onRow(key), 'alter table PUBLIC.SHELF\n    add constraint SHELF_PK\n        primary key (ID);\n\n');
  assert.match(await (await treeObjects.dumpOf(key)).objects[0].write(), /^create table PUBLIC\.SHELF\n\(\n {4}ID {4}INTEGER not null\n/u);
  const other = row('served source > schemas > sales > keys > STOCK_PK');
  assert.equal(await onRow(other), 'alter table sales.STOCK\n    add constraint STOCK_PK\n        primary key (ID);\n\n', 'the table of its own schema, though dbo has one of the name');
  assert.match(await (await treeObjects.dumpOf(other)).objects[0].write(), /^create table sales\.STOCK\n/u, 'Dump to DDL Data Source asks with the row, which says where it stands');
  const hidden = await explorer(t, () => ({ ...defaults, hiddenKinds: ['table'] }));
  assert.match(await hidden.onWord('driven', 'select TITLE from SHELF', 'SHELF'), /^! Quick Definition: SHELF is not among the tables Database Explorer shows/u);
});

test('a key that stands below its schema goes to the definition of its table, and an INSERT for it names the columns of that table', async t => {
  const inTable = await explorer(t), inSchema = await explorer(t, () => ({ ...defaults, databasesAndSchemas: true, groupSchemaObjects: false, objectsByPrefix: true, elementsUnderSchema: true }));
  // Go to DDL of a key in its table: the definition of the table, with the caret on the name of the key.
  await inTable.treeObjects.goToDdl(inTable.row('work > kept > driven source > PUBLIC > tables > SHELF > keys > SHELF_PK'));
  const [shown] = inTable.opened.splice(0);
  assert.match(shown.text, /^(?:--[^\n]*\n)*create table SHELF\n\(\n {4}ID {4}INTEGER not null\n {8}constraint SHELF_PK\n {12}primary key,\n {4}TITLE CHARACTER VARYING\(40\) default 'none'\n\);\n/u);
  assert.equal(shown.text.slice(shown.at, shown.at + 8), 'SHELF_PK');
  // Below the schema no row of the table stands above the key. The table was read all the same, and the key goes to the same place in it.
  await inSchema.treeObjects.goToDdl(inSchema.row('work > kept > driven source > schemas > PUBLIC > keys > SHELF_PK'));
  assert.deepEqual(inSchema.opened.splice(0), [shown]);
  await inSchema.treeObjects.goToDdl(inSchema.row('served source > schemas > sales > keys > STOCK_PK'));
  const [{ object, text, at }] = inSchema.opened.splice(0);
  assert.deepEqual(object, { schema: 'sales', name: 'STOCK', kind: 'table' });
  assert.match(text, /create table STOCK\n\(\n {4}ID INTEGER not null\n {8}constraint STOCK_PK\n/u, 'the table of its own schema, though dbo has one of the name');
  assert.equal(text.slice(at, at + 8), 'STOCK_PK');
  // SQL Scripts ▸ Insert rows into a table lists the columns of the table of the key, wherever the key stands.
  const insert = 'insert into ${1:SHELF} (ID, TITLE)\nvalues ($2);';
  assert.equal(await inTable.template('insertRows', inTable.row('work > kept > driven source > PUBLIC > tables > SHELF > keys > SHELF_PK')), insert);
  assert.equal(await inSchema.template('insertRows', inSchema.row('work > kept > driven source > schemas > PUBLIC > keys > SHELF_PK')), insert);
  // The same in a SQLite file, whose keys have no names: below the schema the one of shelf is told by its table.
  const lite = 'insert into ${1:shelf} (id, title)\nvalues ($2);', keyOfShelf = inSchema.rows.find(item => trail(item) === 'shelves.sqlite > schemas > main > keys > key #1' && item.owner === 'shelf');
  assert.ok(keyOfShelf, 'the key of shelf is a row below the schema');
  assert.equal(await inTable.template('insertRows', inTable.row('shelves.sqlite > main > tables > shelf > keys > key #1')), lite);
  assert.equal(await inSchema.template('insertRows', keyOfShelf), lite);
  // An index of a view has no table among the rows. Below the schema its INSERT keeps the empty list, and there is no definition to go to.
  const ofView = inSchema.row('served source > schemas > dbo > indexes > SOLD_ID');
  assert.equal(await inSchema.template('insertRows', ofView), 'insert into ${1:dbo.SOLD} ()\nvalues ($2);');
  await assert.rejects(inSchema.treeObjects.goToDdl(ofView), { message: 'SOLD is not among the tables Database Explorer shows of this data source. Refresh Database Explorer.' });
  assert.deepEqual(inSchema.opened, []);
});

test('a JDBC source: a row whose connection was replaced is refused, and not written as a table without columns', async t => {
  const { onRow, row, tree, treeObjects, opened, template, driver } = await explorer(t), at = place => row(`work > kept > driven source > ${place}`);
  const shelf = at('PUBLIC > tables > SHELF'), title = at('PUBLIC > tables > SHELF > columns > TITLE'), tables = at('PUBLIC > tables'), schema = at('PUBLIC'), bare = at('SPARE > tables > BARE');
  // A table without columns that was read is written as it is.
  assert.equal(await onRow(bare), 'create table SPARE.BARE\n(\n\n);\n\n');
  assert.equal(await template('insertRows', bare), 'insert into ${1:SPARE.BARE} ()\nvalues ($2);');
  // The source connects again. The rows from before belong to a connection that is gone: they read nothing, which is not the same.
  driver.shown.connection = 'c2';
  const unread = name => `Database Explorer has not read the table ${name}. Refresh Database Explorer.`, { describeObject } = driver.adapter, asked = [];
  driver.adapter.describeObject = target => { asked.push(target.object.name); return describeObject(target); };
  assert.equal(await onRow(bare), `! ${unread('BARE')}`);
  assert.equal(await onRow(shelf), `! ${unread('SHELF')}`);
  assert.equal(await onRow(title), `! ${unread('SHELF')}`);
  await assert.rejects(treeObjects.goToDdl(shelf), { message: unread('SHELF') });
  await assert.rejects(treeObjects.goToDdl(title), { message: unread('SHELF') });
  assert.deepEqual(opened, []);
  // Generate DDL of a folder and of a schema, and Dump to DDL Data Source.
  await assert.rejects(treeObjects.copyDdl(tables), { message: unread('SHELF') });
  await assert.rejects(treeObjects.copyDdl(schema), { message: unread('SHELF') });
  await assert.rejects((await treeObjects.dumpOf(shelf)).objects[0].write(), { message: unread('SHELF') });
  // None of this asked the driver: what such a row would ask for belongs to a connection the driver no longer has.
  assert.deepEqual(asked, []);
  // Database Explorer shows below such a row what the row in its place now has, which reads its table over the connection of now.
  const [inside] = await tree.getChildren(shelf); assert.notEqual(inside.parent, shelf); assert.deepEqual([shelf.isCurrent(), inside.parent.isCurrent(), asked], [false, true, ['SHELF']]);
  // The rows of the connection the source has now read their tables.
  const fresh = (await below(tree, undefined)).find(item => trail(item) === trail(shelf));
  assert.notEqual(fresh, shelf);
  assert.match(await onRow(fresh), /^create table PUBLIC\.SHELF\n\(\n {4}ID {4}INTEGER not null\n/u);
  assert.ok(asked.includes('SHELF'), 'these rows ask the driver');
  // Until the source connects once more while the driver is being asked.
  driver.adapter.describeObject = async target => { const told = await describeObject(target); driver.shown.connection = 'c3'; return told; };
  assert.equal(await onRow(fresh), `! ${unread('SHELF')}`);
});

test('a data source of an added driver: a word of a console gets the row of its table, and a part below that row the statement that adds it', async t => {
  // The data source as its dialog saves it (src/db/jdbc-vscode.js). What its driver answers stands in for the connection.
  const id = '00000000-0000-4000-a000-000000000493', number = { name: 'id', typeName: 'int4', nullable: false }, text = { name: 'title', typeName: 'varchar', precision: 40 };
  const saved = { version: 2, profiles: [{ id, name: 'added source', selectedVersion: id, versions: [{ id, name: 'driver', jar: path.resolve('postgresql.jar'), driverClass: 'org.postgresql.Driver', sha256: 'b'.repeat(64), size: 1024, libraries: [] }],
    postgresql: { host: '127.0.0.1', port: 5432, database: 'reports', schema: 'public', tls: 'loopback' } }] };
  const driver = driven(id, 'added source', 'postgresql', { catalog: 'reports', schema: 'public' }, {
    public: { events: { columns: [number, text], keys: [{ name: 'events_pkey', primary: true, columns: ['id'] }] }, seen: { kind: 'VIEW', columns: [text] } }, kept: { events: { columns: [number] } } });
  // What the source is connected with now, and a moment in which that changes: `listed(row)` is told every row whose rows below were just read.
  let live, tree; const now = { active: id, connection: 'c1', listed() {} };
  const { onRow, onWord } = desk(t, vscode => {
    const state = new Map([['rocketbrain.jdbc.profiles.v1', saved]]), context = { subscriptions: [], workspaceState: { get: (key, fallback) => structuredClone(state.get(key) ?? fallback), update: async (key, value) => { state.set(key, structuredClone(value)); } } };
    tree = new SchemaTree({ desktop: true, mysql: false, sampleData: false }, vscode, () => defaults);
    const jdbc = registerJdbc(vscode, context, { attachJdbcSource: source => tree.attachJdbcSource(source), refreshDatabaseExplorer() {} }), objects = () => driver.adapter.session().objects;
    Object.assign(jdbc, { active: () => ({ id: now.active, name: 'added source' }), connectionId: () => now.connection, catalog: () => ({ connection: { schema: 'public' }, objects: objects() }), supportsPostgreSqlPlans: () => true,
      describe: index => driver.adapter.describeObject({ object: objects()[index] }), consoleRoute: () => ({ profile: {}, credential: {}, database: 'public' }) });
    const database = { databaseExplorerChildren: async row => { const found = await tree.getChildren(row); now.listed(row); return found; }, selectedDatabaseExplorerItem: () => undefined,
      describeEditorFile: uri => ({ kind: 'console', profileId: uri.source }), liveConsoleDialect: document => live.find(document.uri.source)?.dialect,
      profileCatalog: { key: document => live.catalogKey(document.uri.source), read: document => live.catalog(document.uri.source) } };
    live = createLiveConsoles({ execute: vscode.commands.executeCommand, database, sources: { source: () => driver.source }, jdbc });
    t.after(() => { tree.dispose(); jdbc.dispose(); });
    return { database, dbConnections: { liveConsoles: live } };
  });
  const rows = await below(tree, undefined), row = place => { const found = rows.find(item => trail(item) === place); assert.ok(found, `${place} is a row`); return found; };
  assert.equal(row('added source > public > tables > events').kind, 'jdbc-object', 'a row that the keys of Database Explorer do not know');
  const table = 'create table public.events\n(\n    id    int4 not null\n        constraint events_pkey\n            primary key,\n    title varchar(40)\n);\n\n';
  assert.equal(await onWord(id, 'select title from events', 'events'), table, 'the table of the schema the console works in, not the one in kept');
  assert.equal(await onWord(id, 'select title from events', 'title'), 'alter table events\n    add title varchar(40);\n\n');
  assert.equal(await onWord(id, 'select title from seen', 'seen'), '! Quick Definition: The JDBC driver gives no definition of a view.');
  // The rows below such a table know it, and what is written for them changes that table and makes none of their own name.
  assert.equal(await onRow(row('added source > public > tables > events > columns > title')), 'alter table events\n    add title varchar(40);\n\n');
  assert.equal(await onRow(row('added source > public > tables > events > keys > events_pkey')), 'alter table public.events\n    add constraint events_pkey\n        primary key (id);\n\n');
  // A row reads its table over the connection it was made for. When the source gets another one while a definition is being written, the row
  // tells nothing more, and nothing is not a table without columns. The table that has its place in the new list of objects is not read either.
  const unread = '! Quick Definition: Database Explorer has not read the table events. Refresh Database Explorer.', tables = row('added source > public > tables');
  const { describeObject } = driver.adapter, asked = [];
  driver.adapter.describeObject = target => { asked.push(target.object.name); return describeObject(target); };
  now.listed = from => { if (from?.id === tables.id) now.connection = 'c2'; };
  assert.equal(await onWord(id, 'select title from events', 'events'), unread);
  assert.deepEqual(asked, [], 'a row of the connection before does not ask the driver, whose list has other numbers now');
  now.listed = () => {};
  assert.equal(await onWord(id, 'select title from events', 'events'), table, 'the rows of the connection it has now read again');
  // The same when another data source is connected in its place. Database Explorer shows below such a row what it showed before: nothing.
  const events = row('added source > public > tables > events'), refused = { message: 'Database Explorer has not read the table events. Refresh Database Explorer.' };
  now.connection = 'c1';
  assert.deepEqual((await events.details()).columns.map(column => column.name), ['id', 'title'], 'the row of the first connection reads over it');
  now.active = 'another source';
  const left = await events.details();
  assert.throws(() => jdbcTable({ name: 'events', detail: left, dialect: 'postgresql' }), refused);
  assert.deepEqual(await tree.getChildren(events), []);
  assert.deepEqual(asked, ['events', 'events'], 'the driver was asked twice, each time by a row of the connection it had, and not for the other data source');
  // And when the source connects again while the driver is being asked about the table.
  now.active = id;
  driver.adapter.describeObject = async target => { const told = await describeObject(target); now.connection = 'c3'; return told; };
  const late = await events.details();
  assert.throws(() => jdbcTable({ name: 'events', detail: late, dialect: 'postgresql' }), refused);
});

test('MariaDB: a column of a view shows the view, and a counter that waits for its key is still one', async t => {
  // What SHOW CREATE answers, and the catalog as src/db/metadata.js gives it.
  const made = { table: { shelf: 'CREATE TABLE `shelf` (\n  `id` int(11) NOT NULL AUTO_INCREMENT COMMENT \'the number\',\n  `title` varchar(40) DEFAULT NULL,\n  KEY `by_id` (`id`)\n) ENGINE=InnoDB' },
    view: { titles: 'CREATE ALGORITHM=UNDEFINED DEFINER=`keeper`@`localhost` SQL SECURITY DEFINER VIEW `titles` AS select `shelf`.`title` AS `title` from `shelf`' } };
  const loaded = [], load = async object => { loaded.push([object.kind, object.name]); return { object, dialect: 'mariadb', source: made[object.kind][object.name] }; };
  const query = async sql => ({ rows: sql.includes('SCHEMATA') ? [['InnoDB', 'utf8mb4_general_ci', '']] : sql.includes('VIEW_DEFINITION') ? [['select `home`.`shelf`.`title` AS `title` from `home`.`shelf`']] : [] });
  const column = name => ({ name, type: 'int' }), catalog = { database: 'home', dialect: 'mariadb', tables: [{ name: 'shelf', kind: 'table', columns: [column('id'), column('title')] }], views: [{ name: 'titles', kind: 'view', columns: [column('title')] }] };
  const bound = { catalogConnection: 'c', catalogEpoch: 1, catalogDatabase: 'home' }, source = { kind: 'profile', profileId: 'home' }, schema = { kind: 'schema', schemaName: 'home', parent: source, ...bound };
  const rowOf = (name, kind, part) => { const table = { kind: 'table', table: { name, kind }, parent: schema, ...bound }; return { kind: 'column', label: part, table: table.table, column: { name: part }, parent: table, ...bound }; };
  const { onRow, onWord } = desk(t, () => ({ dbConnections: { list: () => [{ id: 'home', profile: { name: 'home server' } }] }, objectSources: { sourceReaders: () => ({ script: (what, options) => mysqlScript(what, query, load, options) }) },
    database: { describeEditorFile: uri => ({ kind: 'console', profileId: uri.source }), profileCatalog: { key: () => 'read once', read: async () => structuredClone(catalog) }, liveCatalogSnapshot: () => structuredClone(catalog),
      liveCatalogIdentity: () => ({ connection: 'c', epoch: 1, database: 'home' }), activeConnectionProfile: () => ({ id: 'home', name: 'home server' }) } }));
  const counter = "alter table shelf\n    add id int auto_increment comment 'the number';\n\n", view = await onWord('home', 'select title from titles', 'titles');
  assert.equal(view, 'create definer = keeper@`localhost` view home.titles as\nselect `home`.`shelf`.`title` AS `title`\nfrom `home`.`shelf`;\n\n');
  assert.equal(await onWord('home', 'select title from titles', 'title'), view);
  assert.equal(await onWord('home', 'select id, title from shelf', 'id'), counter);
  assert.equal(await onWord('home', 'select id, title from shelf', 'title'), 'alter table shelf\n    add title varchar(40) null;\n\n');
  assert.deepEqual(loaded.splice(0), [['view', 'titles'], ['view', 'titles'], ['table', 'shelf'], ['table', 'shelf']]);
  assert.equal(await onRow(rowOf('shelf', 'table', 'id')), counter);
  assert.equal(await onRow(rowOf('titles', 'view', 'title')), view);
  assert.deepEqual(loaded, [['table', 'shelf'], ['view', 'titles']]);
});

test('the definition behind a name of a console is found without opening it, for a file and for a driver', async t => {
  const { treeObjects, opened } = await explorer(t), find = async (source, target) => { const { object, text, at } = await treeObjects.locateDefinition({ source }, target); return [object, /^\w+/u.exec(text.slice(at))[0]]; };
  assert.deepEqual(await find('lite', { kind: 'table', schema: 'main', name: 'shelf' }), [{ schema: 'main', name: 'shelf', kind: 'table' }, 'shelf']);
  assert.deepEqual(await find('lite', { kind: 'column', schema: 'main', table: 'shelf', tableKind: 'table', name: 'title' }), [{ schema: 'main', name: 'shelf', kind: 'table' }, 'title']);
  assert.deepEqual(await find('driven', { kind: 'table', schema: 'PUBLIC', name: 'SHELF' }), [{ schema: 'PUBLIC', name: 'SHELF', kind: 'table' }, 'SHELF']);
  assert.deepEqual(await find('driven', { kind: 'column', schema: 'PUBLIC', table: 'SHELF', tableKind: 'table', name: 'TITLE' }), [{ schema: 'PUBLIC', name: 'SHELF', kind: 'table' }, 'TITLE']);
  assert.deepEqual(await find('driven', { kind: 'view', schema: 'PUBLIC', name: 'TITLES' }), [{ schema: 'PUBLIC', kind: 'view', name: 'TITLES' }, 'TITLES']);
  // A file of no data source, and one of MySQL, are not looked up here.
  assert.equal(await treeObjects.locateDefinition({ source: 'gone' }, { kind: 'table', name: 'shelf' }), undefined);
  assert.deepEqual(opened, []);
});
