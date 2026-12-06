'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { registerSchemaCatalog } = require('../src/db/schema-catalog-vscode');
const { SchemaTree } = require('../src/db/database-explorer-tree');
const { createSqliteProfileTree } = require('../src/db/sqlite-profile-tree');
const { createDuckDbProfileTree } = require('../src/db/duckdb-profile-tree');

class EventEmitter {
  constructor() { this.listeners = new Set(); this.event = listener => {
    this.listeners.add(listener);
    return { dispose: () => this.listeners.delete(listener) };
  }; }
  fire() { for (const listener of this.listeners) listener(); }
  dispose() { this.listeners.clear(); }
}

function fixture() {
  const storage = new Map();
  const commands = new Map();
  const state = { selected: undefined, trusted: true, sqliteOpen: true, duckOpen: true,
    mysqlOpen: false, sqliteSessionGeneration: 1,
    sqliteToken: 'sqlite-1', duckToken: 'duck-1' };
  const sqliteRow = { id: 'sqlite-1', revision: 3,
    profile: { name: 'SQLite sample', file: 'C:\\db\\sample.sqlite' } };
  const duckRow = { id: 'duck-1', revision: 5,
    profile: { name: 'Duck sample', file: 'C:\\db\\sample.duckdb', client: 'C:\\bin\\duckdb.exe' } };
  const sqliteAdapter = { list: () => [sqliteRow] };
  const duckDbAdapter = { list: () => [duckRow] };
  const sqlite = {
    file: () => state.sqliteOpen ? sqliteRow.profile.file : undefined,
    source: () => state.sqliteOpen ? { snapshotSha256: state.sqliteToken } : undefined,
    sessionGeneration: () => state.sqliteOpen ? state.sqliteSessionGeneration : null,
    catalog: async () => ({ objects: [
      { kind: 'table', name: 'people', columns: 2 },
      { kind: 'view', name: 'people_view', columns: 2 }
    ] })
  };
  const duckdb = {
    savedSession: () => state.duckOpen ? { profileId: duckRow.id, revision: duckRow.revision,
      profileClient: duckRow.profile.client, profileFile: duckRow.profile.file,
      sessionToken: state.duckToken } : undefined,
    catalog: async () => ({ objects: [
      { kind: 'table', schema: 'main', name: 'people' },
      { kind: 'view', schema: 'main', name: 'people_view' }
    ] })
  };
  const vscode = {
    EventEmitter,
    TreeItem: class { constructor(label, collapsibleState) {
      this.label = label; this.collapsibleState = collapsibleState;
    } },
    TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
    ThemeIcon: class { constructor(name) { this.id = name; } },
    workspace: { get isTrusted() { return state.trusted; } },
    window: { registerTreeDataProvider: () => ({ dispose() {} }),
      showErrorMessage: async message => { throw Error(message); } },
    commands: { registerCommand(name, action) {
      commands.set(name, action);
      return { dispose: () => commands.delete(name) };
    } }
  };
  const context = { workspaceState: { get: key => storage.get(key),
    update: async (key, value) => {
      if (value === undefined) storage.delete(key);
      else storage.set(key, structuredClone(value));
    } } };
  const database = { liveCatalogIdentity: () => state.mysqlOpen ?
    { connection: 'mysql-1', epoch: 1, database: 'app' } : null,
    selectedDatabaseExplorerItem: () => state.selected,
    onDidChangeDatabase: () => ({ dispose() {} }) };
  const objectSources = { listSchemas: async () => ({ items: [{ name: 'app' }],
    kinds: [{ kind: 'schema', label: 'Schemas' }, { kind: 'table', label: 'Tables' },
      { kind: 'view', label: 'Views' }], next: '' }) };
  const catalog = registerSchemaCatalog(context, vscode, { database, objectSources,
    sqlite, duckdb, dbConnections: { sqliteDialogAdapter: sqliteAdapter, duckDbDialogAdapter: duckDbAdapter } });
  const tree = new SchemaTree({ mysql: false }, vscode);
  tree.attachSqliteSource(createSqliteProfileTree(vscode, { adapter: sqliteAdapter, sqlite }));
  tree.attachDuckDbSource(createDuckDbProfileTree(vscode, { adapter: duckDbAdapter, duckdb }));
  tree.attachSchemaCatalog(catalog);
  return { catalog, commands, context, duckdb, duckDbAdapter, sqlite, sqliteAdapter, state, storage, tree };
}

