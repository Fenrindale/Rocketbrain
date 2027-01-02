'use strict';
const {SchemaDesigner}=require('./schema-designer');
const {SchemaObjectEditor}=require('./object-editor');

const { performance } = require('node:perf_hooks');
const { AsyncLocalStorage } = require('node:async_hooks');
const { validateQuery, validateReadQuery, parameters, tokenize } = require('./sql-policy');
const { describeStatement } = require('./sql-lexis');
const { runsAgain } = require('./run-again');
const { operationOf, outcomeOf, driverActivity } = require('./activity-log');
const { readMetadata, attachCheckMetadata, readForeignKeyTargetCatalog, readRelationshipJoinCatalog } = require('./metadata');
const { autoLevel } = require('./introspection-levels');
const { readCatalogRefresh } = require('./catalog-refresh');
const { canReuse, hasRetainedObjects, originOf, observeOrigin, rememberOrigin } = require('./catalog-origin');
const { readRelatedCatalog } = require('./related-rows');
const { readJoinCatalog } = require('./join-catalog');
const { isolationLevel, serverIsolationLevel } = require('./transaction-isolation');
const { localDriverOptions } = require('./local-transport');
const { driverDetails } = require('./connection-test-diagnostics');
const { geometryType, preserveGeometry, captureGeometry } = require('./result-map');
const { vectorType, vectorResultText } = require('./vector-result');
const { TableEditor } = require('./grid');
const { SchemaRenamer } = require('./schema-rename');
const { SchemaRecovery } = require('./schema-recovery');
const { SchemaApplier } = require('./schema-apply');
const scriptEngine=require('./sql-script');
const { transactionSql,assertTransactionStart,reject:transactionError }=require('./sql-script-transaction');
const { inferScriptParameters } = require('./parameter-inference');
const routineCall = require('./routine-call');
const { reviewScriptCall } = require('./sql-script-call');
const routinePackage = require('./routine-package');
const { contextOf: objectSourceContext } = require('./object-source');
const { collectRoutineResults, maxBytes: maxRoutineResultBytes } = require('./routine-call-stream');
const {randomUUID}=require('node:crypto');
const { normalizeRdsIam, validateRdsIamRoute, createRdsIamHandshake, handshakeTimeout } = require('./rds-iam');
const azureEntra = require('./azure-mysql-entra');
const { normalizeWriteProtection, protectionError, requireConnectionMode, requireStatementScope,tableProtection,verifyCallableScope } = require('./write-protection');
const { columnDefinition } = require('./grid');
const { sessionLifecycle, initializationStatements } = require('./session-lifecycle');
const { startupStatements } = require('./source-options');
const { createIdleClock } = require('./idle-clock');
const { MODES, sessionControl, sessionOwner, sessionModeChange } = require('./session-control');
const { observeServerTls, reviewedTls, guardBeforeAuthentication, changedPeer } = require('./server-tls-trust');
const MAX_RESULT_BYTES = 4 * 1024 * 1024, HANDED_BYTES = 1024 * 1024;
// What one reading of a console or of the tab of a table takes, the same as in live/console-service.js. Every other question stays with less.
const GRID_ROWS = 200000, GRID_BYTES = 64 * 1024 * 1024;
/** One question about a whole schema, such as the one for its columns, may take this much and this long. Its rows come in parts. */
const SCHEMA_BYTES = 64 * 1024 * 1024, SCHEMA_MS = 120000;
// Rows past the page are read and dropped so the console connection and its transaction stay open, as in DataGrip.
// A result far larger than a page still closes the connection rather than streaming it all.
const MAX_SKIPPED_ROWS = 100000;
// A console statement runs until it ends or is cancelled, as in DataGrip; one day bounds a forgotten one.
const MAX_TIMEOUT_MS = 24 * 60 * 60 * 1000;
// A statement of the startup script of a data source.
const STARTUP_MS = 60000;
const METADATA_ID = '__rocketbrain_metadata__';
const MAX_PROTECTED_DEPENDENCIES = 128;
const CASCADE_RULES = new Set(['CASCADE', 'SET NULL', 'SET DEFAULT']);
const FOREIGN_KEY_RULES = new Set(['RESTRICT', 'NO ACTION', ...CASCADE_RULES]);
const quoteIdentifier = name => {
  const quote = String.fromCharCode(96);
  return quote + name.replaceAll(quote, quote + quote) + quote;
};
function fail(code, message, extra = {}) { return Object.assign(new Error(message), { code, ...extra }); }
function limits(options = {}) {
  const maxRows = options.maxRows ?? 500, timeoutMs = options.timeoutMs ?? 5000, skipRows = options.skipRows ?? 0, mostRows = options.direct === true ? GRID_ROWS : 5000;
  if (!Number.isInteger(maxRows) || maxRows < 1 || maxRows > mostRows) throw new Error('maxRows must be an integer from 1 to ' + mostRows + '.');
  if (!Number.isInteger(timeoutMs) || timeoutMs < 10 || timeoutMs > MAX_TIMEOUT_MS) throw new Error('timeoutMs must be an integer from 10 to ' + MAX_TIMEOUT_MS + '.');
  // -maxRows asks for the last rows.
  if (!Number.isSafeInteger(skipRows) || skipRows < 0 && skipRows !== -maxRows) throw new Error('skipRows must be a non-negative integer.');
  return { maxRows, timeoutMs, skipRows, ...(options.direct === true && { mostBytes: GRID_BYTES }) };
}
function connectionOptions(config) {
  if (!config || typeof config !== 'object') throw new Error('A MySQL connection is required.');
  const local = localDriverOptions(config);
  for (const key of local ? ['user'] : ['host', 'user']) {
    if (typeof config[key] !== 'string' || !config[key].trim() || config[key].length > 1024) throw new Error('Enter a valid MySQL ' + key + '.');
  }
  if (typeof config.database !== 'string' || config.database.length > 1024 || /[\0\r\n]/u.test(config.database))
    throw new Error('Enter a valid MySQL database or leave it empty to select a schema after connecting.');
  const port = config.port ?? 3306;
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Enter a port from 1 to 65535.');
  if (config.password !== undefined && typeof config.password !== 'string') throw new Error('The password must be text.');
  if (config.readOnly !== undefined && typeof config.readOnly !== 'boolean') throw new Error('readOnly must be a boolean.');
  if (config.ssl && (typeof config.ssl !== 'object' || config.ssl.rejectUnauthorized === false)) throw new Error('TLS certificate verification must remain enabled.');
  // MySQL treats Unix sockets as secure for full SHA-2 authentication. Windows named pipes require RSA exchange.
  const pipeAuth = config.transport?.kind === 'named-pipe' ? {
    authPlugins: { caching_sha2_password: require('mysql2').authPlugins.caching_sha2_password({ overrideIsSecure: false }) }
  } : undefined;
  return {
    ...(local || { host: config.host.trim(), port }), user: config.user, database: config.database, password: config.password || '',
    ...pipeAuth,
    ...(config.ssl ? { ssl: { rejectUnauthorized: true, ...(typeof config.ssl.ca === 'string' ? { ca: config.ssl.ca } : {}) } } : {}),
    multipleStatements: false, rowsAsArray: true, supportBigNumbers: true, bigNumberStrings: true,
    dateStrings: true, jsonStrings: true, charset: 'utf8mb4', connectTimeout: 5000, enableKeepAlive: true,
    flags: '-LOCAL_FILES', decimalNumbers: false,
  };
}
/** An error that ends a login. The driver has one table of numbers, that of MySQL, and this one means a locked account when MariaDB says it there. */
const atLogin = error => error?.errno === 4151 ? Object.assign(Error(error.message), error, { code: 'ER_ACCOUNT_HAS_BEEN_LOCKED' }) : error;
function safeError(error, serverVersion = error?.serverVersion, direct = false) {
  const code = typeof error?.code === 'string' ? error.code : '';
  if (code.startsWith('ROCKETBRAIN_')) return error;
  const messages = {
    ER_ACCESS_DENIED_ERROR: 'MySQL rejected the user name or password.',
    ER_DBACCESS_DENIED_ERROR: 'This MySQL user cannot access the selected database.',
    ER_BAD_DB_ERROR: 'The selected MySQL database does not exist.',
    ER_ACCOUNT_HAS_BEEN_LOCKED: 'The account of this user is locked on the database server.',
    ECONNREFUSED: 'The MySQL server refused the connection. Check its address and port.',
    ENOENT: 'The database socket or named pipe is unavailable. Check that the local server is listening.',
    EACCES: 'The database transport was denied by the operating system. Check the socket or pipe permissions.',
    EPERM: 'The database transport was denied by the operating system. Check the socket or pipe permissions.',
    ENOTFOUND: 'The MySQL server address could not be found.',
    ETIMEDOUT: 'The MySQL connection timed out.',
    PROTOCOL_CONNECTION_LOST: 'The database connection was lost. Reconnect this console explicitly; a write may have completed.',
    ER_PARSE_ERROR: 'MySQL could not parse the query. Check its syntax and database dialect.',
    ER_NO_SUCH_TABLE: 'A table used by the query does not exist in the selected database.',
    ER_BAD_FIELD_ERROR: 'A column used by the query could not be found.',
    ER_DUP_ENTRY: 'The change conflicts with an existing unique or primary key.',
    ER_LOCK_DEADLOCK: 'The server detected a deadlock. Inspect the transaction state before retrying.',
    ER_LOCK_WAIT_TIMEOUT: 'The server lock wait timed out. Inspect the transaction state before retrying.',
    ER_CANT_EXECUTE_IN_READ_ONLY_TRANSACTION: 'The server refused this operation in a read-only transaction.',
    ER_QUERY_INTERRUPTED: 'The database query was interrupted.',
    ER_QUERY_TIMEOUT: 'The server stopped the query at its time limit.',
    ER_STATEMENT_TIMEOUT: 'The server stopped the query at its time limit.',
    HANDSHAKE_SSL_ERROR: 'The MySQL TLS connection failed. Check the server certificate.',
    SELF_SIGNED_CERT_IN_CHAIN: 'The MySQL TLS certificate is not trusted. Supply the issuing CA certificate.',
    DEPTH_ZERO_SELF_SIGNED_CERT: 'The MySQL TLS certificate is not trusted. Supply the issuing CA certificate.',
    CERT_HAS_EXPIRED: 'The MySQL TLS certificate has expired.',
  };
  const publicCode = /^[A-Z][A-Z0-9_]{0,70}$/.test(code) ? code : 'MYSQL_ERROR';
  // A console shows its user what the server answered to their own statement: [42S02][1146] Table 'shop.box' doesn't exist
  if (direct && typeof error?.sqlMessage === 'string' && error.sqlMessage && Number.isInteger(error.errno)) {
    return fail(publicCode, `[${error.sqlState || 'HY000'}][${error.errno}] ${error.sqlMessage}`, { fatal: Boolean(error.fatal), ...driverDetails(error, serverVersion) });
  }
  return fail(publicCode, messages[code] || 'The MySQL operation failed (' + publicCode + ').',
    { fatal: Boolean(error?.fatal), ...driverDetails(error, serverVersion) });
}
function cellValue(value) {
  if (value == null) return null;
  if (Buffer.isBuffer(value)) return '0x' + value.toString('hex');
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'bigint') return value.toString();
  if (['string', 'number', 'boolean'].includes(typeof value)) return value;
  return JSON.stringify(value);
}
function preserveNativeResult(field, next) {
  // Use the protocol NULL marker and original float32 bytes for native VECTOR fields.
  return field.type === 'VECTOR' ? field.buffer() : preserveGeometry(field, next);
}
function newSession(id, readOnly, database) {
  return { id, readOnly, database, schemaRevision: 0, autocommit: true, inTransaction: false, transactionState: 'idle',
    temporaryNames: false,
    transactionIsolation: null, transactionIsolationSelection: 'database-default',
    outcomeUnknown: false, needsReconnect: false, connected: false, connection: null, connectionId: null,
    queue: Promise.resolve(), active: null, closed: false, cancellationVersion: 0 };
}
function changesTransactionIsolation(sql) {
  // A raw SET can precede the first SHOW SESSION VARIABLES. In that case the
  // effective value alone cannot prove that the connection still uses its default.
  if (typeof sql !== 'string' || !/^\s*(?:SET\b|\/\*|--|#)/i.test(sql)) return false;
  let tokens;
  try { tokens = tokenize(sql, false); } catch { return false; }
  if (tokens[0]?.upper !== 'SET') return false;
  return tokens.some((token, index) =>
    ['TRANSACTION_ISOLATION', 'TX_ISOLATION'].includes(token.upper) ||
    token.kind === 'variable' && /^@@(?:(?:SESSION|LOCAL|GLOBAL)\.)?(?:TRANSACTION_ISOLATION|TX_ISOLATION)$/i.test(token.value) ||
    token.upper === 'TRANSACTION' && tokens[index + 1]?.upper === 'ISOLATION' &&
      tokens[index + 2]?.upper === 'LEVEL');
}

/**
 * Each named console pins one connection. No user statement is retried.
 * A bounded result may destroy its connection; result.state makes that explicit.
 * The SQL policy is not a sandbox for privileged server UDFs.
 * `options`, `reportStartup` and `begins` are those of LiveConsoleService (live/console-service.js).
 */
class MysqlService {
  constructor(config, { createConnection, reportActivity, reportSession, mintIamToken, mintAzureToken, sharedSessionId = 'default', options, reportStartup = () => {}, begins = false, clock } = {}) {
    this._options = connectionOptions(config);
    this._sourceOptions = options; this._reportStartup = reportStartup; this._begins = begins;
    if (options) {
      const isFree = session => !session.pendingOperations && !session.active && !session.scriptRunning;
      this._clock = createIdleClock({ read: options.read, isOpen: session => !this._disposed && Boolean(session.connection) && session.connected && this._sessions.get(session.id) === session, isFree,
        isIdle: session => isFree(session) && !session.inTransaction && !session.outcomeUnknown, ping: session => this._ping(session), rest: session => this._rest(session), ...clock });
      this._watching = options.onDidChange?.(() => this._clock.wake());
    }
    this._sessionLifecycle = sessionLifecycle(config.sessionLifecycle);
    this._initialization = this._sessionLifecycle ? initializationStatements(this._sessionLifecycle.initialSql) : [];
    this._writeProtection = normalizeWriteProtection(config.writeProtection);
    const security = require('./connection-security').connectionSecurity(config);Object.assign(this._options,security.options);this._connectionCleanup=security.dispose;
    // Where the tunnel of the data source begins, for the programs of the vendor (native-dump.js).
    this._tunnelEndpoint=security.endpoint;
    if (config.auth?.kind === 'password-free') {
      if (Object.keys(config.auth).length !== 1 || this._options.password) {
        throw fail('ROCKETBRAIN_PASSWORD_FREE_ACCOUNT', 'Password-free authentication takes only an explicit database user.');
      }
      this._passwordFreeUser = this._options.user;
    } else if (azureEntra.usesAzureMysqlEntra(config)) {
      const auth = azureEntra.normalizeAzureMysqlEntra(config.auth);
      const { host } = config;
      azureEntra.validateAzureMysqlRoute(config, config.ssl);
      if (security.options.stream || config.password) {
        throw fail(azureEntra.code, 'Use direct verified TLS and the selected Azure CLI account for Microsoft Entra authentication.');
      }
      this._azureEntra = () => azureEntra.createAzureMysqlEntraHandshake({ host, auth }, mintAzureToken);
    } else if (config.auth !== undefined) {
      const auth = normalizeRdsIam(config.auth);
      const { host, user, port = 3306 } = config;
      validateRdsIamRoute({ ...config, auth }, config.ssl);
      if (!config.ssl.ca || security.options.stream || config.password) {
        throw fail('ROCKETBRAIN_RDS_IAM', 'Use the AWS RDS CA bundle and direct TLS with IAM authentication.');
      }
      this._rdsIam = () => createRdsIamHandshake({ host, user, port, auth }, mintIamToken);
    }
    this._expectedTls = reviewedTls(config);
    this._defaultReadOnly = this._writeProtection?.connectionReadOnly || config.readOnly !== false;
    this._createConnection = createConnection || (options => require('mysql2').createConnection(options));
    this._reportActivity = reportActivity;
    this._reportSession = reportSession;
    this._sessionContext = new AsyncLocalStorage();
    this._sessionControl = sessionControl(config.sessionControl);
    this._sharedSessionId = this._id(sharedSessionId);
    this._sessions = new Map([['default', newSession('default', this._defaultReadOnly, this._options.database)]]);
    if (this._sharedSessionId !== 'default') {
      this._sessions.set(this._sharedSessionId, newSession(this._sharedSessionId, this._defaultReadOnly, this._options.database));
    }
    this._metadataSession = this._sessionControl === MODES.SINGLE_SHARED
      ? this._sessions.get(this._sharedSessionId) : newSession(METADATA_ID, true, this._options.database);
    this._catalogConnections = new WeakMap();
    this._documentationReaders = new WeakMap();
    this._disposed = false; this._revision = 0; this._stoppedReads = 0;
    this._editor = new TableEditor(this);
    this._schemaRenamer = new SchemaRenamer(this,{createSession:newSession});
    this._schemaApplier = new SchemaApplier(this,{createSession:newSession});
    this._schemaRecovery = new SchemaRecovery(this,{createSession:newSession});
    this._schemaDesigner = new SchemaDesigner(this,{createSession:newSession});
    this._objectEditor = new SchemaObjectEditor(this,{createSession:newSession});
    this._scriptReviews=new Map();
  }
  _assertOpen() { if (this._disposed) throw new Error('The MySQL connection has been closed.'); }
  _id(id) {
    if (typeof id !== 'string' || !id || id.length > 2048 || id === METADATA_ID) throw new Error('Enter a valid console session ID.');
    return id;
  }
  _session(id = 'default') {
    this._assertOpen(); this._id(id);
    const session = this._sessions.get(id);
    if (!session) throw new Error('Open this console session before running SQL.');
    return session;
  }
  _state(session) {
    const { id, readOnly, autocommit, inTransaction, transactionState, transactionIsolation,
      transactionIsolationSelection, connectionId, database, schemaRevision, outcomeUnknown, needsReconnect } = session;
    // To its user a session that Auto-disconnect ended is as it was: whatever asks it next connects it.
    const connected = session.connected || Boolean(session.rested);
    return { id, readOnly, autocommit, inTransaction, transactionState, transactionIsolation,
      transactionIsolationSelection, connected, connectionId, database, schemaRevision, outcomeUnknown, needsReconnect, busy: Boolean(session.active||session.scriptRunning),
      ...(this._writeProtection && { writeProtection: structuredClone(this._writeProtection) }),
      ...(session.lifecycle && { lifecycle: { initializedStatements: session.lifecycle.initializedStatements,
        keepAliveChecks: session.lifecycle.keepAliveChecks, disconnectedByIdleTimeout: session.lifecycle.disconnectedByIdleTimeout } }) };
  }
  getSessionState(id = 'default') { return this._state(this._session(id)); }
  getSessionControl() { return this._sessionControl; }
  getPendingSessionControl() { return this._pendingSessionControl || null; }
  /** The session that the consoles of the shared modes have in common. */
  get sharedSessionId() { return this._sharedSessionId; }
  clientSessionId(kind, clientId) {
    return sessionOwner(this._sessionControl, kind, clientId, this._sharedSessionId);
  }
  applySessionControl(next, apply) {
    this._assertOpen();
    const change = sessionModeChange(this._sessionControl, next, apply);
    if (!change.changed) return { state: 'unchanged', mode: this._sessionControl };
    if (!change.disconnect) {
      this._pendingSessionControl = change.next;
      return { state: 'retained', mode: this._sessionControl, pendingMode: change.next };
    }
    const sessions = new Set([...this._sessions.values(), this._metadataSession]);
    if ([...sessions].some(session => session.active || session.scriptRunning || session.pendingOperations || session.outcomeUnknown)) {
      throw fail('ROCKETBRAIN_SESSION_BUSY', 'Finish active or uncertain database work before disconnecting sessions.');
    }
    const disconnected = [...sessions].filter(session => session.connected).map(session => ({
      id: session.id, connectionId: session.connectionId, hadTransaction: Boolean(session.inTransaction)
    }));
    for (const session of sessions) {
      if (session.connection) session.connection.destroy();
      session.connection = null; session.connected = false; session.closed = true;
      this._clearSessionTimers(session);
      this._editor.invalidate(session.id);
    }
    this._scriptReviews.clear();
    this._sessions = new Map([['default', newSession('default', this._defaultReadOnly, this._options.database)]]);
    if (this._sharedSessionId !== 'default') {
      this._sessions.set(this._sharedSessionId, newSession(this._sharedSessionId, this._defaultReadOnly, this._options.database));
    }
    this._sessionControl = change.next;
    this._pendingSessionControl = undefined;
    this._metadataSession = change.next === MODES.SINGLE_SHARED
      ? this._sessions.get(this._sharedSessionId) : newSession(METADATA_ID, true, this._options.database);
    this._catalogConnections = new WeakMap();
    this._revision++;
    return { state: 'disconnected', mode: change.next, disconnected };
  }
  getMetadataSessionState() {
    this._assertOpen();
    return this._state(this._metadataSession);
  }
  async openSession(id, { readOnly = this._defaultReadOnly } = {}) {
    this._assertOpen(); this._id(id);
    if (typeof readOnly !== 'boolean') throw new Error('readOnly must be a boolean.');
    requireConnectionMode(this._writeProtection, readOnly);
    let session = this._sessions.get(id);
    const isNew = !session;
    if (!session) {
      if (this._sessions.size >= 32) throw new Error('Close an unused console before opening more than 32 sessions.');
      this._sessions.set(id, session = newSession(id, readOnly, this._options.database));
    } else if (session.readOnly !== readOnly) throw new Error('Use setReadOnly to change an existing console mode explicitly.');
    return this._enqueue(session, async () => { await this._ensureConnection(session); if (isNew) await this._begin(session); return this._state(session); });
  }
  /** Transaction control of the data source, with which a console begins. */
  async _begin(session) {
    if (!this._begins || !this._sourceOptions) return;
    const { transaction, isolation } = this._sourceOptions.read();
    await this._restore(session, { autocommit: transaction !== 'manual', isolation });
  }
  async _restore(session, { autocommit = true, isolation }) {
    if (isolation) {
      await this._control(session, 'SET SESSION TRANSACTION ISOLATION LEVEL ' + isolationLevel(isolation));
      session.transactionIsolation = isolation; session.transactionIsolationSelection = 'explicit';
    }
    if (!autocommit) this._observe(session, await this._control(session, 'SET SESSION autocommit = 0'));
  }
  /** The time zone and the startup script of the data source. A statement that fails is told and left out, and the others run. */
  async _start(session) {
    const statements = this._sourceOptions && this._sessions.get(session.id) === session ? startupStatements(this._sourceOptions.read(), 'mysql') : [], wrong = [];
    if (!statements.length) return;
    for (const statement of statements) {
      try { await this._control(session, statement, STARTUP_MS, true, true); }
      catch (error) {
        if (!session.connected) throw error;
        wrong.push(error.message);
      }
    }
    // The script may have gone to another schema.
    const rows = await this._control(session, 'SELECT DATABASE()'), database = rows?.[0]?.[0] ?? '';
    if (Array.isArray(rows?.[0]) && database !== (session.database ?? '')) { session.database = database; session.schemaRevision++; }
    if (wrong.length) this._reportStartup(wrong);
  }
  async _ping(session) {
    await this._enqueue(session, async () => { await this._control(session, "SELECT 'keep alive'"); await this._refreshState(session); }, { lifecycleProbe: true });
  }
  /** Auto-disconnect: the connection ends without a word, and what is asked next makes another that is the same to the user (_wake). */
  _rest(session) {
    const { connection, connectionId, database, autocommit, transactionIsolation, transactionIsolationSelection } = session;
    session.rested = { connectionId, database, autocommit, transactionIsolation, transactionIsolationSelection };
    session.connection = null; session.connected = false;
    this._editor.invalidate(session.id);
    connection.destroy();
    this._reportSession?.();
  }
  async _wake(session) {
    const { rested } = session, { connectionId, database, autocommit, transactionIsolation, transactionIsolationSelection } = rested;
    let home;
    try {
      session.rested = undefined;
      session.database = this._options.database;
      await this._ensureConnection(session);
      home = session.database;
      await this._restore(session, { autocommit, isolation: transactionIsolationSelection === 'explicit' ? transactionIsolation : undefined });
      // The rows a console shows go on with the connection they were read by.
      session.connectionId = connectionId ?? session.connectionId;
      if (database && database !== session.database) {
        await this._control(session, 'USE ' + quoteIdentifier(database));
        session.database = database;
      }
    } catch (error) {
      if (session.closed || this._disposed) throw error;
      if (session.connected) {
        session.schemaRevision++;
        throw fail('ROCKETBRAIN_SESSION_SCHEMA', `The console was connected again and could not go back to ${database}. It works in ${home || 'no schema'} now. Choose the schema, then run this again.`);
      }
      // Nothing was asked of the server, so the next statement may try it again.
      Object.assign(session, { rested, ...rested, connection: null, connected: false, needsReconnect: false, inTransaction: false, transactionState: 'idle' });
      throw error;
    }
  }
  _enqueue(session, operation, { allowReconnect = false, lifecycleProbe = false } = {}) {
    this._assertOpen();
    if((this._schemaApplier?.applying||this._schemaRecovery?.applying||this._schemaDesigner?.applying||this._objectEditor?.applying)&&this._sessions.get(session.id)===session)throw fail('ROCKETBRAIN_SCHEMA_BUSY','Wait for the reviewed schema application before using this console.');
    const managed = this._sessionLifecycle && this._sessions.get(session.id) === session;
    if (managed && !lifecycleProbe) this._clearSessionTimers(session);
    session.pendingOperations=(session.pendingOperations||0)+1;
    const cancellationVersion = session.cancellationVersion;
    const pending = session.queue.then(async () => {
      this._assertOpen();
      if((this._schemaApplier?.applying||this._schemaRecovery?.applying||this._schemaDesigner?.applying||this._objectEditor?.applying)&&this._sessions.get(session.id)===session)throw fail('ROCKETBRAIN_SCHEMA_BUSY','Wait for the reviewed schema application before using this console.');
      if(this._schemaRenamer?.applying&&this._sessions.get(session.id)===session)throw fail('ROCKETBRAIN_SCHEMA_BUSY','Wait for the owned schema rename before using this console.');
      if (session.closed) throw new Error('This console session has been closed.');
      if (session.cancellationVersion !== cancellationVersion) throw fail('ROCKETBRAIN_CANCELLED', 'The queued console operation was cancelled before execution.');
      if (session.needsReconnect && !allowReconnect) throw fail('ROCKETBRAIN_RECONNECT_REQUIRED', 'This console lost its server session. Reconnect explicitly; temporary tables, variables and uncommitted changes cannot be restored.', { state: this._state(session) });
      const context = { session, active: true };
      return this._sessionContext.run(context, async () => {
        try {
          if (session.rested) { if (allowReconnect) session.rested = undefined; else await this._wake(session); }
          return await operation();
        }
        finally { context.active = false; }
      });
    });
    const tracked=pending.finally(()=>{
      session.pendingOperations--;
      if (!lifecycleProbe && !session.pendingOperations && this._sessions.get(session.id) === session) this._clock?.touch(session);
      if (!managed || !session.lifecycle || session.pendingOperations) return;
      if (!lifecycleProbe) session.lifecycle.lastUserActivity = performance.now();
      this._scheduleSessionTimers(session);
    });
    session.queue = tracked.catch(() => {});
    return tracked;
  }
  _observe(session, result) {
    if (!Number.isInteger(result?.serverStatus)) throw fail('ROCKETBRAIN_STATE_UNAVAILABLE', 'The server did not report transaction status. This console cannot safely continue.');
    session.autocommit = Boolean(result.serverStatus & 2);
    session.inTransaction = Boolean(result.serverStatus & 1);
    session.transactionState = session.inTransaction ? 'active' : 'idle';
  }
  _lose(session, reason, mayWrite = false, abort = true) {
    this._clearSessionTimers(session);
    const connection = session.connection, active = session.active;
    session.outcomeUnknown ||= !session.readOnly && (Boolean(session.inTransaction) || mayWrite || Boolean(active?.mayWrite));
    session.connection = null; session.connected = false; session.connectionId = null;
    session.transactionIsolation = null; session.transactionIsolationSelection = 'unknown';
    session.needsReconnect = true; session.inTransaction = null; session.transactionState = 'unknown';
    if (connection) connection.destroy();
    if (abort && active) active.abort(reason);
  }
  _clearSessionTimers(session) {
    const timer = session.lifecycle;
    if (!timer) return;
    clearTimeout(timer.keepAlive);
    clearTimeout(timer.idle);
    timer.keepAlive = timer.idle = undefined;
  }
  _scheduleSessionTimers(session) {
    if (this._disposed || session.closed || !session.connected || session.needsReconnect || this._sessions.get(session.id) !== session) return;
    const timer = session.lifecycle, connection = session.connection;
    const usable = () => !this._disposed && !session.closed && session.connection === connection && !session.pendingOperations && !session.active;
    const idle = () => usable() && !session.inTransaction && session.autocommit && !session.outcomeUnknown;
    const { keepAliveSeconds, idleSeconds } = this._sessionLifecycle;
    if (idleSeconds && idle() && !timer.idle) {
      const remaining = idleSeconds * 1000 - (performance.now() - timer.lastUserActivity);
      timer.idle = setTimeout(() => {
        timer.idle = undefined;
        if (!idle()) return;
        const error = fail('ROCKETBRAIN_IDLE_TIMEOUT', 'This idle console disconnected. Reconnect to open a fresh session.');
        this._editor.invalidate(session.id);
        this._lose(session, error);
        session.inTransaction = false;
        session.transactionState = 'idle';
        timer.disconnectedByIdleTimeout = true;
        this._reportSession?.();
      }, Math.max(1, remaining)).unref();
    }
    if (keepAliveSeconds && !timer.keepAlive) {
      timer.keepAlive = setTimeout(async () => {
        timer.keepAlive = undefined;
        if (!usable()) return;
        try {
          await this._enqueue(session, async () => {
            this._observe(session, await this._control(session, 'DO 0'));
            timer.keepAliveChecks++;
          }, { lifecycleProbe: true });
        } catch (error) {
          if (session.connection !== connection) return;
          if (error.code === 'ROCKETBRAIN_SCHEMA_BUSY') this._scheduleSessionTimers(session);
          else this._lose(session, error);
        }
      }, keepAliveSeconds * 1000).unref();
    }
  }
  async _ensureConnection(session) {
    requireConnectionMode(this._writeProtection, session.readOnly);
    if (session.connection && session.connected) return;
    if (session.needsReconnect) throw fail('ROCKETBRAIN_RECONNECT_REQUIRED', 'Reconnect this console explicitly before running SQL.');
    let connection, tlsGate;
    const azure = this._azureEntra?.();
    const tokenAuth = azure || this._rdsIam?.();
    const connectionError = error => tlsGate?.error ?? tokenAuth?.error() ?? safeError(session.connected ? error : atLogin(error),
      connection?._handshakePacket?.serverVersion ?? connection?._command?.handshake?.serverVersion);
    // An exact TLS review or token authentication needs current peer evidence on each physical connection.
    const options = tokenAuth || this._expectedTls
      ? { ...this._options, ...tokenAuth?.options, ssl: { ...this._options.ssl } } : { ...this._options };
    try {
      connection = this._createConnection(options);
      session.connection = connection;
      if (this._expectedTls) tlsGate = guardBeforeAuthentication(connection,this._options,this._expectedTls);
    } catch (error) { this._lose(session, safeError(error)); throw safeError(error); }
    connection.on('error', error => {
      if (session.connection !== connection) return;
      this._lose(session, connectionError(error), Boolean(session.active?.mayWrite));
      this._reportSession?.();
    });
    connection.on('end', () => {
      if (session.connection !== connection) return;
      this._lose(session, fail('ROCKETBRAIN_CONNECTION_LOST', 'The server closed this console connection. Reconnect explicitly.'), Boolean(session.active?.mayWrite));
      this._reportSession?.();
    });
    await new Promise((resolve, reject) => {
      let finished = false;
      const finish = error => { if (finished) return; finished = true; clearTimeout(timer); if (session.active === active) session.active = null; error ? reject(error) : resolve(); };
      const active = { mayWrite: false, abort: finish };
      session.active = active;
      // The tunnel of the data source may have to be opened again first.
      const timeout = azure ? azureEntra.handshakeTimeout : tokenAuth ? handshakeTimeout : this._tunnelEndpoint ? 30_000 : 5000;
      const timer = setTimeout(() => this._lose(session, fail('ROCKETBRAIN_TIMEOUT', 'The MySQL connection timed out. Reconnect this console.')), timeout);
      try {
        connection.connect(error => {
          if (finished) return;
          if (error) { this._lose(session, connectionError(error)); return; }
          if (tokenAuth && !tokenAuth.sent()) {
            this._lose(session, azure
              ? fail(azureEntra.code, 'The server did not authenticate this connection with a Microsoft Entra token.')
              : fail('ROCKETBRAIN_RDS_IAM', 'The server did not authenticate this connection with the RDS IAM token.'));
            return;
          }
          session.connected = true; session.connectionId = session.serverId = connection.threadId ?? null; session.temporaryNames = false; finish();
        });
      } catch (error) { this._lose(session, connectionError(error)); }
    });
    try {
      session.tlsEvidence=tlsGate ? tlsGate.evidence : this._options.ssl&&session.id===METADATA_ID
        ? observeServerTls(connection.stream,this._options) : null;
      if (tlsGate&&!session.tlsEvidence) throw changedPeer();
      if (this._passwordFreeUser) {
        const [row] = await this._control(session, 'SELECT CURRENT_USER()');
        const account = row?.[0];
        if (typeof account !== 'string' || account.lastIndexOf('@') < 0 ||
            account.slice(0, account.lastIndexOf('@')) !== this._passwordFreeUser) {
          throw fail('ROCKETBRAIN_PASSWORD_FREE_ACCOUNT', 'The server authenticated a different account. Check the selected database user.');
        }
      }
      await this._control(session, 'SET SESSION TRANSACTION ' + (session.readOnly ? 'READ ONLY' : 'READ WRITE'));
      if (this._sessionLifecycle) {
        session.lifecycle = { lastUserActivity: performance.now(), initializedStatements: 0, keepAliveChecks: 0,
          disconnectedByIdleTimeout: false };
        for (const sql of this._initialization) {
          try { await this._control(session, sql); }
          catch (error) { throw fail('ROCKETBRAIN_SESSION_INITIALIZATION', 'The server rejected a reviewed session initialization setting (' + error.code + ').'); }
          session.lifecycle.initializedStatements++;
        }
      }
      await this._start(session);
      await this._refreshState(session);
    } catch (error) { this._lose(session, error); throw error; }
  }
  _control(session, sql, timeoutMs = 5000, mayWrite = false, isOfUser = false) {
    if (changesTransactionIsolation(sql)) session.transactionIsolationSelection = 'unknown';
    if (this._writeProtection?.connectionReadOnly && /\bREAD[\s]+WRITE\b/i.test(sql)) {
      return Promise.reject(protectionError('This connection profile is locked to read-only mode.'));
    }
    return new Promise((resolve, reject) => {
      let finished = false, reportOutcome, outcome;
      const finish = (error, result) => {
        if (finished) return;
        finished = true; clearTimeout(timer);
        if (session.active === active) session.active = null;
        outcome = outcomeOf(error && (error.code || true));
        reportOutcome?.(outcome);
        if (error) reject(safeError(error, undefined, isOfUser)); else resolve(result);
      };
      const active = { mayWrite, abort: finish };
      session.active = active;
      const timer = setTimeout(() => this._lose(session, fail('ROCKETBRAIN_TIMEOUT', 'The session control timed out. Reconnect explicitly.')), timeoutMs);
      try {
        session.connection.query(sql, (error, result) => {
          if (error?.fatal) this._lose(session, safeError(error));
          else finish(error, result);
        });
        reportOutcome = this._activity(session, driverActivity(sql));
        if (finished) reportOutcome?.(outcome);
      }
      catch (error) { if (error?.fatal) this._lose(session, safeError(error)); else finish(error); }
    });
  }
  _activity(session, hint) {
    try {
      const finish = this._reportActivity?.(session, hint);
      if (typeof finish === 'function') return status => {
        try { finish(status); } catch { /* Activity reporting must never change the database outcome. */ }
      };
    } catch { /* A disabled or unavailable log is independent of SQL dispatch. */ }
    return undefined;
  }
  async _refreshState(session) {
    // mysql2's public streaming SELECT events omit EOF status. DO 0 is a
    // no-op without table access/implicit commit; its public ResultSetHeader
    // reports the server's IN_TRANS/AUTOCOMMIT bits after the user statement.
    try { this._observe(session, await this._control(session, 'DO 0')); }
    catch (error) { this._lose(session, error); throw error; }
  }
  // Console statements read DataGrip's 500-row page and run until they end or Cancel Running Statements stops them,
  // as DataGrip sets no query timeout. Another page runs the statement again with skipRows.
  get consoleQueryLimits() { return { maxRows: 500, timeoutMs: MAX_TIMEOUT_MS }; }
  get mostRows() { return GRID_ROWS; }
  async query(sql, options = {}) {
    const bounded = limits(options), values = parameters(options.values);
    const reviewedContext = options.expectedSqlMode !== undefined || options.expectedConnectionId !== undefined;
    if (reviewedContext && (!Array.isArray(options.expectedSqlMode) ||
        !Number.isSafeInteger(options.expectedConnectionId) || options.expectedConnectionId <= 0)) {
      throw fail('ROCKETBRAIN_SCRIPT_CONTEXT', 'A reviewed SQL mode and connection are required together.');
    }
    const expectedSqlMode = reviewedContext ? scriptEngine.normalizeMode(options.expectedSqlMode) : undefined;
    const session = this._session(options.sessionId);
    return this._enqueue(session, async () => {
      let sqlMode;
      if (reviewedContext) {
        const observed = await this._scriptContext(session);
        if (observed.connectionId !== options.expectedConnectionId ||
            observed.serverConnectionId !== String(options.expectedConnectionId) ||
            JSON.stringify(observed.sqlMode) !== JSON.stringify(expectedSqlMode)) {
          throw fail('ROCKETBRAIN_SCRIPT_CONTEXT',
            'The SQL mode or connection changed after parameter review. Open Parameters again.');
        }
        sqlMode = observed.sqlMode;
      }
      // A writable console sends what its user wrote, whatever it is. `direct` is how the console path asks for that.
      const direct = options.direct === true && !session.readOnly;
      const policy = direct ? describeStatement(sql, 'mysql') : validateQuery(sql, { readOnly: session.readOnly, ...(sqlMode && { sqlMode }) });
      // `page` says that the statement ran before and only other rows of it are wanted. A function such as REPLACE(…) or a FOR UPDATE changes nothing.
      if ((options.page === true || bounded.skipRows) && !runsAgain(sql, 'mysql')) throw fail('ROCKETBRAIN_PAGE_WRITE', 'Only a statement that reads rows can fetch another page.');
      if (policy.unboundedDml && options.allowUnboundedDml !== true) {
        throw fail('ROCKETBRAIN_UNBOUNDED_DML', 'Review the ' + policy.unboundedDml.command + ' without an outer WHERE clause before running it.');
      }
      await this._ensureConnection(session);
      let result, queryError;
      if (options.onRows) bounded.onRows = options.onRows;
      if (options.beforeSend) bounded.beforeSend = options.beforeSend;
      try { result = await this._stream(session, sql, values, bounded, policy.mayWrite, { category: 'query', operation: policy.first, ...(options.direct === true && { direct: true }) }); }
      catch (error) { queryError = error; }
      if (session.connected) {
        try { await this._refreshState(session); }
      catch (error) {
          if (policy.mayWrite) session.outcomeUnknown = true;
          if (!queryError) queryError = fail('ROCKETBRAIN_STATE_UNAVAILABLE', 'The statement finished but its transaction state could not be confirmed. Reconnect and inspect the database before rerunning a write.', { queryCompleted: Boolean(result) });
        }
      }
      if (policy.mayWrite) this._editor.invalidate(session.id);
      // USE moves the console to another schema, and DROP DATABASE may leave it without one.
      if (direct && ['USE', 'DROP'].includes(policy.first) && !queryError && session.connected) {
        try {
          const { database } = await this._scriptContext(session, { hasMoved: true });
          if ((database ?? '') !== session.database) { session.database = database ?? ''; session.schemaRevision++; }
        } catch { /* The statement ran. The next one observes the session again. */ }
      }
      if (queryError) { queryError.state = this._state(session); throw queryError; }
      if (options.direct === true) result.mostRows = GRID_ROWS;
      result.state = this._state(session); return result;
    });
  }
  /** Reads every row of a statement in parts: `each({ columns, fields, rows })` is awaited before more is read. Answers the number of rows. */
  async readRows(sql, { sessionId, size = 500, signal, expectedConnectionId, expectedSqlMode } = {}, each) {
    const stop = () => { void this.cancel(sessionId).catch(() => {}); };
    if (signal?.aborted) throw fail('ROCKETBRAIN_CANCELLED', 'The statement was cancelled.');
    signal?.addEventListener('abort', stop, { once: true });
    // What went wrong with the rows is the reason, not the connection that had to be given up for it.
    let reason;
    const onRows = async part => { try { await each(part); } catch (error) { reason = error; throw error; } };
    try { return { rowCount: (await this.query(sql, { ...this.consoleQueryLimits, sessionId, expectedConnectionId, expectedSqlMode, maxRows: size, direct: true, onRows })).given }; }
    catch (error) { throw reason ?? error; }
    finally { signal?.removeEventListener('abort', stop); }
  }
  /** SHOW CREATE is metadata here. The caller retains this transaction's
   * metadata lock until all source rows have been read or written. */
  async mysqlCopyDefinition({ schema, name }, { sessionId, expectedConnectionId, expectedSqlMode }) {
    if (![schema, name].every(n => typeof n === 'string' && n && n.length <= 64 && !/[\0\r\n\\]/u.test(n))) throw Error('Select a table to copy.');
    const session = this._session(sessionId);
    return this._enqueue(session, async () => {
      const check = () => {
        if (!session.connected || !session.inTransaction || session.outcomeUnknown || session.temporaryNames ||
            session.connectionId !== expectedConnectionId) throw Error('The table copy lost its transaction.');
      };
      check();
      const context = await this._scriptContext(session);
      if (context.serverConnectionId !== String(expectedConnectionId) || JSON.stringify(context.sqlMode) !== JSON.stringify(expectedSqlMode) ||
          context.sqlMode.some(mode => ['ANSI_QUOTES', 'NO_BACKSLASH_ESCAPES', 'ORACLE', 'NO_FIELD_OPTIONS', 'NO_KEY_OPTIONS', 'NO_TABLE_OPTIONS'].includes(mode))) {
        throw Error('Use standard MySQL or MariaDB quoting and table options to copy the structure.');
      }
      const read = async (sql, args = []) => {
        check();
        const result = await this._stream(session, sql, args, { maxRows: 2, timeoutMs: 10000 }, false,
          { category: 'metadata', operation: operationOf(sql) });
        await this._refreshState(session);
        check();
        if (result.truncated) throw Error('Incomplete definition for Copy Table.');
        return result.rows;
      };
      const table = `${quoteIdentifier(schema)}.${quoteIdentifier(name)}`;
      await read(`SELECT 1 FROM ${table} LIMIT 0`);
      const info = await read("SELECT TABLE_COLLATION FROM information_schema.TABLES WHERE TABLE_TYPE='BASE TABLE' AND ENGINE='InnoDB' " +
        'AND CAST(TABLE_SCHEMA AS BINARY)=CAST(? AS BINARY) AND CAST(TABLE_NAME AS BINARY)=CAST(? AS BINARY)', [schema, name]);
      if (info.length !== 1 || !info[0][0]) throw Error('Choose a permanent InnoDB table to copy.');
      const rows = await read(`SHOW CREATE TABLE ${table}`);
      if (rows.length !== 1 || rows[0].length !== 2 || rows[0][0] !== name) throw Error('The table changed. Open Import again.');
      return { sql: rows[0][1], collation: info[0][0], dialect: context.dialect };
    });
  }
  async createCatalogObject({ sql, schema, name, kind, guard } = {}) {
    const { validateCreateSql } = require('./confirm-create');
    validateCreateSql(sql, { schema, name, kind });
    if (typeof guard !== 'function') throw Error('Create requires a current data source.');
    const id = 'create-' + randomUUID();
    const check = () => { if (guard() === false) throw Error('The selected data source changed. Open Create again.'); };
    const lookup = kind === 'view'
      ? ['SELECT TABLE_TYPE FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?', [schema, name]]
      : ['SELECT SCHEMA_NAME FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = ?', [name]];
    let opened = false, attempted = false, acknowledged = false, failure, result;
    check();
    try {
      await this.openSession(id, { readOnly: false }); opened = true;
      check();
      const before = await this.query(lookup[0], { sessionId: id, values: lookup[1], maxRows: 2, timeoutMs: 5000 });
      if (before.truncated || before.rows.length) {
        throw Error('The server object already exists. Refresh Database Explorer.');
      }
      check();
      attempted = true;
      if (kind === 'view') {
        result = await this.query(sql, { sessionId: id, maxRows: 1, timeoutMs: 15000 });
      } else {
        // General SQL consoles intentionally forbid database administration.
        // This explicit path accepts only the narrow, validated CREATE target.
        const session = this._session(id);
        result = await this._enqueue(session, async () => {
          await this._ensureConnection(session);
          let response, error;
          try {
            response = await this._stream(session, sql, [], { maxRows: 1, timeoutMs: 15000 },
              true, { category: 'schema', operation: 'CREATE ' + kind.toUpperCase() });
          } catch (caught) { error = caught; }
          if (session.connected) {
            try { await this._refreshState(session); }
            catch (caught) {
              session.outcomeUnknown = true;
              if (!error) error = caught;
            }
          }
          this._editor.invalidate(session.id);
          if (error) throw error;
          return response;
        });
      }
      acknowledged = true;
      check();
      const after = await this.query(lookup[0], { sessionId: id, values: lookup[1], maxRows: 2, timeoutMs: 5000 });
      if (after.truncated || after.rows.length !== 1 ||
          (kind === 'view' && after.rows[0][0] !== 'VIEW') ||
          (kind !== 'view' && String(after.rows[0][0]).toLowerCase() !== name.toLowerCase())) {
        throw Object.assign(Error('The statement finished, but the created object could not be verified. Refresh Database Explorer before retrying.'),
          { outcomeUnknown: true });
      }
    } catch (error) {
      failure = error;
      if (attempted && acknowledged) failure.outcomeUnknown = true;
      if (attempted && !acknowledged && (this.getSessionState(id)?.outcomeUnknown ||
          ['ROCKETBRAIN_TIMEOUT', 'ROCKETBRAIN_CONNECTION_LOST', 'ROCKETBRAIN_STATE_UNAVAILABLE'].includes(error.code))) {
        failure.outcomeUnknown = true;
      }
    } finally {
      if (opened && !this._disposed) {
        try { await this.closeSession(id); }
        catch (error) { if (!failure) failure = error; }
      }
    }
    if (failure) { failure.ddlAttempted = attempted; throw failure; }
    return { ...result, verified: true };
  }
  /** What the server says of a session. `hasMoved`: the statement before may have changed its schema. */
  async _scriptContext(session,{hasMoved=false}={}){
    await this._ensureConnection(session);
    const result=await this._stream(session,'SELECT @@SESSION.sql_mode, VERSION(), DATABASE(), CONNECTION_ID()',[],{maxRows:2,timeoutMs:5000},false,{category:'metadata',operation:'SELECT'});
    if(result.truncated||result.rows.length!==1||result.rows[0].length!==4)throw fail('ROCKETBRAIN_SCRIPT_CONTEXT','The server SQL context could not be observed.');
    const [mode,version,database,connectionId]=result.rows[0];
    if(!hasMoved&&database!==session.database){
      const error=fail('ROCKETBRAIN_SCRIPT_CONTEXT','The server changed this SQL console schema outside the schema selector. Reconnect before using the console again.');
      session.schemaRevision++;
      this._editor.invalidate(session.id);
      this._lose(session,error);
      throw error;
    }
    if(typeof mode!=='string'||typeof version!=='string'||!/^[0-9]+$/.test(String(connectionId)))throw fail('ROCKETBRAIN_SCRIPT_CONTEXT','The server SQL context does not match this console.');
    const sqlMode=scriptEngine.normalizeMode(mode.split(',').map(value=>value.trim().toUpperCase()).filter(Boolean));
    await this._refreshState(session);
    // After an Auto-disconnect the session keeps the number it had to its user.
    const serverConnectionId=String(String(connectionId)===String(session.serverId)?session.connectionId:connectionId);
    return {sqlMode,serverVersion:version,dialect:/mariadb/i.test(version)?'mariadb':'mysql',database,serverConnectionId,connectionId:session.connectionId};
  }
  _readIdleSqlConsole(id, action, { requireReadOnly = false } = {}) {
    const session = this._session(id);
    const connectionId = session.connectionId;
    return this._enqueue(session, async () => {
      if (!session.connected || !connectionId || session.connectionId !== connectionId ||
          session.needsReconnect || session.outcomeUnknown || session.inTransaction) {
        throw Error('Use an idle connected SQL console to read its metadata.');
      }
      if (requireReadOnly && !this.canFollowSqlResult(id, connectionId)) {
        throw Error('This console may hold temporary tables. Reconnect it to complete types against its permanent catalog.');
      }
      const context = await this._scriptContext(session);
      if (session.inTransaction) throw Error('Finish the console transaction before reading its metadata.');
      return action(session, context);
    });
  }

  async observeSqlReferenceContext(id) {
    return this._readIdleSqlConsole(id, (_session, context) => context);
  }

  async observeSqlExecutionContext(id) {
    const session = this._session(id);
    return this._enqueue(session, () => this._scriptContext(session));
  }

  async inspectConsoleSchemas(id) {
    const session = this._session(id);
    return this._enqueue(session, async () => {
      if (!session.connected || session.needsReconnect || session.outcomeUnknown || !session.connectionId) {
        throw Error('Reconnect the SQL console before choosing its schema.');
      }
      const context = await this._scriptContext(session);
      const available = [];
      let after = '';
      for (let page = 0; page < 20; page++) {
        const result = await this._stream(session,
          'SELECT SCHEMA_NAME FROM information_schema.SCHEMATA' +
            (after ? ' WHERE CAST(SCHEMA_NAME AS BINARY) > CAST(? AS BINARY)' : '') +
            ' ORDER BY CAST(SCHEMA_NAME AS BINARY) LIMIT 251',
          after ? parameters([after]) : [], { maxRows: 251, timeoutMs: 5000 }, false,
          { category: 'metadata', operation: 'SELECT' });
        if (result.truncated || session.connectionId !== context.connectionId ||
            session.database !== context.database || session.needsReconnect || session.outcomeUnknown) {
          throw Error('The SQL console changed while listing schemas. Open the selector again.');
        }
        const names = result.rows.map(row => row[0]);
        if (names.some((name, index) => typeof name !== 'string' || !name || name.length > 64 ||
            (index ? Buffer.compare(Buffer.from(names[index - 1]), Buffer.from(name)) >= 0 :
              after && Buffer.compare(Buffer.from(after), Buffer.from(name)) >= 0))) {
          throw Error('The server returned an invalid or unordered schema list. Open the selector again.');
        }
        available.push(...names.slice(0, 250));
        if (names.length <= 250) break;
        if (page === 19) throw Error('More than 5000 schemas are visible. Narrow this connection before choosing a schema.');
        after = names[249];
      }
      if (!available.includes(session.database) || !available.includes(this._options.database)) {
        throw Error('The current or configured SQL console schema is not visible to this database account.');
      }
      return { id, connectionId: session.connectionId, database: session.database,
        introspected: this._options.database, available };
    });
  }

  async setConsoleSchema(schema, { sessionId, expectedConnectionId, expectedDatabase, beforeChange } = {}) {
    if (typeof schema !== 'string' || schema.length < 1 || schema.length > 64 ||
        /[\u0000-\u001f\u007f]/u.test(schema) ||
        !Number.isSafeInteger(expectedConnectionId) || expectedConnectionId <= 0 ||
        typeof expectedDatabase !== 'string') {
      throw Error('Choose a reviewed schema from the current SQL console selector.');
    }
    const session = this._session(sessionId);
    return this._enqueue(session, async () => {
      if (!session.connected || session.needsReconnect || session.outcomeUnknown ||
          session.connectionId !== expectedConnectionId || session.database !== expectedDatabase) {
        throw Error('The SQL console changed. Open its schema selector again.');
      }
      if (session.inTransaction) throw Error('Commit or roll back this SQL console before changing its schema.');
      const result = await this._stream(session,
        'SELECT SCHEMA_NAME FROM information_schema.SCHEMATA WHERE CAST(SCHEMA_NAME AS BINARY) = CAST(? AS BINARY) LIMIT 2',
        parameters([schema]), { maxRows: 2, timeoutMs: 5000 }, false,
        { category: 'metadata', operation: 'SELECT' });
      if (result.truncated || result.rows.length !== 1 || result.rows[0][0] !== schema) {
        throw Error('The selected schema is no longer available to this database account.');
      }
      beforeChange?.();
      if (session.database === schema) return this._state(session);
      const changed = await this._control(session, 'USE ' + quoteIdentifier(schema));
      this._observe(session, changed);
      session.database = schema;
      session.schemaRevision++;
      try {
        const observed = await this._scriptContext(session);
        if (observed.database !== schema || observed.connectionId !== expectedConnectionId) {
          throw Error('The server did not confirm the selected SQL console schema.');
        }
      } catch (error) {
        this._lose(session, error);
        error.state = this._state(session);
        throw error;
      }
      this._editor.invalidate(session.id);
      for (const [reviewId, review] of this._scriptReviews) {
        if (review.sessionId === session.id) this._scriptReviews.delete(reviewId);
      }
      this._reportSession?.();
      return this._state(session);
    });
  }

  captureSqlTypeCompletionCatalog(id, requestedSchema) {
    if (requestedSchema !== undefined &&
        (typeof requestedSchema !== 'string' || !requestedSchema || requestedSchema.length > 64 || requestedSchema.includes('\0'))) {
      throw Error('Choose one visible schema for SQL object resolution.');
    }
    const inspect = (session, sql, values) => this._introspect(sql, values, session);
    const contextFor = async (session, context) => {
      const result = await inspect(session, 'SELECT CURRENT_USER(), CURRENT_ROLE(), @@lower_case_table_names');
      const [account, role, folding] = result.rows[0] ?? [];
      if (result.truncated || result.rows.length !== 1 || typeof account !== 'string' || !account ||
          role !== null && typeof role !== 'string' || ![0, 1, 2].includes(Number(folding))) {
        throw Error('The console account and identifier rules could not be observed.');
      }
      return { ...context, account, role, tableNameCaseSensitive: Number(folding) === 0 };
    };
    return this._readIdleSqlConsole(id, async (session, reference) => {
      const referenceContext = await contextFor(session, reference);
      const targetSchema = requestedSchema ?? reference.database;
      const read = (sql, values) => inspect(session, sql, values);
      if (targetSchema !== reference.database) {
        const visible = await read('SELECT SCHEMA_NAME FROM information_schema.SCHEMATA ' +
          'WHERE CAST(SCHEMA_NAME AS BINARY) = CAST(? AS BINARY)', [targetSchema]);
        if (visible.rows.length !== 1 || visible.rows[0][0] !== targetSchema) {
          throw Error('The SQL resolve schema is not visible to this console account.');
        }
      }
      const catalog = await readMetadata(read, targetSchema, ++this._revision, undefined, { exactScope: true });
      Object.assign(catalog, { dialect: reference.dialect, serverVersion: reference.serverVersion, sqlMode: reference.sqlMode,
        tableNameCaseSensitive: referenceContext.tableNameCaseSensitive, semanticContextObserved: true });
      const currentContext = JSON.stringify(referenceContext);
      const checkedScope = { requireReadOnly: true };
      const withCurrent = operation => this._readIdleSqlConsole(id, async (active, observed) => {
        if (active !== session || JSON.stringify(await contextFor(active, observed)) !== currentContext) {
          throw Error('The console connection, account or SQL mode changed. Open completion again.');
        }
        return operation();
      }, checkedScope);
      return { catalog, referenceContext, revalidate: () => withCurrent(() => true),
        routineArgumentTypes: target => target?.schema === targetSchema ? withCurrent(() =>
          require('./sql-routine-argument-metadata').readRoutineArgumentTypes(read, target)) : undefined };
    }, { requireReadOnly: true });
  }
  async _observeParameterContext(session, script, context) {
    if (!script.parameterDefinitions.length) return {};
    const observed = await this._stream(session, 'SELECT CURRENT_USER(), CURRENT_ROLE(), @@hostname, @@port, @@server_id, @@session.time_zone, @@session.collation_connection',
      [], { maxRows: 1, timeoutMs: 5000 }, false, { category: 'metadata', operation: 'SELECT' });
    const actor = observed.rows[0];
    if (observed.truncated || observed.rows.length !== 1 || actor.length !== 7 ||
      typeof actor[0] !== 'string' || !actor[0] || typeof actor[2] !== 'string' || !actor[2]) {
      throw fail('ROCKETBRAIN_SCRIPT_CONTEXT', 'The current server and account could not be observed for SQL parameter presets.');
    }
    const hints = await inferScriptParameters(script, context.database, async (schema, table) => {
      const result = await this._metadataQuery(
        "SELECT c.COLUMN_NAME,c.COLUMN_TYPE,c.IS_NULLABLE,c.CHARACTER_SET_NAME,c.COLLATION_NAME FROM information_schema.COLUMNS c JOIN information_schema.TABLES t ON BINARY t.TABLE_SCHEMA=BINARY c.TABLE_SCHEMA AND BINARY t.TABLE_NAME=BINARY c.TABLE_NAME WHERE BINARY c.TABLE_SCHEMA=BINARY ? AND BINARY c.TABLE_NAME=BINARY ? AND t.TABLE_TYPE='BASE TABLE' ORDER BY c.ORDINAL_POSITION",
        [schema, table]);
      return result.rows;
    });
    return { ...hints, parameterAccountScope: scriptEngine.digest(JSON.stringify([context.dialect, context.database, actor])) };
  }
  async _checkPresetContext(session, script, context, expected) {
    const observed = await this._observeParameterContext(session, script, context);
    if (!expected?.accountScope || observed.parameterAccountScope !== expected.accountScope ||
      observed.parameterEvidence !== expected.evidence) {
      throw fail('ROCKETBRAIN_SCRIPT_STALE', 'The database account or parameter column metadata changed. Review the selected preset again.');
    }
  }
  async _reviewScriptCalls(session, script, context) {
    const calls=script.statements.filter(statement=>statement.call);
    const observed=new Map();
    if(!calls.length)return observed;
    if(!session.readOnly||script.hasWrites||calls.length>8) {
      throw fail('ROCKETBRAIN_SCRIPT_CALL','Use a read-only script with up to eight reviewed CALL statements.');
    }
    const query=(sql,values=[])=>this._stream(session,sql,values,{maxRows:35,timeoutMs:5000},false,
      {category:'metadata',operation:operationOf(sql)});
    for(const statement of calls) observed.set(statement.index,await reviewScriptCall(statement,context,query));
    return observed;
  }
  async _scriptTransactionTables(script, context) {
    if (!script.transactionBlock) return [];
    const {parseProjection}=require('./sql-related-source');
    const targets=new Map();
    for (const statement of script.statements) {
      if (statement.transaction) continue;
      const sql=statement.preparedSql ?? statement.sql;
      const tokens=tokenize(sql,false,{sqlMode:context.sqlMode,allowOptimizerHints:false});
      if (tokens.some(token=>token.kind==='variable'||token.kind==='word'&&token.upper==='INTO'&&!statement.mayWrite)) {
        throw transactionError('Keep variable operations outside the reviewed transaction.');
      }
      let location;
      if (statement.mayWrite) {
        location=requireStatementScope({tables:[],connectionReadOnly:false},sql,context.database,
          {mayWrite:true,readOnly:false,sqlMode:context.sqlMode,userSql:true});
      } else {
        if (statement.first!=='SELECT') throw transactionError('Use SELECT or direct InnoDB row changes inside a reviewed transaction.');
        verifyCallableScope(tokens);
        if (tokens.some(token=>token.kind==='word'&&['FROM','JOIN'].includes(token.upper))) {
          const shape=parseProjection(sql,context.database,context.sqlMode);
          if (!shape) throw transactionError('Use a direct column SELECT from one base table inside a read/write transaction.');
          location={schema:shape.schema,name:shape.table};
        }
      }
      if (!location) continue;
      const {schema,name}=location;
      if (schema!==context.database) throw transactionError('Keep a reviewed transaction within the connected schema.');
      const key=JSON.stringify([schema,name]), existing=targets.get(key);
      targets.set(key,{schema,name,write:Boolean(existing?.write||statement.mayWrite)});
    }
    if (targets.size>12) throw transactionError('A reviewed transaction can observe at most 12 base tables.');
    return Promise.all([...targets.values()].map(async target=>{
      const definition=await this._editor.definition(target.name,target.schema);
      if (definition.kind!=='BASE TABLE'||String(definition.engine).toUpperCase()!=='INNODB'||!definition.columns.length||
          target.write&&(!definition.triggerVisibility||definition.triggers.length)) {
        throw transactionError('Use observed InnoDB base tables and write targets without triggers in a reviewed transaction.');
      }
      return {...target,column:definition.columns[0].name,digest:scriptEngine.digest(JSON.stringify(definition))};
    }));
  }
  async describeScript(sql,{sessionId='default',inspectParameters=false}={}){
    const session=this._session(sessionId);
    return this._enqueue(session,async()=>{
      const context=await this._scriptContext(session),script=scriptEngine.analyzeScript(sql,{sqlMode:context.sqlMode,
        readOnly:session.readOnly,allowCalls:true,allowTransactions:true});
      await this._protectScript(session, script, context);
      await this._reviewScriptCalls(session,script,context);
      let parameterContext = {};
      if (inspectParameters) {
        try { parameterContext = await this._observeParameterContext(session, script, context); }
        catch (error) { if (!session.connected || session.needsReconnect) throw error; }
      }
      return structuredClone({...scriptEngine.publicScript(script),...context,...parameterContext,sessionId,state:this._state(session)});
    });
  }
  async previewScript(sql,options={}){
    const session=this._session(options.sessionId),bounded=limits(options),totalTimeoutMs=options.totalTimeoutMs??30000;
    if(!Number.isInteger(totalTimeoutMs)||totalTimeoutMs<100||totalTimeoutMs>scriptEngine.LIMITS.totalTimeoutMs)throw fail('ROCKETBRAIN_SCRIPT_LIMIT','Script timeout must be100ms to120000ms.');
    return this._enqueue(session,async()=>{
      const context=await this._scriptContext(session),script=scriptEngine.bindScript(scriptEngine.analyzeScript(sql,{sqlMode:context.sqlMode,
        readOnly:session.readOnly,allowCalls:true,allowTransactions:true}),options.parameters);
      assertTransactionStart(session,script.transactionBlock);
      await this._protectScript(session, script, context);
      const transactionTables=await this._scriptTransactionTables(script,context);
      const calls=await this._reviewScriptCalls(session,script,context);
      const presetContext = options.presetContext ? { ...options.presetContext } : undefined;
      if (presetContext) await this._checkPresetContext(session, script, context, presetContext);
      if(script.requiresImplicitCommitApproval&&session.inTransaction)throw fail('ROCKETBRAIN_SCRIPT_TRANSACTION','Commit or roll back the existing transaction before reviewing a DDL script.');
      for(const [id,review]of this._scriptReviews)if(Date.now()>review.expiresAt)this._scriptReviews.delete(id);
      while(this._scriptReviews.size>=scriptEngine.LIMITS.reviews)this._scriptReviews.delete(this._scriptReviews.keys().next().value);
      const reviewId=randomUUID(),state=this._state(session),review={reviewId,script,context,state,session,sessionId:session.id,cancellationVersion:session.cancellationVersion,expiresAt:Date.now()+scriptEngine.LIMITS.reviewLifetimeMs,bounded,totalTimeoutMs,presetContext,calls,transactionTables};
      this._scriptReviews.set(reviewId,review);
      const reviewWarning=script.transactionBlock ?
        'This script manages its own transaction. Rocketbrain verifies the final transaction state.' :
        'A script is not an atomic transaction; completed statements are never retried automatically.';
      const reviewed=scriptEngine.publicScript(script);
      for(const statement of reviewed.statements){
        const signature=calls.get(statement.index)?.parameters;
        const outputs=signature?.filter(parameter=>parameter.mode!=='IN');
        if(outputs?.length)statement.call={...statement.call,outputParameters:outputs};
      }
      return structuredClone({...reviewed,...context,reviewId,sessionId:session.id,readOnly:state.readOnly,autocommit:state.autocommit,expiresAt:review.expiresAt,scriptHash:scriptEngine.digest(sql),state,stopOnError:true,autoRetried:false,warnings:[...(script.requiresImplicitCommitApproval?['DDL may implicitly commit earlier statements in this script. It is not transactionally undoable.']:[]),'Preflight checks boundaries, execution policy and parameter types; it does not prove all statements are valid on this server.',reviewWarning]});
    });
  }
  discardScript(reviewId){return this._scriptReviews.delete(reviewId);}
  async listProcedureCalls(options) {
    const query = (sql, values) => this._metadataQuery(sql, values);
    return routineCall.listProcedures(query, await objectSourceContext(query), options);
  }
  async listProcedurePackages(options) {
    const query = (sql, values) => this._metadataQuery(sql, values);
    return routinePackage.listPackages(query, await objectSourceContext(query), options);
  }
  inspectProcedurePackage(target, options) {
    return this._withRoutineSession(async (_session, query) => routinePackage.inspectPackage(query, await objectSourceContext(query), target), options);
  }
  async _withRoutineSession(action, { write = false, guard = () => true, signal } = {}) {
    if (write && this._writeProtection) {
      throw protectionError('Procedure calls are unavailable on a read-only or table-protected profile because their effects cannot be verified.');
    }
    const id = 'routine-' + randomUUID();
    const check = () => {
      if (signal?.aborted) throw routineCall.fail('CANCELLED', 'The procedure operation was cancelled.');
      if (!guard()) throw routineCall.fail('STALE', 'The procedure connection changed. Prepare a new review.');
    };
    const cancel = () => { if (this._sessions.has(id)) void this.cancel(id).catch(() => {}); };
    check();
    signal?.addEventListener('abort', cancel, { once: true });
    try {
      await this.openSession(id, { readOnly: !write });
      const session = this._session(id);
      const query = async (sql, values = []) => {
        check();
        const result = await this._stream(session, sql, values, { maxRows: 35, timeoutMs: 5000 }, false,
          { category: 'metadata', operation: operationOf(sql) });
        if (result.truncated) throw routineCall.fail('METADATA', 'The procedure definition exceeds its review limit.');
        return result;
      };
      return await action(session, query, check);
    } finally {
      signal?.removeEventListener('abort', cancel);
      if (!this._disposed) await this.closeSession(id);
    }
  }
  inspectProcedureCall(target, options) {
    return this._withRoutineSession(async (session, query) => routineCall.observeProcedure(query, await objectSourceContext(query), target), options);
  }
  async runProcedureCall(review, inputs, { guard, signal, maxRows = 500, timeoutMs = 10000 } = {}) {
    const bounded = limits({ maxRows, timeoutMs });
    if (['package-function', 'function'].includes(review?.object?.kind)) {
      return this._runPackageFunction(review, inputs, { guard, signal, timeoutMs: bounded.timeoutMs });
    }
    return this._withRoutineSession(async (session, query, check) => {
      let invoked = false, committed = false;
      try {
        const context = await objectSourceContext(query);
        this._observe(session, await this._control(session, 'START TRANSACTION READ WRITE', bounded.timeoutMs));
        const before = await routineCall.observeProcedure(query, context, review.object);
        if (before.fingerprint !== review.fingerprint) throw routineCall.fail('STALE', 'The server account, procedure definition or input signature changed. Prepare a new review.');
        await this._refreshState(session);
        if (!session.inTransaction) throw routineCall.fail('TRANSACTION', 'The reviewed call could not start an isolated transaction.');
        const { callValues, variableValues, initializeSql, outputs } = routineCall.sessionArguments(before, inputs);
        if (initializeSql) await query(initializeSql, variableValues);
        check();
        invoked = true;
        const report = await this._executeProcedure(session, before.sql, callValues, bounded);
        this._observe(session, report);
        // MariaDB SHOW CREATE does not lock the routine. Recheck after the call before committing any caller-owned work.
        if (context.dialect === 'mariadb') {
          const after = await routineCall.observeProcedure(query, context, review.object);
          if (after.fingerprint !== before.fingerprint) throw routineCall.fail('STALE', 'The procedure definition or session context changed during the call.');
        }
        const outputParameters = await routineCall.readProcedureOutputs(query, outputs);
        if (outputParameters.length && report.resultBytes + Buffer.byteLength(JSON.stringify(outputParameters)) > maxRoutineResultBytes) {
          throw routineCall.fail('RESULT_LIMIT', 'The result sets and output parameters together exceed the 4 MiB limit.');
        }
        check();
        if (session.inTransaction) {
          this._observe(session, await this._control(session, 'COMMIT', bounded.timeoutMs));
          if (session.inTransaction) throw routineCall.fail('TRANSACTION', 'The procedure commit could not be confirmed.');
          committed = true;
        }
        return { ...report, outputParameters, state: 'completed', callerTransactionCommitted: committed,
          definitionCheck: context.dialect === 'mysql' ? 'transaction-pinned' : 'before-and-after',
          sessionId: session.id, sql: before.sql };
      } catch (error) {
        if (session.connected) {
          try { this._observe(session, await this._control(session, 'ROLLBACK', bounded.timeoutMs)); }
          catch (rollbackError) { this._lose(session, rollbackError, invoked); }
        }
        if (!invoked) throw error;
        throw Object.assign(routineCall.fail('EXECUTION', error.message + ' The call may have applied effects. Verify the database before any retry.'),
          { causeCode: error.code, possibleEffects: true, committed });
      }
    }, { guard, signal, write: true });
  }
  async _runPackageFunction(review, inputs, { guard, signal, timeoutMs }) {
    if (this._writeProtection) {
      throw protectionError('Function calls are unavailable on protected profiles because the full routine effects cannot be verified.');
    }
    const bounded = { maxRows: 1, timeoutMs };
    return this._withRoutineSession(async (session, query, check) => {
      let invoked = false;
      try {
        const context = await objectSourceContext(query);
        const before = await routineCall.observeProcedure(query, context, review.object);
        if (before.fingerprint !== review.fingerprint) throw routineCall.fail('STALE', 'The package function definition or input signature changed. Prepare a new review.');
        const { callValues, variableValues, initializeSql, outputs } = routineCall.sessionArguments(before, inputs);
        this._observe(session, await this._control(session, 'START TRANSACTION READ ONLY', bounded.timeoutMs));
        await this._refreshState(session);
        if (!session.readOnly || !session.inTransaction) throw routineCall.fail('TRANSACTION', 'The package function could not start an isolated read-only transaction.');
        const capture = (sql, values, operation) => {
          check();
          return this._stream(session, sql, values, bounded, false, { category: 'procedure', operation });
        };
        if (initializeSql) await capture(initializeSql, variableValues, 'SET');
        check();
        invoked = true;
        const invocation = await capture(before.sql, callValues, before.returnSql ? 'SET' : 'SELECT');
        if (before.returnSql && (invocation.truncated || invocation.columns.length || invocation.rows.length)) {
          throw routineCall.fail('FUNCTION_RESULT', 'The package function assignment returned an unexpected result set.');
        }
        const result = before.returnSql ? await capture(before.returnSql, [], 'SELECT') : invocation;
        if (result.truncated || result.columns.length !== 1 || result.columns[0] !== 'return_value' || result.rows.length !== 1 || result.rows[0].length !== 1)
          throw routineCall.fail('FUNCTION_RESULT', 'The package function did not return one scalar value.');
        const outputParameters = await routineCall.readProcedureOutputs(sql => capture(sql, [], 'SELECT'), outputs);
        result.rows[0][0] = routineCall.exactOutput(before.returns.kind, result.rows[0][0], 'function return');
        if (before.returnSql) {
          result.warningCount += invocation.warningCount;
          result.durationMs += invocation.durationMs;
        }
        const resultBytes = Buffer.byteLength(JSON.stringify({ columns: result.columns, fields: result.fields, rows: result.rows,
          ...(outputParameters.length && { outputParameters }) }));
        if (outputParameters.length && resultBytes > maxRoutineResultBytes) throw routineCall.fail('RESULT_LIMIT',
          'The scalar return and output parameters together exceed the 4 MiB limit.');
        const after = await routineCall.observeProcedure(query, await objectSourceContext(query), review.object);
        if (after.fingerprint !== before.fingerprint) throw routineCall.fail('STALE', 'The package function definition or session context changed during invocation.');
        await this._refreshState(session);
        if (!session.inTransaction) throw routineCall.fail('TRANSACTION', 'The server did not retain the read-only invocation transaction.');
        check();
        this._observe(session, await this._control(session, 'ROLLBACK', bounded.timeoutMs));
        if (session.inTransaction) throw routineCall.fail('TRANSACTION', 'The package function rollback could not be confirmed.');
        return { ...result, resultSets: [result], outputParameters, totalRows: 1, resultBytes,
          returns: before.returns, state: 'completed', callerTransactionCommitted: false, readOnlyInvocation: true,
          definitionCheck: 'before-and-after', sessionId: session.id, sql: before.sql };
      } catch (error) {
        if (session.connected && session.inTransaction) {
          try { this._observe(session, await this._control(session, 'ROLLBACK', bounded.timeoutMs)); }
          catch (rollbackError) { this._lose(session, rollbackError, invoked); }
        }
        if (!invoked) throw error;
        throw Object.assign(routineCall.fail('EXECUTION', error.message + ' The function result was discarded. Inspect the routine before any retry.'),
          { causeCode: error.code, possibleEffects: true, committed: false });
      }
    }, { guard, signal, write: false });
  }

  _executeProcedure(session, sql, values, { maxRows, timeoutMs, mayWrite = true }) {
    return new Promise((resolve, reject) => {
      if (!session.connected) { reject(routineCall.fail('SESSION', 'The procedure connection was lost.')); return; }
      let finished = false, reportOutcome;
      const finish = (error, result) => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        if (session.active === active) session.active = null;
        try { reportOutcome?.(outcomeOf(error && (error.code || true), false)); } catch { /* Activity is independent. */ }
        if (error) reject(safeError(error)); else resolve(result);
      };
      const active = { mayWrite, abort: finish };
      session.active = active;
      const stop = error => this._lose(session, error, mayWrite);
      const timer = setTimeout(() => stop(routineCall.fail('TIMEOUT', 'The procedure exceeded its time limit and its connection was closed.')), timeoutMs);
      try {
        const command = session.connection.execute({ sql, values, rowsAsArray: true });
        reportOutcome = this._activity(session, { category: 'procedure', operation: 'CALL' });
        collectRoutineResults(command, { maxRows, convertCell: cellValue, stop, finish: (error, result) => {
          if (error?.fatal) stop(safeError(error)); else finish(error, result);
        } });
      } catch (error) { finish(error); }
    });
  }
  async _protectScript(session, script, context) {
    if (!this._writeProtection) return;
    const targets = new Map();
    for (const statement of script.statements) {
      if (statement.transaction) continue;
      const target = requireStatementScope(this._writeProtection, statement.preparedSql || statement.sql, context.database,
        { mayWrite: statement.mayWrite, readOnly: session.readOnly, sqlMode: context.sqlMode, userSql: true });
      if (target) targets.set(JSON.stringify([target.schema, target.name]), target);
    }
    for (const target of targets.values()) await this._ensureSafeProtectedTarget(target);
  }
  async _executeReviewedScriptCall(session, statement, call, context, bounded, assertActive) {
    const plan = { statements: [statement], hasWrites: false };
    const next = await this._reviewScriptCalls(session, plan, context);
    if (next.get(statement.index)?.fingerprint !== call.fingerprint) {
      throw fail('ROCKETBRAIN_SCRIPT_STALE','The procedure changed before CALL.');
    }
    // One private set of slots per console, with no values retained between calls.
    const slots = call.parameters.some(parameter=>parameter.mode!=='IN')
      ? session.scriptProcedureSlots ||= randomUUID().replaceAll('-', '')
      : call.fingerprint;
    const args = routineCall.scriptSessionArguments(call, statement.values, slots);
    const query = (sql, values = [], timeoutMs = assertActive()) =>
      this._executeStream(session, sql, values, { timeoutMs, maxRows: 1 }, false);
    try {
      if (args.initializeSql) await query(args.initializeSql, args.variableValues);
      const report = await this._executeProcedure(session, args.sql, args.callValues,
        { ...bounded, timeoutMs: assertActive(), mayWrite: false });
      this._observe(session, report);
      const after = await this._reviewScriptCalls(session, plan, context);
      if (after.get(statement.index)?.fingerprint !== call.fingerprint || report.resultSets.length !== call.resultSets) {
        throw fail('ROCKETBRAIN_SCRIPT_STALE','The procedure definition or results changed during CALL.');
      }
      const outputParameters = await routineCall.readProcedureOutputs(query, args.outputs);
      const output = routineCall.procedureOutputGrid(outputParameters);
      if (output && report.resultBytes + Buffer.byteLength(JSON.stringify(output)) > maxRoutineResultBytes) {
        throw routineCall.fail('RESULT_LIMIT','The result sets and output parameters together exceed the 4 MiB limit.');
      }
      return {
        columns: [], fields: [], rows: [], rowCount: report.totalRows, affectedRows: report.affectedRows,
        durationMs: report.durationMs, truncated: false, warningCount: report.warningCount,
        resultSets: output ? [...report.resultSets, { ...output, procedureOutput: true }] : report.resultSets,
        ...(output && { outputParameters })
      };
    } finally {
      if (args.clearSql && session.connected) {
        try { await query(args.clearSql, [], Math.min(5000, bounded.timeoutMs)); }
        catch (error) {
          this._lose(session,error);
          throw fail('ROCKETBRAIN_RECONNECT_REQUIRED','The private procedure slots could not be cleared. Reconnect this console.');
        }
      }
    }
  }
  async _pinScriptTransaction(session, review, remaining) {
    for (const {schema,name,column,write} of review.transactionTables) {
      const sql='SELECT '+quoteIdentifier(column)+' FROM '+quoteIdentifier(schema)+'.'+quoteIdentifier(name)+
        ' LIMIT 0'+(write?' FOR UPDATE':'');
      await this._executeStream(session,sql,[],{maxRows:1,timeoutMs:remaining()},false);
    }
    await this._assertScriptTransactionTables(review);
  }
  async _assertScriptTransactionTables(review) {
    const observed=await this._scriptTransactionTables(review.script,review.context);
    if (JSON.stringify(observed)!==JSON.stringify(review.transactionTables)) {
      throw fail('ROCKETBRAIN_SCRIPT_STALE','A transaction table changed. Review the script again.');
    }
  }
  async runScript({reviewId,allowImplicitCommit=false,allowUnboundedDml=false,allowTransactionCommit=false,onStatement,cancellation}={}){
    this._assertOpen();const review=this._scriptReviews.get(reviewId);
    if(!review||Date.now()>review.expiresAt)throw fail('ROCKETBRAIN_SCRIPT_STALE','The script review expired or was already consumed. Review again.');
    if(review.script.requiresImplicitCommitApproval&&!allowImplicitCommit)throw fail('ROCKETBRAIN_SCRIPT_DDL','Explicitly acknowledge possible DDL implicit commits before running this script.');
    if (review.script.statements.some(statement => statement.unboundedDml) && allowUnboundedDml !== true) {
      throw fail('ROCKETBRAIN_UNBOUNDED_DML', 'Review the script statements without an outer WHERE clause before running them.');
    }
    const block=review.script.transactionBlock;
    if (block?.requiresCommitApproval&&allowTransactionCommit!==true) {
      throw transactionError('Explicitly approve committing the reviewed transaction writes.');
    }
    const session=this._session(review.sessionId);
    return this._enqueue(session,async()=>{
      if(this._scriptReviews.get(reviewId)!==review||Date.now()>review.expiresAt)throw fail('ROCKETBRAIN_SCRIPT_STALE','The script review expired or was already consumed.');
      const cancelled=()=>Boolean(cancellation?.isCancellationRequested||cancellation?.aborted);
      if(cancelled())throw fail('ROCKETBRAIN_CANCELLED','The script was cancelled before execution.');
      const context=await this._scriptContext(session),state=this._state(session);
      const stateKeys=['readOnly','autocommit','inTransaction','transactionState','connectionId','needsReconnect','outcomeUnknown'];
      if(review.session!==session||session.cancellationVersion!==review.cancellationVersion||stateKeys.some(key=>state[key]!==review.state[key])||JSON.stringify(context)!==JSON.stringify(review.context))throw fail('ROCKETBRAIN_SCRIPT_STALE','The console connection, transaction mode or SQL mode changed after script review. Review again.');
      assertTransactionStart(session,block);
      await this._protectScript(session, review.script, context);
      if (block) await this._assertScriptTransactionTables(review);
      const actualCalls=await this._reviewScriptCalls(session,review.script,context);
      for(const [index,observed] of actualCalls) {
        if(observed.fingerprint!==review.calls.get(index)?.fingerprint) {
          throw fail('ROCKETBRAIN_SCRIPT_STALE','The server procedure changed after script review. Review the script again.');
        }
      }
      if(cancelled()||session.cancellationVersion!==review.cancellationVersion||Date.now()>review.expiresAt) {
        throw fail('ROCKETBRAIN_SCRIPT_STALE','The script review changed before execution. Review again.');
      }
      if (review.presetContext) {
        await this._checkPresetContext(session, review.script, context, review.presetContext);
        if (cancelled() || session.cancellationVersion !== review.cancellationVersion || Date.now() > review.expiresAt) {
          throw fail('ROCKETBRAIN_SCRIPT_STALE', 'The saved parameter review changed before execution. Review again.');
        }
      }
      if(review.script.requiresImplicitCommitApproval&&session.inTransaction)throw fail('ROCKETBRAIN_SCRIPT_TRANSACTION','An existing transaction must be explicitly finished before DDL script execution.');
      this._scriptReviews.delete(reviewId);
      session.scriptRunning=true;
      const started=performance.now(),stateBefore=this._state(session),statements=review.script.statements.map(statement=>({index:statement.index,start:statement.start,end:statement.end,sql:statement.sql,first:statement.first,mayWrite:statement.mayWrite,ddl:statement.ddl,status:'not-run'}));
      let bytes=0,stopReason=null,resultState='completed',completed=0,failed=0,subscription;
      let ownedTransaction=false,commitPending=false,transactionOutcome='not-started';
      const remaining=()=>{
        if (cancelled()||session.cancellationVersion!==review.cancellationVersion) throw fail('ROCKETBRAIN_CANCELLED','The script was cancelled.');
        const left=Math.floor(review.totalTimeoutMs-(performance.now()-started));
        if (left<1) throw fail('ROCKETBRAIN_TIMEOUT','The reviewed transaction ran out of time.');
        return Math.min(left,review.bounded.timeoutMs);
      };
      const stop=()=>{session.cancellationVersion++;this._stop(session,fail('ROCKETBRAIN_CANCELLED','The script was cancelled.'));};
      if(cancellation?.onCancellationRequested)subscription=cancellation.onCancellationRequested(stop);
      else if(cancellation?.addEventListener){cancellation.addEventListener('abort',stop,{once:true});subscription={dispose:()=>cancellation.removeEventListener('abort',stop)};}
      try{
        for(const statement of review.script.statements){
          const entry=statements[statement.index],elapsed=performance.now()-started;
          if(cancelled()||session.cancellationVersion!==review.cancellationVersion){resultState='cancelled';stopReason='cancelled';break;}
          if(session.closed||session.needsReconnect||!session.connected){resultState='stopped';stopReason='connection-unavailable';break;}
          if(elapsed>=review.totalTimeoutMs){resultState='stopped';stopReason='script-time-limit';break;}
          entry.stateBefore=this._state(session);const statementStart=performance.now();let result,error;
          try{
            const bounded={maxRows:review.bounded.maxRows,timeoutMs:Math.max(1,Math.floor(Math.min(review.bounded.timeoutMs,review.totalTimeoutMs-elapsed)))};
            const call=actualCalls.get(statement.index);
            if (statement.transaction) {
              const operation=statement.transaction,begin=operation.kind==='begin',end=['commit','rollback'].includes(operation.kind);
              if (!begin&&(!ownedTransaction||!session.inTransaction)) throw transactionError('The reviewed transaction lost its server state.');
              const timeoutMs=remaining();
              if (operation.kind==='commit') commitPending=true;
              const control=await this._control(session,transactionSql(operation,block),timeoutMs,commitPending&&block.requiresCommitApproval);
              if (begin) ownedTransaction=true;
              this._observe(session,control);
              if (session.inTransaction===end||!session.autocommit) throw transactionError('The transaction did not reach its reviewed server state.');
              if (end) {
                ownedTransaction=false;
                commitPending=false;
                transactionOutcome=operation.kind==='commit'?'committed':'rolled-back';
              } else if (begin) {
                await this._pinScriptTransaction(session,review,remaining);
              }
              result={columns:[],fields:[],rows:[],rowCount:0,affectedRows:0,truncated:false,warningCount:control.warningStatus||0};
            } else if(call) {
              result=await this._executeReviewedScriptCall(session,statement,call,context,bounded,remaining);
            } else result=await this._stream(session,statement.preparedSql,statement.values,bounded,statement.mayWrite,
              {category:'script',operation:statement.first,sqlMode:context.sqlMode});
          }catch(failure){error=failure;}
          if(session.connected)try{await this._refreshState(session);}catch(failure){if(statement.mayWrite)session.outcomeUnknown=true;if(!error)error=fail('ROCKETBRAIN_STATE_UNAVAILABLE','The statement finished but its transaction state could not be confirmed.',{queryCompleted:Boolean(result)});}
          if (ownedTransaction&&!session.inTransaction&&!error) error=transactionError('The server ended the reviewed transaction before its final statement.');
          if(statement.mayWrite)this._editor.invalidate(session.id);
          entry.durationMs=Math.round((performance.now()-statementStart)*100)/100;entry.stateAfter=this._state(session);
          if(error){entry.status='failed';entry.error={code:error.code||'MYSQL_ERROR',message:error.message,queryCompleted:Boolean(error.queryCompleted),outcomeUnknown:Boolean(session.outcomeUnknown)};failed++;resultState=cancelled()||error.code==='ROCKETBRAIN_CANCELLED'?'cancelled':'failed';stopReason=entry.error.code;try{onStatement?.(structuredClone(entry));}catch{}break;}
          entry.status='completed';completed++;result.state=entry.stateAfter;
          const size=Buffer.byteLength(JSON.stringify(result));
          if(bytes+size>scriptEngine.LIMITS.resultBytes){entry.result={...result,rows:[],fields:[],columns:[],resultSets:undefined,resultOmitted:true,warning:'The script aggregate result limit was reached; this fully drained statement was not retained.'};resultState='stopped';stopReason='script-result-limit';}
          else{entry.result=result;bytes+=size;}
          try{onStatement?.(structuredClone(entry));}catch{}
          if(stopReason)break;
          // A result past the page keeps its connection, so the script goes on as in DataGrip; a closed one stops it.
          if(session.needsReconnect){resultState='stopped';stopReason='statement-result-limit';break;}
          const nextContext=await this._scriptContext(session);
          if(JSON.stringify(nextContext)!==JSON.stringify(review.context)){resultState='stopped';stopReason='sql-context-changed';break;}
        }
      }catch(error){resultState=cancelled()?'cancelled':'stopped';stopReason=error.code||'context-observation-failed';}
      finally{
        subscription?.dispose();
        try {
          if (ownedTransaction&&session.connected) {
            const rollback=await this._control(session,transactionSql({kind:'rollback'},block));
            this._observe(session,rollback);
            if (session.inTransaction) throw transactionError('The automatic rollback could not be confirmed.');
            transactionOutcome=commitPending?'unknown':'rolled-back-after-stop';
          } else if (ownedTransaction||commitPending) {
            transactionOutcome='unknown';
          }
        } catch (error) {
          this._lose(session,error,Boolean(block?.requiresCommitApproval));
          transactionOutcome='unknown';
        } finally {
          if (transactionOutcome==='unknown'&&block?.requiresCommitApproval) session.outcomeUnknown=true;
          session.scriptRunning=false;
        }
      }
      return {reviewId,sessionId:session.id,scriptHash:scriptEngine.digest(review.script.sql),state:resultState,statements,completed,failed,notRun:statements.filter(entry=>entry.status==='not-run').length,stopReason,durationMs:Math.round((performance.now()-started)*100)/100,stateBefore,stateAfter:this._state(session),atomic:false,autoRetried:false,resultBytes:bytes,parameterBindingsIncluded:false,resultMayContainParameterValues:true,...(block&&{transactionOutcome})};
    });
  }
  async _protectedParents({ schema, name }, definition) {
    const expected = new Map(definition.foreignKeys.map(([constraint, , , parentSchema, parentName]) => (
      [constraint, { schema: parentSchema, name: parentName }]
    )));
    const tokens = tokenize(definition.createSql, false);
    const declared = tokens.filter((token, index) => token.kind === 'word' && token.upper === 'FOREIGN'
      && tokens[index + 1]?.kind === 'word' && tokens[index + 1].upper === 'KEY').length;
    const observed = await this._metadataQuery(
      'SELECT CONSTRAINT_NAME,UNIQUE_CONSTRAINT_SCHEMA,REFERENCED_TABLE_NAME,UPDATE_RULE,DELETE_RULE FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=? AND TABLE_NAME=? ORDER BY CONSTRAINT_NAME',
      [schema, name]);
    if (declared !== expected.size || observed.rows.length !== expected.size) {
      throw protectionError('Foreign key metadata for a protected table could not be verified.');
    }
    const parents = [];
    for (const [constraint, parentSchema, parentName, updateRule, deleteRule] of observed.rows) {
      const parent = expected.get(constraint);
      if (!parent || parent.schema !== parentSchema || parent.name !== parentName ||
        !FOREIGN_KEY_RULES.has(updateRule) || !FOREIGN_KEY_RULES.has(deleteRule)) {
        throw protectionError('Foreign key metadata for a protected table could not be verified.');
      }
      expected.delete(constraint);
      if (CASCADE_RULES.has(updateRule) || CASCADE_RULES.has(deleteRule)) parents.push(parent);
    }
    return parents;
  }
  async _ensureSafeProtectedTarget(target, pin) {
    const observed = new Map();
    const observe = async table => {
      const key = JSON.stringify([table.schema, table.name]);
      if (!observed.has(key)) {
        if (observed.size >= MAX_PROTECTED_DEPENDENCIES) throw protectionError('The protected table dependencies exceed the supported limit.');
        await pin?.(table);
        const definition = await this._editor.definition(table.name, table.schema);
        if (definition.kind !== 'BASE TABLE' || String(definition.engine).toUpperCase() !== 'INNODB') {
          throw protectionError('This profile permits writes only when the target and protected dependencies are InnoDB base tables.');
        }
        observed.set(key, definition);
      }
      return observed.get(key);
    };
    const definition = await observe(target);
    if (!definition.triggerVisibility || definition.triggers.length) {
      throw protectionError('This profile permits writes only to InnoDB base tables with verified trigger visibility and no triggers.');
    }
    // A cascade into a protected table must pass one of these child-side foreign keys.
    // Pin each child before reading its outgoing dependency edges.
    const pending = new Map(this._writeProtection.tables.map(table => [JSON.stringify([table.schema, table.name]), table]));
    for (const table of pending.values()) {
      if (table.schema.toLowerCase() === target.schema.toLowerCase() && table.name.toLowerCase() === target.name.toLowerCase()) {
        throw protectionError('This write could cascade to a table protected by the connection profile.');
      }
      for (const parent of await this._protectedParents(table, await observe(table))) {
        const key = JSON.stringify([parent.schema, parent.name]);
        if (pending.has(key)) continue;
        if (pending.size >= MAX_PROTECTED_DEPENDENCIES) throw protectionError('The protected table dependencies exceed the supported limit.');
        pending.set(key, parent);
      }
    }
  }
  async _pinnedProtectedWrite(session, target, timeoutMs, executeWrite) {
    const started = !session.inTransaction;
    const cancelVersion = session.cancellationVersion;
    const autoCommit = session.autocommit;
    const deadline = performance.now() + timeoutMs;
    let committing = false;
    const remaining = () => {
      if (!session.connected || session.cancellationVersion !== cancelVersion) throw fail('ROCKETBRAIN_CANCELLED', 'The protected write was cancelled.');
      if (!session.inTransaction) throw protectionError('The protected write lost its database transaction.');
      const left = Math.floor(deadline - performance.now());
      if (left < 1) throw fail('ROCKETBRAIN_TIMEOUT', 'The protected write exceeded its verification time limit.');
      return left;
    };
    try {
      if (session.readOnly) throw protectionError('Use a writable console for a protected profile write.');
      if (started) this._observe(session, await this._control(session, 'START TRANSACTION READ WRITE', timeoutMs));
      await this._ensureSafeProtectedTarget(target, async ({ schema, name }) => {
        const sql = 'SELECT 1 FROM ' + quoteIdentifier(schema) + '.' + quoteIdentifier(name) + ' LIMIT 0 FOR UPDATE';
        await this._executeStream(session, sql, [], { maxRows: 1, timeoutMs: remaining() }, false);
      });
      const result = await executeWrite(remaining());
      if (started && autoCommit) {
        const commitTimeout = remaining();
        committing = true;
        this._observe(session, await this._control(session, 'COMMIT', commitTimeout));
        if (session.inTransaction) throw protectionError('The protected write commit could not be confirmed.');
      }
      return result;
    } catch (error) {
      if (committing) session.outcomeUnknown = true;
      if (started && session.connected && session.inTransaction) {
        try { this._observe(session, await this._control(session, 'ROLLBACK')); }
        catch (rollbackError) { this._lose(session, rollbackError, committing); }
      }
      throw error;
    }
  }
  async _stream(session, sql, values, { maxRows, timeoutMs, skipRows, onRows, mostBytes, beforeSend }, mayWrite, activity) {
    const userSql = activity?.category === 'query' || activity?.category === 'script';
    const target = requireStatementScope(this._writeProtection, sql, session.database,
      { mayWrite, readOnly: session.readOnly, userSql, sqlMode: activity?.sqlMode });
    // A temporary table hides the table of its name, so results and completion of this session can no longer rely on the
    // catalog. A routine or a prepared statement may make one too.
    if (userSql && !session.readOnly && mayWrite && (/\btemporary\b/iu.test(sql) || ['CALL', 'PREPARE', 'EXECUTE'].includes(describeStatement(sql, 'mysql').first))) session.temporaryNames = true;
    const execute = left => {
      // A queued query or a protected write may wait after the user's last schema check.
      beforeSend?.();
      return this._executeStream(session, sql, values, { maxRows, skipRows, onRows, mostBytes, timeoutMs: left }, mayWrite, activity);
    };
    return target ? this._pinnedProtectedWrite(session, target, timeoutMs, execute) : execute(timeoutMs);
  }
  _executeStream(session, sql, values, { maxRows, timeoutMs, skipRows = 0, onRows, mostBytes = MAX_RESULT_BYTES }, mayWrite, activity) {
    if (changesTransactionIsolation(sql)) session.transactionIsolationSelection = 'unknown';
    const started = performance.now();
    return new Promise((resolve, reject) => {
      let finished = false, bytes = 0, reportOutcome, fieldsAt;
      // A CALL may answer with several result sets: the first is the result, the others follow in `more`.
      const more = [];
      let target;
      const result = { columns: [], rows: [], rowCount: 0, truncated: false, durationMs: 0, affectedRows: 0, warningCount: 0, fields: [],
        ...(skipRows > 0 && { startRow: skipRows + 1 }) };
      target = result;
      const finish = error => {
        if (finished) return;
        // MySQL can finish EXPLAIN ANALYZE with a partial TREE and a normal
        // end packet after KILL QUERY. The deadline still applies to it.
        // A write that ended well was done before the server heard of the cancellation, and its user has to know that.
        if (!(active.isStopped && mayWrite)) error ??= active.ending;
        finished = true; clearTimeout(timer);
        if (session.active === active) session.active = null;
        try { reportOutcome?.(outcomeOf(error && (error.code || true), result.truncated)); } catch { /* Recording is independent of the query. */ }
        // A KILL QUERY that is on its way must not reach the next statement of this session.
        if (active.killing && session.connected) void active.killing.then(() => settle(error)); else settle(error);
      };
      const settle = error => {
        if (error) reject(safeError(error, session.connection?._handshakePacket?.serverVersion, activity?.direct));
        else {
          const ended = performance.now();
          result.rowCount = result.rows.length; result.durationMs = Math.round((ended - started) * 100) / 100;
          // DataGrip splits a row result's time into execution (until the columns arrive) and fetching (the rows).
          if (fieldsAt !== undefined) { result.executionMs = Math.round(fieldsAt - started); result.fetchingMs = Math.round(ended - fieldsAt); }
          if (more.length) result.more = more.map(item => ({ ...item, rowCount: item.rows.length, durationMs: result.durationMs, executionMs: result.executionMs, fetchingMs: result.fetchingMs }));
          resolve(result);
        }
      };
      const active = { mayWrite, isStatement: true, isSchemaRead: activity?.category === 'metadata' && Boolean(onRows), plan: activity?.plan === true, abort: finish };
      session.active = active;
      const lose = () => this._lose(session, fail('ROCKETBRAIN_TIMEOUT', 'The query exceeded ' + timeoutMs + ' ms. Its server session was closed; reconnect explicitly.'));
      // Others ask on the metadata session too, and a session of the user holds a transaction and temporary tables. A late question about the
      // catalog ends there alone. The two minutes of a whole schema are another matter: its connection is given up, unless it is the user's.
      const isKept = active.plan || activity?.category === 'metadata' && (this._sessions.get(session.id) === session || session === this._metadataSession && !onRows);
      const timer = setTimeout(() => {
        if (active.ending) return;
        if (!isKept) { lose(); return; }
        active.ending = fail('ROCKETBRAIN_TIMEOUT', 'The query exceeded ' + timeoutMs + ' ms.');
        void this._interrupt(session, active, lose);
      }, timeoutMs);
      // Rows before a requested page are read and dropped, as DataGrip's Next Page runs the statement again.
      let skipped = 0, leading = 0;
      const end = skipRows < 0 ? [] : undefined;
      // With `onRows` the rows are handed over in parts, and the server waits while one is worked on.
      let handed = Promise.resolve(), given = 0;
      const hand = () => {
        const rows = result.rows, size = bytes, { connection } = session;
        result.rows = []; result.spatial = undefined; bytes = 0; given += rows.length;
        connection.pause();
        handed = handed.then(() => finished ? undefined : onRows({ columns: result.columns, fields: result.fields, rows, bytes: size }))
          .then(() => connection.resume(), error => this._lose(session, error, mayWrite));
      };
      const truncate = message => {
        result.truncated = true; result.warning = message;
        this._lose(session, fail('ROCKETBRAIN_RESULT_LIMIT', message), mayWrite, false); finish();
      };
      const skip = () => {
        target.truncated = true;
        if (++skipped > MAX_SKIPPED_ROWS) truncate('The result has more than ' + MAX_SKIPPED_ROWS + ' rows past the page. This console connection was closed; reconnect before running more SQL.');
      };
      try {
        // Binary-protocol binding avoids SQL_MODE-dependent value escaping.
        const options = { sql, rowsAsArray: true, typeCast: preserveNativeResult };
        const query = values.length ? session.connection.execute({ ...options, values })
          : session.connection.query(options);
        reportOutcome = this._activity(session, activity || driverActivity(sql));
        query.on('fields', fields => {
          if (finished || !fields) return;
          if (fieldsAt !== undefined) more.push(target = { columns: [], rows: [], truncated: false, affectedRows: 0, warningCount: 0, fields: [] });
          fieldsAt ??= performance.now();
          target.columns = fields.map(field => String(field.name));
          target.fields = fields.map(field => ({ name: String(field.name), schema: field.schema || '', table: field.table || '',
            originalTable: field.orgTable || '', originalName: field.orgName || '', type: field.columnType ?? null, length: field.columnLength ?? null,
            flags: field.flags ?? 0,
            ...(Number.isInteger(field.decimals) && field.decimals > 0 && field.decimals < 31 && { decimals: field.decimals }),
            characterSet: field.characterSet ?? null }));
          bytes += Buffer.byteLength(JSON.stringify(target.columns) + JSON.stringify(target.fields), 'utf8');
          if (bytes > MAX_RESULT_BYTES) this._lose(session, fail('ROCKETBRAIN_RESULT_LIMIT', 'The result column metadata exceeds 4 MiB.'), mayWrite);
        });
        query.on('result', row => {
          if (finished) return;
          if (!Array.isArray(row)) {
            if (!row || !Number.isInteger(row.affectedRows)) { this._lose(session, fail('ROCKETBRAIN_RESULT_INVALID', 'The server returned an unsupported result.'), mayWrite); return; }
            result.affectedRows = row.affectedRows; result.warningCount = row.warningStatus || 0;
            if (row.insertId != null) result.insertId = String(row.insertId);
            return;
          }
          if (target === result && leading < skipRows) { leading++; return; }
          // The last rows: everything is read, and only the end is kept.
          if (end && target === result) { end[leading++ % maxRows] = row; return; }
          if (target.truncated || target.rows.length >= maxRows) { skip(); return; }
          take(row);
        });
        /** A row as the grid shows it, the geometries in it and its size. Undefined where the connection was given up for it. */
        const shape = row => {
          let normalized;
          const cells = {};
          try {
            normalized = row.map((value, column) => {
              const type = target.fields[column]?.type;
              if (type === vectorType) return vectorResultText(value);
              const geometry = type === geometryType ? captureGeometry(value) : undefined;
              if (!geometry) return cellValue(value);
              cells[column] = geometry.observation;
              return geometry.display;
            });
          }
          catch { this._lose(session, fail('ROCKETBRAIN_RESULT_INVALID', 'A result cell could not be represented.'), mayWrite); return; }
          const spatial = target === result && Object.keys(cells).length ? { row: result.rows.length, cells } : undefined;
          return { normalized, spatial, rowBytes: Buffer.byteLength(JSON.stringify(normalized), 'utf8') +
            (spatial ? Buffer.byteLength(JSON.stringify(spatial), 'utf8') : 0) };
        };
        const add = ({ normalized, spatial, rowBytes }) => {
          if (spatial) {
            result.spatial ||= [];
            result.spatial.push({ ...spatial, row: result.rows.length });
          }
          bytes += rowBytes; target.rows.push(normalized);
        };
        const tooLarge = () => this._lose(session, fail('ROCKETBRAIN_RESULT_LIMIT', 'One result row exceeds the ' + mostBytes / 1048576 + ' MiB preview limit.'), mayWrite);
        const take = row => {
          const shaped = shape(row);
          if (!shaped) return;
          if (bytes + shaped.rowBytes > mostBytes) {
            if (!target.rows.length) tooLarge(); else skip();
            return;
          }
          add(shaped);
          if (onRows && target === result && (result.rows.length >= maxRows || bytes > HANDED_BYTES)) hand();
        };
        query.on('error', error => {
          if (error?.fatal) this._lose(session, safeError(error, session.connection?._handshakePacket?.serverVersion), mayWrite);
          else finish(active.ending ?? error);
        });
        query.on('end', () => {
          if (onRows) {
            void handed.then(() => finished || !result.rows.length && given ? undefined : onRows({ columns: result.columns, fields: result.fields, rows: result.rows, bytes }))
              .then(() => { result.given = given + result.rows.length; result.rows = []; finish(); }, finish);
            return;
          }
          // Every dropped row was read, so the whole count is known for Count Rows.
          if (end) {
            if (finished) return;
            target = result;
            // Where large values leave no room for a whole page, the last row stays and the first of them are left out.
            const kept = [];
            for (let at = leading - 1, room = mostBytes - bytes; at >= Math.max(0, leading - maxRows); at--) {
              const shaped = shape(end[at % maxRows]);
              if (!shaped) return;
              room -= shaped.rowBytes;
              if (room < 0) { if (!kept.length) { tooLarge(); return; } break; }
              kept.push(shaped);
            }
            for (const shaped of kept.reverse()) add(shaped);
            if (kept.length < leading) result.startRow = leading - kept.length + 1;
            if (!more.length) result.totalRowCount = leading;
          } else if (!more.length && (skipped || leading)) result.totalRowCount = leading + result.rows.length + skipped;
          finish();
        });
      } catch (error) { if (error?.fatal) this._lose(session, safeError(error), mayWrite); else finish(error); }
    });
  }
  /**
   * Ends the statement a session runs with KILL QUERY, over a connection of its own: the session stays. Where the statement has not ended five
   * seconds later, or the server takes no second connection, `lose` closes the session.
   */
  async _interrupt(session, active, lose) {
    const helper = newSession('interrupt', true, this._options.database), { connectionId } = session, isRunning = () => session.active === active;
    const timer = setTimeout(() => { if (isRunning()) lose(); }, 5000);
    try {
      if (!Number.isSafeInteger(connectionId)) throw fail('ROCKETBRAIN_STATE_UNAVAILABLE', 'The server did not tell the number of this connection.');
      await this._ensureConnection(helper);
      if (!isRunning()) return;
      const killed = this._control(helper, 'KILL QUERY ' + connectionId);
      active.killing = killed.catch(() => {});
      await killed;
    } catch { if (isRunning()) lose(); }
    finally {
      helper.closed = true; this._lose(helper, fail('ROCKETBRAIN_CLOSED', 'The connection that ended a statement was closed.'));
      if (!isRunning()) clearTimeout(timer);
    }
  }
  /** Undefined where nothing runs, so that a service without work is closed at once. */
  _endStatements() {
    const reason = fail('ROCKETBRAIN_CLOSED', 'The MySQL connection has been closed.'), all = new Set([...this._sessions.values(), this._metadataSession, this._measurementSession, this._rowSearchSession]);
    const running = [...all].filter(session => session?.connected && session.active?.isStatement && !session.active.ending); if (!running.length) return undefined;
    let timer; for (const session of all) if (session) { session.closed = true; session.cancellationVersion++; }
    return Promise.race([Promise.all(running.map(session => { session.active.ending = reason; return this._interrupt(session, session.active, () => {}); })), new Promise(done => { timer = setTimeout(done, 2000); })]).finally(() => clearTimeout(timer));
  }
  /**
   * Ends what a session runs because its user asked for it, on the server too: a connection that is only closed leaves a statement running there.
   * The session stays, with its transaction and its temporary tables. `stopped` is the error of the statement. False where nothing runs.
   */
  _stop(session, stopped) {
    const { active } = session;
    if (!active) return false;
    if (active.ending) return true;
    const mayWrite = Boolean(active.mayWrite), lose = () => this._lose(session, fail('ROCKETBRAIN_CANCELLED', 'The server did not confirm the end of the statement, so its connection was closed. ' +
      (mayWrite ? 'It may still run there, and its outcome is not known. ' : 'It may still run there. ') + 'Reconnect explicitly.'), mayWrite);
    // COMMIT and its like are over in a moment, and nobody could tell what became of one that was interrupted.
    if (!active.isStatement || !session.connected) { lose(); return true; }
    active.ending = stopped; active.isStopped = true;
    void this._interrupt(session, active, lose);
    return true;
  }
  async _transaction(sql, options = {}, { requireIdle = false, commitRisk = false } = {}) {
    const session = this._session(options.sessionId);
    return this._enqueue(session, async () => {
      await this._ensureConnection(session);
      if (options.expectedConnectionId !== undefined && session.connectionId !== options.expectedConnectionId) {
        throw new Error('This console reconnected after the transaction action was selected. Refresh Services and choose the session again.');
      }
      if (requireIdle && session.inTransaction) throw new Error('Commit or roll back the active transaction first.');
      if (commitRisk) options.beforeCommit?.();
      let result;
      try { result = await this._control(session, typeof sql === 'function' ? sql(session) : sql); }
      catch (error) {
        if (session.connected) {
          try { await this._refreshState(session); } catch {}
        }
        error.state = this._state(session); throw error;
      }
      try { this._observe(session, result); }
      catch (error) { this._lose(session, error, commitRisk); throw error; }
      this._editor.invalidate(session.id);
      return this._state(session);
    });
  }
  async begin(options = {}) {
    return this._transaction(session => 'START TRANSACTION ' + (session.readOnly ? 'READ ONLY' : 'READ WRITE'), options, { requireIdle: true });
  }
  commit(options = {}) { return this._transaction('COMMIT', options, { commitRisk: true }); }
  rollback(options = {}) { return this._transaction('ROLLBACK', options); }
  async setReadOnly(readOnly, options = {}) {
    if (typeof readOnly !== 'boolean') throw new Error('readOnly must be a boolean.');
    requireConnectionMode(this._writeProtection, readOnly);
    const session = this._session(options.sessionId);
    return this._enqueue(session, async () => {
      await this._ensureConnection(session);
      if (session.inTransaction) throw new Error('Commit or roll back before changing the console read/write mode.');
      const result = await this._control(session, 'SET SESSION TRANSACTION ' + (readOnly ? 'READ ONLY' : 'READ WRITE'));
      this._observe(session, result); session.readOnly = readOnly;
      this._editor.invalidate(session.id); return this._state(session);
    });
  }
  async setAutocommit(enabled, options = {}) {
    if (typeof enabled !== 'boolean') throw new Error('autocommit must be a boolean.');
    const session = this._session(options.sessionId);
    return this._enqueue(session, async () => {
      await this._ensureConnection(session);
      if (options.expectedConnectionId !== undefined && session.connectionId !== options.expectedConnectionId) {
        throw new Error('This console reconnected after the transaction menu opened. Open it again.');
      }
      if (session.inTransaction) throw new Error('Commit or roll back before changing autocommit; enabling it would implicitly commit.');
      options.beforeChange?.();
      const result = await this._control(session, 'SET SESSION autocommit = ' + (enabled ? '1' : '0'));
      this._observe(session, result); this._editor.invalidate(session.id); return this._state(session);
    });
  }
  async _observeIsolation(session, { expectedChange = false } = {}) {
    const previous = session.transactionIsolation;
    session.transactionIsolation = null;
    const result = await this._stream(session,
      "SHOW SESSION VARIABLES WHERE Variable_name IN ('transaction_isolation', 'tx_isolation')",
      [], { maxRows: 2, timeoutMs: 5000 }, false);
    await this._refreshState(session);
    session.transactionIsolation = serverIsolationLevel(result);
    if (!expectedChange && previous && previous !== session.transactionIsolation) {
      session.transactionIsolationSelection = 'unknown';
    }
    return this._state(session);
  }
  async getTransactionIsolation(options = {}) {
    const session = this._session(options.sessionId);
    return this._enqueue(session, async () => {
      await this._ensureConnection(session);
      return this._observeIsolation(session);
    });
  }
  async setTransactionIsolation(value, { sessionId, expectedConnectionId, expectedIsolation, beforeChange,
    selection = 'explicit' } = {}) {
    if (!['explicit', 'database-default'].includes(selection)) throw new Error('Choose a valid isolation selection.');
    const level = isolationLevel(value), session = this._session(sessionId);
    return this._enqueue(session, async () => {
      await this._ensureConnection(session);
      if (expectedConnectionId !== undefined && session.connectionId !== expectedConnectionId) {
        throw new Error('This console reconnected after the isolation picker opened. Open it again.');
      }
      await this._observeIsolation(session);
      if (session.inTransaction || session.outcomeUnknown) {
        throw new Error('Resolve any active or uncertain transaction before changing isolation.');
      }
      if (expectedIsolation !== undefined && session.transactionIsolation !== expectedIsolation) {
        throw new Error('This console isolation level changed after the picker opened. Open it again.');
      }
      beforeChange?.();
      if (session.transactionIsolation === level) {
        session.transactionIsolationSelection = selection;
        return this._state(session);
      }
      const result = await this._control(session, 'SET SESSION TRANSACTION ISOLATION LEVEL ' + level);
      this._editor.invalidate(session.id);
      for (const [id, review] of this._scriptReviews) if (review.sessionId === session.id) this._scriptReviews.delete(id);
      try {
        this._observe(session, result);
        const state = await this._observeIsolation(session, { expectedChange: true });
        if (state.transactionIsolation !== level) throw fail('ROCKETBRAIN_ISOLATION_NOT_OBSERVED', 'The server reported a different isolation level.');
        session.transactionIsolationSelection = selection;
        return this._state(session);
      } catch (error) {
        this._lose(session, error);
        error.state = this._state(session);
        throw error;
      }
    });
  }
  async cancel(id = 'default') {
    const session = this._session(id);
    session.cancellationVersion++;
    if (session.cancelPlan) session.cancelPlan();
    else this._stop(session, fail('ROCKETBRAIN_CANCELLED', 'The statement was cancelled.' + (session.active?.mayWrite ? ' A table without transactions, such as one of MyISAM, may keep a part of it.' : '')));
    return this._state(session);
  }
  async reconnect(id = 'default') {
    const session = this._session(id);
    if (session.active) throw new Error('Cancel or finish the current query before reconnecting.');
    return this._enqueue(session, async () => {
      if (session.connected && session.inTransaction) throw new Error('Commit or roll back before reconnecting an active transaction.');
      if (session.connection) { const connection = session.connection; session.connection = null; connection.destroy(); }
      session.connected = false; session.connectionId = null; session.needsReconnect = false;
      session.autocommit = true; session.inTransaction = false; session.transactionState = 'idle';
      session.database = this._options.database;
      session.schemaRevision++;
      session.transactionIsolation = null; session.transactionIsolationSelection = 'database-default';
      // Reconnect does not prove an earlier write's outcome and replays no SQL.
      this._editor.invalidate(session.id);
      for(const [reviewId,review]of this._scriptReviews)if(review.sessionId===id)this._scriptReviews.delete(reviewId);
      await this._ensureConnection(session); await this._begin(session); return this._state(session);
    }, { allowReconnect: true });
  }
  async closeSession(id = 'default') {
    const session = this._sessions.get(this._id(id));
    if (!session) return;
    session.closed = true;
    const reason = fail('ROCKETBRAIN_SESSION_CLOSED', 'This console session has been closed.'), { active } = session;
    // The server ends the statement of a closed console first. It is not waited for longer than a moment.
    const isRunning = active?.isStatement === true && session.connected && !active.ending;
    if (isRunning) active.ending = reason; else this._lose(session, reason);
    this._editor.invalidate(id);
    for(const [reviewId,review]of this._scriptReviews)if(review.sessionId===id)this._scriptReviews.delete(reviewId);
    this._sessions.delete(id);
    if (id === this._sharedSessionId &&
        [MODES.SINGLE_SHARED, MODES.SHARED_INTROSPECTION].includes(this._sessionControl)) {
      const replacement = newSession(id, this._defaultReadOnly, this._options.database);
      this._sessions.set(id, replacement);
      if (this._sessionControl === MODES.SINGLE_SHARED) this._metadataSession = replacement;
      this._catalogConnections = new WeakMap();
    }
    if (!isRunning) return;
    const mayWrite = Boolean(active.mayWrite); let timer;
    await Promise.race([this._interrupt(session, active, () => {}), new Promise(done => { timer = setTimeout(done, 2000); })]);
    clearTimeout(timer); this._lose(session, reason, mayWrite && session.active === active);
  }
  serverTlsEvidence() {
    return this._metadataSession.connected ? this._metadataSession.tlsEvidence || null : null;
  }
  /** The columns of the table behind a console result, in the shape of LiveConsoleService.gridTable. */
  async gridTable({ table, schema }, sessionId) {
    const session = this._session(sessionId), place = schema || session.database;
    if (!place || session.temporaryNames) return undefined;
    const links = this._links({ table, schema: place }).catch(() => []);
    const { rows } = await this._metadataQuery('SELECT c.COLUMN_NAME,c.COLUMN_TYPE,c.IS_NULLABLE,c.COLUMN_DEFAULT,c.COLUMN_KEY,c.EXTRA,c.GENERATION_EXPRESSION,c.CHARACTER_SET_NAME,c.COLLATION_NAME ' +
      "FROM information_schema.COLUMNS c JOIN information_schema.TABLES t ON t.TABLE_SCHEMA=c.TABLE_SCHEMA AND t.TABLE_NAME=c.TABLE_NAME WHERE c.TABLE_SCHEMA=? AND c.TABLE_NAME=? AND t.TABLE_TYPE='BASE TABLE' ORDER BY c.ORDINAL_POSITION", [place, table]);
    if (!rows.length) return undefined;
    // MariaDB writes the text NULL where there is no default.
    const columns = rows.map(row => columnDefinition(row)).map(column => ({ name: column.name, type: column.type, kind: column.kind === 'unsupported' ? 'text' : column.kind, nullable: column.nullable,
      defaultValue: column.nullable && column.defaultValue === 'NULL' ? null : column.defaultValue, primaryKey: column.primaryKey, autoIncrement: column.autoIncrement, generated: column.generated }));
    const linked = new Set((await links).flatMap(link => link.columns));
    for (const column of columns) column.foreignKey = linked.has(column.name);
    return { table, schema: place, current: place === session.database, keySize: columns.filter(column => column.primaryKey).length, columns,
      readOnly: session.readOnly || Boolean(tableProtection(this._writeProtection, place, table)) };
  }
  async _links({ table, schema }, incoming = false) {
    const ends = [['TABLE_SCHEMA', 'TABLE_NAME', 'COLUMN_NAME'], ['REFERENCED_TABLE_SCHEMA', 'REFERENCED_TABLE_NAME', 'REFERENCED_COLUMN_NAME']];
    const [here, there] = incoming ? ends.reverse() : ends;
    const { rows } = await this._metadataQuery(`SELECT CONSTRAINT_SCHEMA,TABLE_NAME,CONSTRAINT_NAME,${there.join()},${here[2]} FROM information_schema.KEY_COLUMN_USAGE ` +
      `WHERE ${here[0]}=? AND ${here[1]}=? AND REFERENCED_TABLE_NAME IS NOT NULL ORDER BY CONSTRAINT_SCHEMA,TABLE_NAME,CONSTRAINT_NAME,ORDINAL_POSITION`, [schema, table]);
    const found = new Map();
    for (const [owner, from, name, place, other, referenced, column] of rows) {
      const key = JSON.stringify([owner, from, name]);
      if (!found.has(key)) found.set(key, { name, catalog: null, schema: place, table: other, columns: [], referenced: [], incoming });
      found.get(key).columns.push(column); found.get(key).referenced.push(referenced);
    }
    return [...found.values()];
  }
  /** The foreign keys of a table and those of other tables that point at it, like LiveConsoleService.gridLinks. */
  async gridLinks({ table, schema }) {
    const place = schema || this._options.database;
    return [...await this._links({ table, schema: place }), ...await this._links({ table, schema: place }, true)];
  }
  /** Runs the statements of one Submit as one unit, like LiveConsoleService.submitRows. */
  submitRows(statements, { sessionId, report = () => () => {} }) {
    const session = this._session(sessionId);
    return this._enqueue(session, async () => {
      if (session.readOnly) throw fail('ROCKETBRAIN_READ_ONLY', 'This console is read-only.');
      await this._ensureConnection(session);
      const own = session.autocommit, mark = 'rocketbrain_grid';
      let at;
      await this._control(session, own ? 'START TRANSACTION' : 'SAVEPOINT ' + mark, 5000, true);
      try {
        for (const statement of statements) {
          at = statement;
          const done = report(statement), started = performance.now();
          try {
            const { affectedRows = 0 } = await this._stream(session, statement.line, [], { maxRows: 1, timeoutMs: MAX_TIMEOUT_MS }, true, { category: 'query', operation: statement.kind.toUpperCase(), direct: true });
            if (affectedRows !== 1) throw fail('ROCKETBRAIN_GRID_COUNT', `Unexpected update count received (Actual: ${affectedRows}, Expected: 1). All changes will be rolled back.`);
            done({ affectedRows, durationMs: performance.now() - started });
          } catch (error) { done(undefined, error); throw error; }
        }
        at = undefined;
        if (own) await this._control(session, 'COMMIT', 5000, true);
      } catch (error) {
        // A deadlock has taken the transaction back already; then the server knows no such savepoint.
        if (session.connected) await this._control(session, own ? 'ROLLBACK' : 'ROLLBACK TO SAVEPOINT ' + mark, 5000, true).catch(() => {});
        if (at) error.statement = at;
        throw error;
      } finally {
        if (session.connected) await this._refreshState(session).catch(() => {});
        this._editor.invalidate(session.id);
        this._reportSession?.();
      }
    });
  }
  /** Asks on the metadata session when it is its turn: `ask(session)`. */
  async _onMetadataSession(ask, existing) {
    const session = this._metadataSession, isShared = session === this._sessions.get(this._sharedSessionId);
    if (session.needsReconnect && isShared) {
      throw fail('ROCKETBRAIN_RECONNECT_REQUIRED', 'The shared session lost its server connection. Reconnect it explicitly before refreshing metadata.');
    }
    const read = async () => {
      if (existing && (session.connection !== existing || !session.connected || session.needsReconnect)) {
        throw Error('The metadata connection changed.');
      }
      // Introspection owns no user state or writes. A requested refresh may open a fresh metadata connection after loss; console sessions never
      // do this. The question before this one may have lost the connection, so it is looked at now that it is the turn of this one.
      if (session.needsReconnect && !isShared) { session.needsReconnect = false; session.inTransaction = false; session.transactionState = 'idle'; }
      await this._ensureConnection(session);
      const result = await ask(session);
      await this._refreshState(session); return result;
    };
    const context = this._sessionContext.getStore();
    return context?.active && context.session === session ? read() : this._enqueue(session, read, { allowReconnect: !isShared });
  }
  async _metadataQuery(sql, values = [], existing) {
    return this._onMetadataSession(async session => {
      const result = await this._stream(session, sql, parameters(values), { maxRows: 5000, timeoutMs: 10000 }, false,
        { category: 'metadata', operation: operationOf(sql) });
      if (result.truncated) throw new Error('The metadata exceeds the 5000-row or 4 MiB limit. Narrow the database scope.');
      return result;
    }, existing);
  }
  // A documentation lookup must not reopen a lost metadata session, even if
  // the connection is lost while the question waits in the session queue.
  documentationSession() {
    const session = this._metadataSession, { connection } = session;
    const current = () => Boolean(connection && !this._disposed && this._metadataSession === session &&
      session.connection === connection && session.connected && !session.closed && !session.needsReconnect && !session.temporaryNames);
    if (!current()) return;
    const reader = this._documentationReaders.get(connection);
    if (reader) return reader;
    const query = (sql, values) => this._metadataQuery(sql, values, connection);
    const bound = { current, query, login: randomUUID(),
      ...!this._initialization.length && session !== this._sessions.get(this._sharedSessionId) && {
        preview: (request, guard, signal) => this._documentationPreview(request, () => current() && guard(), signal, query)
      } };
    this._documentationReaders.set(connection, bound);
    return bound;
  }
  async _documentationPreview({ target, catalog, code, count }, guard, signal, metadataQuery) {
    const { schema, name, kind } = target;
    if (!guard() || signal.aborted || !code || !['table', 'view'].includes(kind) || schema !== catalog.database) return;
    const source = await observeOrigin(metadataQuery, catalog);
    if (!source || originOf(catalog) && source.stamp !== originOf(catalog).stamp) return;
    const { objectStatement } = require('./sql-name-documentation');
    return this._withRoutineSession(async (session, read, check) => {
      check();
      if (!session.readOnly || session.inTransaction || (await observeOrigin(read, catalog))?.stamp !== source.stamp) return;
      // DDL rendering reads the server's full character set list. The limit
      // for a procedure signature can truncate it and change the rendered DDL.
      const query = async (sql, values = []) => {
        check();
        const result = await this._stream(session, sql, values, { maxRows: 256, timeoutMs: 5000 }, false,
          { category: 'metadata', operation: operationOf(sql) });
        if (result.truncated) throw Error('Incomplete metadata for the preview.');
        return result;
      };
      check();
      this._observe(session, await this._control(session, 'START TRANSACTION READ ONLY', 5000));
      try {
        if (await objectStatement(target, query) !== code) return;
        check();
        const table = `${quoteIdentifier(schema)}.${quoteIdentifier(name)}`;
        const most = require('./grid-reads').previewRows() || 10, sql = count ? `SELECT COUNT(*) FROM ${table}` : `SELECT * FROM ${table} LIMIT ${most}`;
        const result = await this._stream(session, sql, [], { maxRows: count ? 1 : most, timeoutMs: 10000, mostBytes: 256 * 1024 },
          false, { category: 'query', operation: 'SELECT' });
        check();
        if (result.truncated || result.more || !result.columns.length || result.rows.some(row => row.length !== result.columns.length) ||
            await objectStatement(target, query) !== code) return;
        check();
        if (!count) return { columns: result.columns, rows: result.rows };
        const value = result.rows[0]?.[0];
        if (/^\d+$/u.test(String(value)) && Number.isSafeInteger(Number(value))) return { count: Number(value) };
      } finally {
        if (session.connected) this._observe(session, await this._control(session, 'ROLLBACK', 5000));
      }
    }, { guard, signal });
  }
  /**
   * Every row of a question about a whole schema. `_metadataQuery` is held to 5,000 rows and 4 MiB, which the columns of a few hundred tables exceed.
   * `session`: the console to ask in place of the metadata session, called when it is the turn of that console.
   */
  async _introspect(sql, values = [], session) {
    if (!session) return this._onMetadataSession(own => this._introspect(sql, values, own));
    const rows = []; let bytes = 0;
    // What comes behind the limit is read and dropped: the session may be the one of the user, whose transaction would end with the connection.
    const onRows = part => {
      bytes += part.bytes;
      if (bytes > SCHEMA_BYTES) rows.length = 0; else for (const row of part.rows) rows.push(row);
    };
    const result = await this._stream(session, sql, parameters(values), { maxRows: 5000, timeoutMs: SCHEMA_MS, onRows }, false,
      { category: 'metadata', operation: operationOf(sql) });
    if (bytes > SCHEMA_BYTES) throw fail('ROCKETBRAIN_RESULT_LIMIT', 'The columns or keys of the schema take more than 64 MiB.');
    if (result.truncated) throw fail('ROCKETBRAIN_RESULT_LIMIT', 'One name or comment of the schema exceeds the 4 MiB limit.');
    return { ...result, rows, rowCount: rows.length };
  }
  routineArgumentTypes(target) {
    return require('./sql-routine-argument-metadata').readRoutineArgumentTypes(
      (sql, bindings) => this._metadataQuery(sql, bindings), target);
  }
  // A managed console may be using a different schema or a temporary table.
  // Keep its physical connection throughout the capture. START TRANSACTION
  // commits any existing transaction, so check the server status first.
  _consolePlan(sql, { sessionId, expectedConnectionId, expectedDatabase, expectedSchemaRevision,
    cancellation, assertCurrent, confirmed, format = 'json', operationsTree }, measured) {
    const { explainSql, measuredSql, normalizePlan, consoleTree } = require('./explain-plan');
    if (measured && confirmed !== true) throw Error('Approve execution of the selected SQL before measuring it.');
    if (!sessionId || !Number.isSafeInteger(expectedConnectionId) || expectedConnectionId <= 0 ||
        !expectedDatabase || !Number.isSafeInteger(expectedSchemaRevision)) throw Error('Choose a connected SQL console to inspect the query plan.');
    const session = this._session(sessionId), isRested = Boolean(session.rested);
    let { connection } = session;
    return this._enqueue(session, async () => {
      if (isRested) ({ connection } = session);
      let stopped, subscription;
      const check = () => {
        if (stopped || cancellation?.isCancellationRequested) throw fail('ROCKETBRAIN_CANCELLED', 'The query plan was cancelled.');
        if (!connection || !session.connected || session.needsReconnect || session.outcomeUnknown || session.connection !== connection ||
            this._sessions.get(sessionId) !== session || session.connectionId !== expectedConnectionId ||
            session.database !== expectedDatabase || session.schemaRevision !== expectedSchemaRevision) {
          throw Error('The console connection or schema changed. Choose the statement again.');
        }
        assertCurrent?.();
      };
      const stop = () => {
        stopped = true;
        const { active } = session;
        if (!active?.plan || active.ending) return;
        active.ending = fail('ROCKETBRAIN_CANCELLED', 'The query plan was cancelled.');
        void this._interrupt(session, active, () => this._lose(session, active.ending));
      };
      check();
      session.cancelPlan = stop;
      try {
        subscription = cancellation?.onCancellationRequested?.(stop);
        check();
        const { sqlMode, dialect: engine, serverVersion: version, serverConnectionId } = await this._scriptContext(session);
        check();
        if (serverConnectionId !== String(expectedConnectionId)) throw Error('The console connection changed. Choose the statement again.');
        if (session.inTransaction !== false) throw Error('Finish the current console transaction before inspecting a query plan.');
        if (engine !== 'mysql' && format === 'tree') throw Error('MySQL TREE text requires MySQL.');
        const [major, minor, patch] = version.split('.').map(part => parseInt(part, 10));
        const tree = engine === 'mysql' && (measured || format === 'tree' || operationsTree &&
          (major > 8 || major === 8 && (minor > 0 || minor === 0 && patch >= 16)));
        const output = tree ? 'tree' : 'json';
        const statement = measured ? measuredSql(sql, sqlMode, engine) : explainSql(sql, sqlMode, output);
        let report;
        const begun = await this._control(session, 'START TRANSACTION READ ONLY');
        try {
          this._observe(session, begun);
          if (!session.inTransaction) throw Error('The server did not open the read-only transaction for the query plan.');
          check();
          const result = await this._stream(session, statement, [], { maxRows: 1, timeoutMs: 10000 }, false,
            { category: 'query', operation: measured && engine === 'mariadb' ? 'ANALYZE' : 'EXPLAIN', plan: true, sqlMode });
          check();
          if (result.truncated || result.more || result.rows.length !== 1 || result.rows[0].length !== 1) throw Error('Expected one complete query plan.');
          const plan = { raw: result.rows[0][0], engine, version, database: expectedDatabase, measured, format: output };
          report = tree && operationsTree ? consoleTree(plan) : normalizePlan(plan);
        } finally {
          if (session.connected && session.connection === connection) {
            try {
              this._observe(session, await this._control(session, 'ROLLBACK'));
              if (session.inTransaction) throw Error('Could not close the read-only query plan transaction.');
            } catch (error) {
              this._lose(session, error);
              throw error;
            }
          }
        }
        check();
        return report;
      } finally {
        delete session.cancelPlan;
        subscription?.dispose();
      }
    });
  }
  async explainQueryPlan(sql, options = {}) {
    const { assertCurrent, format = 'json' } = options;
    const { explainSql, normalizePlan } = require('./explain-plan');
    // Detect unsafe or ambiguous input before opening an introspection session.
    explainSql(sql, undefined, format);
    if (options.sessionId !== undefined || options.expectedConnectionId !== undefined) return this._consolePlan(sql, options, false);
    const context = await this._metadataQuery('SELECT VERSION(), DATABASE(), @@SESSION.sql_mode');
    const [version, database, mode] = context.rows[0] ?? [];
    if (typeof version !== 'string' || typeof database !== 'string' || typeof mode !== 'string') {
      throw Error('Could not confirm the database and SQL mode for visual EXPLAIN.');
    }
    const engine = /mariadb/i.test(version) ? 'mariadb' : 'mysql';
    if (engine !== 'mysql' && format === 'tree') throw Error('Use JSON with this MariaDB connection. MySQL TREE text requires MySQL.');
    const statement = explainSql(sql, mode.split(',').filter(Boolean), format);
    assertCurrent?.();
    const result = await this._metadataQuery(statement);
    if (result.rows.length !== 1 || result.rows[0].length !== 1) throw Error('Expected one plan from the server.');
    return normalizePlan({ raw: result.rows[0][0], engine, version, database, format });
  }
  explainGroundedQuery(scope, proposal, expectedFingerprint, { guard, signal } = {}) {
    const { projectGrounding, compileGroundedQuery } = require('./local-sql-grounding');
    const { explainSql, normalizePlan } = require('./explain-plan');
    return this._withRoutineSession(async (session, read, check) => {
      const { rows: [[serverVersion, database, mode, folding] = []] } = await read('SELECT VERSION(), DATABASE(), @@SESSION.sql_mode, @@lower_case_table_names');
      if (typeof mode !== 'string' || typeof serverVersion !== 'string' || database !== this._options.database ||
          !Array.isArray(scope.selections) || scope.selections.length < 2 || scope.selections.length > 4 ||
          scope.selections.some(item => !/^[A-Za-z_][A-Za-z0-9_$]{0,63}$/.test(item?.table ?? ''))) {
        throw Error('The grounded plan database context could not be confirmed.');
      }
      const dialect = /mariadb/i.test(serverVersion) ? 'mariadb' : 'mysql';
      const sqlMode = mode.split(',').filter(Boolean);
      const catalog = { database, dialect, serverVersion, sqlMode, tableNameCaseSensitive: Number(folding) === 0,
        semanticContextObserved: true, coverage: { tables: 'loaded', columns: 'loaded', foreignKeys: 'loaded' }, tables: [] };
      this._observe(session, await this._control(session, 'START TRANSACTION READ ONLY', 5000));
      try {
        if (!session.readOnly || !session.inTransaction) throw Error('The grounded plan requires an isolated read-only transaction.');
        const readObserved = async (sql, values) => {
          check();
          const result = await this._stream(session, sql, values, { maxRows: 1000, timeoutMs: 5000 }, false,
            { category: 'metadata', operation: operationOf(sql) });
          if (result.truncated) throw Error('The selected table metadata exceeds the grounded plan inspection limit.');
          return result;
        };
        for (const { table } of [...scope.selections].sort((a, b) => a.table < b.table ? -1 : a.table > b.table ? 1 : 0)) {
          const { rows } = await read('SELECT TABLE_TYPE, ENGINE FROM information_schema.TABLES ' +
            'WHERE CAST(TABLE_SCHEMA AS BINARY)=CAST(? AS BINARY) AND CAST(TABLE_NAME AS BINARY)=CAST(? AS BINARY)', [database, table]);
          if (rows.length !== 1 || rows[0][0] !== 'BASE TABLE' || !/^innodb$/i.test(rows[0][1])) {
            throw Error('A grounded-plan table is no longer an observed InnoDB base table. Prepare the proposal again.');
          }
          // Hold the table metadata lock through EXPLAIN without selecting any stored values.
          await read(`SELECT 1 FROM ${quoteIdentifier(database)}.${quoteIdentifier(table)} LIMIT 0`);
          const observed = await readMetadata(readObserved, database, 0, table, { exactScope: true });
          if (observed.coverage.foreignKeys !== 'loaded') throw Error('The foreign key metadata changed or is no longer visible.');
          catalog.tables.push(...observed.tables);
        }
        const current = projectGrounding(catalog, scope);
        if (current.fingerprint !== expectedFingerprint) throw Error('The approved table or foreign key metadata changed. Prepare the proposal again.');
        if (!session.inTransaction) throw Error('The grounded plan lost its read-only transaction.');
        const { sql } = compileGroundedQuery(current, proposal);
        const { rows } = await read(explainSql(sql, sqlMode));
        check();
        if (rows.length !== 1 || rows[0].length !== 1) throw Error('Expected one estimated plan from the server.');
        return normalizePlan({ raw: rows[0][0], engine: dialect, version: serverVersion, database, format: 'json' });
      } finally {
        if (session.connected) this._observe(session, await this._control(session, 'ROLLBACK', 5000));
      }
    }, { guard, signal });
  }
  async measureQueryPlan(sql, options = {}) {
    const { assertCurrent, cancellation } = options;
    const { validatePlanQuery, measuredSql, normalizePlan } = require('./explain-plan');
    validatePlanQuery(sql, undefined, { measured: true });
    if (options.sessionId !== undefined || options.expectedConnectionId !== undefined) return this._consolePlan(sql, options, true);
    this._assertOpen();
    if (this._measurementSession) throw Error('Wait for the current query measurement.');
    const session = newSession('query-measurement', true, this._options.database);
    this._measurementSession = session;
    const cancelled = () => fail('ROCKETBRAIN_CANCELLED', 'The query measurement was cancelled.');
    let subscription;
    const check = () => {
      if (cancellation?.isCancellationRequested) throw cancelled();
      this._assertOpen();
      assertCurrent?.();
    };
    try {
      subscription = cancellation?.onCancellationRequested?.(() => { if (!this._stop(session, cancelled())) this._lose(session, cancelled()); });
      check();
      await this._ensureConnection(session);
      check();
      const context = await this._stream(session, 'SELECT VERSION(), DATABASE(), @@SESSION.sql_mode', [], { maxRows: 2, timeoutMs: 5000 }, false);
      const [version, database, mode] = context.rows[0] ?? [];
      if (typeof version !== 'string' || database !== this._options.database || typeof mode !== 'string') {
        throw Error('Could not confirm the database and SQL mode for query measurement.');
      }
      const engine = /mariadb/i.test(version) ? 'mariadb' : 'mysql';
      const statement = measuredSql(sql, mode.split(',').filter(Boolean), engine);
      check();
      await this._control(session, engine === 'mysql' ? 'SET SESSION max_execution_time = 8000' : 'SET SESSION max_statement_time = 8');
      check();
      this._observe(session, await this._control(session, 'START TRANSACTION READ ONLY'));
      check();
      let result;
      try {
        result = await this._stream(session, statement, [], { maxRows: 1, timeoutMs: 10000 }, false,
          { category: 'query', operation: engine === 'mysql' ? 'EXPLAIN' : 'ANALYZE' });
      } catch (error) {
        if (['ER_QUERY_TIMEOUT', 'ER_STATEMENT_TIMEOUT'].includes(error.code)) {
          throw fail('ROCKETBRAIN_TIMEOUT', 'The server stopped the measurement at its time limit.');
        }
        throw error;
      }
      check();
      if (result.truncated || result.rows.length !== 1 || result.rows[0].length !== 1) throw Error('Expected one measurement plan from the server.');
      return normalizePlan({ raw: result.rows[0][0], engine, version, database, measured: true,
        format: engine === 'mysql' ? 'tree' : 'json' });
    } finally {
      subscription?.dispose();
      session.closed = true;
      this._lose(session, fail('ROCKETBRAIN_CLOSED', 'The isolated measurement session closed.'));
      if (this._measurementSession === session) this._measurementSession = undefined;
    }
  }
  /** Runs the statements of Full-text Search in a read-only session of its own, each for at most `timeoutMs`. `each(index, result, error)` gets what each one answered. */
  async searchRows(statements, { maxRows = 10, timeoutMs = 60000, assertCurrent, cancellation, each } = {}) {
    this._assertOpen();
    if (this._rowSearchSession) throw Error('A full-text search is already running.');
    const session = newSession('database-row-search', true, this._options.database);
    this._rowSearchSession = session;
    const cancelled = () => fail('ROCKETBRAIN_CANCELLED', 'The full-text search was cancelled.');
    const check = () => {
      if (cancellation?.isCancellationRequested) throw cancelled();
      this._assertOpen();
      assertCurrent?.();
    };
    let subscription;
    try {
      subscription = cancellation?.onCancellationRequested?.(() => { if (!this._stop(session, cancelled())) this._lose(session, cancelled()); });
      check();
      await this._ensureConnection(session);
      check();
      this._observe(session, await this._control(session, 'START TRANSACTION READ ONLY'));
      for (const [index, sql] of statements.entries()) {
        check();
        let result, error;
        try { result = await this._stream(session, sql, parameters([]), { maxRows, timeoutMs }, false, { category: 'metadata', operation: 'SELECT', database: this._options.database }); }
        catch (failure) { if (failure?.code === 'ROCKETBRAIN_CANCELLED' || failure?.fatal) throw failure; error = failure; }
        check();
        await each?.(index, result, error);
      }
    } finally {
      subscription?.dispose();
      session.closed = true;
      this._lose(session, fail('ROCKETBRAIN_CLOSED', 'The session of the full-text search closed.'));
      this._rowSearchSession = undefined;
    }
  }
  async schema() {
    const result = await this._introspect('SELECT TABLE_NAME, COLUMN_NAME, COLUMN_TYPE, COLUMN_KEY FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? ORDER BY TABLE_NAME, ORDINAL_POSITION', [this._options.database]);
    const tables = new Map();
    for (const [tableName, name, type, key] of result.rows) {
      if (!tables.has(tableName)) tables.set(tableName, { name: tableName, columns: [] });
      tables.get(tableName).columns.push({ name, type, primaryKey: key === 'PRI' });
    }
    return [...tables.values()];
  }
  /** Makes the connection that schemas are read with. Without it the first question does. */
  async connectMetadata() { await this._enqueue(this._metadataSession, () => this._ensureConnection(this._metadataSession)); }
  // A catalog can outlive both the service and its login. Keeping the connection
  // as a value under the catalog would keep the driver's credentials with it.
  _rememberCatalog(connection, catalog) {
    let catalogs = this._catalogConnections.get(connection);
    if (!catalogs) this._catalogConnections.set(connection, catalogs = new WeakSet());
    catalogs.add(catalog);
  }
  isCurrentCatalog(catalog) {
    const session = this._metadataSession;
    return session.connected && !session.needsReconnect && !session.outcomeUnknown && !session.inTransaction &&
      !session.temporaryNames && !hasRetainedObjects(catalog) && this._catalogConnections.get(session.connection)?.has(catalog) === true;
  }
  /** `level`: how much of the schema is read (introspection-levels.js), 1 to 3, or 'current', 'other' and 'system' for the level its number of tables, views and routines asks for. */
  async metadata(database = this._options.database, { remember = false, level = 3 } = {}) {
    this._assertOpen();
    let connection, lost;
    const stopped = this._stoppedReads, isStopped = () => stopped !== this._stoppedReads;
    const read = async (sql, values) => {
      // One schema is read over one connection. Where that has ended, its end is the answer, and nothing more is asked over another one.
      if (isStopped()) lost ??= fail('ROCKETBRAIN_CANCELLED', 'The read was cancelled.');
      if (lost) throw lost;
      let result;
      try { result = await this._introspect(sql, values); }
      catch (error) {
        // A server that lets one question wait until its time is over would let every other part of the schema wait as long.
        if (error?.code === 'ROCKETBRAIN_TIMEOUT' || isStopped() || connection && connection !== this._metadataSession.connection) lost = error;
        throw error;
      }
      const active = this._metadataSession.connection;
      if (!active || connection && active !== connection) throw lost = Error('The metadata session changed. Refresh the full catalog again.');
      connection = active;
      return result;
    };
    if (typeof level === 'string') try {
      const { rows: [[count] = []] } = await read('SELECT (SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = ?) + (SELECT COUNT(*) FROM information_schema.ROUTINES WHERE ROUTINE_SCHEMA = ?)', [database, database]);
      level = autoLevel(level, Number(count) || 0);
    } catch (error) { if (lost) throw lost; level = 2; }
    const catalog=await readMetadata(read,database,++this._revision, undefined, { exactScope: true, definitions: true, level });
    try {
      const result=await read('SELECT VERSION(), @@sql_mode, @@lower_case_table_names',[]);
      const [version,mode,folding]=result.rows[0];
      catalog.serverVersion=String(version);catalog.dialect=/mariadb/i.test(version)?'mariadb':'mysql';catalog.sqlMode=String(mode).split(',').filter(Boolean);catalog.tableNameCaseSensitive=Number(folding)===0;catalog.semanticContextObserved=true;
    }catch{catalog.semanticContextObserved=false;catalog.warnings.push({area:'semanticContext',message:'Server SQL mode and identifier rules could not be observed.'});}
    if (catalog.semanticContextObserved) {
      if (catalog.level === 1) { for (const object of [...catalog.tables, ...catalog.views]) object.checks = []; catalog.coverage.checks = 'partial'; }
      else await attachCheckMetadata(read, catalog);
      // A shared console can switch roles between metadata statements.
      if (remember && catalog.complete && !lost && this._metadataSession !== this._sessions.get(this._sharedSessionId)) {
        const origin = await observeOrigin(read, catalog).catch(() => undefined);
        const session = this._metadataSession;
        if (origin && !session.inTransaction && !session.temporaryNames && !session.outcomeUnknown) rememberOrigin(catalog, origin);
      }
      if (connection && connection === this._metadataSession.connection) this._rememberCatalog(connection, catalog);
    }
    if (lost || connection && connection !== this._metadataSession.connection) {
      throw lost ?? Error('The metadata session changed. Refresh the full catalog again.');
    }
    return catalog;
  }
  /** Tables and views of a schema in full, for one that was read at level 1: a Map by their names. What is not there any more, or cannot be read, is left out. */
  async objectsOf(names, database = this._options.database) {
    this._assertOpen();
    const found = new Map(), read = (sql, values) => this._metadataQuery(sql, values);
    if (!names.length) return found;
    const { rows: [[version] = []] } = await read('SELECT VERSION()', []), dialect = /mariadb/i.test(version) ? 'mariadb' : 'mysql';
    for (const name of names) try {
      const catalog = await readMetadata(read, database, 0, name, { exactScope: true, definitions: true }); catalog.dialect = dialect;
      await attachCheckMetadata(read, catalog, name);
      const [object] = [...catalog.tables, ...catalog.views]; if (object?.columns.length) found.set(name, object);
    } catch (error) { if (error.fatal || error.code?.startsWith('ROCKETBRAIN_')) throw error; }
    return found;
  }
  /**
   * Ends the reads of whole schemas that are under way, and keeps their session: a console may share it, with a transaction of the user. Where the
   * server does not end its question, the time for a schema does.
   */
  stopMetadata() {
    this._stoppedReads++;
    const session = this._metadataSession, { active } = session;
    if (!active?.isSchemaRead) return;
    active.ending = fail('ROCKETBRAIN_CANCELLED', 'The read was cancelled.');
    void this._interrupt(session, active, () => {});
  }
  async _relationshipCatalog(read, request) {
    this._assertOpen();
    let connection;
    const query = async (sql, values) => {
      const result = await this._metadataQuery(sql, values);
      const active = this._metadataSession.connection;
      if (!active || connection && connection !== active) throw Error('The metadata session changed while inspecting the relationship. Inspect again.');
      connection = active;
      return result;
    };
    return read(query, this._options.database, request, ++this._revision);
  }
  relationshipTargetCatalog(request) {
    return this._relationshipCatalog(readForeignKeyTargetCatalog, request);
  }
  relationshipJoinCatalog(request) {
    return this._relationshipCatalog(readRelationshipJoinCatalog, request);
  }
  /** Reads again what changed in a catalog that this connection read. `{ full: true }`: the schema is too large for that, `metadata()` reads it whole. */
  async refreshCatalog(request) {
    const connection = this._metadataSession.connection;
    const assertCurrent = () => {
      request.assertCurrent?.();
      if (!connection || connection !== this._metadataSession.connection || !this._catalogConnections.get(connection)?.has(request.before)) {
        throw Error('The metadata session changed. Refresh the full catalog first.');
      }
    };
    assertCurrent();
    const result = await this._relationshipCatalog(readCatalogRefresh, { ...request, assertCurrent });
    assertCurrent();
    if (!result.full) {
      this._rememberCatalog(connection, result.catalog);
      const retained = hasRetainedObjects(request.before) && (request.names || !result.catalog.complete || result.report.failed.length);
      rememberOrigin(result.catalog, originOf(request.before), retained ? result.report.refreshed : undefined, request.before);
    }
    return result;
  }
  /** Refresh selected objects on a verified base. The base itself never becomes
   * a live catalog, and no fingerprints survive the change of connection. */
  async adoptCatalog({ before, schema = this._options.database, names, assertCurrent }) {
    this._assertOpen();
    const session = this._metadataSession, { connection } = session, stopped = this._stoppedReads;
    const safe = () => connection && session === this._metadataSession && session !== this._sessions.get(this._sharedSessionId) && session.connection === connection &&
      session.connected && !session.inTransaction && !session.temporaryNames && !session.needsReconnect && !session.outcomeUnknown;
    if (!names?.length || !safe() || !canReuse(before, schema)) return { full: true };
    const check = () => {
      assertCurrent?.();
      if (this._disposed || stopped !== this._stoppedReads || !safe()) throw fail('ROCKETBRAIN_CANCELLED', 'The metadata session changed during refresh.');
    };
    const origin = originOf(before);
    const matches = async () => {
      check();
      const seen = await observeOrigin((sql, values) => this._metadataQuery(sql, values), before).catch(() => undefined);
      check();
      return seen?.server === origin.server && seen.stamp === origin.stamp;
    };
    if (!await matches()) return { full: true };
    const result = await this._relationshipCatalog(readCatalogRefresh, { before, schema, names, assertCurrent: check });
    check();
    if (result.full || result.report.failed.length || !result.catalog.complete || !await matches()) return { full: true };
    rememberOrigin(result.catalog, origin, result.report.refreshed);
    this._rememberCatalog(connection, result.catalog);
    return result;
  }
  relatedRowsCatalog(request) { return this._relationshipCatalog(readRelatedCatalog, request); }
  crossLogicalEndpoint(request) { return this._relationshipCatalog(require('./cross-schema-logical').visibleEndpoint, request); }
  inspectCrossLogical(request) { return this._relationshipCatalog(require('./cross-schema-logical').inspectCrossLogical, request); }
  canFollowSqlResult(sessionId, connectionId) {
    const session = this._sessions.get(sessionId);
    return Boolean(session && session.connectionId === connectionId && session.connected && !session.closed &&
      !session.temporaryNames && session.autocommit && !session.inTransaction &&
      !session.needsReconnect && !session.outcomeUnknown);
  }
  _sqlRelatedServer(session) {
    const { sourceServer } = require('./sql-related-source');
    return sourceServer(sql => this._stream(session, sql, [], { maxRows: 2, timeoutMs: 3000 }, false,
      { category: 'metadata', operation: 'SELECT' }));
  }
  async matchesRelatedRoute(sessionId, server) {
    const session = this._session(sessionId);
    return this._enqueue(session, async () => session.readOnly && session.autocommit && !session.inTransaction && session.connected &&
      await this._sqlRelatedServer(session) === server);
  }
  async captureSqlRowSource(sql, result, sessionId) {
    if (!result.rows.length || !this.canFollowSqlResult(sessionId, result.state?.connectionId)) return null;
    const { sourceServer, parseProjection, describeSource, proveProjection } = require('./sql-related-source');
    const shape = parseProjection(sql, this._options.database);
    if (!shape) return null;
    const session = this._session(sessionId), connectionId = result.state.connectionId;
    const server = await this._enqueue(session, () => {
      return this.canFollowSqlResult(sessionId, connectionId) ? this._sqlRelatedServer(session) : null;
    });
    if (!server) return null;
    const observed = await this._relationshipCatalog(async (query, _database, target) => {
      return await sourceServer(query) === server ? describeSource(query, target) : null;
    }, shape);
    const source = this.canFollowSqlResult(sessionId, connectionId) ? proveProjection(result, shape, observed) : null;
    return source && { ...source, server };
  }
  recheckSqlRowSource(request) {
    return this._relationshipCatalog(require('./sql-related-source').recheckSource, request);
  }
  joinCompletionCatalog(request) { return this._relationshipCatalog(readJoinCatalog, request); }
  previewTable(name, options) { return this._editor.previewTable(name, options); }
  countTableRows(options) { return this._editor.countTableRows(options); }
  openKeysetBrowser(name, options) { return this._editor.openKeysetBrowser(name, options); }
  readKeysetPage(id, options, adjacentTo) { return this._editor.readKeysetPage(id, options, adjacentTo); }
  closeKeysetBrowser(id) { return this._editor.closeKeysetBrowser(id); }
  previewRelatedTable(target, options) { return this._editor.previewRelatedTable(target, options); }
  retainTableSnapshot(binding) { return this._editor.retainTableSnapshot(binding); }
  stageGridPaste(request) { return this._editor.stagePaste(request); }
  markDatasetDeletes(request) { return this._editor.markDatasetDeletes(request); }
  releaseTableSnapshot(binding) { return this._editor.releaseTableSnapshot(binding); }
  reviewChangeSet(changes) { return this._editor.reviewChangeSet(changes); }
  captureChangeSetReview(request) { return this._editor.captureReview(request); }
  rebindChangeSetReview(request) { return this._editor.rebindReview(request); }
  applyChangeSet(review) { return this._editor.applyChangeSet(review); }
  listSchemaObjects() { return this._objectEditor.list(); }
  inspectSchemaObject(request) { return this._objectEditor.inspect(request); }
  previewSchemaObject(request) { return this._objectEditor.preview(request); }
  applySchemaObject(request) { return this._objectEditor.apply(request); }
  discardSchemaObject(id) { return this._objectEditor.discard(id); }
  listSchemaObjectRecoveries() { return this._objectEditor.listRecoveries(); }
  recoverSchemaObject(request) { return this._objectEditor.recover(request); }
  openTableDesigner(request) { return this._schemaDesigner.open(request); }
  previewTableDesign(request) { return this._schemaDesigner.preview(request); }
  applyTableDesign(request) { return this._schemaDesigner.apply(request); }
  discardTableDesign(reviewId) { return this._schemaDesigner.discard(reviewId); }
  previewSchemaRename(request) { if(this._schemaApplier.applying||this._schemaRecovery.applying||this._streamImportState?.running||this._streamImportState?.pending)throw fail('ROCKETBRAIN_SCHEMA_BUSY','Wait for schema application/import to finish.');return this._schemaRenamer.preview(request); }
  listSchemaPrograms() { return this._schemaRecovery.listPrograms(); }
  analyzeSchemaPrograms(request) { return this._schemaRecovery.analyzePrograms(request); }
  previewSchemaRebuild(request) { return this._schemaRecovery.preview(request); }
  applySchemaRebuild(request) { return this._schemaRecovery.apply(request); }
  recoverSchemaRebuild(request) { return this._schemaRecovery.recover(request); }
  listSchemaRecoveries() { return this._schemaRecovery.list(); }
  discardSchemaRebuild(reviewId) { return this._schemaRecovery.discard(reviewId); }
  previewSchemaMigration(request) { return this._schemaApplier.preview(request); }
  applySchemaMigration(request) { return this._schemaApplier.apply(request); }
  discardSchemaMigration(reviewId) { return this._schemaApplier.discard(reviewId); }
  applySchemaRename(review) {
    if(this._schemaApplier.applying||this._schemaRecovery.applying||this._streamImportState?.running||this._streamImportState?.pending)throw fail('ROCKETBRAIN_SCHEMA_BUSY','Wait for schema application/import to finish.');
    if([...this._sessions.values()].some(session=>session.scriptRunning))throw fail('ROCKETBRAIN_SCHEMA_BUSY','Wait for every SQL script to finish before applying schema DDL.');
    return this._schemaRenamer.apply(review);
  }
  discardSchemaRename(reviewId) { return this._schemaRenamer.discard(reviewId); }
  async dispose() {
    if (this._disposed) return;
    // The statements that still run are ended on the server first, in a moment. Nothing new begins meanwhile.
    const ending = this._ending ??= this._endStatements();
    if (ending) { await ending; if (this._disposed) return; }
    this._disposed = true;
    this._clock?.dispose(); this._watching?.dispose();
    if (this._measurementSession) {
      this._lose(this._measurementSession, fail('ROCKETBRAIN_CLOSED', 'The isolated measurement session closed.'));
    }
    if (this._rowSearchSession) {
      this._lose(this._rowSearchSession, fail('ROCKETBRAIN_CLOSED', 'The isolated row search session closed.'));
    }
    try{
    this._schemaRenamer.dispose();
    await this._schemaDesigner.dispose();
    await this._objectEditor.dispose();
    await this._schemaApplier.dispose();
    await this._schemaRecovery.dispose();
    this._scriptReviews.clear();
    for (const session of new Set([...this._sessions.values(), this._metadataSession])) {
      session.closed = true; this._lose(session, fail('ROCKETBRAIN_CLOSED', 'The MySQL connection has been closed.'));
    }
    this._sessions.clear(); this._options.password = '';
    this._editor.models.clear(); this._editor.reviews.clear();
    }finally{this._options.password='';if(this._options.ssl?.key)this._options.ssl.key='';if(this._options.ssl?.passphrase)this._options.ssl.passphrase='';await this._connectionCleanup();}
  }
}

module.exports = { MysqlService, validateReadQuery, validateQuery };
