'use strict';

const { randomUUID } = require('node:crypto');
const { catalogNames } = require('./jdbc-schema-names');

// What only some reads have (jdbc-schema-names.js): a later one without it must not leave that of an earlier one there.
const NOTHING_READ = { schemas: undefined, schemasTruncated: undefined, others: undefined, withoutCurrent: undefined };
const LABELS = new Set(['name', 'group', 'color', 'comment', 'revision']);
/** Whether two saved states of a data source differ in what it is called and how it looks, and not in what its connections are made with. */
function isOnlyNamed(before, after) {
  const inOrder = (_key, value) => value && typeof value === 'object' && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).sort(([one], [other]) => one < other ? -1 : 1)) : value;
  const wayOf = entry => JSON.stringify(Object.fromEntries(Object.entries(entry).filter(([key]) => !LABELS.has(key))), inOrder);
  return Boolean(before && after) && wayOf(before) === wayOf(after);
}

/** Catalogs of one JDBC engine, indexed by saved data source. A command without
 * a row uses the most recently requested connection that is still open.
 * A command with a row never falls back to a different source. `scopeOf(id)`: the schemas that are read of a source (schema-scope.js).
 * `wayOf(id)`: the way of a saved source to its server (source-network.js), whose tunnel stays open for as long as the source is connected. */
function createEngineSessions({ trusted, stored, attempts, changed, read, project, scopeOf = () => undefined, wayOf = () => undefined }) {
  // `holds`: what ends the hold of a tunnel, by the attempt that has it until its connection is there.
  const sessions = new Map(), listeners = new Set(), opening = new Map(), refreshing = new Map(), holds = new Map();
  const end = entry => { const closing = entry.jdbc?.close(); return entry.leave ? Promise.resolve(closing).finally(entry.leave) : closing; };
  function latest() {
    let result;
    for (const entry of sessions.values()) if (!result || entry.turn > result.turn) result = entry;
    return result?.id;
  }
  function remove(id) {
    const old = sessions.get(id);
    if (!old) return;
    sessions.delete(id);
    refreshing.delete(id);
    for (const notify of listeners) notify(id);
    return end(old);
  }
  /** After a data source was saved: `before` and `after` are what is kept of it. Its connection goes on under another name, and ends where it would be another one now. */
  function saved(before, after) {
    const entry = sessions.get(after.id);
    if (before && isOnlyNamed(before, after)) {
      if (entry?.revision === before.revision) entry.revision = after.revision;
      // One that is still being made belongs to what was saved before, and would be refused at its end.
      if (opening.has(after.id)) attempts.stop(after.id);
      return;
    }
    attempts.stop(after.id);
    return remove(after.id);
  }
  function current(id = latest()) {
    trusted();
    const entry = sessions.get(id);
    if (!entry) return null;
    if (stored().some(item => item.id === id && item.revision === entry.revision)) return entry;
    // A different window edited or removed the source.
    void remove(id)?.catch(() => {});
    return null;
  }
  function closeSaved(id = latest() ?? [...opening.keys()].at(-1)) {
    trusted();
    if (!id) return;
    attempts.stop(id);
    if (!sessions.has(id)) return;
    const closing = remove(id);
    changed();
    return closing;
  }
  // Only another attempt on the same source waits. This also lets embedded
  // Derby finish releasing a file before another JVM tries to open it.
  function connect(id, work) {
    const previous = opening.get(id);
    const job = attempts.run(id, async (signal, turn) => {
      if (previous) await previous;
      signal.throwIfAborted();
      const way = wayOf(id);
      if (!way?.isTunnel) return work(signal, turn);
      holds.set(turn, await way.hold({ signal }));
      try { return await work(signal, turn); }
      finally { const leave = holds.get(turn); holds.delete(turn); await leave?.(); }
    });
    const done = job.catch(() => {});
    opening.delete(id);
    opening.set(id, done);
    void done.then(() => { if (opening.get(id) === done) opening.delete(id); });
    return job;
  }
  // A slow connect cannot take the place of a newer connect of the same source.
  function put(entry, catalog) {
    const old = sessions.get(entry.id);
    if (attempts.overtaken(old, entry, entry.turn)) {
      void entry.jdbc?.close().catch(() => {});
      return;
    }
    const leave = holds.get(entry.turn);
    sessions.set(entry.id, { ...entry, ...project(catalog, entry), ...(leave && { leave }), connectionId: randomUUID(), loadedAt: new Date().toISOString() });
    holds.delete(entry.turn);
    if (old) void Promise.resolve(end(old)).catch(() => {});
    changed();
  }
  /** Re-read the list after DDL using the existing approval and login. Never
   * install an answer from before a disconnect, a reconnect or a later read. */
  async function refreshCatalog(id, connectionId) {
    const opened = current(id);
    if (!opened || opened.connectionId !== connectionId) return;
    return attempts.run(id, async (signal, turn) => {
      refreshing.set(id, turn);
      try {
        const catalog = opened.jdbc ? await opened.jdbc.run({ operation: 'catalog', scope: scopeOf(id), signal }) : await read(opened, signal);
        if (signal.aborted || refreshing.get(id) !== turn || current(id) !== opened) return;
        const next = { ...opened, ...NOTHING_READ, ...project(catalog, opened), connectionId: randomUUID(), loadedAt: new Date().toISOString() };
        sessions.set(id, next);
        changed();
        return next.connectionId;
      } finally { if (refreshing.get(id) === turn) refreshing.delete(id); }
    });
  }
  function session(id) {
    const opened = current(id);
    return opened && { profileId: opened.id, revision: opened.revision,
      connectionId: opened.connectionId, connection: { ...opened.connection },
      objects: opened.objects.map(object => ({ ...object })), truncated: opened.truncated, ...catalogNames(opened) };
  }
  // Status, menu and tree checks do not need a copy of thousands of objects.
  function status(id) {
    const opened = current(id);
    return opened && { profileId: opened.id, revision: opened.revision, connectionId: opened.connectionId, loadedAt: opened.loadedAt };
  }
  function dispose() {
    attempts.stop();
    const closing = Array.from(sessions.keys(), remove);
    listeners.clear();
    return Promise.all([...closing, ...opening.values()]);
  }
  const onDidClose = notify => { listeners.add(notify); return { dispose: () => listeners.delete(notify) }; };
  const loginId = id => current(id)?.turn;
  return { connect, current, session, put, saved, remove, dispose, commands: { status, loginId, refreshCatalog, closeSaved, onDidClose, stopConnecting: attempts.stop, connectionPending: attempts.pending } };
}

module.exports = { createEngineSessions, isOnlyNamed };
