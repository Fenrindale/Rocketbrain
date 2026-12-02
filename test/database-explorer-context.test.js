'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { SchemaTree } = require('../src/db/database-explorer-tree');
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
class ThemeIcon { constructor(id) { this.id = id; } }
const profile = { id: 'saved', name: 'Saved source', database: 'app', writeProtection: { connectionReadOnly: false } };
const table = { name: 'orders', kind: 'table', columns: [{ name: 'id', type: 'INT', primaryKey: true }] };

function fixture() {
  const calls = [], errors = [], registered = new Map();
  const row = { id: profile.id, revision: 3, profile: structuredClone(profile) };
  const state = { mysql: true, sampleData: false, label: 'Live source', profile: structuredClone(profile),
    tableLayoutConnection: 'connection-1', epoch: 7, metadata: { database: 'app', refresh: { staleObjects: [] } },
    schema: [structuredClone(table)] };
  const vscode = { EventEmitter, TreeItem, ThemeIcon,
    TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
    workspace: { isTrusted: true },
    env: { clipboard: { async writeText(text) { calls.push(['clipboard', text]); } } },
    window: { async showErrorMessage(message) { errors.push(message); } },
    commands: { async executeCommand(command, ...args) { calls.push([command, ...args]); return command; },
      registerCommand(command, handler) { registered.set(command, handler); return { dispose() { registered.delete(command); } }; } } };
  const group = { kind: 'group', group: '', id: 'group:' };
  const saved = Object.assign(new TreeItem('Saved source'), { kind: 'profile', contextValue: 'rocketbrain.connectionProfile',
    id: 'profile:saved', profileId: 'saved', profileRevision: row.revision,
    profileDatabase: 'app', parent: group });
  const connectionTree = { onDidChangeTreeData: () => ({ dispose() {} }), getChildren(parent) {
    return !parent ? [group] : parent.kind === 'group' ? [saved] : [];
  } };
  const tree = new SchemaTree(state, vscode);
  tree.attachConnectionTree(connectionTree);
  const database = { liveCatalogIdentity: () => state.mysql ?
    { connection: state.tableLayoutConnection, epoch: state.epoch, database: state.metadata.database } : null,
  liveCatalogSnapshot: () => state.mysql && !state.offlineMetadata ? structuredClone(state.metadata) : null,
  activeConnectionProfile: () => state.profile,
  schema: () => structuredClone(state.schema) };
  const dbConnections = { list: () => [row] };
  const actions = createDatabaseExplorerActions(vscode, { database, dbConnections });
  const schema = tree.getChildren(saved).find(item => item.kind === 'schema');
  const tableNode = tree.getChildren(schema)[0];
  const column = tree.getChildren(tableNode)[0];
  return { calls, errors, registered, row, state, vscode, tree, saved, schema, tableNode, column,
    database, dbConnections, actions };
}

test('Explorer shows saved source > schema > table > column and passes the exact table node on open', () => {
  const f = fixture();
  assert.deepEqual(f.tree.getChildren().map(item => item.kind), ['group']);
  assert.equal(f.tree.getChildren(f.saved)[0].kind, 'schema');
  assert.equal(f.tree.getParent(f.schema), f.saved);
  assert.equal(f.tree.getParent(f.tableNode), f.schema);
  assert.equal(f.tree.getParent(f.column), f.tableNode);
  assert.equal(f.schema.contextValue, 'rocketbrain.schema');
  assert.equal(f.column.contextValue, 'rocketbrain.tableColumn');
  assert.equal(f.tableNode.command.arguments[0], f.tableNode);
  assert.equal(f.tableNode.catalogEpoch, 7);
  assert.equal(f.tableNode.catalogDatabase, 'app');
  assert.equal(f.tableNode.catalogProfileRevision, 3);
  f.tree.dispose();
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
    item.when.includes('viewItem == ' + node));
  assert.ok(placed(commands.newConsole, 'rocketbrain.connectionProfile'));
  assert.ok(placed(commands.newTable, 'rocketbrain.schema'));
  assert.ok(placed(commands.editData, 'rocketbrain.table'));
  assert.ok(placed(commands.goToDdl, 'rocketbrain.tableColumn'));
  assert.ok(placed(commands.rename, 'rocketbrain.tableColumn'));
  assert.ok(placed(commands.copyReference, 'rocketbrain.tableColumn'));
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
