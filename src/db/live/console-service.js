'use strict';

const { driverText, unfilteredChange, countRows } = require('../sql-lexis');
const { runsAgain } = require('../run-again');
const { typeText } = require('../column-type');
const { kindOf, writable } = require('../grid-statements');
const { failure } = require('./process-lines');
const { withColumns } = require('../named-columns');

// java.sql.Types that a grid puts to the right.
const NUMERIC = new Set([-7, -6, -5, 2, 3, 4, 5, 6, 7, 8]);
const fail = failure;
// The names of all tables of a schema are read, up to a number that no schema is expected to have. Of the columns so many come with them; those of
// the other tables are read when a statement names the table (named-columns.js). With more tables than TABLES_AHEAD all columns wait for that:
// a driver may gather those of every table before it gives the first.
const MOST_TABLES = 500000, TABLES_AHEAD = 10000, COLUMNS_AHEAD = 50000, MOST_COLUMNS = 1000000;
let connectionNumber = 0;
/** The names of the columns of an answer and what a grid knows of them. */
const gridHead = ({ columns }) => ({ columns: columns.map(column => column.name),
  fields: columns.map(column => ({ name: column.name, schema: column.schema, table: column.table, originalTable: column.table, originalName: column.column || column.name, ...(column.jdbcType !== undefined && { jdbcType: column.jdbcType }),
    type: typeText(column), numeric: column.numeric === true || NUMERIC.has(column.jdbcType) || column.jdbcType === undefined && /int|real|double|float|numeric|decimal/iu.test(column.typeName) })) });
/** A column of a table as completion, inspections and diagrams read it; `at` is how many stand before it. */
const columnOf = (column, at) => ({ name: column.name, type: typeText(column), primaryKey: column.primaryKey === true, nullable: column.nullable !== false, defaultValue: column.defaultValue, extra: '', comment: '', ordinal: at + 1 });

/**
 * The consoles of one data source whose engine is not MySQL or MariaDB. It answers what the console path asks of MysqlService,
 * over a connection of jdbc-process.js or sqlite-connection.js for each console.
 *
 * `source`: { engine, dialect, label, switches: 'schema' | 'catalog' | null, connect({ autocommit, readOnly, signal }) -> connection, close() }
 */
class LiveConsoleService {
  constructor(source, { reportActivity = () => {}, reportSession = () => {}, readOnly = false } = {}) {
    this._source = source; this._reportActivity = reportActivity; this._reportSession = reportSession;
    this._defaultReadOnly = readOnly; this._sessions = new Map(); this._disposed = false; this._revision = 0;
    this._metadataConnection = undefined;
  }
  get engine() { return this._source.engine; }
  get dialect() { return this._source.dialect; }
  get consoleQueryLimits() { return { maxRows: 500, timeoutMs: 0 }; }
  getSessionControl() { return 'dedicated'; }
  getPendingSessionControl() { return null; }
  clientSessionId(_kind, clientId) { return clientId; }
  /** The change without a WHERE that Unsafe query asks about. */
  inspectDmlScope(sql) { return unfilteredChange(sql, this.dialect); }
  countRowsSql(sql) { return countRows(sql, this.dialect); }
  /** The isolation level the connection began with. */
  defaultTransactionIsolation(id) { return this._session(id).defaultIsolation; }

  _open() { if (this._disposed) throw fail('ROCKETBRAIN_DATABASE', 'The connection of this data source is closed.'); }
  _session(id) {
    this._open();
    const session = this._sessions.get(id);
    if (!session) throw fail('ROCKETBRAIN_DATABASE', 'Open this console before running SQL.');
    return session;
  }
  _name(state) { return (this._source.switches === 'catalog' ? state?.catalog : state?.schema) ?? state?.catalog ?? this._source.database ?? ''; }
  _state(session) {
    const state = session.connection?.state(), connected = Boolean(state?.open);
    return { id: session.id, readOnly: session.readOnly, autocommit: session.autocommit, inTransaction: connected && state.inTransaction,
      transactionState: connected && state.inTransaction ? 'active' : 'idle', transactionIsolation: state?.isolation ?? null,
      transactionIsolationSelection: session.isolation ? 'explicit' : 'database-default', connected, connectionId: session.connectionId,
      ...(this.engine === 'sqlite' && { isolationLevels: false }),
      database: session.database, schemaRevision: session.schemaRevision, outcomeUnknown: false, needsReconnect: false, busy: Boolean(session.controller) };
  }
  getSessionState(id) { return this._state(this._session(id)); }
  getMetadataSessionState() { return { connected: Boolean(this._metadataConnection), inTransaction: false, outcomeUnknown: false }; }

