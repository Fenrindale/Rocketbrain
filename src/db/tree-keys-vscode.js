'use strict';

// The keys that DataGrip answers on a row of Database Explorer (docs/desktop-04920-explorer-row-keys.md). The keys themselves are in
// desktop/keyboard-defaults.cjs. A row a key has nothing for stays as it is.

const { keptTableDdl, LAST_READ } = require('./kept-table-ddl');
const { mysqlName } = require('./mysql-ddl');
const { sourceIdOfRow } = require('./row-action');
const { treePlace } = require('./tree-place');
const { targetOf } = require('./tree-objects');
const { rowSource } = require('./row-source');
const { validBookmark } = require('./row-bookmark');
const { selectIn: chooseIn } = require('./select-in');

const KEY = 'rocketbrain.db.tree.key.', CHOOSE = 'rocketbrain.desktop.refactoring.choose', NO_TEXT = '-- No source text available';
const PARTS = ['column', 'key', 'foreignKey', 'index', 'check', 'trigger'], OBJECTS = ['table', 'view', 'routine'];

/** What a row is for the keys: folder (of data sources), source, schema, group (of objects or parts), object or part. */
function kindOf(row) {
  const place = treePlace(row)?.place;
  if (place) return place === 'schema' ? 'schema' : OBJECTS.includes(place) ? 'object' : PARTS.includes(place) ? 'part' : 'group';
  if (row?.kind === 'source-folder') return 'folder';
  return row?.kind === 'profile' || /-profile$/u.test(row?.kind ?? '') ? 'source' : undefined;
}
/** What a bookmark keeps about a row: enough to name it and to open it again without the tree. */
function bookmarkOf(row, source) {
  const kind = kindOf(row), text = String(row.label?.label ?? row.label ?? '');
  if (kind === 'source') return { source: source.id, sourceName: source.name, kind: 'source', name: source.name };
  const target = ['schema', 'object', 'part'].includes(kind) && targetOf(row); if (!target) return undefined;
  const { schema, name, table, tableKind } = target;
  return { source: source.id, sourceName: source.name, kind: target.kind, ...target.kind !== 'schema' && schema !== undefined && { schema }, ...table !== undefined && { table, tableKind }, name: String(name ?? text) };
}

