'use strict';

// Attach Data Source on an SQL file of the Files window in DataGrip mode (docs/desktop-04120-attach-data-source.md), and the data
// source button of the SQL file toolbar (docs/desktop-04140-sql-file-toolbar.md, docs/desktop-04150-attached-file-toolbar.md).
// "Data Sources" offers the data sources that fit the file's dialect, then All, whose own list holds every data source. DataGrip
// 2026.3 offered the MariaDB source for notes.sql, a MySQL file, and the other SQLite source for intent.sql, an SQLite file on
// observe.sqlite, whichever source was in focus in Database Explorer. Above a file whose dialect fits none, the toolbar list holds
// every data source in one list, as it did above cte.sql (Generic SQL). A file with a data source has Detach Data Source first.
// The chosen data source becomes the one the file runs on; the database workbench keeps it.
const COMMAND = 'rocketbrain.db.files.attachDataSource';
const TOOLBAR_COMMAND = 'rocketbrain.db.sqlFileToolbar.dataSource';
const ALL = 'rocketbrain.attachDataSource.all';
const DETACH = 'rocketbrain.attachDataSource.detach';
const sourceRowId = id => `source:${id}`;

// The engines of Rocketbrain's data sources that speak a dialect of .idea/sqldialects.xml. MySQL and MariaDB share theirs, as
// the MariaDB source was offered for a MySQL file.
const MYSQL_FAMILY = ['mysql', 'mariadb'];
const ENGINES_OF_DIALECT = Object.freeze({
  MySQL: MYSQL_FAMILY, MariaDB: MYSQL_FAMILY, SQLite: ['sqlite'], PostgreSQL: ['postgresql'], TSQL: ['sqlserver'], Oracle: ['oracle'],
  OracleSqlPlus: ['oracle'], H2: ['h2'], HSQLDB: ['hsqldb'], Derby: ['derby'], Cockroach: ['cockroach'], ClickHouse: ['clickhouse'],
  DuckDB: ['duckdb']
});
/** The engines that fit a dialect id, or undefined for Generic SQL and dialects no data source of Rocketbrain speaks. */
const enginesOfDialect = id => typeof id === 'string' && Object.hasOwn(ENGINES_OF_DIALECT, id) ? ENGINES_OF_DIALECT[id] : undefined;
/** The engines that speak what a data source of this engine speaks. */
const enginesOfEngine = engine => MYSQL_FAMILY.includes(engine) ? MYSQL_FAMILY : engine ? [engine] : undefined;

const sourceRow = source => ({ id: sourceRowId(source.id), label: source.name, icon: 'database' });
const sameId = (a, b) => String(a ?? '').toLowerCase() === String(b ?? '').toLowerCase();

/** The data sources that fit the engines, without the one the file is on, in the order of Database Explorer. */
function fittingSources(sources, engines, current) {
  return engines ? sources.filter(source => engines.includes(source.engine) && !sameId(source.id, current?.id)) : [];
}

/** The rows of Data Sources: the fitting data sources, then All with every data source, under a line when rows stand above it. */
function attachRows(sources, fitting = []) {
  return [...fitting.map(sourceRow), { id: ALL, label: 'All', rows: sources.map(sourceRow), ...fitting.length ? { separator: true } : {} }];
}

/** The rows of the toolbar list: Detach first above a file with a data source; every data source in one list when none fits. */
function toolbarRows(sources, fitting, attached) {
  if (attached) return [{ id: DETACH, label: 'Detach Data Source', icon: 'close' }, ...fitting.map(sourceRow),
    { id: ALL, label: 'All', rows: sources.map(sourceRow), separator: true }];
  return fitting.length ? attachRows(sources, fitting) : sources.map(sourceRow);
}

