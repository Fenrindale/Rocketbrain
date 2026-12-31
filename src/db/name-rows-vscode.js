'use strict';

// The commands of the routines, sequences and types that a driver only names (namePlace in src/db/tree-place.js) and of their folders. Nothing but the name and the kind of these is
// known, so the commands for the objects of a schema do not take them. Nothing here connects a source, but for a new console.

const { isSourceRow } = require('./row-source');
const { namePlace, upwards } = require('./tree-place');

const PREFIX = 'rocketbrain.db.names.';
/** What the menu of these rows has from the row of their data source. */
const OF_SOURCE = { newConsole: 'rocketbrain.db.explorer.newConsole', runScript: 'rocketbrain.sql.runScriptOnSource' };

/** `namesOf(row)`: how the data source of a row writes names (src/db/tree-objects.js). */
function registerNameRows(vscode, { database, namesOf }) {
  function selected(item) {
    const row = item?.kind ? item : database.selectedDatabaseExplorerItem?.();
    if (!vscode.workspace.isTrusted) throw Error('Trust this workspace before using the database connection.');
    if (!namePlace(row)) throw Error('Select a routine, a sequence or a type in Database Explorer.');
    return row;
  }
  function referenceOf(row) {
    if (row.kind !== 'source-name') throw Error('Select a routine, a sequence or a type in Database Explorer.');
    const { label } = namesOf(row), schema = [...upwards(row)].find(at => at.kind === 'source-schema'), name = schema?.schemaName ?? schema?.label?.label ?? schema?.label;
    return [name, row.element.name].filter(Boolean).map(label).join('.');
  }
  const actions = {
    copyReference: async (item, items) => {
      const row = selected(item), chosen = items?.length ? items : database.selectedDatabaseExplorerItems?.() ?? [], rows = chosen.length > 1 && chosen.includes(row) ? chosen : [row];
      await vscode.env.clipboard.writeText(rows.map(one => referenceOf(selected(one))).join('\n'));
    },
    ...Object.fromEntries(Object.entries(OF_SOURCE).map(([name, command]) => [name, async item => vscode.commands.executeCommand(command, [...upwards(selected(item))].find(isSourceRow))]))
  };
  const registered = Object.entries(actions).map(([name, run]) => vscode.commands.registerCommand(PREFIX + name, async (...values) => {
    try { return await run(...values); } catch (error) { void vscode.window.showErrorMessage(error.message); return undefined; }
  }));
  return { dispose() { for (const one of registered) one.dispose(); } };
}

module.exports = { registerNameRows };
