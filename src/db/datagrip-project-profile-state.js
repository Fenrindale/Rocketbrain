'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const { normalizeProfile } = require('./connection-profiles');
const { normalizeStoredProfiles } = require('./jdbc-profiles');
const { normalize: sqliteProfile } = require('./sqlite-dialog-adapter');
const { normalize: sqlServerProfile } = require('./sqlserver-dialog-adapter');
const { normalize: oracleProfile } = require('./oracle-dialog-adapter');
const { h2Profile } = require('./h2-jdbc-route');
const { normalize: duckdbProfile } = require('./duckdb-dialog-adapter');
const { hsqldbProfile } = require('./hsqldb-jdbc-route');
const { derbyProfile, derbyLibraries, derbyDriverClass } = require('./derby-jdbc-route');
const { cockroachProfile } = require('./cockroach-jdbc-route');
const { firebirdProfile } = require('./firebird-jdbc-route');
const { clickhouseProfile } = require('./clickhouse-jdbc-route');
const { normalizeDynamoDbLocalProfile } = require('./dynamodb-local-dialog-adapter');
const { normalizeCustomJdbcSource } = require('./custom-jdbc-source-adapter');
const { readDataGripProjectFiles } = require('./datagrip-project-files');

// These are the metadata records read by the central Data Sources dialog.
// MySQL/MariaDB passwords continue to use VS Code Secret Storage.
const profileKeys = Object.freeze([
  'rocketbrain.database.profiles.v1',
  'rocketbrain.database.secretScope.v1',
  'rocketbrain.jdbc.profiles.v1',
  'rocketbrain.sqlite.profiles.v1',
  'rocketbrain.sqlserver.profiles.v1',
  'rocketbrain.oracle.profiles.v1',
  'rocketbrain.h2.profiles.v1',
  'rocketbrain.jdbc.postgresqlSecretScope.v1',
  'rocketbrain.jdbc.postgresqlSavedPasswords.v1',
  'rocketbrain.jdbc.postgresqlPasswordPolicies.v1',
  'rocketbrain.jdbc.logSettings.v1',
  'rocketbrain.jdbc.sources.v1',
  'rocketbrain.duckdb.profiles.v1',
  'rocketbrain.hsqldb.profiles.v1',
  'rocketbrain.derby.profiles.v1',
  'rocketbrain.cockroach.profiles.v1',
  'rocketbrain.firebird.profiles.v1',
  'rocketbrain.clickhouse.profiles.v1',
  'rocketbrain.dynamodbLocal.profiles.v1'
]);
const mysqlKey = 'rocketbrain.database.profiles.v1';
const secretScopeKey = 'rocketbrain.database.secretScope.v1';
const postgresqlScopeKey = 'rocketbrain.jdbc.postgresqlSecretScope.v1';
const postgresqlSavedKey = 'rocketbrain.jdbc.postgresqlSavedPasswords.v1';
const postgresqlPoliciesKey = 'rocketbrain.jdbc.postgresqlPasswordPolicies.v1';
const jdbcLogSettingsKey = 'rocketbrain.jdbc.logSettings.v1';
const jdbcSourcesKey = 'rocketbrain.jdbc.sources.v1';
const additionalProfileKeys = new Set([
  'rocketbrain.duckdb.profiles.v1', 'rocketbrain.hsqldb.profiles.v1',
  'rocketbrain.derby.profiles.v1', 'rocketbrain.cockroach.profiles.v1',
  'rocketbrain.firebird.profiles.v1', 'rocketbrain.clickhouse.profiles.v1',
  'rocketbrain.dynamodbLocal.profiles.v1'
]);
// Where the entries of each list stand, and the version that a new one gets. The list of MySQL and MariaDB is an array itself.
const lists = new Map([...additionalProfileKeys, 'rocketbrain.sqlite.profiles.v1', 'rocketbrain.sqlserver.profiles.v1',
  'rocketbrain.oracle.profiles.v1', 'rocketbrain.h2.profiles.v1'].map(key => [key, { name: 'profiles', version: 1 }]));
