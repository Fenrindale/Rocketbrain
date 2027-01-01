'use strict';

const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { createLiveConsoles } = require('../src/db/live/live-consoles');
const { servicesSnapshot } = require('../src/db/services-model');
const { registerDatabaseServices } = require('../src/db/services-vscode');
const { sqliteConsole } = require('./helpers/result-console');

const profile = (id, name) => ({ id, name, database: 'app', color: 'none' });
const state = (id, extras = {}) => ({ id, connected: true, readOnly: true, connectionId: 101,
  editorCount: 1, openEditors: 1, ...extras });

test('Services groups actual active and dedicated sessions with their bound SQL clients', () => {
  const snapshot = servicesSnapshot({ trusted: true,
    profiles: [{ id: 'primary', revision: 2, profile: profile('primary', 'Primary') },
      { id: 'second', revision: 1, profile: profile('second', 'Second') }],
    activeProfile: profile('primary', 'Primary'), activeCatalog: { connection: 'catalog', epoch: 4, database: 'app' },
    sessions: [state('console-1'), state('profile-console-2', { profile: profile('second', 'Second'),
      inTransaction: true, readOnly: false, autocommit: false, editorCount: 2, openEditors: 1 })],
    profileSessions: [{ id: 'profile-console-2', profileId: 'second', connected: true, connectionId: 101, readOnly: false,
      inTransaction: true, linkedEditors: 2, openEditors: 1 }],
    documents: [
      { uri: 'untitled:SQL-1', scheme: 'untitled', binding: 'console-1', open: true },
      { uri: 'file:///workspace/report.sql', scheme: 'file', binding: 'profile-console-2', open: true },
      { uri: 'file:///workspace/unrelated.sql', scheme: 'file', binding: 'missing', open: true }
    ] });
  assert.equal(snapshot.sources.length, 2);
  assert.equal(snapshot.sources[0].status, '1 connected');
  assert.equal(snapshot.sources[0].sessions[0].clients[0].label, 'Untitled SQL console');
  assert.equal(snapshot.sources[1].sessions.length, 1);
  assert.equal(snapshot.sources[1].sessions[0].status, 'Transaction active');
  assert.equal(snapshot.sources[1].sessions[0].clients[0].label, 'report.sql');
  assert.equal(snapshot.sources[1].sessions[0].unlistedClients, 1);
  assert.equal(snapshot.sources[0].sessions[0].dedicated, false);
  assert.equal(snapshot.sources[1].sessions[0].dedicated, true);
});

test('Services knows the session a connection shares, also where each connection has a name of its own for it', () => {
  const { sources } = servicesSnapshot({ trusted: true, profiles: [{ profile: profile('one', 'One') }], activeProfile: profile('one', 'One'), activeCatalog: { database: 'app' },
    sessions: ['default', 'source-3', 'source-x', 'console-1'].map(id => state(id)) });
  assert.deepEqual(Object.fromEntries(sources[0].sessions.map(({ id, kind }) => [id, kind])), { default: 'shared', 'source-3': 'shared', 'source-x': 'editor', 'console-1': 'editor' });
});

