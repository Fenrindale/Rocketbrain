'use strict';

// These registrations only require the Java workbench and workspace state.
// Keep them ahead of project database loading so a broken data-source record
// cannot also remove Run, Debug, Test, navigation, and Spring entry points.
const registrations = new WeakMap();
function registerIndependentJavaTools(context, vscode, { java, desktop, backgroundTasks,
  getMode = () => undefined } = {}) {
  if (registrations.has(context)) return registrations.get(context);
  let testing;
  const debugTool = desktop && require('./debug-tool-vscode').registerJavaDebugTool(vscode,
    { debuggerController: java.debug, getMode, workspaceState: context.workspaceState });
  if (debugTool) context.subscriptions.push(debugTool);

  const temporaryRuns = desktop && require('./temporary-run-configurations')
    .createTemporaryRunConfigurations();
  if (desktop) context.subscriptions.push(require('./run-configuration-dialog-vscode')
    .registerRunConfigurationDialog(vscode, java.workbench, temporaryRuns,
      { workspaceState: context.workspaceState, testing: () => testing }));
  const runTools = desktop && require('./run-tools').registerJavaRunTools(vscode,
    { workbench: java.workbench, getMode, backgroundTasks,
      springRuntime: java.spring.runtime });
  if (runTools) context.subscriptions.push(runTools);

  const fx = require('./javafx-vscode').registerJavaFx(vscode, { java, context });
  java.fx = fx;
  context.subscriptions.push(fx);
  java.dependencyAdvisories = require('./dependency-advisories-vscode')
    .registerDependencyAdvisories(vscode, context);
  context.subscriptions.push(java.dependencyAdvisories);
  const inspections = require('./inspections-vscode').registerJavaInspections(context, vscode, { java });
  context.subscriptions.push(inspections);
  const sourceAnalysis = require('./source-analysis-vscode').registerJavaSourceAnalysis(context, vscode, { java });
  context.subscriptions.push(sourceAnalysis);
  const jvmDiagnostics = require('./jvm-diagnostics-vscode').registerJvmDiagnostics(context, vscode, { java });
  context.subscriptions.push(jvmDiagnostics);
  const navigation = require('./navigation-vscode').registerJavaNavigation(context, vscode,
    { java, inspectCopyReference: sourceAnalysis.inspectCopyReference, desktop });
  context.subscriptions.push(navigation);
  if (desktop) context.subscriptions.push(require('./create-test-vscode').registerCreateTest(vscode, java));
  const editing = require('./editing-vscode').registerJavaEditing(context, vscode, { java });
  context.subscriptions.push(editing);
  const implementOverride = require('./implement-override-vscode')
    .registerJavaImplementOverride(context, vscode, { java });
  context.subscriptions.push(implementOverride);
  if (desktop) context.subscriptions.push(require('./bytecode-viewer-vscode')
    .registerJavaBytecodeViewer(context, vscode, { java, getMode }));
  const utilities = require('./utilities-vscode').registerJavaUtilities(context, vscode, { java });
  context.subscriptions.push(utilities);
  const springRegistration = require('../spring/registration-trace-vscode')
    .registerSpringRegistrationTrace(context, vscode);
  const springProjects = require('../spring/project-vscode')
    .registerSpringProjectTools(context, vscode, { java });
  testing = require('./testing-vscode').registerJavaTesting(context, vscode, { java, backgroundTasks });
  context.subscriptions.push(testing);
  const testResults = desktop && require('./test-results-vscode')
    .registerTestResultsView(vscode, testing);
  if (testResults) context.subscriptions.push(testResults);
  const contextLaunch = desktop && require('./context-launch-vscode').registerJavaContextLaunch(vscode,
    { java, testing, getMode, temporaryConfigurations: temporaryRuns });
  if (contextLaunch) context.subscriptions.push(contextLaunch);

  const tools = { debugTool, temporaryRuns, runTools, fx, inspections, sourceAnalysis,
    jvmDiagnostics, navigation, editing, utilities, springRegistration,
    springProjects, testing, testResults, contextLaunch };
  registrations.set(context, tools);
  return tools;
}

module.exports = { registerIndependentJavaTools };
