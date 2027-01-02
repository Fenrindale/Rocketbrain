'use strict';

const { driverText, unfilteredChange, countRows, words } = require('../sql-lexis');
const { runsAgain } = require('../run-again');
const { typeText } = require('../column-type');
const { kindOf, writable } = require('../grid-statements');
const { failure } = require('./process-lines');
const { withColumns } = require('../named-columns');
const { holdsReadOnly, mayWrite } = require('./read-only');
const { startupStatements } = require('../source-options');
const { createIdleClock } = require('../idle-clock');
const { readArguments, readKeys } = require('./schema-links');

// java.sql.Types that a grid puts to the right.
const NUMERIC = new Set([-7, -6, -5, 2, 3, 4, 5, 6, 7, 8]);
const fail = failure;
// The names of all tables of a schema are read, up to a number that no schema is expected to have. Of the columns so many come with them; those of
// the other tables are read when a statement names the table (named-columns.js). With more tables than TABLES_AHEAD all columns wait for that:
// a driver may gather those of every table before it gives the first.
const MOST_TABLES = 500000, TABLES_AHEAD = 10000, COLUMNS_AHEAD = 50000, MOST_COLUMNS = 1000000;
// So much of a result is read at once for a grid. Behind the last row or beyond so many bytes the reading ends, the result says that there is
// more, and Next Page goes on from there: the window has to hold all of it (docs/desktop-04970-grid-watched.md has the measurements).
const MOST_ROWS = 200000, MOST_BYTES = 64 * 1024 * 1024;
let connectionNumber = 0;
const READ_ONLY = 'This console is read-only. Enable read/write mode explicitly before changing data.';
const LOST = 'The changes that were not committed are gone.', UNSURE = 'Read the data again to see whether the changes were committed.';
const NOT_ALONE = 'This Submit cannot be taken back alone: roll back the open transaction, which takes back its earlier changes too.';
const PART = 'Nothing is committed yet. The database took back the changes before the statement that failed, so only those behind it would be kept. Commit again to keep them, or roll back.';
// After a failed statement these take back the whole transaction, and their COMMIT says nothing of it.
const FAILS_WHOLE = new Set(['postgresql', 'cockroach', 'duckdb']);
/** Puts a sentence of our own behind the message of a server, which often ends without a full stop. */
const withMore = (message, more) => `${message.trimEnd()}${/[.!?]$/u.test(message.trimEnd()) ? '' : '.'} ${more}`;
const isOpen = connection => Boolean(connection) && !connection.closed() && connection.state().open;
/** Whether the statement that failed ended its transaction, as the victim of a deadlock does at most engines. */
const isTransactionEnd = (connection, error) => /^40/u.test(error.sqlState ?? '') && isOpen(connection) && !connection.state().inTransaction;
/** The statements that mark a place in a transaction, go back to it and give it up. Undefined where the engine has none. */
function savepointOf(dialect) {
  const name = 'rocketbrain_grid', back = `ROLLBACK TO SAVEPOINT ${name}`, release = `RELEASE SAVEPOINT ${name}`;
  if (dialect === 'duckdb' || dialect === 'clickhouse') return undefined;
  // These two know no RELEASE and put a second savepoint of the same name in the place of the first.
  if (dialect === 'sqlserver') return { set: `SAVE TRANSACTION ${name}`, back: `ROLLBACK TRANSACTION ${name}` };
  if (dialect === 'oracle') return { set: `SAVEPOINT ${name}`, back };
  // Derby takes one at a time, so each has to be given up.
  return { set: `SAVEPOINT ${name}${dialect === 'derby' ? ' ON ROLLBACK RETAIN CURSORS' : ''}`, back, release };
}
/** What is sent now and then so that nobody on the way ends an idle connection. These engines need a table, or have a statement without one. */
const KEEP_ALIVE = { oracle: "SELECT 'keep alive' FROM DUAL", firebird: "SELECT 'keep alive' FROM RDB$DATABASE", derby: "VALUES 'keep alive'", hsqldb: "VALUES ('keep alive')" };
/** The names of the columns of an answer and what a grid knows of them. */
const gridHead = ({ columns }, dialect) => ({ columns: columns.map(column => column.name),
  fields: columns.map(column => ({ name: column.name, schema: column.schema, table: column.table, originalTable: column.table, originalName: column.column || column.name, ...(column.jdbcType !== undefined && { jdbcType: column.jdbcType }),
    type: typeText(column, dialect), numeric: column.numeric === true || NUMERIC.has(column.jdbcType) || column.jdbcType === undefined && /int|real|double|float|numeric|decimal/iu.test(column.typeName) })) });
/** Whether a column is calculated, undefined where its driver does not say it. That of MySQL says it of each default that is an expression, too, and only a column that is calculated has no default there. */
const isCalculated = (column, dialect) => column.generated === true && ['mysql', 'mariadb'].includes(dialect) && column.defaultValue != null ? false : column.generated;
/**
 * A column of a table as completion, inspections and diagrams read it; `at` is how many stand before it. What the driver leaves open is left out: a defaultValue of null says
 * that a row has to give the value, which nobody knows of a column that may count by itself or may be calculated. The drivers name no primary key among the columns.
 */
function columnOf(column, at, dialect) {
  const generated = isCalculated(column, dialect), { autoIncrement } = column, defaultValue = column.defaultValue ?? (column.defaultValue === null && generated !== undefined && autoIncrement !== undefined ? null : undefined);
  return { name: column.name, type: typeText(column, dialect), ...(column.primaryKey !== undefined && { primaryKey: column.primaryKey === true }), nullable: column.nullable !== false, ...(defaultValue !== undefined && { defaultValue }),
    ...(autoIncrement !== undefined && { autoIncrement }), ...(generated !== undefined && { generated }), extra: '', comment: '', ordinal: at + 1 };
}

