'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const { registerCoreWorkbenches } = require('../src/core-workbenches');

test('Java Run, Test, navigation, and Spring register once per activation context', () => {
  const calls = [], commands = new Map();
  const disposable = () => ({ dispose() {} });
  const specs = [
    ['./debug-window', 'registerJavaDebugWindow'],
    ['./javadoc-reference', 'registerJavadocReference'],
    ['./run-configurations-vscode', 'registerRunConfigurations'],
    ['./external-tools-vscode', 'registerExternalTools'],
    ['./run-configuration-dialog-vscode', 'registerRunConfigurationDialog'],
    ['./run-widget-vscode', 'registerRunWidget'],
    ['./spring-services-vscode', 'registerSpringServices'],
    ['./javafx-vscode', 'registerJavaFx'],
    ['./dependency-advisories-vscode', 'registerDependencyAdvisories'],
    ['./inspections-vscode', 'registerJavaInspections'],
    ['./source-analysis-vscode', 'registerJavaSourceAnalysis'],
    ['./jvm-diagnostics-vscode', 'registerJvmDiagnostics'],
    ['./navigation-vscode', 'registerJavaNavigation'],
    ['./editing-vscode', 'registerJavaEditing'],
    ['./implement-override-vscode', 'registerJavaImplementOverride'],
    ['./bytecode-viewer-vscode', 'registerJavaBytecodeViewer'],
    ['./utilities-vscode', 'registerJavaUtilities'],
    ['../spring/registration-trace-vscode', 'registerSpringRegistrationTrace'],
    ['../spring/project-vscode', 'registerSpringProjectTools'],
    ['./testing-vscode', 'registerJavaTesting'],
    ['./test-runner-vscode', 'registerTestRunner'],
    ['./project-tests-vscode', 'registerProjectTests'],
    ['./context-launch-vscode', 'registerJavaContextLaunch']
  ];
  const imports = new Map(specs.map(([name, method]) => [name, { [method]: () => {
    calls.push(method);
    if (method === 'registerSpringServices') commands.set('rocketbrain.java.runContextConfiguration', () => 'run');
    if (method === 'registerJavaTesting') commands.set('rocketbrain.java.testing.run', () => 'test');
    return disposable();
  } }]));
  imports.set('./temporary-run-configurations', {
    createTemporaryRunConfigurations: () => { calls.push('createTemporaryRunConfigurations'); return {}; }
  });
  imports.set('./run-selection', { createRunSelection: () => { calls.push('createRunSelection'); return {}; } });
  const source = fs.readFileSync(path.join(__dirname, '../src/java/independent-tools-vscode.js'), 'utf8');
  const module = { exports: {} };
  vm.runInNewContext('(function(require,module,exports){' + source + '\n})', {})(name => {
    if (!imports.has(name)) throw Error('Unexpected Java registration dependency: ' + name);
    return imports.get(name);
  }, module, module.exports);
  const context = { subscriptions: [], workspaceState: {} };
  const java = { workbench: {}, debug: {}, spring: { runtime: {} } };
  const first = module.exports.registerIndependentJavaTools(context, {},
    { java, desktop: true, backgroundTasks: disposable(), getMode: () => 'intellij' });
  const firstCount = calls.length;
  assert.equal(firstCount, specs.length + 2);
  assert.equal(commands.get('rocketbrain.java.runContextConfiguration')(), 'run');
  assert.equal(commands.get('rocketbrain.java.testing.run')(), 'test');
  assert.ok(first.navigation);
  assert.ok(first.springProjects);
  assert.equal(module.exports.registerIndependentJavaTools(context, {}, { java, desktop: true }), first);
  assert.equal(calls.length, firstCount, 'a later registration pass must not duplicate commands');
});

