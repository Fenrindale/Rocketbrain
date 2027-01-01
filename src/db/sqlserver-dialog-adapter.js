'use strict';

const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { examineJdbcDriver, runJdbc, listedName } = require('./jdbc');
const { catalogNames, plainKind } = require('./jdbc-schema-names');
const { withSourcePasswords } = require('./source-passwords');
const { createConnectionAttempts } = require('./connection-attempts');
const { createEngineSessions } = require('./engine-sessions');
const { validateQuery, tokenize } = require('./sql-policy');

const storageKey = 'rocketbrain.sqlserver.profiles.v1';
const driverClass = 'com.microsoft.sqlserver.jdbc.SQLServerDriver';
const { connectionValidationError } = require('./connection-test-diagnostics');
const fail = message => connectionValidationError('ROCKETBRAIN_DIALOG', message);
const validId = value => typeof value === 'string' && /^[a-f0-9-]{36}$/i.test(value);
const validName = value => typeof value === 'string' && value.trim() && value.length <= 120 &&
  !/[\x00-\x1f\x7f]/u.test(value);
const validHost = value => typeof value === 'string' && value.length <= 253 &&
  /^(?:[a-z0-9](?:[a-z0-9_-]{0,61}[a-z0-9])?)(?:\.(?:[a-z0-9](?:[a-z0-9_-]{0,61}[a-z0-9])?))*$/iu.test(value);
