'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { createDatabaseExplorerActions } = require('../src/db/database-explorer-actions-vscode');
const { registerWorkspaceDataSource } = require('../src/db/workspace-data-source-vscode');

test('Database Explorer Add menu invokes Workspace Data Source creation', async () => {
  let entries, invoked;
  const vscode = {
    workspace: { isTrusted: true },
    window: { showQuickPick: async choices => {
      entries = choices.map(item => item.label);
      return choices.find(item => item.label === 'Workspace Data Source');
    } },
    commands: { executeCommand: async command => { invoked = command; } }
  };
  const actions = createDatabaseExplorerActions(vscode, {
    database: {}, dbConnections: { list: () => [] }, getMode: () => 'datagrip'
  });
  await actions.newObject();
  assert.ok(entries.includes('Workspace Data Source'));
  assert.equal(invoked, 'rocketbrain.db.workspace.create');
});

test('creation adds one Explorer node, opens a console immediately and routes its SQL to results', async () => {
  const commands = new Map(), opened = [], published = [];
  let queryRunner, tree;
  class EventEmitter { constructor() { this.event = () => ({ dispose() {} }); } fire() {} dispose() {} }
  class TreeItem { constructor(label, collapsibleState) { this.label = label; this.collapsibleState = collapsibleState; } }
  class ThemeIcon { constructor(id) { this.id = id; } }
  class CompletionItem { constructor(label) { this.label = label; } }
  const document = { uri: { toString: () => 'untitled:workspace-1' }, languageId: 'sql',
    version: 1, isClosed: false, getText: () => 'SELECT * FROM #MySQL.person', offsetAt: () => 10,
    lineAt: () => ({ text: '-- Workspace Data Source' }) };
  const vscode = {
    EventEmitter, TreeItem, ThemeIcon, CompletionItem,
    CompletionItemKind: { Reference: 1 }, TreeItemCollapsibleState: { Expanded: 2, None: 0 },
    workspace: { isTrusted: true, onDidCloseTextDocument: () => ({ dispose() {} }),
      openTextDocument: async () => document },
    window: { showTextDocument: async item => { opened.push(item.uri.toString()); },
      showErrorMessage: async message => { throw Error(message); } },
    commands: { registerCommand: (name, callback) => {
      commands.set(name, callback); return { dispose() {} };
    } },
    languages: { registerCompletionItemProvider: () => ({ dispose() {} }) }
  };
  const context = { subscriptions: [] };
  const database = {
    attachWorkspaceDataSource: value => { tree = value; },
    attachWorkspaceQueryRunner: value => { queryRunner = value; },
    publishJdbcResult: async report => { published.push(report); }
  };
  const connections = { list: () => [{ id: 'mysql', revision: 1,
    profile: { name: 'MySQL', database: 'app' } }],
    datasetProfileSource: { withProfile: async () => {} } };
  const api = registerWorkspaceDataSource(context, vscode, { database, connections,
    execute: async () => ({ columns: [{ name: 'id' }], rows: [[1]], rowCount: 1 }) });
  try {
    assert.equal(tree.getChildren().length, 0);
    assert.equal((await commands.get('rocketbrain.db.workspace.create')()).toString(), document.uri.toString());
    assert.deepEqual(opened, ['untitled:workspace-1']);
    const roots = tree.getChildren();
    assert.equal(roots.length, 1);
    assert.equal(roots[0].contextValue, 'rocketbrain.workspaceDataSource');
    assert.equal(tree.getChildren(roots[0]).length, 1);
    const outcome = await queryRunner({ document, selection: { isEmpty: true, active: {} }, viewColumn: 1 });
    assert.equal(outcome.result.rowCount, 1);
    assert.equal(published[0].source, 'Workspace Data Source');
    await commands.get('rocketbrain.db.workspace.remove')();
    assert.equal(tree.getChildren().length, 0);
    await assert.rejects(queryRunner({ document, selection: { isEmpty: true, active: {} } }), /changed or this project/);
  } finally { api.dispose(); }
});
