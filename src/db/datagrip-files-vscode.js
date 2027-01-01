'use strict';

const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs/promises');
const { createManagedConsoleFiles, validateName } = require('./managed-console-files');
const { copyProjectFile, validateCopyName } = require('./project-file-copy');
const {localGlobalStorageUri} = require('./local-storage-uri');
const { makeScratch, pickScratchLanguage } = require('../scratch-files');
const { moveEarlierConsoles } = require('./earlier-console-files');
const { followDisk } = require('../follow-disk');
const { hearDisk } = require('../disk-events');
const { contained } = require('../project-files');
const { tellCreated } = require('../made-files');
const { createProjectDrag } = require('../project-files-vscode');
const { rowSource } = require('./row-source');
const { isRootRow, placeOfRow } = require('./files-rows');
const { selectIn: chooseIn } = require('./select-in');
const { isChangedFile } = require('../vcs/changed-file');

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
  deleteConsole: 'rocketbrain.db.files.deleteConsole',
  deleteConsoles: 'rocketbrain.db.files.deleteConsoles',
  newSqlFile: 'rocketbrain.db.files.newSqlFile',
  preview: 'rocketbrain.db.files.preview',
  rowKey: 'rocketbrain.db.files.rowKey'
};
// console.sql comes before console_1.sql, and console_2.sql before console_10.sql.
const byName = (a, b) => a.replace(/\.sql$/iu, '').localeCompare(b.replace(/\.sql$/iu, ''), undefined, { numeric: true });
/** The rows that hold query consoles, and what Refactor This offers for a row: the name, the key, the command and whether it stands below a line. */
const CONSOLE_FOLDERS = new Set(['consoles', 'consoleSource', 'consoleSourceOrphan', 'consoleDirectory']);
function refactorRows(row) {
  const file = 'rocketbrain.project.', copy = commands.copyItem;
  if (row.kind === 'console') return [['Rename…', 'Shift+F6', commands.renameConsole], ['Move File…', 'F6', commands.moveConsole, true], ['Copy File…', 'F5', copy], ['Safe Delete…', 'Alt+Delete', commands.deleteConsole]];
  if (isRootRow(row)) return [['Copy Directory…', 'F5', copy]];
  if (row.kind === 'file') return [['Rename…', 'Shift+F6', file + 'rename'], ['Move File…', 'F6', file + 'moveSelected', true], ['Copy File…', 'F5', copy], ['Safe Delete…', 'Alt+Delete', file + 'safeDeleteSelected']];
  return row.kind === 'directory' ? [['Rename…', 'Shift+F6', file + 'rename'], ['Move Directory…', 'F6', file + 'moveSelected', true], ['Copy Directory…', 'F5', copy]] : [];
}
// What Alt+Insert offers at a console and in a folder of them: the rows of New there.
const NEW_CONSOLE_ROWS = [{ id: 'newSqlFile', label: 'SQL File', icon: 'database/blue' }, { id: 'scratch', label: 'New Scratch File', icon: 'note', shortcut: 'Ctrl+Alt+Shift+Insert', separator: true }, { id: 'newDirectory', label: 'Directory', icon: 'folder' },
  { id: 'newConsole', label: 'Query Console', icon: 'terminal', shortcut: 'Ctrl+Shift+Q' }, { id: 'queryFile', label: 'Query File…', icon: 'file-code', shortcut: 'Ctrl+Alt+Shift+Q' }];
const profileIdPattern = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/iu;

