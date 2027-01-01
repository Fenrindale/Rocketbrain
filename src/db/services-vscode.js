'use strict';

const { servicesSnapshot } = require('./services-model');
const { registerServicesWindow } = require('./services-window-vscode');

function registerDatabaseServices(context, vscode, { database, dbConnections, getMode = () => 'all', desktop = false }) {
  const subscriptions = [];
  const changed = new vscode.EventEmitter();
  let closed = false;
  let view;
  const { Collapsed, None } = vscode.TreeItemCollapsibleState;

  /** Every data source that has query consoles: those of MySQL and MariaDB, and the ones with a connection for each console. */
  const sources = () => [...dbConnections.list(), ...(dbConnections.liveConsoles?.rows() ?? []).map(row => ({ id: row.id, revision: row.revision,
    // A SQLite file has no connection beside those of its consoles.
    connected: row.engine !== 'sqlite' && row.active(), profile: { id: row.id, name: row.name, database: row.database } }))];

  function observe() {
    const trusted = !closed && vscode.workspace.isTrusted === true;
    const activeProfile = trusted ? database.activeConnectionProfile() : null;
    const activeCatalog = trusted ? database.liveCatalogIdentity() : null;
    const openUris = new Set((vscode.window.tabGroups?.all || []).flatMap(group =>
      group.tabs.map(tab => tab.input?.uri?.toString()).filter(Boolean)));
    const documents = trusted ? (vscode.workspace.textDocuments || []).flatMap(document => {
      if (document.isClosed || document.languageId !== 'sql') return [];
      try {
        const binding = database.sqlActionContext(document)?.binding;
        return binding ? [{ binding, uri: document.uri.toString(), scheme: document.uri.scheme,
          open: openUris.has(document.uri.toString()) }] : [];
      } catch { return []; }
    }) : [];
    return servicesSnapshot({ profiles: sources(), activeProfile,
      showInternalSessions: vscode.workspace.getConfiguration('rocketbrain.database')
        .get('showInternalSessionsInServices', false) === true,
      activeSessionMode: trusted ? database.activeSessionMode?.() : null,
      activeLabel: trusted ? database.source() : undefined, activeCatalog,
      ...(trusted && database.serviceConnections && { connections: database.serviceConnections() }),
      sessions: trusted ? database.sessions() : [],
      profileSessions: trusted ? database.profileSessionList() : [],
      tableClients: trusted ? database.serviceClients?.() || [] : [],
      defaultSession: trusted ? database.defaultServiceSession?.() : null,
      introspectionSession: trusted ? database.introspectionSession?.() : null,
      documents, trusted });
  }

  function sourceNode(source) {
    const node = new vscode.TreeItem(source.name, source.sessions.length ? Collapsed : None);
    node.id = 'db-services:source:' + source.id;
    node.kind = 'source';
    node.sourceId = source.id;
    node.revision = source.revision;
    node.catalogToken = source.catalogToken;
    node.contextValue = source.saved ? 'rocketbrain.dbServiceSourceSaved' : 'rocketbrain.dbServiceSourceActive';
    const pending = source.pendingSessionControl ?
      `Session control: ${source.sessionControl} → ${source.pendingSessionControl} after reconnect` : '';
    node.description = [source.status, source.schema, pending].filter(Boolean).join(' · ');
    node.tooltip = [source.name, source.schema, source.status, pending].filter(Boolean).join('\n');
    const tint = ['red', 'orange', 'yellow', 'green', 'blue', 'purple'].includes(source.color)
      ? new vscode.ThemeColor('charts.' + source.color) : undefined;
    node.iconPath = new vscode.ThemeIcon('database', tint);
    return node;
  }

  function sessionNode(source, session, parent) {
    const number = session.id.split('-').at(-1);
    const labels = { dedicated: 'Dedicated session ' + number, editor: 'Editor session ' + number,
      admin: 'Internal default (admin)', introspection: 'Introspection',
      tableSnapshot: 'Table snapshot ' + number.slice(0, 8) };
    const node = new vscode.TreeItem(labels[session.kind] || session.id,
      session.clients.length || session.unlistedClients ? Collapsed : None);
    node.id = 'db-services:session:' + (['admin', 'introspection'].includes(session.kind) ? source.id + ':' : '') + session.id;
    node.kind = 'session';
    node.parent = parent;
    node.sourceId = source.id;
    node.revision = source.revision;
    node.catalogToken = source.catalogToken;
    node.sessionId = session.id;
    node.connectionId = session.connectionId;
    node.dedicated = session.dedicated;
    node.sessionKind = session.kind;
    node.contextValue = session.transactionCapable
      ? 'rocketbrain.dbServiceSession' + (session.dedicated ? 'Dedicated' : 'Active') +
        (session.inTransaction && !session.outcomeUnknown && !session.needsReconnect && !session.busy ? 'Tx' : '')
      : session.kind === 'tableSnapshot' ? 'rocketbrain.dbServiceTableSnapshot' : 'rocketbrain.dbServiceInternal';
    node.description = [session.status, session.readOnly ? 'Read only' : 'Writes',
      `${session.openEditors || 0}/${session.linkedEditors || 0} editors open`].filter(Boolean).join(' · ');
    node.tooltip = [source.name, session.id, node.description].join('\n');
    node.iconPath = new vscode.ThemeIcon(session.outcomeUnknown || session.needsReconnect ? 'warning' :
      session.busy ? 'sync~spin' : !session.connected ? 'circle-slash' :
        session.kind === 'tableSnapshot' ? 'table' : session.kind === 'introspection' ? 'search' : 'terminal');
    if (session.clients.length || session.dedicated) {
      node.command = { command: 'rocketbrain.dbServices.revealSession', title: 'Jump to Session', arguments: [node] };
    }
    return node;
  }

  function clientNode(client, parent) {
    const node = new vscode.TreeItem(client.label, None);
    node.id = 'db-services:client:' + client.sessionId + ':' + (client.uri || 'table:' + client.resultId);
    node.kind = 'client';
    node.parent = parent;
    node.sourceId = client.sourceId;
    node.revision = parent.revision;
    node.catalogToken = parent.catalogToken;
    node.sessionId = client.sessionId;
    node.connectionId = parent.connectionId;
    node.uri = client.uri;
    node.clientKind = client.kind;
    node.resultId = client.resultId;
    node.contextValue = client.kind === 'table' ? 'rocketbrain.dbServiceTableClient' : 'rocketbrain.dbServiceClient';
    node.description = client.kind === 'table' ? 'Table editor' : client.open ? 'Open editor' : 'Linked editor';
    node.tooltip = client.kind === 'table' ? [client.schema, client.table, 'Table editor'].filter(Boolean).join(' · ') : client.uri;
    node.iconPath = new vscode.ThemeIcon(client.kind === 'table' ? 'table' : 'file-code');
    node.command = { command: 'rocketbrain.dbServices.jumpToClient', title: 'Jump to Source', arguments: [node] };
    return node;
  }

  const tree = {
    onDidChangeTreeData: changed.event,
    getTreeItem: item => item,
    getParent: item => item.parent,
    getChildren(parent) {
      const snapshot = observe();
      if (!parent) return snapshot.sources.map(sourceNode);
      const source = snapshot.sources.find(row => row.id === parent.sourceId);
      if (!source) return [];
      if (parent.kind === 'source') return source.sessions.map(session => sessionNode(source, session, parent));
      const session = source.sessions.find(row => row.id === parent.sessionId);
      if (!session) return [];
      const clients = session.clients.map(client => clientNode(client, parent));
      if (session.unlistedClients) {
        const node = new vscode.TreeItem(`${session.unlistedClients} linked editor${session.unlistedClients === 1 ? '' : 's'} not open`, None);
        node.id = 'db-services:unlisted:' + session.id;
        node.parent = parent;
        node.contextValue = 'rocketbrain.dbServiceUnlistedClient';
        node.iconPath = new vscode.ThemeIcon('info');
        clients.push(node);
      }
      return clients;
    }
  };

  // The window of the desktop workbench, drawn over this view (docs/desktop-05880-services.md).
  let desktopWindow;
  function refresh() { if (!closed) { changed.fire(); desktopWindow?.later(); } }
  function requireTrust() {
    if (closed || !vscode.workspace.isTrusted) throw Error('Trust this workspace before managing database sessions.');
  }
  function currentSource(node) {
    requireTrust();
    const source = observe().sources.find(row => row.id === node?.sourceId);
    if (!source || node?.revision !== undefined && source.revision !== node.revision ||
        node?.catalogToken && JSON.stringify(source.catalogToken) !== JSON.stringify(node.catalogToken)) {
      throw Error('The data source changed. Refresh Services and select it again.');
    }
    return source;
  }
  function currentSession(node) {
    const source = currentSource(node);
    const session = source.sessions.find(row => row.id === node?.sessionId);
    if (!session || session.connectionId !== node.connectionId) {
      throw Error('The database session changed. Refresh Services and select it again.');
    }
    return session;
  }
  function activeNode(node) { return node || view?.selection?.[0] || view?.activeItem; }
  async function openView(node) {
    if (getMode() !== 'datagrip' && getMode() !== 'all') return;
    await vscode.commands.executeCommand('rocketbrain.dbServices.focus');
    const target = activeNode(node);
    if (target) await view?.reveal(target, { select: true, focus: true });
  }
  async function openConsole(node) {
    requireTrust();
    const target = activeNode(node);
    const source = target ? currentSource(target) : undefined;
    if (source?.saved) return vscode.commands.executeCommand('rocketbrain.db.files.newConsole', { profileId: source.id });
    // The command works in the source that is in front.
    if (source?.openId) database.sources?.bringForward?.(source.openId);
    if (source) return vscode.commands.executeCommand('rocketbrain.openConsole');
    return vscode.commands.executeCommand('rocketbrain.db.files.newConsole');
  }
  async function revealSession(node) {
    const session = currentSession(activeNode(node));
    if (session.dedicated) return database.revealProfileSession({ profileId: session.sourceId,
      sessionId: session.id, expectedConnectionId: session.connectionId });
    const client = session.clients.find(row => row.open) || session.clients[0];
    if (!client) throw Error('This session has no open client.');
    return jumpToClient({ sourceId: session.sourceId, sessionId: session.id,
      connectionId: session.connectionId, revision: activeNode(node)?.revision,
      catalogToken: activeNode(node)?.catalogToken, uri: client.uri, resultId: client.resultId });
  }
  async function jumpToClient(node) {
    const target = activeNode(node);
    const session = currentSession(target);
    const client = session.clients.find(row => target.resultId !== undefined
      ? row.kind === 'table' && row.resultId === target.resultId
      : row.kind === 'sql' && row.uri === target.uri);
    if (!client) throw Error('The database client changed. Refresh Services and select it again.');
    if (client.kind === 'table') {
      await database.showResults();
      const current = currentSession(target);
      if (!current.clients.some(row => row.kind === 'table' && row.resultId === client.resultId)) {
        throw Error('The table editor changed. Refresh Services and select it again.');
      }
      return database.activateResult(client.resultId);
    }
    const document = (vscode.workspace.textDocuments || []).find(row => !row.isClosed && row.uri.toString() === client.uri);
    if (!document) throw Error('The SQL editor is closed. Refresh Services and select it again.');
    const editor = await vscode.window.showTextDocument(document, { preview: false });
    if (currentSession(target).clients.every(row => row.kind !== 'sql' || row.uri !== client.uri)) {
      throw Error('The SQL client changed while opening its editor. Refresh Services and select it again.');
    }
    return editor;
  }
  // `isAgreed`: the window has asked already, and said that open work is rolled back.
  async function closeSession(node, { isAgreed = false } = {}) {
    const session = currentSession(activeNode(node));
    if (!session.dedicated) throw Error('Close this active-catalog console through Manage Console Sessions.');
    const result = await database.closeProfileSession(
      { profileId: session.sourceId, sessionId: session.id, expectedConnectionId: session.connectionId },
      async risk => {
        if (isAgreed && !risk.outcomeUnknown) return true;
        const impact = [];
        if (risk.inTransaction) impact.push('Uncommitted work will be rolled back.');
        if (risk.outcomeUnknown) impact.push('An interrupted write may already have committed. Closing cannot resolve its outcome.');
        if (risk.editorCount > 1) impact.push(`All ${risk.editorCount} linked SQL editors will lose this session.`);
        return await vscode.window.showWarningMessage(impact.join(' '), { modal: true }, 'Close Session') === 'Close Session';
      });
    refresh();
    return result;
  }
  async function disconnectSource(node) {
    const source = currentSource(activeNode(node));
    const result = source.saved || source.openId ? await database.disconnectProfileSource(source.id, async risk => {
      const impact = [];
      if (risk.inTransaction) impact.push('Uncommitted work will be rolled back.');
      if (risk.outcomeUnknown) impact.push('An interrupted write may already have committed.');
      if (risk.editorCount) impact.push(`${risk.editorCount} linked SQL editors will lose their sessions.`);
      if (risk.hasDraft) impact.push('Changes in data tabs that are not submitted will be lost.');
      const approved = await vscode.window.showWarningMessage(`Disconnect ${source.name}?`,
        { modal: true, detail: impact.join(' ') }, 'Disconnect Data Source') === 'Disconnect Data Source';
      if (approved) currentSource(activeNode(node));
      return approved;
    }) : await vscode.commands.executeCommand('rocketbrain.disconnect');
    const live = dbConnections.liveConsoles, row = source.saved && live?.find(source.id), isEnded = result?.state === 'disconnected' || result?.state === 'already-disconnected';
    // As in Database Explorer, the connection it reads the source with ends together with those of the consoles.
    if (row) { if (isEnded) await live.close(row); }
    else if (source.saved && isEnded) {
      // Also a connection that is still being prepared: it would be there a moment after the source was disconnected.
      dbConnections.withdraw?.(source.id);
      await vscode.commands.executeCommand('rocketbrain.connections.expireSessionPassword', source.id);
    }
    refresh();
    return result;
  }
  async function transaction(node, action) {
    const session = currentSession(activeNode(node));
    if (!session.transactionCapable || !session.connected || !session.inTransaction ||
        session.outcomeUnknown || session.needsReconnect || session.busy) {
      throw Error('The selected session has no safe active transaction. Refresh Services and inspect it again.');
    }
    const result = await database.controlConsoleSession(session.id, action, session.connectionId);
    refresh();
    return result;
  }
  async function openOutput(node) {
    const target = activeNode(node);
    if (target?.kind === 'client') {
      const session = currentSession(target);
      const client = session.clients.find(row => target.resultId !== undefined
        ? row.kind === 'table' && row.resultId === target.resultId
        : row.kind === 'sql' && row.uri === target.uri);
      if (!client) throw Error('The database client changed. Refresh Services and select it again.');
      const source = currentSource(target);
      return vscode.commands.executeCommand('rocketbrain.showDatabaseOutput', {
        kind: 'client', sessionId: session.id, uri: client.uri, resultId: client.resultId,
        label: client.label, sourceLabel: source.name
      });
    }
    if (target?.kind === 'session') currentSession(target);
    else if (target?.kind === 'source') currentSource(target);
    return vscode.commands.executeCommand('rocketbrain.showDatabaseOutput');
  }
  function command(id, action) {
    subscriptions.push(vscode.commands.registerCommand(id, async (...args) => {
      try { return await action(...args); }
      catch (error) { if (!closed) await vscode.window.showErrorMessage('Database Services: ' + error.message); }
    }));
  }
  command('rocketbrain.dbServices.open', openView);
  command('rocketbrain.dbServices.refresh', refresh);
  command('rocketbrain.dbServices.openConsole', openConsole);
  command('rocketbrain.dbServices.revealSession', revealSession);
  command('rocketbrain.dbServices.jumpToClient', jumpToClient);
  command('rocketbrain.dbServices.closeSession', closeSession);
  command('rocketbrain.dbServices.disconnectSource', disconnectSource);
  command('rocketbrain.dbServices.commit', node => transaction(node, 'commit'));
  command('rocketbrain.dbServices.rollback', node => transaction(node, 'rollback'));
  command('rocketbrain.dbServices.openOutput', openOutput);
  view = vscode.window.createTreeView('rocketbrain.dbServices', { treeDataProvider: tree });
  subscriptions.push(view, database.onDidChangeDatabase(refresh), database.onDidChangeProfileSessions(refresh),
    dbConnections.onDidChange(refresh), ...(dbConnections.onDidChangeSources ? [dbConnections.onDidChangeSources(refresh)] : []), vscode.window.onDidChangeActiveTextEditor(refresh),
    vscode.workspace.onDidOpenTextDocument(refresh), vscode.workspace.onDidCloseTextDocument(refresh),
    vscode.workspace.onDidChangeConfiguration(event => {
      if (event.affectsConfiguration('rocketbrain.database.showInternalSessionsInServices')) refresh();
      else if (['rocketbrain.database.showResultsIn', 'rocketbrain.database.newServicesTabPerSession', 'rocketbrain.database.showTimestampForQueryOutput', 'rocketbrain.editor.consoleSoftWraps'].some(name => event.affectsConfiguration(name))) desktopWindow?.later();
    }));
  if (vscode.window.tabGroups?.onDidChangeTabs) subscriptions.push(vscode.window.tabGroups.onDidChangeTabs(refresh));
  if (vscode.workspace.onDidGrantWorkspaceTrust) subscriptions.push(vscode.workspace.onDidGrantWorkspaceTrust(refresh));
  if (database.onDidCompleteUserSql) subscriptions.push(database.onDidCompleteUserSql(refresh));
  let timer;
  const updatePolling = () => {
    clearInterval(timer);
    timer = view.visible ? setInterval(refresh, 2000) : undefined;
    timer?.unref?.();
  };
  subscriptions.push(view.onDidChangeVisibility(updatePolling));
  updatePolling();
  if (desktop && database.servicePort) desktopWindow = registerServicesWindow(vscode, { database, observe, closeSession, disconnectSource, clientId: database.servicePort.clientId, getMode, aboutSource: id => {
    const own = dbConnections.list().find(item => item.id === id), row = own ? undefined : dbConnections.liveConsoles?.find(id);
    // A MySQL or MariaDB source keeps what it was told. The other engines tell it with each connection, a console as well as Database Explorer.
    const head = own && database.sources?.has(id) ? database.sources.peekHead(id) : undefined, engine = head?.dialect ?? own?.profile?.provider ?? 'mysql', dialect = engine === 'mariadb' ? 'MariaDB' : 'MySQL';
    return own ? { engine, label: dialect, told: head?.serverVersion && { product: dialect, version: head.serverVersion } }
      : row && { engine: row.engine, label: row.label, told: database.servicePort.serverOf(id) ?? (row.told && row.active() ? row.told() : undefined) };
  } });
  const api = { tree, observe, refresh, window: desktopWindow, async dispose() {
    if (closed) return;
    closed = true;
    clearInterval(timer);
    desktopWindow?.dispose();
    for (const subscription of subscriptions) subscription.dispose();
    changed.dispose();
  } };
  context.subscriptions.push(api);
  return api;
}

module.exports = { registerDatabaseServices };
