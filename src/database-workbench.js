'use strict';

const { DatabaseService } = require('./db/service');
const { createExplorerViewOptions } = require('./db/explorer-view-options');
const { MysqlService } = require('./db/mysql');
const { ResultsView, sqlClientId } = require('./results');
const { statementAt, statementRangeAt } = require('./sql');
const { inspectDmlScope } = require('./db/sql-dml-scope');
const { completeSql } = require('./db/completion');
const { normalizeDatabaseOutputOption, shouldOpenDatabaseOutput } = require('./db/output-open-policy');
const { markClosedTableDraft, scheduleClosedTableSettle } = require('./db/table-close-settle');
const { TableEditor } = require('./table-editor');
const { LiveGrid } = require('./live-grid');
const { LiveTables } = require('./live-table');
const { relatedRowsFromObservation } = require('./db/related-rows');
const { runStatements } = require('./db/run-statements');
const { makesOnlyNew } = require('./db/new-objects');
const { crossLogicalKey } = require('./db/cross-schema-logical');
const { keyParameters } = require('./db/sql-related-source');
const { randomUUID } = require('node:crypto');
const { logicalKey, scopeKey, logicalEdges } = require('./db/schema-erd');
const { targetOf } = require('./db/source-contents');
const { tableLayoutConnectionKey } = require('./db/result-layouts');
const { createMetadataCache, observeCatalogIdentity } = require('./db/metadata-cache');
const { hasRetainedObjects } = require('./db/catalog-origin');
const { withColumns } = require('./db/named-columns');
const { runCatalogOperation } = require('./db/catalog-refresh');
const { sqlEditorForAction } = require('./db/sql-editor-target');
const { isSqlUri } = require('./inspections/sql-files');
const { scanSqlConsoleParameters, createSqlConsoleParameterReview, fillStatements, textOf } = require('./db/sql-console-parameters');
const { createConsoleRunMarks } = require('./db/console-run-marks');
const { createDataCompare } = require('./data-compare-vscode');
const { qualifiedSqlName } = require('./db/object-reference');
const { rowAction } = require('./db/row-action');
const { rowSource } = require('./db/row-source');
const { SELECT_IN, selectInProject, selectOpenedFileInProject, COPY_REFERENCE, COPY_PATH, copyProjectReference } = require('./project-tree');
const { followDisk } = require('./follow-disk');
const demoHistoryKey = require('node:crypto').createHash('sha256').update('rocketbrain:sqlite-demo').digest('hex');

function activeDatabaseTreeSchema(schemaTree, state) {
  const roots = schemaTree.getChildren();
  // A data source stands at the top, in a group or in a folder, and a folder may stand in another one.
  const sourceIn = rows => {
    const own = rows.find(item => item.kind === 'profile' && item.profileId === state.profile.id);
    if (own) return own;
    for (const row of rows.filter(item => ['group', 'source-folder'].includes(item.kind))) {
      const found = sourceIn(schemaTree.getChildren(row));
      if (found) return found;
    }
  };
  const source = state.profile?.id && sourceIn(roots) || roots.find(item => item.kind === 'database' && item.catalogDatabase === state.metadata?.database);
  const schema = source && schemaTree.schemaRowsOf(source).find(item => item.schemaName === state.metadata?.database);
  return { source, schema };
}

