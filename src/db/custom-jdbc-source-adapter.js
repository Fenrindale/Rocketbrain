'use strict';

const { randomUUID, createHash } = require('node:crypto');
const { credentialFreeJdbcUrl } = require('./jdbc-url-credentials');
const { driverDetails } = require('./connection-test-diagnostics');
const { wayErrorOf } = require('./jdbc-safe-error');
const { createConnectionAttempts } = require('./connection-attempts');
const { isOnlyNamed } = require('./engine-sessions');

const storageKey = 'rocketbrain.jdbc.sources.v1';
const maxSources = 32;
const rebindProofLifetime = 5 * 60 * 1000;
const idPattern = /^[a-f0-9-]{36}$/iu;
const hashPattern = /^[a-f0-9]{64}$/u;
const jdbcPattern = /^jdbc:[a-z][a-z0-9_-]{0,63}:/iu;
const fail = message => Object.assign(Error(message), { code: 'ROCKETBRAIN_JDBC_SOURCE' });
const cancelled = () => Object.assign(Error('The JDBC source operation was cancelled.'),
  { code: 'ROCKETBRAIN_JDBC_CANCELLED' });

const badSource = () => fail('Enter a source name, approved driver, credential-free JDBC URL, and user name.');
function validSourceJdbcUrl(value) {
  if (typeof value !== 'string' || !value.length || value.length > 2048 ||
      !jdbcPattern.test(value) || /[\x00-\x1f\x7f{}]/u.test(value)) return false;
  return credentialFreeJdbcUrl(value);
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
      value.driverFingerprint !== undefined && !hashPattern.test(value.driverFingerprint)) throw badSource();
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
  let disposed = false, last;
  const sessions = new Map();
  const closed = driverApi.onDidClose?.(id => sessions.delete(id));
  let pending = Promise.resolve();
  const rebindProofs = new Map();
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
  const proofScope = (profile, sourceRevision, driver) => createHash('sha256')
    .update(JSON.stringify([profile.id || '', profile.name, profile.driverId, profile.jdbcUrl,
      profile.user, profile.driverVersionId || '', profile.driverFingerprint || '',
      sourceRevision, driver.driverVersionId, driver.driverFingerprint])).digest('hex');
  const issueRebindProof = (profile, sourceRevision, driver) => {
    for (const [token, proof] of rebindProofs) if (proof.expires <= Date.now()) rebindProofs.delete(token);
    while (rebindProofs.size >= 8) rebindProofs.delete(rebindProofs.keys().next().value);
    const token = randomUUID();
    rebindProofs.set(token, { scope: proofScope(profile, sourceRevision, driver),
      expires: Date.now() + rebindProofLifetime });
    return token;
  };
  const consumeRebindProof = (token, profile, sourceRevision, driver) => {
    const proof = typeof token === 'string' && rebindProofs.get(token);
    if (typeof token === 'string') rebindProofs.delete(token);
    if (!proof || proof.expires <= Date.now() ||
        proof.scope !== proofScope(profile, sourceRevision, driver)) {
      throw fail('Test this exact data source with the updated approved driver before applying it.');
    }
  };
  const save = ({ profile, expectedRevision, rebindDriver, rebindProof } = {}) => mutate(async () => {
    trusted();
    const normalized = normalizeCustomJdbcSource(profile),
      approved = resolveDriver(normalized, rebindDriver === true);
    // An older version may have saved such a URL. It is still read, but not written again.
    if (!credentialFreeJdbcUrl(normalized.jdbcUrl, true)) throw badSource();
    const rows = stored(), old = normalized.id && rows.find(item => item.id === normalized.id);
    if (old ? old.revision !== expectedRevision : expectedRevision !== undefined && expectedRevision !== null) {
      throw fail('The custom JDBC data source changed. Reopen its settings.');
    }
    if (rebindDriver === true) {
      if (!old || old.driverId !== normalized.driverId) {
        throw fail('Choose the saved data source and its approved driver before rebinding.');
      }
      consumeRebindProof(rebindProof, normalized, old.revision, approved);
    }
    if (!old && rows.length >= maxSources) throw fail('Remove a data source before adding another.');
    if (rows.some(item => item.id !== old?.id && item.name.toLowerCase() === normalized.name.toLowerCase())) {
      throw fail('Choose a unique data source name.');
    }
    const item = { ...normalized, id: old?.id || normalized.id || randomUUID(),
      ...approved, revision: randomUUID() };
    const next = old ? rows.map(row => row.id === old.id ? item : row) : [...rows, item];
    trusted();
    if (rebindDriver === true) {
      const latest = identity(approvedDriver(normalized.driverId));
      if (latest?.driverVersionId !== approved.driverVersionId ||
          latest?.driverFingerprint !== approved.driverFingerprint) {
        throw fail('The approved JDBC driver changed after the test. Test it again.');
      }
    }
    // A connect with the old settings would only end in an error now.
    const isSame = isOnlyNamed(old, item);
    if (old && !isSame) attempts.stop(old.id);
    await state.update(storageKey, { version: 1, sources: next });
    const opened = sessions.get(item.id);
    if (opened && isSame && opened.revision === old.revision) opened.revision = item.revision; else if (opened) close(item.id);
    changed();
    return list().find(row => row.id === item.id);
  });
  const remove = ({ id, expectedRevision } = {}) => mutate(async () => {
    trusted();
    const rows = stored(), row = rows.find(item => item.id === id);
    if (!row || row.revision !== expectedRevision) {
      throw fail('The custom JDBC data source changed. Reopen its settings.');
    }
    attempts.stop(id);
    await state.update(storageKey, { version: 1, sources: rows.filter(item => item.id !== id) });
    if (sessions.has(id)) close(id);
    changed();
    return { removed: true };
  });
  const test = async ({ profile, password, signal, rebindDriver } = {}) => {
    trusted();
    const normalized = normalizeCustomJdbcSource(profile);
    const rebinding = rebindDriver === true;
    const source = rebinding ? stored().find(item => item.id === normalized.id) : null;
    if (rebinding && (!source || source.driverId !== normalized.driverId)) {
      throw fail('Choose the saved data source and its approved driver before rebinding.');
    }
    const before = resolveDriver(normalized, rebinding);
    let result;
    try {
      result = await driverApi.testSaved(normalized.driverId, credentials(normalized, password), { signal, ...(normalized.id && { sourceId: normalized.id }) });
    } catch (error) {
      if (signal?.aborted || error?.code === 'ROCKETBRAIN_JDBC_CANCELLED') throw cancelled();
      if (wayErrorOf(error)) throw wayErrorOf(error);
      const failure = fail('The JDBC source connection test failed. Review the driver, URL, user, and password.');
      failure.connectionDiagnostic = driverDetails(error, error?.serverVersion);
      throw failure;
    }
    trusted();
    const after = resolveDriver(normalized, rebinding);
    if (rebinding && (stored().find(item => item.id === source.id)?.revision !== source.revision ||
        before.driverVersionId !== after.driverVersionId ||
        before.driverFingerprint !== after.driverFingerprint)) {
      throw fail('The data source or approved driver changed during the test. Test it again.');
    }
    return { database: result.connection.catalog || '', serverVersion: result.connection.version,
      product: result.connection.product, objects: result.objects.length,
      ...(rebinding && { rebindProof: issueRebindProof(normalized, source.revision, after) }) };
  };
  // Two sources can use the same driver: Disconnect ends the connect of its own one only.
  const attempts = createConnectionAttempts('the JDBC data source');
  const open = ({ signal, ...request } = {}) => attempts.run(request.id, left => connect({ ...request, signal: signal ? AbortSignal.any([signal, left]) : left }));
  const connect = async ({ id, revision, password, signal, logLevel, onDriverLog }) => {
    trusted();
    const row = stored().find(item => item.id === id);
    if (!row) throw fail('Choose a saved custom JDBC data source.');
    if (revision !== undefined && row.revision !== revision) throw fail('The custom JDBC data source changed. Reopen its settings.');
    resolveDriver(row);
    let catalog;
    try {
      catalog = await driverApi.open(row.driverId, credentials(row, password), { signal, sourceId: id,
        ...(logLevel && { logLevel }), ...(onDriverLog && { onDriverLog }) });
    } catch (error) {
      if (signal?.aborted || error?.code === 'ROCKETBRAIN_JDBC_CANCELLED') throw cancelled();
      if (wayErrorOf(error)) throw wayErrorOf(error);
      const failure = fail('The JDBC source connection failed. Review the driver, URL, user, and password.');
      failure.connectionDiagnostic = driverDetails(error, error?.serverVersion);
      throw failure;
    }
    try {
      trusted();
      resolveDriver(row);
      if (stored().find(item => item.id === row.id)?.revision !== row.revision)
        throw fail('The custom JDBC data source changed. Reopen its settings.');
    } catch (error) {
      driverApi.close(id);
      throw error;
    }
    last = id;
    sessions.set(id, { revision: row.revision, driverId: row.driverId, login: login(id) });
    changed();
    return catalog;
  };
  /** Opens a source as it was saved then, as the adapters of the other engines do: Refresh and changes made from Database Explorer read it again so. */
  const openSaved = async ({ id, revision, password, signal } = {}) => {
    trusted();
    if (!stored().some(item => item.id === id && item.revision === revision))
      throw fail('The custom JDBC data source changed. Reopen its settings.');
    return open({ id, revision, password, signal });
  };
  const selected = () => driverApi.sourceId ? driverApi.sourceId() : last;
  const login = id => driverApi.loginId ? driverApi.loginId(id) : driverApi.connectionId(id);
  const active = (id = selected()) => {
    const opened = sessions.get(id);
    if (disposed || !isTrusted() || !opened?.login ||
        opened.login !== login(id) || driverApi.active(id)?.id !== opened.driverId) return null;
    const row = stored().find(item => item.id === id);
    if (!row || row.revision !== opened.revision || driverStatus(row) !== 'ready') return null;
    return { id: row.id, name: row.name, driverId: row.driverId, revision: row.revision };
  };
  function close(id = selected()) {
    const opened = sessions.get(id);
    attempts.stop(id);
    if (opened?.login && opened.login === login(id)) driverApi.close(id);
    sessions.delete(id);
    changed();
  }
  return { list, normalize: normalizeCustomJdbcSource, test, save, remove, open, openSaved, active, close, stopConnecting: attempts.stop, connectionPending: attempts.pending,
    onDidClose: driverApi.onDidClose, loginId: login,
    dispose() {
      disposed = true;
      attempts.stop();
      closed?.dispose();
      for (const id of sessions.keys()) close(id);
      rebindProofs.clear();
    } };
}

module.exports = { createCustomJdbcSourceAdapter, normalizeCustomJdbcSource, validSourceJdbcUrl };
