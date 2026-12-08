'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { randomUUID } = require('node:crypto');
const { test } = require('node:test');
const { identifyConnection } = require('../src/db/connection-security');
const { createManagedConsoleFiles } = require('../src/db/managed-console-files');
const { registerDatabaseWorkbench } = require('../src/database-workbench');
const { workstation } = require('./sql-file-profiles-host');

class Tree { refresh() {} dispose() {} onDidChangeTreeData() { return { dispose() {} }; } }

async function desktop(folder) {
  const { vscode, context } = workstation(folder, new Map());
  context.extensionUri = vscode.Uri.file(folder);
  vscode.window.createStatusBarItem = () => ({ show() {}, hide() {}, dispose() {} });
  vscode.Uri.joinPath = (root, ...parts) => vscode.Uri.file(path.join(root.fsPath, ...parts));
  vscode.window.createTreeView = () => ({ visible: false, selection: [], dispose() {},
    onDidChangeActiveItem: () => ({ dispose() {} }), onDidChangeVisibility: () => ({ dispose() {} }) });
  vscode.window.createWebviewPanel = () => ({ webview: { cspSource: 'https://grid.test',
    asWebviewUri: uri => uri.toString(), onDidReceiveMessage() {}, postMessage() {} }, dispose() {} });
  const api = await registerDatabaseWorkbench(context, vscode, require('../src/project-tree').ProjectTree, Tree,
    undefined, undefined, { desktop: true, sampleData: false, datasetWorkflows: false });
  return { api, vscode, context };
}

test('desktop rejects a definition that lacks an owning managed console', async () => {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-ddl-grid-no-owner-'));
  let api;
  try {
    const host = await desktop(folder);
    api = host.api;
    assert.throws(() => api.openManagedSqlObjectTableData({ origin: { uri: host.vscode.Uri.file(path.join(folder, 'a.sql')) },
      sourceKey: 'profile:missing:1', sourceLabel: 'Missing', assertCurrent: () => true,
      object: { kind: 'table', schema: 's', name: 't' } }), /changed/);
    assert.equal(api.results().length, 0);
  } finally { await api?.dispose(); await fs.rm(folder, { recursive: true, force: true }); }
});

