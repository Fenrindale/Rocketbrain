'use strict';

const path = require('node:path');
const { DEFAULT_PATTERNS, languageForFile, lookStyle, normalizePatterns, normalizeFilters, scanTodoText } = require('./todo-model');
const { matchesScope } = require('./scopes-model');
const { todoTreeRows } = require('./todo-tree');
const { webviewHtml } = require('./todo-webview');
const { fold, folderLook, keepReads, takingTurns } = require('./kept-reads');
const { isSkipped } = require('../disk-events');
const { contained } = require('../project-files');
const { onLines } = require('../vcs/search-scopes');

const VIEW_ID = 'rocketbrain.todo.view';
const CONTAINER_ID = 'rocketbrain-db-todo';
// What is read is kept (kept-reads.js), so a big project costs its first look only. The limits stop a folder that was opened by mistake.
const MAX_FILES = 200000;
const MAX_SCANNED_FILES = 500000;
const MAX_DIRECTORIES = 100000;
const MAX_FILE_BYTES = 1024 * 1024;
const MAX_RESULTS = 20000;
// So many files are read at once.
const AT_ONCE = 16;
const MAX_DEPTH = 14, MAX_SHOWN = 500;
const OMIT_DIRECTORIES = new Set(['.git', '.gradle', '.idea', 'node_modules', 'target', 'build', 'dist', '.next']);
const TABS = new Set(['project', 'current', 'scope', 'changes']);
// The tab of the active changelist has its name, with the word behind it unless the name ends so (docs/desktop-05630-todo-changelist.md).
const changesLabel = name => /changelist$/iu.test(name.trim()) ? name.trim() : `${name.trim()} Changelist`;
// The window follows the disk once it is quiet for so long, and every so often while a build goes on writing, in ms.
const QUIET = 300, LONGEST = 2000;

function normalizedSettings(vscode) {
  const settings = vscode.workspace.getConfiguration('rocketbrain.database');
  let patterns, filters, problem = '';
  try {
    patterns = normalizePatterns(settings.get('todoPatterns', DEFAULT_PATTERNS));
    filters = normalizeFilters(settings.get('todoFilters', []), patterns);
  } catch (error) {
    patterns = normalizePatterns(DEFAULT_PATTERNS);
    filters = [];
    problem = 'Saved TODO patterns or filters are invalid. Review Editor > TODO settings.';
  }
  return { patterns, filters, multiline: settings.get('todoMultiline', true) !== false, problem };
}

/** What is shown of a line that is very long: its beginning, or what stands around the item. */
function shownPart(line, column) {
  const from = column > MAX_SHOWN - 100 ? column - 100 : 0;
  return { text: (from ? '…' : '') + line.slice(from, from + MAX_SHOWN), column: from ? column - from + 1 : column };
}

function safeRootId(uri) { return uri.toString(); }
// Scratch files open under the user data address (the installed 0.284.0 left them out); both name a file on disk.
const onDisk = uri => ['file', 'vscode-userdata'].includes(uri?.scheme) && Boolean(uri.fsPath);

async function projectRoots(vscode, defaultProject) {
  const roots = [], seen = new Set();
  const add = (uri, label, attached = false) => {
    if (uri?.scheme !== 'file' || !uri.fsPath || seen.has(uri.fsPath.toLocaleLowerCase())) return;
    seen.add(uri.fsPath.toLocaleLowerCase());
    roots.push({ id: safeRootId(uri), uri, label, attached });
  };
  for (const folder of vscode.workspace.workspaceFolders || []) add(folder.uri, folder.name);
  if (defaultProject) {
    const project = await defaultProject.read();
    for (const directory of project.attachedDirectories || []) {
      if (typeof directory === 'string') add(vscode.Uri.file(directory), path.basename(directory), true);
    }
  }
  return roots;
}

/** The entries of a folder by their names, without links: { name, folder } or { file }. Only a file that can hold a TODO is named. */
async function entriesOf(vscode, uri) {
  const other = { file: undefined }, { Directory, File, SymbolicLink } = vscode.FileType;
  return (await vscode.workspace.fs.readDirectory(uri)).filter(([, kind]) => !(kind & SymbolicLink) && kind & (Directory | File))
    .sort((left, right) => left[0].localeCompare(right[0])).map(([name, kind]) => kind & Directory ? { name, folder: vscode.Uri.joinPath(uri, name) }
      : languageForFile(name) ? { file: vscode.Uri.joinPath(uri, name) } : other);
}

async function collectFiles(vscode, roots, { maxFiles = MAX_FILES,
  includeFile, maxScannedFiles = MAX_SCANNED_FILES, list = uri => entriesOf(vscode, uri) } = {}) {
  const files = [], queue = roots.map(root => ({ uri: root.uri, rootId: root.id, depth: 0 }));
  const visited = new Set();
  let truncated = false, scannedFiles = 0;
  for (let cursor = 0; cursor < queue.length; cursor++) {
    const entry = queue[cursor];
    const directoryId = entry.uri.fsPath.toLocaleLowerCase();
    if (visited.has(directoryId)) continue;
    visited.add(directoryId);
    let children;
    try { children = await list(entry.uri); }
    catch { continue; }
    for (const { name, folder, file } of children) {
      if (folder) {
        if (entry.depth < MAX_DEPTH && !OMIT_DIRECTORIES.has(name.toLocaleLowerCase())) {
          if (queue.length >= MAX_DIRECTORIES) { truncated = true; break; }
          queue.push({ uri: folder, rootId: entry.rootId, depth: entry.depth + 1 });
        }
      } else {
        if (++scannedFiles > maxScannedFiles) { truncated = true; break; }
        if (file && (!includeFile || includeFile(file, entry.rootId))) {
          files.push({ uri: file, rootId: entry.rootId });
          if (files.length >= maxFiles) { truncated = true; break; }
        }
      }
    }
    if (truncated) break;
  }
  return { files, truncated };
}

