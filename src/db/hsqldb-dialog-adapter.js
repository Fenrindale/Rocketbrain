'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID, createHash } = require('node:crypto');
const { examineJdbcDriver, runJdbc } = require('./jdbc');
const { validateQuery } = require('./sql-policy');
const { hsqldbProfile, hsqldbJdbcUrl, validJar } = require('./hsqldb-jdbc-route');

const storageKey = 'rocketbrain.hsqldb.profiles.v1';
const driverClass = 'org.hsqldb.jdbc.JDBCDriver';
const { connectionValidationError } = require('./connection-test-diagnostics');
const fail = message => connectionValidationError('ROCKETBRAIN_HSQLDB_DIALOG', message);
const validId = value => typeof value === 'string' && /^[a-f0-9-]{36}$/iu.test(value);
const hash = value => typeof value === 'string' && /^[a-f0-9]{64}$/u.test(value);
const selectedKinds = new Set(['TABLE', 'BASE TABLE']);
const identifier = '(?:"(?:[^"]|""){1,128}"|[A-Za-z][A-Za-z0-9_$]{0,127})';
const projection = `(?:\\*|${identifier}(?:\\s*,\\s*${identifier})*)`;
const literal = "(?:'(?:[^']|'')*'|[+-]?\\d+(?:\\.\\d+)?|TRUE|FALSE|NULL)";
const predicate = `${identifier}\\s*(?:=|<>|!=|<=|>=|<|>)\\s*${literal}`;
const ordering = `${identifier}(?:\\s+(?:ASC|DESC))?(?:\\s*,\\s*${identifier}(?:\\s+(?:ASC|DESC))?)*`;
const simpleSelect = new RegExp(`^\\s*SELECT\\s+${projection}\\s+FROM\\s+(?<first>${identifier})(?:\\.(?<second>${identifier}))?` +
  `(?:\\s+WHERE\\s+${predicate}(?:\\s+AND\\s+${predicate})*)?` +
  `(?:\\s+ORDER\\s+BY\\s+${ordering})?\\s*;?\\s*$`, 'iu');
const sqlName = value => value?.startsWith('"') ? value.slice(1, -1).replaceAll('""', '"') : value?.toUpperCase();

function validateHSQLDBSelect(sql, objects) {
  validateQuery(sql, { readOnly: true, allowOptimizerHints: false });
  const match = simpleSelect.exec(sql);
  if (!match) throw fail('This HSQLDB console accepts a simple SELECT of observed table columns only.');
  if (!match.groups.second) throw fail('Qualify the HSQLDB table with an observed schema.');
  const schema = sqlName(match.groups.first);
  const table = sqlName(match.groups.second || match.groups.first);
  if (!Array.isArray(objects) || !objects.some(object => selectedKinds.has(object.kind) &&
      object.name === table && (!schema || object.schema === schema))) {
    throw fail('Select an observed ordinary HSQLDB table before running SQL.');
  }
  return sql.trim().replace(/;$/u, '').trimEnd();
}

