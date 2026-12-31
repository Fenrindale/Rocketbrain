'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const startup = require('../src/java/startup');
const projectAnalysis = require('../src/java/project-analysis-core');
const definitionFeedback = require('../src/java/definition-feedback');
const mavenImportSettings = require('../src/java/maven-import-settings');

test('a failed Quick Definition command leaves Java activated and native definitions working', async () => {
  const events = [];
  const target = { uri: 'file:///fixture/Greeter.java', range: { start: { line: 2, character: 2 } } };
  let nativeDefinition, serviceReady, middleware;
  const disposable = () => ({ dispose() {}, refresh() {}, async stop() {}, async stopSessions() {},
    hasActiveSessions: () => false, hasActiveRunsOrTasks: () => false });
  const output = { appendLine(value) { events.push(String(value)); }, dispose() {} };
  const status = { show() {}, hide() {}, dispose() {} };
  const settings = { get(key, fallback) {
    if (key === 'enabled') return true;
    if (key === 'javaHome') return 'C:\\jdk';
    if (key === 'serverPath') return 'C:\\jdtls';
    return fallback;
  } };
  const vscode = {
    StatusBarAlignment: { Left: 1 },
    env: {},
    window: { createOutputChannel: () => output, createStatusBarItem: () => status },
    workspace: { isTrusted: true, workspaceFolders: [], textDocuments: [],
      getConfiguration: () => settings,
      createFileSystemWatcher: disposable,
      onDidChangeWorkspaceFolders: disposable, onDidOpenTextDocument: disposable,
      onDidGrantWorkspaceTrust: disposable, onDidChangeConfiguration: disposable,
      onDidCloseTextDocument: disposable },
    commands: { executeCommand: async () => {}, registerCommand: disposable },
    languages: { registerDefinitionProvider(selector, provider) {
      events.push('definition');
      assert.equal(selector[0].scheme, 'file');
      assert.equal(selector[0].language, 'java');
      nativeDefinition = provider.provideDefinition;
      return { dispose() { events.push('definition-disposed'); } };
    } },
  };
  class LanguageClient {
    constructor(_id, _name, _server, options) { middleware = options.middleware; }
    getFeature(name) {
      assert.equal(name, 'textDocument/definition');
      return { getProvider: () => ({ provideDefinition(document, position, token) {
        assert.equal(document.languageId, 'java');
        assert.equal(position.line, 1);
        assert.equal(token.isCancellationRequested, false);
        return target;
      } }) };
    }
    onNotification(name, callback) { if (name === 'language/status') serviceReady = callback; }
    async start() { serviceReady({ type: 'ServiceReady', message: 'ready' }); }
    async sendNotification() {}
    async stop() {}
    isRunning() { return true; }
  }
  const imports = new Map([
    ['node:path', path],
    ['node:worker_threads', { Worker: class {} }],
    ['node:os', require('node:os')], ['../project-model-changes', require('../src/project-model-changes')],
    ...['processor-start', 'processor-failure', 'rename-guard', 'open-file-problems'].map(name => ['./' + name, require('../src/java/' + name)]),
    ['./bundled-engine', { bundledEngine: () => undefined }],
    ['../project-files-vscode', require('../src/project-files-vscode')],
    ['./project-sdks', { createSdkTable: () => ({ list: () => [], update() {} }) }],
    ['./source-root-start', { triggerFiles: async () => [], addTestFolders: async () => {} }],
    ['./local-storage', { resolveJavaStorage: () => ({ globalPath: 'C:\\test', workspacePath: 'C:\\test-workspace' }) }],
    ['./runtime', { resolveLaunch: () => ({ command: 'java', args: [], options: {}, bundles: [],
      serverPath: 'C:\\jdtls', javaHome: 'C:\\jdk', identity: 'fixture', data: 'fixture',
      annotationProcessing: { gradle: false } }),
    serverSettings: () => ({ java: { compile: {} } }) }],
    ['./maven-import-settings', mavenImportSettings],
    ['./maven-importer-runtime', { resolveMavenImporterRuntime: ({ engineJavaHome }) =>
      ({ javaHome: engineJavaHome, vmOptions: [] }) }],
    ['../workspace-mode', { isRocketbrainDesktop: () => false }],
    ['./spring', { registerSpringFeatures: () => ({ runtime: {}, dispose() {} }) }],
    ['./debug', { registerJavaDebugger: () => { events.push('debugger'); return disposable(); } }],
    ['./quick-definition-vscode', { registerQuickDefinition: () => {
      events.push('quick-definition-error'); throw Error('peek command unavailable');
    } }],
    ['./null-checks', { resolveNullChecks: () => ({ profile: 'default' }) }],
    ['./startup', startup],
    ['./project-analysis-core', projectAnalysis],
    ['./definition-feedback', definitionFeedback],
    ['./navigation-symbols', require('../src/java/navigation-symbols')],
    ['./static-import-members', require('../src/java/static-import-members')],
    ['./auto-import', require('../src/java/auto-import')],
    ['./forgotten-usages', require('../src/java/forgotten-usages')],
    ['./eclipse-isolated-model', { hasEclipseMetadata: () => false,
      inspectEclipseMetadata: () => ({ present: false, incomplete: false }) }],
    ['./gradle-runtime-compat', { resolveGradleImportJdk: () => ({ javaHome: 'C:\\jdk', selectedAutomatically: false }) }],
    ['./engine-client', require('../src/java/engine-client')],
    ['./iml-classpath-vscode', require('../src/java/iml-classpath-vscode')],
    ['vscode-languageclient/node', { LanguageClient, ErrorAction: { Continue: 1 }, CloseAction: { DoNotRestart: 1 }, RevealOutputChannelOn: { Never: 4 } }],
  ]);
  const source = fs.readFileSync(path.join(__dirname, '../src/java/index.js'), 'utf8');
  const module = { exports: {} };
  const generic = new Proxy({}, { get(_target, name) {
    return String(name).startsWith('register') ? () => disposable() : undefined;
  } });
  vm.runInNewContext('(function(require,module,exports){' + source + '\n})', {})(
    name => imports.get(name) || generic, module, module.exports);
  const java = module.exports.registerJavaFeatures({ workspaceState: {} }, vscode);
  assert.equal(typeof java.start, 'function');
  assert.ok(events.indexOf('definition') < events.indexOf('debugger'));
  assert.ok(events.indexOf('debugger') < events.indexOf('quick-definition-error'));
  assert.ok(events.some(value => value.includes('Quick Definition command unavailable: peek command unavailable')));
  const document = { version: 1, isClosed: false, languageId: 'java', uri: { scheme: 'file' } };
  const result = await nativeDefinition(document, { line: 1, character: 8 }, { isCancellationRequested: false });
  assert.equal(result, target, JSON.stringify(events));
  vscode.workspace.isTrusted = false;
  assert.equal(await nativeDefinition(document, { line: 1, character: 8 }, { isCancellationRequested: false }), undefined);
  assert.match(java.getState().definitionProblem, /Trust this project/);
  assert.equal(status.command, 'workbench.trust.manage');
  vscode.workspace.isTrusted = true;
  assert.equal(await nativeDefinition(document, { line: 1, character: 8 }, { isCancellationRequested: false }), undefined,
    'after startup the registered JDT provider, rather than the startup fallback, owns the definition');
  assert.equal(java.getState().definitionProblem, undefined);
  assert.deepEqual(Object.keys(middleware.workspace), ['configuration', 'willRenameFiles']);
  assert.deepEqual(await middleware.provideDefinition(document, { line: 1, character: 8 },
    { isCancellationRequested: false }, async () => []), []);
  assert.match(java.getState().definitionProblem, /No declaration/);
  assert.equal(status.command, 'rocketbrain.javaProjects.focus');
  assert.equal(await middleware.provideDefinition(document, { line: 1, character: 8 },
    { isCancellationRequested: false }, async () => target), target);
  assert.equal(java.getState().definitionProblem, undefined);
  vscode.workspace.isTrusted = false;
  assert.equal(await middleware.provideDefinition(document, { line: 1, character: 8 },
    { isCancellationRequested: false }, async () => target), undefined);
  assert.equal(status.command, 'workbench.trust.manage');
  await java.dispose();
  assert.equal(events.filter(value => value === 'definition-disposed').length, 1);
});
