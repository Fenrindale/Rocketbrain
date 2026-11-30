'use strict';

const path = require('node:path');

const HIDDEN = new Set(['.git', '.idea', 'node_modules', 'dist', 'target', '.vscode-test']);
const SELECT_IN = 'rocketbrain.project.selectIn';
const COPY_REFERENCE = 'rocketbrain.project.copyReference';
const COPY_PATH = 'rocketbrain.project.copyPath';
const nativeExplorer = 'workbench.files.action.showActiveFileInExplorer';
const systemExplorer = 'revealFileInOS';
const samePath = (left, right) => path.relative(left, right) === '';
const localUri = uri => uri?.scheme === 'file' && !uri.authority && !uri.query && !uri.fragment;

class ProjectTree {
  constructor(vscode) {
    this.vscode = vscode;
    this.events = new vscode.EventEmitter();
    this.onDidChangeTreeData = this.events.event;
  }

  getTreeItem(item) { return item; }
  getParent(item) { return item.parent; }

  async getChildren(parent) {
    const { workspace, FileType, TreeItemCollapsibleState, Uri } = this.vscode;
    if (!parent) {
      return (workspace.workspaceFolders || []).map(folder => {
        const item = this.item(folder.uri, true, folder.name);
        item.collapsibleState = TreeItemCollapsibleState.Expanded;
        return item;
      });
    }
    try {
      return (await workspace.fs.readDirectory(parent.resourceUri))
        .filter(([name]) => !HIDDEN.has(name))
        .sort((a, b) => Number(b[1] === FileType.Directory) - Number(a[1] === FileType.Directory) || a[0].localeCompare(b[0]))
        .map(([name, kind]) => this.item(Uri.joinPath(parent.resourceUri, name), kind === FileType.Directory, name, parent));
    } catch {
      return [];
    }
  }

  item(uri, directory, label, parent) {
    const { TreeItem, TreeItemCollapsibleState } = this.vscode;
    const row = new TreeItem(label, directory ? TreeItemCollapsibleState.Collapsed : TreeItemCollapsibleState.None);
    row.id = uri.toString();
    row.resourceUri = uri;
    row.parent = parent;
    if (directory) row.contextValue = 'rocketbrain.project.directory';
    else row.command = { command: 'vscode.open', title: 'Open File', arguments: [uri] };
    return row;
  }

  async findFile(uri) {
    const folder = localUri(uri) && this.vscode.workspace.getWorkspaceFolder(uri);
    if (!folder || !localUri(folder.uri)) return;
    const relative = path.relative(folder.uri.fsPath, uri.fsPath);
    if (!relative || relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) return;
    let node = (await this.getChildren()).find(item => item.id === folder.uri.toString());
    for (const part of relative.split(path.sep)) {
      if (node?.contextValue !== 'rocketbrain.project.directory') return;
      const next = path.join(node.resourceUri.fsPath, part);
      node = (await this.getChildren(node)).find(item => samePath(item.resourceUri.fsPath, next));
    }
    return node?.command ? node : undefined;
  }

  refresh() { this.events.fire(); }
  dispose() { this.events.dispose(); }
}

function selectInProject(vscode, project, projectView) {
  return async () => {
    const document = vscode.window.activeTextEditor?.document;
    const uri = document?.uri;
    if (!localUri(uri) || document.isClosed || !vscode.workspace.getWorkspaceFolder(uri)) {
      void vscode.window.showInformationMessage('Open a workspace file to select it in a tool window.');
      return;
    }
    const commands = await vscode.commands.getCommands(true);
    const selected = await vscode.window.showQuickPick([
      { label: 'Project', detail: 'Reveal and select the current file in the Project tree' },
      ...(commands.includes(nativeExplorer) ? [{ label: 'Files', command: nativeExplorer }] : []),
      ...(commands.includes(systemExplorer) ? [{ label: 'Windows Explorer', command: systemExplorer }] : [])
    ], { title: 'Select In', placeHolder: 'Choose where to show the current file' });
    const stillOpen = () => !document.isClosed && vscode.window.activeTextEditor?.document === document &&
      vscode.workspace.getWorkspaceFolder(uri);
    if (!selected || !stillOpen()) return;
    if (selected.command === systemExplorer) return vscode.commands.executeCommand(systemExplorer, uri);
    if (selected.command === nativeExplorer) return vscode.commands.executeCommand(nativeExplorer);
    const item = await project.findFile(uri);
    if (!stillOpen()) return;
    if (!item) {
      void vscode.window.showInformationMessage('The current file is unavailable in the Project tree.');
      return;
    }
    await projectView.reveal(item, { select: true, focus: true });
  };
}

function copyProjectReference(vscode, projectView, { absolute = false } = {}) {
  return async contextItem => {
    const item = contextItem?.resourceUri ? contextItem : projectView.activeItem;
    const selected = item?.resourceUri;
    if (!projectView.visible || !localUri(selected) || typeof selected.fsPath !== 'string' ||
        !path.isAbsolute(selected.fsPath)) return;
    const folder = vscode.workspace.getWorkspaceFolder(selected);
    if (!localUri(folder?.uri)) return;
    const relative = path.relative(folder.uri.fsPath, selected.fsPath);
    if (relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) return;
    const editors = [vscode.window.activeTextEditor, ...(vscode.window.visibleTextEditors ?? [])];
    const editor = editors.find(editor => localUri(editor?.document?.uri) && !editor.document.isClosed &&
      samePath(editor.document.uri.fsPath, selected.fsPath));
    const line = editor?.selection?.active?.line;
    const suffix = item.contextValue !== 'rocketbrain.project.directory' && Number.isSafeInteger(line) && line >= 0
      ? ':' + (line + 1) : '';
    const reference = absolute ? selected.fsPath : (relative.split(path.sep).join('/') || '.') + suffix;
    await vscode.env.clipboard.writeText(reference);
    return reference;
  };
}

module.exports = { ProjectTree, SELECT_IN, selectInProject, COPY_REFERENCE, COPY_PATH, copyProjectReference };
