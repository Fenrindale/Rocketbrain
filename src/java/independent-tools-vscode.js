'use strict';

// These registrations only require the Java workbench and workspace state.
// Keep them ahead of project database loading so a broken data-source record
// cannot also remove Run, Debug, Test, navigation, and Spring entry points.
const registrations = new WeakMap();
function registerIndependentJavaTools(context, vscode, { java, desktop, backgroundTasks, inspections: codeInspections,
  getMode = () => undefined } = {}) {
  if (registrations.has(context)) return registrations.get(context);
  const failures = [];
  const register = (name, start, subscribe = true) => {
    try {
      const tool = start();
      if (tool && subscribe) context.subscriptions.push(tool);
      return tool;
    } catch (error) {
      failures.push({ name, error });
      return undefined;
    }
  };
  let testing, runWidget, runs, contextLaunch;
  const coverage = desktop && register('Coverage', () => require('./coverage-vscode')
    .registerCoverage(vscode, { context, java }));
  if (desktop) register('Java dependency analysis', () => require('./dependency-analysis').registerDependencyAnalysis(context, vscode, { java }));
  const live = desktop && codeInspections && register('Live inspections', () => require('../inspections/java-live').registerLiveInspections(context, vscode, { java, inspections: codeInspections }));
  if (desktop && codeInspections) register('Code inspection', () => require('../inspections/inspect-code').registerInspectCode(context, vscode, { java, inspections: codeInspections, live }));
  const debugWindow = desktop && register('Run and Debug windows', () => require('./debug-window')
    .registerJavaDebugWindow(vscode, { java, workbench: java.workbench, debugTools: java.debug, runs: () => runs }));

  const temporaryRuns = desktop && register('Temporary Java run configurations', () =>
    require('./temporary-run-configurations').createTemporaryRunConfigurations(context.workspaceState,
      { limit: () => vscode.workspace.getConfiguration?.('rocketbrain.run')?.get?.('temporaryConfigurationsLimit') }), false);
  const runSelection = desktop && register('Chosen Java run configuration', () =>
    require('./run-selection').createRunSelection(context.workspaceState, { getMode }), false);
  runs = desktop && register('Run configurations', () => require('./run-configurations-vscode')
    .registerRunConfigurations(vscode, { context, java, temporary: temporaryRuns, launch: () => contextLaunch, testing: () => testing, coverage: () => coverage }));
  // Work of other tools that shows in the Run tool window like a program.
  if (runs) java.runTask = options => runs.processes.run(options);
  const externalTools = runs && register('External tools', () => require('./external-tools-vscode')
    .registerExternalTools(vscode, { processes: runs.processes, root: () => runs.store.root(), projects: () => java.workbench?.getSnapshot?.().projects ?? [] }));
  if (externalTools) java.externalTools = externalTools;
  if (runs) register('Javadoc reference', () => require('./javadoc-reference').registerJavadocReference(vscode, { context, java }));
  if (runs) java.requestRuns = () => ({ temporary: temporaryRuns, selection: runSelection, run: id => runs.runner.run(id) });
  if (runs) register('Run configuration dialog', () => require('./run-configuration-dialog-vscode')
    .registerRunConfigurationDialog(vscode, { store: runs.store, runner: () => runs.runner, workbench: java.workbench, selection: runSelection, getMode, coverage: () => coverage,
      sdks: () => java.projectSdks?.list() ?? [], testing: () => testing, changed: () => runWidget?.refresh(), databaseScripts: () => java.databaseScripts, requests: () => java.httpRequests,
      failed: error => vscode.window.showErrorMessage(error.message) }));
  if (desktop) register('Spring Boot services', () => require('./spring-services-vscode')
    .registerSpringServices(vscode, { springRuntime: java.spring.runtime, getMode }));

  const fx = register('JavaFX', () => require('./javafx-vscode').registerJavaFx(vscode, { java, context }));
  if (fx) java.fx = fx;
  const dependencyAdvisories = register('Java dependency advisories', () =>
    require('./dependency-advisories-vscode').registerDependencyAdvisories(vscode, context));
  if (dependencyAdvisories) java.dependencyAdvisories = dependencyAdvisories;
  const inspections = register('Java inspections', () => require('./inspections-vscode')
    .registerJavaInspections(context, vscode, { java }));
  const sourceAnalysis = register('Java source analysis', () => require('./source-analysis-vscode')
    .registerJavaSourceAnalysis(context, vscode, { java }));
  if (desktop && sourceAnalysis?.prepareInnerClassMove) java.prepareInnerClassMove = sourceAnalysis.prepareInnerClassMove;
  const jvmDiagnostics = register('JVM diagnostics', () => require('./jvm-diagnostics-vscode')
    .registerJvmDiagnostics(context, vscode, { java }));
  const navigation = register('Java navigation', () => require('./navigation-vscode')
    .registerJavaNavigation(context, vscode,
      { java, inspectCopyReference: sourceAnalysis?.inspectCopyReference, desktop }));
  const editing = register('Java editing', () => require('./editing-vscode')
    .registerJavaEditing(context, vscode, { java }));
  register('Java implement and override', () => require('./implement-override-vscode')
    .registerJavaImplementOverride(context, vscode, { java }));
  if (desktop) register('Java bytecode viewer', () => require('./bytecode-viewer-vscode')
    .registerJavaBytecodeViewer(context, vscode, { java, getMode }));
  const utilities = register('Java utilities', () => require('./utilities-vscode')
    .registerJavaUtilities(context, vscode, { java }));
  const springRegistration = register('Spring registration trace', () =>
    require('../spring/registration-trace-vscode').registerSpringRegistrationTrace(context, vscode), false);
  const springProjects = register('Spring project tools', () =>
    require('../spring/project-vscode').registerSpringProjectTools(context, vscode, { java }), false);
  testing = register('Java testing', () => require('./testing-vscode')
    .registerJavaTesting(context, vscode, { java, backgroundTasks }));
  if (coverage) testing?.showCoverage?.(coverage);
  // Test runs show in the Run window, as in IntelliJ IDEA.
  const testRunner = desktop && testing && runs && register('Java test runner', () =>
    require('./test-runner-vscode').registerTestRunner(vscode, { testing, processes: runs.processes, configurations: runs, memory: context.globalState,
      folder: context.storageUri && require('node:path').join(context.storageUri.fsPath, 'testHistory'), report: error => console.error(`[Java test history] ${error?.message}`) }));
  // The Project view runs the tests under a folder or a class file.
  const projectTests = desktop && testing && register('Java Project view tests', () =>
    require('./project-tests-vscode').registerProjectTests(vscode, { testing, configurations: () => runs?.store?.list?.() ?? [], projects: () => java.workbench?.getSnapshot?.().projects ?? [],
      onDidChangeProjects: listener => java.workbench?.onDidChange?.(listener) }));
  contextLaunch = desktop && register('Java context launch', () =>
    require('./context-launch-vscode').registerJavaContextLaunch(vscode,
      { java, testing, getMode, temporaryConfigurations: temporaryRuns, selection: runSelection, runs, coverage: () => coverage }));
  runWidget = runs && register('Java run widget', () => require('./run-widget-vscode')
    .registerRunWidget(vscode, { ...runs, workbench: java.workbench, selection: runSelection, launch: () => contextLaunch, getMode }));
  // The Project view names the run rows of a file with a main class (docs/desktop-04040-project-main-rows.md).
  const projectMains = desktop && runs?.store && register('Java Project view mains', () => require('./project-mains-vscode')
    .registerProjectMains(vscode, { configurations: () => runs.store.list().filter(row => row.type === 'application')
      .map(row => ({ name: row.name, mainClass: row.values?.mainClass, temporary: row.temporary === true })),
      onDidChangeConfigurations: listener => runs.store.onDidChange(listener) }));

  const tools = { debugWindow, coverage, temporaryRuns, runSelection, runs, externalTools, runWidget, fx, inspections, sourceAnalysis,
    jvmDiagnostics, navigation, editing, utilities, springRegistration,
    springProjects, testing, testRunner, projectTests, projectMains, contextLaunch };
  registrations.set(context, tools);
  if (failures.length) {
    try {
      const output = vscode.window.createOutputChannel('Rocketbrain Startup');
      context.subscriptions.push(output);
      for (const { name, error } of failures) {
        output.appendLine(`${name} could not start: ${error?.stack || error}`);
      }
      void Promise.resolve(vscode.window.showWarningMessage(
        `${failures.length} Java tool${failures.length === 1 ? '' : 's'} could not start. See Rocketbrain Startup output.`))
        .catch(() => {});
    } catch { /* Reporting must not abort activation. */ }
  }
  return tools;
}

module.exports = { registerIndependentJavaTools };