lists.set('rocketbrain.jdbc.profiles.v1', { name: 'profiles', version: 2 });
lists.set(jdbcSourcesKey, { name: 'sources', version: 1 });
lists.set(jdbcLogSettingsKey, { name: 'entries', version: 1 });
lists.set(mysqlKey, {});
const entriesOf = (key, value) => key === mysqlKey ? value : value?.[lists.get(key).name];
function withEntries(key, value, entries) {
  const { name, version } = lists.get(key);
  return name ? { ...(value ?? { version }), [name]: entries } : entries;
}
const allowed = new Set(profileKeys);
const migrationKey = 'rocketbrain.datagripProjectProfileMigration.v2';
const legacyOwnerKey = 'rocketbrain.datagripProjectProfileLegacyOwner.v1';
const maxBytes = 4 * 1024 * 1024;
const sha256 = value => createHash('sha256').update(value).digest('hex');
const fail = message => Object.assign(Error(message), { code: 'ROCKETBRAIN_DATAGRIP_PROJECT_PROFILES' });
const stale = () => Object.assign(fail('Project data sources changed in another window. Reopen the project before editing them.'),
  { code: 'ROCKETBRAIN_DATAGRIP_PROJECT_PROFILES_STALE' });
const clone = value => JSON.parse(JSON.stringify(value));
const secretField = /(?:password|passphrase|token|secret|credential|privatekey|apikey|pwd)/iu;
const safeReferenceFields = new Set(['rememberPassword', 'passwordLifetime', 'privateKeyPath',
  'secretPath', 'credentialSource', 'credentialOrigin']);
const urlCredential = /(?:[?;&](?:password|pwd|token|secret|api[_-]?key|user)=|:\/\/[^/\s@]+:[^/\s@]+@)/iu;

function checkedLegacy(value, checkUrls = true) {
  const copy = clone(value);
  const inspect = item => {
    if (typeof item === 'string') {
      if (checkUrls && urlCredential.test(item)) {
        throw fail('Legacy data source metadata contains URL credentials. Review it before migration.');
      }
    } else if (Array.isArray(item)) {
      for (const part of item) inspect(part);
    } else if (item && typeof item === 'object') {
      for (const [key, part] of Object.entries(item)) {
        if (secretField.test(key) && !safeReferenceFields.has(key)) {
          throw fail('Legacy data source metadata contains a credential field. Review it before migration.');
        }
        inspect(part);
      }
    }
  };
  inspect(copy);
  return copy;
}