test('a source that was connected without being saved has its sessions in Services, and its own actions also when another one is in front', async () => {
  const catalog = { sourceId: 'unsaved:1', connection: 'x', epoch: 1, database: 'app' }, open = { id: 'unsaved:1', label: 'root@127.0.0.1', catalog, introspectionSession: state('meta', { connectionId: 8 }) };
  const table = { kind: 'table', resultId: 4, table: 'cups', schema: 'app', sourceId: 'unsaved:1', sessionId: 'table-1', session: state('table-1', { connectionId: 9 }) };
  const rows = { connections: [open], sessions: [state('table-1', { connectionId: 9, sourceId: 'unsaved:1' }), state('console-1', { connectionId: 10, sourceId: 'unsaved:1' })], tableClients: [table] };
  const { sources } = servicesSnapshot({ trusted: true, activeCatalog: catalog, ...rows, documents: [{ uri: 'untitled:SQL-1', scheme: 'untitled', binding: 'console-1', open: true }] });
  assert.deepEqual(sources.map(({ id, name, saved, sessions }) => [id, name, saved, sessions.map(one => [one.id, one.clients.map(client => client.label)])]),
    [['unsaved:1', 'root@127.0.0.1', false, [['console-1', ['Untitled SQL console']], ['table-1', ['app.cups']]]]]);

  const h = host();
  Object.assign(h.data, { sessions: rows.sessions, profileSessions: [] });
  Object.assign(h.database, { serviceConnections: () => [{ id: 'one', profile: profile('one', 'One'), catalog: { connection: 'catalog', epoch: 1, database: 'app' } }, open], sources: { bringForward: id => { h.calls.push(['front', id]); } } });
  registerDatabaseServices({ subscriptions: [] }, h.vscode, { database: h.database, dbConnections: h.dbConnections, getMode: () => 'datagrip' });
  const node = h.vscode.view.treeDataProvider.getChildren().find(row => row.sourceId === 'unsaved:1');
  await h.handlers.get('rocketbrain.dbServices.openConsole')(node); await h.handlers.get('rocketbrain.dbServices.disconnectSource')(node);
  assert.deepEqual(h.calls.filter(([kind, id]) => ['front', 'disconnectSource'].includes(kind) || id?.startsWith?.('rocketbrain.openConsole') || id === 'rocketbrain.disconnect'),
    [['front', 'unsaved:1'], ['command', 'rocketbrain.openConsole'], ['disconnectSource', 'unsaved:1']]);
});

test('Services marks uncertain and reconnect-required sessions without claiming they are live', () => {
  const snapshot = servicesSnapshot({ trusted: true, profiles: [{ profile: profile('one', 'One') }],
    activeProfile: profile('one', 'One'), activeCatalog: { database: 'app' },
    sessions: [state('console-1', { connected: false, needsReconnect: true, outcomeUnknown: true })] });
  assert.equal(snapshot.sources[0].connectedSessions, 0);
  assert.equal(snapshot.sources[0].sessions[0].status, 'Outcome unknown');
  assert.equal(snapshot.sources[0].status, 'Active catalog');
});

test('Services does not offer transaction controls for a retained session without SQL clients', () => {
  const snapshot = servicesSnapshot({ trusted: true,
    profiles: [{ profile: profile('one', 'One') }],
    profileSessions: [{ id: 'profile-console-7', profileId: 'one', connectionId: 17,
      connected: true, inTransaction: true, linkedEditors: 0, openEditors: 0 }] });
  assert.equal(snapshot.sources[0].sessions[0].transactionCapable, false);
});

test('Services distinguishes actual admin, introspection, editor, and table snapshot connections', () => {
  const catalog = { connection: 'catalog', epoch: 7, database: 'app' };
  const snapshot = servicesSnapshot({ trusted: true, showInternalSessions: true,
    profiles: [{ id: 'one', revision: 1, profile: profile('one', 'One') }],
    activeProfile: profile('one', 'One'), activeCatalog: catalog,
    sessions: [state('console-1')],
    defaultSession: state('default', { connectionId: 201, editorCount: 0, openEditors: 0 }),
    introspectionSession: state('__rocketbrain_metadata__', { connectionId: 301, editorCount: 0, openEditors: 0 }),
    documents: [{ uri: 'file:///workspace/console.sql', scheme: 'file', binding: 'console-1', open: true }],
    tableClients: [
      { kind: 'table', resultId: 4, schema: 'app', table: 'items', sessionId: 'console-1',
        session: state('console-1') },
      { kind: 'table', resultId: 5, schema: 'app', table: 'items', sessionId: 'keyset:abc', keyset: true,
        session: state('keyset:abc', { connectionId: 401, editorCount: 0, openEditors: 0, inTransaction: true }) },
      { kind: 'table', resultId: 6, schema: 'app', table: 'stale', sessionId: 'console-1',
        session: state('console-1', { connectionId: 999 }) }
    ] });
  const sessions = new Map(snapshot.sources[0].sessions.map(row => [row.kind, row]));
  assert.deepEqual([...sessions.keys()].sort(), ['admin', 'editor', 'introspection', 'tableSnapshot']);
  assert.equal(sessions.get('admin').transactionCapable, false);
  assert.equal(sessions.get('introspection').connectionId, 301);
  assert.equal(sessions.get('editor').clients.length, 2);
  assert.equal(sessions.get('editor').unlistedClients, 0);
  assert.equal(sessions.get('tableSnapshot').clients[0].resultId, 5);
  assert.equal(sessions.get('tableSnapshot').transactionCapable, false);
  assert.equal(snapshot.sources[0].connectedSessions, 4);
  assert.equal(sessions.get('editor').clients.some(client => client.table === 'stale'), false);
});

