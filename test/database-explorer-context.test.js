'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { SchemaTree } = require('../src/db/database-explorer-tree');
const { defaults } = require('../src/db/explorer-view-options');
const { createProfileTree } = require('../src/db/profile-session-view');
const { activeDatabaseTreeSchema } = require('../src/database-workbench');
const { commands, createDatabaseExplorerActions, registerDatabaseExplorerActions } =
  require('../src/db/database-explorer-actions-vscode');
const manifest = require('../package.json');

class EventEmitter {
  constructor() { this.event = () => ({ dispose() {} }); }
  fire() {}
  dispose() {}
}
class TreeItem {
  constructor(label, collapsibleState) { this.label = label; this.collapsibleState = collapsibleState; }
}
class ThemeIcon { constructor(id, color) { this.id = id; this.color = color; } }
class ThemeColor { constructor(id) { this.id = id; } }
const profile = { id: 'saved', name: 'Saved source', database: 'app', writeProtection: { connectionReadOnly: false } };
const table = { name: 'orders', kind: 'table', columns: [{ name: 'id', type: 'INT', primaryKey: true }],
  indexes: [{ name: 'PRIMARY', primaryKey: true, unique: true, columns: [{ name: 'id' }] }] };

function fixture({ withoutPrimaryKey = false, desktop = false, options = {} } = {}) {
  const calls = [], errors = [], registered = new Map();
  const row = { id: profile.id, revision: 3, profile: structuredClone(profile) };
  const state = { mysql: true, desktop, sampleData: false, label: 'Live source', profile: structuredClone(profile),
    tableLayoutConnection: 'connection-1', epoch: 7, metadata: { database: 'app', refresh: { staleObjects: [] } },
    schema: [structuredClone(table)] };
  if (withoutPrimaryKey) {
    state.schema[0].indexes = [];
    state.schema[0].columns[0].primaryKey = false;
  }
  const vscode = { EventEmitter, TreeItem, ThemeIcon, ThemeColor,
    TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
    workspace: { isTrusted: true },
    env: { clipboard: { async writeText(text) { calls.push(['clipboard', text]); } } },
    window: { async showErrorMessage(message) { errors.push(message); },
      async showQuickPick(items) { state.picks = items; return items.find(item => item.label === state.pickLabel); } },
    commands: { async executeCommand(command, ...args) { calls.push([command, ...args]); return command; },
      registerCommand(command, handler) { registered.set(command, handler); return { dispose() { registered.delete(command); } }; } } };
  const group = { kind: 'group', group: '', id: 'group:' };
  const saved = Object.assign(new TreeItem('Saved source'), { kind: 'profile', contextValue: 'rocketbrain.connectionProfile',
    id: 'profile:saved', profileId: 'saved', profileRevision: row.revision,
    profileDatabase: 'app', parent: group });
  const connectionTree = { onDidChangeTreeData: () => ({ dispose() {} }), getChildren(parent) {
    return !parent ? [group] : parent.kind === 'group' ? [saved] : [];
  } };
  const tree = new SchemaTree(state, vscode, () => ({ ...defaults, ...options }));
  tree.attachConnectionTree(connectionTree);
  const database = { liveCatalogIdentity: () => state.mysql ?
    { connection: state.tableLayoutConnection, epoch: state.epoch, database: state.metadata.database } : null,
  liveCatalogSnapshot: () => state.mysql && !state.offlineMetadata ? structuredClone(state.metadata) : null,
  activeConnectionProfile: () => state.profile,
  schema: () => structuredClone(state.schema) };
  const dbConnections = { list: () => [row] };
  const actions = createDatabaseExplorerActions(vscode, { database, dbConnections });
  const schema = tree.getChildren(saved).find(item => item.kind === 'schema');
  const tableParent = desktop ? tree.getChildren(schema).find(item => item.objectKind === 'table') : schema;
  const tableNode = tree.getChildren(tableParent)[0];
  const column = tree.findColumn(tableNode, 'id');
  return { calls, errors, registered, row, state, vscode, tree, saved, schema, tableParent, tableNode, column,
    database, dbConnections, actions };
}

