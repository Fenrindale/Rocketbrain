'use strict';

const path = require('node:path');
const fs = require('node:fs/promises');
const yauzl = require('yauzl');
const { normalizeScopes, matchesScope, scopeMayContain } = require('./db/scopes-model');
const {normalizeFileNesting, groupFileNames} = require('./project-file-nesting');
const { createIgnoredNames } = require('./ignored-files');
const { createClassNames } = require('./java/class-names');
const { fileRole, folderRole } = require('./java/folder-roles');
const { BUILD_FILES, later: libraries } = require('./java/iml-libraries');

const HIDDEN = new Set(['.git', '.rocketbrain', 'node_modules', 'dist', 'target', '.vscode-test']);
const EXCLUDED = new Set(['dist', 'target']);
// The views of the original's list in its order (orig-idea/project-view-list-0284.png); named scopes from Settings › Scopes follow.
const VIEW_MODES = Object.freeze(['project', 'packages', 'projectFiles', 'production', 'tests', 'markdown', 'openFiles', 'scratches']);
const VIEW_LABELS = Object.freeze({ project: 'Project', packages: 'Packages', projectFiles: 'Project Files', production: 'Production',
  tests: 'Tests', markdown: 'Markdown', openFiles: 'Open Files', scratches: 'Scratches and Consoles' });
