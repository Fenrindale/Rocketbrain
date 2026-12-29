'use strict';

// The identity observed over the connection that read this schema. A source's
// list of schemas can be older, or have been written by another window.
const { createHash } = require('node:crypto');
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const serverOf = (dialect, server) => digest(['rocketbrain-server', dialect, String(server)]);
const origins = new WeakMap(), inspected = new WeakMap();
const originOf = catalog => origins.get(catalog);
const hasRetainedObjects = catalog => inspected.has(catalog);
const isRetainedTable = (catalog, name) => inspected.get(catalog)?.has(name) === false;

// A read of selected tables says nothing about other tables, even if the
// returned structure is identical. This set lasts only for the current login.
function rememberOrigin(catalog, origin, refreshed, previous) {
  if (origin) origins.set(catalog, origin);
  if (refreshed) {
    const names = new Set(inspected.get(previous));
    for (const name of refreshed) names.add(name);
    inspected.set(catalog, names);
  }
}

// Neither the server identifier nor the effective account and role go to disk.
// Servers without an id or role support can still do full reads as usual.
async function observeOrigin(query, catalog) {
  const { dialect, database, serverVersion, sqlMode, tableNameCaseSensitive } = catalog;
  if (!['mysql', 'mariadb'].includes(dialect) || typeof serverVersion !== 'string' || !Array.isArray(sqlMode)) return;
  const variable = dialect === 'mysql' ? '@@server_uuid' : '@@server_uid';
  const { rows } = await query(`SELECT ${variable}, CURRENT_USER(), CURRENT_ROLE(), VERSION(), @@SESSION.sql_mode, @@lower_case_table_names`, []);
  const [[id, user, role, version, mode, folding] = []] = rows;
  if (rows.length !== 1 || typeof id !== 'string' || !id.trim() || id.length > 256 ||
      typeof user !== 'string' || !user || user.length > 1024 || !(role === null || typeof role === 'string') ||
      version !== serverVersion || typeof mode !== 'string' || JSON.stringify(mode.split(',').filter(Boolean)) !== JSON.stringify(sqlMode) ||
      ![0, 1, 2, '0', '1', '2'].includes(folding) || (Number(folding) === 0) !== tableNameCaseSensitive) return;
  const server = serverOf(dialect, id);
  return { server, stamp: digest(['rocketbrain-catalog', server, user, role, database, version, mode, Number(folding)]) };
}

function canReuse(catalog, schema) {
  if (!originOf(catalog) || catalog.database !== schema || catalog.scope !== 'database' || catalog.visibility !== 'current-account' ||
      catalog.complete !== true || catalog.semanticContextObserved !== true || !Number.isFinite(Date.parse(catalog.loadedAt)) ||
      catalog.refresh?.staleObjects?.length || ![catalog.tables, catalog.views, catalog.triggers, catalog.routines, catalog.warnings].every(Array.isArray)) return false;
  const areas = ['tables', 'columns', 'indexes', 'foreignKeys', 'checks', 'triggers', 'routines'];
  if (!areas.every(key => catalog.coverage?.[key] === 'loaded' && (!catalog.refresh || catalog.refresh.stableCoverage?.[key] === 'loaded'))) return false;
  const names = new Set();
  for (const group of ['tables', 'views']) for (const object of catalog[group]) {
    if (object?.kind !== (group === 'tables' ? 'table' : 'view') || !object.name || names.has(object.name) ||
        ![object.columns, object.indexes, object.foreignKeys, object.checks].every(Array.isArray)) return false;
    names.add(object.name);
  }
  return true;
}

module.exports = { serverOf, originOf, observeOrigin, rememberOrigin, hasRetainedObjects, isRetainedTable, canReuse };
