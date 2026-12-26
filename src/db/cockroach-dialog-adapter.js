'use strict';

const { createHash, randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const { examineChosenDriver, openJdbcSession, listedName } = require('./jdbc');
const { connectionProtection } = require('./connection-protection');
const { withSourcePasswords } = require('./source-passwords');
const { createConnectionAttempts } = require('./connection-attempts');
const { keepSession } = require('./kept-session');
const { validatePostgreSqlQuery } = require('./postgresql-jdbc');
const { cockroachProfile, cockroachJdbcUrl } = require('./cockroach-jdbc-route');
const { checksServer } = require('./postgresql-url-options');

const storageKey = 'rocketbrain.cockroach.profiles.v1';
const driverClass = 'org.postgresql.Driver';
const { connectionValidationError } = require('./connection-test-diagnostics');
const fail = message => connectionValidationError('ROCKETBRAIN_COCKROACH_DIALOG', message);
const hash = value => typeof value === 'string' && /^[a-f0-9]{64}$/u.test(value);
const validId = value => typeof value === 'string' && /^[a-f0-9-]{36}$/iu.test(value);
const tableKinds = new Set(['TABLE', 'BASE TABLE', 'VIEW']);

function createCockroachDialogAdapter({ state, getJavaHome, isTrusted = () => true,
  changed = () => {}, approve = async () => false, approveSource = async () => false,
  inspect = examineChosenDriver, open = openJdbcSession, passwords }) {
  let disposed = false, active, pending = Promise.resolve();
  const driverApprovals = new Map(), sourceApprovals = new Map(), attempts = createConnectionAttempts('CockroachDB');
  const trusted = () => {
    if (disposed || !isTrusted()) throw fail('Trust the workspace before using CockroachDB data sources.');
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
        const profile = cockroachProfile(item), approved = item.approved;
        if (!validId(item.revision) || approved?.jar !== profile.jar ||
            approved.driverClass !== driverClass || !hash(approved.sha256) ||
            !hash(approved.classpathFingerprint) || !Number.isInteger(approved.size) ||
            approved.size < 1 || approved.size > 64 * 1024 * 1024 ||
            approved.libraries?.length !== 0) return [];
        return [{ ...profile, revision: item.revision, approved }];
      } catch { return []; }
    });
  };
  const list = () => stored().map(({ revision, approved, ...profile }) => ({
    id: profile.id, profile, revision, engine: 'cockroach', hasSavedPassword: false
  }));
  async function driver(profile) {
    trusted();
    const saved = stored().find(item => item.id === profile.id && item.jar === profile.jar);
    if (saved) return saved.approved;
    const cached = driverApprovals.get(profile.id);
    if (cached?.jar === profile.jar && cached.expires > Date.now()) return cached.approved;
    const inspected = await inspect(profile.jar, driverClass);
    trusted();
    if (inspected.jar !== profile.jar || inspected.driverClass !== driverClass ||
        !hash(inspected.sha256) || !hash(inspected.classpathFingerprint) ||
        inspected.libraries?.length) throw fail('Choose a local PostgreSQL JDBC JAR with org.postgresql.Driver.');
    if (!await approve(inspected)) throw fail('The JDBC driver approval was cancelled.');
    trusted();
    const approved = { jar: inspected.jar, sha256: inspected.sha256, size: inspected.size,
      driverClass, classpathFingerprint: inspected.classpathFingerprint, libraries: [] };
    driverApprovals.set(profile.id, { jar: profile.jar, approved, expires: Date.now() + 5 * 60 * 1000 });
    return approved;
  }
  /** Returns the fingerprint of the CA file that was approved with the source. A draft that is tested may name another file than the open source. */
  async function sourceApproval(profile) {
    trusted();
    // The cluster Database Explorer is connected to is read again without asking. Connecting still compares its CA file.
    if (active?.id === profile.id && active.credential.url === cockroachJdbcUrl(profile)) return active.caSha256;
    const caSha256 = await caFingerprint(profile);
    const endpoint = `${profile.host}:${profile.port}/${profile.database}`;
    const cached = sourceApprovals.get(profile.id);
    if (cached?.endpoint === endpoint && cached.tlsMode === profile.tlsMode &&
        cached.ca === profile.ca && cached.caSha256 === caSha256 && cached.expires > Date.now()) return caSha256;
    if (!await approveSource({ name: profile.name, endpoint, tlsMode: profile.tlsMode,
      security: connectionProtection('cockroach', profile)?.text ?? 'The cluster runs on this computer. The connection to it is not encrypted.',
      ca: caSha256 && profile.ca, caSha256, warning: 'Connect only to a CockroachDB cluster you trust.' }))
      throw fail('CockroachDB source approval was cancelled.');
    trusted();
    if (await caFingerprint(profile) !== caSha256)
      throw fail('The CockroachDB root CA file changed during approval. Review it again.');
    sourceApprovals.set(profile.id, { endpoint, tlsMode: profile.tlsMode, ca: profile.ca, caSha256,
      expires: Date.now() + 5 * 60 * 1000 });
    return caSha256;
  }
  async function caFingerprint(profile) {
    if (!profile.ca || !checksServer(profile.tlsMode)) return undefined;
    try {
      const details = await fs.stat(profile.ca);
      if (!details.isFile() || details.size < 1 || details.size > 1024 * 1024) throw Error();
      const bytes = await fs.readFile(profile.ca);
      if (!bytes.length || bytes.length > 1024 * 1024) throw Error();
      return createHash('sha256').update(bytes).digest('hex');
    } catch { throw fail('Choose a readable CockroachDB root CA file of at most 1 MiB.'); }
  }
  function details(catalog, profile) {
    const connection = catalog?.connection;
    // pgjdbc identifies the wire protocol as PostgreSQL and reports its
    // compatibility version. A separate SELECT version() checks server identity.
    if (connection?.product !== 'PostgreSQL' ||
        connection.catalog !== profile.database || connection.schema !== profile.schema ||
        !Array.isArray(catalog.objects))
      throw fail('The approved JDBC driver did not open the selected CockroachDB database and schema.');
    return connection;
  }
  async function connect(profile, approved, password, caSha256, signal) {
    trusted();
    if (profile.authMode === 'no-auth' && password) throw fail('No auth does not accept a password.');
    if (typeof password !== 'string') throw fail('Enter a CockroachDB password or leave it empty.');
    if (profile.ca && await caFingerprint(profile) !== caSha256)
      throw fail('The CockroachDB root CA file changed. Review the source again.');
    trusted();
    const jdbc = await open({ javaHome: getJavaHome(), profile: approved,
      credential: { url: cockroachJdbcUrl(profile), user: profile.user, password }, signal });
    try {
      if (profile.ca && await caFingerprint(profile) !== caSha256)
        throw fail('The CockroachDB root CA file changed while connecting.');
      details(jdbc.catalog, profile);
      const identity = await jdbc.run({ operation: 'query', sql: 'SELECT version()', maxRows: 1, signal });
      if (typeof identity.rows?.[0]?.[0] !== 'string' ||
          !/^CockroachDB\s/u.test(identity.rows[0][0]))
        throw fail('The selected endpoint did not identify itself as CockroachDB.');
      jdbc.cockroachVersion = identity.rows[0][0];
      return jdbc;
    }
    catch (cause) { await jdbc.close(); throw cause; }
  }
  async function test({ profile, password = '' }) {
    trusted();
    const reviewed = cockroachProfile(profile), approved = await driver(reviewed);
    const jdbc = await connect(reviewed, approved, password, await sourceApproval(reviewed));
    try { trusted(); return { database: jdbc.catalog.connection.catalog,
      serverVersion: jdbc.cockroachVersion }; }
    finally { await jdbc.close(); }
  }
  async function closeActive() {
    const previous = active; active = undefined;
    if (previous) {
      try { changed(); }
      finally { await previous.jdbc.close(); }
    }
  }
  function closeSaved() {
    const opened = active;
    attempts.stop(opened?.id);
    trusted();
    // A connect that waits for its turn may have made another one by then.
    return mutate(async () => { trusted(); if (active === opened) await closeActive(); });
  }
  function current() {
    trusted();
    if (!active) return null;
    if (!stored().some(item => item.id === active.id && item.revision === active.revision)) {
      const stale = active;
      active = undefined;
      void Promise.resolve().then(() => stale.jdbc.close()).catch(() => {});
      changed();
      return null;
    }
    return active;
  }
  function openSaved({ id, revision, password = '' }) {
    trusted();
    // One connection is made after the other, and this one would close that of another source again.
    attempts.stopOthers(id);
    return attempts.run(id, signal => mutate(async () => {
      trusted();
      signal.throwIfAborted();
      const saved = stored().find(item => item.id === id && item.revision === revision);
      if (!saved) throw fail('The CockroachDB data source changed. Reopen Database Explorer.');
      const caSha256 = await sourceApproval(saved);
      signal.throwIfAborted();
      await closeActive();
      const jdbc = await keepSession(ended => connect(saved, saved.approved, password, caSha256, ended), signal);
      try {
        trusted();
        signal.throwIfAborted();
        if (!stored().some(item => item.id === id && item.revision === revision))
          throw fail('The CockroachDB data source changed while connecting.');
        active = { id, revision, connectionId: randomUUID(), jdbc, caSha256, credential: { url: cockroachJdbcUrl(saved), user: saved.user, password },
          connection: jdbc.catalog.connection,
          objects: jdbc.catalog.objects.filter(object => object.catalog === saved.database &&
            object.schema === saved.schema && tableKinds.has(object.kind)),
          truncated: jdbc.catalog.truncated === true };
        changed();
        return session();
      } catch (cause) {
        if (active?.jdbc === jdbc) active = undefined;
        await jdbc.close(); throw cause;
      }
    }));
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
        target.objectIndex < 0) throw fail('The CockroachDB connection changed. Reopen Database Explorer.');
    const object = opened.objects[target.objectIndex];
    if (!object || !target.object || ['catalog', 'schema', 'name', 'kind'].some(key =>
      target.object[key] !== object[key])) throw fail('The CockroachDB object changed. Refresh Database Explorer.');
    return { opened, object };
  }
  const quoted = value => {
    if (!value || !listedName(value))
      throw fail('Choose an observed CockroachDB object.');
    return '"' + value.replaceAll('"', '""') + '"';
  };
  function objectRequest(target) {
    const { opened, object } = observedObject(target);
    const sql = 'SELECT * FROM ' + quoted(object.schema) + '.' + quoted(object.name);
    return { key: JSON.stringify(['cockroach', opened.id, opened.revision,
      opened.connectionId, object.schema, object.name]), table: object.name, kind: object.kind, sql,
      source: stored().find(item => item.id === opened.id).name,
      async load() { observedObject(target);
        const report = await opened.jdbc.run({ operation: 'query', sql, maxRows: 500 });
        observedObject(target); return report; } };
  }
  async function describeObject(target) {
    const { opened, object } = observedObject(target);
    const detail = await opened.jdbc.run({ operation: 'describe', object });
    observedObject(target); return detail;
  }
  /** The approved driver and the credentials of the open connection, for the consoles of this source. */
  function consoleRoute({ id, revision }) {
    const opened = current();
    const saved = opened && stored().find(item => item.id === opened.id && item.revision === opened.revision);
    if (!saved || opened.id !== id || opened.revision !== revision) throw fail('Connect to the CockroachDB data source first.');
    return { profile: saved.approved, credential: { ...opened.credential }, database: opened.connection?.schema || opened.connection?.catalog || '' };
  }
  async function save({ profile, expectedRevision, rememberPassword }) {
    trusted();
    if (rememberPassword) throw fail('CockroachDB passwords are not saved by this dialog. Choose Never.');
    const reviewed = cockroachProfile(profile), approved = await driver(reviewed);
    const checked = () => {
      trusted();
      const profiles = stored(), previous = profiles.find(item => item.id === reviewed.id);
      if (previous?.revision !== (expectedRevision ?? undefined) || !previous && expectedRevision != null)
        throw fail('The CockroachDB data source changed. Reopen the dialog.');
      if (!previous && profiles.length >= 20) throw fail('At most 20 CockroachDB data sources are supported.');
      if (profiles.some(item => item.id !== reviewed.id && item.name.toLowerCase() === reviewed.name.toLowerCase()))
        throw fail('Choose a unique CockroachDB data source name.');
      return profiles;
    };
    checked();
    // A connect with the old settings would be waited for.
    attempts.stop(reviewed.id);
    return mutate(async () => {
      const profiles = checked();
      const entry = { ...reviewed, revision: randomUUID(), approved };
      await state.update(storageKey, { version: 1,
        profiles: [...profiles.filter(item => item.id !== reviewed.id), entry] });
      driverApprovals.delete(reviewed.id);
      if (active?.id === reviewed.id) await closeActive();
      changed();
      return list().find(item => item.id === reviewed.id);
    });
  }
  async function remove({ id, expectedRevision }) {
    trusted();
    attempts.stop(id);
    return mutate(async () => {
      trusted();
      const profiles = stored(), previous = profiles.find(item => item.id === id);
      if (!previous || previous.revision !== expectedRevision)
        throw fail('The CockroachDB data source changed. Reopen the dialog.');
      await state.update(storageKey, { version: 1,
        profiles: profiles.filter(item => item.id !== id) });
      driverApprovals.delete(id); sourceApprovals.delete(id);
      if (active?.id === id) await closeActive();
      changed();
      return { removed: true };
    });
  }
  return withSourcePasswords({ list, normalize: cockroachProfile, test, save, remove, openSaved, session,
    objectRequest, describeObject, consoleRoute, closeSaved, stopConnecting: attempts.stop,
    async dispose() { disposed = true; attempts.stop(); await pending; await closeActive();
      driverApprovals.clear(); sourceApprovals.clear(); } }, { engine: 'cockroach', label: 'CockroachDB', limit: 20, passwords, isTrusted });
}

module.exports = { createCockroachDialogAdapter, storageKey };