test('saved SQLite View Options filters its real tree and preserves query console', async () => {
  const f = fixture();
  const root = f.tree.sqliteSource.getChildren()[0];
  f.state.selected = root;
  const initial = await f.commands.get('rocketbrain.schemaCatalog.viewOptions')({ operation: 'snapshot' });
  assert.equal(initial.active, true);
  assert.deepEqual(initial.capabilities, ['filterKinds']);
  assert.deepEqual(initial.kinds.map(item => item.kind), ['table', 'view']);
  assert.deepEqual((await f.tree.getChildren(root)).map(item => item.label),
    ['New Query Console', 'people', 'people_view']);
  await f.commands.get('rocketbrain.schemaCatalog.viewOptions')({ operation: 'set',
    offer: initial.offer, id: 'filterKinds', hiddenKinds: ['view'] });
  assert.deepEqual((await f.tree.getChildren(root)).map(item => item.label),
    ['New Query Console', 'people']);
  const next = await f.catalog.viewOptionsSnapshot();
  assert.deepEqual(next.options.hiddenKinds, ['view']);
  assert.deepEqual(f.storage.get('rocketbrain.savedProviderViewOptions.v1.sqlite:sqlite-1'), ['view']);
  await f.catalog.setViewOption({ offer: next.offer, id: 'filterKind', kind: 'view', value: true });
  assert.deepEqual((await f.tree.getChildren(root)).map(item => item.label),
    ['New Query Console', 'people', 'people_view']);
  f.catalog.dispose();
});

test('saved DuckDB View Options filters observed kind folders without losing schemas', async () => {
  const f = fixture();
  const root = f.tree.duckDbSource.getChildren()[0];
  f.state.selected = root;
  const initial = await f.catalog.viewOptionsSnapshot();
  assert.deepEqual(initial.kinds.map(item => item.kind), ['table', 'view']);
  const rootChildren = await f.tree.getChildren(root);
  assert.deepEqual(rootChildren.map(item => item.label), ['New Query Console', 'main']);
  const schema = rootChildren[1];
  assert.deepEqual((await f.tree.getChildren(schema)).map(item => item.label), ['Tables', 'Views']);
  await f.catalog.setViewOption({ offer: initial.offer, id: 'filterKind', kind: 'table', value: false });
  assert.deepEqual((await f.tree.getChildren(schema)).map(item => item.label), ['Views']);
  assert.deepEqual((await f.tree.getChildren(root)).map(item => item.label), ['New Query Console', 'main']);
  f.catalog.dispose();
});

test('saved provider View Options reject stale selection and unsupported kinds or options', async () => {
  const f = fixture();
  const sqliteRoot = f.tree.sqliteSource.getChildren()[0];
  const duckRoot = f.tree.duckDbSource.getChildren()[0];
  f.state.selected = sqliteRoot;
  const initial = await f.catalog.viewOptionsSnapshot();
  await assert.rejects(f.catalog.setViewOption({ offer: initial.offer, id: 'groupSchemaObjects', value: false }),
    /object-kind Filter only/);
  await assert.rejects(f.catalog.setViewOption({ offer: initial.offer, id: 'filterKinds', hiddenKinds: ['trigger'] }),
    /observed object kinds/);
  f.state.selected = duckRoot;
  await assert.rejects(f.catalog.setViewOption({ offer: initial.offer, id: 'filterKinds', hiddenKinds: ['view'] }),
    /selected data source changed/);
  assert.equal(f.storage.size, 0);
  const duckSnapshot = await f.catalog.viewOptionsSnapshot();
  f.state.duckToken = 'duck-2';
  await assert.rejects(f.catalog.setViewOption({ offer: duckSnapshot.offer, id: 'filterKinds',
    hiddenKinds: ['table'] }), /selected data source changed/);
  f.state.duckOpen = false;
  const disconnected = await f.catalog.viewOptionsSnapshot();
  assert.equal(disconnected.active, false);
  assert.match(disconnected.inactiveReason, /selected saved data source/);
  f.catalog.dispose();
});

