'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { randomUUID } = require('node:crypto');
const { createSqliteDialogAdapter } = require('../src/db/sqlite-dialog-adapter');
const { createDataSourceDialogSession } = require('../src/db/data-source-dialog-session');
const { registerConnectionProfiles } = require('../src/db/connection-profiles-vscode');
const { rowsBelow } = require('./helpers/tree-rows');

function fixture(t) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'rocketbrain-sqlite-dialog-'));
  t.after(() => {
    assert.ok(path.resolve(folder).startsWith(path.resolve(os.tmpdir()) + path.sep));
    fs.rmSync(folder, { recursive: true, force: true });
  });
  const file = path.join(folder, 'owned.sqlite');
  const db = new DatabaseSync(file);
  db.exec('CREATE TABLE probe(id INTEGER PRIMARY KEY, value_text TEXT); INSERT INTO probe VALUES(1,\'safe\')');
  db.close();
  const data = new Map();
  const state = { get: (key, fallback) => data.get(key) ?? fallback,
    update: async (key, value) => { data.set(key, structuredClone(value)); } };
  let trusted = true;
  const adapter = createSqliteDialogAdapter({ state, isTrusted: () => trusted });
  const manager = { list: () => [], test() { throw Error('MySQL must not be used'); },
    save() { throw Error('MySQL must not be used'); }, remove() { throw Error('MySQL must not be used'); } };
  return { file, state, adapter, manager, setTrusted(value) { trusted = value; } };
}

test('central SQLite draft tests an owned file and Apply survives a new dialog session', async t => {
  const data = fixture(t);
  const first = createDataSourceDialogSession(data.manager, { sqliteAdapter: data.adapter });
  let view = await first.dispatch({ action: 'add', provider: 'SQLite' });
  assert.equal(view.selected.engine, 'sqlite');
  assert.equal(view.dataSources[0].dirty, true);
  view = await first.dispatch({ action: 'test' });
  assert.equal(view.selected.test.diagnostics.message,
    'Choose a name and an existing absolute local SQLite file in default connection mode.');
  assert.equal(view.selected.problems[0].message, view.selected.test.diagnostics.message);
  view = await first.dispatch({ action: 'edit', values: { name: 'Owned SQLite', file: data.file } });
  assert.equal(view.selected.profile.file, data.file);
  view = await first.dispatch({ action: 'test' });
  assert.equal(view.selected.test.ok, true);
  assert.equal(view.selected.test.database, 'main');
  assert.match(view.selected.test.serverVersion, /^3\./);
  assert.equal(data.adapter.list().length, 0);
  view = await first.dispatch({ action: 'apply' });
  assert.equal(view.appliedChanges, 1);
  assert.equal(data.adapter.list()[0].profile.name, 'Owned SQLite');
  assert.equal((await first.dispatch({ action: 'cancel' })).closed, true);
  const reopened = createDataSourceDialogSession(data.manager, { sqliteAdapter: data.adapter });
  assert.equal(reopened.snapshot().selected.profile.file, data.file);
  assert.equal((await reopened.dispatch({ action: 'cancel' })).closed, true);
});

test('Cancel, failed Test, stale revision and untrusted workspace do not save a SQLite source', async t => {
  const data = fixture(t);
  const first = createDataSourceDialogSession(data.manager, { sqliteAdapter: data.adapter });
  await first.dispatch({ action: 'add', provider: 'SQLite' });
  await first.dispatch({ action: 'edit', values: { name: 'Discard me', file: data.file } });
  await first.dispatch({ action: 'cancel' });
  assert.equal(data.adapter.list().length, 0);

  const next = createDataSourceDialogSession(data.manager, { sqliteAdapter: data.adapter });
  await next.dispatch({ action: 'add', provider: 'SQLite' });
  // A file that is not there yet is made on Test (the last test below); one in a folder that is not there fails.
  await next.dispatch({ action: 'edit', values: { name: 'Missing', file: path.join(path.dirname(data.file), 'gone', 'missing.sqlite') } });
  const failed = await next.dispatch({ action: 'test' });
  assert.equal(failed.selected.test.ok, false);
  assert.equal(failed.selected.test.diagnostics.code, 'ROCKETBRAIN_SQLITE_OPEN');
  assert.match(failed.selected.test.diagnostics.message, /SQLite database could not be opened/);
  assert.ok(!JSON.stringify(failed.selected.test).includes('missing.sqlite'));
  assert.equal(data.adapter.list().length, 0);
  await next.dispatch({ action: 'cancel' });

  const saved = await data.adapter.save({ profile: { id: require('node:crypto').randomUUID(), name: 'Saved',
    file: data.file, connectionType: 'default' } });
  await assert.rejects(data.adapter.remove({ id: saved.id, expectedRevision: 'stale' }), /changed/);
  assert.equal(data.adapter.list().length, 1);
  data.setTrusted(false);
  await assert.rejects(data.adapter.test({ profile: saved.profile }), /Trust the workspace/);
  await assert.rejects(data.adapter.save({ profile: saved.profile, expectedRevision: saved.revision }), /Trust the workspace/);
  assert.equal(data.adapter.list().length, 1);
});

