'use strict';

const { randomUUID } = require('node:crypto');
const { examineChosenDriver, runJdbc, listedName } = require('./jdbc');
const { withSourcePasswords } = require('./source-passwords');
const { createConnectionAttempts } = require('./connection-attempts');
const { firebirdProfile, firebirdJdbcUrl, validJar } = require('./firebird-jdbc-route');
const { connectionValidationError } = require('./connection-test-diagnostics');

const storageKey = 'rocketbrain.firebird.profiles.v1';
const driverClass = 'org.firebirdsql.jdbc.FBDriver';
const fail = message => connectionValidationError('ROCKETBRAIN_FIREBIRD_DIALOG', message);
const validId = value => typeof value === 'string' && /^[a-f0-9-]{36}$/iu.test(value);
const hash = value => typeof value === 'string' && /^[a-f0-9]{64}$/u.test(value);
const objectKinds = new Set(['TABLE', 'BASE TABLE', 'VIEW']);
const { schemaNames } = require('./jdbc-schema-names');

function createFirebirdDialogAdapter({ state, isTrusted = () => true, changed = () => {}, getJavaHome,
  approve = async () => false, approveSource = async () => false,
  inspect = examineChosenDriver, run = runJdbc, passwords }) {
  let disposed = false, active, pending = Promise.resolve();
  const approvals = new Map(), sourceApprovals = new Map(), attempts = createConnectionAttempts('Firebird');
  const trusted = () => {
    if (disposed || !isTrusted()) throw fail('Trust the workspace before using Firebird data sources.');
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
        const profile = firebirdProfile(item), approved = item.approved;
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
    id: profile.id, profile, revision, engine: 'firebird', hasSavedPassword: false
  }));
  async function driver(profile) {
    trusted();
    const inspected = await inspect(profile.jar, driverClass);
    trusted();
    if (inspected.driverClass !== driverClass || inspected.jar !== profile.jar ||
        !hash(inspected.sha256) || !hash(inspected.classpathFingerprint) ||
        !Number.isInteger(inspected.size) || inspected.size < 1 ||
        inspected.size > 64 * 1024 * 1024 || inspected.libraries?.length) {
      throw fail('Choose a local Jaybird JDBC JAR containing org.firebirdsql.jdbc.FBDriver.');
    }
    const saved = stored().find(item => item.id === profile.id && item.jar === profile.jar);
    if (saved?.approved.sha256 === inspected.sha256 &&
        saved.approved.classpathFingerprint === inspected.classpathFingerprint &&
        saved.approved.size === inspected.size) return saved.approved;
    const cached = approvals.get(profile.id);
    if (cached?.expires > Date.now() && cached.approved.sha256 === inspected.sha256 &&
        cached.approved.classpathFingerprint === inspected.classpathFingerprint &&
        cached.approved.size === inspected.size) return cached.approved;
    if (!await approve({ ...inspected, libraries: [] })) throw fail('The Jaybird driver approval was cancelled.');
    trusted();
    const approved = { jar: inspected.jar, sha256: inspected.sha256, size: inspected.size,
      driverClass, classpathFingerprint: inspected.classpathFingerprint, libraries: [] };
    approvals.set(profile.id, { approved, expires: Date.now() + 5 * 60 * 1000 });
    return approved;
  }
  async function sourceApproval(profile) {
    trusted();
    const endpoint = firebirdJdbcUrl(profile), cached = sourceApprovals.get(profile.id);
    // The database Database Explorer is connected to is read again without asking.
    if (active?.id === profile.id && active.credential.url === endpoint) return;
    if (cached?.endpoint === endpoint && cached.expires > Date.now()) return;
    if (!await approveSource({ name: profile.name, endpoint,
      warning: 'No verified TLS or SSH is configured. Server identity is not verified; do not assume this connection is encrypted. SELECT can invoke server-side code with effects. Use a least-privilege database account on a server you trust.' })) {
      throw fail('The Firebird database trust approval was cancelled.');
    }
    trusted();
    sourceApprovals.set(profile.id, { endpoint, expires: Date.now() + 5 * 60 * 1000 });
  }
  function connectionDetails(catalog) {
    if (!/^Firebird\b/iu.test(catalog?.connection?.product || '') || !Array.isArray(catalog.objects)) {
      throw fail('The approved Jaybird driver did not open a Firebird database. Review the connection.');
    }
    return catalog.connection;
  }
  async function test({ profile, password }) {
    trusted();
    const reviewed = firebirdProfile(profile);
    if (typeof password !== 'string') throw fail('Enter a Firebird password for this test.');
    const approved = await driver(reviewed);
    await sourceApproval(reviewed);
    const catalog = await run({ javaHome: getJavaHome(), profile: approved,
      credential: { url: firebirdJdbcUrl(reviewed), user: reviewed.user, password }, operation: 'catalog' });
    trusted();
    const connection = connectionDetails(catalog);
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
  const openSaved = request => attempts.run(request.id, (signal, turn) => connect(request, signal, turn));
  async function connect({ id, revision, password }, signal, turn) {
    trusted();
    const saved = stored().find(item => item.id === id && item.revision === revision);
    if (!saved) throw fail('The Firebird data source changed. Reopen Database Explorer.');
    if (typeof password !== 'string') throw fail('Enter the Firebird password for this connection.');
    await sourceApproval(saved);
    signal.throwIfAborted();
    const credential = { url: firebirdJdbcUrl(saved), user: saved.user, password };
    const catalog = await run({ javaHome: getJavaHome(), profile: saved.approved,
      credential, operation: 'catalog', signal });
    trusted();
    signal.throwIfAborted();
    if (!stored().some(item => item.id === id && item.revision === revision))
      throw fail('The Firebird data source changed while connecting. Reopen Database Explorer.');
    const connection = connectionDetails(catalog);
    if (attempts.overtaken(active, { id, revision }, turn)) return session();
    active = { id, revision, turn, connectionId: randomUUID(), connection, credential,
      objects: catalog.objects.filter(object => objectKinds.has(object.kind) &&
        typeof object.name === 'string' && object.name.length <= 128),
      truncated: catalog.truncated === true, ...schemaNames(catalog) };
    changed();
    return session();
  }
  function session() {
    const opened = current();
    return opened && { profileId: opened.id, revision: opened.revision,
      connectionId: opened.connectionId, connection: { ...opened.connection },
      objects: opened.objects.map(object => ({ ...object })), truncated: opened.truncated, ...schemaNames(opened) };
  }
  function observedObject(target) {
    const opened = current();
    if (!opened || target?.profileId !== opened.id || target.revision !== opened.revision ||
        target.connectionId !== opened.connectionId || !Number.isSafeInteger(target.objectIndex) ||
        target.objectIndex < 0) throw fail('The Firebird connection changed. Reopen Database Explorer.');
    const object = opened.objects[target.objectIndex];
    if (!object || !target.object || ['catalog', 'schema', 'name', 'kind'].some(key =>
      target.object[key] !== object[key])) throw fail('The Firebird object changed. Refresh Database Explorer.');
    return { opened, object };
  }
  const quoted = value => {
    if (!value || !listedName(value))
      throw fail('Choose an observed Firebird table or view.');
    return '"' + value.replaceAll('"', '""') + '"';
  };
  function objectRequest(target) {
    const { opened, object } = observedObject(target);
    const sql = 'SELECT * FROM ' + (object.schema ? quoted(object.schema) + '.' : '') + quoted(object.name);
    return { key: JSON.stringify(['firebird', opened.id, opened.revision, opened.connectionId,
      object.catalog, object.schema, object.name]), table: object.name, kind: object.kind, sql,
      source: stored().find(item => item.id === opened.id).name,
      async load() {
        observedObject(target);
        const saved = stored().find(item => item.id === opened.id && item.revision === opened.revision);
        const report = await attempts.run(opened.id, signal => run({ javaHome: getJavaHome(), profile: saved.approved,
          credential: opened.credential, operation: 'query', sql, maxRows: 500, signal }));
        observedObject(target);
        return report;
      } };
  }
  async function describeObject(target) {
    const { opened, object } = observedObject(target);
    const saved = stored().find(item => item.id === opened.id && item.revision === opened.revision);
    const detail = await attempts.run(opened.id, signal => run({ javaHome: getJavaHome(), profile: saved.approved,
      credential: opened.credential, operation: 'describe', object, signal }));
    observedObject(target);
    return detail;
  }
  /** The approved driver and the credentials of the open connection, for the consoles of this source. */
  function consoleRoute({ id, revision }) {
    const opened = current();
    const saved = opened && stored().find(item => item.id === opened.id && item.revision === opened.revision);
    if (!saved || opened.id !== id || opened.revision !== revision) throw fail('Connect to the Firebird data source first.');
    return { profile: saved.approved, credential: { ...opened.credential }, database: opened.connection?.schema || opened.connection?.catalog || '' };
  }
  function closeSaved() { attempts.stop(active?.id); trusted(); if (active) { active = undefined; changed(); } }
  async function save({ profile, expectedRevision, rememberPassword }) {
    trusted();
    if (rememberPassword) throw fail('Firebird passwords are not saved by this dialog. Choose Never.');
    const reviewed = firebirdProfile(profile), approved = await driver(reviewed);
    return mutate(async () => {
      trusted();
      const profiles = stored(), previous = profiles.find(item => item.id === reviewed.id);
      if (previous?.revision !== (expectedRevision ?? undefined) || !previous && expectedRevision != null)
        throw fail('The Firebird data source changed. Reopen the dialog.');
      if (!previous && profiles.length >= 20) throw fail('At most 20 Firebird data sources are supported.');
      if (profiles.some(item => item.id !== reviewed.id && item.name.toLowerCase() === reviewed.name.toLowerCase()))
        throw fail('Choose a unique Firebird data source name.');
      const entry = { ...reviewed, revision: randomUUID(), approved };
      await state.update(storageKey, { version: 1, profiles: [...profiles.filter(item => item.id !== reviewed.id), entry] });
      attempts.stop(reviewed.id); approvals.delete(reviewed.id);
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
        throw fail('The Firebird data source changed. Reopen the dialog.');
      await state.update(storageKey, { version: 1, profiles: profiles.filter(item => item.id !== id) });
      attempts.stop(id); approvals.delete(id); sourceApprovals.delete(id);
      if (active?.id === id) active = undefined;
      changed();
      return { removed: true };
    });
  }
  return withSourcePasswords({ list, normalize: firebirdProfile, test, save, remove, openSaved, session,
    objectRequest, describeObject, consoleRoute, closeSaved, stopConnecting: attempts.stop,
    dispose() { disposed = true; attempts.stop(); active = undefined; approvals.clear(); sourceApprovals.clear(); } }, { engine: 'firebird', label: 'Firebird', limit: 20, passwords, isTrusted });
}

module.exports = { createFirebirdDialogAdapter, storageKey, driverClass };
