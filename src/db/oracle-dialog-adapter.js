'use strict';

const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { examineJdbcDriver, runJdbc } = require('./jdbc');
const { withSourcePasswords } = require('./source-passwords');
const { createConnectionAttempts } = require('./connection-attempts');
const { createEngineSessions } = require('./engine-sessions');
const { oracleJdbcEndpoint } = require('./oracle-jdbc-endpoint');
const { validateOracleSelect, oracleTableSelect } = require('./oracle-read-query');

const storageKey = 'rocketbrain.oracle.profiles.v1';
const driverClass = 'oracle.jdbc.OracleDriver';
const { connectionValidationError } = require('./connection-test-diagnostics');
const fail = message => connectionValidationError('ROCKETBRAIN_ORACLE_PROFILE', message);
const validId = value => typeof value === 'string' && /^[a-f0-9-]{36}$/i.test(value);
const clean = (value, maximum) => typeof value === 'string' && value.length <= maximum &&
  !/[\x00-\x1f\x7f]/u.test(value);
const localJar = value => clean(value, 4096) && path.isAbsolute(value) &&
  path.extname(value).toLowerCase() === '.jar' && !/^\\\\/u.test(value) &&
  (process.platform !== 'win32' || /^[a-z]:[\\/]/iu.test(value));
const hash = value => typeof value === 'string' && /^[a-f0-9]{64}$/u.test(value);

function normalize(profile) {
  if (!validId(profile?.id) || !clean(profile.name, 120) || !profile.name.trim() ||
      !clean(profile.user, 1024) || !profile.user.trim() || !localJar(profile.jar))
    throw fail('Enter an Oracle data source name, user, and one local JDBC driver JAR.');
  const jdbcUrl = oracleJdbcEndpoint(profile);
  const result = { id: profile.id, name: profile.name.trim(), host: profile.host,
    port: Number(profile.port), connectionType: profile.connectionType, user: profile.user.trim(),
    jar: path.normalize(profile.jar) };
  if (profile.connectionType === 'sid') result.sid = profile.sid;
  else result.service = profile.service;
  if (profile.sha256 !== undefined || profile.size !== undefined || profile.classpathFingerprint !== undefined) {
    if (!hash(profile.sha256) || !hash(profile.classpathFingerprint) ||
        !Number.isInteger(profile.size) || profile.size < 1 || profile.size > 64 * 1024 * 1024)
      throw fail('The saved Oracle driver approval is invalid. Review the local JAR again.');
    result.sha256 = profile.sha256;
    result.size = profile.size;
    result.classpathFingerprint = profile.classpathFingerprint;
  }
  return { ...result, jdbcUrl };
}