test('extension bridge saves and reopens a local SQLite profile without MySQL or network access', async t => {
  const data = fixture(t), commands = new Map(), opened = [], errors = [], tableRequests = [], consoles = [];
  let sqliteTree, cancelProgress = false;
  const noOp = () => ({ dispose() {} });
  const vscode = { workspace: { isTrusted: true },
    EventEmitter: class { event = noOp; fire() {} dispose() {} },
    TreeItem: class { constructor(label, collapsibleState) { this.label = label; this.collapsibleState = collapsibleState; } },
    ThemeIcon: class { constructor(id) { this.id = id; } },
    ProgressLocation: { Notification: 15 },
    TreeItemCollapsibleState: { Expanded: 2, Collapsed: 1, None: 0 },
    commands: { registerCommand(id, handler) { commands.set(id, handler); return noOp(); },
      executeCommand(id, ...args) { return commands.get(id)?.(...args); } },
    window: { registerTreeDataProvider: noOp, showErrorMessage(message) { errors.push(message); },
      withProgress(_options, action) {
        const canceled = cancelProgress;
        cancelProgress = false;
        return action({}, { isCancellationRequested: canceled, onCancellationRequested: noOp });
      },
      async showOpenDialog() { return [{ scheme: 'file', authority: '', fsPath: data.file }]; } }
  };
  commands.set('rocketbrain.db.files.openDefaultConsole', value => { consoles.push(value.profileId); return 'query-opened'; });
  const context = { subscriptions: [], workspaceState: data.state,
    extensionPath: path.join(__dirname, '..'), globalStorageUri: { fsPath: path.dirname(data.file) },
    secrets: { async get() {}, async store() { assert.fail('SQLite has no stored password.'); }, async delete() {} } };
  const database = { connectMysql() { assert.fail('SQLite must not open MySQL.'); },
    disconnectMysql() {}, activeConnectionProfile: () => null, onDidChangeDatabase: noOp,
    attachSqliteSource(source) { assert.equal(typeof source.getChildren, 'function'); sqliteTree = source; },
    async openLiveTable(request) { tableRequests.push(request); return 'table-opened'; },
    refreshDatabaseExplorer() {} };
  const sqlite = { async open(file) { opened.push(file); return { name: path.basename(file) }; },
    file: () => opened.at(-1) || null };
  let chosenRow;
  database.selectedDatabaseExplorerItem = () => chosenRow;
  const api = registerConnectionProfiles(context, vscode, { database, sqlite });
  try {
    assert.equal(await vscode.commands.executeCommand('rocketbrain.connections.sqlitePickFile'), data.file);
    vscode.window.showOpenDialog = async () => [{ scheme: 'vscode-remote', authority: 'ssh-remote+host',
      fsPath: data.file }];
    assert.equal(await vscode.commands.executeCommand('rocketbrain.connections.sqlitePickFile'), undefined);
    assert.match(errors.pop(), /local SQLite file/);
    vscode.workspace.isTrusted = false;
    assert.equal(await vscode.commands.executeCommand('rocketbrain.connections.sqlitePickFile'), undefined);
    assert.match(errors.pop(), /Trust this open workspace/);
    vscode.workspace.isTrusted = true;
    const start = await vscode.commands.executeCommand('rocketbrain.connections.dialogOpen', { engine: 'SQLite' });
    assert.equal(start.selected.engine, 'sqlite');
    await vscode.commands.executeCommand('rocketbrain.connections.dialogAction',
      { sessionId: start.sessionId, action: 'edit', values: { name: 'Owned file', file: data.file } });
    const tested = await vscode.commands.executeCommand('rocketbrain.connections.dialogAction',
      { sessionId: start.sessionId, action: 'test' });
    assert.equal(tested.selected.test.ok, true);
    assert.equal(api.sqliteDialogAdapter.list().length, 0);
    await vscode.commands.executeCommand('rocketbrain.connections.dialogAction',
      { sessionId: start.sessionId, action: 'apply' });
    const row = api.sqliteDialogAdapter.list()[0];
    assert.equal(row.profile.file, data.file);
    // Without a choice the window opens on the data source of the chosen row, also from a row inside it (DataGrip 2026.3, 2026-12-23).
    [chosenRow] = sqliteTree.getChildren();
    chosenRow = { kind: 'source-schema', parent: chosenRow };
    const reopened = await vscode.commands.executeCommand('rocketbrain.connections.dialogOpen', { $treeViewId: 'rocketbrain.databases', $focused: true });
    assert.equal(reopened.selectedId, row.id, 'also from the toolbar, which hands over what its view knows');
    await vscode.commands.executeCommand('rocketbrain.connections.dialogAction', { sessionId: reopened.sessionId, action: 'cancel' });
    chosenRow = undefined;
    await vscode.commands.executeCommand('rocketbrain.sqlite.openSaved',
      { profileId: row.id, revision: row.revision });
    assert.deepEqual(opened, [], 'the tree reads the file without the snapshot');
    const source = sqliteTree.getChildren()[0];
    const object = (await rowsBelow(sqliteTree, source)).find(item => item.kind === 'sqlite-object');
    assert.equal(object.label, 'probe');
    const openedTable = await vscode.commands.executeCommand('rocketbrain.sqlite.openSavedObject', object.objectTarget);
    assert.deepEqual(errors, []);
    assert.equal(openedTable, 'table-opened');
    assert.deepEqual(tableRequests.map(({ key, source, table, schema, kind, dialect }) => [JSON.parse(key), source.name, table, schema, kind, dialect]),
      [[['sqlite', row.id, 'main', 'probe'], 'Owned file', 'probe', 'main', 'table', 'sqlite']]);
    assert.equal(tableRequests[0].column, undefined);
    // A column row of Search Everywhere asks for its column.
    await vscode.commands.executeCommand('rocketbrain.sqlite.openSavedObject', { ...object.objectTarget, column: 'id' });
    assert.deepEqual([tableRequests.length, tableRequests[1].table, tableRequests[1].column], [2, 'probe', 'id']);
    await vscode.commands.executeCommand('rocketbrain.sqlite.clearStoredSources', source);
    assert.equal((await sqliteTree.search('probe')).length, 1);
    await vscode.commands.executeCommand('rocketbrain.sqlite.forgetCachedSchemas', source);
    assert.deepEqual((await source.children()).map(item => item.label), ['No schemas selected']);
    assert.equal((await sqliteTree.search('probe')).length, 0);
    await api.liveConsoles.refresh(api.liveConsoles.find(row.id));
    assert.equal((await sqliteTree.search('probe')).length, 1);
    cancelProgress = true;
    assert.equal(await vscode.commands.executeCommand('rocketbrain.connections.demoSqlite'), undefined);
    assert.equal(api.sqliteDialogAdapter.list().length, 1);
    const [demo, duplicate] = await Promise.all([
      vscode.commands.executeCommand('rocketbrain.connections.demoSqlite'),
      vscode.commands.executeCommand('rocketbrain.connections.demoSqlite')
    ]);
    assert.equal(demo.row.id, duplicate.row.id);
    assert.equal(demo.reused, false);
    assert.equal(api.sqliteDialogAdapter.list().filter(item => item.profile.name === 'Demo SQLite').length, 1);
    assert.equal(await fs.promises.stat(demo.row.profile.file).then(item => item.size > 0), true);
    assert.deepEqual(consoles, [demo.row.id]);
    const repeated = await vscode.commands.executeCommand('rocketbrain.connections.demoSqlite');
    assert.equal(repeated.reused, true);
    assert.equal(repeated.row.id, demo.row.id);
    assert.deepEqual(consoles, [demo.row.id, demo.row.id]);
    await vscode.commands.executeCommand('rocketbrain.connections.dialogAction',
      { sessionId: start.sessionId, action: 'cancel' });
    assert.deepEqual(errors, []);
  } finally { await api.dispose(); }
  const restarted = createSqliteDialogAdapter({ state: data.state });
  assert.equal(restarted.list()[0].profile.name, 'Owned file');
  assert.equal(restarted.list()[1].profile.name, 'Demo SQLite');
});