/** The synonyms of a schema of HSQLDB, whose driver leaves them out. Versions before 2.3.4 have none. */
async function synonymsOf(connection, schema) {
  const answer = await connection.run?.(`SELECT SYNONYM_NAME FROM INFORMATION_SCHEMA.SYSTEM_SYNONYMS WHERE SYNONYM_SCHEMA = '${schema.replaceAll("'", "''")}'`, { maxRows: MOST_TABLES }).catch(error => { if (connection.closed()) throw error; });
  return (answer?.results?.[0]?.rows ?? []).map(([name]) => ({ name, kind: 'SYNONYM' }));
}

const sqlText = text => `'${String(text).replaceAll("'", "''")}'`;
// The driver gives the name of an ENUM and not its values. DuckDB writes them into the type.
const ENUM_LABELS = {
  postgresql: ({ schema, table }) => `SELECT a.attname, e.enumlabel FROM pg_catalog.pg_attribute a JOIN pg_catalog.pg_class c ON c.oid = a.attrelid JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace JOIN pg_catalog.pg_enum e ON e.enumtypid = a.atttypid WHERE n.nspname = ${sqlText(schema)} AND c.relname = ${sqlText(table)} AND NOT a.attisdropped ORDER BY a.attnum, e.enumsortorder`,
  h2: ({ schema, table }) => `SELECT c.COLUMN_NAME, e.VALUE_NAME FROM INFORMATION_SCHEMA.COLUMNS c JOIN INFORMATION_SCHEMA.ENUM_VALUES e ON e.OBJECT_SCHEMA = c.TABLE_SCHEMA AND e.OBJECT_NAME = c.TABLE_NAME AND e.OBJECT_TYPE = 'TABLE' AND e.ENUM_IDENTIFIER = c.DTD_IDENTIFIER WHERE c.TABLE_SCHEMA = ${sqlText(schema)} AND c.TABLE_NAME = ${sqlText(table)} ORDER BY c.ORDINAL_POSITION, e.VALUE_ORDINAL`
};
ENUM_LABELS.cockroach = ENUM_LABELS.postgresql;
const PLAIN_TEXT = /^_|^(?:(?:big)?serial|bpchar|varchar|text|name|"?char"?|citext|uuid|xml|json|jsonb|bytea|inet|cidr|macaddr8?|interval|refcursor)\b/iu;
/** The values of the ENUM columns of a table by the name of the column. Nothing is asked for a table that can have none. */
async function enumLabels(connection, dialect, place, columns) {
  const labels = new Map(), ask = ENUM_LABELS[dialect];
  if (!ask || !connection.run || !place.schema || !columns.some(column => dialect === 'h2' ? /^ENUM\b/iu.test(column.typeName) : column.jdbcType === 12 && !PLAIN_TEXT.test(column.typeName))) return labels;
  const answer = await connection.run(ask(place), { maxRows: 20000 }).catch(error => { if (connection.closed()) throw error; });
  for (const [column, label] of answer?.results?.[0]?.rows ?? []) labels.set(column, [...labels.get(column) ?? [], label]);
  return labels;
}

/**
 * The consoles of one data source whose engine is not MySQL or MariaDB. It answers what the console path asks of MysqlService,
 * over a connection of jdbc-process.js or sqlite-connection.js for each console.
 *
 * `source`: { engine, dialect, label, switches: 'schema' | 'catalog' | null, connect({ autocommit, readOnly, signal }) -> connection, close() }
 * `options`: { read(), onDidChange(listener) } of the data source (source-options.js). `reportStartup(messages)` hears what its startup script could not do. With `begins` a new
 * session has the transaction mode and the isolation level of these options.
 */
