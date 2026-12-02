'use strict';
const vscodeApi = require('vscode');
const { registerNavigation } = require('./navigation');
const { registerJavaFeatures } = require('./java');
const { createDesktopExtensionProfile } = require('./desktop-extension-profile');
const { ProjectTree } = require('./project-tree');

class SchemaTree {
  constructor(state) { this.state = state; this.events = new vscodeApi.EventEmitter(); this.onDidChangeTreeData = this.events.event; }
  attachConnectionTree(tree) {
    this.connectionChanges?.dispose();
    this.connectionTree = tree;
    this.connectionChanges = tree.onDidChangeTreeData(() => this.refresh());
    this.refresh();
  }
  attachJdbcSource(source) { this.jdbcSource = source; this.refresh(); }
  getTreeItem(item) { return item; }
  getParent(item) { return item.parent; }
  getChildren(parent) {
    if (parent?.kind?.startsWith('jdbc-')) return this.jdbcSource?.getChildren(parent) || [];
    if (parent?.kind === 'group') return (this.connectionTree?.getChildren(parent) || []).map(item => {
      if (this.state.mysql && item.profileId === this.state.profile?.id) {
        item.collapsibleState = vscodeApi.TreeItemCollapsibleState.Collapsed;
      }
      return item;
    });
    if (parent?.kind === 'profile') {
      const sessions = this.connectionTree?.getChildren(parent) || [];
      return this.state.mysql && this.state.profile?.id === parent.profileId
        ? [...sessions, ...this.tableItems(parent)] : sessions;
    }
    if (!parent) {
      const groups = this.connectionTree?.getChildren() || [];
      const savedActive = this.state.profile?.id && groups.some(group =>
        this.connectionTree.getChildren(group).some(profile => profile.profileId === this.state.profile.id));
      const jdbc = this.jdbcSource?.getChildren() || [];
      if ((!this.state.mysql || savedActive) && !this.state.sampleData) return [...groups, ...jdbc];
      const root = new vscodeApi.TreeItem(this.state.label, vscodeApi.TreeItemCollapsibleState.Expanded);
      root.id = JSON.stringify([this.state.tableLayoutConnection ?? 'database']);
      root.kind = 'database'; root.contextValue = 'rocketbrain.database'; root.iconPath = new vscodeApi.ThemeIcon('database'); root.description = this.state.mysql ? 'MySQL / MariaDB · console sessions' : 'SQLite · sample data'; return [root, ...groups, ...jdbc];
    }
    if (parent.kind === 'database') return this.tableItems(parent);
    return (parent.table?.columns || []).map(col => {
      const item = new vscodeApi.TreeItem(col.name);
      item.id = JSON.stringify([this.state.tableLayoutConnection ?? 'database', parent.table.name, col.name]); item.parent = parent;
      item.description = col.type + (col.primaryKey ? ' · PK' : '');
      item.iconPath = new vscodeApi.ThemeIcon(col.primaryKey ? 'key' : 'symbol-field');
      item.contextValue = 'rocketbrain.tableColumn';
      item.table = parent.table;
      item.column = col;
      return item;
    });
  }
  tableItems(parent) {
    const stale = new Map((this.state.metadata?.refresh?.staleObjects ?? []).map(item => [item.name, item.reason]));
    return this.state.schema.map(table => {
      const item = new vscodeApi.TreeItem(table.name, vscodeApi.TreeItemCollapsibleState.Collapsed);
      item.id = JSON.stringify([this.state.tableLayoutConnection ?? 'database', table.name]); item.parent = parent;
      item.kind = 'table'; item.contextValue='rocketbrain.table'; item.table = table; item.iconPath = new vscodeApi.ThemeIcon('table');
      item.description = `${table.columns.length} columns` + (stale.has(table.name) ? ' · last known' : '');
      if (stale.has(table.name)) item.tooltip = stale.get(table.name);
      item.command = { command: 'rocketbrain.openTable', title: 'Preview Table', arguments: [table.name] }; return item;
    });
  }
  refresh() { this.events.fire(); }
  dispose() { this.connectionChanges?.dispose(); this.events.dispose(); }
}
let activeJava,activeJavaTesting,activeJavaUtilities,activeJavaNavigation,activeJavaInspections,activeJavaSourceAnalysis,activeJvmDiagnostics,activeSchemaRename,activeSqlScripts,activeSchemaComparison,activeStreamImports,activeTableTransfer,activeSchemaPrograms,activeSchemaCoordinator,activeSchemaDiagrams,activeSchemaDdlExport,activeDatabase,activeDbConnections,activeDbAuthoring,activeDbSessionTools,activeSpringProjects;
let activeAgentSessions;
async function activate(context) {
  const { vscode, allows, desktop } = createDesktopExtensionProfile(vscodeApi, context);
  if (desktop) require('./desktop-settings-import').registerDesktopSettingsImport(context, vscode);
  if (desktop) context.subscriptions.push(require('./desktop-git-widget').registerDesktopGitWidget(vscode));
  if (desktop) context.subscriptions.push(require('./git/clone-vscode').registerCloneRepository(context, vscode));
  if (desktop) context.subscriptions.push(require('./java/new-project-vscode').registerNewProject(vscode, { context }));
  let workspaceMode;
  const agentSessions = desktop && require('./ai/agent-sessions-vscode').registerAgentSessions(context, vscode,
    { getMode: () => workspaceMode });
  activeAgentSessions = agentSessions;
  if (agentSessions) context.subscriptions.push(agentSessions);
  const backgroundTasks = desktop && require('./desktop-background-tasks').registerDesktopBackgroundTasks(vscode,
    { getMode: () => workspaceMode });
  if (backgroundTasks) context.subscriptions.push(backgroundTasks);
  let sqlAnalysis;
  const database = await require("./database-workbench").registerDatabaseWorkbench(context, vscode, ProjectTree, SchemaTree,
    document=>sqlAnalysis?.virtualActive(document),document=>sqlAnalysis?.analysisOnly(document),
    { sampleData: allows('sampleData'), datasetWorkflows: allows('datasetWorkflows'), desktop, backgroundTasks });
  activeDatabase=database;
  const duckdb = require('./db/duckdb-vscode').registerDuckDb(context, vscode);
  const sqlite = require('./db/sqlite-file-vscode').registerSqliteFile(context, vscode, database);
  const mongoDb = require('./db/mongodb-vscode').registerMongoDb(context, vscode);
  const jdbc = require('./db/jdbc-vscode').registerJdbc(vscode, context, database);
  const oracleDebugger = desktop && require('./db/oracle-debug/probe-workbench').registerOracleProbeWorkbench(vscode,
    { jdbc, getMode: () => workspaceMode });
  if (oracleDebugger) context.subscriptions.push(oracleDebugger);
  const embeddedLanguage = require('./db/embedded-language-vscode').registerEmbeddedLanguage(vscode, { catalogSnapshot: database.catalogSnapshot });
  context.subscriptions.push(embeddedLanguage);
  const dbConnections=require('./db/connection-profiles-vscode').registerConnectionProfiles(context,vscode,{database,desktop});activeDbConnections=dbConnections;
  database.attachSavedConnectionTree(dbConnections.tree);
  const dataGripProjects = require('./db/datagrip-projects-vscode').registerDataGripProjects(context, vscode,
    { isDataGripMode: () => workspaceMode === 'datagrip' });
  const dataGripFiles = require('./db/datagrip-files-vscode').registerDataGripFiles(context, vscode,
    { database, dbConnections });
  const tabularFiles = require('./db/tabular-file-vscode').registerTabularFiles(context, vscode);
  context.subscriptions.push(dataGripProjects, dataGripFiles, tabularFiles);
  const federation = require('./db/federated-select-vscode').registerFederatedSelect(vscode, dbConnections);
  context.subscriptions.push(federation);
  const dbAuthoring=require('./db/db-authoring-vscode').registerDatabaseAuthoring(context,vscode,{database});activeDbAuthoring=dbAuthoring;
  const dbSessionTools = require('./db/session-tools-vscode').registerDbSessionTools(context, vscode, { database, desktop });
  activeDbSessionTools = dbSessionTools;
  context.subscriptions.push(dbSessionTools);
  const dbAdmin=require('./db/database-admin-vscode').registerDatabaseAdmin(context,vscode,{database});
  context.subscriptions.push(dbAdmin);
  const lazyCatalog=require('./db/lazy-catalog-vscode').registerLazyCatalog(context,vscode,{database});
  const objectSources = require('./db/object-source-vscode').registerObjectSources(vscode, { database,
    captureFileUsages: (...args) => sqlAnalysis.captureCatalogFileUsages(...args) });
  database.setResultObjectDefinition(objectSources.definition);
  const routineCalls = require('./db/routine-call-vscode').registerRoutineCalls(vscode, { database });
  context.subscriptions.push(routineCalls);
  const schemaCatalog = require('./db/schema-catalog-vscode').registerSchemaCatalog(context, vscode, { database, objectSources, desktop });
  database.setCatalogReveal(schemaCatalog.reveal);
  const databaseSearch = require('./db/unified-search-vscode').registerUnifiedSearch(context, vscode, { database, objectSources, schemaCatalog, desktop });
  const explainPlans=require('./db/explain-plan-vscode').registerExplainPlans(context,vscode,{database});
  let localSqlAssistant, sqlProposalReview;
  if (allows('sqlAssistant')) {
    localSqlAssistant = require('./db/local-sql-assistant-vscode').registerLocalSqlAssistant(context, vscode, database);
    localSqlAssistant.grounded = require('./db/local-sql-grounding-vscode').registerGroundedSqlAssistant(context, vscode, database);
    sqlProposalReview = require('./db/sql-proposal-review-vscode').registerSqlProposalReview(context, vscode, database);
  }
  context.subscriptions.push(lazyCatalog,objectSources,schemaCatalog,explainPlans);
  const tableTransfer=require('./db/table-transfer-vscode').registerTableTransfer(context,vscode,{database,backgroundTasks});
  activeTableTransfer=tableTransfer;
  context.subscriptions.push(tableTransfer);
  const schemaDiagrams = require('./db/schema-erd-vscode').registerSchemaDiagrams(context, vscode, { database });
  activeSchemaDiagrams = schemaDiagrams;
  context.subscriptions.push(schemaDiagrams);
  const schemaDdlExport = require('./db/schema-ddl-export-vscode').registerSchemaDdlExport(context, vscode, { database });
  activeSchemaDdlExport = schemaDdlExport;
  context.subscriptions.push(schemaDdlExport);
  const sqlGenerator = require('./db/sql-generator-vscode').registerSqlGenerator(context, vscode,
    { database, objectSources, ddlExport: schemaDdlExport });
  context.subscriptions.push(sqlGenerator);
  const navigation = registerNavigation(vscode, context, {
    databaseSearch, hasLiveDatabase: () => Boolean(database.liveCatalogSnapshot()), desktop
  });
  if (desktop) require('./desktop-editor-shortcuts').registerDesktopEditorShortcuts(vscode, context,
    { getSqlOptions: () => sqlAnalysis?.snapshot(), inspectJavaSurround: async options => activeJavaSourceAnalysis?.inspectSurround(options) });
  context.subscriptions.push(navigation);
  if (desktop) context.subscriptions.push(require('./desktop-recent-working-tree').registerRecentWorkingTreeChanges(vscode));
  if (desktop) context.subscriptions.push(require('./bookmarks-vscode').registerBookmarks(vscode, context));
  const changelists = require('./vcs/changelists-vscode').registerChangelists(context, vscode);
  context.subscriptions.push(changelists);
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
  const java = registerJavaFeatures(context, vscode, { backgroundTasks });
  if (desktop) context.subscriptions.push(require('./java/run-configuration-dialog-vscode')
    .registerRunConfigurationDialog(vscode, java.workbench));
  const javaRunTools = desktop && require('./java/run-tools').registerJavaRunTools(vscode,
    { workbench: java.workbench, getMode: () => workspaceMode, backgroundTasks });
  if (javaRunTools) context.subscriptions.push(javaRunTools);
  const gitWorktrees=require('./vcs/worktree-context-vscode').registerWorktreeContexts(context,vscode,{java,dbConnections});
  context.subscriptions.push(gitWorktrees);
  const javaFx = require('./java/javafx-vscode').registerJavaFx(vscode, { java, context });
  java.fx = javaFx;
  context.subscriptions.push(javaFx);
  java.dependencyAdvisories = require('./java/dependency-advisories-vscode').registerDependencyAdvisories(vscode, context);
  context.subscriptions.push(java.dependencyAdvisories);
  activeJava = java;
  const javaInspections=require('./java/inspections-vscode').registerJavaInspections(context,vscode,{java});
  activeJavaInspections=javaInspections;
  context.subscriptions.push(javaInspections);
  const javaSourceAnalysis=require('./java/source-analysis-vscode').registerJavaSourceAnalysis(context,vscode,{java});
  activeJavaSourceAnalysis=javaSourceAnalysis;
  context.subscriptions.push(javaSourceAnalysis);
  const jvmDiagnostics=require('./java/jvm-diagnostics-vscode').registerJvmDiagnostics(context,vscode,{java});
  activeJvmDiagnostics=jvmDiagnostics;
  context.subscriptions.push(jvmDiagnostics);
  const javaNavigation = require('./java/navigation-vscode').registerJavaNavigation(context, vscode, {
    java, inspectCopyReference: javaSourceAnalysis.inspectCopyReference
  });
  activeJavaNavigation = javaNavigation;
  context.subscriptions.push(javaNavigation);
  const javaEditing = require('./java/editing-vscode').registerJavaEditing(context,vscode,{java});
  context.subscriptions.push(javaEditing);
  const javaUtilities = require('./java/utilities-vscode').registerJavaUtilities(context, vscode, { java });
  activeJavaUtilities = javaUtilities;
  context.subscriptions.push(javaUtilities);
  const springRegistration = require('./spring/registration-trace-vscode').registerSpringRegistrationTrace(context, vscode);
  const springProjects=require('./spring/project-vscode').registerSpringProjectTools(context,vscode,{java});activeSpringProjects=springProjects;
  context.subscriptions.push(java);
  const javaTesting=require('./java/testing-vscode').registerJavaTesting(context,vscode,{java,backgroundTasks});
  activeJavaTesting=javaTesting;context.subscriptions.push(javaTesting);
  if (desktop) context.subscriptions.push(require('./java/context-launch-vscode').registerJavaContextLaunch(vscode,
    {java,testing:javaTesting,getMode:()=>workspaceMode}));
  const httpTools = require('./http/vscode').registerHttpTools(context,vscode);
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
  sqlAnalysis=require('./db/sql-vscode').registerSQLAnalysis(context,vscode,{catalog:database.databaseCatalog,catalogSnapshot:database.catalogSnapshot,onDidChangeDatabase:database.onDidChangeDatabase,output:sqlAnalysisOutput,
    joinCatalog:database.joinCompletionCatalog,joinLogicalRelationships:database.joinLogicalRelationships,
    objectDefinition:objectSources.definition,objectColumnOrigin:objectSources.columnOrigin,liveCatalogIdentity:database.liveCatalogIdentity,
    completeRelations:objectSources.completeRelations,confirmObjectReference:objectSources.confirmObjectReference,
    routineArgumentTypes:database.routineArgumentTypes,captureProfileSqlTypeCatalog:database.captureProfileSqlTypeCatalog,
    openTableData:database.openTableData,revealDatabaseObject:database.revealDatabaseObject,
    isProfileConsole:database.isProfileSql,onDidChangeSqlFileProfile:database.onDidChangeSqlFileProfile,desktop});
  if (desktop) context.subscriptions.push(require('./db/desktop-db-keymap-vscode').registerDesktopDbKeymap(vscode,
    { database, objectSources, dbConnections, schemaCatalog, sqlAnalysis, dbAuthoring }));
  context.subscriptions.push(sqlAnalysis, sqlAnalysisOutput);
  if (desktop) context.subscriptions.push(require('./db/sql-structure-vscode').registerSqlStructure(vscode, sqlAnalysis.snapshot));
  const sqlCollations = require('./db/sql-collation-vscode').registerSqlCollations(vscode, {
    database, virtualActive: sqlAnalysis.virtualActive, onDidChangeAnalysis: sqlAnalysis.onDidChange
  });
  context.subscriptions.push(sqlCollations);
  const sqlEditing=require('./db/sql-editing-vscode').registerSqlEditing(context,vscode,{database,sqlAnalysis,
    captureDeclarationReference:objectSources.captureDeclarationReference,openDesigner:dbAuthoring.openDesigner});
  context.subscriptions.push(sqlEditing);
  const schemaRename=require('./db/schema-vscode').registerSchemaRename(context,vscode,{database,sqlAnalysis});
  activeSchemaRename=schemaRename;context.subscriptions.push(schemaRename);
  if (desktop) context.subscriptions.push(require('./db/sql-refactoring-vscode').registerSqlRefactorings(vscode, { database, sqlAnalysis }));
  const sqlScripts=require('./db/sql-script-vscode').registerSqlScripts(context,vscode,{database,analysisOnly:sqlAnalysis.analysisOnly});
  activeSqlScripts=sqlScripts;context.subscriptions.push(sqlScripts);
  if (desktop) {
    const configurations = require('./db/sql-run-configurations-vscode').registerSqlRunConfigurations(context, vscode,
      { database, dbConnections, sqlScripts });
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
  await require('./workspace-mode').registerWorkspaceMode(context, vscode, mode => {
    workspaceMode = mode;
    agentSessions?.refresh?.();
    java.setWorkspaceMode(mode);
    javaRunTools?.refresh?.();
    void oracleDebugger?.refresh?.();
  }, { showAllTools: allows('allTools') });
  if (contextActions) context.subscriptions.push(contextActions);
  if (keyboardProfile) context.subscriptions.push(keyboardProfile);
  return { ...database, navigation, contextActions, keyboardProfile, duckdb, sqlite, mongoDb, jdbc, java, javaTesting, javaUtilities, javaNavigation, javaEditing, javaInspections, javaSourceAnalysis, jvmDiagnostics, httpTools, webdav, sftpDeployment, ftpsDeployment, deploymentChanges, openApi, jpa, jpaScaffold, analysis, sqlAnalysis, sqlCollations, sqlEditing, embeddedLanguage, schemaRename, sqlScripts, sqlNotebook, jupyter, python, vue, react, angular, devContainers, schemaComparison, streamImports, tableTransfer, schemaPrograms, schemaCoordinator, schemaDiagrams, schemaDdlExport, sqlGenerator, dataGripProjects, dataGripFiles, tabularFiles, dbConnections, dbAuthoring, dbSessionTools, dbAdmin, lazyCatalog, objectSources, routineCalls, schemaCatalog, databaseSearch, explainPlans, localSqlAssistant, sqlProposalReview, springProjects, springRegistration, gitWorktrees, changelists, codeReview, codeModel, sshWorkspace, acpReview, docker, kubernetes, federation, wsl };
}
async function deactivate() {
  const sessions = activeAgentSessions;
  activeAgentSessions = undefined;
  if (sessions) await sessions.dispose();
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
}
module.exports = { activate, deactivate };