test('concurrent SQLite saves retain both profiles and reject one stale revision', async t => {
  const data = fixture(t);
  const profile = name => ({ id: randomUUID(), name, file: data.file, connectionType: 'default' });
  const [first, second] = await Promise.all([
    data.adapter.save({ profile: profile('First') }), data.adapter.save({ profile: profile('Second') })
  ]);
  assert.equal(data.adapter.list().length, 2);
  const edit = { ...first.profile, name: 'First edited' };
  const outcomes = await Promise.allSettled([
    data.adapter.save({ profile: edit, expectedRevision: first.revision }),
    data.adapter.save({ profile: { ...edit, name: 'Stale edit' }, expectedRevision: first.revision })
  ]);
  assert.deepEqual(outcomes.map(item => item.status).sort(), ['fulfilled', 'rejected']);
  assert.match(outcomes.find(item => item.status === 'rejected').reason.message, /changed/);
  assert.equal(data.adapter.list().find(item => item.id === first.id).profile.name,
    outcomes[0].status === 'fulfilled' ? 'First edited' : 'Stale edit');
  assert.equal(data.adapter.list().find(item => item.id === second.id).profile.name, 'Second');
});

test('SQLite central profile rejects URL-only and network share paths', async t => {
  const data = fixture(t), id = randomUUID();
  await assert.rejects(data.adapter.save({ profile: { id, name: 'Unsupported URL',
    file: data.file, connectionType: 'url-only' } }), /existing absolute local SQLite file/);
  if (process.platform === 'win32') await assert.rejects(data.adapter.save({ profile: { id,
    name: 'Network share', file: '\\\\server\\share\\db.sqlite', connectionType: 'default' } }),
  /existing absolute local SQLite file/);
  assert.equal(data.adapter.list().length, 0);
});

