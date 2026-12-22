'use strict';

const { instrumentClipboard } = require('./desktop-clipboard-history');
const { createAskWindows } = require('./ask-windows');

const desktopProfileVersion = 1;
const featureGroups = {
  codeModel: ['rocketbrain.localCodeModel'],
  acp: ['rocketbrain.acp'],
  sqlAssistant: ['rocketbrain.localSqlAssistant'],
  keyboardProfile: ['rocketbrain.keyboardProfile'],
  contextActions: ['rocketbrain.contextActions'],
  allTools: ['rocketbrain.mode.all'],
  sampleData: ['rocketbrain.useDemo'],
  // The Java engine and the test runner are inside the app, so there is nothing to install or set up.
  javaInstall: ['rocketbrain.java.installEngine', 'rocketbrain.java.testing.install', 'rocketbrain.javaSupport'],
  sqlNotebook: ['rocketbrain.sqlNotebook', 'rocketbrain-sql-notebook'],
  datasetWorkflows: [
    'rocketbrain.createDatasetWorkflow', 'rocketbrain.replayDatasetWorkflow',
    'rocketbrain.stageDatasetWorkflow', 'rocketbrain.removeDatasetWorkflow',
    'rocketbrain.createDatasetBatch', 'rocketbrain.replayDatasetBatch', 'rocketbrain.removeDatasetBatch',
  ],
  distributedSchema: [
    'rocketbrain.schema.ddlCapabilities', 'rocketbrain.schema.reviewDistributed',
    'rocketbrain.schema.applyDistributed', 'rocketbrain.schema.recoverDistributed',
    'rocketbrain.schemaCoordinator',
  ],
};
const removedFamilies = Object.values(featureGroups).flat();

function isDesktopExcludedContribution(id) {
  return typeof id === 'string' && removedFamilies.some(family => id === family || id.startsWith(family + '.'));
}

function createDesktopExtensionProfile(vscode, context) {
  if (context?.extension?.packageJSON?.rocketbrainDesktopProfile?.version !== desktopProfileVersion) {
    return { vscode, desktop: false, allows: () => true };
  }
  // Map the built-in extension's registration calls only. Other extensions and
  // core commands keep using the original VS Code API object.
  const commands = { ...vscode.commands };
  for (const method of ['registerCommand', 'registerTextEditorCommand']) {
    commands[method] = (id, ...args) => {
      if (isDesktopExcludedContribution(id)) return new vscode.Disposable(() => {});
      return vscode.commands[method](id, ...args);
    };
  }
  let env = vscode.env;
  if (env?.clipboard) {
    const properties = Object.getOwnPropertyDescriptors(env);
    properties.clipboard = { value: instrumentClipboard(env.clipboard), enumerable: true };
    env = Object.create(Object.getPrototypeOf(env), properties);
  }
  // Lists and questions open in the windows of the app. What the window has besides keeps its getters.
  let window = vscode.window;
  if (window) {
    const own = createAskWindows(vscode, window), properties = Object.getOwnPropertyDescriptors(window);
    for (const name of ['showQuickPick', 'showInputBox']) properties[name] = { value: own[name], enumerable: true };
    window = Object.create(Object.getPrototypeOf(window), properties); context.subscriptions?.push?.(own);
  }
  return { vscode: { ...vscode, commands, env, window }, desktop: true, allows: feature => !Object.hasOwn(featureGroups, feature) };
}

module.exports = { createDesktopExtensionProfile, desktopProfileVersion, isDesktopExcludedContribution };