const SCOPE_ID = /^scope:[a-z0-9-]{1,64}$/u;
// When a file whose members came back empty is asked for them again: an engine that is busy or still starts answers with nothing.
const MEMBERS_AGAIN = [2000, 10000, 30000];
// A folder whose files are unknown is read this far to see whether it holds a file of the view; past it, the folder stays shown.
const FOLDER_PROBE_LIMIT = 2000;
const DEFAULT_OPTIONS = Object.freeze({
  modules: false, excludedFiles: false, compactMiddlePackages: true,
  members: false, flattenPackages: false, abbreviateQualifiedNames: false, libraryContents: false,
  fileDetails: false, foldersOnTop: true, scratchesAndConsoles: true,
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
const NEIGHBOURS = 'rocketbrain.project.neighbours';
const SPECIAL_FILES = 'rocketbrain.project.specialFiles';
const nativeExplorer = 'workbench.files.action.showActiveFileInExplorer';
const systemExplorer = 'revealFileInOS';
const samePath = (left, right) => path.relative(left, right) === '';
const holdsPath = (folder, inner) => {
  const relative = path.relative(folder, inner);
  return relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
};
// One path as the key of a row, however it is written.
const placeOf = file => process.platform === 'win32' ? path.resolve(file).toLowerCase() : path.resolve(file);
const DIRECTORY = 'rocketbrain.project.directory';
// What happened to these files changes what rows other than their own say: a module file or a library of the project was written; a build
// file, .idea or a usual folder of sources came or went.
const MODULE_FILE = /(?:^|\/)(?:[^/]+\.iml|\.idea\/(?:modules\.xml|libraries\/[^/]+\.xml))$/iu;
const saysMore = (relative, isNews) => MODULE_FILE.test(relative) || isNews && (/(?:^|\/)\.idea(?:\/libraries)?$/iu.test(relative) ||
  BUILD_FILES.includes(path.posix.basename(relative)) || SOURCE_ROOTS.some(root => root === relative || root.startsWith(`${relative}/`)));
// The part of the symbols the rows of Show Members are made of, to see whether they differ. The symbols themselves say nothing of their places
// and their children when they are made a text.
const membersPart = symbols => (symbols ?? []).map(({ name, detail, selectionRange: at, children }) => [name, detail, at?.start?.line, at?.start?.character, at?.end?.line, at?.end?.character, membersPart(children)]);
const membersText = symbols => { try { return JSON.stringify(membersPart(symbols)); } catch { return undefined; } };
// What was read for the rows since the last refresh: the rows under each folder, the row of each place, the folders that were read, those
// that are links and the files that were looked for and that the view leaves out.
const nothingKept = () => ({ rows: new Map(), own: new WeakSet(), places: new Map(), read: new Set(), linked: new Set(), leftOut: new Set(), special: undefined });
const localUri = uri => uri?.scheme === 'file' && !uri.authority && !uri.query && !uri.fragment &&
  typeof uri.fsPath === 'string' && path.isAbsolute(uri.fsPath);
const abbreviatedPackage = qualified => {
  const parts = qualified.split('.');
  return parts.slice(0, -1).map(part => part[0]).concat(parts.at(-1)).join('.');
};

// Package and class names are read from archive metadata only. Never extract or execute a library entry.
function archiveEntries(file) {
  return new Promise((resolve, reject) => yauzl.open(file, { lazyEntries: true, strictFileNames: true }, (error, zip) => {
    if (error) return reject(error);
    const names = [], seen = new Set();
    let settled = false;
    const fail = reason => {
      if (settled) return;
      settled = true;
      zip.close();
      reject(reason);
    };
    zip.on('error', fail);
    zip.on('entry', entry => {
      const name = entry.fileName.replace(/\/$/, '');
      const parts = name.split('/');
      if (names.length >= 50000 || name.length > 2048 || parts.length > 64 ||
          parts.some(part => !part || part === '.' || part === '..' || part.includes('\\') || part.includes('\0'))) {
        return fail(Error('The library archive has an unsupported entry path or size.'));
      }
      if (!seen.has(name)) { seen.add(name); names.push({ parts, directory: entry.fileName.endsWith('/') }); }
      zip.readEntry();
    });
    zip.on('end', () => { if (!settled) { settled = true; resolve(names); } });
    zip.readEntry();
  }));
}

function archiveTree(entries) {
  const root = { directories: new Map(), files: new Set() };
  for (const entry of entries) {
    let node = root;
    for (const segment of entry.directory ? entry.parts : entry.parts.slice(0, -1)) {
      if (!node.directories.has(segment)) node.directories.set(segment, { directories: new Map(), files: new Set() });
      node = node.directories.get(segment);
    }
    if (!entry.directory) node.files.add(entry.parts.at(-1));
  }
  return root;
}

class ProjectTree {
  constructor(vscode, { sourceRoots = () => [], importedProjects = () => [],
    generatedMetadataForDirectory = () => [], fileNote, fileTypeOverride } = {}) {
    this.vscode = vscode;
    this.events = new vscode.EventEmitter();
    this.onDidChangeTreeData = this.events.event;
    // Rows were drawn, and the editor knows them now. A refresh makes it forget all of them until then.
    this.drawn = new vscode.EventEmitter();
    this.onDidDraw = this.drawn.event;
    this.viewMode = 'project';
    this.scopes = [];
    this.options = { ...DEFAULT_OPTIONS };
    this.fileNesting = normalizeFileNesting();
    this.sourceRoots = sourceRoots;
    this.importedProjects = importedProjects;
    this.generatedMetadataForDirectory = generatedMetadataForDirectory;
    // Text beside a folder or a file, such as how much of it a run covered.
    this.fileNote = fileNote;
    // Whether a file has an override of its file type, for Override File Type and Revert File Type Override.
    this.fileTypeOverride = fileTypeOverride;
    this.specialFilesProvider = undefined;
    this.specialFilesChanges = undefined;
    this.javaScratchSource = undefined;
    this.javaScratchChanges = undefined;
    this.javaScratchMigrationWarned = false;
    this.activateCommand = 'vscode.open';
    this.specialActivateCommand = 'rocketbrain.project.activateSpecial';
    this.libraryOpenCommand = 'rocketbrain.project.openLibraryEntry';
    this.libraryIndex = new Map();
    this.memberState = new Map();
    this.memberGeneration = 0;
    this.memberQueue = [];
    this.activeMemberTasks = 0;
    this.memberRefreshTimers = new Map();
    this.memberReadyTimer = undefined;
    this.membersCame = new Set();
    this.memberChanges = this.vscode.workspace.onDidChangeTextDocument?.(event => {
      if (localUri(event.document?.uri)) this.renewMembers(event.document.uri);
    });
    this.disposed = false;
    this.ignoredNames = createIgnoredNames(vscode);
    this.kept = nothingKept();
    this.statLater = new Set();
    this.drawing = 0;
    this.tellLater = new Set();
    this.disk = vscode.workspace.createFileSystemWatcher?.('**/*');
    this.diskChanges = [this.disk, ...['onDidCreate', 'onDidDelete', 'onDidChange'].map(name => this.disk?.[name]?.(uri => this.hearDisk(uri, name !== 'onDidChange')))];
    this.classNames = createClassNames(vscode, uris => this.drawAgain(uris.map(uri => uri.fsPath)));
    // The navigation bar asks for the files beside the one it is on.
    this.neighbourCommand = vscode.commands?.registerCommand?.(NEIGHBOURS, uri => this.neighbours(uri));
  }

  // The menus of a row in a source root differ (New lists classes there), so the workbench gets such a row under a kind of its own.
  // A folder of a Java module also says what it is to the module, for Mark Directory As (docs/desktop-03880-mark-directory.md):
  // ".mark-<role>", with ".marks" when Sources Root and Unmark as Sources Root can change it and ".content" for the module's own folder
  // (docs/desktop-03900-module-settings.md), before that kind. A patch file says so with ".patch", for Apply Patch…
  // (docs/desktop-03940-apply-patch-file.md). A folder that holds JAR files says ".jars" and a JAR file no library has says ".jar", for
  // Add as Library…, with ".iml" when the IntelliJ IDEA project it is in can take the library (docs/desktop-03960-add-as-library.md).
  // A file whose file type is overridden says ".typed", for Revert File Type Override (docs/desktop-03980-override-file-type.md). A Java
  // file of a source folder says ".java", for Find Usages of its class (docs/desktop-03990-find-usages-row.md). A file a module file
  // can exclude says ".kinds", and ".excluded" when it does (docs/desktop-04010-mark-file-excluded.md).
  // The editor knows the rows of a folder only when all of them are drawn, and what a row says of itself before that is lost. So a change
  // that comes while rows are drawn is told right after them.
  async getTreeItem(item) {
    this.drawing++;
    try { return await this.drawnItem(item); }
    finally { if (!--this.drawing) setImmediate(() => { this.tellRows([]); if (!this.disposed) this.drawn.fire(); }); }
  }
  tellRows(rows) {
    for (const row of rows) this.tellLater.add(row);
    if (this.drawing || this.disposed || !this.tellLater.size) return;
    const told = [...this.tellLater];
    this.tellLater.clear();
    this.events.fire(told.length > 1 ? told : told[0]);
  }
  async drawnItem(item) {
    if (!['rocketbrain.project.directory', 'rocketbrain.project.file'].includes(item?.contextValue) || !localUri(item.resourceUri)) return item;
    const folder = this.containingFolder(item.resourceUri), note = this.fileNote?.(item.resourceUri.fsPath);
    const kind = (await this.sourcePaths()).some(root => { const relative = path.relative(root, item.resourceUri.fsPath); return !relative || relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative); }) ? 'source'
      : folder && samePath(folder.uri.fsPath, item.resourceUri.fsPath) ? 'root' : undefined;
    const marked = item.contextValue === 'rocketbrain.project.directory' ? this.folderRole(item.resourceUri.fsPath) : null;
    const patch = item.contextValue === 'rocketbrain.project.file' && /\.(?:patch|diff)$/iu.test(item.resourceUri.fsPath);
    const library = await this.libraryFlag(item, folder);
    const typed = item.contextValue === 'rocketbrain.project.file' && this.fileTypeOverride?.(item.resourceUri.fsPath) === true;
    const java = item.contextValue === 'rocketbrain.project.file' && kind === 'source' && /\.java$/iu.test(item.resourceUri.fsPath);
    const fileKind = item.contextValue === 'rocketbrain.project.file' ? this.fileRole(item.resourceUri.fsPath) : null;
    const own = `${item.contextValue}${fileKind?.kinds ? `.kinds${fileKind.excluded ? '.excluded' : ''}` : ''}${marked ? `.mark-${marked.role}${marked.marks ? '.marks' : ''}${marked.kinds ? '.kinds' : ''}${marked.content ? '.content' : ''}` : ''}${patch ? '.patch' : ''}${typed ? '.typed' : ''}${library}${java ? '.java' : ''}${kind ? `.${kind}` : ''}`;
    // A Java file that is about one class has the name of the class; the row itself keeps the file name for its place among the others.
    const className = java ? await this.classNames.nameOf(item.resourceUri) : undefined;
    return own !== item.contextValue || note || className ? Object.assign(Object.create(Object.getPrototypeOf(item)), item, { contextValue: own, ...className && item.label === path.basename(item.resourceUri.fsPath) && { label: className }, ...note && { description: [item.description, note].filter(value => typeof value === 'string' && value).join('  ') } }) : item;
  }
  // Whether Add as Library… is offered for a row: the JAR files the libraries of the project already have, whether a folder holds one and
  // whether a project can take a library there. Each is asked once, until a refresh or until the disk says otherwise.
  async libraryFlag(item, folder) {
    const file = item.resourceUri.fsPath, directory = item.contextValue === DIRECTORY, holdsJars = () => libraries.holdsJars(file);
    if (!folder || (directory ? !await (this.isLinked(file) ? holdsJars() : this.asked('jarFoldersNow', placeOf(file), holdsJars)) : !/\.jar$/iu.test(file))) return '';
    const root = folder.uri.fsPath;
    if (!directory && (await this.asked('libraryJarsNow', placeOf(root), () => libraries.imlLibraryJars([root])
      .then(found => new Set(found.jars.map(placeOf)), () => new Set()))).has(placeOf(file))) return '';
    const isTaken = await this.asked('libraryPlacesNow', placeOf(path.dirname(file)), () => libraries.libraryPlace(file, [root]).then(Boolean, () => false));
    return `.${directory ? 'jars' : 'jar'}${isTaken ? '.iml' : ''}`;
  }
  asked(name, key, ask) {
    // Nobody tells of a change where the disk isn't watched, so it is looked at for each row.
    if (!this.disk) return ask();
    const known = this[name] ??= new Map();
    if (!known.has(key)) known.set(key, ask());
    return known.get(key);
  }
  // The imported Java modules, read once a refresh: each question gets a copy of the whole model.
  importedNow() {
    if (this.projectsNow) return this.projectsNow;
    try { return this.projectsNow = this.importedProjects() || []; } catch { return []; /* A Java model may still be importing. */ }
  }
  // What a file is to the imported Java modules, read once a refresh.
  fileRole(file) {
    const roles = this.fileRolesNow ??= new Map(), key = path.normalize(file).toLowerCase();
    if (!roles.has(key)) {
      try { roles.set(key, fileRole(this.importedNow(), file)); } catch { roles.set(key, null); }
    }
    return roles.get(key);
  }
  // What a folder is to the imported Java modules, read once a refresh.
  folderRole(directory) {
    const roles = this.folderRolesNow ??= new Map(), key = path.normalize(directory).toLowerCase();
    if (!roles.has(key)) {
      try { roles.set(key, folderRole(this.importedNow(), directory)); } catch { roles.set(key, null); }
    }
    return roles.get(key);
  }
  // Source roots of Java and Kotlin, read once for the rows of one refresh.
  sourcePaths() {
    return this.sourcePathsNow ??= this.availableSourceRoots({ includeFallback: false })
      .then(roots => roots.map(uri => uri.fsPath).filter(root => path.basename(root).toLowerCase() !== 'resources'), () => []);
  }
  // In the Scratches and Consoles view the Scratches and Consoles row itself is not shown, so its children are at the top.
  getParent(item) {
    return this.viewMode === 'scratches' && item?.parent?.id === SPECIAL_FILES ? undefined : item.parent;
  }
  // An empty filtered view says so in the view (package.json viewsWelcome on rocketbrain.project.emptyView).
  setEmptyView(empty) {
    if (this.emptyView === empty) return;
    this.emptyView = empty;
    void Promise.resolve(this.vscode.commands?.executeCommand?.('setContext', 'rocketbrain.project.emptyView', empty)).catch(() => {});
  }

  setSpecialFilesProvider(provider) {
    this.specialFilesChanges?.dispose();
    this.specialFilesProvider = provider;
    this.specialFilesChanges = provider?.onDidChangeTreeData?.(() => this.drawSpecialFiles());
    this.refresh();
  }

  setJavaScratchSource(source) {
    this.javaScratchChanges?.dispose();
    this.javaScratchSource = source;
    this.javaScratchMigrationWarned = false;
    this.javaScratchChanges = source?.onDidChangeScratch?.(() => this.drawSpecialFiles());
    this.refresh();
  }
  // The scratches and consoles are under a row of their own; in their own view they are at the top.
  drawSpecialFiles() {
    if (this.disposed) return;
    if (this.viewMode === 'project' && this.kept.special) this.tellRows([this.kept.special]);
    else this.events.fire();
  }

  specialFilesNode(parent) {
    const row = new this.vscode.TreeItem('Scratches and Consoles',
      this.vscode.TreeItemCollapsibleState.Collapsed);
    row.id = SPECIAL_FILES;
    row.kind = 'special';
    row.nodeKind = 'specialFiles';
    row.viewMode = this.viewMode;
    row.specialFilesProvider = this.specialFilesProvider;
    row.contextValue = 'rocketbrain.dbFiles.special';
    row.parent = parent;
    return row;
  }

  specialFilesChild(row, parent) {
    const item = Object.assign(new this.vscode.TreeItem(row.label, row.collapsibleState), row);
    item.nodeKind = 'specialFiles';
    item.viewMode = this.viewMode;
    item.specialFilesProvider = parent.specialFilesProvider;
    item.parent = parent;
    if (['file', 'console'].includes(item.kind) && item.resourceUri) item.command = {
      command: this.specialActivateCommand, title: 'Open Scratch or Console', arguments: [item]
    };
    return item;
  }

  async specialFilesChildren(parent) {
    const active = () => this.specialFilesShown() && parent?.specialFilesProvider === this.specialFilesProvider;
    if (!active()) return [];
    const rows = (await this.specialFilesProvider.getChildren(parent) || [])
      .map(row => this.specialFilesChild(row, parent));
    if (!active()) return [];
    if (parent.kind !== 'scratches' || !this.javaScratchSource) return rows;
    if (this.vscode.workspace.isTrusted && this.javaScratchSource.migrateScratches) {
      try { await this.javaScratchSource.migrateScratches(); }
      catch (error) {
        if (!this.javaScratchMigrationWarned) {
          this.javaScratchMigrationWarned = true;
          void Promise.resolve(this.vscode.window.showWarningMessage?.(
            'Java scratch files could not be copied to shared storage: ' + error.message)).catch(() => {});
        }
      }
    }
    if (!active()) return [];
    const scratchUris = await this.javaScratchSource.listScratchFiles();
    if (!active()) return [];
    const javaRows = scratchUris.map(uri => {
      const row = new this.vscode.TreeItem(path.basename(uri.fsPath),
        this.vscode.TreeItemCollapsibleState.None);
      row.id = uri.toString();
      row.kind = 'file';
      row.nodeKind = 'specialFiles';
      row.viewMode = this.viewMode;
      row.specialFilesProvider = parent.specialFilesProvider;
      row.contextValue = 'rocketbrain.project.javaScratch';
      row.resourceUri = uri;
      row.parent = parent;
      row.command = { command: this.specialActivateCommand, title: 'Open Java Scratch', arguments: [row] };
      return row;
    });
    return [...rows, ...javaRows].sort((left, right) => String(left.label).localeCompare(String(right.label)));
  }

  // The named scopes live with Settings › Scopes; the tree keeps only the chosen view. A saved scope view waits for setScopes.
  getState() { return { viewMode: this.viewMode, options: { ...this.options },
    fileNesting: normalizeFileNesting(this.fileNesting) }; }
  restoreState(value) {
    if (!value || typeof value !== 'object') return false;
    const viewMode = VIEW_MODES.includes(value.viewMode) || (typeof value.viewMode === 'string' && SCOPE_ID.test(value.viewMode))
      ? value.viewMode : 'project';
    const options = { ...DEFAULT_OPTIONS };
    for (const [key, original] of Object.entries(DEFAULT_OPTIONS)) {
      const next = value.options?.[key];
      if (typeof original === 'boolean' && typeof next === 'boolean') options[key] = next;
      else if (key === 'sortBy' && ['name', 'type', 'modifiedNewest', 'modifiedOldest'].includes(next)) options[key] = next;
    }
    if (options.previewTab) options.openSingleClick = true;
    this.viewMode = viewMode;
    this.options = options;
    try { this.fileNesting = normalizeFileNesting(value.fileNesting); }
    catch { this.fileNesting = normalizeFileNesting(); }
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
  views() { return [...VIEW_MODES.map(id => ({ id, label: VIEW_LABELS[id] })),
    ...this.scopes.map(scope => ({ id: scope.id, label: scope.name }))]; }
  setScopes(value) {
    const scopes = normalizeScopes(value);
    this.scopes = scopes;
    if (!this.hasView(this.viewMode)) this.viewMode = 'projectFiles';
    this.refresh();
    return this.getState();
  }
  currentScope() { return this.scopes.find(scope => scope.id === this.viewMode); }
  // Scratch files and consoles show under Project (when its option is on) and as the Scratches and Consoles view.
  specialFilesShown() {
    return !this.disposed && Boolean(this.specialFilesProvider) &&
      (this.viewMode === 'scratches' || (this.viewMode === 'project' && this.options.scratchesAndConsoles));
  }
  relativeTo(folder, uri) { return path.relative(folder.uri.fsPath, uri.fsPath).split(path.sep).join('/'); }
  // Production, Tests, Markdown, Open Files and named scopes show the project roots with only the files of the view and the folders
  // on the way to them (orig-idea/project-view-production-0284.png, project-view-openfiles-0284.png). Production and Tests follow
  // the imported main and test source roots, or src/main and src/test when nothing is imported.
  async viewFilter() {
    const scope = this.currentScope();
    const mode = this.viewMode;
    if (scope) return { mode, file: relative => matchesScope(scope, relative), folder: relative => scopeMayContain(scope, relative), probe: true };
    if (this.viewMode === 'markdown') return { mode, file: relative => /\.(md|markdown)$/iu.test(relative), folder: () => true, probe: true };
    if (this.viewMode === 'openFiles') {
      const open = this.openFiles().map(uri => uri.fsPath);
      this.openFilesNow = this.openFilesText();
      const under = (parent, child) => { const relative = path.relative(parent, child); return relative && !relative.startsWith('..') && !path.isAbsolute(relative); };
      return { mode, file: (relative, uri) => open.some(item => samePath(item, uri.fsPath)),
        folder: (relative, uri) => open.some(item => under(uri.fsPath, item)) };
    }
    if (this.viewMode !== 'production' && this.viewMode !== 'tests') return undefined;
    const roots = await this.scopedSourceRoots(this.viewMode === 'tests' ? 'test' : 'main');
    const inside = (root, target) => { const relative = path.relative(root, target); return !relative.startsWith('..') && !path.isAbsolute(relative); };
    return { mode, file: (relative, uri) => roots.some(root => inside(root, uri.fsPath) && !samePath(root, uri.fsPath)),
      folder: (relative, uri) => roots.some(root => inside(root, uri.fsPath) || inside(uri.fsPath, root)) };
  }
  async scopedSourceRoots(kind) {
    const { Uri, workspace, FileType } = this.vscode;
    const roots = new Set();
    let imported = [];
    try { imported = this.sourceRoots() || []; }
    catch { /* A Java model may still be importing. Use the usual source folders. */ }
    for (const source of imported) {
      const uri = typeof source === 'string' ? Uri.file(source) : source?.uri || (source?.path && Uri.file(source.path));
      if (!localUri(uri) || !this.containingFolder(uri) || source?.unavailable) continue;
      const test = source?.scope === 'test' || /test/u.test(String(source?.role || ''));
      if ((kind === 'test') === test) roots.add(uri.fsPath);
    }
    if (!imported.length) for (const folder of this.workspaceFolders()) {
      for (const candidate of SOURCE_ROOTS.filter(item => item.startsWith(kind === 'test' ? 'src/test/' : 'src/main/'))) {
        const uri = Uri.joinPath(folder.uri, ...candidate.split('/'));
        try { if ((await workspace.fs.stat(uri)).type & FileType.Directory) roots.add(uri.fsPath); }
        catch { /* That source folder is not in this project. */ }
      }
    }
    return [...roots];
  }
  // Whether a folder holds a file of the view, read a bounded number of entries deep; a folder too large to read stays shown.
  async folderHasMatch(filter, folder, uri) {
    const { FileType, Uri } = this.vscode;
    // By the filter, which a reading that began before a change of the view still has.
    const key = uri.toString(), matches = this.folderMatches ??= new WeakMap(), known = matches.get(filter) ?? new Map();
    matches.set(filter, known);
    if (known.has(key)) return known.get(key);
    const pending = (async () => {
      const queue = [uri]; let read = 0;
      while (queue.length) {
        const directory = queue.shift();
        let entries;
        try { entries = await this.readEntries(directory); } catch { continue; }
        for (const [name, kind] of entries) {
          if (++read > FOLDER_PROBE_LIMIT) return true;
          const child = Uri.joinPath(directory, name), relative = this.relativeTo(folder, child);
          if (kind & FileType.Directory) { if (filter.folder(relative, child)) queue.push(child); }
          else if (filter.file(relative, child)) return true;
        }
      }
      return false;
    })();
    known.set(key, pending);
    return pending;
  }
  async shownInView(filter, uri, directory) {
    const folder = this.containingFolder(uri);
    if (!folder) return false;
    const relative = this.relativeTo(folder, uri);
    if (!directory) return filter.file(relative, uri);
    if (!filter.folder(relative, uri)) return false;
    return filter.probe ? this.folderHasMatch(filter, folder, uri) : true;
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
  setFileNesting(value) {
    const next = normalizeFileNesting(value);
    if (JSON.stringify(next) === JSON.stringify(this.fileNesting)) return false;
    this.fileNesting = next;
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
    const projects = this.importedNow();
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
  async libraryNode(library, parent) {
    const { TreeItem, TreeItemCollapsibleState, Uri } = this.vscode;
    let expandable = false;
    try {
      const stat = await fs.stat(library.path);
      expandable = stat.isDirectory() || stat.isFile() && /\.(?:jar|zip)$/i.test(library.path);
    } catch { /* Imported metadata can be stale while the Java model refreshes. */ }
    const row = new TreeItem(path.basename(library.path), expandable ?
      TreeItemCollapsibleState.Collapsed : TreeItemCollapsibleState.None);
    row.id = `rocketbrain.project.library:${path.normalize(library.path)}`;
    row.nodeKind = 'library';
    row.contextValue = 'rocketbrain.project.library';
    row.resourceUri = Uri.file(library.path);
    row.viewMode = this.viewMode;
    row.description = library.kind === 'modulepath' ? 'Module path' : 'Class path';
    row.tooltip = library.path;
    row.parent = parent;
    return row;
  }
  async libraryChildren(parent) {
    const libraryPath = parent.libraryPath || parent.resourceUri.fsPath;
    const stat = await fs.stat(libraryPath);
    if (stat.isDirectory()) {
      const directory = parent.resourceUri;
      const entries = await this.vscode.workspace.fs.readDirectory(directory);
      entries.sort(([leftName, leftKind], [rightName, rightKind]) =>
        Number(Boolean(rightKind & this.vscode.FileType.Directory)) -
          Number(Boolean(leftKind & this.vscode.FileType.Directory)) || leftName.localeCompare(rightName));
      return entries.map(([name, kind]) => {
        const uri = this.vscode.Uri.joinPath(directory, name);
        const row = new this.vscode.TreeItem(name, kind & this.vscode.FileType.Directory ?
          this.vscode.TreeItemCollapsibleState.Collapsed : this.vscode.TreeItemCollapsibleState.None);
        row.id = `rocketbrain.project.library:${uri.toString()}`;
        row.nodeKind = kind & this.vscode.FileType.Directory ? 'libraryDirectory' : 'libraryEntry';
        if (row.nodeKind === 'libraryEntry') row.contextValue = 'rocketbrain.project.libraryEntry';
        row.resourceUri = uri;
        row.libraryPath = libraryPath;
        row.viewMode = this.viewMode;
        if (row.nodeKind === 'libraryEntry' && /\.(?:java|class)$/i.test(name)) {
          row.command = { command: this.libraryOpenCommand, title: 'Open Library Class', arguments: [row] };
        }
        row.parent = parent;
        return row;
      });
    }
    if (!stat.isFile() || !/\.(?:jar|zip)$/i.test(libraryPath)) return [];
    const exact = await fs.stat(libraryPath, { bigint: true });
    const stamp = [exact.dev, exact.ino, exact.size, exact.mtimeNs, exact.ctimeNs].join('/');
    let cache = this.libraryIndex.get(libraryPath);
    if (!cache || cache.stamp !== stamp) {
      cache = { stamp, tree: archiveTree(await archiveEntries(libraryPath)) };
      if (this.libraryIndex.size >= 8 && !this.libraryIndex.has(libraryPath)) {
        this.libraryIndex.delete(this.libraryIndex.keys().next().value);
      }
      this.libraryIndex.set(libraryPath, cache);
    }
    let node = cache.tree;
    for (const segment of parent.archiveParts || []) node = node.directories.get(segment);
    if (!node) return [];
    const rows = [];
    for (const [name] of [...node.directories].sort(([a], [b]) => a.localeCompare(b))) {
      const parts = [...(parent.archiveParts || []), name];
      const row = new this.vscode.TreeItem(name, this.vscode.TreeItemCollapsibleState.Collapsed);
      row.id = `rocketbrain.project.library:${libraryPath}!/${parts.join('/')}/`;
      row.nodeKind = 'libraryDirectory'; row.libraryPath = libraryPath; row.archiveParts = parts;
      row.viewMode = this.viewMode;
      row.parent = parent; row.tooltip = `${libraryPath}!/${parts.join('/')}/`;
      rows.push(row);
    }
    for (const name of [...node.files].sort((a, b) => a.localeCompare(b))) {
      const parts = [...(parent.archiveParts || []), name];
      const row = new this.vscode.TreeItem(name, this.vscode.TreeItemCollapsibleState.None);
      row.id = `rocketbrain.project.library:${libraryPath}!/${parts.join('/')}`;
      row.nodeKind = 'libraryEntry'; row.libraryPath = libraryPath;
      row.contextValue = 'rocketbrain.project.libraryEntry';
      row.archiveParts = parts; row.libraryIdentity = stamp; row.viewMode = this.viewMode;
      if (/\.jar$/i.test(libraryPath) && /\.class$/i.test(name)) {
        row.command = { command: this.libraryOpenCommand, title: 'Open Library Class', arguments: [row] };
      }
      row.parent = parent; row.tooltip = `${libraryPath}!/${parts.join('/')}`;
      rows.push(row);
    }
    return rows;
  }
  ensureMemberState(uri) {
    if (!this.options.members || !/\.(?:java|kt)$/i.test(uri.fsPath) ||
        !this.containingFolder(uri) || typeof this.vscode.commands.executeCommand !== 'function') return;
    const key = uri.toString();
    if (this.memberState.has(key)) return this.memberState.get(key);
    const pending = { generation: this.memberGeneration, symbols: undefined };
    this.memberState.set(key, pending);
    this.memberQueue.push({ uri, key, pending });
    this.runMemberTasks();
    return pending;
  }
  runMemberTasks() {
    while (!this.disposed && this.activeMemberTasks < 4 && this.memberQueue.length) {
      const { uri, key, pending } = this.memberQueue.shift();
      if (this.memberState.get(key) !== pending || pending.generation !== this.memberGeneration) continue;
      this.activeMemberTasks++;
      Promise.resolve().then(() => this.vscode.commands.executeCommand('vscode.executeDocumentSymbolProvider', uri))
        .then(value => {
          const typeKinds = new Set([
            this.vscode.SymbolKind?.Class ?? 4, this.vscode.SymbolKind?.Interface ?? 10,
            this.vscode.SymbolKind?.Enum ?? 9, this.vscode.SymbolKind?.Struct ?? 22
          ]);
          const types = [], seen = new Set();
          const collect = (symbols, depth = 0) => {
            if (!Array.isArray(symbols) || depth > 32 || seen.size > 10000) return;
            for (const symbol of symbols) {
              if (!symbol || typeof symbol.name !== 'string' || !symbol.selectionRange || seen.has(symbol)) continue;
              seen.add(symbol);
              if (typeKinds.has(symbol.kind)) types.push(symbol);
              else collect(symbol.children, depth + 1);
            }
          };
          collect(value);
          return types;
        }).catch(() => []).then(symbols => {
          if (this.disposed || this.memberState.get(key) !== pending ||
              pending.generation !== this.memberGeneration) return;
          // An answer to a text that has changed since, often an empty one, counts for nothing: the file is asked again in a moment.
          if (this.memberRefreshTimers.has(key)) return;
          const before = membersText(pending.symbols), next = membersText(symbols), asked = pending.asked ?? 0;
          if (!symbols.length && MEMBERS_AGAIN[asked] && this.rowOf(uri.fsPath)) this.renewMembers(uri, MEMBERS_AGAIN[asked], asked + 1);
          pending.symbols = symbols;
          // The same members make the same rows.
          if (this.rowOf(uri.fsPath) && next !== undefined && next === before) return;
          this.membersCame.add(uri);
          if (!this.memberReadyTimer) this.memberReadyTimer = setTimeout(() => {
            this.memberReadyTimer = undefined;
            const uris = [...this.membersCame];
            this.membersCame.clear();
            for (const own of uris) {
              const row = this.rowOf(own.fsPath);
              if (row) this.showMembers(row, this.memberState.get(own.toString())?.symbols);
            }
            this.drawAgain(uris.map(own => own.fsPath));
          }, 25);
        }).finally(() => { this.activeMemberTasks--; this.runMemberTasks(); });
    }
  }
  // A file with types opens into them; a file that nests others has its members after those.
  showMembers(row, symbols) {
    const opens = Boolean(symbols?.length), { None, Collapsed } = this.vscode.TreeItemCollapsibleState;
    if (row.nodeKind === 'nestedParent') { row.nestedMemberFile = opens; return; }
    row.nodeKind = opens ? 'memberFile' : undefined;
    row.collapsibleState = opens ? Collapsed : None;
  }
  // The text of a file changed: its members are asked again once it is quiet. Those on show stay until the new ones are here.
  renewMembers(uri, delay = 250, asked = 0) {
    const key = uri.toString();
    if (!this.memberState.has(key) && !this.memberRefreshTimers.has(key)) return;
    if (!this.rowOf(uri.fsPath)) this.memberState.delete(key);
    clearTimeout(this.memberRefreshTimers.get(key));
    this.memberRefreshTimers.set(key, setTimeout(() => {
      this.memberRefreshTimers.delete(key);
      if (this.disposed) return;
      const before = this.memberState.get(key);
      this.memberState.delete(key);
      if (!before || !this.rowOf(uri.fsPath)) { this.events.fire(); return; }
      const next = this.ensureMemberState(uri);
      if (next) Object.assign(next, { symbols: before.symbols, asked });
    }, delay));
  }
  memberRows(parent, symbols) {
    return symbols.filter(symbol => symbol && typeof symbol.name === 'string' && symbol.selectionRange)
      .map((symbol, index) => {
        const depth = parent.memberDepth || 0;
        const children = depth < 32 && Array.isArray(symbol.children) ? symbol.children.filter(child =>
          child && typeof child.name === 'string' && child.selectionRange) : [];
        const row = new this.vscode.TreeItem(symbol.name, children.length ?
          this.vscode.TreeItemCollapsibleState.Collapsed : this.vscode.TreeItemCollapsibleState.None);
        row.id = `${parent.id}:member:${index}:${symbol.selectionRange.start?.line}:${symbol.selectionRange.start?.character}`;
        row.nodeKind = 'member'; row.memberChildren = children; row.memberDepth = depth + 1;
        row.resourceUri = parent.resourceUri; row.parent = parent;
        row.contextValue = 'rocketbrain.project.member';
        row.description = symbol.detail || undefined;
        row.command = { command: 'vscode.open', title: 'Open Member',
          arguments: [parent.resourceUri, { selection: symbol.selectionRange }] };
        return row;
      });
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
  openFiles() {
    const tabs = (this.vscode.window.tabGroups?.all || []).flatMap(group => group.tabs || []);
    const uris = tabs.flatMap(tab => tab.input?.uri ? [tab.input.uri] : []);
    return [...new Map(uris.filter(uri => localUri(uri) && this.containingFolder(uri))
      .map(uri => [uri.toString(), uri])).values()];
  }
  openFilesText() { return JSON.stringify(this.openFiles().map(uri => placeOf(uri.fsPath)).sort()); }
  // Whether the tabs hold other files than the rows of Open Files were read for. A tab that is only selected, pinned, moved or changed
  // makes no difference, and rows nobody asked for are read with the tabs of then.
  openFilesChanged() { return this.openFilesNow !== undefined && this.openFilesNow !== this.openFilesText(); }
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
  nestRows(rows) {
    if (!this.fileNesting.enabled) return rows;
    const files = rows.filter(row => row.contextValue === 'rocketbrain.project.file');
    const byName = new Map(files.map(row => [row.label, row]));
    const groups = groupFileNames(files.map(row => row.label), this.fileNesting);
    const nested = new Set();
    for (const [name, childNames] of groups) {
      const parent = byName.get(name);
      const children = childNames.map(child => byName.get(child)).filter(Boolean);
      if (!parent || !children.length) continue;
      parent.nestedMemberFile = parent.nodeKind === 'memberFile';
      parent.nodeKind = 'nestedParent';
      parent.nestedChildren = children;
      parent.collapsibleState = this.vscode.TreeItemCollapsibleState.Collapsed;
      for (const child of children) { child.parent = parent; nested.add(child); }
    }
    return rows.filter(row => !nested.has(row));
  }
  async packageChildren(parent) {
    const { FileType, Uri } = this.vscode;
    const source = parent.sourceRoot || parent.resourceUri;
    const entries = await this.readEntries(parent.resourceUri);
    if (parent.nodeKind === 'packageFlat') {
      return this.nestRows(entries.filter(([, kind]) => !(kind & FileType.Directory))
        .map(([name, , stat]) => this.withFileDetails(
          this.item(Uri.joinPath(parent.resourceUri, name), false, name, parent), stat)));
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
          const qualified = path.relative(source.fsPath, uri.fsPath).split(path.sep).join('.');
          const row = this.item(uri, true, this.options.abbreviateQualifiedNames ?
            abbreviatedPackage(qualified) : qualified, parent);
          row.tooltip = qualified;
          row.nodeKind = 'packageFlat'; row.sourceRoot = source;
          found.push(row);
        }
      }
      const counts = new Map();
      for (const row of found) counts.set(row.label, (counts.get(row.label) || 0) + 1);
      for (const row of found) if (counts.get(row.label) > 1) row.label = row.tooltip;
      const files = entries.filter(([, kind]) => !(kind & FileType.Directory))
        .map(([name, , stat]) => this.withFileDetails(
          this.item(Uri.joinPath(parent.resourceUri, name), false, name, parent), stat));
      return this.nestRows([...found.sort((a, b) => a.label.localeCompare(b.label)), ...files]);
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
    return this.nestRows(rows);
  }
  hides(name) { return HIDDEN.has(name) && !(this.viewMode === 'project' && this.options.excludedFiles && EXCLUDED.has(name)); }
  needsStat() { return this.options.fileDetails || this.options.sortBy.startsWith('modified'); }
  async readEntries(uri) {
    const { workspace, FileType } = this.vscode;
    const generated = this.viewMode === 'project' && !this.options.excludedFiles &&
      localUri(uri) ? new Set(this.generatedMetadataForDirectory(uri.fsPath)) : new Set();
    // Editor | File Types | Ignored Files and Folders.
    const ignored = this.ignoredNames.of(this.containingFolder(uri)), { kept } = this;
    kept.read.add(placeOf(uri.fsPath));
    this.onDidReadFolder?.(uri);
    const entries = (await workspace.fs.readDirectory(uri)).filter(([name]) => !generated.has(name) && !ignored(name) && !this.hides(name));
    for (const [name, kind] of entries) if (kind & FileType.SymbolicLink && kind & FileType.Directory) kept.linked.add(placeOf(path.join(uri.fsPath, name)));
    const needStat = this.needsStat();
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

  // The rows of a folder are read once and stay the same objects until refresh(), so that a single row can be drawn again and a file is
  // found without reading its folders. This needs somebody who follows the disk and calls refresh() when a name comes or goes in a folder
  // that was read (onDidReadFolder, src/follow-disk.js); the content of a linked folder isn't watched.
  isFollowed() { return Boolean(this.disk && this.onDidReadFolder); }
  isLinked(file) {
    const { linked } = this.kept;
    for (let at = file; linked.size && path.dirname(at) !== at; at = path.dirname(at)) if (linked.has(placeOf(at))) return true;
    return false;
  }
  async getChildren(parent) {
    const { kept } = this, isOwn = this.isFollowed() && (!parent || kept.own.has(parent) && !(localUri(parent.resourceUri) && this.isLinked(parent.resourceUri.fsPath)));
    // The scratch files at the top of their own view come from their provider each time.
    if (isOwn && (parent ? parent.contextValue === DIRECTORY : this.viewMode !== 'scratches')) {
      if (!kept.rows.has(parent)) {
        const reading = this.readChildren(parent);
        kept.rows.set(parent, reading);
        // A folder that could not be read is asked again.
        const again = () => { if (kept.rows.get(parent) === reading) kept.rows.delete(parent); };
        reading.then(rows => { if (rows.isUnread) again(); }, again);
      }
      const rows = await kept.rows.get(parent);
      this.keepPlaces(kept, rows);
      return rows;
    }
    const rows = await this.readChildren(parent);
    if (isOwn) this.keepPlaces(kept, rows);
    return rows;
  }
  keepPlaces(kept, rows) {
    for (const row of rows) {
      if (kept.own.has(row)) continue;
      kept.own.add(row);
      if (row.id === SPECIAL_FILES) kept.special = row;
      if (![DIRECTORY, 'rocketbrain.project.file'].includes(row.contextValue) || !localUri(row.resourceUri)) continue;
      kept.places.set(placeOf(row.resourceUri.fsPath), row);
      // The members can have come while the other rows were still made.
      const members = this.options.members && this.memberState.get(row.resourceUri.toString())?.symbols;
      if (members?.length) this.showMembers(row, members);
      // A file under another one can change while that is closed.
      if (row.nestedChildren) this.keepPlaces(kept, row.nestedChildren);
    }
  }
  rowOf(file) { return this.isFollowed() ? this.kept.places.get(placeOf(file)) : undefined; }
  // Draws the rows of these files again and leaves the others. A file without a row has nothing to draw.
  drawAgain(files) {
    if (this.disposed) return;
    if (!this.isFollowed() || files.some(file => !this.rowOf(file) && this.isLinked(file))) { this.events.fire(); return; }
    const rows = [...new Set(files.map(file => this.rowOf(file)).filter(Boolean))];
    this.tellRows(rows);
  }

  // The disk changes more than the names in a folder: whether it holds a JAR file, what the libraries of the modules are, the members in a
  // file no editor has open, a size and a date. isNews: the file came or went.
  hearDisk(uri, isNews) {
    const folder = !this.disposed && localUri(uri) && this.containingFolder(uri);
    if (!folder) return;
    const relative = this.relativeTo(folder, uri), directory = path.dirname(uri.fsPath);
    if (relative.split('/').some(name => this.hides(name))) return;
    if (isNews) this.forgetRows(directory);
    if (isNews && /\.jar$/iu.test(relative)) {
      this.libraryJarsNow = undefined; this.jarFoldersNow?.delete(placeOf(directory));
      // The rows of a folder that was read come with refresh().
      if (!this.kept.read.has(placeOf(directory))) this.drawAgain([directory]);
    }
    if (saysMore(relative, isNews)) this.refreshSoon();
    // What an editor has open tells its changes itself.
    const key = uri.toString();
    if (!isNews && this.memberState.has(key) && !this.vscode.workspace.textDocuments?.some(document => !document.isClosed && document.uri.toString() === key)) this.renewMembers(uri);
    if (this.needsStat() && !(isNews && this.kept.read.has(placeOf(directory))) && this.rowOf(isNews ? directory : uri.fsPath)) {
      // A folder has the date of the last file that came or went in it.
      this.statLater.add(isNews ? directory : uri.fsPath);
      this.statTimer ??= setTimeout(() => { this.statTimer = undefined; void this.drawStats(); }, 250);
    }
  }
  // Until refresh() comes, a search for the new file reads its folder; the folder can stand in a row with a longer name.
  forgetRows(directory) {
    const { rows, places, read } = this.kept;
    if (!read.has(placeOf(directory))) return;
    this.folderMatches = undefined;
    for (let at = directory; ; at = path.dirname(at)) {
      const row = places.get(placeOf(at));
      if (row) rows.delete(row);
      if (row || path.dirname(at) === at) return;
    }
  }
  // A little later than src/follow-disk.js, whose refresh() then serves for both.
  refreshSoon() { this.refreshTimer ??= setTimeout(() => { this.refreshTimer = undefined; if (!this.disposed) this.refresh(); }, 350); }
  // The files got another size or date: the row says it, or the folder is sorted again.
  async drawStats() {
    const { kept } = this, files = [...this.statLater], rows = files.map(file => kept.places.get(placeOf(file))).filter(Boolean);
    this.statLater.clear();
    if (this.disposed) return;
    if (this.options.sortBy.startsWith('modified')) {
      const folders = new Set();
      for (const row of rows) {
        let folder = row.parent;
        while (folder && folder.contextValue !== DIRECTORY) folder = folder.parent;
        if (folder) { kept.rows.delete(folder); folders.add(folder); }
      }
      this.tellRows([...folders]);
      return;
    }
    await Promise.all(rows.filter(row => row.description).map(async row => {
      try { this.withFileDetails(row, await this.vscode.workspace.fs.stat(row.resourceUri)); } catch { /* Gone; its row goes too. */ }
    }));
    if (kept === this.kept) this.drawAgain(files);
  }

  async readChildren(parent) {
    const { FileType, TreeItemCollapsibleState, Uri } = this.vscode, { kept } = this;
    if (!parent) {
      this.setEmptyView(false);
      if (this.viewMode === 'packages') {
        const sources = await this.availableSourceRoots();
        const rows = this.options.modules ? this.workspaceFolders().map(folder => {
          const row = this.item(folder.uri, true, folder.name);
          row.nodeKind = 'module'; row.collapsibleState = TreeItemCollapsibleState.Expanded;
          return row;
        }) : sources.map(uri => this.sourceItem(uri));
        if (this.options.libraryContents && this.externalLibraries().length) {
          const libraries = new this.vscode.TreeItem('Libraries', TreeItemCollapsibleState.Collapsed);
          libraries.id = 'rocketbrain.project.externalLibraries';
          libraries.nodeKind = 'externalLibraries';
          libraries.contextValue = 'rocketbrain.project.externalLibraries';
          rows.push(libraries);
        }
        return rows;
      }
      // Scratches and Consoles lists what is under the Project view's Scratches and Consoles row (orig-idea/project-view-scratches-0284.png).
      if (this.viewMode === 'scratches') return this.specialFilesProvider ? this.specialFilesChildren(this.specialFilesNode()) : [];
      const filter = await this.viewFilter();
      // A refresh that came meanwhile has a filter of its own.
      if (kept === this.kept) this.viewFilterNow = filter;
      const folders = [];
      for (const folder of filter ? this.workspaceFolders() : (this.vscode.workspace.workspaceFolders || [])) {
        if (!filter || await this.shownInView(filter, folder.uri, true)) folders.push(folder);
      }
      this.setEmptyView(Boolean(filter) && !folders.length);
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
      if (this.viewMode === 'project' && roots.length && this.options.scratchesAndConsoles &&
          this.specialFilesProvider) roots.push(this.specialFilesNode());
      return roots;
    }
    try {
      if (parent.nodeKind === 'specialFiles') return this.specialFilesChildren(parent);
      if (parent.nodeKind === 'nestedParent') return [
        ...(parent.nestedChildren || []),
        ...(parent.nestedMemberFile ? this.memberRows(parent,
          this.memberState.get(parent.resourceUri.toString())?.symbols || []) : [])
      ];
      if (parent.nodeKind === 'memberFile') return this.memberRows(parent,
        this.memberState.get(parent.resourceUri.toString())?.symbols || []);
      if (parent.nodeKind === 'member') return this.memberRows(parent, parent.memberChildren || []);
      if (parent.nodeKind === 'externalLibraries') return Promise.all(this.externalLibraries()
        .map(library => this.libraryNode(library, parent)));
      if (parent.nodeKind === 'library' || parent.nodeKind === 'libraryDirectory') return this.libraryChildren(parent);
      if (this.viewMode === 'packages') {
        if (parent.nodeKind === 'module') return (await this.availableSourceRoots())
          .filter(uri => this.containingFolder(uri)?.uri.toString() === parent.resourceUri.toString())
          .map(uri => this.sourceItem(uri, parent));
        return this.packageChildren(parent);
      }
      const filter = this.viewFilterNow?.mode === this.viewMode ? this.viewFilterNow : await this.viewFilter();
      const entries = [];
      for (const entry of await this.readEntries(parent.resourceUri)) {
        if (!filter || await this.shownInView(filter, Uri.joinPath(parent.resourceUri, entry[0]), Boolean(entry[1] & FileType.Directory))) {
          entries.push(entry);
        }
      }
      return this.nestRows(entries
        .map(([name, kind, stat]) => {
          return this.withFileDetails(this.item(Uri.joinPath(parent.resourceUri, name),
            Boolean(kind & FileType.Directory), name, parent), stat);
        }));
    } catch {
      return Object.defineProperty([], 'isUnread', { value: true });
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
      const member = this.ensureMemberState(uri);
      if (member?.symbols?.length) this.showMembers(row, member.symbols);
    }
    return row;
  }

  // The rows that are kept may not know a file that was made this moment, so a file they lack is looked for on the disk. One that is there
  // and that the view leaves out stays left out until a refresh.
  async found(uri, search) {
    const row = await search(parent => this.getChildren(parent)), { kept } = this;
    if (row || !this.isFollowed() || !localUri(uri) || !this.containingFolder(uri) || kept.leftOut.has(placeOf(uri.fsPath))) return row;
    if (!await this.vscode.workspace.fs.stat(uri).then(() => true, () => false)) return undefined;
    if (!await search(parent => this.readChildren(parent))) { kept.leftOut.add(placeOf(uri.fsPath)); return undefined; }
    this.refresh();
    return search(parent => this.getChildren(parent));
  }
  findFile(uri) { return this.found(uri, children => this.searchFile(uri, children)); }
  async searchFile(uri, children) {
    const folder = localUri(uri) && this.containingFolder(uri);
    if (!folder || !localUri(folder.uri)) return;
    const relative = path.relative(folder.uri.fsPath, uri.fsPath);
    if (!relative || relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) return;
    let nodes = await children();
    for (let depth = 0; depth < 64; depth++) {
      const direct = nodes.find(item => item.command && samePath(item.resourceUri.fsPath, uri.fsPath));
      if (direct) return direct;
      const nested = nodes.flatMap(item => item.nestedChildren || [])
        .find(item => item.command && samePath(item.resourceUri.fsPath, uri.fsPath));
      if (nested) return nested;
      const ancestors = nodes.filter(item => item.contextValue === 'rocketbrain.project.directory' &&
        !path.isAbsolute(path.relative(item.resourceUri.fsPath, uri.fsPath)) &&
        !path.relative(item.resourceUri.fsPath, uri.fsPath).startsWith('..' + path.sep) &&
        path.relative(item.resourceUri.fsPath, uri.fsPath) !== '..');
      if (!ancestors.length) return;
      const next = ancestors.sort((a, b) => b.resourceUri.fsPath.length - a.resourceUri.fsPath.length)[0];
      nodes = await children(next);
    }
  }

  // The files and folders beside a file or a folder, named and sorted as in the tree: { uri, label, directory, current }.
  async neighbours(value) {
    const { FileType, Uri } = this.vscode, uri = typeof value === 'string' ? Uri.parse(value, true) : value;
    if (this.disposed || !localUri(uri)) return [];
    const folder = this.containingFolder(uri);
    if (!folder) return this.specialNeighbours(uri);
    if (samePath(folder.uri.fsPath, uri.fsPath)) return [];
    const directory = Uri.file(path.dirname(uri.fsPath));
    const isSource = (await this.sourcePaths()).some(root => holdsPath(root, directory.fsPath));
    return Promise.all((await this.readEntries(directory)).map(async ([name, kind]) => {
      const own = Uri.joinPath(directory, name), isDirectory = Boolean(kind & FileType.Directory);
      const className = isSource && !isDirectory && /\.java$/iu.test(name) ? await this.classNames.nameOf(own) : undefined;
      return { uri: own.toString(), label: className ?? name, directory: isDirectory, current: samePath(own.fsPath, uri.fsPath) };
    }));
  }
  // A query console or a scratch file lies outside the project; its neighbours are the rows beside it under Scratches and Consoles.
  async specialNeighbours(uri) {
    const provider = this.specialFilesProvider;
    const search = async (parent, depth) => {
      const rows = await provider.getChildren(parent) || [];
      if (rows.some(row => localUri(row.resourceUri) && samePath(row.resourceUri.fsPath, uri.fsPath))) return rows;
      for (const row of rows) {
        if (depth > 32 || row.resourceUri && !(localUri(row.resourceUri) && holdsPath(row.resourceUri.fsPath, uri.fsPath))) continue;
        const found = await search(row, depth + 1);
        if (found) return found;
      }
      return undefined;
    };
    return (provider && await search({ kind: 'special' }, 0) || []).map(row => ({ uri: row.resourceUri.toString(), label: String(row.label?.label ?? row.label),
      directory: ['directory', 'consoleDirectory'].includes(row.kind), current: samePath(row.resourceUri.fsPath, uri.fsPath),
      ...row.kind === 'console' && { profileId: row.profileId } }));
  }

  findPath(uri) { return this.found(uri, children => this.searchPath(uri, children)); }
  async searchPath(uri, children) {
    const folder = localUri(uri) && this.containingFolder(uri);
    if (!folder || !localUri(folder.uri)) return;
    let nodes = await children();
    for (let depth = 0; depth < 64; depth++) {
      const direct = nodes.find(item => localUri(item.resourceUri) &&
        samePath(item.resourceUri.fsPath, uri.fsPath));
      if (direct) return direct;
      const nested = nodes.flatMap(item => item.nestedChildren || [])
        .find(item => localUri(item.resourceUri) && samePath(item.resourceUri.fsPath, uri.fsPath));
      if (nested) return nested;
      const ancestors = nodes.filter(item => item.contextValue === 'rocketbrain.project.directory' &&
        localUri(item.resourceUri) && !path.isAbsolute(path.relative(item.resourceUri.fsPath, uri.fsPath)) &&
        !path.relative(item.resourceUri.fsPath, uri.fsPath).startsWith('..' + path.sep) &&
        path.relative(item.resourceUri.fsPath, uri.fsPath) !== '..');
      if (!ancestors.length) return;
      const next = ancestors.sort((a, b) => b.resourceUri.fsPath.length - a.resourceUri.fsPath.length)[0];
      nodes = await children(next);
    }
  }

  // Everything that was read counts no longer.
  refresh() {
    this.kept = nothingKept(); this.projectsNow = undefined; this.openFilesNow = undefined; this.jarFoldersNow = undefined; this.libraryPlacesNow = undefined;
    this.folderMatches = undefined; this.viewFilterNow = undefined; this.sourcePathsNow = undefined; this.folderRolesNow = undefined; this.fileRolesNow = undefined; this.libraryJarsNow = undefined;
    clearTimeout(this.refreshTimer); this.refreshTimer = undefined; this.statLater.clear(); this.tellLater.clear();
    this.memberGeneration++; this.memberState.clear(); this.memberQueue = []; this.membersCame.clear();
    clearTimeout(this.memberReadyTimer); this.memberReadyTimer = undefined;
    for (const timer of this.memberRefreshTimers.values()) clearTimeout(timer);
    this.memberRefreshTimers.clear();
    this.classNames.renew();
    this.events.fire();
  }
  dispose() {
    this.disposed = true;
    this.memberState.clear(); this.memberQueue = [];
    clearTimeout(this.memberReadyTimer); this.memberReadyTimer = undefined;
    for (const timer of this.memberRefreshTimers.values()) clearTimeout(timer);
    this.memberRefreshTimers.clear(); this.memberChanges?.dispose(); this.tellLater.clear(); this.classNames.dispose(); this.ignoredNames.dispose();
    clearTimeout(this.refreshTimer); clearTimeout(this.statTimer);
    for (const change of this.diskChanges) change?.dispose?.();
    this.specialFilesChanges?.dispose();
    this.javaScratchChanges?.dispose();
    this.neighbourCommand?.dispose();
    this.events.dispose(); this.drawn.dispose();
  }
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

// The Project header's Select Opened File: the file in the editor, selected in the Project tree without asking where.
function selectOpenedFileInProject(vscode, project, projectView) {
  return async () => {
    const document = vscode.window.activeTextEditor?.document;
    const uri = document?.uri;
    if (!localUri(uri) || document.isClosed || !vscode.workspace.getWorkspaceFolder(uri)) return;
    const item = await project.findFile(uri);
    if (!item || document.isClosed || !projectView.visible) return;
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

module.exports = { ProjectTree, SELECT_IN, selectInProject, selectOpenedFileInProject, COPY_REFERENCE, COPY_PATH, copyProjectReference };
