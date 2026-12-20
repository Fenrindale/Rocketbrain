'use strict';

// Attach Data Source on an SQL file of the Files window in DataGrip mode (docs/desktop-04120-attach-data-source.md): "Data Sources"
// shows the data source in focus and All, whose own list holds every data source, as DataGrip 2026.3 showed them for notes.sql. The
// chosen data source becomes the one the file runs on; the database workbench keeps it.
// The data source button of the SQL file toolbar (docs/desktop-04140-sql-file-toolbar.md) opens "Data Sources" under it: the rows
// above when a data source is in focus, as DataGrip 2026.3 showed them above notes.sql, and every data source in one list when none
// is, as it showed them above cte.sql. The chosen one is attached as here.
const COMMAND = 'rocketbrain.db.files.attachDataSource';
const TOOLBAR_COMMAND = 'rocketbrain.db.sqlFileToolbar.dataSource';
const ALL = 'rocketbrain.attachDataSource.all';
const sourceRowId = id => `source:${id}`;

/** The rows of Data Sources: the data source in focus first when there is one, then All with every data source. */
function attachRows(sources, focused) {
  const row = source => ({ id: sourceRowId(source.id), label: source.name, icon: 'database' });
  return [...focused ? [row(focused)] : [], { id: ALL, label: 'All', rows: sources.map(row) }];
}

function registerAttachDataSource(vscode, { getMode, database, sources = () => [], focusedSource = () => undefined,
  filesSelection = () => undefined, refresh = () => {} } = {}) {
  let disposed = false;
  async function attach(item) {
    if (getMode?.() !== 'datagrip') throw Error('Attach Data Source is a DataGrip mode action.');
    if (!vscode.workspace.isTrusted) throw Error('Trust this workspace before attaching a data source.');
    const row = item?.resourceUri ? item : filesSelection();
    const uri = row?.resourceUri;
    if (uri?.scheme !== 'file' || !/\.sql$/iu.test(uri.path)) throw Error('Select an SQL file in Files.');
    const all = sources();
    if (!all.length) throw Error('Add a data source before attaching one to a SQL file.');
    const focused = focusedSource(), first = focused && all.find(source => source.id === focused.id);
    const chosen = await vscode.commands.executeCommand('rocketbrain.desktop.newListPopup', { title: 'Data Sources', width: 251, rows: attachRows(all, first) });
    if (disposed || typeof chosen !== 'string' || !chosen.startsWith('source:')) return undefined;
    const source = sources().find(candidate => sourceRowId(candidate.id) === chosen);
    if (!source) throw Error('The chosen data source was removed. Choose another one.');
    const result = await database.attachSqlFile(uri, { id: source.id, name: source.name });
    refresh();
    return result;
  }
  async function fromToolbar({ resource, at } = {}) {
    if (getMode?.() !== 'datagrip') throw Error('The SQL file toolbar is a DataGrip mode toolbar.');
    if (!vscode.workspace.isTrusted) throw Error('Trust this workspace before attaching a data source.');
    const uri = typeof resource === 'string' ? vscode.Uri.parse(resource, true) : resource;
    if (uri?.scheme !== 'file' || !/\.sql$/iu.test(uri.path) || !vscode.workspace.getWorkspaceFolder?.(uri)) throw Error('Open an SQL file of the project.');
    const all = sources();
    if (!all.length) throw Error('Add a data source before attaching one to a SQL file.');
    const point = at && Number.isFinite(at.x) && Number.isFinite(at.y) ? { at: { x: at.x, y: at.y } } : {};
    const focused = focusedSource(), first = focused && all.find(source => source.id === focused.id);
    const rows = first ? attachRows(all, first) : all.map(source => ({ id: sourceRowId(source.id), label: source.name, icon: 'database' }));
    const chosen = await vscode.commands.executeCommand('rocketbrain.desktop.newListPopup', { title: 'Data Sources', width: 160, rows, ...point });
    if (disposed || typeof chosen !== 'string' || !chosen.startsWith('source:')) return undefined;
    const source = sources().find(candidate => sourceRowId(candidate.id) === chosen);
    if (!source) throw Error('The chosen data source was removed. Choose another one.');
    const result = await database.attachSqlFile(uri, { id: source.id, name: source.name });
    refresh();
    return result;
  }
  const subscriptions = [vscode.commands.registerCommand(COMMAND, async item => {
    try { return await attach(item); } catch (error) { void vscode.window.showErrorMessage(`Attach Data Source: ${error.message}`); return undefined; }
  }), vscode.commands.registerCommand(TOOLBAR_COMMAND, async request => {
    try { return await fromToolbar(request); } catch (error) { void vscode.window.showErrorMessage(`Data Sources: ${error.message}`); return undefined; }
  })];
  return { attach, fromToolbar, dispose() { disposed = true; for (const item of subscriptions) item.dispose(); } };
}

module.exports = { registerAttachDataSource, attachRows, COMMAND, TOOLBAR_COMMAND, ALL };