test('Services hides separate internal sessions until the Output and Results option is enabled', () => {
  const activeProfile = { ...profile('one', 'One'), sessionControl: 'shared-introspection' };
  const input = { trusted: true, profiles: [{ profile: activeProfile }], activeProfile,
    activeCatalog: { database: 'app' },
    defaultSession: state('default', { connectionId: 201 }),
    introspectionSession: state('__rocketbrain_metadata__', { connectionId: 301 }) };
  const visible = servicesSnapshot(input).sources[0].sessions;
  assert.deepEqual(visible.map(row => row.kind), ['shared']);
  const withInternals = servicesSnapshot({ ...input, showInternalSessions: true }).sources[0].sessions;
  assert.deepEqual(withInternals.map(row => row.kind).sort(), ['introspection', 'shared']);
  const dedicated = { ...activeProfile, sessionControl: 'dedicated' };
  assert.deepEqual(servicesSnapshot({ ...input, profiles: [{ profile: dedicated }], activeProfile: dedicated,
    showInternalSessions: false }).sources[0].sessions, []);
});

function host() {
  class EventEmitter {
    constructor() { this.listeners = new Set(); this.event = listener => {
      this.listeners.add(listener); return { dispose: () => this.listeners.delete(listener) };
    }; }
    fire(value) { for (const listener of this.listeners) listener(value); }
    dispose() { this.listeners.clear(); }
  }
  class TreeItem {
    constructor(label, collapsibleState) { this.label = label; this.collapsibleState = collapsibleState; }
  }
  class ThemeIcon { constructor(id, color) { Object.assign(this, { id, color }); } }
  class ThemeColor { constructor(id) { this.id = id; } }
  const handlers = new Map(), errors = [], calls = [];
  const disposable = () => ({ dispose() {} });
  const tabs = new EventEmitter(), activeEditors = new EventEmitter(), opened = new EventEmitter(), closed = new EventEmitter();
  const configurationChanged = new EventEmitter();
  const viewVisibility = new EventEmitter();
  const data = { showInternalSessions: false };
  const vscode = {
    EventEmitter, TreeItem, ThemeIcon, ThemeColor, TreeItemCollapsibleState: { Collapsed: 1, None: 0 },
    workspace: { isTrusted: true, textDocuments: [], onDidOpenTextDocument: opened.event,
      onDidCloseTextDocument: closed.event, onDidChangeConfiguration: configurationChanged.event,
      getConfiguration: section => ({ get: (key, fallback) =>
        section === 'rocketbrain.database' && key === 'showInternalSessionsInServices'
          ? data.showInternalSessions : fallback }) },
    window: { tabGroups: { all: [], onDidChangeTabs: tabs.event }, onDidChangeActiveTextEditor: activeEditors.event,
      onDidChangeVisibility: viewVisibility.event, showErrorMessage: async message => { errors.push(message); },
      showWarningMessage: async (_message, _options, action) => action,
      showTextDocument: async document => { calls.push(['showDocument', document.uri.toString()]); },
      createTreeView: (_id, { treeDataProvider }) => {
        const view = { visible: false, activeItem: null, selection: [], treeDataProvider,
          onDidChangeVisibility: viewVisibility.event, reveal: async item => { calls.push(['reveal', item.id]); },
          dispose() {} };
        vscode.view = view;
        return view;
      } },
    commands: { registerCommand(id, action) { handlers.set(id, action); return disposable(); },
      async executeCommand(id, ...args) { calls.push(['command', id, ...args]);
        return handlers.has(id) ? handlers.get(id)(...args) : undefined; } }
  };
  const databaseChanged = new EventEmitter(), sessionsChanged = new EventEmitter(),
    profilesChanged = new EventEmitter(), completedSql = new EventEmitter();
  Object.assign(data, { profiles: [{ id: 'one', revision: 1, profile: profile('one', 'One') }],
    sessions: [state('profile-console-1', { profile: profile('one', 'One'), inTransaction: true, readOnly: false })],
    profileSessions: [{ id: 'profile-console-1', profileId: 'one', connected: true, connectionId: 101, readOnly: false,
      inTransaction: true, linkedEditors: 1, openEditors: 1 }], controls: [] });
  const database = {
    activeConnectionProfile: () => profile('one', 'One'), liveCatalogIdentity: () => ({ connection: 'catalog', epoch: 1, database: 'app' }),
    source: () => 'One', sessions: () => data.sessions, profileSessionList: () => data.profileSessions,
    sqlActionContext: () => ({ binding: 'profile-console-1' }),
    onDidChangeDatabase: databaseChanged.event, onDidChangeProfileSessions: sessionsChanged.event,
    onDidCompleteUserSql: completedSql.event,
    controlConsoleSession: async (id, action, connectionId) => { data.controls.push([id, action, connectionId]); },
    serviceClients: () => data.tableClients || [],
    defaultServiceSession: () => data.defaultSession || null,
    introspectionSession: () => data.introspectionSession || null,
    showResults: async () => { calls.push(['showResults']); data.onShowResults?.(); },
    activateResult: id => { calls.push(['activateResult', id]); },
    disconnectProfileSource: async id => { calls.push(['disconnectSource', id]); return { state: 'disconnected' }; },
    closeProfileSession: async (target, confirm) => { calls.push(['closeSession', target]);
      if (await confirm({ inTransaction: true, outcomeUnknown: false, editorCount: 1 })) return { state: 'closed' };
      return { state: 'retained' }; },
    revealProfileSession: async target => { calls.push(['revealSession', target]); }
  };
  const dbConnections = { list: () => data.profiles, onDidChange: profilesChanged.event, withdraw: id => { calls.push(['withdraw', id]); } };
  return { vscode, database, dbConnections, data, calls, errors, handlers, configurationChanged };
}