for (const engine of ['mysql', 'mariadb']) test(engine + ' DDL data editor pages and commits on the originating profile', {
  skip: process.env.ROCKETBRAIN_MANAGED_CONSOLE_LIVE !== '1', timeout: 360000
}, async t => {
  const configPath = process.env['ROCKETBRAIN_DDL_GRID_' + engine.toUpperCase() + '_FIXTURE'];
  const fixture = configPath ? undefined : await (engine === 'mysql' ? require('../scripts/integration-mysql').startMysqlFixture() :
    require('../scripts/integration-db').startFixture());
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-ddl-profile-grid-'));
  let api, owned, createdTable;
  try {
    owned = await require('./schema-stored-diff-host').owned(configPath || fixture.configPath);
    assert.equal(/mariadb/i.test(owned.version), engine === 'mariadb');
    const host = await desktop(folder), { vscode, context } = host;
    api = host.api;
    const table = 'rb_ddl_' + randomUUID().replaceAll('-', ''), schema = owned.config.database;
    await owned.actor.query('CREATE TABLE ' + table + ' (id INT PRIMARY KEY, label VARCHAR(80) NOT NULL) ENGINE=InnoDB');
    createdTable = table;
    await owned.actor.query('INSERT INTO ' + table + ' (id,label) VALUES ?', [
      Array.from({ length: 16 }, (_, i) => [i + 1, 'owner'])
    ]);
    const files = createManagedConsoleFiles(context.globalStorageUri);
    const primary = { id: randomUUID(), name: 'Writable' };
    async function openDefinition(profile = primary, writeProtection) {
      const config = identifyConnection({ ...owned.config, writeProtection }, { ...owned.config, ...profile, writeProtection, password: undefined });
      const uri = vscode.Uri.file(await files.createConsole(profile.id));
      const opened = await api.openProfileConsole(config, { fileUri: uri.toString() });
      const origin = await vscode.workspace.openTextDocument(uri);
      await vscode.window.showTextDocument(origin);
      const source = await api.withManagedSqlObjectSource(origin, ({ query }) => query('SHOW CREATE TABLE ' + table));
      return { profile, opened, request: { origin, sourceLabel: source.sourceLabel, sourceKey: source.sourceKey,
        assertCurrent: source.sourceAlive, object: { kind: 'table', schema, name: table } } };
    }
    const { profile, opened, request } = await openDefinition();
    const data = id => api.results().find(row => row.id === id);
    assert.throws(() => api.openManagedSqlObjectTableData({ ...request, sourceKey: 'profile:stale' }), /changed/);
    const id = await api.openManagedSqlObjectTableData(request);
    assert.equal(await api.openManagedSqlObjectTableData(request), id);
    const second = await openDefinition();
    assert.notEqual(request.sourceKey, second.request.sourceKey);
    const secondId = await api.openManagedSqlObjectTableData(second.request);
    assert.notEqual(secondId, id);
    assert.equal(await api.openManagedSqlObjectTableData(second.request), secondId);
    let record = data(id);
    assert.ok(record.result?.edit?.canEdit, record.error || record.result?.edit?.reason);
    assert.notEqual(record.sessionId, opened.sessionId);
    await api.tableAction(id, { type: 'browseTable', modelId: record.result.edit.modelId,
      query: { page: 1, pageSize: 10, sort: [], filters: [] } });
    record = data(id);
    assert.equal(record.result.rows.length, 6, record.editError);
    assert.equal(record.result.rows[0][0], 11);
    await api.tableAction(id, { type: 'enableEdit' });
    record = data(id);
    assert.equal(record.readOnly, false, record.editError);
    assert.equal(api.sessions().find(row => row.id === opened.sessionId).readOnly, true);
    const model = record.result.edit, row = record.result.rows[0][0];
    await api.tableAction(id, { type: 'draftChanged', count: 1, modelId: model.modelId, draftRevision: 1 });
    await assert.rejects(api.disconnectProfileSource(profile.id), /table edits/);
    await api.tableAction(id, { type: 'submitCommitChanges', modelId: model.modelId, draftRevision: 1,
      changes: { updates: [{ rowId: model.rowIds[0], values: { label: { kind: 'value', text: 'saved' } } }],
        inserts: [], deletes: [] } });
    assert.equal(data(id).hasDraft, false, data(id).editError);
    const [rows] = await owned.actor.execute('SELECT label FROM ' + table + ' WHERE id=?', [row]);
    assert.equal(rows[0].label, 'saved');
    await api.tableAction(id, { type: 'setTransactionMode', mode: 'auto' });
    assert.equal(data(id).sessionState.autocommit, true, data(id).editError);
    const crossSchema = await api.openManagedSqlObjectTableData({
      ...request, object: { ...request.object, schema: 'information_schema', name: 'COLLATIONS' }
    });
    assert.ok(data(crossSchema).result?.rows.length, data(crossSchema).error);
    assert.equal(data(crossSchema).result.edit, undefined);
    const locked = await openDefinition({ id: randomUUID(), name: 'Locked' }, { connectionReadOnly: true });
    const lockedId = await api.openManagedSqlObjectTableData(locked.request);
    assert.equal(data(lockedId).result.edit.canEdit, false);
    await api.tableAction(lockedId, { type: 'enableEdit' });
    assert.equal(data(lockedId).readOnly, true);
    assert.ok(data(lockedId).editError);
    assert.equal((await api.disconnectProfileSource(profile.id)).state, 'disconnected');
    assert.equal(data(id), undefined);
    assert.throws(() => api.openManagedSqlObjectTableData(request), /changed/);
    assert.equal(data(lockedId).readOnly, true);
    t.diagnostic(owned.version + ' validated editable paging, transaction commit, source isolation and a locked profile.');
  } finally {
    try { await api?.dispose(); } finally {
      try { if (createdTable) await owned.actor.query('DROP TABLE ' + createdTable); } finally {
        await owned?.actor.end();
        await fixture?.stop();
        await fs.rm(folder, { recursive: true, force: true });
      }
    }
  }
});