test('Explorer Tools > Scripted Extensions creates one reviewed POJO and preserves cancel and stale metadata', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-explorer-pojo-'));
  const f = fixture({ desktop: true });
  let choice = undefined;
  let selectedDirectory = [{ scheme: 'file', authority: '', fsPath: directory }];
  const shown = [];
  f.vscode.Uri = { file: file => ({ scheme: 'file', fsPath: file }) };
  f.vscode.window.showOpenDialog = async options => {
    assert.equal(options.title, 'Choose Java output directory');
    assert.equal(options.canSelectFolders, true);
    return selectedDirectory;
  };
  f.vscode.window.showInformationMessage = async (message, options) => {
    assert.match(message, /Create Orders(?:View)?\.java/u);
    assert.equal(options.modal, true);
    return choice;
  };
  f.vscode.window.showTextDocument = async (document, options) => { shown.push({ document, options }); };
  f.vscode.workspace.openTextDocument = async value => value.scheme === 'file'
    ? { path: value.fsPath, content: await fs.readFile(value.fsPath, 'utf8') }
    : { content: value.content, language: value.language };
  try {
    assert.ok(manifest.contributes.commands.some(item => item.command === commands.generatePojos &&
      item.title === 'Generate POJOs.groovy'));
    const menus = manifest.contributes.menus;
    assert.ok(menus['view/item/context'].some(item => item.submenu === 'rocketbrain.db.explorer.toolsMenu'));
    assert.ok(menus['rocketbrain.db.explorer.toolsMenu'].some(item =>
      item.submenu === 'rocketbrain.db.explorer.scriptedExtensionsMenu'));
    assert.ok(menus['rocketbrain.db.explorer.scriptedExtensionsMenu'].some(item =>
      item.command === commands.generatePojos));

    selectedDirectory = undefined;
    assert.equal((await f.actions.generatePojos(f.tableNode)).state, 'cancelled');
    assert.deepEqual(await fs.readdir(directory), []);
    selectedDirectory = [{ scheme: 'file', authority: '', fsPath: directory }];
    assert.equal((await f.actions.generatePojos(f.tableNode)).state, 'cancelled');
    assert.deepEqual(await fs.readdir(directory), []);
    assert.match(shown[0].document.content, /^public class Orders \{/u);
    choice = 'Create';
    const created = await f.actions.generatePojos(f.tableNode);
    assert.equal(created.state, 'created');
    assert.equal(created.file, path.join(await fs.realpath(directory), 'Orders.java'));
    assert.match(await fs.readFile(created.file, 'utf8'), /private java\.lang\.Integer id;/u);
    await assert.rejects(f.actions.generatePojos(f.tableNode), /already exists/u);
    assert.equal((await fs.readdir(directory)).length, 1);

    f.state.schema.push({ name: 'orders_view', kind: 'view',
      columns: [{ name: 'view_total', type: 'DECIMAL(12,2)' }], indexes: [] });
    const viewGroup = f.tree.getChildren(f.schema).find(item => item.objectKind === 'view');
    const viewNode = f.tree.getChildren(viewGroup)[0];
    const viewResult = await f.actions.generatePojos(viewNode);
    assert.equal(viewResult.state, 'created');
    assert.match(await fs.readFile(viewResult.file, 'utf8'), /private java\.math\.BigDecimal viewTotal;/u);

    const other = fixture({ desktop: true });
    other.vscode.Uri = f.vscode.Uri;
    other.vscode.window.showOpenDialog = f.vscode.window.showOpenDialog;
    other.vscode.window.showTextDocument = f.vscode.window.showTextDocument;
    other.vscode.workspace.openTextDocument = f.vscode.workspace.openTextDocument;
    other.vscode.window.showInformationMessage = async () => { other.state.epoch++; return 'Create'; };
    await assert.rejects(other.actions.generatePojos(other.tableNode), /changed/u);
    assert.equal((await fs.readdir(directory)).length, 2);
  } finally {
    const root = path.resolve(os.tmpdir()) + path.sep;
    if (!path.resolve(directory).startsWith(root)) throw Error('Unexpected POJO test directory.');
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test('Explorer scripted-extension context command generates two selected table/view classes with one review', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-explorer-pojo-batch-'));
  const f = fixture({ desktop: true });
  f.state.schema.push({ name: 'orders_view', kind: 'view',
    columns: [{ name: 'total', type: 'DECIMAL(10,2)' }], indexes: [] });
  const viewGroup = f.tree.getChildren(f.schema).find(item => item.objectKind === 'view');
  const viewNode = f.tree.getChildren(viewGroup)[0];
  let directoryChoices = 0, confirmations = 0;
  const previews = [];
  f.vscode.Uri = { file: file => ({ scheme: 'file', fsPath: file }) };
  f.vscode.window.showOpenDialog = async () => {
    directoryChoices++;
    return [{ scheme: 'file', authority: '', fsPath: directory }];
  };
  f.vscode.window.showInformationMessage = async (message, options) => {
    confirmations++;
    assert.equal(options.modal, true);
    assert.match(message, /Create 2 Java files/u);
    assert.match(message, /Orders\.java/u);
    assert.match(message, /OrdersView\.java/u);
    return 'Create';
  };
  f.vscode.window.showTextDocument = async (document, options) => {
    if (options.preview) previews.push(document);
  };
  f.vscode.workspace.openTextDocument = async value => value.scheme === 'file'
    ? { path: value.fsPath, content: await fs.readFile(value.fsPath, 'utf8') }
    : value;
  const context = { subscriptions: [] };
  const registration = registerDatabaseExplorerActions(context, f.vscode, {
    database: f.database, dbConnections: f.dbConnections
  });
  try {
    const run = f.registered.get(commands.generatePojos);
    assert.equal(typeof run, 'function');
    const result = await run(f.tableNode, [f.tableNode, viewNode]);
    assert.equal(result.state, 'created');
    assert.equal(directoryChoices, 1);
    assert.equal(confirmations, 1);
    assert.equal(previews.length, 1);
    assert.equal(previews[0].language, 'plaintext');
    assert.match(previews[0].content, /Orders\.java[\s\S]*OrdersView\.java/u);
    assert.deepEqual(result.files.map(file => path.basename(file)), ['Orders.java', 'OrdersView.java']);
    assert.deepEqual((await fs.readdir(directory)).sort(), ['Orders.java', 'OrdersView.java']);
    assert.match(await fs.readFile(path.join(directory, 'OrdersView.java'), 'utf8'),
      /private java\.math\.BigDecimal total;/u);
  } finally {
    registration.dispose();
    const root = path.resolve(os.tmpdir()) + path.sep;
    if (!path.resolve(directory).startsWith(root)) throw Error('Unexpected POJO test directory.');
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test('Explorer multi-selection rejects mixed nodes and changing metadata before any Java file', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'rocketbrain-explorer-pojo-batch-'));
  const f = fixture({ desktop: true });
  f.state.schema.push({ name: 'orders_view', kind: 'view',
    columns: [{ name: 'total', type: 'INT' }], indexes: [] });
  const viewNode = f.tree.getChildren(f.tree.getChildren(f.schema)
    .find(item => item.objectKind === 'view'))[0];
  let choices = 0;
  f.vscode.window.showOpenDialog = async () => {
    choices++;
    return [{ scheme: 'file', authority: '', fsPath: directory }];
  };
  f.vscode.workspace.openTextDocument = async value => value;
  f.vscode.window.showTextDocument = async () => {};
  f.vscode.window.showInformationMessage = async () => { f.state.epoch++; return 'Create'; };
  try {
    await assert.rejects(f.actions.generatePojos(f.tableNode, [f.tableNode, f.schema]),
      /only current tables or views/u);
    assert.equal(choices, 0);
    await assert.rejects(f.actions.generatePojos(f.tableNode, [f.tableNode, viewNode]), /changed/u);
    assert.equal(choices, 1);
    assert.deepEqual(await fs.readdir(directory), []);
  } finally {
    const root = path.resolve(os.tmpdir()) + path.sep;
    if (!path.resolve(directory).startsWith(root)) throw Error('Unexpected POJO test directory.');
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test('Desktop Explorer shows schema count on the source and groups active tables, views and routines', async () => {
  const f = fixture({ desktop: true });
  f.state.schema.push({ name: 'orders_view', kind: 'view', columns: [{ name: 'id', type: 'INT' }], indexes: [] });
  const catalog = {
    selection: () => ({ schemas: ['app'] }), onDidChange: () => ({ dispose() {} }),
    async visibleSchemas() { return { names: ['app', 'audit', 'reporting'],
      kinds: [{ kind: 'table' }, { kind: 'view' }, { kind: 'procedure' }, { kind: 'function' }] }; },
    async list(schema, kind) {
      assert.equal(schema, 'app');
      return { items: kind === 'procedure' ? [{ schema, kind, name: 'sync_orders' }] : [], next: '' };
    }
  };
  f.tree.attachSchemaCatalog(catalog);
  const source = f.tree.getChildren({ kind: 'group', group: '' })[0];
  assert.equal(source.kind, 'profile');
  assert.equal(source.description, '1 of ?');
  assert.equal(source.contextValue, 'rocketbrain.connectionProfileActive');
  assert.equal(source.command, undefined);
  assert.deepEqual(f.tree.getChildren(source).map(item => item.kind), ['schema']);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.tree.getChildren({ kind: 'group', group: '' })[0].description, '1 of 3');
  const groups = f.tree.getChildren(f.schema);
  assert.deepEqual(groups.map(item => [item.label, item.description]),
    [['tables', '1'], ['views', '1'], ['routines', '1']]);
  const [tableNode] = f.tree.getChildren(groups[0]);
  const [viewNode] = f.tree.getChildren(groups[1]);
  const [routineNode] = await f.tree.getChildren(groups[2]);
  assert.equal(tableNode.id, JSON.stringify(['connection-1', 'app', 'orders']));
  assert.equal(tableNode.description, undefined);
  assert.equal(f.tree.getParent(tableNode), groups[0]);
  assert.equal(f.tree.getParent(f.tree.getChildren(tableNode)[0]), tableNode);
  assert.equal(f.tree.findActiveTable(f.schema, { name: 'orders', kind: 'table' }).id, tableNode.id);
  assert.equal(viewNode.contextValue, 'rocketbrain.view');
  assert.equal(routineNode.object.name, 'sync_orders');
  await f.actions.editData(tableNode);
  assert.equal(f.calls[0][0], 'rocketbrain.openTable');
  f.state.epoch++;
  assert.deepEqual(f.tree.getChildren(groups[0]), []);
  assert.equal(f.tree.findActiveTable(f.schema, { name: 'orders' }), undefined);
  f.tree.dispose();
});

test('Database Explorer View Options change object visibility, grouping, empty folders, and node details', async () => {
  const options = { showEmptyGroups: true }, f = fixture({ desktop: true, options });
  f.state.schema[0].comment = 'Order records';
  f.state.schema[0].columns[0].comment = 'Order key';
  f.state.metadata.loadedAt = '2026-12-06T09:00:00Z';
  const catalog = { selection: () => ({ schemas: ['app'] }),
    onDidChange: () => ({ dispose() {} }),
    async visibleSchemas() { return { names: ['app'], kinds: [{ kind: 'table' }, { kind: 'view' }] }; },
    async list() { return { items: [], next: '' }; } };
  f.tree.attachSchemaCatalog(catalog);
  const groups = () => f.tree.getChildren(f.schema);
  assert.deepEqual(groups().map(item => item.label), ['tables', 'views']);
  options.showEmptyGroups = false;
  assert.deepEqual(groups().map(item => item.label), ['tables']);
  options.hiddenKinds = ['table'];
  assert.deepEqual(groups(), []);
  options.hiddenKinds = [];
  options.groupSchemaObjects = false;
  const direct = await groups();
  assert.deepEqual(direct.map(item => item.label), ['orders']);
  assert.equal(f.tree.findActiveTable(f.schema, { name: 'orders' }).label, 'orders');
  const parts = () => f.tree.getChildren(direct[0]).map(item => [item.label, item.description]);
  assert.deepEqual(parts(), [['columns', '1'], ['keys', '1']]);
  assert.equal(f.tree.findColumn(direct[0], 'id').description, 'INT');
  options.showEmptyGroups = true;
  assert.deepEqual(parts(), [['columns', '1'], ['keys', '1'], ['foreign keys', undefined], ['indexes', undefined], ['checks', undefined], ['triggers', undefined]]);
  options.showEmptyGroups = false;
  options.objectElements = false;
  assert.deepEqual(parts(), [['id', 'INT'], ['PRIMARY', '(id)']]);
  options.objectElements = true;
  options.elementsUnderSchema = true;
  assert.deepEqual(parts(), [['columns', '1']]);
  assert.deepEqual((await groups()).slice(1).map(item => item.label), ['keys', 'foreign keys', 'indexes', 'checks', 'triggers']);
  options.elementsUnderSchema = false;
  options.commentsInsteadOfDetails = true;
  const withComments = await groups();
  assert.equal(withComments[0].description, 'Order records');
  assert.equal(f.tree.findColumn(withComments[0], 'id').description, 'Order key');
  options.schemaRefreshTime = true;
  assert.equal(f.tree.schemaItem(f.saved).description,
    `Refreshed ${new Date('2026-12-06T09:00:00Z').toLocaleString()}`);
  f.state.metadata.loadedAt = 'invalid timestamp';
  assert.equal(f.tree.schemaItem(f.saved).description, undefined);
  delete f.state.metadata.loadedAt;
  assert.equal(f.tree.schemaItem(f.saved).description, undefined);
  f.tree.dispose();
});

test('Explorer shows Run Function and Run Procedure only on current routine rows', async () => {
  const f = fixture({ desktop: true });
  const catalog = { selection: () => ({ schemas: ['app'] }), onDidChange: () => ({ dispose() {} }),
    async visibleSchemas() { return { names: ['app'], kinds: [{ kind: 'function' }, { kind: 'procedure' }] }; },
    async list(schema, kind) {
      assert.equal(schema, 'app');
      return { items: [{ schema, kind, name: kind === 'function' ? 'calculate_total' : 'rebuild_totals' }], next: '' };
    } };
  f.tree.attachSchemaCatalog(catalog);
  f.tree.getChildren(f.schema);
  await new Promise(resolve => setImmediate(resolve));
  const routineGroup = f.tree.getChildren(f.schema).find(item => item.objectKind === 'routine');
  const rows = await f.tree.getChildren(routineGroup);
  const functionRow = rows.find(item => item.object?.kind === 'function');
  const procedureRow = rows.find(item => item.object?.kind === 'procedure');
  assert.ok(functionRow && procedureRow, JSON.stringify(rows.map(item => item.label)));
  assert.equal(functionRow.contextValue, 'rocketbrain.catalogFunction');
  assert.equal(procedureRow.contextValue, 'rocketbrain.catalogProcedure');
  const actions = createDatabaseExplorerActions(f.vscode, {
    database: f.database, dbConnections: f.dbConnections, schemaCatalog: catalog
  });
  await actions.runFunction(functionRow);
  await actions.runProcedure(procedureRow);
  assert.deepEqual(f.calls.map(call => call[0]),
    ['rocketbrain.db.executeRoutineFromExplorer', 'rocketbrain.db.executeRoutineFromExplorer']);
  assert.equal(f.calls[0][1].name, 'calculate_total');
  await assert.rejects(actions.runFunction(procedureRow), /current function/);
  f.state.epoch++;
  await assert.rejects(actions.runFunction(functionRow), /no longer shown|changed/);
  const menus = manifest.contributes.menus['view/item/context'];
  assert.ok(menus.some(item => item.command === commands.runFunction &&
    item.when.includes('viewItem == rocketbrain.catalogFunction')));
  assert.ok(menus.some(item => item.command === commands.runProcedure &&
    item.when.includes('viewItem == rocketbrain.catalogProcedure')));
});

test('All Namespaces shows gray uninspected schemas below the source and Refresh targets the focused node', async () => {
  const options = {}, f = fixture({ desktop: true, options });
  let changed, truncated = false;
  const introspected = [];
  const catalog = {
    selection: () => ({ schemas: ['app'] }),
    onDidChange(handler) { changed = handler; return { dispose() {} }; },
    currentOffer: () => ({ connection: f.state.tableLayoutConnection, epoch: f.state.epoch,
      database: f.state.metadata.database, generation: 1 }),
    async visibleSchemas() { return { names: ['app', 'audit', 'reporting'], kinds: [], truncated }; },
    async introspectSchema(item) { introspected.push(item.schemaName); }
  };
  f.tree.attachSchemaCatalog(catalog);
  const source = f.tree.getChildren({ kind: 'group', group: '' })[0];
  assert.deepEqual(f.tree.getChildren(source).map(item => item.kind), ['schema']);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.tree.getChildren({ kind: 'group', group: '' })[0].description, '1 of 3');
  options.allNamespaces = true;
  truncated = true;
  changed();
  f.tree.getChildren(source);
  await new Promise(resolve => setImmediate(resolve));
  const children = f.tree.getChildren(source);
  assert.deepEqual(children.map(item => item.kind),
    ['schema', 'uninspectedSchema', 'uninspectedSchema', 'moreNamespaces']);
  const gray = children[1];
  assert.equal(gray.label, 'audit');
  assert.equal(gray.contextValue, 'rocketbrain.uninspectedSchema');
  assert.equal(gray.iconPath.color.id, 'disabledForeground');
  assert.equal(gray.collapsibleState, f.vscode.TreeItemCollapsibleState.None);
  assert.equal(f.tree.getParent(gray), source);
  assert.equal(children[3].command.command, 'rocketbrain.schemaCatalog.loadMoreNamespaces');
  f.database.selectedDatabaseExplorerItem = () => gray;
  const actions = createDatabaseExplorerActions(f.vscode,
    { database: f.database, dbConnections: f.dbConnections, schemaCatalog: catalog });
  await actions.refresh();
  assert.deepEqual(introspected, ['audit']);
  assert.deepEqual(f.calls, []);
  await actions.refresh(f.schema);
  await actions.refresh(f.tableNode);
  assert.deepEqual(f.calls.map(call => call[0]),
    ['rocketbrain.db.refreshIncrementalMetadata', 'rocketbrain.db.refreshObjectMetadata']);
  f.row.revision++;
  await assert.rejects(actions.refresh(gray), /data source changed/);
  f.row.revision--;
  f.state.epoch++;
  await assert.rejects(actions.refresh(gray), /no longer shown/);
  f.state.epoch--;
  options.allNamespaces = false;
  changed();
  f.tree.getChildren(source);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(f.tree.getChildren(source).map(item => item.kind), ['schema']);
  options.allNamespaces = true;
  changed();
  f.state.offlineMetadata = { catalog: {} };
  assert.deepEqual(f.tree.getChildren(source).map(item => item.kind), ['schema']);
  await assert.rejects(actions.refresh(gray), /no longer shown/);
  assert.ok(manifest.contributes.menus['view/title'].some(item =>
    item.command === commands.refresh && item.when.includes('view == rocketbrain.databases') &&
    item.when.includes('rocketbrain.mysqlConnected')));
  assert.ok(manifest.contributes.menus['view/title'].some(item =>
    item.command === 'rocketbrain.schemaCatalog.viewOptions' && item.when === 'view == rocketbrain.databases'));
  f.tree.dispose();
});

test('Desktop Explorer keeps ungrouped sources at root while preserving grouped sources and session actions', async () => {
  const source = (id, name, group = '') => ({ id, revision: 4, profile: {
    id, name, group, color: 'none', host: '127.0.0.1', port: 3306, user: 'dev',
    database: 'app', tls: { mode: 'disabled' }
  } });
  const profiles = [source('alpha', 'Alpha'), source('beta', 'Beta'), source('team', 'Team source', 'Team')];
  const sessions = [{ id: 'console-beta-1', profileId: 'beta', connected: false, needsReconnect: true,
    openEditors: 0, linkedEditors: 0 }];
  let active = profiles[1].profile;
  const state = { desktop: true, mysql: true, sampleData: false, profile: active, label: 'Live source',
    tableLayoutConnection: 'connection-1', epoch: 7, metadata: { database: 'app' }, schema: [] };
  const vscode = { EventEmitter, TreeItem, ThemeIcon, TreeItemCollapsibleState: {
    None: 0, Collapsed: 1, Expanded: 2
  } };
  const connectionTree = createProfileTree(vscode, {
    changes: () => ({ dispose() {} }), listProfiles: () => profiles,
    activeProfile: () => active, listSessions: () => sessions
  });
  const tree = new SchemaTree(state, vscode);
  tree.attachConnectionTree(connectionTree);
  tree.attachSchemaCatalog({ selection: () => ({ schemas: ['app'] }),
    onDidChange: () => ({ dispose() {} }),
    async visibleSchemas() { return { names: ['app', 'audit', 'reporting'], kinds: [] }; } });
  const root = tree.getChildren();
  assert.deepEqual(root.map(item => [item.kind, item.label]),
    [['profile', 'Alpha'], ['profile', 'Beta'], ['group', 'Team']]);
  assert.deepEqual(root.slice(0, 2).map(item => item.id), ['profile:alpha', 'profile:beta']);
  assert.equal(root[1].contextValue, 'rocketbrain.connectionProfileActive');
  assert.equal(tree.getParent(root[1]), undefined);
  assert.equal(root[1].description, '1 of ?');
  assert.equal(root[1].command, undefined);
  assert.equal(root[0].contextValue, 'rocketbrain.connectionProfile');
  assert.equal(root[0].command.command, 'rocketbrain.connections.connect');
  // As in DataGrip, a single click only selects the row; the Explorer keeps Connect for the double-click.
  const shown = tree.getTreeItem(root[0]);
  assert.equal(shown.command, undefined);
  assert.deepEqual(shown.connectCommand, { command: 'rocketbrain.connections.connect', title: 'Connect', arguments: [{ profileId: 'alpha' }] });
  assert.equal(tree.getTreeItem(root[1]).connectCommand, undefined, 'a connected source has nothing to connect');
  await new Promise(resolve => setImmediate(resolve));
  const current = tree.getChildren();
  assert.equal(current[1].id, root[1].id);
  assert.equal(current[1].description, '1 of 3');
  const children = tree.getChildren(current[1]);
  assert.deepEqual(children.map(item => item.kind), ['schema', 'session']);
  assert.equal(tree.getParent(children[0]), current[1]);
  assert.equal(tree.getParent(children[1]), current[1]);
  assert.match(children[1].description, /Reconnect required/);
  assert.equal(children[1].command.command, 'rocketbrain.connections.revealSession');
  assert.deepEqual(children[1].command.arguments, [{ profileId: 'beta', sessionId: 'console-beta-1' }]);
  const grouped = tree.getChildren(current[2]);
  assert.deepEqual(grouped.map(item => item.id), ['profile:team']);
  assert.equal(tree.getParent(grouped[0]), current[2]);
  sessions.length = 0;
  const activeWithoutSession = tree.getChildren()[1];
  assert.equal(activeWithoutSession.contextValue, 'rocketbrain.connectionProfileActive');
  assert.equal(activeWithoutSession.command, undefined);
  active = null;
  state.mysql = false;
  state.profile = null;
  const disconnected = tree.getChildren();
  assert.deepEqual(disconnected.map(item => item.label), ['Alpha', 'Beta', 'Team']);
  assert.deepEqual(disconnected[1].command, { command: 'rocketbrain.connections.connect', title: 'Connect',
    arguments: [{ profileId: 'beta' }] });
  assert.equal(disconnected[1].id, current[1].id);
  const extensionTree = new SchemaTree({ ...state, desktop: false }, vscode);
  extensionTree.attachConnectionTree(connectionTree);
  assert.deepEqual(extensionTree.getChildren().map(item => item.label), ['Connections', 'Team']);
  extensionTree.dispose();
  tree.dispose();
});

test('database object navigation finds the active schema after a source moves to the Explorer root', () => {
  const desktop = fixture({ desktop: true });
  const root = activeDatabaseTreeSchema(desktop.tree, desktop.state);
  assert.equal(root.source.id, 'profile:saved');
  assert.equal(desktop.tree.getParent(root.source), undefined);
  assert.equal(root.schema.schemaName, 'app');
  assert.equal(desktop.tree.getParent(root.schema), root.source);
  desktop.tree.dispose();
  const extension = fixture();
  const grouped = activeDatabaseTreeSchema(extension.tree, extension.state);
  assert.equal(grouped.source.id, 'profile:saved');
  assert.equal(grouped.schema.schemaName, 'app');
  extension.tree.dispose();
});

test('Confirm Drop is reached from Object Actions or Delete and never executes on Cancel or Open in console', async () => {
  const f = fixture({ desktop: true });
  const submenu = manifest.contributes.menus['view/item/context'].find(item =>
    item.submenu === 'rocketbrain.db.explorer.objectActionsMenu');
  assert.ok(submenu.when.includes('viewItem == rocketbrain.table'));
  assert.ok(submenu.when.includes('viewItem == rocketbrain.view'));
  assert.equal(manifest.contributes.menus['rocketbrain.db.explorer.objectActionsMenu'][0].command, commands.drop);
  assert.ok(manifest.contributes.keybindings.some(binding => binding.command === commands.drop &&
    binding.key === 'delete' && binding.when.includes('rocketbrain.databaseDroppableSelected')));
  let response = { action: 'cancel' }, applied = 0, edits = [];
  const uri = { toString: () => 'file:///console.sql' };
  f.vscode.Position = class { constructor(line, column) { this.line = line; this.column = column; } };
  f.vscode.workspace.openTextDocument = async () => ({ getText: () => '' });
  f.vscode.window.showTextDocument = async () => ({ async edit(action) {
    action({ insert(_position, sql) { edits.push(sql); } }); return true;
  } });
  f.vscode.commands.executeCommand = async (command, ...args) => {
    f.calls.push([command, ...args]);
    if (command === 'rocketbrain.desktop.confirmDropDialog') return response;
    if (command === 'rocketbrain.db.files.newConsole') return uri;
  };
  f.database.applyCatalogDrop = async request => { applied++; request.assertSource(); return { state: 'applied' }; };
  assert.deepEqual(await f.actions.drop(f.tableNode), { state: 'cancelled' });
  assert.equal(applied, 0);
  const request = f.calls.find(call => call[0] === 'rocketbrain.desktop.confirmDropDialog')[1];
  assert.deepEqual({ schema: request.schema, name: request.name, kind: request.kind, sql: request.sql },
    { schema: 'app', name: 'orders', kind: 'table', sql: 'DROP TABLE `orders`;' });
  response = { action: 'console', sql: 'DROP TABLE IF EXISTS `app`.`orders`;' };
  assert.equal((await f.actions.drop(f.tableNode)).executedSql, false);
  assert.deepEqual(edits, ['DROP TABLE IF EXISTS `app`.`orders`;\n']);
  assert.equal(applied, 0);
  response = { action: 'ok', sql: 'DROP TABLE `other`;' };
  await assert.rejects(() => f.actions.drop(f.tableNode), /only the selected/);
  assert.equal(applied, 0);
  response = { action: 'ok', sql: 'DROP TABLE `orders`;' };
  f.state.epoch++;
  await assert.rejects(() => f.actions.drop(f.tableNode), /changed/);
  assert.equal(applied, 0);
});

test('multi-selected MySQL table and view share one guarded Confirm Drop review', async () => {
  const f = fixture({ desktop: true });
  f.state.schema.push({ name: 'orders_view', kind: 'view', columns: [], indexes: [] });
  const viewGroup = f.tree.getChildren(f.schema).find(node => node.objectKind === 'view');
  const viewNode = f.tree.getChildren(viewGroup)[0];
  const nodes = [f.tableNode, viewNode];
  let selected = nodes, response = { action: 'cancel' }, applied = 0, inserted, changeSelectionOnDialog = false;
  const uri = { toString: () => 'file:///batch-console.sql' };
  f.database.selectedDatabaseExplorerItems = () => selected;
  f.vscode.Position = class { constructor(line, character) { this.line = line; this.character = character; } };
  f.vscode.workspace.openTextDocument = async () => ({ getText: () => '' });
  f.vscode.window.showTextDocument = async () => ({ async edit(action) {
    action({ insert(_position, sql) { inserted = sql; } }); return true;
  } });
  f.vscode.window.showInformationMessage = async () => {};
  f.vscode.commands.executeCommand = async (command, ...args) => {
    f.calls.push([command, ...args]);
    if (command === 'rocketbrain.desktop.confirmDropDialog') {
      if (changeSelectionOnDialog) selected = [f.tableNode];
      return response;
    }
    if (command === 'rocketbrain.db.files.newConsole') return uri;
  };
  f.database.applyCatalogDropBatch = async request => {
    applied++; request.assertSource();
    assert.deepEqual(request.targets.map(target => target.name), ['orders', 'orders_view']);
    return { state: 'applied' };
  };
  assert.equal((await f.actions.drop(f.tableNode)).state, 'cancelled');
  const request = f.calls.find(call => call[0] === 'rocketbrain.desktop.confirmDropDialog')[1];
  assert.deepEqual(request.targets.map(target => target.kind), ['table', 'view']);
  assert.equal(request.sql, 'DROP TABLE `orders`;\nDROP VIEW `orders_view`;');
  assert.equal(applied, 0);
  response = { action: 'console', sql: request.sql };
  assert.equal((await f.actions.drop(f.tableNode)).executedSql, false);
  assert.equal(inserted, request.sql + '\n');
  assert.equal(applied, 0);
  response = { action: 'ok', sql: 'DROP TABLE `orders`;\nDROP VIEW `wrong`;' };
  await assert.rejects(() => f.actions.drop(f.tableNode), /selected table or view/);
  assert.equal(applied, 0);
  response = { action: 'ok', sql: request.sql };
  changeSelectionOnDialog = true;
  await assert.rejects(() => f.actions.drop(f.tableNode), /selection changed/);
  assert.equal(applied, 0);
  changeSelectionOnDialog = false;
  selected = nodes;
  assert.equal((await f.actions.drop(f.tableNode)).state, 'applied');
  assert.equal(applied, 1);
});

function menuMatchesNode(item, contextValue) {
  const selectors = [...(item.when || '').matchAll(/viewItem (?:== ([\w.]+)|=~ \/([^/]+)\/)/g)];
  return selectors.some(([, exact, pattern]) => exact === contextValue ||
    (pattern && new RegExp(pattern).test(contextValue)));
}

test('Refresh connects a data source that is not connected, as in DataGrip', async () => {
  const f = fixture();
  await f.actions.refresh(f.saved);
  f.state.mysql = false;
  await f.actions.refresh(f.saved);
  f.state.mysql = true; f.state.profile.id = 'other';
  await f.actions.refresh(f.saved);
  await f.actions.refresh({ kind: 'h2-profile', connectCommand: { command: 'rocketbrain.h2.connect', title: 'Connect', arguments: ['one'] } });
  assert.deepEqual(f.calls.map(call => call[0]), ['rocketbrain.db.refreshIncrementalMetadata', 'rocketbrain.connections.connect', 'rocketbrain.connections.connect', 'rocketbrain.h2.connect']);
  assert.equal(f.calls[1][1], f.saved);
  assert.equal(f.calls[3][1], 'one');
});

test('keyboard DDL and force refresh resolve the active Explorer node and retain its source guard', async () => {
  const f = fixture();
  f.database.selectedDatabaseExplorerItem = () => f.tableNode;
  await f.actions.copyDdl();
  await f.actions.ddlToConsole();
  await f.actions.forceRefresh();
  assert.deepEqual(f.calls.map(call => call[0]), [
    'rocketbrain.schema.copyDdl', 'rocketbrain.schema.ddlToConsole',
    'rocketbrain.db.forceRefreshMetadata']);
  const target = f.calls[0][1];
  assert.equal(target.item, f.tableNode);
  assert.equal(target.profileId, 'saved');
  target.assertSource();
  f.state.epoch++;
  assert.throws(() => target.assertSource(), /changed|disconnected/);
  assert.throws(() => f.actions.copyDdl(), /changed|disconnected/);
  f.tree.dispose();
});

test('Explorer selects table without opening an editor and retains the exact table identity', () => {
  const f = fixture();
  assert.deepEqual(f.tree.getChildren().map(item => item.kind), ['group']);
  assert.equal(f.tree.getChildren(f.saved)[0].kind, 'schema');
  assert.equal(f.tree.getParent(f.schema), f.saved);
  assert.equal(f.tree.getParent(f.tableNode), f.schema);
  assert.equal(f.tree.getParent(f.tree.getParent(f.column)), f.tableNode);
  assert.equal(f.tree.getParent(f.column).label, 'columns');
  assert.equal(f.schema.contextValue, 'rocketbrain.schema');
  assert.equal(f.column.contextValue, 'rocketbrain.tableColumn');
  assert.equal(f.tableNode.command, undefined);
  assert.equal(f.tableNode.catalogEpoch, 7);
  assert.equal(f.tableNode.catalogDatabase, 'app');
  assert.equal(f.tableNode.catalogProfileRevision, 3);
  f.tree.dispose();
});

test('empty desktop Database Explorer groups observed quick entries without inventing unsupported connections', () => {
  const vscode = { EventEmitter, TreeItem, ThemeIcon,
    TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 } };
  const state = { desktop: true, mysql: false, sampleData: false, profile: null };
  const tree = new SchemaTree(state, vscode);
  const quick = tree.getChildren();
  assert.deepEqual(quick.map(item => item.label),
    ['Create Data Source', 'PostgreSQL', 'MySQL', 'Microsoft SQL Server', 'All Data Sources',
      'Connect to Cloud Provider', 'Google Cloud', 'AWS', 'Azure Cloud Explorer',
      'Explore Demo Databases', 'Demo PostgreSQL', 'Demo MySQL', 'Demo SQLite']);
  assert.deepEqual(quick[1].command,
    { command: 'rocketbrain.desktop.dataSourcesDialog', title: 'PostgreSQL', arguments: [{ engine: 'PostgreSQL' }] });
  assert.deepEqual(quick[3].command,
    { command: 'rocketbrain.desktop.dataSourcesDialog', title: 'Microsoft SQL Server',
      arguments: [{ engine: 'Microsoft SQL Server' }] });
  assert.equal(quick[3].description, undefined);
  assert.equal(quick[4].command.command, 'rocketbrain.desktop.allDataSourcesMenu');
  assert.deepEqual(quick.at(-1).command,
    { command: 'rocketbrain.connections.demoSqlite', title: 'Demo SQLite' });
  for (const name of ['Demo PostgreSQL', 'Demo MySQL']) {
    const item = quick.find(entry => entry.label === name);
    assert.equal(item.command, undefined, name + ' must not claim one-click provisioning');
    assert.equal(item.contextValue, 'rocketbrain.quickSourceUnavailable');
    assert.match(item.tooltip, /not bundled/);
  }
  for (const item of quick.filter(item => item.kind === 'quickSource' && item.description === 'Unavailable')) {
    assert.equal(item.command, undefined);
    assert.match(item.tooltip, /not implemented|not bundled|no central data source adapter/);
  }
  assert.equal(new Set(quick.map(item => item.id)).size, quick.length);
  tree.attachConnectionTree({ onDidChangeTreeData: () => ({ dispose() {} }), getChildren: () => [{ kind: 'group' }] });
  assert.deepEqual(tree.getChildren().map(item => item.kind), ['group']);
  tree.dispose();
});

test('desktop quick-start presentation follows the actual empty Explorer state', () => {
  const contexts = [];
  const vscode = { EventEmitter, TreeItem, ThemeIcon,
    TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
    commands: { async executeCommand(...args) { contexts.push(args); } } };
  const state = { desktop: true, mysql: false, sampleData: false, profile: null };
  const tree = new SchemaTree(state, vscode);
  assert.equal(tree.getChildren()[0].label, 'Create Data Source');
  assert.deepEqual(contexts, [['setContext', 'rocketbrain.databaseQuickStart', true]]);
  tree.getChildren();
  assert.equal(contexts.length, 1, 'a tree refresh must not repeat the same context change');
  tree.attachConnectionTree({ onDidChangeTreeData: () => ({ dispose() {} }),
    getChildren: () => [{ kind: 'group', group: 'Saved' }] });
  assert.equal(tree.getChildren()[0].kind, 'group');
  assert.deepEqual(contexts.at(-1), ['setContext', 'rocketbrain.databaseQuickStart', false]);
  tree.dispose();
});

test('a saved DuckDB source replaces empty Explorer quick actions', () => {
  const contexts = [];
  const vscode = { EventEmitter, TreeItem, ThemeIcon,
    TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
    commands: { async executeCommand(...args) { contexts.push(args); } } };
  const tree = new SchemaTree({ desktop: true, mysql: false, sampleData: false }, vscode);
  assert.equal(tree.getChildren()[0].kind, 'quickSourceHeading');
  const source = { id: 'duckdb-profile:local', kind: 'duckdb-profile', label: 'Local analytics' };
  tree.attachDuckDbSource({ getChildren: () => [source] });
  assert.deepEqual(tree.getChildren(), [source]);
  assert.deepEqual(contexts.at(-1), ['setContext', 'rocketbrain.databaseQuickStart', false]);
  tree.attachConnectionTree({ onDidChangeTreeData: () => ({ dispose() {} }),
    getChildren: () => [{ ...source }] });
  assert.deepEqual(tree.getChildren(), [source], 'a source also listed by the profile tree appears only once');
  tree.dispose();
});

test('Explorer keeps unsaved source and SQLite demo tree behavior', () => {
  const f = fixture();
  f.state.profile = null;
  const root = f.tree.getChildren().find(item => item.kind === 'database');
  assert.equal(f.tree.getChildren(root)[0].kind, 'schema');
  f.state.mysql = false;
  f.state.sampleData = true;
  f.state.schema = [structuredClone(table)];
  const demo = f.tree.getChildren().find(item => item.kind === 'database');
  assert.equal(f.tree.getChildren(demo)[0].kind, 'table');
  f.tree.dispose();
});

test('Explorer projects selected schemas and paged object kinds into the same data-source tree', async () => {
  const f = fixture();
  let selected = ['app', 'audit'];
  const catalog = { selection: () => ({ schemas: selected }),
    onDidChange: () => ({ dispose() {} }),
    async visibleSchemas() { return { names: ['app', 'audit', 'reporting'],
      kinds: [{ kind: 'table', label: 'Tables' }, { kind: 'view', label: 'Views' }] }; },
    async list(schema, kind, after) {
      assert.equal(schema, 'audit');
      if (kind === 'view') return { items: [{ schema, kind, name: 'recent' }], next: '' };
      return after ? { items: [{ schema, kind, name: 'events_archive' }], next: '' } :
        { items: [{ schema, kind, name: 'events' }], next: 'page-2' };
    } };
  f.tree.attachSchemaCatalog(catalog);
  const children = f.tree.getChildren(f.saved);
  assert.deepEqual(children.map(item => item.kind), ['schemaSelector', 'schema', 'catalogSchema']);
  assert.equal(children[0].command.command, 'rocketbrain.schemaCatalog.select');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(f.tree.getChildren(f.saved)[0].description, '2 of 3 shown');
  const audit = children[2];
  assert.equal(audit.schemaName, 'audit');
  const groups = await f.tree.getChildren(audit);
  assert.deepEqual(groups.map(item => [item.label, item.description]), [['tables', '1+'], ['views', '1']]);
  const first = await f.tree.getChildren(groups[0]);
  assert.deepEqual(first.map(item => item.label), ['events', 'More…']);
  assert.deepEqual((await f.tree.getChildren(first[1])).map(item => item.label), ['events_archive']);
  assert.equal(first[0].command.command, commands.goToDdl);
  assert.equal(first[0].command.arguments[0], first[0]);
  selected = ['app'];
  assert.deepEqual(await f.tree.getChildren(audit), []);
  f.tree.dispose();
});

test('Explorer routes selected external schema inspection and rejects stale catalog nodes', async () => {
  const f = fixture();
  let selected = ['app', 'audit'];
  const opened = [];
  const catalog = { selection: () => ({ schemas: selected }),
    onDidChange: () => ({ dispose() {} }),
    async visibleSchemas() { return { names: ['app', 'audit'], kinds: [{ kind: 'table', label: 'Tables' }] }; },
    async list(schema, kind) { return { items: [{ schema, kind, name: 'events' }], next: '' }; },
    async open(object) { opened.push(object); return object; } };
  f.tree.attachSchemaCatalog(catalog);
  const audit = f.tree.getChildren(f.saved).find(item => item.kind === 'catalogSchema');
  const [kind] = await f.tree.getChildren(audit);
  const [object] = await f.tree.getChildren(kind);
  const actions = createDatabaseExplorerActions(f.vscode,
    { database: f.database, dbConnections: f.dbConnections, schemaCatalog: catalog });
  await actions.selectSchema(f.saved);
  await actions.refresh(audit);
  await actions.goToDdl(object);
  await actions.copyReference(audit);
  await actions.copyReference(object);
  assert.deepEqual(f.calls.map(call => call[0]), [
    'rocketbrain.schemaCatalog.select', 'rocketbrain.schemaCatalog.refresh', 'clipboard', 'clipboard'
  ]);
  assert.deepEqual(opened, [{ schema: 'audit', kind: 'table', name: 'events' }]);
  assert.equal(f.calls[2][1], '`audit`');
  assert.equal(f.calls[3][1], '`audit`.`events`');
  selected = ['app'];
  await assert.rejects(actions.copyReference(object), /no longer shown/);
  f.state.epoch++;
  await assert.rejects(actions.goToDdl(object), /no longer shown/);
  f.tree.dispose();
});

test('Explorer routes each supported action to the selected node and preserves review flows', async () => {
  const f = fixture();
  await f.actions.newConsole(f.saved);
  await f.actions.refresh(f.schema);
  await f.actions.refresh(f.tableNode);
  await f.actions.editData(f.tableNode);
  await f.actions.goToDdl(f.column);
  await f.actions.newTable(f.schema);
  await f.actions.modifyTable(f.tableNode);
  await f.actions.rename(f.column);
  await f.actions.importData(f.tableNode);
  await f.actions.copyReference(f.column);
  assert.deepEqual(f.calls.map(item => item[0]), [
    'rocketbrain.db.files.newConsole', 'rocketbrain.db.refreshIncrementalMetadata',
    'rocketbrain.db.refreshObjectMetadata', 'rocketbrain.openTable',
    'rocketbrain.db.openObjectSource', 'rocketbrain.schema.createTable',
    'rocketbrain.schema.editTable', 'rocketbrain.schema.renameColumn',
    'rocketbrain.import.stream', 'clipboard'
  ]);
  assert.deepEqual(f.calls[0][1], { profileId: 'saved' });
  assert.equal(f.calls[3][1], f.tableNode);
  assert.equal(f.calls[7][1].column, 'id');
  f.calls[7][1].assertSource();
  assert.deepEqual(f.calls[8][1], { table: 'orders', connectionEpoch: 7 });
  assert.equal(f.calls[9][1], '`app`.`orders`.`id`');
});

test('Explorer New opens node-specific reviewed designer drafts and blocks an existing primary key', async () => {
  const f = fixture();
  await f.actions.newColumn(f.tableNode);
  await f.actions.newIndex(f.column);
  await f.actions.newForeignKey(f.tableNode);
  assert.deepEqual(f.calls.map(call => [call[0], call[1].seedNew, call[1].seedColumn]), [
    ['rocketbrain.schema.editTable', 'column', undefined],
    ['rocketbrain.schema.editTable', 'index', 'id'],
    ['rocketbrain.schema.editTable', 'foreignKey', undefined]
  ]);
  f.calls[0][1].assertSource();
  f.state.epoch++;
  assert.throws(() => f.calls[1][1].assertSource(), /changed/);
  f.state.epoch--;
  await assert.rejects(f.actions.newPrimaryKey(f.tableNode), /already has a primary key/);
  await assert.rejects(f.actions.newColumn(f.column), /correct Database Explorer node/);
  await assert.rejects(f.actions.newForeignKey(f.column), /correct Database Explorer node/);
  await assert.rejects(f.actions.newIndex(f.schema), /correct Database Explorer node/);
});

test('Explorer Create entries route active MySQL source and schema through reviewed SQL and server verification', async () => {
  const f = fixture({ desktop: true });
  const selected = ['app', 'audit'];
  const selection = { selection: () => ({ schemas: [...selected] }),
    async select(schemas) { selected.splice(0, selected.length, ...schemas); return schemas; } };
  const applied = [];
  f.database.applyCatalogCreate = async request => { applied.push(request); return { state: 'applied' }; };
  const execute = f.vscode.commands.executeCommand;
  f.vscode.commands.executeCommand = async (command, ...args) => {
    if (command === 'rocketbrain.desktop.createDatabaseObjectDialog') {
      const kind = args[0].kind;
      const name = kind === 'view' ? 'new_view' : kind === 'schema' ? 'new_schema' : 'new_database';
      const sql = kind === 'view' ? `CREATE VIEW \`app\`.\`${name}\` AS SELECT id FROM orders` :
        `CREATE ${kind.toUpperCase()} \`${name}\`;`;
      return { action: 'ok', name, sql };
    }
    return execute(command, ...args);
  };
  const actions = createDatabaseExplorerActions(f.vscode, {
    database: f.database, dbConnections: f.dbConnections, schemaCatalog: selection
  });
  f.tree.attachSchemaCatalog(selection);
  const shownSchema = f.tree.getChildren(f.saved).find(item => item.kind === 'catalogSchema');
  assert.equal(shownSchema.schemaName, 'audit');
  await actions.newDatabase(f.saved);
  await actions.newSchema(f.saved);
  await actions.newSchema(f.schema);
  await actions.newSchema(shownSchema);
  await actions.newView(f.schema);
  assert.deepEqual(applied.map(request => request.kind), ['database', 'schema', 'schema', 'schema', 'view']);
  assert.deepEqual(selected, ['app', 'audit', 'new_database', 'new_schema']);
  assert.equal(applied[4].schema, 'app');
  applied[4].assertSource();
  f.state.epoch++;
  assert.throws(() => applied[4].assertSource(), /changed/);
  assert.ok(manifest.contributes.menus['rocketbrain.db.explorer.newObjectMenu'].some(item =>
    item.command === commands.newView && item.when.includes('viewItem == rocketbrain.schema')));
  assert.ok(manifest.contributes.menus['view/item/context'].some(item =>
    item.submenu === 'rocketbrain.db.explorer.newObjectMenu' &&
    item.when.includes('viewItem == rocketbrain.connectionProfileActive')));
});

test('Explorer Create rejects read-only, stale, unsupported and mismatched SQL before applying DDL', async () => {
  const f = fixture({ desktop: true });
  let writes = 0;
  f.database.applyCatalogCreate = async () => { writes++; };
  f.state.profile.writeProtection.connectionReadOnly = true;
  await assert.rejects(f.actions.newDatabase(f.saved), /read only/);
  f.state.profile.writeProtection.connectionReadOnly = false;
  f.row.profile.provider = 'postgresql';
  await assert.rejects(f.actions.newSchema(f.saved), /MySQL or MariaDB/);
  f.row.profile.provider = 'mysql';
  f.vscode.commands.executeCommand = async () => ({ action: 'ok', name: 'chosen', sql: 'CREATE DATABASE `other`;' });
  await assert.rejects(f.actions.newDatabase(f.saved), /selected name/);
  f.state.epoch++;
  await assert.rejects(f.actions.newView(f.schema), /changed/);
  assert.equal(writes, 0);
});

test('Explorer New toolbar and Alt+Insert route selected node, empty Explorer, and writable choices', async () => {
  const f = fixture({ withoutPrimaryKey: true });
  f.state.pickLabel = 'Primary Key';
  f.database.selectedDatabaseExplorerItem = () => f.tableNode;
  await f.actions.newObject();
  assert.ok(f.state.picks.some(item => item.label === 'Primary Key'));
  assert.equal(f.calls[0][1].seedNew, 'primaryKey');
  assert.equal(f.calls[0][1].seedColumn, undefined);
  f.state.pickLabel = 'Index';
  await f.actions.newObject(f.column);
  assert.deepEqual(f.state.picks.filter(item => ['Column', 'Index', 'Primary Key', 'Foreign Key'].includes(item.label))
    .map(item => item.label), ['Index']);
  assert.equal(f.calls[1][1].seedColumn, 'id');
  f.state.pickLabel = 'Table';
  await f.actions.newObject(f.schema);
  assert.equal(f.calls[2][0], 'rocketbrain.schema.createTable');
  f.calls[2][1].assertSource();
  f.state.profile.writeProtection.connectionReadOnly = true;
  await f.actions.newObject(f.tableNode);
  assert.ok(!f.state.picks.some(item => item.label === 'Column'));
  f.database.selectedDatabaseExplorerItem = () => undefined;
  f.state.pickLabel = 'Data Source';
  await f.actions.newObject();
  assert.equal(f.calls[3][0], 'rocketbrain.connections.add');
  f.database.selectedDatabaseExplorerItem = () => ({ kind: 'group' });
  await f.actions.newObject();
  assert.equal(f.calls[4][0], 'rocketbrain.connections.add');
});

test('Explorer New excludes read-only and view nodes while retaining their inspection actions', async () => {
  const f = fixture();
  f.state.profile.writeProtection.connectionReadOnly = true;
  const readOnlySchema = f.tree.getChildren(f.saved).find(item => item.kind === 'schema');
  const readOnlyTable = f.tree.getChildren(readOnlySchema)[0];
  const readOnlyColumn = f.tree.findColumn(readOnlyTable, 'id');
  assert.deepEqual([readOnlySchema.contextValue, readOnlyTable.contextValue, readOnlyColumn.contextValue],
    ['rocketbrain.schemaReadOnly', 'rocketbrain.tableReadOnly', 'rocketbrain.tableColumnReadOnly']);
  f.state.pickLabel = 'Column';
  f.database.selectedDatabaseExplorerItem = () => readOnlyTable;
  await f.actions.newObject();
  assert.ok(!f.state.picks.some(item => item.label === 'Column'));
  f.state.profile.writeProtection.connectionReadOnly = false;
  f.state.schema = [{ name: 'orders_view', kind: 'view', columns: [{ name: 'id', type: 'INT' }], indexes: [] }];
  const view = f.tree.getChildren(f.schema)[0];
  const viewColumn = f.tree.findColumn(view, 'id');
  assert.deepEqual([view.contextValue, viewColumn.contextValue], ['rocketbrain.view', 'rocketbrain.viewColumn']);
  await f.actions.newObject(view);
  assert.ok(!f.state.picks.some(item => item.label === 'Column'));
  const menus = manifest.contributes.menus['view/item/context'];
  const newMenu = menus.find(item => item.submenu === 'rocketbrain.db.explorer.newObjectMenu');
  for (const item of [readOnlySchema, readOnlyTable, readOnlyColumn, view, viewColumn]) {
    assert.ok(!menuMatchesNode(newMenu, item.contextValue), item.contextValue);
  }
  const commandMenus = command => menus.filter(item => item.command === command &&
    item.when?.includes('view == rocketbrain.databases'));
  for (const item of [readOnlyTable, view]) {
    assert.ok(commandMenus(commands.editData).some(menu => menuMatchesNode(menu, item.contextValue)));
    assert.ok(commandMenus(commands.copyReference).some(menu => menuMatchesNode(menu, item.contextValue)));
  }
  assert.ok(commandMenus(commands.goToDdl).some(menu => menuMatchesNode(menu, viewColumn.contextValue)));
  f.state.profile.writeProtection.connectionReadOnly = true;
  const readOnlyView = f.tree.getChildren(f.schema)[0];
  const readOnlyViewColumn = f.tree.findColumn(readOnlyView, 'id');
  assert.deepEqual([readOnlyView.contextValue, readOnlyViewColumn.contextValue],
    ['rocketbrain.viewReadOnly', 'rocketbrain.viewColumnReadOnly']);
  for (const item of [readOnlyView, readOnlyViewColumn]) {
    assert.ok(!menuMatchesNode(newMenu, item.contextValue));
  }
  assert.ok(commandMenus(commands.goToDdl).some(menu => menuMatchesNode(menu, readOnlyViewColumn.contextValue)));
  f.tree.dispose();
});

test('Explorer New on SQLite demo retains global source and driver choices', async () => {
  const f = fixture();
  f.state.mysql = false;
  f.state.sampleData = true;
  f.state.profile = null;
  const demo = f.tree.getChildren().find(item => item.kind === 'database');
  f.database.selectedDatabaseExplorerItem = () => demo;
  f.state.pickLabel = 'Data Source';
  await f.actions.newObject();
  assert.deepEqual(f.state.picks.map(item => item.label),
    ['Data Source', 'Import from Clipboard', 'Workspace Data Source', 'JDBC Driver']);
  assert.equal(f.calls[0][0], 'rocketbrain.connections.add');
  f.state.pickLabel = 'JDBC Driver';
  await f.actions.newObject();
  assert.equal(f.calls[1][0], 'rocketbrain.jdbc.addDriver');
  f.tree.dispose();
});

test('Explorer source management preserves the exact saved profile selection', async () => {
  const f = fixture();
  await f.actions.connectSource(f.saved);
  await f.actions.properties(f.saved);
  await f.actions.duplicateSource(f.saved);
  await f.actions.selectSchema(f.saved);
  await f.actions.disconnectSource(f.saved);
  await f.actions.removeSource(f.saved);
  assert.deepEqual(f.calls.map(item => item[0]), [
    'rocketbrain.connections.connect', 'rocketbrain.connections.edit',
    'rocketbrain.connections.duplicate', 'rocketbrain.connections.selectSchema',
    'rocketbrain.connections.disconnectSelectedSource', 'rocketbrain.connections.remove'
  ]);
  assert.ok(f.calls.every(item => item[1] === f.saved));
  await assert.rejects(f.actions.connectSource(f.schema), /correct Database Explorer node/);
});

test('Explorer title actions deactivate a selected source instead of only closing the generic connection', () => {
  const title = manifest.contributes.menus['view/title'].filter(entry =>
    entry.when?.includes('view == rocketbrain.databases') &&
    ['rocketbrain.connections.disconnect', 'rocketbrain.connections.disconnectSelectedSource'].includes(entry.command));
  assert.equal(title.length, 2);
  const selected = title.find(entry => entry.command === 'rocketbrain.connections.disconnectSelectedSource');
  const generic = title.find(entry => entry.command === 'rocketbrain.connections.disconnect');
  assert.match(selected.when, /rocketbrain\.connections\.sourceSelected/);
  assert.match(selected.when, /isWorkspaceTrusted/);
  assert.match(generic.when, /!rocketbrain\.connections\.sourceSelected/);
  assert.equal(selected.group, generic.group);
});

test('Database Explorer Delete removes only the focused saved source through its confirmation command', async () => {
  const bindings = manifest.contributes.keybindings.filter(binding => binding.key === 'delete' &&
    binding.when.includes('focusedView == rocketbrain.databases'));
  const remove = bindings.find(binding => binding.command === commands.removeSource);
  const drop = bindings.find(binding => binding.command === commands.drop);
  assert.ok(remove?.when.includes('rocketbrain.db.explorer.profileSelected'));
  assert.ok(remove?.when.includes('listFocus') && remove?.when.includes('!inputFocus'));
  assert.ok(!remove.when.includes('rocketbrain.mysqlConnected'));
  assert.ok(drop?.when.includes('rocketbrain.databaseDroppableSelected'));

  const f = fixture({ desktop: true });
  f.database.selectedDatabaseExplorerItem = () => f.saved;
  const context = { subscriptions: [] };
  registerDatabaseExplorerActions(context, f.vscode, { database: f.database, dbConnections: f.dbConnections });
  await f.registered.get(commands.removeSource)();
  assert.deepEqual(f.calls, [['rocketbrain.connections.remove', f.saved]]);
  f.state.mysql = false;
  await f.registered.get(commands.removeSource)();
  assert.deepEqual(f.calls[1], ['rocketbrain.connections.remove', f.saved]);
  f.state.mysql = true;
  f.database.selectedDatabaseExplorerItem = () => f.tableNode;
  await f.registered.get(commands.removeSource)();
  assert.match(f.errors.at(-1), /correct Database Explorer node/);
  assert.equal(f.calls.length, 2);
  context.subscriptions[0].dispose();
  f.tree.dispose();
});

test('Explorer diagram submenu and shortcuts route the focused table to editor or popup', async () => {
  const f = fixture();
  f.database.selectedDatabaseExplorerItem = () => f.tableNode;
  await f.actions.diagram();
  await f.actions.diagramPopup();
  assert.deepEqual(f.calls.map(call => call[0]), [
    'rocketbrain.schema.diagram', 'rocketbrain.schema.diagramPopup'
  ]);
  assert.ok(f.calls.every(call => call[1] === f.tableNode));
  f.state.epoch++;
  await assert.rejects(f.actions.diagramPopup(), /changed/);

  const parent = manifest.contributes.menus['view/item/context'].filter(item =>
    item.submenu === 'rocketbrain.db.explorer.diagramsMenu');
  assert.equal(parent.length, 1, 'Code OSS accepts each submenu only once per parent menu');
  assert.ok(parent.some(item => menuMatchesNode(item, f.tableNode.contextValue)));
  assert.ok(parent.some(item => menuMatchesNode(item, f.saved.contextValue)));
  assert.ok(parent.every(item => item.when.includes('!rocketbrain.offlineMetadataActive')));
  assert.deepEqual(manifest.contributes.menus['rocketbrain.db.explorer.diagramsMenu']
    .map(item => item.command), [commands.diagram, commands.diagramPopup]);
  for (const [command, key] of [[commands.diagram, 'ctrl+alt+shift+u'],
    [commands.diagramPopup, 'ctrl+alt+u']]) {
    assert.ok(manifest.contributes.keybindings.some(binding =>
      binding.command === command && binding.key === key &&
      binding.when.includes('focusedView == rocketbrain.databases') &&
      binding.when.includes('listFocus')));
  }
});

test('Explorer rejects stale source, switched connection, stale object, offline metadata, and untrusted workspace', async () => {
  const f = fixture();
  f.row.revision++;
  await assert.rejects(f.actions.newConsole(f.saved), /changed/);
  await assert.rejects(f.actions.refresh(f.schema), /changed/);
  f.row.revision--;
  f.state.epoch++;
  assert.deepEqual(f.tree.getChildren(f.schema), []);
  assert.deepEqual(f.tree.getChildren(f.tableNode), []);
  await assert.rejects(f.actions.editData(f.tableNode), /changed/);
  f.state.epoch--;
  f.state.schema[0].columns[0].type = 'BIGINT';
  await assert.rejects(f.actions.rename(f.column), /changed/);
  f.state.schema[0].columns[0].type = 'INT';
  f.state.offlineMetadata = { catalog: {} };
  assert.deepEqual(f.tree.getChildren(f.schema), []);
  await assert.rejects(f.actions.refresh(f.schema), /disconnected or changed/);
  f.state.offlineMetadata = null;
  f.vscode.workspace.isTrusted = false;
  await assert.rejects(f.actions.editData(f.tableNode), /Trust/);
  assert.equal(f.calls.length, 0);
});

test('Explorer permits read-only inspection but blocks table changes and import', async () => {
  const f = fixture();
  f.state.profile.writeProtection.connectionReadOnly = true;
  await f.actions.goToDdl(f.tableNode);
  await f.actions.copyReference(f.schema);
  await assert.rejects(f.actions.newTable(f.schema), /read only/);
  await assert.rejects(f.actions.rename(f.column), /read only/);
  await assert.rejects(f.actions.importData(f.tableNode), /read only/);
  assert.deepEqual(f.calls.map(item => item[0]), ['rocketbrain.db.openObjectSource', 'clipboard']);
});

test('Explorer registers explicit commands and reports incorrect target without opening a fallback picker', async () => {
  const f = fixture();
  const context = { subscriptions: [] };
  const disposable = registerDatabaseExplorerActions(context, f.vscode,
    { database: f.database, dbConnections: f.dbConnections });
  assert.equal(f.registered.size, Object.keys(commands).length);
  await f.registered.get(commands.rename)(f.schema);
  assert.match(f.errors[0], /correct Database Explorer node/);
  assert.equal(f.calls.length, 0);
  disposable.dispose();
  assert.equal(f.registered.size, 0);
});

test('Explorer manifest contributes each command at its supported node and removes table-level column rename', () => {
  const contributed = new Set(manifest.contributes.commands.map(item => item.command));
  const menus = manifest.contributes.menus['view/item/context'].filter(item =>
    item.when?.includes('view == rocketbrain.databases'));
  for (const command of Object.values(commands)) assert.ok(contributed.has(command), command);
  const placed = (command, node) => menus.some(item => item.command === command &&
    (item.when.includes('viewItem == ' + node) ||
      (node === 'rocketbrain.connectionProfile' && /connection(?:\|[^/]*)?\)?Profile\(\?:Active\)\?/u.test(item.when))));
  assert.ok(placed(commands.newConsole, 'rocketbrain.connectionProfile'));
  assert.ok(menus.some(item => item.command === commands.selectSchema && item.group === 'inline@3' &&
    item.when.includes('viewItem == rocketbrain.connectionProfileActive')));
  assert.ok(!menus.some(item => item.command === commands.connectSource), 'Refresh connects, as in the original');
  const newMenu = manifest.contributes.menus['rocketbrain.db.explorer.newObjectMenu'];
  assert.ok(menus.some(item => item.submenu === 'rocketbrain.db.explorer.newObjectMenu' &&
    item.when.includes('viewItem == rocketbrain.schema') && item.when.includes('viewItem == rocketbrain.table')));
  for (const command of [commands.newTable, commands.newColumn, commands.newIndex,
    commands.newPrimaryKey, commands.newForeignKey]) assert.ok(newMenu.some(item => item.command === command));
  assert.ok(manifest.contributes.menus['view/title'].some(item => item.command === commands.newObject &&
    item.when.includes('view == rocketbrain.databases')));
  assert.ok(!manifest.contributes.menus['view/title'].some(item => item.command === 'rocketbrain.connections.add' &&
    item.when.includes('view == rocketbrain.databases')),
    'the Explorer header has one New button; its empty-tree menu still offers Data Source');
  assert.ok(placed(commands.editData, 'rocketbrain.table'));
  assert.ok(placed(commands.goToDdl, 'rocketbrain.tableColumn'));
  assert.ok(placed(commands.rename, 'rocketbrain.tableColumn'));
  assert.ok(placed(commands.copyReference, 'rocketbrain.tableColumn'));
  for (const node of ['rocketbrain.catalogSchema', 'rocketbrain.catalogObject']) {
    assert.ok(placed(commands.refresh, node));
    assert.ok(placed(commands.copyReference, node));
  }
  assert.ok(placed(commands.goToDdl, 'rocketbrain.catalogObject'));
  assert.ok(!menus.some(item => item.command === 'rocketbrain.schema.renameColumn' &&
    item.when.includes('viewItem == rocketbrain.table')));
  assert.ok(!menus.some(item => item.command === 'rocketbrain.schema.editTable' &&
    item.when.includes('viewItem == rocketbrain.table')));
  for (const old of ['rocketbrain.connections.connect', 'rocketbrain.connections.edit',
    'rocketbrain.connections.remove', 'rocketbrain.connections.openDedicatedConsole']) {
    assert.ok(!menus.some(item => item.command === old &&
      item.when.includes('viewItem == rocketbrain.connectionProfile')), old);
  }
});