function createOracleDialogAdapter({ scopeOf = () => undefined, state, isTrusted = () => true, changed = () => {},
  getJavaHome = () => undefined, approve = async () => false,
  examine = examineJdbcDriver, run = runJdbc, passwords, approveServer = async () => true, routed = (_id, credential) => credential } = {}) {
  let disposed = false, pending = Promise.resolve();
  const approvals = new Set(), attempts = createConnectionAttempts('Oracle');
  const mutate = action => { const job = pending.then(action, action); pending = job.then(() => {}, () => {}); return job; };
  const trusted = () => { if (disposed || !isTrusted()) throw fail('Trust the workspace before using Oracle data sources.'); };
  const stored = () => {
    const value = state.get(storageKey);
    if (value?.version !== 1 || !Array.isArray(value.profiles) || value.profiles.length > 32) return [];
    return value.profiles.flatMap(item => {
      try {
        const profile = normalize(item);
        return validId(item.revision) && hash(profile.sha256) ? [{ ...profile, revision: item.revision }] : [];
      } catch { return []; }
    });
  };
  const list = () => stored().map(({ revision, jdbcUrl, ...profile }) => ({ id: profile.id, profile,
    revision, engine: 'oracle', hasSavedPassword: false }));
  async function reviewedDriver(profile) {
    trusted();
    const plan = await examine(profile.jar, driverClass);
    trusted();
    const prior = stored().find(item => item.id === profile.id);
    const key = plan.jar + '|' + plan.sha256 + '|' + plan.classpathFingerprint;
    const alreadyApproved = prior?.jar === plan.jar && prior.sha256 === plan.sha256 &&
      prior.classpathFingerprint === plan.classpathFingerprint;
    if (!alreadyApproved && !approvals.has(key)) {
      if (!await approve(plan)) throw fail('Oracle JDBC driver approval was cancelled.');
      trusted();
      approvals.add(key);
    }
    return plan;
  }
  const test = ({ profile, password }) => probe({ profile, password });
  async function probe({ profile, password = '', scope, signal }) {
    trusted();
    const reviewed = normalize(profile);
    const driver = await reviewedDriver(reviewed);
    if (!await approveServer(reviewed)) throw fail('The connection to the Oracle server was not allowed. Change its settings on the SSH/SSL page.');
    trusted();
    const result = await run({ javaHome: getJavaHome(), profile: driver,
      credential: routed(reviewed.id, { url: reviewed.jdbcUrl, user: reviewed.user, password }), operation: 'catalog', scope, signal });
    trusted();
    if (!/^oracle(?:\s|$)/iu.test(result.connection?.product || ''))
      throw fail('The approved JDBC driver did not report an Oracle database.');
    return { database: result.connection?.catalog || (reviewed.connectionType === 'sid' ? reviewed.sid : reviewed.service),
      serverVersion: result.connection?.version, product: result.connection?.product,
      catalog: result };
  }
  async function save({ profile, expectedRevision }) {
    trusted();
    const reviewed = normalize(profile);
    const driver = await reviewedDriver(reviewed);
    return mutate(async () => {
      trusted();
      const profiles = stored(), previous = profiles.find(item => item.id === reviewed.id);
      if (previous?.revision !== (expectedRevision ?? undefined) || !previous && expectedRevision != null)
        throw fail('The Oracle data source changed. Reopen the dialog.');
      if (!previous && profiles.length >= 32) throw fail('At most 32 Oracle data sources are supported.');
      const { jdbcUrl, sha256, size, classpathFingerprint, ...fields } = reviewed;
      const entry = { ...fields, jar: driver.jar, sha256: driver.sha256, size: driver.size,
        classpathFingerprint: driver.classpathFingerprint, revision: randomUUID() };
      await state.update(storageKey, { version: 1,
        profiles: [...profiles.filter(item => item.id !== reviewed.id), entry] });
      sessions.saved(previous, entry);
      changed();
      return list().find(item => item.id === reviewed.id);
    });
  }
  async function remove({ id, expectedRevision }) {
    return mutate(async () => {
      trusted();
      const profiles = stored(), previous = profiles.find(item => item.id === id);
      if (!previous || previous.revision !== expectedRevision) throw fail('The Oracle data source changed. Reopen the dialog.');
      await state.update(storageKey, { version: 1, profiles: profiles.filter(item => item.id !== id) });
      attempts.stop(id);
      sessions.remove(id);
      changed();
      return { removed: true };
    });
  }
  const sessions = createEngineSessions({ trusted, stored, attempts, changed,
    wayOf(id) { const saved = stored().find(item => item.id === id); return saved && routed(id, { url: saved.jdbcUrl }).via; },
    read(opened, signal) {
      const { profile, credential } = consoleRoute(opened);
      return run({ javaHome: getJavaHome(), profile, credential, operation: 'catalog', scope: scopeOf(opened.id), signal });
    },
    project(catalog) {
      if (!/^oracle(?:\s|$)/iu.test(catalog.connection?.product || '')) throw fail('The approved JDBC driver did not report an Oracle database.');
      return { catalog: structuredClone(catalog) };
    } });
  const openSaved = request => sessions.connect(request.id, (signal, turn) => connect(request, signal, turn));
  async function connect({ id, revision, password = '' }, signal, turn) {
    trusted();
    const row = list().find(item => item.id === id && item.revision === revision);
    if (!row) throw fail('The Oracle data source changed. Reopen Database Explorer.');
    const result = await probe({ profile: row.profile, password, scope: scopeOf(id), signal });
    trusted();
    signal.throwIfAborted();
    if (!list().some(item => item.id === id && item.revision === revision))
      throw fail('The Oracle data source changed while connecting. Reopen Database Explorer.');
    sessions.put({ id, revision, turn, password }, result.catalog);
    return result;
  }
  function activeSource(id) {
    const opened = sessions.current(id);
    return opened && { id: opened.id, revision: opened.revision, connectionId: opened.connectionId, catalog: structuredClone(opened.catalog) };
  }
  /** The approved driver and the credentials of the open connection, for the consoles of this source. */
  function consoleRoute({ id, revision }) {
    trusted();
    const opened = sessions.current(id), row = opened && list().find(item => item.id === id && item.revision === revision);
    if (!row || opened.id !== id || opened.revision !== revision) throw fail('Connect to the Oracle data source first.');
    const reviewed = normalize(row.profile);
    return { profile: { jar: reviewed.jar, sha256: reviewed.sha256, size: reviewed.size, classpathFingerprint: reviewed.classpathFingerprint, driverClass, libraries: [] },
      credential: routed(id, { url: reviewed.jdbcUrl, user: reviewed.user, password: opened.password }), database: opened.catalog?.connection?.schema || reviewed.user.toUpperCase() };
  }
  async function readTable({ id, connectionId, sql }) {
    trusted();
    const opened = sessions.current(id);
    if (!opened || opened.connectionId !== connectionId)
      throw fail('The Oracle connection changed. Open a new query console.');
    const row = list().find(item => item.id === opened.id && item.revision === opened.revision);
    if (!row) throw fail('The Oracle data source changed. Reopen Database Explorer.');
    if (row.profile.user.toUpperCase() === 'SYS') throw fail('The Oracle SYS account is outside this read-only console.');
    const reviewed = normalize(row.profile);
    const query = validateOracleSelect(sql, opened.catalog?.objects);
    const report = await attempts.run(opened.id, signal => run({ javaHome: getJavaHome(), profile: {
      jar: reviewed.jar, sha256: reviewed.sha256, size: reviewed.size,
      classpathFingerprint: reviewed.classpathFingerprint, driverClass, libraries: [] },
    credential: routed(opened.id, { url: reviewed.jdbcUrl, user: reviewed.user, password: opened.password }),
    operation: 'query', sql: query.sql, maxRows: 500, signal }));
    trusted();
    if (sessions.current(id)?.connectionId !== connectionId) throw fail('The Oracle connection changed while running the query.');
    return report;
  }
  function observedObject(target) {
    trusted();
    const opened = sessions.current(target?.profileId);
    if (!opened || opened.id !== target?.profileId || opened.revision !== target.revision ||
        opened.connectionId !== target.connectionId || !Number.isInteger(target.objectIndex))
      throw fail('The Oracle table changed. Refresh Database Explorer.');
    const object = opened.catalog?.objects?.[target.objectIndex];
    if (!object || ['catalog', 'schema', 'name', 'kind'].some(key => object[key] !== target.object?.[key]))
      throw fail('The Oracle table changed. Refresh Database Explorer.');
    return { opened, object };
  }
  async function describeObject(target) {
    const { opened, object } = observedObject(target), { profile, credential } = consoleRoute(opened);
    const detail = await attempts.run(opened.id, signal => run({ javaHome: getJavaHome(), profile, credential, operation: 'describe', object, signal }));
    observedObject(target);
    return detail;
  }
  function objectRequest(target) {
    const { opened, object } = observedObject(target);
    const sql = oracleTableSelect(object);
    validateOracleSelect(sql, opened.catalog.objects);
    const source = list().find(row => row.id === opened.id && row.revision === opened.revision)?.profile.name;
    return { key: JSON.stringify(['oracle', opened.id, opened.revision, opened.connectionId,
      object.catalog, object.schema, object.name]), table: object.name, kind: object.kind, sql, source,
    load: () => readTable({ id: opened.id, connectionId: opened.connectionId, sql }) };
  }
  return withSourcePasswords({ list, normalize, test, save, remove, openSaved, consoleRoute, objectRequest, describeObject, ...sessions.commands, active: activeSource,
    dispose() { disposed = true; sessions.dispose(); approvals.clear(); } }, { engine: 'oracle', label: 'Oracle', passwords, isTrusted });
}

module.exports = { createOracleDialogAdapter, normalize, storageKey, driverClass };
