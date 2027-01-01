'use strict';

// The commands of the routines, sequences, types and the like that a driver only names (namePlace in src/db/tree-place.js) and of their folders. Nothing but the name and the kind of these is
// known, so the commands for the objects of a schema do not take them. For their definitions, Drop and Rename the server is asked (src/db/stored-rows-vscode.js). Nothing else here connects
// a source, but for a new console.

const { isSourceRow } = require('./row-source');
const { namePlace, treePlace, upwards } = require('./tree-place');
const { isStored } = require('./stored-rows-vscode');

const PREFIX = 'rocketbrain.db.names.';
/** What the menu of these rows has from the row of their data source. */
const NONE = 'Select a routine, a sequence or a type in Database Explorer.';
const OF_SOURCE = { newConsole: 'rocketbrain.db.explorer.newConsole', runScript: 'rocketbrain.sql.runScriptOnSource' };

/** `namesOf(row)`: how the data source of a row writes names (src/db/tree-objects.js). `treeObjects`: what works on the rows of the objects beside them. */
function registerNameRows(vscode, { database, namesOf, treeObjects }) {
  function selected(item) {
    const row = item?.kind ? item : database.selectedDatabaseExplorerItem?.();
    if (!vscode.workspace.isTrusted) throw Error('Trust this workspace before using the database connection.');
    if (!namePlace(row)) throw Error(NONE);
    return row;
  }
  function referenceOf(row) {
    if (!['source-name', 'source-element'].includes(row.kind)) throw Error(NONE);
    const { label } = namesOf(row), schema = [...upwards(row)].find(at => at.kind === 'source-schema'), name = schema?.schemaName ?? schema?.label?.label ?? schema?.label;
    // A rule belongs to a table.
    const table = row.kind === 'source-element' ? row.owner ?? [...upwards(row)].find(at => at.objectTarget)?.objectTarget.object.name : undefined;
    return [name, table, row.element.name].filter(Boolean).map(label).join('.');
  }
  const several = (row, items) => { const chosen = items?.length ? items : database.selectedDatabaseExplorerItems?.() ?? []; return chosen.length > 1 && chosen.includes(row) ? chosen : [row]; };
  /** The chosen rows, among which tables and views can be. */
  function chosenOf(row, items) {
    const rows = several(row, items);
    if (!isStored(row) || !rows.every(one => isStored(one) || treePlace(one))) throw Error('Rocketbrain does not write the definitions of these objects for this engine.');
    if (new Set(rows.map(one => [...upwards(one)].find(isSourceRow))).size > 1) throw Error('Select objects of one data source.');
    return rows;
  }
  /** The definitions of the chosen rows. Those of the rows without a table are read together. */
  async function definitionsOf(row, items) {
    const rows = chosenOf(row, items);
    const named = rows.filter(isStored), texts = []; for (const one of rows) if (!isStored(one)) texts.push(await treeObjects.definitionText(one)); texts.push(await treeObjects.stored.textOf(named));
    const text = texts.join(''); if (!text) throw Error('There is nothing here to generate a definition of.'); return text;
  }
  const actions = {
    goToDdl: async item => {
      const row = selected(item); chosenOf(row, [row]);
      return treeObjects.stored.goTo(row);
    },
    drop: async (item, items) => { const row = selected(item); return treeObjects.stored.drop(chosenOf(row, items)); },
    rename: async item => { const row = selected(item); chosenOf(row, [row]); return treeObjects.stored.rename(row); },
    // src/db/sql-usages-vscode.js looks for the calls of a routine.
    findUsages: async item => vscode.commands.executeCommand('rocketbrain.sql.findUsages', selected(item)), showUsages: async item => vscode.commands.executeCommand('rocketbrain.sql.showUsages', selected(item)),
    copyDdl: async (item, items) => treeObjects.stored.copy(await definitionsOf(selected(item), items)),
    ddlToConsole: async (item, items) => { const row = selected(item); return treeObjects.stored.toConsole(row, await definitionsOf(row, items)); },
    copyReference: async (item, items) => {
      const row = selected(item), rows = several(row, items);
      await vscode.env.clipboard.writeText(rows.map(one => referenceOf(selected(one))).join('\n'));
    },
    ...Object.fromEntries(Object.entries(OF_SOURCE).map(([name, command]) => [name, async item => vscode.commands.executeCommand(command, [...upwards(selected(item))].find(isSourceRow))]))
  };
  const registered = Object.entries(actions).map(([name, run]) => vscode.commands.registerCommand(PREFIX + name, async (...values) => {
    try { return await run(...values); } catch (error) { if (/_CANCELLED$/u.test(error.code ?? '')) return { state: 'cancelled' }; void vscode.window.showErrorMessage(error.message); return undefined; }
  }));
  return { dispose() { for (const one of registered) one.dispose(); } };
}

module.exports = { registerNameRows };
