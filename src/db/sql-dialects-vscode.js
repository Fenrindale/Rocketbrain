'use strict';

// Change Dialect (…) to… on an SQL file of the Files window in DataGrip mode (docs/desktop-04070-change-dialect.md): "Change SQL Dialect"
// lists the dialects of DataGrip 2026.3, and the chosen one is written to the project's .idea/sqldialects.xml as DataGrip writes it.
// A file that has a dialect gets it first in the list, chosen, above a line, as DataGrip showed MySQL after it was chosen for a file.
// The menu row names the file's dialect, which a DataGrip project already holding that file brings along.
// An open SQL file of the project with neither a dialect nor a data source gets the banner "SQL dialect is not configured."; its
// "Change dialect to…" opens SQL Dialects with that file first (docs/desktop-04130-sql-dialect-banner.md).
// Such a file without a data source gets the SQL file toolbar, whose dialect button names its dialect and lists the dialects, with
// SQL Dialects… last (docs/desktop-04140-sql-file-toolbar.md).
const fs = require('node:fs/promises');
const path = require('node:path');
const { SQL_DIALECTS, DEFAULT_DIALECT, dialectName, mappingPath, readDialectMappings, writeDialectMapping } = require('./sql-dialect-mappings');
const { stateIn } = require('../inspections/inspection-run');
const { inspectionsOf } = require('../inspections/inspections-vscode');
const { isSqlUri } = require('../inspections/sql-files');
const { GLOBAL, SETTINGS, globalDialect, dialectSettings } = require('./sql-dialect-settings');

const COMMAND = 'rocketbrain.db.files.changeDialect';
const DIALOG = 'rocketbrain.db.sqlDialects.dialog';
const BANNER_KEY = 'rocketbrain.db.dialectBannerFiles';
const TOOLBAR_KEY = 'rocketbrain.db.sqlFileToolbar';
// True while the active editor is one of those files: Ctrl+Enter there asks for a data source (attach-data-source-vscode.js).
const TOOLBAR_ACTIVE_KEY = 'rocketbrain.db.sqlFileToolbarActive';
const TOOLBAR_DIALECT = 'rocketbrain.db.sqlFileToolbar.dialect';
const PLAYGROUNDS = 'rocketbrain.db.sqlFilePlaygrounds', RESOLVE = 'rocketbrain.db.sqlFileToolbar.setResolveMode';
const SETTINGS_ROW = 'rocketbrain.sqlDialects.settings';
const fileOf = folder => path.join(folder, '.idea', 'sqldialects.xml');
/**
 * The rows of Change SQL Dialect for a file whose dialect id is current (undefined for none). Above a line come that dialect and the
 * dialects other files of the project are set to: DataGrip 2026.3 put MySQL first for cte.sql, which had none, after notes.sql was
 * set to MySQL (docs/desktop-04300-toolbar-overflow.md).
 */
function sqlDialectRows(current, others = []) {
  const own = [...new Set([current, ...others])].filter(id => dialectName(id)).map(id => ({ id, label: dialectName(id), icon: 'database' }));
  return [...own, ...SQL_DIALECTS.map((dialect, index) => ({ id: dialect.id, label: dialect.name, icon: 'database', ...index === 0 && own.length ? { separator: true } : {} })),
    { id: SETTINGS_ROW, label: 'SQL Dialects...', separator: true }];
}

/** The rows of the dialect list of the SQL file toolbar: every dialect, a line after the first as DataGrip 2026.3 drew it, then SQL Dialects…. */
function toolbarDialectRows() {
  return [...SQL_DIALECTS.map((dialect, index) => ({ id: dialect.id, label: dialect.name, icon: 'database', ...index === 1 ? { separator: true } : {} })),
    { id: SETTINGS_ROW, label: 'SQL Dialects…', separator: true }];
}

/** The path SQL Dialects shows for a file under the project folder, as DataGrip showed "...\cte.sql". */
function shownPath(relative, separator = path.sep) {
  return `...${separator}${relative.split('/').join(separator)}`;
}