  async openSession(id, { readOnly = this._defaultReadOnly } = {}) {
    this._open();
    let session = this._sessions.get(id);
    if (!session) this._sessions.set(id, session = { id, readOnly, autocommit: true, isolation: undefined, connection: undefined, connectionId: null, database: '', schema: undefined, schemaRevision: 0 });
    try { await this._connect(session); } catch (error) { if (!session.connectionId) this._sessions.delete(id); throw error; }
    return this._state(session);
  }
  /** Connects a console, also again after its connection was lost, with the settings its user chose. */
  async _connect(session, signal) {
    this._open();
    if (session.connection && !session.connection.closed() && session.connection.state().open) return session.connection;
    session.connecting ??= (async () => {
      const connection = await this._source.connect({ autocommit: session.autocommit, readOnly: session.readOnly, signal });
      if (this._disposed || !this._sessions.has(session.id)) { await connection.close(); throw fail('ROCKETBRAIN_DATABASE', 'The console was closed while connecting.'); }
      session.connection = connection; session.connectionId = ++connectionNumber; session.defaultIsolation = connection.state().isolation;
      connection.onLost(() => { if (session.connection === connection) { session.schemaRevision++; this._reportSession(); } });
      if (session.isolation) await connection.setIsolation(session.isolation).catch(() => {});
      if (session.schema && session.schema !== this._name(connection.state())) await this._switch(connection, session.schema).catch(() => {});
      this._observe(session);
      return connection;
    })().finally(() => { session.connecting = undefined; });
    return session.connecting;
  }
  _observe(session) {
    const name = this._name(session.connection?.state());
    if (name !== session.database) { session.database = name; session.schemaRevision++; }
    this._reportSession();
  }
  _switch(connection, name) { return this._source.switches === 'catalog' ? connection.setCatalog(name) : connection.setSchema(name); }