const validDatabase = value => typeof value === 'string' && value.length <= 128 &&
  (value === '' || /^[\p{L}_](?:[\p{L}\p{N}_$. #@-]*[\p{L}\p{N}_$#@-])?$/u.test(value));
const urlValue = value => /^[\w$-]*$/u.test(value) ? value : `{${value}}`;
const validInstance = value => value === undefined || value === '' ||
  typeof value === 'string' && /^[a-z0-9_-]{1,128}$/iu.test(value);
const validJar = value => typeof value === 'string' && path.isAbsolute(value) &&
  /\.jar$/iu.test(value) && value.length <= 4096 && !/[\x00-\x1f\x7f]/u.test(value) &&
  !/^[\\/]{2}/u.test(value) && (process.platform !== 'win32' || /^[a-z]:[\\/]/iu.test(value));
const hash = value => typeof value === 'string' && /^[a-f0-9]{64}$/u.test(value);
const validRoute = profile => validHost(profile?.host) && Number.isInteger(Number(profile.port)) &&
  Number(profile.port) >= 1 && Number(profile.port) <= 65535 && validDatabase(profile.database) &&
  validInstance(profile.instance);
const conflictingNamedPort = profile => Boolean(profile?.instance) && Number(profile.port) !== 1433;
const remoteSources = new Set(['OPENROWSET', 'OPENQUERY', 'OPENDATASOURCE']);
function validateSqlServerSelect(sql) {
  const reviewed = validateQuery(sql, { readOnly: true, allowOptimizerHints: false });
  const tokens = tokenize(sql, true, { allowOptimizerHints: false });
  const advancesSequence = tokens.some((token, index) => token.kind === 'word' &&
    token.upper === 'NEXT' && tokens[index + 1]?.upper === 'VALUE' &&
    tokens[index + 2]?.upper === 'FOR');
  if (reviewed.first !== 'SELECT' || advancesSequence ||
    tokens.some(token => token.kind === 'word' && remoteSources.has(token.upper))) {
    throw fail('This SQL Server console accepts one local SELECT statement at a time.');
  }
}

function normalize(profile) {
  if (conflictingNamedPort(profile))
    throw fail('Clear Instance to connect by port, or leave Port at its default 1433 for named-instance discovery.');
  if (!validId(profile?.id) || !validName(profile.name) || profile.connectionType !== 'default' ||
      !validRoute(profile) || typeof profile.user !== 'string' ||
      !profile.user.trim() || profile.user.length > 128 || /[\x00-\x1f\x7f]/u.test(profile.user) ||
      !validJar(profile.jar)) {
    throw fail('Enter a SQL Server name, host, port, database, user, and absolute local Microsoft JDBC driver JAR.');
  }
  return {
    id: profile.id, name: profile.name.trim(), host: profile.host.toLowerCase(),
    port: Number(profile.port), instance: profile.instance || '', database: profile.database,
    user: profile.user.trim(),
    jar: path.normalize(profile.jar), connectionType: 'default',
    // A source from before this choice has no such field: its certificate is checked.
    ...(profile.trustServerCertificate === true && { trustServerCertificate: true })
  };
}

function sqlServerJdbcUrl(profile) {
  if (!validRoute(profile)) throw fail('Enter a valid SQL Server host, port and database.');
  if (conflictingNamedPort(profile))
    throw fail('Clear Instance to connect by port, or leave Port at its default 1433 for named-instance discovery.');
  return 'jdbc:sqlserver://' + profile.host.toLowerCase() +
    (profile.instance ? '\\' + profile.instance : ':' + Number(profile.port)) +
    (profile.database ? ';databaseName=' + urlValue(profile.database) : '') +
    ';encrypt=true;trustServerCertificate=' + (profile.trustServerCertificate === true);
}

function createSqlServerDialogAdapter({ scopeOf = () => undefined,
  state, isTrusted = () => true, changed = () => {}, getJavaHome,
  approve = async () => false, approveServer = async () => true, inspect = examineJdbcDriver, run = runJdbc, passwords, routed = (_id, credential) => credential
}) {
  let disposed = false;
  let pending = Promise.resolve();
  const approvals = new Map(), attempts = createConnectionAttempts('SQL Server');
  const mutate = action => {
    const job = pending.then(action, action);
    pending = job.then(() => {}, () => {});
    return job;
  };
  const trusted = () => {
    if (disposed || !isTrusted()) throw fail('Trust the workspace before using SQL Server data sources.');
  };
  const stored = () => {
    const value = state.get(storageKey);
    if (value?.version !== 1 || !Array.isArray(value.profiles) || value.profiles.length > 32) return [];
    return value.profiles.flatMap(item => {
      try {
        const profile = normalize(item);
        const approved = item.approved;
        if (!validId(item.revision) || approved?.driverClass !== driverClass ||
            !validJar(approved.jar) || !hash(approved.sha256) ||
            !hash(approved.classpathFingerprint) ||
            !Number.isInteger(approved.size) || approved.size < 1 || approved.size > 64 * 1024 * 1024) return [];
        return [{ ...profile, revision: item.revision, approved: {
          jar: approved.jar, sha256: approved.sha256, size: approved.size,
          driverClass, libraries: [], classpathFingerprint: approved.classpathFingerprint
        } }];
      } catch { return []; }
    });
  };
  const list = () => stored().map(({ revision, approved, ...profile }) => ({
    id: profile.id, profile, revision, engine: 'sqlserver', hasSavedPassword: false
  }));
  async function driver(profile) {
    trusted();
    const saved = stored().find(item => item.id === profile.id && item.jar === profile.jar);
    if (saved) return saved.approved;
    const cached = approvals.get(profile.id);
    if (cached?.jar === profile.jar && cached.expires > Date.now()) return cached.approved;
    const inspected = await inspect(profile.jar, driverClass);
    trusted();
    if (inspected.driverClass !== driverClass || !validJar(inspected.jar) ||
        !hash(inspected.sha256) || !hash(inspected.classpathFingerprint) ||
        inspected.libraries?.length) throw fail('Choose a Microsoft JDBC driver JAR containing SQLServerDriver.');
    if (!await approve({ ...inspected, libraries: [] })) throw fail('The SQL Server JDBC driver approval was cancelled.');
    trusted();
    const approved = { jar: inspected.jar, sha256: inspected.sha256, size: inspected.size,
      driverClass, libraries: [], classpathFingerprint: inspected.classpathFingerprint };
    approvals.set(profile.id, { jar: profile.jar, approved, expires: Date.now() + 5 * 60 * 1000 });
    return approved;
  }
  /** Asks once whether a connection may go to another computer that others can read, or that does not check who answers. */
  async function serverApproval(profile) {
    if (!await approveServer(profile)) throw fail('The connection to the SQL Server was not allowed. Change its settings on the SSH/SSL page.');
    trusted();
  }
  async function test({ profile, password }) {
    trusted();
    const reviewed = normalize(profile);
    if (typeof password !== 'string') throw fail('Enter a SQL Server password for this test.');
    const approved = await driver(reviewed);
    await serverApproval(reviewed);
    const catalog = await run({ javaHome: getJavaHome(), profile: approved,
      credential: routed(reviewed.id, { url: sqlServerJdbcUrl(reviewed), user: reviewed.user, password }),
      operation: 'catalog' });
    trusted();
    const connection = connectionDetails(catalog, reviewed.database);
    return { database: connection.catalog, serverVersion: connection.version || '' };
  }
  const sessions = createEngineSessions({ trusted, stored, attempts, changed, read: readCatalog,
    wayOf(id) { const saved = stored().find(item => item.id === id); return saved && routed(id, { url: sqlServerJdbcUrl(saved) }).via; },
    project(catalog, { database }) {
      const connection = connectionDetails(catalog, database);
      const objects = catalog.objects.filter(object => object.catalog === connection.catalog &&
        ['TABLE', 'BASE TABLE', 'VIEW'].includes(plainKind(object.kind)) &&
        typeof object.schema === 'string' && typeof object.name === 'string');
      return { connection, objects, truncated: catalog.truncated === true, ...catalogNames(catalog) };
    } });
  const { current, session } = sessions;
  function readCatalog({ id, profile, credential }, signal) {
    return run({ javaHome: getJavaHome(), profile, credential, operation: 'catalog', scope: scopeOf(id), signal });
  }
  function connectionDetails(catalog, database) {
    if (catalog?.connection?.product !== 'Microsoft SQL Server' ||
        typeof catalog.connection.catalog !== 'string' ||
        database && catalog.connection.catalog.toLowerCase() !== database.toLowerCase() || !Array.isArray(catalog.objects)) {
      throw fail('The Microsoft SQL Server driver did not open the selected database. Review the connection.');
    }
    return catalog.connection;
  }
  const openSaved = request => sessions.connect(request.id, (signal, turn) => connect(request, signal, turn));
  async function connect({ id, revision, password }, signal, turn) {
    trusted();
    const saved = stored().find(item => item.id === id && item.revision === revision);
    if (!saved) throw fail('The SQL Server data source changed. Reopen Database Explorer.');
    if (typeof password !== 'string') throw fail('Enter the SQL Server password for this connection.');
    await serverApproval(saved);
    const credential = routed(id, { url: sqlServerJdbcUrl(saved), user: saved.user, password });
    const entry = { id, revision, turn, credential, profile: saved.approved, database: saved.database };
    const catalog = await readCatalog(entry, signal);
    trusted();
    signal.throwIfAborted();
    if (!stored().some(item => item.id === id && item.revision === revision)) {
      throw fail('The SQL Server data source changed while connecting. Reopen Database Explorer.');
    }
    sessions.put(entry, catalog);
    return session(id);
  }
  function observedObject(target) {
    const opened = current(target?.profileId);
    if (!opened || target?.profileId !== opened.id || target.revision !== opened.revision ||
        target.connectionId !== opened.connectionId || !Number.isSafeInteger(target.objectIndex) ||
        target.objectIndex < 0) throw fail('The SQL Server connection changed. Reopen Database Explorer.');
    const object = opened.objects[target.objectIndex];
    if (!object || !target.object || ['catalog', 'schema', 'name', 'kind'].some(key =>
      target.object[key] !== object[key])) throw fail('The SQL Server table changed. Refresh Database Explorer.');
    return { opened, object };
  }
  const quoted = value => {
    if (!value || !listedName(value)) {
      throw fail('Choose an observed SQL Server table or view.');
    }
    return '[' + value.replaceAll(']', ']]') + ']';
  };
  function objectRequest(target) {
    const { opened, object } = observedObject(target);
    const sql = 'SELECT * FROM ' + quoted(object.schema) + '.' + quoted(object.name);
    return { key: JSON.stringify(['sqlserver', opened.id, opened.revision, opened.connectionId,
      object.catalog, object.schema, object.name, object.kind]), table: object.name, kind: object.kind, sql,
      source: stored().find(item => item.id === opened.id).name,
      async load() {
        observedObject(target);
        validateSqlServerSelect(sql);
        const report = await attempts.run(opened.id, signal => run({ javaHome: getJavaHome(), profile: stored().find(item =>
          item.id === opened.id && item.revision === opened.revision).approved,
        credential: opened.credential, operation: 'query', sql, maxRows: 500, signal }));
        observedObject(target);
        return report;
      } };
  }
  async function describeObject(target) {
    const { opened, object } = observedObject(target);
    const saved = stored().find(item => item.id === opened.id && item.revision === opened.revision);
    const detail = await attempts.run(opened.id, signal => run({ javaHome: getJavaHome(), profile: saved.approved,
      credential: opened.credential, operation: 'describe',
      object: { catalog: object.catalog, schema: object.schema, name: object.name }, signal }));
    observedObject(target);
    return detail;
  }
  /** The approved driver and the credentials of the open connection, for the consoles of this source. */
  function consoleRoute({ id, revision }) {
    const opened = current(id);
    const saved = opened && stored().find(item => item.id === opened.id && item.revision === opened.revision);
    if (!saved || opened.id !== id || opened.revision !== revision) throw fail('Connect to the SQL Server data source first.');
    return { profile: saved.approved, credential: { ...opened.credential }, database: opened.connection?.schema || opened.connection?.catalog || '' };
  }
  async function save({ profile, expectedRevision, rememberPassword }) {
    trusted();
    if (rememberPassword) throw fail('SQL Server passwords are not stored by this dialog. Choose Never.');
    const reviewed = normalize(profile);
    const approved = await driver(reviewed);
    return mutate(async () => {
      trusted();
      const profiles = stored();
      const previous = profiles.find(item => item.id === reviewed.id);
      if (previous?.revision !== (expectedRevision ?? undefined) ||
          !previous && expectedRevision != null) throw fail('The SQL Server data source changed. Reopen the dialog.');
      if (!previous && profiles.length >= 32) throw fail('At most 32 SQL Server data sources are supported.');
      if (profiles.some(item => item.id !== reviewed.id && item.name.toLowerCase() === reviewed.name.toLowerCase())) {
        throw fail('Choose a unique SQL Server data source name.');
      }
      const entry = { ...reviewed, revision: randomUUID(), approved };
      await state.update(storageKey, { version: 1,
        profiles: [...profiles.filter(item => item.id !== reviewed.id), entry] });
      approvals.delete(reviewed.id);
      sessions.saved(previous, entry);
      changed();
      return list().find(item => item.id === reviewed.id);
    });
  }
  async function remove({ id, expectedRevision }) {
    return mutate(async () => {
      trusted();
      const profiles = stored(), previous = profiles.find(item => item.id === id);
      if (!previous || previous.revision !== expectedRevision) throw fail('The SQL Server data source changed. Reopen the dialog.');
      await state.update(storageKey, { version: 1, profiles: profiles.filter(item => item.id !== id) });
      attempts.stop(id); approvals.delete(id); sessions.remove(id); changed();
      return { removed: true };
    });
  }
  return withSourcePasswords({ list, normalize, test, save, remove, openSaved, session, objectRequest, describeObject, consoleRoute,
    ...sessions.commands, dispose() { disposed = true; sessions.dispose(); approvals.clear(); } }, { engine: 'sqlserver', label: 'SQL Server', passwords, isTrusted });
}

module.exports = { createSqlServerDialogAdapter, sqlServerJdbcUrl, normalize, storageKey, driverClass };
