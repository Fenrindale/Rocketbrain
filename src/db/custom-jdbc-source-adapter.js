'use strict';

const { randomUUID } = require('node:crypto');

const storageKey = 'rocketbrain.jdbc.sources.v1';
const maxSources = 32;
const idPattern = /^[a-f0-9-]{36}$/iu;
const hashPattern = /^[a-f0-9]{64}$/u;
const jdbcPattern = /^jdbc:[a-z][a-z0-9_-]{0,63}:/iu;
const fail = message => Object.assign(Error(message), { code: 'ROCKETBRAIN_JDBC_SOURCE' });
const cancelled = () => Object.assign(Error('The JDBC source operation was cancelled.'),
  { code: 'ROCKETBRAIN_JDBC_CANCELLED' });

function validSourceJdbcUrl(value) {
  if (typeof value !== 'string' || !value.length || value.length > 2048 ||
      !jdbcPattern.test(value) || /[\x00-\x1f\x7f{}]/u.test(value)) return false;
  let decoded;
  try { decoded = decodeURIComponent(value); } catch { return false; }
  // Oracle's thin:@//host form is an endpoint; every other @ is userinfo.
  if (/@/u.test(decoded) && !/^jdbc:oracle:thin:@[^@]+$/iu.test(decoded)) return false;
  for (const match of decoded.matchAll(/[?;&#(:]([^=;?#():]+)=/gu)) {
    const key = match[1].toLowerCase().replace(/[^a-z0-9]/gu, '');
    if (/password|passwd|pwd|token|secret|apikey|credential|username|^user$|authorization/u.test(key))
      return false;
  }
  return true;
}

function normalizeCustomJdbcSource(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      value.id !== undefined && !idPattern.test(value.id) ||
      typeof value.name !== 'string' || !value.name.trim() || value.name.length > 120 ||
      /[\x00-\x1f\x7f]/u.test(value.name) ||
      !idPattern.test(value.driverId) || !validSourceJdbcUrl(value.jdbcUrl) ||
      typeof value.user !== 'string' || value.user.length > 128 ||
      /[\x00-\x1f\x7f]/u.test(value.user) ||
      value.driverVersionId !== undefined && !idPattern.test(value.driverVersionId) ||
      value.driverFingerprint !== undefined && !hashPattern.test(value.driverFingerprint)) {
    throw fail('Enter a source name, approved driver, credential-free JDBC URL, and user name.');
  }
  return { ...(value.id && { id: value.id }), name: value.name.trim(),
    driverId: value.driverId, jdbcUrl: value.jdbcUrl, user: value.user,
    ...(value.driverVersionId && { driverVersionId: value.driverVersionId }),
    ...(value.driverFingerprint && { driverFingerprint: value.driverFingerprint }) };
}

function createCustomJdbcSourceAdapter({ state, isTrusted = () => true, driverApi, changed = () => {} }) {
  if (!state || typeof state.get !== 'function' || typeof state.update !== 'function' ||
      !driverApi || !['list', 'testSaved', 'open', 'active', 'connectionId', 'close']
        .every(name => typeof driverApi[name] === 'function')) {
    throw Error('A JDBC source store and approved driver API are required.');
  }
  let disposed = false, opened;
  let pending = Promise.resolve();
  const trusted = () => {
    if (disposed || !isTrusted()) throw fail('Trust the workspace before using custom JDBC data sources.');
  };
  const mutate = action => {
    const job = pending.then(action, action);
    pending = job.then(() => {}, () => {});
    return job;
  };
  const stored = () => {
    const value = state.get(storageKey);
    if (value === undefined) return [];
    if (value?.version !== 1 || !Array.isArray(value.sources) || value.sources.length > maxSources) {
      throw fail('Saved custom JDBC data sources are invalid.');
    }
    const items = value.sources.map(item => {
      const profile = normalizeCustomJdbcSource(item);
      if (!idPattern.test(profile.id) || !idPattern.test(profile.driverVersionId) ||
          !hashPattern.test(profile.driverFingerprint) || !idPattern.test(item.revision)) {
        throw fail('Saved custom JDBC data sources are invalid.');
      }
      return { ...profile, revision: item.revision };
    });
    if (new Set(items.map(item => item.id)).size !== items.length) {
      throw fail('Saved custom JDBC data sources are invalid.');
    }
    return items;
  };
  const approvedDriver = id => driverApi.list().find(item => item.id === id && !item.postgresql);
  const identity = item => {
    const selected = item?.versions?.find(entry => entry.id === item.selectedVersion);
    return selected && idPattern.test(item.selectedVersion) && hashPattern.test(selected.classpathFingerprint)
      ? { driverVersionId: item.selectedVersion, driverFingerprint: selected.classpathFingerprint } : null;
  };
  const driverStatus = source => {
    const driver = approvedDriver(source.driverId), approved = identity(driver);
    if (!approved) return 'missing';
    return source.driverVersionId === approved.driverVersionId &&
      source.driverFingerprint === approved.driverFingerprint ? 'ready' : 'changed';
  };
  const resolveDriver = (profile, rebindDriver = false) => {
    const driver = approvedDriver(profile.driverId), approved = identity(driver);
    if (!approved) throw fail('The approved custom JDBC driver was removed. Choose another driver.');
    const saved = profile.id && stored().find(item => item.id === profile.id);
    if (!rebindDriver && saved?.driverId === profile.driverId &&
        (saved.driverVersionId !== approved.driverVersionId ||
          saved.driverFingerprint !== approved.driverFingerprint)) {
      throw fail('The approved JDBC driver version changed. Reassign the data source driver.');
    }
    return approved;
  };
  const list = () => {
    trusted();
    return stored().map(({ revision, ...profile }) => ({ id: profile.id, profile,
      revision, engine: 'custom-jdbc', hasSavedPassword: false,
      driverStatus: driverStatus(profile) }));
  };
  const credentials = (profile, password) => {
    if (password !== undefined && typeof password !== 'string')
      throw fail('Enter a JDBC password for this connection attempt.');
    return { url: profile.jdbcUrl, user: profile.user, password: password || '' };
  };
  const save = ({ profile, expectedRevision, rebindDriver } = {}) => mutate(async () => {
    trusted();
    const normalized = normalizeCustomJdbcSource(profile),
      approved = resolveDriver(normalized, rebindDriver === true);
    const rows = stored(), old = normalized.id && rows.find(item => item.id === normalized.id);
    if (old ? old.revision !== expectedRevision : expectedRevision !== undefined && expectedRevision !== null) {
      throw fail('The custom JDBC data source changed. Reopen its settings.');
    }
    if (!old && rows.length >= maxSources) throw fail('Remove a data source before adding another.');
    if (rows.some(item => item.id !== old?.id && item.name.toLowerCase() === normalized.name.toLowerCase())) {
      throw fail('Choose a unique data source name.');
    }
    const item = { ...normalized, id: old?.id || normalized.id || randomUUID(),
      ...approved, revision: randomUUID() };
    const next = old ? rows.map(row => row.id === old.id ? item : row) : [...rows, item];
    trusted();
    await state.update(storageKey, { version: 1, sources: next });
    if (opened?.id === item.id) close();
    changed();
    return list().find(row => row.id === item.id);
  });
  const remove = ({ id, expectedRevision } = {}) => mutate(async () => {
    trusted();
    const rows = stored(), row = rows.find(item => item.id === id);
    if (!row || row.revision !== expectedRevision) {
      throw fail('The custom JDBC data source changed. Reopen its settings.');
    }
    await state.update(storageKey, { version: 1, sources: rows.filter(item => item.id !== id) });
    if (opened?.id === id) close();
    changed();
    return { removed: true };
  });
  const test = async ({ profile, password, signal, rebindDriver } = {}) => {
    trusted();
    const normalized = normalizeCustomJdbcSource(profile);
    resolveDriver(normalized, rebindDriver === true);
    let result;
    try {
      result = await driverApi.testSaved(normalized.driverId, credentials(normalized, password), { signal });
    } catch (error) {
      if (signal?.aborted || error?.code === 'ROCKETBRAIN_JDBC_CANCELLED') throw cancelled();
      throw fail('The JDBC source connection test failed. Review the driver, URL, user, and password.');
    }
    trusted();
    resolveDriver(normalized, rebindDriver === true);
    return { database: result.connection.catalog || '', serverVersion: result.connection.version,
      product: result.connection.product, objects: result.objects.length };
  };
  const open = async ({ id, password, signal } = {}) => {
    trusted();
    const row = stored().find(item => item.id === id);
    if (!row) throw fail('Choose a saved custom JDBC data source.');
    resolveDriver(row);
    let catalog;
    try {
      catalog = await driverApi.open(row.driverId, credentials(row, password), { signal });
    } catch (error) {
      if (signal?.aborted || error?.code === 'ROCKETBRAIN_JDBC_CANCELLED') throw cancelled();
      throw fail('The JDBC source connection failed. Review the driver, URL, user, and password.');
    }
    try {
      trusted();
      resolveDriver(row);
      if (stored().find(item => item.id === row.id)?.revision !== row.revision)
        throw fail('The custom JDBC data source changed. Reopen its settings.');
    } catch (error) {
      driverApi.close();
      throw error;
    }
    opened = { id: row.id, revision: row.revision, driverId: row.driverId,
      connectionId: driverApi.connectionId() };
    changed();
    return catalog;
  };
  const active = () => {
    if (disposed || !isTrusted() || !opened || !driverApi.connectionId() ||
        opened.connectionId !== driverApi.connectionId() || driverApi.active()?.id !== opened.driverId) return null;
    const row = stored().find(item => item.id === opened.id);
    if (!row || row.revision !== opened.revision || driverStatus(row) !== 'ready') return null;
    return { id: row.id, name: row.name, driverId: row.driverId, revision: row.revision };
  };
  function close() {
    if (opened?.connectionId && opened.connectionId === driverApi.connectionId()) driverApi.close();
    opened = undefined;
    changed();
  }
  return { list, normalize: normalizeCustomJdbcSource, test, save, remove, open, active, close,
    dispose() { close(); disposed = true; } };
}

module.exports = { createCustomJdbcSourceAdapter, normalizeCustomJdbcSource, validSourceJdbcUrl };