class LiveConsoleService {
  constructor(source, { reportActivity = () => {}, reportSession = () => {}, readOnly = false, mostRows = MOST_ROWS, mostBytes = MOST_BYTES, options, reportStartup = () => {}, begins = false, clock } = {}) {
    this._source = source; this._reportActivity = reportActivity; this._reportSession = reportSession; this._mostRows = mostRows; this._mostBytes = mostBytes;
    this._defaultReadOnly = readOnly; this._sessions = new Map(); this._disposed = false; this._revision = 0;
    this._metadataConnection = undefined;
    this._options = options; this._reportStartup = reportStartup; this._begins = begins;
    if (options) {
      this._clock = createIdleClock({ read: options.read, isOpen: session => isOpen(session.connection), isFree: session => !session.controller && !session.connecting,
        isIdle: session => !session.controller && !session.connecting && !session.connection.state().inTransaction, ping: session => this._ping(session), rest: session => this._rest(session), ...clock });
      this._watching = options.onDidChange?.(() => this._clock.wake());
    }
  }
  get engine() { return this._source.engine; }
  get dialect() { return this._source.dialect; }
  /** How the last connection takes names (quoteName in src/db/grid-statements.js). */
  get naming() { return this._naming; }
  /** What the server and the driver said of themselves at the last connect: { product, version, driver, driverVersion, names }. */
  get server() { return this._server; }
  get consoleQueryLimits() { return { maxRows: 500, timeoutMs: 0 }; }
  /** The most rows a query answers with, however many are asked for. Its results tell it as well. */
  get mostRows() { return this._mostRows; }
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
    // To its user a console that Auto-disconnect ended is as it was: the next statement connects it by itself.
    const state = session.connection?.state(), connected = Boolean(state?.open || session.isRested);
    return { id: session.id, readOnly: session.readOnly, autocommit: session.autocommit, inTransaction: Boolean(state?.open && state.inTransaction),
      transactionState: state?.open && state.inTransaction ? 'active' : 'idle', transactionIsolation: (session.isRested ? session.restedIsolation : state?.isolation) ?? null,
      transactionIsolationSelection: session.isolation ? 'explicit' : 'database-default', connected, connectionId: session.connectionId,
      ...(this.engine === 'sqlite' && { isolationLevels: false }),
      database: session.database, schemaRevision: session.schemaRevision, outcomeUnknown: false, needsReconnect: false, busy: Boolean(session.controller) };
  }
  getSessionState(id) { return this._state(this._session(id)); }
  getMetadataSessionState() { return { connected: Boolean(this._metadataConnection), inTransaction: false, outcomeUnknown: false }; }

  async openSession(id, { readOnly = this._defaultReadOnly } = {}) {
    this._open();
    let session = this._sessions.get(id);
    if (!session) {
      const { transaction, isolation } = this._begins && this._options ? this._options.read() : {};
      this._sessions.set(id, session = { id, readOnly, autocommit: transaction !== 'manual', isolation: this.engine === 'sqlite' ? undefined : isolation || undefined, connection: undefined, connectionId: null, database: '', schemaRevision: 0 });
    }
    try { await this._connect(session); } catch (error) { if (!session.connectionId) this._sessions.delete(id); throw error; }
    return this._state(session);
  }
  /** Whether a lost connection took changes with it of which the user was not told yet. */
  _isLost(session) {
    if (session.changed && session.connection && !isOpen(session.connection)) { session.changed = false; session.lost = true; }
    return Boolean(session.lost);
  }
  /** What is to be said, once, of the changes a lost connection took with it. */
  takeLoss(id) {
    const session = this._session(id);
    if (!this._isLost(session)) return undefined;
    session.lost = false;
    return `The connection was closed. ${LOST}`;
  }
  /** Tells it before anything is done on a new connection. */
  _assertKept(session) { const told = this.takeLoss(session.id); if (told) throw fail('ROCKETBRAIN_TRANSACTION_LOST', told); }
  /** The error of something that was under way when the connection was lost tells it as well, and so does one that ended the transaction. */
  _withLoss(session, error) {
    const isTakenBack = session.changed && isTransactionEnd(session.connection, error);
    if (this._isLost(session) || isTakenBack) { session.lost = false; error.message = withMore(error.message, LOST); }
    // The statements behind it begin a new transaction, and its Commit must not look like that of all.
    if (isTakenBack) { session.changed = false; session.isPart = true; }
    return error;
  }
  /** Refuses the first Commit after a transaction was taken back, where something ran since. */
  _assertWhole(session) {
    const isPart = session.isPart && isOpen(session.connection) && session.connection.state().inTransaction;
    session.isPart = false;
    if (isPart) throw fail('ROCKETBRAIN_TRANSACTION_LOST', PART);
  }
  /** Refuses the first work on a new connection that could not go to the schema of the last one, where the same words mean other tables. */
  _assertPlace(session) {
    const { astray } = session;
    session.astray = undefined;
    if (astray !== undefined) throw fail('ROCKETBRAIN_DATABASE', `The console was connected again and could not go back to ${astray}. It works in ${session.database || 'no schema'} now. Choose the schema, then run this again.`);
  }
  /** Leaves a connection whose transaction or mode is not what the console shows. The next statement makes another. */
  async _abandon(session, connection) {
    if (session.connection === connection) session.connection = undefined;
    await Promise.resolve(connection.close()).catch(() => {});
  }
  async _made(session, signal) {
    const options = { autocommit: session.autocommit, readOnly: session.readOnly, signal };
    try { return await this._source.connect(options); }
    catch (error) {
      // The driver of DuckDB refuses to make a connection read-only. Then the statements of the console are refused here (_assertAllowed).
      if (!session.readOnly || holdsReadOnly(this.dialect, { readOnly: true }) || signal?.aborted || !/read.?only/iu.test(error.message)) throw error;
      return this._source.connect({ ...options, readOnly: false });
    }
  }
  /** Does what a driver may refuse in a transaction, which with autocommit off begins with its first question. Nothing waits for Commit here. */
  async _outside(session, connection, work) {
    if (session.autocommit) return work();
    await connection.setAutocommit(true);
    try { return await work(); } finally { await connection.setAutocommit(false).catch(() => this._abandon(session, connection)); }
  }
  /** The keep-alive query. With autocommit off it must not begin a transaction that nobody made; what comes meanwhile waits for it (_connect). */
  async _ping(session) {
    const { connection } = session, run = () => connection.run(KEEP_ALIVE[this.dialect] ?? "SELECT 'keep alive'", { maxRows: 1, timeoutMs: 30000 });
    session.pinging = (connection.state().inTransaction ? run() : this._outside(session, connection, run)).catch(() => {});
    await session.pinging;
    session.pinging = undefined;
  }
  /** Auto-disconnect: the connection ends without a word, and the next statement makes another that is the same to the user of the console. */
  async _rest(session) {
    const { connection } = session;
    session.restedIsolation = connection.state().isolation;
    session.connection = undefined; session.isRested = true; session.isPart = false;
    await Promise.resolve(connection.close()).catch(() => {});
    this._reportSession();
  }
  /** The time zone and the startup script of the data source. A statement that fails is told and left out, and the others run. */
  async _start(session, connection, signal) {
    const statements = this._options ? startupStatements(this._options.read(), this.dialect) : [], wrong = [];
    if (!statements.length) return;
    await this._outside(session, connection, async () => {
      for (const statement of statements) {
        try { await connection.run(driverText(statement, this.dialect), { maxRows: 1, signal }); }
        catch (error) {
          if (signal?.aborted || !isOpen(connection)) throw error;
          wrong.push(error.message);
        }
      }
    });
    if (wrong.length) this._reportStartup(wrong);
  }
  /** Connects a console, also again after its connection was lost, with the settings its user chose. */
  async _connect(session, signal) {
    this._open();
    if (session.pinging) await session.pinging;
    if (isOpen(session.connection)) { this._clock?.touch(session); return session.connection; }
    session.connecting ??= (async () => {
      const previous = session.connection, connection = await this._made(session, signal);
      this._isLost(session);
      if (this._disposed || !this._sessions.has(session.id)) { await connection.close(); throw fail('ROCKETBRAIN_DATABASE', 'The console was closed while connecting.'); }
      // The source counts its connections, and one that the server ended is still there.
      void Promise.resolve(previous?.close()).catch(() => {});
      session.isOpenedReadOnly = session.readOnly;
      this._server = connection.server; this._naming = connection.server?.names;
      const defaultIsolation = connection.state().isolation;
      try { await this._start(session, connection, signal); } catch (error) { await Promise.resolve(connection.close()).catch(() => {}); throw error; }
      if (this._disposed || !this._sessions.has(session.id)) { await connection.close(); throw fail('ROCKETBRAIN_DATABASE', 'The console was closed while connecting.'); }
      // After an Auto-disconnect the console goes on as it was, with the rows it shows.
      session.connection = connection; session.connectionId = session.isRested && session.connectionId || ++connectionNumber; session.isRested = false; session.defaultIsolation = defaultIsolation; session.isPart = false;
      connection.onLost(() => { if (session.connection === connection) { session.schemaRevision++; this._reportSession(); } });
      if (session.isolation) await this._outside(session, connection, () => connection.setIsolation(session.isolation)).catch(() => {});
      // Where the last connection worked, also when a typed statement had brought it there.
      const { database: place, catalog } = session, isBack = () => this._name(connection.state()) === place && (!catalog || connection.state().catalog === catalog);
      if (place && this._source.switches && !isBack()) {
        const home = this._name(connection.state());
        if (catalog && connection.state().catalog !== catalog) await connection.setCatalog(catalog).catch(() => {});
        if (!isBack()) await this._switch(connection, place).catch(() => {});
        // PostgreSQL takes a schema that is gone.
        if (!isBack()) { session.astray = place; if (this._name(connection.state()) !== home) await this._switch(connection, home).catch(() => {}); }
      }
      this._observe(session);
      return connection;
    })().finally(() => { session.connecting = undefined; this._clock?.touch(session); });
    return session.connecting;
  }
  _observe(session) {
    if (isOpen(session.connection) && !session.connection.state().inTransaction) session.changed = false;
    // Without a connection the console stays where it worked, and the next one goes there.
    const name = session.connection ? this._name(session.connection.state()) : session.database;
    if (name !== session.database) { session.database = name; session.schemaRevision++; }
    if (session.connection) session.catalog = session.connection.state().catalog ?? undefined;
    this._clock?.touch(session);
    this._reportSession();
  }
  _switch(connection, name) { return this._source.switches === 'catalog' ? connection.setCatalog(name) : connection.setSchema(name); }

  /** The engine refuses writes in a read-only console where its driver can ask for that. For the others they are refused here. */
  _assertAllowed(session, sql) {
    if (session.readOnly && !holdsReadOnly(this.dialect, session.connection?.state()) && mayWrite(sql, this.dialect)) throw fail('ROCKETBRAIN_READ_ONLY', READ_ONLY);
  }
  /** `reads`: what a grid takes of each value and the prefetch (src/db/grid-reads.js). `page` says that the statement ran before and only other rows of it are wanted, which a statement that changes something must not be asked for. */
  async query(sql, { sessionId, expectedConnectionId, maxRows = 500, skipRows = 0, timeoutMs = 0, allowUnboundedDml = false, page = false, reads } = {}) {
    const session = this._session(sessionId);
    if (page && !runsAgain(sql, this.dialect)) throw fail('ROCKETBRAIN_PAGE_WRITE', 'Only a statement that reads rows can fetch another page.');
    if (session.controller) throw fail('ROCKETBRAIN_SESSION_BUSY', 'This console already has a running query.');
    this._assertKept(session);
    const scope = this.inspectDmlScope(sql);
    // A read-only console does not run it at all.
    if (scope && !scope.hasWhere && !allowUnboundedDml && !session.readOnly) throw fail('ROCKETBRAIN_UNBOUNDED_DML', `Review the ${scope.command} without an outer WHERE clause before running it.`);
    const controller = session.controller = new AbortController(), text = driverText(sql, this.dialect);
    const timer = timeoutMs ? setTimeout(() => controller.abort(), timeoutMs) : undefined;
    const started = performance.now();
    const most = Math.min(maxRows, this._mostRows);
    // As many rows below 0 as a page has ask for the last page.
    if (skipRows < 0) skipRows = -most;
    let answer;
    try {
      const connection = await this._connect(session, controller.signal);
      this._expect(session, expectedConnectionId);
      this._assertPlace(session);
      this._assertAllowed(session, sql);
      if (session.isPart && ['COMMIT', 'END'].includes(words(sql, this.dialect)[0]?.word)) this._assertWhole(session);
      answer = await connection.run(text, { skipRows, maxRows: most, maxBytes: this._mostBytes, ...reads, signal: controller.signal });
      if (connection.state().inTransaction && mayWrite(sql, this.dialect)) session.changed = true;
    } catch (error) {
      const cancelled = controller.signal.aborted && error.code !== 'ROCKETBRAIN_CANCELLED' ? fail('ROCKETBRAIN_CANCELLED', error.message) : error;
      if (error.sqlState && !cancelled.message.startsWith('[')) cancelled.message = `[${[error.sqlState, error.vendorCode || ''].filter(Boolean).join('][')}] ${cancelled.message}`;
      this._withLoss(session, cancelled);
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
  async readRows(sql, { sessionId, expectedConnectionId, size = 500, signal } = {}, each) {
    const session = this._session(sessionId);
    if (session.controller) throw fail('ROCKETBRAIN_SESSION_BUSY', 'This console already has a running query.');
    this._assertKept(session);
    const controller = session.controller = new AbortController(), stop = () => controller.abort();
    if (signal?.aborted) stop(); else signal?.addEventListener('abort', stop, { once: true });
    let connection, rowCount = 0;
    try {
      const connected = await this._connect(session, controller.signal);
      this._expect(session, expectedConnectionId);
      this._assertPlace(session);
      this._assertAllowed(session, sql);
      connection = connected;
      const [first] = (await connection.cursor(driverText(sql, this.dialect), { signal: controller.signal })).results ?? [];
      if (!first?.columns.length) throw fail('ROCKETBRAIN_DATABASE', 'This statement gives no rows.');
      let { columns, fields } = gridHead(first, this.dialect);
      for (let more = true, part; more; rowCount += part.rows.length) {
        part = (await connection.next({ maxRows: size, signal: controller.signal })).results?.at(-1) ?? { rows: [] };
        more = part.truncated === true;
        if (part.columns?.length) ({ columns, fields } = gridHead(part, this.dialect));
        if (part.cut?.length) throw fail('ROCKETBRAIN_DATABASE', 'The driver returned an incomplete value. The rows cannot be copied.');
        if (part.rows.length || !rowCount) await each({ columns, fields, rows: part.rows });
        if (controller.signal.aborted) throw fail('ROCKETBRAIN_CANCELLED', 'The statement was cancelled.');
      }
      return { rowCount };
    } catch (error) { throw this._withLoss(session, error); } finally {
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
    // `cut` has the places [row, column] of the values of which only the beginning was read, `cutSizes` how large each of them is where that is known.
    const grid = item => ({ ...gridHead(item, this.dialect), rows: item.rows, rowCount: item.rows.length, truncated: Boolean(item.truncated), mostRows: this._mostRows, ...(item.cut?.length && { cut: item.cut, ...(item.cutSizes && { cutSizes: item.cutSizes }) }),
      durationMs: Math.round((ended - started) * 100) / 100, affectedRows: 0, warningCount: messages.length,
      executionMs: Math.round(executedAt - started), fetchingMs: Math.round(ended - executedAt), ...(before(item) > 0 && { startRow: before(item) + 1 }) });
    const affectedRows = updated.reduce((sum, item) => sum + Math.max(0, item.updated), 0);
    const first = shown.length ? { ...grid(shown[0]), affectedRows } : { columns: [], rows: [], rowCount: 0, truncated: false, durationMs: Math.round((ended - started) * 100) / 100, affectedRows, warningCount: messages.length, fields: [] };
    if (shown.length && !shown[0].truncated) first.totalRowCount = before(shown[0]) + shown[0].rows.length;
    return Object.assign(first, { state: this._state(session), ...(messages.length && { messages }), ...(shown.length > 1 && { more: shown.slice(1).map(grid) }) });
  }

  /** Copy Table reads the source schema inside the row snapshot, and occupied names under the destination write lock. */
  async sqliteCopySchema(name, { sessionId, expectedConnectionId }) {
    const { session, connection } = await this._ready(sessionId);
    this._expect(session, expectedConnectionId);
    if (this.engine !== 'sqlite' || expectedConnectionId == null || !connection.state().inTransaction ||
        name !== undefined && !session.readOnly) throw Error('Copy Table needs an open SQLite transaction.');
    const { table, names } = await connection.table(name);
    if (name === undefined) return names;
    if (!table || table.name !== name) throw Error('Select a SQLite table to copy its structure.');
    return table;
  }

  /** Import checks the destination on the same connection that will receive its rows. */
  async transferTables({ catalog, schema, isNameless = false }, { sessionId, expectedConnectionId }) {
    const { session, connection } = await this._ready(sessionId);
    this._expect(session, expectedConnectionId);
    const state = connection.state();
    if (!session.readOnly && (state.readOnly || state.autocommit || connection.server?.transactions === false)) throw Error('Import needs a writable connection with transactions.');
    if (isNameless ? this.dialect !== 'firebird' || state.catalog || state.schema : !schema || (state.catalog || '') !== catalog || !(await connection.schemas()).some(row => row.name === schema && (!row.catalog || row.catalog === catalog)))
      throw Error('Choose a schema of the connected database.');
    const { tables, truncated } = await connection.tables({ catalog, schema, limit: MOST_TABLES });
    if (truncated) throw Error('The driver returned an incomplete table list. Choose a smaller schema.');
    if (this.dialect === 'hsqldb') for (const synonym of await synonymsOf(connection, schema)) tables.push({ ...synonym, catalog, schema });
    return tables;
  }
  /** The columns that DuckDB computes. Its driver tells them only in a description of the table. */
  async computedColumns({ catalog, schema, name }, sessionId) {
    if (this.dialect !== 'duckdb') return [];
    this._session(sessionId);
    return (await this.describe({ name, schema, catalog, kind: 'TABLE' })).columns?.filter(column => column.generated).map(column => column.name) ?? [];
  }
  /** The columns of the table behind a result, with what its grid has to know to change them. Undefined where this is no table of its own. */
  async gridTable({ table, schema, catalog, transfer }, sessionId) {
    const session = this._session(sessionId);
    // These know no schemas: shop.box is a table of another database.
    if (!catalog && ['mysql', 'mariadb'].includes(this.dialect)) [catalog, schema] = [schema, undefined];
    if (!writable(this.dialect) || session.controller || !session.connection || session.connection.closed()) return undefined;
    const connection = session.connection, at = connection.state(), byCatalog = this._source.switches === 'catalog';
    const place = { catalog: catalog ?? (byCatalog ? at.catalog : undefined) ?? '', schema: schema ?? (byCatalog ? undefined : at.schema) ?? '' };
    let { columns, truncated } = await connection.columns({ ...place, table, limit: 2000 });
    // Without a schema in the statement the driver may find the name in several.
    const places = new Set(columns.map(item => JSON.stringify([item.catalog, item.schema])));
    if (!columns.length || truncated || places.size > 1 || columns.some(column => column.table !== columns[0].table)) return undefined;
    const found = columns[0], key = connection.keys ? await connection.keys({ catalog: found.catalog ?? '', schema: found.schema ?? '', table: found.table }) : columns.filter(item => item.primaryKey).map(item => item.name);
    const links = connection.links ? await connection.links({ catalog: found.catalog ?? '', schema: found.schema ?? '', table: found.table }).catch(() => []) : [];
    const linked = new Set(links.flatMap(link => link.columns).map(name => name.toLowerCase())), labels = await enumLabels(connection, this.dialect, { schema: found.schema, table: found.table }, columns);
    // `home` is the database, where a name needs it as well once the console works in another one.
    const home = byCatalog && found.catalog && found.catalog !== found.schema ? found.catalog : undefined;
    return { table: found.table, schema: found.schema ?? undefined, catalog: found.catalog ?? undefined, ...(home && { home }), current: (!found.schema || found.schema === at.schema) && (!home || home === at.catalog), keySize: key.length, ...(transfer && { key }), readOnly: session.readOnly,
      columns: columns.map(item => ({ name: item.name, type: typeText(item, this.dialect), kind: kindOf(item.typeName, item.jdbcType ?? undefined), nullable: item.nullable !== false, defaultValue: item.defaultValue ?? null,
        primaryKey: key.includes(item.name), autoIncrement: item.autoIncrement === true, generated: isCalculated(item, this.dialect) === true, foreignKey: linked.has(item.name.toLowerCase()), ...(labels.has(item.name) && { choices: labels.get(item.name) }) })) };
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
    const { session, connection } = await this._ready(sessionId);
    this._assertPlace(session);
    if (session.readOnly) throw fail('ROCKETBRAIN_READ_ONLY', READ_ONLY);
    const isBegun = connection.state().inTransaction, own = session.autocommit && !isBegun, mark = isBegun ? savepointOf(this.dialect) : undefined;
    // Where no change waits for Commit yet, the whole transaction is this Submit, which every engine can take back. One that a statement
    // began with autocommit on is not ended by the driver, but by the statement of its user.
    const isAlone = !isBegun || !mark && !session.changed && !session.autocommit;
    const controller = session.controller = new AbortController();
    let marked = false, at;
    try {
      if (own) await connection.setAutocommit(false);
      else if (mark) { await connection.run(mark.set, { maxRows: 1, signal: controller.signal }); marked = true; }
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
      if (own) await this._commit(session, connection);
      else {
        if (mark) await this._release(connection, mark);
        session.changed = true;
      }
    } catch (error) {
      if (at) error.statement = at;
      // A deadlock has taken everything back already.
      if (!isAlone && isTransactionEnd(connection, error)) error.message = error.message.replace(' All changes will be rolled back.', '');
      else if (isAlone) await connection.rollback().catch(() => this._abandon(session, connection));
      // Without its savepoint nothing of this Submit has run.
      else if (isOpen(connection) && (marked ? !await this._goBack(connection, mark) : !mark)) error.message = withMore(error.message.replace(' All changes will be rolled back.', ''), NOT_ALONE);
      throw this._withLoss(session, error);
    } finally {
      // Turning autocommit on commits, so a connection that did not take its changes back is not used again.
      if (own && session.connection === connection) await connection.setAutocommit(true).catch(() => this._abandon(session, connection));
      session.controller = undefined;
      this._revision++;
      this._observe(session);
    }
  }

  /** Gives a savepoint up. One that stays harms nobody but Derby; a lost connection is another matter. */
  async _release(connection, { release }) {
    if (release) await connection.run(release, { maxRows: 1 }).catch(error => { if (!isOpen(connection)) throw error; });
  }
  /** Goes back to a savepoint. False when the engine does not know it any more, as after a deadlock. */
  async _goBack(connection, mark) {
    try { await connection.run(mark.back, { maxRows: 1 }); } catch { return false; }
    await this._release(connection, mark).catch(() => {});
    return true;
  }
  /** A connection that is lost during the commit leaves open whether the server has done it. */
  async _commit(session, connection) {
    try { await connection.commit(); }
    catch (error) { if (!isOpen(connection)) { session.changed = false; error.message = withMore(error.message, UNSURE); } throw error; }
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
  /** The same for what changes something: it does not go on before its user knows that earlier changes are gone. */
  async _ready(id) { this._assertKept(this._session(id)); return this._idle(id); }
  _expect(session, expected) {
    if (expected !== undefined && session.connectionId !== expected) throw fail('ROCKETBRAIN_DATABASE', 'This console reconnected after its menu opened. Open the menu again.');
  }
  async _change(id, expectedConnectionId, action) {
    const { session, connection } = await this._ready(id);
    this._expect(session, expectedConnectionId);
    try { await action(connection, session); }
    // What is refused here is no statement in the middle of a run: its user goes on with new changes.
    catch (error) { this._withLoss(session, error); session.isPart = false; this._observe(session); error.state = this._state(session); throw error; }
    this._observe(session);
    return this._state(session);
  }
  commit({ sessionId, expectedConnectionId, beforeCommit } = {}) {
    return this._change(sessionId, expectedConnectionId, async (connection, session) => {
      if (FAILS_WHOLE.has(this.dialect) && connection.state().inTransaction) await connection.run('SELECT 1', { maxRows: 1 }).catch(error => {
        if (!isOpen(connection)) throw error;
        throw fail('ROCKETBRAIN_TRANSACTION_FAILED', `Nothing was committed: a statement of this transaction failed, and ${connection.server.product} takes back all of its changes then. Roll back and make them again.`);
      });
      this._assertWhole(session);
      beforeCommit?.();
      await this._commit(session, connection);
    });
  }
  rollback({ sessionId, expectedConnectionId } = {}) {
    // What a lost connection took with it is taken back already.
    const session = this._session(sessionId);
    if (this._isLost(session)) session.lost = false;
    session.isPart = false;
    return this._change(sessionId, expectedConnectionId, connection => connection.rollback());
  }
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
      // A driver that cannot change it is no reason to write: then the statements are refused here (_assertAllowed).
      await this._outside(session, connection, () => connection.setReadOnly(readOnly)).catch(error => { if (!isOpen(connection) || !readOnly && connection.state().readOnly) throw error; });
      session.readOnly = readOnly;
      if (readOnly || !session.isOpenedReadOnly || this.engine !== 'sqlite') return;
      // SQLite opened the file itself for reading only, and that stays so for this connection.
      await this._abandon(session, connection);
      try { await this._connect(session); } catch (error) { session.readOnly = true; throw error; }
    });
  }
  async getTransactionIsolation({ sessionId } = {}) { const { session } = await this._idle(sessionId); return this._state(session); }
  setTransactionIsolation(level, { sessionId, expectedConnectionId, beforeChange, selection = 'explicit' } = {}) {
    return this._change(sessionId, expectedConnectionId, async (connection, session) => {
      if (connection.state().inTransaction) throw fail('ROCKETBRAIN_DATABASE', 'Commit or roll back before changing the isolation level.');
      beforeChange?.();
      await this._outside(session, connection, () => connection.setIsolation(level)); session.isolation = selection === 'explicit' ? level : undefined;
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
      if (schema === session.database) { session.astray = undefined; return; }
      if (!this._source.switches) throw fail('ROCKETBRAIN_UNSUPPORTED', `${connection.server.product} has no current schema to change.`);
      beforeChange?.();
      await this._switch(connection, schema); session.astray = undefined;
    });
  }

  /** Where the reader finds the tables of a database, or of the one it is in itself. */
  _place(connection, database, diagram) {
    // SQL Server's console switches catalogs, but its tree and diagrams
    // group tables by schema inside that catalog.
    if (diagram && this.dialect === 'sqlserver') {
      const { catalog, schema } = connection.state(), name = database || schema;
      if (!name || !catalog || diagram.catalog && diagram.catalog !== catalog) throw Error('Choose a schema in the connected SQL Server database.');
      return { name, where: { catalog, schema: name } };
    }
    const name = database ?? this._name(connection.state());
    return { name, where: this._source.switches === 'catalog' ? { catalog: name } : { catalog: connection.state().catalog ?? '', schema: name } };
  }
  /**
   * Tables and columns for completion and inspections, read beside the consoles so that none of them waits. Of a very large schema only a part
   * of the tables comes with its columns, and those of `named`; the others are `unread`. `all` reads every column, for what works on whole tables.
   * The drivers of Oracle, H2 and Derby list the synonyms with the tables, often without columns, and HSQLDB is asked for them.
   */
  async metadata(database, { named = [], all: isWhole = false, diagram, verifyRows } = {}) {
    this._open();
    const connection = await this._reader(), { name, where } = this._place(connection, database, diagram);
    const { tables: listed, truncated } = await connection.tables({ ...where, limit: MOST_TABLES, ...(this.dialect === 'sqlite' && { withLinks: true }) });
    if (this.dialect === 'hsqldb') listed.push(...await synonymsOf(connection, name));
    // Firebird keeps its own tables beside those of the user, and its driver names them first.
    const isOfSystem = item => /^SYSTEM\b/u.test(item.kind ?? ''), system = listed.filter(isOfSystem), tables = system.length ? [...listed.filter(item => !isOfSystem(item)), ...system] : listed;
    const { columns, truncated: isCut } = isWhole || tables.length <= TABLES_AHEAD ? await connection.columns({ ...where, limit: isWhole ? MOST_COLUMNS : COLUMNS_AHEAD }) : { columns: [], truncated: true };
    if (diagram && this.dialect === 'sqlserver') {
      const outside = item => item.catalog !== where.catalog || item.schema !== where.schema;
      if (tables.some(outside) || columns.some(outside)) throw Error('The driver returned objects outside the selected schema.');
    }
    // Look at the JDBC qualifiers before grouping by name loses them and can hide duplicate rows.
    verifyRows?.(tables, columns);
    const objects = new Map(tables.map(item => [item.name, { name: item.name, kind: /VIEW/u.test(item.kind ?? '') ? 'view' : 'table', comment: item.comment, columns: [], indexes: [], foreignKeys: [], checks: [], ...(item.virtual && { virtual: true }), ...(isOfSystem(item) && { system: true }), ...(/SYNONYM/u.test(item.kind ?? '') && { synonym: true }) }]));
    if (this.dialect === 'sqlite') for (const item of tables) if (item.foreignKeys) objects.get(item.name).foreignKeys = item.foreignKeys;
    // Which columns are the key decides in PostgreSQL what may stand beside a GROUP BY. Its driver tells the keys of a schema at once, the others would be asked for each table.
    const keys = this.dialect === 'postgresql' && !isCut && connection.schemaKeys ? await connection.schemaKeys(where).catch(error => { if (connection.closed()) throw error; }) : undefined;
    for (const column of columns) { const own = objects.get(column.table)?.columns; own?.push(columnOf(keys ? { ...column, primaryKey: Boolean(keys.get(column.table)?.includes(column.name)) } : column, own.length, this.dialect)); }
    if (isCut) {
      // The table where the reading stopped may have more columns than came.
      const last = objects.get(columns.at(-1)?.table);
      if (last) last.columns = [];
      for (const object of objects.values()) if (!object.columns.length) object.unread = true;
    }
    // Only names, not the full routine definitions expected by navigation and refactoring.
    const readNames = async kind => {
      if (!connection[kind] || !['h2', 'hsqldb', 'derby', 'postgresql', 'firebird', 'duckdb'].includes(this.dialect)) return undefined;
      try { return await connection[kind](where); }
      catch (error) { if (connection.closed()) throw error; return { [kind]: [], truncated: true }; }
    };
    // Without all tables and columns a key would lead nowhere. A diagram reads its own.
    const hasKeys = !isCut && !truncated && !diagram && await readKeys(connection, this.dialect, name, objects);
    const programs = await readNames('routines'), counters = await readNames('sequences'), types = await readNames('types');
    if (programs && !diagram) await readArguments(connection, this.dialect, name, programs.routines);
    const all = [...objects.values()], hasUnread = all.some(item => item.unread);
    const catalog = { database: name, dialect: this.dialect, ...(diagram && this.dialect === 'sqlserver' && { catalog: where.catalog }),
      ...(this.dialect === 'h2' && connection.server.names && { naming: connection.server.names }),
      serverVersion: connection.server.version, revision: this._revision, loadedAt: new Date().toISOString(), scope: 'database', visibility: 'current-account',
      tables: all.filter(item => item.kind !== 'view'), views: all.filter(item => item.kind === 'view'), routines: programs?.routines ?? [], triggers: [],
      ...(counters && { sequences: counters.sequences }), ...(types && { types: types.types }),
      coverage: { tables: truncated ? 'partial' : 'loaded', columns: hasUnread ? 'partial' : 'loaded', ...(hasKeys && { foreignKeys: 'loaded' }), ...(programs && { routineNames: programs.truncated ? 'partial' : 'loaded' }),
        ...(counters && { sequences: counters.truncated ? 'partial' : 'loaded' }), ...(types && { types: types.truncated ? 'partial' : 'loaded' }) },
      warnings: [], complete: !truncated && !hasUnread && !programs?.truncated && !counters?.truncated && !types?.truncated, limitations: [] };
    const missing = hasUnread ? named.filter(table => objects.get(table)?.unread) : [];
    return missing.length ? withColumns(catalog, await this.columnsOf(missing, name)) : catalog;
  }
  /** The schemas whose names can stand before that of a table. None where the engine has no schemas, or where the name before the dot is another one. */
  async schemaNames() {
    this._open(); if (this._source.switches !== 'schema') return [];
    return [...new Set((await (await this._reader()).schemas()).map(item => item.name).filter(Boolean))];
  }
  /** The columns of some tables of the database that metadata read: a Map of the tables with their columns. */
  async columnsOf(names, database) {
    this._open();
    const connection = await this._reader(), { where } = this._place(connection, database), found = new Map();
    for (const table of names) {
      // A view may stand on a table that is gone. It has no columns to tell, and the others have.
      const { columns } = await connection.columns({ ...where, table }).catch(error => { if (connection.closed()) throw error; return { columns: [] }; });
      found.set(table, columns.map((column, at) => columnOf(column, at, this.dialect)));
    }
    return found;
  }
  /** The foreign keys of tables of the database that metadata read, one table after the other: { table: [link] }. */
  async foreignKeys(names, database, diagram) {
    this._open();
    const connection = await this._reader(), { where } = this._place(connection, database, diagram), found = {};
    if (!connection.links) return found;
    for (const table of names) found[table] = await connection.links({ ...where, table }).catch(() => []);
    return found;
  }
  /** What Database Explorer shows of a table, `object`: { catalog, schema, name } as it was listed. Many of them are read faster here than by a process for each. */
  async describe(object, { signal } = {}) {
    this._open();
    const connection = await this._reader();
    if (signal?.aborted) throw fail('ROCKETBRAIN_CANCELLED', 'The statement was cancelled.');
    return connection.report({ operation: 'describe', object, signal });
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
    const previous = session.connection; session.connection = undefined; session.changed = session.lost = false;
    await previous?.close();
    await this._connect(session);
    return this._state(session);
  }
  async closeSession(id) {
    const session = this._sessions.get(id);
    if (!session) return;
    this._sessions.delete(id); this._clock?.forget(session); session.controller?.abort();
    await session.connection?.close();
  }
  async dispose() {
    if (this._disposed) return;
    this._disposed = true;
    this._clock?.dispose(); this._watching?.dispose();
    const sessions = [...this._sessions.values()]; this._sessions.clear();
    await Promise.allSettled([...sessions.map(session => { session.controller?.abort(); return session.connection?.close(); }), this._metadataConnection?.close()]);
    await this._source.close?.();
  }
}