test('Services routes selected session actions and rejects a stale connection identity', async () => {
  const h = host();
  const api = registerDatabaseServices({ subscriptions: [] }, h.vscode,
    { database: h.database, dbConnections: h.dbConnections, getMode: () => 'datagrip' });
  const [source] = api.tree.getChildren();
  const [session] = api.tree.getChildren(source);
  await h.handlers.get('rocketbrain.dbServices.commit')(session);
  assert.deepEqual(h.data.controls, [['profile-console-1', 'commit', 101]]);
  assert.equal(session.contextValue, 'rocketbrain.dbServiceSessionDedicatedTx');
  await h.handlers.get('rocketbrain.dbServices.revealSession')(session);
  assert.deepEqual(h.calls.find(call => call[0] === 'revealSession')[1],
    { profileId: 'one', sessionId: 'profile-console-1', expectedConnectionId: 101 });
  h.data.sessions[0] = { ...h.data.sessions[0], connectionId: 202 };
  h.data.profileSessions[0] = { ...h.data.profileSessions[0], connectionId: 202 };
  await h.handlers.get('rocketbrain.dbServices.rollback')(session);
  assert.deepEqual(h.data.controls, [['profile-console-1', 'commit', 101]]);
  assert.match(h.errors.at(-1), /session changed/);
  h.vscode.workspace.isTrusted = false;
  assert.equal(api.observe().sources[0].sessions.length, 0);
  assert.equal(api.observe().sources[0].status, 'Trust required');
  await h.handlers.get('rocketbrain.dbServices.openConsole')(source);
  assert.match(h.errors.at(-1), /Trust this workspace/);
  await api.dispose();
});

