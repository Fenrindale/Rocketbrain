'use strict';

// The central Data Sources dialog routes all named providers through this map.
// A missing adapter stays unavailable; it is never silently treated as MySQL.
function createDataSourceAdapterRegistry(manager, adapters) {
  const routes = new Map(Object.entries(adapters).filter(([, adapter]) => Boolean(adapter)));
  const get = engine => routes.get(engine) || (['mysql', 'mariadb', 'mysql-family'].includes(engine) ? manager : null);
  return Object.freeze({
    get,
    has: engine => Boolean(get(engine)),
    dedicated: engine => routes.has(engine),
    savedRows(isTrusted) {
      const rows = manager.list();
      if (!isTrusted()) return rows;
      for (const adapter of new Set(routes.values())) rows.push(...adapter.list());
      return rows;
    }
  });
}

module.exports = { createDataSourceAdapterRegistry };
