'use strict';

// Keys on a row of Database Explorer (src/db/tree-keys-vscode.js, src/db/select-in.js, src/db/row-bookmark.js,
// src/db/definition-popup-vscode.js, desktop/workbench/rocketbrainTreeKeys.ts, docs/desktop-04920-explorer-row-keys.md).
// What the original does was observed in DataGrip 2026.3.

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const esbuild = require('esbuild');
const { registerDefinitionPopup } = require('../src/db/definition-popup-vscode');
const { bookmarkPlace, bookmarkUri, validBookmark } = require('../src/db/row-bookmark');
const { KEY, bookmarkOf, kindOf, registerTreeKeys } = require('../src/db/tree-keys-vscode');

const CHOOSE = 'rocketbrain.desktop.refactoring.choose';
const source = { kind: 'sqlite-profile', label: 'lamps.sqlite', sourceId: 'lamps' }, schema = { kind: 'source-schema', label: 'main', parent: source }, tables = { kind: 'source-folder', label: 'tables', objectKind: 'table', parent: schema };
const table = { kind: 'sqlite-object', label: 'lamp', objectTarget: { object: { name: 'lamp', kind: 'table' } }, parent: tables }, columns = { kind: 'source-folder', label: 'columns', elementKind: 'column', parent: table };
const column = { kind: 'source-element', label: 'watts', elementKind: 'column', element: { name: 'watts' }, parent: columns }, folder = { kind: 'source-folder', label: 'home', folderPath: 'home' };

function app({ answers = {}, isTrusted = true, connected, saved = [] } = {}) {
  const commands = new Map(), calls = [], errors = [], providers = new Map(); let row = table;
  const vscode = {
    Uri: { from: ({ scheme, path, query }) => ({ toString: () => `${scheme}:${path}?${query}` }) }, extensions: { getExtension: () => undefined },
    workspace: { isTrusted, registerTextDocumentContentProvider(scheme, provider) { providers.set(scheme, provider); return { dispose: () => providers.delete(scheme) }; } },
    window: { tabGroups: { activeTabGroup: { activeTab: 'before' } }, showErrorMessage: async text => { errors.push(text); } },
    commands: { registerCommand(id, run) { commands.set(id, run); return { dispose: () => commands.delete(id) }; },
      async executeCommand(id, ...args) { if (commands.has(id)) return commands.get(id)(...args); calls.push([id, ...args]); const answer = answers[id]; return typeof answer === 'function' ? answer(...args) : answer; } }
  };
  const lamps = { id: 'lamps', name: 'lamps.sqlite', engine: 'sqlite' };
  const done = name => async (...args) => { calls.push([name, ...args]); };
  const services = {
    database: { selectedDatabaseExplorerItem: () => row, revealDatabaseTreeItem: done('reveal'), openMysqlObjectData: done('openMysql'), activeConnectionProfile: () => connected && { id: connected } },
    dbConnections: { list: () => saved, revealSource: done('revealSource'), liveConsoles: { ofNode: node => { for (let at = node; at; at = at.parent) if (at.sourceId === 'lamps') return lamps; return undefined; }, find: id => id === 'lamps' ? lamps : undefined, openTable: done('openTable') } },
    treeObjects: { definitionText: async node => `-- of ${node.label}\ncreate ${node.label};\n`, editData: done('editData'), goToDdl: done('goToDdl') }
  };
  const definitions = registerDefinitionPopup(vscode), keys = registerTreeKeys(vscode, { ...services, definitions });
  return { vscode, calls, errors, providers, commands, choose(next) { row = next; }, press: (name, ...args) => commands.get(KEY + name)(...args), dispose() { keys.dispose(); definitions.dispose(); } };
}
const take = calls => calls.splice(0);

test('a row is a folder, a data source, a schema, a folder of objects, an object or a part', () => {
  assert.deepEqual([folder, source, schema, tables, table, columns, column, { kind: 'group' }, undefined].map(kindOf), ['folder', 'source', 'schema', 'group', 'object', 'group', 'part', undefined, undefined]);
});