test('the Services window calls a source MariaDB before its server has told so, and believes the server', async () => {
  const h = host(), heads = new Map(), nothing = { dispose() {} }; h.vscode.Uri ??= { parse: text => ({ toString: () => text, scheme: 'file' }) };
  h.data.profiles[0].profile = { ...h.data.profiles[0].profile, provider: 'mariadb' };
  h.database.servicePort = { clientId: (uri, id) => `${id}|${uri}`, log: () => [], onDidChangeLog: () => nothing, tables: () => [], nameOf: () => 'console', sourceOf: () => 'one', isBound: () => true, serverOf: () => undefined };
  h.database.sources = { has: () => true, peekHead: id => heads.get(id) };
  const api = registerDatabaseServices({ subscriptions: [] }, h.vscode, { database: h.database, dbConnections: h.dbConnections, getMode: () => 'datagrip', desktop: true });
  try {
    const told = () => api.window.state().sources[0].info.filter(line => ['Dialect', 'DBMS'].includes(line.name)).map(line => line.value);
    assert.deepEqual(told(), ['MariaDB']); heads.set('one', { dialect: 'mysql', serverVersion: '8.4.13' }); assert.deepEqual(told(), ['MySQL', 'MySQL (ver. 8.4.13)']);
  } finally { await api.dispose(); }
});

test('Services opens Database Output for the exact SQL client and rejects stale source nodes', async () => {
  const h = host();
  h.vscode.workspace.textDocuments = [{ languageId: 'sql', isClosed: false,
    uri: { scheme: 'file', toString: () => 'file:///workspace/console.sql' } }];
  const api = registerDatabaseServices({ subscriptions: [] }, h.vscode,
    { database: h.database, dbConnections: h.dbConnections, getMode: () => 'datagrip' });
  const [source] = api.tree.getChildren();
  const [session] = api.tree.getChildren(source);
  const [client] = api.tree.getChildren(session);
  assert.equal(client.kind, 'client');
  await h.handlers.get('rocketbrain.dbServices.openOutput')(client);
  assert.deepEqual(h.calls.find(call => call[1] === 'rocketbrain.showDatabaseOutput'),
    ['command', 'rocketbrain.showDatabaseOutput', {
      kind: 'client', sessionId: 'profile-console-1', uri: 'file:///workspace/console.sql',
      resultId: undefined, label: 'console.sql', sourceLabel: 'One'
    }]);
  h.data.profiles[0] = { ...h.data.profiles[0], revision: 2 };
  await h.handlers.get('rocketbrain.dbServices.openOutput')(client);
  assert.match(h.errors.at(-1), /data source changed/i);
  assert.equal(h.calls.filter(call => call[1] === 'rocketbrain.showDatabaseOutput').length, 1);
  await api.dispose();
});

test('Services closes only the selected dedicated session and rejects an outdated data source', async () => {
  const h = host();
  const api = registerDatabaseServices({ subscriptions: [] }, h.vscode,
    { database: h.database, dbConnections: h.dbConnections, getMode: () => 'datagrip' });
  const [source] = api.tree.getChildren();
  const [session] = api.tree.getChildren(source);
  await h.handlers.get('rocketbrain.dbServices.closeSession')(session);
  const close = h.calls.find(call => call[0] === 'closeSession');
  assert.deepEqual(close[1], { profileId: 'one', sessionId: 'profile-console-1', expectedConnectionId: 101 });
  h.data.profiles[0] = { ...h.data.profiles[0], revision: 2 };
  await h.handlers.get('rocketbrain.dbServices.openConsole')(source);
  assert.match(h.errors.at(-1), /data source changed/);
  assert.equal(h.calls.filter(call => call[1] === 'rocketbrain.db.files.newConsole').length, 0);
  await api.dispose();
});