  /** `page` says that the statement ran before and only other rows of it are wanted, which a statement that changes something must not be asked for. */
  async query(sql, { sessionId, maxRows = 500, skipRows = 0, timeoutMs = 0, allowUnboundedDml = false, page = false } = {}) {
    const session = this._session(sessionId);
    if (page && !runsAgain(sql, this.dialect)) throw fail('ROCKETBRAIN_PAGE_WRITE', 'Only a statement that reads rows can fetch another page.');
    if (session.controller) throw fail('ROCKETBRAIN_SESSION_BUSY', 'This console already has a running query.');
    const scope = this.inspectDmlScope(sql);
    if (scope && !scope.hasWhere && !allowUnboundedDml) throw fail('ROCKETBRAIN_UNBOUNDED_DML', `Review the ${scope.command} without an outer WHERE clause before running it.`);
    const controller = session.controller = new AbortController(), text = driverText(sql, this.dialect);
    const timer = timeoutMs ? setTimeout(() => controller.abort(), timeoutMs) : undefined;
    const started = performance.now();
    let answer;
    try {
      const connection = await this._connect(session, controller.signal);
      answer = await connection.run(text, { skipRows, maxRows, signal: controller.signal });
    } catch (error) {
      const cancelled = controller.signal.aborted && error.code !== 'ROCKETBRAIN_CANCELLED' ? fail('ROCKETBRAIN_CANCELLED', error.message) : error;
      if (error.sqlState && !cancelled.message.startsWith('[')) cancelled.message = `[${[error.sqlState, error.vendorCode || ''].filter(Boolean).join('][')}] ${cancelled.message}`;
      this._observe(session);
      cancelled.state = this._state(session);
      throw cancelled;
    } finally { clearTimeout(timer); session.controller = undefined; }
    const ended = performance.now();
    this._revision++;
    this._observe(session);
    return this._result(answer, { session, skipRows, started, ended });
  }
  /** Reads every row of a statement in parts: `each({ columns, fields, rows })` is awaited before more is read. Answers the number of rows. */
  async readRows(sql, { sessionId, size = 500, signal } = {}, each) {
    const session = this._session(sessionId);
    if (session.controller) throw fail('ROCKETBRAIN_SESSION_BUSY', 'This console already has a running query.');
    const controller = session.controller = new AbortController(), stop = () => controller.abort();
    if (signal?.aborted) stop(); else signal?.addEventListener('abort', stop, { once: true });
    let connection, rowCount = 0;
    try {
      connection = await this._connect(session, controller.signal);
      const [first] = (await connection.cursor(driverText(sql, this.dialect), { signal: controller.signal })).results ?? [];
      if (!first?.columns.length) throw fail('ROCKETBRAIN_DATABASE', 'This statement gives no rows.');
      let { columns, fields } = gridHead(first);
      for (let more = true, part; more; rowCount += part.rows.length) {
        part = (await connection.next({ maxRows: size, signal: controller.signal })).results?.at(-1) ?? { rows: [] };
        more = part.truncated === true;
        if (part.columns?.length) ({ columns, fields } = gridHead(part));
        if (part.rows.length || !rowCount) await each({ columns, fields, rows: part.rows });
        if (controller.signal.aborted) throw fail('ROCKETBRAIN_CANCELLED', 'The statement was cancelled.');
      }
      return { rowCount };
    } finally {
      signal?.removeEventListener('abort', stop);
      await Promise.resolve(connection?.leave()).catch(() => {});
      session.controller = undefined;
      this._observe(session);
    }
  }
  _result(answer, { session, skipRows, started, ended }) {
    const all = answer.results ?? [], shown = all.filter(item => item.columns), updated = all.filter(item => item.updated !== undefined);
    const messages = (answer.messages ?? []).map(item => item.text).filter(Boolean);
    const executedAt = answer.executedAt ?? ended;
    const before = item => item.start ?? Math.max(0, skipRows);
    // `cut` has the places [row, column] of the values of which only the beginning was read.
    const grid = item => ({ ...gridHead(item), rows: item.rows, rowCount: item.rows.length, truncated: Boolean(item.truncated), ...(item.cut?.length && { cut: item.cut }),
      durationMs: Math.round((ended - started) * 100) / 100, affectedRows: 0, warningCount: messages.length,
      executionMs: Math.round(executedAt - started), fetchingMs: Math.round(ended - executedAt), ...(before(item) > 0 && { startRow: before(item) + 1 }) });
    const affectedRows = updated.reduce((sum, item) => sum + Math.max(0, item.updated), 0);
    const first = shown.length ? { ...grid(shown[0]), affectedRows } : { columns: [], rows: [], rowCount: 0, truncated: false, durationMs: Math.round((ended - started) * 100) / 100, affectedRows, warningCount: messages.length, fields: [] };
    if (shown.length && !shown[0].truncated) first.totalRowCount = before(shown[0]) + shown[0].rows.length;
    return Object.assign(first, { state: this._state(session), ...(messages.length && { messages }), ...(shown.length > 1 && { more: shown.slice(1).map(grid) }) });
  }

