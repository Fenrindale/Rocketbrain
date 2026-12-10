'use strict';

const { randomUUID } = require('node:crypto');
const { examineJdbcDriver, runJdbc } = require('./jdbc');
const { validateQuery } = require('./sql-policy');
const { clickhouseProfile, clickhouseJdbcUrl, validJar } = require('./clickhouse-jdbc-route');
const projections = require('./clickhouse-projection-catalog');

const storageKey = 'rocketbrain.clickhouse.profiles.v1';
const driverClass = 'com.clickhouse.jdbc.ClickHouseDriver';
const { connectionValidationError } = require('./connection-test-diagnostics');
const fail = message => connectionValidationError('ROCKETBRAIN_CLICKHOUSE_DIALOG', message);
const validId = value => typeof value === 'string' && /^[a-f0-9-]{36}$/iu.test(value);
const hash = value => typeof value === 'string' && /^[a-f0-9]{64}$/u.test(value);
// ClickHouse JDBC v2 assigns distinct JDBC table types to table engines.
// Keep BASE TABLE for compatible legacy drivers.
const objectKinds = new Set(['TABLE', 'BASE TABLE', 'VIEW', 'MATERIALIZED VIEW', 'MEMORY TABLE',
  'LOG TABLE', 'REMOTE TABLE', 'DICTIONARY', 'SYSTEM TABLE', 'TEMPORARY TABLE']);
const identifier = '(?:"(?:[^"]|""){1,128}"|[A-Za-z_][A-Za-z0-9_$]{0,127})';
const projection = `(?:\\*|${identifier}(?:\\s*,\\s*${identifier})*)`;
const literal = "(?:'(?:[^']|'')*'|[+-]?\\d+(?:\\.\\d+)?|TRUE|FALSE|NULL)";
const predicate = `${identifier}\\s*(?:=|<>|!=|<=|>=|<|>)\\s*${literal}`;
const ordering = `${identifier}(?:\\s+(?:ASC|DESC))?(?:\\s*,\\s*${identifier}(?:\\s+(?:ASC|DESC))?)*`;
const simpleSelect = new RegExp(`^\\s*SELECT\\s+${projection}\\s+FROM\\s+(?<first>${identifier})(?:\\.(?<second>${identifier}))?` +
  `(?:\\s+WHERE\\s+${predicate}(?:\\s+AND\\s+${predicate})*)?` +
  `(?:\\s+ORDER\\s+BY\\s+${ordering})?\\s*;?\\s*$`, 'iu');
const sqlName = value => value?.startsWith('"') ? value.slice(1, -1).replaceAll('""', '"') : value;

function validateClickHouseSelect(sql, objects) {
  try { validateQuery(sql, { readOnly: true, allowOptimizerHints: false }); }
  catch (error) {
    if (error.code === 'ROCKETBRAIN_READ_ONLY')
      throw fail('The ClickHouse console accepts only simple SELECT syntax. This restriction is not a write sandbox.');
    throw error;
  }
  const match = simpleSelect.exec(sql);
  if (!match) throw fail('This ClickHouse console accepts one simple SELECT of an observed table or view.');
  const database = match.groups.second ? sqlName(match.groups.first) : null;
  const name = sqlName(match.groups.second || match.groups.first);
  if (!Array.isArray(objects) || !objects.some(object => objectKinds.has(object.kind) &&
      object.name === name && (database === null || object.catalog === database || object.schema === database))) {
    throw fail('Select an observed ClickHouse table or view before running SQL.');
  }
  return sql.trim().replace(/;$/u, '').trimEnd();
}

