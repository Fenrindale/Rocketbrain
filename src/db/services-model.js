'use strict';

const path = require('node:path');

function clientLabel(uri, scheme) {
  if (scheme === 'untitled') return 'Untitled SQL console';
  const name = path.basename(String(uri).replace(/[?#].*$/, '').replaceAll('\\', '/'));
  try { return decodeURIComponent(name || 'SQL console'); }
  catch { return name || 'SQL console'; }
}

function sessionStatus(session) {
  if (session.outcomeUnknown) return 'Outcome unknown';
  if (session.needsReconnect) return 'Reconnect required';
  if (session.busy) return 'Working';
  if (!session.connected) return 'Disconnected';
  if (session.inTransaction) return 'Transaction active';
  return session.readOnly ? 'Read only' : session.autocommit === false ? 'Manual commit' : 'Connected';
}

/** The session the clients of a connection share: `default`, or `source-<n>` where each connection has a name of its own (mysql-sources.js). */
const isSharedSession = id => /^(?:default|source-\d+)$/u.test(id);

/**
 * connections: the sources whose tree is connected, as { id, profile, label, catalog, mode, defaultSession, introspectionSession }. The id is the `sourceId` of
 * their sessions, also of a source that was connected without being saved and has no profile. Without the list the fields of
 * the same names tell of the only one, which is in front. A session or a table without a `sourceId` is one of the source in front.
 */
function servicesSnapshot({ profiles = [], activeProfile, activeLabel, activeCatalog, sessions = [],
  profileSessions = [], documents = [], tableClients = [], defaultSession, introspectionSession,
  trusted = false, showInternalSessions = false, activeSessionMode, connections } = {}) {
  const UNSAVED = '@active-catalog', open = new Map();
  for (const one of connections ?? [{ profile: activeProfile, label: activeLabel, catalog: activeCatalog, mode: activeSessionMode, defaultSession, introspectionSession }]) {
    if (one.catalog) open.set(one.id || one.profile?.id || UNSAVED, one);
  }
  const sourceById = new Map();
  for (const row of profiles) {
    const profile = row.profile || row;
    if (!profile?.id || sourceById.has(profile.id)) continue;
    sourceById.set(profile.id, {
      id: profile.id, name: profile.name, schema: profile.database, color: profile.color,
      revision: row.revision, activeCatalog: open.has(profile.id),
      ...(open.has(profile.id) && { catalogToken: open.get(profile.id).catalog }),
      saved: true, connected: row.connected === true, sessionControl: profile.sessionControl || 'legacy', sessions: []
    });
  }
  const activeId = activeProfile?.id ?? [...open].find(([, one]) => !one.profile)?.[0];
  for (const [id, { id: own, profile, label, catalog, mode }] of open) {
    if (!sourceById.has(id)) sourceById.set(id, { id, name: profile?.name || label || (profile ? undefined : catalog.database) || 'Database',
      schema: profile?.database || catalog.database, activeCatalog: true, catalogToken: catalog, saved: false, ...(own && { openId: own }),
      ...(profile && { sessionControl: profile.sessionControl || 'legacy' }), sessions: [] });
    if (!mode) continue;
    const source = sourceById.get(id);
    source.sessionControl = mode.mode;
    if (mode.pending) source.pendingSessionControl = mode.pending;
  }
  const sessionById = new Map();
  for (const row of sessions) {
    if (!row?.id) continue;
    const sourceId = row.profile?.id || row.sourceId || activeId;
    if (!sourceId || !sourceById.has(sourceId)) continue;
    sessionById.set(row.id, { id: row.id, sourceId, connected: row.connected === true,
      connectionId: row.connectionId ?? null, readOnly: row.readOnly === true,
      autocommit: row.autocommit, inTransaction: row.inTransaction === true,
      outcomeUnknown: row.outcomeUnknown === true, needsReconnect: row.needsReconnect === true,
      busy: row.busy === true, linkedEditors: row.editorCount ?? 0, openEditors: row.openEditors ?? 0,
      kind: row.profile ? 'dedicated' : isSharedSession(row.id) ? 'shared' : 'editor', transactionCapable: true,
      dedicated: Boolean(row.profile), clients: [] });
  }
  for (const row of profileSessions) {
    if (!row?.id || !sourceById.has(row.profileId)) continue;
    const session = sessionById.get(row.id) || { id: row.id, sourceId: row.profileId, clients: [] };
    Object.assign(session, { sourceId: row.profileId, connected: row.connected === true,
      connectionId: row.connectionId ?? null, readOnly: row.readOnly === true,
      autocommit: row.autocommit, inTransaction: row.inTransaction === true,
      outcomeUnknown: row.outcomeUnknown === true, needsReconnect: row.needsReconnect === true,
      busy: row.busy === true, linkedEditors: row.linkedEditors,
      openEditors: row.openEditors,
      kind: !row.sessionControl || ['legacy', 'dedicated'].includes(row.sessionControl) ? 'dedicated' : 'shared',
      transactionCapable: (row.linkedEditors || 0) > 0, dedicated: true });
    sessionById.set(row.id, session);
  }
  for (const [sourceId, own] of open) for (const [kind, row] of [['admin', own.defaultSession], ['introspection', own.introspectionSession]]) {
    if (!row?.id) continue;
    const sharedDefault = kind === 'admin' && ['single-shared', 'shared-introspection']
      .includes(sourceById.get(sourceId).sessionControl);
    if (sessionById.get(row.id)?.sourceId === sourceId || !showInternalSessions && !sharedDefault) continue;
    // Such sessions of two sources have the same id. No editor works in them, so nothing looks for them by it.
    sessionById.set(sessionById.has(row.id) ? `${sourceId} ${row.id}` : row.id, { id: row.id, sourceId, connected: row.connected === true,
      connectionId: row.connectionId ?? null, readOnly: row.readOnly === true,
      autocommit: row.autocommit, inTransaction: row.inTransaction === true,
      outcomeUnknown: row.outcomeUnknown === true, needsReconnect: row.needsReconnect === true,
      busy: row.busy === true, linkedEditors: 0, openEditors: 0,
      kind: sharedDefault ? 'shared' : kind, transactionCapable: sharedDefault,
      dedicated: false, clients: [] });
  }
  for (const row of documents) {
    const session = sessionById.get(row.binding);
    if (!session || !row.uri || row.closed) continue;
    session.clients.push({ kind: 'sql', uri: row.uri, scheme: row.scheme,
      label: row.label || clientLabel(row.uri, row.scheme), open: row.open === true,
      sourceId: session.sourceId, sessionId: session.id });
  }
  for (const row of tableClients) {
    const own = row?.sourceId ?? activeId;
    if (row?.kind !== 'table' || !Number.isSafeInteger(row.resultId) || !row.sessionId ||
        !row.session || !open.has(own)) continue;
    let session = sessionById.get(row.sessionId);
    if (!session) {
      if (!row.keyset) continue;
      const state = row.session;
      session = { id: row.sessionId, sourceId: own, connected: state.connected === true,
        connectionId: state.connectionId ?? null, readOnly: state.readOnly === true,
        autocommit: state.autocommit, inTransaction: state.inTransaction === true,
        outcomeUnknown: state.outcomeUnknown === true, needsReconnect: state.needsReconnect === true,
        busy: state.busy === true, linkedEditors: 0, openEditors: 0,
        kind: 'tableSnapshot', transactionCapable: false, dedicated: false, clients: [] };
      sessionById.set(row.sessionId, session);
    }
    if (session.sourceId !== own || session.connectionId !== row.session.connectionId) continue;
    session.clients.push({ kind: 'table', resultId: row.resultId, table: row.table,
      schema: row.schema, label: [row.schema, row.table].filter(Boolean).join('.'),
      sourceId: session.sourceId, sessionId: session.id, open: true });
  }
  for (const session of sessionById.values()) {
    const source = sourceById.get(session.sourceId);
    if (!source) continue;
    session.status = sessionStatus(session);
    session.clients.sort((a, b) => Number(b.open) - Number(a.open) || a.label.localeCompare(b.label));
    session.unlistedClients = Math.max(0, (session.linkedEditors || 0) -
      session.clients.filter(client => client.kind === 'sql').length);
    source.sessions.push(session);
  }
  for (const source of sourceById.values()) {
    source.sessions.sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }));
    source.connectedSessions = source.sessions.filter(session => session.connected && !session.needsReconnect).length;
    source.status = !trusted ? 'Trust required' : source.connectedSessions ? `${source.connectedSessions} connected` :
      source.activeCatalog ? 'Active catalog' : source.connected ? 'Connected' : 'Disconnected';
  }
  return { trusted: trusted === true, sources: [...sourceById.values()] };
}

module.exports = { clientLabel, sessionStatus, servicesSnapshot };