// A data source on a file that is not there yet, as New > Data Source in Path suggests ("0.412.0 설치본에서 고친 것" in
// docs/desktop-04130-sql-dialect-banner.md): saving it makes an empty SQLite database, as DataGrip's driver does on connecting.
test('a SQLite data source on a file that is not there yet makes an empty database', async t => {
  const data = fixture(t), folder = path.dirname(data.file), file = path.join(folder, 'fresh.sqlite');
  const saved = await data.adapter.save({ profile: { id: randomUUID(), name: 'fresh.sqlite', file, connectionType: 'default' } });
  assert.equal(saved.profile.file, file);
  const db = new DatabaseSync(file);
  try {
    assert.equal(db.prepare('pragma integrity_check').get().integrity_check, 'ok');
    assert.equal(db.prepare('select count(*) as tables from sqlite_schema').get().tables, 0);
  } finally { db.close(); }
  // A file that is there is left as it is, and a folder that is not there is not made.
  const before = fs.readFileSync(data.file);
  await data.adapter.save({ profile: { id: randomUUID(), name: 'owned', file: data.file, connectionType: 'default' } });
  assert.deepEqual(fs.readFileSync(data.file), before);
  const away = path.join(folder, 'missing', 'away.sqlite');
  await assert.rejects(data.adapter.save({ profile: { id: randomUUID(), name: 'away', file: away, connectionType: 'default' } }));
  assert.equal(fs.existsSync(path.dirname(away)), false);
});
