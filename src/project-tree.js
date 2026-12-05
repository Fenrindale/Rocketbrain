'use strict';

const path = require('node:path');
const { normalizeScopes, scopeVisible } = require('./project-scopes');

const HIDDEN = new Set(['.git', 'node_modules', 'dist', 'target', '.vscode-test']);
const EXCLUDED = new Set(['dist', 'target']);
const VIEW_MODES = Object.freeze(['project', 'packages', 'projectFiles', 'openFiles']);
const DEFAULT_OPTIONS = Object.freeze({
  modules: false, excludedFiles: false, compactMiddlePackages: true,
  flattenPackages: false, fileDetails: false, foldersOnTop: true,
  sortBy: 'name', previewTab: false, openSingleClick: false,
  alwaysSelectOpenedFile: false
});
const SOURCE_ROOTS = Object.freeze([
  'src/main/java', 'src/test/java', 'src/main/kotlin', 'src/test/kotlin',
  'src/main/resources', 'src/test/resources'
]);
const SELECT_IN = 'rocketbrain.project.selectIn';
const COPY_REFERENCE = 'rocketbrain.project.copyReference';
const COPY_PATH = 'rocketbrain.project.copyPath';
const nativeExplorer = 'workbench.files.action.showActiveFileInExplorer';
const systemExplorer = 'revealFileInOS';
const samePath = (left, right) => path.relative(left, right) === '';
const localUri = uri => uri?.scheme === 'file' && !uri.authority && !uri.query && !uri.fragment &&
  typeof uri.fsPath === 'string' && path.isAbsolute(uri.fsPath);

class ProjectTree {
  constructor(vscode, { sourceRoots = () => [], importedProjects = () => [] } = {}) {
    this.vscode = vscode;
    this.events = new vscode.EventEmitter();
    this.onDidChangeTreeData = this.events.event;
    this.viewMode = 'project';
    this.scopes = [];
    this.options = { ...DEFAULT_OPTIONS };
    this.sourceRoots = sourceRoots;
    this.importedProjects = importedProjects;
    this.activateCommand = 'vscode.open';
  }

  getTreeItem(item) { return item; }
  getParent(item) { return item.parent; }

  getState() { return { viewMode: this.viewMode, options: { ...this.options },
    scopes: this.scopes.map(scope => ({ ...scope, include: [...scope.include], exclude: [...scope.exclude] })) }; }
  restoreState(value) {
    if (!value || typeof value !== 'object') return false;
    let scopes = [];
    try { scopes = normalizeScopes(value.scopes || []); }
    catch { /* Ignore an invalid or outdated saved scope instead of exposing its paths. */ }
    const viewMode = VIEW_MODES.includes(value.viewMode) || scopes.some(scope => scope.id === value.viewMode)
      ? value.viewMode : 'project';
    const options = { ...DEFAULT_OPTIONS };
    for (const [key, original] of Object.entries(DEFAULT_OPTIONS)) {
      const next = value.options?.[key];
      if (typeof original === 'boolean' && typeof next === 'boolean') options[key] = next;
      else if (key === 'sortBy' && ['name', 'type', 'modifiedNewest', 'modifiedOldest'].includes(next)) options[key] = next;
    }
    if (options.previewTab) options.openSingleClick = true;
    this.viewMode = viewMode;
    this.scopes = scopes;
    this.options = options;
    this.refresh();
    return true;
  }
  setViewMode(value) {
    if (!this.hasView(value)) throw Error('Choose a current Project view.');
    if (this.viewMode === value) return false;
    this.viewMode = value;
    this.refresh();
    return true;
  }
  hasView(value) { return VIEW_MODES.includes(value) || this.scopes.some(scope => scope.id === value); }
  views() { return [...VIEW_MODES.map(id => ({ id, label: {
    project: 'Project', packages: 'Packages', projectFiles: 'Project Files', openFiles: 'Open Files'
  }[id] })), ...this.scopes.map(scope => ({ id: scope.id, label: scope.name }))]; }
  setScopes(value) {
    const scopes = normalizeScopes(value);
    this.scopes = scopes;
    if (!this.hasView(this.viewMode)) this.viewMode = 'projectFiles';
    this.refresh();
    return this.getState();
  }
  currentScope() { return this.scopes.find(scope => scope.id === this.viewMode); }
  inScope(uri, directory) {
    const scope = this.currentScope(), folder = this.containingFolder(uri);
    if (!scope || !folder) return false;
    const relative = path.relative(folder.uri.fsPath, uri.fsPath).split(path.sep).join('/');
    return scopeVisible(scope, relative, directory);
  }
  setOption(name, value) {
    if (!Object.hasOwn(DEFAULT_OPTIONS, name)) throw Error('Choose a Project view option.');
    if (name === 'sortBy' ? !['name', 'type', 'modifiedNewest', 'modifiedOldest'].includes(value) : typeof value !== 'boolean') {
      throw Error('Choose a valid Project view option value.');
    }
    if (name === 'openSingleClick' && !value && this.options.previewTab) {
      throw Error('Disable Preview Tab before turning off single-click opening.');
    }
    if (this.options[name] === value) return false;
    this.options[name] = value;
    if (name === 'previewTab' && value) this.options.openSingleClick = true;
    this.refresh();
    return true;
  }
  setSourceRoots(provider) {
    if (typeof provider !== 'function') throw Error('Provide a current Java source root provider.');
    this.sourceRoots = provider;
    this.refresh();
  }
  setImportedProjects(provider) {
    if (typeof provider !== 'function') throw Error('Provide a current imported Java project provider.');
    this.importedProjects = provider;
    this.refresh();
  }
  externalLibraries() {
    let projects;
    try { projects = this.importedProjects(); }
    catch { return []; }
    if (!Array.isArray(projects)) return [];
    const seen = new Set(), libraries = [];
    for (const project of projects) {
      for (const library of Array.isArray(project?.libraries) ? project.libraries : []) {
        if (library?.unavailable || typeof library?.path !== 'string' || !path.isAbsolute(library.path)) continue;
        const key = path.normalize(library.path).toLocaleLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        libraries.push(library);
      }
    }
    return libraries.sort((a, b) => path.basename(a.path).localeCompare(path.basename(b.path)));
  }
  setActivateCommand(command) {
    if (typeof command !== 'string' || !command) throw Error('Choose a Project activation command.');
    this.activateCommand = command;
    this.refresh();
  }