const VIEW_STATE_KEY = 'rocketbrain.todo.view.v1';

// Scope Based lists the originals' scopes in their order (orig-idea/todo-scope-combo-0283.json, orig-dg/todo-scope-combo-0283.json), with
// All Places first and chosen at first. The ones Rocketbrain can scan work; the others keep their place and are disabled. Saved named
// scopes follow them. With a file open both add its uncommitted changes, and DataGrip ends with its data sources by name.
const offScope = (key, label) => ({ id: `off:${key}`, label, disabled: true });
// The scopes that Find in Files finds (rocketbrain.project.findScope), by the names it has for them.
const PLACES = { production: 'production', test: 'test', viewed: 'viewed', changed: 'recent', uncommitted: 'changes', 'uncommitted-file': 'changesHere', hierarchy: 'hierarchy' };
function scopeChoices(mode, roots, named, { file, sources = [], base, desktop = true } = {}) {
  const place = (id, label) => desktop ? { id, label } : offScope(id, label), viewed = place('viewed', 'Recently Viewed Files'), changed = place('changed', 'Recently Changed Files');
  const uncommitted = place('uncommitted', 'Only changes uncommitted to VCS in all files');
  const fileChanges = file ? [place('uncommitted-file', `Only changes uncommitted to VCS in file ${file}`)] : [];
  const scopes = mode === 'intellij' ? [
    { id: 'all', label: 'All Places' }, { id: 'project', label: 'Project Files' }, { id: 'libraries', label: 'Project and Libraries' },
    place('production', 'Project Production Files'), place('test', 'Project Test Files'),
    { id: 'scratches', label: 'Scratches and Consoles' }, viewed, changed,
    ...roots.map(root => ({ id: `module:${root.id}`, label: `Module '${root.label}'` })),
    { id: 'current', label: 'Current File' }, place('hierarchy', `Class Hierarchy${base ? ` of ${base.split('.').at(-1)}` : ''}`), uncommitted, ...fileChanges,
  ] : [
    { id: 'all', label: 'All Places' }, { id: 'project', label: 'Project Files' }, { id: 'attached', label: 'Attached Directories' },
    { id: 'scratches', label: 'Scratches and Consoles' }, viewed, changed, { id: 'current', label: 'Current File' }, uncommitted,
    ...fileChanges, offScope('context', 'Context Data Sources'), offScope('connected', 'Connected Data Sources'),
    offScope('cached', 'Cached Database Sources'), offScope('sources', 'All Data Sources'),
    ...sources.map((name, index) => offScope(`source:${index}`, name)),
  ];
  return [...scopes, ...named.map(scope => ({ id: scope.id, label: scope.name }))];
}

