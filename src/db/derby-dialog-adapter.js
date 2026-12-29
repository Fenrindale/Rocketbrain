'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { examineChosenDriver, openJdbcSession, listedName } = require('./jdbc');
const { connectionProtection } = require('./connection-protection');
const { withSourcePasswords } = require('./source-passwords');
const { createConnectionAttempts } = require('./connection-attempts');
const { keepSession } = require('./kept-session');
const { derbyProfile, derbyLibraries, derbyDriverClass, derbyJdbcUrl } = require('./derby-jdbc-route');
const { connectionValidationError } = require('./connection-test-diagnostics');

const storageKey = 'rocketbrain.derby.profiles.v1';
const fail = message => connectionValidationError('ROCKETBRAIN_DERBY_DIALOG', message);
const hash = value => typeof value === 'string' && /^[a-f0-9]{64}$/u.test(value);
const validId = value => typeof value === 'string' && /^[a-f0-9-]{36}$/iu.test(value);
const selectedKinds = new Set(['TABLE', 'BASE TABLE', 'VIEW']);
const { schemaNames } = require('./jdbc-schema-names');

function createDerbyDialogAdapter({ state, isTrusted = () => true, changed = () => {}, getJavaHome,
  approve = async () => false, approveSource = async () => false,
  inspect = examineChosenDriver, open = openJdbcSession, fileSystem = fs, passwords }) {
  let disposed = false, active, pending = Promise.resolve();
  const approvals = new Map(), sourceApprovals = new Map(), attempts = createConnectionAttempts('Derby');
  const trusted = () => {
    if (disposed || !isTrusted()) throw fail('Trust the workspace before using Derby data sources.');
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
        const profile = derbyProfile(item), approved = item.approved;
        if (!validId(item.revision) || approved?.driverClass !== derbyDriverClass(profile) ||
            approved.jar !== profile.jar || !hash(approved.sha256) ||
            !hash(approved.classpathFingerprint) || !Array.isArray(approved.libraries) ||
            approved.libraries.length !== 2 || approved.libraries.some((library, index) =>
              library.jar !== derbyLibraries(profile)[index] || !hash(library.sha256))) return [];
        return [{ ...profile, revision: item.revision, approved }];
      } catch { return []; }
    });
  };
  const list = () => stored().map(({ revision, approved, ...profile }) => ({
    id: profile.id, profile, revision, engine: 'derby', hasSavedPassword: false
  }));
  async function existingDatabase(profile) {
    if (profile.connectionType !== 'embedded') return null;
    const chosen = path.resolve(profile.path), root = path.parse(chosen).root;
    let current = root;
    for (const segment of chosen.slice(root.length).split(path.sep).filter(Boolean)) {
      current = path.join(current, segment);
      const detail = await fileSystem.lstat(current).catch(() => { throw fail('Choose an existing Derby database directory.'); });
      if (detail.isSymbolicLink()) throw fail('The Derby database path contains a link. Choose a regular local directory.');
    }
    const directory = await fileSystem.stat(chosen);
    if (!directory.isDirectory()) throw fail('Choose an existing Derby database directory.');
    const service = path.join(chosen, 'service.properties');
    const detail = await fileSystem.lstat(service).catch(() => { throw fail('Choose an existing Derby database containing service.properties.'); });
    if (!detail.isFile() || detail.isSymbolicLink() || detail.size > 1024 * 1024)
      throw fail('Choose a regular Derby service.properties file below 1 MiB.');
    return service;
  }
  async function sourceApproval(profile, file) {
    trusted();
    const endpoint = derbyJdbcUrl(profile);
    // The database Database Explorer is connected to is read again without asking.
    if (active?.id === profile.id && active.credential.url === endpoint) return;
    const cached = sourceApprovals.get(profile.id);
    if (cached?.endpoint === endpoint && cached.expires > Date.now()) return;
    if (!await approveSource({ name: profile.name, connectionType: profile.connectionType,
      endpoint, file,
      warning: ['Connect only to a Derby database and server you trust.', connectionProtection('derby', profile)?.text].filter(Boolean).join(' ') }))
      throw fail('The Derby database trust approval was cancelled.');
    trusted();
    sourceApprovals.set(profile.id, { endpoint,
      expires: Date.now() + 5 * 60 * 1000 });
  }
  async function driver(profile) {
    trusted();
    const className = derbyDriverClass(profile), libraries = derbyLibraries(profile);
    const inspected = await inspect(profile.jar, className, undefined, libraries);
    trusted();
    if (inspected.driverClass !== className || inspected.jar !== profile.jar ||
        !hash(inspected.sha256) || !hash(inspected.classpathFingerprint) ||
        !Array.isArray(inspected.libraries) || inspected.libraries.length !== 2 ||
        inspected.libraries.some((item, index) => item.jar !== libraries[index] || !hash(item.sha256)))
      throw fail('Choose derbytools.jar with the required Apache Derby JARs beside it.');
    const saved = stored().find(item => item.id === profile.id && item.jar === profile.jar &&
      item.connectionType === profile.connectionType);
    if (saved?.approved.classpathFingerprint === inspected.classpathFingerprint) return saved.approved;
    const cached = approvals.get(profile.id);
    if (cached?.fingerprint === inspected.classpathFingerprint && cached.expires > Date.now()) return cached.approved;
    if (!await approve(inspected)) throw fail('The Derby JDBC driver approval was cancelled.');
    trusted();
    const approved = { jar: inspected.jar, sha256: inspected.sha256, size: inspected.size,
      driverClass: className, classpathFingerprint: inspected.classpathFingerprint,
      libraries: inspected.libraries.map(item => ({ jar: item.jar, sha256: item.sha256, size: item.size })) };
    approvals.set(profile.id, { fingerprint: approved.classpathFingerprint, approved,
      expires: Date.now() + 5 * 60 * 1000 });
    return approved;
  }
  const details = catalog => {
    if (catalog?.connection?.product !== 'Apache Derby' || !Array.isArray(catalog.objects))
      throw fail('The approved Derby driver did not open an Apache Derby database.');
    return catalog.connection;
  };
  async function connect(profile, approved, password, signal) {
    if (typeof password !== 'string') throw fail('Enter a Derby password or leave it empty.');
    const session = await open({ javaHome: getJavaHome(), profile: approved,
      credential: { url: derbyJdbcUrl(profile), user: profile.user, password }, signal });
    try { details(session.catalog); return session; }
    catch (cause) { await session.close(); throw cause; }
  }
  async function test({ profile, password = '' }) {
    trusted();
    const reviewed = derbyProfile(profile);
    const file = await existingDatabase(reviewed);
    const approved = await driver(reviewed);
    await sourceApproval(reviewed, file);
    const session = await connect(reviewed, approved, password);
    try {
      trusted();
      return { database: session.catalog.connection.schema || '', serverVersion: session.catalog.connection.version || '' };
    } finally { await session.close(); }
  }
  async function closeActive() {
    trusted();
    const previous = active;
    active = undefined;
    if (previous) { changed(); await previous.jdbc.close(); }
  }
  function closeSaved() {
    attempts.stop(active?.id);
    return closeActive();
  }
  function current() {
    trusted();
    if (!active) return null;
    if (!stored().some(item => item.id === active.id && item.revision === active.revision)) {
      void closeActive(); return null;
    }
    return active;
  }
  const openSaved = request => attempts.run(request.id, (signal, turn) => openSource(request, signal, turn));
  async function openSource({ id, revision, password }, signal, turn) {
    trusted();
    const saved = stored().find(item => item.id === id && item.revision === revision);
    if (!saved) throw fail('The Derby data source changed. Reopen Database Explorer.');
    await sourceApproval(saved, await existingDatabase(saved));
    signal.throwIfAborted();
    await closeActive();
    const jdbc = await keepSession(ended => connect(saved, saved.approved, password, ended), signal);
    try {
      trusted();
      signal.throwIfAborted();
      if (!stored().some(item => item.id === id && item.revision === revision))
        throw fail('The Derby data source changed while connecting.');
      if (attempts.overtaken(active, { id, revision }, turn)) { await jdbc.close(); return session(); }
      const other = active;
      active = { id, revision, turn, connectionId: randomUUID(), jdbc, credential: { url: derbyJdbcUrl(saved), user: saved.user, password },
        connection: jdbc.catalog.connection, ...schemaNames(jdbc.catalog),
        objects: jdbc.catalog.objects.filter(object => selectedKinds.has(object.kind) &&
          object.schema === jdbc.catalog.connection.schema), truncated: jdbc.catalog.truncated };
      void other?.jdbc.close().catch(() => {});
      changed();
      return session();
    } catch (cause) { await jdbc.close(); throw cause; }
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
        target.objectIndex < 0) throw fail('The Derby connection changed. Reopen Database Explorer.');
    const object = opened.objects[target.objectIndex];
    if (!object || !target.object || ['catalog', 'schema', 'name', 'kind'].some(key =>
      target.object[key] !== object[key])) throw fail('The Derby object changed. Refresh Database Explorer.');
    return { opened, object };
  }
  const quoted = value => {
    if (!value || !listedName(value))
      throw fail('Choose an observed Derby object.');
    return '"' + value.replaceAll('"', '""') + '"';
  };
  function objectRequest(target) {
    const { opened, object } = observedObject(target);
    const sql = 'SELECT * FROM ' + quoted(object.schema) + '.' + quoted(object.name);
    return { key: JSON.stringify(['derby', opened.id, opened.revision, opened.connectionId,
      object.schema, object.name]), table: object.name, kind: object.kind, sql,
    source: stored().find(item => item.id === opened.id).name,
    async load() {
      observedObject(target);
      return opened.jdbc.run({ operation: 'query', sql, maxRows: 500 });
    } };
  }
  async function describeObject(target) {
    const { opened, object } = observedObject(target);
    return opened.jdbc.run({ operation: 'describe', object });
  }
  /** The approved driver and the credentials of the open connection, for the consoles of this source. */
  function consoleRoute({ id, revision }) {
    const opened = current();
    const saved = opened && stored().find(item => item.id === opened.id && item.revision === opened.revision);
    if (!saved || opened.id !== id || opened.revision !== revision) throw fail('Connect to the Derby data source first.');
    return { profile: saved.approved, credential: { ...opened.credential }, database: opened.connection?.schema || opened.connection?.catalog || '' };
  }
  async function save({ profile, expectedRevision, rememberPassword }) {
    trusted();
    if (rememberPassword) throw fail('Derby passwords are not saved by this dialog. Choose Never.');
    const reviewed = derbyProfile(profile);
    await existingDatabase(reviewed);
    const approved = await driver(reviewed);
    return mutate(async () => {
      trusted();
      const profiles = stored(), previous = profiles.find(item => item.id === reviewed.id);
      if (previous?.revision !== (expectedRevision ?? undefined) || !previous && expectedRevision != null)
        throw fail('The Derby data source changed. Reopen the dialog.');
      if (!previous && profiles.length >= 20) throw fail('At most 20 Derby data sources are supported.');
      if (profiles.some(item => item.id !== reviewed.id && item.name.toLowerCase() === reviewed.name.toLowerCase()))
        throw fail('Choose a unique Derby data source name.');
      const entry = { ...reviewed, revision: randomUUID(), approved };
      await state.update(storageKey, { version: 1, profiles: [...profiles.filter(item => item.id !== reviewed.id), entry] });
      attempts.stop(reviewed.id); approvals.delete(reviewed.id);
      if (active?.id === reviewed.id) await closeActive();
      changed();
      return list().find(item => item.id === reviewed.id);
    });
  }
  async function remove({ id, expectedRevision }) {
    return mutate(async () => {
      trusted();
      const profiles = stored(), previous = profiles.find(item => item.id === id);
      if (!previous || previous.revision !== expectedRevision) throw fail('The Derby data source changed. Reopen the dialog.');
      await state.update(storageKey, { version: 1, profiles: profiles.filter(item => item.id !== id) });
      attempts.stop(id); approvals.delete(id);
      if (active?.id === id) await closeActive();
      changed();
      return { removed: true };
    });
  }
  return withSourcePasswords({ list, normalize: derbyProfile, test, save, remove, openSaved, session, objectRequest,
    describeObject, consoleRoute, closeSaved, stopConnecting: attempts.stop, async dispose() { disposed = true; attempts.stop();
      const previous = active; active = undefined;
      if (previous) await previous.jdbc.close();
      approvals.clear(); sourceApprovals.clear(); } }, { engine: 'derby', label: 'Derby', limit: 20, passwords, isTrusted });
}

module.exports = { createDerbyDialogAdapter, storageKey };