  /** The columns of the table behind a result, with what its grid has to know to change them. Undefined where this is no table of its own. */
  async gridTable({ table, schema, catalog }, sessionId) {
    const session = this._session(sessionId);
    if (!writable(this.dialect) || session.controller || !session.connection || session.connection.closed()) return undefined;
    const connection = session.connection, at = connection.state(), byCatalog = this._source.switches === 'catalog';
    const place = { catalog: catalog ?? (byCatalog ? at.catalog : undefined) ?? '', schema: schema ?? (byCatalog ? undefined : at.schema) ?? '' };
    let { columns, truncated } = await connection.columns({ ...place, table, limit: 2000 });
    // Without a schema in the statement the driver may find the name in several.
    const places = new Set(columns.map(item => JSON.stringify([item.catalog, item.schema])));
    if (!columns.length || truncated || places.size > 1) return undefined;
    const found = columns[0], key = connection.keys ? await connection.keys({ catalog: found.catalog ?? '', schema: found.schema ?? '', table: found.table }) : columns.filter(item => item.primaryKey).map(item => item.name);
    const links = connection.links ? await connection.links({ catalog: found.catalog ?? '', schema: found.schema ?? '', table: found.table }).catch(() => []) : [];
    const linked = new Set(links.flatMap(link => link.columns).map(name => name.toLowerCase()));
    return { table: found.table, schema: found.schema ?? undefined, catalog: found.catalog ?? undefined, current: !found.schema || found.schema === at.schema, keySize: key.length, readOnly: session.readOnly,
      columns: columns.map(item => ({ name: item.name, type: typeText(item), kind: kindOf(item.typeName, item.jdbcType ?? undefined), nullable: item.nullable !== false, defaultValue: item.defaultValue ?? null,
        primaryKey: key.includes(item.name), autoIncrement: item.autoIncrement === true, generated: item.generated === true, foreignKey: linked.has(item.name.toLowerCase()) })) };
  }
  /** The foreign keys of a table and those of other tables that point at it: [{ columns, catalog, schema, table, referenced, incoming }]. */
  async gridLinks({ table, schema, catalog }, sessionId) {
    const { connection } = await this._idle(sessionId);
    return connection.links ? connection.links({ catalog: catalog ?? '', schema: schema ?? '', table, incoming: true }) : [];
  }
  /**
   * Runs the statements of one Submit as one unit. Each has to touch one row; otherwise everything is taken back.
   * `report(statement)` is called before each and answers a function for its outcome.
   */
  async submitRows(statements, { sessionId, report = () => () => {} }) {
    const { session, connection } = await this._idle(sessionId);
    const controller = session.controller = new AbortController(), own = session.autocommit, mark = 'rocketbrain_grid', server = this.dialect === 'sqlserver';
    let marked = false, at;
    try {
      if (own) await connection.setAutocommit(false);
      else { await connection.run(server ? `SAVE TRANSACTION ${mark}` : this.dialect === 'derby' ? `SAVEPOINT ${mark} ON ROLLBACK RETAIN CURSORS` : `SAVEPOINT ${mark}`, { maxRows: 1, signal: controller.signal }); marked = true; }
      for (const statement of statements) {
        at = statement;
        const done = report(statement), started = performance.now();
        try {
          const answer = await connection.run(statement.line, { maxRows: 1, signal: controller.signal });
          const actual = (answer.results ?? []).reduce((sum, item) => sum + Math.max(0, item.updated ?? 0), 0);
          if (actual !== 1) throw fail('ROCKETBRAIN_GRID_COUNT', `Unexpected update count received (Actual: ${actual}, Expected: 1). All changes will be rolled back.`);
          done({ affectedRows: actual, durationMs: performance.now() - started });
        } catch (error) {
          if (error.sqlState && !error.message.startsWith('[')) error.message = `[${[error.sqlState, error.vendorCode || ''].filter(Boolean).join('][')}] ${error.message}`;
          done(undefined, error);
          throw error;
        }
      }
      at = undefined;
      if (own) await connection.commit();
    } catch (error) {
      if (own) await connection.rollback().catch(() => {});
      else if (marked) await connection.run(server ? `ROLLBACK TRANSACTION ${mark}` : `ROLLBACK TO SAVEPOINT ${mark}`, { maxRows: 1 }).catch(() => {});
      if (at) error.statement = at;
      throw error;
    } finally {
      if (own) await connection.setAutocommit(true).catch(() => {});
      session.controller = undefined;
      this._revision++;
      this._observe(session);
    }
  }

  async observeSqlExecutionContext(id) {
    const session = this._session(id), connection = await this._connect(session);
    return { sqlMode: [], serverVersion: connection.server.version, dialect: this.dialect, database: session.database, serverConnectionId: String(session.connectionId), connectionId: session.connectionId };
  }
  observeSqlReferenceContext(id) { return this.observeSqlExecutionContext(id); }
  canFollowSqlResult() { return false; }
  captureSqlRowSource() { throw fail('ROCKETBRAIN_UNSUPPORTED', 'Related rows are read from MySQL and MariaDB results.'); }

