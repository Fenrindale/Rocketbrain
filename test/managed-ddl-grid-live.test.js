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
  const { vscode, context, close, errors } = workstation(folder, new Map());
  context.extensionUri = vscode.Uri.file(folder);
  vscode.window.createStatusBarItem = () => ({ show() {}, hide() {}, dispose() {} });
  vscode.Uri.joinPath = (root, ...parts) => vscode.Uri.file(path.join(root.fsPath, ...parts));
  vscode.window.createTreeView = () => ({ visible: false, selection: [], dispose() {},
    onDidChangeActiveItem: () => ({ dispose() {} }), onDidChangeVisibility: () => ({ dispose() {} }) });
  const panels = [];
  vscode.window.createWebviewPanel = () => {
    const panel = { visible: true, webview: { cspSource: 'https://grid.test', asWebviewUri: uri => uri.toString(),
      onDidReceiveMessage(handler) { panel.receive = handler; return { dispose() {} }; }, async postMessage() {} },
      dispose() { this.visible = false; } };
    panels.push(panel);
    return panel;
  };
  const api = await registerDatabaseWorkbench(context, vscode, require('../src/project-tree').ProjectTree, Tree,
    undefined, undefined, { desktop: true, sampleData: false, datasetWorkflows: false });
  // Drive the same page, draft and transaction messages as the live table tab.
  async function page(id) {
    const panel = panels.at(-1);
    assert.ok(panel.visible);
    await panel.receive({ type: 'ready' });
    return message => panel.receive({ ...message, id });
  }
  return { api, vscode, context, close, errors, page };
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
  let api, owned, createdTable, sharedTable;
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
    async function openDefinition(profile = primary, writeProtection, target = table, sessionControl) {
      const config = identifyConnection({ ...owned.config, writeProtection, sessionControl },
        { ...owned.config, ...profile, writeProtection, sessionControl, password: undefined });
      const uri = vscode.Uri.file(await files.createConsole(profile.id));
      const opened = await api.openProfileConsole(config, { fileUri: uri.toString() });
      const origin = await vscode.workspace.openTextDocument(uri);
      await vscode.window.showTextDocument(origin);
      const source = await api.withManagedSqlObjectSource(origin, ({ query }) => query('SHOW CREATE TABLE `' + target + '`'));
      return { profile, opened, request: { origin, sourceLabel: source.sourceLabel, sourceKey: source.sourceKey,
        assertCurrent: source.sourceAlive, object: { kind: 'table', schema, name: target } } };
    }
    const data = id => api.results().find(row => row.id === id);
    const connection = (profile, kind) => {
      const session = api.sourceSessions(profile.id).find(row => row.kind === kind);
      assert.ok(session?.connected && session.connectionId);
      return session.connectionId;
    };
    await t.test('opening the grid can replace its refreshed definition preview without executing the SQL console', async () => {
      const defined = await openDefinition({ id: randomUUID(), name: 'Fresh console' });
      const origin = defined.request.origin;
      origin.text = 'SELECT * FROM ' + table + ';';
      origin.version++;
      const createUri = vscode.Uri.from;
      vscode.Uri.from = fields => ({ ...createUri(fields), query: fields.query || '', fragment: fields.fragment || '' });
      vscode.workspace.registerTextDocumentContentProvider = (scheme, provider) =>
        vscode.workspace.registerFileSystemProvider(scheme, { readFile: uri => Buffer.from(provider.provideTextDocumentContent(uri)) });
      vscode.Range = class { constructor(start, end) { Object.assign(this, { start, end }); } };
      vscode.Location = class { constructor(uri, range) { Object.assign(this, { uri, range }); } };
      vscode.CancellationError = class extends Error {};
      const sources = require('../src/db/object-source-vscode').registerObjectSources(vscode, { database: api });
      const openPanel = vscode.window.createWebviewPanel;
      try {
        for (const editOriginDuringOpen of [true, false]) {
          await vscode.window.showTextDocument(origin);
          const location = await sources.definitionForManagedConsole(origin, { object: defined.request.object });
          const ddl = await vscode.workspace.openTextDocument(location.uri);
          await vscode.window.showTextDocument(ddl);
          assert.equal((await sources.refresh(ddl.uri)).documentUri, ddl.uri.toString());
          vscode.window.createWebviewPanel = (...args) => {
            const panel = openPanel(...args);
            vscode.window.activeTextEditor = undefined;
            host.close(ddl);
            if (editOriginDuringOpen) { origin.text += ' -- changed'; origin.version++; }
            return panel;
          };
          const previousCount = api.results().length;
          const id = await vscode.commands.executeCommand('rocketbrain.db.openDdlTableData', ddl.uri);
          assert.equal(ddl.isClosed, true);
          if (editOriginDuringOpen) {
            assert.equal(id, undefined);
            assert.match(host.errors.at(-1), /table definition or its database profile changed/);
            assert.equal(api.results().length, previousCount);
          } else {
            assert.ok(id, host.errors.at(-1));
            assert.equal(data(id)?.result?.rows[0]?.[0], 1, data(id)?.error);
            assert.equal(data(id).result.edit.canEdit, true);
          }
        }
      } finally {
        vscode.window.createWebviewPanel = openPanel;
        vscode.Uri.from = createUri;
        sources.dispose();
        await api.disconnectProfileSource(defined.profile.id, async () => true);
      }
    });
    await t.test('shared table stays pinned when the console schema changes', async () => {
      // Both engines expose information_schema.COLLATIONS. A session using that schema must continue
      // to read and update the explicitly qualified table from the original profile.
      const [existing] = await owned.actor.execute('SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA=? AND TABLE_NAME=?',
        [schema, 'COLLATIONS']);
      assert.equal(existing.length, 0, 'This owned fixture already contains the reserved test table COLLATIONS.');
      await owned.actor.query('CREATE TABLE `collations` (id INT PRIMARY KEY, label VARCHAR(60) NOT NULL) ENGINE=InnoDB');
      sharedTable = 'collations';
      await owned.actor.query("INSERT INTO `collations` VALUES (1,'owned')");
      const [reference] = await owned.actor.query('SELECT COUNT(*) AS n FROM information_schema.COLLATIONS');
      for (const sessionControl of ['single-shared', 'shared-introspection']) {
        const shared = await openDefinition({ id: randomUUID(), name: sessionControl }, undefined, sharedTable, sessionControl);
        const grid = await api.openManagedSqlObjectTableData(shared.request);
        assert.ok(data(grid).result?.edit, data(grid).error || data(grid).editError);
        const send = await host.page(grid);
        assert.equal(connection(shared.profile, 'table'), connection(shared.profile, 'console'));
        const uri = shared.request.origin.uri;
        const observed = await vscode.commands.executeCommand('rocketbrain.consoleToolbar.schemaState', uri);
        assert.ok(observed?.available.includes('information_schema'));
        await vscode.commands.executeCommand('rocketbrain.consoleToolbar.setSchema', { resource: uri, observed, schema: 'information_schema' });
        assert.equal(api.sessions().find(row => row.id === shared.opened.sessionId).database, 'information_schema');
        assert.equal(shared.request.assertCurrent(), false);
        const previousModel = data(grid).result.edit.modelId;
        await send({ type: 'reloadResult' });
        assert.ok(data(grid).result, data(grid).error || data(grid).gridError?.message);
        assert.notEqual(data(grid).result.edit.modelId, previousModel);
        assert.deepEqual(data(grid).result.columns, ['id', 'label']);
        assert.equal(data(grid).result.rows.length, 1);
        const edited = data(grid);
        assert.equal(edited.result.edit.canEdit, true, edited.gridError?.message);
        const sharedModel = edited.result.edit;
        assert.ok(sharedModel.name.includes(schema));
        await send({ type: 'draftChanged', count: 1, modelId: sharedModel.modelId, draftRevision: 1 });
        assert.equal(data(grid).hasDraft, true);
        await send({ type: 'submitCommitChanges', modelId: sharedModel.modelId, draftRevision: 1,
          changes: { updates: [{ rowId: sharedModel.rowIds[0], values: { label: { kind: 'value', text: sessionControl } } }],
            inserts: [], deletes: [] } });
        assert.equal(data(grid).hasDraft, false, data(grid).gridError?.message);
        const [saved] = await owned.actor.query('SELECT label FROM `collations` WHERE id=1');
        assert.equal(saved[0].label, sessionControl);
        const [current] = await owned.actor.query('SELECT COUNT(*) AS n FROM information_schema.COLLATIONS');
        assert.equal(current[0].n, reference[0].n);
        await send({ type: 'setTransactionMode', mode: 'auto' });
        assert.equal((await api.disconnectProfileSource(shared.profile.id, async () => true)).state, 'disconnected');
      }
    });
    await t.test('dedicated paging, commit and protected profiles', async () => {
      const { profile, opened, request } = await openDefinition();
      assert.throws(() => api.openManagedSqlObjectTableData({ ...request, sourceKey: 'profile:stale' }), /changed/);
      const id = await api.openManagedSqlObjectTableData(request);
      assert.equal(await api.openManagedSqlObjectTableData(request), id);
      let record = data(id);
      assert.ok(record.result?.edit?.canEdit, record.error || record.result?.edit?.reason);
      const send = await host.page(id);
      const gridConnection = connection(profile, 'table');
      assert.notEqual(gridConnection, connection(profile, 'console'));
      const consoleState = () => api.sessions().find(row => row.id === opened.sessionId);
      const initialMode = consoleState().readOnly;
      await send({ type: 'queryTable', where: '', order: 'id' });
      await send({ type: 'fetchResultPage', skipRows: 10, maxRows: 10 });
      record = data(id);
      assert.equal(record.result.rows.length, 6, record.gridError?.message);
      assert.equal(record.result.rows[0][0], 11);
      await send({ type: 'setTransactionMode', mode: 'manual' });
      record = data(id);
      assert.equal(record.sessionState.autocommit, false, record.gridError?.message);
      assert.equal(consoleState().readOnly, initialMode);
      assert.equal(consoleState().autocommit, true);
      const model = record.result.edit, row = record.result.rows[0][0];
      await send({ type: 'draftChanged', count: 1, modelId: model.modelId, draftRevision: 1 });
      assert.equal(data(id).hasDraft, true);
      let warned;
      assert.equal((await api.disconnectProfileSource(profile.id, risk => { warned = risk.hasDraft; return false; })).state, 'retained');
      assert.equal(warned, true);
      await send({ type: 'submitCommitChanges', modelId: model.modelId, draftRevision: 1,
        changes: { updates: [{ rowId: model.rowIds[0], values: { label: { kind: 'value', text: 'saved' } } }],
          inserts: [], deletes: [] } });
      assert.equal(data(id).hasDraft, false, data(id).gridError?.message);
      const [rows] = await owned.actor.execute('SELECT label FROM ' + table + ' WHERE id=?', [row]);
      assert.equal(rows[0].label, 'saved');
      await send({ type: 'setTransactionMode', mode: 'auto' });
      assert.equal(data(id).sessionState.autocommit, true, data(id).gridError?.message);
      const second = await openDefinition();
      assert.notEqual(request.sourceKey, second.request.sourceKey);
      const secondId = await api.openManagedSqlObjectTableData(second.request);
      // Consoles with the same saved source, server, schema and table reveal one live tab.
      assert.equal(secondId, id);
      assert.equal(await api.openManagedSqlObjectTableData(second.request), secondId);
      assert.equal(connection(profile, 'table'), gridConnection);
      const crossSchema = await api.openManagedSqlObjectTableData({
        ...request, object: { ...request.object, schema: 'information_schema', name: 'COLLATIONS' }
      });
      assert.ok(data(crossSchema).result?.rows.length, data(crossSchema).error);
      assert.equal(data(crossSchema).result.edit.canEdit, false);
      const locked = await openDefinition({ id: randomUUID(), name: 'Locked' }, { connectionReadOnly: true });
      const lockedId = await api.openManagedSqlObjectTableData(locked.request);
      const lockedPage = await host.page(lockedId), lockedModel = data(lockedId).result.edit;
      assert.equal(lockedModel.canEdit, false);
      const first = data(lockedId).result.rows[0][0];
      await lockedPage({ type: 'submitChanges', modelId: lockedModel.modelId, draftRevision: 1,
        changes: { updates: [{ rowId: lockedModel.rowIds[0], values: { label: { kind: 'value', text: 'blocked' } } }],
          inserts: [], deletes: [] } });
      assert.match(data(lockedId).gridError.message, /cannot be changed/);
      const [persisted] = await owned.actor.execute('SELECT label FROM ' + table + ' WHERE id=?', [first]);
      assert.notEqual(persisted[0].label, 'blocked');
      assert.equal((await api.disconnectProfileSource(profile.id)).state, 'disconnected');
      assert.equal(data(id), undefined);
      assert.throws(() => api.openManagedSqlObjectTableData(request), /changed/);
      assert.equal(data(lockedId).result.edit.canEdit, false);
    });
    t.diagnostic('Owned server ' + owned.version);
  } finally {
    try { await api?.dispose(); } finally {
      try {
        if (createdTable) await owned.actor.query('DROP TABLE ' + createdTable);
        if (sharedTable) await owned.actor.query('DROP TABLE `collations`');
      } finally {
        await owned?.actor.end();
        await fixture?.stop();
        await fs.rm(folder, { recursive: true, force: true });
      }
    }
  }
});
