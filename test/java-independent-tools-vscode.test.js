'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

test('Java Run, Test, navigation, and Spring register once per activation context', () => {
  const calls = [], commands = new Map();
  const disposable = () => ({ dispose() {} });
  const specs = [
    ['./debug-tool-vscode', 'registerJavaDebugTool'],
    ['./run-configuration-dialog-vscode', 'registerRunConfigurationDialog'],
    ['./run-tools', 'registerJavaRunTools'],
    ['./javafx-vscode', 'registerJavaFx'],
    ['./dependency-advisories-vscode', 'registerDependencyAdvisories'],
    ['./inspections-vscode', 'registerJavaInspections'],
    ['./source-analysis-vscode', 'registerJavaSourceAnalysis'],
    ['./jvm-diagnostics-vscode', 'registerJvmDiagnostics'],
    ['./navigation-vscode', 'registerJavaNavigation'],
    ['./create-test-vscode', 'registerCreateTest'],
    ['./editing-vscode', 'registerJavaEditing'],
    ['./implement-override-vscode', 'registerJavaImplementOverride'],
    ['./bytecode-viewer-vscode', 'registerJavaBytecodeViewer'],
    ['./utilities-vscode', 'registerJavaUtilities'],
    ['../spring/registration-trace-vscode', 'registerSpringRegistrationTrace'],
    ['../spring/project-vscode', 'registerSpringProjectTools'],
    ['./testing-vscode', 'registerJavaTesting'],
    ['./test-results-vscode', 'registerTestResultsView'],
    ['./context-launch-vscode', 'registerJavaContextLaunch']
  ];
  const imports = new Map(specs.map(([name, method]) => [name, { [method]: () => {
    calls.push(method);
    if (method === 'registerJavaRunTools') commands.set('rocketbrain.java.runContextConfiguration', () => 'run');
    if (method === 'registerJavaTesting') commands.set('rocketbrain.java.testing.run', () => 'test');
    return disposable();
  } }]));
  imports.set('./temporary-run-configurations', {
    createTemporaryRunConfigurations: () => { calls.push('createTemporaryRunConfigurations'); return {}; }
  });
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
  assert.equal(firstCount, specs.length + 1);
  assert.equal(commands.get('rocketbrain.java.runContextConfiguration')(), 'run');
  assert.equal(commands.get('rocketbrain.java.testing.run')(), 'test');
  assert.ok(first.navigation);
  assert.ok(first.springProjects);
  assert.equal(module.exports.registerIndependentJavaTools(context, {}, { java, desktop: true }), first);
  assert.equal(calls.length, firstCount, 'a later registration pass must not duplicate commands');
});
