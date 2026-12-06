'use strict';

const { executeWorkspaceSelect, workspaceStatementAt } = require('./workspace-data-source');

function registerWorkspaceDataSource(context, vscode, { database, connections, isDataGripMode = () => true,
  execute = executeWorkspaceSelect } = {}) {
  const changed = new vscode.EventEmitter();
  const documents = new Map();
  let active = false, disposed = false, generation = 0, serial = 0, running = false;
  const subscriptions = [changed, vscode.workspace.onDidCloseTextDocument(document => {
    if (documents.delete(document.uri.toString())) changed.fire();
  })];
  const guard = expected => {
    if (disposed || !active || !vscode.workspace.isTrusted || expected !== generation) {
      throw Error('The Workspace data source changed or this project is no longer trusted. Open its current console.');
    }
  };
  const trusted = () => {
    if (disposed || !vscode.workspace.isTrusted) throw Error('Trust this project before using Workspace Data Source.');
  };
  const runCommand = (id, action) => subscriptions.push(vscode.commands.registerCommand(id, async (...args) => {
    try { return await action(...args); }
    catch (error) { await vscode.window.showErrorMessage('Workspace Data Source: ' + error.message); }
  }));

  async function newConsole() {
    trusted();
    if (!active) throw Error('Create Workspace Data Source in Database Explorer first.');
    const expected = generation;
    const candidates = connections.list().filter(row => /^[A-Za-z_][A-Za-z0-9_$]{0,63}$/.test(row.profile.name));
    const example = candidates[0] ? `#${candidates[0].profile.name}.table_name` : '#data_source.table_name';
    const content = '-- Workspace Data Source · SELECT only · MySQL/MariaDB profiles\n' +
      `SELECT * FROM ${example} LIMIT 100;\n`;
    const document = await vscode.workspace.openTextDocument({ language: 'sql', content });
    guard(expected);
    const key = document.uri.toString();
    const label = 'Workspace Console ' + ++serial;
    documents.set(key, { uri: document.uri, label, generation: expected });
    try { await vscode.window.showTextDocument(document, { preview: false }); }
    catch (error) { documents.delete(key); throw error; }
    changed.fire();
    return document.uri;
  }

  async function create() {
    trusted();
    if (active) return newConsole();
    active = true;
    generation++;
    changed.fire();
    try { return await newConsole(); }
    catch (error) { active = false; generation++; changed.fire(); throw error; }
  }

  async function remove() {
    trusted();
    if (!active) return;
    active = false;
    generation++;
    changed.fire();
  }

  async function runEditor(editor) {
    const binding = editor?.document && documents.get(editor.document.uri.toString());
    if (!binding) {
      if (editor?.document?.languageId === 'sql' &&
          /^-- Workspace Data Source\b/.test(editor.document.lineAt(0).text.trim())) {
        throw Error('This Workspace console is no longer attached. Create a current Workspace Data Source console.');
      }
      return { handled: false };
    }
    const expected = binding.generation;
    guard(expected);
    if (running) throw Error('Wait for the current Workspace query to finish.');
    const document = editor.document, version = document.version;
    const sql = editor.selection.isEmpty ? workspaceStatementAt(document.getText(),
      document.offsetAt(editor.selection.active)) : document.getText(editor.selection);
    running = true;
    const started = performance.now();
    try {
      const result = await execute(sql, { profiles: connections.list(),
        withProfile: connections.datasetProfileSource.withProfile }, () => {
        guard(expected);
        if (document.isClosed || document.version !== version) throw Error('The Workspace SQL changed. Run the current text again.');
      });
      guard(expected);
      if (document.isClosed || document.version !== version) throw Error('The Workspace SQL changed. Run the current text again.');
      const report = { ...result, durationMs: performance.now() - started };
      await database.publishJdbcResult({ sql, source: 'Workspace Data Source', report, editor });
      return { handled: true, result: report };
    } finally { running = false; }
  }

  const tree = {
    onDidChangeTreeData: changed.event,
    getTreeItem: item => item,
    getChildren(parent) {
      if (disposed || !active || !isDataGripMode()) return [];
      if (!parent) {
        const item = new vscode.TreeItem('Workspace', vscode.TreeItemCollapsibleState.Expanded);
        item.id = 'rocketbrain.workspaceDataSource';
        item.kind = 'workspace-profile';
        item.contextValue = 'rocketbrain.workspaceDataSource';
        item.iconPath = new vscode.ThemeIcon('database');
        item.description = 'in memory';
        return [item];
      }
      if (parent.kind !== 'workspace-profile') return [];
      return [...documents.values()].filter(row => row.generation === generation).map(row => {
        const item = new vscode.TreeItem(row.label, vscode.TreeItemCollapsibleState.None);
        item.id = row.uri.toString();
        item.kind = 'workspace-console';
        item.parent = parent;
        item.contextValue = 'rocketbrain.workspaceConsole';
        item.iconPath = new vscode.ThemeIcon('terminal');
        item.command = { command: 'rocketbrain.db.workspace.revealConsole', title: row.label,
          arguments: [row.uri.toString()] };
        return item;
      });
    }
  };

  runCommand('rocketbrain.db.workspace.create', create);
  runCommand('rocketbrain.db.workspace.newConsole', newConsole);
  runCommand('rocketbrain.db.workspace.remove', remove);
  runCommand('rocketbrain.db.workspace.revealConsole', async uri => {
    trusted();
    const row = documents.get(String(uri));
    if (!row || row.generation !== generation) throw Error('The console is no longer open. Create a new one.');
    await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(row.uri), { preview: false });
  });
  subscriptions.push(vscode.languages.registerCompletionItemProvider({ language: 'sql' }, {
    provideCompletionItems(document, position) {
      if (!documents.has(document.uri.toString()) || !active || !vscode.workspace.isTrusted) return [];
      const before = document.lineAt(position.line).text.slice(0, position.character);
      if (!/#[A-Za-z0-9_$]*$/.test(before)) return [];
      return connections.list().filter(row => /^[A-Za-z_][A-Za-z0-9_$]{0,63}$/.test(row.profile.name))
        .map(row => new vscode.CompletionItem(row.profile.name, vscode.CompletionItemKind.Reference));
    }
  }, '#'));
  database.attachWorkspaceDataSource(tree);
  database.attachWorkspaceQueryRunner(runEditor);
  const api = { tree, create, newConsole, remove, runEditor, isWorkspaceDocument: document =>
    Boolean(document && documents.has(document.uri.toString())),
  dispose() {
    disposed = true; active = false; generation++; documents.clear();
    for (const subscription of subscriptions) subscription.dispose();
  } };
  context.subscriptions.push(api);
  return api;
}

module.exports = { registerWorkspaceDataSource };