async function registerDatabaseWorkbench(context, vscode, ProjectTree, SchemaTree, isVirtualSqlPreview = () => false,
  analysisOnlySql = () => false, { sampleData = true, datasetWorkflows = true, desktop = false, backgroundTasks,
    getJavaWorkbench, generatedMetadataForDirectory, getFileScopes, fileNote, contents, profileOf = () => undefined, sourceList, connectSource = async () => false, withdrawSource = () => {} } = {}) {
  const { isProfileConsole: isVirtualProfileConsole, registerProfileConsoleFiles } = require('./db/profile-console-files');
  const profileFiles = registerProfileConsoleFiles(vscode, context);
  const managedConsoles = require('./db/managed-console-files').createManagedConsoleFiles(
    require('./db/local-storage-uri').localGlobalStorageUri(context, vscode));
  const fileProfiles = require('./db/sql-file-profiles').createSqlFileProfiles(context.workspaceState);
  // Move of a data source: its folder and its place among the data sources of its level.
  const sourcePlaces = require('./db/data-source-places').createDataSourcePlaces(context.workspaceState);
  // What the tab Options says of the connections of a data source.
  const { createSourceOptions, refusedWrite } = require('./db/source-options');
  const sourceOptions = createSourceOptions({ state: context.workspaceState, global: context.globalState });
  const isReadOnlySource = id => Boolean(id) && sourceOptions.get(id).readOnly;
  const startupTold = new Map();
  /** Every console and table connects by itself, so the same failure of a startup script is told once until its options change. */
  function startupFailed(id, name, messages) {
    const text = messages.join('\n');
    if (startupTold.get(id) === text) return;
    startupTold.set(id, text);
    void vscode.window.showWarningMessage(`${name}: ${messages.length === 1 ? 'A statement' : `${messages.length} statements`} of the startup script failed. ${messages[0]}`);
  }
  context.subscriptions.push(sourceOptions.onDidChange(id => startupTold.delete(id)));
  /** What the connections of a data source take from its options. */
  const connectionOptionsOf = config => {
    const profile = require('./db/connection-security').connectionProfile(config);
    return profile?.id ? { options: sourceOptions.of(profile.id), reportStartup: messages => startupFailed(profile.id, profile.name, messages) } : {};
  };
  const movingSqlFiles = new Set();
  const isManagedConsole = document => {
    try { managedConsoles.inspectFile(document?.uri); return true; }
    catch { return false; }
  };
  const isProfileConsole = document => isVirtualProfileConsole(document) || isManagedConsole(document) ||
    Boolean(fileProfiles.get(document?.uri));
  // A SQL file attached to a data source with Attach Data Source in Files runs as a query console of that data source does, and
  // connects it on its first run (docs/desktop-04120-attach-data-source.md).
  const isAttachedFile = document => document?.uri?.scheme === 'file' && Boolean(fileProfiles.get(document.uri)) && !isManagedConsole(document);
  const isQueryFile = document => isManagedConsole(document) || isAttachedFile(document);
  const consoleSourceId = document => {
    try { return managedConsoles.inspectFile(document?.uri).profileId; } catch { return isAttachedFile(document) ? fileProfiles.get(document.uri).id : undefined; }
  };
  // The file of a query console of the data source, or a SQL file attached to it.
  async function assertConsoleFile(uri, profileId) {
    const route = uri?.scheme === 'file' && fileProfiles.get(uri);
    if (route && route.id.toLowerCase() === String(profileId).toLowerCase() && !isManagedConsole({ uri })) return;
    await managedConsoles.assertFile(uri, profileId);
  }
  const profileSessions = new Map(), profileBindings = new Map(), pendingProfileSources = new Map();
  const managedResolveModes = new Map();
  const managedSqlSourceEvents = new vscode.EventEmitter();
  context.subscriptions.push(managedSqlSourceEvents);
  const managedResolveMode = document => isManagedConsole(document)
    ? managedResolveModes.get(document.uri.toString()) || 'Playground' : undefined;
  const parameterReviews = new Map(), parameterValues = new Map();
  const activityLog = require('./db/activity-log-vscode').registerSqlActivity(context, vscode);
  const output = vscode.window.createOutputChannel('Rocketbrain');
  const sqlDrafts = require('./db/console-drafts').registerConsoleDrafts(context, vscode, { profileFiles, output,
    canTrack: document => document.languageId === 'sql' && !document.isClosed && !isVirtualSqlPreview(document) &&
      (isVirtualProfileConsole(document) && profileBindings.has(document.uri.toString()) ||
        document.uri.scheme === 'untitled' && bindings.has(document.uri.toString())) });
  const newDisconnectedDatabase = () => sampleData ? new DatabaseService() : { schema: async () => [], dispose: async () => {} };
  const disconnectedLabel = sampleData ? 'Offline demo' : 'No data source';
  const state = { db: newDisconnectedDatabase(), schema: [], metadata:null, profile:null, tableLayoutConnection:undefined,
    label: disconnectedLabel, mysql: false, sampleData, desktop, running: new Set(), connecting: new Set(), switching: false, disposed: false, candidates: new Set(), epoch: 0 };
  // Without a list of the saved data sources, `profileOf` tells of the ones that are being connected.
  const askedSources = new Map(), savedSources = sourceList ?? (() => [...askedSources.values()].flatMap(id => { const profile = profileOf(id); return profile ? [{ id, profile }] : []; }));
  // The saved data sources before the last change of them.
  let keptSources = new Set();
  const liveSchemaChanges = new Map();
  let liveSequence = 0, allLiveVersion = 0;
  const liveVersion = id => liveSchemaChanges.get(id?.toLowerCase()) ?? allLiveVersion;
  const schemaVersion = record => liveVersion(record?.profile?.id);
  function bumpLiveVersion(id) {
    if (id) liveSchemaChanges.set(id.toLowerCase(), ++liveSequence);
    else { liveSchemaChanges.clear(); allLiveVersion = ++liveSequence; }
  }
  // Each data source with its connection and what was read of it. From here on `state` shows the fields of the one in front.
  const sources = require('./db/mysql-sources').createMysqlSources({ state, contents, profiles: { list: savedSources, connect: connectSource, withdraw: withdrawSource },
    shownStore: require('./db/shown-schemas').createShownSchemas({ memento: context.workspaceState, recordOf: id => sources.record(id) }),
    levelStore: require('./db/introspection-levels').createIntrospectionLevels({ memento: context.workspaceState, keyOf: id => profileOf(id) ? String(id).toLowerCase() : undefined }),
    openService: (config, options) => new MysqlService(config, { reportActivity: activityLog.createReporter(), reportSession: updateStatus, ...connectionOptionsOf(config), ...options }),
    // Database Explorer of the desktop has the rows of all of them. The one of the extension shows what is in front.
    log: line => output.appendLine(line), maxConnected: desktop && contents ? 16 : 1,
    workbench: { offline: () => ({ db: newDisconnectedDatabase(), label: disconnectedLabel }), isTrusted: () => vscode.workspace.isTrusted,
      schemaVersion: liveVersion, assertFree: assertSourceFree, mayClose: mayCloseSource, sessionsOf, closeSessions: closeSourceSessions, close: closeDatabaseResources } });
  // The runs of the consoles, by session. Cancel takes back what is left of a run, also while none of its statements is on the server:
  // of many short ones that is most of the time.
  const consoleRuns = new Map(), consoleBusy = id => state.running.has(id) || consoleRuns.has(id);
  const metadataCache = createMetadataCache(context.workspaceState, { isTrusted: () => vscode.workspace.isTrusted && !state.disposed });
  /**
   * The place of a saved data source in the store: { id, target, schema }. `profileOf(id)` tells its saved profile, as that of a connection does
   * not say how it reached its server. A `connection` that was opened before the profile was changed may lead to another server: no place.
   */
  function sourcePlace(id, connection, database) {
    const saved = contents && id && vscode.workspace.isTrusted ? profileOf(id) : undefined;
    if (!saved || connection !== undefined && connection !== tableLayoutConnectionKey(undefined, { ...saved, database })) return undefined;
    return { id: saved.id, target: targetOf(saved), schema: saved.database };
  }
  /** Keeps what was read. Without the server's rules for names a catalog is of no use to a console, so it takes the place of nothing. */
  function keepContents(place, catalog, started) {
    if (place && catalog?.semanticContextObserved) void contents.put(place, catalog.database, catalog, started);
  }
  const cacheScheme = 'rocketbrain-offline-db-metadata';
  const analysisMetadata = () => (vscode.workspace.isTrusted ? state.offlineMetadata?.catalog : undefined) || state.metadata;
  const offlineDocumentsChanged = new vscode.EventEmitter();
  context.subscriptions.push(offlineDocumentsChanged);
  function refreshOfflineDocuments(id) {
    for (const document of vscode.workspace.textDocuments) {
      if (document.uri.scheme === cacheScheme && document.uri.path.split('/')[1] === id) {
        offlineDocumentsChanged.fire(document.uri);
      }
    }
  }
  const bindings = new Map();
  const tableSessions = new Map(), tableOpenings = new Map();
  const tableBindingForResult = resultId => [...tableSessions.values()].find(binding => binding.resultId === resultId);
  const tableBindingsForSession = sessionId => [...tableSessions.values()].filter(binding => binding.id === sessionId);
  function openOwnedSession(db, id, readOnly = true) {
    try { readOnly = db.getSessionState(id).readOnly; } catch { /* A dedicated client has no session yet. */ }
    return db.openSession(id, { readOnly });
  }
  const schemaMigrations = new Map();
  const schemaRebuilds=new Map(),streamManagers=new Map(),streamReviews=new Map(),streamTransactions=new Map();
  const connectionEvents = new vscode.EventEmitter();
  const databaseTreeSelectionEvents = new vscode.EventEmitter();
  const profileSessionEvents = new vscode.EventEmitter(), sourceSessionEvents = new vscode.EventEmitter();
  const sqlFileProfileEvents = new vscode.EventEmitter();
  const completedUserSql = new vscode.EventEmitter();
  context.subscriptions.push(completedUserSql, sqlFileProfileEvents, databaseTreeSelectionEvents);
  let sequence = 0;
  let projectTree, tableEditor, liveGrid, liveTables, transferLease, databaseTreeView, revealCatalogObject, resolveResultObjectDefinition, openTableDefinition;
  const relatedSources = new Map(), dataCompare = createDataCompare(vscode, { extensionUri: context.extensionUri, grids: () => results.comparableGrids() });
  context.subscriptions.push(dataCompare);
  const projectDisk = followDisk(vscode, () => project.refresh());
  // Override File Type of a file (docs/desktop-03980-override-file-type.md): its rows in the Project view follow the overrides.
  let fileTypesChanged;
  const fileTypes = require('./file-type-overrides-vscode').registerFileTypeOverrides(vscode, { state: context.workspaceState,
    changed: () => { project.refresh(); fileTypesChanged?.(); } });
  context.subscriptions.push(fileTypes);
  const project = new ProjectTree(vscode, { generatedMetadataForDirectory, fileNote, fileTypeOverride: file => fileTypes.overridden(file) }), explorerOptions = createExplorerViewOptions({ state: context.workspaceState, changed: id => { void vscode.commands.executeCommand('setContext', 'rocketbrain.databaseBoldSources', explorerOptions.read().boldSources); schemaTree.refresh(); explorerOptionEvents.fire(id); } }),
    explorerOptionEvents = new vscode.EventEmitter(), schemaTree = Object.assign(new SchemaTree(state, vscode, explorerOptions.read), { queryFilesOf: fileProfiles.filesOf, places: sourcePlaces, isReadOnlySource }), results = new ResultsView(vscode, context, {
    editAction: (id, message) => liveTables.has(id) ? liveTables.handle(id, message) : liveGrid.has(id) ? liveGrid.handle(id, message) : tableEditor.handle(id, message),
    resultPaged: id => liveTables.has(id) ? liveTables.paged(id) : liveGrid.rebind(id),
    canOpenDefinition: record => liveTables.canOpenDefinition(record.id) || liveGrid.canOpenDefinition(record.id),
    openDefinition: record => (liveTables.canOpenDefinition(record.id) ? liveTables : liveGrid).openDefinition(record.id),
    tableTransaction: (clientId, action) => liveTables.transaction(clientId, action),
    leaveGridChanges: id => liveGrid.leaveChanges(id),
    relatedAction: (id, selection) => liveGrid.has(id) ? liveGrid.related(id, selection) : chooseRelatedRows(id, selection),
    relatedReturn: returnToRelatedSource,
    focusQueryEditor,
    querySessionForEditor: editor => sqlActionContext(editor?.document)?.binding,
    clientSessions: () => [...liveTables.sessions().filter(item => item.state).map(({ clientId, state: { autocommit, inTransaction, connected, busy } }) => ({ clientId, autocommit, inTransaction, connected, running: busy })), ...[...profileBindings].flatMap(([uri, binding]) => {
      const record = profileSessions.get(binding.id);
      if (!record || record.epoch !== binding.epoch) return [];
      const { autocommit, inTransaction, connected } = record.db.getSessionState(binding.id);
      return [{ uri, sessionId: binding.id, autocommit, inTransaction: Boolean(inTransaction), connected: Boolean(connected), running: consoleBusy(binding.id) }];
    })],
    canFocusQueryEditor: editor => {
      try { return Boolean(resolveQueryEditor(editor)); } catch { return false; }
    },
    datasetAction: (id, input) => tableEditor.stageDatasetChanges(id, input),
    compareData: id => dataCompare.compare(id), exportGrid: grid => exportRows(grid),
    // Copy to Database… of a result: its statement can be changed there, for which its data source has to be known.
    copyGrid: grid => copyRows(grid), sourceIdOf: record => liveTables?.sourceIdOf(record.id) ?? clientOf(record.sessionId)?.sourceId,
    streamImportAction: async record => {
      const context = tableEditor.contexts.get(record.id);
      if (!context || context.db !== state.db || context.epoch !== state.epoch ||
          !state.mysql || state.offlineMetadata || !vscode.workspace.isTrusted ||
          !state.schema.some(item => item.kind === 'table' && item.name === context.table &&
            String(item.engine).toUpperCase() === 'INNODB')) {
        throw Error('Open a current InnoDB table from the active MySQL or MariaDB connection.');
      }
      await vscode.commands.executeCommand('rocketbrain.import.stream',
        { table: context.table, connectionEpoch: context.epoch });
    },
    revealObject: desktop ? revealResultObject : undefined,
    openObjectDefinition: desktop ? openResultObjectDefinition : undefined,
    resultClosed: id => { relatedSources.delete(id); tableEditor.forget(id); liveGrid.forget(id); liveTables.closed(id); },
    tablePanelClosed: record => liveTables.has(record.id) ? results.dropTableResult(record.id) : onTablePanelClosed(record)
  });
  liveGrid = new LiveGrid({ results, withSession, editsJoins: () => vscode.workspace.getConfiguration('rocketbrain.database').get('dataEditor.editJoins', true) !== false, changed: ({ sessionId }) => profileSessions.get(sessionId)?.changed?.({ schema: false }),
    ask: async () => {
      const title = 'Ignore Unsubmitted Changes', message = 'The changes of this result are not submitted and will be lost. Continue?';
      return desktop ? await vscode.commands.executeCommand('rocketbrain.desktop.question', { title, message }) === true :
        await vscode.window.showWarningMessage(title, { modal: true, detail: message }, 'Yes') === 'Yes';
    } });
  context.subscriptions.push(sourcePlaces.onDidChange(() => schemaTree.refresh()));
  const mysqlTables = new (require('./db/live/mysql-tables').MysqlTables)();
  const tableQueries = 'rocketbrain.database.tableQueries';
  // 0 is All: as many as one reading brings.
  const { MOST_ROWS } = require('./db/live/console-service');
  const editorSetting = (name, usual) => vscode.workspace.getConfiguration('rocketbrain.database').get('dataEditor.' + name, usual);
  const { gridReads, readPreviewRowsFrom } = require('./db/grid-reads'), reads = () => gridReads(editorSetting);
  readPreviewRowsFrom(editorSetting);
  const pageSize = () => { const size = vscode.workspace.getConfiguration('rocketbrain.database').get('dataEditor.pageSize', 500); return size === 0 ? MOST_ROWS : Number.isInteger(size) && size >= 1 ? Math.min(size, MOST_ROWS) : 500; };
  context.subscriptions.push(sourceOptions.onDidChange(() => { liveGrid.protectionChanged(); schemaTree.refresh(); }));
  liveTables = new LiveTables({ results, grid: liveGrid, isReadOnly: isReadOnlySource, sessionsChanged: () => sourceSessionEvents.fire(), trusted: () => vscode.workspace.isTrusted && !state.disposed,
    pageSize, reads, sortByKey: () => editorSetting('sortByPrimaryKey', false) === true ? editorSetting('primaryKeyOrder', 'ascending') === 'descending' ? 'desc' : 'asc' : undefined,
    memory: { read: key => context.workspaceState.get(tableQueries, {})[key],
      write(key, value) {
        const { [key]: _, ...others } = context.workspaceState.get(tableQueries, {});
        return context.workspaceState.update(tableQueries, Object.fromEntries([...(value.where || value.order ? [[key, value]] : []), ...Object.entries(others)].slice(0, 100)));
      } } });
  context.subscriptions.push({ dispose: () => { void liveTables.dispose(); } });
  tableEditor = new TableEditor({ results, connection: () => state, withSession, trusted: () => vscode.workspace.isTrusted,
    catalogIdentity: liveCatalogIdentity,
    pageSize: () => vscode.workspace.getConfiguration('rocketbrain.database').get('dataEditor.pageSize', 500),
    onStatus: () => updateStatus() });
  const status = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 30);
  status.command = 'rocketbrain.sessionStatus'; status.show();
  const currentDocument = () => vscode.window.activeTextEditor?.document;
  const bindingMap = document => isProfileConsole(document) ? profileBindings : bindings;
  const existingBinding = (document = currentDocument()) => bindingMap(document).get(document?.uri.toString());
  /** What works in a session: a data tab, an SQL editor of the source in Database Explorer, or a preview of a table. Clients that share a session share its connection. */
  const sessionClient = id => id === undefined ? undefined : [...tableSessions.values(), ...bindings.values()].find(binding => binding.id === id) ??
    [...tableEditor.contexts.values()].find(context => context.sessionId === id);
  /** The connection of a session. One that nobody works in is an error: the connection of Database Explorer may lead to another server. */
  function consoleDatabase(id) {
    const db = (profileSessions.get(id) ?? sessionClient(id))?.db;
    if (db) return db;
    throw Error(/^profile-(?:console|table)-/u.test(id) ? 'The dedicated database session is closed.' : 'This database session is closed. Open the console or the table again.');
  }
  /** The source whose connection in Database Explorer a console or a table uses. Undefined for a console of its own, and after that connection was closed. */
  function connectedSource({ db, sourceId } = {}) {
    const record = sourceId !== undefined && sources.has(sourceId) ? sources.record(sourceId) : undefined;
    return record?.db && record.db === db ? record : undefined;
  }
  /** Whether what an editor or a table was bound to is still there. Without a source it is the demo or the time without a connection. */
  const isBound = binding => binding.sourceId === undefined ? binding.db === state.db && binding.epoch === state.epoch : connectedSource(binding)?.epoch === binding.epoch;
  function consoleLabel(id) {
    const client = sessionClient(id);
    return (profileSessions.get(id) ?? profileSessions.get(client?.profileSessionId) ?? connectedSource(client))?.label || state.label;
  }
  const openEditorUris = () => new Set(vscode.window.tabGroups.all.flatMap(group =>
    group.tabs.map(tab => tab.input?.uri?.toString()).filter(Boolean)));
  function resolveQueryEditor({ uri, viewColumn, profileSessionId }) {
    if (state.disposed || !vscode.workspace.isTrusted) throw Error('Open a trusted workspace to return to the query editor.');
    const groups = vscode.window.tabGroups.all;
    const locations = groups.filter(group => group.tabs.some(tab => tab.input?.uri?.toString() === uri));
    const document = vscode.workspace.textDocuments.find(candidate => candidate.uri.toString() === uri);
    if (!locations.length || !document || document.isClosed || !['sql', 'rocketbrain-jdbc'].includes(document.languageId) ||
        isVirtualSqlPreview(document)) {
      throw Error('The source SQL editor is no longer open.');
    }
    if (profileSessionId && (existingBinding(document)?.id !== profileSessionId || !profileSessions.has(profileSessionId))) {
      throw Error('The source SQL editor no longer uses this result’s database profile session.');
    }
    const group = locations.find(location => location.viewColumn === viewColumn) ?? locations[0];
    return { document, viewColumn: group.viewColumn };
  }
  async function focusQueryEditor(editor) {
    const { document, viewColumn } = resolveQueryEditor(editor);
    await vscode.window.showTextDocument(document, { viewColumn, preserveFocus: false });
  }
  function consoleSessions() {
    const sessions = new Map();
    const open = openEditorUris();
    for (const [uri, binding] of [...[...bindings].filter(([, item]) => connectedSource(item)), ...profileBindings]) {
      let session = sessions.get(binding.id);
      if (!session) {
        session = { ...consoleDatabase(binding.id).getSessionState(binding.id), sourceId: binding.sourceId, editorCount: 0, openEditors: 0 };
        if (profileSessions.has(binding.id)) session.profile = profileSessions.get(binding.id).profile;
        sessions.set(binding.id, session);
      }
      session.editorCount++;
      if (open.has(uri)) session.openEditors++;
    }
    for (const binding of tableSessions.values()) {
      if (binding.profileSessionId ? !profileSessions.has(binding.profileSessionId) : !isBound(binding)) continue;
      try {
        const current = sessions.get(binding.id) || { ...binding.db.getSessionState(binding.id), sourceId: binding.sourceId, editorCount: 0,
          openEditors: 0 };
        current.editorCount++;
        if (binding.resultId && results.hasTablePanel(binding.resultId)) current.openEditors++;
        current.tableSession = true; current.table = binding.table;
        sessions.set(binding.id, current);
      } catch { /* A stale table session is removed during connection cleanup. */ }
    }
    return [...sessions.values()].map(session => ({ ...session, editorClosed: session.openEditors === 0 }));
  }
  /** The sources whose tree has a connection that is not being closed. */
  const servedSources = () => state.disposed || !vscode.workspace.isTrusted ? [] : sources.records().filter(record => record.db && record.metadata && !record.closing);
  function serviceClients() {
    const clients = [], served = servedSources();
    for (const [resultId, context] of tableEditor.contexts) {
      const record = results.history.find(item => item.id === resultId && !item.closing);
      const source = served.find(({ db, epoch }) => db === context.db && epoch === context.epoch);
      if (!record || !results.hasTablePanel(resultId) || !context.sessionId || !source) continue;
      let session;
      try { session = source.db.getSessionState(context.sessionId); } catch { continue; }
      if (record.state !== 'done' || !record.result?.edit ||
          !session.connected || session.needsReconnect ||
          record.result.state?.connectionId !== session.connectionId) continue;
      clients.push({ kind: 'table', resultId, table: context.table,
        schema: context.relation?.schema || source.connectedProfile?.database || source.metadata.database, sourceId: source.id,
        sessionId: context.sessionId, catalogEpoch: source.epoch,
        keyset: Boolean(context.keysetId), session });
    }
    return clients;
  }
  const servedSession = (source, stateOf) => {
    if (!servedSources().includes(source)) return null;
    const session = stateOf(source.db);
    return session.connected || session.needsReconnect || session.outcomeUnknown
      ? { ...session, catalogEpoch: source.epoch } : null;
  };
  const defaultServiceSession = (source = frontSource()) => servedSession(source, db => db.getSessionState(db.sharedSessionId));
  const introspectionSession = (source = frontSource()) => servedSession(source, db => db.getMetadataSessionState());
  /** Each source whose tree is connected, with the sessions that belong to no editor (db/services-model.js). */
  const serviceConnections = () => servedSources().map(source => ({ id: source.id, catalog: sources.identity(source.id), label: source.label,
    // One that was connected without being saved has no name of its own.
    profile: source.connectedProfile ? { ...source.connectedProfile, id: source.id } : undefined,
    mode: { mode: source.db.getSessionControl(), pending: source.db.getPendingSessionControl() },
    defaultSession: defaultServiceSession(source), introspectionSession: introspectionSession(source) }));
  function profileSessionList() {
    if (state.disposed || !vscode.workspace.isTrusted || !profileSessions.size) return [];
    const open = openEditorUris();
    return [...profileSessions].map(([id, record]) => {
      const session = record.db.getSessionState(id), editors = linkedEditors(id);
      return { id, profileId: record.profile.id, sessionControl: record.sessionControl || 'legacy',
        connected: session.connected, connectionId: session.connectionId,
        readOnly: session.readOnly, autocommit: session.autocommit,
        inTransaction: session.inTransaction, outcomeUnknown: session.outcomeUnknown, needsReconnect: session.needsReconnect,
        busy: consoleBusy(id) || state.connecting.has(id), linkedEditors: editors.length,
        openEditors: editors.filter(binding => open.has(binding.uri.toString())).length };
    });
  }
  // Other connections see what a schema statement did in a transaction only once that ends. For each console that has such a one:
  // whether its session tells of the transaction. MySQL and MariaDB commit such a statement by itself.
  const openSchemaChanges = new Map();
  function schemaChangesEnded(id) {
    if (!openSchemaChanges.delete(id)) return;
    const record = profileSessions.get(id);
    if (record && sourceOptions.get(record.profile.id).autoSync) bumpLiveVersion(record.profile.id);
    record?.changed?.({ schema: true, isStatement: true });
  }
  let lastProfileState = '[]';
  function publishProfileSessions() {
    sourceSessionEvents.fire();
    // However it ended: a statement, the toolbar, Services or a lost connection.
    if (!state.disposed) for (const [id, told] of openSchemaChanges) {
      const record = profileSessions.get(id);
      if (!told && !record) openSchemaChanges.delete(id);
      else if (told && !record?.db.getSessionState(id).inTransaction) schemaChangesEnded(id);
    }
    const next = JSON.stringify(profileSessionList());
    if (lastProfileState === next) return;
    lastProfileState = next;
    profileSessionEvents.fire();
  }
  function linkedEditors(id) {
    const linked = [];
    for (const [key, binding] of [...bindings, ...profileBindings]) {
      if (binding.id !== id) continue;
      // Ordinary SQL editors can share a profile session, but their binding is
      // keyed by URI rather than storing it. Keep the original binding object:
      // revealProfileSession and assertBinding rely on its identity.
      if (binding.uri?.toString() !== key) binding.uri = vscode.Uri.parse(key);
      linked.push(binding);
    }
    for (const table of tableBindingsForSession(id)) linked.push({ id, uri: { toString: () => `table-data:${table.clientId}` } });
    return linked;
  }
  async function onTablePanelClosed(record) {
    const binding = tableBindingForResult(record.id);
    if (!binding || binding.resultId !== record.id) return;
    let session;
    try { session = binding.db.getSessionState(binding.id); } catch { /* The connection already closed. */ }
    if (record.localDraftUnavailable && record.hasDraft) {
      void vscode.window.showErrorMessage('The table data tab closed after its draft exceeded the recovery limit. Unsubmitted cell values were not retained. The database session remains open; inspect it in Manage Console Sessions before continuing.');
      return;
    }
    const knownWork = record.state === 'running' || record.editBusy || record.hasDraft || record.review ||
      record.bulkDraft || session?.inTransaction || session?.outcomeUnknown;
    const release = async () => {
      tableSessions.delete(binding.clientId);
      results.dropTableResult(record.id);
      if (session && !['single-shared', 'shared-introspection'].includes(binding.db.getSessionControl())) {
        await binding.db.closeSession(binding.id);
      }
    };
    if (record.readOnly === false || session?.readOnly === false) {
      // A final draft message can still arrive from the closed tab. Hold the session for a short grace
      // period; without a draft, the tab becomes editable again after it reopens.
      const precaution = !knownWork;
      markClosedTableDraft(record);
      if (precaution) {
        scheduleClosedTableSettle(record, { results,
          sessionState: () => binding.db.getSessionState(binding.id),
          release: () => { void release().catch(() => { /* The session already closed. */ }); } });
        return;
      }
    }
    if (knownWork || record.hasDraft) {
      void vscode.window.showInformationMessage('The table data tab closed with pending work or a live transaction. Reopen the table or use Manage Console Sessions to resolve it.');
      return;
    }
    await release();
  }
  // What works over the connection of a source and is no console and no table stands under its key in `work` of that source: nothing else with a key
  // and no read of the schema runs there meanwhile. `state.running` has the sessions that run a statement, whichever source they are of, and what
  // excludes the work of all sources.
  const EXCLUSIVE = ['schema-migration', 'stream-import', 'table-transfer', 'database-admin', 'native-dump'];
  /** Stands for the source in front while there is none: the demo, or nothing. */
  const unconnected = Object.create(state, { id: { value: undefined }, work: { value: new Set() } });
  const frontSource = () => sources.front() ?? unconnected;
  /** The source with this id, or the one in front without an id. An id nobody knows, and a source without a connection or with one to another place than its settings name, are errors. */
  function connectedRecord(sourceId) {
    const record = sourceId === undefined ? frontSource() : sources.record(sourceId);
    if (sourceId !== undefined && !record.db) throw Error('Connect the data source in Database Explorer first.');
    // Nothing goes to the server it had before its settings were changed.
    if (record !== unconnected) sources.assertPlace(record.id);
    return record;
  }
  // Every `work` that something may be in, so that the state of the window is known without asking all sources.
  const workplaces = new Set();
  function watchWork({ work }) { if (work.size) workplaces.add(work); else workplaces.delete(work); }
  const isWorking = () => state.running.size + consoleRuns.size + workplaces.size > 0;
  function startWork(source, key) { source.work.add(key); watchWork(source); updateStatus(); }
  function endWork(source, key) { source.work.delete(key); watchWork(source); updateStatus(); }
  // What runs without a console or a table that tells its connection: a console that is being opened, a notebook, a transfer of rows.
  const activities = new Map();
  const clientOf = id => activities.get(id) ?? (profileSessions.has(id) ? { db: profileSessions.get(id).db, sourceId: profileSessions.get(id).profile.id } : sessionClient(id));
  /** The connection and the source of each session that runs or opens. One that nobody knows any more has neither. */
  const activeSessions = without => [...new Set([...state.running, ...state.connecting, ...consoleRuns.keys()])].filter(id => without === undefined || id !== without).map(id => clientOf(id) ?? {});
  /** Whether something runs over a source. What nobody knows the connection of counts for each of them. */
  const isBusy = ({ id, db, work }) => work.size > 0 || activeSessions().some(session => session.db === undefined || session.db === db || isSame(session.sourceId, id));
  /** The source of a session, for what runs alone there. Null for one of another engine. */
  const sourceOf = ({ db, sourceId } = {}) => sourceId !== undefined && sources.has(sourceId) ? sources.record(sourceId) : db !== undefined && db === state.db ? frontSource() : null;
  function reconcileStreamTransactions() {
    for (const [id, saved] of streamTransactions) if (!streamManagers.get(saved.db)?.hasPendingTransaction(id)) { streamTransactions.delete(id); saved.source.work.delete('stream-import'); watchWork(saved.source); }
  }
  /** Whether something runs alone over the connection of a source, or over those of all of them. */
  function exclusiveDatabaseWork(source = frontSource()) {
    reconcileStreamTransactions();
    return EXCLUSIVE.some(key => state.running.has(key) || source?.work.has(key));
  }
  const databaseGuard = (db, epoch, source = frontSource()) => () => vscode.workspace.isTrusted && !state.disposed && !state.switching && source.db === db && source.epoch === epoch;
  function assertMysql(source = frontSource()) {
    if (!vscode.workspace.isTrusted || !source.mysql || state.disposed || state.switching) throw Error('Connect to MySQL or MariaDB in a trusted workspace first.');
  }
  /** Throws while Database Explorer is still connected to the server that the source in front had before its settings were changed. What goes on there may, but nothing begins. */
  function assertFrontPlace() { const front = sources.front(); if (front) sources.assertPlace(front.id); }
  function assertExclusiveReady(source = frontSource()) {
    reconcileStreamTransactions(); assertMysql(source);
    if (source.id !== undefined) sources.assertPlace(source.id);
    if (isBusy(source)) throw Error('Finish the current database operation or pending import transaction first.');
  }
  /** The sessions of the SQL editors over the connection of a source. */
  const editorSessions = ({ db }) => [...bindings.values()].filter(binding => binding.db === db).map(binding => db.getSessionState(binding.id));
  const isUnsettled = session => session?.inTransaction || session?.outcomeUnknown || session?.needsReconnect;
  function streamFor(db){let manager=streamManagers.get(db);if(!manager){manager=new(require('./db/import-stream').StreamImporter)(db,{onStateChange:()=>{reconcileStreamTransactions();updateStatus();}});streamManagers.set(db,manager);}return manager;}
  /** The console that works over the connection of Database Explorer, as in the modes in which the clients of a data source share one session: [id, record], or undefined. */
  const sharingConsole=db=>[...profileSessions].find(([,record])=>record.db===db&&record.ownsDb===false);
  // Such a console goes on with its connection, its transaction and its temporary tables, and closes it in the end.
  async function closeDatabaseResources(db){const heir=sharingConsole(db)?.[1];if(heir)heir.ownsDb=true;const manager=streamManagers.get(db);if(manager){await manager.dispose();streamManagers.delete(db);}if(!heir)await mysqlTables.retire(db,()=>db.dispose());}
  // The catalog that others were told of last.
  let toldCatalog, toldFront = { db: state.db, epoch: state.epoch };
  function tellCatalog(more) {
    toldCatalog = state.metadata; toldFront = { db: state.db, epoch: state.epoch };
    connectionEvents.fire({ epoch: state.epoch, mysql: state.mysql, metadata: analysisMetadata(), sourceId: sources.front()?.id, ...more });
  }
  /** Tells of a new catalog of the source in front. That its objects are only the last known ones is no other catalog: they have the same names. */
  function noticeCatalog(isStale = false) {
    const { metadata } = state;
    if (metadata === toldCatalog) return;
    if (isStale) toldCatalog = metadata; else tellCatalog({ kind: 'contents', schema: metadata?.database });
    schemaTree.refresh();
  }
  /** Reads the default schema of a source again after its objects changed. */
  async function refreshAfterSchemaAttempt(db, epoch, report, source = frontSource()) {
    const isCurrent = () => !state.disposed && source.db === db && source.epoch === epoch;
    if (!isCurrent()) return;
    let found = { state: 'refreshed' };
    try { await readSource(source, { quiet: true }); } catch {
      found = { state: 'failed', message: 'Refresh database metadata explicitly before further schema work.' };
      // The statements may have changed what others read of the server, so they are told, though the names are the old ones.
      if (isCurrent() && source === frontSource()) tellCatalog({ kind: 'contents', schema: state.metadata?.database });
    }
    if (report) report.metadataRefresh = found;
  }
  const previousToolbar = new Map();
  /** The schema of a console when it was read and is shown, and otherwise the default one of its data source. */
  // The bar above a console goes by its inspection. The inspections begin after this, so they are looked up when they are needed.
  let noticed; const tellsSchema = () => { if (desktop && !noticed && (noticed = require('./inspections/inspections-vscode').inspectionsOf(vscode))) { const watched = noticed.onDidChange?.(() => updateStatus()); if (watched) context.subscriptions.push(watched); } return noticed?.isOn?.('SqlCurrentSchemaInspection') !== false; };
  const introspectedSchema = (profile, session) => !tellsSchema() ? session?.database : session?.connected && profile && schemaTree.schemaCatalog?.isIntrospected?.(profile.id, session.database) ? session.database : profile?.database;
  // Editor tab names follow the console's data source and current database (Database | Query Files and Consoles).
  let editorFilesChanged, consoleConnector, nameConsole;
  const consoleName = document => { try { return nameConsole?.(document.uri); } catch { return undefined; } };
  const runMarks = createConsoleRunMarks(vscode, { showError: value => desktop ? vscode.commands.executeCommand('rocketbrain.desktop.consoleError', value) : undefined,
    showMarks: desktop ? value => vscode.commands.executeCommand('rocketbrain.desktop.consoleMarks', value) : undefined });
  function updateStatus() {
    editorFilesChanged?.();
    const document = currentDocument(), dedicated = isProfileConsole(document);
    const profileDdlEditor = (document?.uri.scheme === 'rocketbrain-object-source' || document?.uri.scheme === 'rocketbrain-object-edit') &&
      document.uri.query.startsWith('rbDdlProfile=');
    const binding = existingBinding(document);
    const session = (state.mysql || dedicated) && binding ? consoleDatabase(binding.id).getSessionState(binding.id) : null;
    const shared = session && linkedEditors(binding.id).length > 1;
    const disconnectedMode = sampleData ? 'SQLite demo' : 'disconnected';
    const mode = sqlDrafts.isRecovered(document) ? 'offline SQL draft' : streamTransactions.size ? 'import waiting for Commit or Roll Back' : session ? session.needsReconnect ? (session.lifecycle?.disconnectedByIdleTimeout ? 'idle timeout · reconnect required' : 'disconnected · reconnect required') : `${session.readOnly ? 'read only' : session.autocommit ? 'writes · auto commit' : 'writes · manual commit'}${session.inTransaction ? ' · transaction active' : ''}${session.transactionIsolation ? ' · ' + session.transactionIsolation.toLowerCase() : ''}` : dedicated ? 'profile session closed' : state.mysql ? 'new console · read only' : disconnectedMode;
    const cached = !dedicated && state.offlineMetadata?.provenance;
    const label = sqlDrafts.isRecovered(document) ? 'Recovered draft' : dedicated && !binding ?
      fileProfiles.get(document?.uri)?.label || 'Dedicated profile' : consoleLabel(binding?.id);
    status.text = cached ? '$(database) Rocketbrain · ' + cached.database + ' · cached metadata' :
      `${isWorking() ? '$(sync~spin)' : '$(database)'} Rocketbrain · ${dedicated && binding ? label : binding?.id || label}${shared ? ' · shared' : ''} · ${mode}`;
    status.command=streamTransactions.size?'rocketbrain.import.stream':cached?'rocketbrain.db.openCachedMetadata':'rocketbrain.sessionStatus';
    status.tooltip = cached ? 'Offline analysis · captured ' + cached.capturedAt + '\nConnect to use live SQL.' :
      `${label}\n${mode}\n${streamTransactions.size ? 'Click to Commit or Roll Back the pending streamed import.' : shared ? 'All linked editors use this session and its transaction. Click for session details.' : 'Click for session details.'}`;
    // The originals keep the state of a console in its toolbar and in Output, not in the status bar.
    if (desktop || profileDdlEditor) status.hide();
    else if (sampleData || state.mysql || dedicated || cached || sqlDrafts.isRecovered(document)) status.show();
    else status.hide();
    void vscode.commands.executeCommand('setContext', 'rocketbrain.mysqlConnected', state.mysql);
    void vscode.commands.executeCommand('setContext', 'rocketbrain.mysqlWritable',
      Boolean(state.mysql && !state.profile?.writeProtection?.connectionReadOnly));
    void vscode.commands.executeCommand('setContext', 'rocketbrain.offlineMetadataActive', Boolean(state.offlineMetadata));
    void vscode.commands.executeCommand('setContext', 'rocketbrain.profileConsole', dedicated);
    void vscode.commands.executeCommand('setContext', 'rocketbrain.profileDdlEditor', Boolean(profileDdlEditor));
    void vscode.commands.executeCommand('setContext', 'rocketbrain.sqlRunning', isWorking());
    const action = sqlActionContext(document);
    // Execute stays on without the data source, its key too: pressed, it says that the data source was removed.
    const isRunnable = Boolean(action?.run || action?.edit && lostSource(document));
    const sessionActions = Boolean(action?.run && vscode.workspace.isTrusted &&
      (dedicated ? session : state.mysql) && !session?.needsReconnect && !session?.outcomeUnknown);
    const planDialect = action?.edit && liveDialect(document);
    const postgresPlan = planDialect === 'postgresql' && (binding ? profileSessions.get(binding.id)?.db.engine === 'postgresql' :
      consoleConnector?.engine?.(consoleSourceId(document)) === 'postgresql');
    const toolbar = {
      sqlInEditorResults: document?.languageId === 'sql' &&
        results.resultsLocation(document.uri.toString()) === 'editor',
      sqlToolbarRunnable: isRunnable,
      sqlToolbarAutocommit: session ? Boolean(session.autocommit) : dedicated && isRunnable,
      // A custom JDBC URL alone does not enable PostgreSQL execution plans.
      sqlToolbarExplainable: Boolean(action?.run) && (!planDialect || planDialect === 'sqlite' || postgresPlan),
      sqlToolbarAnalysable: Boolean(action?.run) && (!planDialect || postgresPlan),
      sqlToolbarExplainHidden: planDialect === 'h2',
      sqlToolbarSchema: dedicated && session?.connected ? session.database : undefined,
      sqlToolbarIntrospectedSchema: dedicated && binding ? introspectedSchema(profileSessions.get(binding.id)?.profile, session) : undefined,
      sqlToolbarResolveMode: managedResolveMode(document),
      // A project SQL file with a data source has the console bar and a button with the name of that data source
      // (docs/desktop-04150-attached-file-toolbar.md).
      sqlToolbarDataSource: isAttachedFile(document) ? fileProfiles.get(document.uri)?.label || 'Data source' : undefined,
      sqlToolbarActiveCatalog: Boolean(action?.live),
      sqlToolbarIdleSession: sessionActions && !session?.inTransaction,
      sqlToolbarPendingTransaction: sessionActions && Boolean(session?.inTransaction),
      sqlToolbarCanCancel: Boolean(action?.edit && vscode.workspace.isTrusted && session && consoleBusy(binding.id))
    };
    for (const [key, value] of Object.entries(toolbar)) {
      if (previousToolbar.get(key) === value) continue;
      previousToolbar.set(key, value);
      void vscode.commands.executeCommand('setContext', 'rocketbrain.' + key, value);
    }
    publishProfileSessions();
    results.sendClientSessions();
  }
  // Who shows the failures of the data sources (db/source-states.js): { mark(), isTold(error, since) }. What the user was told there is not said again.
  let toldFailures;
  const command = (id, action) => context.subscriptions.push(vscode.commands.registerCommand(id, async (...args) => {
    const before = toldFailures?.mark();
    try { return await action(...args); }
    catch (error) {
      const message = error instanceof Error ? error.message : String(error); output.appendLine(message);
      if (!toldFailures?.isTold(error, before)) await vscode.window.showErrorMessage(`Rocketbrain: ${message}`);
    }
    finally { updateStatus(); }
  }));
  const resultSnapshots=require('./db/result-snapshots').registerResultSnapshots(context,vscode,results,command);
  const gridReviewRecovery=require('./db/table-edit-recovery').registerGridReviewRecovery(context,vscode,tableEditor,results,command);
  const dataExtractors = require('./db/data-extractor-vscode').registerDataExtractors(context, vscode, command, results);
  let datasetProfileSource;
  const datasetWorkflowActions = datasetWorkflows ? require('./db/dataset-workflow-vscode').registerDatasetWorkflows(context, vscode, command, {
    profileSource: () => datasetProfileSource,
    tableNames: () => { assertExclusiveReady(); return state.schema.filter(item => item.kind === 'table').map(item => item.name); },
    async withConnection(action) {
      assertExclusiveReady();
      if (state.offlineMetadata) throw Error('Use the live catalog before replaying a saved comparison.');
      const source = frontSource(), { db, epoch } = source, key = 'dataset-workflow';
      startWork(source, key);
      try { return await action({ db, guard: databaseGuard(db, epoch) }); }
      finally { endWork(source, key); }
    },
    openTargets: name => results.history.filter(record => tableEditor.contexts.get(record.id)?.db === state.db &&
      results.exportable(record) && !record.readOnly && record.result.edit?.canEdit && record.result.edit.table === name)
      .map(record => ({ id: record.id, label: record.label })),
    async stage(id, reconcile) {
      const record = results.history.find(item => item.id === id);
      const target = record?.result, table = tableEditor.contexts.get(id), epoch = state.epoch;
      const assertCurrent = db => {
        if (!databaseGuard(db, epoch)() || table?.db !== db || tableEditor.contexts.get(id) !== table ||
            !results.history.includes(record) || record.result !== target || record.state !== 'done' || record.closing ||
            record.readOnly || record.hasDraft || record.review || record.sessionState?.outcomeUnknown) {
          throw Error('Open the destination in the current editable table grid before staging.');
        }
      };
      if (record?.editBusy) throw Error('Wait for the current table operation.');
      assertCurrent(state.db);
      const { changes, exactDeletes, assertFresh } = await reconcile(target, assertCurrent);
      await tableEditor.stageDatasetChanges(id, { changes, assertFresh, modelId: target.edit.modelId, draftRevision: record.draftRevision || 0,
        exactDeletes,
        editMessage: 'The selected destination operations are staged from the saved comparison. Review SQL, Apply, then Commit or Roll Back.' });
      await results.show();
    }
  }) : undefined;
  async function verifySavedMetadata(db, id, catalog, current) {
    try {
      // Names alone say nothing against what was saved of the tables.
      if (!id || !current() || hasRetainedObjects(catalog) || catalog.level === 1 || !metadataCache.has(id)) return;
      const identity = await observeCatalogIdentity(db, catalog);
      const outcome = await metadataCache.revalidate(id, identity, catalog, current);
      if (outcome === 'matched' || outcome === 'invalidated') refreshOfflineDocuments(id);
    } catch { output.appendLine('The saved metadata could not be checked against the live connection.'); }
  }
  async function captureOfflineMetadata() {
    return readCatalogOperation(async ({ db, current, id }) => {
      const catalog = await db.metadata();
      const identity = await observeCatalogIdentity(db, catalog);
      const saved = await metadataCache.capture(id, identity, catalog, current);
      refreshOfflineDocuments(saved.id);
      return saved;
    }, true);
  }
  function publishOfflineSelection(value) {
    state.offlineMetadata = value;
    connectionEvents.fire({ epoch: state.epoch, mysql: false, metadata: analysisMetadata() });
    updateStatus();
  }
  function openOfflineMetadata(id, fingerprint) {
    if (state.mysql || state.switching || state.running.size) throw Error('Disconnect the database and finish any running query before opening offline metadata.');
    const value = metadataCache.open(id, fingerprint);
    publishOfflineSelection(value);
    return value.provenance;
  }
  function closeOfflineMetadata() {
    if (!state.offlineMetadata) return false;
    publishOfflineSelection(undefined);
    return true;
  }
  async function removeOfflineMetadata(id, fingerprint) {
    await metadataCache.remove(id, fingerprint);
    if (state.offlineMetadata?.provenance.id === id) closeOfflineMetadata();
    refreshOfflineDocuments(id);
  }
  async function pickOfflineMetadata(title) {
    const choices = metadataCache.list().map(item => {
      const age = Math.max(0, Math.floor((Date.now() - Date.parse(item.capturedAt)) / 3600000));
      return { label: item.database, description: item.dialect + ' ' + item.serverVersion + ' · captured ' + item.capturedAt,
        detail: item.tables + ' tables · ' + item.views + ' views · connection ' + item.id.slice(0, 10) +
          (age ? ' · ' + age + ' h old' : ' · less than 1 h old'), item };
    });
    if (!choices.length) throw Error('Save metadata from a live database connection first.');
    return (await vscode.window.showQuickPick(choices, { title }))?.item;
  }
  context.subscriptions.push(vscode.workspace.registerTextDocumentContentProvider(cacheScheme, {
    onDidChange: offlineDocumentsChanged.event,
    provideTextDocumentContent(uri) {
      try {
        const [, id, fingerprint] = uri.path.split('/');
        const { catalog, provenance } = metadataCache.open(id, fingerprint);
        return ['Cached database metadata', provenance.database + ' · ' + provenance.dialect + ' ' + provenance.serverVersion,
          'Captured at ' + provenance.capturedAt, 'Last matched live at ' + provenance.checkedAt,
          'Offline reference for the observed account. Live schema and query validity are unverified.',
          ...[...catalog.tables, ...catalog.views].flatMap(object => ['', object.kind + ' ' + JSON.stringify(object.name),
            ...object.columns.map(column => '  ' + JSON.stringify(column.name) + '  ' + column.type +
              (column.nullable ? '  NULL' : '  NOT NULL') + (column.primaryKey ? '  PK' : ''))])].join('\n');
      } catch { return 'This saved metadata snapshot is unavailable.'; }
    }
  }));
  command('rocketbrain.db.cacheMetadata', async () => {
    const saved = await captureOfflineMetadata();
    await vscode.window.showInformationMessage('Saved offline database metadata for ' + saved.database + '.');
    return saved;
  });
  command('rocketbrain.db.openCachedMetadata', async () => {
    const item = await pickOfflineMetadata('Open Cached Database Metadata');
    if (!item) return;
    const opened = openOfflineMetadata(item.id, item.fingerprint);
    const uri = vscode.Uri.from({ scheme: cacheScheme, path: '/' + item.id + '/' + item.fingerprint + '/catalog.txt' });
    await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(uri), { preview: true });
    return opened;
  });
  command('rocketbrain.db.closeCachedMetadata', closeOfflineMetadata);
  command('rocketbrain.db.removeCachedMetadata', async () => {
    const item = await pickOfflineMetadata('Remove Saved Database Metadata');
    if (!item || await vscode.window.showWarningMessage('Remove saved metadata for ' + item.database + '?',
      { modal: true }, 'Remove Saved Metadata') !== 'Remove Saved Metadata') return;
    await removeOfflineMetadata(item.id, item.fingerprint);
  });
  const nativeDumps = require('./db/native-dump').createNativeDumps(context.workspaceState, async (action, { write = false } = {}) => {
    assertExclusiveReady();
    const source = frontSource(), { db, epoch } = source, key = 'native-dump';
    if (write && (pendingTableDraft() || editorSessions(source).some(session => session.inTransaction || session.outcomeUnknown))) {
      throw Error('Finish pending drafts and transactions before restoring a native database backup.');
    }
    startWork(source, key);
    try { return await action({ db, epoch, guard: databaseGuard(db, epoch) }); }
    finally {
      endWork(source, key);
      if (write) await refreshAfterSchemaAttempt(db, epoch);
    }
  });
  require('./db/native-dump-vscode').registerNativeDumpCommands(vscode, command, nativeDumps);
  // The reads that the sources know nothing of, by the source they are of: each ends without an error.
  const ownReads = new Map();
  /** Runs a read of the source in front that shows nothing new: the capture for the time without a connection, and the demo. */
  async function readCatalogOperation(action, needsMysql = false) {
    const source = frontSource(), read = runCatalogOperation(source === unconnected ? unconnected : sources.view(source.id), action, {
      needsMysql, trusted: () => vscode.workspace.isTrusted, busy: () => exclusiveDatabaseWork(source), assertReady: () => assertExclusiveReady(source),
      updateStatus: () => { watchWork(source); updateStatus(); }
    });
    if (!ownReads.has(source)) {
      const over = read.then(() => {}, () => {}).then(() => { ownReads.delete(source); });
      ownReads.set(source, over);
    }
    return read;
  }
  /** Waits for a read that the sources know nothing of. No connection is opened for what is read after it. */
  async function ownReadOver(source) {
    const own = ownReads.get(source), { db } = source;
    if (!own) return;
    await own;
    if (source.db !== db) throw connectionError('The connection changed while the schema was read. Refresh it again.');
  }
  /**
   * Reads what a source has: `schema`, by default its default one, or with `all` each schema it shows, one after the other. Someone else's read that had begun before
   * is waited for, as it may have passed what this one is about. When a schema cannot be read, its last known objects stay.
   */
  async function readSource(source, { all = false, schema, quiet = false, expectedEpoch } = {}) {
    if (source === unconnected) return readCatalogOperation(async ({ db, assertCurrent }) => {
      const schema = await db.schema();
      assertCurrent(); Object.assign(state, { schema, metadata: null }); schemaTree.refresh(); tellCatalog({ kind: 'contents' });
    });
    await ownReadOver(source);
    let result;
    try { result = await sources.refresh(source.id, { force: true, quiet, expectedEpoch, ...!all && { schemas: [schema ?? source.metadata?.database ?? source.database] } }); }
    finally { if (source === frontSource()) noticeCatalog(); }
    const { db, epoch, metadata } = source;
    if (metadata && result.read.includes(metadata.database)) await verifySavedMetadata(db, source.tableLayoutConnection, metadata, () => databaseGuard(db, epoch, source)() && source.metadata === metadata);
    return result;
  }
  async function refreshSchema() { await readSource(frontSource()); }
  /** Refresh of the user: every schema that is shown, or only this one, of the source with this id, which is connected first, or without one of that in front. */
  async function refreshShown(id, schema, names) {
    const source = id === undefined ? frontSource() : sources.record(id);
    if (names && schema !== undefined && source !== unconnected) {
      const report = await refreshLiveObjects(names, source, undefined, schema);
      if (report) describeRefresh(report);
      return;
    }
    const { failed = [] } = await readSource(source, { all: schema === undefined, schema }) ?? {};
    if (failed.length) void vscode.window.showWarningMessage(`Metadata refresh · ${failed.map(({ schema }) => schema).slice(0, 12).join(', ')} could not be read · ${failed[0].text}`);
  }
  /** What a refresh of objects tells when the whole schema was read in its place. */
  function wholeRefreshReport(before, catalog, names) {
    const namesOf = ({ tables, views }) => new Set([...tables, ...views].map(item => item.name)), was = namesOf(before), now = namesOf(catalog), isLoaded = area => catalog.coverage?.[area] === 'loaded';
    const chosen = names ?? [...new Set([...was, ...now])], gone = chosen.filter(name => !now.has(name));
    return { mode: 'full', database: catalog.database, revision: catalog.revision, checked: now.size, refreshed: chosen.filter(name => now.has(name)), unchanged: [],
      removedFromView: gone.filter(name => was.has(name)), notVisible: gone.filter(name => !was.has(name)), failed: [], definitionsUnavailable: [],
      triggerMetadataAvailable: isLoaded('triggers'), routineMetadataAvailable: isLoaded('routines') };
  }
  /** Reads some objects of the default schema again, or without names all that changed. */
  async function refreshLiveObjects(names, source = frontSource(), expectedEpoch, schema) {
    if (schema === undefined || expectedEpoch !== undefined) assertMysql(source);
    await ownReadOver(source);
    const before = source.metadata ?? { tables: [], views: [] };
    let report;
    try { ({ report } = await sources.refresh(source.id, { force: true, expectedEpoch, quiet: expectedEpoch !== undefined,
      ...schema !== undefined && { schemas: [schema] }, ...names ? { names } : { incremental: true } })); }
    finally { if (source === frontSource()) noticeCatalog(); }
    // Only the default schema has a separate offline metadata cache.
    if (schema !== undefined && schema !== source.database) return report;
    const { db, epoch, metadata, tableLayoutConnection: id } = source, current = () => databaseGuard(db, epoch, source)() && source.metadata === metadata;
    // One that is only the last known one, or a very large one, is not compared: the whole schema was read.
    if (!report) {
      await verifySavedMetadata(db, id, metadata, current);
      return wholeRefreshReport(before, metadata, names);
    }
    if (id && metadataCache.has(id)) {
      try {
        const objects = new Map([...metadata.tables, ...metadata.views].map(object => [object.name, object]));
        const processed = [...report.removedFromView.map(name => ({ name, object: null })), ...report.refreshed.map(name => ({ name, object: objects.get(name) }))];
        const identity = await observeCatalogIdentity(db, metadata);
        if (await metadataCache.revalidateObjects(id, identity, metadata, processed, current) === 'invalidated') refreshOfflineDocuments(id);
      } catch { output.appendLine('The saved metadata could not be checked against the refreshed objects.'); }
    }
    return report;
  }
  const mysqlConsoleChange = require('./db/mysql-console-changes').createMysqlConsoleChanges({ sources,
    async refresh(source, epoch, schema, names) {
      const result = names ? await refreshLiveObjects(names, source, epoch, schema) : await readSource(source, { schema, quiet: true, expectedEpoch: epoch });
      if (result?.failed?.length) throw Error('Some objects could not be refreshed.');
    },
    failed(source) {
      if (!state.disposed && vscode.workspace.isTrusted) void vscode.window.showWarningMessage(`Could not refresh ${source.label} after the schema change. Refresh the data source in Database Explorer.`);
    }
  });
  const connectionError=message=>Object.assign(new Error(message),{code:'ROCKETBRAIN_CONNECTION_CONTEXT'});
  /** Whether a table over the connection of a source has changes nobody submitted. */
  function pendingTableDraft({ db } = frontSource()) {
    return results.history.some(record => tableEditor.contexts.get(record.id)?.db === db &&
      (record.hasDraft || record.review || record.bulkDraft || record.editBusy));
  }
  /**
   * Objects are changed over a connection of its own. The server keeps such a statement waiting for as long as a transaction that used the object
   * is open, so it waits here for the consoles and data tabs of the data source, whichever connection they use. What only makes new tables,
   * views or schemas waits for nobody, except in SQLite, where a transaction locks the whole file. A console that lost its connection counts
   * while nobody knows how its transaction ended.
   */
  function assertNoOpenWork(sourceId, statements) {
    const isNew = makesOnlyNew(statements);
    for (const { engine, name, inTransaction, outcomeUnknown } of sources.has(sourceId) ? sources.openWorkOf(sourceId) : sessionsOf(sourceId)) {
      if (!inTransaction && !outcomeUnknown || isNew && engine !== 'sqlite') continue;
      throw Error(inTransaction ? `Commit or roll back the transaction of ${name ?? sources.record(sourceId).label} before changing database objects.`
        : `It is not known how the transaction of ${name ?? sources.record(sourceId).label} ended. Reconnect or close it before changing database objects.`);
    }
  }
  /**
   * Throws while something runs that would end with the connection of a data source, or while a table of it has changes nobody submitted. Consoles
   * with a connection of their own end with Deactivate only.
   */
  function assertSourceFree(record, reason) {
    reconcileStreamTransactions();
    const isEnd = reason === 'deactivated', staying = reason === 'replaced' ? sharingConsole(record.db)?.[0] : undefined;
    if (activeSessions(staying).some(({ db, sourceId }) => db === undefined || db === record.db || isEnd && isSame(sourceId, record.id))) throw connectionError(isEnd ? 'Finish the database operation before disconnecting this data source.' : 'Wait for the running query or database switch to finish.');
    if (pendingTableDraft(record)) throw connectionError(`Apply or discard pending table drafts before ${isEnd ? 'disconnecting this data source' : 'changing the database connection'}.`);
  }
  /** Asks before the transactions of consoles and tables end with the connection of a data source. */
  async function mayCloseSource({ db, mysql }, { reason } = {}) {
    // Where another connection takes the place, a console that shares this one keeps it: closeDatabaseResources.
    const staying = sharingConsole(db)?.[0]; if (staying && reason !== 'replaced') throw connectionError('Close shared profile consoles before changing the active data source.');
    const isPending = binding => {
      if (binding.db !== db || binding.id === staying) return false;
      try {
        const session = db.getSessionState(binding.id);
        return session.inTransaction || session.outcomeUnknown;
      } catch { return false; /* The failed connection has no transaction. */ }
    };
    // Switching a connection rolls back its open transactions through closeSession/dispose.
    if (!mysql || ![...tableSessions.values(), ...bindings.values()].some(isPending)) return;
    const choice = await vscode.window.showWarningMessage('Changing the connection closes SQL and table data sessions and rolls back uncommitted work. An interrupted write may already have committed; switching does not resolve its outcome.', { modal: true }, 'Roll Back and Switch');
    if (choice !== 'Roll Back and Switch') throw connectionError('The database switch was cancelled.');
  }
  /** What belonged to a connection that was closed. Its sessions end with it. */
  function forgetClosed() {
    const open = new Set([state.db, ...sources.records().map(({ db }) => db)]);
    for (const [clientId, binding] of tableSessions) if (!binding.profileSessionId && !open.has(binding.db)) {
      if (binding.resultId) results.dropTableResult(binding.resultId);
      tableSessions.delete(clientId);
    }
    for (const kept of [bindings, schemaMigrations, schemaRebuilds, streamReviews, streamTransactions]) for (const [id, { db }] of kept) if (!open.has(db)) kept.delete(id);
  }
  // What is asked of the server while the tree is drawn is put off while connections change, so it is drawn once more after that.
  let isTreeBehind = false;
  // In the desktop every saved source has the rows that were read of it last. An action takes one through liveRows, which connects its source first.
  if (desktop) schemaTree.attachSources?.(sources, { memento: context.workspaceState });
  const liveRows = require('./db/live-row').createLiveRows({ sources, tree: schemaTree, toldFailures: () => toldFailures });
  const ofRow = (id, action) => rowAction({ liveRows }, id, action);
  context.subscriptions.push(liveRows);
  context.subscriptions.push(sources.onDidChange(({ sourceId, kind, from }) => {
    const isFront = sources.front() !== undefined && isSame(sources.front().id, sourceId);
    if (kind === 'state' && sources.has(sourceId)) { watchWork(sources.record(sourceId)); updateStatus(); }
    // One connection takes the place of another: that is one change. Whoever works with the source in front hears nothing of the others.
    if (kind === 'connected' || kind === 'disconnected' && (from !== 'replaced' || !sources.front()) || from === 'front') {
      isTreeBehind = true;
      if (toldFront.db !== state.db || toldFront.epoch !== state.epoch) tellCatalog({ label: state.label, sourceId, kind });
      forgetClosed(); schemaTree.refresh(); updateStatus();
    } else if (kind === 'contents' && isFront) noticeCatalog(from === 'stale');
    else if (kind === 'state' && isTreeBehind && !state.switching) { isTreeBehind = false; schemaTree.refresh(); }
  }));
  async function connectMysql(config) {
    const id = require('./db/connection-security').connectionProfile(config)?.id;
    if (id) askedSources.set(id.toLowerCase(), id);
    const { db, epoch, metadata, tableLayoutConnection } = await sources.attach(config);
    const current = databaseGuard(db, epoch);
    if (metadata) await verifySavedMetadata(db, tableLayoutConnection, metadata, () => current() && state.metadata === metadata);
  }
  async function bind(document) {
    assertNotEventDraft(document);
    if(exclusiveDatabaseWork())throw new Error('Finish the schema operation or pending import transaction before using a console.');
    if (!document || document.languageId !== 'sql') throw new Error('Open a SQL editor first.');
    if (sqlDrafts.isRecovered(document)) throw Error('Open the active database console to run SQL from an offline draft.');
    assertFileRouteIdle(document);
    if (isProfileConsole(document)) throw Error('This operation uses the active database. Use Run Selected SQL in a profile console.');
    if (state.disposed || state.switching) throw new Error('The database is changing or the workspace has closed.');
    if (state.mysql && !vscode.workspace.isTrusted) throw new Error('Trust this workspace before using a database.');
    const key = document.uri.toString();
    if (!bindings.has(key)) {
      assertFrontPlace();
      const clientId = `console-${++sequence}`;
      const binding = { id: state.mysql ? state.db.clientSessionId('console', clientId) : clientId,
        clientId, uri: document.uri, epoch: state.epoch, db: state.db, sourceId: sources.front()?.id };
      // Install before awaiting so concurrent actions on the editor share the same session.
      bindings.set(key, binding);
      const db = state.db;
      if (state.mysql) {
        state.connecting.add(binding.id);
        binding.ready = openOwnedSession(db, binding.id).finally(() => state.connecting.delete(binding.id));
      }
    }
    const bound = bindings.get(key);
    if (bound.ready) {
      try { await bound.ready; }
      catch (error) { if (bindings.get(key) === bound) bindings.delete(key); throw error; }
      finally { delete bound.ready; }
    }
    if (!isBound(bound) || state.disposed || bindings.get(key) !== bound) throw new Error('This console changed while connecting. Try again.');
    bound.documentClosed = false;
    updateStatus();
    return bound;
  }
  async function sessionAction(action, resource) {
    const document = sqlEditorForAction(vscode, resource)?.document;
    if (!state.mysql && !isProfileConsole(document)) throw new Error('Connect to MySQL or MariaDB to use console transactions.');
    if (!vscode.workspace.isTrusted) throw new Error('Trust this workspace before using a database.');
    const binding = await bindInteractive(document);
    assertBinding(document, binding);
    return withSession(binding.id, action);
  }
  async function bindInteractive(document) {
    // A console that is run while a source connects waits for it, as in the original.
    while (state.switching && !state.disposed) await state.switched;
    if (sqlDrafts.isRecovered(document)) throw Error('This is an offline SQL draft. Copy the reviewed text to a console connected to the intended database.');
    assertFileRouteIdle(document);
    if (!isProfileConsole(document)) return bind(document);
    if (exclusiveDatabaseWork(sourceOf({ sourceId: consoleSourceId(document) }))) throw Error('Finish the schema operation or pending import transaction before using a console.');
    const binding = existingBinding(document);
    if (!binding || document.isClosed || document.languageId !== 'sql') {
      if (fileProfiles.get(document?.uri)) throw Error('The saved file’s profile session is closed. Use Bind SQL File to Database Profile to choose a live session.');
      throw Error('Open a new dedicated console from its database profile.');
    }
    binding.documentClosed = false;
    return binding;
  }
  function assertBinding(document, binding) {
    assertFileRouteIdle(document);
    const current = isProfileConsole(document) ? profileSessions.has(binding.id) : isBound(binding);
    if (state.disposed || state.switching || !current || existingBinding(document) !== binding) throw new Error('The connection changed. Try this console action again.');
  }
  async function consoleRun(id, action) {
    if (consoleBusy(id)) throw Error('This console already has a running query.');
    const run = { isCancelled: false, isShown: false };
    consoleRuns.set(id, run); updateStatus();
    try { return await action(run); } finally { consoleRuns.delete(id); updateStatus(); }
  }
  function cancelBoundQuery(binding, expectedDatabase) {
    if (!binding || !consoleBusy(binding.id) || !vscode.workspace.isTrusted || state.disposed || state.switching) return;
    const profile = profileSessions.get(binding.id);
    if (profile ? profile.epoch !== binding.epoch : !connectedSource(binding) || !isBound(binding)) return;
    const { db } = profile ?? binding;
    if (expectedDatabase && expectedDatabase !== db) return;
    const run = consoleRuns.get(binding.id);
    if (run) run.isCancelled = true;
    if (state.running.has(binding.id)) return db.cancel(binding.id);
  }
  /** Runs something in a session. `own`: its connection, for a session that belongs to no console and no table. */
  async function withSession(id, action, own) {
    const client = own ? { db: own, sourceId: sources.front()?.id } : clientOf(id);
    if (exclusiveDatabaseWork(sourceOf(client))) throw Error('Finish the schema operation or pending import transaction before using a console.');
    if (state.disposed || state.switching || (!state.mysql && !profileSessions.has(id) &&
        !profileSessions.has(sessionClient(id)?.profileSessionId))) throw new Error('Connect to MySQL or MariaDB first.');
    if (!vscode.workspace.isTrusted) throw new Error('Trust this workspace before using a database.');
    // Also between two statements of a run: whatever takes the session there would end the run.
    if (consoleBusy(id) || state.connecting.has(id)) throw new Error('Cancel or finish the query in this console first.');
    const db = own ?? consoleDatabase(id);
    if (own) activities.set(id, client);
    state.running.add(id);
    updateStatus();
    try { return await action(id, db); }
    finally { state.running.delete(id); if (own) activities.delete(id); updateStatus(); }
  }
  async function openSql(text, assertSource) {
    const document = await vscode.workspace.openTextDocument({ language: 'sql', content: text });
    assertSource?.();
    const editor = await vscode.window.showTextDocument(document, { preview: false });
    assertSource?.();
    await bind(document); return editor;
  }
  async function openProfileEditor(id, text, assertSource = () => {}) {
    const record = profileSessions.get(id);
    if (!record) throw Error('Open a new dedicated console from its database profile.');
    const {uri,created} = profileFiles.openOrCreate(record.profile.id,record.profile.database,
      record.label,text,profileBindings.keys());
    const key = uri.toString();
    const binding = { id, uri, epoch: record.epoch };
    profileBindings.set(key, binding);
    try {
      const document = await vscode.workspace.openTextDocument(uri);
      if (state.disposed || profileSessions.get(id) !== record || !vscode.workspace.isTrusted) throw Error('The profile console changed while opening.');
      assertSource();
      const editor = await vscode.window.showTextDocument(document, { preview: false });
      assertBinding(document, binding);
      assertSource();
      binding.documentClosed = false;
      return editor;
    } catch (error) {
      profileBindings.delete(key);
      try {
        if (created) profileFiles.deletePersistent(uri);
        else profileFiles.remove(uri);
      } catch (cleanup) { output.appendLine('Profile console cleanup: '+cleanup.message); }
      throw error;
    }
  }
  // `shown`: the editor is already in its place, so only the document is joined to the session.
  async function openManagedProfileEditor(id, uri, { right = false, preview = false, shown = false } = {}) {
    const record = profileSessions.get(id);
    const assertFree = () => { if (!record || profileBindings.has(uri.toString())) throw Error('This query console already has a live session.'); };
    assertFree();
    await assertConsoleFile(uri, record.profile.id);
    assertFree();
    const key = uri.toString(), binding = { id, uri, epoch: record.epoch };
    profileBindings.set(key, binding);
    try {
      const document = await vscode.workspace.openTextDocument(uri);
      if (document.isClosed || document.languageId !== 'sql' || state.disposed ||
          profileSessions.get(id) !== record || !vscode.workspace.isTrusted) {
        throw Error('The managed query console changed while opening.');
      }
      if (shown) { binding.documentClosed = false; return { document }; }
      const editor = await vscode.window.showTextDocument(document, {
        preview, ...(right && vscode.ViewColumn?.Beside ? { viewColumn: vscode.ViewColumn.Beside } : {})
      });
      assertBinding(editor.document, binding);
      binding.documentClosed = false;
      return editor;
    } catch (error) {
      if (profileBindings.get(key) === binding) profileBindings.delete(key);
      throw error;
    }
  }
  // The engine of a console: the dialect of its live connection, MySQL for the services built on MySQL, SQLite for the demo.
  function consoleDialect(document) {
    return liveDialect(document) ?? (state.mysql || isProfileConsole(document) ? 'mysql' : 'sqlite');
  }
  // So many consoles have a connection at once: those of one data source, and all of them.
  const MAX_OF_SOURCE = 12, MAX_CONSOLES = 48;
  function assertConsoleRoom(sourceId) {
    const open = [...profileSessions.values()].map(({ profile }) => profile.id), waiting = [...state.connecting].map(id => activities.get(id)?.sourceId), all = [...open, ...waiting];
    if (all.length >= MAX_CONSOLES || all.filter(id => isSame(id, sourceId)).length >= MAX_OF_SOURCE) throw connectionError('Close an unused query console before opening another.');
  }
  /** A console of a data source whose engine is neither MySQL nor MariaDB. `createService` makes its connection. */
  async function openLiveConsole({ profile, label, endpoint, routeKey, dialect, createService, changed, openDefinition, openRelated }, { fileUri, right = false, preview = false, shown = false } = {}) {
    if (!vscode.workspace.isTrusted || state.disposed || state.switching) throw connectionError('Trust this open workspace before opening a query console.');
    if (exclusiveDatabaseWork(sourceOf({ sourceId: profile.id }))) throw connectionError('Finish the current database operation before opening a query console.');
    if (typeof fileUri !== 'string' || fileUri.length > 4096) throw connectionError('Choose an application-owned SQL console file.');
    const uri = vscode.Uri.parse(fileUri);
    await assertConsoleFile(uri, profile.id);
    if (profileBindings.has(uri.toString())) throw connectionError('This query console already has a live session.');
    assertConsoleRoom(profile.id);
    const epoch = ++sequence, id = 'profile-console-' + epoch;
    const db = createService({ reportActivity: activityLog.createReporter(), reportSession: updateStatus });
    state.connecting.add(id); activities.set(id, { db, sourceId: profile.id }); state.candidates.add(db); pendingProfileSources.set(db, profile.id);
    try {
      const { database } = await db.openSession(id, { readOnly: false });
      if (!vscode.workspace.isTrusted || state.disposed || state.switching) throw connectionError('The workspace changed while opening the query console.');
      profileSessions.set(id, { db, epoch, label, endpoint, routeKey, dialect, changed, openDefinition, openRelated, sessionControl: 'dedicated', ownsDb: true,
        profile: { id: profile.id, name: profile.name, database } });
      const editor = await openManagedProfileEditor(id, uri, { right, preview, shown });
      return { sessionId: id, uri: editor.document.uri.toString(), profile: { id: profile.id, name: profile.name, database } };
    } catch (error) {
      profileSessions.delete(id);
      await db.dispose();
      throw error;
    } finally {
      state.connecting.delete(id); activities.delete(id); state.candidates.delete(db); pendingProfileSources.delete(db);
      updateStatus();
    }
  }
  // These connections come back by themselves: after a cancelled SQLite statement or a lost process the next run connects again.
  async function readyLiveConsole(document) {
    const binding = existingBinding(document), record = binding && profileSessions.get(binding.id);
    if (record?.dialect && record.epoch === binding.epoch && !state.running.has(binding.id)) await record.db.observeSqlExecutionContext(binding.id);
  }
  async function openProfileConsole(config, { fileUri, right = false, preview = false, shown = false } = {}) {
    if (!vscode.workspace.isTrusted || state.disposed || state.switching) throw connectionError('Trust this open workspace before opening a profile console.');
    const profile = require('./db/connection-security').connectionProfile(config);
    if (exclusiveDatabaseWork(sourceOf({ sourceId: profile?.id }))) throw connectionError('Finish the current database operation before opening a profile console.');
    if (!profile?.id) throw connectionError('Choose a saved database profile.');
    if (fileUri !== undefined && (typeof fileUri !== 'string' || fileUri.length > 4096)) {
      throw connectionError('Choose an application-owned SQL console file.');
    }
    const managedUri = fileUri === undefined ? undefined : vscode.Uri.parse(fileUri);
    if (managedUri) {
      await assertConsoleFile(managedUri, profile.id);
      if (profileBindings.has(managedUri.toString())) throw connectionError('This query console already has a live session.');
    }
    const routeKey = tableLayoutConnectionKey(config, profile);
    // A connection that Database Explorer made before the settings were changed leads elsewhere: the console gets one of its own.
    const tree = sources.front();
    const activeShared = tree?.connectedProfile?.id === profile.id && routeKey !== undefined && tree.tableLayoutConnection === routeKey &&
      ['single-shared', 'shared-introspection'].includes(tree.db.getSessionControl());
    const sessionControl = activeShared ? tree.db.getSessionControl() : config.sessionControl || 'legacy';
    if (['single-shared', 'shared-introspection'].includes(sessionControl)) {
      const existing = [...profileSessions].find(([, row]) => row.profile.id === profile.id &&
        row.sessionControl === sessionControl);
      if (existing) {
        const [id, record] = existing;
        if (record.routeKey !== routeKey ||
            record.profile.database !== config.database) throw connectionError('The saved source changed. Reconnect its shared session.');
        const editor = managedUri ? await openManagedProfileEditor(id, managedUri, { right, preview, shown }) :
          await openProfileEditor(id, '-- Shared profile: ' + record.label.replace(/[\r\n]/g, ' ') + '\nSELECT DATABASE() AS current_schema;\n');
        return { sessionId: id, uri: editor.document.uri.toString(), profile: { ...record.profile } };
      }
    }
    assertConsoleRoom(profile.id);
    const label = profile.name + ' · ' + config.database;
    const epoch = ++sequence, id = 'profile-console-' + epoch;
    // DataGrip's consoles write unless their data source is read-only.
    const readOnly = Boolean(config.writeProtection?.connectionReadOnly);
    const db = activeShared ? tree.db : new MysqlService({ ...config, readOnly }, {
      reportActivity: activityLog.createReporter(), reportSession: updateStatus, ...connectionOptionsOf(config), begins: true,
      sharedSessionId: ['single-shared', 'shared-introspection'].includes(sessionControl) ? id : 'default' });
    const sessionId = activeShared ? db.clientSessionId('console', id) : id;
    const endpoint = profile.transport?.kind || `${profile.host || config.host}:${profile.port || config.port || 3306}`;
    const record = { db, epoch, label, endpoint, sessionControl, readOnly, ownsDb: !activeShared, routeKey, server: targetOf(profile),
      place: sourcePlace(profile.id, routeKey, profile.database),
      profile: { id: profile.id, name: profile.name, database: config.database } };
    state.connecting.add(sessionId); activities.set(sessionId, { db, sourceId: profile.id });
    if (!activeShared) { state.candidates.add(db); pendingProfileSources.set(db, profile.id); }
    try {
      await openOwnedSession(db, sessionId, readOnly);
      if (!vscode.workspace.isTrusted || state.disposed || state.switching) throw connectionError('The workspace changed while opening the profile console.');
      profileSessions.set(sessionId, record);
      const editor = managedUri ? await openManagedProfileEditor(sessionId, managedUri, { right, preview, shown }) :
        await openProfileEditor(sessionId, '-- ' + (['dedicated', 'legacy'].includes(sessionControl) ? 'Dedicated' : 'Shared') +
          ' profile: ' + label.replace(/[\r\n]/g, ' ') + '\nSELECT DATABASE() AS current_schema;\n');
      return { sessionId, uri: editor.document.uri.toString(), profile: { ...record.profile } };
    } catch (error) {
      profileSessions.delete(sessionId);
      if (!activeShared) await db.dispose();
      throw error;
    } finally {
      state.connecting.delete(sessionId); activities.delete(sessionId);
      if (!activeShared) { state.candidates.delete(db); pendingProfileSources.delete(db); }
      updateStatus();
    }
  }
  function requireProfileSession(selection) {
    const record = profileSessions.get(selection?.sessionId);
    if (!record || record.profile.id !== selection?.profileId || !vscode.workspace.isTrusted ||
        state.disposed || state.switching) throw Error('The selected profile session is no longer available. Refresh Database Connections.');
    return record;
  }
  function assertFileRouteIdle(document) {
    if (movingSqlFiles.has(document?.uri?.toString())) throw Error('Finish moving this SQL file first.');
    if (fileProfiles.busy(document?.uri)) throw Error('Finish changing the SQL file’s database profile first.');
  }
  function reserveSqlFileMove(source, destination) {
    if (!vscode.workspace.isTrusted || state.disposed || state.switching) throw Error('The SQL workspace changed. Review the move again.');
    const from = source.toString(), to = destination.toString();
    if ([source, destination].some(uri => fileProfiles.get(uri) || fileProfiles.busy(uri) ||
        profileBindings.has(uri.toString()) || movingSqlFiles.has(uri.toString()))) {
      throw Error('Detach the file’s dedicated database association before moving it.');
    }
    const binding = bindings.get(from);
    const session = binding && connectedSource(binding) && isBound(binding) ? binding.db.getSessionState(binding.id) : undefined;
    if (bindings.has(to) || binding && (consoleBusy(binding.id) || state.connecting.has(binding.id)) ||
        session?.busy || session?.inTransaction || session?.outcomeUnknown) {
      throw Error('Finish the SQL activity and resolve any transaction before moving this file.');
    }
    movingSqlFiles.add(from);
    movingSqlFiles.add(to);
    return { dispose() { movingSqlFiles.delete(from); movingSqlFiles.delete(to); } };
  }
  function requireSqlFile(document) {
    if (!vscode.workspace.isTrusted || state.disposed || state.switching || !document || document.isClosed ||
        document.languageId !== 'sql' || document.uri.scheme !== 'file' ||
        !vscode.workspace.getWorkspaceFolder(document.uri) || analysisOnlySql(document)) {
      throw Error('Open a saved SQL file in the trusted workspace before changing its profile.');
    }
    assertFileRouteIdle(document);
  }
  function liveFileDestination(selection) {
    const record = requireProfileSession(selection);
    const session = record.db.getSessionState(selection.sessionId);
    if (!record.routeKey || !session.connected || session.needsReconnect || session.outcomeUnknown ||
        consoleBusy(selection.sessionId) || state.connecting.has(selection.sessionId)) {
      throw Error('Choose a connected dedicated profile session with a known transaction state.');
    }
    return { record, session };
  }
  async function changeSqlFileProfile(document, selection, confirm) {
    requireSqlFile(document);
    const uri = document.uri, key = uri.toString(), version = document.version;
    const before = fileProfiles.get(uri), binding = existingBinding(document);
    if (!selection && !before) throw Error('This SQL file has no dedicated database profile.');
    const destination = selection && liveFileDestination(selection);
    const route = destination && { id: destination.record.profile.id, key: destination.record.routeKey, label: destination.record.label };
    const approve = await confirm?.({ path: vscode.workspace.asRelativePath(uri), before: before?.label,
      after: route?.label, endpoint: destination?.record.endpoint, routeChanged: before && route && before.key !== route.key,
      readOnly: destination?.session.readOnly, inTransaction: destination?.session.inTransaction });
    if (approve !== true) return { state: 'retained' };
    requireSqlFile(document);
    const latest = selection && liveFileDestination(selection);
    const sameSession = ({ connectionId, readOnly, autocommit, inTransaction }) =>
      [connectionId, readOnly, autocommit, inTransaction].join('/');
    if (document.version !== version || document.uri.toString() !== key ||
        fileProfiles.get(uri) !== before || existingBinding(document) !== binding ||
        (destination && (latest.record !== destination.record || sameSession(latest.session) !== sameSession(destination.session)))) {
      throw Error('The SQL file or selected database session changed. Review the profile again.');
    }
    if (binding && (consoleBusy(binding.id) || state.connecting.has(binding.id))) {
      throw Error('Finish the current SQL operation before changing this file’s profile.');
    }
    const unsharedActive = binding && bindings.get(key) === binding && linkedEditors(binding.id).length === 1 && connectedSource(binding);
    if (unsharedActive) {
      const session = binding.db.getSessionState(binding.id);
      if (session.inTransaction || session.outcomeUnknown) throw Error('Resolve this file’s active transaction before changing its profile.');
      // Reserve the old session during persistence. Detaching the sole ordinary editor releases it.
      state.running.add(binding.id);
    }
    try {
      await fileProfiles.set(uri, route);
      if (binding === bindings.get(key)) bindings.delete(key);
      if (binding === profileBindings.get(key)) profileBindings.delete(key);
      if (unsharedActive) await binding.db.closeSession(binding.id);
      if (!destination) return { state: 'forgotten', uri: key };
      const current = liveFileDestination(selection);
      const { record } = current;
      if (record !== destination.record || document.isClosed || sameSession(current.session) !== sameSession(destination.session)) {
        throw Error('The profile association was saved. Reopen the SQL file and choose its live session again.');
      }
      profileBindings.set(key, { id: selection.sessionId, uri, epoch: record.epoch });
      return { state: 'bound', uri: key, profileId: route.id, sessionId: selection.sessionId };
    } finally {
      if (unsharedActive) state.running.delete(binding.id);
      if (fileProfiles.get(uri) !== before) { sqlFileProfileEvents.fire(document); schemaTree.refresh(); }
      updateStatus();
    }
  }
  command('rocketbrain.connections.bindSqlFile', async resource => {
    const document = sqlEditorForAction(vscode, resource)?.document;
    requireSqlFile(document);
    const choices = profileSessionList().filter(row => row.connected && !row.needsReconnect && !row.outcomeUnknown)
      .map(row => ({ label: profileSessions.get(row.id).label, description: row.id,
        detail: row.readOnly ? 'Read only' : row.inTransaction ? 'Writes · transaction active' : 'Writes enabled',
        target: { sessionId: row.id, profileId: row.profileId } }));
    if (!choices.length) throw Error('Open a dedicated console for the intended database profile first.');
    const selected = await vscode.window.showQuickPick(choices, { title: 'Choose the Database Session for This SQL File' });
    if (!selected) return;
    return changeSqlFileProfile(document, selected.target, async ({ path, before, after, endpoint, routeChanged, readOnly, inTransaction }) =>
      await vscode.window.showWarningMessage('Bind this SQL file to the selected database session?', { modal: true,
        detail: `${path}\n${before ? 'Previous association: ' + before + '\n' : ''}Destination: ${after} · ${endpoint}\n` +
          (routeChanged ? 'The selected connection differs from the remembered destination.\n' : '') +
          (readOnly ? 'The selected session is read only.' : inTransaction ?
            'This file will use the selected session’s open write transaction.' : 'Writes are enabled in the selected session.') }, 'Bind Database Profile') === 'Bind Database Profile');
  });
  // Attach Data Source of a SQL file in Files (docs/desktop-04120-attach-data-source.md): the file runs on the chosen data source from
  // its next statement on. A session the file had on another data source closes, unless another editor shares it.
  async function attachSqlFile(uri, source) {
    if (!vscode.workspace.isTrusted || state.disposed || state.switching) throw Error('Trust this workspace before attaching a data source.');
    if (!isSqlUri(vscode, uri)) throw Error('Choose a SQL file in Files.');
    if (isManagedConsole({ uri })) throw Error('A query console keeps the data source it was made for.');
    const id = typeof source?.id === 'string' ? source.id : '';
    if (!/^[a-f\d-]{36}$/i.test(id) || !consoleConnector?.available(id)) throw Error('Choose a saved data source.');
    const key = uri.toString(), before = fileProfiles.get(uri);
    if (before?.id.toLowerCase() === id.toLowerCase()) return { state: 'attached', uri: key, profileId: before.id };
    if (fileProfiles.busy(uri) || movingSqlFiles.has(key)) throw Error('Finish changing this SQL file first.');
    const binding = bindings.get(key) ?? profileBindings.get(key);
    if (binding && (consoleBusy(binding.id) || state.connecting.has(binding.id))) throw Error('Finish the current SQL operation in this file first.');
    const shared = binding && linkedEditors(binding.id).length > 1;
    const live = binding && (profileSessions.has(binding.id) || connectedSource(binding));
    if (binding && !shared && live) {
      const session = consoleDatabase(binding.id).getSessionState(binding.id);
      if (session.inTransaction || session.outcomeUnknown) throw Error('Commit or roll back the transaction of this SQL file first.');
    }
    const label = String(source.name ?? '').replace(/[\r\n]+/g, ' ').trim().slice(0, 200) || 'Data source';
    const route = { id, key: require('node:crypto').createHash('sha256').update(JSON.stringify(['attached', id.toLowerCase()])).digest('hex'), label };
    if (binding) state.running.add(binding.id);
    try {
      await fileProfiles.set(uri, route);
    } finally { if (binding) state.running.delete(binding.id); }
    try {
      if (binding && !shared && live) await closeConsoleBindings(binding.id);
      else if (binding) { if (bindings.get(key) === binding) bindings.delete(key); if (profileBindings.get(key) === binding) profileBindings.delete(key); }
    } finally {
      const document = vscode.workspace.textDocuments.find(item => item.uri.toString() === key);
      if (document) sqlFileProfileEvents.fire(document);
      schemaTree.refresh(); updateStatus();
    }
    return { state: 'attached', uri: key, profileId: id };
  }
  command('rocketbrain.connections.forgetSqlFile', resource => changeSqlFileProfile(sqlEditorForAction(vscode, resource)?.document, undefined, async ({ path, before }) =>
    await vscode.window.showWarningMessage('Remove this SQL file’s database association?', { modal: true,
      detail: `${path}\nDatabase: ${before}\nFuture queries can use the active database. The dedicated session stays open.` },
    'Remove Association') === 'Remove Association'));
  async function revealProfileSession(selection) {
    const record = requireProfileSession(selection);
    if (selection.expectedConnectionId !== undefined &&
        record.db.getSessionState(selection.sessionId).connectionId !== selection.expectedConnectionId) {
      throw Error('The database session changed. Refresh Services and select it again.');
    }
    const editors = linkedEditors(selection.sessionId), open = openEditorUris();
    const active = currentDocument()?.uri.toString();
    const entry = editors.find(binding => binding.uri.toString() === active) ??
      editors.find(binding => open.has(binding.uri.toString())) ?? editors[0];
    if (!entry) throw Error('No SQL editor is associated with this profile session.');
    const document = await vscode.workspace.openTextDocument(entry.uri);
    if (requireProfileSession(selection) !== record) throw Error('The profile session changed while opening its editor.');
    if (selection.expectedConnectionId !== undefined &&
        record.db.getSessionState(selection.sessionId).connectionId !== selection.expectedConnectionId) {
      throw Error('The database session changed while opening its editor. Refresh Services and select it again.');
    }
    assertBinding(document, entry);
    const editor = await vscode.window.showTextDocument(document, {
      preview: selection.preview === true,
      ...(selection.right && vscode.ViewColumn?.Beside ? { viewColumn: vscode.ViewColumn.Beside } : {})
    });
    assertBinding(editor.document, entry);
    entry.documentClosed = false;
    publishProfileSessions();
    return { sessionId: selection.sessionId, uri: editor.document.uri.toString() };
  }
  async function readProfileSessionCatalog(selection, record, { observeReference = false } = {}) {
    const session = record.db.getSessionState(selection.sessionId);
    if (!session.connected || session.needsReconnect || session.outcomeUnknown) {
      throw Error('Resolve the selected profile session before opening its catalog.');
    }
    const referenceContext = observeReference && await record.db.observeSqlReferenceContext(selection.sessionId);
    const catalog = await record.db.metadata();
    if (requireProfileSession(selection) !== record || catalog.database !== record.profile.database) {
      throw Error('The profile session changed during catalog inspection.');
    }
    return { profile: { ...record.profile }, catalog, ...(referenceContext && { referenceContext }) };
  }
  async function inspectProfileSessionCatalog(selection) {
    const record = requireProfileSession(selection);
    return withSession(selection.sessionId, () => readProfileSessionCatalog(selection, record));
  }
  const pendingProfileCatalogReads = new Map(), profileCatalogReadTails = new Map();
  function sharedProfileCatalogRead(sessionId, key, read) {
    const existing = pendingProfileCatalogReads.get(key);
    if (existing) return existing;
    const previous = profileCatalogReadTails.get(sessionId);
    const pending = (async () => {
      if (previous) await previous.catch(() => {});
      return read();
    })();
    pendingProfileCatalogReads.set(key, pending);
    profileCatalogReadTails.set(sessionId, pending);
    void pending.finally(() => {
      if (pendingProfileCatalogReads.get(key) === pending) pendingProfileCatalogReads.delete(key);
      if (profileCatalogReadTails.get(sessionId) === pending) profileCatalogReadTails.delete(sessionId);
    }).catch(() => {});
    return pending;
  }
  async function captureProfileSqlCatalog(document, { typeCompletion = false, requestedSchema } = {}) {
    const origin = captureSqlConsoleOrigin(document), binding = existingBinding(document);
    if (!origin?.sessionId || !binding || currentDocument() !== document) return;
    const selection = { sessionId: origin.sessionId, profileId: origin.profileId };
    const record = requireProfileSession(selection);
    const { connectionId, database, schemaRevision } = record.db.getSessionState(selection.sessionId);
    const changed = () => Error(typeCompletion ? 'The bound database session changed. Open completion again.' :
      'The bound database session changed. Copy the reference again.');
    // A catalog belongs to the session and its schema. What was typed, run or looked at while it was read makes nobody read it again.
    function sameSession() {
      origin.assertCurrent();
      const session = record.db.getSessionState(selection.sessionId);
      if (document.isClosed || requireProfileSession(selection) !== record || existingBinding(document) !== binding ||
          !session.connected || session.connectionId !== connectionId || session.database !== database ||
          session.schemaRevision !== schemaRevision || session.needsReconnect || session.outcomeUnknown) throw changed();
      return session;
    }
    function assertCurrent() {
      const session = sameSession();
      if (typeCompletion) assertBinding(document, binding);
      if (currentDocument() !== document || session.inTransaction || session.busy || state.running.has(selection.sessionId)) throw changed();
    }
    // A reading that began before another console changed a table, or before Refresh, is not the one to wait for: it may show the old schema.
    const key = JSON.stringify([selection.sessionId, record.epoch, connectionId, schemaRevision, schemaVersion(record), state.epoch, state.metadata?.revision ?? null,
      document.uri.toString(), origin.schema, typeCompletion ? 'types' : 'references', requestedSchema ?? null]);
    const captured = await sharedProfileCatalogRead(selection.sessionId, key, () => {
      sameSession();
      if (currentDocument() !== document) throw changed();
      if (typeCompletion) return record.db.captureSqlTypeCompletionCatalog(selection.sessionId, requestedSchema);
      if (state.running.has(selection.sessionId)) throw Error('Cancel or finish the query in this console first.');
      return readProfileSessionCatalog(selection, record, { observeReference: true });
    });
    // Whether it may be shown now is for those to ask who show it.
    if (typeCompletion) sameSession(); else assertCurrent();
    const { catalog, referenceContext } = captured;
    if (!catalog.semanticContextObserved || !referenceContext ||
        referenceContext.connectionId !== connectionId || referenceContext.database !== database ||
        catalog.database !== (requestedSchema ?? database) || catalog.dialect !== referenceContext.dialect ||
        catalog.serverVersion !== referenceContext.serverVersion) return;
    const frame = { catalog: { ...catalog, sqlMode: referenceContext.sqlMode }, assertCurrent };
    if (!typeCompletion) return frame;
    // A question of the editor is no statement of the user: the console is not shown as running, and what is run meanwhile waits for it.
    const guardedRead = (operation, assert) => sharedProfileCatalogRead(selection.sessionId, `question:${randomUUID()}`, async () => {
      assert();
      const result = await operation();
      assert();
      return result;
    });
    // Behind a statement that runs there, and one that was started since says nothing against the answer: it is asked for again after that.
    return { ...frame, revalidate: () => guardedRead(() => captured.revalidate(), sameSession),
      routineArgumentTypes: target => guardedRead(() => captured.routineArgumentTypes(target), assertCurrent) };
  }
  async function withManagedSqlObjectSource(document, action, assertSelection = () => {}, { allowInactive = false } = {}) {
    if (!isManagedConsole(document) || !allowInactive && currentDocument() !== document || typeof action !== 'function') {
      throw Error('Open a managed SQL console on its database profile before navigating to an object definition.');
    }
    const origin = captureSqlConsoleOrigin(document), binding = existingBinding(document);
    if (!origin?.sessionId || !binding) throw Error('The managed SQL console is not bound to a database session.');
    const sessionId = origin.sessionId;
    const record = requireProfileSession({ sessionId, profileId: origin.profileId });
    const observed = record.db.getSessionState(sessionId);
    if (!observed.connected || !observed.connectionId || observed.needsReconnect || observed.outcomeUnknown ||
        observed.inTransaction || state.connecting.has(sessionId)) {
      throw Error('Finish or reconnect the managed SQL console before reading its object definition.');
    }
    const connectionId = observed.connectionId, schemaRevision = observed.schemaRevision;
    const documentVersion = document.version, resolveMode = managedResolveMode(document);
    let metadataConnection = record.db._metadataSession?.connection;
    let sourceInvalidated = false;
    const sourceAlive = () => {
      if (sourceInvalidated) return false;
      try {
        if (!vscode.workspace.isTrusted || state.disposed || state.switching || profileSessions.get(sessionId) !== record) {
          sourceInvalidated = true;
          return false;
        }
        const current = record.db.getSessionState(sessionId);
        const valid = current.connected && current.connectionId === connectionId &&
          current.database === observed.database && current.schemaRevision === schemaRevision &&
          !current.needsReconnect && !current.outcomeUnknown && !current.inTransaction &&
          !state.connecting.has(sessionId) &&
          existingBinding(document) === binding && document.version === documentVersion &&
          managedResolveMode(document) === resolveMode && record.db._metadataSession?.connection === metadataConnection;
        if (!valid) sourceInvalidated = true;
        return valid;
      } catch { sourceInvalidated = true; return false; }
    };
    const assertActive = () => {
      assertSelection();
      origin.assertCurrent();
      if (!allowInactive && currentDocument() !== document || document.isClosed ||
          existingBinding(document) !== binding || !sourceAlive()) {
        throw Error('The managed SQL editor or its database profile changed. Resolve the definition again.');
      }
    };
    assertActive();
    const query = async (sql, values) => {
      assertActive();
      const result = await record.db._metadataQuery(sql, values);
      const connected = record.db._metadataSession?.connection;
      if (metadataConnection && metadataConnection !== connected) {
        throw Error('The profile metadata connection changed. Resolve the definition again.');
      }
      metadataConnection = connected;
      assertActive();
      return result;
    };
    const result = await sharedProfileCatalogRead(sessionId, `object-source:${randomUUID()}`, () => {
      assertActive();
      return action({ query, assertActive });
    });
    assertActive();
    return { result, sourceKey: `profile:${record.epoch}:${sessionId}:${connectionId}`,
      sourceLabel: record.profile.name, sourceAlive };
  }
  async function closeProfileSession(selection, confirm) {
    const record = requireProfileSession(selection);
    return withSession(selection.sessionId, async id => {
      const { connectionId, inTransaction, outcomeUnknown } = record.db.getSessionState(id);
      if (selection.expectedConnectionId !== undefined && connectionId !== selection.expectedConnectionId) {
        throw Error('The database session changed. Refresh Services and select it again.');
      }
      const editorCount = linkedEditors(id).length;
      if ((inTransaction || outcomeUnknown || editorCount > 1) &&
          await confirm?.({ inTransaction, outcomeUnknown, editorCount }) !== true) {
        return { state: 'retained' };
      }
      if (requireProfileSession(selection) !== record) throw Error('The profile session changed before closing.');
      if (!outcomeUnknown && record.db.getSessionState(id).outcomeUnknown) return { state: 'retained' };
      await closeConsoleBindings(id);
      return { state: 'closed' };
    });
  }
  function managedConsoleSession(uri) {
    let target;
    try { target = managedConsoles.inspectFile(uri); } catch { return null; }
    const binding = profileBindings.get(uri.toString()), record = binding && profileSessions.get(binding.id);
    if (!record || record.profile.id !== target.profileId) return null;
    const session = record.db.getSessionState(binding.id);
    return { profileId: target.profileId, sessionId: binding.id, connected: session.connected,
      inTransaction: session.inTransaction, outcomeUnknown: session.outcomeUnknown,
      needsReconnect: session.needsReconnect };
  }
  async function releaseManagedConsoleFile(uri) {
    if (!vscode.workspace.isTrusted || state.disposed) throw Error('Trust this workspace before changing query console files.');
    const target = await managedConsoles.assertFile(uri);
    if (openEditorUris().has(uri.toString())) throw Error('Save and close the query console editor before changing its file.');
    const binding = profileBindings.get(uri.toString());
    if (!binding) {
      managedResolveModes.delete(uri.toString());
      return { state: 'unbound', profileId: target.profileId };
    }
    const record = profileSessions.get(binding.id);
    if (!record || record.profile.id !== target.profileId) throw Error('The query console session changed. Reopen Files.');
    const session = record.db.getSessionState(binding.id);
    if (consoleBusy(binding.id) || state.connecting.has(binding.id) || session.busy ||
        session.inTransaction || session.outcomeUnknown || linkedEditors(binding.id).length > 1) {
      throw Error('Finish the query and resolve its transaction or shared clients before changing this console file.');
    }
    const result = await closeProfileSession({ profileId: target.profileId, sessionId: binding.id });
    if (result.state !== 'closed') throw Error('The query console session could not be closed.');
    managedResolveModes.delete(uri.toString());
    return { state: 'released', profileId: target.profileId, sessionId: binding.id };
  }
  async function openSharedConsole(source) {
    if (!state.mysql && !isProfileConsole(source)) throw Error('Connect to MySQL or MariaDB before opening a shared console.');
    if (!source || source.isClosed || source.languageId !== 'sql' || isVirtualSqlPreview(source)) {
      throw Error('Open the SQL console whose session you want to share.');
    }
    const binding = await bindInteractive(source);
    assertBinding(source, binding);
    return withSession(binding.id, async (id, db) => {
      const session = db.getSessionState(id);
      if (!session.connected || session.needsReconnect || session.outcomeUnknown) {
        throw Error('Resolve the console connection or its uncertain transaction before sharing it.');
      }
      const content = `-- Shares ${id} and its transaction with the source console.\nSELECT CONNECTION_ID() AS connection_id;\n`;
      const assertSource = () => {
        assertBinding(source, binding);
        if (source.isClosed || !vscode.workspace.isTrusted || db.getSessionState(id).connectionId !== session.connectionId) {
          throw Error('The source console changed. Open a shared console again.');
        }
      };
      if (isProfileConsole(source)) return openProfileEditor(id, content, assertSource);
      const document = await vscode.workspace.openTextDocument({ language: 'sql', content });
      assertSource();
      if (document.isClosed) throw Error('The new console closed while opening.');
      const key = document.uri.toString();
      if (bindings.has(key)) throw Error('The new console already has a session.');
      bindings.set(key, { id, uri: document.uri, epoch: binding.epoch, db, sourceId: binding.sourceId });
      try {
        return await vscode.window.showTextDocument(document, { preview: false });
      } catch (error) {
        bindings.delete(key);
        throw error;
      }
    });
  }
  function profileTablesReadyToClose(id) {
    const children = [...tableSessions.values()].filter(binding => binding.profileSessionId === id);
    for (const binding of children) {
      const record = results.history.find(item => item.id === binding.resultId);
      const session = binding.db.getSessionState(binding.id);
      if (state.running.has(binding.id) && binding.id !== id || state.connecting.has(binding.id) ||
          record?.hasDraft || record?.editBusy || record?.review || record?.bulkDraft ||
          binding.id !== id && (session.inTransaction || session.outcomeUnknown)) {
        throw Error('Finish the profile table edits and transaction before closing this console.');
      }
    }
    return children;
  }
  async function closeConsoleBindings(id) {
    const target = profileSessions.get(id);
    if (target) {
      const children = profileTablesReadyToClose(id);
      for (const binding of children) {
        tableSessions.delete(binding.clientId);
        if (binding.resultId) results.dropTableResult(binding.resultId);
      }
      profileSessions.delete(id);
      for (const [key, binding] of profileBindings) {
        if (binding.id !== id) continue;
        parameterValues.delete(key);
        for (const [reviewId, record] of parameterReviews) {
          if (record.document.uri.toString() !== key) continue;
          record.review.cancel(); parameterReviews.delete(reviewId);
        }
        profileBindings.delete(key);
        if (binding.documentClosed && isVirtualProfileConsole({ uri: binding.uri })) profileFiles.remove(binding.uri);
      }
      if (target.ownsDb !== false) {
        // Data tabs can still use the connection. The transaction and the temporary tables of the console end all the same.
        if (mysqlTables.isUsed(target.db)) await target.db.closeSession(id);
        return mysqlTables.retire(target.db, () => target.db.dispose());
      }
    }
    const tables = tableBindingsForSession(id), db = target?.db ?? consoleDatabase(id);
    for (const table of tables) {
      tableSessions.delete(table.clientId);
      if (table.resultId) results.dropTableResult(table.resultId);
    }
    await db.closeSession(id);
    for (const [key, binding] of bindings) if (binding.id === id) bindings.delete(key);
  }
  function savedLogicalRelationships(database, collection = logicalKey) {
    const scope = scopeKey({ database }, state.profile);
    const saved = scope && context.workspaceState.get(collection, []);
    return Array.isArray(saved) && saved.length <= 24 ? saved.find(record => record?.identity === scope)?.value : undefined;
  }
  async function relatedChoices(snapshot) {
    await snapshot.recheck?.();
    const records = savedLogicalRelationships(snapshot.schema);
    const logical = records?.length ? logicalEdges(await snapshot.db.metadata(), records) : [];
    const crossLogical = savedLogicalRelationships(state.profile?.database, crossLogicalKey) || [];
    const catalog = await snapshot.db.relatedRowsCatalog({ schema: snapshot.schema, table: snapshot.table, logical, crossLogical });
    const crossServer = catalog.edges.find(edge => edge.sourceServer)?.sourceServer;
    if (crossServer && (snapshot.server ? snapshot.server !== crossServer
      : !await snapshot.db.matchesRelatedRoute(snapshot.sessionId, crossServer))) {
      catalog.edges = catalog.edges.filter(edge => !edge.sourceServer);
    }
    snapshot.validate();
    return relatedRowsFromObservation(catalog, snapshot.columns, snapshot.values, snapshot.definitions);
  }
  function relateSqlResult(id, sqlSource, result, db, binding, document, version) {
    const rowIds = result.rows.map((row, index) => {
      try { keyParameters(sqlSource, row); return String(index); }
      catch { return null; }
    });
    if (!rowIds.some(rowId => rowId !== null)) return;
    const modelId = randomUUID();
    relatedSources.set(id, { sqlSource, result, db, binding, document, version, modelId, rowIds });
    return { modelId, rowIds };
  }
  function relatedSnapshot(id, selection) {
    const retained = relatedSources.get(id);
    if (tableBindingForResult(id)?.profileSessionId) {
      throw Error('Open the related table from this profile’s database explorer.');
    }
    if (!retained) return tableEditor.relatedSnapshot(id, selection);
    const { sqlSource, result, db, binding, document, version, modelId, rowIds } = retained;
    const record = results.history.find(item => item.id === id), index = rowIds.indexOf(selection?.rowId);
    const validate = () => {
      if (!record || !results.history.includes(record) || record.result !== result || record.closing || record.state !== 'done' ||
          relatedSources.get(id) !== retained || index < 0 || typeof selection?.rowId !== 'string' || selection.modelId !== modelId ||
          !databaseGuard(db, binding.epoch)() || document.isClosed || document.version !== version ||
          !db.canFollowSqlResult(binding.id, result.state.connectionId)) {
        throw Error('The captured SQL row, editor or connection changed. Run the query again.');
      }
      assertBinding(document, binding);
    };
    validate();
    const row = result.rows[index];
    return { db, sessionId: binding.id, schema: sqlSource.schema, table: sqlSource.table,
      columns: sqlSource.columns, values: row, definitions: sqlSource.definitions, validate,
      server: sqlSource.server, recheck: () => db.recheckSqlRowSource({ source: sqlSource, row }) };
  }
  async function inspectRelatedRows(id, selection) {
    const snapshot = relatedSnapshot(id, selection);
    return withSession(snapshot.sessionId, async () => {
      return (await relatedChoices(snapshot)).map(({ filters, keys, sourceServer, ...match }) => match);
    });
  }
  async function openRelatedRows(id, selection, key) {
    if (typeof key !== 'string' || key.length > 16384) throw Error('Choose a visible foreign key relation.');
    const snapshot = relatedSnapshot(id, selection);
    return withSession(snapshot.sessionId, async () => {
      const match = (await relatedChoices(snapshot)).find(item => item.key === key);
      if (!match) throw Error('The foreign key or visible row changed. Choose the relation again.');
      const document = await vscode.workspace.openTextDocument({
        language: 'sql', content: '-- Related rows are fetched by the Results view with bound key values.\n'
      });
      const binding = await bind(document);
      let opened;
      try {
        assertBinding(document, binding);
        snapshot.validate();
        await snapshot.recheck?.();
        snapshot.validate();
        opened = await tableEditor.open({ table:match.table, sessionId:binding.id,
          sql:document.getText(), filters:match.filters,
          relation: { schema: match.schema, keys: match.keys, sourceServer: snapshot.server || match.sourceServer,
            origin: { id, modelId: selection.modelId, rowId: selection.rowId } } });
      } catch (error) {
        if (bindings.get(document.uri.toString()) === binding && snapshot.db === binding.db && connectedSource(binding)) {
          await binding.db.closeSession(binding.id);
          bindings.delete(document.uri.toString());
        }
        throw error;
      }
      await vscode.window.showTextDocument(document, { preview:false, preserveFocus:true });
      return opened;
    });
  }
  async function returnToRelatedSource(id) {
    const origin = results.history.find(record => record.id === id && !record.closing)?.relatedOrigin;
    if (!origin) throw Error('This preview has no retained source row.');
    const snapshot = relatedSnapshot(origin.id, origin);
    await results.show();
    snapshot.validate();
    await results.activateResult(origin.id, origin);
    return { resultId: origin.id, rowId: origin.rowId };
  }
  async function chooseRelatedRows(id, selection) {
    const matches = await inspectRelatedRows(id, selection);
    if (!matches.length) {
      await vscode.window.showInformationMessage('This row has no relationship with visible tables and usable key values.');
      return;
    }
    const options = matches.map(item => ({ label:item.label,
      description:(item.direction === 'referenced' ? 'Referenced rows' : 'Referencing rows') + (item.kind === 'logical' ? ' · Logical relationship' : ''),
      detail:item.columns.map(([from,to]) => from + ' → ' + to).join(', '),
      key:item.key }));
    const chosen = await vscode.window.showQuickPick(options, { title:'Open Related Rows' });
    if (chosen) return openRelatedRows(id, selection, chosen.key);
  }
  function savedQueryTarget() {
    return { connectionEpoch:state.epoch, label:state.label, key:state.mysql?state.tableLayoutConnection:sampleData?demoHistoryKey:null,
      profile:state.profile?{id:state.profile.id,database:state.profile.database}:null };
  }
  /**
   * DataGrip's Statements popup under the caret: the query around the caret first, the whole statement after it, and all of the text last where it
   * has more than one statement. The statement is chosen at first. Gives the row that was taken, nothing when the popup was closed.
   */
  async function chooseCandidate({ candidates, selected }, document) {
    const text = document.getText(), { version } = document, rows = candidates.map(item => {
      // A row and its mark in the text go without the semicolon that ends the statement.
      const end = item.end - Number(!item.isScript && text[item.end - 1] === ';'), label = text.slice(item.start, Math.min(end, item.start + 400)).trim().replace(/\s+/g, ' ');
      return { label: end - item.start > 400 ? label + '…' : label, start: item.start, end };
    });
    const index = await vscode.commands.executeCommand('rocketbrain.desktop.chooseSqlStatement', { statements: rows, selected });
    if (!Number.isInteger(index) || !candidates[index]) return undefined;
    if (document.isClosed || document.version !== version) throw Error('The SQL editor changed. Choose the statement again.');
    return { ...candidates[index], end: rows[index].end };
  }
  /**
   * Explain Plan asks like Execute which query to explain when the caret stands in a subquery or a branch of a UNION, as DataGrip does.
   * The answer is the selection of the chosen query, undefined to take the editor as it stands, null when the popup was cancelled.
   */
  async function chooseStatementToExplain(document, selection) {
    if (!desktop || !isQueryFile(document) || !selection?.isEmpty) return undefined;
    const configuration = vscode.workspace.getConfiguration('rocketbrain.database', document.uri);
    const { readQueryExecutionSettings, resolveQueryExecution } = require('./db/query-execution-settings');
    const caret = document.offsetAt(selection.active);
    let decision;
    try {
      decision = resolveQueryExecution({ text: document.getText(), caretOffset: caret, selectionStart: caret, selectionEnd: caret,
        dialect: consoleDialect(document), noBackslashEscapes: false }, readQueryExecutionSettings((key, fallback) => configuration.get(key, fallback)));
    } catch { return undefined; }
    if (decision.kind !== 'reviewRequired') return undefined;
    const chosen = await chooseCandidate(decision, document);
    if (!chosen) return null;
    const start = document.positionAt(chosen.start), end = document.positionAt(chosen.end);
    return { start, end, active: end, anchor: start, isEmpty: false };
  }
  function captureExplainTarget(document) {
    if (!document || document.isClosed || document.languageId !== 'sql') throw Error('Open a SQL editor to explain a query.');
    if (!isProfileConsole(document)) return { ...savedQueryTarget(), kind: 'active' };
    if (!vscode.workspace.isTrusted || state.disposed || state.switching) throw Error('Open a trusted, connected profile console to explain a query.');
    assertFileRouteIdle(document);
    const binding = existingBinding(document);
    if (!binding) throw Error(lostSource(document) ?? 'The dedicated profile console is not connected. Reopen it from its data source.');
    assertBinding(document, binding);
    const record = profileSessions.get(binding.id);
    if (!record || record.epoch !== binding.epoch) throw Error('The dedicated profile console changed. Reopen it from its data source.');
    const session = record.db.getSessionState(binding.id);
    if (!session.connected || session.needsReconnect || session.outcomeUnknown || session.connectionId == null) {
      throw Error('This console has lost its connection to the server. Use Reconnect Console Session, then run the statement again.');
    }
    return { kind: 'profile', sourceUri: document.uri.toString(), sourceVersion: document.version, sessionId: binding.id,
      connectionEpoch: binding.epoch, connectionId: session.connectionId, profileId: record.profile.id,
      key: record.routeKey, label: record.label, database: session.database, schemaRevision: session.schemaRevision,
      ...(['postgresql', 'sqlite'].includes(record.db.engine) && { dialect: record.db.engine }) };
  }
  function sameExplainTarget(target, current) {
    return target?.kind === current.kind && target.sourceUri === current.sourceUri &&
      target.sourceVersion === current.sourceVersion && target.dialect === current.dialect &&
      target.sessionId === current.sessionId && target.connectionEpoch === current.connectionEpoch &&
      target.connectionId === current.connectionId && target.profileId === current.profileId &&
      target.key === current.key && target.database === current.database && target.schemaRevision === current.schemaRevision;
  }
  // A console that ran one of these may see other tables and columns afterwards.
  // What stands before the first word is a pattern of its own with nothing behind it, so nothing in it is tried a second way: together with
  // the words, a comment that is a ruler of forty dashes took ten seconds.
  const lead = /^(?:[\s(]+|--[^\r\n]*|#[^\r\n]*|\/\*[^]*?\*\/)*/u;
  // BEGIN and END on their own belong to a transaction; a block of statements may hold anything.
  const harmless = /^(?:(?:SELECT|WITH|TABLE|VALUES|INSERT|REPLACE|UPDATE|DELETE|SHOW|DESC|DESCRIBE|EXPLAIN|SET|COMMIT|ROLLBACK|ABORT|START\s+TRANSACTION|SAVEPOINT|RELEASE)\b|(?:BEGIN|END)(?:\s+(?:WORK|TRANSACTION|DEFERRED|IMMEDIATE|EXCLUSIVE))*\s*;?\s*$)/iu;
  const changesSchema = sql => !harmless.test(sql.replace(lead, ''));
  // A JDBC connection in auto-commit mode can still be inside a transaction
  // started by SQL. Only infer BEGIN for dialects with transactional DDL.
  function transactionBoundary(sql, dialect) {
    if (!/^(?:BEGIN|START|COMMIT|END|ABORT|ROLLBACK)\b/iu.test(sql.replace(lead, ''))) return;
    const words = require('./db/sql-lexis').words(sql, dialect).map(token => token.word);
    const [first, second, third] = words;
    if (first === 'BEGIN' || first === 'START') {
      if (['postgresql', 'cockroach', 'duckdb'].includes(dialect) && (first === 'BEGIN' || second === 'TRANSACTION')) return 'begin';
      return;
    }
    if (first === 'ROLLBACK' && (['WORK', 'TRANSACTION'].includes(second) ? third : second) === 'TO') return;
    if (!['COMMIT', 'END', 'ABORT', 'ROLLBACK'].includes(first) || second === 'PREPARED') return;
    return words.at(-2) === 'AND' && words.at(-1) === 'CHAIN' ? 'chain' : 'end';
  }
  /** A check box of Settings > Database > Query Execution: reviewParameters, showExecutionTime or warnUnsafeQueries. All are on at first. */
  const executionSwitch = (document, name) => require('./db/query-execution-settings').executionSwitch((key, fallback) => vscode.workspace.getConfiguration('rocketbrain.database', document?.uri).get(key, fallback), name);
  /** The user parameters of the settings, as a console or a SQL file of a dialect uses them. The reader of SQL knows them too. */
  const { SECTION: parameterSection, patternsFor, readUserParameters, unusualPatterns } = require('./db/parameter-patterns');
  let parameterSettings, unusual = new Map();
  const readParameterSettings = () => parameterSettings ??= readUserParameters((section => key => section.get(key))(vscode.workspace.getConfiguration(parameterSection)));
  const userParameters = dialect => patternsFor(readParameterSettings(), { dialect });
  require('./db/syntax/tokens').setUserPatterns(dialect => { if (!unusual.has(dialect)) unusual.set(dialect, unusualPatterns(readParameterSettings(), dialect)); return unusual.get(dialect); });
  /** A statement, or the list of statements of one run, with the values its user gives for its parameters. Undefined when the window was cancelled. */
  async function withValues(sql, document, dialect) {
    const patterns = userParameters(dialect), asked = scanSqlConsoleParameters(sql, { dialect, patterns }).rows;
    if (!asked.length) return sql;
    const from = captureExplainTarget(document), { version } = document, known = parameterValues.get(document.uri.toString());
    // Without "Review parameters before execution" the window opens only for a parameter that has no value yet.
    const review = require('./db/query-execution-settings').reviewsParameters(executionSwitch(document, 'reviewParameters'), asked, known);
    if (desktop && review && !await vscode.commands.executeCommand('rocketbrain.desktop.parametersDialog', { resource: document.uri, sql, purpose: 'execute' })) return;
    const values = parameterValues.get(document.uri.toString());
    if (!values) return;
    if (document.isClosed || document.version !== version || !sameExplainTarget(from, captureExplainTarget(document))) {
      throw Error('The SQL document or connection changed while its parameters were open. Run it again.');
    }
    const filled = fillStatements([sql].flat(), values, { dialect, patterns });
    return Array.isArray(sql) ? filled : filled[0];
  }
  // Evaluate in the session of a console (docs/desktop-04780-evaluate-expression.md). `work` gets `read`, which runs a statement and writes
  // it to Output with what `told` makes of its answer.
  async function withEvaluation(document, sql, work) {
    if (!isProfileConsole(document)) throw Error('Evaluate Expression… needs a console of a data source.');
    if (desktop && isQueryFile(document) && !await connectConsole(document)) return undefined;
    await readyLiveConsole(document);
    const target = captureExplainTarget(document);
    // Only a query is evaluated, so that what the field holds changes nothing in the database.
    if (!require('./db/sql-lexis').readsRows(sql, profileSessions.get(target.sessionId)?.dialect ?? consoleDialect(document))) throw Error('Only a query can be evaluated.');
    return withSession(target.sessionId, async (id, db) => {
      if (profileSessions.get(id)?.db !== db || !sameExplainTarget(target, captureExplainTarget(document))) throw Error('The console connection changed. Evaluate the expression again.');
      return work(async (statement, maxRows, told = answer => answer) => {
        const finish = results.logClient({ uri: document.uri.toString(), sessionId: id, source: consoleLabel(id), clientName: consoleName(document), outputSchema: db.getSessionState(id)?.database }, statement);
        try { const answer = await db.query(statement, { sessionId: id, maxRows }); finish(told(answer)); return answer; }
        catch (error) { finish(undefined, error); throw error; }
      }, db);
    });
  }
  /** Execute to File: the Export Data window for a statement. It runs when the window is confirmed, in the session of its console. */
  async function exportStatement(text, document) {
    const { id, epoch } = existingBinding(document), db = consoleDatabase(id), dialect = profileSessions.get(id)?.dialect ?? consoleDialect(document);
    if (!require('./db/sql-lexis').readsRows(text, dialect)) throw Error('Only a query can be written to a file.');
    const sql = await withValues(text, document, consoleDialect(document));
    if (sql === undefined) return;
    return exportRows({ name: text.trim().replace(/[^\p{L}\p{N}]/gu, '_').slice(0, 40), dialect, table: 'MY_TABLE', statement: sql, read: (signal, each) => {
      if (profileSessions.get(id)?.epoch !== epoch || consoleDatabase(id) !== db) throw Error('The console connection changed. Run the statement again.');
      return withSession(id, (sessionId, database) => database.readRows(sql, { sessionId, signal }, each));
    } });
  }
  async function runSql(sql, document = currentDocument(), { connectionEpoch, connectionKey, saved = false,
    userQuery = false, beforeRun, reviewedSchema, stopOnExecutionError = false, range, run, newTab, filled, isAllowed = false } = {}) {
    if (!sql.trim()) return;
    assertRunnable(document);
    const dedicated = isProfileConsole(document);
    if (dedicated && (saved || connectionEpoch !== undefined || connectionKey !== undefined || !userQuery)) {
      throw Error('Use Run Selected SQL in a profile console.');
    }
    if (userQuery && require('./db/federated-select').isFederatedDocument(document)) throw Error('Use Run Federated SELECT to choose both source profiles.');
    if (!dedicated && (state.offlineMetadata || !state.mysql && !sampleData)) {
      throw Error('Connect to a data source to run SQL.');
    }
    if (dedicated) await readyLiveConsole(document);
    const documentVersion = document?.version;
    if ((state.mysql || dedicated) && !vscode.workspace.isTrusted) throw new Error('Trust this workspace before using a database.');
    if (connectionEpoch !== undefined && (connectionEpoch !== state.epoch ||
        connectionKey !== undefined && connectionKey !== savedQueryTarget().key)) {
      throw new Error('The active database changed. Choose the saved query destination again.');
    }
    const binding = await bindInteractive(document);
    assertBinding(document, binding);
    assertRunnable(document);
    if (!dedicated && state.offlineMetadata) throw Error('The database switched to offline metadata. Connect before running SQL.');
    const db = consoleDatabase(binding.id), dialect = consoleDialect(document), live = profileSessions.get(binding.id)?.dialect;
    if (state.running.has(binding.id) || consoleRuns.has(binding.id) && consoleRuns.get(binding.id) !== run) throw new Error('This console already has a running query.');
    const session = state.mysql || dedicated ? db.getSessionState(binding.id) : null;
    const historyTarget = userQuery && !saved && !dedicated && (session?.readOnly ?? true) ? savedQueryTarget() : null;
    if (saved && session && !session.readOnly) throw new Error('Run the saved query in a read-only console.');
    const sourceId = profileSessions.get(binding.id)?.profile.id ?? binding.sourceId ?? sources.front()?.id;
    // A read-only data source is not sent what may change it, unless its user says so in the bar of the console.
    const refusal = userQuery && !isAllowed && session && !session.readOnly && isReadOnlySource(sourceId) ? refusedWrite(sql, dialect) : undefined;
    // Why a statement is not sent before its user says so in the bar below the text of the console.
    let held = refusal && { message: refusal, code: 'ROCKETBRAIN_SOURCE_READ_ONLY', allows: 'write' };
    const executionSql = filled ?? (dedicated && userQuery && !refusal ? await withValues(sql, document, dialect) : sql);
    if (executionSql === undefined) return;
    state.running.add(binding.id); updateStatus();
    const source = session ? `${consoleLabel(binding.id)} · ${binding.id} · ${session.readOnly ? 'read only' : session.autocommit ? 'writes · auto commit' : 'writes · manual commit'}` : 'Offline demo · SQLite · sample data';
    const outputOpenOption = normalizeDatabaseOutputOption(vscode.workspace.getConfiguration('rocketbrain.database', null)
      .get('openToolWindowAfterQueryExecution', 'allOutput'));
    let id, finished = false, queryAnchor, inlineQuery = false, mark, startedAt;
    const sameConsole = () => {
      const current = profileSessions.has(binding.id) ? profileSessions.get(binding.id).epoch === binding.epoch : binding.epoch === state.epoch;
      if (!current || consoleDatabase(binding.id) !== db) throw Error('The console connection changed. Run the statement again.');
    };
    const owner = dedicated ? profileSessions.get(binding.id) : undefined;
    const isSynced = sourceOptions.get(sourceId).autoSync;
    const tree = !live && session && !session.readOnly && !refusal && isSynced && changesSchema(executionSql) &&
      (dedicated ? sourceOf({ sourceId: owner?.profile.id }) : sources.front());
    const afterDdl = tree && mysqlConsoleChange(tree, dedicated ? owner?.routeKey : tree.tableLayoutConnection, session.database ?? tree.database, executionSql);
    const gridConsole = dedicated && db.gridTable ? { service: db, sessionId: binding.id, sourceId: owner?.profile?.id, dialect: live ?? 'mysql', sql: executionSql, current: sameConsole, isReadOnly: () => isReadOnlySource(owner?.profile.id),
      openDefinition: live ? owner?.openDefinition : desktop && owner?.profile ? object => openConsoleDefinition(owner.profile, object, owner.place?.target ?? owner.server) : undefined,
      openRelated: live ? owner?.openRelated : desktop && owner?.profile ? (object, where) => openMysqlData(owner, object, where) : undefined } : undefined;
    // Without the focus, and once for all statements of a run: what is typed meanwhile belongs to the editor.
    const showOutput = async () => {
      if (run?.isShown) return false;
      if (run) run.isShown = true;
      await results.show(queryAnchor, undefined, { automatic: true });
      return true;
    };
    try {
      // A console of a data source sends what its user wrote. What the reader of the policy refuses there (a backslash in a text,
      // a statement of a megabyte) is looked at by its words alone, so that the question never keeps a statement from running.
      const readScope = () => { try { return inspectDmlScope(executionSql); } catch (error) { if (!dedicated) throw error; return require('./db/sql-lexis').unfilteredChange(executionSql, 'mysql'); } };
      const scope = session && !session.readOnly && !refusal ? live ? db.inspectDmlScope(executionSql) : readScope() : undefined;
      const allowUnboundedDml = scope && !scope.hasWhere;
      // Without "Show warning before running potentially unsafe queries" the statement runs unasked.
      const comments = range && document?.languageId === 'sql' ? require('./db/statement-comments') : undefined;
      const isUnsafe = allowUnboundedDml && isAllowed !== 'unsafe' && executionSwitch(document, 'warnUnsafeQueries') && !comments?.isQuietBefore(document.getText(), range.start, 'SqlWithoutWhere');
      if (isUnsafe && desktop && dedicated && userQuery && range) held = { message: `${scope.command} has no outer WHERE clause. ${scope.hasLimit ? 'It has a LIMIT but does not filter rows.' : 'It may affect every row of the table.'}`, code: 'ROCKETBRAIN_UNSAFE_QUERY', allows: 'unsafe' };
      else if (isUnsafe) {
        const action = 'Run ' + scope.command;
        const accepted = await vscode.window.showWarningMessage(scope.command + ' has no outer WHERE clause.', {
          modal:true,
          detail:source + '\n' + (scope.hasLimit ? 'The statement has a LIMIT but does not filter rows with WHERE.'
            : 'The statement may affect every row in the target tables.')
        }, action);
        if (accepted !== action) return;
      }
      const editor = vscode.window.activeTextEditor;
      let afterLineNumber;
      if (editor?.document === document) {
        const selection = editor.selection;
        const executedSelection = !selection.isEmpty && document.getText(selection).trim() === sql.trim();
        const end = range ? range.end : executedSelection ? document.offsetAt(selection.end) :
          statementRangeAt(document.getText(), document.offsetAt(selection.active),
            { dialect }).end;
        afterLineNumber = document.positionAt(end).line + 1;
        queryAnchor = { uri: document.uri.toString(), afterLineNumber };
      }
      inlineQuery = Boolean(queryAnchor && results.resultsLocation(document.uri.toString()) === 'editor');
      if (!inlineQuery && outputOpenOption === 'allOutput') {
        if (await showOutput() && editor && (!dedicated || editor.document === document && vscode.window.activeTextEditor === editor)) {
          if (!results.windowMode() || !results.moveFocusToWindowAfterQuery()) {
            await vscode.window.showTextDocument(editor.document, { viewColumn: editor.viewColumn, preserveFocus: false });
          }
        }
      }
      if (saved && (!vscode.workspace.isTrusted || document.isClosed || document.getText() !== sql)) throw new Error('The saved SQL changed or the workspace is unavailable.');
      beforeRun?.();
      if (run?.isCancelled) return;
      if (allowUnboundedDml || dedicated) {
        assertBinding(document, binding);
        // A run sends the text it was started with, whatever is typed meanwhile.
        if (document.isClosed || document.version !== documentVersion && !run || !vscode.workspace.isTrusted) {
          throw Error('The SQL source changed after review. Run it again.');
        }
      }
      const origin = { readOnly: session?.readOnly ?? true, sessionId: binding.id, dialect: db.dialect,
        ...(typeof session?.database === 'string' && session.database && { outputSchema: session.database }),
        ...(session && !dedicated && db === state.db && isBound(binding) && { catalogIdentity: liveCatalogIdentity() }),
        ...(executionSql !== sql && { editorSql: sql }), ...(dedicated && { clientName: consoleName(document) }), ...(newTab !== undefined && { newTab }), ...(run && { run }), ...(desktop && userQuery && comments && { title: comments.titleBefore(document.getText(), range.start) }),
        ...(document?.languageId === 'sql' && { queryEditor: { uri: document.uri.toString(),
          viewColumn: editor?.document === document ? editor.viewColumn : undefined,
          ...(afterLineNumber && { afterLineNumber }),
          ...(dedicated && { profileSessionId: binding.id }) } }) };
      // The first run reads a whole page, or 500 rows where a page is smaller: its pages are then turned without another run.
      const pageLimit = Math.max(500, pageSize());
      id = results.begin(executionSql, source, { ...origin, ...(db.consoleQueryLimits && { pageLimit }),
        ...(session && { cancelQuery: () => cancelBoundQuery(binding, db) }),
        // DataGrip's page buttons run the statement again on the same console and read another page;
        // Count Rows runs its COUNT statement there.
        ...(session && db.consoleQueryLimits && (() => {
          const countSql = live ? db.countRowsSql(executionSql) : require('./db/count-rows-sql').countRowsSql(executionSql);
          // They are sent as the first run is, so what ran there runs here.
          const direct = dedicated && { direct: true };
          return {
            fetchPage: async (skipRows, maxRows) => {
              sameConsole();
              const page = await withSession(binding.id, (sessionId, database) => database.query(executionSql, { sessionId, ...database.consoleQueryLimits, maxRows, skipRows, page: true, ...(live && { reads: reads() }), ...direct }));
              if (gridConsole) await liveGrid.describe(gridConsole, page);
              return page;
            },
            readRows: (signal, each) => { sameConsole(); liveGrid.samePlace(gridConsole); return withSession(binding.id, (sessionId, database) => database.readRows(executionSql, { sessionId, signal }, each)); },
            ...(countSql && { countRows: { sql: countSql, run: () => { sameConsole(); liveGrid.samePlace(gridConsole); return withSession(binding.id, (sessionId, database) =>
              database.query(countSql, { sessionId, ...database.consoleQueryLimits, maxRows: 1, ...direct })); } } })
          };
        })()) });
      if (inlineQuery) await results.show(queryAnchor, id);
      let result;
      const backgroundQuery = session && backgroundTasks?.track('database', {
        label: 'Running SQL query', description: source,
        detail: 'Closes the console connection. Check the server outcome if the statement could have changed data.',
        isCurrent: () => state.running.has(binding.id) && !state.disposed && !state.switching &&
          consoleDatabase(binding.id) === db,
        cancel: () => cancelBoundQuery(binding, db) ?? false
      });
      // MySQL and MariaDB consoles run without a practical timeout; the other engines keep their own bounds.
      // Only the statement of a console takes as many rows as a grid holds. The connection that plain files share takes 5,000 of them.
      const consoleLimits = db.consoleQueryLimits ? { ...db.consoleQueryLimits, maxRows: Math.min(pageLimit, dedicated && db.mostRows || 5000) } : { maxRows: 500, timeoutMs: 5000 };
      if (range) mark = runMarks.begin(document, range);
      startedAt = performance.now();
      try {
        if (run?.isCancelled) throw Object.assign(Error('The statement was cancelled.'), { code: 'ROCKETBRAIN_CANCELLED' });
        if (held) throw Object.assign(Error(held.message), { code: held.code });
        result = await db.query(executionSql, { sessionId: binding.id, ...consoleLimits, allowUnboundedDml,
          ...(live && { reads: reads() }), ...(dedicated && { direct: true }), ...reviewedSchema });
      } finally {
        backgroundQuery?.dispose();
        results.endQueryCancellation(id);
      }
      if (historyTarget && session?.readOnly && document && !document.isClosed && document.version === documentVersion) {
        let sqlSource;
        try { sqlSource = await db.captureSqlRowSource(sql, result, binding.id); }
        catch { /* The user query already completed. Missing provenance only disables related navigation. */ }
        if (sqlSource && document.version === documentVersion && !document.isClosed && databaseGuard(db, binding.epoch)()) {
          const relatedRows = relateSqlResult(id, sqlSource, result, db, binding, document, documentVersion);
          if (relatedRows) result.relatedRows = relatedRows;
        }
      }
      if (gridConsole) await liveGrid.describe(gridConsole, result);
      results.finish(id, result);
      if (gridConsole) liveGrid.bind(id, gridConsole);
      finished = true;
      // "Show query execution time in the editor after query completion": without it the mark stands alone.
      mark?.done(executionSwitch(document, 'showExecutionTime') ? result.durationMs ?? performance.now() - startedAt : undefined);
      // A statement may answer with several result sets. Each gets its tab.
      for (const more of result.more ?? []) results.finish(results.begin(executionSql, source, { ...origin, followsResult: true }), { ...more, state: result.state });
      if (!inlineQuery && outputOpenOption !== 'allOutput' && shouldOpenDatabaseOutput(outputOpenOption, { result })) await showOutput();
      if (historyTarget?.key && vscode.workspace.isTrusted && isBound(binding) && db===binding.db) {
        completedUserSql.fire({ sql, target:historyTarget });
      }
    } catch (error) {
      if (id && !finished) {
        const message = error instanceof Error ? error.message : String(error), ms = startedAt === undefined ? undefined : performance.now() - startedAt;
        results.finish(id, undefined, message, error.state, ms);
        // The console shows the error in place, so no notification repeats it.
        if (mark) { mark.failed(executionSwitch(document, 'showExecutionTime') ? ms : undefined, message, held && { sql, filled, newTab, allows: held.allows }); error.shownInConsole = true; }
        if (!inlineQuery && outputOpenOption !== 'allOutput' && shouldOpenDatabaseOutput(outputOpenOption, { error })) await showOutput();
        if (stopOnExecutionError) throw error;
      } else throw error;
    } finally {
      const schema = Boolean(id && session && !session.readOnly && !held) && changesSchema(sql), own = live && id && !session?.readOnly && !held ? owner : undefined;
      if (schema && isSynced) bumpLiveVersion(owner?.profile.id ?? tree?.id ?? binding.sourceId);
      state.running.delete(binding.id); updateStatus();
      if (finished && afterDdl && !state.disposed) void afterDdl();
      // The sessions of the dedicated consoles tell nothing of a statement in an ordinary one.
      if (schema && !dedicated) profileSessionEvents.fire();
      if (own && !state.disposed && profileSessions.get(binding.id) === own) {
        const { inTransaction: told, connectionId } = own.db.getSessionState(binding.id);
        const boundary = finished && transactionBoundary(executionSql, live);
        if (boundary) own.typedTransaction = boundary === 'end' ? undefined : connectionId;
        const typed = Boolean(connectionId && own.typedTransaction === connectionId);
        own.changed?.({ schema, inTransaction: told || typed, isStatement: true });
        // A driver may not know of a transaction that was typed, or that a typed COMMIT ended it. Then the words say it.
        if ((boundary === 'end' || boundary === 'chain') && openSchemaChanges.has(binding.id)) {
          schemaChangesEnded(binding.id); profileSessionEvents.fire();
        }
        if (schema && (told || typed)) openSchemaChanges.set(binding.id, told);
      }
    }
    return id;
  }
  /** Execute in the bar of a console: the statement that was not sent runs all the same. `suppress` writes the comment above it that keeps the question away. */
  async function executeHeldStatement(resource, { suppress = false } = {}) {
    const document = sqlEditorForAction(vscode, resource)?.document, held = runMarks.heldIn(document);
    if (!held) throw Error('The statement changed. Run it again.');
    if (!await connectConsole(document)) return undefined;
    const binding = await bindInteractive(document);
    if (runMarks.heldIn(document) !== held) throw Error('The statement changed. Run it again.');
    runMarks.clear(document);
    let { range } = held;
    if (suppress && held.allows === 'unsafe') {
      const before = document.getText(), found = require('./inspections/sql/suppress').suppressEdit(before, { dialect: consoleDialect(document) }, { id: 'SqlWithoutWhereInspection', ...range }, 'statement');
      if (found) {
        const [from, to, text] = found, change = new vscode.WorkspaceEdit(); change.replace(document.uri, new vscode.Range(document.positionAt(from), document.positionAt(to)), text);
        if (!await vscode.workspace.applyEdit(change)) throw Error('The comment could not be written. Run the statement again.');
        // The editor writes the line ends of the file.
        const by = document.getText().length - before.length; range = { ...range, start: range.start + by, end: range.end + by };
        // The comments before a statement are sent with it.
        if (!held.sql.includes(document.getText().slice(range.start, range.end))) throw Error('The statement changed. Run it again.');
      }
    }
    return consoleRun(binding.id, run => runSql(held.sql, document, { userQuery: true, stopOnExecutionError: true, range, run, newTab: held.newTab, filled: held.filled, isAllowed: held.allows }))
      .catch(error => { if (!error?.shownInConsole) throw error; });
  }
  function assertNotEventDraft(document) {
    if (require('./db/object-editor-vscode').isEventSourceDraft(document)) throw Error('Use Review Database Object Source to edit a scheduled event.');
  }
  function assertRunnable(document) {
    assertNotEventDraft(document);
    if (document?.uri?.scheme === 'rocketbrain-object-edit') throw Error('Use Submit to review this definition before applying it.');
    if (analysisOnlySql(document)) throw Error('Exit the saved virtual schema preview before running SQL from this editor.');
  }
  function selectedSql(editor, { allowProfile = false } = {}) {
    if (!editor || editor.document.isClosed || editor.document.languageId !== 'sql') throw new Error('Open a SQL editor first.');
    assertRunnable(editor.document);
    if (!allowProfile && isProfileConsole(editor.document)) throw Error('This operation requires a console on the active database.');
    return editor.selection.isEmpty ? statementAt(editor.document.getText(), editor.document.offsetAt(editor.selection.active), { dialect: consoleDialect(editor.document) }) : editor.document.getText(editor.selection);
  }
  // statements: those of a run, each of which still stands in the console. What stands between them, line ends and blanks, is no part of the run.
  function parameterSource(editor, sql = selectedSql(editor, { allowProfile: true }), statements = [sql]) {
    const document = editor?.document;
    if (!document || !isQueryFile(document) || !vscode.workspace.isTrusted) {
      throw Error('Open a trusted, connected managed SQL console to view parameters.');
    }
    const written = document.getText(); if (!statements.every(one => written.includes(one))) throw Error('The selected SQL is no longer in this console. Select it again.');
    const target = captureExplainTarget(document);
    if (target.kind !== 'profile') throw Error('Reconnect the managed SQL console before viewing parameters.');
    return { uri: document.uri.toString(), version: document.version, text: sql, target };
  }
  function currentParameterSource(record) {
    const editor = sqlEditorForAction(vscode, record.document.uri);
    if (editor?.document !== record.document) throw Error('The SQL editor changed. Open Parameters again.');
    return parameterSource(editor, record.sql, record.statements);
  }
  context.subscriptions.push(vscode.commands.registerCommand('rocketbrain.sql.inspectParameters', async request => {
    const resource = request?.resource ?? request;
    const editor = sqlEditorForAction(vscode, resource);
    // Execute asks for all statements of its run at once.
    const statements = Array.isArray(request?.sql) && request.sql.every(one => typeof one === 'string') ? request.sql : undefined;
    const sql = statements ? textOf(statements) : typeof request?.sql === 'string' ? request.sql : selectedSql(editor, { allowProfile: true });
    if (!sql.trim()) return null;
    if (editor && !await connectConsole(editor.document)) return null;
    const source = parameterSource(editor, sql, statements);
    const binding = existingBinding(editor.document);
    const dialect = profileSessions.get(binding.id)?.dialect, review = createSqlConsoleParameterReview(source, { dialect, known: parameterValues.get(source.uri), patterns: userParameters(dialect ?? 'mysql'), statements });
    if (!review) return null;
    while (parameterReviews.size >= 8) {
      const oldest = parameterReviews.keys().next().value;
      parameterReviews.get(oldest)?.review.cancel(); parameterReviews.delete(oldest);
    }
    const reviewId = randomUUID();
    parameterReviews.set(reviewId, { review, document: editor.document, sql, statements });
    return { reviewId, rows: review.snapshot().rows.map(({ key, name, context, displayValue }) => ({ key, name, context, displayValue })) };
  }));
  context.subscriptions.push(vscode.commands.registerCommand('rocketbrain.sql.setParameterValue', ({ reviewId, key, value } = {}) => {
    const record = parameterReviews.get(reviewId);
    if (!record) throw Error('The Parameters dialog closed. Open it again.');
    record.review.assertCurrent(currentParameterSource(record));
    record.review.setValue(key, value);
    return true;
  }));
  context.subscriptions.push(vscode.commands.registerCommand('rocketbrain.sql.confirmParameters', ({ reviewId } = {}) => {
    const record = parameterReviews.get(reviewId);
    if (!record) throw Error('The Parameters dialog closed. Open it again.');
    const source = currentParameterSource(record);
    const values = record.review.confirm(source);
    parameterReviews.delete(reviewId);
    // The console keeps the values it used, by name, until it closes.
    parameterValues.set(source.uri, new Map([...parameterValues.get(source.uri) ?? [], ...values]));
    return true;
  }));
  context.subscriptions.push(vscode.commands.registerCommand('rocketbrain.sql.cancelParameters', ({ reviewId } = {}) => {
    const record = parameterReviews.get(reviewId);
    if (record) { record.review.cancel(); parameterReviews.delete(reviewId); }
    return true;
  }));
  context.subscriptions.push({ dispose() {
    for (const { review } of parameterReviews.values()) review.cancel();
    parameterReviews.clear(); parameterValues.clear();
  } });
  // A query console whose data source still exists runs also before it is connected: running connects it.
  function connectable(document) {
    if (!consoleConnector) return false;
    try { const id = consoleSourceId(document); return Boolean(id && consoleConnector.available(id)); } catch { return false; }
  }
  /** What to say in a console, or a SQL file with a data source, once that data source was removed: nothing can run there any more. Undefined for every other editor. */
  function lostSource(document) {
    if (!consoleConnector || !isQueryFile(document) || existingBinding(document) || connectable(document)) return undefined;
    return isManagedConsole(document) ? 'The data source of this console was removed. Open a console of another data source to run its statements.'
      : 'The data source of this SQL file was removed. Attach another one to run its statements.';
  }
  // The dialect of a console whose engine is neither MySQL nor MariaDB, also before it is connected.
  function liveDialect(document) {
    const binding = existingBinding(document);
    if (binding) return profileSessions.get(binding.id)?.dialect;
    return connectable(document) ? consoleConnector.dialect(consoleSourceId(document)) : undefined;
  }
  // A console that has no session yet is completed and checked with what its data source shows in Database Explorer or, while that is not
  // connected, with what was read of it last, as in the originals. Nothing is connected for it.
  const keptAsked = new Set(), keptNumbers = new WeakMap();
  /** What was read last of the schema that a data source opens with. The first question reads it from the disk, and an event tells when it is there. */
  function keptCatalog(id) {
    const place = sourcePlace(id), catalog = place?.schema ? contents.peek(place, place.schema) : undefined;
    if (catalog) { if (!keptNumbers.has(catalog)) keptNumbers.set(catalog, ++sequence); return catalog; }
    const asked = place?.schema && JSON.stringify([place.id, place.target, place.schema]);
    if (asked && !keptAsked.has(asked)) { keptAsked.add(asked); void contents.schema(place, place.schema); }
    return undefined;
  }
  if (contents) context.subscriptions.push(contents.onDidChange(({ sourceId, from }) => {
    const id = sourceId.toLowerCase();
    if (from === 'stale' || state.disposed || state.mysql && state.profile?.id?.toLowerCase() === id) return;
    const isWithoutSession = document => document.languageId === 'sql' && isQueryFile(document) && consoleSourceId(document)?.toLowerCase() === id && !catalogSession(document);
    if (vscode.workspace.textDocuments.some(isWithoutSession)) profileSessionEvents.fire();
  }));
  function sourceCatalogKey(document) {
    if (!vscode.workspace.isTrusted || state.disposed || !connectable(document)) return undefined;
    const id = consoleSourceId(document);
    if (state.profile?.id?.toLowerCase() === id.toLowerCase()) return state.mysql && !state.offlineMetadata && state.metadata
      ? JSON.stringify(['source', id, state.epoch, state.metadata.revision ?? null, liveVersion(id)]) : undefined;
    const key = consoleConnector.catalogKey?.(id);
    if (key) return JSON.stringify(['source', id, key, liveVersion(id)]);
    const kept = keptCatalog(id);
    return kept && JSON.stringify(['source', id, 'kept', keptNumbers.get(kept)]);
  }
  /** Several consoles are given the same object, and the store and Database Explorer have it too: nobody writes into it. */
  async function sourceCatalog(document, named) {
    const id = consoleSourceId(document);
    if (state.profile?.id?.toLowerCase() === id.toLowerCase()) return state.metadata;
    return keptCatalog(id) ?? consoleConnector.catalog(id, named);
  }
  /** The connection of a console that tells what its schema holds: { db, database, place }. Undefined while the console has none. */
  function catalogSession(document) {
    const binding = existingBinding(document), db = binding && profileSessions.has(binding.id) ? consoleDatabase(binding.id) : undefined;
    const { connected, database, needsReconnect } = db?.getSessionState(binding.id) ?? {};
    return connected && database && !needsReconnect ? { db, database, place: profileSessions.get(binding.id).place } : undefined;
  }
  // Only background analysis uses the shared metadata connection. A hover,
  // a type lookup or an edit still checks the user's own session.
  function mysqlAnalysis(document) {
    if (!vscode.workspace.isTrusted || state.disposed || !isProfileConsole(document)) return;
    const binding = existingBinding(document), record = binding && profileSessions.get(binding.id);
    if (!record?.routeKey || !record.server || record.dialect) return;
    const { database, connectionId } = record.db.getSessionState(binding.id);
    if (!database || !record.db.canFollowSqlResult(binding.id, connectionId)) return;
    const id = record.profile.id, tree = sources.connectedTree(id, record.routeKey);
    const key = JSON.stringify(['mysql', id, record.server, record.routeKey, database, liveVersion(id), tree?.epoch]);
    return { key, tree, database, record };
  }
  async function connectConsole(document) {
    const lost = lostSource(document);
    if (lost) throw Error(lost);
    if (existingBinding(document) || !connectable(document)) return true;
    return Boolean(await consoleConnector.connect(document.uri));
  }
  function sqlActionContext(document) {
    if (document?.languageId !== 'sql' || document.isClosed) return null;
    const route = fileProfiles.get(document.uri);
    const dedicated = isProfileConsole(document);
    const binding = existingBinding(document);
    const consoleOpen = Boolean(binding && profileSessions.has(binding.id));
    const session = binding && (consoleOpen || state.mysql && !dedicated) && !state.disposed && !state.switching ?
      consoleDatabase(binding.id).getSessionState(binding.id) : undefined;
    const fileProfileChanging = fileProfiles.busy(document.uri);
    const analysis = analysisOnlySql(document) || isVirtualSqlPreview(document);
    const edit = !analysis && !require('./db/object-editor-vscode').isEventSourceDraft(document);
    const operational = edit && !state.disposed && !state.switching && !fileProfileChanging && !consoleBusy(binding?.id) &&
      !sqlDrafts.isRecovered(document) &&
      !require('./db/federated-select').isFederatedDocument(document);
    const live = operational && !dedicated && state.mysql && !state.offlineMetadata && vscode.workspace.isTrusted;
    // A file keeps the route to its data source after that was removed: nothing runs or is explained there.
    const run = operational && (dedicated ? vscode.workspace.isTrusted && (Boolean(route) && !lostSource(document) || consoleOpen || connectable(document)) :
      !state.offlineMetadata && (state.mysql || sampleData) && (vscode.workspace.isTrusted || !state.mysql));
    return { run, edit, live, offlineDemo: sampleData && !dedicated && !state.mysql && !state.offlineMetadata,
      epoch: state.epoch, binding: binding?.id, profile: route?.id, profileRevision: route?.key,
      session: session && { connection: session.connectionId, schema: session.database, readOnly: session.readOnly,
        autocommit: session.autocommit, inTransaction: session.inTransaction, outcomeUnknown: session.outcomeUnknown,
        needsReconnect: session.needsReconnect } };
  }
  command('rocketbrain.openConsole', async () => {
    if (state.offlineMetadata) {
      return openSql('-- Offline SQL editing · ' + state.offlineMetadata.provenance.database + '\n-- Connect to run SQL.\n');
    }
    if (!state.mysql && !sampleData) return vscode.commands.executeCommand('rocketbrain.connections.add');
    await refreshSchema();
    const name = state.schema[0]?.name;
    const sql = state.mysql ? `-- ${state.label}\n-- This editor owns an independent read-only session.\n-- Use Change Console Mode to enable writes; transactions are explicit.\n${name ? `SELECT * FROM \`${name.replace(/`/g, '``')}\` LIMIT 100;` : 'SELECT VERSION() AS server_version;'}` : '-- Offline sample · SQLite\nSELECT * FROM projects;\n\n-- Select SQL or place the cursor in a statement, then press Ctrl+Enter.\n';
    const editor = await openSql(sql);
    if (results.resultsLocation(editor.document.uri.toString()) !== 'editor') await results.show();
    await vscode.window.showTextDocument(editor.document, { viewColumn: editor.viewColumn, preserveFocus: false });
  });
  command('rocketbrain.openSharedConsole', resource => openSharedConsole(sqlEditorForAction(vscode, resource)?.document));
  command('rocketbrain.focusQueryResults', () => results.focus());
  command('rocketbrain.results.compareData', () => dataCompare.compare(results.locatedTable?.id ?? results.activeResult()?.id));
  command('rocketbrain.results.openWindow', () => results.openResultsWindow({ focus: true }));
  command('rocketbrain.results.closeWindow', () => results.closeResultsWindow());
  command('rocketbrain.results.closeAllTabs', () => results.closeAllResultTabs());
  command('rocketbrain.db.gridStatusAction', action => results.gridStatusAction(action));
  command('rocketbrain.results.toggleGroupTabs', () => results.toggleOutputGroupTabs());
  void Promise.resolve(vscode.commands.executeCommand?.('setContext', 'rocketbrain.results.groupTabs', results.outputGroupTabs()))
    .catch(() => {});
  command('rocketbrain.results.canOpenWindow', () => results.canOpenResultsWindow());
  command('rocketbrain.showDatabaseOutput', target => results.focusDatabaseOutput(target));
  command('rocketbrain.focusQueryEditor', () => results.returnToQuery());
  command('rocketbrain.showQueryResults', () => results.show());
  command('rocketbrain.results.canChangeLocation', location => results.canChangeLocation(location));
  command('rocketbrain.results.enableInEditorForFile', resource => {
    const document = sqlEditorForAction(vscode, resource)?.document;
    if (document?.languageId !== 'sql') throw Error('Open a SQL file before changing its result location.');
    return results.setInEditorForFile(document.uri.toString(), true);
  });
  command('rocketbrain.results.disableInEditorForFile', resource => {
    const document = sqlEditorForAction(vscode, resource)?.document;
    if (document?.languageId !== 'sql') throw Error('Open a SQL file before changing its result location.');
    return results.setInEditorForFile(document.uri.toString(), false);
  });
  command('rocketbrain.results.returnToQuery', expected => results.returnToQuery(results.requireActionTarget(expected).id));
  command('rocketbrain.results.copyTsv', expected => {
    if (!vscode.workspace.isTrusted) throw Error('Trust the workspace before copying a result from Context Actions.');
    return results.copyResult(results.requireActionTarget(expected));
  });
  let workspaceQueryRunner, dynamoDbLocalQueryRunner, exportRows = () => { throw Error('Export Data needs Rocketbrain Desktop.'); }, copyRows = () => { throw Error('Copy to Database needs Rocketbrain Desktop.'); };
  command('rocketbrain.runQuery', resource => executeAtCaret(resource));
  command('rocketbrain.sql.execute2', resource => executeAtCaret(resource, { entry: 2 }));
  command('rocketbrain.sql.execute3', resource => executeAtCaret(resource, { entry: 3 }));
  command('rocketbrain.sql.executeToFile', resource => executeAtCaret(resource, { toFile: true }));
  command('rocketbrain.sql.executeSelection', resource => executeAtCaret(resource, { asOne: true }));
  /** `toFile`: the rows go to a file. `asOne`: the selection is sent as it is, whatever delimiters stand in it. `entry`: Execute, Execute (2) or Execute (3), each with its own choices. */
  async function executeAtCaret(resource, { toFile = false, asOne = false, entry = 1, checkSchema } = {}) {
    const editor = sqlEditorForAction(vscode, resource);
    if (toFile && !(desktop && isQueryFile(editor?.document))) throw Error('Open a query console, or choose a data source for this file.');
    if (checkSchema) checkSchema();
    else {
      const workspaceResult = await workspaceQueryRunner?.(editor);
      if (workspaceResult?.handled) return workspaceResult.result;
      const dynamoDbLocal = await dynamoDbLocalQueryRunner?.(editor);
      if (dynamoDbLocal?.handled) return dynamoDbLocal.result;
    }
    if (sqlDrafts.isRecovered(editor?.document)) {
      void vscode.window.showInformationMessage('This is an offline SQL draft. Copy the reviewed text to a console connected to the intended database.');
      return;
    }
    assertRunnable(editor?.document);
    const dedicated = isProfileConsole(editor?.document);
    if ((state.mysql || dedicated) && !(desktop && isQueryFile(editor?.document)) && !liveDialect(editor?.document) && editor?.document.languageId === 'sql' &&
        /^\uFEFF?[ \t]*DELIMITER(?=[ \t\r]|$)/im.test(editor.document.getText())) {
      if (dedicated) throw Error('DELIMITER calls and reviewed scripts use the active database console.');
      const {document,selection}=editor;
      const version=document.version;
      const epoch=state.epoch;
      const result=await vscode.commands.executeCommand('rocketbrain.sql.runClientStatement', {
        uri:document.uri.toString(),version,offset:document.offsetAt(selection.active),
        ...(!selection.isEmpty && {selection:{start:document.offsetAt(selection.start),end:document.offsetAt(selection.end)}})
      });
      if (!result?.useDirectSelection) return result;
      if (document.isClosed || document.version !== version) throw Error('The selected SQL changed. Select it again.');
      if (state.epoch !== epoch) throw Error('The SQL connection changed. Select the statement again.');
      return runSql(document.getText(selection),document,{userQuery:true});
    }
    if (desktop && isQueryFile(editor?.document)) {
      const document = editor.document, version = document.version;
      if (!checkSchema && !await connectConsole(document)) return;
      await readyLiveConsole(document);
      checkSchema?.();
      const target = captureExplainTarget(document);
      const binding = existingBinding(document);
      const observed = await consoleDatabase(binding.id).observeSqlExecutionContext(binding.id);
      checkSchema?.();
      if (document.isClosed || document.version !== version ||
          !sameExplainTarget(target, captureExplainTarget(document)) ||
          observed.connectionId !== target.connectionId) {
        throw Error('The SQL editor or its connection changed. Choose the statement again.');
      }
      const configuration = vscode.workspace.getConfiguration('rocketbrain.database', document.uri);
      const { readQueryExecutionSettings, resolveQueryExecution } = require('./db/query-execution-settings');
      const settings = readQueryExecutionSettings((key, fallback) => configuration.get(key, fallback), entry), newTab = entry > 1 ? configuration.get(`execute${entry}.openResultsInNewTab`, false) === true : undefined;
      const selection = editor.selection, start = document.offsetAt(selection.start), end = document.offsetAt(selection.end);
      const request = { text: document.getText(), caretOffset: document.offsetAt(selection.active), selectionStart: start, selectionEnd: end,
        dialect: observed.dialect, noBackslashEscapes: observed.sqlMode.includes('NO_BACKSLASH_ESCAPES'),
        // The rows of one statement go to a file.
        wholeScript: desktop && !toFile };
      let decision = asOne && document.getText(selection).trim() ? { statements: [document.getText(selection)], marks: [{ start, end }] } : resolveQueryExecution(request, settings);
      if (decision.kind === 'none') return;
      if (decision.kind === 'reviewRequired') {
        const chosen = await chooseCandidate(decision, document);
        if (!chosen) return;
        // The whole text runs as if all of it were selected: one statement after the other, each with a result of its own.
        decision = chosen.isScript ? resolveQueryExecution({ ...request, selectionStart: chosen.start, selectionEnd: chosen.end }, { ...settings, executeSelection: 'Exactly as separate statements' })
          : { statements: [chosen.sql], marks: [{ start: chosen.start, end: chosen.end }] };
        if (decision.kind === 'none') return;
      }
      // The marks of the last run stay while the list is open, and where nothing is chosen in it.
      checkSchema?.();
      const started = checkSchema && (() => checkSchema(true));
      const reviewedSchema = checkSchema && { expectedConnectionId: target.connectionId, expectedSqlMode: observed.sqlMode, beforeSend: started };
      runMarks.clear(document);
      const { statements } = decision;
      if (toFile) {
        if (statements.length > 1) throw Error('Select one statement to write its rows to a file.');
        return exportStatement(statements[0], document);
      }
      // The parameters of all of them are asked for in one window, before the first one runs.
      const filled = statements.length > 1 ? await withValues(statements, document, consoleDialect(document)) : [];
      if (!filled) return;
      const marks = [...decision.marks];
      // What is typed while the statements run moves those that are still to come. One that was changed itself gets no mark.
      const following = vscode.workspace.onDidChangeTextDocument?.(event => {
        if (event.document !== document) return;
        for (const { rangeOffset, rangeLength, text } of [...event.contentChanges ?? []].sort((one, other) => other.rangeOffset - one.rangeOffset)) {
          const until = rangeOffset + rangeLength, by = text.length - rangeLength;
          for (const [at, mark] of marks.entries()) if (mark && mark.end > rangeOffset) marks[at] = until <= mark.start ? { start: mark.start + by, end: mark.end + by } : undefined;
        }
      });
      return consoleRun(binding.id, async run => {
        const results = [];
        for (const [at, statement] of statements.entries()) {
          if (run.isCancelled) break;
          if (document.isClosed || !sameExplainTarget({ ...target, sourceVersion: document.version }, captureExplainTarget(document))) {
            throw Error('The SQL editor or its connection changed. Stop the remaining statements.');
          }
          let result;
          try { result = await runSql(statement, document, { userQuery: true, stopOnExecutionError: true, range: marks[at], run, newTab, filled: filled[at],
            // The chosen schema is confirmed for the first statement. That one may change the SQL mode for those after it, as in any run.
            ...(at === 0 && { beforeRun: started, reviewedSchema }) }); }
          catch (error) { if (!error?.shownInConsole) throw error; }
          if (result === undefined) return results.length ? results : undefined;
          results.push(result);
        }
        return results.length > 1 ? results : results[0];
      }).finally(() => following?.dispose());
    }
    return runSql(selectedSql(editor, {allowProfile:true}), editor.document,{userQuery:true});
  }
  const { openTable, openMysqlData, openMysqlObjectData } = require('./db/mysql-table-data').createMysqlTableData({ state, sources, desktop, liveTables, mysqlTables,
    openSql, runSql, openMysqlTable, openConsoleDefinition, unannounced: (id, work) => toldFailures?.unannounced?.(id, work) ?? work() });
  async function openMysqlTable({ db, epoch, name, key, sql, assertTable, connection, profileSessionId }) {
    const existing = results.tableRecord(key);
    if (existing) {
      const binding = tableBindingForResult(existing.id);
      if (!binding || binding.db !== db || binding.epoch !== epoch || binding.resultId !== existing.id ||
          !tableEditor.contexts.has(existing.id)) throw Error('The table data session changed. Resolve it in Manage Console Sessions and reopen the table.');
      results.openTablePanel(existing.id);
      return existing.id;
    }
    if (tableOpenings.has(key)) return tableOpenings.get(key);
    const opening = (async () => {
      const clientId = (profileSessionId ? 'profile-table-' : 'table-') + ++sequence;
      const id = db.clientSessionId('table', clientId);
      let opened = false, binding;
      try {
        binding = { id, clientId, key, table: name, db, epoch, resultId: undefined, profileSessionId, sourceId: profileSessionId ? profileSessions.get(profileSessionId)?.profile.id : sources.front()?.id };
        tableSessions.set(clientId, binding);
        const resultId = await tableEditor.open({ table: name, sessionId: id, sql, surface: 'table', tableKey: key, connection,
          onBegin: result => {
            binding.resultId = result;
            results.placeTable(result, { schema: connection?.database ?? state.metadata?.database, kind: state.schema.find(item => item.name === name)?.kind });
            results.openTablePanel(result);
          },
          connect: async () => {
            assertTable();
            if (profileSessionId === id && db.getSessionState(id).connected) return;
            state.connecting.add(id); updateStatus();
            try { await openOwnedSession(db, id); opened = true; }
            catch (error) {
              // A failed read-only connection has no user transaction. Remove
              // the partial session so Retry starts a fresh connection attempt.
              if (!['single-shared', 'shared-introspection'].includes(db.getSessionControl())) {
                await db.closeSession(id).catch(() => {});
              }
              throw error;
            }
            finally { state.connecting.delete(id); updateStatus(); }
            assertTable();
          } });
        assertTable();
        if (!results.hasTablePanel(resultId)) throw Error('The central table data editor could not open.');
        // A failed connection or preview keeps its error in the central tab.
        // The Retry action establishes a session before reading rows again.
        return resultId;
      } catch (error) {
        if (binding) tableSessions.delete(clientId);
        if (binding?.resultId) results.dropTableResult(binding.resultId);
        if (opened && !['single-shared', 'shared-introspection'].includes(db.getSessionControl())) {
          await db.closeSession(id).catch(() => {});
        }
        throw error;
      }
    })();
    tableOpenings.set(key, opening);
    try { return await opening; }
    finally { if (tableOpenings.get(key) === opening) tableOpenings.delete(key); }
  }
  command('rocketbrain.openTable', target => openTable(target));
  async function openTableData(object, document, assertSource) {
    assertFrontPlace();
    const { db, epoch } = state;
    const schema = state.metadata?.database;
    const source = sqlActionContext(document);
    const current = databaseGuard(db, epoch);
    const { validName } = require('./db/join-catalog');
    if (!['table', 'view'].includes(object?.kind) || !validName(object.schema) || !validName(object.name)) {
      throw Error('Choose an observed table or view.');
    }
    function assertTableData() {
      assertSource();
      const active = sqlActionContext(document);
      if (!current() || !schema || state.metadata?.database !== schema || !active?.live || !source?.live ||
          active.binding !== source.binding || active.session?.connection !== source.session?.connection ||
          (active.session && (active.session.schema !== schema || active.session.needsReconnect || active.session.outcomeUnknown))) {
        throw Error('The live SQL session changed. Use an editor connected to the active catalog.');
      }
    }
    assertTableData();
    if (object.schema === schema) {
      const table = state.schema.find(item => item.name === object.name && item.kind === object.kind);
      if (!table) throw Error('The table changed. Refresh the catalog and choose it again.');
      return openTable({ table }, assertTableData);
    }
    if (desktop && state.profile?.id) return openMysqlData({ db, profile: state.profile }, { name: object.name, schema: object.schema, kind: object.kind });
    // The normal table editor uses the session's default schema. Use an exact,
    // qualified SELECT in a new read-only session for objects in another schema.
    const sql = `SELECT * FROM ${qualifiedSqlName('mysql', object.schema, object.name)} LIMIT 200;`;
    const editor = await openSql(sql, assertTableData);
    function beforeRun() {
      assertTableData();
      const binding = existingBinding(editor.document);
      if (!binding || binding.epoch !== epoch || !db.getSessionState(binding.id).readOnly || editor.document.getText() !== sql) {
        throw Error('The read-only preview changed. Open it again.');
      }
    }
    return runSql(sql, editor.document, { connectionEpoch: epoch, beforeRun });
  }
  function liveCatalogIdentity() {
    return state.mysql && !state.disposed && !state.switching && state.metadata && state.tableLayoutConnection
      ? { connection: state.tableLayoutConnection, epoch: state.epoch, database: state.metadata.database } : null;
  }
  function assertResultCatalog(capture, assertResult) {
    return () => {
      assertResult();
      const current = liveCatalogIdentity();
      if (current?.connection !== capture.connection || current.epoch !== capture.epoch || current.database !== capture.database) {
        throw Error('This result belongs to a different database catalog. Run the query again.');
      }
    };
  }
  async function revealResultObject(capture, { schema, name, column }, assertResult) {
    const assertSource = assertResultCatalog(capture, assertResult);
    return revealDatabaseObject({ schema, name }, column, undefined, assertSource);
  }
  async function openResultObjectDefinition(capture, { schema, name }, assertResult) {
    const assertSource = assertResultCatalog(capture, assertResult);
    assertSource();
    const item = schema === capture.database && state.schema.find(entry => entry.name === name && ['table', 'view'].includes(entry.kind));
    if (!item || !resolveResultObjectDefinition || !vscode.workspace.isTrusted) {
      throw Error('Select a result from a visible table or view in the current database.');
    }
    if (item.kind === 'table' && openTableDefinition && state.profile) return openTableDefinition({ schema, name, kind: 'table' });
    const location = await resolveResultObjectDefinition({ object: { schema, name, kind: item.kind } }, assertSource);
    assertSource();
    if (!location) throw Error('The exact database definition is currently unavailable.');
    const document = await vscode.workspace.openTextDocument(location.uri);
    assertSource();
    return vscode.window.showTextDocument(document, { preview: false, selection: location.range });
  }
  /** The definition of a table or view whose rows are shown, from the source with the id of `profile`. `server` is where the connection of the rows leads (targetOf): another server says nothing about them. */
  async function openConsoleDefinition({ id }, { schema: named, name, kind }, server) {
    const record = sources.record(id), schema = named ?? record.database ?? record.profile?.database;
    // The profile of a connection does not name its user and its tunnel, so a console without a place in the store is compared with the one of the tree connection.
    if (server !== undefined && server !== record.target && !(record.db && record.savedKey === record.key && server === targetOf(record.connectedProfile))) {
      throw Error('These rows are from the server this data source had before its settings were changed. Open the table from Database Explorer again.');
    }
    if (!openTableDefinition) throw Error('The definitions of tables are not ready yet. Try again.');
    // A result of a console knows the name only.
    const known = kind ? undefined : await sources.load(record.id, schema);
    return openTableDefinition({ schema, name, kind: kind ?? (known?.views.some(view => view.name === name) ? 'view' : 'table') }, undefined, undefined, { sourceId: record.id });
  }
  /** The row of an object below its own source, in any schema that is shown. Undefined for a connection without a saved source, whose rows have no address. */
  async function shownRowOf(record, { schema, name, kind }) {
    if (!record?.profile) return undefined;
    return (await schemaTree.rowsOf((kind ? [kind] : ['table', 'view']).map(kind => ({ sourceId: record.id, schema, kind, name })))).find(Boolean);
  }
  async function revealDatabaseObject(object, column, document, assertSource) {
    const { validName } = require('./db/join-catalog');
    const catalog = liveCatalogIdentity();
    const source = document && sqlActionContext(document);
    function assertCurrent() {
      assertSource();
      const current = liveCatalogIdentity(), active = document && sqlActionContext(document);
      if (!catalog || current?.connection !== catalog.connection || current.epoch !== catalog.epoch ||
          current.database !== catalog.database || state.offlineMetadata || !vscode.workspace.isTrusted ||
          document && (!source?.live || !active?.live || source.binding !== active.binding ||
            source.session?.connection !== active.session?.connection ||
            active.session && (active.session.schema !== catalog.database || active.session.needsReconnect || active.session.outcomeUnknown))) {
        throw Error('Use a current SQL editor or result from the active database catalog.');
      }
    }
    assertCurrent();
    if (!validName(object?.schema) || !validName(object.name) || column !== undefined && !validName(column)) {
      throw Error('Choose a visible database object or column.');
    }
    if (databaseTreeView) {
      const isDefault = object.schema === catalog.database && (!object.kind || ['table', 'view'].includes(object.kind)), row = await shownRowOf(sources.front(), object);
      const item = row ?? (isDefault ? schemaTree.findActiveTable(activeDatabaseTreeSchema(schemaTree, state).schema, object) : undefined), target = column && item ? schemaTree.findColumn(item, column) : item;
      if (!target && (item || isDefault)) throw Error('This object or column is absent from the current database tree. Refresh the catalog.');
      assertCurrent();
      if (target) {
        await databaseTreeView.reveal(target, { select: true, focus: true });
        return { ...object, ...(column && { column }) };
      }
    }
    if (!revealCatalogObject) throw Error('Choose an object in the current database schema.');
    return revealCatalogObject(object, assertCurrent);
  }
  /** What the chosen row is for Generate, whose windows and consoles are those of the source in front: nothing for a row of another source. Its schema is that of the row. */
  function captureDatabaseTreeTarget() {
    const catalog = liveCatalogIdentity(), item = databaseTreeView?.visible && databaseTreeView.activeItem;
    if (!catalog || !item || !item.table && !['database', 'schema'].includes(item.kind) || item.catalogConnection !== catalog.connection || item.catalogEpoch !== catalog.epoch || item.catalogDatabase !== catalog.database) return;
    const { id } = sources.front(), schema = liveRows.address(item)?.schema ?? catalog.database;
    const isThere = () => { const known = sources.peek(id, schema); return !known || [...known.tables, ...known.views].some(({ name }) => name === item.table.name); };
    const assertCurrent = () => {
      const current = liveCatalogIdentity();
      if (!vscode.workspace.isTrusted || !databaseTreeView.visible || databaseTreeView.activeItem?.id !== item.id ||
          current?.connection !== catalog.connection || current?.epoch !== catalog.epoch || current?.database !== catalog.database || item.table && !isThere()) {
        throw Error('The focused database object changed. Open Generate again.');
      }
    };
    return { schema, ...(item.table?.kind === 'table' && { table: item.table.name }), assertCurrent };
  }
  function captureSqlConsoleOrigin(document) {
    const sql = sqlActionContext(document);
    if (!sql || vscode.workspace.isTrusted !== true || !sql.edit || state.disposed || state.switching) return;
    const session = profileSessions.get(existingBinding(document)?.id);
    const catalog = sql.live && liveCatalogIdentity();
    const profileId = session?.profile.id ?? sql.profile ?? (catalog && state.profile?.id);
    if (!profileId && !catalog) return;
    function assertCurrent() {
      const current = sqlActionContext(document);
      if (!current?.edit || !vscode.workspace.isTrusted || state.disposed || state.switching ||
          current.epoch !== sql.epoch || current.profile !== sql.profile || current.profileRevision !== sql.profileRevision ||
          current.binding !== sql.binding || current.session?.connection !== sql.session?.connection) {
        throw Error('The SQL console connection changed. Open Select In again.');
      }
      if (catalog) {
        const now = liveCatalogIdentity();
        if (now?.connection !== catalog.connection || now?.epoch !== catalog.epoch || now?.database !== catalog.database) {
          throw Error('The active database catalog changed. Open Select In again.');
        }
      }
    }
    return { profileId, sessionId: session ? existingBinding(document).id : undefined,
      schema: sql.session?.schema ?? catalog?.database ?? session?.profile.database, assertCurrent,
      ...(catalog && { async revealCatalog() {
        assertCurrent();
        const { source, schema } = databaseTreeView ? activeDatabaseTreeSchema(schemaTree, state) : {};
        const target = schema || source;
        if (!target) throw Error('This database is unavailable in Database Explorer.');
        await databaseTreeView.reveal(target, { select: true, focus: true });
      } }) };
  }
  command('rocketbrain.db.copyObjectReference', async target => {
    const item = target ?? (databaseTreeView?.visible ? databaseTreeView.activeItem : undefined);
    if (!item) return;
    // A row below a data source has all names itself, so nothing is connected for them.
    const at = liveRows.address(item);
    if (at) {
      if (!vscode.workspace.isTrusted || !sources.has(at.sourceId)) throw Error('The database tree changed. Choose the object again.');
      const names = { schema: [at.schema], 'uninspected schema': [at.schema ?? at.name], table: [at.schema, at.name], view: [at.schema, at.name], column: [at.schema, at.table, at.name] }[at.kind];
      if (!names) throw Error('Choose a schema, a table, a view or a column.');
      return vscode.env.clipboard.writeText(qualifiedSqlName('mysql', ...names));
    }
    if (state.disposed || state.switching || state.offlineMetadata || (state.mysql && !vscode.workspace.isTrusted)) {
      throw Error('The database tree changed. Choose the object again.');
    }
    const schema = state.mysql ? state.metadata?.database ?? state.profile?.database : 'main';
    const dialect = state.mysql ? 'mysql' : 'sqlite';
    if (item.kind === 'database' && item.id === JSON.stringify([state.tableLayoutConnection ?? 'database'])) {
      return vscode.env.clipboard.writeText(qualifiedSqlName(dialect, schema));
    }
    if (item.kind === 'schema' && item.schemaName === schema && item.catalogEpoch === state.epoch &&
        item.catalogConnection === state.tableLayoutConnection) {
      return vscode.env.clipboard.writeText(qualifiedSqlName(dialect, schema));
    }
    const table = state.schema.find(value => value === item.table);
    const column = item.column;
    if (!table || (column && !table.columns.includes(column))) {
      throw Error('The database tree changed. Choose the object again.');
    }
    await vscode.env.clipboard.writeText(qualifiedSqlName(dialect, schema, table.name, ...(column ? [column.name] : [])));
  });
  async function openTableSnapshot(name, options) {
    if (!state.mysql || state.offlineMetadata || state.switching || !vscode.workspace.isTrusted) {
      throw Error('Connect to MySQL or MariaDB in a trusted workspace before opening a table snapshot.');
    }
    assertFrontPlace();
    if (!state.schema.some(table => table.name === name && table.kind === 'table')) {
      throw Error('Choose a table from the active database.');
    }
    const { db, epoch } = state;
    await results.show();
    if (state.db !== db || state.epoch !== epoch || state.switching) throw Error('The active database changed. Open the table snapshot again.');
    return tableEditor.openKeyset({ table: name, options });
  }
  /** Throws for a row of Database Explorer that was read over another connection than that of the source in front. A name alone says nothing about it. */
  function assertRowInFront(item) {
    if (item?.catalogEpoch === undefined && item?.catalogConnection === undefined) return;
    const front = frontSource();
    if (item.catalogOffline || item.catalogConnection !== front.tableLayoutConnection || item.catalogEpoch !== front.epoch || item.catalogProfileId !== front.connectedProfile?.id) {
      throw Error('The selected database catalog is disconnected or changed. Refresh and select it again.');
    }
    // The callers go on with the bare name of the table, which means the one of the default schema.
    if (item.schemaName !== undefined && item.schemaName !== front.database) throw Error(`This works in the default schema of the data source only. That is "${front.database}" of ${front.connectedProfile?.name ?? 'this connection'}.`);
  }
  command('rocketbrain.openTableSnapshot', ofRow('rocketbrain.openTableSnapshot', async item => {
    assertRowInFront(item);
    const name = typeof item === 'string' ? item : item?.table?.name;
    const selected = name ?? await vscode.window.showQuickPick(state.schema.filter(table => table.kind === 'table').map(table => table.name),
      { title: 'Choose a Table for a Read Snapshot' });
    if (selected) return openTableSnapshot(selected);
  }));
  // It reads the source of the chosen row of Database Explorer, whichever one that is, and connects it first. Without such a row it is the one in front.
  command('rocketbrain.refresh', async () => {
    project.refresh();
    const row = databaseTreeView?.visible ? databaseTreeView.activeItem : undefined, id = row && rowSource(row)?.id;
    if (id !== undefined) return vscode.commands.executeCommand('rocketbrain.db.explorer.refresh', row);
    if (sources.front() || sampleData) await refreshShown();
  });
  command('rocketbrain.db.forceRefreshMetadata', async wanted => {
    await refreshShown(wanted?.sourceId, wanted?.schema, wanted?.names);
    return { state: 'refreshed', database: state.metadata?.database ?? null };
  });
  // A refresh says nothing unless something could not be read, as in DataGrip.
  function describeRefresh(report) {
    const detail = report.refreshed.length + ' refreshed · ' + report.unchanged.length + ' unchanged · ' +
      (report.removedFromView.length + report.notVisible.length) + ' not visible to this account';
    if (report.failed.length || !report.triggerMetadataAvailable || report.routineMetadataAvailable === false) {
      const problems = report.failed.map(item => item.name).slice(0, 12).join(', ');
      void vscode.window.showWarningMessage('Metadata refresh · ' + detail + ' · coverage incomplete' + (problems ? ' · ' + problems : ''));
    } else if (report.definitionsUnavailable.length) {
      void vscode.window.showInformationMessage('Metadata refresh · ' + detail + ' · some source definitions were unavailable');
    }
    return report;
  }
  command('rocketbrain.db.refreshIncrementalMetadata', async () => describeRefresh(await refreshLiveObjects()));
  command('rocketbrain.db.refreshObjectMetadata', ofRow('rocketbrain.db.refreshObjectMetadata', async input => {
    assertRowInFront(input);
    let names = input?.table?.name ? [input.table.name] : input?.names;
    if (!names) {
      const epoch = state.epoch;
      const chosen = await vscode.window.showQuickPick(state.schema.map(object => ({ label: object.name, description: object.kind })),
        { title: 'Refresh Selected Table or View Metadata', canPickMany: true });
      if (!chosen?.length) return;
      if (epoch !== state.epoch) throw Error('The connection changed. Choose the objects again.');
      names = chosen.map(item => item.label);
    }
    return describeRefresh(await refreshLiveObjects(names));
  }));
  /** The demo says what it holds once nothing is connected. */
  async function readOffline() {
    const { db } = state;
    if (state.mysql) return;
    const schema = await db.schema();
    if (state.db === db) { state.schema = schema; schemaTree.refresh(); }
  }
  /** Closes the connection of Database Explorer to a data source, or to the one in front. */
  async function disconnect(id = sources.front()?.id) {
    const front = id !== undefined && sources.has(id) ? sources.record(id) : undefined;
    if (!front?.db) return;
    if (sessionsOf(front.id).some(session => session.hasDraft)) throw connectionError('Submit or discard the changes in the data tabs before disconnecting this data source.');
    await sources.detach(front.id);
    await readOffline();
    await liveTables.closeSource(front.id);
  }
  const isSame = (id, other) => typeof id === 'string' && typeof other === 'string' && id.toLowerCase() === other.toLowerCase();
  const consolesOf = sourceId => [...profileSessions].filter(([, record]) => isSame(record.profile.id, sourceId));
  /** The connections to a data source beside the one of Database Explorer: its consoles, data tabs and those that are being made; and the consoles and tables that share that one. */
  function sessionsOf(sourceId) {
    const found = new Map();
    const add = (db, id, kind, table) => {
      if (found.has(id)) return;
      let session;
      try { session = db.getSessionState(id); } catch { return; /* The session is not open. */ }
      const { connectionId, connected, inTransaction, outcomeUnknown, needsReconnect } = session, editors = linkedEditors(id);
      found.set(id, { id, db, engine: db.engine, kind, name: table || editors.length && consoleName(editors[0]) || consoleLabel(id), connected, connectionId, inTransaction, outcomeUnknown, needsReconnect,
        busy: consoleBusy(id) || state.connecting.has(id), editors: editors.length });
    };
    for (const [id, { db }] of consolesOf(sourceId)) add(db, id, 'console');
    for (const { id, db, sourceId: own } of bindings.values()) if (isSame(own, sourceId)) add(db, id, 'console');
    for (const { id, db, table, sourceId: own } of tableSessions.values()) if (isSame(own, sourceId)) add(db, id, 'table', table);
    for (const { key, sourceId: own, hasDraft, state: { connectionId, inTransaction, connected = true } = {} } of liveTables.sessions()) if (isSame(own, sourceId)) {
      const [engine, , , table] = JSON.parse(key);
      found.set(key, { id: key, db: undefined, engine, kind: 'table', name: table, connected, connectionId, inTransaction: Boolean(inTransaction), outcomeUnknown: false, needsReconnect: false, busy: false, editors: 0, hasDraft });
    }
    for (const [db, own] of pendingProfileSources) if (isSame(own, sourceId)) found.set(db, { id: undefined, db, kind: 'console', connected: false, busy: true, editors: 0 });
    return [...found.values()];
  }
  /** Closes the consoles and data tabs of a source that have a connection of their own. */
  async function closeSourceSessions(sourceId) {
    const consoles = consolesOf(sourceId), closed = await Promise.allSettled([...consoles.map(([id]) => closeConsoleBindings(id)), liveTables.closeSource(sourceId)]);
    updateStatus();
    const failure = closed.find(result => result.status === 'rejected');
    if (failure) throw failure.reason;
    return consoles.length;
  }
  async function disconnectProfileSource(profileId, confirm) {
    if (!profileId || state.switching) throw connectionError('Choose an available data source again.');
    const assertReady = () => {
      if (state.disposed || !vscode.workspace.isTrusted) throw connectionError('Trust this workspace before disconnecting the data source.');
      for (const [id] of consolesOf(profileId)) profileTablesReadyToClose(id);
    };
    assertReady();
    const ask = async risk => { const answer = await confirm?.(risk); assertReady(); return answer; };
    if (sources.has(profileId)) {
      const result = await sources.disconnect(profileId, { confirm: ask });
      await readOffline();
      return result;
    }
    // The sources of the other engines have no connection here but those of their consoles and data tabs.
    const inspect = () => {
      const sessions = sessionsOf(profileId);
      if (sessions.some(session => session.busy)) throw connectionError('Finish the database operation before disconnecting this data source.');
      return sessions.map(({ db, ...session }) => session);
    };
    const sessions = inspect();
    if (!sessions.length) return { state: 'already-disconnected' };
    const risk = { inTransaction: sessions.some(session => session.inTransaction), outcomeUnknown: sessions.some(session => session.outcomeUnknown),
      editorCount: sessions.reduce((total, { editors }) => total + (editors > 1 ? editors : 0), 0), hasDraft: sessions.some(session => session.hasDraft) };
    if ((risk.inTransaction || risk.outcomeUnknown || risk.editorCount || risk.hasDraft) && await ask(risk) !== true) return { state: 'retained' };
    if (JSON.stringify(inspect()) !== JSON.stringify(sessions)) throw connectionError('The data source sessions changed. Review the disconnect again.');
    return { state: 'disconnected', activeCatalog: false, sessionsClosed: await closeSourceSessions(profileId) };
  }
  if (sampleData) command('rocketbrain.useDemo', () => disconnect());
  command('rocketbrain.disconnect', () => disconnect());
  command('rocketbrain.beginTransaction', resource => sessionAction((id, db) => db.begin({ sessionId: id }), resource));
  // The lines Output writes of a console between its statements.
  function noteConsole(document, text, session) {
    const binding = existingBinding(document);
    if (!binding || !isProfileConsole(document)) return;
    results.noteClient({ uri: document.uri.toString(), sessionId: binding.id, source: consoleLabel(binding.id), clientName: consoleName(document) }, text, session);
  }
  async function endTransaction(resource, action, text) {
    const document = sqlEditorForAction(vscode, resource)?.document;
    const session = await sessionAction((id, db) => db[action]({ sessionId: id }), resource);
    if (action === 'rollback') runMarks.undone(document);
    if (document) noteConsole(document, `${text}: @${consoleName(document) ?? 'console'}`, session);
    return session;
  }
  // What the Services window does with a session as a whole (db/services-window-vscode.js). Its lines go to the Output of a console that uses it.
  const documentsOf = id => linkedEditors(id).flatMap(({ uri }) => vscode.workspace.textDocuments.find(item => !item.isClosed && item.uri.toString() === uri.toString()) ?? []);
  const boundTo = id => [...profileBindings.values(), ...bindings.values()].find(binding => binding.id === id);
  async function endSessionTransaction(id, action, expectedConnectionId) {
    const session = await api.controlConsoleSession(id, action, expectedConnectionId), [document] = documentsOf(id);
    if (action === 'rollback') for (const item of documentsOf(id)) runMarks.undone(item);
    if (document) noteConsole(document, `transaction ${action === 'commit' ? 'committed' : 'rolled back'}: @${consoleName(document) ?? 'console'}`, session);
    return session;
  }
  async function setSessionMode(id, isAuto) {
    if (pendingTableDraft({ db: consoleDatabase(id) })) throw Error('Apply or discard pending table drafts before changing transaction mode.');
    const session = await withSession(id, (own, db) => db.setAutocommit(isAuto, { sessionId: own })), [document] = documentsOf(id);
    if (document) noteConsole(document, `${isAuto ? 'Auto' : 'Manual'} transaction mode ON`, session);
    return session;
  }
  /** Switch Session: a console goes on in another session of its data source, or without `sessionId` in a new one. A session that only it used ends. */
  async function moveConsole(uri, sessionId) {
    const document = vscode.workspace.textDocuments.find(item => !item.isClosed && item.uri.toString() === uri);
    const binding = profileBindings.get(uri), from = binding && profileSessions.get(binding.id), to = sessionId === undefined ? undefined : profileSessions.get(sessionId);
    if (!vscode.workspace.isTrusted || state.disposed || state.switching || !document || !from) throw Error('Open the console before switching its session.');
    if (sessionId !== undefined && (!to || to.profile.id !== from.profile.id)) throw Error('Choose a session of the same data source.');
    if (to === from) return { sessionId };
    if (consoleBusy(binding.id) || state.connecting.has(binding.id)) throw Error('Cancel or finish the query in this console first.');
    const session = from.db.getSessionState(binding.id), isAlone = linkedEditors(binding.id).length === 1;
    if (isAlone && (session.inTransaction || session.outcomeUnknown)) throw Error('Commit or roll back the transaction of this console first.');
    // The new place is there before the old session ends, so that the console is never without one.
    if (to) profileBindings.set(uri, { id: sessionId, uri: document.uri, epoch: to.epoch, documentClosed: false });
    else profileBindings.delete(uri);
    try {
      if (isAlone) await closeConsoleBindings(binding.id);
      if (!to) await connectConsole(document);
    } finally { updateStatus(); }
    return { sessionId: profileBindings.get(uri)?.id };
  }
  command('rocketbrain.commit', resource => endTransaction(resource, 'commit', 'transaction committed'));
  command('rocketbrain.rollback', resource => endTransaction(resource, 'rollback', 'transaction rolled back'));
  command('rocketbrain.cancelQuery', async resource => {
    const binding = existingBinding(sqlEditorForAction(vscode, resource)?.document);
    await cancelBoundQuery(binding);
  });
  command('rocketbrain.reconnectSession', () => sessionAction(async (id, db) => {
    const choice = await vscode.window.showWarningMessage('Reconnect starts a new session. Temporary tables, session variables and uncommitted work from the previous connection are lost. An interrupted write may have an unknown outcome; inspect the server before retrying.', { modal: true }, 'Start New Session');
    if (choice === 'Start New Session' && vscode.workspace.isTrusted) await db.reconnect(id);
  }));
  command('rocketbrain.sessionStatus', async resource => {
    const document = sqlEditorForAction(vscode, resource)?.document;
    if (state.offlineMetadata && !isProfileConsole(document)) {
      const { database, capturedAt, checkedAt } = state.offlineMetadata.provenance;
      output.appendLine('Offline metadata · ' + database + ' · captured ' + capturedAt + ' · last matched ' + checkedAt);
      output.show(true);
      return;
    }
    const binding = existingBinding(document);
    const session = binding ? consoleSessions().find(item => item.id === binding.id) : null;
    const engine = state.mysql || isProfileConsole(document) ? 'MySQL/MariaDB — open a console' : sampleData ? 'SQLite demo' : disconnectedLabel;
    output.appendLine(JSON.stringify({ source: consoleLabel(binding?.id), console: binding?.id, ...(session || { readOnly: true, engine }) }, null, 2));
    output.show(true);
  });
  command('rocketbrain.manageSessions', async () => {
    if (!state.mysql && !profileSessions.size) throw new Error('Connect to MySQL or MariaDB first.');
    const epoch = state.epoch;
    const sessions = consoleSessions().map(session => ({
      label: session.id,
      detail: session.tableSession ? `${consoleLabel(session.id)} · ${session.table}` : consoleLabel(session.id),
      description: `${session.tableSession ? session.openEditors ? 'data tab open · ' : 'data tab closed · ' : session.editorCount > 1 ? session.openEditors + ' open / ' + session.editorCount + ' linked editors · ' : session.editorClosed ? 'editor closed · ' : ''}${session.readOnly ? 'read only' : 'writes'}${session.inTransaction ? ' · transaction active' : ''}${session.outcomeUnknown ? ' · outcome unknown' : ''}${session.needsReconnect ? ' · reconnect required' : ''}`
    }));
    const selected = await vscode.window.showQuickPick(sessions, { title: 'Rocketbrain · Console Sessions', placeHolder: 'Closed editors retain their sessions until you explicitly close them.' });
    if (!selected) return;
    if (epoch !== state.epoch || state.disposed || !linkedEditors(selected.label).length) throw new Error('The connection or session changed. Open the session list again.');
    await withSession(selected.label, async (id, db) => {
      const action = await vscode.window.showQuickPick(['Show State', 'Commit', 'Roll Back', 'Close Session'], { title: id });
      if (!vscode.workspace.isTrusted || state.disposed) return;
      if (action === 'Show State') { output.appendLine(JSON.stringify(db.getSessionState(id), null, 2)); output.show(true); }
      else if (action === 'Commit') await db.commit({ sessionId: id });
      else if (action === 'Roll Back') await db.rollback({ sessionId: id });
      else if (action === 'Close Session') {
        const session = db.getSessionState(id);
        const editorCount = linkedEditors(id).length;
        const tableResult = tableBindingsForSession(id)[0]?.resultId;
        const tableRecord = results.history.find(record => record.id === tableResult);
        if (session.inTransaction || session.outcomeUnknown || editorCount > 1 ||
            tableRecord?.hasDraft || tableRecord?.review || tableRecord?.bulkDraft || tableRecord?.editBusy ||
            tableRecord?.localDraftUnavailable || (Boolean(tableRecord) && session.readOnly === false)) {
          const detail = editorCount > 1 ? `This closes the session for all ${editorCount} linked editors. ` : '';
          const draft = tableRecord?.hasDraft || tableRecord?.review || tableRecord?.bulkDraft || tableRecord?.localDraftUnavailable
            ? 'This also discards the table data tab\'s unsubmitted draft. ' : '';
          const pendingInput = tableRecord && session.readOnly === false && !draft
            ? 'Editing is enabled; a final table draft message may still be arriving. ' : '';
          const accepted = await vscode.window.showWarningMessage(detail + draft + pendingInput + 'Closing loses this session and rolls back uncommitted work. A previously interrupted write may already have committed; closing does not resolve its outcome.', { modal: true }, 'Close Session');
          if (accepted !== 'Close Session') return;
        }
        await closeConsoleBindings(id);
      }
    });
  });
  command('rocketbrain.consoleMode', resource => sessionAction(async (id, db) => {
    if (db.getSessionState(id).writeProtection?.connectionReadOnly) {
      void vscode.window.showInformationMessage('This connection profile is locked to read-only mode.');
      return;
    }
    const choice = await vscode.window.showQuickPick([
      { label: 'Read only', description: 'Reject write SQL in this console', readOnly: true, autocommit: true },
      { label: 'Read/write · manual commit', description: 'Changes remain pending until Commit or Roll Back', readOnly: false, autocommit: false },
      { label: 'Read/write · auto commit', description: 'Each successful write is committed immediately', readOnly: false, autocommit: true }
    ], { title: `${id} · Change Console Mode`, ignoreFocusOut: true });
    if (!choice) return;
    if (!choice.readOnly) {
      const accepted = await vscode.window.showWarningMessage(choice.autocommit ? 'Writes will change the database immediately. DDL can also commit implicitly.' : 'Writes are enabled. Commit or Roll Back to finish a transaction. MySQL/MariaDB DDL can commit implicitly even in manual mode.', { modal: true }, 'Enable Writes');
      if (accepted !== 'Enable Writes') return;
    }
    if (!vscode.workspace.isTrusted || state.disposed) return;
    await db.setReadOnly(choice.readOnly, { sessionId: id });
    await db.setAutocommit(choice.autocommit, { sessionId: id });
  }, resource));
  command('rocketbrain.connectMysql', async () => {
    if (!vscode.workspace.isTrusted) throw new Error('Trust this workspace before connecting to a database.');
    const saved = context.workspaceState.get('rocketbrain.mysqlProfile', {});
    const ask = (prompt, value, extra = {}) => vscode.window.showInputBox({ title: 'MySQL / MariaDB · independent connection', prompt, value, ignoreFocusOut: true, ...extra });
    const host = await ask('Host', saved.host || '127.0.0.1'); if (host === undefined) return;
    const portText = await ask('Port', String(saved.port || 3306), { validateInput: value => /^\d+$/.test(value) && Number(value) > 0 && Number(value) <= 65535 ? undefined : 'Enter a port between 1 and 65535.' }); if (portText === undefined) return;
    const user = await ask('User', saved.user || ''); if (user === undefined) return;
    const database = await ask('Database', saved.database || ''); if (database === undefined) return;
    if (![host, user, database].every(value => value.trim())) throw new Error('Host, user and database are required.');
    const tls = await vscode.window.showQuickPick([{ label: 'TLS · verify server certificate', value: true }, { label: 'Plain connection · local development only', value: false }], { title: 'Connection encryption', ignoreFocusOut: true }); if (!tls) return;
    const profile = { host: host.trim(), port: Number(portText), user: user.trim(), database: database.trim(), tls: tls.value };
    const secretId = 'rocketbrain.mysql.' + require('node:crypto').createHash('sha256').update(JSON.stringify(profile)).digest('hex');
    const password = await ask('Password · stored in VS Code Secret Storage after a successful connection', await context.secrets.get(secretId) || '', { password: true }); if (password === undefined) return;
    await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: 'Connecting to MySQL / MariaDB' }, () => connectMysql({ ...profile, password, ssl: tls.value ? { rejectUnauthorized: true } : undefined }));
    await context.secrets.store(secretId, password); await context.workspaceState.update('rocketbrain.mysqlProfile', profile);
  });
  let disposePromise;
  function disposeDatabase(){if(disposePromise)return disposePromise;state.disposed=true;state.epoch++;schemaMigrations.clear();schemaRebuilds.clear();streamReviews.clear();streamTransactions.clear();const databases=new Set([state.db,...sources.records().map(({db})=>db).filter(Boolean),...state.candidates,...[...profileSessions.values()].map(item=>item.db)]);state.candidates.clear();bindings.clear();profileSessions.clear();profileBindings.clear();disposePromise=(async()=>{const settled=await Promise.allSettled([sqlDrafts.dispose(),...[...databases].map(closeDatabaseResources),sources.dispose()]);await activityLog.dispose();const failure=settled.find(item=>item.status==='rejected');if(failure)throw failure.reason;})();return disposePromise;}
  if (desktop) {
    const view = vscode.window.createTreeView('rocketbrain.databases',
      { treeDataProvider: schemaTree, canSelectMany: true, dragAndDropController: require('./db/explorer-drag-vscode').createExplorerDrag(vscode) });
    databaseTreeView = view;
    schemaTree.attachView?.(view);
    const { rowBack, isAway: isRowAway } = require('./db/explorer-selection-vscode').registerExplorerSelection(context, vscode, { state, sources, view, schemaTree, databaseTreeSelectionEvents, command });
    Object.assign(schemaTree, { rowBack, isRowAway });
    // The Project header ends its tree buttons with Collapse All, as in IntelliJ IDEA.
    const projectView = vscode.window.createTreeView('rocketbrain.project', { treeDataProvider: project, canSelectMany: true,
      showCollapseAll: true, ...desktop && { dragAndDropController: require('./project-files-vscode').createProjectDrag(vscode) } });
    if (desktop) {
      const projectWindow = require('./project-window-vscode')
        .registerProjectWindow(context, vscode, { project, projectView, getJavaWorkbench, fileScopes: getFileScopes?.() });
      context.subscriptions.push(projectWindow);
      projectTree = { project, projectView, newModule: projectWindow.newModule };
      require('./editor-menu-rows-vscode').registerEditorMenuRows(context, vscode);
    }
    project.onDidReadFolder = folder => projectDisk.add(folder);
    command(SELECT_IN, selectInProject(vscode, project, projectView));
    command('rocketbrain.project.selectOpenedFile', selectOpenedFileInProject(vscode, project, projectView));
    // File > Reload All from Disk reads the Project tree again.
    command('rocketbrain.project.refresh', () => project.refresh());
    command(COPY_REFERENCE, copyProjectReference(vscode, projectView));
    if (desktop) command(COPY_PATH, copyProjectReference(vscode, projectView, { absolute: true }));
    // F4 on a folder: Open Module Settings when the folder belongs to a module that way (docs/desktop-03900-module-settings.md).
    command('rocketbrain.project.openModuleSettings', () => projectView.visible && projectView.activeItem?.contextValue === 'rocketbrain.project.directory' &&
      projectView.activeItem.resourceUri?.scheme === 'file' ? vscode.commands.executeCommand('rocketbrain.java.openModuleSettings', projectView.activeItem, true) : undefined);
    // Ctrl+Shift+F9 in the Project view (docs/desktop-03920-build-rows.md): Rebuild Module on the folder of a module and Rebuild on a
    // root or a folder in one, as the rows of their menus; on a file it stays Recompile of the file in front.
    command('rocketbrain.project.rebuildSelection', () => {
      const item = projectView.visible ? projectView.activeItem : undefined;
      if (item?.resourceUri?.scheme !== 'file') return undefined;
      if (item.contextValue !== 'rocketbrain.project.directory') return vscode.commands.executeCommand('rocketbrain.java.workbench.recompile');
      const found = project.folderRole(item.resourceUri.fsPath);
      return found && (found.content || ['source', 'test', 'resource', 'testResource', 'inside'].includes(found.role))
        ? vscode.commands.executeCommand('rocketbrain.java.workbench.rebuildModule', item) : undefined;
    });
    command('rocketbrain.project.newInSelectedDirectory', () => projectView.visible && projectView.activeItem?.resourceUri?.scheme === 'file' ?
      vscode.commands.executeCommand('rocketbrain.project.newItem', projectView.activeItem) : undefined);
    context.subscriptions.push(projectView);
  } else {
    context.subscriptions.push(vscode.window.registerTreeDataProvider('rocketbrain.databases', schemaTree),
      vscode.window.registerTreeDataProvider('rocketbrain.project', project));
  }
  const outputLocationListener = vscode.workspace.onDidChangeConfiguration?.(event => {
    if (event.affectsConfiguration('rocketbrain.database.showResultsIn')) updateStatus();
    // Editor | File Types | Ignored Files and Folders hides names in the Project view.
    if (event.affectsConfiguration('files.exclude')) project.refresh();
    if (event.affectsConfiguration(parameterSection)) { parameterSettings = undefined; unusual = new Map(); }
  });
  if (outputLocationListener) context.subscriptions.push(outputLocationListener);
  if (explorerOptions.read().boldSources) void vscode.commands.executeCommand('setContext', 'rocketbrain.databaseBoldSources', true);
  context.subscriptions.push(explorerOptionEvents, project, schemaTree, output, status, tableEditor, connectionEvents,
    vscode.window.registerWebviewViewProvider('rocketbrain.results', results, { webviewOptions: { retainContextWhenHidden: true } }),
    vscode.window.onDidChangeActiveTextEditor(updateStatus), runMarks,
    ...[vscode.window.onDidChangeVisibleTextEditors?.(() => runMarks.redraw()),
      vscode.workspace.onDidChangeTextDocument?.(event => { if (event.contentChanges?.length) runMarks.clear(event.document); })].filter(Boolean),
    vscode.window.tabGroups.onDidChangeTabs(publishProfileSessions), profileSessionEvents,
    vscode.workspace.onDidCloseTextDocument(document => {
      const parameterUri = document.uri.toString();
      parameterValues.delete(parameterUri);
      for (const [reviewId, record] of parameterReviews) {
        if (record.document !== document) continue;
        record.review.cancel(); parameterReviews.delete(reviewId);
      }
      const binding = existingBinding(document), dedicated = isProfileConsole(document);
      if (!binding) {
        if (isVirtualProfileConsole(document)) profileFiles.remove(document.uri);
        return;
      }
      if (state.mysql || dedicated) {
        // A document close is not consent to discard a database transaction.
        binding.documentClosed = true;
        if (!linkedEditors(binding.id).some(member => !member.documentClosed)) {
          output.appendLine(`${binding.id}: all editors closed; server session retained. Use Manage Console Sessions to commit, roll back or close it.`);
          if (consoleDatabase(binding.id).getSessionState(binding.id).inTransaction) void vscode.window.showWarningMessage(`${binding.id} retains an open transaction. Use Rocketbrain: Manage Console Sessions to finish it.`);
        }
      } else bindings.delete(document.uri.toString());
      updateStatus();
    }),
    vscode.workspace.onDidChangeWorkspaceFolders(() => project.refresh()),
    vscode.workspace.onDidCreateFiles(() => project.refresh()), vscode.workspace.onDidDeleteFiles(() => project.refresh()), vscode.workspace.onDidRenameFiles(() => project.refresh()), projectDisk,
    vscode.languages.registerCompletionItemProvider('sql', { provideCompletionItems(document, position) {
      if(desktop||state.mysql||state.offlineMetadata||isProfileConsole(document)||isVirtualSqlPreview(document))return [];
      // Suggestions use the current statement and metadata; nested SQL name binding remains a later phase.
      const text = document.getText(), offset = document.offsetAt(position);
      const sql = statementAt(text, offset, { dialect: state.mysql ? 'mysql' : 'sqlite' });
      const start = text.lastIndexOf(sql, offset);
      if (!sql || start < 0) return [];
      return completeSql(sql, offset - start, state.schema).map(suggestion => {
        const item = new vscode.CompletionItem(suggestion.label, suggestion.kind === 'table' ? vscode.CompletionItemKind.Struct : vscode.CompletionItemKind.Field);
        item.detail = suggestion.detail; item.insertText = state.mysql ? suggestion.insertText : '"' + suggestion.label.replace(/"/g, '""') + '"';
        return item;
      });
    } }, '.'),
    { dispose() { void disposeDatabase().catch(()=>{}); } }
  );
  if (vscode.workspace.onDidGrantWorkspaceTrust) context.subscriptions.push(vscode.workspace.onDidGrantWorkspaceTrust(updateStatus));
  if (vscode.workspace.onDidChangeTextDocument) context.subscriptions.push(vscode.workspace.onDidChangeTextDocument(event => {
    if (event.document === currentDocument() && event.document.languageId === 'sql' &&
        event.contentChanges?.some(change => change.range.start.line === 0)) updateStatus();
  }));
  await refreshSchema(); updateStatus();
  // Deliberate local extension API for integration callers; credentials are never returned or persisted here.
  async function inspectRelationshipCatalog(request, method) {
    if (exclusiveDatabaseWork() || !state.mysql || !vscode.workspace.isTrusted) {
      throw Error('Use a trusted MySQL or MariaDB workspace connection to inspect the relationship.');
    }
    const { db, epoch } = state;
    const current = databaseGuard(db, epoch);
    if (!current()) throw Error('The database connection is unavailable. Inspect again.');
    const result = await db[method](request);
    if (!current()) throw Error('The database changed during relationship inspection. Compare again.');
    return result;
  }

  async function routineArgumentTypes(target) {
    if (exclusiveDatabaseWork() || !state.mysql || state.offlineMetadata || target?.schema !== state.metadata?.database) return;
    const { db, epoch, metadata } = state;
    const isCurrent = databaseGuard(db, epoch);
    if (!isCurrent()) return;
    const result = await db.routineArgumentTypes(target);
    if (isCurrent() && state.metadata === metadata) return result;
  }

  function jdbcResult(report) {
    return { columns: report.columns.map(column => column.name), rows: report.rows,
      rowCount: report.rows.length, truncated: report.truncated === true, ...(report.cut?.length && { cut: report.cut }),
      durationMs: report.durationMs ?? 0, affectedRows: 0 };
  }

  function openReadOnlyTableData(input) {
    if (!desktop || !vscode.workspace.isTrusted || state.disposed) {
      throw Error('Open a trusted workspace to show read-only table data.');
    }
    return results.openReadOnlyTable(input);
  }

  function openManagedSqlObjectTableData({ origin, object, sourceKey, sourceLabel, assertCurrent }) {
    if (!desktop || !vscode.workspace.isTrusted || state.disposed) {
      throw Error('Open a trusted desktop workspace to browse the table definition.');
    }
    return require('./db/managed-ddl-table-data').openManagedDdlTableData(
      { origin, object, sourceKey, sourceLabel, assertCurrent },
      { withManagedSqlObjectSource, openReadOnlyTableData, openProfileTable: ({ check }) => {
        check();
        const sessionId = existingBinding(origin)?.id;
        const record = profileSessions.get(sessionId);
        const session = record?.db.getSessionState(sessionId);
        if (!isManagedConsole(origin) || !record || !session?.connected || session.outcomeUnknown || session.needsReconnect ||
            sourceKey !== `profile:${record.epoch}:${sessionId}:${session.connectionId}` ||
            sourceLabel !== record.profile.name) {
          throw Error('The table definition or its database profile changed. Resolve it again.');
        }
        return openMysqlData(record, { name: object.name, schema: object.schema, kind: 'table' }, undefined, { checkOpening: check });
      } });
  }

  async function applySessionMode(profileId, nextMode, action) {
    if (action === 'keep') {
      if (sources.has(profileId)) sources.record(profileId).db?.applySessionControl(nextMode, 'keep');
      return { state: 'retained' };
    }
    if (action === 'disconnect') {
      const result = await disconnectProfileSource(profileId, async risk => {
      const detail = [risk.inTransaction ? 'Uncommitted transactions will be rolled back.' : '',
        risk.outcomeUnknown ? 'An interrupted write has an uncertain outcome.' : '',
        risk.editorCount ? `${risk.editorCount} linked editors will lose their current sessions.` : '',
        risk.hasDraft ? 'Changes in data tabs that are not submitted will be lost.' : '']
        .filter(Boolean).join(' ');
      const answer = await vscode.window.showWarningMessage('Disconnect these data source sessions?',
        { modal: true, detail }, 'Disconnect Sessions');
        return answer === 'Disconnect Sessions';
      });
      if (result.state === 'retained') throw connectionError('Session mode change was cancelled.');
      return result;
    }
    throw Error('Choose whether to keep or disconnect the current sessions.');
  }

  const api = {
    ...require('./db/authoring-facade').authoringFacade({state:Object.create(state,{running:{get:()=>frontSource().work}}),assertReady:assertExclusiveReady,pendingDraft:pendingTableDraft,isTrusted:()=>vscode.workspace.isTrusted,sessions:()=>editorSessions(state),updateStatus:()=>{watchWork(frontSource());updateStatus();},refresh:refreshAfterSchemaAttempt}),
    dispose:disposeDatabase,disconnectMysql:disconnect,applySessionMode,activityLog,writeOutput:line=>output.appendLine(line),
    openLiveConsole,
    /** The MySQL and MariaDB data sources by their id (db/mysql-sources.js). What asks `state`, and the calls below without an id, mean the one in front. */
    sources,
    /** The rows of Database Explorer for actions (db/live-row.js): address, ready, adapt and command. */
    liveRows,
    /** Close Session of a data tab: { state: 'closed' }, or 'retained' where its changes are kept. */
    async closeServiceTable(key, isAgreed = false) {
      const table = liveTables.sessions().find(item => item.key === key);
      if (table?.hasDraft || table?.state?.inTransaction && !isAgreed) {
        const lost = [table.state?.inTransaction && 'Uncommitted work will be rolled back.', table.hasDraft && 'Changes that are not submitted will be lost.'].filter(Boolean).join(' ');
        if (await vscode.window.showWarningMessage(lost, { modal: true }, 'Close Session') !== 'Close Session') return { state: 'retained' };
      }
      return liveTables.closeTable(key);
    },
    /** What the Services window has beside the sessions and their clients (db/services-window-vscode.js). */
    servicePort: {
      clientId: sqlClientId, log: () => results.databaseOutput.snapshot(), onDidChangeLog: listener => results.onOutput(listener),
      serverOf: sourceId => [...profileSessions.values()].find(own => own.profile?.id === sourceId && own.db?.server)?.db.server,
      clearLog(sessionIds) { results.databaseOutput.clear(sessionIds); results.sendDatabaseOutput(); },
      tables: () => liveTables.sessions().map(item => ({ ...item, resultId: results.tableRecord(item.key)?.id })), tableTransaction: (clientId, action) => liveTables.transaction(clientId, action),
      nameOf: document => consoleName(document), sourceOf: document => isQueryFile(document) ? consoleSourceId(document) : undefined, isBound: document => Boolean(existingBinding(document)),
      /** The consoles whose editor was closed. Their sessions live on, and an editor that is opened again goes on in them. */
      closedConsoles: () => [...bindings.values(), ...profileBindings.values()].filter(binding => binding.documentClosed && binding.uri).map(({ id, uri }) => ({ sessionId: id, uri })),
      showClient: target => results.showClient(target), onReveal(listener) { results.onReveal = listener; }, setMode: setSessionMode, endTransaction: endSessionTransaction, moveConsole, cancel: id => cancelBoundQuery(boundTo(id)),
    },
    /** The consoles and data tabs of a source, also of another engine: [{ id, db, kind, name, connected, connectionId, inTransaction, outcomeUnknown, needsReconnect, busy, editors }]. */
    sourceSessions: sessionsOf, onDidChangeSourceSessions: sourceSessionEvents.event,
    /** `read(id)` is the tooltip of a data source row: how many connections it has (connection-profiles-vscode.js). */
    attachSourceTooltips(read) { schemaTree.connectionsOf = read; schemaTree.refresh(); },
    attachToldFailures(told) { toldFailures = told; },
    toldFailures: () => toldFailures,
    activeConnectionProfile:()=>state.profile?structuredClone(state.profile):null,
    activeSessionMode:()=>state.mysql?{ mode:state.db.getSessionControl(),
      pending:state.db.getPendingSessionControl() }:null,
    setProjectSourceRoots(provider) { project.setSourceRoots(provider); },
    // Settings › File Colors: the main or test source roots and the changes of the Project tree.
    projectSourceRootPaths: kind => project.scopedSourceRoots(kind), onProjectTreeChange: project.onDidChangeTreeData,
    // A query console in application storage, or a SQL file attached to a saved data source: its data source and, while its
    // session is connected, the current database; otherwise the database the data source opens.
    describeEditorFile(uri) {
      let kind, profileId, label;
      try { profileId = managedConsoles.inspectFile(uri).profileId; kind = 'console'; } catch { /* not a query console */ }
      const route = !kind && fileProfiles.get(uri);
      if (route) { kind = 'query'; profileId = route.id; label = route.label; }
      if (!kind) return undefined;
      const binding = profileBindings.get(uri.toString()), record = binding && profileSessions.get(binding.id);
      let database;
      try {
        const session = record && record.epoch === binding.epoch ? consoleDatabase(binding.id).getSessionState(binding.id) : null;
        if (session?.connected) database = session.database;
      } catch { /* the session closed */ }
      return { kind, profileId, label: label || record?.label, fileName: uri.path.slice(uri.path.lastIndexOf('/') + 1),
        database: database || record?.profile?.database || '' };
    },
    /** Whether a data source is still among the saved ones: a console and a SQL file go on naming theirs once it was removed. */
    isSavedSource: id => consoleConnector?.available(id) ?? true,
    /** A saved data source was changed or removed; `ids` are those there are now. A console without a connection was checked with what is known of its source, which may be another server now. */
    sourcesChanged(ids) {
      if (state.disposed) return;
      // Nobody can read what was kept of a source that was removed.
      if (ids) { const saved = new Set(ids); for (const id of keptSources) if (!saved.has(id)) void contents?.forget(id); keptSources = saved; }
      if (vscode.workspace.textDocuments.some(document => document.languageId === 'sql' && isQueryFile(document) && !catalogSession(document))) profileSessionEvents.fire();
    },
    onEditorFilesChange(listener) { editorFilesChanged = listener; },
    /** The name the editor tab of a console shows, as Output and the transaction lines say it. */
    nameConsoles(name) { nameConsole = name; },
    /** The open tables for the names of their tabs. `name` answers that of one table. */
    frontTable: () => results.frontTable(),
    tableTabs: { closeOf: (sourceId, schemas) => results.closeTablesOf(sourceId, schemas), list: () => results.tableObjects(), title: (id, text) => results.titleTable(id, text), use: name => { results.nameTableTab = name; } },
    setProjectImportedProjects(provider) { project.setImportedProjects(provider); },
    setProjectSpecialFilesProvider(provider) { project.setSpecialFilesProvider(provider); },
    projectTree: () => projectTree,
    setProjectJavaScratchSource(source) { project.setJavaScratchSource(source); },
    refreshProjectTree() { project.refresh(); },
    /** Whether a file has an override of its file type, and a call when the overrides change, for DataGrip's Files window. */
    fileTypeOverridden: file => fileTypes.overridden(file),
    onFileTypesChange(listener) { fileTypesChanged = listener; },
    attachSavedConnectionTree(tree) { schemaTree.attachConnectionTree(tree); },
    attachJdbcSource(source) { schemaTree.attachJdbcSource(source); },
    attachSqliteSource(source) { schemaTree.attachSqliteSource(source); },
    attachDdlSource(source) { schemaTree.attachDdlSource(source); },
    /** `addressOf(row)`: the address of the definition of a row while that has changes that were not submitted. Its name gets the colour of the tab then. */
    attachRowAddress(addressOf) { schemaTree.addressOf = addressOf; },
    /** Virtual foreign keys, columns and views (db/virtual-objects-vscode.js), for Database Explorer and Related Rows. */
    attachVirtualObjects(objects) { schemaTree.attachVirtualObjects(objects); liveGrid.attachVirtualObjects(objects); },
    attachDuckDbSource(source) { schemaTree.attachDuckDbSource(source); },
    attachWorkspaceDataSource(source) { schemaTree.attachWorkspaceSource(source); },
    attachWorkspaceQueryRunner(runner) { workspaceQueryRunner = runner; },
    attachRowExport(run, copy) { exportRows = run; copyRows = copy; },
    /** `open(sourceId, text)` opens a new query console with a text, for Copy Query to Console of a grid. */
    attachQueryConsole(open) { results.queryConsole = open; },
    attachSqlServerSource(source) { schemaTree.attachSqlServerSource(source); },
    attachOracleSource(source) { schemaTree.attachOracleSource(source); },
    attachH2Source(source) { schemaTree.attachH2Source(source); },
    attachHSQLDBSource(source) { schemaTree.attachHSQLDBSource(source); },
    attachDerbySource(source) { schemaTree.attachDerbySource(source); },
    attachCockroachSource(source) { schemaTree.attachCockroachSource(source); },
    attachFirebirdSource(source) { schemaTree.attachFirebirdSource(source); },
    attachClickHouseSource(source) { schemaTree.attachClickHouseSource(source); },
    attachDynamoDbLocalSource(source) { schemaTree.attachDynamoDbLocalSource(source); },
    /** Connects the query console of a saved data source: `connect(uri)`, asking for a password when it must. */
    attachConsoleConnector(connector) { consoleConnector = connector; updateStatus(); },
    attachDynamoDbLocalQueryRunner(runner) { dynamoDbLocalQueryRunner = runner; },
    attachSchemaCatalog(catalog) { schemaTree.attachSchemaCatalog(catalog); context.subscriptions.push(catalog.onDidChange(() => updateStatus())); },
    refreshDatabaseExplorer() { schemaTree.refresh(); },
    explorerViewOptions: { ...explorerOptions, onDidChange: explorerOptionEvents.event },
    selectedDatabaseProfileId() {
      const node = databaseTreeView?.visible && databaseTreeView.activeItem;
      return node?.kind === 'profile' ? node.profileId : undefined;
    },
    selectedDatabaseProfileItem() {
      const node = databaseTreeView?.visible && databaseTreeView.activeItem;
      return node?.kind === 'profile' ? node : undefined;
    },
    selectedDatabaseExplorerItem() {
      return databaseTreeView?.visible ? databaseTreeView.activeItem : undefined;
    },
    isDatabaseExplorerRowAway: () => schemaTree.isRowAway?.() === true,
    selectedDatabaseExplorerItems() {
      if (!databaseTreeView?.visible) return [];
      return databaseTreeView.selection?.length ? [...databaseTreeView.selection] :
        databaseTreeView.activeItem ? [databaseTreeView.activeItem] : [];
    },
    databaseExplorerChildren: row => schemaTree.getChildren(row),
    onDidChangeDatabaseExplorer: listener => schemaTree.onDidChangeTreeData(() => listener()),
    sourcePlaces,
    /** The data source of a console: a dedicated console of a saved source or a console file of a source; else undefined. */
    /** The SQL files attached to a data source, as [file address, data source id] (docs/desktop-04240-attached-file-colors.md). */
    attachedSqlFiles: () => fileProfiles.attached(),
    /** The console files of a data source in application storage, with those in its folders (Find Usages, docs/desktop-04580-sql-find-usages.md). */
    async consoleFilesOf(profileId) {
      const found = [], walk = async (directory, depth) => {
        for (const entry of await managedConsoles.listDirectory(directory, profileId).catch(() => [])) {
          if (found.length >= 500) return;
          if (entry.directory) { if (depth < 8) await walk(entry.path, depth + 1); } else found.push(entry.path);
        }
      };
      await walk(managedConsoles.profileDirectory(profileId), 0);
      return found;
    },
    consoleSourceOf(uri) {
      if (uri?.scheme === 'rocketbrain-profile-sql') return /^\/([a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12})\//iu.exec(uri.path || '')?.[1];
      if (uri?.scheme !== 'file') return undefined;
      try { return managedConsoles.inspectFile(uri).profileId; } catch { return undefined; }
    },
    onDidChangeDatabaseTreeSelection: databaseTreeSelectionEvents.event,
    sendDocumentationSize: fontSize => results.sendDocumentationOptions({ fontSize }),
    isDatabaseExplorerVisible: () => databaseTreeView?.visible === true,
    onDidShowDatabaseExplorer: listener => databaseTreeView?.onDidChangeVisibility?.(({ visible }) => { if (visible) listener(); }),
    async revealDatabaseTreeItem(item, { focus = true } = {}) {
      if (!databaseTreeView?.visible || !vscode.workspace.isTrusted) return false;
      await databaseTreeView.reveal(item, { select: true, focus });
      return true;
    },
    async publishJdbcResult({ sql, source, report, editor }) {
      if (!vscode.workspace.isTrusted || state.disposed) throw Error('Open a trusted workspace to show JDBC results.');
      const result = jdbcResult(report);
      const queryEditor = editor && { uri: editor.document.uri.toString(), viewColumn: editor.viewColumn };
      const id = results.begin(sql, source + ' · read only', { readOnly: true, queryEditor });
      results.finish(id, result);
      await results.show();
      return id;
    },
    openLiveTable: input => liveTables.open(input),
    ...(desktop && { openReadOnlyTableData, async openJdbcTableData({ key, table, sql, source, load, kind }) {
      return openReadOnlyTableData({ key, table, sql, source, kind, async load() {
        const report = await load();
        if (!vscode.workspace.isTrusted || state.disposed) throw Error('The JDBC table data source is no longer available.');
        return jdbcResult(report);
      } });
    } }),
    openProfileConsole,sqlDrafts,
    profileSessionList, revealProfileSession, inspectProfileSessionCatalog, closeProfileSession, disconnectProfileSource,
    managedConsoleSession, releaseManagedConsoleFile,
    captureDatabaseTreeTarget, captureSqlConsoleOrigin,
    // Runs SQL that a command made for this editor, with the editor's own session.
    runSqlText: (document, sql) => runSql(sql, document, { userQuery: true }),
    canRunSql: document => Boolean(sqlActionContext(document)?.run),
    // The catalog that a console sees now. Its key changes with the session, the schema and its objects, not with running queries,
    // and the read uses the metadata connection, so it never makes the console busy.
    profileCatalog: {
      analysisKey: document => mysqlAnalysis(document)?.key,
      key(document) {
        const binding = isProfileConsole(document) ? existingBinding(document) : undefined;
        if (!vscode.workspace.isTrusted) return undefined;
        if (!binding || !profileSessions.has(binding.id)) return sourceCatalogKey(document);
        const { connected, connectionId, database, schemaRevision, needsReconnect } = consoleDatabase(binding.id).getSessionState(binding.id);
        return connected && database && !needsReconnect ? JSON.stringify([binding.id, connectionId, database, schemaRevision, schemaVersion(profileSessions.get(binding.id))]) : sourceCatalogKey(document);
      },
      // Of a very large schema the catalog has the columns of some tables only, and those of the tables `named`.
      async read(document, named) {
        const { db, database, place } = catalogSession(document) ?? {}, started = contents?.begin();
        if (!db) return sourceCatalog(document, named);
        const shared = mysqlAnalysis(document);
        if (shared?.tree) {
          const waiting = mysqlConsoleChange.waiting(shared.tree, database);
          if (waiting) {
            await waiting;
            const current = mysqlAnalysis(document);
            if (current?.key !== shared.key || current.record !== shared.record) return;
          }
          const current = sources.forConsole(shared.tree, database);
          if (current) return current;
        }
        const id = consoleSourceId(document), level = id && sources.has(id) ? sources.wishOf(id, database) : undefined;
        let catalog = await db.metadata(database, { named, ...level !== undefined && { level } });
        keepContents(place, catalog, started);
        if (catalog.level === 1 && named?.length && db.objectsOf) catalog = withColumns(catalog, await db.objectsOf(named, database));
        return catalog;
      },
      /** The columns of tables that the catalog came without: a Map of the tables with their columns. */
      async columnsOf(document, names) {
        const { db, database } = catalogSession(document) ?? {};
        return db ? (db.objectsOf ?? db.columnsOf).call(db, names, database) : consoleConnector.columnsOf(consoleSourceId(document), names);
      },
      /** The names of the schemas of a console's data source, and what one of them holds. */
      async schemas(document) { const { db } = catalogSession(document) ?? {}; return (db ? await db.schemaNames?.() : await consoleConnector.schemaNames?.(consoleSourceId(document))) ?? []; },
      async schemaOf(document, name) { const { db } = catalogSession(document) ?? {}; const id = consoleSourceId(document); return db ? db.metadata(name, id && sources.has(id) ? { level: sources.wishOf(id, name) } : undefined) : consoleConnector.schemaOf(id, name); }
    },
    captureProfileSqlCopyCatalog: document => captureProfileSqlCatalog(document),
    captureProfileSqlTypeCatalog: document => captureProfileSqlCatalog(document, { typeCompletion: true }),
    captureManagedSqlResolveCatalog: (document, schema) => isManagedConsole(document)
      ? captureProfileSqlCatalog(document, { typeCompletion: true, requestedSchema: schema }) : undefined,
    withManagedSqlObjectSource,
    isManagedSql: isManagedConsole,
    /** A SQL file with a data source of its own, whose source isn't changing now. */
    isAttachedSql: document => isAttachedFile(document) && !fileProfiles.busy(document.uri),
    managedResolveMode,
    isProfileSql: document => isProfileConsole(document) || fileProfiles.busy(document?.uri),
    captureExplainTarget, connectConsole, chooseStatementToExplain, consoleSourceId,
    /** The dialect of a console whose engine is neither MySQL nor MariaDB. */
    liveConsoleDialect: document => document ? liveDialect(document) : undefined,
    changeSqlFileProfile, reserveSqlFileMove, onDidChangeSqlFileProfile: sqlFileProfileEvents.event, attachSqlFile, executeWithSchema,
    onDidChangeProfileSessions: profileSessionEvents.event,
    onDidChangeManagedSqlSource: managedSqlSourceEvents.event,
    hasProfileConsole: id => [...profileSessions.values()].some(item => item.profile.id === id),
    /** Another name of a data source: its open consoles go on under it. */
    nameProfileConsoles(id, name) {
      for (const item of profileSessions.values()) if (item.profile.id === id) Object.assign(item, { profile: { ...item.profile, name }, label: item.profile.database === undefined ? name : name + ' · ' + item.profile.database });
      updateStatus();
    },
    schema: () => structuredClone(state.schema),
    catalogSnapshot:()=>analysisMetadata()?structuredClone(analysisMetadata()):null,
    liveCatalogSnapshot:()=>state.mysql&&!state.offlineMetadata&&state.metadata?structuredClone(state.metadata):null,
    liveCatalogIdentity, revealDatabaseObject, routineArgumentTypes,
    openMysqlObjectData,
    /** Throws while a console of a data source has an open transaction that `statements`, which change objects of it, would wait for. */
    assertNoOpenWork,
    /**
     * Runs statements that change objects of a connected source and reads its schema again: of the one with `sourceId`, or without it of the one in
     * front. `assertSource` throws when the source is gone.
     */
    async runCatalogStatements({ statements, assertSource, signal, sourceId }) {
      const source = connectedRecord(sourceId);
      assertExclusiveReady(source);
      if (pendingTableDraft(source)) throw Error('Apply or discard pending table drafts before changing database objects.');
      if (source.connectedProfile?.writeProtection?.connectionReadOnly) throw Error('The selected data source is read only.');
      assertSource();
      const { db, epoch } = source, isCurrent = databaseGuard(db, epoch, source);
      assertNoOpenWork(source.id, statements);
      const guard = () => { assertSource(); if (!isCurrent()) throw Error('The selected connection changed.'); };
      startWork(source, 'schema-migration');
      let outcome;
      try { outcome = await runStatements(db, statements, { guard, signal }); }
      finally {
        endWork(source, 'schema-migration');
        if (outcome?.attempted) { bumpLiveVersion(source.id); await refreshAfterSchemaAttempt(db, epoch, {}, source); }
      }
      return outcome;
    },
    /** The data source a SQL editor runs on, and the schema its console is in while it is connected. Undefined for an editor without a data source of its own. */
    editorSource(uri) {
      const binding = profileBindings.get(uri?.toString()), record = binding && profileSessions.get(binding.id), profileId = consoleSourceId({ uri }) ?? record?.profile?.id;
      if (!profileId) return undefined;
      let session;
      try { session = record && record.epoch === binding.epoch ? consoleDatabase(binding.id).getSessionState(binding.id) : undefined; } catch { /* the session closed */ }
      return { profileId, ...session?.connected && session.database && { database: session.database } };
    },
    /**
     * What the windows about objects need of a MySQL or MariaDB console on its own connection, so that they work on the server of the console
     * whatever Database Explorer is connected to: `read(action)` gives a query on its metadata connection, and `run` changes objects with a
     * session of its own. Undefined for other editors, and when the console was not connected.
     */
    async consoleObjects(document, { connectedOnly = false, catalog } = {}) {
      if (!isQueryFile(document) || liveDialect(document) || lostSource(document)) return undefined;
      if (connectedOnly ? !catalogSession(document) : !await connectConsole(document)) return undefined;
      const binding = existingBinding(document), record = binding && profileSessions.get(binding.id);
      if (!record) return undefined;
      const { connectionId, database, schemaRevision } = record.db.getSessionState(binding.id);
      // A recent Explorer catalog can serve a console before it has a metadata
      // connection. Only its exact reader may supply definitions for that page.
      const readerOf = () => {
        if (!catalog || catalog.database !== database) return;
        if (record.db.isCurrentCatalog?.(catalog)) return record.db.documentationSession?.();
        const tree = mysqlAnalysis(document)?.tree;
        if (tree && sources.forConsole(tree, database) === catalog) return tree.db.documentationSession?.();
      };
      const reader = connectedOnly && readerOf();
      if (connectedOnly && !reader) return;
      const assertCurrent = () => {
        const now = profileSessions.get(binding.id) === record && existingBinding(document) === binding ? record.db.getSessionState(binding.id) : undefined;
        if (!vscode.workspace.isTrusted || state.disposed || !now?.connected || now.needsReconnect || now.connectionId !== connectionId ||
            now.database !== database || now.schemaRevision !== schemaRevision || reader && (!reader.current() || readerOf() !== reader)) {
          throw Error('The connection of this console changed. Choose the object again.');
        }
      };
      const query = async (sql, values) => {
        assertCurrent();
        const result = reader ? await reader.query(sql, values) : await record.db._metadataQuery(sql, values);
        assertCurrent();
        return result;
      };
      assertCurrent();
      return { id: record.profile.id, name: record.profile.name, database, readOnly: record.readOnly === true, assertCurrent,
        ...reader && { reader, login: JSON.stringify([record.profile.id, binding.id, record.epoch, connectionId, database, reader.login]) },
        read: action => sharedProfileCatalogRead(binding.id, `objects:${randomUUID()}`, () => action(query)),
        run: ({ statements, signal }) => withSession(binding.id, async (id, db) => {
          assertCurrent();
          const { inTransaction, outcomeUnknown } = db.getSessionState(id);
          if (inTransaction || outcomeUnknown) throw Error('Commit or roll back the transaction of this console before changing database objects.');
          assertNoOpenWork(record.profile.id, statements);
          const outcome = await runStatements(db, statements, { guard: assertCurrent, signal });
          if (outcome.attempted) bumpLiveVersion(record.profile.id);
          return outcome;
        }),
        lend: work => withSession(binding.id, (_, db) => { assertCurrent(); return work(db); }),
        openData: (object, options) => openMysqlData(record, object, undefined, options) };
    },
    /** The objects of a data source changed outside its consoles: they read their catalog again, so that they know the new names at once. */
    consoleObjectsChanged: bumpLiveVersion, sourceOptions, isReadOnlySource, startupFailed,
    /**
     * Lends the connection of a source to work on the rows of its tables, of the one with `sourceId` or of the one in front. After work that
     * `writes`, its schema is read again. Work that only reads waits for nothing.
     */
    async lendCatalogService(work, { assertSource, writes = false, sourceId }) {
      const source = connectedRecord(sourceId);
      assertSource();
      const { db, epoch } = source;
      if (!writes) return work(db);
      assertExclusiveReady(source);
      if (pendingTableDraft(source)) throw Error('Apply or discard pending table drafts before changing database objects.');
      if (source.connectedProfile?.writeProtection?.connectionReadOnly) throw Error('The selected data source is read only.');
      // No key of the source: a long transfer lets its consoles run and its schema be read.
      const key = 'data-transfer:' + (++sequence);
      activities.set(key, { db, sourceId: source.id }); state.running.add(key); updateStatus();
      try { return await work(db); }
      finally { state.running.delete(key); activities.delete(key); updateStatus(); await refreshAfterSchemaAttempt(db, epoch, {}, source); }
    },
    async applyCatalogCreate(request) {
      const { validateCreateSql } = require('./db/confirm-create'), source = connectedRecord(request?.sourceId);
      assertExclusiveReady(source);
      if (pendingTableDraft(source)) throw Error('Apply or discard pending table drafts before creating a database object.');
      if (typeof request?.assertSource !== 'function') throw Error('Select a current data source or schema in Database Explorer.');
      request.assertSource();
      const { schema, name, kind, sql, connectionEpoch, catalogConnection, profileId } = request;
      validateCreateSql(sql, { schema, name, kind });
      const identityNow = () => sources.identity(source.id), identity = identityNow();
      if (!identity || identity.database !== schema || identity.epoch !== connectionEpoch ||
          identity.connection !== catalogConnection || source.connectedProfile?.id !== profileId ||
          source.connectedProfile?.writeProtection?.connectionReadOnly) {
        throw Error('The selected data source changed or is read only. Select it again.');
      }
      const { db, epoch } = source, isCurrent = databaseGuard(db, epoch, source);
      const check = () => {
        request.assertSource();
        const current = identityNow();
        if (!isCurrent() || current?.connection !== catalogConnection || current.database !== schema ||
            source.connectedProfile?.id !== profileId || source.connectedProfile?.writeProtection?.connectionReadOnly) {
          throw Error('The selected connection changed. Open Create again.');
        }
      };
      let attempted = false, result, failure;
      const report = { state: 'rejected', object: { schema: kind === 'view' ? schema : undefined, name, kind },
        implicitCommit: true, metadataRefresh: { state: 'not-run' } };
      startWork(source, 'schema-migration');
      try {
        check();
        result = await db.createCatalogObject({ sql, schema, name, kind, guard: check });
        attempted = true;
      } catch (error) {
        failure = error;
        attempted = error.ddlAttempted === true;
      } finally {
        endWork(source, 'schema-migration');
        if (attempted && kind === 'view') await refreshAfterSchemaAttempt(db, epoch, report, source);
        else if (attempted) schemaTree.refresh();
      }
      if (failure) throw failure;
      report.warningCount = result.warningCount;
      report.verified = result.verified === true && (kind !== 'view' ||
        report.metadataRefresh.state === 'refreshed' &&
          source.schema.some(object => object.name === name && object.kind === 'view'));
      report.state = report.verified ? 'applied' : 'unknown';
      return report;
    },
    setCatalogReveal(reveal) { if (desktop) revealCatalogObject = reveal; },
    setResultObjectDefinition(resolve, openTable) { if (desktop) { resolveResultObjectDefinition = resolve; openTableDefinition = openTable; } },
    refreshObjects: ({ names } = {}) => {
      if (!names) throw Error('Select tables or views to refresh.');
      return refreshLiveObjects(names);
    },
    refreshIncremental: () => refreshLiveObjects(),
    cachedMetadata: {
      list: metadataCache.list, capture: captureOfflineMetadata, open: openOfflineMetadata,
      close: closeOfflineMetadata, remove: removeOfflineMetadata
    },
    nativeDumps,
    queryDemo: sql => state.mysql || !sampleData ? Promise.reject(new Error('Demo checks require the demo connection.')) : state.db.query(sql),
    source: () => state.label, results: () => structuredClone(results.history), connectMysql,
    sqlActionContext, resultActionContext: () => results.actionContext(),
    exportResult: (id, format, destination) => results.exportSnapshot(id, format, destination), resultSnapshots, gridReviewRecovery,
    dataExtractors,
    analyzeResult: (id, options) => results.analyzeSnapshot(id, options),
    mapResult: (id, column, revision) => structuredClone(results.mapSnapshot(id, column, revision)),
    compareDatasets: (targetId, sourceId, mapping) => results.compareDatasets(targetId,sourceId,mapping),
    stageDatasetComparison: (id, input) => results.stageDatasetComparison(id,input),
    datasetWorkflows: datasetWorkflowActions,
    savedResultLayout: id => results.savedLayout(id),
    saveResultLayout: (id, modelId, columns) => results.saveLayout(id, modelId, columns),
    inspectRelatedRows, openRelatedRows, returnToRelatedSource,
    onDidChangeDatabase: connectionEvents.event,
    onDidCompleteUserSql: completedUserSql.event,
    /**
     * Lends the connection of a source, of the one with `sourceId` or of the one in front. `write` tells of something that runs on the server, true
     * where it may change it: that goes alone. Without it the catalog is only read, on the metadata session, where one question waits for the other.
     * Consoles and other data sources need not wait for that.
     */
    async withDatabaseAdmin(action,{write,sourceId}={}){
      if(typeof action!=='function')throw Error('Choose a database catalog or privilege operation.');
      const source=connectedRecord(sourceId),{db,epoch}=source,guard=databaseGuard(db,epoch,source);
      if(write===undefined){assertMysql(source);return action({db,epoch,guard});}
      assertExclusiveReady(source);
      const protection = db.getSessionState().writeProtection;
      if (write && protection) {
        throw Error(protection.connectionReadOnly ? 'This connection profile is locked to read-only mode.'
          : 'Database-wide writes are unavailable while this profile protects tables.');
      }
      if(write&&(pendingTableDraft(source)||editorSessions(source).some(isUnsettled)))throw Error('Resolve console transactions and drafts before changing a database privilege.');
      const key='database-admin';
      startWork(source,key);
      try{return await action({db,epoch,guard});}finally{endWork(source,key);}
    },
    async withTableTransfer(action,{settling=false}={}){
      const key='table-transfer';
      if(typeof action!=='function')throw Error('Choose a table copy operation.');
      if(settling){
        if(!transferLease||transferLease.busy||state.db!==transferLease.db||state.epoch!==transferLease.epoch||
            !state.mysql||state.disposed||!vscode.workspace.isTrusted)throw Error('The pending table copy is no longer available.');
      }else{
        const source=frontSource();
        assertExclusiveReady(source);
        if(pendingTableDraft(source)||editorSessions(source).some(isUnsettled))throw Error('Resolve console transactions and drafts before copying a table.');
        transferLease={source,db:source.db,epoch:source.epoch,busy:false};
        startWork(source,key);
      }
      const lease=transferLease;
      lease.busy=true;
      const releasePending=()=>{
        if(transferLease!==lease)return;
        transferLease=undefined;
        endWork(lease.source,key);
      };
      const guard=()=>transferLease===lease&&databaseGuard(lease.db,lease.epoch,lease.source)()&&!pendingTableDraft(lease);
      let result;
      try{
        result=await action({db:lease.db,epoch:lease.epoch,guard,releasePending});
        return result;
      }finally{
        lease.busy=false;
        if((!settling||result)&&result?.state!=='awaiting-commit')releasePending();
      }
    },
    async withExclusiveSchemaWork(action){
      reconcileStreamTransactions();
      if(typeof action!=='function'||!vscode.workspace.isTrusted||state.disposed||state.switching)throw new Error('Use a trusted open workspace for coordinated schema work.');
      if(isWorking()||state.connecting.size)throw new Error('Finish the current database operation before coordinated schema work.');
      if(state.mysql&&[...bindings.values()].some(binding=>{const session=state.db.getSessionState(binding.id);return session?.inTransaction||session?.outcomeUnknown||session?.needsReconnect;}))throw new Error('Resolve active or uncertain console transactions before coordinated schema work.');
      const {db,epoch}=state,key='schema-migration';state.running.add(key);updateStatus();let report;
      const guard=()=>vscode.workspace.isTrusted&&!state.disposed&&!state.switching&&state.db===db&&state.epoch===epoch;
      try{return report=await action({guard});}finally{state.running.delete(key);updateStatus();if(state.mysql&&guard())await refreshAfterSchemaAttempt(db,epoch);}
    },
    async listSchemaPrograms(){
      assertExclusiveReady();const source=frontSource(),{db,epoch}=source,key='schema-program-analysis';startWork(source,key);
      try{const programs=await db.listSchemaPrograms();if(!databaseGuard(db,epoch)())throw new Error('The database changed while listing stored programs. Inspect again.');return{programs,connectionEpoch:epoch};}finally{endWork(source,key);}
    },
    async analyzeSchemaPrograms(request={}){
      assertExclusiveReady();const source=frontSource(),{db,epoch}=source;if(request.connectionEpoch!==undefined&&request.connectionEpoch!==epoch)throw new Error('The procedure selection belongs to an older connection. Inspect again.');
      const key='schema-program-analysis';startWork(source,key);
      try{const input=structuredClone({routines:request.routines,...(request.inputs!==undefined?{inputs:request.inputs}:{}),...(request.sessionVariables!==undefined?{sessionVariables:request.sessionVariables}:{})});const report=await db.analyzeSchemaPrograms(input);if(!databaseGuard(db,epoch)())throw new Error('The database changed during stored-program analysis. Inspect again.');return{...report,connectionEpoch:epoch};}finally{endWork(source,key);}
    },
    /** Evaluate Expression… of a console: the first 50 rows of a query. */
    evaluateInConsole: (document, sql) => withEvaluation(document, sql, read => read(sql, 50)),
    /** The number of all rows of that query, counted by the data source as Count Rows does. Output says "completed in 3 ms" for it. */
    async countInConsole(document, sql) {
      const answer = await withEvaluation(document, sql, (read, db) => read((db.countRowsSql ? db.countRowsSql(sql) : require('./db/count-rows-sql').countRowsSql(sql))
        ?? `SELECT COUNT(*) FROM (${sql}) t`, 1, ({ durationMs, state }) => ({ durationMs, state })));
      const count = Number(answer?.rows?.[0]?.[0] ?? NaN);
      if (!Number.isSafeInteger(count) || count < 0) throw Error('The server did not return a row count.');
      return count;
    },
    async explainQueryPlan(sql, { cancellation, beforeDispatch, format, sourceDocument, target, operationsTree } = {}) {
      if (target?.kind === 'profile') {
        if (!sourceDocument) throw Error('The dedicated plan source is missing. Select the query again.');
        const current = () => {
          if (cancellation?.isCancellationRequested) throw Error('Visual EXPLAIN was cancelled.');
          if (!sameExplainTarget(target, captureExplainTarget(sourceDocument))) {
            throw Error('The dedicated profile connection changed. Explain the query again.');
          }
          beforeDispatch?.();
        };
        current();
        return withSession(target.sessionId, async (id, db) => {
          if (profileSessions.get(id)?.db !== db) throw Error('The dedicated profile connection changed. Explain the query again.');
          if (!(db instanceof MysqlService) && target.database !== profileSessions.get(id)?.profile.database && profileSessions.get(id)?.dialect !== 'sqlite') {
            throw Error('Visual EXPLAIN for a non-introspected console schema is not available yet.');
          }
          current();
          const plan = await db.explainQueryPlan(sql, { format, assertCurrent: current, cancellation, sessionId: id, expectedConnectionId: target.connectionId,
            expectedDatabase: target.database, expectedSchemaRevision: target.schemaRevision, operationsTree });
          current();
          return plan;
        });
      }
      if (sourceDocument && isProfileConsole(sourceDocument)) {
        throw Error('The dedicated profile target is missing. Explain the query again.');
      }
      assertExclusiveReady();
      const source = frontSource(), { db, epoch } = source, key = 'visual-explain';
      const assertCurrent = () => {
        if (cancellation?.isCancellationRequested) throw Error('Visual EXPLAIN was cancelled.');
        if (!databaseGuard(db, epoch)()) throw Error('The database connection changed. Explain the query again.');
      };
      assertCurrent();
      startWork(source, key);
      try {
        const plan = await db.explainQueryPlan(sql, { format, assertCurrent: () => { assertCurrent(); beforeDispatch?.(); } });
        assertCurrent();
        return plan;
      } finally { endWork(source, key); }
    },
    async explainGroundedQuery(scope, proposal, fingerprint, { signal, current } = {}) {
      assertExclusiveReady();
      const source = frontSource(), { db, epoch } = source, key = 'visual-explain';
      const guard = () => databaseGuard(db, epoch)() && (current?.() ?? true);
      startWork(source, key);
      try { return await db.explainGroundedQuery(scope, proposal, fingerprint, { guard, signal }); }
      finally { endWork(source, key); }
    },
    async measureQueryPlan(sql, { confirmed, cancellation, beforeDispatch, sourceDocument, target } = {}) {
      if (confirmed !== true) throw Error('Approve execution of the selected read-only SQL before measuring it.');
      if (target?.kind === 'profile') {
        if (!sourceDocument) throw Error('The dedicated measurement source is missing. Select the query again.');
        const current = () => {
          if (cancellation?.isCancellationRequested) throw Error('The query measurement was cancelled.');
          if (!sameExplainTarget(target, captureExplainTarget(sourceDocument))) {
            throw Error('The dedicated profile connection changed. Review the query again.');
          }
          beforeDispatch?.();
        };
        current();
        return withSession(target.sessionId, async (id, db) => {
          if (profileSessions.get(id)?.db !== db) throw Error('The dedicated profile connection changed. Review the query again.');
          if (!(db instanceof MysqlService) && target.database !== profileSessions.get(id)?.profile.database) {
            throw Error('Measured plans for a non-introspected console schema are not available yet.');
          }
          current();
          const plan = await db.measureQueryPlan(sql, { assertCurrent: current, cancellation, confirmed, sessionId: id, expectedConnectionId: target.connectionId,
            expectedDatabase: target.database, expectedSchemaRevision: target.schemaRevision, operationsTree: true });
          current();
          return plan;
        });
      }
      if (sourceDocument && isProfileConsole(sourceDocument)) {
        throw Error('The dedicated profile target is missing. Review the query again.');
      }
      assertExclusiveReady();
      const source = frontSource(), { db, epoch } = source, key = 'visual-explain';
      const assertCurrent = () => {
        if (cancellation?.isCancellationRequested) throw Error('The query measurement was cancelled.');
        if (!databaseGuard(db, epoch)()) throw Error('The database connection changed. Review the query again.');
        beforeDispatch?.();
      };
      startWork(source, key);
      try {
        const plan = await db.measureQueryPlan(sql, { assertCurrent, cancellation });
        assertCurrent();
        return plan;
      } finally { endWork(source, key); }
    },
    async databaseCatalog() {
      if(exclusiveDatabaseWork())throw new Error('Finish the schema operation or pending import transaction before reading database metadata.');
      if (!state.mysql || state.disposed) throw new Error('Connect to MySQL or MariaDB before comparing JPA mappings.');
      if (!vscode.workspace.isTrusted) throw new Error('Trust the workspace before reading database metadata.');
      const { db, epoch } = state;
      const catalog = await db.metadata();
      if (state.db !== db || state.epoch !== epoch || state.disposed) throw new Error('The database changed during metadata inspection. Compare again.');
      return catalog;
    },
    relationshipTargetCatalog: request => inspectRelationshipCatalog(request, 'relationshipTargetCatalog'),
    relationshipJoinCatalog: request => inspectRelationshipCatalog(request, 'relationshipJoinCatalog'),
    crossLogicalEndpoint: request => inspectRelationshipCatalog(request, 'crossLogicalEndpoint'),
    inspectCrossLogical: request => inspectRelationshipCatalog(request, 'inspectCrossLogical'),
    joinCompletionCatalog: request => inspectRelationshipCatalog(request, 'joinCompletionCatalog'),
    joinLogicalRelationships(catalog) {
      if (!state.mysql || state.offlineMetadata || !vscode.workspace.isTrusted || catalog?.database !== state.profile?.database) return [];
      const records = savedLogicalRelationships(catalog.database);
      return records?.length ? logicalEdges(catalog, records) : [];
    },
    sessionState() {
      const binding = existingBinding();
      return binding && (state.mysql || profileSessions.has(binding.id)) ? consoleDatabase(binding.id).getSessionState(binding.id) : null;
    },
    sessions: consoleSessions,
    serviceClients, serviceConnections, defaultServiceSession: () => defaultServiceSession(), introspectionSession: () => introspectionSession(),
    async inspectConsoleIsolation(document = currentDocument()) {
      if (!state.mysql && !isProfileConsole(document)) throw new Error('Connect to MySQL or MariaDB before choosing an isolation level.');
      if (!document || document.isClosed || document.languageId !== 'sql') throw new Error('Open a SQL editor first.');
      const binding = await bindInteractive(document);
      assertBinding(document, binding);
      return withSession(binding.id, async (id, db) => ({
        ...await db.getTransactionIsolation({ sessionId: id }), connectionEpoch: binding.epoch
      }));
    },
    async setConsoleIsolation(document, level, observed, selection = 'explicit') {
      const binding = document && existingBinding(document);
      if (!binding || document.isClosed || document.languageId !== 'sql' || binding.id !== observed?.id || binding.epoch !== observed?.connectionEpoch) {
        throw new Error('This SQL console changed. Open the isolation picker again.');
      }
      assertBinding(document, binding);
      return withSession(binding.id, async (id, db) => {
        const beforeChange = () => {
          if (document.isClosed || !vscode.workspace.isTrusted) throw new Error('This SQL console is unavailable. Open the isolation picker again.');
          assertBinding(document, binding);
          if (pendingTableDraft({ db })) throw new Error('Apply or discard pending table drafts before changing transaction isolation.');
        };
        beforeChange();
        const next = await db.setTransactionIsolation(level, {
          sessionId: id, expectedConnectionId: observed.connectionId,
          expectedIsolation: observed.transactionIsolation, beforeChange, selection
        });
        return { ...next, connectionEpoch: binding.epoch };
      });
    },
    selectedSql,
    savedQueryTarget,
    async querySqlNotebook(sql, { connectionEpoch, signal, assertSource } = {}) {
      const { db, epoch } = state;
      const check = () => {
        if (signal?.aborted) throw Error('SQL notebook execution was cancelled.');
        if (connectionEpoch !== epoch || !databaseGuard(db, epoch)()) {
          throw Error('The active database changed. Run the notebook cell again.');
        }
        assertSource?.();
      };
      const id = 'notebook-' + (++sequence);
      return withSession(id, async () => {
        check();
        const cancel = () => { void db.cancel(id).catch(() => {}); };
        try {
          await db.openSession(id, { readOnly:true });
          signal?.addEventListener('abort', cancel, { once:true });
          check();
          const result = await db.query(sql, { sessionId:id, maxRows:128, timeoutMs:5000 });
          check();
          return result;
        } finally {
          signal?.removeEventListener('abort', cancel);
          await db.closeSession(id);
        }
      }, db);
    },
    async openSavedQuery(sql, destination, { beforeRun } = {}) {
      if (!vscode.workspace.isTrusted || state.disposed || state.switching) throw new Error('Open a trusted workspace before using saved queries.');
      if (destination && destination.connectionEpoch !== state.epoch) throw new Error('The active database changed. Choose the saved query destination again.');
      const document = await vscode.workspace.openTextDocument({ language: 'sql', content: sql });
      await vscode.window.showTextDocument(document, { preview: false });
      if (!destination) return { documentUri: document.uri.toString() };
      if (!vscode.workspace.isTrusted || document.isClosed || document.getText() !== sql) throw new Error('The saved SQL changed or the workspace is unavailable.');
      const resultId = await runSql(sql, document, { connectionEpoch:destination.connectionEpoch, connectionKey:destination.key,
        saved:true,beforeRun });
      return { documentUri: document.uri.toString(), resultId };
    },
    tableAction: (id, message) => tableEditor.handle(id, message),
    async describeSqlScript(sql,{document=currentDocument(),inspectParameters=false}={}) {
      if(!state.mysql)throw new Error('Connect to MySQL or MariaDB before running a SQL script.');
      const binding=await bind(document);assertBinding(document,binding);
      return withSession(binding.id, async (id, db) => {
        const described = await db.describeScript(sql, { sessionId: id, inspectParameters });
        assertBinding(document, binding);
        const scope = described.parameterAccountScope && state.tableLayoutConnection;
        const parameterScope = scope ? require('./db/sql-script').digest(JSON.stringify([
          state.tableLayoutConnection, described.parameterAccountScope
        ])) : undefined;
        return { ...described, connectionEpoch: binding.epoch, documentUri: document.uri.toString(),
          ...(parameterScope && { parameterScope }) };
      });
    },
    async previewSqlScript(sql,{document=currentDocument(),parameters,connectionEpoch,maxRows,timeoutMs,totalTimeoutMs,presetContext}={}) {
      if(!state.mysql||connectionEpoch!==undefined&&connectionEpoch!==state.epoch)throw new Error('The database connection changed. Prepare the script again.');
      const binding=await bind(document);assertBinding(document,binding);
      return withSession(binding.id,async(id,db)=>({...await db.previewScript(sql,{sessionId:id,parameters,maxRows,timeoutMs,totalTimeoutMs,presetContext}),connectionEpoch:state.epoch,documentUri:document.uri.toString()}));
    },
    async runSqlScript(request) {
      if(fileProfiles.get(request.documentUri)||fileProfiles.busy(request.documentUri))throw Error('Use the active database SQL editor to run this reviewed script.');
      if(!state.mysql||request.connectionEpoch!==state.epoch)throw new Error('The database connection changed. Preview the script again.');
      const binding=bindings.get(request.documentUri);
      if(!binding||binding.id!==request.sessionId||!isBound(binding))throw new Error('The SQL console changed. Preview the script again.');
      const source = sources.front(), epoch = source?.epoch;
      const report=await withSession(binding.id,(_,db)=>db.runScript({reviewId:request.reviewId,
        allowImplicitCommit:request.allowImplicitCommit===true,allowUnboundedDml:request.allowUnboundedDml===true,
        allowTransactionCommit:request.allowTransactionCommit===true,
        cancellation:request.cancellation}));
      // As after such a statement of its own. A called routine may hold one.
      const changed = report.statements.filter(statement => (statement.ddl || statement.first === 'CALL') && statement.status !== 'not-run');
      if (changed.length) {
        bumpLiveVersion(source?.id); profileSessionEvents.fire();
        if (source?.db && source.epoch === epoch && !state.disposed) {
          for (const { ddl, status, stateBefore, sql } of changed) if (ddl && status === 'completed') {
            void mysqlConsoleChange(source, source.tableLayoutConnection, stateBefore?.database ?? source.database, sql)?.();
          }
        }
      }
      return report;
    },
    discardSqlScript(reviewId, connectionEpoch) {
      return state.mysql && state.epoch === connectionEpoch ? state.db.discardScript(reviewId) : false;
    },
    async captureSchemaSnapshot(options={}) {
      if(!vscode.workspace.isTrusted||!state.mysql||state.disposed||state.switching)throw new Error('Connect to MySQL or MariaDB in a trusted workspace first.');
      assertFrontPlace();
      if(isBusy(frontSource()))throw new Error('Finish running database operations before capturing a schema snapshot.');
      const source=frontSource(),{db,epoch}=source,key='schema-snapshot';startWork(source,key);
      try {
        const snapshot = await require('./db/schema-diff').captureSchema(db, options);
        if (options.includeStored === true) {
          snapshot.ddlPrograms = await require('./db/schema-ddl-programs').captureDdlPrograms(
            (sql, values) => db._metadataQuery(sql, values), snapshot);
        }
        if (state.disposed || db !== state.db || epoch !== state.epoch) throw new Error('The database changed while capturing the schema. Capture again.');
        return snapshot;
      } finally { endWork(source, key); }
    },
    async previewSchemaMigration(request) {
      if(!vscode.workspace.isTrusted||!state.mysql||state.disposed||state.switching)throw new Error('Connect to MySQL or MariaDB in a trusted workspace first.');
      assertFrontPlace();
      if(isBusy(frontSource()))throw new Error('Finish running database operations before reviewing a schema application.');
      const source=frontSource(),{db,epoch}=source,key='schema-migration';startWork(source,key);
      try{
        const prepared=await db.previewSchemaMigration(request);
        if(state.disposed||db!==state.db||epoch!==state.epoch||!vscode.workspace.isTrusted){await db.discardSchemaMigration(prepared.reviewId);throw new Error('The database changed while preparing the schema application. Compare again.');}
        while(schemaMigrations.size>=16){const [id,value]=schemaMigrations.entries().next().value;schemaMigrations.delete(id);await value.db.discardSchemaMigration(id);}
        schemaMigrations.set(prepared.reviewId,{db,epoch,expiresAt:prepared.expiresAt});return {...prepared,connectionEpoch:epoch};
      }finally{endWork(source,key);}
    },
    async applySchemaMigration(request) {
      const saved=schemaMigrations.get(request.reviewId);
      if(!saved||saved.db!==state.db||saved.epoch!==state.epoch||request.connectionEpoch!==state.epoch||!vscode.workspace.isTrusted||!state.mysql||state.disposed||state.switching)throw new Error('The database or schema review changed. Prepare the migration again.');
      if(request.allowImplicitCommit!==true)throw new Error('Review the SQL and acknowledge possible implicit commits before applying it.');
      assertFrontPlace();
      if(isBusy(frontSource()))throw new Error('Finish running database operations before applying the reviewed schema.');
      const source=frontSource(),{db,epoch}=source,key='schema-migration';startWork(source,key);schemaMigrations.delete(request.reviewId);
      let report;
      try{return report=await db.applySchemaMigration({reviewId:request.reviewId,allowImplicitCommit:true,cancellation:request.cancellation,guard:()=>vscode.workspace.isTrusted&&!state.disposed&&!state.switching&&db===state.db&&epoch===state.epoch});}
      finally{
        endWork(source,key);
        await refreshAfterSchemaAttempt(db,epoch,report);
      }
    },
    async discardSchemaMigration(reviewId) {const saved=schemaMigrations.get(reviewId);schemaMigrations.delete(reviewId);if(saved)await saved.db.discardSchemaMigration(reviewId);},
    async previewSchemaRebuild(request){
      assertExclusiveReady();const source=frontSource(),{db,epoch}=source,key='schema-migration';startWork(source,key);
      try{const review=await db.previewSchemaRebuild(request);if(!databaseGuard(db,epoch)()){await db.discardSchemaRebuild(review.reviewId);throw new Error('The connection changed while preparing the rebuild. Compare again.');}while(schemaRebuilds.size>=10){const [id,saved]=schemaRebuilds.entries().next().value;schemaRebuilds.delete(id);await saved.db.discardSchemaRebuild(id);}schemaRebuilds.set(review.reviewId,{db,epoch,requiresDependencies:review.plan?.requiresDependencyChangeApproval===true,requiresLoss:review.plan?.requiresLossyConversionApproval===true,requiresUnverified:review.plan?.requiresUnverifiedDependencyApproval===true});return{...review,connectionEpoch:epoch};}finally{endWork(source,key);}
    },
    async discardSchemaRebuild(reviewId){const saved=schemaRebuilds.get(reviewId);schemaRebuilds.delete(reviewId);if(saved)await saved.db.discardSchemaRebuild(reviewId);},
    async applySchemaRebuild(request){
      assertExclusiveReady();const saved=schemaRebuilds.get(request.reviewId);if(!saved||saved.db!==state.db||saved.epoch!==state.epoch||request.connectionEpoch!==state.epoch)throw new Error('The rebuild review belongs to an older connection. Compare again.');
      if(request.allowDestructive!==true||request.allowImplicitCommit!==true)throw new Error('Review the exact rebuild SQL, retained backup and destructive/implicit-commit effects before applying.');
      if(saved.requiresDependencies&&request.allowDependencyChanges!==true)throw new Error('Explicitly acknowledge dependency changes and temporary application write guards before applying.');
      if(saved.requiresLoss&&request.allowLossyConversions!==true)throw new Error('Explicitly approve the reviewed lossy conversion policy before applying.');
      if(saved.requiresUnverified&&request.allowUnverifiedDependencies!==true)throw new Error('Explicitly acknowledge the reviewed uninspectable dependency scope before applying.');
      const source=frontSource(),{db,epoch}=source,key='schema-migration';startWork(source,key);schemaRebuilds.delete(request.reviewId);let report;
      try{return report=await db.applySchemaRebuild({reviewId:request.reviewId,allowDestructive:true,allowImplicitCommit:true,allowUnverifiedDependencies:request.allowUnverifiedDependencies===true,allowDependencyChanges:request.allowDependencyChanges===true,allowLossyConversions:request.allowLossyConversions===true,autoRecover:request.autoRecover!==false,cancellation:request.cancellation,guard:databaseGuard(db,epoch)});}finally{endWork(source,key);await refreshAfterSchemaAttempt(db,epoch,report);}
    },
    async listSchemaRecoveries(){assertExclusiveReady();const source=frontSource(),{db,epoch}=source,key='schema-migration';startWork(source,key);try{const result=await db.listSchemaRecoveries();if(!databaseGuard(db,epoch)())throw new Error('The database changed during recovery inspection.');return{connectionEpoch:epoch,operations:result};}finally{endWork(source,key);}},
    async recoverSchemaRebuild(request){
      assertExclusiveReady();if(request.connectionEpoch!==state.epoch)throw new Error('Inspect recoverable operations again on the current connection.');const source=frontSource(),{db,epoch}=source,key='schema-migration';startWork(source,key);let report;
      try{return report=await db.recoverSchemaRebuild({operationId:request.operationId,allowDestructive:request.allowDestructive===true,allowImplicitCommit:request.allowImplicitCommit===true,allowUnverifiedDependencies:request.allowUnverifiedDependencies===true,allowDependencyChanges:request.allowDependencyChanges===true,allowLossyConversions:request.allowLossyConversions===true,cancellation:request.cancellation,guard:databaseGuard(db,epoch)});}finally{endWork(source,key);await refreshAfterSchemaAttempt(db,epoch,report);}
    },
    async inspectStreamImport(request){assertExclusiveReady();if(request.connectionEpoch!==undefined&&request.connectionEpoch!==state.epoch)throw new Error('The database changed after opening the import. Open the table again.');const source=frontSource(),{db,epoch}=source,key='stream-import';startWork(source,key);try{const result=await streamFor(db).inspect({...request,guard:databaseGuard(db,epoch)});if(!databaseGuard(db,epoch)())throw new Error('The database changed while inspecting the import.');return{...result,connectionEpoch:epoch};}finally{endWork(source,key);}},
    async prepareStreamImport(request){assertExclusiveReady();if(request.connectionEpoch!==undefined&&request.connectionEpoch!==state.epoch)throw new Error('The import belongs to an older connection. Inspect it again.');const source=frontSource(),{db,epoch}=source,key='stream-import';startWork(source,key);try{const result=await streamFor(db).prepare({...request,guard:databaseGuard(db,epoch)});if(!databaseGuard(db,epoch)())throw new Error('The connection changed while reviewing the import.');while(streamReviews.size>=10)streamReviews.delete(streamReviews.keys().next().value);streamReviews.set(result.reviewId,{db,epoch});return{...result,connectionEpoch:epoch};}finally{endWork(source,key);}},
    async runStreamImport(request){
      assertExclusiveReady();const saved=streamReviews.get(request.reviewId);if(!saved||saved.db!==state.db||saved.epoch!==state.epoch||request.connectionEpoch!==state.epoch)throw new Error('Prepare the streaming import again on the current connection.');const source=frontSource(),{db,epoch}=source,key='stream-import';startWork(source,key);streamReviews.delete(request.reviewId);let pending=false;
      try{const result=await streamFor(db).run({reviewId:request.reviewId,cancellation:request.cancellation,onProgress:request.onProgress,guard:databaseGuard(db,epoch)});if(result.transactionId&&result.state==='awaiting-commit'){streamTransactions.set(result.transactionId,{db,epoch,source});pending=true;}return{...result,connectionEpoch:epoch};}finally{if(pending)updateStatus();else endWork(source,key);}
    },
    async commitStreamImport(request){const saved=streamTransactions.get(request.transactionId);if(!saved||saved.db!==state.db||saved.epoch!==state.epoch||request.connectionEpoch!==state.epoch||!databaseGuard(saved.db,saved.epoch)())throw new Error('Choose the current pending import transaction.');const manager=streamFor(saved.db);try{return await manager.commit({transactionId:request.transactionId,guard:databaseGuard(saved.db,saved.epoch)});}finally{reconcileStreamTransactions();updateStatus();}},
    async rollbackStreamImport(request){const saved=streamTransactions.get(request.transactionId);if(!saved||saved.db!==state.db||saved.epoch!==state.epoch)throw new Error('Choose the current pending import transaction.');const manager=streamFor(saved.db);try{return await manager.rollback({transactionId:request.transactionId});}finally{reconcileStreamTransactions();updateStatus();}},
    async discardStreamImport(reviewId){const saved=streamReviews.get(reviewId);streamReviews.delete(reviewId);if(saved)await streamFor(saved.db).discard(reviewId);},
    pendingStreamImports(){reconcileStreamTransactions();return(streamManagers.get(state.db)?.pendingState()||[]).map(report=>({...report,connectionEpoch:state.epoch}));},
    async disposeStreamImports(){const manager=streamManagers.get(state.db);if(manager){await manager.dispose();streamManagers.delete(state.db);}streamReviews.clear();streamTransactions.clear();endWork(frontSource(),'stream-import');},
    scriptResultBegin(sql,source,options){return results.begin(sql,source,options);},
    scriptResultFinish(id,result,error,sessionState){results.finish(id,result,error,sessionState);},
    scriptResultRetained: id => results.hasResult(id),
    scriptStatementResult: (id,index,resultSet) => results.findStatement(id,index,resultSet),
    activateResult: id => results.activateResult(id),
    setResultTab: (id, settings) => results.setResultTab(id, settings),
    savedResultFilters: id => results.savedFilters(id),
    saveResultFilter: (id, modelId, name) => results.saveFilterPreset(id, modelId, name),
    removeResultFilter: (id, modelId, name) => results.removeFilterPreset(id, modelId, name),
    savedResultSorts: id => results.savedSorts(id),
    saveResultSort: (id, modelId, name) => results.saveSortPreset(id, modelId, name),
    removeResultSort: (id, modelId, name) => results.removeSortPreset(id, modelId, name),
    showResults:()=>results.show(),
    publishQueryPlan: (report, details) => results.publishQueryPlan(report, details),
    openTableData,
    openManagedSqlObjectTableData,
    openTableSnapshot,
    async configureConsoleSession(sessionId,{readOnly,autocommit}={}) {
      if(!linkedEditors(sessionId).length)throw new Error('Unknown SQL console.');
      return withSession(sessionId,async(id, db)=>{if(readOnly!==undefined)await db.setReadOnly(readOnly,{sessionId:id});if(autocommit!==undefined)await db.setAutocommit(autocommit,{sessionId:id});return db.getSessionState(id);});
    },
    async controlConsoleSession(sessionId,action,expectedConnectionId) {
      if(!linkedEditors(sessionId).length||!['begin','commit','rollback'].includes(action))throw new Error('Choose a managed transaction control for an existing console.');
      return withSession(sessionId,(id, db)=>{
        if (expectedConnectionId !== undefined && db.getSessionState(id).connectionId !== expectedConnectionId) {
          throw Error('The database session changed. Refresh Services and select it again.');
        }
        return db[action]({sessionId:id,expectedConnectionId});
      });
    },
    reconnectConsoleSession(sessionId) {
      if (!linkedEditors(sessionId).length) throw Error('Choose an existing console to reconnect.');
      return withSession(sessionId, (id, db) => db.reconnect(id));
    },
    async previewSchemaRename(request) {
      if(exclusiveDatabaseWork())throw new Error('Finish the schema operation or pending import transaction before preparing a rename.');
      if(!vscode.workspace.isTrusted||!state.mysql||state.disposed||state.switching)throw new Error('Connect to MySQL or MariaDB in a trusted workspace first.');
      assertFrontPlace();
      const {db,epoch}=state,plan=await db.previewSchemaRename(request);
      if(db!==state.db||epoch!==state.epoch||state.disposed)throw new Error('The database changed while preparing the rename. Preview again.');
      return {...plan,connectionEpoch:epoch};
    },
    async applySchemaRename(request) {
      if(!vscode.workspace.isTrusted||!state.mysql||state.disposed||state.switching||request.connectionEpoch!==state.epoch)throw new Error('The database connection changed. Preview the rename again.');
      assertFrontPlace();
      if(isBusy(frontSource()))throw new Error('Finish the current database operations before applying a schema rename.');
      const source=frontSource(),{db}=source,key='schema-rename';startWork(source,key);
      try{return await db.applySchemaRename({reviewId:request.reviewId,allowUnverifiedDependencies:request.allowUnverifiedDependencies===true});}finally{endWork(source,key);}
    },
    refreshSchema,
    closeConsoleSession: id => withSession(id, async () => {
      if (!linkedEditors(id).length) throw new Error('Unknown console session.');
      await closeConsoleBindings(id);
    })
  };
  // These controls address the open managed query console, never a profile
  // connection or a different SQL editor's transaction.
  const managedToolbarDocument = resource => {
    const document = sqlEditorForAction(vscode, resource)?.document;
    if (!document || document.isClosed || document.languageId !== 'sql' || !isQueryFile(document)) {
      throw Error('Open an active managed query console to change its transaction settings.');
    }
    return document;
  };
  command('rocketbrain.consoleToolbar.transactionState', async resource => {
    const document = managedToolbarDocument(resource);
    if (await connectConsole(document)) return api.inspectConsoleIsolation(document);
  });
  command('rocketbrain.consoleToolbar.setResolveMode', ({ resource, mode, expectedMode } = {}) => {
    const document = managedToolbarDocument(resource);
    if (!['Playground', 'Script'].includes(mode) || managedResolveMode(document) !== expectedMode) {
      throw Error('The SQL console resolve mode changed. Open its menu again.');
    }
    const key = document.uri.toString();
    managedResolveModes.set(key, mode);
    while (managedResolveModes.size > 48) managedResolveModes.delete(managedResolveModes.keys().next().value);
    managedSqlSourceEvents.fire(document.uri);
    updateStatus();
    return { mode };
  });
  async function schemaState(resource) {
    const document = managedToolbarDocument(resource);
    if (!await connectConsole(document)) return;
    if (!isProfileConsole(document)) throw Error('Open a dedicated profile SQL console to choose its schema.');
    const binding = existingBinding(document), record = binding && profileSessions.get(binding.id);
    if (!record || record.epoch !== binding.epoch) throw Error('Reconnect this SQL console before choosing its schema.');
    return sessionAction(async (id, db) => {
      if (profileSessions.get(id) !== record) throw Error('The SQL console changed. Open its schema selector again.');
      const observed = await db.inspectConsoleSchemas(id);
      if (document.isClosed || managedToolbarDocument(document.uri) !== document ||
          existingBinding(document) !== binding || profileSessions.get(id) !== record) {
        throw Error('The SQL console changed. Open its schema selector again.');
      }
      return { ...observed, profileId: record.profile.id, connectionEpoch: binding.epoch };
    }, document.uri);
  }
  command('rocketbrain.consoleToolbar.schemaState', schemaState);
  function setSchema({ resource, observed, schema } = {}, check) {
    const document = managedToolbarDocument(resource);
    if (!isProfileConsole(document)) throw Error('Open a dedicated profile SQL console to choose its schema.');
    const binding = existingBinding(document), record = binding && profileSessions.get(binding.id);
    if (!record || record.epoch !== binding.epoch || observed?.id !== binding.id ||
        observed?.connectionEpoch !== binding.epoch || observed?.profileId !== record.profile.id ||
        !Array.isArray(observed?.available) || !observed.available.includes(schema)) {
      throw Error('The SQL console changed. Open its schema selector again.');
    }
    return sessionAction((id, db) => db.setConsoleSchema(schema, {
      sessionId: id, expectedConnectionId: observed.connectionId,
      expectedDatabase: observed.database,
      beforeChange: () => {
        check?.();
        if (document.isClosed || managedToolbarDocument(document.uri) !== document ||
            existingBinding(document) !== binding || profileSessions.get(id) !== record ||
            !vscode.workspace.isTrusted) {
          throw Error('The SQL console changed. Open its schema selector again.');
        }
      }
    }), document.uri);
  }
  command('rocketbrain.consoleToolbar.setSchema', request => setSchema(request));

  // The file stays attached even when the user dismisses the list. Only a positive choice authorizes a run.
  async function executeWithSchema(document, checkFile, choose) {
    checkFile();
    const resource = document.uri, route = fileProfiles.get(resource);
    if (!desktop || !route || managedToolbarDocument(resource) !== document) throw Error('Choose a data source for this SQL file.');
    if (!await connectConsole(document)) return;
    checkFile();
    const binding = existingBinding(document), record = binding && profileSessions.get(binding.id);
    const check = (target, started = false) => {
      checkFile({ started });
      if (started) target = { ...target, sourceVersion: document.version };
      const profile = profileOf(route.id);
      if (fileProfiles.get(resource) !== route || !record || record.dialect || record.profile.id !== route.id ||
          !profile || !record.routeKey || record.routeKey !== tableLayoutConnectionKey(undefined, profile) ||
          profileSessions.get(binding.id) !== record || existingBinding(document) !== binding ||
          !sameExplainTarget(target, captureExplainTarget(document))) {
        throw Error('The SQL file or its connection changed. Choose the schema again.');
      }
    };
    const before = captureExplainTarget(document);
    check(before);
    const observed = await schemaState(resource);
    check(before);
    if (!observed || observed.profileId !== route.id || observed.connectionId !== before.connectionId ||
        observed.database !== before.database) throw Error('The schema list changed. Open it again.');
    const schema = await choose(observed);
    if (schema === undefined) return;
    check(before);
    const result = await setSchema({ resource, observed, schema }, () => check(before));
    const target = { ...before, database: schema, schemaRevision: before.schemaRevision + Number(schema !== before.database) };
    if (result.connectionId !== before.connectionId || result.database !== schema || result.schemaRevision !== target.schemaRevision) {
      throw Error('The server did not confirm the selected schema. Check the connection before running SQL.');
    }
    check(target);
    updateStatus();
    return executeAtCaret(resource, { checkSchema: started => check(target, started) });
  }
  command('rocketbrain.sql.executeHeldStatement', ({ resource, suppress } = {}) => executeHeldStatement(resource, { suppress: suppress === true }));
  command('rocketbrain.consoleToolbar.setAutocommit', async ({ resource, observed, enabled } = {}) => {
    if (typeof enabled !== 'boolean') throw Error('Choose Auto or Manual transaction mode.');
    const document = managedToolbarDocument(resource);
    const binding = existingBinding(document);
    if (!binding || binding.id !== observed?.id || binding.epoch !== observed?.connectionEpoch) {
      throw Error('This query console changed. Open the transaction menu again.');
    }
    return sessionAction(async (id, db) => {
      const beforeChange = () => {
        if (document.isClosed || !vscode.workspace.isTrusted ||
            managedToolbarDocument(document.uri) !== document ||
            profileSessions.get(id)?.epoch !== binding.epoch || consoleDatabase(id) !== db) {
          throw Error('This query console changed. Open the transaction menu again.');
        }
        assertBinding(document, binding);
        const current = db.getSessionState(id);
        if (current.connectionId !== observed.connectionId || current.autocommit !== observed.autocommit ||
            current.needsReconnect || current.outcomeUnknown) {
          throw Error('The transaction state changed. Open the transaction menu again.');
        }
        if (pendingTableDraft({ db })) throw Error('Apply or discard pending table drafts before changing transaction mode.');
      };
      beforeChange();
      const session = await db.setAutocommit(enabled, {
        sessionId: id, expectedConnectionId: observed.connectionId, beforeChange
      });
      if (observed.autocommit !== enabled) noteConsole(document, `${enabled ? 'Auto' : 'Manual'} transaction mode ON`, session);
      return session;
    }, document.uri);
  });
  command('rocketbrain.consoleToolbar.setIsolation', async ({ resource, observed, level } = {}) => {
    const document = managedToolbarDocument(resource);
    let requested = level;
    if (level === 'DATABASE DEFAULT') {
      const binding = existingBinding(document);
      if (!binding || binding.id !== observed?.id || binding.epoch !== observed?.connectionEpoch) {
        throw Error('This query console changed. Open the transaction menu again.');
      }
      requested = await sessionAction(async (id, db) => {
        const current = db.getSessionState(id);
        if (current.connectionId !== observed.connectionId || current.inTransaction || current.outcomeUnknown) {
          throw Error('The transaction state changed. Open the transaction menu again.');
        }
        if (db.defaultTransactionIsolation) return db.defaultTransactionIsolation(id);
        const result = await db.query("SHOW GLOBAL VARIABLES WHERE Variable_name IN ('transaction_isolation', 'tx_isolation')",
          { sessionId: id, maxRows: 2, timeoutMs: 5000 });
        return require('./db/transaction-isolation').serverIsolationLevel(result);
      }, document.uri);
    }
    return api.setConsoleIsolation(document, requested, observed,
      level === 'DATABASE DEFAULT' ? 'database-default' : 'explicit');
  });
  Object.defineProperty(api, 'setDatasetProfileSource', { value: source => { datasetProfileSource = source; } });
  return api;
}

module.exports = { registerDatabaseWorkbench, activeDatabaseTreeSchema };
