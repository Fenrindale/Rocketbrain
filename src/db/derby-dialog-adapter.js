'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { examineChosenDriver, openJdbcSession, listedName } = require('./jdbc');
const { connectionProtection } = require('./connection-protection');
const { withSourcePasswords } = require('./source-passwords');
const { createConnectionAttempts } = require('./connection-attempts');
const { createEngineSessions } = require('./engine-sessions');
const { keepSession } = require('./kept-session');
const { derbyProfile, derbyLibraries, derbyDriverClass, derbyJdbcUrl } = require('./derby-jdbc-route');
const { connectionValidationError } = require('./connection-test-diagnostics');

const storageKey = 'rocketbrain.derby.profiles.v1';
const fail = message => connectionValidationError('ROCKETBRAIN_DERBY_DIALOG', message);
const hash = value => typeof value === 'string' && /^[a-f0-9]{64}$/u.test(value);
const validId = value => typeof value === 'string' && /^[a-f0-9-]{36}$/iu.test(value);
const selectedKinds = new Set(['TABLE', 'BASE TABLE', 'VIEW']);
const { catalogNames, isAsked, plainKind } = require('./jdbc-schema-names');

function createDerbyDialogAdapter({ scopeOf = () => undefined, state, isTrusted = () => true, changed = () => {}, getJavaHome,
  approve = async () => false, approveSource = async () => false, protect = connectionProtection, routed = (_id, credential) => credential,
  inspect = examineChosenDriver, open = openJdbcSession, fileSystem = fs, passwords }) {
  let disposed = false, pending = Promise.resolve();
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
    const cached = sourceApprovals.get(profile.id), protection = protect('derby', profile), place = JSON.stringify([endpoint, protection?.level]);
    if (cached?.place === place && (cached.expires > Date.now() || profile.id && current(profile.id)?.credential.url === endpoint)) return;
    if (!await approveSource({ id: profile.id, profile, name: profile.name, connectionType: profile.connectionType,
      endpoint, file,
      level: protection?.level, warning: ['Connect only to a Derby database and server you trust.', protection?.text].filter(Boolean).join(' ') }))
      throw fail('The Derby database trust approval was cancelled.');
    trusted();
    sourceApprovals.set(profile.id, { place,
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
  async function connect(profile, approved, password, signal, scope) {
    if (typeof password !== 'string') throw fail('Enter a Derby password or leave it empty.');
    const session = await open({ javaHome: getJavaHome(), profile: approved,
      credential: routed(profile.id, { url: derbyJdbcUrl(profile), user: profile.user, password }), scope, signal });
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
  const sessions = createEngineSessions({ trusted, stored, attempts, changed, scopeOf,
    wayOf(id) { const saved = stored().find(item => item.id === id); return saved && routed(id, { url: derbyJdbcUrl(saved) }).via; },
    project: catalog => ({ connection: details(catalog), ...catalogNames(catalog),
      objects: catalog.objects.filter(object => selectedKinds.has(plainKind(object.kind)) &&
        (object.schema === catalog.connection.schema || isAsked(catalog, object.schema))), truncated: catalog.truncated }) });
  const { current, session } = sessions;
  const openSaved = request => sessions.connect(request.id, (signal, turn) => openSource(request, signal, turn));
  async function openSource({ id, revision, password }, signal, turn) {
    trusted();
    const saved = stored().find(item => item.id === id && item.revision === revision);
    if (!saved) throw fail('The Derby data source changed. Reopen Database Explorer.');
    await sourceApproval(saved, await existingDatabase(saved));
    signal.throwIfAborted();
    // An embedded database can be held by just one JVM. Release this file
    // before refreshing it, leaving the other Derby databases open.
    if (saved.connectionType === 'embedded' && current(id)) {
      await sessions.remove(id);
      changed();
      signal.throwIfAborted();
    }
    const jdbc = await keepSession(ended => connect(saved, saved.approved, password, ended, scopeOf(id)), signal);
    try {
      trusted();
      signal.throwIfAborted();
      if (!stored().some(item => item.id === id && item.revision === revision))
        throw fail('The Derby data source changed while connecting.');
      sessions.put({ id, revision, turn, jdbc, credential: routed(id, { url: derbyJdbcUrl(saved), user: saved.user, password }) }, jdbc.catalog);
      return session(id);
    } catch (cause) { await jdbc.close(); throw cause; }
  }
  function observedObject(target) {
    const opened = current(target?.profileId);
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
      const report = await opened.jdbc.run({ operation: 'query', sql, maxRows: 500 });
      observedObject(target);
      return report;
    } };
  }
  async function describeObject(target) {
    const { opened, object } = observedObject(target);
    const detail = await opened.jdbc.run({ operation: 'describe', object });
    observedObject(target);
    return detail;
  }
  /** The approved driver and the credentials of the open connection, for the consoles of this source. */
  function consoleRoute({ id, revision }) {
    const opened = current(id);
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
      approvals.delete(reviewed.id);
      await sessions.saved(previous, entry);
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
      await sessions.remove(id);
      changed();
      return { removed: true };
    });
  }
  return withSourcePasswords({ list, normalize: derbyProfile, test, save, remove, openSaved, session, objectRequest,
    describeObject, consoleRoute, ...sessions.commands, async dispose() { disposed = true; await sessions.dispose();
      approvals.clear(); sourceApprovals.clear(); } }, { engine: 'derby', label: 'Derby', limit: 20, passwords, isTrusted });
}

module.exports = { createDerbyDialogAdapter, storageKey };