test('Quick Definition shows the statement of the row and opens the object from there', async () => {
  const h = app(), shown = () => take(h.calls)[0];
  await h.press('definition'); let [id, [entry], isRow] = shown();
  assert.equal(id, 'rocketbrain.desktop.definitions.show'); assert.equal(isRow, true); assert.deepEqual({ ...entry, uri: '' }, { uri: '', line: 1, endLine: 3, at: { line: 1, column: 1 }, name: 'lamp', kind: 'table', icon: 'table', where: '', opens: 'rocketbrain.db.definition.open' });
  assert.equal(h.providers.get('rocketbrain-db-definition').provideTextDocumentContent(entry.uri), '-- of lamp\ncreate lamp;\n');
  await h.commands.get(entry.opens)(entry.uri); assert.deepEqual(take(h.calls), [['goToDdl', table]]);
  h.choose(column); await h.press('definition'); [, [entry]] = shown(); assert.deepEqual([entry.name, entry.kind, entry.icon], ['watts', 'column', 'symbol-field']);
  h.choose(schema); await h.press('definition'); [, [entry]] = shown(); assert.equal(h.providers.get('rocketbrain-db-definition').provideTextDocumentContent(entry.uri), '-- No source text available');
  h.choose(source); await h.press('definition'); [, [entry]] = shown(); assert.equal(h.providers.get('rocketbrain-db-definition').provideTextDocumentContent(entry.uri), '');
  for (const row of [folder, tables, columns]) { h.choose(row); await h.press('definition'); } assert.deepEqual(take(h.calls), []); assert.deepEqual(h.errors, []);
  h.dispose(); assert.equal(h.commands.size, 0);
});

test('a data source these keys do not know is said to be that, not a removed one', async () => {
  const h = app();
  for (const row of [{ kind: 'duckdb-profile', label: 'pond', profileId: 'one' }, { kind: 'dynamodb-local-profile', label: 'pond', profileId: 'one' }, { kind: 'workspace-profile', label: 'pond' }]) {
    h.choose(row); for (const key of ['bookmark', 'properties']) await h.press(key); assert.deepEqual([take(h.errors), take(h.calls)], [Array(2).fill('This is not available for pond.'), []], row.kind);
  }
  h.choose({ kind: 'profile', label: 'pond', profileId: 'one' }); await h.press('properties'); assert.deepEqual(take(h.errors), ['This data source was removed or changed. Refresh Database Explorer.']); h.dispose();
});

test('Show Source opens the data and leaves the focus in the tree; a schema opens its console', async () => {
  const h = app();
  for (const row of [table, column]) { h.choose(row); await h.press('showSource'); assert.deepEqual(take(h.calls), [['editData', row], ['reveal', row]]); }
  h.choose(schema); await h.press('showSource'); assert.deepEqual(take(h.calls), [['rocketbrain.db.files.openDefaultConsole', { profileId: 'lamps' }]]);
  for (const row of [folder, source, tables]) { h.choose(row); await h.press('showSource'); } assert.deepEqual(take(h.calls), []);
  h.choose(table); await h.press('newWindow'); assert.deepEqual(take(h.calls), [['editData', table], ['workbench.action.copyEditorToNewWindow']]);
  h.choose(tables); await h.press('properties'); assert.deepEqual(take(h.calls), [['rocketbrain.desktop.dataSourcesDialog', { selectedId: 'lamps' }]]); h.dispose();
});

test('Select In has the rows of the original, and only those with a place can be chosen', async () => {
  let chosen = 3; const h = app({ answers: { [CHOOSE]: () => chosen } });
  await h.press('selectIn'); const [[, asked], ...rest] = take(h.calls);
  assert.deepEqual(asked.rows.map(row => row.label), ['Files View', 'RFS pane', 'Agent Sessions', 'File Structure', 'Coverage', 'Database Explorer', 'Navigation Bar', 'Commit', 'Web Browser', 'Show in Explorer', 'Terminal']);
  assert.deepEqual(asked.rows.filter(row => !row.off).map(row => row.label), ['File Structure', 'Database Explorer', 'Navigation Bar']); assert.equal(asked.row, true); assert.equal(asked.rows[10].sign, 'A');
  assert.deepEqual(rest, [['goToDdl', table], ['rocketbrain.desktop.focusStructureToolWindow']]);
  chosen = undefined; h.choose(schema); await h.press('selectIn'); assert.equal(take(h.calls)[0][1].rows[3].off, true);
  for (const row of [folder, tables]) { h.choose(row); await h.press('selectIn'); } assert.deepEqual(take(h.calls), []); h.dispose();
});