function registerDataGripTodo(context, vscode, { defaultProject, fileScopes, specialRoots, dataSourceNames = () => [],
  getMode = () => 'datagrip', desktop = true } = {}) {
  let view, disposed = false, generation = 0, rows = [], roots = [], specials = [], files = [], tree = [];
  const savedScopeId = context.workspaceState?.get('rocketbrain.todo.selectedScope.v1');
  const saved = context.workspaceState?.get(VIEW_STATE_KEY);
  const flag = (name, fallback) => typeof saved?.[name] === 'boolean' ? saved[name] : fallback;
  // Preview Source is on at first, as in the originals (orig-idea/todo-toolwindow-0281.png). Each tab has marks of its own under Group By:
  // Packages is on at first on Project, nothing is on the others (docs/desktop-04560-tool-window-menus.md).
  const GROUPS = ['modules', 'packages', 'flatten'];
  const grouping = Object.fromEntries([...TABS].map(tab => {
    const own = saved?.grouping?.[tab] ?? (tab === 'project' ? saved : undefined);
    return [tab, Object.fromEntries(GROUPS.map(name => [name, typeof own?.[name] === 'boolean' ? own[name] : tab === 'project' && name === 'packages']))];
  }));
  const state = { tab: 'project', scopeId: typeof savedScopeId === 'string' ? savedScopeId : 'all', filter: '', selected: '',
    singleClick: flag('singleClick', false), preview: flag('preview', true), summary: undefined, problem: '' };
  // What was folded and unfolded, one by one or all at once. Before that each file is closed, and so is the first row where nothing but files
  // stands below it.
  const folds = { own: new Map(), all: undefined };
  const isFolded = id => folds.own.get(id) ?? folds.all ?? (state.tab !== 'current' && (id.startsWith('file:') || id === 'summary' && !grouping[state.tab].packages && !grouping[state.tab].modules));
  const foldAll = value => { folds.own.clear(); folds.all = value; };
  // The changes that Git knows (useChanges): the name of the tab, the files of the active changelist, and what every other file is to Git.
  let source, changes, isOld = true;
  // The folders and what was found in each file, for the patterns and the filter of `rule`. An open document counts as it is now.
  const disk = keepReads(vscode, hear, [...OMIT_DIRECTORIES]), drafts = new WeakMap(), turn = takingTurns(), turnFiles = takingTurns(6);
  // isBehind: something the rows follow was another one while the window was hidden.
  let rule = '', isBehind = false, running, timer, since = 0;
  // listed: the folders that were looked through; besides: the watchers of those outside of the project; posted: what the window was told last.
  const listed = new Set(), besides = new Map(), posted = new Map(), findFolder = folderLook();
  const subscriptions = [disk];
  /** Something came, went or was written: by the app, Git, a build or another program. Only what can hold an item makes the window look again. */
  function hear(file, what, isFolder = false) {
    if (disposed || !view || isSkipped([...roots, ...specials].map(({ uri }) => uri.fsPath), file, [...OMIT_DIRECTORIES])) return;
    if (isFolder || listed.has(fold(file)) || languageForFile(file)) followLater();
    // A folder that comes with its files is told without them.
    else if (what === 'new') findFolder(file, () => !disposed && !timer, followLater);
  }
  function followLater() {
    if (disposed) return;
    since ||= Date.now(); clearTimeout(timer);
    // A look that has begun is not broken off for each file of a build, but the next one follows it.
    timer = setTimeout(() => { timer = undefined; since = 0; if (running) void running.then(followLater, followLater); else follow(true); }, Math.max(0, Math.min(QUIET, since + LONGEST - Date.now())));
    timer.unref?.();
  }
  /** Attached directories, scratches and consoles stand outside of the project, where its watcher tells of nothing. */
  function watchBeside(chosen) {
    const projects = (vscode.workspace.workspaceFolders || []).map(({ uri }) => uri.fsPath);
    const wanted = new Map(chosen.filter(({ uri }) => !projects.some(folder => contained(folder, uri.fsPath))).map(({ uri }) => [fold(uri.fsPath), uri]));
    for (const [key, watcher] of besides) if (!wanted.has(key)) { besides.delete(key); watcher.dispose(); }
    for (const [key, uri] of wanted) {
      const watcher = !disposed && !besides.has(key) && vscode.RelativePattern && vscode.workspace.createFileSystemWatcher?.(new vscode.RelativePattern(uri, '**/*'));
      if (!watcher) continue;
      watcher.onDidCreate(({ fsPath }) => hear(fsPath, 'new')); watcher.onDidDelete(({ fsPath }) => hear(fsPath, 'gone')); watcher.onDidChange(({ fsPath }) => hear(fsPath, 'changed'));
      besides.set(key, watcher);
    }
  }
  // The open file as the originals name it: "…" and its path in the project (orig-idea/todo-scope-combo-0283.json), or its full path.
  const openFile = () => {
    const uri = vscode.window.activeTextEditor?.document?.uri;
    if (!onDisk(uri)) return undefined;
    for (const root of roots) {
      const relative = path.relative(root.uri.fsPath, uri.fsPath);
      if (relative && !relative.startsWith('..') && !path.isAbsolute(relative)) return `…${path.sep}${relative}`;
    }
    // Code OSS writes the drive letter in lower case; the originals keep it as Windows shows it (D:\).
    return uri.fsPath.replace(/^([a-z]):/u, (whole, drive) => drive.toUpperCase() + ':');
  };
  const choices = () => scopeChoices(getMode(), roots, fileScopes?.snapshot().scopes || [], { file: openFile(), desktop, base: state.base,
    sources: getMode() === 'datagrip' ? (dataSourceNames() || []).filter(name => typeof name === 'string' && name) : [] });
  const usable = id => choices().some(row => row.id === id && !row.disabled) && (id !== 'hierarchy' || Boolean(state.base));
  /** Where a scope of Find in Files looks: { files, lines } or { folders }. It says itself what it can't do. */
  const findPlaces = async id => await vscode.commands.executeCommand('rocketbrain.project.findScope', { id: PLACES[id], ...id === 'hierarchy' && { base: state.base } }) ?? {};
  const rootOf = file => [...roots, ...specials].filter(({ uri }) => contained(uri.fsPath, file)).sort((one, other) => other.uri.fsPath.length - one.uri.fsPath.length)[0];
  // IntelliJ IDEA and DataGrip both have the TODO tool window (orig-idea/todo-toolwindow-0281.png).
  const active = () => !disposed && ['datagrip', 'intellij'].includes(getMode());
  const openSettings = () => vscode.commands.executeCommand(desktop
    ? 'rocketbrain.desktop.settingsDialog' : 'workbench.action.openSettings',
  desktop ? { page: 'todo' } : 'rocketbrain.database.todoPatterns');
  const saveView = () => void context.workspaceState?.update(VIEW_STATE_KEY, { singleClick: state.singleClick, preview: state.preview,
    grouping })?.then(undefined, () => {});
  // The marks of View Options in the menus of the tool window (desktop/workbench/rocketbrainToolWindowLayouts.ts).
  const tellMenus = () => {
    for (const [name, value] of [['tab', state.tab], ['singleClick', state.singleClick], ...GROUPS.map(name => [name, grouping[state.tab][name]])])
      void vscode.commands.executeCommand('setContext', 'rocketbrain.todo.' + name, value)?.then?.(undefined, () => {});
  };
  const group = values => {
    const own = grouping[state.tab];
    for (const name of GROUPS) if (typeof values[name] === 'boolean') own[name] = values[name];
    if (!own.packages) own.flatten = false;
    saveView(); tellMenus(); send();
  };
  const singleClick = value => { state.singleClick = value; saveView(); tellMenus(); send(); };
  const tell = text => void Promise.resolve(vscode.window.showWarningMessage?.(text)).then(undefined, () => {});
  // isQuiet: nobody asked for it, so the same as before is not told again. The rows would be drawn anew, and an open menu would close.
  const post = (message, isQuiet = false) => {
    if (!view || disposed) return;
    const text = JSON.stringify(message);
    if (isQuiet && posted.get(message.type) === text) return;
    posted.set(message.type, text);
    void view.webview.postMessage(message).then(undefined, () => {});
  };
  // The tree's first row is selected at first on Project and Scope Based; Current File starts with nothing selected.
  const defaultSelection = () => state.tab === 'current' ? '' : 'summary';
  const itemRows = () => tree.filter(row => row.kind === 'item');
  const neighbours = () => {
    const at = tree.findIndex(row => row.id === state.selected);
    const before = tree.slice(0, Math.max(at, 0)).filter(row => row.kind === 'item');
    const after = tree.slice(at + 1).filter(row => row.kind === 'item');
    return { previous: at < 0 ? undefined : before.at(-1), next: at < 0 ? itemRows()[0] : after[0] };
  };
  const send = (isQuiet = false) => {
    if (!view || disposed) return;
    tree = todoTreeRows(changes ? files.map(file => ({ ...file, state: changes.states.get(fold(file.path)) })) : files, { tab: state.tab, ...grouping[state.tab],
      collapsed: { has: isFolded }, summary: state.summary });
    if (!tree.some(row => row.id === state.selected)) state.selected = defaultSelection();
    const { previous, next } = neighbours();
    // A scan that stopped early or bad saved patterns are told beside the first row; the originals have no status line.
    const shown = tree.filter(row => row.shown).map(({ shown, ...row }) => row.kind === 'summary' && state.problem ? { ...row, detail: state.problem } : row);
    post({ type: 'results', tab: state.tab, rows: shown,
      selected: state.selected, canPrevious: Boolean(previous), canNext: Boolean(next),
      scopes: choices(),
      scopeId: state.scopeId, filter: state.filter, filters: normalizedSettings(vscode).filters.map(row => row.name),
      singleClick: state.singleClick, preview: state.preview, desktop, ...grouping[state.tab] }, isQuiet);
    void sendPreview(isQuiet);
  };
  /** The row of an item after the files were read again: the rows have other numbers then. An item that is gone leaves its file. */
  const rowOf = item => {
    const file = item.uri.toString(), found = rows.flatMap((row, index) => row.uri.toString() !== file ? [] : [{ index, isSame: row.patternId === item.patternId && row.text === item.text, far: Math.abs(row.line - item.line) }])
      .filter(({ isSame, far }) => isSame || !far).sort((one, other) => other.isSame - one.isSame || one.far - other.far);
    return found.length ? `item:${found[0].index}` : `file:${file}`;
  };
  /** The row of an item, or of the first one below another row. */
  const itemAt = id => {
    const at = tree.findIndex(row => row.id === id); let index = at;
    while (index >= 0 && index < tree.length && (index === at || tree[index].depth > tree[at].depth)) { if (tree[index].kind === 'item') return tree[index]; index++; }
    return undefined;
  };
  // The file that the preview read last, which it reads again once the file is another one.
  let previewed = { stamp: '', text: undefined };
  const textOf = async uri => {
    const { size, mtime, ctime } = await vscode.workspace.fs.stat(uri), stamp = JSON.stringify([uri.toString(), size, Number(mtime), Number(ctime)]);
    if (previewed.stamp === stamp && mtime !== undefined) return previewed.text;
    const bytes = await vscode.workspace.fs.readFile(uri), text = bytes.length <= MAX_FILE_BYTES && !bytes.includes(0) ? new TextDecoder().decode(bytes) : undefined;
    previewed = { stamp, text }; return text;
  };
  // The preview shows the selected item's file around its line with the item marked, from the open document or the disk.
  const sendPreview = async (isQuiet = false) => {
    const id = state.selected, row = rows[itemAt(id)?.item];
    // The app draws it as an editor beside the page. Without the app the page shows the text.
    if (desktop) {
      const request = !state.preview ? false : row ? { uri: row.uri.toString(), line: row.line, column: row.column, length: row.length } : null;
      let isBeside = false; try { isBeside = await vscode.commands.executeCommand('rocketbrain.desktop.todoPreview', request) === true; } catch { /* The page shows it. */ }
      if (id !== state.selected || disposed) return;
      if (isBeside) { post({ type: 'preview', id, beside: true }, isQuiet); return; }
    }
    if (!state.preview || !row) { post({ type: 'preview', id }, isQuiet); return; }
    let text;
    try {
      const open = (vscode.workspace.textDocuments || []).find(document => document.uri.toString() === row.uri.toString()) ||
        (vscode.window.activeTextEditor?.document?.uri.toString() === row.uri.toString() ? vscode.window.activeTextEditor.document : undefined);
      text = open ? open.getText() : await textOf(row.uri);
    } catch { text = undefined; }
    if (id !== state.selected || disposed) return;
    if (text === undefined) { post({ type: 'preview', id }, isQuiet); return; }
    const lines = text.split(/\r?\n/), first = Math.max(1, row.line - 200), last = Math.min(lines.length, row.line + 200), own = shownPart(lines[row.line - 1] ?? '', row.column);
    post({ type: 'preview', id, first, lines: lines.slice(first - 1, last).map((line, index) => first + index === row.line ? own.text : line.slice(0, MAX_SHOWN)),
      line: row.line, column: own.column, length: row.length }, isQuiet);
  };
  const setTab = tab => {
    state.tab = tab; state.selected = ''; foldAll(undefined); tellMenus();
  };
  /** Asks Git again. Tells whether something is another than before. */
  const readChanges = async () => {
    isOld = false;
    const found = source && active() ? await Promise.resolve(source.read()).catch(() => undefined) : undefined, before = changes;
    if (disposed) return false;
    changes = found && { label: changesLabel(found.name), files: found.files, states: new Map(found.states.map(([file, status]) => [fold(file), status])), text: JSON.stringify(found) };
    if (changes?.label !== before?.label) void vscode.commands.executeCommand('setContext', 'rocketbrain.todo.changes', changes?.label ?? '')?.then?.(undefined, () => {});
    return changes?.text !== before?.text;
  };
  /** The items of a text, or nothing for one that is too long or no text. */
  const itemsOf = (text, uri, { patterns, multiline }, filterPatternIds) => {
    const lines = text.split(/\r?\n/);
    return scanTodoText(text, uri.fsPath, patterns, { multiline, filterPatternIds })
      .map(item => ({ ...item, preview: shownPart(lines[item.line - 1] || '', item.column) }));
  };
  const itemsOfFile = (uri, settings, filterPatternIds) => disk.file(uri.fsPath, () => vscode.workspace.fs.stat(uri), async stat => {
    if (stat.size > MAX_FILE_BYTES) return undefined;
    const bytes = await vscode.workspace.fs.readFile(uri);
    return bytes.length > MAX_FILE_BYTES || bytes.includes(0) ? undefined : itemsOf(new TextDecoder().decode(bytes), uri, settings, filterPatternIds);
  });
  const itemsOfDocument = (document, uri, settings, filterPatternIds) => {
    const last = drafts.get(document);
    if (last?.rule === rule && last.version !== undefined && last.version === document.version) return last.items;
    const text = document.getText(), isLeftOut = Buffer.byteLength(text) > MAX_FILE_BYTES || text.includes('\0');
    const items = isLeftOut ? undefined : itemsOf(text, uri, settings, filterPatternIds);
    drafts.set(document, { rule, version: document.version, items });
    return items;
  };
  const look = async isQuiet => {
    const revision = ++generation;
    isBehind = false;
    if (!active()) { rows = []; files = []; state.summary = undefined; send(); return; }
    if (!isQuiet) { state.summary = 'Looking for TODO items…'; state.problem = ''; send(); }
    try {
      const settings = normalizedSettings(vscode);
      // DataGrip's attached directories belong to its default project; IntelliJ IDEA scans the open project only.
      roots = await projectRoots(vscode, getMode() === 'datagrip' ? defaultProject : undefined);
      // Scratch files and database consoles, for All Places and Scratches and Consoles.
      specials = (specialRoots?.() || []).filter(row => row?.uri?.scheme === 'file')
        .map(row => ({ id: `special:${row.uri.toString()}`, uri: row.uri, label: row.label, special: true }));
      if (revision !== generation || disposed) return;
      const filter = settings.filters.find(row => row.name === state.filter);
      if (state.filter && !filter) state.filter = '';
      const filterPatternIds = filter && new Set(filter.patterns);
      let candidates = [], truncated = false, lines, trouble = '';
      if (state.tab === 'scope' && !usable(state.scopeId)) state.scopeId = 'all';
      // The colors of the files may come behind the rows; the tab of the changelist needs its files first.
      if (isOld) { const read = readChanges(); if (state.tab === 'changes') await read; else void read.then(isOther => { if (isOther && revision === generation) send(true); }); }
      if (revision !== generation || disposed) return;
      if (state.tab === 'changes' && !changes) setTab('project');
      const scope = state.tab === 'scope' ? state.scopeId : 'project';
      if (state.tab === 'current' || scope === 'current') {
        const document = vscode.window.activeTextEditor?.document;
        if (document && languageForFile(document.uri.fsPath || document.fileName)) {
          const root = [...roots, ...specials].find(row => !path.relative(row.uri.fsPath, document.uri.fsPath).startsWith('..') &&
            !path.isAbsolute(path.relative(row.uri.fsPath, document.uri.fsPath)));
          candidates = [{ uri: document.uri, text: document.getText(), rootId: state.tab === 'current' ? undefined : root?.id }];
        }
      } else if (PLACES[scope]) {
        // A scope that can't be found out, as one of Git in a project that isn't trusted, says so beside the first row.
        const found = await findPlaces(scope).catch(error => { trouble = error.message; return {}; }); if (revision !== generation || disposed) return;
        watchBeside([]); listed.clear(); lines = found.lines;
        if (found.folders) {
          const result = await collectFiles(vscode, found.folders.map(folder => ({ id: rootOf(folder)?.id, uri: vscode.Uri.file(folder) })), { list: async uri => { await turn(); listed.add(fold(uri.fsPath)); return disk.folder(uri.fsPath, () => entriesOf(vscode, uri)); } });
          if (revision !== generation || disposed) return;
          truncated = result.truncated; candidates = result.files;
        } else for (const file of found.files ?? []) if (languageForFile(file)) { listed.add(fold(file)); candidates.push({ uri: vscode.Uri.file(file), rootId: rootOf(file)?.id, file }); }
      } else if (state.tab === 'changes') {
        watchBeside([]); listed.clear();
        for (const file of changes.files) {
          const root = roots.find(({ uri }) => contained(uri.fsPath, file));
          if (!root || !languageForFile(file)) continue;
          listed.add(fold(file)); candidates.push({ uri: vscode.Uri.file(file), rootId: root.id });
        }
        truncated = candidates.length > MAX_FILES; candidates.length = Math.min(candidates.length, MAX_FILES);
      } else {
        const selectedFileScope = fileScopes?.snapshot().scopes.find(row => row.id === scope);
        const chosenRoots = scope === 'all' ? [...roots, ...specials] : scope === 'scratches' ? specials
          : scope === 'attached' ? roots.filter(root => root.attached)
            : scope.startsWith('module:') ? roots.filter(root => `module:${root.id}` === scope) : roots;
        const rootById = new Map([...roots, ...specials].map(root => [root.id, root]));
        watchBeside(chosenRoots); listed.clear();
        const result = await collectFiles(vscode, chosenRoots, { list: async uri => { await turn(); listed.add(fold(uri.fsPath)); return disk.folder(uri.fsPath, () => entriesOf(vscode, uri)); },
          includeFile: selectedFileScope ? (uri, rootId) => {
            const root = rootById.get(rootId);
            return Boolean(root && matchesScope(selectedFileScope, path.relative(root.uri.fsPath, uri.fsPath)));
          } : undefined
        });
        if (revision !== generation || disposed) return;
        truncated = result.truncated;
        candidates = result.files;
      }
      const next = [], scanned = [], now = JSON.stringify([settings.patterns, settings.multiline, filter?.patterns]);
      if (now !== rule) { rule = now; disk.forgetFiles(); }
      const open = new Map((vscode.workspace.textDocuments || []).filter(document => !document.isClosed && onDisk(document.uri))
        .map(document => [fold(document.uri.fsPath), document]));
      const read = async candidate => {
        if (candidate.text !== undefined) return itemsOf(candidate.text, candidate.uri, settings, filterPatternIds);
        const document = open.get(fold(candidate.uri.fsPath)), own = lines?.[candidate.file];
        try {
          const items = document ? itemsOfDocument(document, candidate.uri, settings, filterPatternIds) : await itemsOfFile(candidate.uri, settings, filterPatternIds);
          return lines ? items?.filter(item => own && onLines(own, item.line)) : items;
        } catch { return undefined; }
      };
      for (let at = 0; at < candidates.length && next.length < MAX_RESULTS; at += AT_ONCE) {
        await turnFiles();
        if (revision !== generation || disposed) return;
        const part = candidates.slice(at, at + AT_ONCE), found = await Promise.all(part.map(read));
        for (const [index, items] of found.entries()) {
          if (!items) continue;
          const candidate = part[index]; scanned.push(candidate);
          for (const item of items) { if (next.length >= MAX_RESULTS) { truncated = true; break; } next.push({ ...item, uri: candidate.uri, rootId: candidate.rootId }); }
        }
      }
      if (revision !== generation || disposed) return;
      const chosen = rows[tree.find(row => row.id === state.selected)?.item];
      rows = next.sort((a, b) => a.uri.toString().localeCompare(b.uri.toString()) ||
        a.line - b.line || a.column - b.column);
      if (chosen) state.selected = rowOf(chosen);
      // Project and Scope Based list the files with items; Current File lists the open file even without any (todo-toolwindow-0281).
      const byFile = new Map();
      const rootById = new Map([...roots, ...specials].map(root => [root.id, root]));
      const fileOf = candidate => {
        const key = candidate.uri.toString();
        if (!byFile.has(key)) {
          const root = rootById.get(candidate.rootId);
          const relative = root ? path.relative(root.uri.fsPath, candidate.uri.fsPath) : path.basename(candidate.uri.fsPath);
          byFile.set(key, { id: key, name: path.basename(candidate.uri.fsPath), path: candidate.uri.fsPath.replace(/^([a-z]):/u, (whole, drive) => drive.toUpperCase() + ':'), root: { id: root?.id ?? '', label: root?.label ?? '' },
            folders: path.dirname(relative) === '.' ? [] : path.dirname(relative).split(/[\\/]+/), items: [] });
        }
        return byFile.get(key);
      };
      if (state.tab === 'current') for (const candidate of scanned) fileOf(candidate);
      const looks = new Map(settings.patterns.flatMap(row => row.look ? [[row.id, lookStyle(row.look)]] : []));
      for (const [index, row] of rows.entries()) {
        fileOf(row).items.push({ index, line: row.line, source: row.preview.text, column: row.preview.column, length: row.length, style: looks.get(row.patternId) });
      }
      files = [...byFile.values()];
      state.summary = undefined;
      state.problem = [truncated ? 'Scanning stopped at the file, folder or result limit.' : '', trouble, settings.problem].filter(Boolean).join(' ');
      send(isQuiet);
    } catch {
      if (revision !== generation || disposed) return;
      rows = []; files = []; state.summary = 'TODO scan could not read project files.'; send(isQuiet);
    }
  };
  /** Looks for the items. isQuiet: nobody asked for it, so the rows stay until there are others. */
  const load = (isQuiet = false) => {
    const own = running = look(isQuiet).finally(() => { if (running === own) running = undefined; });
    return own;
  };
  /** A row is not what it says, and nobody told: its file is looked at again. */
  const lookAgain = uri => { disk.forgetFile(uri.fsPath); follow(true); };
  const navigate = async (id, focus = true) => {
    const target = tree.find(row => row.id === id);
    if (!active() || !target || (target.kind !== 'item' && target.kind !== 'file')) return;
    if (target.kind === 'file') {
      const uri = rows.find(row => row.uri.toString() === target.file)?.uri ?? vscode.Uri.parse?.(target.file);
      if (!uri) return;
      try { await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(uri), { preview: false, preserveFocus: !focus }); }
      catch { tell('This TODO file could not be opened.'); lookAgain(uri); }
      return;
    }
    const row = rows[target.item];
    try {
      const activeDocument = vscode.window.activeTextEditor?.document;
      const document = activeDocument?.uri.toString() === row.uri.toString()
        ? activeDocument : await vscode.workspace.openTextDocument(row.uri);
      if (!active()) return;
      const settings = normalizedSettings(vscode);
      const found = scanTodoText(document.getText(), row.uri.fsPath, settings.patterns,
        { multiline: settings.multiline }).some(item => item.line === row.line &&
          item.column === row.column && item.patternId === row.patternId && item.text === row.text);
      if (!found) { tell('This TODO changed. The list has been updated.'); lookAgain(row.uri); return; }
      const editor = await vscode.window.showTextDocument(document, { preview: false, preserveFocus: !focus });
      const position = new vscode.Position(row.line - 1, row.column - 1);
      editor.selection = new vscode.Selection(position, position);
      editor.revealRange?.(new vscode.Range(position, position), vscode.TextEditorRevealType.InCenterIfOutsideViewport);
      state.selected = id; send();
    } catch { tell('This TODO file could not be opened.'); lookAgain(row.uri); }
  };
  // Previous TODO and Next TODO select the item before or after the selected row, unfolding its rows, and show it in the editor.
  const step = async offset => {
    if (isBehind) await load();
    const { previous, next } = neighbours();
    const target = offset < 0 ? previous : next;
    if (!target) return;
    const at = tree.indexOf(target);
    for (let index = at - 1, depth = target.depth; index >= 0 && depth > 1; index--) {
      if (tree[index].depth < depth) { folds.own.set(tree[index].id, false); depth = tree[index].depth; }
    }
    state.selected = target.id; send();
    await navigate(target.id, false);
  };
  // The menu of a row is one of the window of the app, with the rows of Project for its file: this page is too low for the list of Git.
  const showMenu = async at => {
    const row = tree.find(item => item.id === state.selected), uri = row?.kind === 'item' ? rows[row.item]?.uri : row?.kind === 'file' ? files.find(file => file.id === row.file)?.path : undefined;
    const own = (title, key, type, value) => ({ title, key, ...type && { command: 'rocketbrain.todo.act', args: [{ type, value }] } });
    await vscode.commands.executeCommand('rocketbrain.desktop.pageMenu', { label: 'TODO', x: Number(at?.x) || 0, y: Number(at?.y) || 0, uri: typeof uri === 'string' ? vscode.Uri.file(uri).toString() : uri?.toString(),
      rows: [own('Jump to Source', 'F4', uri && 'navigate', { id: row?.id, focus: true }), '-', own('Expand All', 'Ctrl+NumPad +', 'expandAll'), own('Collapse All', 'Ctrl+NumPad -', 'collapseAll'), '-', { more: 'Git' }, { more: 'Local History' }] });
  };
  const handleMessage = async message => {
    if (!active() || !message || typeof message !== 'object') return;
    switch (message.type) {
      case 'refresh': disk.forget();
      // falls through
      case 'ready': await load(); break;
      case 'tab': if (TABS.has(message.value) && (message.value !== 'changes' || changes)) { setTab(message.value); await load(); } break;
      case 'scope': {
        // Class Hierarchy asks for the class each time it is chosen. Without one the scope stays as it was.
        if (message.value === 'hierarchy' && desktop) {
          const base = await vscode.commands.executeCommand('rocketbrain.desktop.chooseClassDialog', { title: 'Choose Class of the Hierarchy', value: state.base ?? '' });
          if (typeof base !== 'string' || !base) { send(); break; }
          state.base = base;
        }
        if (!usable(message.value)) break;
        state.scopeId = message.value; state.selected = ''; await load();
        // The class isn't kept, so neither is its scope.
        if (state.scopeId !== 'hierarchy') void context.workspaceState?.update('rocketbrain.todo.selectedScope.v1', state.scopeId)?.then(undefined, () => {});
      } break;
      case 'menu': await showMenu(message.value); break;
      case 'scopes': if (desktop) await vscode.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'file-scopes', alone: true }); break;
      case 'filter': if (message.value === '' || normalizedSettings(vscode).filters.some(row => row.name === message.value)) {
        state.filter = message.value; state.selected = ''; await load();
      } break;
      case 'singleClick': singleClick(message.value === true); break;
      case 'preview': state.preview = message.value === true; saveView(); send(); break;
      case 'group': group(message.value && typeof message.value === 'object' ? message.value : {}); break;
      case 'toggle': if (tree.some(row => row.id === message.value && !row.leaf)) {
        folds.own.set(message.value, !isFolded(message.value)); send();
      } break;
      case 'expandAll': foldAll(false); send(); break;
      case 'collapseAll': foldAll(true); send(); break;
      case 'next': await step(1); break;
      case 'previous': await step(-1); break;
      case 'select': if (typeof message.value === 'string' && tree.some(row => row.id === message.value)) {
        state.selected = message.value; send();
      } break;
      case 'navigate': if (message.value && typeof message.value.id === 'string') await navigate(message.value.id, message.value.focus !== false); break;
      case 'settings': await openSettings(); break;
    }
  };
  subscriptions.push(vscode.window.registerWebviewViewProvider(VIEW_ID, {
    resolveWebviewView(resolved) {
      view = resolved; posted.clear();
      resolved.webview.options = { enableScripts: true };
      resolved.webview.html = webviewHtml(resolved.webview);
      subscriptions.push(resolved.webview.onDidReceiveMessage(message => { void handleMessage(message); }));
      subscriptions.push(resolved.onDidDispose?.(() => { if (view === resolved) view = undefined; }) || { dispose() {} });
      subscriptions.push(resolved.onDidChangeVisibility?.(() => {
        if (view === resolved && resolved.visible) void load();
      }) || { dispose() {} });
    }
  }, { webviewOptions: { retainContextWhenHidden: true } }));
  const register = (name, run) => subscriptions.push(vscode.commands.registerCommand('rocketbrain.todo.' + name, run));
  register('open', async () => {
    if (!active()) return;
    await vscode.commands.executeCommand('workbench.view.extension.' + CONTAINER_ID);
    view?.show?.(false);
    await load();
  });
  // The header's Project, Current File, Scope Based and changelist tabs (desktop/workbench/rocketbrainFilesHeader.ts updateTodoHeader).
  register('tab', async tab => { if (active() && TABS.has(tab) && tab !== state.tab && (tab !== 'changes' || changes)) { setTab(tab); await load(); } });
  register('refresh', () => { disk.forget(); return load(); });
  register('act', message => handleMessage(message));
  register('next', () => step(1));
  register('previous', () => step(-1));
  register('settings', () => active() ? openSettings() : undefined);
  // View Options and Speed Search of the tool window's menus.
  register('singleClick', () => { if (active()) singleClick(!state.singleClick); });
  for (const name of GROUPS) register(name, () => { if (active() && (name !== 'flatten' || grouping[state.tab].packages)) group({ [name]: !grouping[state.tab][name] }); });
  register('speedSearch', () => { if (!active() || !view) return; view.show?.(false); post({ type: 'speedSearch' }); });
  tellMenus();
  // A hidden window reads when it is shown, or when Next TODO and Previous TODO go through its rows.
  const follow = (isQuiet = false) => { if (view?.visible) void load(isQuiet); else if (view) isBehind = true; };
  subscriptions.push(vscode.workspace.onDidChangeConfiguration(event => {
    if (['todoPatterns', 'todoFilters', 'todoMultiline'].some(name => event.affectsConfiguration('rocketbrain.database.' + name))) follow();
  }));
  subscriptions.push(vscode.window.onDidChangeActiveTextEditor?.(() => {
    // Current File follows the active editor, on its tab and as a Scope Based scope.
    if (state.tab === 'current' || (state.tab === 'scope' && state.scopeId === 'current')) follow();
    // The editor that came to the front is the one that was seen last, and its changes are another file's.
    else if (state.tab === 'scope' && ['viewed', 'uncommitted-file'].includes(state.scopeId)) follow(true);
    else if (state.tab === 'scope' && view?.visible) send();
  }) || { dispose() {} });
  if (defaultProject?.onDidChange) subscriptions.push(defaultProject.onDidChange(() => follow()));
  if (fileScopes?.onDidChange) subscriptions.push(fileScopes.onDidChange(() => follow()));
  subscriptions.push(vscode.workspace.onDidChangeWorkspaceFolders?.(() => follow()) || { dispose() {} });
  subscriptions.push(vscode.workspace.onDidSaveTextDocument?.(() => follow()) || { dispose() {} });
  // An open file that Git or another program wrote comes into its editor a moment after the disk has told of it.
  subscriptions.push(vscode.workspace.onDidChangeTextDocument?.(({ document }) => { if (document.isDirty === false && document.uri.scheme === 'file') hear(document.uri.fsPath, 'changed'); }) || { dispose() {} });
  // A mode switch changes the scope list and what is scanned (the installed 0.284.0 kept the other mode's list until a tab changed).
  const refreshMode = () => { isOld = true; follow(); };
  const result = { refresh: () => load(), refreshMode,
    /** What Git knows of the project: { read(): { name, files, states } or nothing, onDidChange }. */
    useChanges(given) { source = given; isOld = true; subscriptions.push(given.onDidChange(() => { isOld = true; followLater(); })); followLater(); },
    dispose() { disposed = true; generation++; clearTimeout(timer); watchBeside([]); for (const item of subscriptions) item?.dispose?.(); } };
  context.subscriptions.push(result);
  return result;
}

module.exports = { VIEW_ID, CONTAINER_ID, projectRoots, collectFiles, normalizedSettings,
  registerDataGripTodo };