  workspaceFolders() {
    return (this.vscode.workspace.workspaceFolders || []).filter(folder => localUri(folder.uri));
  }
  containingFolder(uri) {
    return this.workspaceFolders().filter(folder => {
      const relative = path.relative(folder.uri.fsPath, uri.fsPath);
      return !path.isAbsolute(relative) && relative !== '..' && !relative.startsWith('..' + path.sep);
    }).sort((a, b) => b.uri.fsPath.length - a.uri.fsPath.length)[0];
  }
  async availableSourceRoots({ includeFallback = true } = {}) {
    const { Uri, workspace, FileType } = this.vscode;
    const roots = new Map();
    let imported = [];
    try { imported = this.sourceRoots() || []; }
    catch { /* A Java model may still be importing. Use detected source sets. */ }
    for (const source of imported) {
      const uri = typeof source === 'string' ? Uri.file(source) : source?.uri || (source?.path && Uri.file(source.path));
      if (!localUri(uri) || !this.containingFolder(uri) || source?.unavailable) continue;
      roots.set(uri.toString(), uri);
    }
    if (!roots.size) for (const folder of this.workspaceFolders()) {
      for (const candidate of SOURCE_ROOTS) {
        const uri = Uri.joinPath(folder.uri, ...candidate.split('/'));
        try {
          const stat = await workspace.fs.stat(uri);
          if (stat.type & FileType.Directory) roots.set(uri.toString(), uri);
        } catch { /* A source set may not exist in this workspace. */ }
      }
    }
    if (!roots.size && includeFallback) for (const folder of this.workspaceFolders()) roots.set(folder.uri.toString(), folder.uri);
    return [...roots.values()].sort((a, b) => a.fsPath.localeCompare(b.fsPath));
  }
  async openFileUris() {
    const tabs = (this.vscode.window.tabGroups?.all || []).flatMap(group => group.tabs || []);
    const uris = tabs.flatMap(tab => tab.input?.uri ? [tab.input.uri] : []);
    return [...new Map(uris.filter(uri => localUri(uri) && this.containingFolder(uri))
      .map(uri => [uri.toString(), uri])).values()];
  }
  sourceItem(uri, parent) {
    const folder = this.containingFolder(uri);
    const relative = folder && path.relative(folder.uri.fsPath, uri.fsPath);
    const row = this.item(uri, true, relative || folder?.name || path.basename(uri.fsPath), parent);
    row.nodeKind = 'sourceRoot';
    row.sourceRoot = uri;
    return row;
  }
  withFileDetails(row, stat) {
    if (this.options.fileDetails && stat) row.description =
      `${stat.size || 0} B · ${new Date(stat.mtime).toLocaleString()}`;
    return row;
  }
  async packageChildren(parent) {
    const { FileType, Uri } = this.vscode;
    const source = parent.sourceRoot || parent.resourceUri;
    const entries = await this.readEntries(parent.resourceUri);
    if (parent.nodeKind === 'packageFlat') {
      return entries.filter(([, kind]) => !(kind & FileType.Directory))
        .map(([name, , stat]) => this.withFileDetails(
          this.item(Uri.joinPath(parent.resourceUri, name), false, name, parent), stat));
    }
    if (parent.nodeKind === 'sourceRoot' && this.options.flattenPackages) {
      const found = [], queue = [parent.resourceUri];
      while (queue.length) {
        if (found.length > 5000) throw Error('The flattened package view exceeds 5000 directories. Use the hierarchical view.');
        const directory = queue.shift();
        const children = await this.readEntries(directory);
        for (const [name, kind] of children) if (kind & FileType.Directory) {
          const uri = Uri.joinPath(directory, name);
          queue.push(uri);
          const row = this.item(uri, true, path.relative(source.fsPath, uri.fsPath).split(path.sep).join('.'), parent);
          row.nodeKind = 'packageFlat'; row.sourceRoot = source;
          found.push(row);
        }
      }
      const files = entries.filter(([, kind]) => !(kind & FileType.Directory))
        .map(([name, , stat]) => this.withFileDetails(
          this.item(Uri.joinPath(parent.resourceUri, name), false, name, parent), stat));
      return [...found.sort((a, b) => a.label.localeCompare(b.label)), ...files];
    }
    const rows = [];
    for (const [name, kind, stat] of entries) {
      let uri = Uri.joinPath(parent.resourceUri, name), label = name;
      if (kind & FileType.Directory && this.options.compactMiddlePackages) {
        for (let depth = 0; depth < 32; depth++) {
          const childEntries = await this.readEntries(uri);
          if (childEntries.length !== 1 || !(childEntries[0][1] & FileType.Directory)) break;
          label += '.' + childEntries[0][0];
          uri = Uri.joinPath(uri, childEntries[0][0]);
        }
      }
      const row = this.item(uri, Boolean(kind & FileType.Directory), label, parent);
      if (kind & FileType.Directory) { row.nodeKind = 'package'; row.sourceRoot = source; }
      rows.push(this.withFileDetails(row, stat));
    }
    return rows;
  }
  async readEntries(uri) {
    const { workspace, FileType } = this.vscode;
    const entries = (await workspace.fs.readDirectory(uri)).filter(([name]) =>
      !HIDDEN.has(name) || this.viewMode === 'project' && this.options.excludedFiles && EXCLUDED.has(name));
    const needStat = this.options.fileDetails || this.options.sortBy.startsWith('modified');
    const decorated = await Promise.all(entries.map(async ([name, kind]) => {
      let stat;
      if (needStat) try { stat = await workspace.fs.stat(this.vscode.Uri.joinPath(uri, name)); } catch { /* Keep the file visible. */ }
      return { name, kind, stat };
    }));
    decorated.sort((a, b) => {
      if (this.options.foldersOnTop) {
        const directories = Number(Boolean(b.kind & FileType.Directory)) - Number(Boolean(a.kind & FileType.Directory));
        if (directories) return directories;
      }
      if (this.options.sortBy.startsWith('modified')) {
        const delta = (b.stat?.mtime || 0) - (a.stat?.mtime || 0);
        if (delta) return this.options.sortBy === 'modifiedNewest' ? delta : -delta;
      }
      if (this.options.sortBy === 'type') {
        const extension = path.extname(a.name).localeCompare(path.extname(b.name));
        if (extension) return extension;
      }
      return a.name.localeCompare(b.name);
    });
    return decorated.map(row => [row.name, row.kind, row.stat]);
  }

