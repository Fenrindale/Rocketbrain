'use strict';

const UNSAVED = 'unsaved:front';

/**
 * `sources` of db/mysql-sources.js, or what takes its place for a workbench that has none, as the stand-ins of the tests: the source in front only,
 * over the connection the workbench has. There is no `refresh`, so nothing is read ahead, and the server is asked for what is shown.
 * `connect(id)` brings a saved source to the front.
 */
function sourcesOf(database, connect = async () => {}) {
  if (database.sources) return database.sources;
  const nothing = async () => undefined;
  const front = () => {
    const live = database.liveCatalogIdentity?.(), profile = database.activeConnectionProfile?.() ?? undefined;
    if (live === null) return undefined;
    return { id: profile?.id ?? UNSAVED, profile, key: live?.connection, tableLayoutConnection: live?.connection, db: true, epoch: live?.epoch, database: live?.database };
  };
  const record = id => {
    const own = front();
    if (own?.id !== id) throw Object.assign(Error('Connect this data source first.'), { code: 'ROCKETBRAIN_CANCELLED' });
    return own;
  };
  return { front, record, has: id => id !== undefined && front()?.id === id,
    identity(id) { const { connection, epoch, database: schema } = database.liveCatalogIdentity(); return { sourceId: record(id).id, connection, epoch, database: schema }; },
    async connect(id, { quiet = false } = {}) { if (!quiet && front()?.id !== id) await connect(id); return record(id); },
    async lend(id, work) { record(id); return database.withDatabaseAdmin(({ db, epoch, guard }) => work({ db, record: { ...front(), epoch }, guard })); },
    head: nothing, load: nothing, peek: () => undefined, staleReason: () => undefined, setShown: nothing,
    onDidChange: listener => database.onDidChangeDatabase(() => listener({ kind: 'connected' })) };
}

module.exports = { sourcesOf };
