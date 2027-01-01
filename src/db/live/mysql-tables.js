'use strict';

const SHARED = new Set(['single-shared', 'shared-introspection']);
// What a table asks of its connection once it has one.
const PASSED = ['query', 'readRows', 'gridTable', 'gridLinks', 'submitRows', 'getSessionState', 'setAutocommit', 'commit', 'rollback', 'setConsoleSchema'];
const cancelled = text => Object.assign(Error(text), { code: 'ROCKETBRAIN_CANCELLED' }), closed = () => cancelled('This table is closed. Open it again.');

/**
 * The sessions of open MySQL and MariaDB tables. Each table has one of its own on the connection of its data source. That
 * connection stays as long as a table needs it, also after Database Explorer has gone on to another source.
 */
class MysqlTables {
  constructor() { this.users = new Map(); this.leaving = new Map(); this.sequence = 0; }

  isUsed(db) { return this.users.has(db); }
  /** Closes a connection: now, or with the last table that uses it. */
  async retire(db, close) {
    if (this.users.get(db)) this.leaving.set(db, close);
    else await close();
  }

  /** What LiveTables asks of a connection, for one table. `needsSchema`: a bare name need not mean the table of the tab, as consoles of the data
   * source work in the same session and may take it to another schema, or as the data source has no default schema. */
  service(db) {
    const id = db.clientSessionId('table', 'live-table-' + ++this.sequence), shared = SHARED.has(db.getSessionControl());
    const own = (options = {}) => ({ ...options, sessionId: id });
    let open = true, hasSchema = false, place;
    this.users.set(db, (this.users.get(db) ?? 0) + 1);
    // A cancelled statement ends its connection. The next read makes another.
    const ready = async () => {
      if (!db.getSessionState(id).needsReconnect) return;
      await db.reconnect(id); if (place === undefined) return;
      // The query of a virtual view goes on in its schema. A new connection begins in that of the data source.
      const { database, connectionId } = db.getSessionState(id); if (database !== place) await db.setConsoleSchema(place, own({ expectedConnectionId: connectionId, expectedDatabase: database ?? '' }));
    };
    return {
      get needsSchema() { return shared || !hasSchema; },
      // Another schema would be one for the consoles of the source as well.
      isShared: shared, setConsoleSchema: async (schema, options) => { const state = await db.setConsoleSchema(schema, own({ ...options, expectedDatabase: options.expectedDatabase ?? '' })); place = schema; return state; },
      async openSession() {
        const readOnly = Boolean(db.getSessionState('default').writeProtection?.connectionReadOnly);
        let before;
        try { before = db.getSessionState(id); } catch { /* A session of its own is new. */ }
        const state = await db.openSession(id, { readOnly: before?.readOnly ?? readOnly }); hasSchema = Boolean(state.database);
        return state.readOnly === readOnly || state.inTransaction ? state : db.setReadOnly(readOnly, own());
      },
      async query(sql, options) { await ready(); return db.query(sql, own({ ...options, ...db.consoleQueryLimits, maxRows: Math.min(options.maxRows, db.mostRows ?? 5000), direct: true })); },
      async readRows(sql, options, each) { await ready(); return db.readRows(sql, own(options), each); },
      gridTable: source => db.gridTable(source, id),
      gridLinks: source => db.gridLinks(source),
      submitRows: (statements, options) => db.submitRows(statements, own(options)),
      getSessionState: () => db.getSessionState(id),
      setAutocommit: async (on, options) => { await ready(); return db.setAutocommit(on, own(options)); },
      commit: options => db.commit(own(options)),
      rollback: options => db.rollback(own(options)),
      cancel: () => db.cancel(id),
      dispose: async () => {
        if (!open) return;
        open = false;
        const left = this.users.get(db) - 1, close = this.leaving.get(db);
        if (left) this.users.set(db, left); else this.users.delete(db);
        if (!shared) await Promise.resolve(db.closeSession(id)).catch(() => {});
        if (!left && close) { this.leaving.delete(db); await close(); }
      }
    };
  }

  /**
   * The same for a table whose data source is not connected yet: openSession() connects it by `connect(signal)`, which gives the connection. The tab is there meanwhile. Closing
   * it, or cancelling, ends the waiting at once and tells `signal`, and a connection that comes all the same is not used. After a failure the next openSession() connects anew.
   * `isLate` says that cancel() works before there is a session.
   */
  later(connect) {
    let inner, waiting, isClosed = false;
    const now = () => { if (!inner) throw Error('This table is not connected to its data source yet.'); return inner; };
    const drop = () => { const left = inner; inner = undefined; return left?.dispose(); };
    return {
      isLate: true, get needsSchema() { return inner?.needsSchema; }, get isShared() { return inner?.isShared; }, ...Object.fromEntries(PASSED.map(name => [name, (...given) => now()[name](...given)])),
      openSession: async () => {
        if (isClosed) throw closed();
        if (inner) return inner.openSession();
        const own = waiting = new AbortController(), { promise: ended, reject } = Promise.withResolvers();
        ended.catch(() => {}); own.signal.addEventListener('abort', () => reject(own.signal.reason), { once: true });
        try {
          const db = await Promise.race([connect(own.signal), ended]);
          // Both may have come at once.
          own.signal.throwIfAborted();
          inner = this.service(db);
          return await Promise.race([inner.openSession(), ended]);
        } catch (error) { void Promise.resolve(drop()).catch(() => {}); throw error; }
        finally { if (waiting === own) waiting = undefined; }
      },
      cancel: () => { if (!waiting) return inner?.cancel() ?? false; waiting.abort(cancelled('The connection was cancelled.')); return true; },
      dispose: async () => { isClosed = true; waiting?.abort(closed()); await drop(); }
    };
  }
}

module.exports = { MysqlTables };