test('saved provider with no observed table or view disables View Options', async () => {
  const f = fixture();
  const root = f.tree.sqliteSource.getChildren()[0];
  f.state.selected = root;
  const prior = await f.catalog.viewOptionsSnapshot();
  f.sqlite.catalog = async () => ({ objects: [] });
  const empty = await f.catalog.viewOptionsSnapshot();
  assert.equal(empty.active, false);
  assert.deepEqual(empty.kinds, []);
  assert.match(empty.inactiveReason, /no visible tables or views/);
  await assert.rejects(f.catalog.setViewOption({ offer: prior.offer, id: 'filterKinds',
    hiddenKinds: [] }), /no visible tables or views/);
  assert.equal(f.storage.size, 0);
  f.catalog.dispose();
});

test('saved filter persists across disconnect and reopen but rejects an old snapshot', async () => {
  const f = fixture();
  const root = f.tree.sqliteSource.getChildren()[0];
  f.state.selected = root;
  const initial = await f.catalog.viewOptionsSnapshot();
  await f.catalog.setViewOption({ offer: initial.offer, id: 'filterKinds', hiddenKinds: ['table'] });
  const old = await f.catalog.viewOptionsSnapshot();
  f.state.sqliteOpen = false;
  assert.equal((await f.catalog.viewOptionsSnapshot()).active, false);
  assert.deepEqual(await f.tree.getChildren(root), []);
  f.state.sqliteOpen = true;
  f.state.sqliteSessionGeneration++;
  f.state.sqliteToken = 'sqlite-2';
  await assert.rejects(f.catalog.setViewOption({ offer: old.offer, id: 'filterKinds',
    hiddenKinds: [] }), /selected data source changed/);
  const reopened = f.tree.sqliteSource.getChildren()[0];
  f.state.selected = reopened;
  assert.deepEqual((await f.tree.getChildren(reopened)).map(item => item.label),
    ['New Query Console', 'people_view']);
  const latest = await f.catalog.viewOptionsSnapshot();
  assert.deepEqual(latest.options.hiddenKinds, ['table']);
  f.catalog.dispose();
});

test('same SQLite file and SHA reject a menu offer after disconnect and reconnect', async () => {
  const f = fixture();
  const root = f.tree.sqliteSource.getChildren()[0];
  f.state.selected = root;
  const prior = await f.catalog.viewOptionsSnapshot();
  const priorSha = f.state.sqliteToken;
  f.state.sqliteOpen = false;
  assert.equal((await f.catalog.viewOptionsSnapshot()).active, false);
  f.state.sqliteSessionGeneration++;
  f.state.sqliteOpen = true;
  assert.equal(f.state.sqliteToken, priorSha);
  const reopened = f.tree.sqliteSource.getChildren()[0];
  f.state.selected = reopened;
  await assert.rejects(f.catalog.setViewOption({ offer: prior.offer, id: 'filterKinds',
    hiddenKinds: ['view'] }), /selected data source changed/);
  assert.equal(f.storage.size, 0);
  const current = await f.catalog.viewOptionsSnapshot();
  assert.equal(current.offer.token, prior.offer.token);
  assert.notEqual(current.offer.sessionGeneration, prior.offer.sessionGeneration);
  await f.catalog.setViewOption({ offer: current.offer, id: 'filterKinds', hiddenKinds: ['view'] });
  assert.deepEqual((await f.tree.getChildren(reopened)).map(item => item.label),
    ['New Query Console', 'people']);
  f.catalog.dispose();
});

test('saved hidden kinds absent from the new catalog do not poison the Filter draft', async () => {
  const f = fixture();
  f.state.selected = f.tree.sqliteSource.getChildren()[0];
  const original = await f.catalog.viewOptionsSnapshot();
  await f.catalog.setViewOption({ offer: original.offer, id: 'filterKinds', hiddenKinds: ['view'] });
  f.sqlite.catalog = async () => ({ objects: [{ kind: 'table', name: 'people', columns: 2 }] });
  const current = await f.catalog.viewOptionsSnapshot();
  assert.deepEqual(current.kinds.map(item => item.kind), ['table']);
  assert.deepEqual(current.options.hiddenKinds, []);
  await f.catalog.setViewOption({ offer: current.offer, id: 'filterKind', kind: 'table', value: false });
  assert.deepEqual(f.storage.get('rocketbrain.savedProviderViewOptions.v1.sqlite:sqlite-1'), ['table']);
  const next = await f.catalog.viewOptionsSnapshot();
  await f.catalog.setViewOption({ offer: next.offer, id: 'filterKinds', hiddenKinds: [] });
  assert.deepEqual(f.storage.get('rocketbrain.savedProviderViewOptions.v1.sqlite:sqlite-1'), []);
  f.catalog.dispose();
});

