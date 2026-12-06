'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');
const fsSync = require('node:fs');
const os = require('node:os');
const { randomUUID } = require('node:crypto');
const { registerConnectionProfiles } = require('../src/db/connection-profiles-vscode');
const { storageKey, driverClass } = require('../src/db/sqlserver-dialog-adapter');

test('central SQL Server profile commands reach Explorer, table tab and Ctrl+Enter result routing', async () => {
  const storage = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-sqlserver-default-'));
  const id = randomUUID(), revision = randomUUID(), jar = path.resolve('test', 'fixtures', 'approved-mssql-jdbc.jar');
  const object = { catalog: 'app', schema: 'dbo', name: 'people', kind: 'TABLE' };
  const saved = { id, revision, name: 'SQL Server app', host: 'db.example.org', port: 1433,
    database: 'app', user: 'reader', jar, connectionType: 'default',
    approved: { jar, sha256: 'a'.repeat(64), size: 1200, driverClass,
      libraries: [], classpathFingerprint: 'b'.repeat(64) } };
  const values = new Map([[storageKey, { version: 1, profiles: [saved] }]]);
  const commands = new Map(), errors = [], documents = [], published = [], fileDocuments = new Map();
  const noop = () => ({ dispose() {} });
  let tree, queryRunner, focused, opened, passwordUsed, disconnected = false, tableRequest;
  const vscode = {
    Uri: { file: file => ({ scheme: 'file', fsPath: file, toString: () => 'file:' + file }) },
    workspace: { isTrusted: true, onDidCloseTextDocument: noop,
      async openTextDocument(input) {
        if (input.scheme === 'file') {
          let document = fileDocuments.get(input.fsPath);
          if (!document) {
            document = { uri: input, languageId: 'sql', getText: () => fsSync.readFileSync(input.fsPath, 'utf8') };
            fileDocuments.set(input.fsPath, document); documents.push(document);
          }
          return document;
        }
        const { language, content } = input;
        assert.equal(language, 'sql');
        const document = { uri: { toString: () => 'untitled:sqlserver-' + documents.length },
          languageId: language, getText: () => content };
        documents.push(document);
        return document;
      } },
    EventEmitter: class { event = noop; fire() {} dispose() {} },
    TreeItem: class { constructor(label, state) { this.label = label; this.collapsibleState = state; } },
    ThemeIcon: class { constructor(id) { this.id = id; } },
    TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
    commands: { registerCommand(name, handler) { commands.set(name, handler); return noop(); },
      executeCommand(name, ...args) { return commands.get(name)?.(...args); } },
    window: { registerTreeDataProvider: noop, createTreeView: () => ({ visible: true,
      onDidChangeActiveItem: noop, onDidChangeVisibility: noop, dispose() {} }),
      async showErrorMessage(message) { errors.push(message); },
      async showInputBox() { return 'one-time-secret'; },
      async showTextDocument(document) {
        this.activeTextEditor = { document, selection: { isEmpty: true } };
      } }
  };
  const context = { subscriptions: [], globalStorageUri: vscode.Uri.file(storage), workspaceState: {
    get: (key, fallback) => values.get(key) ?? fallback,
    async update(key, value) { values.set(key, structuredClone(value)); }
  }, secrets: { async get() {}, async store() {}, async delete() {} } };
  const database = { connectMysql() { assert.fail('SQL Server must not connect to MySQL'); },
    disconnectMysql() {}, activeConnectionProfile: () => null, onDidChangeDatabase: noop,
    attachSqlServerSource(source) { tree = source; },
    attachSqlServerQueryRunner(handler) { queryRunner = handler; },
    selectedDatabaseExplorerItem: () => focused,
    refreshDatabaseExplorer() {},
    openJdbcTableData(request) { tableRequest = request; return 'central-table'; },
    publishJdbcResult(value) { published.push(value); return 'bottom-result'; } };
  const api = registerConnectionProfiles(context, vscode, { database, desktop: true,
    getMode: () => 'datagrip' });
  try {
    const adapter = api.sqlServerDialogAdapter;
    adapter.openSaved = async input => {
      passwordUsed = input.password;
      opened = { profileId: id, revision, connectionId: randomUUID(),
        connection: { product: 'Microsoft SQL Server', catalog: 'app' }, objects: [object] };
      return opened;
    };
    adapter.session = () => opened || null;
    adapter.objectRequest = target => {
      assert.equal(target.connectionId, opened.connectionId);
      return { key: 'table', table: 'people', sql: 'SELECT * FROM [dbo].[people]',
        source: 'SQL Server app', load: async () => ({ columns: [{ name: 'id' }], rows: [['1']] }) };
    };
    adapter.querySaved = async request => {
      assert.equal(request.connectionId, opened.connectionId);
      assert.equal(request.sql, 'SELECT 1;\n');
      return { columns: [{ name: 'id' }], rows: [['1']], truncated: false };
    };
    adapter.closeSaved = () => { disconnected = true; opened = undefined; };
    focused = tree.getChildren()[0];
    assert.equal(await vscode.commands.executeCommand('rocketbrain.sqlServer.openSaved',
      { profileId: id, revision }), opened);
    assert.equal(passwordUsed, 'one-time-secret');
    assert.equal(JSON.stringify(values.get(storageKey)).includes(passwordUsed), false);
    focused = tree.getChildren()[0];
    const children = tree.getChildren(focused);
    assert.equal(children[3].label, 'people');
    focused = children[3];
    assert.equal(await vscode.commands.executeCommand('rocketbrain.connections.openFocusedDatabaseObject'),
      'central-table');
    assert.equal(tableRequest.table, 'people');
    focused = tree.getChildren()[0];
    await vscode.commands.executeCommand('rocketbrain.connections.openFocusedDatabaseObject');
    assert.equal(documents.length, 1);
    const answer = await queryRunner(vscode.window.activeTextEditor);
    assert.deepEqual(answer, { handled: true, result: 'bottom-result' });
    assert.equal(published[0].source, 'SQL Server app');
    assert.deepEqual(published[0].report.rows, [['1']]);
    assert.equal(await vscode.commands.executeCommand('rocketbrain.sqlServer.run'), 'bottom-result');
    focused = tree.getChildren()[0];
    const firstDefault = await vscode.commands.executeCommand('rocketbrain.db.explorer.openSelectedDefaultConsole');
    const secondDefault = await vscode.commands.executeCommand('rocketbrain.db.explorer.openSelectedDefaultConsole');
    assert.equal(secondDefault, firstDefault);
    assert.equal(documents.length, 2, 'F4 reopens one SQL Server default editor');
    assert.equal(fileDocuments.size, 1);
    assert.deepEqual(await queryRunner(vscode.window.activeTextEditor),
      { handled: true, result: 'bottom-result' });
    api.releaseProviderConsoleBinding(vscode.window.activeTextEditor.document.uri);
    assert.deepEqual(await queryRunner(vscode.window.activeTextEditor), { handled: false });
    await vscode.commands.executeCommand('rocketbrain.db.explorer.openSelectedDefaultConsole');
    assert.deepEqual(await queryRunner(vscode.window.activeTextEditor),
      { handled: true, result: 'bottom-result' });
    opened = { ...opened, connectionId: randomUUID() };
    await assert.rejects(queryRunner(vscode.window.activeTextEditor), /connection changed/);
    focused = tree.getChildren()[0];
    await vscode.commands.executeCommand('rocketbrain.connections.disconnectSelectedSource');
    assert.equal(disconnected, true);
    assert.deepEqual(errors, []);
  } finally { await api.dispose(); await fs.rm(storage, { recursive: true, force: true }); }
});
