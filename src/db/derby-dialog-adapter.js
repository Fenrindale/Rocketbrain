'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID, createHash } = require('node:crypto');
const { examineJdbcDriver, openJdbcSession } = require('./jdbc');
const { validateQuery } = require('./sql-policy');
const { derbyProfile, derbyLibraries, derbyDriverClass, derbyJdbcUrl } = require('./derby-jdbc-route');

const storageKey = 'rocketbrain.derby.profiles.v1';
const fail = message => Object.assign(Error(message), { code: 'ROCKETBRAIN_DERBY_DIALOG' });
const hash = value => typeof value === 'string' && /^[a-f0-9]{64}$/u.test(value);
const validId = value => typeof value === 'string' && /^[a-f0-9-]{36}$/iu.test(value);
const selectedKinds = new Set(['TABLE', 'BASE TABLE', 'VIEW']);
const assertEmbedded = profile => {
  if (profile.connectionType !== 'embedded')
    throw fail('Derby Remote is not available: its JDBC client did not confirm a read-only session.');
};

function createDerbyDialogAdapter({ state, isTrusted = () => true, changed = () => {}, getJavaHome,
  approve = async () => false, approveSource = async () => false,
  inspect = examineJdbcDriver, open = openJdbcSession, fileSystem = fs }) {
  let disposed = false, active, pending = Promise.resolve();
  const approvals = new Map(), sourceApprovals = new Map();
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
    const digest = createHash('sha256').update(await fileSystem.readFile(service)).digest('hex');
    const latest = await fileSystem.stat(service);
    if (latest.size !== detail.size || latest.mtimeMs !== detail.mtimeMs)
      throw fail('The Derby database changed while it was being reviewed.');
    return { path: chosen, service, sha256: digest };
  }
  async function sourceApproval(profile, evidence) {
    trusted();
    const endpoint = derbyJdbcUrl(profile);
    const cached = sourceApprovals.get(profile.id);
    if (cached?.endpoint === endpoint && cached.sha256 === evidence?.sha256 && cached.expires > Date.now()) return;
    if (!await approveSource({ name: profile.name, connectionType: profile.connectionType,
      endpoint, file: evidence?.service, sha256: evidence?.sha256,
      warning: 'Connect only to a Derby database and server you trust.' }))
      throw fail('The Derby database trust approval was cancelled.');
    trusted();
    sourceApprovals.set(profile.id, { endpoint, sha256: evidence?.sha256,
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
  async function connect(profile, approved, password) {
    if (typeof password !== 'string') throw fail('Enter a Derby password or leave it empty.');
    const session = await open({ javaHome: getJavaHome(), profile: approved,
      credential: { url: derbyJdbcUrl(profile), user: profile.user, password } });
    try { details(session.catalog); return session; }
    catch (cause) { await session.close(); throw cause; }
  }
  async function test({ profile, password = '' }) {
    trusted();
    const reviewed = derbyProfile(profile);
    assertEmbedded(reviewed);
    const evidence = await existingDatabase(reviewed);
    const approved = await driver(reviewed);
    await sourceApproval(reviewed, evidence);
    const session = await connect(reviewed, approved, password);
    try {
      trusted();
      const current = await existingDatabase(reviewed);
      if (evidence?.sha256 !== current?.sha256) throw fail('The Derby database changed since trust approval.');
      return { database: session.catalog.connection.schema || '', serverVersion: session.catalog.connection.version || '' };
    } finally { await session.close(); }
  }
  async function closeSaved() {
    trusted();
    const previous = active;
    active = undefined;
    if (previous) { changed(); await previous.jdbc.close(); }
  }
  function current() {
    trusted();
    if (!active) return null;
    if (!stored().some(item => item.id === active.id && item.revision === active.revision)) {
      void closeSaved(); return null;
    }
    return active;
  }
  async function openSaved({ id, revision, password }) {
    trusted();
    const saved = stored().find(item => item.id === id && item.revision === revision);
    if (!saved) throw fail('The Derby data source changed. Reopen Database Explorer.');
    assertEmbedded(saved);
    await closeSaved();
    const evidence = await existingDatabase(saved);
    await sourceApproval(saved, evidence);
    const jdbc = await connect(saved, saved.approved, password);
    try {
      trusted();
      const currentEvidence = await existingDatabase(saved);
      if (evidence?.sha256 !== currentEvidence?.sha256)
        throw fail('The Derby database changed since trust approval.');
      if (!stored().some(item => item.id === id && item.revision === revision))
        throw fail('The Derby data source changed while connecting.');
      active = { id, revision, connectionId: randomUUID(), jdbc, evidence,
        connection: jdbc.catalog.connection,
        objects: jdbc.catalog.objects.filter(object => selectedKinds.has(object.kind) &&
          object.schema === jdbc.catalog.connection.schema), truncated: jdbc.catalog.truncated };
      changed();
      return session();
    } catch (cause) { await jdbc.close(); throw cause; }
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
        target.objectIndex < 0) throw fail('The Derby connection changed. Reopen Database Explorer.');
    const object = opened.objects[target.objectIndex];
    if (!object || !target.object || ['catalog', 'schema', 'name', 'kind'].some(key =>
      target.object[key] !== object[key])) throw fail('The Derby object changed. Refresh Database Explorer.');
    return { opened, object };
  }
  const quoted = value => {
    if (typeof value !== 'string' || !value || value.length > 128 || /[\x00-\x1f\x7f]/u.test(value))
      throw fail('Choose an observed Derby object.');
    return '"' + value.replaceAll('"', '""') + '"';
  };
  function objectRequest(target) {
    const { opened, object } = observedObject(target);
    const sql = 'SELECT * FROM ' + quoted(object.schema) + '.' + quoted(object.name);
    return { key: JSON.stringify(['derby', opened.id, opened.revision, opened.connectionId,
      object.schema, object.name]), table: object.name, sql,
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
  async function querySaved({ connectionId, sql }) {
    const opened = current();
    if (!opened || opened.connectionId !== connectionId) throw fail('The Derby connection changed. Open a new console.');
    validateQuery(sql, { readOnly: true, allowOptimizerHints: false });
    const report = await opened.jdbc.run({ operation: 'query', sql, maxRows: 500 });
    if (current()?.connectionId !== connectionId) throw fail('The Derby connection changed while running SQL.');
    return report;
  }
  async function save({ profile, expectedRevision, rememberPassword }) {
    trusted();
    if (rememberPassword) throw fail('Derby passwords are not saved by this dialog. Choose Never.');
    const reviewed = derbyProfile(profile);
    assertEmbedded(reviewed);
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
      if (active?.id === reviewed.id) await closeSaved();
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
      approvals.delete(id);
      if (active?.id === id) await closeSaved();
      changed();
      return { removed: true };
    });
  }
  return { list, normalize: derbyProfile, test, save, remove, openSaved, session, objectRequest,
    describeObject, querySaved, closeSaved, async dispose() { disposed = true;
      const previous = active; active = undefined;
      if (previous) await previous.jdbc.close();
      approvals.clear(); sourceApprovals.clear(); } };
}

module.exports = { createDerbyDialogAdapter, storageKey };