test('Refactor This knows Rename, in the middle of the window, or says that there is nothing', async () => {
  const h = app({ answers: { [CHOOSE]: () => 0 } });
  for (const [row, command] of [[folder, 'rocketbrain.connections.renameFolder'], [source, 'rocketbrain.connections.renameSelectedSource'], [table, 'rocketbrain.db.tree.rename'], [column, 'rocketbrain.db.tree.rename']]) {
    h.choose(row); await h.press('refactorThis'); const [[, asked], ...rest] = take(h.calls); assert.deepEqual([asked.middle, asked.rows], [true, [{ label: 'Rename…', key: 'Shift+F6' }]]); assert.deepEqual(rest, [[command]]);
  }
  for (const row of [schema, tables]) { h.choose(row); await h.press('refactorThis'); const calls = take(h.calls); assert.equal(calls.length, 1); assert.deepEqual(calls[0][1].rows, [{ label: 'Nothing here', off: true }]); } h.dispose();
});

test('a bookmark keeps the names of the row and opens it without the tree', async () => {
  const own = { id: 'lamps', name: 'lamps.sqlite' }, marks = [source, schema, table, column].map(row => bookmarkOf(row, own));
  assert.deepEqual(marks.map(bookmarkPlace), ['', 'lamps.sqlite [lamps.sqlite]', 'main [lamps.sqlite]', 'main.lamp [lamps.sqlite]']); assert.ok(marks.every(validBookmark)); assert.equal(new Set(marks.map(bookmarkUri)).size, 4);
  assert.equal(validBookmark({ ...marks[2], name: '' }), false); assert.equal(validBookmark({ ...marks[2], schema: 5 }), false);
  const h = app();
  await h.press('bookmark'); await h.press('bookmarkWith', '4'); await h.press('assignBookmark');
  assert.deepEqual(take(h.calls), [['rocketbrain.bookmarks.toggleResource', { databaseRow: marks[2] }], ['rocketbrain.bookmarks.setResource', { databaseRow: marks[2] }, '4'], ['rocketbrain.bookmarks.assignResource', { databaseRow: marks[2] }]]);
  for (const row of [folder, tables, columns]) { h.choose(row); await h.press('bookmark'); await h.press('bookmarkWith', '1'); } assert.deepEqual(take(h.calls), []);
  for (const mark of marks) await h.press('openBookmark', mark);
  const console = ['rocketbrain.db.files.openDefaultConsole', { profileId: 'lamps' }], lamps = { id: 'lamps', name: 'lamps.sqlite', engine: 'sqlite' };
  assert.deepEqual(take(h.calls), [console, console, ['openTable', lamps, { schema: 'main', name: 'lamp', kind: 'table' }, undefined, {}], ['openTable', lamps, { schema: 'main', name: 'lamp', kind: 'table' }, undefined, { column: 'watts' }]]);
  await h.press('openBookmark', { ...marks[2], source: 'gone', sourceName: 'old lamps' }); assert.deepEqual(h.errors, ['old lamps is not among the data sources any more.']); h.dispose();
  // The table of a server is not looked for on another one. The message has the name the source has now.
  const saved = [{ id: 'server', profile: { name: 'home server' } }, { id: 'second', profile: { name: 'second server' } }], apart = app({ connected: 'second', saved });
  await apart.press('openBookmark', { ...marks[3], source: 'server', sourceName: 'server' }); assert.deepEqual([take(apart.calls), apart.errors], [[], ['home server is not connected in Database Explorer. Connect it there first.']]); apart.dispose();
  const other = app({ connected: 'server', saved }); await other.press('openBookmark', { ...marks[3], source: 'server' }); assert.deepEqual(take(other.calls), [['openMysql', { schema: 'main', name: 'lamp', kind: 'table' }, undefined, { column: 'watts' }]]); other.dispose();
});

