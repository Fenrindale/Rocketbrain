'use strict';
const vscodeApi = require('vscode');
const { registerNavigation } = require('./navigation');
const { registerJavaFeatures } = require('./java');
const { registerCoreWorkbenches } = require('./core-workbenches');
const { createDesktopExtensionProfile } = require('./desktop-extension-profile');
const { ProjectTree } = require('./project-tree');

const { SchemaTree } = require('./db/database-explorer-tree');
let activeJava,activeJavaTesting,activeJavaUtilities,activeJavaNavigation,activeJavaInspections,activeJavaSourceAnalysis,activeJvmDiagnostics,activeSchemaRename,activeSqlScripts,activeSchemaComparison,activeStreamImports,activeTableTransfer,activeSchemaPrograms,activeSchemaCoordinator,activeSchemaDiagrams,activeSchemaDdlExport,activeDatabase,activeSourceContents,activeDbConnections,activeDbAuthoring,activeDbSessionTools,activeSpringProjects;
async function activate(context) {
  // The desktop app carries its own Java engine; everything that runs Java asks for it.
  require('./java/bundled-engine').useBundledEngine(context.extensionPath);
  const { vscode, allows, desktop } = createDesktopExtensionProfile(vscodeApi, context);
  // Keep the editor navigation key available even if a database tool fails
  // before the broader navigation workbench can finish registering.
  if (desktop) context.subscriptions.push(vscode.commands.registerCommand(
    'rocketbrain.goToDeclarationOrUsages',
    require('./declaration-or-usages').createDeclarationOrUsages(vscode)), vscode.commands.registerCommand('rocketbrain.editor.jumpToSource',
    require('./declaration-or-usages').createJumpToSource(vscode)));
  if (desktop) {
    const cache = await require('./java/cache-invalidation').applyPendingCacheInvalidation(context, vscode);
    if (cache.status === 'completed') {
      void vscode.window.showInformationMessage(cache.removed
        ? 'Rocketbrain cleared this project’s Java index after restart. Java will rebuild it as needed.'
        : 'Rocketbrain found no saved Java index for this project after restart.');
    } else if (cache.status === 'failed' || cache.status === 'partial') {
      void vscode.window.showWarningMessage(`Java cache invalidation: ${cache.message}`);
    }
  }
  if (desktop) require('./desktop-settings-import').registerDesktopSettingsImport(context, vscode);
  let globalProfileState;
  if (desktop && context.globalState?.get && context.globalState?.update) {
    try {
      globalProfileState = require('./db/datagrip-global-profile-state')
        .createDataGripGlobalProfileState(context.globalState);
    } catch (error) {
      const startupOutput = vscode.window.createOutputChannel('Rocketbrain Startup');
      context.subscriptions.push(startupOutput);
      startupOutput.appendLine(`Global database settings could not load: ${error?.stack || error}`);
      void vscode.window.showWarningMessage(
        'Global database settings could not load. Java and project database tools remain available; see Rocketbrain Startup output.');
    }
  }
  if (desktop) {
    const { own, registration } = require('./own-settings').registerOwnSettings(vscode, { getGlobalProfiles: () => activeDbConnections,
      userFolder: () => require('node:path').resolve(context.globalStorageUri.fsPath, '..', '..') });
    context.subscriptions.push(registration, require('./diagnostics').registerDiagnostics(vscode, { java: () => activeJava }));
    require('./jetbrains-code-style-import').registerJetBrainsCodeStyleImport(context, vscode, { globalProfileState, getGlobalProfiles: () => activeDbConnections, own });
  }
  if (desktop) require('./jetbrains-keymap-import').registerJetBrainsKeymapImport(context, vscode);
  if (desktop) context.subscriptions.push(require('./desktop-git-widget').registerDesktopGitWidget(vscode));
  if (desktop) context.subscriptions.push(require('./read-only-attribute-vscode').registerReadOnlyAttribute(vscode));
  if (desktop) context.subscriptions.push(require('./build-tool-presence-vscode').registerBuildToolPresence(vscode));
  if (desktop) context.subscriptions.push(require('./git/clone-vscode').registerCloneRepository(context, vscode));
  if (desktop) context.subscriptions.push(require('./java/new-project-vscode').registerNewProject(vscode, { context }));
  let workspaceMode, oracleDebugger, javaContextLaunch, gitToolWindows, gitWindow, sqlInlayHints;
  if (desktop) context.subscriptions.push(require('./json-schema-widget-vscode').registerJsonSchemaWidget(vscode, { mode: () => workspaceMode }));
  let dataGripProjectAnalysis, dataGripTodo;
  const backgroundTasks = desktop && require('./desktop-background-tasks').registerDesktopBackgroundTasks(vscode,
    { getMode: () => workspaceMode });
  if (backgroundTasks) context.subscriptions.push(backgroundTasks);
  let sqlAnalysis;
  // Settings › Scopes: the named scopes of both modes, made on first use by the Project view or TODO.
  let dataGripFileScopes;
  const fileScopes = () => dataGripFileScopes ||= require('./db/scopes-vscode').registerDataGripFileScopes(context, vscode,
    { getMode: () => workspaceMode });
  // Settings › Inspections: the profiles decide which problems the engines look for and how the workbench shows them.
  const inspections = desktop ? require('./inspections/inspections-vscode').registerInspections(context, vscode, { getMode: () => workspaceMode }) : undefined;
  let localHistory, javaCoverage;
  // What was read of the data sources the last time, for the time before anything is connected. A place in it needs the saved profile.
  const savedProfileOf = id => activeDbConnections?.list().find(row => row.id.toLowerCase() === String(id).toLowerCase())?.profile;
  const { java, database, databaseError } = await registerCoreWorkbenches(
    () => registerJavaFeatures(context, vscode, { backgroundTasks, inspections, buildStarted: () => { void localHistory?.mark('Build started', { system: true }); } }),
    () => {
      activeSourceContents = desktop ? require('./db/source-contents').createSourceContents({ log: line => activeDatabase?.writeOutput(line),
        root: require('./db/local-storage-uri').localGlobalStorageUri(context, vscode).fsPath }) : undefined;
      return require("./database-workbench").registerDatabaseWorkbench(context, vscode, ProjectTree, SchemaTree,
        document=>sqlAnalysis?.virtualActive(document),document=>sqlAnalysis?.analysisOnly(document),
        { sampleData: allows('sampleData'), datasetWorkflows: allows('datasetWorkflows'), desktop, backgroundTasks,
          getJavaWorkbench: () => activeJava?.workbench, getFileScopes: fileScopes,
          generatedMetadataForDirectory: directory => activeJava?.generatedMetadataForDirectory(directory) || [],
          fileNote: file => javaCoverage?.note(file), contents: activeSourceContents, profileOf: savedProfileOf, sourceList: () => activeDbConnections?.list() ?? [],
          connectSource: async (id, options) => await activeDbConnections?.connectSource?.(id, options) ?? false, withdrawSource: id => activeDbConnections?.withdraw?.(id) });
    },
    async java => {
      context.subscriptions.push(java);
      await require('./workspace-mode').registerWorkspaceMode(context, vscode, mode => {
        workspaceMode = mode;
        java.setWorkspaceMode(mode);
        javaContextLaunch?.refreshGutter?.();
        gitWindow?.changed();
        void oracleDebugger?.refresh?.();
        dataGripProjectAnalysis?.refreshMode?.();
        dataGripTodo?.refreshMode?.();
        sqlInlayHints?.refresh?.();
        inspections?.refreshMode();
      }, { showAllTools: allows('allTools') });
    });
  activeJava = java;
  if (database && java?.onDidChangeGeneratedMetadata) {
    context.subscriptions.push(java.onDidChangeGeneratedMetadata(() => database.refreshProjectTree()));
  }
  try {
    context.subscriptions.push(require('./java/javadoc-vscode').registerJavadocActions(vscode, { java }));
  } catch (error) {
    const startupOutput = vscode.window.createOutputChannel('Rocketbrain Startup');
    context.subscriptions.push(startupOutput);
    startupOutput.appendLine(`Java Javadoc actions could not start: ${error?.stack || error}`);
  }
  // The Files window of DataGrip mode is made further down, inside the try block of the database part, where this closure cannot
  // name it; it fills this in once it is there.
  let refreshDataGripFiles = () => undefined;
  if (desktop) context.subscriptions.push(require('./java/cache-recovery-vscode')
    .registerCacheRecovery(context, vscode, { java, getMode: () => workspaceMode,
      refreshFiles: () => refreshDataGripFiles() }));
  // File > Rename Project… and the project name of .idea/.name in the title bar (src/project-name-vscode.js).
  if (desktop) context.subscriptions.push(require('./project-name-vscode').registerProjectName(vscode, { getMode: () => workspaceMode }));
  // Tools > Create Command Line Launcher… names the installed command-line script (src/command-line-launcher-vscode.js).
  if (desktop) context.subscriptions.push(require('./command-line-launcher-vscode').registerCommandLineLauncher(vscode));
  const javaTools = require('./java/independent-tools-vscode').registerIndependentJavaTools(context, vscode,
    { java, desktop, backgroundTasks, inspections, getMode: () => workspaceMode });
  // The source files of a stack trace that came from elsewhere.
  if (desktop) context.subscriptions.push(require('./java/stack-trace').registerStackTrace(vscode, { java }));
  const { temporaryRuns: temporaryJavaRuns, fx: javaFx,
    inspections: javaInspections, sourceAnalysis: javaSourceAnalysis,
    jvmDiagnostics, navigation: javaNavigation, editing: javaEditing,
    utilities: javaUtilities, springRegistration, springProjects,
    testing: javaTesting, testResults: javaTestResults } = javaTools;
  javaCoverage = javaTools.coverage;
  if (database) javaCoverage?.listen(() => database.refreshProjectTree());
  javaContextLaunch = javaTools.contextLaunch;
  activeJavaInspections = javaInspections;
  activeJavaSourceAnalysis = javaSourceAnalysis;
  activeJvmDiagnostics = jvmDiagnostics;
  activeJavaNavigation = javaNavigation;
  activeJavaUtilities = javaUtilities;
  activeSpringProjects = springProjects;
  activeJavaTesting = javaTesting;
  if (databaseError) {
    const startupOutput = vscode.window.createOutputChannel('Rocketbrain Startup');
    context.subscriptions.push(startupOutput);
    startupOutput.appendLine(`Database tools could not start: ${databaseError?.stack || databaseError}`);
    await require('./desktop-updater-vscode').registerDesktopUpdater(context, vscode);
    void vscode.window.showErrorMessage('Database tools could not start. Java support remains available; see Rocketbrain Startup output.');
    return { java, javaTools };
  }
  let projectProfileError;
  try {
  activeDatabase=database;
  const duckdb = require('./db/duckdb-vscode').registerDuckDb(context, vscode,
    { publishResult: report => database.publishJdbcResult(report) });
  const sqlite = require('./db/sqlite-file-vscode').registerSqliteFile(context, vscode, database);
  const mongoDb = require('./db/mongodb-vscode').registerMongoDb(context, vscode);
  const applicationStorage = desktop ? require('./db/local-storage-uri')
    .localGlobalStorageUri(context, vscode).fsPath : undefined;
  const firstFolder = desktop ? vscode.workspace.workspaceFolders?.[0]?.uri : undefined;
  const localProject = !firstFolder || firstFolder.scheme === 'file' && !firstFolder.authority &&
    typeof firstFolder.fsPath === 'string';
  let profileState = context.workspaceState;
  if (desktop && localProject) {
    try {
      profileState = await require('./db/datagrip-project-profile-state')
        .createDataGripProjectProfileState({ storageDirectory: applicationStorage,
          workspaceState: context.workspaceState, projectRoot: firstFolder?.fsPath });
    } catch (error) {
      projectProfileError = error;
      throw error;
    }
  }
  const getJavaHome = require('./db/java-home').createDatabaseJavaHome(context, vscode);
  // The processes of the query consoles, which also answer Database Explorer while they run.
  const jdbcSources = require('./db/live/jdbc-source').createJdbcSources({ getJavaHome, getMemory: () => vscode.workspace.getConfiguration('rocketbrain.database').get('jdbcMemory') });
  context.subscriptions.push({ dispose: () => jdbcSources.dispose() });
  // Which schemas are read of the sources whose driver tells the catalog.
  const schemaScopes = require('./db/schema-scope').createSchemaScopes({ memento: context.workspaceState });
  // The SSH tunnels and the SSL settings of the data sources, and the SSH configurations.
  const sourceNetwork = require('./db/source-network-vscode').registerSourceNetwork(context, vscode);
  const jdbc = require('./db/jdbc-vscode').registerJdbc(vscode, context, database, { profileState, getJavaHome, sources: jdbcSources, schemaScopes, network: sourceNetwork });
  oracleDebugger = desktop && require('./db/oracle-debug/probe-workbench').registerOptionalOracleProbeWorkbench(vscode,
    { jdbc, getMode: () => workspaceMode });
  if (oracleDebugger) context.subscriptions.push(oracleDebugger);
  const embeddedLanguage = require('./db/embedded-language-vscode').registerEmbeddedLanguage(vscode, { catalogSnapshot: database.catalogSnapshot });
  context.subscriptions.push(embeddedLanguage);
  if (desktop) context.subscriptions.push(require('./injection/java-vscode').registerJavaLanguages(vscode,
    { embeddedLanguage, catalogSnapshot: database.catalogSnapshot }));
  const dbConnections=require('./db/connection-profiles-vscode').registerConnectionProfiles(context,vscode,
    {database,desktop,jdbc,sqlite,duckdb,contents:activeSourceContents,profileState,globalProfileState,getJavaHome,sources:jdbcSources,schemaScopes,network:sourceNetwork,getMode:()=>workspaceMode});activeDbConnections=dbConnections;
  database.attachSavedConnectionTree(dbConnections.tree);
  if (profileState.unreadable?.length) require('./db/project-profile-recovery-vscode').reportUnreadableSources(vscode, java.output, profileState);
  if (desktop) context.subscriptions.push(require('./db/restored-tables').registerRestoredTables(vscode, { database }));
  if (profileState.sourceImport) {
    const { imported, skipped, forestPresent } = profileState.sourceImport;
    const notice = [
      imported ? `${imported} DataGrip MySQL/MariaDB data sources were loaded without passwords.` : '',
      skipped ? `${skipped} unsupported data sources need manual setup.` : '',
      forestPresent ? 'Database Explorer folder layout needs manual review.' : ''
    ].filter(Boolean).join(' ');
    void vscode.window.showInformationMessage(notice, 'Review Data Sources').then(choice => {
      if (choice === 'Review Data Sources') {
        return vscode.commands.executeCommand('rocketbrain.desktop.dataSourcesDialog');
      }
    }).catch(() => {});
  }
  require('./db/services-vscode').registerDatabaseServices(context, vscode,
    { database, dbConnections, getMode: () => workspaceMode, desktop });
  const defaultDataGripProject = require('./db/datagrip-default-project').createDefaultProject(
    applicationStorage ?? require('./db/local-storage-uri').localGlobalStorageUri(context, vscode).fsPath);
  const dataGripProjects = require('./db/datagrip-projects-vscode').registerDataGripProjects(context, vscode,
    { defaultProject: defaultDataGripProject, isDataGripMode: () => workspaceMode === 'datagrip' });
  dataGripProjectAnalysis = desktop && require('./db/project-analysis-vscode')
    .registerDataGripProjectAnalysis(context, vscode,
      { defaultProject: defaultDataGripProject, getMode: () => workspaceMode });
  const ideaDirectoryMappings = desktop && require('./vcs/idea-directory-mappings-vscode')
    .registerIdeaDirectoryMappings(context, vscode, { getMode: () => workspaceMode });
  const { createExplorerRows, registerScrollFromEditor } = require('./db/explorer-rows'), explorerRows = createExplorerRows(vscode, { database, dbConnections });
  let sqlUsages;
  if (desktop) context.subscriptions.push(registerScrollFromEditor(vscode, explorerRows), require('./db/explorer-follow').registerExplorerFollow(vscode, { memory: context.globalState, database, rows: explorerRows, underCaret: () => sqlUsages?.underCaret() }));
  const dataGripFiles = require('./db/datagrip-files-vscode').registerDataGripFiles(context, vscode,
    { database, dbConnections, defaultProject: defaultDataGripProject,
      isDataGripMode: () => workspaceMode === 'datagrip', projectAnalysis: dataGripProjectAnalysis, revealSource: id => explorerRows.revealSource(id),
      fileTypeOverride: file => database?.fileTypeOverridden?.(file) === true });
  refreshDataGripFiles = () => dataGripFiles.refresh();
  database?.onFileTypesChange?.(() => dataGripFiles.refresh());
  if (desktop) database.setProjectSpecialFilesProvider(dataGripFiles.projectProvider);
  const dataSourceRows = () => [...(dbConnections?.list() || []), ...(dbConnections?.liveConsoles?.rows() || [])];
  // A query console knows its data source before it is connected.
  const sourceNameOf = id => { const own = id && dataSourceRows().find(row => row.id === id); return own ? own.profile?.name ?? own.name : undefined; };
  // Database | Query Files and Consoles: editor tab names of query consoles and query files.
  const editorTabNames = require('./db/editor-tab-names').registerEditorTabNames(vscode, { desktop, tables: database.tableTabs, sourceCount: () => dbConnections?.savedSourceCount(), onDidChangeSources: dbConnections?.onDidChangeSources,
    describe: uri => {
      const file = database.describeEditorFile?.(uri);
      if (!file) return undefined;
      const row = dataSourceRows().find(candidate => candidate.id === file.profileId);
      return { ...file, dataSource: row?.profile?.name || file.label || '' };
    } });
  database.onEditorFilesChange?.(editorTabNames.refresh);
  database.nameConsoles?.(editorTabNames.nameOf);
  database.tableTabs?.use(editorTabNames.titleOf);
  context.subscriptions.push(editorTabNames);
  if (dbConnections?.onDidChange) context.subscriptions.push(dbConnections.onDidChange(editorTabNames.refresh));
  dataGripTodo = require('./db/todo-vscode').registerDataGripTodo(context, vscode,
    { defaultProject: defaultDataGripProject, fileScopes: fileScopes(), specialRoots: dataGripFiles.specialRoots,
      dataSourceNames: () => dataSourceRows().map(row => row?.profile?.name), getMode: () => workspaceMode, desktop });
  require('./db/todo-colors-vscode').registerTodoColors(context, vscode);
  // Settings › File Colors: the scope of each editor tab and Project row, in both modes.
  const fileColors = desktop && require('./file-colors').registerFileColors(context, vscode, { fileScopes: fileScopes(), specialRoots: dataGripFiles.specialRoots,
    projectRoots: async () => (await require('./db/todo-vscode').projectRoots(vscode,
      workspaceMode === 'datagrip' ? defaultDataGripProject : undefined)).map(root => root.uri.fsPath),
    sourceRootPaths: kind => database.projectSourceRootPaths(kind), onDidChangeProject: database.onProjectTreeChange,
    onDidChangeRoots: defaultDataGripProject.onDidChange });
  if (fileColors) inspections?.useScopes(fileColors);
  const tabularFiles = require('./db/tabular-file-vscode').registerTabularFiles(context, vscode);
  context.subscriptions.push(dataGripProjects, dataGripFiles, tabularFiles);
  if (dataGripProjectAnalysis) context.subscriptions.push(dataGripProjectAnalysis);
  if (ideaDirectoryMappings) context.subscriptions.push(ideaDirectoryMappings);
  const federation = require('./db/federated-select-vscode').registerFederatedSelect(vscode, dbConnections);
  context.subscriptions.push(federation);
  const workspaceDataSource = require('./db/workspace-data-source-vscode').registerWorkspaceDataSource(context, vscode,
    { database, connections: dbConnections, isDataGripMode: () => workspaceMode === 'datagrip' });
  const dbAuthoring=require('./db/db-authoring-vscode').registerDatabaseAuthoring(context,vscode,{database});activeDbAuthoring=dbAuthoring;
  const dbSessionTools = require('./db/session-tools-vscode').registerDbSessionTools(context, vscode, { database, desktop });
  activeDbSessionTools = dbSessionTools;
  context.subscriptions.push(dbSessionTools);
  const dbAdmin=require('./db/database-admin-vscode').registerDatabaseAdmin(context,vscode,{database});
  context.subscriptions.push(dbAdmin);
  const lazyCatalog=require('./db/lazy-catalog-vscode').registerLazyCatalog(context,vscode,{database});
  const objectSources = require('./db/object-source-vscode').registerObjectSources(vscode, { database, desktop,
    savedSourceCount: () => dbConnections.savedSourceCount(),
    captureFileUsages: (...args) => sqlAnalysis.captureCatalogFileUsages(...args) });
  database.setResultObjectDefinition(objectSources.definition, objectSources.openTableDefinition);
  dbConnections.attachDefinitions?.(objectSources.openSourceDefinition);
  dbConnections.attachSearchTabs?.({ mysql: { open: objectSources.openTableDefinition, text: objectSources.sourceText } });
  const routineCalls = require('./db/routine-call-vscode').registerRoutineCalls(vscode, { database });
  context.subscriptions.push(routineCalls);
  const schemaCatalog = require('./db/schema-catalog-vscode').registerSchemaCatalog(context, vscode,
    { database, objectSources, sqlite, duckdb, dbConnections, desktop });
  dbConnections.attachSchemaCatalog(schemaCatalog);
  database.setCatalogReveal(schemaCatalog.reveal);
  database.attachSchemaCatalog(schemaCatalog);
  require('./db/database-explorer-actions-vscode').registerDatabaseExplorerActions(context, vscode,
    { database, dbConnections, schemaCatalog, getMode: () => workspaceMode,
      diagnosticsStorage: context.globalStorageUri?.fsPath });
  const databaseSearch = require('./db/unified-search-vscode').registerUnifiedSearch(context, vscode, { database, objectSources, schemaCatalog, desktop });
  const explainPlans=require('./db/explain-plan-vscode').registerExplainPlans(context,vscode,{database,outputOnly:desktop});
  let localSqlAssistant, sqlProposalReview;
  if (allows('sqlAssistant')) {
    localSqlAssistant = require('./db/local-sql-assistant-vscode').registerLocalSqlAssistant(context, vscode, database);
    localSqlAssistant.grounded = require('./db/local-sql-grounding-vscode').registerGroundedSqlAssistant(context, vscode, database);
    sqlProposalReview = require('./db/sql-proposal-review-vscode').registerSqlProposalReview(context, vscode, database);
  }
  context.subscriptions.push(lazyCatalog,objectSources,schemaCatalog,explainPlans);
  if (desktop) context.subscriptions.push(require('./db/hide-schemas').registerHideSchemas(vscode, { database, dbConnections, schemaCatalog }));
  const tableTransfer=require('./db/table-transfer-vscode').registerTableTransfer(context,vscode,{database,backgroundTasks});
  activeTableTransfer=tableTransfer;
  context.subscriptions.push(tableTransfer);
  // Virtual foreign keys, columns and views: what the project knows of a data source and its server does not (docs/desktop-05920-virtual-objects.md).
  const virtualObjects = desktop && localProject ? require('./db/virtual-objects-vscode').createVirtualObjects(vscode, { sources: database.sources, live: () => dbConnections?.liveConsoles, memento: context.workspaceState, folder: () => firstFolder?.fsPath,
    openQuery: (id, view) => { const object = { ...view, kind: 'virtual view' }, item = dbConnections.liveConsoles.find(id); return item ? dbConnections.liveConsoles.openTable(item, object) : database.openMysqlObjectData(object, undefined, { sourceId: id }); } }) : undefined;
  if (virtualObjects) { context.subscriptions.push(virtualObjects); database.attachVirtualObjects(virtualObjects); }
  // Settings | Database | Other tries a rule before it is kept. The patterns are those of Java, which the window cannot read.
  if (desktop) context.subscriptions.push(vscode.commands.registerCommand('rocketbrain.db.virtual.checkRule', (rule, example) => require('./db/virtual-objects').checkRule(rule ?? {}, example)));
  const schemaDiagrams = require('./db/schema-erd-vscode').registerSchemaDiagrams(context, vscode, { database, live: () => dbConnections?.liveConsoles, virtualObjects, ...(desktop && { explorerRows }) });
  activeSchemaDiagrams = schemaDiagrams;
  context.subscriptions.push(schemaDiagrams);
  const schemaDdlExport = require('./db/schema-ddl-export-vscode').registerSchemaDdlExport(context, vscode, { database, objectSources });
  activeSchemaDdlExport = schemaDdlExport;
  context.subscriptions.push(schemaDdlExport);
  const sqlGenerator = require('./db/sql-generator-vscode').registerSqlGenerator(context, vscode,
    { database, objectSources, ddlExport: schemaDdlExport });
  context.subscriptions.push(sqlGenerator);
  const navigation = registerNavigation(vscode, context, {
    databaseSearch, hasLiveDatabase: () => Boolean(database.liveCatalogSnapshot()), liveSourceName: () => database.activeConnectionProfile?.()?.name,
    // Of MySQL and MariaDB the names are searched as well; the server is only asked for what is not among them.
    keepsMysqlNames: desktop && Boolean(database.sources?.records), isSourceSearched: (scope, without) => dbConnections?.sourceSearch?.isSearched(database.activeConnectionProfile?.()?.id, scope, without) !== false,
    getMode: () => workspaceMode, desktop, declarationCommandRegistered: desktop
  });
  if (desktop) context.subscriptions.push(...require('./typed-pairs').registerTypedPairs(vscode));
  // Reformat Code for SQL (docs/desktop-05020-sql-layout.md). What it asks for is there when it lays something out.
  const { createSqlFormatter, dialectFinder } = require('./db/sql-code-style');
  const sqlContext = { modesOf: document => sqlAnalysis?.catalogOf(document)?.sqlMode,
    dialectOf: dialectFinder({ database, analysisOf: () => sqlAnalysis, fileDialect: uri => sqlFileDialect(uri), providerOf: document => savedProfileOf(database.consoleSourceId(document))?.provider }) };
  const sqlFormatter = createSqlFormatter(vscode, sqlContext);
  if (desktop) java?.defaultFolds?.setSqlContext(sqlContext);
  if (desktop) require('./desktop-editor-shortcuts').registerDesktopEditorShortcuts(vscode, context,
    { getSqlOptions: () => sqlAnalysis?.snapshot(), dialectOf: document => database.liveConsoleDialect(document) ?? (database.describeEditorFile(document.uri) ? 'mysql' : sqlFileDialect(document.uri)),
      sqlFormatter, inspectJavaSurround: async options => activeJavaSourceAnalysis?.inspectSurround(options),
      onScratchCreated: () => dataGripFiles.refresh(), getMode: () => workspaceMode === 'datagrip' ? 'database' : 'java' });
  context.subscriptions.push(navigation);
  if (desktop) context.subscriptions.push(require('./desktop-recent-working-tree').registerRecentWorkingTreeChanges(vscode));
  if (desktop) { localHistory = require('./local-history-vscode').registerLocalHistory(vscode, { context }); context.subscriptions.push(localHistory); }
  if (desktop) context.subscriptions.push(require('./bookmarks-vscode').registerBookmarks(vscode, context));
  const changelists = require('./vcs/changelists-vscode').registerChangelists(context, vscode);
  context.subscriptions.push(changelists);
  if (desktop) {
    context.subscriptions.push(require('./external-diff-vscode').registerExternalDiff(vscode));
    const places = { getMode: () => workspaceMode, getMappedGitRoots: () => ideaDirectoryMappings?.mappedGitRoots() ?? null };
    gitWindow = require('./vcs/git-window-vscode').registerGitWindow(context, vscode, places);
    dataGripTodo.useChanges({ read: gitWindow.activeChanges, onDidChange: gitWindow.onDidChange });
    gitToolWindows = require('./vcs/git-tool-windows-vscode').registerGitToolWindows(context, vscode, { ...places, onMappingsChanged: gitWindow.changed });
    if (desktop) context.subscriptions.push(require('./vcs/file-tracking-vscode').registerFileTracking(vscode));
    context.subscriptions.push(gitWindow, gitToolWindows);
  }
  if (desktop) {
    const codeVision = require('./code-vision-vscode').registerCodeVision(vscode, { java, output: java.output }), { engineOf, onDidChangeModel } = require('./project-model-changes');
    // The project model is read again when the Java engine has finished indexing: from then on it counts, and so does another engine.
    context.subscriptions.push(codeVision, onDidChangeModel(java.workbench, projects => [engineOf(java), projects], codeVision.changed));
  }
  const codeReview = require('./vcs/code-review-vscode').registerCodeReview(context,vscode);
  context.subscriptions.push(codeReview);
  const codeModel = allows('codeModel') ? require('./ai/editor-model-vscode').registerEditorModel(vscode) : undefined;
  const sshWorkspace = require('./remote/ssh-workspace-vscode').registerSshWorkspace(context, vscode, { getLocalJava: () => java });
  let acpReview;
  if (allows('acp')) {
    acpReview = require('./ai/acp-vscode').registerAcpReview(context,vscode);
    acpReview.database = require('./db/acp-database-vscode').registerDatabaseAcp(context,vscode,database);
    acpReview.workspaceEdits = require('./ai/acp-workspace-edit-vscode').registerWorkspaceAcpEdits(context,vscode);
    acpReview.savedSessions = require('./ai/acp-recovery-vscode').registerAcpRecovery(context,vscode);
  }
  if (codeModel) context.subscriptions.push(codeModel);
  const docker = require('./docker/vscode').registerDockerWorkbench(vscode);
  context.subscriptions.push(docker);
  const kubernetes = require('./infra/kubernetes-vscode').registerKubernetesExplorer(context, vscode);
  if (desktop) {
    database.setProjectSourceRoots(() => java.workbench.getSnapshot().projects.flatMap(project => project.sourceRoots));
    database.setProjectImportedProjects(() => java.workbench.getSnapshot().projects);
    const { engineOf, modulesInView, onDidChangeModel } = require('./project-model-changes');
    context.subscriptions.push(onDidChangeModel(java.workbench, projects => [engineOf(java), modulesInView(projects)], () => database.refreshProjectTree()));
    context.subscriptions.push(require('./java/project-build-rows-vscode').registerProjectBuildRows(vscode,
      { getProjects: () => java.workbench.getSnapshot().projects, onDidChange: listener => java.workbench.onDidChange(listener) }));
  }
  const gitWorktrees=require('./vcs/worktree-context-vscode').registerWorktreeContexts(context,vscode,{java,dbConnections});
  context.subscriptions.push(gitWorktrees);
  if (desktop) database.setProjectJavaScratchSource(javaUtilities);
  if (desktop && database.projectTree?.()) context.subscriptions.push(require('./project-new-elements').registerNewElements(context, vscode,
    { ...database.projectTree(), getMode: () => workspaceMode === 'datagrip' ? 'database' : 'java', filesSelection: dataGripFiles.selectedItem,
      copyrightHeader: javaUtilities.defaultCopyrightHeader, refreshFiles: dataGripFiles.refresh, otherPlaces: dataGripFiles.otherPlaces }));
  if (desktop && database.projectTree?.()) context.subscriptions.push(require('./project-files-vscode').registerProjectFiles(context, vscode,
    { ...database.projectTree(), java, getMode: () => workspaceMode === 'datagrip' ? 'database' : 'java', filesSelection: dataGripFiles.selectedItems,
      refreshFiles: dataGripFiles.refresh, otherPlaces: dataGripFiles.otherPlaces }));
  // The dialect a file has from SQL Dialects, for Extract Routine below.
  let sqlFileDialect = () => undefined;
  // Reformat Code on a file or directory row of the Files window (src/project-reformat-vscode.js).
  if (desktop) {
    const filesReformat = require('./project-reformat-vscode').createFilesReformat(vscode, { filesSelection: dataGripFiles.selectedItems, isDisposed: () => false });
    context.subscriptions.push(vscode.commands.registerCommand('rocketbrain.db.files.reformatCode', async item => {
      try { return await filesReformat.reformatCode(item); } catch (error) { void vscode.window.showErrorMessage(`Reformat Code: ${error.message}`); }
    }));
    // Compare With… on a file or directory row of the Files window (src/project-compare-vscode.js).
    const filesCompare = require('./project-compare-vscode').createFilesCompare(vscode, { filesSelection: dataGripFiles.selectedItems, isDisposed: () => false });
    context.subscriptions.push(filesCompare, vscode.commands.registerCommand('rocketbrain.db.files.compareWith', async item => {
      try { return await filesCompare.compareWith(item); } catch (error) { void vscode.window.showErrorMessage(`Compare With: ${error.message}`); }
    }), vscode.commands.registerCommand('rocketbrain.db.files.compareFileWithEditor', async item => {
      try { return await filesCompare.compareFileWithEditor(item); } catch (error) { void vscode.window.showErrorMessage(`Compare File with Editor: ${error.message}`); }
    }));
    // Change Dialect (…) to… on an SQL file of the Files window (src/db/sql-dialects-vscode.js).
    const sqlDialects = require('./db/sql-dialects-vscode').registerSqlDialects(vscode, { getMode: () => workspaceMode, workspaceState: context.workspaceState, filesSelection: dataGripFiles.selectedItem, database });
    context.subscriptions.push(sqlDialects);
    sqlFileDialect = uri => sqlDialects.dialectIdFor(uri);
    dbConnections.attachSqlFileDialect?.(sqlFileDialect);
    // Attach Data Source on an SQL file of the Files window (src/db/attach-data-source-vscode.js).
    context.subscriptions.push(require('./db/attach-data-source-vscode').registerAttachDataSource(vscode, { getMode: () => workspaceMode, database,
      sources: dataGripFiles.dataSources, fileDialect: uri => sqlDialects.dialectIdFor(uri), filesSelection: dataGripFiles.selectedItems, refresh: dataGripFiles.refresh }));
  }
  if (desktop && database.projectTree?.()) require('./find-in-files-vscode').registerFindInFiles(context, vscode,
    { ...database.projectTree(), fileScopes: fileScopes(), specialRoots: dataGripFiles.specialRoots, filesSelection: dataGripFiles.selectedItem,
      otherPlaces: dataGripFiles.otherPlaces, excluded: () => dataGripProjectAnalysis?.excludedFolders() ?? [], hierarchy: (uri, name) => javaNavigation?.hierarchy?.family(uri, name), libraryTexts: java?.libraryTexts?.(() => database.projectTree().project.externalLibraries()),
      getMode: () => workspaceMode === 'datagrip' ? 'database' : 'java' });
  const httpTools = require('./http/vscode').registerHttpTools(context, vscode, { java, getMode: () => workspaceMode });
  if (desktop) require('./markup/vscode').registerMarkupTools(context, vscode);
  const webdav = require('./http/webdav-vscode').registerWebDav(context,vscode);
  context.subscriptions.push(webdav);
  const sftpDeployment = require('./remote/sftp-deploy-vscode').registerSftpDeployment(context, vscode);
  context.subscriptions.push(sftpDeployment);
  const ftpsDeployment = require('./remote/ftps-deploy-vscode').registerFtpsDeployment(vscode);
  context.subscriptions.push(ftpsDeployment);
  const deploymentChanges = require('./remote/deployment-watch-vscode').registerDeploymentWatch(vscode,
    { sftp: sftpDeployment, ftps: ftpsDeployment, webdav });
  context.subscriptions.push(deploymentChanges);
  const openApi = require('./http/openapi-vscode').registerOpenApiTools(context,vscode);
  context.subscriptions.push(httpTools,openApi);
  const jpa = require('./jpa/vscode').registerJPAFeatures(context, vscode, { catalog: database.databaseCatalog });
  context.subscriptions.push(jpa);
  const jpaScaffold=require('./jpa/entity-scaffold-vscode').registerEntityScaffolding(context,vscode,{database,java});
  context.subscriptions.push(jpaScaffold);
  const analysis = require('./analysis-tree').registerAnalysisTree(context, vscode, { spring: java.spring, jpa });
  context.subscriptions.push(analysis);
  const sqlAnalysisOutput = vscode.window.createOutputChannel('Rocketbrain SQL');
  // What a SQL file without a data source is completed, checked and followed with (known-names.js).
  const sqlStructures = desktop ? require('./db/sql-suggest-vscode').keptStructures(vscode, vscode.Uri.joinPath(context.globalStorageUri, 'sql-structures'), { contents: activeSourceContents, profileOf: savedProfileOf }) : undefined;
  // The field of the Evaluate window is read as the console it belongs to.
  const consoles = desktop ? require('./db/evaluate-field').withEvaluateFields(vscode, database) : database;
  const sqlFiles = { dialectIdFor: uri => sqlFileDialect(uri), isDatabaseMode: () => workspaceMode === 'datagrip', ownFiles: document => dbConnections?.ddlSources?.filesOf(document),
    hasSource: document => Boolean(consoles.consoleSourceId?.(document) || consoles.describeEditorFile(document.uri) || consoles.liveConsoleDialect(document) || database.isManagedSql?.(document)) };
  const sqlNames = desktop ? require('./db/known-names').createKnownNames({ dataSources: dataGripFiles.dataSources, sources: database.sources, live: () => dbConnections?.liveConsoles, kept: id => sqlStructures.read(id) }) : undefined;
  dbConnections?.ddlSources?.attachCompletion(document => workspaceMode === 'datagrip' && Boolean(dbConnections.ddlSources.filesOf(document)?.id));
  sqlAnalysis=require('./db/sql-vscode').registerSQLAnalysis(context,vscode,{fileNames:sqlNames&&require('./db/known-names').createFileNames({names:sqlNames,...sqlFiles}),definitionIn:(id,target)=>treeObjects?.locateIn(id,target),catalog:database.databaseCatalog,catalogSnapshot:database.catalogSnapshot,onDidChangeDatabase:database.onDidChangeDatabase,output:sqlAnalysisOutput,
    joinCatalog:database.joinCompletionCatalog,joinLogicalRelationships:database.joinLogicalRelationships,
    objectDefinition:objectSources.definition,managedObjectDefinition:objectSources.definitionForManagedConsole,
    objectColumnOrigin:objectSources.columnOrigin,liveCatalogIdentity:database.liveCatalogIdentity,
    completeRelations:objectSources.completeRelations,confirmObjectReference:objectSources.confirmObjectReference,
    routineArgumentTypes:database.routineArgumentTypes,captureProfileSqlTypeCatalog:database.captureProfileSqlTypeCatalog,
    captureManagedSqlResolveCatalog:database.captureManagedSqlResolveCatalog,
    isManagedSql:database.isManagedSql,managedResolveMode:database.managedResolveMode,
    openTableData:database.openTableData,revealDatabaseObject:database.revealDatabaseObject,
    isProfileConsole:consoles.isProfileSql,sourceDefinition:(document,target)=>treeObjects?treeObjects.locateDefinition(document.uri,target):undefined,onDidChangeSqlFileProfile:database.onDidChangeSqlFileProfile,
    profileCatalog:consoles.profileCatalog,liveDialect:consoles.liveConsoleDialect,onDidChangeProfileSessions:database.onDidChangeProfileSessions,
    sources:database.sources,editorSource:consoles.editorSource,
    readOnlyOf: require('./db/read-only-consoles').readOnlyConsoles(consoles, savedProfileOf), providerOf: document => savedProfileOf(consoles.consoleSourceId(document))?.provider,
    isProjectExcluded: uri => dataGripProjectAnalysis?.isExcluded(uri?.fsPath) === true,
    knownTable: (document, name) => dbConnections.ddlSources?.knows(document, name) === true, onKnownTablesChanged: dbConnections.ddlSources?.onDidChange,
    onProjectExclusionsChanged: dataGripProjectAnalysis?.onDidChangeExclusions,desktop,
    inspectionOn: code => inspections?.reportsCode('sql', code) === true, onInspectionsChanged: inspections?.onDidChange});
  if (desktop) context.subscriptions.push(require('./db/desktop-db-keymap-vscode').registerDesktopDbKeymap(vscode,
    { database, objectSources, dbConnections, schemaCatalog, sqlAnalysis, dbAuthoring,
      dialectOf: document => database.liveConsoleDialect(document) ?? (database.describeEditorFile(document.uri) ? 'mysql' : sqlFileDialect(document.uri)) }));
  if (desktop) context.subscriptions.push(require('./db/sql-documentation-vscode').registerSqlDocumentation(vscode, sqlAnalysis,
    { database, dbConnections, sized: database.sendDocumentationSize, virtualObjects }));
  if (desktop) context.subscriptions.push(require('./db/sql-intentions-vscode').registerSqlIntentions(vscode, { database: consoles, sources: database.sources,
    consoleCatalog: sqlAnalysis.consoleCatalog, sqliteCatalog: () => sqlite.intentionCatalog(), readOnly: sqlAnalysis.analysisOnly,
    consoleDialect: uri => dbConnections?.liveConsoles?.ofFile(consoles.consoleUri(uri))?.dialect, virtualObjects }));
  if (desktop) context.subscriptions.push(require('./db/sql-suggest-vscode').registerSqlSuggestions(vscode, { globalState: context.globalState, structures: sqlStructures, catalogOf: document => { const catalog = sqlAnalysis.catalogOf(document); return virtualObjects ? virtualObjects.withKeys(catalog, consoles.consoleSourceId?.(document)) : catalog; }, idOf: document => consoles.consoleSourceId?.(document),
    otherSchemas: require('./db/other-schemas').createOtherSchemas({ sources: database.sources, reader: consoles.profileCatalog }),
    knownOf: require('./db/known-names').knownOfFiles({ names: sqlNames, ...sqlFiles }),
    dialectOf: document => consoles.liveConsoleDialect(document) ?? (consoles.describeEditorFile(document.uri) ? 'mysql' : sqlFileDialect(document.uri)),
    sourceOf: document => dbConnections?.liveConsoles?.ofFile(consoles.consoleUri(document.uri))?.name ?? sourceNameOf(consoles.consoleSourceId?.(document)) ?? consoles.describeEditorFile(document.uri)?.label?.split(' · ')[0] ?? database.activeConnectionProfile?.()?.name }));
  else context.subscriptions.push(require('./db/live/console-completion').registerLiveCompletion(vscode, { dialectOf: database.liveConsoleDialect, catalogOf: sqlAnalysis.consoleCatalog }));
  if (desktop) context.subscriptions.push(require('./db/notifications-vscode').registerDatabaseNotifications(vscode));
  context.subscriptions.push(require('./live-templates').registerLiveTemplates(vscode, { isDesktop: desktop,
    releaseOf: document => require('./java/editor-statements-vscode').languageRelease(java, document.uri.fsPath),
    dialectOf: document => database.liveConsoleDialect(document) ?? (sqlAnalysis.consoleCatalog?.(document)?.dialect || { 'rocketbrain-sqlite': 'sqlite', 'duckdb-sql': 'duckdb' }[document.languageId] || 'mysql') }));
  context.subscriptions.push(sqlAnalysis, sqlAnalysisOutput);
  if (desktop) {
    sqlInlayHints = require('./db/sql-inlay-hints-vscode').registerSqlInlayHints(vscode, {
      getMode: () => workspaceMode, catalogSnapshot: database.catalogSnapshot, sources: database.sources,
      isProfileSql: database.isProfileSql,
      captureProfileSqlCatalog: database.captureProfileSqlCopyCatalog,
      onDidChangeDatabase: database.onDidChangeDatabase,
      onDidChangeProfileSessions: database.onDidChangeProfileSessions,
      onDidChangeSqlFileProfile: database.onDidChangeSqlFileProfile
    });
    context.subscriptions.push(sqlInlayHints);
  }
  if (desktop) context.subscriptions.push(require('./db/sql-structure-vscode').registerSqlStructure(vscode, sqlAnalysis.snapshot, { globalState: context.globalState, onDidChange: sqlAnalysis.onDidChange,
    dialectOf: document => database.liveConsoleDialect(document) ?? (database.describeEditorFile(document.uri) ? 'mysql' : sqlFileDialect(document.uri)) }));
  const sqlCollations = require('./db/sql-collation-vscode').registerSqlCollations(vscode, {
    database, virtualActive: sqlAnalysis.virtualActive, onDidChangeAnalysis: sqlAnalysis.onDidChange
  });
  context.subscriptions.push(sqlCollations);
  const sqlEditing=require('./db/sql-editing-vscode').registerSqlEditing(context,vscode,{database,sqlAnalysis,formatter:sqlFormatter,sources:database.sources,
    captureDeclarationReference:objectSources.captureDeclarationReference,openDesigner:dbAuthoring.openDesigner});
  context.subscriptions.push(sqlEditing);
  const schemaRename=require('./db/schema-vscode').registerSchemaRename(context,vscode,{database,sqlAnalysis});
  activeSchemaRename=schemaRename;context.subscriptions.push(schemaRename);
  let scriptRuns;
  const treeObjects = desktop && require('./db/tree-objects-vscode').registerTreeObjects(context, vscode, { database, dbConnections, objectSources, virtualObjects, renames: () => schemaRename, memory: context.globalState, scripts: () => scriptRuns, usages: () => sqlUsages?.forRename,
    speakers: uri => { const id = sqlFileDialect(uri), engines = require('./db/attach-data-source-vscode').enginesOfDialect(id) ?? []; return id ? dataGripFiles.dataSources().filter(({ engine }) => engines.includes(engine)).map(source => source.id) : undefined; } });
  if (desktop) { database.attachRowExport(treeObjects.exportGrid, treeObjects.copyGrid); database.attachQueryConsole?.(treeObjects.openConsole); }
  if (desktop) dbConnections.attachSearchTabs?.({ stored: treeObjects.stored });
  if (desktop) dbConnections.ddlSources?.attachObjects(treeObjects.dumpOf);
  // Full-text Search shows the definitions the sources give, as Database Explorer does.
  if (desktop) context.subscriptions.push(require('./db/full-text-search-vscode').registerFullTextSearch(vscode, { context, database, live: () => dbConnections.liveConsoles, nameOf: sourceNameOf,
    definition: async ({ family, id, item, schema, name, kind }) => {
      if (family === 'mysql') { const text = await objectSources.sourceReaders(id).script({ kind, schema, name }); return typeof text === 'string' && text ? (text.startsWith('--') ? text : `-- auto-generated definition\n${text}`) : undefined; }
      if (item?.engine === 'sqlite') return (await require('./db/sqlite-profile-tree').readDefinition(item.route().file, name)).text;
      return undefined;
    } }));
  // A console or a file of a data source speaks the engine of it (MySQL for MySQL and MariaDB); any other file the dialect of SQL Dialects.
  if (desktop) context.subscriptions.push(require('./db/sql-refactoring-vscode').registerSqlRefactorings(vscode, { database, sqlAnalysis, formatter: sqlFormatter,
    dialectOf: document => database.liveConsoleDialect(document) ?? (database.describeEditorFile(document.uri) ? 'mysql' : sqlFileDialect(document.uri)) }));
  // Evaluate Expression… of a console (docs/desktop-04780-evaluate-expression.md).
  if (desktop) context.subscriptions.push(require('./db/sql-evaluate-vscode').registerSqlEvaluate(vscode, { database, sqlAnalysis, ddlTables: async document => dbConnections.ddlSources?.tables(document) ?? [],
    dialectOf: document => database.liveConsoleDialect(document) ?? (database.describeEditorFile(document.uri) ? 'mysql' : sqlFileDialect(document.uri)) }));
  // Find Usages and Show Usages of SQL in the Find window (docs/desktop-04580-sql-find-usages.md).
  if (desktop) {
    const usages = require('./db/sql-usages-vscode').registerSqlUsages(vscode, { context, database, live: () => dbConnections.liveConsoles, sources: database.sources }), definitions = require('./db/definition-popup-vscode').registerDefinitionPopup(vscode); sqlUsages = usages;
    context.subscriptions.push(usages, definitions, require('./db/sql-quick-definition-vscode').registerSqlQuickDefinition(vscode, { lookUp: usages.underCaret, treeObjects, definitions }),
      require('./db/tree-keys-vscode').registerTreeKeys(vscode, { database, dbConnections, treeObjects, definitions, revealSource: explorerRows.revealSource }),
      ...database.sources ? [require('./db/server-objects-vscode').registerServerObjects(vscode, { database, objectSources, openConsole: treeObjects.openConsole })] : [],
      require('./db/name-rows-vscode').registerNameRows(vscode, { database, treeObjects, namesOf: row => treeObjects.places.ofId(dbConnections.liveConsoles.ofNode(row)?.id).names }));
  }
  const sqlScripts=require('./db/sql-script-vscode').registerSqlScripts(context,vscode,{database,analysisOnly:sqlAnalysis.analysisOnly});
  activeSqlScripts=sqlScripts;context.subscriptions.push(sqlScripts);
  if (desktop) {
    const configurations = require('./db/sql-run-configurations-vscode').registerSqlRunConfigurations(context, vscode,
      { database, dbConnections, places: treeObjects.places, runTask: options => java.runTask(options), runs: () => java.requestRuns?.(),
        filesSelection: () => dataGripFiles.selectedItem() });
    // Database Script of Run/Debug Configurations runs through them.
    scriptRuns = java.databaseScripts = configurations.scriptRuns;
    context.subscriptions.push(configurations, require('./db/sql-file-move').registerSqlFileMove(vscode,
      { database, configurations, getMode: () => workspaceMode }));
  }
  const sqlNotebook = allows('sqlNotebook') ? require('./db/sql-notebook-vscode').registerSqlNotebook(vscode, { database }) : undefined;
  if (sqlNotebook) context.subscriptions.push(sqlNotebook);
  const jupyter = require('./python/jupyter-vscode').registerJupyter(vscode);
  context.subscriptions.push(jupyter);
  const python = require('./python/python-vscode').registerPython(vscode);
  const vue = require('./web/vue-vscode').registerVueWorkbench(context, vscode);
  const react = require('./web/react-vscode').registerReactWorkbench(context, vscode);
  const angular = require('./web/angular-vscode').registerAngularWorkbench(context, vscode);
  context.subscriptions.push(python);
  const devContainers = require('./devcontainer/vscode').registerDevContainers(context, vscode, java);
  context.subscriptions.push(devContainers);
  const schemaComparison=require('./db/schema-diff-vscode').registerSchemaComparison(context,vscode,{
    capture:options=>database.captureSchemaSnapshot(options),
    ofRow:(id,action)=>require('./db/row-action').rowAction(database,id,action),
    chooseOrigin:dbConnections.chooseSchemaComparisonOrigin,
    prepare:request=>database.previewSchemaMigration(request),
    apply:request=>database.applySchemaMigration(request),
    discard:reviewId=>database.discardSchemaMigration(reviewId),
    prepareRebuild:request=>database.previewSchemaRebuild(request),
    applyRebuild:request=>database.applySchemaRebuild(request),
    recoverRebuild:request=>database.recoverSchemaRebuild(request),
    listRecoveries:()=>database.listSchemaRecoveries(),discardRebuild:reviewId=>database.discardSchemaRebuild(reviewId)
  });
  activeSchemaComparison=schemaComparison;context.subscriptions.push(schemaComparison);
  const schemaPrograms=require('./db/schema-programs-vscode').registerSchemaPrograms(context,vscode,{list:()=>database.listSchemaPrograms(),analyze:request=>database.analyzeSchemaPrograms(request),onDidChangeDatabase:database.onDidChangeDatabase});
  activeSchemaPrograms=schemaPrograms;context.subscriptions.push(schemaPrograms);
  const schemaCoordinator = allows('distributedSchema') ? require('./db/schema-coordinator-vscode').registerSchemaCoordinator(context,vscode,{withExclusiveSchemaWork:database.withExclusiveSchemaWork,activityLog:database.activityLog}) : undefined;
  activeSchemaCoordinator = schemaCoordinator;
  if (schemaCoordinator) context.subscriptions.push(schemaCoordinator);
  const streamImports=require('./db/import-stream-vscode').registerStreamImports(context,vscode,{
    backgroundTasks, inspect:request=>database.inspectStreamImport(request),prepare:request=>database.prepareStreamImport(request),
    run:request=>database.runStreamImport(request),commit:request=>database.commitStreamImport(request),
    rollback:request=>database.rollbackStreamImport(request),discard:reviewId=>database.discardStreamImport(reviewId),
    pending:()=>database.pendingStreamImports(),tables:()=>database.schema().filter(table=>table.kind==='table'&&String(table.engine).toUpperCase()==='INNODB'&&!table.name.startsWith('__rb_')),dispose:()=>database.disposeStreamImports()
  });
  activeStreamImports=streamImports;context.subscriptions.push(streamImports);
  context.subscriptions.push(database.onDidChangeDatabase(() => { jpa.invalidateCatalog(); analysis.clearCatalog(); }));
  const wsl = require('./remote/wsl-vscode').registerWslWorkbench(vscode);
  context.subscriptions.push(wsl);
  wsl.javaDebug = require('./remote/wsl-java-debug-vscode').registerWslJavaDebug(vscode, wsl, () => java);
  context.subscriptions.push(wsl.javaDebug);
  const contextActions = allows('contextActions') ? require('./context-actions').registerContextActions(vscode, context, { database, java }) : undefined;
  const keyboardProfile = allows('keyboardProfile') ? require('./keyboard-profile-vscode').registerKeyboardProfile(vscode,context) : undefined;
  await require('./desktop-updater-vscode').registerDesktopUpdater(context, vscode);
  if (contextActions) context.subscriptions.push(contextActions);
  if (keyboardProfile) context.subscriptions.push(keyboardProfile);
  return { ...database, navigation, contextActions, keyboardProfile, duckdb, sqlite, mongoDb, jdbc, java, javaTesting, javaTestResults, javaUtilities, javaNavigation, javaEditing, javaInspections, javaSourceAnalysis, jvmDiagnostics, httpTools, webdav, sftpDeployment, ftpsDeployment, deploymentChanges, openApi, jpa, jpaScaffold, analysis, sqlAnalysis, sqlCollations, sqlEditing, embeddedLanguage, schemaRename, sqlScripts, sqlNotebook, jupyter, python, vue, react, angular, devContainers, schemaComparison, streamImports, tableTransfer, schemaPrograms, schemaCoordinator, schemaDiagrams, schemaDdlExport, sqlGenerator, dataGripProjects, dataGripFiles, tabularFiles, dbConnections, dbAuthoring, dbSessionTools, dbAdmin, lazyCatalog, objectSources, routineCalls, schemaCatalog, databaseSearch, explainPlans, localSqlAssistant, sqlProposalReview, springProjects, springRegistration, gitWorktrees, gitToolWindows, changelists, codeReview, codeModel, sshWorkspace, acpReview, docker, kubernetes, federation, workspaceDataSource, wsl };
  } catch (error) {
    const startupOutput = vscode.window.createOutputChannel('Rocketbrain Startup');
    context.subscriptions.push(startupOutput);
    startupOutput.appendLine(`Optional tools could not finish loading: ${error?.stack || error}`);
    if (projectProfileError === error) {
      require('./db/project-profile-recovery-vscode').reportProjectProfileFailure(vscode, startupOutput, error);
    } else {
      void vscode.window.showErrorMessage('Some tools could not start. Java navigation remains available; see Rocketbrain Startup output.');
    }
    return { java, database };
  }
}
async function deactivate() {
  // Code OSS ends this process after six seconds, whatever still waits below.
  require('./java/process-end').endSoon();
  const sourceAnalysis=activeJavaSourceAnalysis;
  activeJavaSourceAnalysis=undefined;
  if(sourceAnalysis)await sourceAnalysis.dispose();
  const inspections=activeJavaInspections;
  activeJavaInspections=undefined;
  if(inspections)await inspections.dispose();
  const diagnostics=activeJvmDiagnostics;
  activeJvmDiagnostics=undefined;
  if(diagnostics)await diagnostics.dispose();
  const transfer=activeTableTransfer;
  activeTableTransfer=undefined;
  if(transfer)await transfer.dispose();
  const ddlExport = activeSchemaDdlExport;
  activeSchemaDdlExport = undefined;
  if (ddlExport) await ddlExport.dispose();
  const diagrams = activeSchemaDiagrams;
  activeSchemaDiagrams = undefined;
  if (diagrams) await diagrams.dispose();
  const sessionTools = activeDbSessionTools;
  activeDbSessionTools = undefined;
  if (sessionTools) await sessionTools.dispose();
  const connections=activeDbConnections;activeDbConnections=undefined;if(connections)await connections.dispose();
  const authoring=activeDbAuthoring;activeDbAuthoring=undefined;if(authoring)await authoring.dispose();
  const springProjects=activeSpringProjects;activeSpringProjects=undefined;if(springProjects)await springProjects.dispose();
  const coordinator=activeSchemaCoordinator;activeSchemaCoordinator=undefined;if(coordinator)await coordinator.dispose();
  const programs=activeSchemaPrograms;activeSchemaPrograms=undefined;if(programs)await programs.dispose();
  const imports=activeStreamImports;activeStreamImports=undefined;if(imports)await imports.dispose();
  const scripts=activeSqlScripts;activeSqlScripts=undefined;if(scripts)await scripts.dispose();
  const comparison=activeSchemaComparison;activeSchemaComparison=undefined;if(comparison)await comparison.dispose();
  const schemaRename=activeSchemaRename;activeSchemaRename=undefined;if(schemaRename)await schemaRename.dispose();
  const java = activeJava;
  const navigation = activeJavaNavigation;
  activeJavaNavigation = undefined;
  if (navigation) navigation.dispose();
  const utilities = activeJavaUtilities;
  activeJavaUtilities = undefined;
  const testing=activeJavaTesting;activeJavaTesting=undefined;
  activeJava = undefined;
  if (utilities) await utilities.dispose();
  if(testing)await testing.dispose();
  if (java) await java.dispose();
  const database=activeDatabase;activeDatabase=undefined;if(database)await database.dispose();
  // What waits to be written is written before the window goes.
  const contents=activeSourceContents;activeSourceContents=undefined;if(contents)await contents.dispose();
}
module.exports = { activate, deactivate };