  async getChildren(parent) {
    const { FileType, TreeItemCollapsibleState, Uri } = this.vscode;
    if (!parent) {
      if (this.viewMode === 'packages') {
        const sources = await this.availableSourceRoots();
        if (this.options.modules) return this.workspaceFolders().map(folder => {
          const row = this.item(folder.uri, true, folder.name);
          row.nodeKind = 'module'; row.collapsibleState = TreeItemCollapsibleState.Expanded;
          return row;
        });
        return sources.map(uri => this.sourceItem(uri));
      }
      if (this.viewMode === 'openFiles') {
        const uris = await this.openFileUris();
        const folderIds = new Set(uris.map(uri => this.containingFolder(uri)?.uri.toString()));
        return this.workspaceFolders().filter(folder => folderIds.has(folder.uri.toString())).map(folder => {
          const row = this.item(folder.uri, true, folder.name);
          row.nodeKind = 'openFilesRoot'; row.collapsibleState = TreeItemCollapsibleState.Expanded;
          return row;
        });
      }
      const folders = this.currentScope() ? this.workspaceFolders().filter(folder => this.inScope(folder.uri, true))
        : (this.vscode.workspace.workspaceFolders || []);
      const roots = folders.map(folder => {
        const item = this.item(folder.uri, true, folder.name);
        item.collapsibleState = TreeItemCollapsibleState.Expanded;
        return item;
      });
      if (this.viewMode === 'project' && roots.length && this.externalLibraries().length) {
        const libraries = new this.vscode.TreeItem('External Libraries', TreeItemCollapsibleState.Collapsed);
        libraries.id = 'rocketbrain.project.externalLibraries';
        libraries.nodeKind = 'externalLibraries';
        libraries.contextValue = 'rocketbrain.project.externalLibraries';
        roots.push(libraries);
      }
      return roots;
    }
    try {
      if (parent.nodeKind === 'externalLibraries') return this.externalLibraries().map(library => {
        const row = new this.vscode.TreeItem(path.basename(library.path), TreeItemCollapsibleState.None);
        row.id = `rocketbrain.project.library:${path.normalize(library.path)}`;
        row.nodeKind = 'library';
        row.contextValue = 'rocketbrain.project.library';
        row.resourceUri = Uri.file(library.path);
        row.description = library.kind === 'modulepath' ? 'Module path' : 'Class path';
        row.tooltip = library.path;
        row.parent = parent;
        return row;
      });
      if (this.viewMode === 'packages') {
        if (parent.nodeKind === 'module') return (await this.availableSourceRoots())
          .filter(uri => this.containingFolder(uri)?.uri.toString() === parent.resourceUri.toString())
          .map(uri => this.sourceItem(uri, parent));
        return this.packageChildren(parent);
      }
      if (this.viewMode === 'openFiles') return (await this.openFileUris())
        .filter(uri => this.containingFolder(uri)?.uri.toString() === parent.resourceUri.toString())
        .map(uri => this.item(uri, false, path.relative(parent.resourceUri.fsPath, uri.fsPath), parent));
      return (await this.readEntries(parent.resourceUri))
        .filter(([name, kind]) => !this.currentScope() ||
          this.inScope(Uri.joinPath(parent.resourceUri, name), Boolean(kind & FileType.Directory)))
        .map(([name, kind, stat]) => {
          return this.withFileDetails(this.item(Uri.joinPath(parent.resourceUri, name),
            Boolean(kind & FileType.Directory), name, parent), stat);
        });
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
    row.viewMode = this.viewMode;
    if (directory) row.contextValue = 'rocketbrain.project.directory';
    else {
      row.contextValue = 'rocketbrain.project.file';
      row.command = { command: this.activateCommand, title: 'Open File', arguments: [uri] };
    }
    return row;
  }

  async findFile(uri) {
    const folder = localUri(uri) && this.containingFolder(uri);
    if (!folder || !localUri(folder.uri)) return;
    const relative = path.relative(folder.uri.fsPath, uri.fsPath);
    if (!relative || relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) return;
    let nodes = await this.getChildren();
    for (let depth = 0; depth < 64; depth++) {
      const direct = nodes.find(item => item.command && samePath(item.resourceUri.fsPath, uri.fsPath));
      if (direct) return direct;
      const ancestors = nodes.filter(item => item.contextValue === 'rocketbrain.project.directory' &&
        !path.isAbsolute(path.relative(item.resourceUri.fsPath, uri.fsPath)) &&
        !path.relative(item.resourceUri.fsPath, uri.fsPath).startsWith('..' + path.sep) &&
        path.relative(item.resourceUri.fsPath, uri.fsPath) !== '..');
      if (!ancestors.length) return;
      const next = ancestors.sort((a, b) => b.resourceUri.fsPath.length - a.resourceUri.fsPath.length)[0];
      nodes = await this.getChildren(next);
    }
  }

  async findPath(uri) {
    const folder = localUri(uri) && this.containingFolder(uri);
    if (!folder || !localUri(folder.uri)) return;
    let nodes = await this.getChildren();
    for (let depth = 0; depth < 64; depth++) {
      const direct = nodes.find(item => localUri(item.resourceUri) &&
        samePath(item.resourceUri.fsPath, uri.fsPath));
      if (direct) return direct;
      const ancestors = nodes.filter(item => item.contextValue === 'rocketbrain.project.directory' &&
        localUri(item.resourceUri) && !path.isAbsolute(path.relative(item.resourceUri.fsPath, uri.fsPath)) &&
        !path.relative(item.resourceUri.fsPath, uri.fsPath).startsWith('..' + path.sep) &&
        path.relative(item.resourceUri.fsPath, uri.fsPath) !== '..');
      if (!ancestors.length) return;
      const next = ancestors.sort((a, b) => b.resourceUri.fsPath.length - a.resourceUri.fsPath.length)[0];
      nodes = await this.getChildren(next);
    }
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
