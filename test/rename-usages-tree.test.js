'use strict';

// Rename… of a row of a PostgreSQL source from the window to Submit (docs/desktop-05800-rename-usages.md), put together as src/extension.js does: the actions of the tree, the search of Find Usages and the tabs
// of the definitions are those of the application. Stand-ins are the editor and the server, which answers what its catalog holds; test/rename-usages.integration.test.js asks real ones.
const test = require('node:test');
const assert = require('node:assert/strict');
const { definitionHost } = require('./helpers/definition-host');
const { createTreeObjects } = require('../src/db/tree-objects-vscode');
const { registerSqlUsages } = require('../src/db/sql-usages-vscode');
const { SchemaTree } = require('../src/db/database-explorer-tree');
const { defaults } = require('../src/db/explorer-view-options');

const worth = { oid: '9', schema: 'public', name: 'worth', kind: 'f', given: '', own: '', result: 'numeric', types: [], language: 'sql', source: ' select sum(price) from book ', library: null, body: null, change: 'v', strict: false, definer: false, leakproof: false, parallel: 'u', cost: 100, rows: 0, many: false,
  support: '-', settings: null, transforms: null, owner: 'clerk', comment: null, extension: null, made: false, aggregate: null };

function desk(t, { isReadOnly = false, answer = {}, extra = [] } = {}) {
  const asked = [], ran = [], commands = new Map(), server = { book: 'book', routines: [{ ...worth }, ...extra] }, life = { isReadOnly }; let shown = 0;
  const execute = async (id, request) => {
    asked.push([id, request]); if (commands.has(id)) return commands.get(id)(request);
    return id === 'rocketbrain.desktop.renameObject' ? { name: 'volume', scope: 'project', loaded: true, comments: true, text: true, ...answer } : undefined;
  };
  const host = definitionHost(t, { execute, database: { onDidChangeDatabase: () => ({ dispose() {} }) } }), { vscode } = host;
  Object.assign(vscode.Uri, { parse: text => ({ scheme: text.slice(0, text.indexOf(':')), path: '', toString: () => text }), file: text => ({ scheme: 'file', fsPath: text, toString: () => `file:///${text}` }) });
  Object.assign(vscode.workspace, { textDocuments: [], findFiles: async () => [], getConfiguration: () => ({ get: (_key, usual) => usual }) });
  Object.assign(vscode, { TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 } });
  const register = vscode.commands.registerCommand; vscode.commands.registerCommand = (id, run) => { commands.set(id, run); return register(id, run); };
  const root = { kind: 'jdbc-profile', profileId: 'p', dialect: 'postgresql', contextValue: 'rocketbrain.jdbcProfileActive' }, schema = { kind: 'source-schema', label: 'public', isCurrent: () => true, parent: root }, folder = (label, objectKind) => ({ kind: 'source-folder', label, objectKind, parent: schema });
  const tableOf = (name, own = 'public') => ({ kind: 'jdbc-object', objectTarget: { object: { name, kind: 'TABLE', schema: own } }, parent: folder('tables', 'table') }), routineOf = (name, oid) => ({ kind: 'source-name', elementKind: 'routine', element: { name, type: 'FUNCTION', specific: `${name}_${oid}` }, parent: folder('routines') });
  const service = { consoleQueryLimits: {}, openSession: async () => {}, closeSession: async () => {}, query: async sql => {
    if (/server_version_num/u.test(sql)) return { rows: [['160004']] }; if (/aclexplode/u.test(sql)) return { rows: [['{"rights" : null}']] };
    if (/pg_get_constraintdef\(k\.oid\)/u.test(sql) || /^select distinct n\.nspname/u.test(sql)) return { rows: [] };
    if (/relkind in \('v', 'm'\)/u.test(sql)) return { rows: [['public', 'cheap', 'v', ` SELECT id\n   FROM ${server.book};`]] };
    if (!/\nfrom pg_catalog\.pg_proc /u.test(sql)) return { rows: [] };
    const [, name] = /proname::text = '(\w+)'/u.exec(sql) ?? [], [, oid] = /p\.oid = (\d+)/u.exec(sql) ?? [];
    return { rows: server.routines.filter(item => (!name || item.name === name) && (!oid || item.oid === oid)).map(item => [JSON.stringify(item)]) };
  } };
  const item = { id: 'p', name: 'books', engine: 'jdbc', dialect: 'postgresql', database: 'public', revision: 1, active: () => true };
  const catalog = () => ({ dialect: 'postgresql', database: 'public', tables: [{ name: server.book, columns: ['id', 'price'] }, { name: 'shelf', columns: ['id'] }], views: [{ name: 'cheap', columns: ['id'] }] });
  const live = { ofNode: () => item, find: id => id === 'p' ? item : undefined, rows: () => [item], catalog: async () => catalog(), catalogKey: () => server.book, columnsOf: async () => [], lend: async (_item, work) => work(service),
    async run(_item, sql) { ran.push(...sql); for (const text of sql) { if (/^alter table book\b/u.test(text)) server.book = 'volume'; const [, source] = /\$\$([^]*)\$\$/u.exec(text) ?? []; if (source) server.routines[0].source = source; } return { completed: sql.length, attempted: true }; } };
  const tree = new SchemaTree({ desktop: true, mysql: false, sampleData: false }, vscode, () => defaults);
  const database = { onDidChangeDatabase: () => ({ dispose() {} }), databaseExplorerChildren: async () => [], isReadOnlySource: () => life.isReadOnly, attachRowAddress: addressOf => { tree.addressOf = addressOf; }, refreshDatabaseExplorer: () => { shown++; } };
  const usages = registerSqlUsages(vscode, { context: { globalState: { get: () => undefined, update: async () => {} } }, database, live: () => live, sources: undefined }); t.after(() => usages.dispose());
  const actions = createTreeObjects(vscode, { database, dbConnections: { liveConsoles: live, list: () => [] }, objectSources: host.app, usages: () => usages.forRename, speakers: () => [], memory: { get: () => undefined, update: async () => {} }, subscriptions: [] });
  // The preview shows the texts of the definitions, which definitionHost keeps as documents.
  return { ...host, asked, ran, server, life, tree, actions, tableOf, routineOf, shown: () => shown, window: () => asked.find(([id]) => id === 'rocketbrain.desktop.renameObject')[1], preview: () => asked.find(([id]) => id === 'rocketbrain.desktop.findUsagesWindow')?.[1] };
}

