'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');
const fsSync = require('node:fs');
const os = require('node:os');
const { randomUUID } = require('node:crypto');
const { registerConnectionProfiles } = require('../src/db/connection-profiles-vscode');
const { storageKey } = require('../src/db/oracle-dialog-adapter');
const manifest = require('../package.json');

test('Oracle Explorer profile opens a scoped SQL console and publishes its read-only result', async () => {
  const storage = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-oracle-default-'));
  const id = randomUUID(), revision = randomUUID();
  const jar = path.resolve('test', 'fixtures', 'approved-oracle-jdbc.jar');
  const object = { catalog: 'ORCL', schema: 'DEVELOPER', name: 'TASKS', kind: 'TABLE' };
  const saved = { id, revision, name: 'Oracle app', host: 'db.example.test', port: 1521,
    connectionType: 'sid', sid: 'ORCL', user: 'reader', jar, sha256: 'a'.repeat(64),
    size: 1200, classpathFingerprint: 'b'.repeat(64) };
  const values = new Map([[storageKey, { version: 1, profiles: [saved] }]]);
  const commands = new Map(), errors = [], information = [], documents = [], published = [], fileDocuments = new Map();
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
        const document = { uri: { toString: () => 'untitled:oracle-' + documents.length },
          languageId: language, getText: () => content };
        documents.push(document);
        return document;
      } },
    EventEmitter: class { event = noop; fire() {} dispose() {} },
    TreeItem: class { constructor(label, state) { this.label = label; this.collapsibleState = state; } },
    ThemeIcon: class { constructor(name) { this.id = name; } },
    TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
    commands: { registerCommand(name, handler) { commands.set(name, handler); return noop(); },
      executeCommand(name, ...args) { return commands.get(name)?.(...args); } },
    window: { registerTreeDataProvider: noop, createTreeView: () => ({ visible: true,
      onDidChangeActiveItem: noop, onDidChangeVisibility: noop, dispose() {} }),
      async showErrorMessage(message) { errors.push(message); },
      async showInformationMessage(message) { information.push(message); },
      async showInputBox() { return 'one-time-secret'; },
      async showTextDocument(document) {
        this.activeTextEditor = { document, selection: { isEmpty: true } };
      } }
  };
  const context = { subscriptions: [], globalStorageUri: vscode.Uri.file(storage), workspaceState: {
    get: (key, fallback) => values.get(key) ?? fallback,
    async update(key, value) { values.set(key, structuredClone(value)); }
  }, secrets: { async get() {}, async store() {}, async delete() {} } };
  const database = { connectMysql() { assert.fail('Oracle must not connect to MySQL'); },
    disconnectMysql() {}, activeConnectionProfile: () => null, onDidChangeDatabase: noop,
    attachOracleSource(source) { tree = source; },
    attachOracleQueryRunner(handler) { queryRunner = handler; },
    selectedDatabaseExplorerItem: () => focused,
    refreshDatabaseExplorer() {},
    openJdbcTableData(request) { tableRequest = request; return 'central-table'; },
    publishJdbcResult(value) { published.push(value); return 'bottom-result'; } };
  const api = registerConnectionProfiles(context, vscode, { database, desktop: true,
    getMode: () => 'datagrip' });
  try {
    const adapter = api.oracleDialogAdapter;
    adapter.openSaved = async input => {
      passwordUsed = input.password;
      opened = { id, revision, connectionId: randomUUID(),
        catalog: { connection: { product: 'Oracle' }, objects: [object] } };
      return opened;
    };
    adapter.active = () => opened || null;
    adapter.objectRequest = target => {
      assert.equal(target.connectionId, opened.connectionId);
      return { key: 'table', table: 'TASKS', sql: 'SELECT * FROM DEVELOPER.TASKS',
        source: 'Oracle app', load: async () => ({ columns: [{ name: 'ID' }], rows: [['7']] }) };
    };
    adapter.querySaved = async request => {
      assert.equal(request.connectionId, opened.connectionId);
      assert.equal(request.sql, 'SELECT * FROM DEVELOPER.TASKS;\n');
      return { columns: [{ name: 'ID' }], rows: [['7']], truncated: false };
    };
    adapter.closeSaved = () => { disconnected = true; opened = undefined; };
    focused = tree.getChildren()[0];
    assert.equal(await vscode.commands.executeCommand('rocketbrain.oracle.openSaved',
      { profileId: id, revision }), opened);
    assert.equal(passwordUsed, 'one-time-secret');
    assert.equal(JSON.stringify(values.get(storageKey)).includes(passwordUsed), false);
    focused = tree.getChildren()[0];
    const [table] = tree.getChildren(focused);
    assert.equal(table.contextValue, 'rocketbrain.oracleTable');
    focused = table;
    assert.equal(await vscode.commands.executeCommand('rocketbrain.connections.openFocusedDatabaseObject'),
      'central-table');
    assert.equal(tableRequest.table, 'TASKS');
    assert.equal(await vscode.commands.executeCommand('rocketbrain.oracle.openObject', table), 'central-table');
    focused = tree.getChildren()[0];
    await vscode.commands.executeCommand('rocketbrain.connections.openFocusedDatabaseObject');
    assert.equal(documents.length, 1);
    await vscode.commands.executeCommand('rocketbrain.connections.openDedicatedConsole');
    assert.equal(documents.length, 2);
    assert.equal(information.length, 2);
    assert.match(information[0], /limited read-only console/);
    assert.equal(documents[0].getText(), 'SELECT * FROM DEVELOPER.TASKS;\n');
    assert.deepEqual(await queryRunner(vscode.window.activeTextEditor),
      { handled: true, result: 'bottom-result' });
    assert.equal(published[0].source, 'Oracle app');
    assert.deepEqual(published[0].report.rows, [['7']]);
    assert.equal(await vscode.commands.executeCommand('rocketbrain.oracle.run'), 'bottom-result');
    focused = tree.getChildren()[0];
    const firstDefault = await vscode.commands.executeCommand('rocketbrain.db.explorer.openSelectedDefaultConsole');
    const secondDefault = await vscode.commands.executeCommand('rocketbrain.db.explorer.openSelectedDefaultConsole');
    assert.equal(secondDefault, firstDefault);
    assert.equal(documents.length, 3, 'F4 reopens one Oracle default editor');
    assert.equal(fileDocuments.size, 1);
    assert.deepEqual(await queryRunner(vscode.window.activeTextEditor),
      { handled: true, result: 'bottom-result' });
    opened = { ...opened, connectionId: randomUUID() };
    await assert.rejects(queryRunner(vscode.window.activeTextEditor), /connection changed/);
    const itemMenus = manifest.contributes.menus['view/item/context'];
    for (const name of ['rocketbrain.oracle.newQuery', 'rocketbrain.oracle.openObject',
      'rocketbrain.oracle.disconnect']) {
      assert.ok(manifest.contributes.commands.some(item => item.command === name));
      assert.ok(itemMenus.some(item => item.command === name && item.when.includes('rocketbrain.databases')));
    }
    focused = tree.getChildren()[0];
    await vscode.commands.executeCommand('rocketbrain.connections.disconnectSelectedSource');
    assert.equal(disconnected, true);
    assert.deepEqual(errors, []);
  } finally { await api.dispose(); await fs.rm(storage, { recursive: true, force: true }); }
});
