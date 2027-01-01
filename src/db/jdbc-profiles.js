'use strict';

const { randomUUID } = require('node:crypto');
const path = require('node:path');
const { examineJdbcDriver, runJdbc, credentials, classpathFingerprint, maxLibraries } = require('./jdbc');
const { postgresqlRoute, postgresJdbcUrl } = require('./postgresql-jdbc');
const { comparePostgreSqlPlans } = require('./postgresql-plan');
const { gridNames, gridCell } = require('./postgresql-grid');
const { credentialFreeJdbcUrl } = require('./jdbc-url-credentials');

const key = 'rocketbrain.jdbc.profiles.v1';
const approvalLifetime = 5 * 60 * 1000;
const gridLifetime = 5 * 60 * 1000;
const maxVersions = 8;
const fail = message => Object.assign(Error(message), { code: 'ROCKETBRAIN_JDBC_PROFILE' });
const validId = value => typeof value === 'string' && /^[a-f0-9-]{36}$/i.test(value);
const validName = value => typeof value === 'string' && value.trim() && value.length <= 80 && !/[\x00-\x1f\x7f]/.test(value);
const validUrlTemplate = (value, isNew = false) => typeof value === 'string' && value.length <= 2048 &&
  (!value || /^jdbc:[a-z][a-z0-9_-]{0,63}:/i.test(value)) && !/[\x00-\x1f\x7f]/.test(value) &&
  credentialFreeJdbcUrl(value, isNew);
const customDriverRevision = item => JSON.stringify([item.name, item.user || '', item.urlTemplate || '',
  item.selectedVersion, item.versions.map(version => [version.id, version.name, version.driverClass,
    version.jar, version.libraries.map(library => library.jar), version.classpathFingerprint])]);

function artifact(value) {
  if (typeof value?.jar !== 'string' || !path.isAbsolute(value.jar) || !/^[a-f0-9]{64}$/.test(value.sha256) ||
      !Number.isInteger(value.size) || value.size < 1 || value.size > 64 * 1024 * 1024) return null;
  return { jar: value.jar, sha256: value.sha256, size: value.size };
}

function version(item) {
  const primary = artifact(item);
  if (!primary || !validId(item.id) || !validName(item.name) || typeof item.driverClass !== 'string' ||
      !Array.isArray(item.libraries) || item.libraries.length > maxLibraries) return null;
  const libraries = item.libraries.map(artifact);
  if (!libraries.every(Boolean)) return null;
  const fingerprint = classpathFingerprint(item.driverClass, [primary, ...libraries]);
  if (item.classpathFingerprint && fingerprint !== item.classpathFingerprint) return null;
  return { ...primary, id: item.id, name: item.name, driverClass: item.driverClass, libraries, classpathFingerprint: fingerprint };
}

function profile(item, legacy) {
  if (!validId(item?.id) || !validName(item.name)) return null;
  if (legacy) {
    const initial = version({ ...item, name: 'Initial driver', libraries: [] });
    return initial && { id: item.id, name: item.name, selectedVersion: initial.id, versions: [initial] };
  }
  if (!Array.isArray(item.versions) || !item.versions.length || item.versions.length > maxVersions) return null;
  const versions = item.versions.map(version);
  if (!versions.every(Boolean) || new Set(versions.map(entry => entry.id)).size !== versions.length ||
      !versions.some(entry => entry.id === item.selectedVersion)) return null;
  const result = { id: item.id, name: item.name, selectedVersion: item.selectedVersion, versions };
  if (item.user !== undefined) {
    if (typeof item.user !== 'string' || item.user.length > 128 || /[\x00-\x1f\x7f]/.test(item.user)) return null;
    result.user = item.user;
  }
  if (item.urlTemplate !== undefined) {
    if (!validUrlTemplate(item.urlTemplate)) return null;
    result.urlTemplate = item.urlTemplate;
  }
  if (item.postgresql !== undefined) {
    try { result.postgresql = postgresqlRoute(item.postgresql); }
    catch { return null; }
    if (versions.some(entry => entry.driverClass !== 'org.postgresql.Driver')) return null;
  }
  if (item.postgresqlGridEditing === true && result.postgresql) result.postgresqlGridEditing = true;
  return result;
}

