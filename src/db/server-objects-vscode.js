'use strict';

// The commands of the rows of Server Objects in Database Explorer. These rows stand in no schema, so the commands for the objects of a schema do not take them.
// What is done with the data source itself goes to the command of its row. Nothing here connects a source, but for a new console or schema.

const { isSourceRow } = require('./row-source');
const { sourceIdOfRow } = require('./row-action');
const { serverPlace, upwards } = require('./tree-place');
const { accountName, createUser, userDefinition } = require('./server-objects');

const PREFIX = 'rocketbrain.db.server.';
/** What the menu of these rows has from the row of their data source. */
const OF_SOURCE = { newConsole: 'rocketbrain.db.explorer.newConsole', newSchema: 'rocketbrain.db.explorer.newSchema', selectSchema: 'rocketbrain.db.explorer.selectSchema', runScript: 'rocketbrain.sql.runScriptOnSource' };

function registerServerObjects(vscode, { database, objectSources, openConsole }) {
  const { sources } = database, execute = (id, ...values) => vscode.commands.executeCommand(id, ...values);
  function selected(item) {
    const row = item?.kind ? item : database.selectedDatabaseExplorerItem?.();
    if (!vscode.workspace.isTrusted) throw Error('Trust this workspace before using the database connection.');
    if (!serverPlace(row)) throw Error('Select a row of Server Objects in Database Explorer.');
    return row;
  }
  /** The chosen rows, or the one the command was called for where that is none of them. */
  function several(item, items, isFit, words) {
    const row = selected(item), chosen = items?.length ? items : database.selectedDatabaseExplorerItems?.() ?? [], rows = chosen.length > 1 && chosen.includes(row) ? chosen : [row];
    if (!rows.every(isFit)) throw Error(words);
    if (new Set(rows.map(own => sourceIdOfRow(sources, own))).size > 1) throw Error('Choose rows of one data source.');
    return rows;
  }
  const isUser = row => row.serverKind === 'user', dialectOf = id => (sources.peekHead(id) ?? sources.peek(id))?.dialect;
  const users = (item, items) => several(item, items, isUser, 'Select a user in Database Explorer.');
  /** The statement that makes a user has the name and the host only: what else the server keeps of him is not read. */
  const statements = rows => rows.map(row => createUser(row.serverObject, dialectOf(sourceIdOfRow(sources, row)))).join('\n');

  async function goToDdl(item) {
    const [row] = users(item, []), id = sourceIdOfRow(sources, row), { profile } = sources.record(id), { name, host } = row.serverObject;
    const read = async () => {
      if (!sources.peekServer(id).users.some(user => user.name === name && user.host === host)) throw Error(`${profile.name}: the user "${name}" is not there any more. Refresh Database Explorer.`);
      const dialect = dialectOf(id); return { ...userDefinition(row.serverObject, dialect), dialect };
    };
    return objectSources.openSourceDefinition({ key: `mysql-user:${id}`, object: { schema: 'Server Objects', name, host, kind: 'user' }, source: profile.name, sourceId: id, read, alive: () => sources.has(id),
      shown: () => sources.front()?.id === id, openData: async () => { throw Error('A user has no rows to show.'); } });
  }
  const actions = { goToDdl,
    copyReference: async (item, items) => vscode.env.clipboard.writeText(several(item, items, row => row.serverObject, 'Select a user or a collation in Database Explorer.')
      .map(row => isUser(row) ? accountName(row.serverObject, dialectOf(sourceIdOfRow(sources, row))) : row.serverObject.name).join('\n')),
    copyDdl: async (item, items) => vscode.env.clipboard.writeText(statements(users(item, items))),
    ddlToConsole: async (item, items) => { const rows = users(item, items); return openConsole(sourceIdOfRow(sources, rows[0]), statements(rows)); },
    ...Object.fromEntries(Object.entries(OF_SOURCE).map(([name, command]) => [name, async item => { const row = selected(item); sourceIdOfRow(sources, row); return execute(command, [...upwards(row)].find(isSourceRow)); }])) };
  const registered = Object.entries(actions).map(([name, run]) => vscode.commands.registerCommand(PREFIX + name, async (...values) => {
    try { return await run(...values); } catch (error) { void vscode.window.showErrorMessage(error.message); return undefined; }
  }));
  return { dispose() { for (const one of registered) one.dispose(); } };
}

module.exports = { registerServerObjects };
