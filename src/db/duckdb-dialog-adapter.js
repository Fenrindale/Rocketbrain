'use strict';

const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { openDuckDb } = require('./duckdb-cli');

const storageKey = 'rocketbrain.duckdb.profiles.v1';
const { connectionValidationError } = require('./connection-test-diagnostics');
const fail = message => connectionValidationError('ROCKETBRAIN_DIALOG', message);
const validId = value => typeof value === 'string' && /^[a-f0-9-]{36}$/i.test(value);
const validPath = value => typeof value === 'string' && path.isAbsolute(value) &&
  (process.platform !== 'win32' || /^[a-z]:[\\/]/i.test(value)) && value.length <= 4096 &&
  !/[\x00-\x1f\x7f]/u.test(value);
const memory = ':memory:';

function urlTarget(value) {
  if (typeof value !== 'string' || !value.startsWith('jdbc:duckdb:') || value.length > 4096 ||
      /[\x00-\x1f\x7f?#;]/u.test(value)) {
    throw fail('Use a DuckDB JDBC URL for one local file or an in-memory database without URL options.');
  }
  const file = value.slice('jdbc:duckdb:'.length);
  if (!file) return memory;
  if (!validPath(file)) throw fail('The DuckDB URL must name an absolute local database file.');
  return path.normalize(file);
}

function normalize(profile) {
  if (!validId(profile?.id) || typeof profile.name !== 'string' || !profile.name.trim() ||
      profile.name.length > 120 || /[\x00-\x1f\x7f]/u.test(profile.name) ||
      !['default', 'in-memory', 'url-only'].includes(profile.connectionType) || !validPath(profile.client)) {
    throw fail('Choose a name, an absolute local DuckDB CLI executable, and a supported connection type.');
  }
  const type = profile.connectionType;
  if (type === 'default' && !validPath(profile.file))
    throw fail('Choose an existing absolute local DuckDB file.');
  if (type === 'in-memory' && !['', undefined, memory].includes(profile.file))
    throw fail('In-memory DuckDB does not use a database file.');
  const file = type === 'url-only' ? urlTarget(profile.jdbcUrl) :
    type === 'in-memory' ? memory : path.normalize(profile.file);
  return { id: profile.id, name: profile.name.trim(), client: path.normalize(profile.client),
    file, connectionType: type, ...(type === 'url-only' ? { jdbcUrl: profile.jdbcUrl } : {}) };
}

function createDuckDbDialogAdapter({ state, isTrusted = () => true, changed = () => {},
  openDatabase = openDuckDb }) {
  let disposed = false;
  let pending = Promise.resolve();
  const mutate = action => {
    const job = pending.then(action, action);
    pending = job.then(() => {}, () => {});
    return job;
  };
  const trusted = () => {
    if (disposed || !isTrusted()) throw fail('Trust the workspace before using DuckDB data sources.');
  };
  const stored = () => {
    const value = state.get(storageKey);
    if (value?.version !== 1 || !Array.isArray(value.profiles) || value.profiles.length > 32) return [];
    return value.profiles.flatMap(item => {
      try {
        const profile = normalize(item);
        return validId(item.revision) ? [{ ...profile, revision: item.revision }] : [];
      } catch { return []; }
    });
  };
  const list = () => stored().map(({ revision, ...profile }) => ({ id: profile.id, profile,
    revision, engine: 'duckdb', hasSavedPassword: false }));
  async function test({ profile }) {
    trusted();
    const reviewed = normalize(profile);
    // Test does not disturb an existing DuckDB editor selection.
    const database = await openDatabase(reviewed.client, reviewed.file);
    trusted();
    return { database: database.source.name, serverVersion: database.source.version };
  }
  async function save({ profile, expectedRevision }) {
    trusted();
    const reviewed = normalize(profile);
    await test({ profile: reviewed });
    return mutate(async () => {
      trusted();
      const profiles = stored(), previous = profiles.find(item => item.id === reviewed.id);
      if (previous?.revision !== (expectedRevision ?? undefined) ||
          !previous && expectedRevision != null) throw fail('The DuckDB data source changed. Reopen the dialog.');
      if (!previous && profiles.length >= 32) throw fail('At most 32 DuckDB data sources are supported.');
      const entry = { ...reviewed, revision: randomUUID() };
      await state.update(storageKey, { version: 1,
        profiles: [...profiles.filter(item => item.id !== reviewed.id), entry] });
      changed();
      return list().find(item => item.id === reviewed.id);
    });
  }
  async function remove({ id, expectedRevision }) {
    return mutate(async () => {
      trusted();
      const profiles = stored(), previous = profiles.find(item => item.id === id);
      if (!previous || previous.revision !== expectedRevision) throw fail('The DuckDB data source changed. Reopen the dialog.');
      await state.update(storageKey, { version: 1, profiles: profiles.filter(item => item.id !== id) });
      changed();
      return { removed: true };
    });
  }
  return { list, normalize, test, save, remove, dispose() { disposed = true; } };
}

module.exports = { createDuckDbDialogAdapter, normalize, urlTarget, storageKey };
