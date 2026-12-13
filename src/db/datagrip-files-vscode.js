'use strict';

const path = require('node:path');
const fs = require('node:fs/promises');
const { randomUUID } = require('node:crypto');
const { createManagedConsoleFiles, validateName } = require('./managed-console-files');
const { copyProjectFile, validateCopyName } = require('./project-file-copy');
const {localGlobalStorageUri} = require('./local-storage-uri');
const { providerDefaultConsoleType, assertProviderConsoleFile, listProviderConsoleSources,
  listProviderConsoleFiles, renameProviderConsole, deleteProviderConsole } =
  require('./provider-default-console');

async function relativeToTreeRoot(rootPath, targetPath) {
  const rootReal = await fs.realpath(rootPath);
  const rootStat = await fs.stat(rootPath, { bigint: true });
  let cursor = await fs.realpath(targetPath);
  const parts = [];
  for (;;) {
    const stat = await fs.stat(cursor, { bigint: true });
    if (path.relative(rootReal, cursor) === '' ||
        rootStat.ino > 0n && stat.dev === rootStat.dev && stat.ino === rootStat.ino) {
      return parts.join(path.sep);
    }
    const parent = path.dirname(cursor);
    if (parent === cursor) return null;
    parts.unshift(path.basename(cursor));
    cursor = parent;
  }
}

const viewId = 'rocketbrain.dbFiles';
const commands = {
  selectOpenedFile: 'rocketbrain.db.files.selectOpenedFile',
  newScratch: 'rocketbrain.db.files.newScratch',
  newConsole: 'rocketbrain.db.files.newConsole',
  openConsole: 'rocketbrain.db.files.openConsole',
  openDefaultConsole: 'rocketbrain.db.files.openDefaultConsole',
  pickSourceConsole: 'rocketbrain.db.files.pickSourceConsole',
  newDirectory: 'rocketbrain.db.files.newDirectory',
  renameConsole: 'rocketbrain.db.files.renameConsole',
  copyItem: 'rocketbrain.db.files.copyItem',
  openInRightSplit: 'rocketbrain.db.files.openInRightSplit',
  duplicateConsole: 'rocketbrain.db.files.duplicateConsole',
  moveConsole: 'rocketbrain.db.files.moveConsole',
  deleteConsole: 'rocketbrain.db.files.deleteConsole'
};
const scratchLanguages = [
  { label: 'SQL', extension: 'sql' },
  { label: 'JSON', extension: 'json' },
  { label: 'Plain Text', extension: 'txt' }
];
const profileIdPattern = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/iu;