for (const name of ['explainGroundedQuery', 'previewScript', 'runScript', 'describeScript', 'discardScript']) {
  LiveConsoleService.prototype[name] = async function unsupported() { throw fail('ROCKETBRAIN_UNSUPPORTED', 'This action reads MySQL and MariaDB data sources.'); };
}
async function postgreSqlPlan(service, sql, { sessionId, expectedConnectionId, assertCurrent, cancellation }, measured) {
  const { capturePostgreSqlPlan } = require('../postgresql-console-plan');
  const session = service._session(sessionId), connection = session.connection;
  const { database, catalog } = session;
  if (session.controller) throw fail('ROCKETBRAIN_SESSION_BUSY', 'This console already has a running query.');
  // Ctrl+F2, closing this console and cancelling the progress notification
  // must all stop the plan connection without touching the original transaction.
  const controller = session.controller = new AbortController();
  const current = () => {
    assertCurrent?.();
    service._expect(session, expectedConnectionId);
    if (service._session(sessionId) !== session || connection !== session.connection || !isOpen(connection) ||
        session.controller !== controller || session.database !== database || session.catalog !== catalog) throw Error('The console is busy or changed. Explain the query again.');
  };
  try {
    current();
    const plan = await capturePostgreSqlPlan(service._source, sql, { database, catalog, measured, cancellation, controller, assertCurrent: current });
    if (controller.signal.aborted || cancellation?.isCancellationRequested) throw Error('Explain Plan was cancelled.');
    current();
    return plan;
  } finally { if (session.controller === controller) session.controller = undefined; }
}
LiveConsoleService.prototype.measureQueryPlan = async function measureQueryPlan(sql, options = {}) {
  if (this.engine !== 'postgresql') throw fail('ROCKETBRAIN_UNSUPPORTED', 'Explain Analyse reads MySQL, MariaDB and PostgreSQL data sources.');
  if (options.confirmed !== true) throw Error('Approve execution before measuring this PostgreSQL query.');
  return postgreSqlPlan(this, sql, options, true);
};
LiveConsoleService.prototype.explainQueryPlan = async function explainQueryPlan(sql, options = {}) {
  const { assertCurrent, format = 'json' } = options;
  if (this.engine === 'postgresql' && format === 'json') return postgreSqlPlan(this, sql, options, false);
  // SQLite's two EXPLAIN statements read the metadata connection. Neither executes the statement.
  if (this.dialect !== 'sqlite' || format !== 'json') throw fail('ROCKETBRAIN_UNSUPPORTED', 'Explain Plan reads PostgreSQL, MySQL, MariaDB and SQLite data sources.');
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

module.exports = { LiveConsoleService, MOST_ROWS };