function createHSQLDBDialogAdapter({ state, isTrusted = () => true, changed = () => {}, getJavaHome,
  approve = async () => false, approveSource = async () => false,
  inspect = examineJdbcDriver, run = runJdbc, fileSystem = fs }) {
  let disposed = false, active;
  let pending = Promise.resolve();
  const approvals = new Map();
  const sourceApprovals = new Map();
  const trusted = () => {
    if (disposed || !isTrusted()) throw fail('Trust the workspace before using HSQLDB data sources.');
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
        const profile = hsqldbProfile(item), approved = item.approved;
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
    id: profile.id, profile, revision, engine: 'hsqldb', hasSavedPassword: false
  }));
  async function existingFile(profile, hashContents = true) {
    if (profile.connectionType !== 'embedded') return null;
    const base = path.join(profile.path, profile.database);
    const file = base + '.properties';
    const volume = path.parse(file).root;
    let current = volume;
    for (const segment of file.slice(volume.length).split(path.sep).filter(Boolean)) {
      current = path.join(current, segment);
      let component;
      try { component = await fileSystem.lstat(current); }
      catch { throw fail('Choose an existing local HSQLDB database (.properties and .script).'); }
      if (component.isSymbolicLink()) {
        throw fail('The HSQLDB database path contains a link. Choose regular local files.');
      }
    }
    const digest = hashContents ? createHash('sha256') : null;
    let size = 0;
    const files = [];
    for (const suffix of ['.properties', '.script', '.data', '.log', '.lobs']) {
      const candidate = base + suffix;
      let before;
      try { before = await fileSystem.lstat(candidate); }
      catch (error) {
        if (suffix === '.properties' || suffix === '.script')
          throw fail('Choose an existing local HSQLDB database (.properties and .script).');
        if (error?.code === 'ENOENT') continue;
        throw error;
      }
      if (!before.isFile() || before.isSymbolicLink())
        throw fail('The HSQLDB database must contain regular local files.');
      const actual = await fileSystem.realpath(candidate);
      if (hashContents) {
        digest.update(suffix);
        const buffer = Buffer.allocUnsafe(1024 * 1024), handle = await fileSystem.open(actual, 'r');
        try {
          for (;;) {
            const { bytesRead } = await handle.read(buffer, 0, buffer.length, null);
            if (!bytesRead) break;
            digest.update(buffer.subarray(0, bytesRead));
          }
        } finally { await handle.close(); }
      }
      const after = await fileSystem.stat(actual);
      if (after.size !== before.size || after.mtimeMs !== before.mtimeMs ||
          after.ctimeMs !== before.ctimeMs ||
          (await fileSystem.realpath(candidate)).toLowerCase() !== actual.toLowerCase())
        throw fail('The HSQLDB file changed while it was being reviewed. Try again.');
      size += after.size;
      files.push({ suffix, path: actual, size: after.size,
        mtimeMs: after.mtimeMs, ctimeMs: after.ctimeMs });
    }
    return { file, sha256: digest?.digest('hex'), size, files };
  }
  async function sourceApproval(profile, fileEvidence) {
    trusted();
    const endpoint = hsqldbJdbcUrl(profile);
    const cached = sourceApprovals.get(profile.id);
    if (cached?.endpoint === endpoint && cached.sha256 === fileEvidence?.sha256 &&
        cached.expires > Date.now()) return;
    if (!await approveSource({ name: profile.name, connectionType: profile.connectionType,
      endpoint, file: fileEvidence?.file, sha256: fileEvidence?.sha256,
      warning: 'Connect only to an HSQLDB database and server you trust.' })) {
      throw fail('The HSQLDB database trust approval was cancelled.');
    }
    trusted();
    sourceApprovals.set(profile.id, { endpoint, sha256: fileEvidence?.sha256,
      expires: Date.now() + 5 * 60 * 1000 });
  }
  async function assertFileUnchanged(opened) {
    if (!opened.fileEvidence) return;
    const saved = stored().find(item => item.id === opened.id && item.revision === opened.revision);
    if (!saved) throw fail('The HSQLDB data source changed. Reopen Database Explorer.');
    const currentEvidence = await existingFile(saved, false);
    if (JSON.stringify(currentEvidence.files) !== JSON.stringify(opened.fileEvidence.files)) {
      active = undefined; changed();
      throw fail('The HSQLDB file metadata changed since approval. Reopen and approve its new SHA-256.');
    }
  }
  async function assertApprovedFile(profile, fileEvidence) {
    if (!fileEvidence) return;
    const currentEvidence = await existingFile(profile);
    if (currentEvidence.sha256 !== fileEvidence.sha256)
      throw fail('The HSQLDB file changed since approval. Review and approve its new SHA-256.');
  }
  async function driver(profile) {
    trusted();
    const inspected = await inspect(profile.jar, driverClass);
    trusted();
    if (inspected.driverClass !== driverClass || !validJar(inspected.jar) ||
        inspected.jar !== profile.jar || !hash(inspected.sha256) ||
        !hash(inspected.classpathFingerprint) || !Number.isInteger(inspected.size) ||
        inspected.size < 1 || inspected.size > 64 * 1024 * 1024 || inspected.libraries?.length) {
      throw fail('Choose a local HSQLDB JDBC JAR containing org.hsqldb.jdbc.JDBCDriver.');
    }
    const saved = stored().find(item => item.id === profile.id && item.jar === profile.jar);
    if (saved && saved.approved.sha256 === inspected.sha256 &&
        saved.approved.classpathFingerprint === inspected.classpathFingerprint &&
        saved.approved.size === inspected.size) return saved.approved;
    const cached = approvals.get(profile.id);
    if (cached?.jar === profile.jar && cached.expires > Date.now() &&
        cached.approved.sha256 === inspected.sha256 &&
        cached.approved.classpathFingerprint === inspected.classpathFingerprint &&
        cached.approved.size === inspected.size) return cached.approved;
    if (!await approve({ ...inspected, libraries: [] })) throw fail('The HSQLDB JDBC driver approval was cancelled.');
    trusted();
    const approved = { jar: inspected.jar, sha256: inspected.sha256, size: inspected.size,
      driverClass, classpathFingerprint: inspected.classpathFingerprint, libraries: [] };
    approvals.set(profile.id, { jar: profile.jar, approved, expires: Date.now() + 5 * 60 * 1000 });
    return approved;
  }
  function connectionDetails(catalog) {
    if (!/^HSQL/u.test(catalog?.connection?.product || '') || !Array.isArray(catalog.objects)) {
      throw fail('The approved HSQLDB driver did not open an HSQLDB database. Review the connection.');
    }
    return catalog.connection;
  }
  async function test({ profile, password }) {
    trusted();
    const reviewed = hsqldbProfile(profile);
    if (password == null) password = '';
    if (typeof password !== 'string') throw fail('Enter the HSQLDB password for this test, or leave it empty.');
    const fileEvidence = await existingFile(reviewed);
    const approved = await driver(reviewed);
    await sourceApproval(reviewed, fileEvidence);
    await assertApprovedFile(reviewed, fileEvidence);
    const catalog = await run({ javaHome: getJavaHome(), profile: approved,
      credential: { url: hsqldbJdbcUrl(reviewed), user: reviewed.user, password }, operation: 'catalog' });
    trusted();
    await assertApprovedFile(reviewed, fileEvidence);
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
  async function openSaved({ id, revision, password }) {
    trusted();
    const saved = stored().find(item => item.id === id && item.revision === revision);
    if (!saved) throw fail('The HSQLDB data source changed. Reopen Database Explorer.');
    if (typeof password !== 'string') throw fail('Enter the HSQLDB password for this connection, or leave it empty.');
    const fileEvidence = await existingFile(saved);
    await sourceApproval(saved, fileEvidence);
    await assertApprovedFile(saved, fileEvidence);
    const credential = { url: hsqldbJdbcUrl(saved), user: saved.user, password };
    const catalog = await run({ javaHome: getJavaHome(), profile: saved.approved,
      credential, operation: 'catalog' });
    trusted();
    await assertApprovedFile(saved, fileEvidence);
    if (!stored().some(item => item.id === id && item.revision === revision)) {
      throw fail('The HSQLDB data source changed while connecting. Reopen Database Explorer.');
    }
    const connection = connectionDetails(catalog);
    active = { id, revision, connectionId: randomUUID(), connection, credential, fileEvidence,
      objects: catalog.objects.filter(object => selectedKinds.has(object.kind) &&
        object.schema !== 'INFORMATION_SCHEMA' && typeof object.name === 'string'),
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
        target.objectIndex < 0) throw fail('The HSQLDB connection changed. Reopen Database Explorer.');
    const object = opened.objects[target.objectIndex];
    if (!object || !target.object || ['catalog', 'schema', 'name', 'kind'].some(key =>
      target.object[key] !== object[key])) throw fail('The HSQLDB table changed. Refresh Database Explorer.');
    return { opened, object };
  }
  const quoted = value => {
    if (typeof value !== 'string' || !value || value.length > 128 || /[\x00-\x1f\x7f]/u.test(value)) {
      throw fail('Choose an observed HSQLDB table.');
    }
    return '"' + value.replaceAll('"', '""') + '"';
  };
  function objectRequest(target) {
    const { opened, object } = observedObject(target);
    const sql = 'SELECT * FROM ' + quoted(object.schema) + '.' + quoted(object.name);
    return { key: JSON.stringify(['hsqldb', opened.id, opened.revision, opened.connectionId,
      object.catalog, object.schema, object.name]), table: object.name, sql,
      source: stored().find(item => item.id === opened.id).name,
      async load() {
        observedObject(target);
        await assertFileUnchanged(opened);
        const saved = stored().find(item => item.id === opened.id && item.revision === opened.revision);
        const report = await run({ javaHome: getJavaHome(), profile: saved.approved,
          credential: opened.credential, operation: 'query', sql, maxRows: 500 });
        await assertFileUnchanged(opened);
        observedObject(target);
        return report;
      } };
  }
  async function describeObject(target) {
    const { opened, object } = observedObject(target);
    await assertFileUnchanged(opened);
    const saved = stored().find(item => item.id === opened.id && item.revision === opened.revision);
    const detail = await run({ javaHome: getJavaHome(), profile: saved.approved,
      credential: opened.credential, operation: 'describe', object });
    await assertFileUnchanged(opened);
    observedObject(target);
    return detail;
  }
  async function querySaved({ connectionId, sql }) {
    const opened = current();
    if (!opened || opened.connectionId !== connectionId) throw fail('The HSQLDB connection changed. Open a new console.');
    sql = validateHSQLDBSelect(sql, opened.objects);
    await assertFileUnchanged(opened);
    const saved = stored().find(item => item.id === opened.id && item.revision === opened.revision);
    const report = await run({ javaHome: getJavaHome(), profile: saved.approved,
      credential: opened.credential, operation: 'query', sql, maxRows: 500 });
    await assertFileUnchanged(opened);
    if (current()?.connectionId !== connectionId) throw fail('The HSQLDB connection changed while running SQL.');
    return report;
  }
  function closeSaved() { trusted(); if (active) { active = undefined; changed(); } }
  async function save({ profile, expectedRevision, rememberPassword }) {
    trusted();
    if (rememberPassword) throw fail('HSQLDB passwords are not saved by this dialog. Choose Never.');
    const reviewed = hsqldbProfile(profile);
    await existingFile(reviewed);
    const approved = await driver(reviewed);
    return mutate(async () => {
      trusted();
      const profiles = stored(), previous = profiles.find(item => item.id === reviewed.id);
      if (previous?.revision !== (expectedRevision ?? undefined) || !previous && expectedRevision != null) {
        throw fail('The HSQLDB data source changed. Reopen the dialog.');
      }
      if (!previous && profiles.length >= 20) throw fail('At most 20 HSQLDB data sources are supported.');
      if (profiles.some(item => item.id !== reviewed.id && item.name.toLowerCase() === reviewed.name.toLowerCase())) {
        throw fail('Choose a unique HSQLDB data source name.');
      }
      const entry = { ...reviewed, revision: randomUUID(), approved };
      await state.update(storageKey, { version: 1, profiles: [...profiles.filter(item => item.id !== reviewed.id), entry] });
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
      if (!previous || previous.revision !== expectedRevision) throw fail('The HSQLDB data source changed. Reopen the dialog.');
      await state.update(storageKey, { version: 1, profiles: profiles.filter(item => item.id !== id) });
      approvals.delete(id); if (active?.id === id) active = undefined; changed();
      return { removed: true };
    });
  }
  return { list, normalize: hsqldbProfile, test, save, remove, openSaved, session, objectRequest,
    describeObject, querySaved, closeSaved, dispose() { disposed = true; active = undefined;
      approvals.clear(); sourceApprovals.clear(); } };
}

module.exports = { createHSQLDBDialogAdapter, validateHSQLDBSelect, storageKey, driverClass };
