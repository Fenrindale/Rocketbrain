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

function servicesSnapshot({ profiles = [], activeProfile, activeLabel, activeCatalog, sessions = [],
  profileSessions = [], documents = [], tableClients = [], defaultSession, introspectionSession,
  trusted = false, showInternalSessions = false, activeSessionMode } = {}) {
  const sourceById = new Map();
  for (const row of profiles) {
    const profile = row.profile || row;
    if (!profile?.id || sourceById.has(profile.id)) continue;
    sourceById.set(profile.id, {
      id: profile.id, name: profile.name, schema: profile.database, color: profile.color,
      revision: row.revision, activeCatalog: activeProfile?.id === profile.id && Boolean(activeCatalog),
      ...(activeProfile?.id === profile.id && activeCatalog && { catalogToken: activeCatalog }),
      saved: true, connected: row.connected === true, sessionControl: profile.sessionControl || 'legacy', sessions: []
    });
  }
  let activeId = activeProfile?.id;
  if (activeCatalog && activeId && !sourceById.has(activeId)) {
    sourceById.set(activeId, { id: activeId, name: activeProfile.name || activeLabel || 'Database',
      schema: activeProfile.database || activeCatalog.database, activeCatalog: true,
      catalogToken: activeCatalog, saved: false, sessionControl: activeProfile.sessionControl || 'legacy', sessions: [] });
  } else if (activeCatalog && !activeId) {
    activeId = '@active-catalog';
    sourceById.set(activeId, { id: activeId, name: activeLabel || activeCatalog.database || 'Database',
      schema: activeCatalog.database, activeCatalog: true, catalogToken: activeCatalog,
      saved: false, sessions: [] });
  }
  if (activeCatalog && activeId && activeSessionMode && sourceById.has(activeId)) {
    const source = sourceById.get(activeId);
    source.sessionControl = activeSessionMode.mode;
    if (activeSessionMode.pending) source.pendingSessionControl = activeSessionMode.pending;
  }
  const sessionById = new Map();
  for (const row of sessions) {
    if (!row?.id) continue;
    const sourceId = row.profile?.id || activeId;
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
  for (const [kind, row] of [['admin', defaultSession], ['introspection', introspectionSession]]) {
    if (!activeCatalog || !activeId || !row?.id || !sourceById.has(activeId)) continue;
    const sharedDefault = kind === 'admin' && ['single-shared', 'shared-introspection']
      .includes(sourceById.get(activeId).sessionControl);
    if (sessionById.has(row.id) || !showInternalSessions && !sharedDefault) continue;
    sessionById.set(row.id, { id: row.id, sourceId: activeId, connected: row.connected === true,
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
    if (row?.kind !== 'table' || !Number.isSafeInteger(row.resultId) || !row.sessionId ||
        !row.session || !activeCatalog || !activeId || !sourceById.has(activeId)) continue;
    let session = sessionById.get(row.sessionId);
    if (!session) {
      if (!row.keyset) continue;
      const state = row.session;
      session = { id: row.sessionId, sourceId: activeId, connected: state.connected === true,
        connectionId: state.connectionId ?? null, readOnly: state.readOnly === true,
        autocommit: state.autocommit, inTransaction: state.inTransaction === true,
        outcomeUnknown: state.outcomeUnknown === true, needsReconnect: state.needsReconnect === true,
        busy: state.busy === true, linkedEditors: 0, openEditors: 0,
        kind: 'tableSnapshot', transactionCapable: false, dedicated: false, clients: [] };
      sessionById.set(row.sessionId, session);
    }
    if (session.sourceId !== activeId || session.connectionId !== row.session.connectionId) continue;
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
