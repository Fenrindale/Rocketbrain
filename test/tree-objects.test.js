'use strict';

// What the context menu of a row below a data source in Database Explorer does (src/db/tree-objects-vscode.js), with a real SQLite file.

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL, fileURLToPath } = require('node:url');
const test = require('node:test');
const { DatabaseSync } = require('node:sqlite');
const { SchemaTree } = require('../src/db/database-explorer-tree');
const { createSqliteProfileTree } = require('../src/db/sqlite-profile-tree');
const { createLiveConsoles } = require('../src/db/live/live-consoles');
const { createTreeObjects } = require('../src/db/tree-objects-vscode');
const { createExplorerDrag } = require('../src/db/explorer-drag-vscode');
const { treePlace, placeValue } = require('../src/db/tree-place');
const { dropSql, truncateSql, renamer, template, namesOf, statements } = require('../src/db/tree-objects');
const { runStatements } = require('../src/db/run-statements');

const mysql = namesOf({ family: 'mysql', dialect: 'mariadb', current: 'shop' });
const part = (kind, name, more) => ({ kind, name, schema: 'shop', table: 'orders', ...more });

test('drop and truncate are written as DataGrip writes them', () => {
  const table = { kind: 'table', name: 'orders', schema: 'shop' };
  assert.equal(dropSql(table, mysql), 'drop table orders;');
  assert.equal(dropSql(table, mysql, { qualify: 'always', ifExists: true, cascade: true }), 'drop table if exists shop.orders cascade;');
  assert.equal(dropSql({ ...table, schema: 'other' }, mysql), 'drop table other.orders;');
  assert.equal(dropSql({ ...table, schema: 'other' }, mysql, { qualify: 'never' }), 'drop table orders;');
  assert.deepEqual([part('column', 'note'), part('key', 'PRIMARY', { primary: true }), part('key', 'two'), part('foreignKey', 'fk'), part('check', 'ck'), part('index', 'ix')].map(target => dropSql(target, mysql)), [
    'alter table orders\n    drop column note;', 'alter table orders\n    drop primary key;', 'alter table orders\n    drop key two;', 'alter table orders\n    drop foreign key fk;',
    'alter table orders\n    drop constraint ck;', 'drop index ix on orders;']);
  assert.equal(truncateSql(table, mysql), 'truncate table orders;');
  assert.equal(truncateSql(table, mysql, { useDelete: true }), 'delete\nfrom orders;');
  assert.equal(truncateSql({ ...table, schema: 'main' }, namesOf({ family: 'sqlite', dialect: 'sqlite', current: 'main' })), 'delete\nfrom orders;');
  assert.equal(dropSql({ kind: 'schema', name: 'shop' }, mysql, { ifExists: true, cascade: true }), 'drop schema if exists shop;');
  assert.throws(() => dropSql({ kind: 'user', name: 'shop' }, mysql), /no statement to drop a user/u);
});

test('a new name is a statement of its own, or the object is made again', async () => {
  const write = async (target, names, name, script) => statements((await renamer(target, names, script))(name));
  assert.equal(await write({ kind: 'table', name: 'orders', schema: 'shop' }, mysql, 'order lines'), 'rename table orders to `order lines`;');
  // A table of another schema than the one the connection works in stays in its own.
  assert.equal(await write({ kind: 'table', name: 'orders', schema: 'stock' }, mysql, 'order lines'), 'rename table stock.orders to stock.`order lines`;');
  assert.equal(await write({ kind: 'table', name: 'orders', schema: 'stock' }, namesOf({ family: 'jdbc', dialect: 'clickhouse', current: 'shop' }), 'lines'), 'rename table stock.orders to stock.lines;');
  assert.equal(await write({ kind: 'table', name: 'orders', schema: 'stock' }, namesOf({ family: 'jdbc', dialect: 'postgresql', current: 'shop' }), 'lines'), 'alter table stock.orders\n    rename to lines;');
  assert.equal(await write(part('column', 'note'), namesOf({ family: 'jdbc', dialect: 'sqlserver', current: 'shop' }), "it's"), "exec sp_rename 'orders.note', 'it''s', 'COLUMN';");
  const asked = [], again = await write(part('key', 'two'), mysql, 'pair', async (_what, { renamed }) => { asked.push(renamed); return `alter table orders\n    add constraint \`${renamed}\`\n        unique (a, b);\n\n`; });
  assert.equal(again, 'alter table orders\n    drop key two;\n\nalter table orders\n    add constraint pair\n        unique (a, b);');
  assert.equal(asked.length, 1);
  await assert.rejects(write({ kind: 'view', name: 'v', schema: 'shop' }, namesOf({ family: 'jdbc', dialect: 'duckdb', current: 'shop' }), 'w'), /cannot rename a view/u);
});

test('templates leave gaps where the statement is not known yet', () => {
  const target = { kind: 'table', name: 'a$b', schema: 'shop' };
  assert.equal(template('selectFirst', target, mysql), 'select *\nfrom ${1:a\\$b}\nlimit $2;');
  assert.equal(template('insertRows', target, mysql, ['id', 'order']), 'insert into ${1:a\\$b} (id, `order`)\nvalues ($2);');
});

test('statements stop at the one that fails, and say how many ran', async () => {
  const calls = [], service = { openSession: async id => { calls.push('open'); return { id, autocommit: false }; }, setAutocommit: async on => { calls.push(`auto ${on}`); },
    query: async sql => { calls.push(sql); if (sql === 'two') throw Error('no such table'); }, closeSession: async () => { calls.push('close'); }, cancel: async () => { calls.push('cancel'); } };
  const { completed, failure } = await runStatements(service, ['one', 'two', 'three']);
  assert.deepEqual([completed, failure.message, calls], [1, 'no such table', ['open', 'auto true', 'one', 'two', 'close']]);
  const gone = await runStatements(service, ['one'], { guard: () => { throw Error('The selected connection changed.'); } });
  assert.deepEqual([gone.completed, gone.attempted, gone.failure.message], [0, false, 'The selected connection changed.']);
  const stop = new AbortController(); stop.abort();
  assert.equal((await runStatements(service, ['one'], { signal: stop.signal })).failure.code, 'ROCKETBRAIN_CANCELLED');
});

const below = async (tree, row) => (await Promise.all((await tree.getChildren(row)).map(async child => [child, ...await below(tree, child)]))).flat();
class EventEmitter { constructor() { this.event = () => ({ dispose() {} }); } fire() {} dispose() {} }
class TreeItem { constructor(label, collapsibleState) { this.label = label; this.collapsibleState = collapsibleState; } }
class ThemeIcon { constructor(id) { this.id = id; } }
class Position { constructor(line, character) { this.line = line; this.character = character; } }
class Range { constructor(start, end) { this.start = start; this.end = end; } }
class SnippetString { constructor(value) { this.value = value; } }
/** The settings of the window. codeStyle: those of Editor > Code Style > SQL. */
const settings = codeStyle => () => ({ get: (key, usual) => key === 'codeStyle' ? codeStyle ?? usual : usual });

async function explorer(t) {
  // TEMP can use the short Windows account name. Rename deliberately skips
  // files reached through a different path from the one on disk.
  const folder = await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'rb-tree-objects-')), file = path.join(folder, 'shop.sqlite');
  const sql = text => { const db = new DatabaseSync(file); try { return /^select/iu.test(text) ? db.prepare(text).all() : db.exec(text); } finally { db.close(); } };
  sql(`create table box(id integer primary key, label text);
    create table item(id integer primary key, box_id integer references box(id), note text);
    create index item_note on item(note);
    create view labels as select label from box;
    create trigger item_seen after insert on item begin update box set label = 'seen'; end;
    insert into box values (1, 'a'); insert into item values (1, 1, 'x');`);
  const ran = [], written = [], errors = [], answers = {};
  let console = '';
  const editor = uri => ({ document: { uri, languageId: 'sql', getText: () => uri === 'default' ? 'select 1' : '', lineCount: 1, lineAt: () => ({ text: 'select 1', range: { end: new Position(0, 8) } }) },
    edit: async change => { change({ insert: (_at, text) => { console += text; } }); return true; }, revealRange() {}, insertSnippet: async (snippet, at) => { written.push([snippet.value, at.character]); return true; } });
  const vscode = { EventEmitter, TreeItem, ThemeIcon, Position, Range, Selection: Range, SnippetString, ProgressLocation: { Notification: 15 }, TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
    workspace: { isTrusted: true, getConfiguration: settings({ PRIMARY_KEY_NAME_TEMPLATE: 'pk_{table}' }), openTextDocument: async uri => editor(uri).document }, env: { clipboard: { writeText: async text => { written.push(text); } } },
    window: { activeTextEditor: undefined, showTextDocument: async document => editor(document.uri), showErrorMessage: async text => { errors.push(text); },
      withProgress: async (_options, task) => task({ report() {} }, { onCancellationRequested: () => ({ dispose() {} }) }) },
    commands: { executeCommand: async (command, ...values) => {
      ran.push([command, ...values]);
      if (command === 'rocketbrain.db.files.newConsole') return 'new';
      if (command === 'rocketbrain.db.files.openDefaultConsole') vscode.window.activeTextEditor = editor('default');
      const answer = answers[command]; return typeof answer === 'function' ? answer(...values) : answer;
    } } };
  const saved = [{ id: 'lite', revision: 'r1', profile: { id: 'lite', name: 'shop.sqlite', file } }], adapter = { list: () => saved };
  const source = createSqliteProfileTree(vscode, { adapter }), tree = new SchemaTree({ desktop: true, mysql: false, sampleData: false }, vscode);
  tree.attachSqliteSource(source);
  const editors = {}, opened = [], live = createLiveConsoles({ execute: vscode.commands.executeCommand, database: { openLiveTable: async (...values) => { opened.push(values[0]); return 'opened'; }, describeEditorFile: uri => editors[uri] }, sources: {}, sqliteTree: source, sqliteAdapter: adapter });
  let selected = [];
  const shown = [], scripts = { runOn: async target => { shown.push(target); return 'started'; } };
  const database = { describeEditorFile: uri => editors[uri], databaseExplorerChildren: row => tree.getChildren(row), selectedDatabaseExplorerItem: () => selected[0], selectedDatabaseExplorerItems: () => selected, revealDatabaseTreeItem: async row => { shown.push(row); } };
  const memory = new Map(), providers = new Map();
  vscode.workspace.registerTextDocumentContentProvider = (scheme, provider) => { providers.set(scheme, provider); return { dispose: () => providers.delete(scheme) }; };
  const generated = [], actions = createTreeObjects(vscode, { generator: { show: async target => { generated.push(target); return 'shown'; } }, scripts: () => scripts, dbConnections: { liveConsoles: live }, objectSources: {}, database,
    subscriptions: [], memory: { get: key => memory.get(key), update: (key, value) => { memory.set(key, value); } } });
  t.after(async () => { tree.dispose(); await fs.rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });
  const all = async () => below(tree, (await tree.getChildren())[0]);
  const at = async (place, label) => (await all()).find(row => treePlace(row)?.place === place && (label === undefined || row.label === label));
  return { editors, tree, vscode, actions, answers, ran, written, errors, opened, shown, generated, sql, all, at, folder, database, live, saved, providers, select: rows => { selected = rows; }, console: () => console.replace(/\r/gu, '') };
}
const names = sql => sql("select name from sqlite_master where name not like 'sqlite%' order by name").map(row => row.name);

