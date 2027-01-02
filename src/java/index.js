'use strict';
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { resolveJavaStorage } = require('./local-storage');
const { Worker } = require('node:worker_threads');
const { dropOldIndexes, resolveLaunch, serverSettings, inspectServerPath } = require('./runtime');
const { imlLibraryJars, referencedLibraries } = require('./iml-libraries');
const { createModuleClasspaths } = require('./iml-classpath-vscode');
const { resolveMavenImportSettings } = require('./maven-import-settings');
const { resolveMavenImporterRuntime } = require('./maven-importer-runtime');
const { desktopJavaHome, desktopJdkLabel, discoverDesktopJdk, discoverDesktopJdks, discoverProjectJdks, projectJdk, projectRuntimes, inspectDesktopRuntime, updateManagedDebugger } = require('./desktop-runtime');
const { bundledEngine, setProjectSdk } = require('./bundled-engine');
const { createSdkTable, keptProjectJdk } = require('./project-sdks');
const { registerProjectSdkBanner } = require('./project-sdk-banner');
const { registerJdkDownload } = require('./jdk-download-vscode');
const { triggerFiles, addTestFolders } = require('./source-root-start');
const { isRocketbrainDesktop } = require('../workspace-mode');
const { registerSpringFeatures } = require('./spring');
const { registerJavaDebugger } = require('./debug');
const { ACTIONS,namedAction,editorAnchor } = require('./extraction-actions');
const { registerJavaFormatting } = require('./format-vscode');
const { SECTION: CODE_STYLE } = require('./code-style');
const { registerJavaLayout, withoutLayouts } = require('./java-layout-vscode');
const { registerFileStructure } = require('./file-structure-vscode');
const { resolveNullChecks, nullCheckUpdates } = require('./null-checks');
const { configureNullChecks } = require('./null-checks-vscode');
const { hash, indexScope, indexStorage, readGeneration } = require('./workspace-index');
const { registerWorkspaceIndex } = require('./workspace-index-vscode');
const { registerJavaAutostart, shouldRestartJavaAfterSettings,
  registerJavaDefinitionStartup, definitionUnavailableReason, createDefinitionReadiness,
  createProjectModelRefresh, javaEngineAllowed, javaDocumentSelector,
  readyJdtDefinitionProvider } = require('./startup');
const { resolveGradleImportJdk, inspectJdk } = require('./gradle-runtime-compat');
const { compactJavaDefinitionHover } = require('./definition-hover');
const { answerConfiguration, askedContext, offeredActions } = require('./engine-actions');
const { NOT_DONE, NOT_STARTED, addressesFor, createBuildStart, createEngineTexts, createProjectChanges, openedLinks, plainAnswers, quietClient, reopenWhenBack } = require('./engine-client');
const { inspectLocalDefinition, registerLocalDefinitionHover } = require('./local-definition');
const { afterAWhile, definitionFeedback, clearsDefinitionFeedback } = require('./definition-feedback');
const { definitionPoint } = require('./navigation-symbols');
const { importedMembers } = require('./static-import-members');
const { innerUsages, isForgotten, readAgain } = require('./forgotten-usages');
const { createProcessorStart } = require('./processor-start');
const { createEngineBuilds, endProcess } = require('./processor-failure');
const { guardRenames } = require('./rename-guard');
const { onDidChangeModel } = require('../project-model-changes');
const { pointAt } = require('./usage-target');
const { createDefinitionTransportTrace } = require('./definition-transport-trace');
const { formatJavaNavigationTrace } = require('./navigation-diagnostics');
const { createProjectAnalysisMonitor } = require('./project-analysis-core');
const { registerBasicCompletionCycle, registerSecondBasicCompletion } = require('./second-basic-completion');
const { ownImportsOf, registerOptimizeImports } = require('./optimize-imports-vscode');
const { engineFilters, engineStatics, staticMembers } = require('./auto-import');
const { excludedNames, registerAutoImport } = require('./auto-import-vscode');
const { CHANGED, createBuildWarnings } = require('./compiler-settings-vscode');
const { jdtCommand, markJdtCompletions, resolveJdtCompletion,
  runOriginalCompletionCommand, showParametersLater, bracketsLater } = require('./jdt-completion-acceptance');
const { asksForCommands } = require('./command-completion-vscode');
const { bracketsAfter, chosen, completionOptions, opensNoList, shapeCompletions } = require('./completion-list');
const { chainedCompletions } = require('./chained-completion');
/** What was chosen from the completion list lately stands first in it. */
const recentCompletionsKey = 'rocketbrain.java.recentCompletions';
const { reviewGradleSourceFallback, createGradleSourceShadow, validGradleSourceShadow,
  removeGradleSourceShadow } = require('./gradle-source-fallback');
const { createGradleSourceFallbackClient } = require('./gradle-source-fallback-client');
const projectMoves = require('../project-files-vscode').createMoveGuard();
const { reviewEclipseIsolatedModel, createEclipseIsolatedModel,
  hasEclipseMetadata, inspectEclipseMetadata, validEclipseIsolatedModel,
  refreshEclipseIsolatedModelDigests, jdtMetadataKey,
  beginJdtGeneratedMetadata, completeJdtGeneratedMetadata,
  validJdtGeneratedMetadata, refreshJdtGeneratedMetadata,
  createSettingsOnlyMavenBackup, validSettingsOnlyMavenBackup } = require('./eclipse-isolated-model');
const { createHash } = require('node:crypto');
const samePath = (left, right) => process.platform === 'win32'
  ? path.normalize(left).toLowerCase() === path.normalize(right).toLowerCase()
  : path.normalize(left) === path.normalize(right);
const ENGINE_EXITED = 'Java server exited. Check Rocketbrain Java output, then restart.';
/** The states of the engine as the status bar names them. */
const STATE_WORDS = { 'eclipse-isolated': 'Ready', starting: 'Starting', 'configuration-required': 'Setup', stopped: 'Not running', disabled: 'Disabled', restricted: 'Project trust', container: 'Container',
  error: 'Engine error', 'eclipse-review-required': 'Project import', 'eclipse-scan-incomplete': 'Import paused' };