test('Services jumps to the selected table result and rejects internal transaction controls', async () => {
  const h = host();
  h.data.showInternalSessions = true;
  h.data.tableClients = [{ kind: 'table', resultId: 8, schema: 'app', table: 'orders',
    sessionId: 'profile-console-1', session: state('profile-console-1',
      { profile: profile('one', 'One'), inTransaction: true, readOnly: false }) }];
  h.data.defaultSession = state('default', { connectionId: 500, inTransaction: true });
  const api = registerDatabaseServices({ subscriptions: [] }, h.vscode,
    { database: h.database, dbConnections: h.dbConnections, getMode: () => 'datagrip' });
  const [source] = api.tree.getChildren();
  const sessions = api.tree.getChildren(source);
  const admin = sessions.find(node => node.sessionKind === 'admin');
  const dedicated = sessions.find(node => node.sessionKind === 'dedicated');
  const [table] = api.tree.getChildren(dedicated);
  assert.equal(table.description, 'Table editor');
  await h.handlers.get('rocketbrain.dbServices.jumpToClient')(table);
  assert.ok(h.calls.some(call => call[0] === 'activateResult' && call[1] === 8));
  await h.handlers.get('rocketbrain.dbServices.commit')(admin);
  assert.equal(h.data.controls.length, 0);
  assert.match(h.errors.at(-1), /no safe active transaction/);
  h.data.onShowResults = () => { h.data.tableClients = []; };
  await h.handlers.get('rocketbrain.dbServices.jumpToClient')(table);
  assert.match(h.errors.at(-1), /table editor changed/);
  assert.equal(h.calls.filter(call => call[0] === 'activateResult').length, 1);
  await api.dispose();
});

test('Services reads the internal-session option and refreshes when Settings changes', async () => {
  const h = host();
  h.data.introspectionSession = state('__rocketbrain_metadata__', { connectionId: 301 });
  const api = registerDatabaseServices({ subscriptions: [] }, h.vscode,
    { database: h.database, dbConnections: h.dbConnections, getMode: () => 'datagrip' });
  let refreshes = 0;
  api.tree.onDidChangeTreeData(() => refreshes++);
  assert.equal(api.observe().sources[0].sessions.some(row => row.kind === 'introspection'), false);
  h.data.showInternalSessions = true;
  h.configurationChanged.fire({ affectsConfiguration: key =>
    key === 'rocketbrain.database.showInternalSessionsInServices' });
  assert.equal(refreshes, 1);
  assert.equal(api.observe().sources[0].sessions.some(row => row.kind === 'introspection'), true);
  await api.dispose();
});

test('Services keeps source actions scoped to the selected saved profile and rejects stale child nodes', async () => {
  const h = host();
  h.data.profiles.push({ id: 'two', revision: 3, profile: profile('two', 'Two') });
  h.data.sessions.push(state('profile-console-2', { profile: profile('two', 'Two'), connectionId: 202 }));
  h.data.profileSessions.push({ id: 'profile-console-2', profileId: 'two', connected: true,
    connectionId: 202, readOnly: true, linkedEditors: 1, openEditors: 1 });
  const api = registerDatabaseServices({ subscriptions: [] }, h.vscode,
    { database: h.database, dbConnections: h.dbConnections, getMode: () => 'datagrip' });
  const [, second] = api.tree.getChildren();
  const [secondSession] = api.tree.getChildren(second);
  h.vscode.view.selection = [second];
  await h.handlers.get('rocketbrain.dbServices.openConsole')();
  assert.deepEqual(h.calls.find(call => call[1] === 'rocketbrain.db.files.newConsole')?.[2], { profileId: 'two' });
  await h.handlers.get('rocketbrain.dbServices.disconnectSource')(second);
  assert.deepEqual(h.calls.find(call => call[0] === 'disconnectSource'), ['disconnectSource', 'two']);
  // Also a connection that is only being prepared is not wanted any more.
  assert.deepEqual(h.calls.filter(call => call[0] === 'withdraw'), [['withdraw', 'two']]);
  h.data.profiles[1] = { ...h.data.profiles[1], revision: 4 };
  await h.handlers.get('rocketbrain.dbServices.revealSession')(secondSession);
  assert.match(h.errors.at(-1), /data source changed/);
  await api.dispose();
});