function registerDataGripFiles(context, vscode, { database, dbConnections, defaultProject, projectAnalysis,
  isDataGripMode = () => true, fileTypeOverride = () => false, revealSource } = {}) {
  const events = new vscode.EventEmitter(), subscriptions = [events];
  const storageUri = localGlobalStorageUri(context, vscode);
  const managed = createManagedConsoleFiles(storageUri);
  const scratchDirectory = vscode.Uri.joinPath(storageUri, 'scratches');
  let disposed = false, view, openedFileRevision = 0, canSelectOpenedFile;
  const trusted = () => {
    if (disposed || !vscode.workspace.isTrusted) throw Error('Trust the workspace to manage DataGrip scratch files and consoles.');
  };
  const earlier = moveEarlierConsoles(storageUri.fsPath, managed).catch(() => 0);
  // The attached directories as they were read last, and what the rows say of the data sources and of the sessions of the consoles.
  let attached, attachedNow = [], sourcesShown;
  const consolesShown = new Map();
  const refresh = () => {
    if (disposed) return;
    attached = undefined; consolesShown.clear(); sourcesShown = sourcesText();
    events.fire(); publishOpenedFile();
  };
  function readDefaultProject() {
    const reading = defaultProject.read(), directories = reading.then(({ attachedDirectories }) => {
      if (attached === directories) followAttached(attachedDirectories);
      return attachedDirectories;
    });
    attached = directories;
    directories.catch(() => { if (attached === directories) attached = undefined; });
    return reading;
  }
  // Scratches and consoles are outside of the project, where the files of every window of the application are.
  const beside = (folder, draw) => followDisk({ workspace: { createFileSystemWatcher: (glob, ...ignored) =>
    vscode.RelativePattern && vscode.workspace.createFileSystemWatcher?.(new vscode.RelativePattern(folder, glob), ...ignored) } }, draw);
  const drawSpecial = () => { if (!disposed) { events.fire(special); publishOpenedFile(); } };
  const followers = [followDisk(vscode, refresh), beside(scratchDirectory, drawSpecial), beside(vscode.Uri.file(managed.root), drawSpecial)];
  // So are the attached directories of the project without a folder.
  const attachedFollowers = new Map();
  function followAttached(directories) {
    const wanted = attachedNow = disposed ? [] : directories;
    for (const [directory, follower] of attachedFollowers) if (!wanted.includes(directory)) { follower.dispose(); attachedFollowers.delete(directory); }
    for (const directory of wanted) if (!attachedFollowers.has(directory)) attachedFollowers.set(directory, beside(vscode.Uri.file(directory), refresh));
  }
  subscriptions.push(...followers, { dispose: () => followAttached([]) });
  const follow = folder => { for (const follower of [...followers, ...attachedFollowers.values()]) follower.add(folder); };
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
    // A file whose file type is overridden says so, for Revert File Type Override (docs/desktop-04030-files-override-file-type.md).
    if (!isDirectory && item.contextValue === 'rocketbrain.dbFiles.file' && fileTypeOverride(uri.fsPath) === true) item.contextValue += '.typed';
    // A SQL file attached to a data source shows it after its name, with a data source icon (docs/desktop-04120-attach-data-source.md).
    const attached = !isDirectory && !item.description && database?.describeEditorFile?.(uri);
    if (attached?.kind === 'query') {
      item.description = `[${profileRow(attached.profileId)?.name ?? attached.label ?? ''}]`;
      item.iconPath = new vscode.ThemeIcon('database');
    }
    if (!isDirectory) item.command = { command: 'vscode.open', title: 'Open File', arguments: [uri] };
    return item;
  };
  const special = node('Scratches and Consoles', 'special', undefined, true);
  special.id = 'rocketbrain.dbFiles.special';
  const scratches = node('Scratch Files', 'scratches', special, true);
  scratches.id = 'rocketbrain.dbFiles.scratches'; scratches.folder = scratchDirectory;
  const consoles = node('Database Consoles', 'consoles', special, true);
  consoles.id = 'rocketbrain.dbFiles.consoles'; consoles.folder = vscode.Uri.file(managed.root);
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
  // The saved data sources of every engine that has query consoles.
  // `engine` names what the data source speaks (mysql, mariadb, sqlite, postgresql, …); Data Sources offers the ones that fit a file.
  const sourceRows = () => [
    ...(dbConnections?.list() || []).map(row => ({ id: row.id, revision: row.revision, name: row.profile.name, description: row.profile.database,
      engine: row.profile.provider || 'mysql' })),
    ...(dbConnections?.liveConsoles?.rows() || []).filter(row => profileIdPattern.test(row.id || ''))
      .map(row => ({ id: row.id, revision: row.revision, name: row.name, description: row.label, engine: row.dialect || row.engine }))
  ];
  const profileRow = id => sourceRows().find(row => row.id.toLowerCase() === String(id ?? '').toLowerCase());
  const sourcesText = () => JSON.stringify(sourceRows().map(row => [row.id, row.name]));
  sourcesShown = sourcesText();
  function sessionText(uri) {
    const session = database?.managedConsoleSession?.(uri);
    return session ? session.outcomeUnknown ? 'Outcome unknown' : session.needsReconnect ?
      'Reconnect required' : session.connected ? 'Connected' : 'Disconnected' : 'Offline file';
  }
  // Every statement tells of its session twice. The folders are read again only when a row would say something else.
  function followSessions() {
    if (disposed) return;
    if (sourcesText() !== sourcesShown) { refresh(); return; }
    let isChanged = false;
    for (const shown of consolesShown.values()) {
      const text = sessionText(shown.uri);
      if (text !== shown.text) { shown.text = text; isChanged = true; }
    }
    if (isChanged) events.fire(consoles);
  }
  function managedNode(row, parent) {
    const item = node(row.name, row.directory ? 'consoleDirectory' : 'console', parent, row.directory);
    item.id = vscode.Uri.file(row.path).toString();
    item.resourceUri = vscode.Uri.file(row.path);
    item.profileId = row.profileId;
    item.iconPath = new vscode.ThemeIcon(row.directory ? 'folder' : 'file-code');
    if (!row.directory) {
      item.description = sessionText(item.resourceUri);
      consolesShown.set(item.id, { uri: item.resourceUri, text: item.description });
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
          await readDefaultProject();
          special.parent = defaultNode;
          return [defaultNode];
        }
        special.parent = undefined;
        const projectRoots = folders.map((folder, index) => {
          const item = fileNode(folder.uri, folder.name, true);
          item.contextValue = index === 0 ? 'rocketbrain.dbFiles.projectRoot' : 'rocketbrain.dbFiles.attachedRoot';
          item.collapsibleState = vscode.TreeItemCollapsibleState.Expanded;
          if (!item.description && folder.uri.scheme === 'file') item.description = folder.uri.fsPath.replace(/^[a-z]:/u, drive => drive.toUpperCase());
          return item;
        });
        return [...projectRoots, special];
      }
      if (parent.kind === 'defaultProject') {
        const project = await readDefaultProject();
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
        await earlier;
        follow(vscode.Uri.file(managed.root));
        const profiles = sourceRows().map(row => sourceNode(row.id, row.name, true));
        const known = new Set(profiles.map(item => item.profileId.toLowerCase()));
        const retained = (await managed.listSources()).filter(row => !known.has(row.profileId.toLowerCase()))
          .map(row => sourceNode(row.profileId, 'Unassigned data source ' + row.profileId.slice(0, 8), false));
        return [...profiles, ...retained];
      }
      if (['consoleSource', 'consoleSourceOrphan', 'consoleDirectory'].includes(parent.kind)) {
        follow(parent.resourceUri);
        try {
          return (await managed.listDirectory(parent.resourceUri, parent.profileId))
            .sort((a, b) => Number(b.directory) - Number(a.directory) || byName(a.name, b.name))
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
      follow(directory);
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
      if (parent?.profileId && !profileRow(parent.profileId)) return [];
      const rows = await provider.getChildren(parent);
      return parent?.kind === 'consoles' ? rows.filter(row =>
        row.kind === 'consoleSource' && Boolean(profileRow(row.profileId))) : rows;
    }
  };

  async function newScratch() {
    trusted();
    const choice = await pickScratchLanguage(vscode, isDataGripMode() ? 'database' : 'java');
    if (!choice) return;
    trusted();
    const uri = await makeScratch(vscode, scratchDirectory, choice.extension);
    const document = await vscode.workspace.openTextDocument(uri);
    trusted();
    await vscode.window.showTextDocument(document, { preview: false });
    refresh();
    return uri;
  }

  function selected(node) { return node || view?.activeItem; }
  /** All chosen rows: of a menu, which tells them, or of the window. A menu on a row that is not chosen is for that row alone. */
  const allSelected = (item, items) => Array.isArray(items) && items.length ? items : item?.resourceUri || item?.kind ? [item] : view?.selection?.length ? [...view.selection] : view?.activeItem ? [view.activeItem] : [];
  // New Query Console does not ask: it belongs to the data source selected in Database Explorer, else to the one of the editor in front.
  function sourceInFocus() {
    const node = database?.selectedDatabaseExplorerItem?.(), source = rowSource(node);
    // Only a row above the data sources, such as a folder of them, leaves it to the connected one.
    const inExplorer = dbConnections?.liveConsoles?.ofNode(node)?.id ?? (node && !source ? database.activeConnectionProfile?.()?.id : source?.id);
    return profileRow(inExplorer) ?? profileRow(database?.describeEditorFile?.(vscode.window.activeTextEditor?.document.uri)?.profileId);
  }
  /** The data source of the console or the file in the editor. */
  function sourceInEditor() {
    const document = vscode.window.activeTextEditor?.document;
    return document && profileRow(database?.consoleSourceId?.(document) ?? dbConnections?.liveConsoles?.ofFile?.(document.uri)?.id ?? database?.describeEditorFile?.(document.uri)?.profileId);
  }
  // From the editor ('editor') its own data source comes before the one selected in Database Explorer.
  async function chooseProfile(asked) {
    const target = asked === 'editor' ? undefined : asked, focused = target ? undefined : asked === 'editor' && sourceInEditor() || sourceInFocus();
    if (focused) return { row: focused, directory: managed.profileDirectory(focused.id) };
    const chosen = selected(target);
    if (chosen?.profileId) {
      const row = profileRow(chosen.profileId);
      if (!row) throw Error('The selected data source was removed. Its console files remain available offline.');
      if (chosen.profileRevision !== undefined && row.revision !== chosen.profileRevision)
        throw Error('The selected data source changed. Refresh Database Explorer and select it again.');
      return { row, directory: chosen.kind === 'consoleDirectory' ? chosen.resourceUri.fsPath : managed.profileDirectory(row.id) };
    }
    const choices = sourceRows().map(row => ({ label: row.name, description: row.description, row }));
    if (!choices.length) throw Error('Add a data source before creating a query console.');
    if (choices.length === 1) return { row: choices[0].row, directory: managed.profileDirectory(choices[0].row.id) };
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
  async function openConsole(target, options = {}) {
    trusted();
    if (target?.sessionId && target?.profileId) {
      return vscode.commands.executeCommand('rocketbrain.connections.revealSession',
        { ...target, ...(options.right ? { right: true } : {}),
          ...(options.preview ? { preview: true } : {}) });
    }
    const item = selected(target), uri = item?.resourceUri || item;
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
    // The file opens at once. It connects here only when nothing has to be asked; else the first statement connects it.
    await showFile();
    const opened = await vscode.commands.executeCommand('rocketbrain.connections.openDedicatedConsole',
      { profileId: row.id, fileUri: uri.toString(), shown: true, quiet: true });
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
      ...choices.sort((a, b) => byName(a.label, b.label))
    ], { title: 'Query Consoles', placeHolder: choice.row.name });
    if (!picked) return;
    if (picked.action === 'new') return newConsole({ profileId: choice.row.id });
    return openConsole({ kind: 'console', resourceUri: vscode.Uri.file(picked.file), profileId: choice.row.id });
  }
  /** The data source and the directory that New makes something in: those of the row, and for a console the directory it is in. */
  function placeForNew(target, what) {
    const item = selected(target);
    if (!item || !['consoleSource', 'consoleDirectory', 'console'].includes(item.kind)) {
      throw Error('Choose a data source or its console directory.');
    }
    const row = profileRow(item.profileId);
    if (!row) throw Error(`Choose an existing data source for a new ${what}.`);
    return { row, directory: item.kind === 'console' ? path.dirname(item.resourceUri.fsPath) : item.resourceUri };
  }
  async function newDirectory(target) {
    trusted();
    const { row, directory: parent } = placeForNew(target, 'directory');
    const name = await vscode.window.showInputBox({ title: 'New Console Directory',
      validateInput: value => { try { validateName(value); } catch (error) { return error.message; } } });
    if (name === undefined) return;
    trusted(); assertProfile(row);
    const directory = await managed.createDirectory(row.id, parent, name);
    refresh();
    return vscode.Uri.file(directory);
  }
  const withEnding = name => /\.sql$/iu.test(name.trim()) ? name.trim() : `${name.trim()}.sql`;
  async function newSqlFile(target) {
    trusted();
    const { row, directory } = placeForNew(target, 'file');
    const name = await vscode.window.showInputBox({ title: 'New SQL File', prompt: 'The file belongs to the data source ' + row.name + '.',
      validateInput: value => { try { validateName(withEnding(value), { sql: true }); } catch (error) { return error.message; } } });
    if (name === undefined || !name.trim()) return;
    trusted(); assertProfile(row);
    const uri = vscode.Uri.file(await managed.createFile(row.id, directory, withEnding(name)));
    refresh();
    await openConsole({ kind: 'console', resourceUri: uri, profileId: row.id });
    return uri;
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
  const run = (id, ...args) => vscode.commands.executeCommand(id, ...args);
  /** Shows the text of the chosen file, with the focus still in the tree. */
  async function preview(target) {
    trusted();
    const item = selected(target); if (!['file', 'console'].includes(item?.kind)) return;
    await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(item.resourceUri), { preview: true, preserveFocus: true });
  }
  /** Select In for a row: Files itself, the data source of a console, and what takes a file or a directory. */
  async function selectRow(item) {
    const place = placeOfRow(item); if (!place) return;
    const { uri, directory } = place, source = item.profileId && profileRow(item.profileId);
    await chooseIn(run, { files: () => view.reveal(item, { select: true, focus: true }), ...source && revealSource && { explorer: () => revealSource(source.id) },
      ...!directory && { structure: async () => { await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(uri), { preview: false }); await run('rocketbrain.desktop.focusStructureToolWindow'); } },
      ...!directory && isChangedFile(vscode, uri) && { commit: () => run('rocketbrain.vcs.commit.show') },
      navigation: () => run('rocketbrain.desktop.focusNavigationBar'), system: () => run('revealFileInOS', uri),
      terminal: () => run('workbench.action.terminal.newWithCwd', { cwd: directory ? uri.fsPath : path.dirname(uri.fsPath) }) }, true);
  }
  async function refactorRow(item) {
    if (!placeOfRow(item)) return;
    const rows = refactorRows(item), chosen = rows[await run('rocketbrain.desktop.refactoring.choose', { title: 'Refactor This', row: true, ...!rows.length && { middle: true, plain: true },
      rows: rows.length ? rows.map(([label, key, , line]) => ({ label, key, ...line && { line } })) : [{ label: 'Nothing here', off: true }] })];
    if (chosen) await run(chosen[2], ...chosen[2] === commands.copyItem ? [{ source: 'files' }] : [item]);
  }
  /** Alt+Insert at a console and in a folder of them. */
  async function newAtConsoles(item) {
    const id = await run('rocketbrain.desktop.newListPopup', { title: 'New', rows: NEW_CONSOLE_ROWS.filter(row => item.kind !== 'consoles' || ['scratch', 'newConsole', 'queryFile'].includes(row.id)) });
    if (id === 'scratch') await run('rocketbrain.editor.scratchFile'); else if (id === 'queryFile') await run('rocketbrain.desktop.newQueryFile');
    else if (id) await { newSqlFile, newDirectory, newConsole }[id](id === 'newConsole' && item.kind === 'consoles' ? undefined : item);
  }
  /** A key on the chosen row, without opening the file first. A row that a key has nothing for stays as it is. */
  async function rowKey(name) {
    const item = selected(), uri = item?.resourceUri;
    const own = { selectIn: selectRow, refactorThis: refactorRow, new: newAtConsoles }[name]; if (own) return item && own(item);
    if (!uri || !['file', 'directory', 'console'].includes(item.kind)) return;
    const isFolder = item.kind === 'directory', inProject = Boolean(vscode.workspace.getWorkspaceFolder?.(uri));
    if (name === 'split') { if (!isFolder) await openInRightSplit(item); return; }
    if (name === 'window') {
      if (isFolder) return; trusted();
      // A file that is open here already stays open here too.
      const isOpen = (vscode.window.tabGroups?.all ?? []).some(group => group.tabs.some(tab => tab.input?.uri?.toString() === uri.toString()));
      await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(uri), { preview: false }); await run(`workbench.action.${isOpen ? 'copy' : 'move'}EditorToNewWindow`); return;
    }
    if (!inProject) return;
    if (name === 'bookmark') await run('rocketbrain.bookmarks.toggleResource', uri);
    else if (name === 'mnemonic') await run('rocketbrain.bookmarks.assignResource', uri);
    else if (/^\d$/u.test(name)) await run('rocketbrain.bookmarks.setResource', uri, name);
    else if (name === 'git') await run('rocketbrain.desktop.git', isFolder ? 'addFolder' : 'addFile', uri);
  }
  async function copyItem(target, items) {
    trusted();
    if (!isDataGripMode()) throw Error('Switch to DataGrip mode before copying a project file.');
    // Several files and directories go to one directory together.
    const rows = target?.source === 'files' ? allSelected() : Array.isArray(items) ? items : [];
    if (rows.length > 1) return vscode.commands.executeCommand('rocketbrain.project.copySelected', undefined, rows);
    const active = vscode.window.activeTextEditor?.document.uri;
    // F5 in Files copies the selected item; F5 or Ctrl+Shift+S in an editor copies the file shown there.
    const fromFiles = target?.source === 'files';
    const explicit = fromFiles ? undefined : target?.scheme === 'file' && typeof target.fsPath === 'string' ?
      { kind: 'file', resourceUri: target } : target;
    const item = explicit || (fromFiles ? selected() : active?.scheme === 'file' ? { kind: 'file', resourceUri: active } : selected());
    if (!item || !['file', 'directory', 'console'].includes(item.kind) && !isRootRow(item) || item.resourceUri?.scheme !== 'file') {
      throw Error('Choose a project file or directory in Files.');
    }
    const isFile = ['file', 'console'].includes(item.kind), source = item.resourceUri.fsPath;
    // Save As… of a console starts in the home directory, as DataGrip's does.
    let isConsole = false; try { managed.inspectFile(item.resourceUri); isConsole = isFile; } catch { /* A file of the project. */ }
    const roots = [...await projectRoots(), ...contained(scratchDirectory.fsPath, source) ? [scratchDirectory.fsPath] : []];
    const sourceDirectory = isConsole ? os.homedir() : path.dirname(source);
    const destinations = await copyDestinations(sourceDirectory, roots), offeredDestinations = new Set(destinations.map(choice => choice.path));
    // Where a console and a folder of the project are is outside of the project.
    if ((isConsole || isRootRow(item)) && !offeredDestinations.has(sourceDirectory)) destinations.unshift({ label: sourceDirectory, path: sourceDirectory });
    if (!destinations.length) throw Error('The selected file is outside the open or attached project directories.');
    let name = path.basename(source), directory = sourceDirectory;
    for (;;) {
      const response = await vscode.commands.executeCommand('rocketbrain.desktop.copyProjectFileDialog',
        { name, directory, destinations, isDirectory: !isFile, ...isConsole ? { source } : {} });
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
        copied = await copyProjectFile({ source, directory, name, roots: isConsole ? [...roots, managed.root] : roots,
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
      refresh(); tellCreated(vscode, [copiedUri]);
      try {
        if (response.values?.openInEditor === true && isFile) {
          const document = await vscode.workspace.openTextDocument(copiedUri);
          await vscode.window.showTextDocument(document, { preview: false });
        } else if (response.values?.openInEditor === true) {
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
    await managed.assertFile(source.uri, source.profileId);
    const wasOpen = await releaseForMutation(source.uri);
    const file = await managed.moveConsole(source.uri, source.directory, name);
    refresh();
    if (wasOpen) await openConsole({ kind: 'console', resourceUri: vscode.Uri.file(file), profileId: source.profileId });
    return vscode.Uri.file(file);
  }
  async function duplicateConsole(target) {
    const source = await checkedConsole(target);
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
  async function deleteConsole(target, items) {
    if (allSelected(target, items).some(row => CONSOLE_FOLDERS.has(row.kind))) return deleteConsoles(target, items);
    const sources = []; for (const row of allSelected(target, items)) sources.push(await checkedConsole(row));
    if (!sources.length) sources.push(await checkedConsole(target));
    const one = sources.length === 1, answer = one ? 'Delete Query Console' : 'Delete Query Consoles';
    const accepted = await vscode.window.showWarningMessage(one ? `Delete query console ${path.basename(sources[0].file)}?` : `Delete ${sources.length} query consoles?`,
      { modal: true, detail: one ? 'This removes the SQL file from application storage.' : `This removes the SQL files from application storage: ${sources.map(({ file }) => path.basename(file)).join(', ')}.` }, answer);
    if (accepted !== answer) return;
    for (const source of sources) {
      trusted();
      await managed.assertFile(source.uri, source.profileId);
      // One with an open transaction ends it here. Those before it are gone, and the tree shows that.
      try { await releaseForMutation(source.uri); await managed.deleteConsole(source.uri); } finally { refresh(); }
    }
    return { state: 'deleted', uri: sources[0].uri.toString(), ...!one && { uris: sources.map(({ uri }) => uri.toString()) } };
  }
  /**
   * Delete… on Database Consoles, on the folder of a data source and on a directory in it: the consoles in it go, and the directories that are empty then. The folder of a
   * data source is drawn for the source, so it stays in the tree as long as that is there.
   */
  async function deleteConsoles(target, items) {
    trusted();
    const rows = allSelected(target, items), found = new Map(), directories = new Map();
    if (!rows.length || rows.some(row => row.kind !== 'console' && !CONSOLE_FOLDERS.has(row.kind))) throw Error('Choose query consoles or a folder of them in Files.');
    async function read(directory, profileId) {
      let entries;
      try { entries = await managed.listDirectory(directory, profileId); } catch (error) { if (error.code === 'ENOENT') return; throw error; }
      directories.set(directory, profileId);
      for (const entry of entries) if (entry.directory) await read(entry.path, profileId); else found.set(entry.path, entry);
    }
    for (const row of rows) {
      if (row.kind === 'console') found.set(row.resourceUri.fsPath, { path: row.resourceUri.fsPath, name: path.basename(row.resourceUri.fsPath), profileId: row.profileId });
      else if (row.kind === 'consoles') for (const source of await managed.listSources()) await read(source.directory, source.profileId);
      else await read(row.resourceUri.fsPath, row.profileId);
    }
    const own = [...directories.keys()].filter(directory => path.dirname(directory) !== managed.root), counted = (count, word, more) => `${count} ${count === 1 ? word : more}`;
    if (!found.size && !own.length) { await vscode.window.showInformationMessage('There is no query console here.'); return { state: 'empty' }; }
    const what = [...found.size ? [counted(found.size, 'query console', 'query consoles')] : [], ...own.length ? [counted(own.length, 'directory', 'directories')] : []].join(' and ');
    const sources = [...new Set([...found.values(), ...own.map(directory => ({ profileId: directories.get(directory) }))].map(({ profileId }) => profileRow(profileId)?.name ?? `a removed data source (${profileId.slice(0, 8)})`))];
    const accepted = await vscode.window.showWarningMessage(`Delete ${what}?`, { modal: true, detail: `This removes the SQL files from application storage. They belong to ${sources.slice(0, 20).join(', ')}${sources.length > 20 ? ' and others' : ''}.` }, 'Delete');
    if (accepted !== 'Delete') return;
    try {
      for (const { path: file, profileId } of found.values()) {
        trusted();
        const uri = vscode.Uri.file(file); await managed.assertFile(uri, profileId);
        // One with an open transaction ends it here. Those before it are gone, and the tree shows that.
        await releaseForMutation(uri); await managed.deleteConsole(uri);
      }
      // The deepest first.
      for (const [directory, profileId] of [...directories].sort(([a], [b]) => b.length - a.length)) await managed.removeEmptyDirectory(directory, profileId);
    } finally { refresh(); }
    return { state: 'deleted', consoles: found.size };
  }
  function managedActive() {
    const uri = vscode.window.activeTextEditor?.document.uri;
    try { managed.inspectFile(uri); return true; } catch { return false; }
  }
  // The names from a folder down to a file, when the file is in it.
  const pathsOf = uri => uri.scheme === 'file' ? path : path.posix, resourcePath = uri => uri.scheme === 'file' ? uri.fsPath : uri.path;
  function namesDown(owner, uri) {
    if (owner?.scheme !== uri.scheme || owner.authority !== uri.authority) return;
    const paths = pathsOf(uri), value = paths.relative(resourcePath(owner), resourcePath(uri));
    if (value && !paths.isAbsolute(value) && value !== '..' && !value.startsWith('..' + paths.sep)) return value.split(paths.sep);
  }
  const nearest = (owners, uri, folderOf) => owners.filter(owner => namesDown(folderOf(owner), uri))
    .sort((a, b) => resourcePath(folderOf(b)).length - resourcePath(folderOf(a)).length)[0];
  // Whether the tree has a row for a file: it goes by the paths, and looks only at the file and at the folders above it. The rows of a
  // folder are read when somebody wants to see them.
  async function hasRow(uri) {
    if (!uri?.path) return false;
    const folders = vscode.workspace.workspaceFolders || [], consolesFolder = vscode.Uri.file(managed.root);
    const owners = [...folders.map(folder => folder.uri), scratchDirectory, consolesFolder];
    if (!folders.length && defaultProject && isDataGripMode()) {
      if (!attached) void readDefaultProject().catch(() => undefined);
      owners.push(...(await attached).map(directory => vscode.Uri.file(directory)));
    }
    const owner = nearest(owners, uri, folder => folder);
    if (!owner) return false;
    if (owner === consolesFolder) managed.inspectFile(uri);
    const names = namesDown(owner, uri);
    const kinds = await Promise.all(names.map(async (_, at) => (await vscode.workspace.fs.stat(vscode.Uri.joinPath(owner, ...names.slice(0, at + 1)))).type));
    // Nothing is shown below a link, and no link among the consoles.
    return kinds.every((kind, at) => at < names.length - 1 ? kind === vscode.FileType.Directory : owner !== consolesFolder || kind === vscode.FileType.File);
  }
  async function openedFileItem(uri) {
    if (!uri?.path) return;
    const paths = pathsOf(uri), roots = await provider.getChildren();
    if (roots[0]?.kind === 'defaultProject') roots.push(...await provider.getChildren(roots[0]));
    const owners = roots.map(item => [item, item.resourceUri]);
    owners.push([scratches, scratchDirectory]);
    if (namesDown(vscode.Uri.file(managed.root), uri)) {
      for (const source of await provider.getChildren(consoles)) owners.push([source, source.resourceUri]);
    }
    const owner = nearest(owners, uri, ([, directory]) => directory);
    if (!owner) return;
    let parent = owner[0], directory = resourcePath(owner[1]);
    for (const name of namesDown(owner[1], uri)) {
      directory = paths.join(directory, name);
      const children = await provider.getChildren(parent);
      parent = children.find(item => item.resourceUri && paths.relative(directory, resourcePath(item.resourceUri)) === '');
      if (!parent) return;
    }
    return parent;
  }
  // Scroll from Editor, as in DataGrip 2026.3: the Files tool window opens when it is closed and the file in the editor is chosen in it.
  // The window opens at once; reading the folders down to the file the first time can take a few seconds (installed 0.341.0).
  async function selectOpenedFile() {
    const uri = vscode.window.activeTextEditor?.document.uri;
    if (uri && view && !view.visible) void Promise.resolve(vscode.commands.executeCommand(`${viewId}.focus`)).catch(() => undefined);
    const item = await openedFileItem(uri);
    if (item && !disposed && view && uri?.toString() === vscode.window.activeTextEditor?.document.uri.toString()) {
      await view.reveal(item, { focus: true, select: true, expand: false });
    }
  }
  // What the chosen rows are, for the keys: each of these is on when all of them are such rows.
  const selectionKeys = {
    consoleSelected: row => row.kind === 'console',
    consoleFolderSelected: row => CONSOLE_FOLDERS.has(row.kind),
    consolePlaceSelected: row => row.kind === 'console' || CONSOLE_FOLDERS.has(row.kind),
    // A file or a directory of the project, of a directory attached to it or of Scratch Files, which the keys of the Project tree work on (src/project-files-vscode.js).
    fileSelected: row => ['file', 'directory'].includes(row.kind) && Boolean(row.parent),
    // The folders of the project, where files are copied from and pasted to. Scratch Files takes files too.
    rootSelected: isRootRow,
    takesFiles: row => ['file', 'directory', 'scratches'].includes(row.kind) || isRootRow(row),
    // Any row with a place on the disk.
    placeSelected: row => Boolean(placeOfRow(row))
  };
  function publishSelection() {
    const rows = view?.visible ? allSelected() : [];
    for (const [name, is] of Object.entries(selectionKeys)) void vscode.commands.executeCommand('setContext', 'rocketbrain.dbFiles.' + name, rows.length > 0 && rows.every(is));
  }
  function publishOpenedFile() {
    const revision = ++openedFileRevision;
    void hasRow(vscode.window.activeTextEditor?.document.uri).catch(() => false).then(isShown => {
      if (disposed || revision !== openedFileRevision || isShown === canSelectOpenedFile) return;
      canSelectOpenedFile = isShown;
      void vscode.commands.executeCommand('setContext', 'rocketbrain.dbFiles.canSelectOpenedFile', isShown);
    });
  }
  // The file of the editor, or a folder it is in, came or went.
  subscriptions.push(hearDisk(vscode, file => {
    const uri = vscode.window.activeTextEditor?.document.uri;
    if (uri?.scheme === 'file' && contained(file, uri.fsPath)) publishOpenedFile();
  }, { changes: false }));
  function publishActiveEditor() {
    void vscode.commands.executeCommand('setContext', 'rocketbrain.dbFiles.managedConsoleActive', managedActive());
    publishOpenedFile();
  }
  view = vscode.window.createTreeView(viewId, { treeDataProvider: provider, canSelectMany: true, dragAndDropController: createProjectDrag(vscode, viewId) });
  subscriptions.push(view, view.onDidChangeActiveItem(publishSelection), ...view.onDidChangeSelection ? [view.onDidChangeSelection(publishSelection)] : [], view.onDidChangeVisibility(() => { publishSelection(); publishOpenedFile(); }),
    vscode.window.onDidChangeActiveTextEditor(publishActiveEditor));
  const actions = { selectOpenedFile, newScratch, newConsole, openConsole, openDefaultConsole, pickSourceConsole, newDirectory, renameConsole,
    copyItem, openInRightSplit, preview, rowKey, newSqlFile,
    duplicateConsole, moveConsole, deleteConsole, deleteConsoles };
  for (const [name, id] of Object.entries(commands)) subscriptions.push(vscode.commands.registerCommand(id, async (...args) => {
    try {
      // The editor's menu of a console passes the file of the editor (docs/desktop-04290-editor-menu-by-sql-editor.md).
      const fromEditor = args.length === 1 && typeof args[0]?.scheme === 'string' && !args[0].resourceUri && !args[0].kind;
      if ((!args.length || fromEditor) && managedActive() && ['renameConsole', 'duplicateConsole'].includes(name)) {
        const uri = vscode.window.activeTextEditor.document.uri;
        return await actions[name]({ kind: 'console', resourceUri: uri, profileId: managed.inspectFile(uri).profileId });
      }
      return await actions[name](...args);
    } catch (error) { if (!disposed) await vscode.window.showErrorMessage('DataGrip Files: ' + error.message); }
  }));
  for (const event of ['onDidChangeWorkspaceFolders', 'onDidCreateFiles', 'onDidDeleteFiles', 'onDidRenameFiles']) {
    if (vscode.workspace[event]) subscriptions.push(vscode.workspace[event](refresh));
  }
  if (dbConnections?.onDidChange) subscriptions.push(dbConnections.onDidChange(followSessions));
  if (dbConnections?.onDidChangeSources) subscriptions.push(dbConnections.onDidChangeSources(followSessions));
  if (database?.onDidChangeProfileSessions) subscriptions.push(database.onDidChangeProfileSessions(followSessions));
  if (database?.onDidChangeSqlFileProfile) subscriptions.push(database.onDidChangeSqlFileProfile(refresh));
  publishSelection(); publishActiveEditor();
  // Where scratch files and database consoles live, for TODO's All Places and Scratches and Consoles.
  const specialRoots = () => [{ uri: scratchDirectory, label: 'Scratch Files' }, { uri: vscode.Uri.file(managed.root), label: 'Database Consoles' }];
  // The folders the tree shows beside those of the workspace, for what works on its rows.
  const otherPlaces = () => ({ attached: isDataGripMode() && !vscode.workspace.workspaceFolders?.length ? attachedNow : [], scratches: scratchDirectory.fsPath, consoles: managed.root });
  return { provider, projectProvider, managed, specialRoots, otherPlaces, refresh, selectedItem: () => view?.activeItem, selectedItems: () => allSelected(), dataSources: sourceRows, sourceInFocus,
    newScratch, newConsole, openConsole, openDefaultConsole,
    pickSourceConsole, newDirectory,
    renameConsole, copyItem, duplicateConsole, moveConsole, deleteConsole,
    dispose() { disposed = true; for (const subscription of subscriptions) subscription.dispose(); } };
}

module.exports = { viewId, commands, registerDataGripFiles };
