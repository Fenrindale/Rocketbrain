'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { registerConnectionProfiles } = require('../src/db/connection-profiles-vscode');
const { storageKey } = require('../src/db/cockroach-dialog-adapter');

test('central CockroachDB tree actions route Connect, Edit, Duplicate, console and table result', async () => {
  const id = randomUUID(), revision = randomUUID(), jar = path.resolve('test', 'fixtures', 'postgresql.jar');
  const object = { catalog: 'rb_owned_102', schema: 'public', name: 'sample', kind: 'TABLE' };
  const saved = { id, revision, name: 'CockroachDB fixture', user: 'root', jar,
    connectionType: 'default', host: '127.0.0.1', port: 26757, database: 'rb_owned_102',
    schema: 'public', tlsMode: 'loopback', authMode: 'no-auth',
    approved: { jar, sha256: 'a'.repeat(64), size: 1200,
      driverClass: 'org.postgresql.Driver', libraries: [],
      classpathFingerprint: 'b'.repeat(64) } };
  const values = new Map([[storageKey, { version: 1, profiles: [saved] }]]);
  const commands = new Map(), dialogs = [], documents = [], published = [];
  const noop = () => ({ dispose() {} });
  let tree, queryRunner, focused, opened, tableRequest, disconnected = false;
  const vscode = {
    workspace: { isTrusted: true, onDidCloseTextDocument: noop,
      async openTextDocument({ language, content }) {
        assert.equal(language, 'sql');
        const document = { uri: { toString: () => 'untitled:cockroach-' + documents.length },
          languageId: language, getText: () => content };
        documents.push(document); return document;
      } },
    EventEmitter: class { event = noop; fire() {} dispose() {} },
    TreeItem: class { constructor(label, state) { this.label = label; this.collapsibleState = state; } },
    ThemeIcon: class { constructor(name) { this.id = name; } },
    TreeItemCollapsibleState: { None: 0, Collapsed: 1, Expanded: 2 },
    commands: { registerCommand(name, handler) { commands.set(name, handler); return noop(); },
      executeCommand(name, ...args) {
        if (name === 'rocketbrain.desktop.dataSourcesDialog') { dialogs.push(args[0]); return 'central-dialog'; }
        return commands.get(name)?.(...args);
      } },
    window: { registerTreeDataProvider: noop, createTreeView: () => ({ visible: true,
      onDidChangeActiveItem: noop, onDidChangeVisibility: noop, dispose() {} }),
      async showInputBox() { return ''; },
      async showTextDocument(document) { this.activeTextEditor = {
        document, selection: { isEmpty: true } }; } }
  };
  const context = { subscriptions: [], workspaceState: {
    get: (key, fallback) => values.get(key) ?? fallback,
    async update(key, value) { values.set(key, structuredClone(value)); }
  }, secrets: { async get() {}, async store() {}, async delete() {} } };
  const database = { connectMysql() { assert.fail('CockroachDB must not connect through MySQL'); },
    disconnectMysql() {}, activeConnectionProfile: () => null, onDidChangeDatabase: noop,
    attachCockroachSource(source) { tree = source; },
    attachCockroachQueryRunner(handler) { queryRunner = handler; },
    selectedDatabaseExplorerItem: () => focused,
    refreshDatabaseExplorer() {},
    openJdbcTableData(request) { tableRequest = request; return 'central-table'; },
    publishJdbcResult(value) { published.push(value); return 'bottom-result'; } };
  const api = registerConnectionProfiles(context, vscode, { database, desktop: true });
  try {
    const adapter = api.cockroachDialogAdapter;
    adapter.openSaved = async input => {
      assert.equal(input.password, '');
      opened = { profileId: id, revision, connectionId: randomUUID(),
        connection: { product: 'PostgreSQL', catalog: 'rb_owned_102', schema: 'public' }, objects: [object] };
      return opened;
    };
    adapter.session = () => opened || null;
    adapter.objectRequest = target => {
      assert.equal(target.connectionId, opened.connectionId);
      return { key: 'table', table: 'sample', sql: 'SELECT * FROM "public"."sample"',
        source: 'CockroachDB fixture', load: async () => ({ columns: [{ name: 'ID' }], rows: [['1']] }) };
    };
    adapter.querySaved = async request => {
      assert.equal(request.connectionId, opened.connectionId);
      return { columns: [{ name: 'ID' }], rows: [['1']], truncated: false };
    };
    adapter.closeSaved = () => { disconnected = true; opened = undefined; };
    focused = tree.getChildren()[0];
    assert.equal(await vscode.commands.executeCommand('rocketbrain.connections.editSelectedSource', focused), 'central-dialog');
    assert.deepEqual(dialogs.at(-1), { selectedId: id });
    assert.equal(await vscode.commands.executeCommand('rocketbrain.connections.duplicateSelectedSource', focused), 'central-dialog');
    assert.deepEqual(dialogs.at(-1), { selectedId: id, startDuplicate: true });
    assert.equal(await vscode.commands.executeCommand('rocketbrain.cockroach.openSaved', focused), opened);
    focused = tree.getChildren()[0];
    const children = tree.getChildren(focused);
    assert.equal(children.find(node => node.kind === 'cockroach-object').label, 'sample');
    assert.equal(await vscode.commands.executeCommand('rocketbrain.cockroach.openObject',
      children.find(node => node.kind === 'cockroach-object')), 'central-table');
    assert.equal(tableRequest.table, 'sample');
    await vscode.commands.executeCommand('rocketbrain.cockroach.newQuery');
    assert.equal(documents.length, 1);
    assert.equal(documents[0].getText(), 'SELECT * FROM "public"."sample";\n');
    assert.deepEqual(await queryRunner(vscode.window.activeTextEditor),
      { handled: true, result: 'bottom-result' });
    assert.equal(published[0].source, 'CockroachDB fixture');
    await vscode.commands.executeCommand('rocketbrain.cockroach.disconnect');
    assert.equal(disconnected, true);
  } finally { await api.dispose(); }
});
