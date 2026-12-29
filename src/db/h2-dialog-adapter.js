'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { examineChosenDriver, runJdbc, listedName } = require('./jdbc');
const { h2Profile, h2JdbcUrl, h2Host, validJar } = require('./h2-jdbc-route');
const { connectionProtection } = require('./connection-protection');
const { withSourcePasswords } = require('./source-passwords');
const { createConnectionAttempts } = require('./connection-attempts');

const storageKey = 'rocketbrain.h2.profiles.v1';
const driverClass = 'org.h2.Driver';
const { connectionValidationError } = require('./connection-test-diagnostics');
const fail = message => connectionValidationError('ROCKETBRAIN_H2_DIALOG', message);
const validId = value => typeof value === 'string' && /^[a-f0-9-]{36}$/iu.test(value);
const hash = value => typeof value === 'string' && /^[a-f0-9]{64}$/u.test(value);
const selectedKinds = new Set(['TABLE', 'BASE TABLE', 'VIEW']);
const { schemaNames } = require('./jdbc-schema-names');

function createH2DialogAdapter({ state, isTrusted = () => true, changed = () => {}, getJavaHome,
  approve = async () => false, approveSource = async () => false,
  inspect = examineChosenDriver, run = runJdbc, fileSystem = fs, passwords }) {
  let disposed = false, active;
  let pending = Promise.resolve();
  const approvals = new Map();
  const sourceApprovals = new Map(), attempts = createConnectionAttempts('H2');
  const trusted = () => {
    if (disposed || !isTrusted()) throw fail('Trust the workspace before using H2 data sources.');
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
        const profile = h2Profile(item), approved = item.approved;
        if (!validId(item.revision) || approved?.driverClass !== driverClass || !validJar(approved.jar) ||
            !hash(approved.sha256) || !hash(approved.classpathFingerprint) ||
            !Number.isInteger(approved.size) || approved.size < 1 || approved.size > 64 * 1024 * 1024 ||
            approved.jar !== profile.jar) return [];
        return [{ ...profile, revision: item.revision, approved: {
          jar: approved.jar, sha256: approved.sha256, size: approved.size, driverClass,
          classpathFingerprint: approved.classpathFingerprint, libraries: [] } }];
      } catch { return []; }
    });
  };
  const list = () => stored().map(({ revision, approved, ...profile }) => ({
    id: profile.id, profile, revision, engine: 'h2', hasSavedPassword: false
  }));
  async function existingFile(profile) {
    const fileUrl = profile.connectionType === 'url-only' ?
      /^jdbc:h2:file:(.+);IFEXISTS=TRUE;ACCESS_MODE_DATA=r$/iu.exec(profile.jdbcUrl) : null;
    if (profile.connectionType !== 'embedded' && !fileUrl) return null;
    const file = path.resolve(profile.connectionType === 'embedded' ? profile.file : fileUrl[1] + '.mv.db');
    const volume = path.parse(file).root;
    let current = volume;
    for (const segment of file.slice(volume.length).split(path.sep).filter(Boolean)) {
      current = path.join(current, segment);
      let component;
      try { component = await fileSystem.lstat(current); }
      catch { throw fail('Choose an existing local H2 .mv.db file.'); }
      if (component.isSymbolicLink()) {
        throw fail('The H2 file path contains a link. Choose a regular local file.');
      }
    }
    try {
      const actual = await fileSystem.realpath(file);
      if ((await fileSystem.stat(actual)).isFile()) return actual;
    } catch { /* The message below says it. */ }
    throw fail('Choose an existing local H2 .mv.db file.');
  }
  async function sourceApproval(profile, file) {
    trusted();
    const endpoint = h2JdbcUrl(profile);
    // The database Database Explorer is connected to is read again without asking.
    if (active?.id === profile.id && active.credential.url === endpoint) return;
    const cached = sourceApprovals.get(profile.id);
    if (cached?.endpoint === endpoint && cached.expires > Date.now()) return;
    if (!await approveSource({ name: profile.name, connectionType: profile.connectionType,
      endpoint, file,
      warning: ['H2 databases can contain Java aliases that execute with server privileges during reads. Connect only to a database you trust.', connectionProtection('h2', { host: h2Host(profile) })?.text].filter(Boolean).join(' ') })) {
      throw fail('The H2 database trust approval was cancelled.');
    }
    trusted();
    sourceApprovals.set(profile.id, { endpoint,
      expires: Date.now() + 5 * 60 * 1000 });
  }
  async function driver(profile) {
    trusted();
    const saved = stored().find(item => item.id === profile.id && item.jar === profile.jar);
    if (saved) return saved.approved;
    const cached = approvals.get(profile.id);
    if (cached?.jar === profile.jar && cached.expires > Date.now()) return cached.approved;
    const inspected = await inspect(profile.jar, driverClass);
    trusted();
    if (inspected.driverClass !== driverClass || !validJar(inspected.jar) ||
        !hash(inspected.sha256) || !hash(inspected.classpathFingerprint) || inspected.libraries?.length) {
      throw fail('Choose a local H2 JDBC JAR containing org.h2.Driver.');
    }
    if (!await approve({ ...inspected, libraries: [] })) throw fail('The H2 JDBC driver approval was cancelled.');
    trusted();
    const approved = { jar: inspected.jar, sha256: inspected.sha256, size: inspected.size,
      driverClass, classpathFingerprint: inspected.classpathFingerprint, libraries: [] };
    approvals.set(profile.id, { jar: profile.jar, approved, expires: Date.now() + 5 * 60 * 1000 });
    return approved;
  }
  function connectionDetails(catalog) {
    if (catalog?.connection?.product !== 'H2' || !Array.isArray(catalog.objects)) {
      throw fail('The approved H2 driver did not open an H2 database. Review the connection.');
    }
    return catalog.connection;
  }
  async function test({ profile, password }) {
    trusted();
    const reviewed = h2Profile(profile);
    if (password == null) password = '';
    if (typeof password !== 'string') throw fail('Enter the H2 password for this test, or leave it empty.');
    const file = await existingFile(reviewed);
    const approved = await driver(reviewed);
    await sourceApproval(reviewed, file);
    const catalog = await run({ javaHome: getJavaHome(), profile: approved,
      credential: { url: h2JdbcUrl(reviewed), user: reviewed.user, password }, operation: 'catalog' });
    trusted();
    const connection = connectionDetails(catalog);
    return { database: connection.catalog || '', serverVersion: connection.version || '' };
  }
  function current() {
    trusted();
    if (!active) return null;
    if (!stored().some(item => item.id === active.id && item.revision === active.revision)) {
      active = undefined; return null;
    }
    return active;
  }
  const openSaved = request => attempts.run(request.id, (signal, turn) => connect(request, signal, turn));
  async function connect({ id, revision, password }, signal, turn) {
    trusted();
    const saved = stored().find(item => item.id === id && item.revision === revision);
    if (!saved) throw fail('The H2 data source changed. Reopen Database Explorer.');
    if (typeof password !== 'string') throw fail('Enter the H2 password for this connection, or leave it empty.');
    const file = await existingFile(saved);
    await sourceApproval(saved, file);
    const credential = { url: h2JdbcUrl(saved), user: saved.user, password };
    const catalog = await run({ javaHome: getJavaHome(), profile: saved.approved,
      credential, operation: 'catalog', signal });
    trusted();
    signal.throwIfAborted();
    if (!stored().some(item => item.id === id && item.revision === revision)) {
      throw fail('The H2 data source changed while connecting. Reopen Database Explorer.');
    }
    const connection = connectionDetails(catalog);
    if (attempts.overtaken(active, { id, revision }, turn)) return session();
    active = { id, revision, turn, connectionId: randomUUID(), connection, credential,
      objects: catalog.objects.filter(object => selectedKinds.has(object.kind) &&
        object.schema !== 'INFORMATION_SCHEMA' && typeof object.name === 'string'),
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
        target.objectIndex < 0) throw fail('The H2 connection changed. Reopen Database Explorer.');
    const object = opened.objects[target.objectIndex];
    if (!object || !target.object || ['catalog', 'schema', 'name', 'kind'].some(key =>
      target.object[key] !== object[key])) throw fail('The H2 table changed. Refresh Database Explorer.');
    return { opened, object };
  }
  const quoted = value => {
    if (!value || !listedName(value)) {
      throw fail('Choose an observed H2 table.');
    }
    return '"' + value.replaceAll('"', '""') + '"';
  };
  function objectRequest(target) {
    const { opened, object } = observedObject(target);
    const sql = 'SELECT * FROM ' + quoted(object.schema) + '.' + quoted(object.name);
    return { key: JSON.stringify(['h2', opened.id, opened.revision, opened.connectionId,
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
    if (!saved || opened.id !== id || opened.revision !== revision) throw fail('Connect to the H2 data source first.');
    return { profile: saved.approved, credential: { ...opened.credential }, database: opened.connection?.schema || opened.connection?.catalog || '' };
  }
  function closeSaved() { attempts.stop(active?.id); trusted(); if (active) { active = undefined; changed(); } }
  async function save({ profile, expectedRevision, rememberPassword }) {
    trusted();
    if (rememberPassword) throw fail('H2 passwords are not saved by this dialog. Choose Never.');
    const reviewed = h2Profile(profile);
    await existingFile(reviewed);
    const approved = await driver(reviewed);
    return mutate(async () => {
      trusted();
      const profiles = stored(), previous = profiles.find(item => item.id === reviewed.id);
      if (previous?.revision !== (expectedRevision ?? undefined) || !previous && expectedRevision != null) {
        throw fail('The H2 data source changed. Reopen the dialog.');
      }
      if (!previous && profiles.length >= 20) throw fail('At most 20 H2 data sources are supported.');
      if (profiles.some(item => item.id !== reviewed.id && item.name.toLowerCase() === reviewed.name.toLowerCase())) {
        throw fail('Choose a unique H2 data source name.');
      }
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
      if (!previous || previous.revision !== expectedRevision) throw fail('The H2 data source changed. Reopen the dialog.');
      await state.update(storageKey, { version: 1, profiles: profiles.filter(item => item.id !== id) });
      attempts.stop(id); approvals.delete(id); if (active?.id === id) active = undefined; changed();
      return { removed: true };
    });
  }
  return withSourcePasswords({ list, normalize: h2Profile, test, save, remove, openSaved, session, objectRequest,
    describeObject, consoleRoute, closeSaved, stopConnecting: attempts.stop, dispose() { disposed = true; attempts.stop(); active = undefined;
      approvals.clear(); sourceApprovals.clear(); } }, { engine: 'h2', label: 'H2', limit: 20, passwords, isTrusted });
}

module.exports = { createH2DialogAdapter, storageKey, driverClass };
