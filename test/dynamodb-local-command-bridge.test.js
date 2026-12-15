'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { registerConnectionProfiles } = require('../src/db/connection-profiles-vscode');
const { storageKey } = require('../src/db/dynamodb-local-dialog-adapter');
const { rowsBelow } = require('./helpers/tree-rows');

test('DynamoDB Local tree connects, edits, opens a table grid and runs its console', async () => {
  const id = randomUUID(), revision = randomUUID(), table = 'Orders';
  const values = new Map([[storageKey, { version: 1, profiles: [{ id, revision,
    name: 'DynamoDB fixture', host: '127.0.0.1', port: 8000, region: 'us-east-1' }] }]]);
  const commands = new Map(), dialogs = [], published = [], documents = [];
  const noop = () => ({ dispose() {} });
  let tree, queryRunner, focused, opened, tableRequest;
  const vscode = {
    workspace: { isTrusted: true, onDidCloseTextDocument: noop,
      async openTextDocument({ language, content }) {
        assert.equal(language, 'sql');
        const document = { uri: { toString: () => 'untitled:dynamodb-' + documents.length },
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
      async showTextDocument(document) { this.activeTextEditor = {
        document, selection: { isEmpty: true } }; } }
  };
  const context = { subscriptions: [], workspaceState: { get: (key, fallback) => values.get(key) ?? fallback,
    async update(key, value) { values.set(key, structuredClone(value)); } },
    secrets: { async get() {}, async store() {}, async delete() {} } };
  const database = { connectMysql() { assert.fail('DynamoDB must not connect through MySQL'); },
    disconnectMysql() {}, activeConnectionProfile: () => null, onDidChangeDatabase: noop,
    attachDynamoDbLocalSource(source) { tree = source; },
    attachDynamoDbLocalQueryRunner(handler) { queryRunner = handler; },
    selectedDatabaseExplorerItem: () => focused,
    refreshDatabaseExplorer() {},
    openJdbcTableData(request) { tableRequest = request; return 'central-table'; },
    publishJdbcResult(value) { published.push(value); return 'bottom-result'; } };
  const api = registerConnectionProfiles(context, vscode, { database, desktop: true });
  try {
    const adapter = api.dynamoDbLocalDialogAdapter;
    adapter.openSaved = async () => {
      opened = { profileId: id, revision, connectionId: randomUUID(), tables: [table] };
      return opened;
    };
    adapter.session = () => opened || null;
    adapter.objectRequest = target => {
      assert.equal(target.connectionId, opened.connectionId);
      return { key: 'table', table, sql: `SELECT * FROM "${table}"`, source: 'DynamoDB fixture',
        load: async () => ({ columns: [{ name: 'pk' }], rows: [['one']] }) };
    };
    adapter.querySaved = async request => {
      assert.equal(request.connectionId, opened.connectionId);
      return { columns: [{ name: 'pk' }], rows: [['one']], truncated: false };
    };
    adapter.closeSaved = () => { opened = undefined; };
    focused = tree.getChildren()[0];
    assert.equal(await vscode.commands.executeCommand('rocketbrain.connections.editSelectedSource', focused), 'central-dialog');
    assert.deepEqual(dialogs.at(-1), { selectedId: id });
    assert.equal(await vscode.commands.executeCommand('rocketbrain.dynamodbLocal.openSaved', focused), opened);
    focused = tree.getChildren()[0];
    const child = (await rowsBelow(tree, focused)).find(node => node.kind === 'dynamodb-local-table');
    assert.equal(child.label, table);
    assert.equal(await vscode.commands.executeCommand('rocketbrain.dynamodbLocal.openObject', child), 'central-table');
    assert.equal(tableRequest.table, table);
    await vscode.commands.executeCommand('rocketbrain.dynamodbLocal.newQuery');
    assert.equal(documents[0].getText(), `SELECT * FROM "${table}";\n`);
    assert.deepEqual(await queryRunner(vscode.window.activeTextEditor), { handled: true, result: 'bottom-result' });
    assert.equal(published[0].source, 'DynamoDB fixture');
    await vscode.commands.executeCommand('rocketbrain.dynamodbLocal.disconnect');
    assert.equal(opened, undefined);
  } finally { await api.dispose(); }
});