test('every row below a source says its place to the context menu', async t => {
  const { tree, all, at } = await explorer(t);
  const places = [...new Set((await all()).map(row => placeValue(treePlace(row))).filter(Boolean))].map(value => value.replace('rocketbrain.tree.sqlite.', ''));
  assert.deepEqual(places.sort(), ['column', 'columns', 'foreignKey', 'foreignKeys', 'index', 'indexes', 'key', 'keys', 'schema', 'table', 'tables', 'trigger', 'triggers', 'view', 'views']);
  const row = await at('table', 'box');
  assert.deepEqual([tree.getTreeItem(row).contextValue, row.contextValue], ['rocketbrain.tree.sqlite.table', 'rocketbrain.sqliteObject'], 'the row keeps what its own actions look for');
});

test('Drop shows every form of its statements and runs the chosen one', async t => {
  const { actions, answers, ran, at, sql, select, console } = await explorer(t);
  answers['rocketbrain.desktop.statements'] = undefined;
  assert.deepEqual(await actions.drop(await at('tables')), { state: 'cancelled' });
  const [, asked] = ran.at(-1);
  assert.deepEqual([asked.title, asked.qualify, asked.reformat, asked.boxes, Object.keys(asked.texts).length], ['Confirm Drop', true, true, ['Use IF EXISTS syntax', 'Use DROP CASCADE syntax'], 12]);
  assert.equal(asked.texts['auto.0.0'], 'drop table item;\n\ndrop table box;', 'a table that refers to another goes first');
  assert.equal(asked.texts['always.1.0'], 'drop table if exists main.item;\n\ndrop table if exists main.box;');
  assert.equal(names(sql).length, 5);
  // The button at the preview leaves the statement in a console.
  answers['rocketbrain.desktop.statements'] = { key: 'auto.0.0', text: 'drop index item_note;', console: true };
  assert.deepEqual(await actions.drop(await at('index', 'item_note')), { state: 'opened-in-console' });
  assert.equal(console(), 'drop index item_note;\n');
  assert.equal(names(sql).length, 5);
  // Only the statements the extension wrote can run.
  answers['rocketbrain.desktop.statements'] = { key: 'auto.0.0', text: 'drop table box;', console: false };
  const rows = [await at('view', 'labels'), await at('index', 'item_note')];
  select(rows);
  assert.deepEqual(await actions.drop(rows[0]), { state: 'applied' });
  assert.deepEqual(names(sql), ['box', 'item', 'item_seen']);
});

test('a statement that fails leaves the others in a console', async t => {
  const { actions, answers, at, sql, select, errors, console } = await explorer(t);
  answers['rocketbrain.desktop.statements'] = { key: 'auto.0.0', text: '', console: false };
  const rows = [await at('index', 'item_note'), await at('view', 'labels'), await at('trigger', 'item_seen')];
  sql('drop view labels'); select(rows);
  assert.deepEqual(await actions.drop(rows[0]), { state: 'partial' });
  assert.match(errors[0], /no such view.*1 of 3 statements ran/u);
  assert.equal(console(), 'drop view labels;\n\ndrop trigger item_seen;\n');
});

test('Truncate empties the tables of a folder, one that refers to others first', async t => {
  const { actions, answers, ran, at, sql } = await explorer(t);
  answers['rocketbrain.desktop.statements'] = ({ texts }) => ({ key: '', text: texts[''], console: false });
  assert.deepEqual(await actions.truncate(await at('schema')), { state: 'applied' });
  assert.deepEqual([ran.find(call => call[0] === 'rocketbrain.desktop.statements')[1].boxes, ran.find(call => call[0] === 'rocketbrain.desktop.statements')[1].texts], [[], { '': 'delete\nfrom item;\n\ndelete\nfrom box;' }]);
  assert.deepEqual([sql('select * from box').length, sql('select * from item').length], [0, 0]);
});

test('Rename shows its statements for each name that is typed', async t => {
  const { actions, answers, at, sql, shown } = await explorer(t), seen = [];
  const rename = async (place, label, name) => {
    answers['rocketbrain.desktop.renameObject'] = ({ kind, name: old, preview }) => { seen.push([kind, old, preview, actions.renamePreview(name).text]); return { name }; };
    return actions.rename(await at(place, label));
  };
  assert.deepEqual(await rename('table', 'box', 'crate box'), { state: 'applied' });
  assert.deepEqual(seen[0], ['table', 'box', 'rocketbrain.db.tree.renamePreview', 'alter table box\n    rename to "crate box";']);
  await rename('column', 'note', 'remark');
  assert.equal(seen[1][3], 'alter table item\n    rename column note to remark;');
  await rename('index', 'item_note', 'by_remark');
  assert.equal(seen[2][3], 'drop index item_note;\n\ncreate index by_remark\n    on item (remark);');
  await rename('trigger', 'item_seen', 'after_item');
  assert.deepEqual(names(sql), ['after_item', 'by_remark', 'crate box', 'item', 'labels']);
  assert.deepEqual(shown.map(row => [row.label, treePlace(row).place]), [['crate box', 'table'], ['remark', 'column'], ['by_remark', 'index'], ['after_item', 'trigger']], 'the renamed row is selected again');
  assert.deepEqual(actions.renamePreview('late'), { error: 'The window was closed.' });
  await assert.rejects(rename('tables'), /Select an object to rename/u);
});