function selected(item) { return item.versions.find(entry => entry.id === item.selectedVersion); }
function view(item) { return structuredClone({ ...selected(item), ...item }); }
function genericSettings({ name, user, urlTemplate }) {
  if (!validName(name) || typeof user !== 'string' || user.length > 128 ||
      /[\x00-\x1f\x7f]/.test(user) || !validUrlTemplate(urlTemplate, true)) {
    throw fail('Enter a driver name, user, and credential-free JDBC URL template.');
  }
  return { name: name.trim(), user, urlTemplate };
}

function normalizeStoredProfiles(value) {
  if (![1, 2].includes(value?.version) || !Array.isArray(value.profiles) || value.profiles.length > 20) {
    throw Error('The legacy JDBC profile record is invalid.');
  }
  const profiles = value.profiles.map(item => profile(item, value.version === 1));
  const className = /^(?:[A-Za-z_$][A-Za-z0-9_$]*\.)+[A-Za-z_$][A-Za-z0-9_$]*$/u;
  if (profiles.some(item => !item || item.versions.some(version =>
    version.driverClass.length > 256 || !className.test(version.driverClass)))) {
    throw Error('The legacy JDBC profile record contains an invalid source.');
  }
  return { version: 2, profiles };
}

/**
 * `read` answers what Database Explorer asks about the open connection: runJdbc, or the process of its consoles.
 * `isShared(credential, profile)` says that a process of consoles answers, which reads several tables at a time.
 * `routed(sourceId, credential)` adds the way of a source to its server (source-network.js), and `approveServer(source)` asks once whether a connection to
 * another computer may be one that others can read, or that does not check who answers.
 */
