'use strict';

const { ROW_COMMANDS } = require('./live-row');
const { upwards } = require('./tree-place');

/**
 * A command of a module that asks for what it needs when it comes without a row, as from the command palette: `adapt` of db/live-row.js for a row, with the kind the command has in
 * ROW_COMMANDS, and the action itself without one. A workbench that has no such rows, as the stand-ins of some tests, hands on what it got.
 */
function rowAction(database, id, action) {
  const kind = ROW_COMMANDS[id]; if (!kind) throw Error(`${id} has no kind in ROW_COMMANDS (db/live-row.js).`);
  return (row, ...more) => row === undefined || !database.liveRows ? action(row, ...more) : database.liveRows.adapt(kind, action)(row, ...more);
}

/** The id a row of a MySQL or MariaDB source names, or undefined: that of a source row, too. */
const namedSource = row => { for (const at of upwards(row)) { const id = at.catalogProfileId ?? at.sourceId ?? at.profileId; if (id !== undefined) return id; } return undefined; };
/** The id of the source of a row, for an action that gets its row as it is (kind `kept`). A row that was read from another server than its source leads to by now is refused, and so is one of a source nobody knows. */
function sourceIdOfRow(sources, row) {
  const rows = [...upwards(row)], record = sources.record(namedSource(row));
  const own = rows.find(at => at.catalogConnection !== undefined)?.catalogConnection;
  if (own !== undefined && ![record.key, record.tableLayoutConnection].includes(own)) throw Error('The settings of this data source were changed since this row was read. Refresh the data source in Database Explorer first.');
  return record.id;
}

module.exports = { namedSource, rowAction, sourceIdOfRow };
