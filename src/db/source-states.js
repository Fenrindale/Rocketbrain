'use strict';

// What the data sources do, for their rows in Database Explorer, for Deactivate and for the status bar, and the balloon of one that could not be
// connected or read. MySQL and MariaDB tell it themselves (mysql-sources.js). The other engines have no such record yet: here is noted when one of
// them is opened, and the rest is asked of its adapter and of the consoles and data tabs.

const { engineSentenceOf, safeJdbcError } = require('./jdbc-safe-error');
const { loginRefused } = require('./login-refused');
const { failureOf } = require('./source-failure');

const CONNECTING = 'Perform database connection', ENGINES = { mysql: 'MySQL', mariadb: 'MariaDB' }, MAX_TOLD = 32;
// What a server, a tunnel or the way there answers (source-failure.js). The other kinds are about the settings, or the user ended it.
const FROM_OUTSIDE = new Set(['refused', 'not-found', 'no-answer', 'login', 'schema', 'certificate', 'ssh', 'lost']);
const idOf = id => String(id ?? '').toLowerCase();
const cancelled = text => Object.assign(Error(text), { code: 'ROCKETBRAIN_CANCELLED' });
const NONE = Object.freeze({ isBusy: false, hasSession: false, isOpen: false, isKnown: false, isWritable: false, connections: undefined });

/** Whether the engine itself said why, or did not answer. Anything else the command says that ran into it, such as a driver nobody approved. */
function isEngineFailure(error) {
  // Those are answered with the question for the password.
  if (error?.passwordNeeded || loginRefused(error)) return false;
  return Boolean(engineSentenceOf(error) ?? engineSentenceOf(error?.connectionDiagnostic)) || /^ROCKETBRAIN_JDBC_(?:CONNECTION|SERVER|TIMEOUT)$/u.test(error?.code ?? '');
}

/**
 * mysql() => the sources of mysql-sources.js, or undefined where the host has none; isActive(id) tells then which one is connected.
 * others() => the saved sources of the other engines: [{ id, name, isOpen, isKnown, hasSession, holds }]. isOpen: Database Explorer has read it and can go on
 *   with it. isKnown: its row has contents. hasSession: a console holds a connection that sessionsOf does not know. holds: the open source alone keeps one.
 * sessionsOf(id) => the consoles and data tabs of a source: [{ id, connected, connectionId }].
 * withdraw(id) ends what a profile manager still prepares for a source. changed() after anything of this may be another.
 * announce({ id, name, text }) shows the balloon of a failure. isReadOnly(id): whether the options of a source protect it from changes (source-options.js).
 */