  async _idle(id) {
    const session = this._session(id), connection = await this._connect(session);
    if (session.controller) throw fail('ROCKETBRAIN_SESSION_BUSY', 'Finish the running query of this console first.');
    return { session, connection };
  }
  _expect(session, expected) {
    if (expected !== undefined && session.connectionId !== expected) throw fail('ROCKETBRAIN_DATABASE', 'This console reconnected after its menu opened. Open the menu again.');
  }
  async _change(id, expectedConnectionId, action) {
    const { session, connection } = await this._idle(id);
    this._expect(session, expectedConnectionId);
    try { await action(connection, session); }
    catch (error) { this._observe(session); error.state = this._state(session); throw error; }
    this._observe(session);
    return this._state(session);
  }
  commit({ sessionId, expectedConnectionId } = {}) { return this._change(sessionId, expectedConnectionId, connection => connection.commit()); }
  rollback({ sessionId, expectedConnectionId } = {}) { return this._change(sessionId, expectedConnectionId, connection => connection.rollback()); }
  begin({ sessionId } = {}) { return this.setAutocommit(false, { sessionId }); }
  setAutocommit(enabled, { sessionId, expectedConnectionId, beforeChange } = {}) {
    return this._change(sessionId, expectedConnectionId, async (connection, session) => {
      if (connection.state().inTransaction) throw fail('ROCKETBRAIN_DATABASE', 'Commit or roll back before changing the transaction mode.');
      beforeChange?.();
      await connection.setAutocommit(enabled); session.autocommit = enabled;
    });
  }
  setReadOnly(readOnly, { sessionId } = {}) {
    return this._change(sessionId, undefined, async (connection, session) => {
      if (connection.state().inTransaction) throw fail('ROCKETBRAIN_DATABASE', 'Commit or roll back before changing the console mode.');
      await connection.setReadOnly(readOnly); session.readOnly = readOnly;
    });
  }
  async getTransactionIsolation({ sessionId } = {}) { const { session } = await this._idle(sessionId); return this._state(session); }
  setTransactionIsolation(level, { sessionId, expectedConnectionId, beforeChange, selection = 'explicit' } = {}) {
    return this._change(sessionId, expectedConnectionId, async (connection, session) => {
      if (connection.state().inTransaction) throw fail('ROCKETBRAIN_DATABASE', 'Commit or roll back before changing the isolation level.');
      beforeChange?.();
      await connection.setIsolation(level); session.isolation = selection === 'explicit' ? level : undefined;
    });
  }

  async inspectConsoleSchemas(id) {
    const { session, connection } = await this._idle(id);
    const found = (this._source.switches === 'catalog' ? await connection.catalogs() : await connection.schemas()).map(item => item.name).filter(Boolean);
    const available = [...new Set([...found, ...(session.database ? [session.database] : [])])].sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
    return { id, connectionId: session.connectionId, database: session.database, introspected: this._source.database ?? session.database, available };
  }
  setConsoleSchema(schema, { sessionId, expectedConnectionId, expectedDatabase, beforeChange } = {}) {
    return this._change(sessionId, expectedConnectionId, async (connection, session) => {
      if (session.database !== expectedDatabase) throw fail('ROCKETBRAIN_DATABASE', 'The console changed. Open its schema list again.');
      if (schema === session.database) return;
      if (!this._source.switches) throw fail('ROCKETBRAIN_UNSUPPORTED', `${connection.server.product} has no current schema to change.`);
      beforeChange?.();
      await this._switch(connection, schema); session.schema = schema;
    });
  }

  /** Where the reader finds the tables of a database, or of the one it is in itself. */
  _place(connection, database) {
    const name = database ?? this._name(connection.state());
    return { name, where: this._source.switches === 'catalog' ? { catalog: name } : { catalog: connection.state().catalog ?? '', schema: name } };
  }
  /**
   * Tables and columns for completion and inspections, read beside the consoles so that none of them waits. Of a very large schema only a part
   * of the tables comes with its columns, and those of `named`; the others are `unread`. `all` reads every column, for what works on whole tables.
   */
  async metadata(database, { named = [], all: isWhole = false } = {}) {
    this._open();
    const connection = await this._reader(), { name, where } = this._place(connection, database);
    const { tables, truncated } = await connection.tables({ ...where, limit: MOST_TABLES });
    const { columns, truncated: isCut } = isWhole || tables.length <= TABLES_AHEAD ? await connection.columns({ ...where, limit: isWhole ? MOST_COLUMNS : COLUMNS_AHEAD }) : { columns: [], truncated: true };
    const objects = new Map(tables.map(item => [item.name, { name: item.name, kind: /VIEW/u.test(item.kind ?? '') ? 'view' : 'table', comment: item.comment, columns: [], indexes: [], foreignKeys: [], checks: [], ...(item.virtual && { virtual: true }) }]));
    for (const column of columns) { const own = objects.get(column.table)?.columns; own?.push(columnOf(column, own.length)); }
    if (isCut) {
      // The table where the reading stopped may have more columns than came.
      const last = objects.get(columns.at(-1)?.table);
      if (last) last.columns = [];
      for (const object of objects.values()) if (!object.columns.length) object.unread = true;
    }
    const all = [...objects.values()], hasUnread = all.some(item => item.unread);
    const catalog = { database: name, dialect: this.dialect, serverVersion: connection.server.version, revision: this._revision, loadedAt: new Date().toISOString(), scope: 'database', visibility: 'current-account',
      tables: all.filter(item => item.kind !== 'view'), views: all.filter(item => item.kind === 'view'), routines: [], triggers: [], coverage: { tables: truncated ? 'partial' : 'loaded', columns: hasUnread ? 'partial' : 'loaded' }, warnings: [], complete: !truncated && !hasUnread, limitations: [] };
    const missing = hasUnread ? named.filter(table => objects.get(table)?.unread) : [];
    return missing.length ? withColumns(catalog, await this.columnsOf(missing, name)) : catalog;
  }
  /** The columns of some tables of the database that metadata read: a Map of the tables with their columns. */
  async columnsOf(names, database) {
    this._open();
    const connection = await this._reader(), { where } = this._place(connection, database), found = new Map();
    for (const table of names) {
      // A view may stand on a table that is gone. It has no columns to tell, and the others have.
      const { columns } = await connection.columns({ ...where, table }).catch(error => { if (connection.closed()) throw error; return { columns: [] }; });
      found.set(table, columns.map(columnOf));
    }
    return found;
  }
  /** The foreign keys of tables of the database that metadata read, one table after the other: { table: [link] }. */
  async foreignKeys(names, database) {
    this._open();
    const connection = await this._reader(), { where } = this._place(connection, database), found = {};
    if (!connection.links) return found;
    for (const table of names) found[table] = await connection.links({ ...where, table }).catch(() => []);
    return found;
  }
  captureSqlTypeCompletionCatalog(_id, schema) { return this.metadata(schema).then(async catalog => ({ catalog, referenceContext: { sqlMode: [], serverVersion: catalog.serverVersion, dialect: this.dialect, database: catalog.database } })); }
  async _reader() {
    if (this._metadataConnection && !this._metadataConnection.closed()) return this._metadataConnection;
    this._reading ??= this._source.connect({ autocommit: true, readOnly: false })
      .then(async connection => { if (this._disposed) { await connection.close(); this._open(); } return this._metadataConnection = connection; }).finally(() => { this._reading = undefined; });
    return this._reading;
  }

