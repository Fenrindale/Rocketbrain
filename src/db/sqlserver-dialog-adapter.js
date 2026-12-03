'use strict';

const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { examineJdbcDriver, runJdbc } = require('./jdbc');

const storageKey = 'rocketbrain.sqlserver.profiles.v1';
const driverClass = 'com.microsoft.sqlserver.jdbc.SQLServerDriver';
const fail = message => Object.assign(Error(message), { code: 'ROCKETBRAIN_DIALOG' });
const validId = value => typeof value === 'string' && /^[a-f0-9-]{36}$/i.test(value);
const validName = value => typeof value === 'string' && value.trim() && value.length <= 120 &&
  !/[\x00-\x1f\x7f]/u.test(value);
const validHost = value => typeof value === 'string' && value.length <= 253 &&
  /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(?:\.(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?))*$/iu.test(value);
const validDatabase = value => typeof value === 'string' && value.length <= 128 &&
  (value === '' || /^[a-z_][a-z0-9_$-]*$/iu.test(value));
const validJar = value => typeof value === 'string' && path.isAbsolute(value) &&
  /\.jar$/iu.test(value) && value.length <= 4096 && !/[\x00-\x1f\x7f]/u.test(value) &&
  !/^[\\/]{2}/u.test(value) && (process.platform !== 'win32' || /^[a-z]:[\\/]/iu.test(value));
const hash = value => typeof value === 'string' && /^[a-f0-9]{64}$/u.test(value);
const validRoute = profile => validHost(profile?.host) && Number.isInteger(Number(profile.port)) &&
  Number(profile.port) >= 1 && Number(profile.port) <= 65535 && validDatabase(profile.database);

function normalize(profile) {
  if (!validId(profile?.id) || !validName(profile.name) || profile.connectionType !== 'default' ||
      !validRoute(profile) || typeof profile.user !== 'string' ||
      !profile.user.trim() || profile.user.length > 128 || /[\x00-\x1f\x7f]/u.test(profile.user) ||
      !validJar(profile.jar)) {
    throw fail('Enter a SQL Server name, host, port, database, user, and absolute local Microsoft JDBC driver JAR.');
  }
  return {
    id: profile.id, name: profile.name.trim(), host: profile.host.toLowerCase(),
    port: Number(profile.port), database: profile.database, user: profile.user.trim(),
    jar: path.normalize(profile.jar), connectionType: 'default'
  };
}

function sqlServerJdbcUrl(profile) {
  if (!validRoute(profile)) throw fail('Enter a valid SQL Server host, port and database.');
  return 'jdbc:sqlserver://' + profile.host.toLowerCase() + ':' + Number(profile.port) +
    (profile.database ? ';databaseName=' + profile.database : '') +
    ';encrypt=true;trustServerCertificate=false';
}

function createSqlServerDialogAdapter({
  state, isTrusted = () => true, changed = () => {}, getJavaHome,
  approve = async () => false, inspect = examineJdbcDriver, run = runJdbc
}) {
  let disposed = false;
  let pending = Promise.resolve();
  const approvals = new Map();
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
  async function test({ profile, password }) {
    trusted();
    const reviewed = normalize(profile);
    if (typeof password !== 'string') throw fail('Enter a SQL Server password for this test.');
    const approved = await driver(reviewed);
    const catalog = await run({ javaHome: getJavaHome(), profile: approved,
      credential: { url: sqlServerJdbcUrl(reviewed), user: reviewed.user, password },
      operation: 'catalog' });
    trusted();
    return { database: catalog.connection?.catalog || reviewed.database,
      serverVersion: catalog.connection?.version || '' };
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
      approvals.delete(id); changed();
      return { removed: true };
    });
  }
  return { list, normalize, test, save, remove, dispose() { disposed = true; approvals.clear(); } };
}

module.exports = { createSqlServerDialogAdapter, sqlServerJdbcUrl, normalize, storageKey, driverClass };