const uuid = value => typeof value === 'string' && /^[a-f0-9-]{36}$/iu.test(value);
const postgresqlUuid = value => typeof value === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/iu.test(value);
const hash = value => typeof value === 'string' && /^[a-f0-9]{64}$/u.test(value);
function postgresqlMetadata(key, value) {
  if (key === postgresqlScopeKey && postgresqlUuid(value)) return value;
  if (key === postgresqlSavedKey && Array.isArray(value) && value.length <= 20 &&
      value.every(postgresqlUuid) && new Set(value).size === value.length) return value;
  if (key === postgresqlPoliciesKey && value && typeof value === 'object' && !Array.isArray(value) &&
      Object.keys(value).length <= 20 && Object.entries(value).every(([id, policy]) =>
        postgresqlUuid(id) && ['forSession', 'untilRestart', 'forever'].includes(policy))) return value;
  throw fail('The PostgreSQL password metadata is invalid. Review it before opening connections.');
}
function additionalMetadata(key, value) {
  // Provider normalizers validate URL-bearing fields. Inspect property names
  // first, then project only fields they support; ordinary names may contain
  // text that resembles a URL option without being a credential.
  value = checkedLegacy(value, false);
  try {
    if (additionalProfileKeys.has(key)) {
      const maximum = key === 'rocketbrain.duckdb.profiles.v1' ? 32 : 20;
      const profiles = profileCollection(value, maximum).map(item => {
        if (!uuid(item?.revision)) throw Error('invalid data source revision');
        let profile, approved;
        if (key === 'rocketbrain.duckdb.profiles.v1') profile = duckdbProfile(item);
        else if (key === 'rocketbrain.dynamodbLocal.profiles.v1') profile = normalizeDynamoDbLocalProfile(item);
        else if (key === 'rocketbrain.hsqldb.profiles.v1') {
          profile = hsqldbProfile(item);
          approved = approval(item.approved, 'org.hsqldb.jdbc.JDBCDriver', profile.jar);
        } else if (key === 'rocketbrain.derby.profiles.v1') {
          profile = derbyProfile(item);
          const libraries = derbyLibraries(profile), source = item.approved;
          if (source?.driverClass !== derbyDriverClass(profile) || source.jar !== profile.jar ||
              !hash(source.sha256) || !hash(source.classpathFingerprint) ||
              !Number.isInteger(source.size) || source.size < 1 || source.size > 64 * 1024 * 1024 ||
              !Array.isArray(source.libraries) || source.libraries.length !== 2) {
            throw Error('invalid Derby approval');
          }
          approved = { jar: source.jar, sha256: source.sha256, size: source.size,
            driverClass: source.driverClass, classpathFingerprint: source.classpathFingerprint,
            libraries: source.libraries.map((library, index) => {
              if (library?.jar !== libraries[index] || !hash(library.sha256) ||
                  !Number.isInteger(library.size) || library.size < 1 || library.size > 64 * 1024 * 1024) {
                throw Error('invalid Derby library approval');
              }
              return { jar: library.jar, sha256: library.sha256, size: library.size };
            }) };
        } else if (key === 'rocketbrain.cockroach.profiles.v1') {
          profile = cockroachProfile(item);
          approved = approval(item.approved, 'org.postgresql.Driver', profile.jar);
        } else if (key === 'rocketbrain.firebird.profiles.v1') {
          profile = firebirdProfile(item);
          approved = approval(item.approved, 'org.firebirdsql.jdbc.FBDriver', profile.jar);
        } else if (key === 'rocketbrain.clickhouse.profiles.v1') {
          profile = clickhouseProfile(item);
          approved = approval(item.approved, 'com.clickhouse.jdbc.ClickHouseDriver', profile.jar);
        }
        return { ...profile, revision: item.revision, ...(approved ? { approved } : {}) };
      });
      if (new Set(profiles.map(profile => profile.id)).size !== profiles.length) {
        throw Error('duplicate data source ID');
      }
      return { version: 1, profiles };
    }
    if (key === jdbcSourcesKey) {
      if (value?.version !== 1 || !Array.isArray(value.sources) || value.sources.length > 32) {
        throw Error('invalid JDBC source list');
      }
      const sources = value.sources.map(item => {
        const source = normalizeCustomJdbcSource(item);
        if (!uuid(source.id) || !uuid(source.driverVersionId) ||
            !hash(source.driverFingerprint) || !uuid(item.revision)) {
          throw Error('invalid JDBC source identity');
        }
        return { ...source, revision: item.revision };
      });
      if (new Set(sources.map(source => source.id)).size !== sources.length) {
        throw Error('duplicate JDBC source ID');
      }
      return { version: 1, sources };
    }
    if (key === jdbcLogSettingsKey) {
      if (value?.version !== 1 || !Array.isArray(value.entries) || value.entries.length > 128) {
        throw Error('invalid JDBC log settings');
      }
      const entries = value.entries.map(row => {
        if (typeof row?.key !== 'string' || !/^(?:source|driver):[0-9a-f-]{36}$/iu.test(row.key) ||
            !hash(row.scope) || !['', 'INFO', 'FINE', 'FINEST'].includes(row.level) ||
            typeof row.captureSummary !== 'boolean') throw Error('invalid JDBC log setting');
        return { key: row.key, scope: row.scope, level: row.level,
          captureSummary: row.captureSummary };
      });
      return { version: 1, entries };
    }
  } catch {
    throw fail('The project data source metadata is invalid. Review it before opening connections.');
  }
  throw fail('Unknown project data source metadata key.');
}
function profileCollection(value, maximum) {
  if (value?.version !== 1 || !Array.isArray(value.profiles) || value.profiles.length > maximum) {
    throw fail('The legacy data source record is invalid. Review it before migration.');
  }
  return value.profiles;
}
function approval(value, driverClass, jar) {
  if (value?.driverClass !== driverClass || value.jar !== jar || !hash(value.sha256) ||
      !hash(value.classpathFingerprint) || !Number.isInteger(value.size) ||
      value.size < 1 || value.size > 64 * 1024 * 1024 ||
      !Array.isArray(value.libraries) || value.libraries.length !== 0) {
    throw fail('The legacy JDBC driver approval is invalid. Review it before migration.');
  }
  return { jar, sha256: value.sha256, size: value.size, driverClass,
    classpathFingerprint: value.classpathFingerprint, libraries: [] };
}
function migratedValue(key, value) {
  if (additionalProfileKeys.has(key) || key === jdbcSourcesKey || key === jdbcLogSettingsKey) {
    return additionalMetadata(key, value);
  }
  return checkedValue(key, checkedLegacy(value));
}
function checkedValue(key, safe) {
  if (additionalProfileKeys.has(key) || key === jdbcSourcesKey || key === jdbcLogSettingsKey) {
    return additionalMetadata(key, safe);
  }
  try {
    if (key === postgresqlScopeKey || key === postgresqlSavedKey || key === postgresqlPoliciesKey) {
      return postgresqlMetadata(key, safe);
    }
    if (key === mysqlKey) {
      if (!Array.isArray(safe) || safe.length > 32) throw Error('invalid MySQL profile list');
      return safe.map(item => ({ profile: normalizeProfile(item?.profile, { allowUnconfigured: true }),
        revision: Number.isInteger(item.revision) && item.revision > 0 ? item.revision : 1,
        rememberPassword: false, verifiedAt: null, observed: null }));
    }
    if (key === 'rocketbrain.jdbc.profiles.v1') return normalizeStoredProfiles(safe);
    if (key === 'rocketbrain.sqlite.profiles.v1') return { version: 1,
      profiles: profileCollection(safe, 32).map(item => {
        if (!uuid(item.revision)) throw Error('invalid SQLite revision');
        return { ...sqliteProfile(item), revision: item.revision };
      }) };
    if (key === 'rocketbrain.sqlserver.profiles.v1') return { version: 1,
      profiles: profileCollection(safe, 32).map(item => {
        if (!uuid(item.revision)) throw Error('invalid SQL Server revision');
        const profile = sqlServerProfile(item);
        return { ...profile, revision: item.revision,
          // The approved file is the one that a link in the chosen path leads to.
          approved: approval(item.approved, 'com.microsoft.sqlserver.jdbc.SQLServerDriver', item.approved?.jar) };
      }) };
    if (key === 'rocketbrain.oracle.profiles.v1') return { version: 1,
      profiles: profileCollection(safe, 32).map(item => {
        if (!uuid(item.revision)) throw Error('invalid Oracle revision');
        const { jdbcUrl, ...profile } = oracleProfile(item);
        if (!hash(profile.sha256)) throw Error('invalid Oracle approval');
        return { ...profile, revision: item.revision };
      }) };
    if (key === 'rocketbrain.h2.profiles.v1') return { version: 1,
      profiles: profileCollection(safe, 20).map(item => {
        if (!uuid(item.revision)) throw Error('invalid H2 revision');
        const profile = h2Profile(item);
        return { ...profile, revision: item.revision,
          approved: approval(item.approved, 'org.h2.Driver', profile.jar) };
      }) };
  } catch {
    throw fail('The legacy data source metadata is invalid. Review it before migration.');
  }
  throw fail('Unknown legacy data source setting.');
}