function createSourceStates({ isReadOnly = () => false, mysql = () => undefined, isActive = () => false, others = () => [], sessionsOf = () => [], withdraw = () => {}, changed = () => {}, announce = () => {} }) {
  const attempts = new Set(), lastOpened = new Map(), seen = new Map(), background = new Map(), silent = new Map(), begun = new Map(), toldErrors = new WeakSet(), told = [];
  let count = 0, endedAt = 0;

  // --- failures ---

  function tell({ id, name }, { kind, code, text }, said) {
    if (silent.has(idOf(id))) return;
    told.push({ at: ++count, key: JSON.stringify([kind, code, text]) }); if (told.length > MAX_TOLD) told.shift();
    announce({ id, name, text: said });
  }
  /** A number for the time before some work, for `isTold`. */
  const mark = () => count;
  /** Whether the user knows already what this error says, so that whoever caught it says nothing: from a balloon, or as he ended it. `since`: after that `mark`. */
  function isTold(error, since = 0) {
    if (error === null || typeof error !== 'object') return false;
    if (error.code === 'ROCKETBRAIN_CANCELLED') return error.isDeclined === true || !error.isOvertaken && endedAt > since;
    if (toldErrors.has(error)) return true;
    if (count === since) return false;
    const { kind, code, text } = failureOf(error), key = JSON.stringify([kind, code, text]);
    return told.some(one => one.at > since && one.key === key);
  }
  /** Runs work whose window shows the failure of this source itself. */
  async function unannounced(id, work) {
    const key = idOf(id); silent.set(key, (silent.get(key) ?? 0) + 1);
    try { return await work(); } finally { const left = silent.get(key) - 1; if (left) silent.set(key, left); else silent.delete(key); }
  }
  /** Follows the MySQL and MariaDB sources. A failure is shown once, and only when the user had asked. */
  function watch(sources) {
    return sources.onDidChange(({ sourceId }) => {
      const key = idOf(sourceId);
      if (sources.has(sourceId)) {
        const record = sources.record(sourceId), under = record.connecting ?? record.reading, error = sources.errorOf(sourceId);
        if (under) background.set(key, Boolean(under.quiet));
        if (error && seen.get(key) !== error) {
          seen.set(key, error);
          if (!background.get(key)) tell({ id: record.id, name: record.profile?.name ?? record.label }, error, error.detail ?? error.text);
        }
      }
      changed();
    });
  }

  // --- what is being opened ---

  const engineFailure = error => { const text = isEngineFailure(error) ? safeJdbcError(error) : undefined; return text && { text, said: text }; };
  /**
   * Opens a source of another engine: work() is under way until it ends or somebody gives it up. The engine then goes on by itself, and what it opens
   * is closed again by close(), unless the source was opened anew since. toldOf(error) is what the balloon of its failure says, or undefined for none.
   */
  function opening({ id, name }, work, { close = () => {}, toldOf = engineFailure } = {}) {
    const key = idOf(id), { promise: ended, reject } = Promise.withResolvers(), attempt = { id, name, key, at: ++count, isStopped: false };
    attempt.stop = () => { attempt.isStopped = true; attempts.delete(attempt); reject(cancelled('The data source was disconnected before its connection was ready.')); changed(); };
    attempts.add(attempt); changed();
    const run = (async () => {
      try {
        const opened = await work();
        if (!attempt.isStopped) lastOpened.set(key, attempt.at); else if (!(lastOpened.get(key) > attempt.at)) await close();
        return opened;
      } catch (error) {
        // Who asked twice gets one error for both.
        const failure = attempt.isStopped || toldErrors.has(error) ? undefined : toldOf(error);
        if (failure) { if (!silent.has(key)) toldErrors.add(error); tell(attempt, failure, failure.said); }
        throw error;
      } finally { attempts.delete(attempt); changed(); }
    })();
    run.catch(() => {});
    return Promise.race([run, ended]);
  }
  /** Connects a MySQL or MariaDB source by its profile manager. Its tunnel, its certificates and its password come before mysql-sources.js knows of it. */
  function connecting(source, work) {
    const since = mark();
    return opening(source, work, { toldOf(error) { const failure = failureOf(error); return FROM_OUTSIDE.has(failure.kind) && !isTold(error, since) ? { ...failure, said: failure.detail ?? failure.text } : undefined; } });
  }
  /** Gives up what is being opened, as the user wants no connection to this source. False when nothing was. */
  function stopOpening(id) {
    endedAt = ++count;
    const own = [...attempts].filter(attempt => attempt.key === idOf(id));
    for (const attempt of own) attempt.stop();
    return own.length > 0;
  }
  /** Follows each source that an adapter opens. */
  function follow(adapter) {
    const open = adapter.openSaved, openId = id => {
      const now = adapter.status ? adapter.status(id) : adapter.session?.(id) ?? adapter.active?.(id);
      return now?.profileId ?? now?.id;
    };
    adapter.openSaved = request => {
      const row = adapter.list().find(item => item.id === request?.id);
      return row ? opening({ id: row.id, name: row.profile.name }, () => open(request), { close: () => { if (openId(row.id) === row.id) return adapter.closeSaved(row.id); } }) : open(request);
    };
    return adapter;
  }

  // --- the state ---

  /** The connections of Database Explorer to a MySQL or MariaDB source: the one its statements use and the one that reads the schema. None after the server closed them. */
  function treeConnections({ db }) {
    const found = [];
    for (const ask of [() => db.getSessionState(db.sharedSessionId ?? 'default'), () => db.getMetadataSessionState()]) {
      try { const session = ask(); if (session.connected) found.push(session.connectionId ?? found.length); } catch { /* Nobody opened it yet. */ }
    }
    return found;
  }
  /** The states of the sources at this moment: a function of an id. */
  function snapshot() {
    const sources = mysql(), rows = new Map(others().map(row => [idOf(row.id), row]));
    return id => {
      const key = idOf(id), sessions = sessionsOf(id).filter(session => session.connected !== false), held = sessions.map(session => session.connectionId ?? `session ${session.id}`);
      const answer = ({ isBusy = false, ...state }) => ({ ...NONE, ...state, isBusy: isBusy || [...attempts].some(attempt => attempt.key === key), connections: state.isOpen || held.length ? new Set(held.concat(state.held)).size : undefined });
      if (sources?.has(id)) {
        const { phase, tree, session, readAt } = sources.stateOf(id), record = sources.record(id);
        return answer({ isBusy: phase === 'connecting' || phase === 'reading', hasSession: session || sessions.length > 0, isOpen: tree, isKnown: tree || session || readAt !== undefined || phase === 'kept',
          isWritable: record.profile?.writeProtection?.connectionReadOnly !== true && !isReadOnly(id), held: tree ? treeConnections(record) : [] });
      }
      const row = rows.get(key), isOpen = row ? Boolean(row.isOpen) : isActive(id);
      if (!row && !isOpen && !sessions.length) return NONE;
      const hasSession = sessions.length > 0 || Boolean(row?.hasSession);
      return answer({ hasSession, isOpen, isKnown: isOpen || hasSession || Boolean(row?.isKnown), isWritable: !isReadOnly(id), held: isOpen && (!row || row.holds) ? ['tree'] : [] });
    };
  }
  /** The mark of a row (rocketbrainFileColors.ts), or undefined. */
  const wordOf = ({ isBusy, hasSession, isOpen }) => isBusy ? 'busy' : hasSession ? 'connected' : isOpen ? 'open' : undefined;
  /** Whether Deactivate has something to end. */
  const isConnected = state => wordOf(state) !== undefined;
  /** The tooltip of a row: nothing for a source without a connection. */
  const tooltipOf = ({ connections }) => connections === undefined ? undefined : `${connections} connection${connections === 1 ? '' : 's'}`;

  // --- the status bar ---

  /** What is under way, the last one that began at the end: [{ id, name, text }]. */
  function activity() {
    const sources = mysql(), opened = new Map([...attempts].map(({ id, name, key }) => [key, { id, name, text: CONNECTING }])), running = [...opened.values()];
    for (const record of sources?.records() ?? []) {
      const { phase, reading, waitsFor } = sources.stateOf(record.id), own = opened.get(idOf(record.id)), named = waitsFor ? `Waiting until ${waitsFor} has been read` : reading && `Introspecting schema ${reading.schema}`;
      if (phase !== 'connecting' && phase !== 'reading') continue;
      // Its manager still waits for the default schema, which is read before others get the connection, or until another source has been read.
      if (own) { if (named) own.text = named; continue; }
      const engine = ENGINES[sources.peekHead(record.id)?.dialect];
      running.push({ id: record.id, name: record.profile?.name ?? record.label, text: named || (phase === 'connecting' ? CONNECTING : `Performing complete introspection${engine ? ` (${engine})` : ''}`) });
    }
    const keys = new Set(running.map(({ id }) => idOf(id)));
    for (const key of begun.keys()) if (!keys.has(key)) begun.delete(key);
    for (const key of keys) if (!begun.has(key)) begun.set(key, ++count);
    return running.sort((one, other) => begun.get(idOf(one.id)) - begun.get(idOf(other.id)));
  }
  /** Ends what the status bar names. Consoles and data tabs keep their connections, other than after Deactivate. False when nothing was under way. */
  async function stop(id) {
    const sources = mysql(), wasOpening = stopOpening(id); if (!sources?.has(id)) return wasOpening;
    const { connecting: attempt } = sources.record(id), { phase } = sources.stateOf(id);
    if (wasOpening || attempt) { withdraw(id); attempt?.stop(cancelled('The connection was stopped.')); return true; }
    return phase === 'reading' ? sources.stopReading(id) : false;
  }

  // A login can be waiting for credentials before the adapter reports a
  // connection. Consoles can also remain connected after the tree closes.
  function inUse(id) {
    return [...attempts].some(attempt => attempt.key === idOf(id)) || sessionsOf(id).some(session => session.connected !== false);
  }
  return { mark, isTold, unannounced, watch, opening, connecting, stopOpening, follow, snapshot, wordOf, isConnected, tooltipOf, activity, stop, inUse };
}

module.exports = { createSourceStates };