function registerJavaFeatures(context, vscode, { backgroundTasks, inspections, buildStarted } = {}) {
  const output = vscode.window.createOutputChannel('Rocketbrain Java', { log: true });
  const definitionTrace = globalThis.process?.env?.ROCKETBRAIN_JAVA_DEFINITION_TRACE === '1'
    ? createDefinitionTransportTrace(output, vscode.LogLevel.Trace) : undefined;
  const status = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 29);
  const analysisStatus = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 90);
  const sourceFallbackStatus = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 28);
  const desktop = isRocketbrainDesktop(vscode) && !vscode.env?.remoteName;
  const localStorage = resolveJavaStorage(context, vscode);
  const sourceFallbackStorage = path.join(localStorage.workspacePath, 'source-fallback');
  const sourceFallbackKey = 'rocketbrain.gradleSourceFallback';
  const eclipseStorage = path.join(localStorage.globalPath, 'eclipse-isolated');
  const eclipseKey = root => 'rocketbrain.eclipseIsolated.v1.' + createHash('sha256')
    .update(path.resolve(root).toLowerCase()).digest('hex');
  const settingsOnlyKey = root => jdtMetadataKey([root])?.replace('jdtGeneratedMetadata', 'settingsOnlyMaven');
  let sourceFallbackRecord = context.workspaceState?.get?.(sourceFallbackKey);
  const workspacePaths = () => (vscode.workspace.workspaceFolders || []).map(folder => folder.uri.fsPath);
  const managedEngine = path.join(localStorage.globalPath, 'java-engine');
  const config = () => vscode.workspace.getConfiguration('rocketbrain.java');
  const detectJdk = () => discoverDesktopJdk(managedEngine);
  const desktopRuntime = () => inspectDesktopRuntime(config(), managedEngine, detectJdk);
  // With the engine inside the app, rocketbrain.java.javaHome is the project JDK; before that it ran the engine too.
  const separateProjectJdk = () => desktop && Boolean(bundledEngine());
  // The SDK of Project Structure belongs to the opened project, as in the original: a path, '' for <No SDK>, or nothing chosen yet.
  const projectSdkKey = 'rocketbrain.java.projectSdk.v1';
  const openedProjectSdk = () => {
    const value = separateProjectJdk() && vscode.workspace.workspaceFolders?.length ? context.workspaceState?.get?.(projectSdkKey) : undefined;
    return typeof value === 'string' ? value : undefined;
  };
  // New Project can't write into the memory of a window that isn't open yet: the JDK chosen there is taken over on the first start.
  if (separateProjectJdk() && openedProjectSdk() === undefined) {
    const folder = vscode.workspace.workspaceFolders?.[0]?.uri, home = folder?.scheme === 'file' ? keptProjectJdk(context.globalState, folder.fsPath) : undefined;
    if (home) void context.workspaceState.update(projectSdkKey, home);
  }
  setProjectSdk?.(openedProjectSdk);
  const chosenProjectJdk = () => {
    const value = openedProjectSdk() ?? config().get('javaHome');
    if (!value) return undefined;
    try { return projectJdk(value); }
    catch (error) { output.appendLine('Project JDK: ' + error.message); return undefined; }
  };
  const sdkTable = createSdkTable(context.globalState, { discover: () => discoverProjectJdks(managedEngine), inspect: projectJdk });
  const projectJdks = () => separateProjectJdk() ? projectRuntimes({ configured: config().get('projectJdks', []),
    chosen: chosenProjectJdk(), detected: sdkTable.list() }) : config().get('projectJdks', []);
  const enginePaths = () => {
    if (desktop) {
      const { jdk, serverPath, debugBundlePath, problems } = desktopRuntime();
      return { javaHome: jdk?.path, serverPath, debugBundlePath, problems };
    }
    const settings = config();
    return { javaHome: settings.get('javaHome'), serverPath: settings.get('serverPath'), debugBundlePath: settings.get('debugBundlePath') };
  };
  let client, lastSettings, fileWatcher, buildStart, debuggerController, disposing, containerOwner, definitionReadiness, epoch = 0;
  let mavenLaunchActive = false;
  let sourceFallbackClient, sourceFallbackStarting, sourceFallbackError;
  let eclipseClient, eclipseStarting;
  let managedJdtRecord, managedJdtKey, managedJdtRoots, managedJdtPending, managedJdtPendingKey, managedJdtPendingRoots;
  let managedJdtReady = false;
  let managedJdtWrite = Promise.resolve();
  let generatedMetadataValidation, generatedMetadataKeyCache;
  const generatedMetadataCacheMs = 5000;
  const generatedMetadataListeners = new Set();
  const notifyGeneratedMetadata = () => {
    generatedMetadataValidation = undefined;
    generatedMetadataKeyCache = undefined;
    for (const listener of generatedMetadataListeners) {
      try { listener(); }
      catch (error) { output.appendLine('Project metadata display refresh failed: ' + error.message); }
    }
  };
  const validGeneratedForTree = (record, roots, key) => {
    const now = Date.now();
    if (generatedMetadataValidation && generatedMetadataValidation.record === record &&
        generatedMetadataValidation.key === key &&
        now - generatedMetadataValidation.checkedAt < generatedMetadataCacheMs) return generatedMetadataValidation.valid;
    const valid = validJdtGeneratedMetadata(record, roots, true);
    generatedMetadataValidation = { record, key, checkedAt: Date.now(), valid };
    return valid;
  };
  const generatedKeyForTree = roots => {
    const signature = JSON.stringify(roots);
    const now = Date.now();
    if (generatedMetadataKeyCache?.signature === signature &&
        now - generatedMetadataKeyCache.checkedAt < generatedMetadataCacheMs) return generatedMetadataKeyCache.key;
    const key = jdtMetadataKey(roots);
    generatedMetadataKeyCache = { signature, key, checkedAt: Date.now() };
    return key;
  };
  const completePendingJdtMetadata = () => {
    if (!managedJdtReady || !managedJdtPending || !managedJdtPendingKey || !managedJdtPendingRoots ||
        !context.globalState?.update || !vscode.workspace.isTrusted) return false;
    const currentRoots = workspacePaths();
    if (JSON.stringify(currentRoots) !== JSON.stringify(managedJdtPendingRoots) ||
        jdtMetadataKey(currentRoots) !== managedJdtPendingKey) return false;
    const record = completeJdtGeneratedMetadata(managedJdtPending, managedJdtPendingRoots);
    if (!record) return false;
    const key = managedJdtPendingKey, roots = managedJdtPendingRoots;
    managedJdtPending = managedJdtPendingKey = managedJdtPendingRoots = undefined;
    managedJdtWrite = context.globalState.update(key, record).then(() => {
      managedJdtRecord = record;
      managedJdtKey = key;
      managedJdtRoots = roots;
      notifyGeneratedMetadata();
    }, error => output.appendLine('JDT metadata provenance could not be saved: ' + error.message));
    return true;
  };
  let workspaceMode, sdkBanner, autostart, inheritanceMarks, workspaceResetting = false;
  let definitionRetryAt = 0;
  const projectAnalysis = createProjectAnalysisMonitor(() => showStatus());
  const projectListeners = new Set();
  const javaModeActive = () => javaEngineAllowed(desktop, workspaceMode, vscode.workspace.textDocuments);
  const canStartDesktop = () => javaModeActive() && Boolean(vscode.workspace.workspaceFolders?.length ||
    vscode.workspace.textDocuments.some(document => document.uri.scheme === 'file' && ['java', 'kotlin', 'groovy'].includes(document.languageId)));
  const hasJavaStatusContext = () => !desktop || Boolean(vscode.workspace.workspaceFolders?.length) ||
    ['java', 'kotlin', 'groovy'].includes(vscode.window.activeTextEditor?.document?.languageId);
  // What a click on a Java problem opens: the log, or the place where the project's JDK is chosen.
  const problemCommand = 'rocketbrain.java.engineProblem';
  status.command = problemCommand;
  let disposed = false, configuring = false, installing = false, pending = Promise.resolve();
  let state = { state: 'stopped', message: 'Java server is stopped.' };
  const definitionPhaseCounts = new Map();
  let navigationFeedback, endFeedback;
  function setFeedback(next) {
    endFeedback?.(); endFeedback = undefined; navigationFeedback = next;
    if (next?.isPassing) endFeedback = afterAWhile(() => { setFeedback(); if (!disposed) showStatus(); });
  }
  function reportDefinitionPhase(phase, reason) {
    if (disposed) return;
    const knownReasons = new Set(['disposed', 'container-owned', 'java-mode-inactive', 'workspace-untrusted',
      'java-disabled', 'engine-unconfigured']);
    const safeReason = phase === 'unavailable' ? (knownReasons.has(reason) ? reason : 'unknown') : undefined;
    const key = safeReason ? `${phase}:${safeReason}` : phase;
    const count = (definitionPhaseCounts.get(key) || 0) + 1;
    definitionPhaseCounts.set(key, count);
    // Keep source paths, symbols and SQL text out of the diagnostic output.
    if (count <= 3 || (count & (count - 1)) === 0) {
      output.appendLine(`definition ${phase};${safeReason ? ` reason ${safeReason};` : ''} count ${count}; engine ${state.state}; mode ${workspaceMode || 'unknown'}`);
    }
    const next = definitionFeedback(phase, safeReason, state.state);
    if (clearsDefinitionFeedback(phase)) {
      if (navigationFeedback) { setFeedback(); showStatus(); }
    } else if (next) { setFeedback(next); showStatus(); }
  }
  sourceFallbackStatus.text = '$(link) Java source index';
  sourceFallbackStatus.command = 'rocketbrain.java.stopSourceFallback';
  const subscriptions = [output, status, analysisStatus, sourceFallbackStatus];
  if (desktop) {
    const metadataWatcher = vscode.workspace.createFileSystemWatcher?.('**/{.project,.classpath,.settings,.settings/**}');
    if (metadataWatcher) {
      let eclipseTimer; subscriptions.push({ dispose() { if (eclipseTimer) clearTimeout(eclipseTimer); } });
      const changed = () => {
        notifyGeneratedMetadata(); if (!eclipseClient) return;
        clearTimeout(eclipseTimer); eclipseTimer = setTimeout(() => void serial(stopOldEclipseModel).catch(error => output.appendLine(error.message)), 500);
      };
      for (const event of ['onDidChange', 'onDidCreate', 'onDidDelete']) {
        const subscription = metadataWatcher[event]?.(changed);
        if (subscription) subscriptions.push(subscription);
      }
      subscriptions.push(metadataWatcher);
    }
  }
  function canRestoreSourceFallback(record) {
    if (!validGradleSourceShadow(record, sourceFallbackStorage, workspacePaths())) return false;
    try {
      const current = reviewGradleSourceFallback(record.descriptor);
      return current.review.reviewId === record.reviewId &&
        JSON.stringify(current.sourceRoots.map(item => item.path)) === JSON.stringify(record.sourceRoots);
    } catch { return false; }
  }
  function showSourceFallback() {
    if (sourceFallbackRecord) {
      const valid = canRestoreSourceFallback(sourceFallbackRecord);
      sourceFallbackStatus.text = !valid || sourceFallbackError ? '$(warning) Java source index unavailable' :
        sourceFallbackClient ? '$(link) Java source index' : '$(sync~spin) Java source index';
      sourceFallbackStatus.tooltip = !valid ?
        'The saved cache source index changed. Normal Gradle and Maven import remain enabled. Click to detach after review.' :
        sourceFallbackError ?
          'The source-only Java index is not running. Gradle and Maven import remain paused. Click to detach after review.' :
        sourceFallbackClient ?
          'Source-only Java navigation is active. Click to detach the cache index. Gradle build model and dependencies are not verified.' :
          'The cache source index is waiting for its separate Java engine. Click to detach it.';
      if (hasJavaStatusContext()) sourceFallbackStatus.show();
      else sourceFallbackStatus.hide();
    } else sourceFallbackStatus.hide();
  }
  function fallbackOptions(record) {
    const { javaHome, serverPath } = enginePaths();
    return { vscode, record, output, javaHome, serverPath,
      storagePath: path.join(sourceFallbackStorage, 'jdt', path.basename(record.shadowRoot)),
      projectJdks: projectJdks(), lombok: processors.lombok(), onLombokFailure: processors.refuse };
  }
  async function startSourceFallback(record) {
    if (!validGradleSourceShadow(record, sourceFallbackStorage, workspacePaths())) {
      throw Error('The saved Java source index is unavailable or outside this workspace. Review Gradle import again.');
    }
    const current = reviewGradleSourceFallback(record.descriptor);
    if (current.review.reviewId !== record.reviewId ||
        JSON.stringify(current.sourceRoots.map(item => item.path)) !== JSON.stringify(record.sourceRoots)) {
      throw Error('The Gradle source review changed. Detach the old index and review project import again.');
    }
    if (sourceFallbackClient) return sourceFallbackClient;
    if (sourceFallbackStarting) return sourceFallbackStarting;
    sourceFallbackStarting = (async () => {
      const service = createGradleSourceFallbackClient({ ...fallbackOptions(record), onExit() {
        if (sourceFallbackClient === service) { sourceFallbackClient = undefined; sourceFallbackError = ENGINE_EXITED; showSourceFallback(); }
      } });
      try {
        await service.start();
        if (sourceFallbackRecord !== record || disposed) {
          await service.stop();
          throw Error('The Java source index workspace changed during startup.');
        }
        sourceFallbackClient = service;
        sourceFallbackError = undefined;
        showSourceFallback();
        return service;
      } catch (error) { sourceFallbackError = error.message; showSourceFallback();
        await service.stop().catch(() => {}); throw error; }
    })();
    try { return await sourceFallbackStarting; }
    finally { sourceFallbackStarting = undefined; }
  }
  const spring = registerSpringFeatures(vscode, context, output, { verifiedLocalPid: session => debuggerController?.verifiedLocalPid(session),
    micronautNames: document => api.micronaut?.settingNames(document) });
  subscriptions.push(spring);
  function update(next, message) {
    if (next === 'error') projectAnalysis.fail();
    else if (!['starting', 'running'].includes(next)) projectAnalysis.stop();
    // An older word about navigation must not hide what became of the engine.
    if (next !== 'running') setFeedback();
    state = { ...state, state: next, message };
    showStatus();
    output.appendLine(`${next}: ${message}`);
  }
  function showStatus() {
    const next = state.state;
    const analysis = projectAnalysis.snapshot();
    const visibleInContext = hasJavaStatusContext();
    if (desktop && analysis.active && javaModeActive()) {
      if (visibleInContext && navigationFeedback) {
        status.text = `$(warning) Java · ${navigationFeedback.label}`;
        status.tooltip = navigationFeedback.message;
        status.command = navigationFeedback.command;
        status.show();
      } else status.hide();
      analysisStatus.text = `$(sync~spin) ${analysis.label}${analysis.percent === null ? '' : ` · ${analysis.percent}%`}`;
      analysisStatus.tooltip = 'Click to view project analysis in Processes. Java navigation may be limited until analysis finishes.';
      analysisStatus.command = 'rocketbrain.desktop.projectAnalysisDialog';
      if (visibleInContext) analysisStatus.show();
      else analysisStatus.hide();
      void vscode.commands.executeCommand('setContext', 'rocketbrain.javaEngineState', 'indexing');
      sdkBanner?.refresh();
      return;
    }
    analysisStatus.hide();
    const indexing = (next === 'starting' || next === 'running') && definitionReadiness && !definitionReadiness.isReady;
    const label = indexing ? next === 'starting' ? 'Importing' : 'Indexing' :
      next === 'running' ? state.gradleImportIssue ? 'Gradle JVM needed' : 'Ready' : STATE_WORDS[next] ?? next;
    status.text = navigationFeedback ? `$(warning) Java · ${navigationFeedback.label}` : `$(coffee) ${desktop ? 'Java' : 'Rocketbrain Java'} · ${label}`;
    status.tooltip = navigationFeedback?.message || (indexing ?
      'Java project import is in progress. Definition links become available when indexing finishes; requests wait up to three minutes.' : state.message);
    const eclipseReviewRoots = desktop && next === 'eclipse-review-required' ? workspacePaths() : [];
    status.command = eclipseReviewRoots.length === 1
      ? { command: 'rocketbrain.java.projectFromExistingSources',
        title: 'Review project import',
        arguments: [{ uri: vscode.Uri.file(eclipseReviewRoots[0]) }] }
      : desktop && next === 'eclipse-review-required'
        ? 'rocketbrain.java.projectFromExistingSources'
        : navigationFeedback?.command || problemCommand;
    // The desktop app keeps the status bar to what is going on and what went wrong; the rest needs nobody's attention.
    if (visibleInContext && (navigationFeedback || javaModeActive() && !(desktop && (['configuration-required', 'stopped', 'disabled', 'restricted'].includes(next) ||
        next === 'running' && analysis.phase === 'ready' && !state.gradleImportIssue)))) status.show();
    else status.hide();
    // The desktop app has another text for an engine that lacks something: there is nothing to install (package.json, viewsWelcome).
    void vscode.commands.executeCommand('setContext', 'rocketbrain.javaEngineState', indexing ? 'indexing' : desktop && next === 'configuration-required' ? 'setup-required' : next);
    sdkBanner?.refresh();
  }
  const serial = action => { const run = pending.then(() => action(), () => action()); pending = run.catch(() => {}); return run; };
  /** Whether something runs that a restart of the engine would end or disturb. */
  const isEngineBusy = () => Boolean(debuggerController?.hasActiveSessions() || api.workbench?.hasActiveRunsOrTasks() || api.builds?.running || api.isTesting?.());
  const processors = createProcessorStart({ vscode, output, memory: context.workspaceState, config, bundled: () => bundledEngine()?.lombok,
    // The folder of the desktop app in the home folder is there already and has a short path.
    places: desktop ? [path.join(os.homedir(), '.rocketbrain-desktop')] : [],
    engine: { isBusy: isEngineBusy, useGradleProcessors, buildAll: buildEverything,
      restart: begins => serial(async () => {
        if (disposed || !client || !javaModeActive() || isEngineBusy()) return false;
        begins(); await stopNow(true); await startNow(); return true;
      }) } });
  // Two parts of the settings may change at once: what is told counts at once, so that the next one goes on from it and does not take it back.
  function tellSettings(settings) { lastSettings = settings; return client.sendNotification('workspace/didChangeConfiguration', { settings }); }
  // The engine reads the class paths of the Gradle projects anew before it answers anything else.
  async function useGradleProcessors(isOn, hasGradle) {
    if (!client?.isRunning() || !lastSettings || disposed || !vscode.workspace.isTrusted) return;
    const server = client, { gradle } = lastSettings.java.import;
    await tellSettings({ java: { ...lastSettings.java, import: { ...lastSettings.java.import, gradle: { ...gradle, annotationProcessing: { enabled: isOn } } } } });
    if (client !== server) return;
    state = { ...state, annotationProcessing: { ...state.annotationProcessing, gradle: isOn } };
    if (hasGradle) await server.sendRequest('workspace/executeCommand', { command: 'java.project.getAll', arguments: [] });
  }
  // The engine builds by itself after a change when the settings of the project want it, and not before the processors that cannot run in it are switched off.
  let mayBuild = true;
  async function tellBuilding() {
    const enabled = mayBuild && api.buildSettings?.isAuto() !== false; if (!client?.isRunning() || !lastSettings || disposed || lastSettings.java.autobuild?.enabled === enabled) return;
    await tellSettings({ java: { ...lastSettings.java, autobuild: { ...lastSettings.java.autobuild, enabled } } });
  }
  // What the engine looks for only because a build has to tell it. Without inspections all that it finds is shown.
  const buildWarnings = inspections && createBuildWarnings(vscode);
  // Every build goes to the engine through here, because of the annotation processors that fail in it or never end.
  const engineBuilds = createEngineBuilds(vscode, { server: () => client, memory: context.workspaceState, output, restart: () => javaModeActive() ? api.restart() : api.stop(),
    programsRun: () => debuggerController?.hasActiveSessions() || api.workbench?.hasActiveRunsOrTasks(), gradleWanted: () => config().get('annotationProcessing.gradleEnabled', true) === true,
    built: (answer, uris) => { buildStart?.built(answer, uris); api.compilerOptions?.built(answer, uris); if (!uris && client) processors.built(client, answer); },
    ownBuilding(enabled) { mayBuild = enabled; return tellBuilding(); } });
  /** Compiles everything in the background, for a reason that isn't the user's. */
  function buildEverything(server) { return engineBuilds.run(server, { full: true }); }
  // The engine finds src/main/java by itself; the tests beside it are added once, before the first model is read.
  const refreshWithTests = async target => {
    if (vscode.workspace.isTrusted && !sourceFallbackRecord) {
      // The engine has the real paths of a project that was opened through a link.
      const links = openedLinks(vscode.workspace), folders = workspacePaths().map(folder => links.find(([opened]) => opened === folder)?.[1] ?? folder);
      await addTestFolders(folders, context.workspaceState, (command, args) => target.sendRequest('workspace/executeCommand', { command, arguments: args }))
        .catch(error => output.appendLine('Test sources: ' + error.message));
    }
    if (client === target) refreshProjectModel(target);
  };
  const refreshProjectModel = createProjectModelRefresh({
    eligible: server => !disposed && !workspaceResetting && client === server && state.state === 'running' &&
      definitionReadiness?.isReady && javaModeActive() && vscode.workspace.isTrusted &&
      Boolean(vscode.workspace.workspaceFolders?.length),
    refresh: cancellation => api.workbench.refresh({ cancellation }),
    retryable: error => /^Java project metadata timed out\./.test(error?.message || '') ||
      error?.code === -32001 && /^Path must include project and resource name: \/[^/\r\n]{1,255}$/.test(error.message || ''),
    retryResult: async model => !model.projects.length && Boolean((await vscode.workspace.findFiles(
      '**/{pom.xml,build.gradle,build.gradle.kts,*.java}',
      '**/{.git,.gradle,node_modules,build,target,out,bin}/**', 1)).length),
    onRetry: (attempt, delay) => output.appendLine(`Java Projects model pending; retry ${attempt}/3 in ${delay / 1000}s.`),
    reportError: error => output.appendLine(`Java Projects model refresh: ${error.message}`)
  });
  function readNullChecks(config) {
    const selected=config.get('nullChecks');
    try { return resolveNullChecks(selected); }
    catch(error) {
      output.appendLine(`Java null checks are disabled: ${error.message}`);
      return resolveNullChecks();
    }
  }
  async function syncNullChecks() {
    if(!client?.isRunning()||!lastSettings||disposed||!vscode.workspace.isTrusted)return;
    const server=client,{profile,...nullAnalysis}=readNullChecks(vscode.workspace.getConfiguration('rocketbrain.java'));
    const next={java:{...lastSettings.java,compile:{...lastSettings.java.compile,nullAnalysis}}};
    for(const settings of nullCheckUpdates(lastSettings,next)) {
      await tellSettings({java:{...lastSettings.java,compile:settings.java.compile}});
      if(client!==server)return;
    }
    state={...state,nullChecks:profile};
  }
  const localFolders = () => (vscode.workspace.workspaceFolders || []).filter(folder => folder.uri.scheme === 'file').map(folder => folder.uri.fsPath);
  // Sources, libraries, their order and their scope as the module files have them (docs/desktop-05730-module-dependencies.md).
  const moduleClasspaths = createModuleClasspaths({ output, roots: localFolders, settingsOf: root => api.buildSettings?.settingsOf(root),
    engine: () => client?.isRunning?.() && state.state === 'running' && state.workspaceData && definitionReadiness?.isReady && !disposed && vscode.workspace.isTrusted
      ? { owner: client, data: state.workspaceData, notify: (method, params) => client.sendNotification(method, params), request: (command, args) => client.sendRequest('workspace/executeCommand', { command, arguments: args }) } : undefined,
    jreOf(name) {
      const home = api.projectSdks?.list().find(sdk => sdk.name === name)?.path, runtime = home && projectJdks().find(item => item?.path && path.resolve(item.path).toLowerCase() === path.resolve(home).toLowerCase());
      return runtime && `org.eclipse.jdt.launching.JRE_CONTAINER/org.eclipse.jdt.internal.debug.ui.launcher.StandardVMType/${runtime.name}`;
    } });
  // The JAR files of the libraries IntelliJ IDEA module files name; without any the engine keeps its own lib/**/*.jar.
  function imlReferences(roots = localFolders()) {
    try { return referencedLibraries(imlLibraryJars(roots)); }
    catch (error) { output.appendLine('IntelliJ IDEA libraries: ' + error.message); return undefined; }
  }
  const followModules = () => void moduleClasspaths.sync().catch(error => output.appendLine('Module classpath: ' + error.message));
  // A module file or a project library changed: the engine gets the JAR files again (docs/desktop-03950-iml-libraries.md).
  async function syncImlLibraries() {
    if(!client?.isRunning()||!lastSettings||disposed||!vscode.workspace.isTrusted)return;
    const {fed}=await moduleClasspaths.sync(),others=localFolders().filter(root=>!fed.some(folder=>path.relative(folder,root)===''));
    // This setting would only undo what the engine has just been told of the folders that follow their module files.
    if(fed.length&&!others.length)return;
    const references=imlReferences(others)??(lastSettings.java.project?.referencedLibraries?['lib/**/*.jar']:undefined);
    if(references===undefined||JSON.stringify(lastSettings.java.project?.referencedLibraries)===JSON.stringify(references))return;
    await tellSettings({java:{...lastSettings.java,project:{...lastSettings.java.project,referencedLibraries:references}}});
  }
  // Settings › Inspections: which problems the engine looks for stands in a preferences file. Its address changes with its content, and
  // the engine then reads it and checks the project again.
  async function syncInspections() {
    if(!inspections||!client?.isRunning()||!lastSettings||disposed||!vscode.workspace.isTrusted)return;
    const server=client,url=await inspections.engineSettingsUrl(api.compilerOptions?.checks());
    if(client!==server||!lastSettings||lastSettings.java.settings?.url===url)return;
    await tellSettings({java:{...lastSettings.java,settings:{...lastSettings.java.settings,url}}});
  }
  // Until the engine has ended the state is still 'running'.
  let isStopping = false;
  // The separate Java model of an Eclipse project is made once, from the files that were reviewed. When these say something else, it is no longer
  // the model of this project: the engine stops, as it would refuse to start with it the next time.
  async function stopOldEclipseModel() {
    const root = workspacePaths()[0], record = root && context.globalState?.get?.(eclipseKey(root));
    if (disposed || !eclipseClient || record?.mode !== 'isolated') return;
    try { refreshEclipseIsolatedModelDigests(record, eclipseStorage, workspacePaths()); return; } catch { /* It was made from other files. */ }
    await stopNow();
    if (!disposed) update('eclipse-review-required', 'The Eclipse project files changed. Import the project again in Project from Existing Sources.');
  }
  // The order of the imports and reloads for the engine that runs.
  let projectChanges, isLeavingStuck = false;
  // The engine is stuck in one of them, and a user could do nothing about it. The programs that it has started end with it, so then the user is asked.
  async function leaveStuck(stuck, isTold) {
    if (isLeavingStuck || client !== stuck) return;
    isLeavingStuck = true;
    try {
      output.error('The Java engine said nothing for a long time while it took in a change of the projects.');
      if (debuggerController?.hasActiveSessions() || api.workbench?.hasActiveRunsOrTasks()) {
        const restart = 'Restart Java Engine', answer = await vscode.window.showWarningMessage('The Java engine stopped responding. Restarting it ends the programs that are running.', restart);
        if (answer !== restart || client !== stuck) return;
      } else if (!isTold) void vscode.window.showWarningMessage('The Java engine stopped responding and is being restarted.');
      await (javaModeActive() ? api.restart() : api.stop());
    } finally { isLeavingStuck = false; }
  }
  async function stopNow(strict = false) {
    isStopping = true;
    try { await stopEngine(strict); } finally { isStopping = false; }
  }
  async function stopEngine(strict) {
    const jdtReadyAtStop = managedJdtReady && definitionReadiness?.isReady;
    refreshProjectModel.cancelAll();
    if (!strict) {
      await api.workbench?.stop();
      await debuggerController?.stopSessions();
    }
    const previous = client, child = previous?._serverProcess;
    client = undefined; lastSettings = undefined; processors.ended();
    const previousEclipse = eclipseClient; eclipseClient = undefined;
    if (previousEclipse) {
      await previousEclipse.stop();
      const root = workspacePaths()[0];
      const record = root && context.globalState?.get?.(eclipseKey(root));
      if (record?.mode === 'isolated') {
        try {
          const refreshed = refreshEclipseIsolatedModelDigests(record, eclipseStorage, workspacePaths());
          await context.globalState.update(eclipseKey(root), refreshed);
        } catch (error) {
          output.appendLine('Isolated Eclipse model retained for review: ' + error.message);
          if (strict) throw error;
        }
      }
    }
    definitionReadiness?.stop();
    definitionReadiness = undefined;
    if (previous) await previous.stop(5000).catch(async error => {
      output.appendLine(`Java shutdown: ${error.message}`);
      // An engine that is still saving is late with its answer. Its files are free when its process is gone.
      await endProcess(child);
      if (strict && (child?.exitCode ?? child?.signalCode ?? null) === null) {
        update('error', 'Could not confirm the Java engine stopped. Its active index files were retained.');
        throw Error(state.message);
      }
    });
    // An engine with a processor that never ends stays there, and the next one could not open the same data folder.
    await endProcess(child);
    if (previous) await managedJdtWrite;
    if (previous && jdtReadyAtStop) { completePendingJdtMetadata(); await managedJdtWrite; }
    managedJdtReady = false;
    managedJdtPending = managedJdtPendingKey = managedJdtPendingRoots = undefined;
    if (previous && managedJdtRecord && managedJdtKey && managedJdtRoots &&
        context.globalState?.update && vscode.workspace.isTrusted) {
      const refreshed = refreshJdtGeneratedMetadata(managedJdtRecord, managedJdtRoots, true);
      if (refreshed) {
        managedJdtRecord = refreshed;
        await context.globalState.update(managedJdtKey, refreshed).catch(error =>
          output.appendLine('JDT metadata provenance could not be refreshed: ' + error.message));
      }
    }
    if (!disposed) update('stopped', 'Java server is stopped.');
  }
  function currentIndex() {
    if (!client?.isRunning() || state.state !== 'running') return undefined;
    return { session: epoch, generation: state.indexGeneration, runtimeIdentity: state.runtimeIdentity,
      workspaceData: state.workspaceData, applied: hash(lastSettings ?? null) };
  }
  function storedIndex() {
    const legacy = { storage: path.join(localStorage.workspacePath, 'java'), generation: null };
    if (vscode.env.remoteName || !localStorage.hasWorkspaceStorage || !vscode.workspace.workspaceFolders?.length) return legacy;
    try {
      const scope = indexScope(vscode.workspace.workspaceFolders, localStorage.workspaceUri);
      const generation = readGeneration(scope, context.workspaceState);
      return { storage: indexStorage(scope, generation), generation };
    } catch (error) {
      output.appendLine('Using the original Java cache location. ' + error.message);
      return legacy;
    }
  }
  function mavenLaunch(config, javaHome, storage) {
    const source = config.get('maven.importerJdkSource', 'engine');
    const runtime = resolveMavenImporterRuntime({
      source, customJavaHome: config.get('maven.importerJavaHome', ''),
      vmOptions: config.get('maven.importerVmOptions', ''),
      engineJavaHome: javaHome, projectJdks: config.get('projectJdks', [])
    });
    const localRepository = config.get('maven.localRepository', '');
    const userSettings = resolveMavenImportSettings({ userSettings: config.get('maven.userSettings', ''),
      localRepository, storagePath: storage });
    return { ...runtime, source, userSettings, localRepository };
  }
  function mavenImportNeeded(inspection, reviewedRoot) {
    return inspection.mavenProject === true || inspection.incomplete ||
      Boolean(reviewedRoot && fs.lstatSync(path.join(reviewedRoot, 'pom.xml'), {throwIfNoEntry:false})?.isFile());
  }
  async function ensureMavenImportRuntime(reviewedRoot) {
    if (disposed || containerOwner || !vscode.workspace.isTrusted || !javaModeActive() || eclipseClient) return;
    if (reviewedRoot) reviewedRoot = require('./workbench-model').physicalWorkspacePath(reviewedRoot, workspacePaths());
    if (!client) {
      if (reviewedRoot) await startNow(undefined, true, reviewedRoot);
      return;
    }
    if (mavenLaunchActive || !lastSettings?.java.import.maven.enabled) return;
    const inspection = inspectEclipseMetadata(workspacePaths());
    if (inspection.unsafe || !mavenImportNeeded(inspection, reviewedRoot)) return;
    const { javaHome } = enginePaths();
    // Validate before stopping a working Java session. An invalid importer must not
    // interrupt Gradle or ordinary Java navigation when the first POM appears.
    const importer = mavenLaunch(config(), javaHome, storedIndex().storage);
    if (importer.javaHome === javaHome && !importer.vmOptions.length && !importer.userSettings) {
      mavenLaunchActive = true;
      return;
    }
    if (debuggerController?.hasActiveSessions() || api.workbench?.hasActiveRunsOrTasks()) {
      throw Error('Finish the active Java run or debug session before importing the Maven project.');
    }
    await stopNow(true);
    await startNow(undefined, true, reviewedRoot);
  }
  function checkAddedMavenProject() {
    if (!client || mavenLaunchActive) return;
    void serial(() => ensureMavenImportRuntime()).catch(error =>
      output.appendLine('Maven import settings: ' + error.message));
  }
  async function startNow(override, restoreSavedFallback = true, reviewedMavenRoot) {
    if (disposed || client || eclipseClient) return { ...state };
    if (!javaModeActive()) return { ...state, message: 'Switch to Java mode to start the Java engine.' };
    if (containerOwner) {
      update('container', 'The managed container Java session owns editor navigation and diagnostics.');
      return { ...state };
    }
    const config = vscode.workspace.getConfiguration('rocketbrain.java');
    if (!config.get('enabled', true)) { update('disabled', 'Enable rocketbrain.java.enabled to start Java support.'); return { ...state }; }
    if (!vscode.workspace.isTrusted) { update('restricted', 'Java project import requires a trusted workspace.'); return { ...state }; }
    const roots = workspacePaths();
    const generatedKey = desktop && roots.length ? jdtMetadataKey(roots) : undefined;
    const previousGenerated = generatedKey && context.globalState?.get?.(generatedKey);
    const generatedVerified = desktop && validJdtGeneratedMetadata(previousGenerated, roots,
      vscode.workspace.isTrusted);
    managedJdtRecord = generatedVerified ? previousGenerated : undefined;
    managedJdtKey = generatedVerified ? generatedKey : undefined;
    managedJdtRoots = generatedVerified ? roots : undefined;
    const eclipseInspection = inspectEclipseMetadata(roots);
    if (eclipseInspection.incomplete) output.appendLine('Eclipse metadata scan incomplete: ' +
      eclipseInspection.reason + '. JDT-generated metadata provenance will not be inferred from this workspace.');
    if (eclipseInspection.unsafe) {
      update('eclipse-scan-incomplete', 'Java project import is paused because the project folder could not be looked through for Eclipse files. ' +
        eclipseInspection.reason + '.');
      return { ...state };
    }
    const processing = processors.choose(eclipseInspection);
    const eclipsePresent = eclipseInspection.present && !generatedVerified;
    if (eclipsePresent && roots.length !== 1) {
      update('eclipse-review-required', 'Open one Eclipse workspace at a time in Project from Existing Sources. ' +
        'Automatic Java import is paused to protect the original Eclipse metadata.');
      return { ...state };
    }
    const eclipseRoot = eclipsePresent ? roots[0] : undefined;
    const eclipseChoice = eclipseRoot && context.globalState?.get?.(eclipseKey(eclipseRoot));
    const settingsOnlyChoice = eclipseRoot && context.globalState?.get?.(settingsOnlyKey(eclipseRoot));
    const settingsOnlyApproved = eclipseRoot && settingsOnlyChoice?.mode === 'settings-only-maven' &&
      validSettingsOnlyMavenBackup(settingsOnlyChoice, eclipseRoot, eclipseStorage);
    const originalProjectFile = eclipseRoot && path.join(eclipseRoot, '.project');
    let originalChoiceAllowed = false;
    if (eclipseChoice?.mode === 'original' && originalProjectFile) try {
      const stat = fs.lstatSync(originalProjectFile);
      originalChoiceAllowed = stat.isFile() && !stat.isSymbolicLink();
    } catch { /* The original Eclipse descriptor is unavailable. */ }
    if (eclipseRoot && !originalChoiceAllowed && !settingsOnlyApproved) {
      const root = eclipseRoot;
      const record = eclipseChoice;
      if (!record || !validEclipseIsolatedModel(record, eclipseStorage, workspacePaths())) {
        update('eclipse-review-required', 'Review the Eclipse project in Project from Existing Sources. ' +
          'The original Eclipse metadata is protected from automatic Java import.');
        return { ...state };
      }
      const { javaHome, serverPath, problems } = enginePaths();
      if (!javaHome || !serverPath) {
        update('configuration-required', desktop ? problems.join(' ') || 'The Java engine of this installation is incomplete. Install Rocketbrain again.' :
          'Configure the Java engine before opening the isolated Eclipse project.');
        return { ...state };
      }
      if (!eclipseStarting) eclipseStarting = (async () => {
        const service = createGradleSourceFallbackClient({ vscode, record, output, javaHome, serverPath,
          storagePath: path.join(eclipseStorage, 'jdt', path.basename(record.shadowRoot)),
          projectJdks: projectJdks(), allowLibraryDefinitions: true, lombok: processors.lombok(), onLombokFailure: processors.refuse,
          onExit() { if (eclipseClient === service) { eclipseClient = undefined; update('error', ENGINE_EXITED); } } });
        try {
          await service.start();
          if (disposed || !hasEclipseMetadata(workspacePaths())) {
            await service.stop();
            throw Error('The reviewed Eclipse project changed during Java startup.');
          }
          const refreshed = refreshEclipseIsolatedModelDigests(record, eclipseStorage, workspacePaths());
          await context.globalState.update(eclipseKey(root), refreshed);
          eclipseClient = service;
          update('eclipse-isolated', 'Eclipse Java source navigation is ready. ' +
            'The original .project and .classpath remain outside the Java engine workspace.');
        } catch (error) {
          await service.stop().catch(() => {});
          update('error', error.message);
          throw error;
        }
      })().finally(() => { eclipseStarting = undefined; });
      await eclipseStarting;
      return { ...state };
    }
    const usableSourceFallback = Boolean(sourceFallbackRecord &&
      canRestoreSourceFallback(sourceFallbackRecord));
    if (sourceFallbackRecord && !usableSourceFallback) {
      output.appendLine('Saved Java source index is unavailable; automatic Gradle/Maven import remains enabled in the main Java session.');
      showSourceFallback();
    }
    const { javaHome, serverPath, debugBundlePath, problems } = enginePaths();
    if (!serverPath || !javaHome) {
      update('configuration-required', desktop ? problems.join(' ') || 'The Java engine of this installation is incomplete. Install Rocketbrain again.' :
        'Set rocketbrain.java.serverPath to an extracted official JDT LS distribution and rocketbrain.java.javaHome to an independent JDK 25+.');
      return { ...state };
    }
    const generatedBefore = generatedKey && !generatedVerified && !eclipseInspection.present
      ? beginJdtGeneratedMetadata(roots) : null;
    if (generatedKey && !generatedVerified && !eclipseInspection.present && !generatedBefore) {
      output.appendLine('JDT metadata provenance is unavailable: pre-existing Eclipse settings, linked resources, ' +
        'or the bounded scan limits (1024 metadata files, 32 MiB, 20000 directories) need review.');
    }
    managedJdtPending = generatedBefore || undefined;
    managedJdtPendingKey = generatedBefore ? generatedKey : undefined;
    managedJdtPendingRoots = generatedBefore ? roots : undefined;
    managedJdtReady = false;
    try {
      const index = override || storedIndex();
      const bundle = desktop ? await updateManagedDebugger(managedEngine, { javaHome, serverPath, debugBundlePath },
        message => output.appendLine(message)) : debugBundlePath;
      const gradleImport = resolveGradleImportJdk({ workspaceFolders: config.get('gradleDistribution','wrapper') === 'local'
        ? [] : vscode.workspace.workspaceFolders || [],
        engineJavaHome: javaHome, configuredGradleJavaHome: config.get('gradleJavaHome') });
      const gradleJavaHome = gradleImport.javaHome;
      if (gradleImport.selectedAutomatically) {
        const version = inspectJdk(gradleJavaHome)?.major;
        output.appendLine(`Gradle import: selected installed Java ${version || 'compatible'} for wrapper ${
          gradleImport.findings.map(item => item.gradleVersion).join(', ')}. The JDT language server keeps its configured JDK.`);
      }
      if (gradleImport.issue) output.appendLine(`Gradle import: ${gradleImport.issue}`);
      const useMaven = !usableSourceFallback && mavenImportNeeded(eclipseInspection, reviewedMavenRoot);
      const importer = useMaven ? mavenLaunch(config, javaHome, index.storage) : undefined;
      const runtimes = projectJdks();
      const launch = resolveLaunch({
        serverPath,javaHome:importer?.javaHome ?? javaHome,vmOptions:importer?.vmOptions,debugBundlePath:bundle,
        storagePath:index.storage,trustedWorkspace:vscode.workspace.isTrusted,
        ...processing,gradleUserHome:config.get('gradleUserHome',''),
        cacheContext:{projectJdks:runtimes,
          gradleHome:config.get('gradleDistribution','wrapper') === 'local'
            ? config.get('gradleImportHome','') || config.get('gradleHome','') : config.get('gradleHome',''),
          gradleDistribution:config.get('gradleDistribution','wrapper'),gradleJavaHome:gradleJavaHome || '',
          gradleUserHome:config.get('gradleUserHome',''),
          ...(importer && { mavenUserSettings:importer.userSettings,mavenLocalRepository:importer.localRepository,
            mavenImporterJdkSource:importer.source,mavenImporterJavaHome:importer.javaHome,
            mavenImporterVmOptions:importer.vmOptions })}
      });
      if (useMaven) output.appendLine('Maven import uses the JDT language server JVM; importer JDK and VM options also affect that server.');
      const extractInterfaceReplaceUsages = config.get('extractInterface.replaceUsages', false) === true;
      const settings = serverSettings(runtimes, { gradleHome: config.get('gradleHome'),
        gradleImportHome:config.get('gradleImportHome',''),
        gradleDistribution:config.get('gradleDistribution','wrapper'),gradleJavaHome,
        gradleUserHome:config.get('gradleUserHome',''),
        mavenUserSettings:importer?.userSettings,extractInterfaceReplaceUsages,gradleAnnotationProcessing:launch.annotationProcessing.gradle,
        favoriteStaticMembers:engineStatics(staticMembers(config.get('staticImport.favorites'))),includeSourceMethodDeclarations:desktop,...(desktop && {filteredTypes:engineFilters(excludedNames(vscode))}) });
      // The libraries of IntelliJ IDEA module files, for folders of sources (docs/desktop-03950-iml-libraries.md).
      const references = imlReferences();
      if (references) settings.java.project = { ...settings.java.project, referencedLibraries: references };
      if (usableSourceFallback) {
        settings.java.import.gradle.enabled = false;
        settings.java.import.maven.enabled = false;
        output.appendLine('Source-only Java index: automatic Gradle/Maven model import disabled in the main Java session.');
      }
      const {profile:nullChecks,...nullAnalysis}=readNullChecks(config);
      settings.java.compile.nullAnalysis=nullAnalysis;
      if (inspections) settings.java.settings = { url: await inspections.engineSettingsUrl(api.compilerOptions?.checks()) };
      engineBuilds.starting(settings); mayBuild = settings.java.autobuild?.enabled !== false;
      if (api.buildSettings?.isAuto() === false) settings.java.autobuild = { ...settings.java.autobuild, enabled: false };
      const { LanguageClient, ErrorAction, CloseAction, RevealOutputChannelOn, State, Trace } = require('vscode-languageclient/node');
      if (generatedBefore && context.globalState?.update) {
        await context.globalState.update(generatedKey, generatedBefore);
      }
      if (!fileWatcher) {
        // The engine asks for watchers of its own, .project and .classpath among them, but only once its first build is done.
        fileWatcher = vscode.workspace.createFileSystemWatcher('**/{*.java,pom.xml,build.gradle,build.gradle.kts,settings.gradle,settings.gradle.kts,gradle.properties,.project,.classpath}');
        const created = fileWatcher.onDidCreate?.(uri => {
          if (uri.scheme === 'file' && path.basename(uri.fsPath) === 'pom.xml') checkAddedMavenProject();
          // The first class in a source folder that was not there yet.
          if (uri.scheme === 'file' && moduleClasspaths.isMissing(uri.fsPath)) followModules();
        });
        if (created) subscriptions.push(created);
        subscriptions.push(fileWatcher);
      }
      if (!buildStart) subscriptions.push(buildStart = createBuildStart(vscode, () => api.workbench?.getSnapshot?.().projects ?? [], { memory: context.workspaceState,
        // What a lombok.config says counts only when the classes below it are compiled again.
        configured(projects) {
          if (disposed || !client || state.state !== 'running' || !definitionReadiness?.isReady) return;
          output.appendLine(`lombok.config has changed: compiling ${projects.map(project => project.name).join(', ')} again.`);
          void engineBuilds.run(client, { full: true, uris: projects.map(project => project.uri) }).catch(error => output.appendLine('Java build: ' + error.message));
        } }));
      const addresses = addressesFor(vscode), addressOf = addresses?.converters.code2Protocol ?? (uri => uri.toString()), plain = plainAnswers(output);
      const changes = createProjectChanges({
        settle: () => next.sendRequest('workspace/executeCommand', { command: 'java.project.getAll', arguments: [] }),
        onSilence: isTold => { void leaveStuck(next, isTold).catch(reportSetupError); },
        before: () => client === next && engineBuilds.beforeImport()
      });
      const asked = (type, param, token, send) => plain(type, param, token, changes.asked(send)), toEngine = addresses?.asked(asked) ?? asked;
      projectChanges = changes; buildWarnings?.clear();
      const readiness = createDefinitionReadiness(), startFiles = (await triggerFiles(vscode)).map(file => addresses ? addressOf(vscode.Uri.parse(file)) : file);
      const texts = createEngineTexts(vscode, async (method, params) => { if (client === next) await next.sendNotification(method, params); }, document => addressOf(document.uri));
      const told = texts.told(changes.told(reopenWhenBack(vscode, javaDocumentSelector, texts.open, document => addressOf(document.uri))));
      const next = new (quietClient(LanguageClient, line => { changes.noted(line); if (client === next) engineBuilds.noted(line); }))('rocketbrain-java', 'Rocketbrain Java', { command: launch.command, args: launch.args, options: launch.options }, {
        documentSelector: javaDocumentSelector,
        ...(addresses && { uriConverters: addresses.converters }),
        outputChannel: output,
        ...(definitionTrace ? { traceOutputChannel: definitionTrace.traceOutputChannel } : {}),
        initializationOptions: { bundles: launch.bundles, workspaceFolders: (vscode.workspace.workspaceFolders || []).map(folder => addressOf(folder.uri)), ...(startFiles.length && { triggerFiles: startFiles }), settings, extendedClientCapabilities: { progressReportProvider: true, classFileContentsSupport: true, overrideMethodsPromptSupport: false, hashCodeEqualsPromptSupport: false, advancedOrganizeImportsSupport: false,advancedExtractRefactoringSupport:false } },
        synchronize: { fileEvents: fileWatcher },
        // What went wrong stands in the output and the log, never in a notification with the engine's own words.
        revealOutputChannelOn: RevealOutputChannelOn.Never,
        initializationFailedHandler: () => false,
        middleware: {
          ...texts.middleware, ...(buildWarnings && { handleDiagnostics: buildWarnings.handleDiagnostics }),
          // Rocketbrain lays out Java itself. With two formatters the editor would ask which of them to take.
          handleRegisterCapability: (params, register) => register(api.layout?.isOn ? withoutLayouts(params) : params),
          sendRequest: launch.annotationProcessing.lombok ? guardRenames(toEngine, id => javaText(id), { files: () => vscode.workspace.findFiles('**/*.java', '**/{node_modules,.git,.gradle}/**', 20000), wayTo: id => vscode.workspace.asRelativePath(vscode.Uri.parse(id), false) }) : toEngine,
          sendNotification: addresses?.told(told) ?? told,
          async provideCompletionItem(document, position, how, token, provide) {
            // Two dots ask for what can be done with the code before them (command-completion-vscode.js).
            if (desktop && asksForCommands(vscode, document, position)) return [];
            // The engine wants to be asked at a blank and in comments as well: a list there would take the next Enter.
            if (desktop && opensNoList(document.getText(), document.offsetAt(position), how?.triggerCharacter)) return [];
            const [result, more] = await Promise.all([provide(document, position, how, token), desktop ? chainedCompletions(vscode, document, position, token).catch(() => []) : []]);
            if (!desktop || token.isCancellationRequested || client !== next || document.isClosed) return result;
            // The engine's own templates go; those of Editor | General | Postfix Completion are Rocketbrain's (postfix-templates.js).
            return shapeCompletions(vscode, document, position, markJdtCompletions(vscode, document, position, result ?? (more.length ? [] : result)), { ...completionOptions(vscode), more, recent: context.globalState.get(recentCompletionsKey, []) });
          },
          resolveCompletionItem(item, token, resolve) {
            return desktop ? resolveJdtCompletion(vscode, item, token, resolve) : resolve(item, token);
          },
          async provideHover(document, position, token, provide) {
            const version = document.version;
            const hover = await provide(document, position, token);
            if (token.isCancellationRequested || document.isClosed || document.version !== version || client !== next) return;
            if (!desktop || !hover) return hover;
            const compact = await compactJavaDefinitionHover(vscode, hover);
            if (token.isCancellationRequested || document.isClosed || document.version !== version || client !== next) return;
            return compact;
          },
          async provideDefinition(document, position, token, provide) {
            const trace = definitionTrace?.begin(token);
            try {
              reportDefinitionPhase('jdt-request');
              const version = document.version;
              if (sourceFallbackClient && sourceFallbackRecord && document.uri.scheme === 'file') {
                try {
                  trace?.mark('source-index-await');
                  const sourceResult = await sourceFallbackClient.definition(document, position, token);
                  trace?.mark('source-index-returned');
                  if (sourceResult && (!Array.isArray(sourceResult) || sourceResult.length)) {
                    reportDefinitionPhase('source-index-result');
                    return sourceResult;
                  }
                } catch (error) { output.appendLine('Source-only Java definition: ' + error.message); }
              }
              trace?.mark('readiness-await');
              const indexed = await readiness.wait(token);
              trace?.mark(indexed ? 'readiness-ready' : 'readiness-not-ready');
              if (!indexed || token.isCancellationRequested || client !== next || document.isClosed ||
                  document.version !== version || !vscode.workspace.isTrusted) {
                reportDefinitionPhase(!vscode.workspace.isTrusted ? 'unavailable' :
                  !indexed && !token.isCancellationRequested && client === next &&
                  !document.isClosed && document.version === version && vscode.workspace.isTrusted ?
                  'jdt-indexing-timeout' : 'jdt-request-abandoned',
                !vscode.workspace.isTrusted ? 'workspace-untrusted' : undefined);
                return;
              }
              try {
                trace?.mark('provider-await');
                const point = definitionPoint(document.lineAt?.(position.line)?.text ?? '', position), ask = at => provide(document, at === position ? position : new vscode.Position(at.line, at.character), token), isNothing = answer => !answer || Array.isArray(answer) && !answer.length;
                let result = await ask(point);
                // The name in a static import that means several members has no declaration for the engine.
                if (isNothing(result) && !token.isCancellationRequested) result = await importedMembers(vscode, document, position, { definition: ask, request: (method, params) => next.sendRequest(method, params, token), addressOf, uriOf: text => next.protocol2CodeConverter.asUri(text), token }).catch(() => undefined) ?? result;
                trace?.mark('provider-returned');
                // The library answers nothing for a question that was called off, as when Ctrl is let go. That says nothing about the name.
                reportDefinitionPhase(token.isCancellationRequested ? 'jdt-request-abandoned' : result && (!Array.isArray(result) || result.length) ? 'jdt-result' : 'jdt-empty');
                return result;
              } catch (error) {
                trace?.mark('provider-error');
                reportDefinitionPhase(token.isCancellationRequested ? 'jdt-request-abandoned' : 'jdt-error');
                throw error;
              }
            } finally { trace?.finish(); }
          },
          workspace:{configuration:(params,token,ask) => answerConfiguration(vscode,params,token,ask),willRenameFiles(event,next){
            // This exact folder change already includes approved JDT-equivalent text edits.
            // The same holds for the files the Project view renames and moves (src/project-files-vscode.js).
            return api.refactoring?.isApplyingPackageRename(event.files)||projectMoves.covers(event.files)?undefined:next(event);
          }},
          provideInlayHints(document,range,token,next) {
            return api.codeHints?.available(document)?[]:next(document,range,token);
          },
          provideDocumentSymbols(document,token,next) {
            return api.structure.outline(document,token,next);
          },
          provideDocumentFormattingEdits(document,options,token,next) {
            return api.formatting.native(document,undefined,options,token,()=>next(document,options,token));
          },
          provideDocumentRangeFormattingEdits(document,range,options,token,next) {
            return api.formatting.native(document,range,options,token,()=>next(document,range,options,token));
          },
          async provideCodeActions(document,range,context,token,provide) {
            // Optimize Imports is Rocketbrain's own: the engine isn't kept waiting for.
            if (desktop && context?.only?.value === 'source.organizeImports') return [];
            const version = document.version;
            const actions = await provide(document,range,askedContext(inspections,document,context,range),token);
            // Those that come with their edits: the others get them when they are resolved. Optimize Imports is Rocketbrain's own.
            const offered = desktop ? await Promise.all((offeredActions(document,range,actions) ?? []).filter(action => action.kind?.value !== 'source.organizeImports').map(action => ownImportsOf(vscode, action))) : offeredActions(document,range,actions);
            if (api.layout && context?.triggerKind === vscode.CodeActionTriggerKind?.Invoke) for (const action of offered ?? []) await api.layout.laidAction(action);
            if (document.isClosed || document.version !== version || token.isCancellationRequested) return [];
            return offered?.map(action => {
              const named = namedAction(action.kind?.value,action.title);
              if (!named || named !== ACTIONS.constant && (document.isDirty || range.isEmpty)) return action;
              const reviewed = new vscode.CodeAction(named === ACTIONS.constant ? 'Extract Java Constant…' : action.title,action.kind);
              reviewed.disabled = action.disabled;
              reviewed.command = {command:named.command,title:reviewed.title,arguments:[editorAnchor(document,range)]};
              return reviewed;
            });
          },
          async resolveCodeAction(item,token,resolve) {
            if (Object.values(ACTIONS).some(action => action.command === item.command?.command)) return item;
            try { const resolved = await resolve(item,token), own = desktop ? await ownImportsOf(vscode, resolved) : resolved; return api.layout ? await api.layout.laidAction(own) : own; } catch (error) {
              // The editor drops this error without a word, and the chosen action would just do nothing.
              if (error?.message === NOT_DONE) vscode.window.setStatusBarMessage(NOT_DONE, 5000);
              throw error;
            }
          }
        },
        errorHandler: { error: () => ({ action: ErrorAction.Continue }), closed: () => {
          if (!disposed && client === next) {
            const isStarting = state.state === 'starting';
            client = undefined; lastSettings = undefined; managedJdtReady = false; readiness.stop(); if (definitionReadiness === readiness) definitionReadiness = undefined;
            // While it starts, start() fails as well, and there it is decided what follows.
            if (isStarting && launch.annotationProcessing.lombok) return { action: CloseAction.DoNotRestart };
            if (processors.blame()) { update('stopped', 'Java server is stopped.'); void serial(startNow).catch(error => output.appendLine(error.message)); }
            else { processors.ended(); update('error', ENGINE_EXITED); }
          }
          return { action: CloseAction.DoNotRestart }; } },
        markdown: { isTrusted: false }
      });
      state = { ...state, serverPath: launch.serverPath, javaHome: launch.javaHome, debugBundlePath: launch.bundles[0], debugBuild: launch.debugBuild, runtimeIdentity: launch.identity,
        workspaceData: launch.data,indexGeneration:index.generation,extractInterfaceReplaceUsages,annotationProcessing:launch.annotationProcessing,nullChecks,
        gradleJavaHome,gradleImportIssue:gradleImport.issue };
      client = next; processors.begin(launch);
      mavenLaunchActive = useMaven;
      definitionReadiness = readiness;
      if (vscode.workspace.workspaceFolders?.length) projectAnalysis.begin();
      update('starting', 'Starting the independent Eclipse JDT Language Server.');
      // Before the engine is ready it tells the same of the projects that it finds; they are read when it is.
      const tellProjects = what => { if (client === next && readiness.isReady && state.state === 'running') for (const listener of [...projectListeners]) listener(what); };
      next.onDidChangeState?.(({ newState }) => { if (newState === State?.Stopped) changes.stop(); });
      next.onNotification('language/status', event => {
        changes.status(event);
        // Sent at the end of an import and of every reload of a build. What these showed of their progress is over then.
        if (event.type === 'ProjectStatus') { if (client === next && readiness.isReady) projectAnalysis.ready(); tellProjects('done'); }
        if (event.type === 'ServiceReady') {
          readiness.complete();
          if (client === next && generatedBefore && JSON.stringify(workspacePaths()) === JSON.stringify(roots) &&
              jdtMetadataKey(workspacePaths()) === generatedKey) managedJdtReady = true;
          if (client === next) projectAnalysis.ready();
          if (client === next && generatedKey && context.globalState?.update &&
              vscode.workspace.isTrusted) {
            if (generatedBefore) completePendingJdtMetadata();
            const record = !generatedBefore && generatedVerified
              ? refreshJdtGeneratedMetadata(previousGenerated, workspacePaths(), true) : null;
            if (record) {
              managedJdtWrite = context.globalState.update(generatedKey, record).then(() => {
                managedJdtRecord = record;
                managedJdtKey = generatedKey;
                managedJdtRoots = roots;
                managedJdtPending = managedJdtPendingKey = managedJdtPendingRoots = undefined;
                notifyGeneratedMetadata();
              }, error => output.appendLine('JDT metadata provenance could not be saved: ' + error.message));
            }
          }
          if (client === next && state.state === 'running') {
            showStatus();
            followModules();
            processors.ready(next);
            refreshWithTests(next);
          }
        }
        if (event.type === 'Error') output.appendLine(`JDT LS: ${event.message}`);
        else output.appendLine(`JDT LS ${event.type}: ${event.message}`);
      });
      // 100: a project has another classpath. 200 and 210: projects were imported or deleted, and 'ProjectStatus' follows.
      next.onNotification('language/eventNotification', event => {
        // What is opened while the projects are read for the first time is taken in by the engine itself when it is done.
        if (event?.eventType === 200 && client === next && readiness.isReady) void texts.imported([event.data ?? []].flat()).catch(error => output.appendLine('Java documents: ' + error.message));
        if (event?.eventType === 100 && client === next && typeof event.data === 'string') moduleClasspaths.changed(event.data);
        if ([100, 200, 210].includes(event?.eventType)) tellProjects('changed');
      });
      next.onNotification('language/progressReport', event => {
        changes.progress(event);
        if (client !== next) return;
        engineBuilds.progress(event);
        projectAnalysis.progress(event);
      });
      try { await next.start(); } catch (cause) { throw Object.assign(Error(NOT_STARTED), { cause }); }
      if (definitionTrace) await next.setTrace(Trace.Messages).catch(() => {
        output.appendLine('definition diagnostic protocol trace unavailable');
      });
      await next.sendNotification('workspace/didChangeConfiguration', { settings }).catch(cause => { throw client === next ? cause : Object.assign(Error(NOT_STARTED), { cause }); });
      if (client !== next) throw Error(NOT_STARTED);
      lastSettings=settings;
      if (restoreSavedFallback && usableSourceFallback && sourceFallbackRecord && !sourceFallbackClient &&
          canRestoreSourceFallback(sourceFallbackRecord)) {
        const restoringRecord = sourceFallbackRecord;
        void startSourceFallback(restoringRecord).then(() => {
          output.appendLine('Source-only Java index restored from the app cache.');
        }, error => { sourceFallbackError = error.message; showSourceFallback();
          output.appendLine('Source-only Java index restore: ' + error.message);
          if (sourceFallbackRecord === restoringRecord && !disposed) {
            void api.stopSourceFallback().then(() => {
              output.appendLine('Source index restore failed; normal Gradle/Maven project import restored.');
            }, restoreError => {
              output.appendLine('Could not restore normal Java project import: ' + restoreError.message);
            });
          }
        });
      }
      showSourceFallback();
      epoch++;
      const { gradle: hasGradleProcessors, lombok } = launch.annotationProcessing;
      output.appendLine('Java editor annotation processing: Maven follows the POM, Gradle processor sync '+
        (hasGradleProcessors ? 'enabled' : 'disabled')+', Lombok editor agent '+(lombok?.version || 'disabled')+'.');
      update('running', 'Eclipse JDT LS is connected. Java completion, diagnostics, navigation and rename use this engine. Spring endpoints/settings currently use Rocketbrain source analysis, not Spring LS.' +
        (gradleImport.issue ? ` Gradle project import needs attention: ${gradleImport.issue}` : ''));
      // A minute later the disk is quiet: indexes of engines that are gone make room.
      if (desktop) setTimeout(() => { void dropOldIndexes(index.storage, launch.identity).then(dropped => { if (dropped.length) output.appendLine(`Unused Java indexes were deleted: ${dropped.length}.`); }).catch(() => {}); }, 60000).unref?.();
      if (readiness.isReady) { followModules(); processors.ready(next); refreshWithTests(next); }
      api.codeHints?.refresh();
    } catch (error) {
      refreshProjectModel.cancelAll();
      const failed = client; client = undefined; lastSettings = undefined;
      managedJdtReady = false;
      definitionReadiness?.stop();
      definitionReadiness = undefined;
      if (failed) await failed.stop(1000).catch(() => {});
      if (error.message === NOT_STARTED && !disposed && processors.blame(true)) return startNow(override, restoreSavedFallback, reviewedMavenRoot);
      processors.ended();
      update('error', error.message); throw error;
    }
    return { ...state };
  }
  // Every build goes this way first. Answers the projects whose compiled classes are gone, which only a build of everything writes again, and
  // whether all classes have to be written again because Lombok or the processors were not there when they were made.
  async function readyToBuild(cancellation, uris) {
    await buildStart?.filesAreKnown(cancellation);
    await engineBuilds.wait(processors.settled(cancellation), cancellation);
    await api.compilerOptions?.ready(uris); await syncInspections();
    // Classes that were compiled with other options are as good as none. why: said in the build where that is the only reason.
    const gone = buildStart?.uncompiled(uris) ?? [], changed = (api.compilerOptions?.changed(uris) ?? []).filter(one => !gone.some(({ id }) => id === one.id));
    return { uncompiled: [...gone, ...changed], isStale: processors.isStale(), why: gone.length ? undefined : CHANGED };
  }
  const api = {
    /** The log of the Java part, for what counts and asks from outside of it. */
    output,
    /** The builds of the engine: what they say beside their answer, and the processors that cannot run in it (processor-failure.js). */
    engineBuilds, buildWarnings,
    /** The class paths of the engine with what the build settings leave out, and the processors that they give a project (build-settings-vscode.js). */
    followModules: modules => moduleClasspaths.follow(modules), processingOf: root => engineBuilds.isOff(root) ? undefined : moduleClasspaths.processingOf(root), classpathProblems: () => moduleClasspaths.problems(),
    buildingChanged() { void tellBuilding().catch(error => output.appendLine('Java build: ' + error.message)); },
    /**
     * The engine has changed what it knows of the projects: 'changed' for a classpath, 'done' when it is through with an import or a reload.
     */
    onDidChangeProjects(listener) {
      projectListeners.add(listener);
      return { dispose: () => projectListeners.delete(listener) };
    },
    /** Settled as soon as the engine is through with the imports and reloads that anyone has asked for. In between it lists only a part of the projects. */
    projectsSettled: () => projectChanges?.settled(),
    /** The running engine, for the thread dump. */
    engineProcess: () => ({ pid: client?._serverProcess?.pid, javaHome: state.javaHome }),
    async prepareSettingsOnlyMaven(root) {
      if (!context.globalState?.update || typeof root !== 'string' ||
          !path.isAbsolute(root)) {
        throw Error('Choose an absolute reviewed Maven project before protecting its settings.');
      }
      if (client || eclipseClient) await serial(() => stopNow(true));
      const record = createSettingsOnlyMavenBackup(root, eclipseStorage);
      if (!validSettingsOnlyMavenBackup(record, root, eclipseStorage)) {
        throw Error('The Maven settings backup could not be verified. Java import remains paused.');
      }
      const key = settingsOnlyKey(root), previous = context.globalState.get?.(key);
      await context.globalState.update(key, record);
      output.appendLine('Reviewed Maven metadata backup: ' + record.backupRoot);
      return { status: 'prepared', root, previous, backupRoot: record.backupRoot,
        settingsFiles: record.backupFiles.length };
    },
    async restoreSettingsOnlyMaven(root, previous) {
      const key = settingsOnlyKey(root);
      if (!key || !context.globalState?.update || previous &&
          !validSettingsOnlyMavenBackup(previous, root, eclipseStorage, false)) {
        throw Error('The previous Maven settings review is unavailable.');
      }
      await context.globalState.update(key, previous);
    },
    generatedMetadataForDirectory(directory) {
      if (!desktop || !vscode.workspace.isTrusted || typeof directory !== 'string' ||
          !path.isAbsolute(directory)) return [];
      const roots = workspacePaths();
      if (!roots.some(root => samePath(root, directory) || samePath(root, path.dirname(directory)))) return [];
      const key = generatedKeyForTree(roots);
      if (client && definitionReadiness?.isReady && managedJdtPendingKey === key) completePendingJdtMetadata();
      const record = managedJdtKey === key ? managedJdtRecord : context.globalState?.get?.(key);
      if (!validGeneratedForTree(record, roots, key)) return [];
      let canonicalDirectory;
      try {
        if (fs.lstatSync(directory).isSymbolicLink()) return [];
        canonicalDirectory = fs.realpathSync.native(directory);
      } catch { return []; }
      const files = record.files.filter(file => samePath(path.dirname(file.path), canonicalDirectory));
      for (const file of files) {
        try {
          const stat = fs.lstatSync(file.path);
          if (!stat.isFile() || stat.isSymbolicLink() || stat.dev !== file.dev ||
              stat.ino !== file.ino || stat.birthtimeMs !== file.birthtimeMs ||
              stat.mtimeMs !== file.mtimeMs || stat.size !== file.size) {
            generatedMetadataValidation = undefined;
            return [];
          }
        } catch { generatedMetadataValidation = undefined; return []; }
      }
      return files.map(file => path.basename(file.path));
    },
    invalidateGeneratedMetadataCache() {
      generatedMetadataValidation = undefined;
      generatedMetadataKeyCache = undefined;
    },
    onDidChangeGeneratedMetadata(listener) {
      generatedMetadataListeners.add(listener);
      return { dispose: () => generatedMetadataListeners.delete(listener) };
    },
    async prepareEclipseIsolatedModel(plan, root) {
      if (!context.globalState?.update) throw Error('Eclipse project storage is unavailable.');
      if (vscode.debug.activeDebugSession) throw Error('Stop the Java debugger before switching project models.');
      const reviewed = reviewEclipseIsolatedModel(plan.review, plan.project.relative);
      const openedRoot = path.resolve(root);
      if (!samePath(openedRoot, reviewed.review.root) && !samePath(openedRoot, reviewed.project.root)) {
        throw Error('Open the reviewed Eclipse project or its workspace directory.');
      }
      if (workspacePaths().some(item => samePath(path.resolve(item), openedRoot))) {
        await serial(() => stopNow(true));
      }
      const previous = context.globalState.get?.(eclipseKey(openedRoot));
      const created = createEclipseIsolatedModel(reviewed, eclipseStorage);
      const record = { ...created, root: openedRoot, mode: 'isolated' };
      if (!validEclipseIsolatedModel(record, eclipseStorage, [openedRoot])) {
        throw Error('The separate Eclipse Java model did not match the reviewed original.');
      }
      await context.globalState.update(eclipseKey(openedRoot), record);
      if (workspacePaths().some(item => samePath(path.resolve(item), openedRoot)) &&
          javaModeActive() && vscode.workspace.isTrusted) await serial(startNow);
      return { status: 'prepared', root: openedRoot, previous,
        sourceRoots: record.sourceRoots.length,
        libraries: record.libraryPaths.length };
    },
    async prepareOriginalEclipseModel(root) {
      if (!context.globalState?.update || typeof root !== 'string' || !path.isAbsolute(root)) {
        throw Error('An absolute Eclipse workspace and project storage are required.');
      }
      if (workspacePaths().some(item => samePath(path.resolve(item), path.resolve(root)))) {
        await serial(() => stopNow(true));
      }
      const previous = context.globalState.get?.(eclipseKey(root));
      await context.globalState.update(eclipseKey(root), { version: 1, mode: 'original', root });
      return { status: 'prepared', root, previous };
    },
    async restoreEclipseModel(root, previous) {
      if (!context.globalState?.update || typeof root !== 'string' || !path.isAbsolute(root)) {
        throw Error('An absolute Eclipse workspace and project storage are required.');
      }
      const open = workspacePaths().some(item => samePath(path.resolve(item), path.resolve(root)));
      if (open) await serial(() => stopNow(true));
      if (previous && (previous.mode === 'isolated'
        ? !validEclipseIsolatedModel(previous, eclipseStorage, [root])
        : previous.mode !== 'original' || !samePath(previous.root, root))) {
        await context.globalState.update(eclipseKey(root), undefined);
        update('eclipse-review-required', 'The previous Eclipse project model changed. Review it again.');
        throw Error('The previous Eclipse project model changed. Review it again.');
      }
      await context.globalState.update(eclipseKey(root), previous);
      if (open && javaModeActive() && vscode.workspace.isTrusted) await serial(startNow);
    },
    async cancelEclipseIsolatedModel(root) {
      if (!context.globalState?.update) return;
      if (workspacePaths().some(item => samePath(path.resolve(item), path.resolve(root)))) {
        await serial(() => stopNow(true));
      }
      await context.globalState.update(eclipseKey(root), undefined);
    },
    getSourceFallback: () => sourceFallbackRecord ? { root: sourceFallbackRecord.root,
      sourceRoots: sourceFallbackRecord.sourceRoots.length,
      completeness: sourceFallbackRecord.completeness } : null,
    async activateSourceFallback(plan) {
      if (!vscode.workspace.isTrusted) throw Error('Trust the workspace before indexing Java sources.');
      if (!client?.isRunning() || state.state !== 'running') throw Error('Start the Java engine before indexing sources.');
      if (vscode.debug.activeDebugSession) throw Error('Stop the active debug session before switching to the source-only Java index.');
      if (sourceFallbackRecord) throw Error('Detach the current Java source index before creating another.');
      const record = createGradleSourceShadow(plan, sourceFallbackStorage);
      let mainSessionImportDisabled = false;
      try {
        await context.workspaceState.update(sourceFallbackKey, record);
        sourceFallbackRecord = record;
        sourceFallbackError = undefined;
        showSourceFallback();
        await serial(async () => { await stopNow(true); return startNow(undefined, false); });
        mainSessionImportDisabled = Boolean(client?.isRunning() && state.state === 'running');
        await startSourceFallback(record);
        output.appendLine(`Source-only Java index attached: ${record.sourceRoots.length} reviewed source roots. Gradle build model and external dependencies remain unverified.`);
        return { status: 'source-indexed', root: record.root,
          sourceRoots: record.sourceRoots.length, completeness: record.completeness };
      } catch (error) {
        if (sourceFallbackClient) await sourceFallbackClient.stop().catch(() => {});
        sourceFallbackClient = undefined;
        sourceFallbackRecord = undefined;
        sourceFallbackError = undefined;
        await context.workspaceState.update(sourceFallbackKey, undefined);
        showSourceFallback();
        try { removeGradleSourceShadow(record, sourceFallbackStorage, workspacePaths()); }
        catch (cleanupError) { output.appendLine('Source index cache retained: ' + cleanupError.message); }
        if (mainSessionImportDisabled) {
          try {
            await serial(async () => { await stopNow(true); return startNow(); });
            if (!client?.isRunning() || state.state !== 'running') {
              throw Error('The normal Java engine did not return to the running state.');
            }
            output.appendLine('Source index startup failed; normal Gradle/Maven project import restored.');
          } catch (restoreError) {
            output.appendLine('Could not restore normal Java project import: ' + restoreError.message);
            throw new AggregateError([error, restoreError],
              'Java source index failed and normal project import could not be restored. Restart the Java engine.');
          }
        }
        throw error;
      }
    },
    async stopSourceFallback() {
      const record = sourceFallbackRecord;
      if (!record) return { status: 'inactive' };
      if (sourceFallbackClient) await sourceFallbackClient.stop();
      sourceFallbackClient = undefined;
      await context.workspaceState.update(sourceFallbackKey, undefined);
      sourceFallbackRecord = undefined;
      sourceFallbackError = undefined;
      showSourceFallback();
      try { removeGradleSourceShadow(record, sourceFallbackStorage, workspacePaths()); }
      catch (error) { output.appendLine('Detached source index; cache retained: ' + error.message); }
      try { await api.workbench?.sourceFallbackDetached?.(); }
      catch (error) { output.appendLine('Source index continuation: ' + error.message); }
      await api.restart();
      return { status: 'detached' };
    },
    start: () => serial(startNow),
    ensureMavenImportRuntime: root => serial(() => ensureMavenImportRuntime(root)),
    stop: () => serial(stopNow),
    restart: () => serial(async () => {
      if (!javaModeActive()) return { ...state, message: 'Switch to Java mode to restart the Java engine.' };
      await stopNow();
      return startNow();
    }),
    configureImportSettings: async values => {
      const allowed = new Set(['gradleDistribution', 'gradleImportHome', 'gradleJavaHome',
        'gradleUserHome', 'maven.userSettings', 'maven.localRepository']);
      if (!values || Object.keys(values).some(key => !allowed.has(key))) {
        throw Error('Unexpected build import setting.');
      }
      await writeEngineSettings(values);
      return reloadSetup(Object.keys(values).every(key => key.startsWith('maven.')));
    },
    setWorkspaceMode(mode) {
      workspaceMode = mode;
      inheritanceMarks?.refresh();
      if (desktop) {
        showStatus();
        autostart?.check();
      }
    },
    suspendForContainer: () => serial(async () => {
      if (disposed || containerOwner) throw Error('The local Java service already has a container owner.');
      if (vscode.debug.activeDebugSession) throw Error('Finish the active debug session before switching the Java language engine.');
      const wasRunning = Boolean(client);
      const priorState = state;
      const owner = {};
      containerOwner = owner;
      try {
        await stopNow();
      } catch (error) {
        containerOwner = undefined;
        if (wasRunning) void serial(startNow).catch(() => {});
        throw error;
      }
      update('container', 'The managed container Java session owns editor navigation and diagnostics.');
      return { dispose() {
        if (containerOwner !== owner) return;
        containerOwner = undefined;
        if (disposed) return;
        if (wasRunning) void serial(startNow).catch(() => {});
        else update(priorState.state, priorState.message);
      } };
    }),
    getState: () => ({ ...state, projectAnalysis: projectAnalysis.snapshot(),
      definitionProblem: navigationFeedback?.message,
      ready: state.state === 'eclipse-isolated' && Boolean(eclipseClient) ||
        state.state === 'running' && Boolean(definitionReadiness?.isReady) && !state.gradleImportIssue,
      indexingPending: (state.state === 'starting' || state.state === 'running') && Boolean(definitionReadiness && !definitionReadiness.isReady),
      stopping: isStopping,
      springMode: 'local-semantic-index', springLimit: 'Local source/configuration model; runtime and custom Conditions remain unknown. This is not the full Spring Language Server.' }),
    executeWorkspaceCommand: async (command, ...args) => {
      await api.start();
      const isBuild = command === 'vscode.java.buildWorkspace';
      // A build can be stopped: its token stands behind the arguments of the command.
      const cancellation = isBuild && typeof args.at(-1)?.isCancellationRequested === 'boolean' ? args.pop() : undefined;
      const { uncompiled, isStale } = isBuild ? await readyToBuild(cancellation) : { uncompiled: [] }, server = client;
      if (!server || state.state !== 'running') throw new Error(state.message);
      const request = { command, arguments: args };
      if (!isBuild) return server.sendRequest('workspace/executeCommand', request);
      buildStarted?.();
      // The command of the debugger compiles only what has changed.
      return engineBuilds.run(server, { full: uncompiled.length > 0 || isStale, debug: request, cancellation });
    },
    requestWorkspaceCommand: async(command,args,cancellation)=>{await api.start();if(!client||state.state!=='running')throw new Error(state.message);return client.sendRequest('workspace/executeCommand',{command,arguments:args},...(cancellation?[cancellation]:[]));},
    requestOverrideMethods: async (method, params, cancellation) => {
      if (method !== 'java/listOverridableMethods' && method !== 'java/addOverridableMethods') {
        throw Error('Unsupported Java method generation request.');
      }
      await api.start();
      if (!client || state.state !== 'running') throw new Error(state.message);
      return client.sendRequest(method, params, ...(cancellation ? [cancellation] : []));
    },
    // onUncompiled: told when the classes of a project are gone, or were compiled with other options, and everything is compiled again for that reason.
    buildWorkspace: async (cancellation,{refreshTestSources=false,full=refreshTestSources,onUncompiled}={}) => {
      await api.start();if(!client||state.state!=='running')throw new Error(state.message);
      if(refreshTestSources){
        // Reopen saved test units through the public document lifecycle so files added while
        // the server was stopped are present in a reused Eclipse workspace before building.
        const sources=await vscode.workspace.findFiles('**/src/test/**/*.java','**/{node_modules,.git,build,target,bin,out,.gradle}/**',501);
        if(sources.length>500)throw new Error('Configure explicit compiled test profiles for more than 500 Java test source files.');
        for(const uri of sources){if(cancellation?.isCancellationRequested)throw new Error('Java test preparation cancelled.');if(!vscode.workspace.isTrusted)throw new Error('Trust the workspace before loading test sources.');await vscode.workspace.openTextDocument(uri);}
      }
      if(!vscode.workspace.isTrusted)throw new Error('Trust the workspace before building Java tests.');
      const {uncompiled,isStale,why}=await readyToBuild(cancellation);if(!client||state.state!=='running')throw new Error(state.message);
      if(uncompiled.length&&!full)onUncompiled?.(why);
      full||=uncompiled.length>0||isStale;
      buildStarted?.();
      return engineBuilds.run(client,{full,cancellation,onEverything:onUncompiled});
    },
    // Builds the modules that hold these folders or files, and what they need.
    buildProjects: async (uris, { full = false, cancellation, onUncompiled } = {}) => {
      await api.start(); if (!client || state.state !== 'running') throw new Error(state.message);
      if (!vscode.workspace.isTrusted) throw new Error('Trust the workspace before building Java modules.');
      const { uncompiled, isStale, why } = await readyToBuild(cancellation, uris); if (!client || state.state !== 'running') throw new Error(state.message);
      full ||= isStale;
      if (uncompiled.length && !full) { full = true; uris = [...new Set([...uris, ...uncompiled.map(project => project.uri)])]; onUncompiled?.(why); }
      buildStarted?.();
      return engineBuilds.run(client, { full, uris, cancellation, onEverything: onUncompiled });
    },
    spring,
    dispose() {
      if (!disposing) {
        disposed = true; processors.dispose();
        disposing = serial(async()=>{await api.workbench?.dispose();await api.groovy?.dispose();await api.quarkus?.dispose();await api.jakarta?.dispose();await api.micronaut?.dispose();await api.scalaEditor?.dispose();await api.scala?.dispose();await api.kotlinMultiplatform?.dispose();await api.androidDebug?.dispose();await api.kotlinEditor?.dispose();await api.coroutines?.dispose();await api.typeRename?.dispose();await api.move?.dispose();await api.memberMove?.dispose();await api.changeSignature?.dispose();await api.safeDelete?.dispose();await api.refactoring?.dispose();await stopNow();await sourceFallbackStarting?.catch(()=>{});await sourceFallbackClient?.stop();sourceFallbackClient=undefined;}).finally(() => { for (const item of subscriptions) item.dispose(); });
      }
      return disposing;
    }
  };
  // Register native Ctrl+click before the secondary Java tools. The optional
  // Quick Definition command below can fail without removing this provider;
  // failures in required Java initialization still abort activation visibly.
  const definitionAvailability = () => {
    const paths = client ? {} : enginePaths();
    return definitionUnavailableReason({ disposed, containerOwner, modeActive: javaModeActive(),
      trusted: vscode.workspace.isTrusted, enabled: config().get('enabled', true), hasClient: Boolean(client),
      javaHome: paths.javaHome, serverPath: paths.serverPath });
  };
  if (desktop) subscriptions.push(registerLocalDefinitionHover(vscode, document => {
    const unavailable = definitionAvailability();
    if (unavailable) return unavailable === 'engine-unconfigured';
    if (eclipseClient) return false;
    if (['error', 'configuration-required'].includes(state.state)) return true;
    return state.state === 'running' && Boolean(definitionReadiness?.isReady) &&
      !readyJdtDefinitionProvider(client, state, definitionReadiness, document);
  }));
  subscriptions.push(registerJavaDefinitionStartup(vscode, {
    onAttempt: reportDefinitionPhase,
    unavailableReason: () => definitionAvailability() || 'unknown',
    fallback: desktop ? (document, position, token) => {
      const folder = vscode.workspace.getWorkspaceFolder(document.uri);
      const target = folder && inspectLocalDefinition(document, position, folder.uri.fsPath,
        token, vscode.workspace.textDocuments);
      if (!target) return;
      const { start, end } = target.range;
      return new vscode.Location(vscode.Uri.file(target.file),
        new vscode.Range(start.line, start.character, end.line, end.character));
    } : undefined,
    async start(token) {
      // An unexpected JDT exit sets state to error. Let a subsequent native
      // definition request recover the server without requiring a palette command.
      if (state.state === 'error' && Date.now() < definitionRetryAt) return false;
      try {
        await api.start();
        if (eclipseClient) return true;
        return Boolean(await definitionReadiness?.wait(token));
      } catch (error) {
        definitionRetryAt = Date.now() + 10000;
        throw error;
      }
    },
    providerRegistered: document => eclipseClient ? undefined :
      client?.getFeature('textDocument/definition')?.getProvider(document),
    provider: document => eclipseClient ? { direct: true,
      provideDefinition: (source, position, token) => eclipseClient.definition(source, position, token)
    } : readyJdtDefinitionProvider(client, state, definitionReadiness, document),
    isAvailable: () => !definitionAvailability()
  }));
  const refactoringRequest=async(method,params,cancellation)=>{
    if(!['textDocument/codeAction','codeAction/resolve','textDocument/documentSymbol','textDocument/definition','textDocument/references','textDocument/prepareRename','textDocument/rename','workspace/willRenameFiles','java/getChangeSignatureInfo','java/getRefactorEdit','java/move','java/getMoveDestinations','textDocument/prepareTypeHierarchy','typeHierarchy/supertypes','typeHierarchy/subtypes','java/listOverridableMethods','java/addOverridableMethods','java/checkConstructorsStatus','java/generateConstructors','java/checkDelegateMethodsStatus','java/generateDelegateMethods','java/classFileContents','workspace/symbol'].includes(method)&&!(method==='workspace/executeCommand'&&['java.project.getClasspaths','java.project.getSettings','java.project.getAll'].includes(params?.command)))throw new Error('Unsupported Java refactoring request.');
    await api.start();if(!vscode.workspace.isTrusted||!client||state.state!=='running')throw new Error('Start Java support in a trusted workspace before refactoring.');
    const server=client,ask=(name,value)=>server.sendRequest(name,value,...(cancellation?[cancellation]:[])),answer=await ask(method,params);
    if(method==='textDocument/references')return (await withInnerUsages(params,answer,ask))??answer;
    // The engine renames a field of an anonymous class only where it is declared.
    if(method==='textDocument/rename'&&answer&&!(answer.documentChanges??[]).some(item=>item.kind||fileId(item.textDocument?.uri)!==fileId(params.textDocument.uri))){
      const inner=await innerOf(params,ask);if(inner)return{changes:{[params.textDocument.uri]:inner.ranges.map(range=>({range,newText:params.newName}))}};
    }
    return answer;
  };
  const fileId=value=>vscode.Uri.parse(value??'').toString();
  const javaText=async id=>{
    const uri=vscode.Uri.parse(id??'');if(uri.scheme!=='file'||!/\.java$/iu.test(uri.path))return undefined;
    const opened=vscode.workspace.textDocuments?.find(item=>!item.isClosed&&item.uri.toString()===uri.toString());
    return opened?.getText?.()??await require('node:fs/promises').readFile(uri.fsPath,'utf8').then(text=>text.replace(/^\uFEFF/u,''),()=>undefined);
  };
  // The places of a name that only code around it can use. Nothing for other names, and when the engine can't say.
  const innerOf=async(parameters,ask)=>{
    const text=await javaText(parameters?.textDocument?.uri),about=position=>({textDocument:parameters.textDocument,position});if(typeof text!=='string')return undefined;
    const found=await innerUsages({id:fileId(parameters.textDocument.uri),text,point:parameters.position,idOf:fileId,define:position=>ask('textDocument/definition',about(position)),mark:position=>ask('textDocument/documentHighlight',about(position))}).catch(()=>undefined);
    return found&&{...found,text};
  };
  const withInnerUsages=async(parameters,locations,ask)=>{
    const inner=await innerOf(parameters,ask);if(!inner)return undefined;
    const key=({line,character})=>`${line}:${character}`,declared=key(pointAt(inner.text,inner.offset)),isOwn=item=>fileId(item.uri)===fileId(parameters.textDocument.uri),known=new Set((locations??[]).filter(isOwn).map(item=>key(item.range.start)));
    return [...(locations??[]),...inner.ranges.filter(range=>!known.has(key(range.start))&&(parameters.context?.includeDeclaration!==false||key(range.start)!==declared)).map(range=>({uri:parameters.textDocument.uri,range}))];
  };
  // True once the engine has imported the project, as long as the engine waits for that; Run waits on it (context-launch-vscode.js).
  api.whenIndexed=async cancellation=>{
    if(eclipseClient)return true;
    return Boolean(await definitionReadiness?.wait(cancellation));
  };
  // The implementations of a method and the method above one, put right where the engine names too much or nothing (real-implementations.js).
  let methodRelations;
  const relations=()=>{if(!methodRelations)subscriptions.push(methodRelations=require('./real-implementations').createMethodRelations(vscode));return methodRelations;};
  api.navigationLocations=async(kind,position,cancellation)=>{
    const found=await api.engineLocations(kind,position,cancellation);
    if(kind!=='implementation'&&(kind!=='super'||[found??[]].flat().length))return found;
    // Several questions share what is asked here, so it is not called off with one of them.
    const server=client,ask=(method,params)=>{if(!server||client!==server||!vscode.workspace.isTrusted)throw Error('The Java language server changed during navigation.');return server.sendRequest(method,params);};
    const check=()=>{if(cancellation?.isCancellationRequested)throw Error('Java navigation was cancelled.');};
    return kind==='super'?relations().superOf(position,ask):relations().implementations(position,found,ask,check);
  };
  // What the engine answers, as it is. The marks beside the text have those rules themselves and keep what they were told.
  api.engineLocations=async(kind,position,cancellation)=>{
    const methods={declaration:'textDocument/definition',type:'textDocument/typeDefinition',
      implementation:'textDocument/implementation',super:'java/findLinks',references:'textDocument/references'};
    if(!Object.hasOwn(methods,kind))throw Error('Choose a supported Java navigation relation.');
    await api.start();
    if(!vscode.workspace.isTrusted||!client||state.state!=='running'||cancellation?.isCancellationRequested){
      throw Error('Start the independent Java language server in a trusted workspace.');
    }
    const server=client;
    if (!await definitionReadiness?.wait(cancellation)) {
      throw Error('Java project indexing has not finished. Check Rocketbrain Java status and try again.');
    }
    if(client!==server||!vscode.workspace.isTrusted||cancellation?.isCancellationRequested) {
      throw Error('Java navigation changed or was cancelled while waiting for project indexing.');
    }
    const document=['declaration','implementation'].includes(kind)?vscode.workspace.textDocuments?.find(item=>!item.isClosed&&item.uri.toString()===position?.textDocument?.uri):undefined;
    const place=document?.lineAt?{...position,position:definitionPoint(document.lineAt(position.position.line).text,position.position)}:position;
    const parameters=kind==='super'?{type:'superImplementation',position}:place;
    const ask=(name,params)=>server.sendRequest(name,params,...(cancellation?[cancellation]:[]));
    const isChanged=()=>client!==server||!vscode.workspace.isTrusted;
    let locations=await ask(methods[kind],parameters);
    if(isChanged())throw Error('The Java language server changed during navigation.');
    if(kind==='references'){const inner=await withInnerUsages(parameters,locations,ask);if(isChanged())throw Error('The Java language server changed during navigation.');if(inner)return inner;}
    if(kind==='references')locations=await recallUsages(parameters,locations,{ask,isChanged,cancellation});
    return locations;
  };
  // An answer without a place that the file itself shows comes from an old index. The file is then given to the engine once more.
  const recallUsages=async(parameters,locations,{ask,isChanged,cancellation})=>{
    const uri=vscode.Uri.parse(parameters?.textDocument?.uri??''),id=uri.toString();
    if(uri.scheme!=='file'||!/\.java$/iu.test(uri.path)||Array.isArray(locations)&&locations.some(item=>vscode.Uri.parse(item.uri).toString()===id))return locations;
    const opened=vscode.workspace.textDocuments?.find(item=>!item.isClosed&&item.uri.toString()===id),text=await javaText(id);
    if(typeof text!=='string')return locations;
    const isOld=found=>isForgotten({id,text,point:parameters.position,found:found??[],idOf:value=>vscode.Uri.parse(value).toString(),
      define:position=>ask('textDocument/definition',{textDocument:parameters.textDocument,position})});
    if(opened?.isDirty||!await isOld(locations))return locations;
    output.appendLine(`Java index: ${vscode.workspace.asRelativePath?.(uri)??uri.fsPath} was read again because its usages were missing.`);
    const isStopped=()=>isChanged()||cancellation?.isCancellationRequested;
    const found=await readAgain({file:uri.fsPath,isStopped,ask:()=>ask('textDocument/references',parameters),
      isFound:answer=>Array.isArray(answer)&&answer.some(item=>vscode.Uri.parse(item.uri).toString()===id),
      tell:()=>client.sendNotification('workspace/didChangeWatchedFiles',{changes:[{uri:parameters.textDocument.uri,type:2}]})});
    if(isStopped())throw Error('Java navigation changed or was cancelled while waiting for project indexing.');
    if(found){api.codeHints?.refresh();return found;}
    throw Error(`The Java engine doesn't see the usages in ${path.basename(uri.fsPath)}. Save the file once and try again.`);
  };
  api.hierarchy=async(method,params,cancellation)=>{
    if(!['textDocument/prepareTypeHierarchy','typeHierarchy/supertypes','typeHierarchy/subtypes','textDocument/prepareCallHierarchy','callHierarchy/incomingCalls'].includes(method))throw Error('Choose a supported Java hierarchy request.');
    await api.start();
    const server=client;
    if(!vscode.workspace.isTrusted||!server||state.state!=='running')throw Error('Start the independent Java language server in a trusted workspace.');
    if(!await definitionReadiness?.wait(cancellation))throw Error('Java project indexing has not finished. Check Rocketbrain Java status and try again.');
    return server.sendRequest(method,params,...(cancellation?[cancellation]:[]));
  };
  api.completionProposals=async(position,cancellation)=>{
    const server=client;
    const available=()=>server&&server===client&&state.state==='running'&&vscode.workspace.isTrusted&&!cancellation?.isCancellationRequested;
    if (!available()) throw Error('Start the independent Java language server before completing a Java expression.');
    if (!await definitionReadiness?.wait(cancellation)) {
      throw Error('Java project indexing has not finished. Check Rocketbrain Java status and try again.');
    }
    if (!available()) throw Error('Java completion was cancelled while waiting for indexing.');
    const result=await server.sendRequest('textDocument/completion',{...position,context:{triggerKind:1}},...(cancellation?[cancellation]:[]));
    if (!available()) throw Error('The Java language server changed during completion.');
    return result;
  };
  debuggerController = registerJavaDebugger(vscode,api,output,refactoringRequest,context.workspaceState,{desktop});
  api.debug = debuggerController;
  api.debug.asyncTrace = require('./async-trace-vscode').registerJavaAsyncTrace(context, vscode, debuggerController);
  api.defaultFolds = require('./default-folds-vscode').registerDefaultFolds(context, vscode);
  subscriptions.push(debuggerController, api.debug.asyncTrace);
  api.refactoring=require('./refactoring').registerJavaRefactoring(context,vscode,{request:refactoringRequest,windows:()=>api.refactoringWindows});
  api.projectFiles={guard:projectMoves,request:async(method,params,cancellation)=>{
    await api.start();
    if(!await definitionReadiness?.wait())throw Error('The Java engine has not finished reading the project. Try again in a moment.');
    return refactoringRequest(method,params,cancellation);
  }};
  subscriptions.push(api.refactoring);
  api.formatting=registerJavaFormatting(vscode,{java:api,output,request:async (method,params,cancellation) => {
    const server=client;
    if (!server||state.state!=='running'||!vscode.workspace.isTrusted) throw Error('Start Java support in a trusted workspace before formatting.');
    const edits=await server.sendRequest(method,params,...(cancellation?[cancellation]:[]));
    if (client!==server||!vscode.workspace.isTrusted) throw Error('The Java formatter server changed during formatting.');
    return edits;
  }});
  subscriptions.push(api.formatting);
  // The layout of Java as IntelliJ IDEA does it. Where it cannot answer, the engine lays out the code as before, if it is there.
  if(desktop&&bundledEngine()&&context.globalStorageUri){
    api.layout=registerJavaLayout(vscode,{engine:bundledEngine,storage:path.join(context.globalStorageUri.fsPath,'java-layout'),output,today:(document,range,options,token)=>{
      const server=client;if(!server?.isRunning?.()||state.state!=='running')return undefined;
      const {tabSize,insertSpaces}=options,textDocument=server.code2ProtocolConverter.asTextDocumentIdentifier(document);
      return api.formatting.native(document,range,{tabSize,insertSpaces},token,async()=>server.protocol2CodeConverter.asTextEdits(await server.sendRequest(range?'textDocument/rangeFormatting':'textDocument/formatting',
        {textDocument,options:{tabSize,insertSpaces},...(range&&{range:{start:{line:range.start.line,character:range.start.character},end:{line:range.end.line,character:range.end.character}}})},token),token));
    }});
    subscriptions.push(api.layout);
  }
  api.constantRefactoring=(params,cancellation)=>refactoringRequest('java/getRefactorEdit',{
    command:'extractConstant',context:params,options:{tabSize:4,insertSpaces:true},commandArguments:[]
  },cancellation);
  api.typeImportActions=(textDocument,range,diagnostic,cancellation)=>refactoringRequest('textDocument/codeAction',{
    textDocument,range,context:{diagnostics:[diagnostic],only:['quickfix']}
  },cancellation);
  api.resolveTypeImportAction=(action,cancellation)=>refactoringRequest('codeAction/resolve',action,cancellation);
  api.valueExtraction=(kind,params,cancellation)=>{
    if(!['local','field'].includes(kind))throw Error('Choose Java local variable or field extraction.');
    return refactoringRequest('java/getRefactorEdit',{
      command:ACTIONS[kind].jdt,context:params,options:{tabSize:4,insertSpaces:true},commandArguments:[]
    },cancellation);
  };
  api.innerClassMoveEdit=(params,cancellation)=>refactoringRequest('java/move',params,cancellation);
  api.interfaceRefactoring={
    async members(params,cancellation){
      await api.start();
      if(!vscode.workspace.isTrusted||!client||state.state!=='running')throw Error('Start Java support in a trusted workspace to inspect interface members.');
      return client.sendRequest('java/checkExtractInterfaceStatus',params,...(cancellation?[cancellation]:[]));
    },
    edit:(params,cancellation)=>refactoringRequest('java/getRefactorEdit',params,cancellation)
  };
  const refactoringRuntime=()=>({javaHome:api.getState().javaHome,storagePath:localStorage.workspacePath});
  const synchronizeRefactoringFiles=async changes=>{
    if(!vscode.workspace.isTrusted||!Array.isArray(changes)||!changes.length||changes.length>2)throw Error('Invalid Java resource synchronization.');
    const fs=require('node:fs');
    for(const change of changes){const uri=vscode.Uri.parse(change.uri);if(uri.scheme!=='file'||uri.query||uri.fragment||!uri.fsPath.endsWith('.java')||!vscode.workspace.getWorkspaceFolder(uri)||![1,2,3].includes(change.type))throw Error('Java resource synchronization must remain within the reviewed workspace.');const exists=fs.existsSync(uri.fsPath);if(exists!== (change.type!==3)||exists&&!fs.lstatSync(uri.fsPath).isFile())throw Error('Java resource synchronization must describe the current file state.');}
    await api.start();if(!vscode.workspace.isTrusted||!client||state.state!=='running')throw Error('Start Java support before synchronizing reviewed resources.');
    await client.sendNotification('workspace/didChangeWatchedFiles',{changes});
  };
  api.move=require('./move').registerJavaMove(context,vscode,{request:refactoringRequest,refactoring:api.refactoring,runtime:refactoringRuntime,synchronizeFiles:synchronizeRefactoringFiles,windows:()=>api.refactoringWindows});
  api.typeRename=require('./java-type-rename-vscode').registerJavaTypeRename(vscode,{request:refactoringRequest,refactoring:api.refactoring,runtime:refactoringRuntime,synchronizeFiles:synchronizeRefactoringFiles,
    beginKotlin:(document,token)=>api.kotlinEditor.beginJavaTypeRename(document,token)});
  api.memberMove=require('./member-move').registerJavaMemberMove(context,vscode,{request:refactoringRequest,refactoring:api.refactoring,runtime:refactoringRuntime,synchronizeFiles:synchronizeRefactoringFiles});
  api.changeSignature=require('./change-signature').registerJavaChangeSignature(context,vscode,{request:refactoringRequest,refactoring:api.refactoring,getJavaHome:()=>api.getState().javaHome,windows:()=>api.refactoringWindows});
  api.safeDelete=require('./safe-delete').registerJavaSafeDelete(context,vscode,{request:refactoringRequest,refactoring:api.refactoring,runtime:refactoringRuntime,windows:()=>api.refactoringWindows});
  subscriptions.push(api.move,api.memberMove,api.changeSignature,api.safeDelete);
  api.workbench=require('./workbench').registerJavaWorkbench(context,vscode,api,output,{backgroundTasks,desktopRunTools:desktop,
    onWorkspaceReset:({ok})=>{
      workspaceResetting=false;
      if(ok && client && definitionReadiness?.isReady)refreshProjectModel(client);
    }});
  subscriptions.push(api.workbench);
  // A build can give its classes to the programs that are debugged.
  if (api.builds?.watch && debuggerController.builds) subscriptions.push(api.builds.watch(debuggerController.builds));
  if (api.workbench.onDidChange) subscriptions.push(onDidChangeModel(api.workbench, projects => projects.map(({ uri, usesLombok }) => [uri, usesLombok === true]),
    () => processors.modulesRead(api.workbench.getSnapshot().projects)));
  subscriptions.push(vscode.workspace.onDidChangeWorkspaceFolders(() => {
    workspaceResetting=true;
    checkAddedMavenProject();
    generatedMetadataValidation = generatedMetadataKeyCache = undefined;
    refreshProjectModel.cancelAll();
    if (sourceFallbackRecord && !validGradleSourceShadow(sourceFallbackRecord,
      sourceFallbackStorage, workspacePaths())) {
      const service = sourceFallbackClient;
      sourceFallbackClient = undefined;
      sourceFallbackRecord = undefined;
      showSourceFallback();
      void service?.stop().catch(error => output.appendLine('Source-only Java index stop: ' + error.message));
      void context.workspaceState?.update(sourceFallbackKey, undefined);
    }
    showStatus();
    showSourceFallback();
  }));
  api.buildToolWindows=require('./build-tool-windows-vscode').registerBuildToolWindows(vscode,api.workbench,output,context);
  subscriptions.push(api.buildToolWindows);
  if (desktop) {
    subscriptions.push(require('./sync-changes-vscode').registerSyncChanges(vscode,api.workbench,files=>api.buildToolWindows.loadChanged(files),
      {note:error=>output.appendLine('Sync Changes: '+error.message)}));
    const completionRequest = async (method, parameters, token) => {
      const server = client;
      const available = () => server && server === client && state.state === 'running' &&
        vscode.workspace.isTrusted && !token?.isCancellationRequested;
      if (!available()) return [];
      if (!await definitionReadiness?.wait(token)) return [];
      if (!available()) return [];
      const result = await server.sendRequest(method, parameters, ...(token ? [token] : []));
      return available() ? result : [];
    };
    const expandedCompletion = registerSecondBasicCompletion(vscode, {
      java: api,
      searchSymbols: (parameters, token) => completionRequest('java/searchSymbols', parameters, token),
      requestHierarchy: completionRequest
    });
    subscriptions.push(expandedCompletion, registerBasicCompletionCycle(vscode, expandedCompletion));
  }
  api.workspaceIndex = registerWorkspaceIndex(vscode, {
    extension: context, serial, current: currentIndex,
    assertIdle() {
      if (disposed || containerOwner || configuring || installing || debuggerController.hasActiveSessions() || api.workbench.hasActiveRunsOrTasks()) {
        throw Error('Finish active Java builds, runs, debugging or configuration before rebuilding its index.');
      }
    },
    request(command, args, token) {
      if (!currentIndex()) throw Error('The independent Java engine is unavailable.');
      return client.sendRequest('workspace/executeCommand', { command, arguments: args }, token);
    },
    stop: () => stopNow(true),
    async start(scope, generation) {
      await startNow({ storage: indexStorage(scope, generation), generation });
      return currentIndex();
    }
  });
  subscriptions.push(api.workspaceIndex);
  api.delegatedBuild=require('./delegated-build-vscode').registerDelegatedBuild(vscode,{workbench:api.workbench,output});
  subscriptions.push(api.delegatedBuild);
  api.groovy=require('./groovy-vscode').registerGroovyWorkbench(vscode,api);
  api.quarkus=require('./quarkus-vscode').registerQuarkusWorkbench(vscode,api);
  api.jakarta=require('./jakarta-vscode').registerJakartaWorkbench(vscode,api,{storagePath:localStorage.globalPath});
  api.micronaut=require('./micronaut-vscode').registerMicronautWorkbench(vscode,api);
  api.scala=require('./scala-vscode').registerScalaWorkbench(context,vscode,api);
  api.scalaEditor=require('./scala-editor-vscode').registerScalaEditor(vscode,api);
  api.kotlinMultiplatform=require('./kmp-vscode').registerKmpWorkbench(vscode,api);
  api.androidDebug=require('./android-debug-vscode').registerAndroidDebug(vscode,api);
  api.kotlinEditor=require('./kotlin-editor-vscode').registerKotlinEditor(context,vscode,api);
  const askEngine=(method,params)=>client?.isRunning()&&vscode.workspace.isTrusted?client.sendRequest(method,params):Promise.resolve(undefined);
  api.structureMembers=require('./structure-members-vscode').registerStructureMembers(vscode,{java:api,output,
    extended:document=>askEngine('java/extendedDocumentSymbol',{textDocument:{uri:document.uri.toString()}}),
    hover:(document,position)=>askEngine('textDocument/hover',{textDocument:{uri:document.uri.toString()},position}),
    content:uri=>askEngine('java/classFileContents',{uri}),symbols:query=>askEngine('workspace/symbol',{query})});
  subscriptions.push(api.structureMembers);
  api.structure=registerFileStructure(vscode,{java:api,output,members:api.structureMembers,readJava:async (document,token)=>{
    const server=client;
    if (!server?.isRunning()||!vscode.workspace.isTrusted) throw Error('The Java language server is getting ready.');
    const symbols=await server.sendRequest('textDocument/documentSymbol',{textDocument:{uri:document.uri.toString()}},token);
    if (client!==server||!vscode.workspace.isTrusted) throw Error('The Java language server changed during file structure lookup.');
    return symbols;
  }});
  subscriptions.push(api.structure);
  const semanticSelection=require('./semantic-selection-vscode').registerSemanticSelection(vscode,{java:api,
    readJava:async (document,positions,cancellation)=>{
      await api.start();
      const server=client;
      if (!server?.isRunning()||!vscode.workspace.isTrusted||cancellation.isCancellationRequested) {
        throw Error('Start Java support before expanding a semantic selection.');
      }
      const result=await server.sendRequest('textDocument/selectionRange',{
        textDocument:{uri:document.uri.toString()},positions
      },cancellation);
      if (client!==server) throw Error('The Java language server changed. Try expanding again.');
      return result;
    }
  });
  subscriptions.push(semanticSelection);
  api.codeInformation=require('./code-information-vscode').registerCodeInformation(vscode,{java:api,desktop,request:refactoringRequest,
    readJava:async (document,position,{method},cancellation)=>{
      await api.start();
      const server=client;
      if (!server?.isRunning()||!vscode.workspace.isTrusted||cancellation.isCancellationRequested) {
        throw Error('Start Java support before requesting code information.');
      }
      const response=await server.sendRequest(method,{textDocument:{uri:document.uri.toString()},position},cancellation);
      if(client!==server||!vscode.workspace.isTrusted)throw Error('The Java server changed. Request code information again.');
      return response;
    }
  });
  subscriptions.push(api.codeInformation);
  // The peek command is optional. A failure while registering this command
  // must not abort the Java language server and native definition provider.
  try {
    api.quickDefinition=require('./quick-definition-vscode').registerQuickDefinition(vscode,{java:api,output});
    subscriptions.push(api.quickDefinition);
  } catch (error) {
    output.appendLine(`Quick Definition command unavailable: ${error.message}`);
  }
  if (desktop) subscriptions.push(registerOptimizeImports(vscode));
  // The auto-import hint over a class name the engine cannot resolve; the workbench draws it.
  try {
    const importHint=require('./import-hint-vscode').registerImportHint(vscode,{java:api});subscriptions.push(importHint);
  if(desktop)subscriptions.push(registerAutoImport(vscode,{hint:importHint}),vscode.workspace.onDidChangeConfiguration(event=>{
    // What is left out of completion and imports counts at once.
    if(!event.affectsConfiguration('rocketbrain.java.autoImport.exclude')||!client?.isRunning()||!lastSettings)return;
    const {completion}=lastSettings.java;void Promise.resolve(tellSettings({java:{...lastSettings.java,completion:{...completion,filteredTypes:engineFilters(excludedNames(vscode))}}})).catch(error=>output.appendLine(error.message));
  }));
  } catch (error) {
    output.appendLine(`Import hint unavailable: ${error.message}`);
  }
  // Completion, Generate and problems in build files, and the quick fixes that add a dependency for an unknown class.
  if(desktop)try {
    const build=require('./build-files-vscode').registerBuildFiles(vscode,{output,isActive:()=>workspaceMode!=='datagrip'});subscriptions.push(build);
    subscriptions.push(require('./missing-class-vscode').registerMissingClass(vscode,{java:api,build,output}));
    // An import can have brought artifacts to this computer. No part of the model itself matters here.
    if(api.workbench.onDidChange)subscriptions.push(onDidChangeModel(api.workbench,()=>0,build.forget));
  } catch (error) {
    output.appendLine(`Build file support unavailable: ${error.message}`);
  }
  // Implementation(s) jumps or lists them in the same window as Go to Test, when a Rocketbrain list exists.
  try {
    api.goToImplementation=require('./go-to-implementation').registerGoToImplementation(vscode,{java:api,output});
    subscriptions.push(api.goToImplementation);
  } catch (error) {
    output.appendLine(`Go to Implementation command unavailable: ${error.message}`);
  }
  // The marks beside the text for inheritance and for a method that calls itself; the workbench draws them.
  try { subscriptions.push(inheritanceMarks=require('./inheritance-marks-vscode').registerInheritanceMarks(vscode,{java:api,output,mode:()=>workspaceMode==='datagrip'?'datagrip':'intellij'})); } catch (error) { output.appendLine(`Inheritance marks unavailable: ${error.message}`); }
  api.codeHints=require('./code-hints-vscode').registerCodeHints(vscode,{
    output,
    readJava:async (document,range,token)=>{
      const server=client;
      if(!server?.isRunning()||!vscode.workspace.isTrusted||token.isCancellationRequested)return [];
      const response=await server.sendRequest('textDocument/inlayHint',{textDocument:{uri:document.uri.toString()},range},token);
      return client===server?response:[];
    },
    readHover:async (document,position,token)=>{
      const server=client;
      if(!server?.isRunning()||token.isCancellationRequested)return;
      return server.sendRequest('textDocument/hover',{textDocument:{uri:document.uri.toString()},position},token);
    },
    readKotlin:(document,range,token)=>api.kotlinEditor.inlayHints(document,range,token)
  });
  subscriptions.push(api.codeHints);
  api.coroutines=require('./kotlin-coroutines-vscode').registerKotlinCoroutines(vscode,api);
  const reloadSetup = (mavenOnly = false) => {
    if (mavenOnly && client && !mavenLaunchActive) return serial(async () => {
      await ensureMavenImportRuntime();
      return api.getState();
    });
    if (shouldRestartJavaAfterSettings({ desktop, modeActive: javaModeActive(),
      admitted: Boolean(autostart?.admitted), hasClient: Boolean(client),
      canStart: canStartDesktop(), state: state.state })) return api.restart();
    return api.getState();
  };
  async function writeEngineSettings(values) {
    configuring = true;
    try {
      const settings = config();
      for (const [key, value] of Object.entries(values)) await settings.update(key, value, vscode.ConfigurationTarget.Global);
    } finally {
      configuring = false;
    }
  }
  // Without an opened project the choice is the default for new ones.
  async function saveProjectSdk(value) {
    if (!vscode.workspace.isTrusted) throw new Error('Trust this workspace before changing its SDK.');
    const home = value ? projectJdk(value).path : '';
    if (vscode.workspace.workspaceFolders?.length) await context.workspaceState.update(projectSdkKey, home);
    else await writeEngineSettings({ javaHome: home });
    await reloadSetup();
  }
  async function saveSetup(key, value) {
    if (key === 'javaHome' && separateProjectJdk()) return saveProjectSdk(value);
    if (!vscode.workspace.isTrusted) throw new Error('Trust this workspace before changing the Java engine.');
    if (key === 'javaHome' && value) value = desktopJavaHome(value).path;
    if (key === 'serverPath') value = inspectServerPath(value).serverPath;
    await writeEngineSettings({ [key]: value });
    await reloadSetup();
  }
  async function installEngine(javaHome, onProgress, signal) {
    if (!vscode.workspace.isTrusted) throw new Error('Trust this workspace before installing and starting the Java engine.');
    if (installing) throw new Error('Java engine installation is already running.');
    signal?.throwIfAborted();
    installing = true;
    try {
      const result = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: separateProjectJdk() ? 'Download JDK' : 'Rocketbrain · Install and configure Java engine', cancellable: false }, progress => new Promise((resolve, reject) => {
        const worker = new Worker(path.join(__dirname, 'engine-install-worker.js'), {
          workerData: { target: managedEngine, javaHome: separateProjectJdk() ? undefined : javaHome, jdkOnly: separateProjectJdk() }, resourceLimits: { maxOldGenerationSizeMb: 256 }
        });
        let settled = false;
        const finish = (error, value) => {
          if (settled) return;
          settled = true;
          signal?.removeEventListener('abort', cancel);
          if (error) reject(error); else resolve(value);
        };
        const cancel = () => worker.postMessage({ type: 'cancel' });
        signal?.addEventListener('abort', cancel, { once: true });
        worker.on('message', message => {
          if (message?.type === 'progress') {
            output.appendLine(message.message);
            progress.report({ message: message.message });
            onProgress?.(message.message, message.stage);
          } else if (message?.type === 'result') finish(undefined, message.result);
          else if (message?.type === 'error') {
            const error = new Error(message.message);
            error.name = message.name || 'Error';
            finish(error);
          }
        });
        worker.once('error', finish);
        worker.once('exit', code => { if (!settled) finish(new Error(`Java installer stopped before completion (${code}).`)); });
        if (signal?.aborted) cancel();
      }));
      signal?.throwIfAborted();
      if (separateProjectJdk()) {
        await saveProjectSdk(result.javaHome);
        return api.getState();
      }
      await writeEngineSettings({ javaHome: result.javaHome, serverPath: result.serverPath,
        debugBundlePath: result.debugBundlePath, enabled: true });
      const info = await reloadSetup();
      if (!desktop) vscode.window.showInformationMessage(info.state === 'running' ? 'Rocketbrain Java engine is installed and connected.' : info.message);
      return info;
    } finally { installing = false; }
  }
  // The SDKs of Project Structure: '20' with 'Oracle OpenJDK 20.0.2' beside it.
  const publicSdk = jdk => {
    const label = desktopJdkLabel(jdk), name = /^\d+/.exec(label)?.[0] || label;
    return { name, detail: label.slice(name.length).trim(), path: jdk.path, version: jdk.version, major: jdk.major };
  };
  api.moduleClasspaths = moduleClasspaths; subscriptions.push(moduleClasspaths);
  api.projectSdks = {
    list() {
      const names = new Map();
      return sdkTable.list().map(publicSdk).map(sdk => {
        const count = (names.get(sdk.name) || 0) + 1;
        names.set(sdk.name, count);
        return count > 1 ? { ...sdk, name: `${sdk.name} (${count})` } : sdk;
      });
    },
    current: () => chosenProjectJdk()?.path ?? (openedProjectSdk() === '' ? '' : projectJdks().find(item => item?.default)?.path || ''),
    /** The version of the JDK that was chosen for this project, undefined as long as nobody chose one. */
    chosenVersion: () => chosenProjectJdk()?.major,
    inspect: home => publicSdk(projectJdk(home)),
    update: sdkTable.update,
    choose: saveProjectSdk
  };
  api.librarySources=require('./library-source-vscode').registerLibrarySources(vscode,{
    java:api,output,
    async readContent(uri,token) {
      await api.start();
      if (token?.isCancellationRequested) return '';
      if (eclipseClient) return eclipseClient.classFileContents(uri, token);
      if (!client) return '';
      return client.sendRequest('java/classFileContents', { uri: uri.toString() }, ...(token?[token]:[]));
    }
  });
  subscriptions.push(api.librarySources);
  // The texts of the libraries for Find in Files: the JAR files of the project with their sources, and the sources of its JDK.
  api.libraryTexts = libraries => {
    const texts = require('./library-texts').createLibraryTexts(vscode, { libraries, attached: () => imlReferences()?.sources ?? {}, home: () => api.projectSdks.current(), start: () => api.start() });
    subscriptions.push(texts); return texts;
  };

  if (desktop) {
    // Download JDK…: the list gets the new one; which project uses it is the business of the dialog that asked.
    const jdkDownload = registerJdkDownload(vscode, { output, async publish(home) { const sdk = publicSdk(projectJdk(home)); await sdkTable.update({ added: [home] }); return sdk; } });
    subscriptions.push(jdkDownload);
    sdkBanner = registerProjectSdkBanner(vscode, { hasProjectJdk: () => openedProjectSdk() !== '' && projectJdks().length > 0, discoverJdks: () => sdkTable.list(), describeJdk: desktopJdkLabel,
      install: async choice => (await jdkDownload.install(choice))?.path, save: home => saveSetup('javaHome', home), output });
    subscriptions.push(sdkBanner, vscode.workspace.onDidGrantWorkspaceTrust(sdkBanner.refresh),
      vscode.workspace.onDidChangeWorkspaceFolders(sdkBanner.refresh), vscode.workspace.onDidOpenTextDocument(sdkBanner.refresh));
    sdkBanner.refresh();
  }
  const reportSetupError = error => vscode.window.showErrorMessage(`Rocketbrain Java: ${error.message}`);
  // The desktop app has nothing about the engine to set up: a failure has its log, and JDKs belong to Project Structure.
  const openEngineProblem = () => {
    if (!desktop) return vscode.commands.executeCommand('rocketbrain.javaSupport');
    if (!config().get('enabled', true)) return saveSetup('enabled', true).catch(reportSetupError);
    return ['error', 'eclipse-scan-incomplete'].includes(state.state) || !bundledEngine() || openedProjectSdk() !== '' && projectJdks().length ? output.show() : vscode.commands.executeCommand('rocketbrain.desktop.projectStructureDialog');
  };
  if (desktop) subscriptions.push(require('./closing-keys').registerClosingKeys(vscode), require('./anonymous-class').registerAnonymousClass(vscode, { java: api }));
  // F5: Copy Class for a Java class, Copy for any other file, as IntelliJ IDEA does.
  if (desktop) subscriptions.push(require('./copy-class').registerJavaCopy(vscode,
    { mode: () => workspaceMode === 'datagrip' ? 'datagrip' : 'intellij' }));
  // The Project JDK banner's Setup SDK list and its rows (desktop/workbench/rocketbrainEditorBanner.ts).
  if (desktop) subscriptions.push(
    vscode.commands.registerCommand('rocketbrain.java.sdkBanner.choices', () => sdkBanner.sdkChoices()),
    vscode.commands.registerCommand('rocketbrain.java.sdkBanner.useJdk', home => sdkBanner.useJdk(home).catch(reportSetupError)),
    vscode.commands.registerCommand('rocketbrain.java.sdkBanner.addFromDisk', () => sdkBanner.addJdkFromDisk().catch(reportSetupError)),
    vscode.commands.registerCommand('rocketbrain.java.sdkBanner.install', choice => sdkBanner.install(choice).catch(reportSetupError)));
  if (desktop) subscriptions.push(vscode.commands.registerCommand(jdtCommand,
    async (original, about) => {
      await bracketsLater(vscode, about, bracketsAfter); showParametersLater(vscode); if (about?.key) void context.globalState.update(recentCompletionsKey, chosen(context.globalState.get(recentCompletionsKey, []), about.key));
      return runOriginalCompletionCommand(vscode, original);
    }));
  subscriptions.push(
    vscode.commands.registerCommand('rocketbrain.java.installEngine', () => installEngine().catch(reportSetupError)),
    vscode.commands.registerCommand(problemCommand, openEngineProblem),
    vscode.commands.registerCommand('rocketbrain.java.start', () => api.start().catch(reportSetupError)),
    vscode.commands.registerCommand('rocketbrain.java.restart', () => api.restart().catch(reportSetupError)),
    vscode.commands.registerCommand('rocketbrain.java.status', api.getState),
    vscode.commands.registerCommand('rocketbrain.java.navigationDiagnostics', async () => {
      let lines, rendererEvents = 0;
      try {
        const trace = await vscode.commands.executeCommand('rocketbrain.desktop.javaNavigationTrace', true);
        lines = formatJavaNavigationTrace(trace);
        rendererEvents = lines.length;
      } catch {
        lines = ['definition renderer trace unavailable'];
      }
      const safeEngine = /^[a-z-]{1,32}$/.test(state.state) ? state.state : 'unknown';
      output.appendLine(`definition diagnostic snapshot; engine ${safeEngine}; mode ${workspaceMode === 'datagrip' ? 'database' : workspaceMode === 'intellij' ? 'java' : 'unknown'}`);
      for (const line of lines.length ? lines : ['definition renderer no events']) output.appendLine(line);
      output.show();
      return { rendererEvents, engine: safeEngine };
    }),
    vscode.commands.registerCommand('rocketbrain.java.stopSourceFallback', async () => {
      if (!sourceFallbackRecord) return { status: 'inactive' };
      const answer = await vscode.window.showWarningMessage('Detach the source-only Java index?',
        { modal: true, detail: 'The cache index will be removed and the Java engine will restart with Gradle import enabled. Gradle may create local project metadata during that import.' },
        'Detach Source Index');
      if (answer !== 'Detach Source Index') return { status: 'cancelled' };
      try { return await api.stopSourceFallback(); }
      catch (error) { await reportSetupError(error); return { status: 'error', message: error.message }; }
    }),
    vscode.commands.registerCommand('rocketbrain.java.projectAnalysis.snapshot', () => projectAnalysis.snapshot()),
    vscode.commands.registerCommand('rocketbrain.javaSupport', async () => {
    const info = api.getState();
    const selected = await vscode.window.showQuickPick([{ label: 'Install and configure Java engine', description: 'Download Eclipse JDT LS and Temurin JDK; save Java paths', action: 'install' }, { label: 'Start / restart Java server', action: 'restart' }, { label: 'Open Java settings', action: 'settings' }, { label: 'Show Java output', action: 'output' }, { label: 'Browse Spring endpoints', action: 'endpoints' }], { title: `Rocketbrain Java · ${info.state}`, placeHolder: info.message });
    if (selected?.action === 'install') await installEngine().catch(reportSetupError);
    else if (selected?.action === 'restart') await api.restart().catch(reportSetupError);
    else if (selected?.action === 'settings') await vscode.commands.executeCommand('workbench.action.openSettings', '@ext:rocketbrain-local.rocketbrain rocketbrain.java');
    else if (selected?.action === 'output') output.show();
    else if (selected?.action === 'endpoints') await vscode.commands.executeCommand('rocketbrain.spring.endpoints');
  }));

  subscriptions.push(vscode.commands.registerCommand('rocketbrain.java.configureNullChecks',()=>{
    return configureNullChecks(vscode).catch(error=>{void vscode.window.showErrorMessage(error.message);});
  }));
  subscriptions.push(vscode.commands.registerCommand('rocketbrain.java.validateMavenImporterRuntime', values => {
    try {
      const { javaHome } = enginePaths();
      if (!javaHome) throw Error('Configure the Java engine before choosing a Maven importer JDK.');
      const runtime = resolveMavenImporterRuntime({
        source: values?.['rocketbrain.java.maven.importerJdkSource'] ?? config().get('maven.importerJdkSource', 'engine'),
        customJavaHome: values?.['rocketbrain.java.maven.importerJavaHome'] ?? config().get('maven.importerJavaHome', ''),
        vmOptions: values?.['rocketbrain.java.maven.importerVmOptions'] ?? config().get('maven.importerVmOptions', ''),
        engineJavaHome: javaHome, projectJdks: config().get('projectJdks', [])
      });
      return { ok: true, javaHome: runtime.javaHome, coupledToLanguageServer: true };
    } catch (error) { return { ok: false, error: error.message }; }
  }));
  subscriptions.push(vscode.commands.registerCommand('rocketbrain.java.applyMavenImporterRuntime', async changes => {
    const allowed = new Set(['maven.importerJdkSource', 'maven.importerJavaHome', 'maven.importerVmOptions']);
    if (!Array.isArray(changes) || !changes.length || changes.length > allowed.size) {
      throw Error('Choose Maven importer settings to apply.');
    }
    const next = {
      'rocketbrain.java.maven.importerJdkSource': config().get('maven.importerJdkSource', 'engine'),
      'rocketbrain.java.maven.importerJavaHome': config().get('maven.importerJavaHome', ''),
      'rocketbrain.java.maven.importerVmOptions': config().get('maven.importerVmOptions', '')
    };
    const entries = [], seen = new Set();
    for (const change of changes) {
      const key = String(change?.key || '');
      const short = key.startsWith('rocketbrain.java.') ? key.slice('rocketbrain.java.'.length) : '';
      if (!allowed.has(short) || seen.has(short) || typeof change.value !== 'string' ||
          ![vscode.ConfigurationTarget.Global, vscode.ConfigurationTarget.Workspace].includes(change.target)) {
        throw Error('Unexpected Maven importer setting or target.');
      }
      seen.add(short);
      const inspected = config().inspect(short);
      const previous = change.target === vscode.ConfigurationTarget.Global
        ? inspected?.globalValue : inspected?.workspaceValue;
      entries.push({ short, value: change.value, target: change.target, previous });
      next[key] = change.value;
    }
    const { javaHome } = enginePaths();
    if (!javaHome) throw Error('Configure the Java engine before choosing a Maven importer JDK.');
    resolveMavenImporterRuntime({ source: next['rocketbrain.java.maven.importerJdkSource'],
      customJavaHome: next['rocketbrain.java.maven.importerJavaHome'],
      vmOptions: next['rocketbrain.java.maven.importerVmOptions'],
      engineJavaHome: javaHome, projectJdks: config().get('projectJdks', []) });
    const applied = [];
    configuring = true;
    try {
      for (const entry of entries) {
        await config().update(entry.short, entry.value, entry.target);
        applied.push(entry);
      }
    } catch (error) {
      const restoreErrors = [];
      for (const entry of applied.reverse()) {
        try { await config().update(entry.short, entry.previous, entry.target); }
        catch (restoreError) { restoreErrors.push(restoreError); }
      }
      if (restoreErrors.length) throw new AggregateError([error, ...restoreErrors],
        'Maven importer settings could not be applied or fully restored.');
      throw error;
    } finally { configuring = false; }
    try { await reloadSetup(true); }
    catch (error) {
      const restoreErrors = [];
      configuring = true;
      try {
        for (const entry of entries.reverse()) {
          try { await config().update(entry.short, entry.previous, entry.target); }
          catch (restoreError) { restoreErrors.push(restoreError); }
        }
      } finally { configuring = false; }
      try { await reloadSetup(true); }
      catch (restoreError) { restoreErrors.push(restoreError); }
      throw new AggregateError([error, ...restoreErrors], restoreErrors.length
        ? 'Maven importer JDK failed and the prior Java engine could not be fully restored.'
        : 'Maven importer JDK failed; prior settings and Java engine were restored.');
    }
    return { applied: entries.length };
  }));
  if(inspections){
    const sync=()=>{void serial(syncInspections).catch(error=>output.appendLine(error.message));};
    subscriptions.push(inspections.onDidChange(sync));
    // The same file tells the engine how Java is indented.
    const styled=vscode.workspace.onDidChangeConfiguration?.(event=>{if(event.affectsConfiguration(CODE_STYLE)||['tabSize','indentSize','insertSpaces','wordWrapColumn'].some(name=>event.affectsConfiguration(`editor.${name}`,{languageId:'java'})))sync();});
    if(styled)subscriptions.push(styled);
  }
  subscriptions.push(vscode.workspace.onDidChangeConfiguration(event=>{
    if(event.affectsConfiguration('rocketbrain.java.nullChecks'))void serial(syncNullChecks).catch(error=>output.appendLine(error.message));
    if(event.affectsConfiguration('rocketbrain.java.annotationProcessing.gradleEnabled'))void processors.gradleChanged();
  }));
  const imlFiles = vscode.workspace.createFileSystemWatcher?.('**/{*.iml,*.jar,.idea/libraries/*.xml,.idea/modules.xml}');
  if (['onDidCreate', 'onDidChange', 'onDidDelete'].every(name => typeof imlFiles?.[name] === 'function')) {
    let imlTimer;
    const imlChanged = () => { clearTimeout(imlTimer); imlTimer = setTimeout(() => void serial(syncImlLibraries).catch(error => output.appendLine(error.message)), 500); };
    subscriptions.push(imlFiles, imlFiles.onDidCreate(imlChanged), imlFiles.onDidChange(imlChanged), imlFiles.onDidDelete(imlChanged), { dispose: () => clearTimeout(imlTimer) });
  }
  subscriptions.push(vscode.workspace.onDidChangeConfiguration(event => {
    const restartSettings = ['enabled', 'serverPath', 'javaHome', 'debugBundlePath', 'projectJdks', 'gradleHome', 'gradleImportHome', 'gradleDistribution', 'gradleJavaHome', 'gradleUserHome', 'maven.userSettings', 'maven.localRepository', 'maven.importerJdkSource', 'maven.importerJavaHome', 'maven.importerVmOptions',
      'extractInterface.replaceUsages', 'staticImport.favorites', 'annotationProcessing.lombok', 'annotationProcessing.lombokJar'];
    const changed = restartSettings.filter(key => event.affectsConfiguration(`rocketbrain.java.${key}`));
    if (changed.some(key => key.startsWith('annotationProcessing.'))) processors.settingsChanged();
    if (configuring || !changed.length) return;
    sdkBanner?.refresh();
    void Promise.resolve(reloadSetup(changed.every(key => key.startsWith('maven.')))).catch(error => output.appendLine(error.message));
  }));
  update('stopped', 'Java server is stopped.');
  showSourceFallback();
  autostart = registerJavaAutostart(vscode, async () => {
    try {
      const started = await serial(() => javaModeActive() ? startNow() : false);
      return started;
    }
    finally {
      // A missing JDK or engine shows as the Project JDK banner on Java files, as in IntelliJ IDEA.
      sdkBanner?.publishBanner();
    }
  }, error => output.appendLine(error.message), javaModeActive);
  subscriptions.push(autostart);
  if (vscode.window.onDidChangeActiveTextEditor) {
    subscriptions.push(vscode.window.onDidChangeActiveTextEditor(() => {
      if (navigationFeedback?.isPassing) setFeedback();
      showStatus();
      showSourceFallback();
    }));
  }
  subscriptions.push(vscode.workspace.onDidOpenTextDocument(showStatus));
  subscriptions.push(vscode.workspace.onDidCloseTextDocument(showStatus));
  return api;
}

module.exports = { registerJavaFeatures };
