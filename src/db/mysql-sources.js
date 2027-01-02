'use strict';

// The MySQL and MariaDB data sources of the window: one record for each, with its tree connection, what was read of it and why it failed. The
// source in front is the one `state` of the database workbench shows; every other one is asked for by its id. A source that is not known is an
// error and never the one in front: a statement that reaches another server than the one the user sees is the worst that can happen here.

const { serverOf } = require('./catalog-origin');
const { connectionProfile } = require('./connection-security');
const { transportLabel } = require('./local-transport');
const { contextOf } = require('./object-source');
const { tableLayoutConnectionKey } = require('./result-layouts');
const { createSourceContents, targetOf } = require('./source-contents');
const { readServerObjects } = require('./server-objects');
const { roleOf } = require('./introspection-levels');
const { failureOf } = require('./source-failure');

// The fields of `state` that belong to the source in front.
const FIELDS = ['db', 'schema', 'metadata', 'profile', 'tableLayoutConnection', 'label', 'mysql', 'epoch', 'offlineMetadata'];
// Those the workbench may write. The others change with the connection only.
const WRITABLE = ['schema', 'metadata', 'label', 'offlineMetadata'];
// So long do callers in the background get the last failure instead of another attempt.
const KEPT_ERROR_MS = 60_000;
const MAX_NAMES = 4000, MAX_CHOSEN = require('./catalog-refresh').limits.selected, READING = 'metadata-refresh';
// After these the server does not answer. A question that took too long says nothing about the next one.
const NO_SERVER = ['refused', 'not-found', 'no-answer', 'login', 'certificate', 'ssh', 'cancelled'], isAway = ({ kind, code }) => NO_SERVER.includes(kind) && code !== 'ROCKETBRAIN_TIMEOUT';
// The server did not let the source in. After any other failure it may still answer, though the schema could not be read.
const isKeptOut = failure => isAway(failure) || ['schema', 'setup'].includes(failure.kind);
// Nothing more can be read over the connection.
const endsReading = failure => isAway(failure) || failure.kind === 'lost';
const LAST_KNOWN = 'The schema could not be read again. These are its last known objects.';

const DISCONNECTED = 'The data source was disconnected while it was read.', WITHDRAWN = 'This data source was disconnected before its connection was ready.';
const CHANGED = 'The database changed while connecting. Connect again.', BUSY = 'Wait for the current database operation first.', NOT_READ = 'The read was cancelled.', TAKEN = 'Another data source is connected. Connect this one to use it.',
  ALL_TAKEN = 'As many data sources are connected as can be at once. Connect this one to use it.',
  MOVED = 'The settings of this data source were changed after it was connected. Refresh it in Database Explorer first.';

const idOf = id => String(id).toLowerCase(), isName = value => typeof value === 'string' && value !== '';
const failed = (code, text) => Object.assign(Error(text), { code });
const inTheWay = text => failed('ROCKETBRAIN_CONNECTION_CONTEXT', text), cancelled = text => failed('ROCKETBRAIN_CANCELLED', text);
const objectsOf = catalog => [...catalog.tables, ...catalog.views];
const byDefault = { offline: () => ({ db: { schema: async () => [], dispose: async () => {} }, label: 'No data source' }), isTrusted: () => true, sessionsOf: () => [],
  mayClose: async () => {}, closeSessions: async () => 0, close: db => db.dispose() };

/**
 * state: the state object of the database workbench. The nine FIELDS of it become accessors of the source in front.
 * contents: the store of db/source-contents.js; without one everything is kept in memory.
 * profiles: { list() => [{ id, profile, revision }], connect(id, { quiet, signal }), withdraw?(id) }. connect asks for what is missing and ends in attach(config);
 *   it resolves with false when the user cancelled. With `quiet` it never asks: where the password is not known it resolves with false and sends nothing.
 *   Both are asked at each call, so the managers may be made later.
 * openService(config, { sharedSessionId }) => MysqlService. shownStore: { get(id), set(id, names) }, the schemas a source shows.
 * maxConnected: so many sources have a tree connection at once. One more takes the place of the one that was connected first. With 1 each takes that of the one before.
 * workbench: what only the workbench knows, all of it optional:
 *   offline() => { db, label }          for the time without a source in front
 *   isTrusted()                         nothing is read or connected before
 *   assertFree(record, reason)          throws while something runs that ends when the connection of this record closes; a record without an id is the offline one
 *   mayClose(record, { reason, next })  asks the user where work would be lost, and throws to keep the connection. reason: 'replaced' or 'detached'
 *   sessionsOf(id) => [{ id, db, kind: 'console'|'table', name, connected, connectionId, inTransaction, outcomeUnknown, needsReconnect, busy, editors }]
 *   closeSessions(id) => count          closes the consoles and data tabs of a source that have a connection of their own
 *   close(db, record)                   closes a tree connection. What belongs to it is dropped before the first await
 */