function createClickHouseDialogAdapter({ state, isTrusted = () => true, changed = () => {}, getJavaHome,
  approve = async () => false, approveSource = async () => false,
  inspect = examineJdbcDriver, run = runJdbc }) {
  let disposed = false, active, pending = Promise.resolve(), connectGeneration = 0;
  const approvals = new Map(), sourceApprovals = new Map();
  const trusted = () => {
    if (disposed || !isTrusted()) throw fail('Trust the workspace before using ClickHouse data sources.');
  };
  const mutate = action => {
    const job = pending.then(action, action);
    pending = job.then(() => {}, () => {});
    return job;
  };
  const stored = () => {
    const value = state.get(storageKey);
    if (value?.version !== 1 || !Array.isArray(value.profiles) || value.profiles.length > 20) return [];
    return value.profiles.flatMap(item => {
      try {
        const profile = clickhouseProfile(item), approved = item.approved;
        if (!validId(item.revision) || approved?.driverClass !== driverClass ||
            !validJar(approved.jar) || approved.jar !== profile.jar ||
            !hash(approved.sha256) || !hash(approved.classpathFingerprint) ||
            !Number.isInteger(approved.size) || approved.size < 1 ||
            approved.size > 64 * 1024 * 1024) return [];
        return [{ ...profile, revision: item.revision, approved: {
          jar: approved.jar, sha256: approved.sha256, size: approved.size,
          driverClass, classpathFingerprint: approved.classpathFingerprint, libraries: [] } }];
      } catch { return []; }
    });
  };
  const list = () => stored().map(({ revision, approved, ...profile }) => ({
    id: profile.id, profile, revision, engine: 'clickhouse', hasSavedPassword: false
  }));
  async function driver(profile) {
    trusted();
    const inspected = await inspect(profile.jar, driverClass);
    trusted();
    if (inspected.driverClass !== driverClass || inspected.jar !== profile.jar ||
        !hash(inspected.sha256) || !hash(inspected.classpathFingerprint) ||
        !Number.isInteger(inspected.size) || inspected.size < 1 ||
        inspected.size > 64 * 1024 * 1024 || inspected.libraries?.length) {
      throw fail('Choose a local ClickHouse JDBC JAR containing com.clickhouse.jdbc.ClickHouseDriver.');
    }
    const saved = stored().find(item => item.id === profile.id && item.jar === profile.jar);
    if (saved?.approved.sha256 === inspected.sha256 &&
        saved.approved.classpathFingerprint === inspected.classpathFingerprint &&
        saved.approved.size === inspected.size) return saved.approved;
    const cached = approvals.get(profile.id);
    if (cached?.expires > Date.now() && cached.approved.sha256 === inspected.sha256 &&
        cached.approved.classpathFingerprint === inspected.classpathFingerprint &&
        cached.approved.size === inspected.size) return cached.approved;
    if (!await approve({ ...inspected, libraries: [] })) throw fail('The ClickHouse JDBC driver approval was cancelled.');
    trusted();
    const approved = { jar: inspected.jar, sha256: inspected.sha256, size: inspected.size,
      driverClass, classpathFingerprint: inspected.classpathFingerprint, libraries: [] };
    approvals.set(profile.id, { approved, expires: Date.now() + 5 * 60 * 1000 });
    return approved;
  }
  async function sourceApproval(profile) {
    trusted();
    const endpoint = clickhouseJdbcUrl(profile), cached = sourceApprovals.get(profile.id);
    if (cached?.endpoint === endpoint && cached.expires > Date.now()) return;
    if (!await approveSource({ name: profile.name, endpoint,
      warning: 'No verified TLS or SSH is configured. Server identity is not verified; do not assume this connection is encrypted. SELECT can invoke server-side code with effects. Use a least-privilege database account on a server you trust.' })) {
      throw fail('The ClickHouse database trust approval was cancelled.');
    }
    trusted();
    sourceApprovals.set(profile.id, { endpoint, expires: Date.now() + 5 * 60 * 1000 });
  }
  function connectionDetails(catalog) {
    if (!/^ClickHouse\b/iu.test(catalog?.connection?.product || '') || !Array.isArray(catalog.objects)) {
      throw fail('The approved ClickHouse JDBC driver did not open a ClickHouse database. Review the connection.');
    }
    return catalog.connection;
  }
  async function verifyDatabase(profile, approved, credential, catalog) {
    connectionDetails(catalog);
    const probe = await run({ javaHome: getJavaHome(), profile: approved, credential,
      operation: 'query', sql: 'SELECT currentDatabase()', maxRows: 1 });
    if (probe.rows?.[0]?.[0] !== profile.database) {
      throw fail('The ClickHouse endpoint did not select the requested database. Review the connection.');
    }
  }
  function connectionCredential(profile, password) {
    if (profile.authMode === 'no-auth') {
      if (password !== undefined && password !== '') throw fail('No auth does not accept a ClickHouse password.');
      return { url: clickhouseJdbcUrl(profile), user: '', password: '', authMode: 'no-auth' };
    }
    if (typeof password !== 'string') throw fail('Enter a ClickHouse password for this connection.');
    return { url: clickhouseJdbcUrl(profile), user: profile.user, password };
  }
  async function test({ profile, password }) {
    trusted();
    const reviewed = clickhouseProfile(profile);
    const credential = connectionCredential(reviewed, password);
    const approved = await driver(reviewed);
    await sourceApproval(reviewed);
    const catalog = await run({ javaHome: getJavaHome(), profile: approved,
      credential, operation: 'catalog' });
    trusted();
    const connection = connectionDetails(catalog);
    await verifyDatabase(reviewed, approved, credential, catalog);
    trusted();
    return { database: connection.catalog || reviewed.database, serverVersion: connection.version || '' };
  }
  function current() {
    trusted();
    if (!active) return null;
    if (!stored().some(item => item.id === active.id && item.revision === active.revision)) {
      active = undefined;
      return null;
    }
    return active;
  }
  async function openSaved({ id, revision, password }) {
    trusted();
    const saved = stored().find(item => item.id === id && item.revision === revision);
    if (!saved) throw fail('The ClickHouse data source changed. Reopen Database Explorer.');
    const credential = connectionCredential(saved, password);
    const generation = ++connectGeneration;
    await sourceApproval(saved);
    if (generation !== connectGeneration) throw fail('A newer ClickHouse connection was requested. Reopen Database Explorer.');
    const catalog = await run({ javaHome: getJavaHome(), profile: saved.approved,
      credential, operation: 'catalog' });
    trusted();
    if (generation !== connectGeneration) throw fail('A newer ClickHouse connection was requested. Reopen Database Explorer.');
    if (!stored().some(item => item.id === id && item.revision === revision))
      throw fail('The ClickHouse data source changed while connecting. Reopen Database Explorer.');
    const connection = connectionDetails(catalog);
    await verifyDatabase(saved, saved.approved, credential, catalog);
    trusted();
    if (generation !== connectGeneration) throw fail('A newer ClickHouse connection was requested. Reopen Database Explorer.');
    active = { id, revision, connectionId: randomUUID(), connection, credential,
      objects: catalog.objects.filter(object => objectKinds.has(object.kind) &&
        typeof object.name === 'string' && object.name.length <= 128 &&
        (object.catalog ? object.catalog === saved.database : object.schema === saved.database)),
      truncated: catalog.truncated === true };
    changed();
    return session();
  }
  function session() {
    const opened = current();
    return opened && { profileId: opened.id, revision: opened.revision,
      connectionId: opened.connectionId, connection: { ...opened.connection },
      objects: opened.objects.map(object => ({ ...object })), truncated: opened.truncated };
  }
  function observedObject(target) {
    const opened = current();
    if (!opened || target?.profileId !== opened.id || target.revision !== opened.revision ||
        target.connectionId !== opened.connectionId || !Number.isSafeInteger(target.objectIndex) ||
        target.objectIndex < 0) throw fail('The ClickHouse connection changed. Reopen Database Explorer.');
    const object = opened.objects[target.objectIndex];
    if (!object || !target.object || ['catalog', 'schema', 'name', 'kind'].some(key =>
      target.object[key] !== object[key])) throw fail('The ClickHouse object changed. Refresh Database Explorer.');
    return { opened, object };
  }
  const quoted = value => {
    if (typeof value !== 'string' || !value || value.length > 128 || /[\x00-\x1f\x7f]/u.test(value))
      throw fail('Choose an observed ClickHouse table or view.');
    return '"' + value.replaceAll('"', '""') + '"';
  };
  function objectRequest(target) {
    const { opened, object } = observedObject(target);
    const sql = 'SELECT * FROM ' + quoted(object.catalog || object.schema || opened.connection.catalog) + '.' + quoted(object.name);
    return { key: JSON.stringify(['clickhouse', opened.id, opened.revision, opened.connectionId,
      object.catalog, object.schema, object.name]), table: object.name, sql,
      source: stored().find(item => item.id === opened.id).name,
      async load() {
        observedObject(target);
        const saved = stored().find(item => item.id === opened.id && item.revision === opened.revision);
        const report = await run({ javaHome: getJavaHome(), profile: saved.approved,
          credential: opened.credential, operation: 'query', sql, maxRows: 500 });
        observedObject(target);
        return report;
      } };
  }
  async function describeObject(target) {
    const { opened, object } = observedObject(target);
    const saved = stored().find(item => item.id === opened.id && item.revision === opened.revision);
    const detail = await run({ javaHome: getJavaHome(), profile: saved.approved,
      credential: opened.credential, operation: 'describe', object });
    observedObject(target);
    return detail;
  }
  async function listProjections(target) {
    const { opened, object } = observedObject(target);
    if (!object.kind.endsWith('TABLE')) return [];
    const saved = stored().find(item => item.id === opened.id && item.revision === opened.revision);
    const sql = projections.listingSql(saved.database, object.name);
    const report = await run({ javaHome: getJavaHome(), profile: saved.approved,
      credential: opened.credential, operation: 'query', sql, maxRows: projections.maxProjections + 1 });
    observedObject(target);
    return projections.list(report, saved.database, object.name);
  }
  async function projectionDefinition(target) {
    const { opened, object } = observedObject(target);
    if (!object.kind.endsWith('TABLE')) throw fail('Choose an observed ClickHouse table.');
    const name = projections.projectionName(target?.projectionName);
    const saved = stored().find(item => item.id === opened.id && item.revision === opened.revision);
    const sql = projections.definitionSql(saved.database, object.name);
    const report = await run({ javaHome: getJavaHome(), profile: saved.approved,
      credential: opened.credential, operation: 'query', sql, maxRows: projections.maxProjections + 1 });
    observedObject(target);
    return projections.definition(report, saved.database, object.name, name);
  }
  async function querySaved({ connectionId, sql }) {
    const opened = current();
    if (!opened || opened.connectionId !== connectionId) throw fail('The ClickHouse connection changed. Open a new console.');
    sql = validateClickHouseSelect(sql, opened.objects);
    const saved = stored().find(item => item.id === opened.id && item.revision === opened.revision);
    const report = await run({ javaHome: getJavaHome(), profile: saved.approved,
      credential: opened.credential, operation: 'query', sql, maxRows: 500 });
    if (current()?.connectionId !== connectionId) throw fail('The ClickHouse connection changed while running SQL.');
    return report;
  }
  function closeSaved() { trusted(); connectGeneration++; if (active) { active = undefined; changed(); } }
  async function save({ profile, expectedRevision, rememberPassword }) {
    trusted();
    if (rememberPassword) throw fail('ClickHouse passwords are not saved by this dialog. Choose Never.');
    const reviewed = clickhouseProfile(profile), approved = await driver(reviewed);
    return mutate(async () => {
      trusted();
      const profiles = stored(), previous = profiles.find(item => item.id === reviewed.id);
      if (previous?.revision !== (expectedRevision ?? undefined) || !previous && expectedRevision != null)
        throw fail('The ClickHouse data source changed. Reopen the dialog.');
      if (!previous && profiles.length >= 20) throw fail('At most 20 ClickHouse data sources are supported.');
      if (profiles.some(item => item.id !== reviewed.id && item.name.toLowerCase() === reviewed.name.toLowerCase()))
        throw fail('Choose a unique ClickHouse data source name.');
      const entry = { ...reviewed, revision: randomUUID(), approved };
      await state.update(storageKey, { version: 1, profiles: [...profiles.filter(item => item.id !== reviewed.id), entry] });
      connectGeneration++;
      approvals.delete(reviewed.id);
      if (active?.id === reviewed.id) active = undefined;
      changed();
      return list().find(item => item.id === reviewed.id);
    });
  }
  async function remove({ id, expectedRevision }) {
    return mutate(async () => {
      trusted();
      const profiles = stored(), previous = profiles.find(item => item.id === id);
      if (!previous || previous.revision !== expectedRevision)
        throw fail('The ClickHouse data source changed. Reopen the dialog.');
      await state.update(storageKey, { version: 1, profiles: profiles.filter(item => item.id !== id) });
      connectGeneration++;
      approvals.delete(id); sourceApprovals.delete(id);
      if (active?.id === id) active = undefined;
      changed();
      return { removed: true };
    });
  }
  return { list, normalize: clickhouseProfile, test, save, remove, openSaved, session,
    objectRequest, describeObject, listProjections, projectionDefinition, querySaved, closeSaved,
    dispose() { disposed = true; connectGeneration++; active = undefined; approvals.clear(); sourceApprovals.clear(); } };
}

module.exports = { createClickHouseDialogAdapter, validateClickHouseSelect, storageKey, driverClass };
