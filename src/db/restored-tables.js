'use strict';

// The data tabs of the window before (docs/desktop-04980-kept-tree.md). Code OSS brings a tab back when it is shown for the first time and hands over what its page kept: which table
// it is of. The one that was in front reads its rows by itself. Each other one waits for Load Data, also when it is chosen later, and connects nothing until then.

/** The panel type of a data tab that comes back. Those of other engines have the type before this one and end with their window. */
const VIEW = 'rocketbrain.savedTableData';
const isName = value => typeof value === 'string' && value !== '' && value.length <= 256;

/** The table a page kept, as { sourceId, schema, name, kind }, or undefined for anything else. */
function tableOf(state) {
  const { sourceId, schema, name, kind } = state?.table ?? {};
  return [sourceId, schema, name].every(isName) && (kind === undefined || isName(kind)) ? { sourceId, schema, name, kind } : undefined;
}

/** Brings the data tabs back. `database` is the workbench with its `sources` and openMysqlObjectData; the saved data sources are known by now. */
function registerRestoredTables(vscode, { database }) {
  const { window, workspace } = vscode, tab = window.tabGroups?.activeTabGroup?.activeTab, trusts = new Set();
  // Nothing but its name tells a tab that is not shown yet from another one.
  let front = tab?.input?.viewType?.endsWith(VIEW) ? tab.label : undefined, isDisposed = false;
  const trusted = () => workspace.isTrusted ? undefined : new Promise(resolve => {
    const listening = workspace.onDidGrantWorkspaceTrust(() => { listening.dispose(); trusts.delete(listening); resolve(); }); trusts.add(listening);
  });
  async function restore(panel, state) {
    const isFront = panel.active && panel.title === front, table = tableOf(state); let isGone = false;
    if (panel.active) front = undefined;
    const closing = panel.onDidDispose(() => { isGone = true; });
    await trusted();
    closing.dispose(); if (isGone || isDisposed) return;
    // The data source may have been removed, by another window or in its file.
    if (!table || !database.sources.has(table.sourceId)) { panel.dispose(); return; }
    const { sourceId, ...object } = table;
    await database.openMysqlObjectData(object, undefined, { sourceId, quiet: true, tab: { panel, waits: !isFront } });
  }
  const serializer = window.registerWebviewPanelSerializer(VIEW, {
    // The tab is there as soon as it was handed over: Code OSS does not wait for its rows.
    async deserializeWebviewPanel(panel, state) {
      void restore(panel, state).catch(error => { panel.dispose(); void window.showErrorMessage(`Rocketbrain: ${error.message}`); });
    }
  });
  return { dispose() { isDisposed = true; for (const listening of trusts) listening.dispose(); serializer.dispose(); } };
}

module.exports = { registerRestoredTables, tableOf, VIEW };
