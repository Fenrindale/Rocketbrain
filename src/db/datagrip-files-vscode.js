'use strict';

const { randomUUID } = require('node:crypto');

const viewId = 'rocketbrain.dbFiles';
const commands = {
  newScratch: 'rocketbrain.db.files.newScratch',
  newConsole: 'rocketbrain.db.files.newConsole',
  openConsole: 'rocketbrain.db.files.openConsole'
};
const scratchLanguages = [
  { label: 'SQL', extension: 'sql' },
  { label: 'JSON', extension: 'json' },
  { label: 'Plain Text', extension: 'txt' }
];

function registerDataGripFiles(context, vscode, { database, dbConnections } = {}) {
  const events = new vscode.EventEmitter(), subscriptions = [events];
  let disposed = false;
  const scratchDirectory = vscode.Uri.joinPath(context.globalStorageUri, 'scratches');
  const trusted = () => {
    if (disposed || !vscode.workspace.isTrusted) throw Error('Trust the workspace to manage DataGrip scratch files and consoles.');
  };
  const refresh = () => { if (!disposed) events.fire(); };
  const node = (label, kind, parent, collapsible) => {
    const item = new vscode.TreeItem(label, collapsible ? vscode.TreeItemCollapsibleState.Collapsed : vscode.TreeItemCollapsibleState.None);
    item.kind = kind;
    item.parent = parent;
    item.contextValue = 'rocketbrain.dbFiles.' + kind;
    return item;
  };
  const fileNode = (uri, label, isDirectory, parent) => {
    const item = node(label, isDirectory ? 'directory' : 'file', parent, isDirectory);
    item.resourceUri = uri;
    item.id = uri.toString();
    if (!isDirectory) item.command = { command: 'vscode.open', title: 'Open File', arguments: [uri] };
    return item;
  };
  const special = node('Scratches and Consoles', 'special', undefined, true);
  special.id = 'rocketbrain.dbFiles.special';
  const scratches = node('Scratch Files', 'scratches', special, true);
  scratches.id = 'rocketbrain.dbFiles.scratches';
  const consoles = node('Database Consoles', 'consoles', special, true);
  consoles.id = 'rocketbrain.dbFiles.consoles';

  const provider = {
    onDidChangeTreeData: events.event,
    getTreeItem: item => item,
    getParent: item => item.parent,
    async getChildren(parent) {
      if (!parent) return [
        ...(vscode.workspace.workspaceFolders || []).map((folder, index) => {
          const item = fileNode(folder.uri, folder.name, true);
          item.contextValue = index === 0 ? 'rocketbrain.dbFiles.projectRoot' : 'rocketbrain.dbFiles.attachedRoot';
          item.collapsibleState = vscode.TreeItemCollapsibleState.Expanded;
          return item;
        }), special
      ];
      if (parent.kind === 'special') return [scratches, consoles];
      if (parent.kind === 'consoles') {
        const profiles = new Map((dbConnections?.list() || []).map(record => [record.id, record.profile.name]));
        return (database?.profileSessionList() || []).filter(session => profiles.has(session.profileId)).map(session => {
          const item = node(`${profiles.get(session.profileId)} · SQL console ${session.id.split('-').at(-1)}`,
            'console', parent, false);
          item.id = `rocketbrain.dbFiles.console.${session.id}`;
          item.profileId = session.profileId;
          item.sessionId = session.id;
          item.description = session.needsReconnect ? 'Reconnect required' : session.inTransaction ? 'Transaction open' :
            session.connected ? 'Connected' : 'Disconnected';
          item.command = { command: commands.openConsole, title: 'Open Query Console',
            arguments: [{ profileId: session.profileId, sessionId: session.id }] };
          return item;
        });
      }
      const directory = parent.kind === 'scratches' ? scratchDirectory : parent.kind === 'directory' ? parent.resourceUri : undefined;
      if (!directory) return [];
      let children;
      try { children = await vscode.workspace.fs.readDirectory(directory); }
      catch (error) {
        if (parent.kind === 'scratches' && error?.code === 'FileNotFound') return [];
        throw error;
      }
      return children.sort((a, b) => Number(b[1] === vscode.FileType.Directory) - Number(a[1] === vscode.FileType.Directory) ||
        a[0].localeCompare(b[0])).map(([name, kind]) => fileNode(vscode.Uri.joinPath(directory, name), name,
        kind === vscode.FileType.Directory, parent));
    }
  };

  async function newScratch() {
    trusted();
    const choice = await vscode.window.showQuickPick(scratchLanguages, { title: 'New Scratch File',
      placeHolder: 'Choose a scratch file type' });
    if (!choice) return;
    trusted();
    await vscode.workspace.fs.createDirectory(scratchDirectory);
    const uri = vscode.Uri.joinPath(scratchDirectory, `scratch-${randomUUID()}.${choice.extension}`);
    await vscode.workspace.fs.writeFile(uri, new Uint8Array());
    const document = await vscode.workspace.openTextDocument(uri);
    trusted();
    await vscode.window.showTextDocument(document, { preview: false });
    refresh();
    return uri;
  }

  async function newConsole() {
    trusted();
    const choices = (dbConnections?.list() || []).map(record => ({ label: record.profile.name,
      description: record.profile.database, id: record.id, revision: record.revision }));
    if (!choices.length) throw Error('Add a data source before creating a query console.');
    const selected = await vscode.window.showQuickPick(choices, { title: 'New Query Console',
      placeHolder: 'Choose the data source for this console' });
    if (!selected) return;
    trusted();
    if (!dbConnections.list().some(record => record.id === selected.id && record.revision === selected.revision)) {
      throw Error('The selected data source changed. Choose it again.');
    }
    return vscode.commands.executeCommand('rocketbrain.connections.openDedicatedConsole', selected.id);
  }

  async function openConsole(target) {
    trusted();
    if (!target?.profileId || !target.sessionId || !database?.profileSessionList().some(session =>
      session.profileId === target.profileId && session.id === target.sessionId)) {
      throw Error('This query console is no longer open. Refresh Files.');
    }
    return vscode.commands.executeCommand('rocketbrain.connections.revealSession', target);
  }

  subscriptions.push(vscode.window.registerTreeDataProvider(viewId, provider));
  for (const [name, id] of Object.entries(commands)) subscriptions.push(vscode.commands.registerCommand(id, async (...args) => {
    try { return await ({ newScratch, newConsole, openConsole })[name](...args); }
    catch (error) { if (!disposed) await vscode.window.showErrorMessage('DataGrip Files: ' + error.message); }
  }));
  for (const event of ['onDidChangeWorkspaceFolders', 'onDidCreateFiles', 'onDidDeleteFiles', 'onDidRenameFiles']) {
    if (vscode.workspace[event]) subscriptions.push(vscode.workspace[event](refresh));
  }
  if (database?.onDidChangeProfileSessions) subscriptions.push(database.onDidChangeProfileSessions(refresh));
  return { provider, refresh, newScratch, newConsole, openConsole,
    dispose() { disposed = true; for (const subscription of subscriptions) subscription.dispose(); } };
}

module.exports = { viewId, commands, registerDataGripFiles };