function registerAttachDataSource(vscode, { getMode, database, sources = () => [], fileDialect = () => undefined,
  filesSelection = () => undefined, refresh = () => {} } = {}) {
  let disposed = false;
  const dialectOf = uri => { try { return fileDialect(uri); } catch { return undefined; } };
  async function attachChosen(uri, chosen) {
    if (disposed || typeof chosen !== 'string' || !chosen.startsWith('source:')) return undefined;
    const source = sources().find(candidate => sourceRowId(candidate.id) === chosen);
    if (!source) throw Error('The chosen data source was removed. Choose another one.');
    const result = await database.attachSqlFile(uri, { id: source.id, name: source.name });
    refresh();
    return result;
  }
  async function attach(item) {
    if (getMode?.() !== 'datagrip') throw Error('Attach Data Source is a DataGrip mode action.');
    if (!vscode.workspace.isTrusted) throw Error('Trust this workspace before attaching a data source.');
    const row = item?.resourceUri ? item : filesSelection();
    const uri = row?.resourceUri;
    if (uri?.scheme !== 'file' || !/\.sql$/iu.test(uri.path)) throw Error('Select an SQL file in Files.');
    const all = sources();
    if (!all.length) throw Error('Add a data source before attaching one to a SQL file.');
    const rows = attachRows(all, fittingSources(all, enginesOfDialect(dialectOf(uri))));
    const chosen = await vscode.commands.executeCommand('rocketbrain.desktop.newListPopup', { title: 'Data Sources', width: 251, rows });
    return attachChosen(uri, chosen);
  }
  // Detach Data Source leaves the file without one, as the row says; the database workbench closes the session it had alone.
  async function detach(uri) {
    const document = vscode.workspace.textDocuments?.find(item => item.uri.toString() === uri.toString());
    if (!document) throw Error('Open the SQL file first.');
    const result = await database.changeSqlFileProfile(document, undefined, async () => true);
    refresh();
    return result;
  }
  async function fromToolbar({ resource, at } = {}) {
    if (getMode?.() !== 'datagrip') throw Error('The SQL file toolbar is a DataGrip mode toolbar.');
    if (!vscode.workspace.isTrusted) throw Error('Trust this workspace before attaching a data source.');
    const uri = typeof resource === 'string' ? vscode.Uri.parse(resource, true) : resource;
    if (uri?.scheme !== 'file' || !/\.sql$/iu.test(uri.path) || !vscode.workspace.getWorkspaceFolder?.(uri)) throw Error('Open an SQL file of the project.');
    const all = sources();
    let described;
    try { described = database.describeEditorFile?.(uri); } catch { described = undefined; }
    const attached = described?.kind === 'query' ? { id: described.profileId } : undefined;
    if (!all.length && !attached) throw Error('Add a data source before attaching one to a SQL file.');
    const own = dialectOf(uri), current = attached && all.find(source => sameId(source.id, attached.id));
    // A file with a data source and no dialect of its own speaks the dialect of that data source.
    const engines = own ? enginesOfDialect(own) : attached ? enginesOfEngine(current?.engine) : undefined;
    const rows = toolbarRows(all, fittingSources(all, engines, attached), Boolean(attached));
    const point = at && Number.isFinite(at.x) && Number.isFinite(at.y) ? { at: { x: at.x, y: at.y } } : {};
    const chosen = await vscode.commands.executeCommand('rocketbrain.desktop.newListPopup', { title: 'Data Sources', width: 160, rows, ...point });
    if (disposed) return undefined;
    if (chosen === DETACH && attached) return detach(uri);
    return attachChosen(uri, chosen);
  }
  const subscriptions = [vscode.commands.registerCommand(COMMAND, async item => {
    try { return await attach(item); } catch (error) { void vscode.window.showErrorMessage(`Attach Data Source: ${error.message}`); return undefined; }
  }), vscode.commands.registerCommand(TOOLBAR_COMMAND, async request => {
    try { return await fromToolbar(request); } catch (error) { void vscode.window.showErrorMessage(`Data Sources: ${error.message}`); return undefined; }
  })];
  return { attach, fromToolbar, dispose() { disposed = true; for (const item of subscriptions) item.dispose(); } };
}

module.exports = { registerAttachDataSource, attachRows, toolbarRows, fittingSources, enginesOfDialect, enginesOfEngine, COMMAND, TOOLBAR_COMMAND, ALL, DETACH };