function createMysqlSources({ state, contents, profiles = { list: () => [] }, openService, shownStore, levelStore, now = Date.now, log = () => {}, maxConnected = 1, workbench: given = {} }) {
  const workbench = { ...byDefault, assertFree() { if (state.running.size || state.connecting.size) throw inTheWay(BUSY); }, ...given };
  const records = new Map(), listeners = new Set(), chosen = new Map(), isOwnStore = !contents;
  contents ??= createSourceContents({ now, log });
  let epoch = state.epoch ?? 0, unsaved = 0, services = 0, asked = 0, inFront, isDisposed = false;
  // The number of the wish that brought the source in front there. One that was asked for before that comes too late for the front.
  let frontWish = 0;
  // Catalogs with an object or more that could not be read again. No refresh of single objects builds on them.
  const lastKnown = new WeakSet();
  // When the read of a whole schema began, by its catalog. One that got some of its objects anew keeps that time: the others are as old as before.
  const readStarted = new WeakMap(), readEpoch = new WeakMap(), readVersion = new WeakMap();
  const versionOf = record => workbench.schemaVersion?.(record.id) ?? 0;

  /** A number that no connection and no console of this window had before. */
  const nextEpoch = () => ++epoch;
  const offlineRecord = ({ db, label }, more) => ({ id: undefined, db, label, schema: [], metadata: null, connectedProfile: null, tableLayoutConnection: undefined, mysql: false,
    offlineMetadata: undefined, epoch, fingerprints: new Map(), work: new Set(), ...more });
  // What `state` shows while no source is in front. Its database is closed when a source comes to the front, and made anew afterwards.
  let offline = offlineRecord(state, { schema: state.schema ?? [], metadata: state.metadata ?? null });
  const base = () => inFront ?? offline;

  /** `state`, or an object behind it, shows the fields of a record. A new epoch is always one that was not used before, whatever is written. */
  function show(target, recordNow) {
    for (const field of FIELDS) {
      const own = field === 'profile' ? 'connectedProfile' : field, write = field === 'epoch' ? () => { recordNow().epoch = nextEpoch(); } : value => { recordNow()[own] = value; };
      Object.defineProperty(target, field, { configurable: true, enumerable: true, get: () => recordNow()[own], set: field === 'epoch' || WRITABLE.includes(field) ? write : undefined });
    }
    return target;
  }
  show(state, base);

  // Who waits for something of the sources looks again after each change.
  let news = Promise.withResolvers();
  function changed() { const { resolve } = news; news = Promise.withResolvers(); resolve(); }
  function tell(record, kind, more) {
    changed();
    for (const listener of [...listeners]) try { listener({ sourceId: record.id, kind, schema: undefined, from: undefined, ...more }); } catch (error) { log(`A listener of the data sources failed (${error?.name}).`); }
  }
  const watching = contents.onDidChange(({ sourceId, schema, from }) => {
    const record = records.get(idOf(sourceId)); if (!record) return;
    // An answer that is not true any more, or was for a source that was forgotten since. A look that is under way brings such events itself.
    if (record.kept?.value === false || schema === undefined && from === 'read') record.kept = undefined;
    tell(record, 'contents', { schema, from });
  });

  // --- the records ---

  function takeProfile(record, row) {
    const { profile, revision } = row ?? {}, own = record.connectedProfile;
    // Another name leads to no other server: the connection has it at once, and the profile it was made with stays otherwise as it was.
    if (own && isName(profile?.name) && profile.name !== own.name) {
      Object.assign(record, { connectedProfile: { ...own, name: profile.name }, label: `${profile.name} · ${record.database}` }); queueMicrotask(() => tell(record, 'state'));
    }
    if (record.revision !== revision) { record.error = undefined; record.refusedLogin = undefined; }
    if (record.revision === revision && (record.profile === profile || revision !== undefined && profile)) { record.profile = profile; return record; }
    return Object.assign(record, { profile, revision, target: targetOf(profile), key: tableLayoutConnectionKey(undefined, profile) ?? `source:${record.id}` });
  }
  // connectedProfile, place, database and savedKey (the key it had) belong to the connection: the profile may have been changed since. jobs: the reads that are under
  // way or wait. refusedLogin: the failure after which nobody but the user tries the password again. stale: attempts that were ended and are not over.
  const makeRecord = (id, row) => takeProfile({ id, profile: undefined, revision: undefined, target: undefined, key: `source:${id}`, epoch: undefined, db: undefined, metadata: null, schema: [], label: undefined,
    mysql: false, offlineMetadata: undefined, tableLayoutConnection: undefined, connectedProfile: null, place: undefined, database: undefined, savedKey: undefined, fingerprints: new Map(), work: new Set(), jobs: [],
    connecting: undefined, reading: undefined, closing: false, error: undefined, refusedLogin: undefined, stale: 0, kept: undefined, serverObjects: undefined }, row);
  const rowOf = id => profiles.list().find(row => idOf(row.id) === idOf(id));
  const isUnsaved = record => record.id?.startsWith('unsaved:') === true;
  /** The record of a saved or a connected source, with its profile as it is saved now. Undefined for any other id. */
  function find(id) {
    if (!isName(id)) return undefined;
    const row = rowOf(id); let record = records.get(idOf(id));
    if (!row) return record?.db || record?.connecting ? record : undefined;
    if (!record) records.set(idOf(id), record = makeRecord(row.id, row));
    return takeProfile(record, row);
  }
  function known(id) {
    const record = find(id);
    if (!record) throw failed('ROCKETBRAIN_SOURCE_UNKNOWN', 'This data source was removed. Choose an existing data source.');
    return record;
  }
  function all() {
    const saved = new Set(profiles.list().map(row => idOf(row.id)));
    for (const id of saved) find(id);
    for (const [id, record] of records) if (!saved.has(id) && !record.db && !record.connecting) records.delete(id);
    return [...records.values()];
  }
  const databaseOf = record => (record.db ? record.database : undefined) ?? record.profile?.database;
  /** Where the contents of a source are. Those of a connection that was opened before the profile was changed, or without one, stay in memory. */
  const placeOf = record => record.db ? record.place : { id: record.id, target: record.target };

  // --- what was read ---

  const isOwnCatalog = (record, schema) => Boolean(record.db && record.metadata) && schema === record.database;
  const isWhole = record => Boolean(record.metadata) && !lastKnown.has(record.metadata);
  function shownOf(record) {
    const names = shownStore ? shownStore.get(record.id) : chosen.get(idOf(record.id));
    // Nothing chosen is the default schema. An empty list was chosen: every schema was hidden.
    return Array.isArray(names) ? [...new Set(names.filter(isName))] : [databaseOf(record)].filter(isName);
  }
  const catalogOf = (record, schema) => isOwnCatalog(record, schema) ? record.metadata : contents.peek(placeOf(record), schema);
  const levelsOf = record => levelStore?.read(record.id) ?? { source: undefined, schemas: {} };
  /** The level a schema is to be read with: one that was set for it or for its source, or what it is to the source, for MysqlService.metadata() to count its objects. */
  function wishOf(record, schema) {
    const { source, schemas } = levelsOf(record);
    return (Object.hasOwn(schemas, schema) ? schemas[schema] : undefined) ?? source ?? roleOf(schema, schema === databaseOf(record));
  }
  /** Whether anything was kept of a source. The disk answers later, with an event. */
  function isKept(record) {
    const place = placeOf(record), schemas = [...new Set([databaseOf(record), ...shownOf(record)])].filter(isName);
    if (contents.peekHead(place) || schemas.some(schema => catalogOf(record, schema))) return true;
    if (!record.kept || record.kept.target !== place.target) {
      const kept = record.kept = { target: place.target, value: undefined };
      void (async () => {
        let value = Boolean(await contents.head(place));
        for (const schema of schemas) value ||= await contents.has(place, schema);
        kept.value = value; if (value && record.kept === kept) tell(record, 'state');
      })().catch(error => log(`The kept contents could not be looked for (${error?.code ?? error?.name}).`));
    }
    return record.kept.value === true;
  }
  /** Takes over what was read of a schema. `started`: contents.begin() before the read. False when it says too little to take the place of anything. */
  function take(record, catalog, started, version, previous) {
    const isDefault = Boolean(record.db) && catalog.database === record.database;
    readStarted.set(catalog, started); readEpoch.set(catalog, record.epoch);
    readVersion.set(catalog, version);
    if (isDefault) { Object.assign(record, { metadata: catalog, schema: objectsOf(catalog) }); record.fingerprints.clear(); }
    // Without the server's rules for names a catalog is of no use to a console.
    if (catalog.semanticContextObserved && isName(catalog.database)) void contents.put(placeOf(record), catalog.database, catalog, started, previous);
    else if (isDefault) tell(record, 'contents', { schema: catalog.database, from: 'read' });
    return isDefault || catalog.semanticContextObserved === true;
  }
  /** A copy of a catalog with the mark that its objects are the last known ones. The objects themselves are the same. */
  function asLastKnown(catalog) {
    const marked = { ...catalog, refresh: { ...catalog.refresh, staleObjects: objectsOf(catalog).map(({ name }) => ({ name, reason: LAST_KNOWN })) } };
    lastKnown.add(marked); return marked;
  }
  function keepLastKnown(record, schema) {
    if (isOwnCatalog(record, schema)) { record.metadata = asLastKnown(record.metadata); record.fingerprints.clear(); }
    if (contents.peek(placeOf(record), schema)) contents.markStale(placeOf(record), schema, LAST_KNOWN);
    else if (isOwnCatalog(record, schema)) tell(record, 'contents', { schema, from: 'stale' });
  }

  // --- the connection of a source ---

  function assertOpen() {
    if (isDisposed || state.disposed) throw inTheWay('The workspace has closed.');
    if (!workbench.isTrusted()) throw inTheWay('Trust this workspace before connecting to a database.');
  }
  function remember(record, failure) {
    if (failure.kind === 'cancelled') return failure;
    record.error = { ...failure, at: now() }; if (failure.kind === 'login') record.refusedLogin = record.error;
    return failure;
  }
  /** What a caller gets of a failure: the sentence and the code, never the error of the driver. */
  const asError = ({ kind, code, text, detail }) => Object.assign(Error(text), { code: code ?? 'ROCKETBRAIN_SOURCE', failure: { kind, code, text, detail } });
  function guardOf(record) {
    const { db, epoch: own } = record;
    return () => Boolean(db) && record.db === db && record.epoch === own && !isDisposed && !state.disposed && workbench.isTrusted();
  }
  /** Connected to where its profile leads now. The row of a source that was changed since names another server than the one its connection reaches. */
  const isReady = record => Boolean(record.db) && record.savedKey === record.key;
  const connected = () => [...records.values()].filter(record => record.db).sort((one, other) => one.epoch - other.epoch);
  const sessionsOf = record => record.id === undefined ? [] : workbench.sessionsOf(record.id);
  const hasSession = record => sessionsOf(record).some(session => session.connected !== false);
  /** The session that clients of the tree connection share. Those of the consoles and tabs come from the workbench. */
  function treeSessions(record) {
    if (!record.db) return [];
    const id = record.db.sharedSessionId ?? 'default';
    try { return [{ ...record.db.getSessionState(id), id, db: record.db, kind: 'tree' }]; } catch { return []; /* Nobody opened it yet. */ }
  }
  function openWork(record) {
    const seen = new Map();
    for (const session of [...sessionsOf(record), ...treeSessions(record)]) if (session.inTransaction || session.outcomeUnknown) {
      const ids = seen.get(session.db) ?? new Map(); if (!ids.has(session.id)) ids.set(session.id, session); seen.set(session.db, ids);
    }
    return [...seen.values()].flatMap(ids => [...ids.values()]);
  }
  /**
   * Throws while something runs that would end with the connection of a record. The user may end a read by Deactivate. Another source that takes the place (`isOther`)
   * lets a read go on to its end and comes behind it.
   */
  function assertIdle(record, reason, isOther = false) {
    const mayRead = reason !== 'replaced' || isOther && Boolean(record.reading);
    if ([...record.work].some(key => key !== READING || !mayRead)) throw inTheWay(reason === 'deactivated' ? 'Finish the database operation before disconnecting this data source.' : BUSY);
    workbench.assertFree(record, reason);
  }
  /**
   * Closes the connections of the records `leaving` and gives `record` its new one in the same moment, so nobody sees a state between them.
   * `closing` of each of them is set until it is gone. While that is the one in front, `state.switching` is set too, and who has to wait for that awaits `state.switched`. isFront: whether `record` comes to the front; it does all the same when no other source is there.
   */
  async function replace(leaving, from, { record, connection, isFront, beforeClose = async () => {} } = {}) {
    let settle; const isSwitch = leaving.includes(base()); if (isSwitch) { state.switched = new Promise(resolve => { settle = resolve; }); state.switching = true; }
    try {
      const closed = leaving.map(one => ({ one, was: { ...one } })); for (const one of leaving) one.closing = true;
      for (const one of leaving) if (one !== offline) {
        Object.assign(one, { db: undefined, epoch: undefined, metadata: null, schema: [], label: undefined, mysql: false, offlineMetadata: undefined, tableLayoutConnection: undefined,
          connectedProfile: null, place: undefined, database: undefined, savedKey: undefined });
        // A read that waits for the new connection of its own source goes on with it, also when another source takes the place of the old one before.
        one.fingerprints.clear(); if (one !== record && !(from === 'replaced' && one.connecting)) for (const job of [...one.jobs]) job.stop(Object.assign(cancelled(DISCONNECTED), from === 'replaced' && { isOvertaken: true }));
      }
      if (leaving.includes(inFront)) inFront = undefined;
      if (record) {
        Object.assign(record, connection, { epoch: nextEpoch() });
        if (record.metadata && readStarted.has(record.metadata)) readEpoch.set(record.metadata, record.epoch);
        if (isFront || !inFront) inFront = record;
      }
      if (inFront) offline = undefined; else offline ??= offlineRecord(workbench.offline(), { epoch: nextEpoch() });
      for (const { one } of closed) if (one.id !== undefined) tell(one, 'disconnected', { from });
      if (record) tell(record, 'connected');
      const ends = await Promise.allSettled([beforeClose()]);
      ends.push(...await Promise.allSettled(closed.map(async ({ was }) => workbench.close(was.db, was))));
      for (const { one } of closed) if (isUnsaved(one)) { records.delete(idOf(one.id)); void contents.forget(one.id); }
      const wrong = ends.find(end => end.status === 'rejected'); if (wrong) throw wrong.reason;
      return ends[0].value;
    } finally { for (const one of leaving) one.closing = false; if (isSwitch) { state.switching = false; settle(); } changed(); for (const one of new Set([...leaving, record])) if (one?.id !== undefined) tell(one, 'state'); }
  }

  /** One attempt to connect a source. Who comes while it runs waits for `connecting.result`; `connecting.stop` ends it at once for all of them. */
  function attemptOf(record, { quiet, isFront, isDirect = false, signal }, work) {
    const attempt = { quiet, isFront, wish: ++asked, waiting: 0, stopped: undefined, candidate: undefined, at: undefined }, { promise: ended, reject } = Promise.withResolvers(), aborter = new AbortController();
    attempt.signal = aborter.signal;
    attempt.stop = error => {
      if (attempt.stopped || record.connecting !== attempt) return;
      attempt.stopped = error; record.connecting = undefined; record.stale++; reject(error); aborter.abort();
      void (async () => attempt.candidate?.dispose())().catch(() => {}); tell(record, 'state');
    };
    record.connecting = attempt; tell(record, 'state');
    const run = (async () => {
      try { await work(attempt); if (attempt.stopped) throw attempt.stopped; return record; }
      catch (error) {
        if (attempt.stopped) throw attempt.stopped;
        const failure = remember(record, failureOf(error)); throw isDirect || failure.kind === 'cancelled' ? error : asError(failure);
      } finally {
        if (attempt.stopped) record.stale--; else { record.connecting = undefined; tell(record, 'state'); }
      }
    })();
    attempt.result = Promise.race([run, ended]); attempt.result.catch(() => {});
    return waitFor(record, attempt, signal);
  }
  /** The result of an attempt for one who may give up by `signal`: he gets the reason at once, and with the last of those who wait the attempt ends. Without a signal nobody gives up. */
  function waitFor(record, attempt, signal) {
    attempt.waiting++; if (!signal) return attempt.result;
    const { promise: gone, reject } = Promise.withResolvers(), leave = () => {
      reject(signal.reason); if (--attempt.waiting || record.connecting !== attempt) return;
      profiles.withdraw?.(record.id); attempt.stop(signal.reason);
    };
    if (signal.aborted) leave(); else signal.addEventListener('abort', leave, { once: true });
    return Promise.race([attempt.result, gone]).finally(() => signal.removeEventListener('abort', leave));
  }
  /** The other sources whose connections have to go for one more. No row leads back to one that is not saved, so it always goes. */
  const surplusFor = record => {
    const others = connected().filter(one => one !== record), saved = others.filter(one => !isUnsaved(one));
    return [...others.filter(isUnsaved), ...saved.slice(0, Math.max(0, saved.length + 1 - maxConnected))];
  };
  const taken = () => cancelled(maxConnected === 1 ? TAKEN : ALL_TAKEN);
  // One that is itself being connected anew may wait for the turn this very attempt has, so nobody waits for it.
  const isBeingRead = one => !one.connecting && one.jobs.some(job => !job.stopped);
  async function answers(db) { try { await db._metadataQuery('SELECT 1', []); return true; } catch { return false; } }
  /** Opens the connection of `config` and puts it in the place of another one. The default schema is read before anything changes. */
  async function open(record, attempt, profile, config) {
    // The one whose place is taken: with several connections at once only the source itself.
    const seat = () => maxConnected === 1 ? base() : record, watched = seat(), before = watched.epoch, saved = profile ? rowOf(profile.id)?.profile : undefined, savedKey = record.key;
    const db = openService(config, { sharedSessionId: ['single-shared', 'shared-introspection'].includes(config.sessionControl) ? `source-${++services}` : 'default' });
    const check = () => {
      if (attempt.stopped) throw attempt.stopped; assertOpen();
      if (attempt.selection && (find(record.id) !== record || record.key !== savedKey || !rowOf(record.id))) throw cancelled(MOVED);
      // That the one before was disconnected meanwhile takes nothing from anybody. Another connection in its place was not there when the user asked.
      const now = seat(); if ((now !== watched || now.epoch !== before) && (maxConnected > 1 || now !== offline)) throw inTheWay(CHANGED);
    };
    /** Two sources that are refreshed one after the other are both read: this one waits with its connection until the other one has all its schemas, or was disconnected. */
    const room = async () => {
      // The status bar says which source this one waits for (source-states.js).
      const waitFor = one => { const name = one && (one.profile?.name ?? one.label); if (attempt.at || attempt.waitsFor !== name) { attempt.waitsFor = name; reads(undefined); } };
      while (isChanging(record) || surplusFor(record).some(isBeingRead)) {
        waitFor(surplusFor(record).find(isBeingRead));
        await news.promise; if (attempt.stopped) throw attempt.stopped; assertOpen();
      }
      waitFor(undefined); check();
    };
    const reads = at => { attempt.at = at; if (!attempt.stopped) tell(record, 'state'); };
    state.candidates.add(db); attempt.candidate = db;
    try {
      const tableLayoutConnection = tableLayoutConnectionKey(config, profile), database = profile?.database ?? config.database;
      // A connection that was opened before the profile was changed may lead to another server.
      const place = saved && tableLayoutConnection === tableLayoutConnectionKey(undefined, { ...saved, database }) ? { id: record.id, target: targetOf(saved) } : { id: record.id };
      const started = contents.begin(), version = versionOf(record); let metadata = null, failure, adopted;
      try {
        await db.connectMetadata(); check(); reads({ schema: database, index: 1, count: 1 });
        const job = attempt.selection;
        if (job && (job.schemas?.[0] ?? database) === database) adopted = await adopt(db, place, database, job, check);
        metadata = adopted?.catalog ?? await db.metadata(undefined, { remember: !!place.target, level: wishOf(record, database) });
      } catch (error) {
        failure = failureOf(error);
        if (!saved || isKeptOut(failure) || attempt.stopped || !await answers(db)) throw error;
        const kept = await contents.schema(place, database); metadata = kept ? asLastKnown(kept) : null;
      }
      check();
      if (metadata && !failure) {
        const since = adopted?.started ?? started;
        readStarted.set(metadata, since); readVersion.set(metadata, version);
        if (metadata.semanticContextObserved && isName(database)) void contents.put(place, metadata.database, metadata, since, adopted?.previous);
        if (adopted) attempt.selection.adopted = adopted;
      }
      if (attempt.quiet && surplusFor(record).length) throw taken();
      const inThePlace = () => [...record.db ? [record] : [], ...surplusFor(record), ...offline ? [offline] : []]; let leaving;
      do {
        await room(); leaving = inThePlace();
        for (const one of leaving) { assertIdle(one, 'replaced', one !== record); await workbench.mayClose(one, { reason: 'replaced', next: record }); check(); }
      } while (isChanging(record) || surplusFor(record).some(isBeingRead) || String(inThePlace().map(one => one.epoch)) !== String(leaving.map(one => one.epoch)));
      for (const one of leaving) assertIdle(one, 'replaced', one !== record);
      const endpoint = transportLabel(config.transport) || config.host;
      Object.assign(record, { error: failure && { ...failure, at: now() }, refusedLogin: undefined }); attempt.candidate = undefined;
      const connection = { db, metadata, schema: metadata ? objectsOf(metadata) : [], label: profile ? `${profile.name} · ${config.database}` : `${config.database} @ ${endpoint}`, mysql: true, offlineMetadata: undefined,
        tableLayoutConnection, connectedProfile: profile, place, savedKey, database: metadata?.database ?? database };
      const isFront = attempt.isFront && (maxConnected === 1 || attempt.wish > frontWish); if (isFront) frontWish = attempt.wish;
      await replace(leaving, 'replaced', { record, connection, isFront });
      if (failure && metadata) contents.markStale(place, database, LAST_KNOWN);
    } catch (error) { if (record.db !== db) await db.dispose(); throw error; } finally { state.candidates.delete(db); }
  }
  /** Whether the connection of a source, or the one whose place it would take, is still being closed. */
  const isChanging = record => record.closing || state.switching && (record === base() || maxConnected === 1 || !inFront);
  /** Refuses a new connection while something runs over the one whose place it would take. */
  function assertRoom(record) {
    if (isChanging(record)) throw inTheWay(BUSY);
    if (!inFront || maxConnected === 1) assertIdle(base(), 'replaced', base() !== record);
  }
  async function attach(config) {
    assertOpen();
    const profile = connectionProfile(config), record = (profile && (find(profile.id) ?? records.get(idOf(profile.id)))) ?? makeRecord(profile?.id ?? `unsaved:${++unsaved}`);
    assertRoom(record);
    if (!record.connecting && record.stale) throw cancelled(WITHDRAWN);
    records.set(idOf(record.id), record);
    if (record.connecting) await open(record, record.connecting, profile, config);
    else try { await attemptOf(record, { quiet: false, isFront: true, isDirect: true }, attempt => open(record, attempt, profile, config)); }
    catch (error) { if (isUnsaved(record) && !record.db) records.delete(idOf(record.id)); throw error; }
    return record;
  }
  async function detach(id) {
    const record = known(id), own = record.epoch; if (!record.db) return false;
    if (record.closing) throw inTheWay(BUSY);
    assertIdle(record, 'detached'); await workbench.mayClose(record, { reason: 'detached' });
    if (record.epoch !== own || record.closing || isDisposed || state.disposed) throw inTheWay('The connection state changed. Try again.');
    assertIdle(record, 'detached'); await replace([record], 'detached');
    return true;
  }
  /** Ends the reads of a source. Its tree connection ends with them, unless a console or a data tab uses that one too. False when nothing was read. */
  async function stopReading(id) {
    const record = known(id), jobs = [...record.jobs]; if (!jobs.length) return false;
    for (const job of jobs) job.stop(cancelled(NOT_READ));
    if (!record.db) return true;
    if (!sessionsOf(record).some(({ db }) => db === record.db)) return detach(id);
    // The server is asked to end its question. The user need not wait for that.
    record.db.stopMetadata?.(); record.reading = undefined; tell(record, 'state');
    return true;
  }
  function bringForward(id) {
    const record = known(id); if (!record.db) throw inTheWay('Connect this data source first.');
    frontWish = ++asked; if (record !== inFront) { inFront = record; tell(record, 'state', { from: 'front' }); }
    return record;
  }
  async function connect(id, { quiet = false, front = !quiet, signal } = {}, selection) {
    const record = known(id), shown = () => front && record.db ? bringForward(id) : record; assertOpen();
    if (isReady(record)) return shown();
    const under = record.connecting;
    if (under) try { await waitFor(record, under, signal); return shown(); } catch (error) {
      // The user asks while somebody in the background tries, who may not ask for a password.
      if (quiet || !under.quiet || under.stopped || signal?.aborted) throw error; return connect(id, { quiet, front, signal }, selection);
    }
    if (quiet) {
      if (record.db) throw cancelled('This data source was changed after it was connected. Connect it again.');
      const kept = record.refusedLogin ?? (record.error && Math.abs(now() - record.error.at) < KEPT_ERROR_MS ? record.error : undefined);
      if (kept) throw asError(kept);
      if (surplusFor(record).length) throw taken();
    }
    assertRoom(record);
    return attemptOf(record, { quiet, isFront: front, signal }, async attempt => {
      attempt.selection = selection;
      const isDone = await profiles.connect(record.id, { quiet, signal: attempt.signal });
      if (isReady(record) || attempt.stopped) return;
      if (quiet && isDone === false) throw cancelled('Connect this data source first. It asks for a password.');
      // Who closes the question for the password knows it.
      throw Object.assign(cancelled('The data source was not connected.'), { isDeclined: isDone === false });
    });
  }
  async function disconnect(id, { confirm } = {}) {
    const record = known(id); if (record.closing) throw inTheWay('Choose an available data source again.');
    const wasConnecting = Boolean(record.connecting);
    // What has no connection yet is not wanted any more, and no read that waits may open one.
    if (wasConnecting) { profiles.withdraw?.(record.id); for (const job of [...record.jobs]) job.stop(cancelled(WITHDRAWN)); record.connecting?.stop(cancelled(WITHDRAWN)); }
    const inspect = () => {
      const sessions = sessionsOf(record);
      if (sessions.some(session => session.busy)) throw inTheWay('Finish the database operation before disconnecting this data source.');
      if (record.db) assertIdle(record, 'deactivated');
      return [...sessions, ...treeSessions(record)].map(({ id: session, connectionId, inTransaction, outcomeUnknown, needsReconnect, editors = 0, hasDraft }) =>
        ({ id: session, connectionId, inTransaction: Boolean(inTransaction), outcomeUnknown: Boolean(outcomeUnknown), needsReconnect: Boolean(needsReconnect), editorCount: editors, hasDraft: Boolean(hasDraft) }));
    };
    const sessions = inspect(), own = record.epoch, hasTree = Boolean(record.db);
    if (!hasTree && !hasSession(record)) { record.error = undefined; tell(record, 'state'); return { state: wasConnecting ? 'disconnected' : 'already-disconnected', activeCatalog: false, sessionsClosed: 0 }; }
    const risk = { inTransaction: sessions.some(session => session.inTransaction), outcomeUnknown: sessions.some(session => session.outcomeUnknown),
      editorCount: sessions.reduce((total, { editorCount }) => total + (editorCount > 1 ? editorCount : 0), 0), hasDraft: sessions.some(session => session.hasDraft) };
    if ((risk.inTransaction || risk.outcomeUnknown || risk.editorCount || risk.hasDraft) && await confirm?.(risk) !== true) return { state: 'retained' };
    if (record.closing || record.epoch !== own || JSON.stringify(inspect()) !== JSON.stringify(sessions)) throw inTheWay('The data source sessions changed. Review the disconnect again.');
    record.error = undefined;
    const close = async () => workbench.closeSessions(record.id), sessionsClosed = hasTree ? await replace([record], 'deactivated', { beforeClose: close }) : await close();
    if (!hasTree) { tell(record, 'disconnected', { from: 'deactivated' }); tell(record, 'state'); }
    return { state: 'disconnected', activeCatalog: hasTree, sessionsClosed: sessionsClosed ?? 0 };
  }

  // --- reading ---

  /** The collations and the users of the server, for Server Objects. The users are accounts, so they stay in this record and reach no file. */
  async function readServer(record, assertCurrent) {
    const { db, epoch } = record, { target } = placeOf(record);
    const found = await readServerObjects(async sql => { const { rows } = await db._metadataQuery(sql, []); assertCurrent(); return rows; }, error => { assertCurrent(); if (endsReading(failureOf(error))) throw error; });
    return record.serverObjects = { ...found, epoch, target };
  }
  /** What the server says of itself and of its schemas, for the time without a connection. Answers { names, isSensitive }, the names only when they are all of them. */
  async function readHead(record, assertCurrent) {
    const { db, place, database } = record, started = contents.begin(), before = await contents.head(place);
    const ask = async sql => { const { rows } = await db._metadataQuery(sql, []); assertCurrent(); return rows; };
    const [[version, mode, folding]] = await ask('SELECT VERSION(), @@sql_mode, @@lower_case_table_names'), dialect = /mariadb/iu.test(version) ? 'mariadb' : 'mysql', isSensitive = Number(folding) === 0;
    const found = (await ask(`SELECT SCHEMA_NAME FROM information_schema.SCHEMATA ORDER BY CAST(SCHEMA_NAME AS BINARY) LIMIT ${MAX_NAMES + 1}`)).map(([name]) => String(name));
    // Older servers have no id of their own.
    const [[own] = []] = await ask(dialect === 'mysql' ? 'SELECT @@server_uuid' : 'SELECT @@server_uid').catch(error => { assertCurrent(); if (endsReading(failureOf(error))) throw error; return []; });
    const { kinds } = await contextOf(async () => ({ rows: [[String(version), database]] })), truncated = found.length > MAX_NAMES, names = found.slice(0, MAX_NAMES);
    const { collations } = await readServer(record, assertCurrent);
    void contents.putHead(place, { server: own ? serverOf(dialect, own) : undefined, dialect, serverVersion: String(version),
      sqlMode: String(mode).split(',').filter(Boolean), tableNameCaseSensitive: isSensitive, names, truncated, collations, kinds }, started);
    const has = new Set(names.map(name => isSensitive ? name : name.toLowerCase())), isGone = name => !truncated && name !== database && !has.has(isSensitive ? name : name.toLowerCase());
    const gone = (before?.names ?? []).filter(isGone); if (gone.length) void contents.drop(place, gone);
    return { isGone };
  }
  /** Only an explicit selection may use a previous login's structure. Force
   * Refresh of a source, normal connects and background DDL keep full reads. */
  async function adopt(db, place, schema, job, assertCurrent) {
    if (!job.names?.length || job.names.length > MAX_CHOSEN || job.quiet || job.expectedEpoch !== undefined ||
        !place.target || !db.adoptCatalog || !contents.startedAt) return;
    const before = await contents.schema(place, schema), started = contents.startedAt(place, schema, before);
    assertCurrent();
    if (!before || started === undefined || !job.waiters || job.stopped) return;
    const check = () => {
      assertCurrent();
      if (job.stopped) throw job.stopped;
      if (!job.waiters) throw cancelled(NOT_READ);
      if (contents.startedAt(place, schema, before) !== started) throw Error('The saved schema changed during refresh.');
    };
    try {
      const found = await db.adoptCatalog({ before, schema, names: job.names, assertCurrent: check });
      check();
      if (!found.full) return { ...found, started, previous: before };
    } catch (error) {
      assertCurrent();
      if (error?.code) throw error;
    }
  }
  /** A live base is accepted only by the service that read it. A saved base
   * needs a separate check against the current server and effective account. */
  async function readObjects(record, job, schema, assertCurrent) {
    const { db } = record, own = schema === record.database;
    const before = catalogOf(record, schema);
    if (job.names?.length > MAX_CHOSEN) return undefined;
    if (!before || readEpoch.get(before) !== record.epoch) {
      if (own) return;
      const version = versionOf(record), found = await adopt(db, record.place, schema, job, assertCurrent);
      assertCurrent();
      if (!found) return;
      take(record, found.catalog, found.started, version, found.previous);
      return found.report;
    }
    if (own ? !isWhole(record) : contents.staleReason(placeOf(record), schema)) return undefined;
    const started = job.names && readStarted.get(before) || contents.begin(), version = versionOf(record); let found;
    try {
      found = await db.refreshCatalog({ before, schema, names: job.names, fingerprints: own ? record.fingerprints : new Map(),
        assertCurrent() { assertCurrent(); if (catalogOf(record, schema) !== before) throw inTheWay('The live catalog changed during refresh. Try again.'); } });
    } catch (error) {
      // An error without a code says that the catalog there is does not fit: it is from another session, or the server has other rules by now.
      assertCurrent(); if (error?.code) throw error; return undefined;
    }
    assertCurrent(); if (found.full) return undefined;
    take(record, found.catalog, started, version, job.names ? before : undefined);
    if (own) record.fingerprints = found.fingerprints;
    return found.report;
  }
  async function read(record, job) {
    const wasConnected = isReady(record) || job.force && Boolean(record.connecting);
    if (job.expectedEpoch !== undefined) {
      // Console DDL must not bring a source forward, reconnect it, or read
      // through a replacement connection while waiting behind another job.
      assertOpen();
      if (find(record.id) !== record || !isReady(record) || record.epoch !== job.expectedEpoch || record.closing) throw cancelled(DISCONNECTED);
      const session = record.db.getMetadataSessionState();
      if (!session.connected || session.needsReconnect || session.outcomeUnknown) throw cancelled(DISCONNECTED);
      if (session.inTransaction) throw inTheWay(BUSY);
    } else await connect(record.id, { quiet: job.quiet, front: job.front }, job.names ? job : undefined);
    if (job.stopped) throw job.stopped; if (!record.db) throw cancelled(DISCONNECTED);
    if (record.work.size) throw inTheWay('Finish the current database operation before refreshing metadata.');
    const { db, database } = record, guard = guardOf(record), result = { read: [], failed: [], gone: [], report: undefined };
    const assertCurrent = () => {
      if (job.stopped) throw job.stopped;
      if (!guard()) throw cancelled(DISCONNECTED);
      if (job.names && record.place?.target && (find(record.id) !== record || !isReady(record) || !rowOf(record.id))) throw cancelled(MOVED);
    };
    record.work.add(READING); record.reading = job; tell(record, 'state');
    try {
      let schemas = job.schemas ?? (job.names || job.incremental ? [database] : [...new Set([database, ...shownOf(record)])].filter(isName));
      if (!wasConnected && isWhole(record) && schemas.includes(database)) {
        if (job.adopted?.catalog === record.metadata) {
          result.report = job.adopted.report;
          record.fingerprints = job.adopted.fingerprints;
        }
        result.read.push(database); schemas = schemas.filter(schema => schema !== database);
      }
      else if (job.names || job.incremental && schemas[0] === database) {
        const schema = schemas[0];
        job.at = { schema, index: 1, count: 1 }; tell(record, 'state');
        result.report = await readObjects(record, job, schema, assertCurrent);
        if (result.report) { result.read.push(schema); schemas = []; }
      }
      if (!job.schemas && !job.names && !job.incremental) try {
        const { isGone } = await readHead(record, assertCurrent); result.gone = schemas.filter(isGone); schemas = schemas.filter(schema => !isGone(schema));
        if (result.gone.length) void contents.drop(record.place, result.gone);
      } catch (error) { assertCurrent(); log(`The schemas of a data source could not be listed (${failureOf(error).code ?? error?.name}).`); }
      for (const [index, schema] of schemas.entries()) {
        assertCurrent(); if (!job.waiters) throw cancelled(NOT_READ);
        job.at = { schema, index: index + 1, count: schemas.length }; tell(record, 'state');
        const started = contents.begin(), version = versionOf(record);
        try {
          const catalog = await db.metadata(schema, { remember: !!record.place.target, level: wishOf(record, schema) }); assertCurrent();
          if (!take(record, catalog, started, version)) throw Error('Server SQL mode and identifier rules could not be observed.');
          result.read.push(schema);
        } catch (error) {
          assertCurrent(); const failure = failureOf(error), isEnd = endsReading(failure);
          for (const name of isEnd ? schemas.slice(index) : [schema]) { result.failed.push({ schema: name, ...failure }); keepLastKnown(record, name); }
          if (isEnd) break;
        }
      }
      if (!result.read.length && result.failed.length) throw asError(remember(record, result.failed[0]));
      if (isWhole(record)) record.error = undefined;
      return result;
    } finally { record.work.delete(READING); if (record.reading === job) record.reading = undefined; tell(record, 'state'); }
  }
  /** Whether a read answers a wish too. One that has begun may have passed what a `force` wish is about. */
  function covers(record, job, wish) {
    if (job.expectedEpoch !== wish.expectedEpoch) return false;
    if (!job.waiters || job.stopped || wish.force && !job.isWaiting || job.quiet && !wish.quiet && !record.db) return false;
    const same = (one, other) => JSON.stringify(one) === JSON.stringify(other), wanted = wish.schemas ?? (wish.names || wish.incremental ? [databaseOf(record)] : undefined);
    if (job.names || job.incremental) return same([job.schemas, job.names, job.incremental], [wish.schemas, wish.names, wish.incremental]);
    return wanted ? wanted.every(schema => (job.schemas ?? [databaseOf(record), ...shownOf(record)]).includes(schema)) : !job.schemas;
  }
  /** A read of a source begins when the one before it is over. */
  function jobOf(record, wish) {
    const { promise: ended, reject } = Promise.withResolvers(), before = record.jobs.at(-1)?.over, job = { ...wish, waiters: 0, isWaiting: true, stopped: undefined, at: undefined };
    job.stop = error => { if (!job.stopped) { job.stopped = error; reject(error); } };
    record.jobs.push(job);
    const run = (async () => {
      await before; if (job.stopped) throw job.stopped; if (!job.waiters) throw cancelled(NOT_READ);
      job.isWaiting = false; return read(record, job);
    })();
    const over = () => { record.jobs.splice(record.jobs.indexOf(job), 1); changed(); };
    job.over = run.then(over, over); job.result = Promise.race([run, ended]); job.result.catch(() => {});
    return job;
  }
  async function refresh(id, { schemas, names, incremental = false, force = false, quiet = false, front = !quiet, signal, expectedEpoch } = {}) {
    const record = known(id); assertOpen(); if (signal?.aborted) throw cancelled(NOT_READ);
    const wish = { schemas: schemas && [...new Set([schemas].flat())], names: names && [...new Set([names].flat())], incremental, force, quiet, front, expectedEpoch };
    if (wish.schemas && !wish.schemas.length || wish.names && (!wish.names.length || wish.schemas?.length > 1)) throw Error('Choose a schema, or objects of one schema.');
    const job = record.jobs.find(one => covers(record, one, wish)) ?? jobOf(record, wish);
    job.waiters++; if (!signal) return job.result;
    const { promise: left, reject } = Promise.withResolvers(), leave = () => { job.waiters--; reject(cancelled(NOT_READ)); }, over = () => signal.removeEventListener('abort', leave);
    signal.addEventListener('abort', leave, { once: true }); job.result.then(over, over);
    return Promise.race([job.result, left]);
  }

  /**
   * Reads tables and views in full of which only the names are there, as their schema was read at level 1. `names`: those somebody works on now. Nothing is connected for it.
   * Answers whether the schema has something new. Out of what an earlier connection kept the names are read once more first, as single objects are only read into a catalog of this one.
   */
  async function fill(id, schema, names) {
    const record = known(id), name = schema ?? databaseOf(record), wanted = new Set(names);
    const unread = () => { const found = catalogOf(record, name); return found?.level === 1 ? objectsOf(found).filter(object => object.unread && wanted.has(object.name)).map(object => object.name) : []; };
    let left = unread(), isNew = false;
    for (let again = false; left.length && record.db && isReady(record);) {
      await refresh(id, { schemas: [name], names: left.slice(0, MAX_CHOSEN), quiet: true });
      const next = unread(); if (next.length === left.length) { if (again) break; again = true; } else isNew = true;
      left = next;
    }
    return isNew;
  }

  // --- lending and showing ---

  async function lend(id, work, { key, writes = false, quiet = false } = {}) {
    const record = known(id), mayWrite = () => {
      if (writes && [record.profile, record.connectedProfile].some(profile => profile?.writeProtection?.connectionReadOnly)) throw Error('The selected data source is read only.');
    };
    assertOpen(); mayWrite();
    if (!isReady(record)) { await connect(id, { quiet, front: false }); if (!isReady(record)) throw cancelled('The data source was disconnected.'); mayWrite(); }
    const own = key ?? (writes ? 'write' : undefined);
    if (own !== undefined) { if (record.work.size) throw inTheWay(BUSY); record.work.add(own); tell(record, 'state'); }
    try { return await work({ db: record.db, record, guard: guardOf(record) }); } finally { if (own !== undefined) { record.work.delete(own); tell(record, 'state'); } }
  }

  const phase = record => record.connecting ? 'connecting' : record.reading ? 'reading' : isConnected(record) ? 'connected' : workbench.isTrusted() && isKept(record) ? 'kept' : 'never';
  const isConnected = record => Boolean(record.db) || hasSession(record);
  function identity(id) {
    const record = known(id);
    return record.db && record.metadata && !record.closing && !isDisposed && !state.disposed ? { sourceId: record.id, connection: record.tableLayoutConnection, epoch: record.epoch, database: record.metadata.database } : null;
  }

  return {
    /** The record of a source. An error for an id that is neither saved nor connected; `has` tells that without an error. */
    record: known, has: id => find(id) !== undefined, maxConnected,
    /** All saved sources in their order, and those that are connected without being saved. */
    records: all,
    canReadSaved({ id, target }) {
      if (isDisposed || !workbench.isTrusted()) return false;
      const record = find(id);
      return !!record && record.target === target &&
        !record.db && !record.connecting && !record.reading && !record.closing && !hasSession(record);
    },
    /** The source that `state` shows, or undefined while there is none. bringForward(id) makes a connected source that one, at once and without closing anything. */
    front: () => inFront, bringForward,
    // Called at each keystroke. The open connection has its own route even
    // when the saved profile has changed; do not enumerate profiles here.
    connectedTree(id, routeKey) {
      const record = records.get(idOf(id));
      if (routeKey && record?.db && !record.closing && record.tableLayoutConnection === routeKey) return record;
    },
    /** `state` with the fields of this source in place of those of the one in front. It has `sourceId` and `work` beside them, and follows the source through its connections. */
    view(id) { const record = known(id); return record.view ??= Object.assign(show(Object.create(state), () => record), { sourceId: record.id, work: record.work }); },
    /** Connects a source the user asked for, also again when its profile leads elsewhere since, and brings it to the front unless `front` is false. One attempt for all who ask
     * meanwhile. The record; or an error with `failure`: { kind, code, text, detail }, or with the code ROCKETBRAIN_CANCELLED when the user cancelled or somebody ended it.
     * `quiet` is for what happens by itself: it never asks and never takes the connection of another source. For a minute after a failure it gets that failure, and after a
     * refused password always, until the profile was changed or the user connected. `signal` ends the waiting, and the attempt when nobody else waits for it. */
    connect,
    /** Takes a connection as the profile managers prepared it, with or without a saved source, once its default schema was read. When only that read failed and the source is
     * saved, it is connected all the same, with what was kept and an error. The record; a failure is the error of the service. Then nothing has changed. */
    attach,
    /** Closes the tree connection only, and leaves consoles and data tabs with a connection of their own. False when there was none. */
    detach,
    /** Ends what is read of a source, and leaves consoles and data tabs with their connections. False when nothing was. */
    stopReading,
    /** Deactivate: ends what is connecting or reading at once, then closes the tree connection, the consoles and the data tabs of the source. What was read stays.
     * confirm({ inTransaction, outcomeUnknown, editorCount, hasDraft }) is asked where work would be lost. { state: 'disconnected' | 'already-disconnected' | 'retained', activeCatalog, sessionsClosed }. */
    disconnect,
    /** Reads the names of all schemas and every shown schema, the default one first, or only `schemas`, or `names` in one of them; `incremental` compares the objects of the default
     * schema and reads those that changed. Connects first. Each schema is there as soon as it was read; one that fails keeps its last known objects and the next one follows.
     * Callers share a read that covers their wish; with `force` only one that has not begun, for changes that were made just now. `signal` ends the waiting, and the read when
     * nobody waits any more. { read, failed: [{ schema, kind, text, detail }], gone, report }: `report` is that of MysqlService.refreshCatalog, undefined when the schema was read
     * whole. An error when nothing could be read. */
    refresh, fill,
    /** For who reads by himself, inside `lend` and after asking its guard: hands over the catalog of a whole schema. `started` is `contents.begin()` before that read. False when it was not taken. */
    publish: (id, catalog, started) => take(known(id), catalog, started),
    /** Calls work({ db, record, guard }) with the connection of this source, after connecting it; the source in front stays, unless its connection has to make room. Where the
     * profile leads to another server than the connection, by a change since, it is connected again first. guard() is false as soon as the connection is not the one of the
     * source any more: ask it after each await and before each write. `writes`: refused for a read-only source, before it is connected. `key`: nothing else with a key and no read runs meanwhile. */
    lend,
    /** What was read of a schema last: `peek` what is in memory, `load` also from the disk. All get the same object, so nobody writes into it. Without a name the default schema. */
    peek(id, schema) { const record = known(id); return workbench.isTrusted() ? catalogOf(record, schema ?? databaseOf(record)) : undefined; },
    /** Only share a recent, successful Explorer read from this login. Another
     * change during the read means the console needs its own answer. */
    forConsole(record, schema) {
      if (!workbench.isTrusted() || !isReady(record) || record.closing || record.offlineMetadata) return;
      const catalog = catalogOf(record, schema);
      if (!catalog?.semanticContextObserved || readEpoch.get(catalog) !== record.epoch || readVersion.get(catalog) !== versionOf(record) ||
          catalog.refresh?.staleObjects?.length || lastKnown.has(catalog) || contents.staleReason(placeOf(record), schema) ||
          !(Date.parse(catalog.loadedAt) > now() - 120000) || !record.db.isCurrentCatalog?.(catalog)) return;
      return catalog;
    },
    async load(id, schema) { const record = known(id), name = schema ?? databaseOf(record); return workbench.isTrusted() ? catalogOf(record, name) ?? contents.schema(placeOf(record), name) : undefined; },
    /** What the server said of itself: { dialect, serverVersion, sqlMode, tableNameCaseSensitive, names, truncated, kinds, readAt }. Undefined for a source that was never read. */
    head: async id => { const record = known(id); return workbench.isTrusted() ? contents.head(placeOf(record)) : undefined; },
    peekHead: id => { const record = known(id); return workbench.isTrusted() ? contents.peekHead(placeOf(record)) : undefined; },
    /** What stands below Server Objects: { collations, users: [{ name, host }], isOwnOnly, isCurrent }. The collations are those of the last read, also without a connection; the users are
     * known from the first connection on, until the window closes. isOwnOnly: the account may not read the others. isCurrent: it was asked over the present connection. */
    peekServer(id) {
      const record = known(id), place = placeOf(record), isTrusted = workbench.isTrusted(), own = isTrusted && record.serverObjects?.target === place.target ? record.serverObjects : undefined;
      return { collations: own?.collations ?? (isTrusted ? contents.peekHead(place)?.collations : undefined) ?? [], users: own?.users ?? [], isOwnOnly: own?.isOwnOnly === true, isCurrent: Boolean(record.db) && own?.epoch === record.epoch };
    },
    /** Asks a connected server for them, which Refresh does too. It never connects: false without a connection to the place the settings lead to. */
    async askServer(id) {
      const record = known(id), guard = guardOf(record); if (!record.db || record.closing || !isReady(record) || !guard()) return false;
      await readServer(record, () => { if (!guard()) throw cancelled(DISCONNECTED); }); return true;
    },
    /** Why the objects of a schema are only the last known ones, or undefined. */
    staleReason(id, schema) { const record = known(id), name = schema ?? databaseOf(record); return isOwnCatalog(record, name) && lastKnown.has(record.metadata) ? LAST_KNOWN : contents.staleReason(placeOf(record), name); },
    /** The schemas a source shows; the default one while nothing was chosen, and none when all were hidden. */
    shown: id => shownOf(known(id)),
    async setShown(id, names) {
      const record = known(id), wanted = [...new Set(names)].filter(isName);
      if (shownStore) await shownStore.set(record.id, wanted); else chosen.set(idOf(record.id), wanted);
      record.kept = undefined; tell(record, 'state');
    },
    /** Introspection Level: { own, inherited, used } of a source, or of a schema of it. own: what was set there. inherited: what a schema gets without one, undefined where the
     * number of its objects decides. used: the level the schema was read with last. */
    levelOf(id, schema) {
      const record = known(id), { source, schemas } = levelsOf(record), name = schema ?? databaseOf(record), found = workbench.isTrusted() && isName(name) ? catalogOf(record, name) : undefined;
      const own = schema === undefined ? source : Object.hasOwn(schemas, schema) ? schemas[schema] : undefined;
      return { own, inherited: schema === undefined ? undefined : source, used: found && (found.level ?? (typeof wishOf(record, name) === 'number' ? wishOf(record, name) : 3)) };
    },
    wishOf: (id, schema) => { const record = known(id); return wishOf(record, schema ?? databaseOf(record)); },
    /** Sets a level, or without one leaves it to the source or to the number of objects. Answers the shown schemas whose level that is: they are to be read again. */
    async setLevel(id, schema, level) {
      const record = known(id); if (!levelStore || !await levelStore.set(record.id, schema, level)) return [];
      tell(record, 'state');
      const { schemas } = levelsOf(record); return schema === undefined ? [...new Set([databaseOf(record), ...shownOf(record)])].filter(name => isName(name) && !Object.hasOwn(schemas, name)) : [schema];
    },
    /** 'never' read, 'kept' from an earlier read, 'connecting', 'reading' or 'connected'. 'kept' is found on the disk a moment later, with a 'state' event. */
    phaseOf: id => phase(known(id)),
    /** The last failure, as failureOf tells it, with the time `at`. Undefined after a success, after Deactivate and when the profile was changed. */
    errorOf: id => known(id).error,
    /** All a row shows. tree: the source has its tree connection. session: a console or a data tab holds a connection. reading: { schema, index, count }, also while the
     * default schema is read before the connection is there for others. readAt: when its schemas were listed. */
    stateOf(id) {
      const record = known(id);
      return { phase: phase(record), error: record.error, tree: Boolean(record.db), session: hasSession(record), reading: (record.connecting ?? record.reading)?.at, waitsFor: record.connecting?.waitsFor, readAt: workbench.isTrusted() ? contents.peekHead(placeOf(record))?.readAt : undefined };
    },
    /** Whether the tree, a console or a data tab of the source is connected. False for an unknown id. */
    isConnected: id => { const record = find(id); return record !== undefined && isConnected(record); },
    /** Throws for a source that is still connected to another place than its settings lead to, as they were changed since. connect and refresh go to the new one. */
    assertPlace(id) { const record = known(id); if (record.db && !isReady(record)) throw inTheWay(MOVED); },
    /** { sourceId, connection, epoch, database }, to be kept beside something that was read. null without a connection or a read schema. isCurrent(it): the same connection is still there. */
    identity,
    isCurrent(value) {
      const live = value && find(value.sourceId) ? identity(value.sourceId) : null;
      return live !== null && ['connection', 'epoch', 'database'].every(field => live[field] === value[field]);
    },
    nextEpoch,
    /** The sessions of a source with an open transaction, or one nobody knows the end of: consoles, data tabs, and the session of the tree connection. */
    openWorkOf: id => openWork(known(id)),
    /** listener({ sourceId, kind, schema, from }). 'contents': a schema, or without one the list, is new (`from`: 'read', 'disk' or 'stale'). 'connected' and 'disconnected' (`from`: 'replaced',
     * 'detached' or 'deactivated'): the tree connection. 'state': anything else a row shows, or with `from: 'front'` another source in front.
     * When one connection takes the place of another, both events come after the change: `state` shows the new one already. A failed read never says that there are no contents. */
    onDidChange(listener) { listeners.add(listener); return { dispose: () => { listeners.delete(listener); } }; },
    /** Ends all attempts and reads and closes the tree connections. */
    async dispose() {
      if (isDisposed) return;
      isDisposed = true; listeners.clear(); watching.dispose();
      const closed = inTheWay('The workspace has closed.');
      for (const record of records.values()) { for (const job of [...record.jobs]) job.stop(closed); record.connecting?.stop(closed); }
      await Promise.allSettled(connected().map(({ db }) => db.dispose())); if (isOwnStore) await contents.dispose();
    }
  };
}

module.exports = { createMysqlSources };