test('nothing is read in a workspace that is not trusted', async () => { const h = app({ isTrusted: false }); await h.press('definition'); await h.press('bookmark'); assert.deepEqual(h.calls, []); h.dispose(); });

test('the quick actions of each kind of row', async () => {
  const workbench = path.join(__dirname, '..', 'desktop', 'workbench'), empty = { name: 'code-oss', setup(made) { made.onResolve({ filter: /^\.\.\/\.\.\// }, () => ({ path: 'all', namespace: 'code-oss' })); made.onLoad({ filter: /.*/, namespace: 'code-oss' }, () => ({ contents: 'module.exports = new Proxy({}, { get: () => ({}) });', loader: 'js' })); } };
  const built = await esbuild.build({ stdin: { contents: "export { databaseQuickActions, databaseRowKind } from './rocketbrainTreeKeys';", resolveDir: workbench, loader: 'ts' }, plugins: [empty], bundle: true, write: false, format: 'cjs', platform: 'node', logLevel: 'silent' });
  const module = { exports: {} }; new Function('module', 'exports', 'require', built.outputFiles[0].text)(module, module.exports, require); const { databaseQuickActions, databaseRowKind } = module.exports;
  assert.deepEqual([['folder', ''], ['source', ''], ['other', 'mysql.schema'], ['other', 'sqlite.tables'], ['other', 'jdbc.table.fixed'], ['other', 'mysql.column.other'], ['', ''], ['other', '']].map(([row, place]) => databaseRowKind(row, place)), ['folder', 'source', 'schema', 'group', 'object', 'part', undefined, undefined]);
  const run = [], list = (kind, hasData = true) => databaseQuickActions(kind, [{ title: 'Table', run() {} }], [{ title: 'Filter', run() {} }], hasData, command => run.push(command)), titles = rows => rows.map(row => row === '-' ? '-' : `${row.number} ${row.title}${row.run || row.rows ? '' : ' (off)'}`);
  assert.deepEqual(titles(list('folder')), ['1 New', '-', '2 Compare Schema Structure (off)', '-', '3 View Options', '4 Ask AIR (off)']);
  assert.deepEqual(titles(list('source')), ['1 New', '2 Properties', '-', '3 Refresh', '4 Deactivate', '-', '5 Jump to Query Console…', '6 Compare Schema Structure (off)', '-', '7 View Options', '8 Ask AIR (off)']);
  assert.equal(titles(databaseQuickActions('source', [], [], false, () => {}, false))[4], '4 Deactivate (off)', 'a source without a connection');
  assert.deepEqual(titles(list('schema')), ['1 New', '-', '2 Refresh', '-', '3 Jump to Query Console…', '4 Go to DDL (off)', '5 Compare Schema Structure With… (off)', '-', '6 View Options', '7 Ask AIR (off)']);
  assert.deepEqual(titles(list('group')), ['1 New', '-', '2 Refresh', '-', '3 Jump to Query Console…', '4 Compare Schema Structure (off)', '-', '5 View Options', '6 Ask AIR (off)']);
  assert.deepEqual(titles(list('object')), ['1 New', '-', '2 Refresh', '-', '3 Jump to Query Console…', '4 Edit Data', '5 Go to DDL', '6 Compare Schema Structure With… (off)', '-', '7 View Options', '8 Ask AIR (off)']);
  assert.equal(titles(list('object', false))[5], '4 Edit Data (off)'); assert.equal(list('group')[0].rows[0].number, '1'); for (const row of list('object')) if (row.run) row.run();
  assert.deepEqual(run, ['rocketbrain.db.tree.refresh', 'rocketbrain.db.tree.key.jump', 'rocketbrain.db.tree.editData', 'rocketbrain.db.tree.goToDdl']);
});

// The writers alone. The way of the popup to them, from a row and from a word of a console, is in test/tree-objects-definitions.test.js.
test('the writer of every engine has a statement for a column', async t => {
  const { sqliteScript } = require('../src/db/live/sqlite-definition'), { mysqlScript } = require('../src/db/managed-table-definition'), { jdbcTable } = require('../src/db/jdbc-ddl'), { DatabaseSync } = require('node:sqlite');
  const file = new DatabaseSync(':memory:'); t.after(() => file.close()); file.exec('create table lamp(id integer primary key, room text not null default \'hall\' references room(name)); create table "odd name"("my col" int); create virtual table note using fts5(body, kept unindexed)');
  const all = (sql, ...values) => file.prepare(sql).all(...values), ask = (name, table = 'lamp') => sqliteScript(all, { kind: 'column', schema: 'main', table, name });
  assert.equal(ask('id'), 'alter table lamp\n    add id integer;\n\n'); assert.equal(ask('ROOM'), "alter table lamp\n    add room text default 'hall' not null;\n\n"); assert.equal(ask('my col', 'odd name'), 'alter table "odd name"\n    add "my col" int;\n\n');
  assert.throws(() => ask('gone'), /no column gone/u); assert.throws(() => ask('id', 'gone'), /no table gone/u);
  // The file's list of objects and a virtual table have rows of columns in the tree too. The words of a virtual table are for its module.
  assert.equal(ask('sql', 'sqlite_master'), 'alter table sqlite_master\n    add sql TEXT;\n\n'); assert.equal(ask('kept', 'note'), 'alter table note\n    add kept;\n\n');
  const load = async object => { assert.deepEqual(object, { schema: 'home', name: 'lamp', kind: 'table' }); return { object, dialect: 'mariadb', source: 'CREATE TABLE `lamp` (\n  `id` int(11) NOT NULL AUTO_INCREMENT,\n  `room` varchar(20) DEFAULT NULL,\n  PRIMARY KEY (`id`)\n) ENGINE=InnoDB' }; };
  const query = async sql => ({ rows: sql.includes('SCHEMATA') ? [['InnoDB', 'utf8mb4_general_ci', '']] : [] });
  assert.equal(await mysqlScript({ kind: 'column', schema: 'home', table: 'lamp', name: 'id' }, query, load), 'alter table lamp\n    add id int auto_increment;\n\n');
  assert.equal(await mysqlScript({ kind: 'column', schema: 'home', table: 'lamp', name: 'room' }, query, load), 'alter table lamp\n    add room varchar(20) null;\n\n');
  // A counter whose key is a plain index gets its word after the table is made. The column has it all the same.
  const late = async object => ({ object, dialect: 'mariadb', source: 'CREATE TABLE `lamp` (\n  `id` int(11) NOT NULL AUTO_INCREMENT,\n  `room` varchar(20) DEFAULT NULL,\n  KEY `by_id` (`id`)\n) ENGINE=InnoDB' });
  assert.match(await mysqlScript({ kind: 'table', schema: 'home', name: 'lamp' }, query, late), /\(\n {4}id {3}int,\n[^]+\nalter table home\.lamp\n {4}modify id int auto_increment;\n\n$/u);
  assert.equal(await mysqlScript({ kind: 'column', schema: 'home', table: 'lamp', name: 'id' }, query, late), 'alter table lamp\n    add id int auto_increment;\n\n');
  assert.equal(jdbcTable({ name: 'LAMP', schema: 'PUBLIC', qualified: true, heading: false, detail: { columns: [{ name: 'ID', type: 'INTEGER', nullable: false }], keys: [{ primary: true, columns: ['ID'] }] }, only: { kind: 'column', name: 'ID' } }), 'alter table LAMP\n    add ID INTEGER not null;\n\n');
  assert.throws(() => jdbcTable({ name: 'LAMP', schema: 'PUBLIC', detail: {} }), /has not read the table LAMP/u, 'a table that was not read is not written as an empty one');
});

test('a console whose data source has no name still opens the popup', async () => {
  const h = app(), popup = registerDefinitionPopup(h.vscode); await popup.show({ source: '', name: 'lamp', kind: 'table', text: 'create table lamp;' });
  const [[, [entry]]] = take(h.calls); assert.match(entry.uri, /^rocketbrain-db-definition:\/lamp\.sql\?\d+$/u); popup.dispose(); h.dispose();
});
