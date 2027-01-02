'use strict';

const { treePlace, placeValue, guardMark, serverPlace, namePlace, nameValue, virtualValue } = require('./tree-place');

// How often a row that is away is looked for: ten times a second for three seconds, then twice a second for half a minute.
const SETTLED = 10, HELD = 30, ROUNDS = 84;

/** What is chosen in Database Explorer: the context keys of its toolbar and menus, and the commands of the keys that act on the chosen table. */
function registerExplorerSelection(context, vscode, { state, sources, view, schemaTree, databaseTreeSelectionEvents, command }) {
  /** The chosen table or view. One of a saved data source counts in every schema and without a connection, as the tab of its rows connects by itself. */
  function selectedTable() {
    const item = view.activeItem;
    if (!view.visible || item?.kind !== 'table' || state.disposed) return undefined;
    if (item.sourceId !== undefined) return vscode.workspace.isTrusted && sources?.has(item.sourceId) ? item : undefined;
    return state.mysql && !state.switching && !state.offlineMetadata && state.schema.includes(item.table) ? item : undefined;
  }
  function selectedJdbcObject() {
    const item = view.activeItem;
    if (view.visible && item?.kind === 'jdbc-object' &&
        ['rocketbrain.jdbcObjectTable', 'rocketbrain.jdbcObjectView'].includes(item.contextValue)) return item;
  }
  function publishTableSelection() {
    void vscode.commands.executeCommand('setContext', 'rocketbrain.databaseTableSelected', Boolean(selectedTable()));
    void vscode.commands.executeCommand('setContext', 'rocketbrain.databaseObjectDataSelected',
      Boolean(selectedTable() || selectedJdbcObject() || view.visible && view.activeItem?.objectTarget));
    // The toolbar's Refresh needs a selected row, its Edit Data and DDL one that is or belongs to an object.
    const row = view.visible ? view.activeItem : undefined;
    void vscode.commands.executeCommand('setContext', 'rocketbrain.databaseRowSelected', Boolean(row?.kind && row.kind !== 'group'));
    const place = treePlace(row), value = place ? placeValue(place).replace('rocketbrain.tree.', '') : serverPlace(row) ?? nameValue(row && namePlace(row))?.replace('rocketbrain.names.', 'names-') ?? virtualValue(row)?.replace('rocketbrain.virtual.', 'virtual-') ?? '';
    void vscode.commands.executeCommand('setContext', 'rocketbrain.databaseTreePlace', value && value + guardMark(row, schemaTree.isReadOnlySource) + (schemaTree.virtualMark?.(row) ?? ''));
    void vscode.commands.executeCommand('setContext', 'rocketbrain.databaseTreeSeveral', view.visible && (view.selection?.length ?? 0) > 1);
    // File > New after Database Explorer: a folder of data sources, a data source, a DDL data source, which has no console, or a row below one.
    void vscode.commands.executeCommand('setContext', 'rocketbrain.databaseTreeRow', !row?.kind ? '' : row.kind === 'source-folder' && typeof row.folderPath === 'string' && row.folderPath ? 'folder'
      : row.kind === 'profile' || /-profile$/u.test(row.kind) ? 'source' : row.kind === 'ddl-source' ? 'ddl' : row.kind === 'group' ? '' : 'other');
    databaseTreeSelectionEvents.fire();
  }
  // A refresh forgets the selected row until the view has asked for the rows again, and nobody says when it has. A row that was chosen before is looked for until it is
  // back, for half a minute at most: the toolbar would stay off beside a row that looks chosen, and a click on it changes nothing. It may be gone for good. The same goes for
  // a row that is clicked meanwhile: the view says that no row is chosen then, as it does when none is. What the row allowed stays for three seconds after a refresh and for one
  // where none is known of, and a key that is pressed waits for the row (rowBack).
  let selectionTimer, isLooking = false, isChosen = Boolean(view.activeItem), isMissed = false, told;
  const publish = () => { told = view.activeItem; isMissed = false; publishTableSelection(); };
  const look = round => {
    clearTimeout(selectionTimer); isLooking = true;
    selectionTimer = setTimeout(() => {
      const row = view.activeItem; if (row ? row !== told || isMissed : round === HELD || round === ROUNDS || !isChosen && round === SETTLED) publish();
      if (round < SETTLED || isChosen && !row && round < ROUNDS) look(round + 1); else { isLooking = false; isChosen &&= Boolean(row); }
    }, round <= HELD ? 100 : 500); selectionTimer.unref?.();
  };
  const changed = () => { isChosen = true; if (view.activeItem) publish(); else look(isLooking ? 0 : HELD - SETTLED); };
  context.subscriptions.push(view, view.onDidChangeActiveItem(changed), ...view.onDidChangeSelection ? [view.onDidChangeSelection(changed)] : [], view.onDidChangeVisibility(publish),
    schemaTree.onDidChangeTreeData(() => { isChosen ||= Boolean(view.activeItem); if (!isChosen || view.activeItem) publish(); look(0); }),
    { dispose: () => clearTimeout(selectionTimer) });
  command('rocketbrain.openSelectedTable', () => {
    const item = selectedTable();
    if (item && vscode.workspace.isTrusted) return vscode.commands.executeCommand('rocketbrain.openTable', item);
    const jdbc = selectedJdbcObject();
    if (jdbc && vscode.workspace.isTrusted) return vscode.commands.executeCommand('rocketbrain.jdbc.openObjectData', jdbc);
  });
  command('rocketbrain.generateSelectedTableDdl', () => {
    const item = selectedTable();
    if (item && vscode.workspace.isTrusted) return vscode.commands.executeCommand('rocketbrain.db.sqlGenerator', item);
  });
  publish();
  const isAway = () => isLooking && isChosen && view.visible && !view.activeItem;
  return {
    /** Whether the chosen row is away for a moment. Who tells what it allows does not do it then, and is called when the row is back, also where it is the same one. */
    isAway() { const away = isAway(); isMissed ||= away; return away; },
    /** Undefined, or a promise that ends when the chosen row is back after a refresh, or does not come. */
    rowBack(wait = 3000) {
      if (!isAway()) return undefined;
      return new Promise(resolve => { const end = Date.now() + wait, again = () => { if (!isAway() || Date.now() >= end) resolve(); else setTimeout(again, 50); }; again(); });
    }
  };
}

module.exports = { registerExplorerSelection };