test('a failing optional Java registrar leaves Run, Test, navigation and database startup available', async () => {
  const events = [], outputLines = [], commands = new Map();
  const disposable = () => ({ dispose() {} });
  const output = { appendLine(line) { outputLines.push(line); }, dispose() {} };
  const vscode = {
    commands: { registerCommand(id, action) { commands.set(id, action); return disposable(); } },
    window: { createOutputChannel: () => output,
      showWarningMessage(message) { events.push('warning:' + message); },
      showErrorMessage(message) { events.push('error:' + message); } },
    workspace: { workspaceFolders: [] }
  };
  const javaRegistrars = [
    ['./coverage-vscode', 'registerCoverage'],
    ['./dependency-analysis', 'registerDependencyAnalysis'],
    ['./debug-window', 'registerJavaDebugWindow'],
    ['./javadoc-reference', 'registerJavadocReference'],
    ['./run-configurations-vscode', 'registerRunConfigurations'],
    ['./external-tools-vscode', 'registerExternalTools'],
    ['./run-configuration-dialog-vscode', 'registerRunConfigurationDialog'],
    ['./run-widget-vscode', 'registerRunWidget'],
    ['./spring-services-vscode', 'registerSpringServices'],
    ['./javafx-vscode', 'registerJavaFx'],
    ['./dependency-advisories-vscode', 'registerDependencyAdvisories'],
    ['./inspections-vscode', 'registerJavaInspections'],
    ['./source-analysis-vscode', 'registerJavaSourceAnalysis'],
    ['./jvm-diagnostics-vscode', 'registerJvmDiagnostics'],
    ['./navigation-vscode', 'registerJavaNavigation'],
    ['./editing-vscode', 'registerJavaEditing'],
    ['./implement-override-vscode', 'registerJavaImplementOverride'],
    ['./bytecode-viewer-vscode', 'registerJavaBytecodeViewer'],
    ['./utilities-vscode', 'registerJavaUtilities'],
    ['../spring/registration-trace-vscode', 'registerSpringRegistrationTrace'],
    ['../spring/project-vscode', 'registerSpringProjectTools'],
    ['./testing-vscode', 'registerJavaTesting'],
    ['./test-runner-vscode', 'registerTestRunner'],
    ['./project-tests-vscode', 'registerProjectTests'],
    ['./context-launch-vscode', 'registerJavaContextLaunch']
  ];
  const javaImports = new Map(javaRegistrars.map(([name, method]) => [name, { [method]: (...args) => {
    events.push(method);
    if (method === 'registerJavaFx' || method === 'registerJavaSourceAnalysis') {
      throw Error('synthetic ' + method + ' failure');
    }
    if (method === 'registerJavaDebugWindow') commands.set('rocketbrain.java.debugWindow.rerun', () => 'run');
    if (method === 'registerJavaTesting') commands.set('rocketbrain.java.testing.run', () => 'test');
    if (method === 'registerJavaNavigation') {
      assert.equal(args[2].inspectCopyReference, undefined);
      commands.set('rocketbrain.java.showUsagesPopup', () => 'navigate');
    }
    if (method === 'registerJavaContextLaunch') commands.set('rocketbrain.java.runContextConfiguration', () => 'run-context');
    return method === 'registerCoverage' ? { listen() {}, dispose() {} } : disposable();
  } }]));
  javaImports.set('./temporary-run-configurations', { createTemporaryRunConfigurations: () => ({}) });
  javaImports.set('./run-selection', { createRunSelection: () => ({}) });
  const javaSource = fs.readFileSync(path.join(__dirname, '../src/java/independent-tools-vscode.js'), 'utf8');
  const javaModule = { exports: {} };
  vm.runInNewContext('(function(require,module,exports){' + javaSource + '\n})', {})(name => {
    if (!javaImports.has(name)) throw Error('Unexpected Java dependency: ' + name);
    return javaImports.get(name);
  }, javaModule, javaModule.exports);

  const java = { setWorkspaceMode() {}, workbench: {}, debug: {}, spring: { runtime: {} }, dispose() {} };
  const database = { dispose() {} };
  const imports = new Map([
    ['vscode', vscode], ['./navigation', {}],
    ['./declaration-or-usages', { createDeclarationOrUsages: () => async () => {}, createJumpToSource: () => async () => {} }],
    ['./java', { registerJavaFeatures: () => java }],
    ['./java/javadoc-vscode', { registerJavadocActions: disposable }],
    ['./inspections/inspections-vscode', { registerInspections: () => undefined }],
    ['./java/cache-invalidation', { applyPendingCacheInvalidation: async () => ({ status: 'none' }) }],
    ['./java/cache-recovery-vscode', { registerCacheRecovery: disposable }],
    ['./command-line-launcher-vscode', { registerCommandLineLauncher: disposable }],
    ['./project-name-vscode', { registerProjectName: disposable }],
    ['./java/independent-tools-vscode', javaModule.exports],
    ['./core-workbenches', { registerCoreWorkbenches }],
    ['./desktop-extension-profile', { createDesktopExtensionProfile: () =>
      ({ vscode, allows: () => false, desktop: true }) }],
    ['./own-settings', { registerOwnSettings: () => ({ own: {}, registration: { dispose() {} } }) }],
    ['./diagnostics', { registerDiagnostics: () => ({ dispose() {} }) }],
    ['./desktop-settings-import', { registerDesktopSettingsImport() {} }],
    ['./jetbrains-code-style-import', { registerJetBrainsCodeStyleImport() {} }],
    ['./jetbrains-keymap-import', { registerJetBrainsKeymapImport() {} }],
    ['./desktop-git-widget', { registerDesktopGitWidget: disposable }],
    ['./read-only-attribute-vscode', { registerReadOnlyAttribute: disposable }],
    ['./json-schema-widget-vscode', { registerJsonSchemaWidget: disposable }],
    ['./build-tool-presence-vscode', { registerBuildToolPresence: disposable }],
    ['./git/clone-vscode', { registerCloneRepository: disposable }],
    ['./java/new-project-vscode', { registerNewProject: disposable }],
    ['./java/stack-trace', { registerStackTrace: disposable }],
    ['./desktop-background-tasks', { registerDesktopBackgroundTasks: disposable }],
    ['./java/process-end', { endSoon() {} }],
    ['./java/bundled-engine', { useBundledEngine() {} }],
    ['./project-tree', { ProjectTree: class {} }],
    ['./db/database-explorer-tree', { SchemaTree: class {} }],
    ['./db/source-contents', require('../src/db/source-contents')],
    ['./database-workbench', { registerDatabaseWorkbench: () => database }],
    ['./workspace-mode', { registerWorkspaceMode: async (_context, _vscode, changed) => changed('intellij') }],
    ['./db/duckdb-vscode', { registerDuckDb: disposable }],
    ['./db/sqlite-file-vscode', { registerSqliteFile: disposable }],
    ['./db/mongodb-vscode', { registerMongoDb: disposable }],
    ['./db/local-storage-uri', { localGlobalStorageUri: () => ({ fsPath: 'C:\\test-storage' }) }],
    ['./db/datagrip-project-profile-state', { createDataGripProjectProfileState: async () => ({}) }],
    ['./db/java-home', { createDatabaseJavaHome: () => () => undefined }],
    ['./db/live/jdbc-source', { createJdbcSources: () => ({ dispose() {} }) }],
    ['./db/schema-scope', { createSchemaScopes: () => ({}) }],
    ['./db/source-network-vscode', { registerSourceNetwork: disposable }],
    ['./db/jdbc-vscode', { registerJdbc: () => {
      events.push('database-jdbc');
      throw Error('synthetic stop after database activation reached JDBC');
    } }]
  ]);
  const extensionSource = fs.readFileSync(path.join(__dirname, '../src/extension.js'), 'utf8');
  const extensionModule = { exports: {} };
  vm.runInNewContext('(function(require,module,exports){' + extensionSource + '\n})', {})(name => {
    if (!imports.has(name)) throw Error('Unexpected extension dependency: ' + name);
    return imports.get(name);
  }, extensionModule, extensionModule.exports);
  const context = { subscriptions: [], workspaceState: {} };
  const activated = await extensionModule.exports.activate(context);
  assert.equal(activated.java, java);
  assert.equal(activated.database, database);
  assert.equal(commands.get('rocketbrain.java.debugWindow.rerun')(), 'run');
  assert.equal(commands.get('rocketbrain.java.testing.run')(), 'test');
  assert.equal(commands.get('rocketbrain.java.showUsagesPopup')(), 'navigate');
  assert.equal(commands.get('rocketbrain.java.runContextConfiguration')(), 'run-context');
  assert.ok(events.indexOf('registerJavaFx') < events.indexOf('registerJavaTesting'));
  assert.ok(events.indexOf('registerJavaTesting') < events.indexOf('database-jdbc'));
  assert.ok(outputLines.some(line => line.includes('JavaFX could not start: Error: synthetic registerJavaFx failure')));
  assert.ok(outputLines.some(line => line.includes('Java source analysis could not start')));
  assert.ok(events.some(event => event.startsWith('warning:2 Java tools could not start')));
  const before = commands.size;
  javaModule.exports.registerIndependentJavaTools(context, vscode, { java, desktop: true });
  assert.equal(commands.size, before, 'repeated registration must not replace command handlers');
  await extensionModule.exports.deactivate();
});
