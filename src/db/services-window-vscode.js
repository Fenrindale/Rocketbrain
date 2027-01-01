'use strict';

const { clientLabel } = require('./services-model');
const { serviceRows, offReasons, createServiceMemory } = require('./services-rows');

// The extension's half of the Services window of the Database mode (desktop/workbench/rocketbrainDatabaseServices.ts). The workbench gets the
// rows whenever something in them changes and the log lines of the chosen row, and asks here for what its menus and buttons do.
const UPDATE = 'rocketbrain.desktop.dbServices.update', LINES = 'rocketbrain.desktop.dbServices.lines';
const LEVELS = [['DATABASE DEFAULT', 'Database Default'], ['READ UNCOMMITTED', 'Read Uncommitted'], ['READ COMMITTED', 'Read Committed'], ['REPEATABLE READ', 'Repeatable Read'], ['SERIALIZABLE', 'Serializable']];

/**
 * `observe()` is the snapshot of the plain tree (services-vscode.js), whose commands close a session and disconnect a source: `closeSession(node)` and
 * `disconnectSource(node)`. `clientId(uri, sessionId)` names a console in Output (results.js). `aboutSource(id)` => { engine, label, told }.
 */
function registerServicesWindow(vscode, { database, observe, closeSession, disconnectSource, clientId, aboutSource = () => undefined, getMode = () => 'all', delay = 60 }) {
  const port = database.servicePort, memory = createServiceMemory(), subscriptions = [];
  let closed = false, timer, sent, sentLines, watched, rows = [];

  const documents = () => (vscode.workspace.textDocuments ?? []).filter(document => !document.isClosed && document.languageId === 'sql');
  const documentOf = uri => documents().find(document => document.uri.toString() === uri);
  const openUris = () => new Set((vscode.window.tabGroups?.all ?? []).flatMap(group => group.tabs.map(tab => tab.input?.uri?.toString()).filter(Boolean)));

  function build() {
    if (vscode.workspace.isTrusted !== true) return [];
    const { sources } = observe(), known = new Set(), sessions = [], closedOnes = port.closedConsoles?.() ?? [];
    const consoleRow = (session, uri, label, isOpen) => ({ id: uri.toString(), kind: uri.scheme === 'file' && !port.sourceOf({ uri }) ? 'file' : 'console', uri: uri.toString(), isOpen, name: port.nameOf({ uri }) || label, log: clientId(uri.toString(), session.id) });
    for (const source of sources) for (const session of source.sessions) {
      const clients = session.clients.map(client => client.kind === 'table'
        ? { id: `table:${client.resultId}`, kind: 'table', name: client.table ?? client.label, resultId: client.resultId, log: undefined }
        : consoleRow(session, documentOf(client.uri)?.uri ?? vscode.Uri.parse(client.uri), client.label, client.open));
      // The editor of a console can be closed while its session, and an open transaction, live on. F4 opens it again.
      for (const { sessionId, uri } of closedOnes) if (sessionId === session.id && !clients.some(client => client.uri === uri.toString())) clients.push(consoleRow(session, uri, clientLabel(uri.toString(), uri.scheme), false));
      // A session that no editor uses is shown only when the setting asks for it, and then under the name of what it is for.
      const isInternal = ['admin', 'introspection'].includes(session.kind);
      sessions.push({ ...session, sourceId: source.id, kind: isInternal ? 'internal' : session.kind, clients, ...(isInternal && { name: session.kind }) });
      for (const client of clients) if (client.uri) known.add(client.uri);
    }
    for (const { key, clientId: log, sourceId, resultId, state = {} } of port.tables()) {
      const [, , , table] = JSON.parse(key);
      sessions.push({ id: key, sourceId, kind: 'table', connected: state.connected === true, busy: state.busy === true, autocommit: state.autocommit, inTransaction: Boolean(state.inTransaction),
        readOnly: state.readOnly === true, clients: [{ id: key, kind: 'table', name: table, resultId, log }] });
    }
    const open = openUris(), waiting = documents().flatMap(document => {
      const uri = document.uri.toString(), sourceId = !known.has(uri) && open.has(uri) && !port.isBound(document) ? port.sourceOf(document) : undefined;
      return sourceId ? [{ uri, sourceId, name: port.nameOf(document) ?? 'console' }] : [];
    });
    const saved = sources.map(({ id, name, revision, catalogToken, schema }) => { const about = aboutSource(id) ?? {}; return { id, name, revision, catalogToken, engine: about.engine, info: infoOf(about, schema) }; });
    return serviceRows({ sources: saved, sessions, waiting, entries: port.log(), memory });
  }
  /** The lines of Information. What the connection does not tell is left out. */
  function infoOf({ engine, label, told }, schema) {
    const fold = told?.names?.fold;
    return [['Dialect', label ?? engine], ['DBMS', told?.product && [told.product, told.version && `(ver. ${told.version})`].filter(Boolean).join(' ')],
      ['Case sensitivity', ['upper', 'lower'].includes(fold) && `plain=${fold}, delimited=exact`], ['Driver', told?.driver && [told.driver, told.driverVersion && `(ver. ${told.driverVersion})`].filter(Boolean).join(' ')],
      ['Schema', schema]].filter(([, value]) => typeof value === 'string' && value).map(([name, value]) => ({ name, value }));
  }

  const setting = (name, standard) => vscode.workspace.getConfiguration('rocketbrain.database').get(name, standard);
  function state() {
    rows = build();
    const front = vscode.window.activeTextEditor?.document?.uri?.toString();
    return { sources: rows.map(source => ({ ...source, catalogToken: undefined, sessions: source.sessions.map(session => ({ ...session, off: offReasons(session) })) })),
      front: rows.some(source => source.sessions.some(session => session.clients.some(client => client.uri === front))) ? front : undefined, resultsIn: setting('showResultsIn', 'databaseOutput'), ...(setting('newServicesTabPerSession', false) === true && { tabPerSession: true }) };
  }
  /** The log of a session or of one client. A console without a connection has the lines of the one it had. */
  function entriesOf(session, client) {
    const clients = session?.clients.filter(item => client === undefined || item.id === client) ?? [], logs = new Set(clients.map(item => item.log).filter(Boolean)), uris = new Set(session?.kind === 'waiting' ? clients.map(item => item.uri) : []);
    return port.log().filter(entry => logs.has(entry.clientId) || entry.clientUri !== undefined && uris.has(entry.clientUri));
  }
  /** Only what the window shows goes over: the lines of one session, or of one client of it. */
  function lines() {
    if (!watched) return undefined;
    const session = sessionOf(watched.sessionId, true);
    return { sessionId: watched.sessionId, clientId: watched.clientId, timestamps: setting('showTimestampForQueryOutput', true) !== false,
      softWrap: vscode.workspace.getConfiguration('rocketbrain.editor').get('consoleSoftWraps', false) === true,
      entries: entriesOf(session, watched.clientId).map(({ id, timestamp, finishedAt, status, message, schema, sourceLabel, sql, connected }) => ({ id, timestamp, finishedAt, status, message, prompt: schema || sourceLabel, sql, connected: connected === true })) };
  }
  async function send() {
    clearTimeout(timer); timer = undefined;
    if (closed || !['datagrip', 'all'].includes(getMode())) return;
    try {
      const next = state(), text = JSON.stringify(next);
      if (text !== sent) { sent = text; await vscode.commands.executeCommand(UPDATE, next); }
      const log = lines(), told = JSON.stringify(log);
      if (log && told !== sentLines) { sentLines = told; await vscode.commands.executeCommand(LINES, log); }
    } catch { sent = sentLines = undefined; }
  }
  /** The results of a client are asked for: its row is chosen, or they would stand behind another one. */
  async function reveal(log) {
    if (closed || !['datagrip', 'all'].includes(getMode())) return;
    const next = state();
    for (const source of rows) for (const session of source.sessions) for (const client of session.clients) if (client.log && client.log === log) {
      sent = JSON.stringify(next);
      try { await vscode.commands.executeCommand(UPDATE, { ...next, reveal: { sessionId: session.id, clientId: client.id } }); } catch { sent = undefined; }
      return;
    }
  }
  const later = () => { if (closed || timer) return; timer = setTimeout(() => { void send(); }, delay); timer.unref?.(); };

  function sessionOf(id, quiet = false) {
    for (const source of rows) for (const session of source.sessions) if (session.id === id) return Object.assign(session, { source });
    if (quiet) return undefined;
    throw Error('This session is not there any more.');
  }
  /** What the plain tree calls the row, for its commands. */
  const nodeOf = session => {
    const { sources } = observe(), source = sources.find(item => item.id === session.sourceId), row = source?.sessions.find(item => item.id === session.id);
    return { sourceId: session.sourceId, revision: source?.revision, catalogToken: source?.catalogToken, sessionId: session.id, connectionId: row?.connectionId };
  };
  function allowed(session, action) {
    const reason = offReasons(session)[action];
    if (reason) throw Error(reason);
    return session;
  }
  const consoleOf = session => { const client = session.clients.find(item => item.uri), document = client && documentOf(client.uri); if (!document) throw Error('Open the console of this session first.'); return document; };
  /** The editors of what was closed go with it, as in the original. */
  async function closeEditors(uris) {
    const tabs = (vscode.window.tabGroups?.all ?? []).flatMap(group => group.tabs).filter(tab => uris.has(tab.input?.uri?.toString()) && !tab.isDirty);
    if (tabs.length) await vscode.window.tabGroups.close(tabs, true);
  }
  async function close(session, isAgreed) {
    const uris = new Set(session.clients.flatMap(client => client.uri ?? []));
    if (session.kind === 'table') return database.closeServiceTable?.(session.id, isAgreed);
    if (session.kind !== 'waiting' && (await closeSession(nodeOf(session), { isAgreed }))?.state !== 'closed') return { state: 'retained' };
    await closeEditors(uris);
    return { state: 'closed' };
  }

  const actions = {
    /** The row whose lines the window shows; without a session none. */
    watch({ sessionId, clientId: client }) { watched = sessionId === undefined ? undefined : { sessionId, clientId: client }; sentLines = undefined; later(); },
    /** The results view stands beside the tree: it shows this client, with its tabs only, and leaves the focus where it is. */
    show({ sessionId, clientId: client }) {
      const session = sessionOf(sessionId), found = session.clients.find(item => item.id === client);
      if (found) port.showClient({ sessionId, uri: found.uri, clientId: found.log, resultId: found.uri ? undefined : found.resultId, label: found.name, sourceLabel: session.source.name });
    },
    clear({ sessionId }) { const session = sessionOf(sessionId); port.clearLog(session.kind === 'waiting' ? [...new Set(entriesOf(session).map(entry => entry.sessionId))] : [sessionId]); },
    async open({ sessionId, clientId: client }) {
      const session = sessionOf(sessionId), found = session.clients.find(item => item.id === client) ?? session.clients[0];
      if (found?.resultId !== undefined) return database.activateResult(found.resultId);
      if (!found?.uri) throw Error('This session has no editor.');
      return vscode.window.showTextDocument(await vscode.workspace.openTextDocument(vscode.Uri.parse(found.uri)), { preview: false });
    },
    async mode({ sessionId, auto }) {
      const session = allowed(sessionOf(sessionId), 'mode');
      if (session.kind === 'table') return port.tableTransaction(session.clients[0].log, auto ? 'auto' : 'manual');
      return port.setMode(sessionId, auto === true);
    },
    /** The levels of the engine with the one that is set. */
    async isolation({ sessionId }) {
      const session = allowed(sessionOf(sessionId), 'mode');
      // A data tab has none to choose, and those of a console are asked for through its editor.
      if (session.kind === 'table' || !session.clients.some(client => client.uri && documentOf(client.uri))) return { levels: [] };
      const observed = await vscode.commands.executeCommand('rocketbrain.consoleToolbar.transactionState', consoleOf(session).uri);
      const offered = observed?.transactionIsolations;
      return { observed, current: observed?.transactionIsolation, levels: LEVELS.filter(([level]) => level === 'DATABASE DEFAULT' || !Array.isArray(offered) || offered.includes(level)).map(([level, title]) => ({ level, title })) };
    },
    async setIsolation({ sessionId, level, observed }) {
      return vscode.commands.executeCommand('rocketbrain.consoleToolbar.setIsolation', { resource: consoleOf(allowed(sessionOf(sessionId), 'mode')).uri, observed, level });
    },
    async end({ sessionId, how }) {
      const action = how === 'commit' ? 'commit' : 'rollback', session = allowed(sessionOf(sessionId), action);
      if (session.kind === 'table') return port.tableTransaction(session.clients[0].log, action);
      return port.endTransaction(sessionId, action, nodeOf(session).connectionId ?? undefined);
    },
    async cancel({ sessionId }) { allowed(sessionOf(sessionId), 'cancel'); return port.cancel(sessionId); },
    rename({ sessionId, name }) { const session = allowed(sessionOf(sessionId), 'rename'), text = String(name ?? '').trim().slice(0, 100); if (text) memory.rename(session.id, text); },
    async close({ sessionId, isAgreed }) { return close(allowed(sessionOf(sessionId), 'close'), isAgreed === true); },
    async closeAll({ sourceId, isAgreed }) {
      const source = rows.find(item => item.id === sourceId);
      if (!source) throw Error('This data source has no sessions any more.');
      for (const session of source.sessions) if (session.kind !== 'internal' && (await close(allowed(session, 'close'), isAgreed === true))?.state === 'retained') return { state: 'retained' };
      return { state: 'closed' };
    },
    async deactivate({ sourceId }) { const { sources } = observe(), source = sources.find(item => item.id === sourceId); return disconnectSource({ sourceId, revision: source?.revision, catalogToken: source?.catalogToken }); },
    /** Without `target` the client gets a session of its own. */
    async move({ sessionId, clientId: client, target }) {
      const session = allowed(sessionOf(sessionId), 'switch'), found = session.clients.find(item => item.id === client);
      if (!found?.uri) throw Error('A data tab keeps the session it was opened with.');
      return port.moveConsole(found.uri, target);
    }
  };
  subscriptions.push(vscode.commands.registerCommand('rocketbrain.dbServices.window', async request => {
    const action = Object.hasOwn(actions, request?.do) ? actions[request.do] : undefined;
    if (!action) throw Error('Services does not know this action.');
    if (vscode.workspace.isTrusted !== true) throw Error('Trust this workspace before managing database sessions.');
    // The row may be older than the last change.
    if (request.do !== 'watch') rows = build();
    try { return await action(request); } finally { later(); }
  }), port.onDidChangeLog(later));
  // The data tabs of the other engines are known only here (live-table.js).
  if (database.onDidChangeSourceSessions) subscriptions.push(database.onDidChangeSourceSessions(() => later()));
  port.onReveal?.(reveal);
  later();
  return { state, send, later, dispose() { closed = true; clearTimeout(timer); for (const item of subscriptions) item.dispose(); } };
}

module.exports = { registerServicesWindow };