/** Services beside the real workbench with a real console on a SQLite file. `other` are the saved data sources of the other engines. */
async function besideConsole(t, other = {}) {
  const used = await sqliteConsole(t, 'create table crate(id integer); insert into crate values (1)'), { shell, api } = used, { vscode } = shell, about = host(), id = api.profileSessionList()[0].profileId, sourcesChanged = new vscode.EventEmitter(), ran = [];
  // What the host of the workbench lacks and Services uses comes from the one above.
  for (const name of ['TreeItem', 'ThemeIcon', 'ThemeColor', 'TreeItemCollapsibleState']) vscode[name] ??= about.vscode[name];
  Object.assign(vscode.window, { createTreeView: about.vscode.window.createTreeView });
  for (const name of ['onDidOpenTextDocument', 'onDidChangeConfiguration']) vscode.workspace[name] = about.vscode.workspace[name];
  const live = createLiveConsoles({ execute: async (...call) => { ran.push(call); }, database: api, sources: {}, sqliteTree: { forget() {} }, isTrusted: () => vscode.workspace.isTrusted,
    sqliteAdapter: { list: () => [{ id, revision: 1, profile: { name: 'one', file: path.join(os.tmpdir(), 'one.sqlite') } }] }, adapters: other });
  const services = registerDatabaseServices({ subscriptions: [] }, vscode, { database: api, getMode: () => 'all', dbConnections: { list: () => [], onDidChange: () => ({ dispose() {} }), onDidChangeSources: sourcesChanged.event, liveConsoles: live } });
  t.after(() => services.dispose());
  const execute = vscode.commands.executeCommand;
  vscode.commands.executeCommand = async (...call) => { ran.push(call); return execute.apply(vscode.commands, call); };
  return { ...used, services, id, ran, sourcesChanged, tree: services.tree, source: () => services.tree.getChildren().find(node => node.sourceId === id) };
}

test('a console of a SQLite file is in Services with its session and its editor, and its transaction ends from there', async t => {
  const h = await besideConsole(t), { tree, source, shell, run, ran } = h, session = () => tree.getChildren(source())[0];
  assert.deepEqual([source().label, source().description, source().contextValue], ['one', '1 connected · main', 'rocketbrain.dbServiceSourceSaved']);
  assert.deepEqual([session().sessionKind, session().contextValue, tree.getChildren(session()).map(node => node.label)], ['dedicated', 'rocketbrain.dbServiceSessionDedicated', ['console.sql']]);
  await run('begin'); await run('insert into crate values (2)');
  assert.equal(session().contextValue, 'rocketbrain.dbServiceSessionDedicatedTx');
  await shell.run('rocketbrain.dbServices.rollback', session());
  assert.equal(session().contextValue, 'rocketbrain.dbServiceSessionDedicated');
  assert.deepEqual((await run('select count(*) from crate')).result.rows, [['1']]);
  // Without a session the source stays, and a new console opens for it.
  await shell.run('rocketbrain.dbServices.disconnectSource', source());
  assert.deepEqual([source().description, tree.getChildren(source())], ['Disconnected · main', []]);
  await shell.run('rocketbrain.dbServices.openConsole', source());
  assert.deepEqual(ran.at(-1), ['rocketbrain.db.files.newConsole', { profileId: h.id }]);
  assert.equal(ran.some(([command]) => command === 'rocketbrain.connections.expireSessionPassword'), false);
  assert.deepEqual(shell.errors, []);
  shell.vscode.workspace.isTrusted = false;
  assert.deepEqual(tree.getChildren(), []);
});

test('Services lists the sources of every engine, follows their changes and ends the connection of Database Explorer with Disconnect', async t => {
  let now = { profileId: 'h2-1', revision: 1 }, closed = 0;
  const h2 = { list: () => [{ id: 'h2-1', revision: 1, profile: { name: 'Local H2', schema: 'PUBLIC' } }], active: () => now, closeSaved() { closed++; now = undefined; } };
  const { tree, sourcesChanged, shell } = await besideConsole(t, { h2 }), named = () => tree.getChildren().map(node => [node.label, node.description]);
  assert.deepEqual(named(), [['one', '1 connected · main'], ['Local H2', 'Connected · PUBLIC']]);
  let told = 0; tree.onDidChangeTreeData(() => { told++; });
  sourcesChanged.fire();
  assert.equal(told, 1);
  await shell.run('rocketbrain.dbServices.disconnectSource', tree.getChildren()[1]);
  assert.deepEqual([closed, named()], [1, [['one', '1 connected · main'], ['Local H2', 'Disconnected · PUBLIC']]]);
  assert.deepEqual(shell.errors, []);
});