  async cancel(id) { const session = this._session(id); session.controller?.abort(); return this._state(session); }
  async reconnect(id) {
    const session = this._session(id);
    if (session.controller) throw fail('ROCKETBRAIN_SESSION_BUSY', 'Cancel or finish the current query before reconnecting.');
    const previous = session.connection; session.connection = undefined;
    await previous?.close();
    await this._connect(session);
    return this._state(session);
  }
  async closeSession(id) {
    const session = this._sessions.get(id);
    if (!session) return;
    this._sessions.delete(id); session.controller?.abort();
    await session.connection?.close();
  }
  async dispose() {
    if (this._disposed) return;
    this._disposed = true;
    const sessions = [...this._sessions.values()]; this._sessions.clear();
    await Promise.allSettled([...sessions.map(session => { session.controller?.abort(); return session.connection?.close(); }), this._metadataConnection?.close()]);
    await this._source.close?.();
  }
}

for (const name of ['explainQueryPlan', 'measureQueryPlan', 'explainGroundedQuery', 'previewScript', 'runScript', 'describeScript', 'discardScript']) {
  LiveConsoleService.prototype[name] = async function unsupported() { throw fail('ROCKETBRAIN_UNSUPPORTED', 'This action reads MySQL and MariaDB data sources.'); };
}
/** Explain Plan of SQLite: EXPLAIN QUERY PLAN for the tree and EXPLAIN for Raw, read with the connection of the metadata. Neither runs the statement. */
LiveConsoleService.prototype.explainQueryPlan = async function explainQueryPlan(sql, { assertCurrent, format = 'json' } = {}) {
  if (this.dialect !== 'sqlite' || format !== 'json') throw fail('ROCKETBRAIN_UNSUPPORTED', 'Explain Plan reads MySQL, MariaDB and SQLite data sources.');
  const { sqlitePlanStatement, sqlitePlanReport } = require('../sqlite-plan');
  const { text, word } = sqlitePlanStatement(sql);
  this._open();
  const connection = await this._reader();
  assertCurrent?.();
  const first = answer => answer.results?.find(item => item.columns) ?? { columns: [], rows: [] };
  const steps = first(await connection.run(`EXPLAIN QUERY PLAN ${text}`, { maxRows: 1000 }));
  assertCurrent?.();
  const program = first(await connection.run(`EXPLAIN ${text}`, { maxRows: 5000 }));
  return sqlitePlanReport({ word, steps: steps.rows, program });
};

module.exports = { LiveConsoleService };
