'use strict';

// The data source a row of Database Explorer belongs to. An action of a row asks here before it takes anything from the connection: the row may
// belong to another MySQL or MariaDB source than the connected one, and the tables may have the same names there.

const { upwards } = require('./tree-place');

const SOURCE = /^(?:[a-z\d]+-)*profile$/u;
/** Whether a row is that of a data source: of kind 'profile', or with its engine before that, as in 'h2-profile'. */
const isSourceRow = row => SOURCE.test(row?.kind ?? '');

/**
 * { id, name, row } of the data source above a row; nothing for a row that stands above the sources, such as a folder of them. The rows of a
 * catalog name their source themselves too, for a connection that has no row of its own. A connection that was never saved has no id.
 */
function rowSource(row) {
  const rows = [...upwards(row)], top = rows.find(at => isSourceRow(at) || ['database', 'ddl-source'].includes(at.kind));
  const id = rows.map(at => at.sourceId ?? at.profileId ?? at.catalogProfileId).find(Boolean), label = top?.kind === 'database' ? undefined : top?.label;
  return top || id ? { id, name: typeof label === 'string' ? label : label?.label, row: top } : undefined;
}

const notConnected = name => Error(`${name || 'This data source'} is not connected in Database Explorer. Connect it there first.`);

/** Whether `id` is the data source Database Explorer is connected to. */
function isConnectedSource(database, id) {
  const profile = database.activeConnectionProfile?.();
  return Boolean(profile) && String(profile.id ?? '').toLowerCase() === String(id ?? '').toLowerCase();
}
/** The profile of a source, or an error with its name where Database Explorer is connected to another one or to none. */
function connectedProfile(database, { id, name } = {}) {
  if (!isConnectedSource(database, id)) throw notConnected(name);
  return database.activeConnectionProfile();
}

module.exports = { connectedProfile, isConnectedSource, isSourceRow, notConnected, rowSource };
