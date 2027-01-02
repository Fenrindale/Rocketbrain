'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { createTreeRows } = require('../src/db/source-tree');
const { driverDetail, schemasOf } = require('../src/db/engine-tree');
const { typeText } = require('../src/db/column-type');
const { mysqlDetail } = require('../src/db/mysql-tree-detail');
const { createExplorerViewOptions, defaults, KINDS } = require('../src/db/explorer-view-options');
const { createSqliteProfileTree } = require('../src/db/sqlite-profile-tree');
const { SchemaTree } = require('../src/db/database-explorer-tree');
const { createSqlFileProfiles } = require('../src/db/sql-file-profiles');

class TreeItem { constructor(label, collapsibleState) { this.label = label; this.collapsibleState = collapsibleState; } }
const vscode = { TreeItem, ThemeIcon: class { constructor(id) { this.id = id; } }, TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 }, workspace: { isTrusted: true },
  EventEmitter: class { constructor() { this.event = () => ({ dispose() {} }); } fire() {} dispose() {} }, Uri: { parse: text => ({ path: text.replace(/^file:\/\//u, ''), fsPath: text, toString: () => text }) } };
const line = row => row.label + (row.description ? ' | ' + row.description : '');
/** The rows below a row as lines, those of the named rows indented below them. */
async function lines(row, open = () => true, depth = '') {
  const found = [];
  for (const child of await row.children()) {
    found.push(depth + line(child));
    if (child.children && open(child.label)) found.push(...await lines(child, open, depth + '  '));
  }
  return found;
}

test('a SQLite source shows its schema, its folders with counts and what the statements of its tables say', async t => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-tree-')), file = path.join(folder, 'stock.sqlite'), db = new DatabaseSync(file);
  db.exec(`CREATE TABLE shelf(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL DEFAULT 'x', width REAL CHECK (width > 0));
    CREATE TABLE box(id INTEGER, part TEXT, shelf_id INTEGER CONSTRAINT box_shelf REFERENCES shelf(id), CONSTRAINT box_pk PRIMARY KEY (id, part));
    CREATE UNIQUE INDEX shelf_name ON shelf(name); CREATE INDEX box_part ON box(part DESC);
    CREATE VIEW wide AS SELECT id, name FROM shelf WHERE width > 10;
    CREATE TRIGGER shelf_added AFTER INSERT ON shelf BEGIN SELECT 1; END;`);
  db.close();
  t.after(() => fs.rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const options = { ...defaults }, objects = [{ name: 'box', kind: 'table' }, { name: 'shelf', kind: 'table' }, { name: 'wide', kind: 'view' }];
  const tree = createSqliteProfileTree(vscode, { options: () => options, adapter: { list: () => [{ id: 'a', revision: 'b', profile: { name: 'stock', file } }] },
    sqlite: { file: () => file, source: () => ({ snapshotSha256: 'x' }), catalog: async () => ({ objects }) } });
  const [source] = tree.getChildren(), open = label => !['Server Objects', 'sqlite_master', 'sqlite_sequence'].includes(label);
  assert.equal(line(source), 'stock | 1');
  assert.deepEqual(await lines(source, open), ['main', '  tables | 4',
    '    box', '      columns | 3', '        id | INTEGER', '        part | TEXT', '        shelf_id | INTEGER', '      keys | 1', '        box_pk | (id, part)',
    '      foreign keys | 1', '        box_shelf | (shelf_id) → shelf (id)', '      indexes | 2', '        sqlite_autoindex_box_1 | (id, part) UNIQUE', '        box_part | (part DESC)',
    '    shelf', '      columns | 3', '        id | INTEGER (auto increment)', `        name | TEXT = 'x'`, '        width | REAL', '      keys | 1', '        key #1 | (id)',
    '      indexes | 1', '        shelf_name | (name) UNIQUE', '      checks | 1', '        check #1 | (width > 0)', '      triggers | 1', '        shelf_added | after insert',
    '    sqlite_master', '    sqlite_sequence', '  views | 1', '    wide', '      columns | 2', '        id | INTEGER', '        name | TEXT', 'Server Objects']);
});

const outline = objects => ({ schemas: [{ name: 'shop', objects: objects.map(([name, kind, detail = {}]) => ({ name, kind, comment: detail.comment, details: () => ({ columns: [], ...detail }), row: {} })) }] });
const sample = () => outline([['item_10', 'table'], ['item_2', 'table'], ['sale', 'table', { comment: 'Sales', columns: [{ name: 'id', type: 'INT', primaryKey: true, comment: 'Number' }], keys: [{ name: 'PRIMARY', primary: true, columns: ['id'] }], indexes: [{ name: 'by_day', columns: ['day'] }] }],
  ['recent', 'view'], ['total', 'materialized view'], ['rates', 'dictionary']]);
/** The rows of the sample with some options changed. */
function drawn(changes = {}, open) {
  const rows = createTreeRows(vscode, () => ({ ...defaults, ...changes })), root = new TreeItem('source');
  root.children = () => rows.outlineRows(root, sample());
  return lines(root, open);
}

test('the folders of the objects follow View Options', async () => {
  const kinds = label => ['shop', 'schemas'].includes(label), all = () => true;
  assert.deepEqual(await drawn({}, kinds), ['shop', '  tables | 3', '  views | 1', '  materialized views | 1', '  dictionaries | 1']);
  assert.deepEqual(await drawn({ databasesAndSchemas: true }, kinds), ['schemas | 1', '  shop', '    tables | 3', '    views | 1', '    materialized views | 1', '    dictionaries | 1']);
  assert.deepEqual((await drawn({ showEmptyGroups: true }, label => kinds(label) || label === 'tables' || label === 'item_2')).slice(0, 10),
    ['shop', '  tables | 3', '    item_2', '      columns', '      keys', '      foreign keys', '      indexes', '      checks', '      triggers', '    item_10']);
  assert.deepEqual(await drawn({ groupSchemaObjects: false }, kinds), ['shop', '  item_2', '  item_10', '  rates', '  recent', '  sale', '  total']);
  assert.deepEqual((await drawn({ groupSchemaObjects: false, naturalOrder: false }, kinds)).slice(1, 3), ['  item_10', '  item_2']);
  assert.deepEqual((await drawn({ objectsByPrefix: true }, all)).slice(0, 5), ['shop', '  tables | 3', '    item_ | 2', '      item_2', '      item_10']);
  assert.deepEqual(await drawn({ hiddenKinds: ['table', 'view', 'materialized view'] }, kinds), ['shop', '  dictionaries | 1']);
});

test('without Generated Objects Oracle leaves out the tables it made by itself', async () => {
  const options = { ...defaults, generatedObjects: false, groupSchemaObjects: false }, rows = createTreeRows(vscode, () => options), root = Object.assign(new TreeItem('source'), { kind: 'oracle-profile' });
  const names = ['ORDERS', 'MLOG$_ORDERS', 'RUPD$_ORDERS', 'DR$NOTES$I', 'MDRT_1F2A$', 'TOTALS', 'DR$', 'MLOG'], found = outline([...names.map(name => [name, 'table']), ['TOTALS', 'materialized view'], ['MLOG$_V', 'view']]), shown = async () => { const [schema] = rows.outlineRows(root, found); return (await schema.children()).map(row => row.label); };
  assert.deepEqual((await shown()).sort(), ['DR$', 'MLOG', 'MLOG$_V', 'ORDERS', 'TOTALS']);
  options.generatedObjects = true; assert.equal((await shown()).length, 10); Object.assign(options, { generatedObjects: false }); root.kind = 'postgresql-profile'; assert.equal((await shown()).length, 10, 'PostgreSQL has none of them');
});

test('without Generated Objects SQLite leaves out sqlite_master, and the folder still counts it', async () => {
  const options = { ...defaults, generatedObjects: false }, rows = createTreeRows(vscode, () => options), root = Object.assign(new TreeItem('source'), { kind: 'sqlite-profile' }), found = outline(['box', 'shelf', 'sqlite_master'].map(name => [name, 'table']));
  const tables = async () => { const [schema] = rows.outlineRows(root, found), [folder] = await schema.children(); return [line(folder), (await folder.children()).map(row => row.label)]; };
  assert.deepEqual(await tables(), ['tables | 3', ['box', 'shelf']]); options.generatedObjects = true; assert.deepEqual(await tables(), ['tables | 3', ['box', 'shelf', 'sqlite_master']]);
});

test('the elements of a table stand in folders, in the table itself or below the schema', async () => {
  const sale = async changes => { const found = await drawn({ groupSchemaObjects: false, ...changes }), at = found.findIndex(row => row.startsWith('  sale')); return found.slice(at, found.findIndex((row, place) => place > at && /^ {2}\S/u.test(row))); };
  assert.deepEqual(await sale({}), ['  sale', '    columns | 1', '      id | INT', '    keys | 1', '      PRIMARY | (id)', '    indexes | 1', '      by_day | (day)']);
  assert.deepEqual(await sale({ objectElements: false }), ['  sale', '    id | INT', '    PRIMARY | (id)', '    by_day | (day)']);
  assert.deepEqual(await sale({ commentsInsteadOfDetails: true }), ['  sale | Sales', '    columns | 1', '      id | Number', '    keys | 1', '      PRIMARY', '    indexes | 1', '      by_day']);
  assert.deepEqual(await sale({ hiddenKinds: ['key', 'index'] }), ['  sale', '    columns | 1', '      id | INT']);
  assert.deepEqual(await sale({ elementsUnderSchema: true }), ['  sale', '    columns | 1', '      id | INT']);
  assert.deepEqual((await drawn({ elementsUnderSchema: true })).slice(-7), ['  keys', '    PRIMARY | on sale (id)', '  foreign keys', '  indexes', '    by_day | on sale (day)', '  checks', '  triggers']);
});

test('what a driver tells about a table becomes its folders', () => {
  const detail = driverDetail({ columns: [{ name: 'ID', typeName: 'NUMERIC', precision: 10, scale: 2, nullable: false }, { name: 'NAME', typeName: 'VARCHAR', precision: 40 }],
    keys: [{ name: 'PK', primary: true, columns: ['ID'] }], indexes: [{ name: 'PK_INDEX', unique: true, columns: ['ID'] }, { name: 'NAME_ONCE', unique: true, columns: ['NAME'] }], foreignKeys: [{ name: 'FK', columns: ['NAME'], table: 'OTHER', referenced: ['NAME'] }] });
  assert.deepEqual(detail.columns.map(column => [column.type, column.nullable, column.primaryKey, column.foreignKey, column.indexed]), [['NUMERIC(10, 2)', false, true, false, true], ['VARCHAR(40)', true, false, true, true]]);
  assert.deepEqual(detail.keys.map(key => [key.number, key.name]), [[1, 'PK'], [2, 'NAME_ONCE']]);
  assert.deepEqual([typeText({ typeName: 'BIGINT', precision: 19 }), typeText({ typeName: 'text', precision: 2147483647 }), typeText({ typeName: 'Decimal(9, 2)', precision: 9 })], ['BIGINT', 'text', 'Decimal(9, 2)']);
  const schemas = schemasOf([{ schema: 'B', name: 'T', kind: 'BASE TABLE' }, { name: 'V', kind: 'SYSTEM VIEW' }, { kind: 'TABLE' }], { schema: 'A' }, (_object, index) => ({ index }));
  assert.deepEqual(schemas.map(schema => [schema.name, schema.objects.map(object => [object.name, object.kind, object.index])]), [['A', [['V', 'view', 1]]], ['B', [['T', 'table', 0]]]]);
  assert.deepEqual(schemasOf([], { catalog: 'app' }, () => ({})), [{ name: 'app', objects: [] }]);
});

test('JDBC routines and sequences belong to the requested schema even when it has no tables', async () => {
  const catalog = { routines: [{ name: 'GET_2', type: 'FUNCTION', specific: 'GET_2_1' }, { name: 'GET_2', type: 'FUNCTION', specific: 'GET_2_2' },
    { name: 'GET_10', type: 'PROCEDURE' }], sequences: [{ name: 'COUNT_ID' }], sequencesTruncated: true };
  const schemas = schemasOf([{ schema: 'B', kind: 'TABLE', name: 'GET_2' }], { schema: 'A' }, () => ({ details: () => ({}) }), catalog);
  assert.deepEqual(schemas.map(item => [item.name, item.routines?.length, item.sequences?.length]), [['A', 3, 1], ['B', undefined, undefined]]);
  const options = { ...defaults }, rows = createTreeRows(vscode, () => options), [a, b] = rows.outlineRows(new TreeItem('source'), { schemas });
  assert.deepEqual(await lines(b), ['tables | 1', '  GET_2']);
  assert.deepEqual(await lines(a), ['routines | 3', '  GET_2 | function', '  GET_2 | function', '  GET_10 | procedure', 'sequences | 1+', '  COUNT_ID']);
  const [one, two] = a.children()[0].children();
  assert.notEqual(one.id, two.id);
  assert.notEqual(one.tooltip, two.tooltip);
  assert.match(a.children()[1].tooltip, /incomplete/u);
  Object.assign(options, { separateRoutines: true, elementsUnderSchema: true });
  assert.deepEqual(a.children().slice(0, 3).map(line), ['procedures | 1', 'functions | 2', 'sequences | 1+']);
  for (const folder of a.children().slice(3)) assert.deepEqual(await folder.children(), []);
  Object.assign(options, { groupSchemaObjects: false, elementsUnderSchema: false, hiddenKinds: ['sequence'], objectsByPrefix: true });
  assert.deepEqual(await lines(a), ['GET_ | 3', '  GET_2 | function', '  GET_2 | function', '  GET_10 | procedure']);
  Object.assign(options, { groupSchemaObjects: true, hiddenKinds: ['routine'] });
  assert.deepEqual(await lines(a), ['sequences | 1+', '  COUNT_ID']);
});

test('elements grouped under a disconnected schema include only the tables already read', async () => {
  const rows = createTreeRows(vscode, () => ({ ...defaults, elementsUnderSchema: true }));
  const schema = { name: 'public', lastKnown: true, objects: [{ kind: 'table', name: 'unread' }] };
  const [row] = rows.outlineRows(new TreeItem('source'), { schemas: [schema] });
  assert.deepEqual(await lines(row), ['tables | 1', '  unread']);
  schema.objects.push({ kind: 'table', name: 'books', details: () => ({ checks: [{ name: 'positive' }] }) });
  const checks = row.children().find(child => child.label === 'checks');
  assert.deepEqual(await lines(checks), ['positive | on books', 'The list of checks may be incomplete.']);
});

test('a type-only schema is kept when the driver also lists other schemas', async () => {
  const options = { ...defaults }, rows = createTreeRows(vscode, () => options);
  const schemas = schemasOf([{ schema: 'B', name: 'ITEM', kind: 'TABLE' }], { schema: 'A' }, () => ({}), { types: [{ name: 'CURRENCY' }], typesTruncated: true });
  const [a] = rows.outlineRows(new TreeItem('source'), { schemas });
  assert.deepEqual(await lines(a), ['object types | 1+', '  CURRENCY']);
  options.hiddenKinds = ['type'];
  assert.deepEqual(await lines(a), []);
});

test('incomplete check or trigger lists remain visible under the table and under the schema', async () => {
  const detail = { checks: [{ name: 'MIN', text: '(n >= 0)' }], checksTruncated: true, triggersTruncated: true };
  const options = { ...defaults }, rows = createTreeRows(vscode, () => options), parent = new TreeItem('tbl');
  const table = rows.elements(parent, detail);
  assert.deepEqual(table.map(line), ['checks | 1', 'The list of checks may be incomplete.', 'The list of triggers may be incomplete.']);
  assert.equal(line(table[0].children()[0]), 'MIN | (n >= 0)');
  const groups = rows.schemaElements(parent, [{ name: 'tbl', details: async () => detail }]);
  const checks = await groups.find(item => item.label === 'checks').children();
  assert.equal(checks.at(-1).kind, 'source-problem');
  assert.equal(checks[0].owner, 'tbl');
  options.hiddenKinds = ['check', 'trigger'];
  assert.deepEqual(rows.elements(parent, detail), []);
});

test('a MySQL table shows its unique keys, its other indexes, checks and triggers', () => {
  const detail = mysqlDetail({ name: 'orders', columns: [{ name: 'id', type: 'INT', primaryKey: true, extra: 'auto_increment' }, { name: 'code', type: 'VARCHAR(9)' }],
    indexes: [{ name: 'code', unique: true, columns: [{ name: 'code', prefixLength: 4 }] }, { name: 'PRIMARY', primaryKey: true, unique: true, columns: [{ name: 'id' }] }],
    checks: [{ name: 'id_ok', expression: 'id > 0' }] }, [{ name: 'orders_in', table: 'orders', timing: 'BEFORE', event: 'INSERT' }, { name: 'other', table: 'lines', timing: 'AFTER', event: 'UPDATE' }]);
  assert.deepEqual(detail.keys.map(key => key.name), ['PRIMARY', 'code']);
  // The index of the primary key stands among the indexes too, as in the original.
  assert.deepEqual(detail.indexes.map(({ name, unique, columns }) => [name, unique, columns]), [['PRIMARY', true, ['id']], ['code', true, ['code(4)']]]);
  assert.deepEqual([detail.columns[0].autoIncrement, detail.columns[1].indexed, detail.checks, detail.triggers], [true, true, [{ name: 'id_ok', text: '(id > 0)' }], [{ name: 'orders_in', event: 'before insert' }]]);
});

test('View Options keep only what they know', async () => {
  const values = new Map([['rocketbrain.databaseExplorer.viewOptions.v1', { showEmptyGroups: true, naturalOrder: 'no', hiddenKinds: ['view', 'nothing'], more: 1 }]]), seen = [];
  const options = createExplorerViewOptions({ state: { get: key => values.get(key), async update(key, value) { values.set(key, value); } }, changed: id => seen.push(id) });
  assert.deepEqual(options.read(), { ...defaults, showEmptyGroups: true, hiddenKinds: ['view'] });
  await Promise.all([options.set('boldSources', true), options.set('hiddenKinds', KINDS.map(([kind]) => kind))]);
  assert.deepEqual([options.read().boldSources, options.read().hiddenKinds.length, seen], [true, KINDS.length, ['boldSources', 'hiddenKinds']]);
  for (const [id, value] of [['more', true], ['boldSources', 1], ['hiddenKinds', ['nothing']], ['hiddenKinds', 'view']]) await assert.rejects(options.set(id, value), /no option/);
});

test('the files attached to a data source stand in its Query Files folder', async () => {
  const id = '4cd0c83a-629e-4870-852b-98a12f8ca589', route = { id, key: 'a'.repeat(64), label: 'Shop' }, stored = new Map();
  const files = createSqlFileProfiles({ get: (key, fallback) => stored.get(key) ?? fallback, async update(key, value) { stored.set(key, value); } });
  await files.set(vscode.Uri.parse('file:///work/report.sql'), route);
  await files.set(vscode.Uri.parse('file:///work/all.sql'), route);
  await files.set(vscode.Uri.parse('file:///work/other.sql'), { ...route, id: '5cd0c83a-629e-4870-852b-98a12f8ca589' });
  const options = { ...defaults }, tree = Object.assign(new SchemaTree({ desktop: true }, vscode, () => options), { queryFilesOf: files.filesOf });
  const source = { kind: 'h2-profile', profileId: id, children: () => [new TreeItem('PUBLIC')] }, shown = async () => (await tree.getChildren(source)).map(line);
  assert.deepEqual(await shown(), ['PUBLIC', 'Query Files | 2']);
  const [all] = await tree.getChildren((await tree.getChildren(source))[1]);
  assert.deepEqual([all.label, all.command.command, all.command.arguments[0].toString()], ['all.sql', 'vscode.open', 'file:///work/all.sql']);
  options.queryFiles = false;
  assert.deepEqual(await shown(), ['PUBLIC']);
  // What the user added without the server goes with Virtual Objects.
  tree.attachVirtualObjects({ belowRow: (_rows, _row, below) => [...below, new TreeItem('virtual views')], onDidChange: () => ({ dispose() {} }) });
  assert.deepEqual(await shown(), ['PUBLIC', 'virtual views']); options.virtualObjects = false; assert.deepEqual(await shown(), ['PUBLIC']);
  Object.assign(options, { queryFiles: true, showEmptyGroups: true });
  await files.set(vscode.Uri.parse('file:///work/report.sql'), undefined);
  await files.set(vscode.Uri.parse('file:///work/all.sql'), undefined);
  assert.deepEqual(await shown(), ['PUBLIC', 'Query Files']);
  tree.dispose();
});