function registerDataGripFiles(context, vscode, { database, dbConnections, jdbc, defaultProject, projectAnalysis,
  isDataGripMode = () => true } = {}) {
  const events = new vscode.EventEmitter(), subscriptions = [events];
  const storageUri = localGlobalStorageUri(context, vscode);
  const managed = createManagedConsoleFiles(storageUri);
  const scratchDirectory = vscode.Uri.joinPath(storageUri, 'scratches');
  let disposed = false, view, openedFileRevision = 0;
  const trusted = () => {
    if (disposed || !vscode.workspace.isTrusted) throw Error('Trust the workspace to manage DataGrip scratch files and consoles.');
  };
  const refresh = () => { if (!disposed) { events.fire(); if (view?.visible) publishOpenedFile(); } };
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
    const exclusion = projectAnalysis?.exclusionState?.(uri.fsPath);
    if (exclusion) {
      item.contextValue = `rocketbrain.dbFiles.excluded${isDirectory ? 'Directory' : 'File'}`;
      item.description = 'Excluded from project analysis';
      item.iconPath = new vscode.ThemeIcon('circle-slash');
    } else if (projectAnalysis?.isExcluded?.(uri.fsPath, isDirectory ? 'directory' : 'file')) {
      item.description = 'Inside excluded folder';
    }
    if (!isDirectory) item.command = { command: 'vscode.open', title: 'Open File', arguments: [uri] };
    return item;
  };
  const special = node('Scratches and Consoles', 'special', undefined, true);
  special.id = 'rocketbrain.dbFiles.special';
  const scratches = node('Scratch Files', 'scratches', special, true);
  scratches.id = 'rocketbrain.dbFiles.scratches';
  const consoles = node('Database Consoles', 'consoles', special, true);
  consoles.id = 'rocketbrain.dbFiles.consoles';
  const defaultNode = node('default', 'defaultProject', undefined, true);
  defaultNode.id = 'rocketbrain.dbFiles.defaultProject';
  defaultNode.contextValue = 'rocketbrain.dbFiles.defaultProject';
  defaultNode.collapsibleState = vscode.TreeItemCollapsibleState.Expanded;
  if (defaultProject) subscriptions.push(defaultProject.onDidChange(refresh));
  if (projectAnalysis?.onDidChangeExclusions) subscriptions.push(projectAnalysis.onDidChangeExclusions(refresh));

  function sourceNode(profileId, name, saved) {
    const item = node(name, saved ? 'consoleSource' : 'consoleSourceOrphan', consoles, true);
    item.id = `rocketbrain.dbFiles.source.${profileId}`;
    item.profileId = profileId;
    item.resourceUri = vscode.Uri.file(managed.profileDirectory(profileId));
    if (!saved) item.description = 'Data source removed · files retained';
    return item;
  }
  function providerRows() {
    const rows = [];
    const add = (provider, type, adapter, label, target, active, open, query) => {
      for (const row of adapter?.list() || []) {
        if (!profileIdPattern.test(row.id || '')) continue;
        rows.push({ provider, profileId: row.id.toLowerCase(),
        revision: row.revision, name: row.profile.name, label, type,
        target: target(row), active: () => active(row), open, query });
      }
    };
    add('jdbc', 'postgresql', jdbc?.dialogAdapter, 'PostgreSQL',
      row => ({ profileId: row.id, revision: row.revision }),
      row => jdbc.active()?.id === row.id && !jdbc.dialogSourceAdapter?.active(),
      'rocketbrain.jdbc.openProfile', 'rocketbrain.jdbc.openDefaultQuery');
    add('jdbc', 'custom-jdbc', jdbc?.dialogSourceAdapter, 'Custom JDBC',
      row => ({ sourceId: row.id, revision: row.revision }),
      row => jdbc.dialogSourceAdapter.active()?.id === row.id &&
        jdbc.dialogSourceAdapter.active()?.revision === row.revision,
      'rocketbrain.jdbc.openSource', 'rocketbrain.jdbc.openDefaultQuery');
    for (const [provider, adapter, label, active, open, query] of [
      ['sqlserver', dbConnections?.sqlServerDialogAdapter, 'Microsoft SQL Server',
        row => dbConnections.sqlServerDialogAdapter.session()?.profileId === row.id &&
          dbConnections.sqlServerDialogAdapter.session()?.revision === row.revision,
        'rocketbrain.sqlServer.openSaved', 'rocketbrain.sqlServer.openDefaultQuery'],
      ['oracle', dbConnections?.oracleDialogAdapter, 'Oracle',
        row => dbConnections.oracleDialogAdapter.active()?.id === row.id &&
          dbConnections.oracleDialogAdapter.active()?.revision === row.revision,
        'rocketbrain.oracle.openSaved', 'rocketbrain.oracle.openDefaultQuery'],
      ['clickhouse', dbConnections?.clickhouseDialogAdapter, 'ClickHouse',
        row => dbConnections.clickhouseDialogAdapter.session()?.profileId === row.id &&
          dbConnections.clickhouseDialogAdapter.session()?.revision === row.revision,
        'rocketbrain.clickhouse.openSaved', 'rocketbrain.clickhouse.openDefaultQuery']
    ]) add(provider, provider, adapter, label,
      row => ({ profileId: row.id, revision: row.revision }), active, open, query);
    return rows;
  }
  function providerRow(provider, profileId) {
    return providerRows().find(row => row.provider === provider &&
      row.profileId === profileId?.toLowerCase());
  }
  function providerSourceNode(source, saved) {
    const item = node(source.name, saved ? 'providerConsoleSource' : 'providerConsoleSourceOrphan',
      consoles, true);
    item.id = `rocketbrain.dbFiles.provider.${source.provider}.${source.profileId}`;
    item.provider = source.provider;
    item.profileId = source.profileId;
    item.sourceRevision = source.revision;
    item.resourceUri = vscode.Uri.file(path.join(storageUri.fsPath, 'provider-query-consoles',
      source.provider, source.profileId.toLowerCase()));
    item.description = saved ? source.label : 'Data source removed · files retained';
    return item;
  }
  function providerConsoleNode(row, parent) {
    const item = node(row.name, 'console', parent, false);
    item.contextValue = 'rocketbrain.dbFiles.providerConsole';
    item.resourceUri = vscode.Uri.file(row.file);
    item.id = item.resourceUri.toString();
    item.provider = row.provider;
    item.profileId = row.profileId;
    item.sourceRevision = parent.sourceRevision;
    item.iconPath = new vscode.ThemeIcon('file-code');
    item.description = parent.kind === 'providerConsoleSourceOrphan' ? 'Offline file' : parent.description;
    item.command = { command: commands.openConsole, title: 'Open Query Console', arguments: [item] };
    return item;
  }
  function managedNode(row, parent) {
    const item = node(row.name, row.directory ? 'consoleDirectory' : 'console', parent, row.directory);
    item.id = vscode.Uri.file(row.path).toString();
    item.resourceUri = vscode.Uri.file(row.path);
    item.profileId = row.profileId;
    item.iconPath = new vscode.ThemeIcon(row.directory ? 'folder' : 'file-code');
    if (!row.directory) {
      const session = database?.managedConsoleSession?.(item.resourceUri);
      item.description = session ? session.outcomeUnknown ? 'Outcome unknown' : session.needsReconnect ?
        'Reconnect required' : session.connected ? 'Connected' : 'Disconnected' : 'Offline file';
      item.command = { command: commands.openConsole, title: 'Open Query Console', arguments: [item] };
    }
    return item;
  }
  const provider = {
    onDidChangeTreeData: events.event,
    getTreeItem: item => item,
    getParent: item => item.parent,
    async getChildren(parent) {
      if (!parent) {
        const folders = vscode.workspace.workspaceFolders || [];
        if (!folders.length && defaultProject && isDataGripMode()) {
          await defaultProject.read();
          special.parent = defaultNode;
          return [defaultNode];
        }
        special.parent = undefined;
        const projectRoots = folders.map((folder, index) => {
          const item = fileNode(folder.uri, folder.name, true);
          item.contextValue = index === 0 ? 'rocketbrain.dbFiles.projectRoot' : 'rocketbrain.dbFiles.attachedRoot';
          item.collapsibleState = vscode.TreeItemCollapsibleState.Expanded;
          if (!item.description && folder.uri.scheme === 'file') item.description = folder.uri.fsPath;
          return item;
        });
        return [...projectRoots, special];
      }
      if (parent.kind === 'defaultProject') {
        const project = await defaultProject.read();
        return [
          ...project.attachedDirectories.map(directory => {
            const item = fileNode(vscode.Uri.file(directory), path.basename(directory), true, parent);
            item.kind = 'defaultAttachedRoot';
            item.contextValue = 'rocketbrain.dbFiles.defaultAttachedRoot';
            return item;
          }),
          special
        ];
      }
      if (parent.kind === 'special') return [scratches, consoles];
      if (parent.kind === 'consoles') {
        const profiles = (dbConnections?.list() || []).map(row => sourceNode(row.id, row.profile.name, true));
        const known = new Set(profiles.map(item => item.profileId));
        const retained = (await managed.listSources()).filter(row => !known.has(row.profileId))
          .map(row => sourceNode(row.profileId, 'Unassigned data source ' + row.profileId.slice(0, 8), false));
        const providerSources = providerRows().map(row => providerSourceNode(row, true));
        const providerKnown = new Set(providerSources.map(row => row.provider + ':' + row.profileId));
        const providerRetained = (await listProviderConsoleSources(context, vscode))
          .filter(row => !providerKnown.has(row.provider + ':' + row.profileId))
          .map(row => providerSourceNode({ ...row,
            name: 'Unassigned ' + row.provider + ' source ' + row.profileId.slice(0, 8) }, false));
        return [...profiles, ...providerSources, ...retained, ...providerRetained];
      }
      if (['providerConsoleSource', 'providerConsoleSourceOrphan'].includes(parent.kind)) {
        const current = providerRow(parent.provider, parent.profileId);
        if (parent.sourceRevision !== undefined && current?.revision !== parent.sourceRevision) return [];
        if (parent.sourceRevision === undefined && current) return [];
        return (await listProviderConsoleFiles(context, vscode, parent))
          .sort((a, b) => a.name.localeCompare(b.name))
          .map(row => providerConsoleNode(row, parent));
      }
      if (['consoleSource', 'consoleSourceOrphan', 'consoleDirectory'].includes(parent.kind)) {
        try {
          return (await managed.listDirectory(parent.resourceUri, parent.profileId))
            .sort((a, b) => Number(b.directory) - Number(a.directory) || a.name.localeCompare(b.name))
            .map(row => managedNode(row, parent));
        } catch (error) {
          if (error.code === 'ENOENT' && parent.kind !== 'consoleDirectory') return [];
          throw error;
        }
      }
      const directory = parent.kind === 'scratches' ? scratchDirectory :
        ['directory', 'defaultAttachedRoot'].includes(parent.kind) ? parent.resourceUri : undefined;
      if (!directory) return [];
      let children;
      try { children = await vscode.workspace.fs.readDirectory(directory); }
      catch (error) {
        if (['scratches', 'defaultAttachedRoot'].includes(parent.kind) &&
            ['FileNotFound', 'ENOENT'].includes(error?.code)) return [];
        throw error;
      }
      return children.sort((a, b) => Number(b[1] === vscode.FileType.Directory) - Number(a[1] === vscode.FileType.Directory) ||
        a[0].localeCompare(b[0])).map(([name, kind]) => fileNode(vscode.Uri.joinPath(directory, name), name,
        kind === vscode.FileType.Directory, parent));
    }
  };

  // IntelliJ Project shows consoles belonging to data sources in this project.
  // DataGrip Files keeps orphaned sources available for explicit recovery.
  const projectProvider = {
    onDidChangeTreeData: provider.onDidChangeTreeData,
    getTreeItem: provider.getTreeItem,
    getParent: provider.getParent,
    async getChildren(parent) {
      if (parent?.provider) {
        const current = providerRow(parent.provider, parent.profileId);
        if (!current || current.revision !== parent.sourceRevision) return [];
      } else if (parent?.profileId && !profileRow(parent.profileId)) return [];
      const rows = await provider.getChildren(parent);
      return parent?.kind === 'consoles' ? rows.filter(row =>
        row.kind === 'consoleSource' && Boolean(profileRow(row.profileId)) ||
        row.kind === 'providerConsoleSource' && Boolean(providerRow(row.provider, row.profileId))) : rows;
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

  function selected(node) { return node || view?.activeItem; }
  function profileRow(id) { return (dbConnections?.list() || []).find(row => row.id === id); }
  async function chooseProfile(target) {
    const chosen = selected(target);
    if (chosen?.profileId) {
      const row = profileRow(chosen.profileId);
      if (!row) throw Error('The selected data source was removed. Its console files remain available offline.');
      if (chosen.profileRevision !== undefined && row.revision !== chosen.profileRevision)
        throw Error('The selected data source changed. Refresh Database Explorer and select it again.');
      return { row, directory: chosen.kind === 'consoleDirectory' ? chosen.resourceUri.fsPath : managed.profileDirectory(row.id) };
    }
    const choices = (dbConnections?.list() || []).map(row => ({ label: row.profile.name,
      description: row.profile.database, row }));
    if (!choices.length) throw Error('Add a data source before creating a query console.');
    const picked = await vscode.window.showQuickPick(choices, { title: 'New Query Console',
      placeHolder: 'Choose the data source for this console' });
    if (!picked) return;
    return { row: picked.row, directory: managed.profileDirectory(picked.row.id) };
  }
  function assertProfile(row) {
    if (!profileRow(row.id) || profileRow(row.id).revision !== row.revision) {
      throw Error('The selected data source changed. Choose it again.');
    }
  }
  // Database | Query Files and Consoles: Default file name, or console while it is not a usable file name.
  function consoleBaseName() {
    const value = vscode.workspace.getConfiguration?.('rocketbrain.database.console')?.get?.('defaultFileName', 'console') ?? 'console';
    const base = typeof value === 'string' ? value.trim() : '';
    try { validateName(`${base}.sql`, { sql: true }); return base; } catch { return 'console'; }
  }
  async function newConsole(target) {
    trusted();
    const choice = await chooseProfile(target);
    if (!choice) return;
    trusted();
    assertProfile(choice.row);
    const file = await managed.createConsole(choice.row.id, choice.directory, consoleBaseName());
    const uri = vscode.Uri.file(file);
    refresh();
    await openConsole({ resourceUri: uri, profileId: choice.row.id, kind: 'console' });
    return uri;
  }
  async function showOfflineProviderConsole(uri, provider, options, state = 'offline-source-removed') {
    let document = await vscode.workspace.openTextDocument(uri);
    const language = provider === 'jdbc' ? 'rocketbrain-jdbc' : 'sql';
    if (document.languageId !== language && vscode.languages?.setTextDocumentLanguage)
      document = await vscode.languages.setTextDocumentLanguage(document, language);
    await vscode.window.showTextDocument(document, { preview: options.preview === true,
      ...(options.right && vscode.ViewColumn?.Beside ? { viewColumn: vscode.ViewColumn.Beside } : {}) });
    return { uri: uri.toString(), state };
  }
  async function openProviderConsole(item, options = {}) {
    trusted();
    const uri = item.resourceUri;
    await assertProviderConsoleFile(context, vscode, { provider: item.provider,
      profileId: item.profileId, uri });
    const source = providerRow(item.provider, item.profileId);
    if (!source) return showOfflineProviderConsole(uri, item.provider, options);
    const assertCurrent = async () => {
      trusted();
      const latest = providerRow(item.provider, item.profileId);
      if (item.sourceRevision !== source.revision || latest?.revision !== source.revision)
        throw Error('The selected data source changed. Refresh Files and open its console again.');
      await assertProviderConsoleFile(context, vscode, { provider: item.provider,
        profileId: item.profileId, uri });
    };
    await assertCurrent();
    if (!source.active()) {
      const opened = await vscode.commands.executeCommand(source.open, source.target);
      await assertCurrent();
      if (!opened) return showOfflineProviderConsole(uri, item.provider, options, 'offline');
    }
    if (!source.active()) throw Error('The selected data source did not connect. Open its console again.');
    await assertCurrent();
    return vscode.commands.executeCommand(source.query, { ...source.target,
      fileUri: uri, right: options.right, preview: options.preview });
  }
  async function openConsole(target, options = {}) {
    trusted();
    if (target?.sessionId && target?.profileId) {
      return vscode.commands.executeCommand('rocketbrain.connections.revealSession',
        { ...target, ...(options.right ? { right: true } : {}),
          ...(options.preview ? { preview: true } : {}) });
    }
    const item = selected(target), uri = item?.resourceUri || item;
    if (item?.provider) return openProviderConsole(item, options);
    const inspected = await managed.assertFile(uri, item?.profileId);
    const document = await vscode.workspace.openTextDocument(uri);
    trusted();
    const showFile = () => vscode.window.showTextDocument(document, {
      preview: options.preview === true,
      ...(options.right && vscode.ViewColumn?.Beside ? { viewColumn: vscode.ViewColumn.Beside } : {})
    });
    const session = database?.managedConsoleSession?.(uri);
    if (session) {
      let revealed;
      try {
        revealed = await vscode.commands.executeCommand('rocketbrain.connections.revealSession',
          { ...session, ...(options.right ? { right: true } : {}),
            ...(options.preview ? { preview: true } : {}) });
      } catch (error) {
        try { await showFile(); } catch { /* Preserve the session error. */ }
        throw error;
      }
      if (!revealed) await showFile();
      return revealed;
    }
    const row = profileRow(inspected.profileId);
    if (!row) {
      await showFile();
      return { uri: uri.toString(), state: 'offline-source-removed' };
    }
    assertProfile(row);
    let opened;
    try {
      opened = await vscode.commands.executeCommand('rocketbrain.connections.openDedicatedConsole',
        { profileId: row.id, fileUri: uri.toString(), ...(options.right ? { right: true } : {}),
          ...(options.preview ? { preview: true } : {}) });
    } catch (error) {
      try { await showFile(); } catch { /* Preserve the connection error. */ }
      throw error;
    }
    if (!opened) await showFile();
    refresh();
    return opened || { uri: uri.toString(), state: 'offline' };
  }
  async function openDefaultConsole(target) {
    trusted();
    const choice = await chooseProfile(target);
    if (!choice) return;
    assertProfile(choice.row);
    const directory = await managed.ensureProfileDirectory(choice.row.id);
    const base = consoleBaseName();
    let file = path.join(directory, `${base}.sql`);
    try { await managed.assertFile(vscode.Uri.file(file), choice.row.id); }
    catch (error) {
      if (error.code !== 'ENOENT') throw error;
      file = await managed.createConsole(choice.row.id, undefined, base);
    }
    refresh();
    return openConsole({ kind: 'console', resourceUri: vscode.Uri.file(file), profileId: choice.row.id });
  }
  async function pickSourceConsole(target) {
    trusted();
    const choice = await chooseProfile(target);
    if (!choice) return;
    assertProfile(choice.row);
    const root = await managed.ensureProfileDirectory(choice.row.id), queue = [root], choices = [];
    while (queue.length && choices.length < 256) {
      const directory = queue.shift();
      for (const row of await managed.listDirectory(directory, choice.row.id)) {
        if (row.directory) queue.push(row.path);
        else choices.push({ label: path.relative(root, row.path), file: row.path });
      }
    }
    const picked = await vscode.window.showQuickPick([
      { label: 'New Query Console', action: 'new' },
      ...choices.sort((a, b) => a.label.localeCompare(b.label))
    ], { title: 'Query Consoles', placeHolder: choice.row.profile.name });
    if (!picked) return;
    if (picked.action === 'new') return newConsole({ profileId: choice.row.id });
    return openConsole({ kind: 'console', resourceUri: vscode.Uri.file(picked.file), profileId: choice.row.id });
  }
  async function newDirectory(target) {
    trusted();
    const item = selected(target);
    if (!item || !['consoleSource', 'consoleDirectory'].includes(item.kind)) {
      throw Error('Choose a data source or its console directory.');
    }
    const row = profileRow(item.profileId);
    if (!row) throw Error('Choose an existing data source for a new directory.');
    const name = await vscode.window.showInputBox({ title: 'New Console Directory',
      validateInput: value => { try { validateName(value); } catch (error) { return error.message; } } });
    if (name === undefined) return;
    trusted(); assertProfile(row);
    const directory = await managed.createDirectory(row.id, item.resourceUri, name);
    refresh();
    return vscode.Uri.file(directory);
  }
  async function projectRoots() {
    const folders = (vscode.workspace.workspaceFolders || []).map(folder => folder.uri.fsPath);
    if (!folders.length && defaultProject && isDataGripMode()) {
      const project = await defaultProject.read();
      folders.push(...project.attachedDirectories);
    }
    return [...new Set(folders)];
  }
  async function copyDestinations(sourceDirectory, roots) {
    const choices = [], seen = new Set(), queue = [sourceDirectory, ...roots];
    while (queue.length && choices.length < 100) {
      const directory = queue.shift();
      if (seen.has(directory)) continue;
      seen.add(directory);
      const root = roots.find(candidate => directory === candidate || directory.startsWith(candidate + path.sep));
      if (!root) continue;
      choices.push({ label: path.relative(root, directory) || path.basename(root), path: directory });
      let entries;
      try { entries = await vscode.workspace.fs.readDirectory(vscode.Uri.file(directory)); }
      catch { continue; }
      for (const [name, type] of entries) if (type === vscode.FileType.Directory) {
        queue.push(path.join(directory, name));
      }
    }
    return choices;
  }
  // Open a Files item beside the active editor, as DataGrip's Open in Right Split does.
  async function openInRightSplit(target) {
    trusted();
    const item = target?.resourceUri ? target : selected();
    if (!item?.resourceUri || item.kind === 'directory') throw Error('Choose a file in Files.');
    const document = await vscode.workspace.openTextDocument(item.resourceUri);
    return vscode.window.showTextDocument(document, { viewColumn: vscode.ViewColumn.Beside, preview: false });
  }
  async function copyItem(target) {
    trusted();
    if (!isDataGripMode()) throw Error('Switch to DataGrip mode before copying a project file.');
    const active = vscode.window.activeTextEditor?.document.uri;
    // F5 in Files copies the selected item; F5 or Ctrl+Shift+S in an editor copies the file shown there.
    const fromFiles = target?.source === 'files';
    const explicit = fromFiles ? undefined : target?.scheme === 'file' && typeof target.fsPath === 'string' ?
      { kind: 'file', resourceUri: target } : target;
    const item = explicit || (fromFiles ? selected() : active?.scheme === 'file' ? { kind: 'file', resourceUri: active } : selected());
    if (!item || !['file', 'directory'].includes(item.kind) || item.resourceUri?.scheme !== 'file') {
      throw Error('Choose a project file or directory in Files.');
    }
    const source = item.resourceUri.fsPath, roots = await projectRoots();
    const sourceDirectory = path.dirname(source);
    const destinations = await copyDestinations(sourceDirectory, roots);
    if (!destinations.length) throw Error('The selected file is outside the open or attached project directories.');
    const offeredDestinations = new Set(destinations.map(choice => choice.path));
    let name = path.basename(source), directory = sourceDirectory;
    for (;;) {
      const response = await vscode.commands.executeCommand('rocketbrain.desktop.copyProjectFileDialog',
        { name, directory, destinations });
      if (!response || response.action !== 'copy') return;
      name = response.values?.newName;
      directory = response.values?.directory;
      let copied;
      try {
        trusted();
        validateCopyName(name);
        const openSource = (vscode.workspace.textDocuments || []).find(document =>
          !document.isClosed && document.uri?.toString() === item.resourceUri.toString());
        if (openSource?.isDirty && !await openSource.save()) {
          throw Error('Save the source file before copying it.');
        }
        copied = await copyProjectFile({ source, directory, name, roots,
          allowExternalDirectory: !offeredDestinations.has(directory) });
      } catch (error) {
        const retry = await vscode.window.showErrorMessage('DataGrip Files: ' + error.message, 'Reopen Copy');
        if (retry !== 'Reopen Copy') return;
        if (!destinations.some(choice => choice.path === directory)) {
          destinations.unshift({ label: directory, path: directory });
          if (destinations.length > 100) destinations.pop();
        }
        continue;
      }
      const copiedUri = vscode.Uri.file(copied);
      refresh();
      try {
        if (response.values?.openInEditor === true && item.kind === 'file') {
          const document = await vscode.workspace.openTextDocument(copiedUri);
          await vscode.window.showTextDocument(document, { preview: false });
        } else if (response.values?.openInEditor === true && item.kind === 'directory') {
          // The Copy help does not identify a directory editor surface. Keep this Files reveal
          // bounded until the original and installed results can be observed side by side.
          const rootsInTree = await provider.getChildren();
          if (rootsInTree[0]?.kind === 'defaultProject') {
            rootsInTree.push(...await provider.getChildren(rootsInTree[0]));
          }
          let owner, ownerRelative;
          for (const root of rootsInTree) {
            if (!root.resourceUri) continue;
            let relative;
            try { relative = await relativeToTreeRoot(root.resourceUri.fsPath, copied); }
            catch { continue; }
            if (relative !== null && (!owner || relative.split(path.sep).length < ownerRelative.split(path.sep).length)) {
              owner = root;
              ownerRelative = relative;
            }
          }
          if (owner && view?.reveal) {
            let parent = owner;
            for (const segment of ownerRelative.split(path.sep).filter(Boolean)) {
              parent = fileNode(vscode.Uri.joinPath(parent.resourceUri, segment), segment, true, parent);
            }
            await view.reveal(parent, { expand: true, select: true, focus: true });
          }
        }
      } catch (error) {
        await vscode.window.showErrorMessage('DataGrip Files: Copied the item, but could not open it: ' + error.message);
      }
      return copiedUri;
    }
  }
  async function checkedConsole(target) {
    trusted();
    const item = selected(target);
    if (!item || item.kind !== 'console') throw Error('Choose a query console file in Files.');
    if (item.provider) {
      const details = await assertProviderConsoleFile(context, vscode, { provider: item.provider,
        profileId: item.profileId, uri: item.resourceUri });
      const current = providerRow(item.provider, item.profileId);
      if (current && current.revision !== item.sourceRevision ||
          !current && item.sourceRevision !== undefined)
        throw Error('The selected data source changed. Refresh Files and select its console again.');
      return { item, uri: item.resourceUri, ...details };
    }
    const details = await managed.assertFile(item.resourceUri, item.profileId);
    return { item, uri: item.resourceUri, ...details };
  }
  async function saveIfDirty(uri) {
    const document = (vscode.workspace.textDocuments || []).find(doc => doc.uri.toString() === uri.toString() && !doc.isClosed);
    if (document?.isDirty && !await document.save()) throw Error('Save the query console before changing its file.');
  }
  async function closeEditors(uri) {
    const tabs = (vscode.window.tabGroups?.all || []).flatMap(group => group.tabs)
      .filter(tab => tab.input?.uri?.toString() === uri.toString());
    for (const tab of tabs) {
      if (!await vscode.window.tabGroups.close(tab)) throw Error('Close the query console editor before changing its file.');
    }
    return tabs.length > 0;
  }
  async function releaseForMutation(uri) {
    const provider = providerDefaultConsoleType(context, vscode, uri);
    if (provider) {
      await saveIfDirty(uri);
      const wasOpen = await closeEditors(uri);
      trusted();
      dbConnections?.releaseProviderConsoleBinding?.(uri);
      jdbc?.releaseDefaultConsoleBinding?.(uri);
      return wasOpen;
    }
    const session = database?.managedConsoleSession?.(uri);
    if (session?.inTransaction || session?.outcomeUnknown) {
      throw Error('Commit or roll back the session and resolve any uncertain outcome before changing this console file.');
    }
    await saveIfDirty(uri);
    const wasOpen = await closeEditors(uri);
    trusted();
    await database.releaseManagedConsoleFile(uri);
    return wasOpen;
  }
  async function renameConsole(target) {
    const source = await checkedConsole(target);
    const name = await vscode.window.showInputBox({ title: 'Rename Query Console', value: path.basename(source.file),
      validateInput: value => { try { validateName(value, { sql: true }); } catch (error) { return error.message; } } });
    if (name === undefined || name === path.basename(source.file)) return;
    trusted();
    if (source.provider) {
      await checkedConsole(source.item);
      await assertProviderConsoleFile(context, vscode, source);
      const wasOpen = await releaseForMutation(source.uri);
      await checkedConsole(source.item);
      const file = await renameProviderConsole(context, vscode, source, name);
      const uri = vscode.Uri.file(file);
      refresh();
      if (wasOpen) await openProviderConsole({ ...source.item, resourceUri: uri, id: uri.toString() });
      return uri;
    }
    await managed.assertFile(source.uri, source.profileId);
    const wasOpen = await releaseForMutation(source.uri);
    const file = await managed.moveConsole(source.uri, source.directory, name);
    refresh();
    if (wasOpen) await openConsole({ kind: 'console', resourceUri: vscode.Uri.file(file), profileId: source.profileId });
    return vscode.Uri.file(file);
  }
  async function duplicateConsole(target) {
    const source = await checkedConsole(target);
    if (source.provider) throw Error('Use F4 to create a new default console for this provider.');
    await saveIfDirty(source.uri);
    const stem = path.basename(source.file, '.sql');
    for (let index = 0; index < 128; index++) {
      const name = stem + '_copy' + (index ? '_' + index : '') + '.sql';
      try {
        const file = await managed.copyConsole(source.uri, source.directory, name);
        refresh();
        await openConsole({ kind: 'console', resourceUri: vscode.Uri.file(file), profileId: source.profileId });
        return vscode.Uri.file(file);
      } catch (error) { if (error.code !== 'EEXIST') throw error; }
    }
    throw Error('Rename or move a copy before duplicating this console again.');
  }
  async function directoryChoices(profileId) {
    const root = managed.profileDirectory(profileId);
    const queue = [root], choices = [];
    while (queue.length && choices.length < 128) {
      const directory = queue.shift();
      choices.push({ label: path.relative(root, directory) || 'Database Consoles', directory });
      for (const item of await managed.listDirectory(directory, profileId)) if (item.directory) queue.push(item.path);
    }
    return choices;
  }
  async function moveConsole(target) {
    const source = await checkedConsole(target);
    if (source.provider) throw Error('Provider consoles cannot be moved between data sources.');
    const choices = (await directoryChoices(source.profileId)).filter(item => item.directory !== source.directory);
    if (!choices.length) throw Error('Create a directory under this data source before moving its console.');
    const picked = await vscode.window.showQuickPick(choices, { title: 'Move Query Console to Directory' });
    if (!picked) return;
    trusted(); await managed.assertDirectory(picked.directory, source.profileId);
    const wasOpen = await releaseForMutation(source.uri);
    const file = await managed.moveConsole(source.uri, picked.directory, path.basename(source.file));
    refresh();
    if (wasOpen) await openConsole({ kind: 'console', resourceUri: vscode.Uri.file(file), profileId: source.profileId });
    return vscode.Uri.file(file);
  }
  async function deleteConsole(target) {
    const source = await checkedConsole(target);
    const accepted = await vscode.window.showWarningMessage(`Delete query console ${path.basename(source.file)}?`,
      { modal: true, detail: 'This removes the SQL file from application storage.' }, 'Delete Query Console');
    if (accepted !== 'Delete Query Console') return;
    trusted();
    if (source.provider) {
      await checkedConsole(source.item);
      await assertProviderConsoleFile(context, vscode, source);
      await releaseForMutation(source.uri);
      await checkedConsole(source.item);
      await deleteProviderConsole(context, vscode, source);
      refresh();
      return { state: 'deleted', uri: source.uri.toString() };
    }
    await managed.assertFile(source.uri, source.profileId);
    await releaseForMutation(source.uri);
    await managed.deleteConsole(source.uri);
    refresh();
    return { state: 'deleted', uri: source.uri.toString() };
  }
  function managedActive() {
    const uri = vscode.window.activeTextEditor?.document.uri;
    try { managed.inspectFile(uri); return true; } catch { return false; }
  }
  async function openedFileItem(uri) {
    if (!uri?.path) return;
    const paths = uri.scheme === 'file' ? path : path.posix;
    const resourcePath = item => uri.scheme === 'file' ? item.fsPath : item.path;
    const relative = owner => {
      if (owner?.scheme !== uri.scheme || owner.authority !== uri.authority) return;
      const value = paths.relative(resourcePath(owner), resourcePath(uri));
      if (value && !paths.isAbsolute(value) && value !== '..' && !value.startsWith('..' + paths.sep)) return value;
    };
    const roots = await provider.getChildren();
    if (roots[0]?.kind === 'defaultProject') roots.push(...await provider.getChildren(roots[0]));
    const owners = roots.map(item => [item, item.resourceUri]);
    owners.push([scratches, scratchDirectory]);
    if (relative(vscode.Uri.file(managed.root)) || relative(vscode.Uri.joinPath(storageUri, 'provider-query-consoles'))) {
      for (const source of await provider.getChildren(consoles)) owners.push([source, source.resourceUri]);
    }
    const owner = owners.filter(([, directory]) => relative(directory))
      .sort((a, b) => resourcePath(b[1]).length - resourcePath(a[1]).length)[0];
    if (!owner) return;
    let parent = owner[0], directory = resourcePath(owner[1]);
    for (const name of relative(owner[1]).split(paths.sep)) {
      directory = paths.join(directory, name);
      const children = await provider.getChildren(parent);
      parent = children.find(item => item.resourceUri && paths.relative(directory, resourcePath(item.resourceUri)) === '');
      if (!parent) return;
    }
    return parent;
  }
  async function selectOpenedFile() {
    const uri = vscode.window.activeTextEditor?.document.uri;
    const item = await openedFileItem(uri);
    if (item && !disposed && view?.visible && uri?.toString() === vscode.window.activeTextEditor?.document.uri.toString()) {
      await view.reveal(item, { focus: true, select: true, expand: false });
    }
  }
  function publishSelection() {
    void vscode.commands.executeCommand('setContext', 'rocketbrain.dbFiles.consoleSelected',
      view?.visible && view.activeItem?.kind === 'console' && !view.activeItem.provider);
    void vscode.commands.executeCommand('setContext', 'rocketbrain.dbFiles.providerConsoleSelected',
      view?.visible && view.activeItem?.kind === 'console' && Boolean(view.activeItem.provider));
  }
  function publishOpenedFile() {
    const revision = ++openedFileRevision;
    const uri = vscode.window.activeTextEditor?.document.uri;
    void openedFileItem(view?.visible ? uri : undefined).catch(() => undefined).then(item => {
      if (!disposed && revision === openedFileRevision)
        void vscode.commands.executeCommand('setContext', 'rocketbrain.dbFiles.canSelectOpenedFile', Boolean(item));
    });
  }
  function publishActiveEditor() {
    void vscode.commands.executeCommand('setContext', 'rocketbrain.dbFiles.managedConsoleActive', managedActive());
    if (providerDefaultConsoleType(context, vscode, vscode.window.activeTextEditor?.document.uri)) refresh();
    else publishOpenedFile();
  }
  view = vscode.window.createTreeView(viewId, { treeDataProvider: provider });
  subscriptions.push(view, view.onDidChangeActiveItem(publishSelection), view.onDidChangeVisibility(() => { publishSelection(); publishOpenedFile(); }),
    vscode.window.onDidChangeActiveTextEditor(publishActiveEditor));
  const actions = { selectOpenedFile, newScratch, newConsole, openConsole, openDefaultConsole, pickSourceConsole, newDirectory, renameConsole,
    copyItem, openInRightSplit,
    duplicateConsole, moveConsole, deleteConsole };
  for (const [name, id] of Object.entries(commands)) subscriptions.push(vscode.commands.registerCommand(id, async (...args) => {
    try {
      if (!args.length && managedActive() && ['renameConsole', 'duplicateConsole'].includes(name)) {
        const uri = vscode.window.activeTextEditor.document.uri;
        return await actions[name]({ kind: 'console', resourceUri: uri, profileId: managed.inspectFile(uri).profileId });
      }
      return await actions[name](...args);
    } catch (error) { if (!disposed) await vscode.window.showErrorMessage('DataGrip Files: ' + error.message); }
  }));
  for (const event of ['onDidChangeWorkspaceFolders', 'onDidCreateFiles', 'onDidDeleteFiles', 'onDidRenameFiles']) {
    if (vscode.workspace[event]) subscriptions.push(vscode.workspace[event](refresh));
  }
  if (dbConnections?.onDidChange) subscriptions.push(dbConnections.onDidChange(refresh));
  if (dbConnections?.onDidChangeSources) subscriptions.push(dbConnections.onDidChangeSources(refresh));
  if (database?.onDidChangeProfileSessions) subscriptions.push(database.onDidChangeProfileSessions(refresh));
  publishSelection(); publishActiveEditor();
  // Where scratch files and database consoles live, for TODO's All Places and Scratches and Consoles.
  const specialRoots = () => [{ uri: scratchDirectory, label: 'Scratch Files' }, { uri: vscode.Uri.file(managed.root), label: 'Database Consoles' }];
  return { provider, projectProvider, managed, specialRoots, refresh, newScratch, newConsole, openConsole, openDefaultConsole,
    pickSourceConsole, newDirectory,
    renameConsole, copyItem, duplicateConsole, moveConsole, deleteConsole,
    dispose() { disposed = true; for (const subscription of subscriptions) subscription.dispose(); } };
}

module.exports = { viewId, commands, registerDataGripFiles };