/**
 * Takes out of a record what this version cannot read: single entries of the lists, and settings that it does not know. Mostly a later version
 * wrote them. They are no reason to refuse the others, and are written back as they are with each change.
 */
function takeAside(values) {
  const aside = { entries: {}, settings: {} };
  for (const [key, value] of Object.entries(values)) {
    if (!allowed.has(key)) { aside.settings[key] = value; delete values[key]; continue; }
    const all = lists.has(key) ? entriesOf(key, value) : undefined;
    if (!Array.isArray(all)) continue;
    const isReadable = entry => {
      try { checkedValue(key, withEntries(key, value, [entry])); return true; } catch { return false; }
    };
    const readable = all.filter(isReadable);
    if (readable.length === all.length) continue;
    aside.entries[key] = all.filter(entry => !readable.includes(entry));
    values[key] = withEntries(key, value, readable);
  }
  return aside;
}
const idOf = entry => entry?.id ?? entry?.profile?.id ?? entry?.key;
function withAside(values, { entries, settings }) {
  const all = { ...settings, ...values };
  for (const [key, others] of Object.entries(entries)) {
    const own = entriesOf(key, all[key]) ?? [], ids = new Set(own.map(idOf));
    // One that was made anew under the same id, as by an import of settings, replaces it.
    all[key] = withEntries(key, all[key], [...own, ...others.filter(entry => idOf(entry) === undefined || !ids.has(idOf(entry)))]);
  }
  return all;
}
/** The names of the data sources that stand aside. */
function namesAside({ entries, settings }) {
  const nameOf = entry => entry?.name ?? entry?.profile?.name;
  return [...Object.entries(entries).filter(([key]) => key !== jdbcLogSettingsKey).flatMap(([, others]) => others),
    ...Object.values(settings).flatMap(value => [value?.profiles, value?.sources].find(Array.isArray) ?? [])]
    .map(entry => typeof nameOf(entry) === 'string' && nameOf(entry).trim() ? nameOf(entry).slice(0, 120) : 'one without a name');
}