// The banner is what the inspection "SQL dialect detection" tells of a file, so its row in the profile and its comment at the head of the file hold for it.
const DIALECT_INSPECTION = 'SqlDialectInspection', QUIET = /^(?:--|#) noinspection [^\r\n]*\bSqlDialectInspectionForFile\b/u, MOST_LINES = 50;
/** Whether a comment before the first statement of a file keeps it quiet. */
function isDialectQuiet(document) {
  for (let index = 0; index < Math.min(document?.lineCount ?? 0, MOST_LINES); index++) { const line = document.lineAt(index).text.trim(); if (QUIET.test(line)) return true; if (line && !/^(?:--|#)/u.test(line)) return false; }
  return false;
}

// The dialects of a window, for those that are not handed them.
const registered = new WeakMap(), dialectsOf = vscode => registered.get(vscode);

function registerSqlDialects(vscode, { getMode, filesSelection = () => undefined, readFile = file => fs.readFile(file, 'utf8'), writeFile = (file, text) => fs.writeFile(file, text, 'utf8'),
  makeFolder = folder => fs.mkdir(folder, { recursive: true }), database, workspaceState } = {}) {
  const mappings = new Map(), subscriptions = [], listeners = new Set(), quiet = new Map();
  let banners = 0, told = '[]', disposed = false, loading = Promise.resolve(), sent = '[]', bannerSent = '[]', toolbarSent = '{}', activeSent = false;
  const folders = () => (vscode.workspace.workspaceFolders ?? []).filter(folder => folder.uri.scheme === 'file').map(folder => folder.uri.fsPath);
  const settings = dialectSettings(vscode, () => !disposed && getMode?.() === 'datagrip', reload);
  let fallback = globalDialect(vscode);
  const comparePath = relative => process.platform === 'win32' ? relative.toLowerCase() : relative;
  // This is a workspace preference, independent of both the dialect XML and the data source's console mode.
  const saved = workspaceState?.get?.(PLAYGROUNDS);
  let playgrounds = new Set(Array.isArray(saved) ? saved.slice(-2000).filter(id => typeof id === 'string' && /^[a-f0-9]{64}$/.test(id)) : []);
  let modesSent = '[]', writingMode = false, revision = 0;
  const fileKey = uri => require('node:crypto').createHash('sha256').update(comparePath(uri.fsPath)).digest('hex');
  function resolveMode(document) {
    if (disposed || !vscode.workspace.isTrusted || getMode?.() !== 'datagrip' || document?.isClosed ||
      document?.uri?.scheme !== 'file' || document.languageId !== 'sql') return undefined;
    try {
      placeOf(document.uri);
      if (database?.describeEditorFile?.(document.uri)) return undefined;
      return playgrounds.has(fileKey(document.uri)) ? 'Playground' : 'Script';
    } catch { return undefined; }
  }
  async function setResolveMode(request) {
    const document = vscode.window.activeTextEditor?.document;
    const { mode, resource, expectedMode } = request ?? {};
    if (writingMode || !document || resource !== document.uri.toString() || !['Script', 'Playground'].includes(mode) ||
      !['Script', 'Playground'].includes(expectedMode) || resolveMode(document) !== expectedMode) return undefined;
    if (mode === expectedMode) return mode;
    const key = fileKey(document.uri), next = new Set(playgrounds);
    if (mode === 'Playground') {
      if (next.size >= 2000) throw Error('The workspace already has 2,000 SQL files in Playground mode.');
      next.add(key);
    } else next.delete(key);
    writingMode = true;
    try {
      await workspaceState?.update(PLAYGROUNDS, next.size ? [...next] : undefined);
      if (disposed) return undefined;
      if (vscode.window.activeTextEditor?.document !== document || document.uri.toString() !== resource || resolveMode(document) !== expectedMode) {
        await workspaceState?.update(PLAYGROUNDS, playgrounds.size ? [...playgrounds] : undefined);
        return undefined;
      }
      playgrounds = next;
      revision++;
      for (const listener of listeners) listener(document);
      await publishBanner();
      return mode;
    } finally { writingMode = false; }
  }

  // A line for the whole project names no path ("PROJECT"); the files of that project then all have a dialect.
  async function read(folder) {
    let text;
    try { text = await readFile(fileOf(folder)); }
    catch (error) { if (error?.code === 'ENOENT') return new Map(); throw error; }
    const files = readDialectMappings(text);
    if (process.platform === 'win32') files.folded = new Map([...files].map(([name, id]) => [comparePath(name), id]));
    return files;
  }
  // The menu names the dialect of the row it was opened on; the workbench gets the files that have one.
  async function publish() {
    const rows = [];
    for (const [folder, files] of mappings) for (const [relative, id] of files) {
      const name = dialectName(id);
      if (name) rows.push([vscode.Uri.file(path.join(folder, ...relative.split('/'))).toString(), name]);
    }
    rows.sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
    const text = JSON.stringify(rows);
    if (disposed || text === sent) return;
    sent = text;
    try { await vscode.commands.executeCommand('rocketbrain.desktop.sqlDialects', { rows }); } catch { sent = undefined; }
  }
  function reload() {
    loading = loading.then(async () => {
      const next = new Map();
      for (const folder of folders()) {
        try { next.set(folder, await read(folder)); } catch { next.set(folder, mappings.get(folder) ?? new Map()); }
      }
      if (disposed) return;
      mappings.clear();
      for (const [folder, files] of next) mappings.set(folder, files);
      fallback = globalDialect(vscode);
      const now = JSON.stringify([fallback, ...[...mappings].map(([folder, files]) => [folder, files.projectWide, ...files])]);
      if (now !== told) { told = now; revision++; for (const listener of listeners) listener(); }
      await publish();
      await publishBanner();
    });
    return loading;
  }
  // A dialect of a folder holds for the files in it, and one of the whole project for all of them.
  function dialectIdOf(root, relative) {
    const files = mappings.get(root);
    if (!files) return fallback;
    const parts = comparePath(relative).split('/');
    for (let count = parts.length; count > 0; count--) { const id = (files.folded ?? files).get(parts.slice(0, count).join('/')); if (id) return id; }
    return files.projectWide || fallback;
  }
  /** Which files the profile or their own comment keep the banner away from. */
  async function untoldFiles() {
    const inspections = inspectionsOf(vscode), { tools, order } = inspections?.active() ?? {}, tool = tools?.[DIALECT_INSPECTION], isOff = ({ on, level }) => !on || level === 'INFORMATION';
    let scopes = {};
    if (tool?.scopes.length) try { scopes = await inspections.filesInScopes((vscode.window.visibleTextEditors ?? []).map(editor => String(editor.document.uri)), { [DIALECT_INSPECTION]: tool }); } catch { /* Everywhere else applies. */ }
    return document => { const key = String(document.uri), isQuiet = isDialectQuiet(document); quiet.set(key, isQuiet); return isQuiet || Boolean(tool) && isOff(stateIn(tool, order ?? [], scopes[key])); };
  }
  // The open SQL files of the project that have neither a dialect nor a data source, as the paths of their URIs in lower case; and
  // for the toolbar, those without a data source with the name of their dialect (Generic SQL when they have none).
  async function publishBanner() {
    const files = new Set(), toolbar = {}, modes = new Set(), turn = ++banners, untold = await untoldFiles();
    // Somebody asked again meanwhile, and knows better.
    if (turn !== banners) return;
    for (const editor of vscode.window.visibleTextEditors ?? []) {
      const uri = editor?.document?.uri;
      let place;
      try { place = placeOf(uri); } catch { continue; }
      let source;
      try { source = database?.describeEditorFile?.(uri); } catch { source = undefined; }
      if (source) continue;
      const id = dialectIdOf(place.root, place.relative);
      if (!id && !untold(editor.document)) files.add(uri.path.toLowerCase());
      toolbar[uri.path.toLowerCase()] = dialectName(id) ?? DEFAULT_DIALECT;
      if (playgrounds.size && playgrounds.has(fileKey(uri))) modes.add(uri.path.toLowerCase());
    }
    const value = [...files].sort(), text = JSON.stringify(value);
    const shown = Object.fromEntries(Object.entries(toolbar).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)), toolbarText = JSON.stringify(shown);
    if (disposed) return;
    if (text !== bannerSent) {
      bannerSent = text;
      try { await vscode.commands.executeCommand('setContext', BANNER_KEY, value); } catch { bannerSent = undefined; }
    }
    if (disposed || turn !== banners) return;
    const paths = [...modes].sort(), modeText = JSON.stringify(paths);
    if (modeText !== modesSent) {
      modesSent = modeText;
      try { await vscode.commands.executeCommand('setContext', PLAYGROUNDS, paths); } catch { modesSent = undefined; }
    }
    if (disposed || turn !== banners) return;
    if (toolbarText !== toolbarSent) {
      toolbarSent = toolbarText;
      try { await vscode.commands.executeCommand('setContext', TOOLBAR_KEY, shown); } catch { toolbarSent = undefined; }
    }
    if (disposed || turn !== banners) return;
    const activeUri = vscode.window.activeTextEditor?.document?.uri;
    const active = Boolean(activeUri && Object.hasOwn(shown, String(activeUri.path).toLowerCase()));
    if (!disposed && active !== activeSent) {
      activeSent = active;
      try { await vscode.commands.executeCommand('setContext', TOOLBAR_ACTIVE_KEY, active); } catch { activeSent = undefined; }
    }
  }

  function placeOf(uri) {
    if (!isSqlUri(vscode, uri)) throw Error('Select an SQL file of the project in Files.');
    const folder = vscode.workspace.getWorkspaceFolder?.(uri);
    const root = folder?.uri.scheme === 'file' ? folder.uri.fsPath : undefined, relative = root && mappingPath(root, uri.fsPath);
    if (!relative) throw Error('Select an SQL file of the project in Files.');
    return { root, relative };
  }
  /** The dialect id of a file, or undefined when it has none. */
  function dialectOf(uri) {
    try { const { root, relative } = placeOf(uri), files = mappings.get(root); return (files?.folded ?? files)?.get(comparePath(relative)); } catch { return undefined; }
  }

  async function pickOne(root, relative, request, toolbarUri) {
    const pick = async () => {
      const choice = await vscode.commands.executeCommand('rocketbrain.desktop.newListPopup', request);
      if (disposed || typeof choice !== 'string') return undefined;
      if (!vscode.workspace.isTrusted || getMode?.() !== 'datagrip' || !folders().includes(root) ||
          (toolbarUri && database?.describeEditorFile?.(toolbarUri))) throw Error('The project or file changed. Choose the dialect again.');
      if (choice !== SETTINGS_ROW && !dialectName(choice)) throw Error('Choose a dialect from the list.');
      return choice;
    };
    const single = vscode.workspace.workspaceFolders?.length === 1;
    const chosen = single ? await settings.pickFile(root, relative, pick) : await pick();
    if (chosen === SETTINGS_ROW) return toolbarUri ? openDialog(toolbarUri) :
      vscode.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'database-sql-dialects' });
    if (single || !chosen) return chosen;
    // The existing multi-root picker writes one file at a time.
    if (!dialectName(chosen)) throw Error('Choose a dialect from the list.');
    const file = fileOf(root);
    let before;
    try { before = await readFile(file); } catch (error) { if (error?.code !== 'ENOENT') throw error; }
    const after = writeDialectMapping(before, relative, chosen);
    if (after !== before) {
      await makeFolder(path.dirname(file));
      await writeFile(file, after);
    }
    await reload();
    return chosen;
  }

  async function changeDialect(item) {
    if (getMode?.() !== 'datagrip') throw Error('Change Dialect is a DataGrip mode action.');
    if (!vscode.workspace.isTrusted) throw Error('Trust this workspace before changing the dialect of a file.');
    // The editor's menu passes its file; DataGrip 2026.3 drew the list there 305 wide and 340 high (docs/desktop-04290-editor-menu-by-sql-editor.md),
    // as high as the list of the Files window. The height asked for is the rows': the title line (39) and the bottom margin (8) make
    // the rest of the 340 (docs/desktop-04310-diagram-editor.md).
    const editor = !item?.resourceUri && item?.scheme === 'file';
    const row = item?.resourceUri ? item : editor ? { resourceUri: item } : filesSelection();
    const { root, relative } = placeOf(row?.resourceUri);
    await loading;
    const files = mappings.get(root), rows = sqlDialectRows(dialectIdOf(root, relative), [...files?.values() ?? []]);
    return pickOne(root, relative, editor ? { title: 'Change SQL Dialect', width: 305, height: 293, rows, caret: true }
      : { title: 'Change SQL Dialect', width: 251, height: 293, rows });
  }

  // The dialect button of the SQL file toolbar: the list opens under the button with its first row chosen, as DataGrip 2026.3 opened it
  // for cte.sql and notes.sql, 160×340: the list has no title, so its rows take all of that but the bottom margin (8).
  // A dialect is written as Change Dialect writes it; SQL Dialects… opens SQL Dialects for the file.
  async function toolbarDialect({ resource, at } = {}) {
    if (getMode?.() !== 'datagrip') throw Error('The SQL file toolbar is a DataGrip mode toolbar.');
    if (!vscode.workspace.isTrusted) throw Error('Trust this workspace before changing the dialect of a file.');
    const uri = typeof resource === 'string' ? vscode.Uri.parse(resource, true) : resource;
    const { root, relative } = placeOf(uri);
    if (database?.describeEditorFile?.(uri)) throw Error('The file runs on a data source, which gives it its dialect.');
    await loading;
    const point = at && Number.isFinite(at.x) && Number.isFinite(at.y) ? { x: at.x, y: at.y } : undefined;
    return pickOne(root, relative, { title: 'SQL Dialect', untitled: true, width: 160, height: 332,
      rows: toolbarDialectRows(), ...point ? { at: point } : {} }, uri);
  }

  // SQL Dialects from the banner: the file of the banner first with Generic SQL, then the files that have a dialect, by path. What
  // was changed is written as Change Dialect writes it; a row left as it was is not written.
  async function openDialog(target) {
    if (getMode?.() !== 'datagrip') throw Error('SQL Dialects is a DataGrip mode window.');
    if (!vscode.workspace.isTrusted) throw Error('Trust this workspace before changing the dialect of a file.');
    const uri = typeof target === 'string' ? vscode.Uri.parse(target, true) : target;
    const first = placeOf(uri);
    await loading;
    const places = new Map(), rows = [];
    const add = (root, relative, name) => {
      const key = vscode.Uri.file(path.join(root, ...relative.split('/'))).toString();
      if (places.has(key)) return;
      places.set(key, { root, relative });
      rows.push({ key, path: shownPath(relative), dialect: name });
    };
    const pending = !dialectOf(uri);
    if (pending) add(first.root, first.relative, dialectName(dialectIdOf(first.root, first.relative)) ?? DEFAULT_DIALECT);
    const listed = [];
    for (const [root, files] of mappings) for (const [relative, id] of files) if (dialectName(id)) listed.push([root, relative, dialectName(id)]);
    listed.sort((a, b) => a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
    for (const [root, relative, name] of listed) add(root, relative, name);
    const draft = vscode.workspace.workspaceFolders?.length === 1 ? await settings({ action: 'read' }) : undefined;
    let changes;
    try {
      if (draft && pending) {
        const item = await settings({ action: 'path', name: first.relative, token: draft.token });
        if (!draft.rows.some(row => comparePath(row.name) === comparePath(item.name))) draft.rows.unshift({ ...item, dialect: rows[0].dialect, temporary: true });
      }
      changes = await vscode.commands.executeCommand('rocketbrain.desktop.sqlDialectsDialog', { rows, dialects: SQL_DIALECTS.map(dialect => dialect.name),
        global: draft?.global ?? dialectName(fallback) ?? '<None>', project: draft?.project ?? '<None>', draft });
      if (disposed) return;
      if (draft && changes?.token === draft.token) {
        const result = await settings({ ...changes, action: 'apply' });
        await settings({ token: result.token, action: 'close' });
        return true;
      }
      if (draft && Array.isArray(changes) && changes.length) {
        for (const change of changes) {
          const name = places.get(change?.key)?.relative, item = draft.rows.find(row => row.name === name);
          if (!item || !draft.dialects.includes(change.dialect)) throw Error('Choose a dialect from the list.');
          item.dialect = change.dialect;
          delete item.temporary;
        }
        const result = await settings({ ...draft, rows: draft.rows.filter(row => !row.temporary), action: 'apply' });
        await settings({ token: result.token, action: 'close' });
        return changes.length;
      }
    } finally {
      if (draft) await settings({ token: draft.token, action: 'close' });
    }
    if (disposed || !Array.isArray(changes) || !changes.length) return undefined;
    const byName = new Map(SQL_DIALECTS.map(dialect => [dialect.name, dialect.id])), byRoot = new Map();
    for (const change of changes) {
      const place = places.get(change?.key), id = byName.get(change?.dialect);
      if (!place || !id) throw Error('Choose a dialect from the list.');
      if (!byRoot.has(place.root)) byRoot.set(place.root, []);
      byRoot.get(place.root).push([place.relative, id]);
    }
    for (const [root, list] of byRoot) {
      const file = fileOf(root);
      let before;
      try { before = await readFile(file); } catch (error) { if (error?.code !== 'ENOENT') throw error; }
      let after = before;
      for (const [relative, id] of list) after = writeDialectMapping(after, relative, id);
      if (after !== before) {
        await makeFolder(path.dirname(file));
        await writeFile(file, after);
      }
    }
    await reload();
    return changes.length;
  }

  subscriptions.push(vscode.commands.registerCommand(RESOLVE, setResolveMode), vscode.commands.registerCommand(SETTINGS, settings), vscode.commands.registerCommand(COMMAND, async item => {
    try { return await changeDialect(item); } catch (error) { void vscode.window.showErrorMessage(`Change Dialect: ${error.message}`); return undefined; }
  }), vscode.commands.registerCommand(DIALOG, async target => {
    try { return await openDialog(target); } catch (error) { void vscode.window.showErrorMessage(`SQL Dialects: ${error.message}`); return undefined; }
  }), vscode.commands.registerCommand(TOOLBAR_DIALECT, async request => {
    try { return await toolbarDialect(request); } catch (error) { void vscode.window.showErrorMessage(`SQL Dialect: ${error.message}`); return undefined; }
  }));
  const shown = vscode.window.onDidChangeVisibleTextEditors?.(() => void publishBanner());
  if (shown) subscriptions.push(shown);
  const activeChange = vscode.window.onDidChangeActiveTextEditor?.(() => void publishBanner());
  if (activeChange) subscriptions.push(activeChange);
  // Override File Type, the File Types page and the language at the bottom of the editor make SQL of a file, or take it away: the editor tells of it as if the file was opened again.
  const typeChange = vscode.workspace.onDidOpenTextDocument?.(document => { if ((vscode.window.visibleTextEditors ?? []).some(editor => editor.document === document)) void publishBanner(); });
  if (typeChange) subscriptions.push(typeChange);
  const sourceChange = database?.onDidChangeSqlFileProfile?.(() => { revision++; void publishBanner(); });
  if (sourceChange) subscriptions.push(sourceChange);
  for (const subscription of [inspectionsOf(vscode)?.onDidChange?.(() => void publishBanner()), vscode.workspace.onDidCloseTextDocument?.(document => quiet.delete(String(document.uri))),
    vscode.workspace.onDidChangeTextDocument?.(({ document }) => { const before = quiet.get(String(document.uri)); if (before !== undefined && before !== isDialectQuiet(document)) void publishBanner(); })]) if (subscription) subscriptions.push(subscription);
  const watcher = vscode.workspace.createFileSystemWatcher?.('**/.idea/sqldialects.xml');
  if (watcher) {
    subscriptions.push(watcher, watcher.onDidChange(() => reload()), watcher.onDidCreate(() => reload()), watcher.onDidDelete(() => reload()));
  }
  const folderChange = vscode.workspace.onDidChangeWorkspaceFolders?.(() => { settings.invalidate(); return reload(); });
  if (folderChange) subscriptions.push(folderChange);
  const globalChange = vscode.workspace.onDidChangeConfiguration?.(event => event.affectsConfiguration(GLOBAL) ? reload() : undefined);
  if (globalChange) subscriptions.push(globalChange);
  void reload();
  /** The dialect id a file speaks: its own, its folder's or the project's; undefined when none is set (Generic SQL). */
  function dialectIdFor(uri) {
    try { const { root, relative } = placeOf(uri); return dialectIdOf(root, relative); } catch { return undefined; }
  }
  const api = {
    dialectOf, dialectIdFor, resolveMode, reload, defaultName: DEFAULT_DIALECT,
    get revision() { return revision; },
    /** Tells when a file may have got another dialect or resolve mode. */
    onDidChange(listener) { listeners.add(listener); return { dispose() { listeners.delete(listener); } }; },
    dispose() { disposed = true; settings.invalidate(); listeners.clear(); for (const item of subscriptions.splice(0)) item.dispose?.(); }
  };
  registered.set(vscode, api);
  return api;
}

module.exports = { registerSqlDialects, dialectsOf, isDialectQuiet, sqlDialectRows, toolbarDialectRows, shownPath, COMMAND, SETTINGS_ROW, DIALOG, BANNER_KEY, TOOLBAR_KEY, TOOLBAR_ACTIVE_KEY,
  TOOLBAR_DIALECT };
