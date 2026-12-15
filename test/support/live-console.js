'use strict';

const { LiveConsoleService } = require('../../src/db/live/console-service');
const { createJdbcSources } = require('../../src/db/live/jdbc-source');

/** Runs one statement in a query console of an opened data source, with the driver process the console would have. */
async function consoleQuery(adapter, engine, opened, sql, { javaHome, dialect = engine } = {}) {
  const sources = createJdbcSources({ getJavaHome: () => javaHome });
  const service = new LiveConsoleService(sources.source({ engine, dialect, ...adapter.consoleRoute({ id: opened.profileId, revision: opened.revision }) }));
  try {
    await service.openSession('console', { readOnly: false });
    return await service.query(sql, { sessionId: 'console' });
  } finally { await service.dispose(); await sources.dispose(); }
}

module.exports = { consoleQuery };
