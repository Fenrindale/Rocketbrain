'use strict';

const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { openSqliteSnapshot } = require('./sqlite-file');
const { createMissingSqliteFile } = require('./sqlite-new-file');

const storageKey = 'rocketbrain.sqlite.profiles.v1';
const { connectionValidationError } = require('./connection-test-diagnostics');
const fail = message => connectionValidationError('ROCKETBRAIN_DIALOG', message);
const validId = value => typeof value === 'string' && /^[a-f0-9-]{36}$/i.test(value);
const validName = value => typeof value === 'string' && value.trim() && value.length <= 120 &&
  !/[\x00-\x1f\x7f]/u.test(value);

function normalize(profile) {
  if (!validId(profile?.id) || !validName(profile.name) || profile.connectionType !== 'default' ||
      typeof profile.file !== 'string' || !path.isAbsolute(profile.file) ||
      (process.platform === 'win32' && !/^[a-z]:[\\/]/i.test(profile.file)) ||
      profile.file.length > 4096 ||
      /[\x00-\x1f\x7f]/u.test(profile.file)) {
    throw fail('Choose a name and an existing absolute local SQLite file in default connection mode.');
  }
  return { id: profile.id, name: profile.name.trim(), file: path.normalize(profile.file),
    connectionType: 'default' };
}

function createSqliteDialogAdapter({ state, isTrusted = () => true, changed = () => {},
  openSnapshot = openSqliteSnapshot, createFile = createMissingSqliteFile }) {
  let disposed = false;
  let pending = Promise.resolve();
  const mutate = action => {
    const job = pending.then(action, action);
    pending = job.then(() => {}, () => {});
    return job;
  };
  const trusted = () => { if (disposed || !isTrusted()) throw fail('Trust the workspace before using SQLite data sources.'); };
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
    revision, engine: 'sqlite', hasSavedPassword: false }));
  async function test({ profile }) {
    trusted();
    const reviewed = normalize(profile);
    // Like the SQLite driver of DataGrip on its first connection, a file that is not there yet is made, empty.
    await createFile(reviewed.file);
    const session = await openSnapshot(reviewed.file);
    try {
      trusted();
      return { database: 'main', serverVersion: session.source.version,
        snapshotSha256: session.source.snapshotSha256 };
    } finally { await session.stop(); }
  }
  async function save({ profile, expectedRevision }) {
    trusted();
    const reviewed = normalize(profile);
    // A stored file path is useful only if it still opens as the limited, read-only SQLite snapshot.
    await test({ profile: reviewed });
    return mutate(async () => {
      trusted();
      const profiles = stored(), previous = profiles.find(item => item.id === reviewed.id);
      if (previous?.revision !== (expectedRevision ?? undefined) ||
          !previous && expectedRevision != null) throw fail('The SQLite data source changed. Reopen the dialog.');
      if (!previous && profiles.length >= 32) throw fail('At most 32 SQLite data sources are supported.');
      const entry = { ...reviewed, revision: randomUUID() };
      await state.update(storageKey, { version: 1,
        profiles: [...profiles.filter(item => item.id !== reviewed.id), entry] });
      changed(previous?.id);
      return list().find(item => item.id === reviewed.id);
    });
  }
  async function remove({ id, expectedRevision }) {
    return mutate(async () => {
      trusted();
      const profiles = stored(), previous = profiles.find(item => item.id === id);
      if (!previous || previous.revision !== expectedRevision) throw fail('The SQLite data source changed. Reopen the dialog.');
      await state.update(storageKey, { version: 1, profiles: profiles.filter(item => item.id !== id) });
      changed(id);
      return { removed: true };
    });
  }
  return { list, normalize, test, save, remove, dispose() { disposed = true; } };
}

module.exports = { createSqliteDialogAdapter, normalize, storageKey };
