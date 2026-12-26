'use strict';

const SHARED = new Set(['single-shared', 'shared-introspection']);

/**
 * The sessions of open MySQL and MariaDB tables. Each table has one of its own on the connection of its data source. That
 * connection stays as long as a table needs it, also after Database Explorer has gone on to another source.
 */
class MysqlTables {
  constructor() { this.users = new Map(); this.leaving = new Map(); this.sequence = 0; }

  /** Closes a connection: now, or with the last table that uses it. */
  async retire(db, close) {
    if (this.users.get(db)) this.leaving.set(db, close);
    else await close();
  }

  /** What LiveTables asks of a connection, for one table. */
  service(db) {
    const id = db.clientSessionId('table', 'live-table-' + ++this.sequence), shared = SHARED.has(db.getSessionControl());
    const own = (options = {}) => ({ ...options, sessionId: id });
    let open = true;
    this.users.set(db, (this.users.get(db) ?? 0) + 1);
    // A cancelled statement ends its connection. The next read makes another.
    const ready = async () => { if (db.getSessionState(id).needsReconnect) await db.reconnect(id); };
    return {
      async openSession() {
        const readOnly = Boolean(db.getSessionState('default').writeProtection?.connectionReadOnly);
        let before;
        try { before = db.getSessionState(id); } catch { /* A session of its own is new. */ }
        const state = await db.openSession(id, { readOnly: before?.readOnly ?? readOnly });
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
}

module.exports = { MysqlTables };