async function withLock(fileSystem, lockPath, action) {
  let handle;
  for (let attempt = 0; attempt < 30; attempt++) {
    try { handle = await fileSystem.open(lockPath, 'wx'); break; }
    catch (error) {
      if (error?.code !== 'EEXIST') throw error;
      if (attempt === 29) throw fail('Project migration is locked by another window. Reopen after it finishes.');
      await delay(100);
    }
  }
  try { return await action(); }
  finally {
    try { await handle.close(); }
    finally { await fileSystem.unlink(lockPath); }
  }
}

async function regularDirectoryPath(fileSystem, directory) {
  const absolute = path.resolve(directory);
  const volume = path.parse(absolute).root;
  let current = volume;
  for (const segment of absolute.slice(volume.length).split(path.sep).filter(Boolean)) {
    current = path.join(current, segment);
    const info = await fileSystem.lstat(current);
    if (!info.isDirectory() || info.isSymbolicLink()) {
      throw fail('Project data source storage must not contain a link or junction.');
    }
  }
  return absolute;
}

function checkedRecord(contents, identity, scopeId) {
  if (Buffer.byteLength(contents, 'utf8') > maxBytes) throw fail('The project data source record is too large.');
  let record;
  try { record = JSON.parse(contents); }
  catch { throw fail('The project data source record is invalid. Restore it before opening connections.'); }
  if (![1, 2].includes(record?.version) || record.identity !== identity || !record.values ||
      typeof record.values !== 'object' || Array.isArray(record.values) ||
      record.values[secretScopeKey] !== 'datagrip-' + scopeId) {
    throw fail('The project data source record does not match this project. Restore it before opening connections.');
  }
  for (const key of [postgresqlScopeKey, postgresqlSavedKey, postgresqlPoliciesKey]) {
    if (Object.hasOwn(record.values, key)) postgresqlMetadata(key, record.values[key]);
  }
  const aside = takeAside(record.values);
  for (const key of [...additionalProfileKeys, jdbcSourcesKey, jdbcLogSettingsKey]) {
    if (Object.hasOwn(record.values, key)) record.values[key] = additionalMetadata(key, record.values[key]);
  }
  return { values: record.values, aside };
}