function registerTreeKeys(vscode, { database, dbConnections, treeObjects, definitions, revealSource = async () => false }) {
  const execute = (id, ...args) => Promise.resolve(vscode.commands.executeCommand(id, ...args)), live = () => dbConnections.liveConsoles;
  const savedSource = id => (dbConnections.list?.() ?? []).find(item => item.id === id);
  /** The data source of a row, also of one that is not connected. */
  function sourceOf(row) {
    const own = live()?.ofNode(row); if (own) return { id: own.id, name: own.name };
    const above = rowSource(row), saved = savedSource(above?.id);
    // The rows of these are not among the data sources that this part reads. They were neither removed nor changed.
    if (!saved && ['duckdb-profile', 'dynamodb-local-profile', 'workspace-profile'].includes(above?.row?.kind)) throw Error(`This is not available for ${above.name}.`);
    if (!saved) throw Error('This data source was removed or changed. Refresh Database Explorer.');
    return { id: saved.id, name: saved.profile.name };
  }
  const openConsole = id => execute('rocketbrain.db.files.openDefaultConsole', { profileId: id });

  /**
   * The statement of a table, or of a part of one, out of what was read last of a MySQL or MariaDB source without a connection. Undefined where the server has to be asked, which connects its
   * source: for views, routines and triggers, and for a table that was not read whole.
   */
  async function keptText(row, target) {
    const { sources } = database; if (!sources || treePlace(row).family !== 'mysql') return undefined;
    const id = sourceIdOfRow(sources, row), { kind, schema, name, table, tableKind } = target; if (sources.record(id).db || (table === undefined ? kind : tableKind) !== 'table') return undefined;
    const catalog = await sources.load(id, schema); if (!catalog) return undefined;
    const text = keptTableDdl(catalog, table ?? name, { heading: false, prefix: `${mysqlName(schema, catalog.dialect)}.`, ...table !== undefined && { only: target } })?.text;
    return text && (table === undefined ? LAST_READ + text : text);
  }
  /** Quick Definition: the statements that make the object, in a popup below the row. A data source has none, and a schema says so. */
  async function definition(row) {
    const kind = kindOf(row); if (!kind || ['folder', 'group'].includes(kind)) return;
    const source = sourceOf(row), target = kind === 'source' ? undefined : targetOf(row), text = kind === 'source' ? '' : kind === 'schema' ? NO_TEXT : await keptText(row, target) ?? await treeObjects.definitionText(row);
    if (typeof text !== 'string') throw Error('There is no definition of this object.');
    await definitions.show({ source: source.name, name: String(row.label?.label ?? row.label), kind: target?.kind ?? kind, text, ...['object', 'part'].includes(kind) && { open: () => treeObjects.goToDdl(row) } }, true);
  }
  /** Show Source: the data of a table or of the table of a part, with the focus still in the tree; a schema opens the console. */
  async function showSource(row) {
    const kind = kindOf(row);
    if (kind === 'schema') return openConsole(sourceOf(row).id);
    if (!['object', 'part'].includes(kind) || treePlace(row).place === 'routine') return undefined;
    await treeObjects.editData(row);
    return database.revealDatabaseTreeItem?.(row);
  }
  async function newWindow(row) {
    const kind = kindOf(row), before = vscode.window.tabGroups.activeTabGroup?.activeTab;
    if (kind === 'schema') await openConsole(sourceOf(row).id); else if (['object', 'part'].includes(kind) && treePlace(row).place !== 'routine') await treeObjects.editData(row); else return;
    // A tab that was in front already stays there too.
    await execute(`workbench.action.${vscode.window.tabGroups.activeTabGroup?.activeTab === before ? 'copy' : 'move'}EditorToNewWindow`);
  }
  async function selectIn(row) {
    const kind = kindOf(row); if (!['source', 'schema', 'object', 'part'].includes(kind)) return;
    await chooseIn(execute, { ...['object', 'part'].includes(kind) && { structure: async () => { await treeObjects.goToDdl(row); await execute('rocketbrain.desktop.focusStructureToolWindow'); } },
      explorer: () => database.revealDatabaseTreeItem?.(row), navigation: () => execute('rocketbrain.desktop.focusNavigationBar') }, true);
  }
  /** Refactor This knows only Rename. A schema and a folder of objects have nothing. */
  async function refactorThis(row) {
    const kind = kindOf(row), rename = { folder: 'rocketbrain.connections.renameFolder', source: 'rocketbrain.connections.renameSelectedSource', object: 'rocketbrain.db.tree.rename', part: 'rocketbrain.db.tree.rename' }[kind]; if (!kind) return;
    const rows = rename ? [{ label: 'Rename…', key: 'Shift+F6' }] : [{ label: 'Nothing here', off: true }], chosen = await execute(CHOOSE, { title: 'Refactor This', row: true, middle: true, plain: !rename, rows });
    if (chosen === 0 && rename) await execute(rename);
  }
  async function properties(row) {
    const kind = kindOf(row); if (!kind || kind === 'folder') return undefined;
    return execute('rocketbrain.desktop.dataSourcesDialog', { selectedId: sourceOf(row).id });
  }
  const jump = row => ['folder', undefined].includes(kindOf(row)) ? undefined : execute('rocketbrain.db.files.pickSourceConsole', { profileId: sourceOf(row).id });
  const usageSettings = row => kindOf(row) === 'source' || ['schema', 'table', 'view', 'routine', 'column', 'foreignKey', 'index', 'trigger'].includes(treePlace(row)?.place) ? execute('rocketbrain.sql.findUsages.settings', row) : undefined;
  const marked = run => row => { const mark = ['source', 'schema', 'object', 'part'].includes(kindOf(row)) && bookmarkOf(row, sourceOf(row)); return mark && run({ databaseRow: mark }); };
  async function openBookmark({ source, sourceName, kind, schema, table, tableKind, name }) {
    if (!vscode.workspace.isTrusted) throw Error('Trust this workspace before using the database connection.');
    if (['schema', 'source'].includes(kind)) return openConsole(source);
    if (['procedure', 'function'].includes(kind)) return revealSource(source);
    const object = { schema, name: table ?? name, kind: table === undefined ? kind : tableKind ?? 'table' }, options = kind === 'column' ? { column: name } : {}, own = live()?.find(source);
    if (own) return live().openTable(own, object, undefined, options);
    if (!database.sources?.has(source)) throw Error(`${sourceName} is not among the data sources any more.`);
    // The tab connects its source, and says itself why that failed.
    return database.openMysqlObjectData(object, undefined, { ...options, sourceId: source });
  }

  const actions = { definition, showSource, newWindow, selectIn, refactorThis, properties, jump, usageSettings, bookmark: marked(row => execute('rocketbrain.bookmarks.toggleResource', row)), assignBookmark: marked(row => execute('rocketbrain.bookmarks.assignResource', row)) };
  const guard = run => async (...args) => { try { return await run(...args); } catch (error) { void vscode.window.showErrorMessage(error.message); return undefined; } };
  const register = (name, run) => vscode.commands.registerCommand(KEY + name, guard(run)), current = () => vscode.workspace.isTrusted ? database.selectedDatabaseExplorerItem?.() : undefined;
  const drops = [...Object.entries(actions).map(([name, run]) => register(name, given => { const row = given?.kind ? given : current(); return row && run(row); })),
    register('bookmarkWith', digit => { const row = /^[0-9]$/u.test(String(digit)) && current(); return row && marked(mark => execute('rocketbrain.bookmarks.setResource', mark, String(digit)))(row); }),
    register('openBookmark', row => validBookmark(row) && openBookmark(row))];
  return { dispose() { for (const drop of drops) drop.dispose(); } };
}

module.exports = { KEY, bookmarkOf, kindOf, registerTreeKeys };
