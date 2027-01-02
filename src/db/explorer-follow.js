'use strict';

// Two rows of Options of Database Explorer (docs/desktop-06010-tool-windows.md): Autoscroll from Editor keeps the row of what the editor in front shows chosen, and
// Show Query Console Toolbar takes the toolbar above consoles and SQL files away. DataGrip 2026.3 had the first off and the second on.

const { definitionObject } = require('./object-tab-names');
const { isSourceRow } = require('./row-source');

const KEY = 'rocketbrain.database.explorerOptions.v1', LATER = 300;
const FOLLOWS = 'rocketbrain.database.followsEditor', TOOLBAR = 'rocketbrain.database.showsConsoleToolbar', EDITOR = 'rocketbrain.database.isEditorOpen';
const TOGGLES = { follows: 'rocketbrain.database.toggleFollowEditor', toolbar: 'rocketbrain.database.toggleConsoleToolbar' };
const same = (a, b) => a !== undefined && b !== undefined && String(a).toLowerCase() === String(b).toLowerCase();

/** rows: those of explorer-rows.js. underCaret(): what the caret of an SQL text stands on, as Find Usages knows it (db/sql-usages-vscode.js). */
function registerExplorerFollow(vscode, { memory, database, rows, underCaret = async () => undefined, later = LATER }) {
  const kept = memory?.get(KEY), now = { follows: kept?.follows === true, toolbar: kept?.toolbar !== false }, execute = (id, ...args) => Promise.resolve(vscode.commands.executeCommand(id, ...args)).catch(() => {});
  let timer, turn = 0, isDisposed = false, isEditor;

  /** The row for what is in front. In a console the name at the caret comes first, and without one it is the data source. */
  async function target() {
    const document = vscode.window.activeTextEditor?.document;
    if (document?.languageId === 'sql' && database.frontTable?.() === undefined) {
      const { target: found, source } = await Promise.resolve(underCaret()).catch(() => undefined) ?? {};
      if (source?.id !== undefined && ['table', 'view', 'column'].includes(found?.kind)) {
        const row = await rows.object(source.id, { schema: found.schema, name: found.table ?? found.name, kind: (found.kind === 'column' ? found.tableKind : found.kind) === 'view' ? 'view' : 'table' }); if (row) return row;
      }
    }
    return rows.ofEditor();
  }
  /** Chooses that row. The focus stays where it is, and nothing is opened or connected for it. */
  async function choose() {
    if (isDisposed || !now.follows || vscode.workspace.isTrusted === false || !database.isDatabaseExplorerVisible?.()) return false;
    const mine = ++turn, row = await target(); if (mine !== turn || isDisposed || !now.follows || !row) return false;
    const chosen = database.selectedDatabaseExplorerItems?.() ?? []; if (chosen.length === 1 && chosen[0] === row) return true;
    // A data source stands for all that is below it: a row that is chosen there stays.
    if ((isSourceRow(row) || row.kind === 'ddl-source') && chosen.some(own => same(rows.idOf(own), rows.idOf(row)))) return true;
    return await database.revealDatabaseTreeItem?.(row, { focus: false }) === true;
  }
  const soon = () => { if (!now.follows || isDisposed) return; clearTimeout(timer); timer = setTimeout(() => void choose().catch(() => { /* The source went away meanwhile. */ }), later); };
  /** The row of the toolbar is there while an editor of a database is in front. */
  function look() {
    const uri = vscode.window.activeTextEditor?.document.uri ?? vscode.window.tabGroups?.activeTabGroup?.activeTab?.input?.uri;
    const is = vscode.window.activeTextEditor?.document.languageId === 'sql' || database.frontTable?.() !== undefined || definitionObject(uri) !== undefined;
    if (is !== isEditor) { isEditor = is; void execute('setContext', EDITOR, is); }
  }
  const changed = () => { look(); soon(); };
  async function toggle(name) {
    now[name] = !now[name]; await memory?.update(KEY, { ...now }); await execute('setContext', name === 'follows' ? FOLLOWS : TOOLBAR, now[name]);
    if (name === 'follows' && now.follows) { clearTimeout(timer); await choose(); }
    return now[name];
  }
  const said = reason => void vscode.window.showErrorMessage(`Database Explorer: ${reason.message}`);
  const subscriptions = [...Object.entries(TOGGLES).map(([name, id]) => vscode.commands.registerCommand(id, () => toggle(name).catch(said))),
    vscode.window.onDidChangeActiveTextEditor?.(changed), vscode.window.tabGroups?.onDidChangeTabs?.(changed), vscode.window.tabGroups?.onDidChangeTabGroups?.(changed),
    vscode.window.onDidChangeTextEditorSelection?.(({ textEditor }) => { if (textEditor.document.languageId === 'sql') soon(); }), database.onDidShowDatabaseExplorer?.(soon)].filter(Boolean);
  void execute('setContext', FOLLOWS, now.follows); void execute('setContext', TOOLBAR, now.toolbar); changed();
  return { choose, state: () => ({ ...now }), dispose() { isDisposed = true; clearTimeout(timer); for (const item of subscriptions) item.dispose(); } };
}

module.exports = { EDITOR, FOLLOWS, TOGGLES, TOOLBAR, registerExplorerFollow };