function createJdbcProfiles({ state, isTrusted, getJavaHome, read = runJdbc, isShared = () => false, scopeOf = () => undefined, routed = (_id, credential) => credential,
  approveServer = async () => true }) {
  const approvals = new Map();
  // Two saved sources may use the same approved driver. The source, not the
  // driver or the catalog name, owns its credentials and reviewed operations.
  const sessions = new Map(), opening = new Map(), closed = new Set();
  const describing = new Set(), operations = new Map();
  let latest, nextTurn = 0, disposed = false;
  function trusted() {
    if (disposed || !isTrusted()) throw fail('Trust the workspace before using custom JDBC profiles.');
  }
  function profiles() {
    const saved = state.get(key);
    return [1, 2].includes(saved?.version) && Array.isArray(saved.profiles) && saved.profiles.length <= 20 ?
      saved.profiles.map(item => profile(item, saved.version === 1)).filter(Boolean) : [];
  }
  const persist = items => state.update(key, { version: 2, profiles: items });
  function endSession(sourceId) {
    if (sourceId === undefined) return;
    operations.get(sourceId)?.abort();
    for (const controller of describing) if (controller.sourceId === sourceId) controller.abort();
    void sessions.get(sourceId)?.leave?.().catch(() => {});
    const removed = sessions.delete(sourceId);
    if (latest === sourceId) {
      latest = undefined;
      for (const [id, entry] of sessions) if (!latest || entry.turn > sessions.get(latest).turn) latest = id;
    }
    if (removed) for (const notify of closed) notify(sourceId);
  }
  function close(sourceId = latest) {
    opening.get(sourceId)?.controller.abort();
    endSession(sourceId);
  }
  function invalidate(driverId) {
    for (const [id, session] of sessions) if (session.profile.id === driverId) close(id);
    for (const attempt of opening.values()) if (attempt.driverId === driverId) attempt.controller.abort();
  }
  async function allowed(id, { name, postgresql }) {
    if (postgresql && !await approveServer({ id, name, ...postgresql })) throw fail('The connection to the PostgreSQL server was not allowed. Change its settings on the SSH/SSL page.');
    trusted();
  }
  async function run(action, signal, sourceId) {
    trusted();
    if (operations.has(sourceId)) throw fail('Finish the current JDBC operation first.');
    const controller = new AbortController();
    operations.set(sourceId, controller);
    const cancel = () => controller.abort();
    signal?.addEventListener('abort', cancel, { once: true });
    if (signal?.aborted) cancel();
    try {
      const value = await action(controller.signal);
      trusted();
      if (controller.signal.aborted) throw fail('The JDBC operation was cancelled.');
      return value;
    } finally { operations.delete(sourceId); signal?.removeEventListener('abort', cancel); }
  }
  /** The same for one of several readings of the open connection that keep nobody waiting. */
  async function aside(action, signal, sourceId) {
    trusted();
    const controller = new AbortController(), cancel = () => controller.abort();
    controller.sourceId = sourceId;
    describing.add(controller);
    signal?.addEventListener('abort', cancel, { once: true });
    if (signal?.aborted) cancel();
    try {
      const value = await action(controller.signal);
      trusted();
      if (controller.signal.aborted) throw fail('The JDBC operation was cancelled.');
      return value;
    } finally { describing.delete(controller); signal?.removeEventListener('abort', cancel); }
  }
  function matches(saved, profile) {
    return saved && saved.selectedVersion === profile.selectedVersion && selected(saved).classpathFingerprint === profile.classpathFingerprint &&
      saved.postgresqlGridEditing === profile.postgresqlGridEditing && saved.user === profile.user &&
      JSON.stringify(saved.postgresql) === JSON.stringify(profile.postgresql);
  }
  function current(sourceId = latest) {
    const active = sessions.get(sourceId);
    if (!active) throw fail('Open a saved JDBC connection first.');
    const saved = profiles().find(item => item.id === active.profile.id);
    if (!matches(saved, active.profile)) {
      invalidate(active.profile.id);
      throw fail('The approved JDBC version changed. Reopen the saved profile.');
    }
    return active;
  }
  function prepare(target, { name, jar, driverClass, libraries, postgresql, postgresqlGridEditing, user,
    urlTemplate }, signal) {
    return run(async cancellation => {
      if (!validName(name)) throw fail('Enter a JDBC profile or version name up to 80 characters.');
      if (user !== undefined && (typeof user !== 'string' || user.length > 128 || /[\x00-\x1f\x7f]/.test(user))) {
        throw fail('Enter a JDBC user name without control characters.');
      }
      if (urlTemplate !== undefined && !validUrlTemplate(urlTemplate, true)) {
        throw fail('Enter a JDBC URL template without embedded credentials or control characters.');
      }
      const current = target && profiles().find(item => item.id === target);
      if (target && !current) throw fail('Select a current approved JDBC profile.');
      const route = target ? current.postgresql : postgresql === undefined ? undefined : postgresqlRoute(postgresql);
      if (route && driverClass !== 'org.postgresql.Driver') throw fail('Use the official PostgreSQL JDBC driver class for this profile.');
      const gridEditing = target ? current.postgresqlGridEditing === true : postgresqlGridEditing === true;
      if (gridEditing && !route) throw fail('Reviewed grid editing requires an explicitly approved PostgreSQL profile.');
      const data = await examineJdbcDriver(jar, driverClass, cancellation, libraries);
      trusted();
      if (cancellation.aborted) throw fail('The JDBC operation was cancelled.');
      const id = randomUUID(), proposal = { id, name: name.trim(), ...data };
      for (const [saved, value] of approvals) if (value.expires <= Date.now()) approvals.delete(saved);
      while (approvals.size >= 8) approvals.delete(approvals.keys().next().value);
      approvals.set(id, { expires: Date.now() + approvalLifetime, target, proposal, route, gridEditing,
        user: target ? current.user : user, urlTemplate: target ? current.urlTemplate : urlTemplate });
      return structuredClone({ ...proposal, ...(route && { postgresql: route }), ...(gridEditing && { postgresqlGridEditing: true }) });
    }, signal);
  }

  function approval(id, approved, versionOnly) {
    const value = approvals.get(id);
    if (approved !== true || !value || value.expires <= Date.now() || Boolean(value.target) !== versionOnly) {
      throw fail('Review this JDBC driver again and explicitly approve its exact JARs.');
    }
    return value;
  }

  function retainPlan({ captures }, plan) {
    const capture = { ...plan, id: randomUUID(), capturedAt: new Date().toISOString() };
    if (captures.size >= 8) captures.delete(captures.keys().next().value);
    captures.set(capture.id, capture);
    return capture;
  }

  async function capturePlan(connection, operation, sql, cancellation, planApproval) {
    const { profile, credential } = connection;
    const plan = await runJdbc({ javaHome: getJavaHome(), profile, credential, operation, sql, signal: cancellation, planApproval });
    trusted();
    if (cancellation.aborted || current(connection.sourceId) !== connection) throw fail('The PostgreSQL plan capture was cancelled.');
    return retainPlan(connection, plan);
  }

  return {
    list() { trusted(); return profiles().map(view); },
    prepare(draft, { signal } = {}) { return prepare(null, draft, signal); },
    prepareVersion(profileId, draft, { signal } = {}) {
      if (!validId(profileId)) return Promise.reject(fail('Select a current approved JDBC profile.'));
      return prepare(profileId, draft, signal);
    },
    testPrepared(id, input, approved, { signal } = {}) {
      return run(async cancellation => {
        const { proposal, route, target } = approval(id, approved, Boolean(approvals.get(id)?.target));
        // `sourceId`: the data source the window shows, which may not be saved yet.
        const sourceId = input?.sourceId ?? id;
        await allowed(sourceId, { name: proposal.name, postgresql: route });
        const credential = routed(sourceId, credentials({ user: input?.user, password: input?.password,
          url: route ? postgresJdbcUrl(route) : input?.url }));
        return runJdbc({ javaHome: getJavaHome(), profile: { ...proposal, ...(route && { postgresql: route }) },
          credential, operation: 'catalog', signal: cancellation });
      }, signal);
    },
    save(id, approved) {
      return run(async () => {
        const { proposal, route, gridEditing, user, urlTemplate } = approval(id, approved, false), catalog = profiles();
        if (catalog.length >= 20) throw fail('Remove a JDBC profile before adding another.');
        if (catalog.some(item => item.name.toLowerCase() === proposal.name.toLowerCase())) throw fail('Choose a unique JDBC profile name.');
        const item = { id: proposal.id, name: proposal.name, selectedVersion: proposal.id,
          versions: [{ ...proposal, name: 'Initial driver' }], ...(route && { postgresql: route }),
          ...(user !== undefined && { user }),
          ...(urlTemplate !== undefined && { urlTemplate }),
          ...(gridEditing && { postgresqlGridEditing: true }) };
        await persist([...catalog, item]);
        approvals.delete(id);
        return view(item);
      });
    },
    updatePostgreSql(id, { name, user, postgresql, expectedRevision }) {
      return run(async () => {
        const catalog = profiles(), item = catalog.find(entry => entry.id === id && entry.postgresql);
        if (!item) throw fail('Choose a current PostgreSQL profile.');
        const revision = JSON.stringify([item.name, item.user || '', item.postgresql, item.selectedVersion]);
        if (expectedRevision !== revision) throw fail('The PostgreSQL profile changed. Reopen the dialog.');
        if (!validName(name) || typeof user !== 'string' || user.length > 128 || /[\x00-\x1f\x7f]/.test(user)) {
          throw fail('Enter a valid PostgreSQL profile and user name.');
        }
        if (catalog.some(entry => entry.id !== id && entry.name.toLowerCase() === name.trim().toLowerCase())) {
          throw fail('Choose a unique JDBC profile name.');
        }
        const route = postgresqlRoute(postgresql), isSame = (item.user || '') === user && JSON.stringify(item.postgresql) === JSON.stringify(route);
        item.name = name.trim(); item.user = user; item.postgresql = route;
        await persist(catalog);
        // The connection goes on under another name, and ends where it would be another one now.
        if (!isSame) invalidate(id);
        else for (const session of sessions.values()) if (session.profile.id === id) session.profile = { ...session.profile, name: item.name, user };
        return view(item);
      });
    },
    updateGeneric(id, settings, expectedRevision, selectedVersion) {
      return run(async () => {
        const catalog = profiles(), item = catalog.find(entry => entry.id === id && !entry.postgresql);
        if (!item || customDriverRevision(item) !== expectedRevision) {
          throw fail('The custom JDBC driver changed. Reopen its settings.');
        }
        if (selectedVersion !== undefined &&
            !item.versions.some(entry => entry.id === selectedVersion)) {
          throw fail('Choose an approved JDBC driver version.');
        }
        const normalized = genericSettings(settings);
        if (catalog.some(entry => entry.id !== id && entry.name.toLowerCase() === normalized.name.toLowerCase())) {
          throw fail('Choose a unique JDBC driver name.');
        }
        Object.assign(item, normalized);
        if (selectedVersion !== undefined) item.selectedVersion = selectedVersion;
        await persist(catalog);
        invalidate(id);
        return view(item);
      });
    },
    replaceGeneric(id, approved, settings, expectedRevision) {
      return run(async () => {
        const { target, proposal } = approval(id, approved, true), catalog = profiles();
        const item = catalog.find(entry => entry.id === target && !entry.postgresql);
        if (!item || customDriverRevision(item) !== expectedRevision) {
          throw fail('The custom JDBC driver changed. Reopen its settings.');
        }
        const normalized = genericSettings(settings);
        if (catalog.some(entry => entry.id !== target && entry.name.toLowerCase() === normalized.name.toLowerCase())) {
          throw fail('Choose a unique JDBC driver name.');
        }
        if (item.versions.length >= maxVersions || item.versions.some(entry =>
          entry.classpathFingerprint === proposal.classpathFingerprint)) {
          throw fail('Choose a distinct JDBC classpath with room for another version.');
        }
        Object.assign(item, normalized);
        item.versions.push(proposal);
        item.selectedVersion = proposal.id;
        await persist(catalog);
        approvals.delete(id);
        invalidate(target);
        return view(item);
      });
    },
    saveVersion(id, approved) {
      return run(async () => {
        const { target, proposal } = approval(id, approved, true), catalog = profiles();
        const item = catalog.find(entry => entry.id === target);
        if (!item || item.versions.length >= maxVersions) throw fail('Select an existing JDBC profile with room for another version.');
        if (item.versions.some(entry => entry.name.toLowerCase() === proposal.name.toLowerCase() ||
            entry.classpathFingerprint === proposal.classpathFingerprint)) throw fail('Choose a distinct JDBC version name and classpath.');
        item.versions.push(proposal);
        await persist(catalog);
        approvals.delete(id);
        return view(item);
      });
    },
    selectVersion(id, versionId) {
      return run(async () => {
        const catalog = profiles(), item = catalog.find(entry => entry.id === id);
        if (!item?.versions.some(entry => entry.id === versionId)) throw fail('Choose an approved JDBC driver version.');
        if (item.selectedVersion === versionId) return view(item);
        item.selectedVersion = versionId;
        await persist(catalog);
        invalidate(id);
        return view(item);
      });
    },
    removeVersion(id, versionId) {
      return run(async () => {
        const catalog = profiles(), item = catalog.find(entry => entry.id === id);
        if (!item?.versions.some(entry => entry.id === versionId) || item.selectedVersion === versionId) {
          throw fail('Select a different JDBC version before removing this approval.');
        }
        item.versions = item.versions.filter(entry => entry.id !== versionId);
        await persist(catalog);
        return view(item);
      });
    },
    remove(id) {
      return run(async () => {
        await persist(profiles().filter(item => item.id !== id));
        invalidate(id);
      });
    },
    removeGeneric(id, expectedRevision) {
      return run(async () => {
        const catalog = profiles(), item = catalog.find(entry => entry.id === id && !entry.postgresql);
        if (!item || customDriverRevision(item) !== expectedRevision) {
          throw fail('The custom JDBC driver changed. Reopen its settings.');
        }
        await persist(catalog.filter(entry => entry.id !== id));
        invalidate(id);
      });
    },
    testSaved(id, input, { signal, sourceId } = {}) {
      return run(async cancellation => {
        const item = profiles().find(entry => entry.id === id && !entry.postgresql);
        if (!item) throw fail('Select a current approved custom JDBC driver.');
        const credential = routed(sourceId, credentials(input));
        return read({ javaHome: getJavaHome(), profile: view(item), credential,
          operation: 'catalog', signal: cancellation, own: true });
      }, signal);
    },
    testApprovedVersion(id, versionId, input, { expectedRevision, signal } = {}) {
      return run(async cancellation => {
        const item = profiles().find(entry => entry.id === id && !entry.postgresql);
        if (!item || customDriverRevision(item) !== expectedRevision) {
          throw fail('The custom JDBC driver changed. Reopen its settings.');
        }
        if (!item.versions.some(entry => entry.id === versionId)) {
          throw fail('Choose an approved JDBC driver version.');
        }
        const credential = credentials(input);
        return read({ javaHome: getJavaHome(), profile: view({ ...item, selectedVersion: versionId }),
          credential, operation: 'catalog', signal: cancellation, own: true });
      }, signal);
    },
    async open(id, input, { signal, logLevel, onDriverLog, sourceId = id, expectedProfile } = {}) {
      trusted();
      const saved = profiles(), item = saved.find(candidate => candidate.id === id);
      if (!item || !validId(sourceId) || sourceId !== id && (item.postgresql || saved.some(row => row.id === sourceId)))
        throw fail('Select a current approved JDBC profile.');
      if (expectedProfile && (expectedProfile.id !== id || !matches(item, expectedProfile)))
        throw fail('The JDBC profile changed while connecting. Reopen the saved profile.');
      const profile = view(item);
      const credential = routed(sourceId, credentials(profile.postgresql ? { ...input, url: postgresJdbcUrl(profile.postgresql) } : input));
      if (opening.has(sourceId)) throw fail('Finish the current JDBC operation first.');
      const turn = ++nextTurn;
      const controller = new AbortController(), cancellation = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
      opening.set(sourceId, { driverId: id, controller });
      let leave;
      try {
        await allowed(sourceId, profile);
        cancellation.throwIfAborted();
        // The tunnel stays open for as long as the source is connected.
        if (credential.via?.isTunnel) leave = await credential.via.hold({ signal: cancellation });
        // Only a process of its own can write a driver log.
        const catalog = await (logLevel ? runJdbc : read)({ javaHome: getJavaHome(), profile, credential, operation: 'catalog',
          scope: scopeOf(sourceId), signal: cancellation, logLevel, onDriverLog });
        trusted();
        if (cancellation.aborted) throw fail('The JDBC operation was cancelled.');
        if (!matches(profiles().find(row => row.id === id), profile)) throw fail('The approved JDBC version changed. Reopen the saved profile.');
        endSession(sourceId);
        sessions.set(sourceId, { sourceId, turn, profile, credential, catalog, connectionId: randomUUID(), loadedAt: new Date().toISOString(),
          captures: new Map(), planReviews: new Map(), grids: new Map(), edits: new Map(), ...(leave && { leave }) });
        leave = undefined;
        if (!latest || turn > sessions.get(latest).turn) latest = sourceId;
        return structuredClone(catalog);
      } finally { opening.delete(sourceId); await leave?.(); }
    },
    active(sourceId = latest) {
      const active = sessions.get(sourceId);
      return active && isTrusted() ? { id: active.profile.id, name: active.profile.name } : null;
    },
    sourceId() { return isTrusted() ? latest : undefined; },
    // Re-reading a list gives its numbered objects a new connectionId. The
    // login that owns it stays the same until close or another explicit open.
    loginId(sourceId) { return isTrusted() ? sessions.get(sourceId)?.turn : undefined; },
    onDidClose(notify) { closed.add(notify); return { dispose: () => closed.delete(notify) }; },
    connectionId(sourceId = latest) { return isTrusted() ? sessions.get(sourceId)?.connectionId ?? null : null; },
    loadedAt(sourceId = latest) { return isTrusted() ? sessions.get(sourceId)?.loadedAt : undefined; },
    /** The approved driver and the credentials of the open connection, for the consoles of this source. */
    consoleRoute(sourceId) {
      trusted();
      const { profile, credential, catalog } = current(sourceId);
      return { profile, credential: { ...credential }, database: catalog.connection.schema || catalog.connection.catalog || '' };
    },
    catalog(sourceId) { trusted(); return structuredClone(current(sourceId).catalog); },
    async refreshCatalog(sourceId, connectionId, cancel) {
      const opened = current(sourceId);
      if (opened.connectionId !== connectionId) return;
      const { profile, credential } = opened;
      const catalog = await aside(signal => read({ javaHome: getJavaHome(), profile, credential, operation: 'catalog', scope: scopeOf(sourceId), signal }), cancel, sourceId);
      if (sessions.get(sourceId) !== opened || opened.connectionId !== connectionId || current(sourceId) !== opened) return;
      const next = { ...opened, catalog, loadedAt: new Date().toISOString(), connectionId: randomUUID(),
        grids: new Map(), edits: new Map(), planReviews: new Map() };
      sessions.set(sourceId, next);
      return next.connectionId;
    },
    /** Whether the open connection reads tables beside each other. */
    describesAside(sourceId = latest) {
      const active = sessions.get(sourceId);
      return Boolean(isTrusted() && active && isShared(active.credential, active.profile));
    },
    describe(index, { signal, sourceId = latest } = {}) {
      return aside(async cancellation => {
        const { profile, credential, catalog } = current(sourceId);
        const table = Number.isInteger(index) && catalog.objects[index];
        if (!table) throw fail('Select a table or view from the active JDBC catalog.');
        return read({ javaHome: getJavaHome(), profile, credential, operation: 'describe', object: table, signal: cancellation });
      }, signal, sourceId);
    },
    query(sql, { maxRows, signal, sourceId = latest } = {}) {
      return run(cancellation => {
        const { profile, credential } = current(sourceId);
        return read({ javaHome: getJavaHome(), profile, credential, operation: 'query', sql, maxRows, signal: cancellation });
      }, signal, sourceId);
    },
    supportsPostgreSqlPlans(sourceId = latest) { return Boolean(isTrusted() && sessions.get(sourceId)?.profile.postgresql); },
    supportsPostgreSqlMeasurements(sourceId = latest) {
      const active = sessions.get(sourceId);
      return Boolean(isTrusted() && active?.profile.postgresql && Number(/^\d+/u.exec(active.catalog.connection.version)?.[0]) >= 17);
    },
    estimatePostgreSqlPlan(sql, { signal, sourceId = latest } = {}) {
      return run(async cancellation => structuredClone(await capturePlan(current(sourceId), 'plan', sql, cancellation)), signal, sourceId);
    },
    reviewPostgreSqlMeasurement(sql, { signal, sourceId = latest } = {}) {
      return run(async cancellation => {
        const connection = current(sourceId), { planReviews } = connection;
        if (!this.supportsPostgreSqlMeasurements(sourceId)) throw fail('Choose an approved PostgreSQL 17 or newer profile for measurement.');
        const estimate = await capturePlan(connection, 'plan-review', sql, cancellation);
        const review = { id: randomUUID(), expiresAt: Date.now() + 120000, estimate };
        while (planReviews.size >= 4) planReviews.delete(planReviews.keys().next().value);
        planReviews.set(review.id, { connection, sql, review });
        return structuredClone(review);
      }, signal, sourceId);
    },
    discardPostgreSqlMeasurement(id) { for (const session of sessions.values()) session.planReviews.delete(id); },
    measurePostgreSqlPlan(id, approved, { signal, sourceId = latest } = {}) {
      return run(async cancellation => {
        const connection = current(sourceId), { planReviews } = connection, saved = planReviews.get(id);
        if (approved !== true || !saved || saved.connection !== connection || saved.review.expiresAt <= Date.now()) {
          throw fail('Review this exact PostgreSQL SELECT and explicitly approve its measurement.');
        }
        if (cancellation.aborted) throw fail('The PostgreSQL plan measurement was cancelled.');
        planReviews.delete(id);
        return structuredClone(await capturePlan(connection, 'plan-measure', saved.sql, cancellation, saved.review.estimate));
      }, signal, sourceId);
    },
    postgreSqlPlanCaptures(sourceId) {
      trusted();
      const { captures } = current(sourceId);
      return [...captures.values()].map(({ id, canonicalSql, capturedAt, table, measured }) => ({ id, canonicalSql, capturedAt, table, measured }));
    },
    postgreSqlPlanCapture(id, sourceId) {
      trusted();
      const { captures } = current(sourceId);
      const capture = captures.get(id);
      if (!capture) throw fail('Choose a PostgreSQL plan from the active connection.');
      return structuredClone(capture);
    },
    comparePostgreSqlPlans(left, right, sourceId) {
      if (left === right) throw fail('Choose two different PostgreSQL plans.');
      return comparePostgreSqlPlans(this.postgreSqlPlanCapture(left, sourceId), this.postgreSqlPlanCapture(right, sourceId));
    },
    supportsPostgreSqlGrid(sourceId = latest) { return Boolean(isTrusted() && sessions.get(sourceId)?.profile.postgresqlGridEditing); },
    previewPostgreSqlGrid(table, { signal, sourceId = latest } = {}) {
      return run(async cancellation => {
        const connection = current(sourceId), { profile, credential, catalog, grids } = connection;
        gridNames(profile, table);
        if (!catalog.objects.some(item => item.schema === profile.postgresql.schema && item.name === table &&
            ['TABLE', 'BASE TABLE'].includes(item.kind))) throw fail('Choose an observed table from the approved PostgreSQL catalog.');
        const preview = await runJdbc({ javaHome: getJavaHome(), profile, credential, operation: 'grid-read', grid: { table }, signal: cancellation });
        trusted();
        if (cancellation.aborted || current(sourceId) !== connection) throw fail('The PostgreSQL preview was cancelled.');
        const result = { ...preview, id: randomUUID(), table, database: profile.postgresql.database, schema: profile.postgresql.schema };
        if (grids.size >= 4) grids.delete(grids.keys().next().value);
        grids.set(result.id, { result, expires: Date.now() + gridLifetime });
        return structuredClone(result);
      }, signal, sourceId);
    },
    preparePostgreSqlGridEdit(gridId, rowIndex, fieldIndex, value, sourceId = latest) {
      trusted();
      const { profile, grids, edits } = current(sourceId);
      const entry = grids.get(gridId);
      if (!entry || entry.expires <= Date.now()) throw fail('Reload the PostgreSQL grid before reviewing a cell change.');
      const grid = entry.result, row = grid.rows[rowIndex], column = grid.columns[fieldIndex];
      gridNames(profile, grid.table);
      if (!row || !column || fieldIndex === 0 || !Number.isInteger(rowIndex) || !Number.isInteger(fieldIndex)) {
        throw fail('Choose an observed non-key cell and reload the grid if needed.');
      }
      const original = gridCell(row.values[fieldIndex], column), replacement = gridCell(value, column);
      if (original === replacement) throw fail('Enter a changed PostgreSQL value.');
      const edit = { id: randomUUID(), gridId, table: grid.table, schema: grid.schema, database: grid.database, relation: grid.relation,
        rowVersion: row.version, identity: { column: grid.columns[0].name, type: grid.columns[0].type,
          number: grid.columns[0].number, value: row.values[0] },
        column, original, replacement };
      while (edits.size >= 8) edits.delete(edits.keys().next().value);
      edits.set(edit.id, { edit, expires: Date.now() + 120000 });
      return structuredClone(edit);
    },
    applyPostgreSqlGridEdit(id, approved, { signal, sourceId = latest } = {}) {
      let dispatched = false;
      return run(async cancellation => {
        const { profile, credential, grids, edits } = current(sourceId), record = edits.get(id);
        const preview = record && grids.get(record.edit.gridId);
        if (approved !== true || !preview || preview.expires <= Date.now() || record.expires <= Date.now()) {
          throw fail('Review this PostgreSQL cell edit again before applying it.');
        }
        gridNames(profile, record.edit.table);
        if (cancellation.aborted) throw fail('The PostgreSQL edit was cancelled.');
        edits.delete(id);
        grids.delete(record.edit.gridId);
        dispatched = true;
        return runJdbc({ javaHome: getJavaHome(), profile, credential, operation: 'grid-update', grid: record.edit, signal: cancellation });
      }, signal, sourceId).catch(cause => {
        if (!dispatched || ['ROCKETBRAIN_JDBC_GRID_STALE', 'ROCKETBRAIN_JDBC_GRID_SCOPE', 'ROCKETBRAIN_JDBC_JAR'].includes(cause.code)) throw cause;
        throw fail(cause.message + ' Reload the row to confirm the result of this edit before submitting another.');
      });
    },
    close,
    dispose() {
      disposed = true;
      for (const controller of operations.values()) controller.abort();
      for (const { controller } of opening.values()) controller.abort();
      for (const id of sessions.keys()) endSession(id);
      closed.clear();
      approvals.clear();
    }
  };
}

module.exports = { createJdbcProfiles, normalizeStoredProfiles, customDriverRevision, validUrlTemplate };
