'use strict';

const { treePlace, placeValue } = require('./tree-place');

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
    const place = treePlace(row);
    void vscode.commands.executeCommand('setContext', 'rocketbrain.databaseTreePlace', place ? placeValue(place).replace('rocketbrain.tree.', '') : '');
    void vscode.commands.executeCommand('setContext', 'rocketbrain.databaseTreeSeveral', view.visible && (view.selection?.length ?? 0) > 1);
    // File > New after Database Explorer: a folder of data sources, a data source, or a row below one.
    void vscode.commands.executeCommand('setContext', 'rocketbrain.databaseTreeRow', !row?.kind ? '' : row.kind === 'source-folder' && typeof row.folderPath === 'string' && row.folderPath ? 'folder'
      : row.kind === 'profile' || /-profile$/u.test(row.kind) ? 'source' : row.kind === 'group' ? '' : 'other');
    databaseTreeSelectionEvents.fire();
  }
  // A refresh forgets the selected row until the view has asked for the rows again.
  let selectionTimer;
  context.subscriptions.push(view, view.onDidChangeActiveItem(publishTableSelection), ...view.onDidChangeSelection ? [view.onDidChangeSelection(publishTableSelection)] : [], view.onDidChangeVisibility(publishTableSelection),
    schemaTree.onDidChangeTreeData(() => { publishTableSelection(); clearTimeout(selectionTimer); selectionTimer = setTimeout(publishTableSelection, 500); selectionTimer.unref?.(); }),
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
  publishTableSelection();
}

module.exports = { registerExplorerSelection };
