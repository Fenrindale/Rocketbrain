'use strict';

// Change Dialect (…) to… on an SQL file of the Files window in DataGrip mode (docs/desktop-04070-change-dialect.md): "Change SQL Dialect"
// lists the dialects of DataGrip 2026.3, and the chosen one is written to the project's .idea/sqldialects.xml as DataGrip writes it.
// A file that has a dialect gets it first in the list, chosen, above a line, as DataGrip showed MySQL after it was chosen for a file.
// The menu row names the file's dialect, which a DataGrip project already holding that file brings along.
const fs = require('node:fs/promises');
const path = require('node:path');
const { SQL_DIALECTS, DEFAULT_DIALECT, dialectName, mappingPath, readDialectMappings, writeDialectMapping } = require('./sql-dialect-mappings');

const COMMAND = 'rocketbrain.db.files.changeDialect';
const SETTINGS_ROW = 'rocketbrain.sqlDialects.settings';
const fileOf = folder => path.join(folder, '.idea', 'sqldialects.xml');
/** The rows of Change SQL Dialect for a file whose dialect id is current (undefined for none). */
function sqlDialectRows(current) {
  const own = dialectName(current) ? [{ id: current, label: dialectName(current), icon: 'database' }] : [];
  return [...own, ...SQL_DIALECTS.map((dialect, index) => ({ id: dialect.id, label: dialect.name, icon: 'database', ...index === 0 && own.length ? { separator: true } : {} })),
    { id: SETTINGS_ROW, label: 'SQL Dialects...', separator: true }];
}

function registerSqlDialects(vscode, { getMode, filesSelection = () => undefined, readFile = file => fs.readFile(file, 'utf8'), writeFile = (file, text) => fs.writeFile(file, text, 'utf8'),
  makeFolder = folder => fs.mkdir(folder, { recursive: true }) } = {}) {
  const mappings = new Map(), subscriptions = [];
  let disposed = false, loading = Promise.resolve(), sent = '[]';
  const folders = () => (vscode.workspace.workspaceFolders ?? []).filter(folder => folder.uri.scheme === 'file').map(folder => folder.uri.fsPath);

  async function read(folder) {
    try { return readDialectMappings(await readFile(fileOf(folder))); }
    catch (error) { if (error?.code === 'ENOENT') return new Map(); throw error; }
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
      await publish();
    });
    return loading;
  }

  function placeOf(uri) {
    if (uri?.scheme !== 'file' || typeof uri.fsPath !== 'string' || !/\.sql$/iu.test(uri.fsPath)) throw Error('Select an SQL file of the project in Files.');
    const folder = vscode.workspace.getWorkspaceFolder?.(uri);
    const root = folder?.uri.scheme === 'file' ? folder.uri.fsPath : undefined, relative = root && mappingPath(root, uri.fsPath);
    if (!relative) throw Error('Select an SQL file of the project in Files.');
    return { root, relative };
  }
  /** The dialect id of a file, or undefined when it has none. */
  function dialectOf(uri) {
    try { const { root, relative } = placeOf(uri); return mappings.get(root)?.get(relative); } catch { return undefined; }
  }

  async function changeDialect(item) {
    if (getMode?.() !== 'datagrip') throw Error('Change Dialect is a DataGrip mode action.');
    if (!vscode.workspace.isTrusted) throw Error('Trust this workspace before changing the dialect of a file.');
    const row = item?.resourceUri ? item : filesSelection();
    const { root, relative } = placeOf(row?.resourceUri);
    await loading;
    const rows = sqlDialectRows(mappings.get(root)?.get(relative));
    const chosen = await vscode.commands.executeCommand('rocketbrain.desktop.newListPopup', { title: 'Change SQL Dialect', width: 251, height: 306, rows });
    if (disposed || typeof chosen !== 'string') return undefined;
    if (chosen === SETTINGS_ROW) return vscode.commands.executeCommand('rocketbrain.desktop.settingsDialog', { page: 'database-sql-dialects' });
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

  subscriptions.push(vscode.commands.registerCommand(COMMAND, async item => {
    try { return await changeDialect(item); } catch (error) { void vscode.window.showErrorMessage(`Change Dialect: ${error.message}`); return undefined; }
  }));
  const watcher = vscode.workspace.createFileSystemWatcher?.('**/.idea/sqldialects.xml');
  if (watcher) {
    subscriptions.push(watcher, watcher.onDidChange(() => reload()), watcher.onDidCreate(() => reload()), watcher.onDidDelete(() => reload()));
  }
  const folderChange = vscode.workspace.onDidChangeWorkspaceFolders?.(() => reload());
  if (folderChange) subscriptions.push(folderChange);
  void reload();
  return {
    dialectOf, reload, defaultName: DEFAULT_DIALECT,
    dispose() { disposed = true; for (const item of subscriptions.splice(0)) item.dispose?.(); }
  };
}

module.exports = { registerSqlDialects, sqlDialectRows, COMMAND, SETTINGS_ROW };