test('MySQL keeps its full existing View Options after leaving a saved provider selection', async () => {
  const f = fixture();
  f.state.mysqlOpen = true;
  f.state.selected = f.tree.sqliteSource.getChildren()[0];
  const sqliteOptions = await f.catalog.viewOptionsSnapshot();
  assert.deepEqual(sqliteOptions.capabilities, ['filterKinds']);
  f.state.selected = undefined;
  const mysqlOptions = await f.catalog.viewOptionsSnapshot();
  assert.equal(mysqlOptions.active, true);
  assert.equal(mysqlOptions.capabilities, undefined);
  await f.catalog.setViewOption({ offer: mysqlOptions.offer, id: 'groupSchemaObjects', value: false });
  assert.equal(f.catalog.treeViewOptions().groupSchemaObjects, false);
  f.catalog.dispose();
});

test('disposed schema catalog cannot expose or change saved provider View Options', async () => {
  const f = fixture();
  const root = f.tree.sqliteSource.getChildren()[0];
  f.state.selected = root;
  const initial = await f.catalog.viewOptionsSnapshot();
  f.catalog.dispose();
  const closed = await f.catalog.viewOptionsSnapshot();
  assert.equal(closed.active, false);
  assert.deepEqual(f.catalog.savedProviderHiddenKindsFor(root), []);
  await assert.rejects(f.catalog.setViewOption({ offer: initial.offer, id: 'filterKinds',
    hiddenKinds: ['view'] }), /selected data source changed/);
  assert.equal(f.storage.size, 0);
});

test('disposing during catalog fetch rejects a pending saved filter before storage update', async () => {
  const f = fixture();
  f.state.selected = f.tree.sqliteSource.getChildren()[0];
  const initial = await f.catalog.viewOptionsSnapshot();
  let entered, release;
  const catalogEntered = new Promise(resolve => { entered = resolve; });
  const catalogRelease = new Promise(resolve => { release = resolve; });
  f.sqlite.catalog = async () => {
    entered();
    await catalogRelease;
    return { objects: [{ kind: 'view', name: 'people_view' }] };
  };
  const setting = f.catalog.setViewOption({ offer: initial.offer, id: 'filterKinds',
    hiddenKinds: ['view'] });
  await catalogEntered;
  f.catalog.dispose();
  release();
  await assert.rejects(setting, /selected data source changed/);
  assert.equal(f.storage.size, 0);
});

test('disposing during a saved provider snapshot cannot return an active menu', async () => {
  const f = fixture();
  f.state.selected = f.tree.duckDbSource.getChildren()[0];
  let entered, release;
  const catalogEntered = new Promise(resolve => { entered = resolve; });
  const catalogRelease = new Promise(resolve => { release = resolve; });
  f.duckdb.catalog = async () => {
    entered();
    await catalogRelease;
    return { objects: [{ kind: 'table', schema: 'main', name: 'people' }] };
  };
  const pendingSnapshot = f.catalog.viewOptionsSnapshot();
  await catalogEntered;
  f.catalog.dispose();
  release();
  await assert.rejects(pendingSnapshot, /selected data source changed/);
  assert.equal((await f.catalog.viewOptionsSnapshot()).active, false);
});

test('disposing during an asynchronous saved filter write restores the previous state', async () => {
  const f = fixture();
  f.state.selected = f.tree.sqliteSource.getChildren()[0];
  const initial = await f.catalog.viewOptionsSnapshot();
  const originalUpdate = f.context.workspaceState.update;
  let entered, release;
  const writeEntered = new Promise(resolve => { entered = resolve; });
  const writeRelease = new Promise(resolve => { release = resolve; });
  f.context.workspaceState.update = async (key, value) => {
    if (value !== undefined) {
      entered();
      await writeRelease;
    }
    return originalUpdate(key, value);
  };
  const setting = f.catalog.setViewOption({ offer: initial.offer, id: 'filterKinds',
    hiddenKinds: ['view'] });
  await writeEntered;
  f.catalog.dispose();
  release();
  await assert.rejects(setting, /selected data source changed/);
  assert.equal(f.storage.size, 0);
});