test('New and Modify open the window of a table or view and run what it says', async t => {
  const { actions, answers, at, sql, errors } = await explorer(t), asked = [];
  // Answers for the window: changes the model, reads the preview and presses OK.
  const window = change => async request => {
    asked.push(request); const model = change(structuredClone(request.model), request), { text, error } = await actions.editorPreview({ id: request.id, model });
    asked.push(error ?? text); return actions.editorApply({ id: request.id, model });
  };
  answers['rocketbrain.desktop.tableEditor'] = window(model => { model.columns.find(column => column.name === 'note').notNull = true; return model; });
  assert.deepEqual(await actions.modify(await at('column', 'note')), { state: 'applied' });
  const { title, place, chosen, model, templates } = asked.shift();
  assert.deepEqual([title, place, chosen], ['Modify', 'main [shop.sqlite]', { kind: 'columns', id: model.columns[2].id }]);
  assert.deepEqual(templates, { keys: 'pk_{table}', foreignKeys: undefined, indexes: undefined }, 'the names of Code Generation');
  assert.match(asked.shift(), /^create table item_tmp\n[\s\S]*alter table item_tmp\n +rename to item;/u);
  assert.match(sql("select sql from sqlite_master where name = 'item'")[0].sql, /note +text +not null/u);
  assert.deepEqual([sql('select * from item').length, sql("select name from sqlite_master where tbl_name = 'item' and type in ('index', 'trigger') order by name").map(row => row.name)], [1, ['item_note', 'item_seen']], 'the rows, the index and the trigger stay');

  answers['rocketbrain.desktop.tableEditor'] = window((_model, { add }) => ({ family: 'sqlite', table: { name: 'shelf' }, columns: [{ id: 'n1', name: add ?? 'id', type: 'integer', kind: 'NORMAL', expression: '' }], keys: [], foreignKeys: [], indexes: [], checks: [], triggers: [] }));
  assert.deepEqual(await actions.newTable(await at('tables')), { state: 'applied' });
  assert.equal(asked[0].title, 'Create'); assert.equal(asked[0].model, undefined); assert.equal(asked[1], 'create table shelf\n(\n    id integer\n);');
  answers['rocketbrain.desktop.tableEditor'] = async request => { asked.push(request); };
  assert.deepEqual(await actions.newIndex(await at('table', 'box')), { state: 'cancelled' });
  assert.equal(asked.at(-1).add, 'indexes');

  answers['rocketbrain.desktop.viewEditor'] = async ({ id, name, source }) => actions.editorApply({ id, model: { name: `${name}2`, definer: '', source: `${source} limit 5` } });
  assert.deepEqual(await actions.modify(await at('view', 'labels')), { state: 'applied' });
  assert.deepEqual(await actions.newView(await at('views')), { state: 'applied' });
  assert.deepEqual(sql("select name from sqlite_master where type = 'view' order by name").map(row => row.name), ['labels2', 'view_name2']);

  // A statement the file refuses leaves the window open with the message.
  let refused;
  answers['rocketbrain.desktop.tableEditor'] = async ({ id }) => { refused = await actions.editorApply({ id, model: { table: { name: 'box' }, columns: [{ id: 'n1', name: 'id', type: 'integer', kind: 'NORMAL', expression: '' }], keys: [], foreignKeys: [], indexes: [], checks: [], triggers: [] } }); };
  await actions.newTable(await at('schema'));
  assert.match(refused.error, /already exists/u); assert.deepEqual(errors, []);
  assert.deepEqual(await actions.editorPreview({ id: 'x' }), { error: 'The window was closed.' });
});

test('the Dump tab of SQL Generator gets the objects of the row it was opened for', async t => {
  const { actions, at, generated, errors } = await explorer(t), { filesOf, textsOf } = require('../src/db/ddl-dump');
  const files = async (row, choice) => { await actions.sqlGenerator(row); const { dump, reads } = generated.at(-1), wanted = { files: 'order', qualify: 'auto', place: 'column', ...choice }, { texts } = await textsOf((await dump()).objects, wanted); return filesOf(texts, wanted, { dialect: reads, first: 0 }); };
  const [item, ...others] = await files(await at('table', 'item'), { qualify: 'always' }); assert.deepEqual([item.path, others, generated.at(-1).reads], ['000-item.sql', [], 'sqlite']);
  assert.match(item.text, /^create table main\.item\n[\s\S]*create index main\.item_note[\s\S]*TRIGGER item_seen/iu, 'a table with its index and its trigger');
  assert.deepEqual((await files(await at('tables'))).map(file => file.path), ['000-box.sql', '001-item.sql']);
  assert.deepEqual((await files(await at('schema'), { files: 'type' })).map(file => file.path), ['main/table/box.sql', 'main/table/item.sql', 'main/view/labels.sql']); assert.deepEqual(errors, []);
});

