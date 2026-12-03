'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');

// These are the metadata records read by the central Data Sources dialog.
// MySQL/MariaDB passwords continue to use VS Code Secret Storage.
const profileKeys = Object.freeze([
  'rocketbrain.database.profiles.v1',
  'rocketbrain.database.secretScope.v1',
  'rocketbrain.jdbc.profiles.v1',
  'rocketbrain.sqlite.profiles.v1',
  'rocketbrain.sqlserver.profiles.v1',
  'rocketbrain.oracle.profiles.v1',
  'rocketbrain.h2.profiles.v1'
]);
const mysqlKey = 'rocketbrain.database.profiles.v1';
const secretScopeKey = 'rocketbrain.database.secretScope.v1';
const allowed = new Set(profileKeys);
const migrationKey = 'rocketbrain.datagripProjectProfileMigration.v1';
const maxBytes = 4 * 1024 * 1024;
const sha256 = value => createHash('sha256').update(value).digest('hex');
const fail = message => Object.assign(Error(message), { code: 'ROCKETBRAIN_DATAGRIP_PROJECT_PROFILES' });
const stale = () => Object.assign(fail('Project data sources changed in another window. Reopen the project before editing them.'),
  { code: 'ROCKETBRAIN_DATAGRIP_PROJECT_PROFILES_STALE' });
const clone = value => JSON.parse(JSON.stringify(value));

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
  if (record?.version !== 1 || record.identity !== identity || !record.values ||
      typeof record.values !== 'object' || Array.isArray(record.values) ||
      Object.keys(record.values).some(key => !allowed.has(key)) ||
      record.values[secretScopeKey] !== 'datagrip-' + scopeId) {
    throw fail('The project data source record does not match this project. Restore it before opening connections.');
  }
  return record.values;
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
  const migration = workspaceState.get(migrationKey);
  if (migration !== undefined && (migration?.version !== 1 ||
      !Array.isArray(migration.scopeIds) ||
      migration.scopeIds.some(value => typeof value !== 'string' || !/^[a-f0-9]{64}$/u.test(value)))) {
    throw fail('The legacy data source migration record is invalid. Restore it before opening connections.');
  }
  const migrated = new Set(migration?.scopeIds || []);
  const directory = path.join(path.resolve(storageDirectory), 'datagrip-project-sources');
  const recordPath = path.join(directory, scopeId + '.json');
  await fileSystem.mkdir(directory, { recursive: true });
  await regularDirectoryPath(fileSystem, directory);

  let contents;
  try {
    const info = await fileSystem.lstat(recordPath);
    if (!info.isFile() || info.isSymbolicLink() || info.size > maxBytes) {
      throw fail('The project data source record must be a regular file up to 4 MiB.');
    }
    contents = await fileSystem.readFile(recordPath, 'utf8');
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }

  let values;
  async function replace(next, expectedHash) {
    const text = JSON.stringify({ version: 1, identity, values: next }, null, 2) + '\n';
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
      let current;
      try { current = await fileSystem.readFile(recordPath, 'utf8'); }
      catch (error) { if (error?.code !== 'ENOENT') throw error; }
      if ((current === undefined ? null : sha256(current)) !== expectedHash) {
        throw stale();
      }
      await fileSystem.rename(temp, recordPath);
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

  if (contents !== undefined) {
    values = checkedRecord(contents, identity, scopeId);
  } else {
    if (migrated.has(scopeId)) {
      throw fail('The project data source record is missing. Restore it before opening connections.');
    }
    values = { [secretScopeKey]: 'datagrip-' + scopeId };
    // A workspace that previously migrated to another project must not donate
    // its legacy profiles to a newly selected root in the same window.
    if (!migrated.size) {
      for (const key of profileKeys) {
        if (key === secretScopeKey) continue;
        const value = workspaceState.get(key);
        if (value === undefined) continue;
        if (key === mysqlKey && Array.isArray(value)) {
          // Legacy Secret Storage uses a workspace scope that may also exist
          // in another copied workspace. Keep metadata, require password entry.
          values[key] = clone(value).map(item => item && typeof item === 'object' ?
            { ...item, rememberPassword: false } : item);
        } else values[key] = clone(value);
      }
    }
    try {
      const created = await replace(values, null);
      contents = created.text;
    } catch (error) {
      if (!['ROCKETBRAIN_DATAGRIP_PROJECT_PROFILES_STALE',
        'ROCKETBRAIN_DATAGRIP_PROJECT_PROFILES_LOCKED'].includes(error?.code)) throw error;
      // Another window created the same project record first. Use its exact
      // saved contents instead of replacing them with our migration snapshot.
      for (let attempt = 0; attempt < 20; attempt++) {
        try { contents = await fileSystem.readFile(recordPath, 'utf8'); break; }
        catch (readError) {
          if (readError?.code !== 'ENOENT') throw readError;
          await delay(100);
        }
      }
      if (contents === undefined) throw error;
      values = checkedRecord(contents, identity, scopeId);
    }
  }
  if (!migrated.has(scopeId)) {
    await workspaceState.update(migrationKey, { version: 1, scopeIds: [...migrated, scopeId] });
  }

  let committedHash = sha256(contents);
  let pending = Promise.resolve();
  const state = {
    scopeId, recordPath, identity,
    get(key, fallback) {
      if (!allowed.has(key)) throw fail('Unknown project data source setting: ' + key);
      return Object.hasOwn(values, key) ? clone(values[key]) : fallback;
    },
    update(key, value) {
      if (!allowed.has(key)) return Promise.reject(fail('Unknown project data source setting: ' + key));
      if (key === secretScopeKey && value !== 'datagrip-' + scopeId) {
        return Promise.reject(fail('The project credential scope cannot be changed.'));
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
}

module.exports = { createDataGripProjectProfileState, profileKeys, migrationKey, checkedRecord };