test('the routines that name a renamed table wait in their tabs, and Submit sends them', async t => {
  const at = desk(t), row = at.routineOf('worth', 9); assert.equal(at.tree.getTreeItem(row).resourceUri, undefined);
  assert.deepEqual(await at.actions.rename(at.tableOf('book')), { state: 'applied', definitions: ['worth'] });
  assert.ok(at.window().scopes.some(({ id }) => id === 'project')); assert.equal(at.preview(), undefined, 'nothing was in doubt');
  assert.deepEqual(at.ran.map(text => text.replace(/\s+/gu, ' ')), ['alter table book rename to volume;'], 'the server gets the rename alone');
  assert.deepEqual(at.told, ['Changed here and not submitted yet: worth.']); assert.equal(at.shown(), 1);
  // The row has the colour of its tab, and other rows have none.
  const address = at.tree.getTreeItem(row).resourceUri; assert.equal(address.scheme, 'rocketbrain-object-edit'); assert.ok(at.providers.get('decorations').provideFileDecoration(address)); assert.equal(at.tree.getTreeItem(at.routineOf('worth', 10)).resourceUri, undefined); assert.equal(at.tree.getTreeItem(at.tableOf('volume')).resourceUri, undefined);
  await at.actions.stored.goTo(row); const document = at.vscode.window.activeTextEditor.document; assert.equal(String(document.uri), String(address)); assert.match(document.getText(), /from volume/u); assert.equal(at.state.enabled, true);
  at.state.review = ({ preview }) => ({ text: preview }); await at.run('submit'); assert.deepEqual(at.errors, []); assert.equal(at.server.routines[0].source, ' select sum(price) from volume '); assert.equal(at.tree.getTreeItem(row).resourceUri, undefined);
});

test('a column is searched in the text of the routines too', async t => {
  const at = desk(t, { answer: { name: 'cost' } }), row = { kind: 'source-element', elementKind: 'column', element: { name: 'price' }, parent: { kind: 'source-folder', label: 'columns', elementKind: 'column', parent: at.tableOf('book') } };
  assert.deepEqual(await at.actions.rename(row), { state: 'applied', definitions: ['worth'] }); assert.match(at.ran[0], /rename column price to cost/u);
  await at.actions.stored.goTo(at.routineOf('worth', 9)); assert.match(at.vscode.window.activeTextEditor.document.getText(), /select sum\(cost\) from book/u);
});

test('a table whose schema was not read only gets its new name', async t => {
  const at = desk(t); assert.deepEqual(await at.actions.rename(at.tableOf('book', 'archive')), { state: 'applied' }); assert.equal(at.window().scopes, undefined); assert.equal(at.app.hasDrafts(), false);
});

test('the definitions of a source that is protected are listed and stay as they are', async t => {
  const at = desk(t, { isReadOnly: true }); at.vscode.window.showWarningMessage = async () => 'Rename';
  assert.equal((await at.actions.rename(at.tableOf('book'))).state, 'preview'); const { id, places } = at.preview();
  assert.ok(places.some(({ type, note }) => type === 'Usage in Routines' && /cannot be changed here/u.test(note)));
  assert.deepEqual(await at.actions.renameUsagesApply(id, [], { run: true }), { state: 'applied' }); assert.equal(at.app.hasDrafts(), false);
});

test('Open in Console writes the statement alone', async t => {
  const at = desk(t, { answer: { preview: true } }); await at.actions.rename(at.tableOf('book')); const { id, actions } = at.preview(); assert.equal(actions[1].command, 'rocketbrain.db.tree.renameUsagesConsole');
  await at.actions.renameUsagesConsole(id); assert.deepEqual(at.asked.at(-1), ['rocketbrain.db.files.newConsole', { profileId: 'p' }]); assert.deepEqual(at.ran, []);
  assert.deepEqual(await at.actions.renameUsagesApply(id, [], { run: false }), { state: 'changed', definitions: ['worth'] }); assert.deepEqual(at.ran, []); assert.equal(at.app.hasDrafts(), true);
});