async function createDataGripProjectProfileState({ storageDirectory, workspaceState, projectRoot,
  fileSystem = fs } = {}) {
  if (typeof storageDirectory !== 'string' || !path.isAbsolute(storageDirectory) ||
      storageDirectory === path.parse(storageDirectory).root ||
      typeof workspaceState?.get !== 'function' || typeof workspaceState?.update !== 'function') {
    throw fail('Local application storage and workspace state are required for project data sources.');
  }
  if (projectRoot !== undefined && projectRoot !== null &&
      (typeof projectRoot !== 'string' || !path.isAbsolute(projectRoot))) {
    throw fail('Choose a local project directory for project data sources.');
  }
  let canonical = null;
  if (projectRoot) {
    try {
      canonical = await fileSystem.realpath(projectRoot);
      if (!(await fileSystem.stat(canonical)).isDirectory()) throw Error('not a directory');
    } catch { throw fail('The project directory is unavailable. Open it before loading its data sources.'); }
  }
  const identity = canonical ? 'project:' + (process.platform === 'win32' ? canonical.toLowerCase() : canonical) : 'default';
  const scopeId = sha256(identity);
  const markerKey = migrationKey + '.' + scopeId;
  const directory = path.join(path.resolve(storageDirectory), 'datagrip-project-sources');
  const recordPath = path.join(directory, scopeId + '.json');
  try {
  await fileSystem.mkdir(directory, { recursive: true });
  await regularDirectoryPath(fileSystem, directory);

  async function readRecord() {
    try {
      const info = await fileSystem.lstat(recordPath);
      if (!info.isFile() || info.isSymbolicLink() || info.size > maxBytes) {
        throw fail('The project data source record must be a regular file up to 4 MiB.');
      }
      return await fileSystem.readFile(recordPath, 'utf8');
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error;
    }
  }
  let contents = await readRecord();
  let sourceImport = null;

  let values, aside = { entries: {}, settings: {} };
  async function replace(next, expectedHash) {
    const text = JSON.stringify({ version: 2, identity, values: withAside(next, aside) }, null, 2) + '\n';
    if (Buffer.byteLength(text, 'utf8') > maxBytes) throw fail('The project has too many data source settings.');
    const temp = path.join(directory, '.' + scopeId + '.' + randomUUID() + '.tmp');
    const lockPath = recordPath + '.lock';
    await regularDirectoryPath(fileSystem, directory);
    let lock;
    try {
      try { lock = await fileSystem.open(lockPath, 'wx'); }
      catch (error) {
        if (error?.code === 'EEXIST') {
          throw Object.assign(fail('Project data sources are locked by another window. Reopen the project after its edit finishes.'),
            { code: 'ROCKETBRAIN_DATAGRIP_PROJECT_PROFILES_LOCKED' });
        }
        throw error;
      }
      await fileSystem.writeFile(temp, text, { flag: 'wx' });
      const current = await readRecord();
      if ((current === undefined ? null : sha256(current)) !== expectedHash) {
        throw stale();
      }
      // Windows can briefly deny replacement while a scanner or another
      // reader holds the existing file. Keep the atomic rename and the
      // compare-and-swap check; never delete the committed record to retry.
      for (let attempt = 0; ; attempt++) {
        try { await fileSystem.rename(temp, recordPath); break; }
        catch (error) {
          if (process.platform !== 'win32' || !['EPERM', 'EACCES'].includes(error?.code) || attempt === 5) {
            throw error;
          }
          await delay(50 * (attempt + 1));
          const latest = await readRecord();
          if ((latest === undefined ? null : sha256(latest)) !== expectedHash) throw stale();
        }
      }
    } finally {
      try { await fileSystem.unlink(temp).catch(error => { if (error?.code !== 'ENOENT') throw error; }); }
      finally {
        if (lock) {
          try { await lock.close(); }
          finally { await fileSystem.unlink(lockPath); }
        }
      }
    }
    return { text, hash: sha256(text) };
  }

  const marker = () => workspaceState.get(markerKey);
  const checkedMarker = value => {
    if (value !== undefined && value !== 'pending' && value !== 'complete') {
      throw fail('The project migration marker is invalid. Restore it before opening connections.');
    }
    return value;
  };
  if (contents !== undefined) {
    ({ values, aside } = checkedRecord(contents, identity, scopeId));
    if (checkedMarker(marker()) !== 'complete') await workspaceState.update(markerKey, 'complete');
  } else {
    if (checkedMarker(marker()) === 'complete') {
      throw fail('The project data source record is missing. Restore it before opening connections.');
    }
    await withLock(fileSystem, path.join(directory, 'legacy-migration.lock'), async () => {
      // Recheck inside the shared migration lock. Another project window can
      // finish the same first-open while this one waits for the lock.
      contents = await readRecord();
      if (contents !== undefined) {
        ({ values, aside } = checkedRecord(contents, identity, scopeId));
      } else {
        const sourceFiles = canonical ? await readDataGripProjectFiles(canonical, fileSystem) :
          { profiles: [], skipped: 0, forest: { present: false, supported: false } };
        if (checkedMarker(marker()) === 'complete') {
          throw fail('The project data source record is missing. Restore it before opening connections.');
        }
        let owner = workspaceState.get(legacyOwnerKey);
        if (owner !== undefined && (typeof owner !== 'string' || !/^[a-f0-9]{64}$/u.test(owner))) {
          throw fail('The legacy data source owner is invalid. Restore it before opening connections.');
        }
        if (!owner && identity !== 'default') {
          await workspaceState.update(legacyOwnerKey, scopeId);
          owner = scopeId;
        }
        if (marker() === undefined) await workspaceState.update(markerKey, 'pending');
        // A copied profile must never inherit another project's SecretStorage
        // namespace or saved-password markers. Keep legacy secrets untouched;
        // the newly scoped source asks for its password again.
        values = { [secretScopeKey]: 'datagrip-' + scopeId,
          [postgresqlScopeKey]: randomUUID() };
        // An ordinary root can receive legacy profiles only if it claimed the
        // workspace donor first. Default may make one separate metadata copy.
        if (owner === scopeId || identity === 'default') {
          for (const key of profileKeys) {
            if (key === secretScopeKey || key === postgresqlScopeKey ||
                key === postgresqlSavedKey || key === postgresqlPoliciesKey) continue;
            const value = workspaceState.get(key);
            if (value === undefined) continue;
            // Persist only provider-validated DTO fields. Unknown legacy
            // fields and credentials must never be copied into app storage.
            values[key] = migratedValue(key, value);
          }
        }
        if (sourceFiles.profiles.length) {
          const retained = values[mysqlKey] || [];
          const ids = new Set(retained.map(item => item.profile.id));
          const names = new Set(retained.map(item => JSON.stringify([
            item.profile.group.toLowerCase(), item.profile.name.toLowerCase()])));
          let imported = 0, conflicts = 0;
          for (const profile of sourceFiles.profiles) {
            const name = JSON.stringify([profile.group.toLowerCase(), profile.name.toLowerCase()]);
            if (ids.has(profile.id) || names.has(name)) { conflicts++; continue; }
            if (retained.length >= 32) throw fail('The project has too many MySQL or MariaDB data sources to import.');
            retained.push({ profile, revision: 1, rememberPassword: false,
              verifiedAt: null, observed: null });
            ids.add(profile.id); names.add(name); imported++;
          }
          values[mysqlKey] = retained;
          sourceImport = { imported, skipped: sourceFiles.skipped + conflicts,
            forestPresent: sourceFiles.forest.present };
        } else if (sourceFiles.skipped || sourceFiles.forest.present) {
          sourceImport = { imported: 0, skipped: sourceFiles.skipped,
            forestPresent: sourceFiles.forest.present };
        }
        const created = await replace(values, null);
        contents = created.text;
      }
      await workspaceState.update(markerKey, 'complete');
    });
  }

  // Version 1 records could have copied the same PostgreSQL SecretStorage
  // namespace into an ordinary and the default project. Upgrade under the
  // shared migration lock so simultaneous windows converge on one new scope.
  // Legacy secrets stay untouched; each project asks for its password again.
  const recordVersion = text => {
    try { return JSON.parse(text).version; }
    catch { throw fail('The project data source record is invalid. Restore it before opening connections.'); }
  };
  if (recordVersion(contents) === 1) {
    await withLock(fileSystem, path.join(directory, 'legacy-migration.lock'), async () => {
      const current = await readRecord();
      if (current === undefined) throw fail('The project data source record is missing. Restore it before opening connections.');
      const { values: currentValues, aside: others } = checkedRecord(current, identity, scopeId);
      aside = others;
      if (recordVersion(current) === 1) {
        const next = { ...currentValues, [postgresqlScopeKey]: randomUUID() };
        delete next[postgresqlSavedKey];
        delete next[postgresqlPoliciesKey];
        const upgraded = await replace(next, sha256(current));
        contents = upgraded.text;
        values = next;
      } else {
        contents = current;
        values = currentValues;
      }
    });
  }

  let committedHash = sha256(contents);
  let pending = Promise.resolve();
  const state = {
    scopeId, recordPath, identity, sourceImport,
    /** The names of the data sources in the record that this version cannot read. */
    unreadable: namesAside(aside),
    get(key, fallback) {
      if (!allowed.has(key)) throw fail('Unknown project data source setting: ' + key);
      return Object.hasOwn(values, key) ? clone(values[key]) : fallback;
    },
    update(key, value) {
      if (!allowed.has(key)) return Promise.reject(fail('Unknown project data source setting: ' + key));
      if (key === secretScopeKey && value !== 'datagrip-' + scopeId) {
        return Promise.reject(fail('The project credential scope cannot be changed.'));
      }
      if (value !== undefined && [postgresqlScopeKey, postgresqlSavedKey, postgresqlPoliciesKey].includes(key)) {
        try { postgresqlMetadata(key, value); }
        catch (error) { return Promise.reject(error); }
      }
      if (value !== undefined && (additionalProfileKeys.has(key) || key === jdbcSourcesKey || key === jdbcLogSettingsKey)) {
        try { value = additionalMetadata(key, value); }
        catch (error) { return Promise.reject(error); }
      }
      if (key === postgresqlScopeKey && values[key] !== undefined && value !== values[key]) {
        return Promise.reject(fail('The project PostgreSQL credential scope cannot be changed.'));
      }
      const operation = pending.then(async () => {
        const next = { ...values };
        if (value === undefined) delete next[key];
        else next[key] = clone(value);
        const saved = await replace(next, committedHash);
        values = next;
        committedHash = saved.hash;
      });
      pending = operation.catch(() => {});
      return operation;
    }
  };
  return state;
  } catch (error) {
    // The caller can offer a read-only review of the exact failed record.
    // Error reporting itself must never replace or remove the record.
    if (error && typeof error === 'object') error.recordPath = recordPath;
    throw error;
  }
}

module.exports = { createDataGripProjectProfileState, profileKeys, migrationKey };