test('SQL Scripts writes definitions and templates', async t => {
  const { actions, at, written, console, ran } = await explorer(t);
  // An object of a DDL data source has its text in a file.
  const crate = { label: 'crate', ddlAt: { file: 'a.sql', offset: 0 }, contextValue: 'rocketbrain.ddlObject.table' }; await actions.copyDdl(crate); assert.deepEqual([ran.at(-1), written.length], [['rocketbrain.db.ddl.copyDdl', crate], 0]);
  await actions.copyDdl(await at('index', 'item_note'));
  assert.equal(written.pop().trim(), 'create index main.item_note\n    on item (note);');
  await actions.copyDdl(await at('tables'));
  assert.match(written.pop(), /^create table main\.box\n\([\s\S]*create table main\.item\n\([\s\S]*references box/u);
  await actions.copyOriginalDdl(await at('view', 'labels'));
  assert.match(written.pop(), /create view labels as select label from box/iu);
  await actions.ddlToConsole(await at('schema'));
  assert.match(console(), /create table box\n[\s\S]*create view labels/iu);
  await actions.insertRows(await at('table', 'box'));
  assert.deepEqual(written.pop(), ['\ninsert into ${1:box} (id, label)\nvalues ($2);', 8]);
  await actions.copyReference(await at('column', 'note'));
  assert.equal(written.pop(), 'main.item.note');
  // Ctrl+C: the names alone. A folder has the name of what it belongs to, and several rows are one below the other.
  await actions.copyNames(await at('column', 'note')); assert.equal(written.pop(), 'note');
  const rows = [await at('table', 'item'), await at('view', 'labels'), await at('tables')]; await actions.copyNames(rows[0], rows); assert.equal(written.pop(), 'item\nlabels\nmain');
});

test('a part of a table opens the data and the definition of its table', async t => {
  const { actions, at, opened, ran, select } = await explorer(t);
  assert.equal(await actions.editData(await at('foreignKey')), 'opened');
  assert.deepEqual([opened[0].table, opened[0].schema], ['item', 'main']);
  await actions.goToDdl(await at('column', 'note'));
  assert.deepEqual(ran.at(-1), ['rocketbrain.sqlite.openSavedDefinition', { profileId: 'lite', revision: 'r1', name: 'item', kind: 'table', table: 'item', place: { kind: 'column', name: 'note' } }]);
  await actions.goToDdl(await at('trigger', 'item_seen'));
  assert.deepEqual([ran.at(-1)[1].name, ran.at(-1)[1].kind, ran.at(-1)[1].table], ['item_seen', 'trigger', 'item']);
  // F4 on a data source that was selected a moment ago.
  select([{ kind: 'sqlite-profile', profileId: 'lite' }]);
  await actions.editData();
  assert.deepEqual(ran.at(-1), ['rocketbrain.connections.openFocusedDatabaseObject']);
});

test('Export Data, Copy Table and Import Data open their windows about the selected rows', async t => {
  const { actions, answers, at, sql, vscode, errors } = await explorer(t), asked = [];
  vscode.window.showInformationMessage = async text => { errors.push(text); }; vscode.window.showOpenDialog = async () => [{ fsPath: 'C:\\in\\boxes.csv' }];
  answers['rocketbrain.desktop.exportData'] = request => { asked.push([request.sources, request.names]); };
  await actions.exportData(await at('table', 'item')); await actions.exportData(await at('tables')); await actions.exportData(await at('view', 'labels'));
  assert.deepEqual(asked.splice(0), [[['main.item'], ['item']], [['main.box', 'main.item'], ['box', 'item']], [['main.labels'], ['labels']]]);
  await assert.rejects(actions.exportData(await at('index', 'item_note')), /Select a table or view/u);

  // The rows go to a new table of the same source.
  answers['rocketbrain.desktop.importData'] = async ({ id, from: [from], to }) => {
    asked.push(from, to); if (from.kind === 'file') return undefined;
    const ask = (action, more) => actions.transfer({ id, action, ...more }), { sources: [place] } = await ask('places'), made = await ask('target', { from, to: { source: place.id, schema: place.schemas[0] }, name: from.name });
    return { list: [{ from, to: { source: place.id, schema: 'main', table: made.table, existing: false, columns: made.columns.map(column => ({ ...column, from: column.name })) } }] };
  };
  assert.deepEqual(await actions.copyTable(await at('table', 'box')), { state: 'applied', rows: 1, failed: 0 }, errors.join());
  assert.deepEqual(asked.splice(0), [{ kind: 'table', source: 'lite', schema: 'main', name: 'box', place: 'main [shop.sqlite]', dataOnly: true }, undefined]);
  assert.deepEqual([errors.splice(0), sql('select * from box_2').map(row => ({ ...row }))], [['1 row was copied to box_2.'], [{ id: 1, label: 'seen' }]]);
  // A folder of columns stands for its table.
  answers['rocketbrain.desktop.importData'] = ({ from, to }) => { asked.push(from.map(item => item.name ?? item.path), to); };
  assert.deepEqual(await actions.copyTable((await at('columns'))), { state: 'cancelled' }); assert.deepEqual(asked.splice(0), [['box'], undefined]);
  await actions.importFiles(await at('table', 'item')); await actions.importFiles(await at('schema'));
  assert.deepEqual(asked.splice(0), [['C:\\in\\boxes.csv'], { source: 'lite', schema: 'main', table: 'item' }, ['C:\\in\\boxes.csv'], { source: 'lite', schema: 'main' }]);
  assert.deepEqual(await actions.transfer({ id: 'gone', action: 'places' }), { error: 'The window was closed.' });
});

test('rows of Database Explorer are dragged as their names, and tables and files are let go on a schema', async t => {
  const { actions, answers, at, vscode } = await explorer(t), asked = [];
  class DataTransferItem { constructor(value) { this.value = value; } async asString() { return typeof this.value === 'string' ? this.value : JSON.stringify(this.value); } }
  vscode.DataTransferItem = DataTransferItem; vscode.Uri = { ...vscode.Uri, parse: text => { const url = new URL(text); return { scheme: url.protocol.slice(0, -1), fsPath: url.protocol === 'file:' ? fileURLToPath(url) : url.pathname }; } };
  const drag = createExplorerDrag(vscode), dragged = rows => { const data = new Map(); drag.handleDrag(rows, data); return data; }, textOf = async (...rows) => { const item = dragged(rows).get('text/plain'); return item && item.asString(); };
  assert.deepEqual([drag.dragMimeTypes, drag.dropMimeTypes], [['text/plain'], ['application/vnd.code.tree.rocketbrain.databases', 'text/uri-list', 'files']]);
  assert.equal(await textOf(await at('table', 'item')), 'item'); assert.equal(await textOf(await at('schema')), 'main'); assert.equal(await textOf(await at('view', 'labels')), 'labels'); assert.equal(await textOf(await at('index', 'item_note')), 'item_note');
  assert.equal(await textOf(await at('table', 'item'), await at('table', 'box')), 'item\nbox', 'in the order they were chosen');
  // Editor > General > Code Completion, SQL says what stands before a name.
  const said = {}, before = vscode.workspace; vscode.workspace = { ...before, getConfiguration: section => section === 'rocketbrain.sql.completion' ? { get: key => said[key] } : before.getConfiguration(section) };
  const both = [await at('table', 'item'), await at('index', 'item_note')]; assert.equal(await textOf(...both), 'item\nitem_note'); said.dragDrop = 'always'; assert.equal(await textOf(...both), 'main.item\nitem_note'); said.schema = 'never'; assert.equal(await textOf(...both), 'item\nitem_note'); vscode.workspace = before;
  // A folder is about the object that it belongs to.
  assert.deepEqual([await textOf(await at('tables')), await textOf(await at('columns'))], ['main', 'box']);
  const source = { kind: 'sqlite-profile', label: 'shop.sqlite' }; assert.equal(await textOf(source), undefined);
  // What an editor asks of the rows is no text of them.
  for (const item of dragged([await at('table', 'item')]).values()) assert.doesNotMatch(await item.asString(), /parent|kind/u);

  for (const name of ['copyTable', 'dropInto']) answers[`rocketbrain.db.tree.${name}`] = (...values) => actions[name](...values);
  answers['rocketbrain.desktop.importData'] = ({ from, to }) => { asked.push([from.map(item => item.name ?? item.path), to]); };
  const drop = async (target, data) => { await drag.handleDrop(target, data); return asked.splice(0); }, here = { source: 'lite', schema: 'main' };
  assert.deepEqual(await drop(await at('schema'), dragged([await at('table', 'item'), await at('view', 'labels')])), [[['item', 'labels'], here]]);
  assert.deepEqual(await drop(await at('tables'), dragged([await at('table', 'box')])), [[['box'], here]]);
  // A table takes no table, and what has no rows goes nowhere.
  assert.deepEqual([await drop(await at('table', 'box'), dragged([await at('table', 'item')])), await drop(await at('schema'), dragged([await at('index', 'item_note')])), await drop(undefined, dragged([await at('table', 'item')])), await drop(source, dragged([await at('table', 'item')]))], [[], [], [], []]);
  const list = (...lines) => new Map([['text/uri-list', new DataTransferItem(lines.join('\r\n'))]]), file = pathToFileURL(path.join(os.tmpdir(), 'two words.csv')).href;
  assert.deepEqual(await drop(await at('table', 'item'), list('# from outside', file, 'untitled:one')), [[[path.join(os.tmpdir(), 'two words.csv')], { ...here, table: 'item' }]]);
  assert.deepEqual([await drop(await at('schema'), list(file)), await drop(await at('schema'), list('untitled:one')), await drop(await at('schema'), new Map())], [[[[path.join(os.tmpdir(), 'two words.csv')], here]], [], []]);
});

test('Import Data from File(s) of the Run menu goes into the data source of the SQL editor in front', async t => {
  const { actions, answers, editors, vscode } = await explorer(t), asked = [], pickers = [];
  vscode.window.showOpenDialog = async options => { pickers.push(options); return [{ fsPath: 'C:\\in\\lamps.csv' }, { fsPath: 'C:\\in\\rooms.tsv' }]; };
  answers['rocketbrain.desktop.importData'] = ({ from, to }) => { asked.push(from.map(item => item.path), to); };
  await assert.rejects(actions.importIntoEditor(), /Open a query console, or choose a data source for this file\./u);
  vscode.window.activeTextEditor = { document: { uri: 'file:///query.sql' } };
  await assert.rejects(actions.importIntoEditor(), /choose a data source/u, 'a file without a data source');
  editors['file:///query.sql'] = { kind: 'query', profileId: 'lite', label: 'shop.sqlite', database: '' };
  assert.deepEqual(await actions.importIntoEditor(), { state: 'cancelled' });
  assert.deepEqual(asked, [['C:\\in\\lamps.csv', 'C:\\in\\rooms.tsv'], { source: 'lite', schema: 'main' }]);
  assert.equal(pickers[0].title, 'Select Path');
  assert.equal(pickers[0].canSelectMany, true);
  vscode.window.showOpenDialog = async () => undefined;
  assert.deepEqual(await actions.importIntoEditor(), { state: 'cancelled' });
  assert.equal(asked.length, 2, 'nothing chosen, no window');
  editors['file:///query.sql'] = { kind: 'query', profileId: 'gone', label: 'gone', database: '' };
  await assert.rejects(actions.importIntoEditor(), /not connected/u);
});

test('pressing Modify twice opens one window', async t => {
  const { actions, answers, at } = await explorer(t), row = await at('table', 'item'); let opened = 0;
  answers['rocketbrain.desktop.tableEditor'] = () => { opened++; };
  assert.deepEqual((await Promise.all([actions.modify(row), actions.modify(row)])).map(({ state }) => state).sort(), ['cancelled', 'opening']); assert.equal(opened, 1);
  await actions.modify(row); assert.equal(opened, 2);
});

test('Run SQL Script works on the source of the row, and the sources are told without being a command', async t => {
  const { actions, at, shown, sql } = await explorer(t);
  for (const row of [await at('schema'), await at('tables')]) assert.equal(await actions.runScript(row), 'started');
  assert.deepEqual(shown, [{ id: 'lite', namespace: 'main' }, { id: 'lite', namespace: 'main' }]);
  assert.ok(!Object.keys(actions).includes('places')); assert.deepEqual(actions.places.runnable(), [{ id: 'lite', name: 'shop.sqlite', schema: 'main' }]);
  const write = () => {}, { runScripts } = require('../src/db/script-run'), source = actions.places.ofId('lite');
  assert.equal(await source.lend(service => runScripts(service, [{ name: 'x', text: () => "update box set label = 'run';" }], { dialect: source.names.dialect, schema: 'main', write }), { writes: true }), 0);
  assert.deepEqual(sql('select label from box').map(({ label }) => label), ['run']);
});

test('a table or column named in a SQL editor opens the Modify window of the connected source at it', async () => {
  const asked = [], errors = [];
  const model = { table: { name: 'crate' }, columns: [{ id: 'c1', name: 'id' }, { id: 'c2', name: 'label' }], keys: [], foreignKeys: [], indexes: [], checks: [], triggers: [] };
  let profile = { id: 'fx', name: 'fixture', writeProtection: {} };
  const vscode = { workspace: { isTrusted: true, getConfiguration: settings() }, window: { showErrorMessage: async text => { errors.push(text); } },
    commands: { executeCommand: async (command, request) => { asked.push([command, request]); } } };
  const database = { liveCatalogIdentity: () => ({ connection: 'c', epoch: 1, database: 'shop' }), activeConnectionProfile: () => profile,
    liveCatalogSnapshot: () => ({ dialect: 'mariadb', tables: [{ name: 'crate' }], views: [{ name: 'labels' }] }) };
  const objectSources = { sourceReaders: id => { assert.equal(id, 'fx'); return { tableModel: async what => { asked.push(['model', what]); return { model, dialect: 'mariadb' }; },
    viewSource: async what => { asked.push(['view', what]); return { sql: 'create view `labels` as select 1 as one', dialect: 'mariadb' }; } }; } };
  const actions = createTreeObjects(vscode, { database, objectSources, dbConnections: {} });

  assert.deepEqual(await actions.modifyNamed({ schema: 'shop', table: 'crate', column: 'label' }), { state: 'cancelled' });
  assert.deepEqual(asked.shift(), ['model', { schema: 'shop', name: 'crate' }]);
  const [command, request] = asked.shift();
  assert.equal(command, 'rocketbrain.desktop.tableEditor');
  assert.deepEqual([request.title, request.place, request.chosen], ['Modify', 'shop [fixture]', { kind: 'columns', id: 'c2' }]);
  await actions.modifyNamed({ table: 'crate' });
  assert.deepEqual([asked[0], asked[1][1].chosen], [['model', { schema: 'shop', name: 'crate' }], undefined], 'a table opens with nothing chosen, in the schema of the connection');
  asked.length = 0;
  await actions.modifyNamed({ schema: 'shop', table: 'Labels' });
  assert.deepEqual([asked[0][0], asked[1][0]], ['view', 'rocketbrain.desktop.viewEditor'], 'a view opens the window of a view');
  // A name that is not known becomes the name of the new column or table (the fixes of src/db/names-made.js). One that is no name is left out.
  asked.length = 0; await actions.newNamed({ table: 'crate', kind: 'column', name: 'weight' }); await actions.newNamed({ kind: 'table', name: 'lid' }); await actions.newNamed({ kind: 'table', name: 'x'.repeat(129) });
  assert.deepEqual(asked.filter(([command]) => command === 'rocketbrain.desktop.tableEditor').map(([, { add, newName }]) => [add, newName]), [['columns', 'weight'], [undefined, 'lid'], [undefined, undefined]]);
  // Refresh schema reads the schema that the console of the name stands in.
  asked.length = 0; await assert.rejects(actions.refreshNamed({ uri: 'file:///console.sql' }), /Connect the data source of this console first/u); const plain = vscode.commands.executeCommand, state = { profileId: 'fx', database: 'archive' };
  vscode.commands.executeCommand = async (command, request) => command === 'rocketbrain.consoleToolbar.schemaState' ? state : plain(command, request); asked.length = 0; await actions.refreshNamed({ uri: 'file:///console.sql' }); assert.deepEqual(asked, [['rocketbrain.schemaCatalog.introspectSchema', { profileId: 'fx', schema: 'archive' }]]); vscode.commands.executeCommand = plain;
  // A console of another data source is never answered with the connected one; a console of this one brings its own schema.
  const uri = 'file:///console.sql', named = { uri, table: 'crate' }, data = [];
  database.openMysqlObjectData = (...values) => { data.push(values); return 'data'; };
  database.editorSource = () => ({ profileId: 'other-server', database: 'shop' });
  asked.length = 0;
  for (const act of [() => actions.modifyNamed(named), () => actions.renameNamed(named), () => actions.newNamed({ ...named, kind: 'column' }), () => actions.editDataNamed(named)])
    await assert.rejects(act(), /Connect the data source of this table first/u);
  assert.deepEqual([asked, data], [[], []], 'nothing is read from or opened on the other server');
  database.editorSource = () => ({ profileId: 'FX', database: 'archive' });
  await actions.modifyNamed(named);
  assert.deepEqual(asked[0], ['model', { schema: 'archive', name: 'crate' }], 'the schema the console is in');
  assert.equal(await actions.editDataNamed(named), 'data');
  assert.deepEqual([data[0][0], data[0][2].sourceId], [{ name: 'crate', kind: 'table', schema: 'archive' }, profile.id]);
  profile = { ...profile, writeProtection: { connectionReadOnly: true } };
  await assert.rejects(actions.modifyNamed({ schema: 'shop', table: 'crate' }), /read only/u);
  profile = undefined;
  await assert.rejects(actions.modifyNamed({ schema: 'shop', table: 'crate' }), /Connect the data source/u);
});

test('SQL Generator puts the text of a SQLite schema, folder, table or view in its window', async t => {
  const { actions, generated, at, console, ran } = await explorer(t);
  assert.equal(await actions.sqlGenerator(await at('table', 'item')), 'shown');
  const [table] = generated;
  assert.equal(await table.generate({ mode: 'create' }), `create table item
(
    id     integer
        primary key,
    box_id integer
        references box,
    note   text
);

create index item_note
    on item (note);

CREATE TRIGGER item_seen after insert on item begin update box set label = 'seen'; end;

`);
  assert.equal(await table.generate({ mode: 'truncate' }), 'delete\nfrom item;\n\n');
  assert.equal(await table.generate({ mode: 'drop', qualify: 'always', ifExists: true }), 'drop table if exists main.item;\n\n');
  await table.console('drop table item;\n\n');
  assert.equal(console(), 'drop table item;\n\n', 'Open in Console writes the text into a new console and runs nothing');
  assert.equal(ran.filter(([command]) => command === 'rocketbrain.db.files.newConsole').length, 1);

  await actions.sqlGenerator(await at('views'));
  assert.equal(await generated.at(-1).generate({}), 'CREATE VIEW labels as select label from box;\n\n');
  await actions.sqlGenerator(await at('tables'));
  assert.deepEqual((await generated.at(-1).generate({ mode: 'asIs' })).match(/^create \w+ \w+/gmu), ['create table box', 'create table item', 'create index item_note']);
  await actions.sqlGenerator(await at('schema'));
  assert.ok((await generated.at(-1).generate({})).endsWith("CREATE TRIGGER item_seen after insert on item begin update box set label = 'seen'; end;\n\n"));
  await assert.rejects(actions.sqlGenerator(await at('column', 'note')), /SQL Generator works on a schema/u);
  assert.equal(generated.length, 4);
});

test('the virtual tables folder stands for its own tables in Generate DDL and SQL Generator', async t => {
  const { actions, all, sql, written, generated } = await explorer(t);
  sql('create virtual table note using fts5(title, body)');
  const folder = (await all()).find(row => treePlace(row)?.place === 'tables' && row.objectKind === 'virtual table');
  assert.ok(folder, 'the folder of virtual tables');
  await actions.copyDdl(folder);
  assert.equal(written.at(-1), 'create virtual table main.note using fts5\n(\n    title,\n    body\n);\n\n');
  await actions.sqlGenerator(folder);
  assert.equal(await generated.at(-1).generate({}), 'create virtual table note using fts5\n(\n    title,\n    body\n);\n\n');
});

test('SQL Generator of MySQL, MariaDB and JDBC rows writes Generate DDL, Truncate and Drop in its window', async () => {
  const generated = [], scripts = [], show = async target => { generated.push(target); return 'shown'; };
  const vscode = { workspace: { isTrusted: true }, window: { showErrorMessage: async () => undefined }, commands: { executeCommand: async () => undefined } };
  // MariaDB: shop ▸ tables (customer, orders that refers to customer) and views (recent).
  const at = { catalogConnection: 'c', catalogEpoch: 1, catalogDatabase: 'shop' }, source = { kind: 'profile', id: 'profile:fx', profileId: 'fx' };
  const schema = { kind: 'schema', schemaName: 'shop', parent: source, ...at }, tables = { kind: 'activeKind', objectKind: 'table', parent: schema, ...at };
  const views = { kind: 'activeKind', objectKind: 'view', parent: schema, ...at };
  const customer = { kind: 'table', table: { name: 'customer', kind: 'table', foreignKeys: [] }, parent: tables, ...at };
  const orders = { kind: 'table', table: { name: 'orders', kind: 'table', foreignKeys: [{ referencedTable: 'customer' }] }, parent: tables, ...at };
  const recent = { kind: 'table', table: { name: 'recent', kind: 'view' }, parent: views, ...at };
  const kids = new Map([[schema, [tables, views]], [tables, [customer, orders]], [views, [recent]]]);
  const database = { databaseExplorerChildren: async row => kids.get(row) ?? [], liveCatalogIdentity: () => ({ connection: 'c', epoch: 1, database: 'shop' }),
    activeConnectionProfile: () => ({ id: 'fx', name: 'fixture' }), liveCatalogSnapshot: () => ({ dialect: 'mariadb' }) };
  const objectSources = { sourceReaders: id => { assert.equal(id, 'fx'); return { script: async (what, options) => { scripts.push([what.kind, what.name ?? what.schema, options]); return `-- ${what.kind}\n`; } }; } };
  // PostgreSQL through its driver: public ▸ tables ▸ item.
  const pg = { kind: 'postgresql-profile' }, publicSchema = { kind: 'source-schema', label: 'public', parent: pg };
  const pgTables = { kind: 'source-folder', objectKind: 'table', parent: publicSchema };
  const item = { kind: 'postgresql-object', objectTarget: { object: { name: 'item', kind: 'TABLE', schema: 'public' } }, parent: pgTables,
    details: async () => ({ columns: [{ name: 'id', type: 'integer', nullable: false }], keys: [{ name: 'item_pkey', columns: ['id'], primary: true }] }) };
  kids.set(publicSchema, [pgTables]).set(pgTables, [item]);
  const driver = { id: 'pg', name: 'pg', dialect: 'postgresql', database: 'public' }, old = { consoleQueryLimits: {}, openSession: async () => {}, closeSession: async () => {}, query: async () => ({ rows: [['90624']] }) };
  const dbConnections = { liveConsoles: { ofNode: () => driver, find: () => driver, lend: (_item, work) => work(old) } };
  const actions = createTreeObjects(vscode, { database, objectSources, dbConnections, generator: { show } });

  assert.equal(await actions.sqlGenerator(orders), 'shown');
  const [table] = generated;
  assert.deepEqual(table.can, { modes: ['create', 'asIs', 'truncate', 'drop'], place: true, cascade: true, surrogate: true });
  await table.generate({ mode: 'create' });
  await table.generate({ mode: 'create', qualify: 'never', place: 'after', surrogate: true });
  await table.generate({ mode: 'asIs', qualify: 'always' });
  assert.deepEqual(scripts.map(([kind, name, options]) => [kind, name, options]), [['table', 'orders', { place: 'column', surrogate: false }], ['table', 'orders', { qualified: false, place: 'after', surrogate: true }], ['table', 'orders', { original: true, qualified: true }]],
    'Auto leaves the schema to Generate DDL');
  assert.equal(await table.generate({ mode: 'truncate' }), 'truncate table orders;\n\n');
  assert.equal(await table.generate({ mode: 'drop', qualify: 'always', ifExists: true, cascade: true }), 'drop table if exists shop.orders cascade;\n\n');

  await actions.sqlGenerator(schema);
  const all = generated.at(-1);
  assert.equal(await all.generate({ mode: 'truncate' }), 'truncate table orders;\n\ntruncate table customer;\n\n', 'a table that refers to another is emptied first');
  assert.equal(await all.generate({ mode: 'drop' }), 'drop view recent;\n\ndrop table orders;\n\ndrop table customer;\n\n', 'the views first, then the tables that refer to others');
  scripts.length = 0;
  await all.generate({ mode: 'create' });
  await (await actions.sqlGenerator(tables), generated.at(-1)).generate({ mode: 'create', qualify: 'always' });
  assert.deepEqual(scripts, [['schema', 'shop', { place: 'column', surrogate: false }], ['tables', 'shop', { qualified: true, place: 'column', surrogate: false }]]);
  await actions.sqlGenerator(views);
  assert.equal(await generated.at(-1).generate({ mode: 'truncate' }), '', 'a view has nothing to empty');

  await actions.sqlGenerator(item);
  const driven = generated.at(-1);
  assert.deepEqual(driven.can, { modes: ['create', 'truncate', 'drop'], place: true, cascade: true, surrogate: true });
  assert.equal(await driven.generate({ mode: 'create', qualify: 'never', place: 'after' }), 'create table item\n(\n    id integer not null\n);\n\nalter table item\n    add primary key (id);\n\n', 'without the name that the server made');
  assert.equal(await driven.generate({ mode: 'create', qualify: 'never', surrogate: true }), 'create table item\n(\n    id integer not null\n        constraint item_pkey\n            primary key\n);\n\n');
  await assert.rejects(driven.generate({ mode: 'asIs' }), /gives no text of its own/u);
  assert.equal(await driven.generate({ mode: 'drop', cascade: true }), 'drop table item cascade;\n\n');
  await actions.sqlGenerator(publicSchema);
  assert.match(await generated.at(-1).generate({ mode: 'create' }), /^create table item\n/u, 'the objects of a schema are written without it, and those of a server before PostgreSQL 10 without what only its catalog has');
});

test('a table, view or column named in an editor of a SQLite source opens the Modify window of that source', async t => {
  const { actions, editors, ran } = await explorer(t);
  editors['file:///lite.sql'] = { kind: 'console', profileId: 'lite' };
  assert.deepEqual(await actions.modifyNamed({ uri: 'file:///lite.sql', schema: 'main', table: 'item', column: 'note' }), { state: 'cancelled' });
  const [command, request] = ran.at(-1);
  assert.equal(command, 'rocketbrain.desktop.tableEditor');
  assert.deepEqual([request.title, request.place, request.chosen], ['Modify', 'main [shop.sqlite]', { kind: 'columns', id: request.model.columns[2].id }]);
  await actions.modifyNamed({ uri: 'file:///lite.sql', table: 'labels', view: true });
  assert.equal(ran.at(-1)[0], 'rocketbrain.desktop.viewEditor');
  // An editor names a table without its schema; the window is of main then.
  await actions.modifyNamed({ uri: 'file:///lite.sql', table: 'item' });
  assert.deepEqual([ran.at(-1)[1].title, ran.at(-1)[1].place], ['Modify', 'main [shop.sqlite]']);
  // A file of no data source goes on to the connected MySQL source, and there is none.
  await assert.rejects(actions.modifyNamed({ uri: 'file:///other.sql', table: 'item' }), /Connect the data source/u);
});

test('Edit Data from a name in an editor of a SQLite source opens the data tab of that source, choosing a column', async t => {
  const { actions, editors, opened } = await explorer(t);
  editors['file:///lite.sql'] = { kind: 'console', profileId: 'lite' };
  assert.equal(await actions.editDataNamed({ uri: 'file:///lite.sql', table: 'item', column: 'note' }), 'opened');
  await actions.editDataNamed({ uri: 'file:///lite.sql', table: 'labels', view: true });
  assert.deepEqual(opened.map(item => [item.table, item.schema, item.kind, item.column, item.source.name]), [['item', 'main', 'table', 'note', 'shop.sqlite'], ['labels', 'main', 'view', undefined, 'shop.sqlite']]);
  await assert.rejects(actions.editDataNamed({ uri: 'file:///lite.sql' }), /Put the caret on a table, view or column/u);
  // A file of no data source goes on to the connected MySQL source, and there is none.
  await assert.rejects(actions.editDataNamed({ uri: 'file:///other.sql', table: 'item' }), /Connect the data source/u);
});

test('File ▸ New from a name in an editor of a SQLite source opens the Create window in its schema, or the Modify window of its table with a new column or index', async t => {
  const { actions, editors, ran } = await explorer(t);
  editors['file:///lite.sql'] = { kind: 'console', profileId: 'lite' };
  assert.deepEqual(await actions.newNamed({ uri: 'file:///lite.sql', table: 'item', kind: 'column' }), { state: 'cancelled' });
  let [command, request] = ran.at(-1);
  assert.deepEqual([command, request.title, request.place, request.add], ['rocketbrain.desktop.tableEditor', 'Modify', 'main [shop.sqlite]', 'columns']);
  await actions.newNamed({ uri: 'file:///lite.sql', table: 'item', kind: 'index' });
  assert.equal(ran.at(-1)[1].add, 'indexes');
  await actions.newNamed({ uri: 'file:///lite.sql', table: 'labels', kind: 'table' });
  [command, request] = ran.at(-1);
  assert.deepEqual([command, request.title, request.place, request.model], ['rocketbrain.desktop.tableEditor', 'Create', 'main [shop.sqlite]', undefined]);
  await actions.newNamed({ uri: 'file:///lite.sql', table: 'labels', kind: 'view' });
  assert.equal(ran.at(-1)[0], 'rocketbrain.desktop.viewEditor');
  await assert.rejects(actions.newNamed({ uri: 'file:///lite.sql', kind: 'index' }), /Put the caret on a table of the data source/u);
  await assert.rejects(actions.newNamed({ uri: 'file:///other.sql', table: 'item', kind: 'table' }), /Connect the data source/u);
});

test('Rename… of a table, view or column named in an editor of a SQLite source renames it in that source', async t => {
  // DataGrip 2026.3: "Rename table 'crate' and its usages to:" from a console (docs/desktop-04760-console-rename.md).
  const { actions, answers, editors, sql } = await explorer(t), seen = [];
  editors['file:///lite.sql'] = { kind: 'console', profileId: 'lite' };
  const rename = (request, name) => {
    answers['rocketbrain.desktop.renameObject'] = ({ kind, name: old }) => { seen.push([kind, old, actions.renamePreview(name).text]); return { name }; };
    return actions.renameNamed({ uri: 'file:///lite.sql', ...request });
  };
  assert.deepEqual(await rename({ table: 'item', column: 'note' }, 'remark'), { state: 'applied' });
  assert.deepEqual(seen[0], ['column', 'note', 'alter table item\n    rename column note to remark;']);
  assert.deepEqual(await rename({ table: 'box' }, 'crate'), { state: 'applied' });
  assert.deepEqual(seen[1], ['table', 'box', 'alter table box\n    rename to crate;']);
  await rename({ table: 'labels', view: true }, 'tags');
  assert.equal(seen[2][0], 'view');
  assert.match(seen[2][2], /^drop view labels;\n\ncreate view tags /iu);
  assert.deepEqual(names(sql), ['crate', 'item', 'item_note', 'item_seen', 'tags']);
  answers['rocketbrain.desktop.renameObject'] = () => undefined;
  assert.deepEqual(await actions.renameNamed({ uri: 'file:///lite.sql', table: 'item' }), { state: 'cancelled' });
  await assert.rejects(actions.renameNamed({ uri: 'file:///lite.sql' }), /Put the caret on a table, view or column/u);
  await assert.rejects(actions.renameNamed({ uri: 'file:///other.sql', table: 'item' }), /Connect the data source/u);
});

// Real SQLite file and console files; the host keeps the edited versions in memory.
async function renameProject(t) {
  const env = await explorer(t), { vscode, answers, actions, editors, folder, database } = env;
  const uriOf = fsPath => ({ scheme: 'file', fsPath, toString: () => pathToFileURL(fsPath).href });
  const snapshots = new Map();
  vscode.Uri = { parse: text => snapshots.get(text) ?? uriOf(fileURLToPath(text)), file: uriOf,
    from(parts) {
      const uri = { ...parts, toString: () => `${parts.scheme}:${parts.path}?${parts.query}` };
      snapshots.set(String(uri), uri);
      return uri;
    } };
  vscode.WorkspaceEdit = class {
    edits = [];
    replace(uri, range, text) { this.edits.push({ uri, range, text }); }
  };
  const docs = [], batches = [], warnings = [], previews = [];
  const add = async (name, sql, kind, profileId = 'lite') => {
    const uri = uriOf(path.join(folder, name));
    await fs.writeFile(uri.fsPath, sql);
    const document = { uri, languageId: name.endsWith('.sql') ? 'sql' : 'plaintext', version: 1, getText: () => sql,
      positionAt: offset => offset, change(text) { this.version++; sql = text; } };
    if (kind) editors[uri] = { kind, profileId };
    docs.push(document);
    return document;
  };
  const active = await add('console.sql', 'select box.label from box;\r\nselect * from box;', 'console');
  const others = await add('different.sql', 'select box.label from box;', 'console', 'other');
  const attached = await add('attached.sql', 'select label from box;', 'query');
  const another = await add('another.sql', 'select * from box;', 'console');
  database.consoleFilesOf = async () => [another.uri.fsPath];
  database.attachedSqlFiles = () => [[String(attached.uri), 'lite']];
  vscode.workspace.textDocuments = [active, others];
  vscode.window.activeTextEditor = { document: active };
  vscode.workspace.getWorkspaceFolder = () => ({});
  vscode.workspace.findFiles = async () => docs.map(doc => doc.uri);
  vscode.workspace.openTextDocument = async uri => uri.scheme === 'file' ? docs.find(doc => String(doc.uri) === String(uri)) :
    { uri, getText: () => env.providers.get(uri.scheme).provideTextDocumentContent(uri) };
  vscode.window.showWarningMessage = text => warnings.push(text);
  vscode.workspace.applyEdit = async edit => {
    batches.push(edit.edits);
    for (const { uri, range, text } of edit.edits.toReversed()) {
      const doc = docs.find(item => String(item.uri) === String(uri)), before = doc.getText();
      doc.change(before.slice(0, range.start) + text + before.slice(range.end));
    }
    return true;
  };
  answers['rocketbrain.desktop.findUsagesWindow'] = request => { previews.push(request); };
  const start = (options = {}, column) => {
    answers['rocketbrain.desktop.renameObject'] = { name: column ? 'title' : 'crate', scope: 'current', preview: true, ...options };
    return actions.renameNamed({ uri: String(active.uri), table: 'box', column });
  };
  const apply = left => actions.renameUsagesApply(previews.at(-1).id, left);
  return { ...env, add, start, apply, active, others, attached, another, previews, batches, warnings };
}

test('SQLite Rename previews only this source, lets a line stay excluded, and leaves text, aliases and other consoles alone', async t => {
  const { start, apply, active, others, attached, another, add, batches, previews, sql, ran } = await renameProject(t);
  active.change("select box.label from box;\r\nselect * from box;\r\nselect 'box'; -- box");
  const note = await add('note.txt', 'box');
  const sample = await add('sample.sql', 'select * from box; -- box');
  const answer = await start({ scope: 'project', text: true, comments: true, preview: false });
  assert.deepEqual(answer, { state: 'preview', found: 10, skipped: 0 });
  const request = ran.find(([id]) => id === 'rocketbrain.desktop.renameObject')[1];
  assert.deepEqual(request.scopes.filter(item => !item.off).map(item => item.id), ['project', 'scratches', 'open', 'current']);
  const preview = previews[0];
  assert.equal(preview.caption, 'Table to be renamed to crate');
  assert.equal(preview.detail, 'main [shop.sqlite]');
  assert.equal(preview.places.filter(item => item.type === 'Usage in comments').length, 2);
  assert.equal(preview.places.some(item => item.uri === String(others.uri)), false);
  assert.equal(preview.places.filter(item => item.note).length, 5);
  assert.deepEqual(sql('select label from box').map(row => row.label), ['seen']);
  const left = preview.places.filter(place => place.line === 2);
  assert.equal(left.length, 1);
  assert.deepEqual(await apply(left), { state: 'applied' });
  assert.deepEqual([batches.length, batches[0].length], [1, 4]);
  assert.equal(active.getText(), "select crate.label from crate;\r\nselect * from box;\r\nselect 'box'; -- box");
  assert.equal(another.getText(), 'select * from crate;');
  assert.equal(attached.getText(), 'select label from crate;');
  assert.equal(others.getText(), 'select box.label from box;');
  assert.equal(note.getText(), 'box');
  assert.equal(sample.getText(), 'select * from box; -- box');
  assert.deepEqual(sql('select label from labels').map(row => row.label), ['seen']);
  await assert.rejects(apply(), /out of date/);
});

test('SQLite Rename Current File keeps a dependent view and strings, Cancel and stale previews write nothing', async t => {
  const { start, apply, actions, active, attached, previews, sql } = await renameProject(t);
  active.change("select label from box where label <> 'label'; -- label");
  await start({ comments: true }, 'label');
  assert.equal(previews[0].places.length, 4);
  actions.renameUsagesClosed({ id: previews[0].id });
  await assert.rejects(apply(), /out of date/);
  assert.deepEqual(sql('select label from labels').map(row => row.label), ['seen']);
  assert.deepEqual(await start({ comments: false, preview: false }, 'label'), { state: 'applied' });
  assert.equal(active.getText(), "select title from box where title <> 'label'; -- label");
  assert.equal(attached.getText(), 'select label from box;');
  assert.deepEqual(sql('select title from labels').map(row => row.title), ['seen']);
});

test('loaded sources shows read-only views and triggers only in Project Files; SQLite propagates the rename', async t => {
  const { start, apply, ran, previews, actions, providers, vscode, sql, batches } = await renameProject(t);
  await start({ loaded: true }, 'label');
  assert.deepEqual(previews[0].places.map(place => place.type), ['Usage in Database Consoles']);
  actions.renameUsagesClosed({ id: previews[0].id });
  const project = { loaded: true, scope: 'project' };
  await start(project, 'label');
  assert.deepEqual(ran.filter(([command]) => command === 'rocketbrain.desktop.renameObject')[1][1].search, { loaded: true, comments: true, text: true });
  const [trigger, view] = previews.at(-1).places;
  assert.deepEqual([trigger.type, view.type], ['Usage in Triggers', 'Usage in Views']);
  const uri = vscode.Uri.parse(view.uri), content = () => providers.get(uri.scheme).provideTextDocumentContent(uri);
  assert.match(content(), /create view labels as select label from box/iu);
  await assert.rejects(apply([view]), /SQLite maintains/);
  assert.equal(content(), undefined);
  await start(project, 'label');
  sql("drop trigger item_seen; create trigger item_seen after insert on item begin update box set label = 'new'; end;");
  await assert.rejects(apply(), /schema changed/);
  await start(project, 'label');
  assert.deepEqual(await apply(), { state: 'applied' });
  assert.ok(batches[0].every(edit => edit.uri.scheme === 'file'));
  assert.match(sql("select sql from sqlite_schema where name='item_seen'")[0].sql, /set title =/iu);
  assert.equal(sql('select title from labels')[0].title, 'seen');
});

test('Changes Detected reruns at new offsets, cancels, or continues with only unchanged files', async t => {
  const { start, apply, answers, active, another, previews, sql, batches } = await renameProject(t);
  await start({ scope: 'scratches' });
  const prompt = 'rocketbrain.desktop.renameChanges';
  active.change('select 1;\nselect * from box;');
  assert.deepEqual(await apply(), { state: 'cancelled' });
  assert.deepEqual(sql('select label from box').map(row => row.label), ['seen']);
  await start({ scope: 'scratches' });
  answers[prompt] = 'rerun';
  active.change('select 1;\n\nselect * from box;');
  assert.equal((await apply()).state, 'preview');
  assert.equal(previews.at(-1).places.find(item => item.uri === String(active.uri)).line, 3);
  active.change('select * from box; -- keep');
  answers[prompt] = 'continue';
  assert.equal((await apply()).state, 'applied');
  assert.equal(active.getText(), 'select * from box; -- keep');
  assert.equal(another.getText(), 'select * from crate;');
  assert.equal(batches[0].length, 1);
});

test('SQLite rejects changed schemas, profiles, and stale console bindings before applying a preview', async t => {
  const { start, apply, active, saved, editors, sql, batches } = await renameProject(t);
  await start();
  sql('alter table box add column extra int;');
  await assert.rejects(apply(), /schema changed/);
  await start();
  editors[active.uri].profileId = 'other';
  assert.equal((await apply()).state, 'cancelled');
  editors[active.uri].profileId = 'lite';
  await start();
  saved[0].revision = 'r2';
  await assert.rejects(apply(), /source changed/);
  assert.equal(batches.length, 0);
  assert.equal(sql('select * from box').length, 1);
});

test('Explorer Rename handles only open files in scope and refuses a replaced database even with the same schema', async t => {
  const { actions, answers, apply, active, another, attached, others, previews, sql, at, vscode, folder } = await renameProject(t);
  const file = path.join(folder, 'shop.sqlite');
  vscode.window.tabGroups = { all: [{ tabs: [attached, others].map(doc => ({ input: { uri: doc.uri } })) }] };
  answers['rocketbrain.desktop.renameObject'] = { name: 'crate', preview: true, scope: 'open' };
  assert.equal((await actions.rename(await at('table', 'box'))).state, 'preview');
  const files = new Set(previews.at(-1).places.map(place => place.uri));
  assert.deepEqual(files, new Set([String(active.uri), String(attached.uri)]));
  assert.ok(!files.has(String(another.uri)));
  await fs.rename(file, file + '.old');
  await fs.copyFile(file + '.old', file);
  await assert.rejects(apply(), /schema changed/);
  assert.equal(sql('select label from box')[0].label, 'seen');
  assert.equal(attached.getText(), 'select label from box;');
});

test('SQLite Rename skips a console under a linked directory and requests review', async t => {
  const { folder, database, start, add, previews, actions, sql } = await renameProject(t);
  const real = path.join(folder, 'real'), link = path.join(folder, 'alias');
  await fs.mkdir(real);
  await fs.symlink(real, link, process.platform === 'win32' ? 'junction' : 'dir');
  try {
    const linked = await add(path.join('alias', 'more.sql'), 'select * from box;', 'console');
    database.consoleFilesOf = async () => [linked.uri.fsPath];
    const result = await start({ scope: 'scratches', preview: false });
    assert.deepEqual(result, { state: 'preview', found: 3, skipped: 1 });
    assert.ok(previews[0].places.every(place => place.uri !== String(linked.uri)));
    actions.renameUsagesClosed({ id: previews[0].id });
    assert.equal(sql('select * from box').length, 1);
  } finally { await fs.unlink(link); }
});

test('a busy or rebound SQL file cannot receive edits after an SQLite rename preview', async t => {
  const { start, apply, active, attached, previews, answers, sql, database, batches } = await renameProject(t);
  let busy = true, revision = 1;
  database.sqlActionContext = document => ({ edit: true, run: document !== attached || !busy, profile: 'lite', profileRevision: revision });
  const result = await start({ scope: 'project', preview: false });
  assert.equal(result.state, 'preview');
  assert.equal(result.skipped, 1);
  assert.ok(previews[0].places.every(place => place.uri !== String(attached.uri)));
  busy = false;
  revision++;
  answers['rocketbrain.desktop.renameChanges'] = 'continue';
  assert.equal((await apply()).state, 'applied');
  assert.equal(sql('select label from crate')[0].label, 'seen');
  assert.match(active.getText(), /from box/);
  assert.equal(batches.length, 0);
});

test('SQLite Rename rolls back a real DDL error and keeps a previewed console intact', async t => {
  const { start, apply, active, sql, batches, errors } = await renameProject(t);
  const text = active.getText();
  await start({ name: 'item_note' }); // An index, not a table or view in the catalog.
  assert.deepEqual(await apply(), { state: 'rejected' });
  assert.match(errors.at(-1), /already.*index.*item_note/i);
  assert.equal(sql('select label from box')[0].label, 'seen');
  assert.equal(active.getText(), text);
  assert.equal(batches.length, 0);
});

test('SQLite Rename checks the schema under the write lock and rolls back when the source changes before commit', async t => {
  const { start, apply, active, live, sql, batches, errors, saved } = await renameProject(t);
  const run = live.run, text = active.getText();
  await start();
  live.run = (...args) => {
    sql('alter table box add column added int;');
    return run(...args);
  };
  assert.equal((await apply()).state, 'rejected');
  assert.match(errors.at(-1), /schema changed/);
  assert.equal(sql('select added from box')[0].added, null);
  await start();
  live.run = (item, statements, options) => run(item, statements, { ...options,
    async checkSqlite(connection, signal) {
      assert.equal(connection.state().inTransaction, true);
      await options.checkSqlite(connection, signal);
      const alter = connection.run;
      connection.run = async (...args) => {
        const result = await alter(...args);
        saved[0].revision = 'r2';
        return result;
      };
    }
  });
  assert.equal((await apply()).state, 'rejected');
  assert.match(errors.at(-1), /source changed/);
  assert.equal(sql('select label from box')[0].label, 'seen');
  assert.equal(batches.length, 0);
  assert.equal(active.getText(), text);
});

test('a failed SQLite change keeps all files; editing during a successful change never replays stale offsets', async t => {
  const { start, apply, active, live, sql, batches, warnings, errors } = await renameProject(t);
  const run = live.run;
  live.run = async () => ({ completed: 0, failure: Error('database is locked') });
  await start();
  assert.deepEqual(await apply(), { state: 'rejected' });
  assert.deepEqual(errors, ['database is locked']);
  assert.equal(batches.length, 0);
  assert.equal(sql('select * from box').length, 1);
  live.run = async (...args) => { const result = await run(...args); active.change('-- changed'); return result; };
  await start();
  assert.deepEqual(await apply(), { state: 'applied', files: 'unchanged' });
  assert.equal(sql('select * from crate').length, 1);
  assert.equal(batches.length, 0);
  assert.equal(active.getText(), '-- changed');
  assert.match(warnings[0], /could not be updated/);
});

// docs/desktop-04810-console-own-source.md; on two real servers in console-own-source.integration.test.js.
test('a MySQL console of another data source works over its own connection, never over the one of Database Explorer', async () => {
  const asked = [], ran = [], read = [], refused = [];
  const uri = 'file:///console.sql', document = { uri }, crate = { table: { name: 'crate' }, columns: [{ id: 'c1', name: 'id' }, { id: 'c2', name: 'label' }], keys: [], foreignKeys: [], indexes: [], checks: [], triggers: [] };
  const vscode = { workspace: { isTrusted: true, getConfiguration: settings(), textDocuments: [document] }, ProgressLocation: { Notification: 1 },
    window: { showErrorMessage: async text => { asked.push(['error', text]); }, withProgress: (_, run) => run({}, { onCancellationRequested: () => ({ dispose() {} }) }) },
    commands: { executeCommand: async (command, request) => { asked.push([command, request]); return command === 'rocketbrain.desktop.renameObject' ? { name: 'box' } : undefined; } } };
  const never = name => () => { refused.push(name); throw Error(`${name} of the other server`); };
  const own = { id: 'own', name: 'own server', database: 'shop', readOnly: false, assertCurrent() {}, read: action => action('its query'), openData: (...values) => { asked.push(['data', ...values]); return 'data'; },
    run: async ({ statements }) => { ran.push(...statements); return { completed: statements.length, attempted: true }; }, lend: never('lend') };
  let held = own;
  const database = { liveCatalogIdentity: () => ({ connection: 'c', epoch: 1, database: 'shop' }), activeConnectionProfile: () => ({ id: 'shown', name: 'shown server' }), liveCatalogSnapshot: never('snapshot'),
    editorSource: () => ({ profileId: 'own', database: 'shop' }), consoleObjects: async given => given === document ? held : undefined, runCatalogStatements: never('run'), openMysqlObjectData: never('data') };
  const objectSources = { script: never('script'), tableModel: never('model'), viewSource: never('view'), consoleReaders: look => ({ dialect: () => look(() => 'mariadb'),
    script: async () => ({ text: '', statements: [] }), tableModel: async what => { read.push(what); return { model: crate, dialect: 'mariadb' }; }, viewSource: async () => ({ sql: 'create view `v` as select 1', dialect: 'mariadb' }) }) };
  const actions = createTreeObjects(vscode, { database, objectSources, dbConnections: {}, renames: never('renames') });
  assert.deepEqual(await actions.renameNamed({ uri, table: 'crate' }), { state: 'applied' });
  assert.match(ran.join(';'), /crate[\s\S]*box/u);
  await actions.modifyNamed({ uri, table: 'crate' });
  assert.deepEqual([read, asked.at(-1)[1].place], [[{ schema: 'shop', name: 'crate' }], 'shop [own server]']);
  assert.equal(await actions.editDataNamed({ uri, table: 'crate' }), 'data');
  assert.deepEqual(asked.at(-1), ['data', { name: 'crate', kind: 'table', schema: 'shop' }, {}]);
  held = { ...own, readOnly: true };
  await assert.rejects(actions.renameNamed({ uri, table: 'crate' }), /read only/u);
  assert.equal(await actions.editDataNamed({ uri, table: 'crate' }), 'data', 'a read-only source still shows its rows');
  held = undefined;
  await assert.rejects(actions.renameNamed({ uri, table: 'crate' }), /Connect the data source of this table first/u);
  assert.deepEqual(refused, []);
});

test('the rows of a read-only source say so to their menu, Rename asks first, and Drop is refused', async t => {
  const { tree, actions, answers, vscode, at, sql, database } = await explorer(t); let isReadOnly = true, answer;
  tree.isReadOnlySource = database.isReadOnlySource = id => id === 'lite' && isReadOnly; const asked = []; vscode.window.showWarningMessage = async (text, _options, ...buttons) => { asked.push([text, buttons]); return answer; };
  const valueOf = async (place, label) => tree.getTreeItem(await at(place, label)).contextValue;
  assert.deepEqual([await valueOf('table', 'box'), await valueOf('schema'), tree.getTreeItem((await tree.getChildren())[0]).contextValue.includes('guarded')], ['rocketbrain.tree.sqlite.table.guarded', 'rocketbrain.tree.sqlite.schema.guarded', false]);
  answers['rocketbrain.desktop.statements'] = ({ texts }) => ({ key: 'auto.0.0', text: texts['auto.0.0'], console: false });
  await assert.rejects(async () => actions.drop(await at('view', 'labels')), /read.only/iu); assert.ok(names(sql).includes('labels'));
  answers['rocketbrain.desktop.renameObject'] = ({ preview }) => { assert.ok(preview); actions.renamePreview('crate'); return { name: 'crate' }; };
  assert.deepEqual(await actions.rename(await at('table', 'box')), { state: 'cancelled' }); assert.deepEqual([asked.length, asked[0][1], names(sql).includes('box')], [1, ['Rename'], true]);
  answer = 'Rename'; assert.deepEqual(await actions.rename(await at('table', 'box')), { state: 'applied' }); assert.ok(names(sql).includes('crate'));
  isReadOnly = false; assert.equal(await valueOf('table', 'crate'), 'rocketbrain.tree.sqlite.table');
});
