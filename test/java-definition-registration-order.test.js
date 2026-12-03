'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const startup = require('../src/java/startup');

test('Java registers native definition navigation before a later debugger registration error', async () => {
  const events = [];
  const target = { uri: 'file:///fixture/Greeter.java', range: { start: { line: 2, character: 2 } } };
  let nativeDefinition, serviceReady;
  const output = { appendLine() {}, dispose() {} };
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
      createFileSystemWatcher: () => ({ dispose() {} }) },
    commands: { executeCommand: async () => {} },
    languages: { registerDefinitionProvider(selector, provider) {
      events.push('definition');
      assert.equal(selector[0].scheme, 'file');
      assert.equal(selector[0].language, 'java');
      nativeDefinition = provider.provideDefinition;
      return { dispose() { events.push('definition-disposed'); } };
    } },
  };
  class LanguageClient {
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
    ['./local-storage', { resolveJavaStorage: () => ({ globalPath: 'C:\\test', workspacePath: 'C:\\test-workspace' }) }],
    ['./runtime', { resolveLaunch: () => ({ command: 'java', args: [], options: {}, bundles: [],
      serverPath: 'C:\\jdtls', javaHome: 'C:\\jdk', identity: 'fixture', data: 'fixture',
      annotationProcessing: { gradle: false } }),
    serverSettings: () => ({ java: { compile: {} } }) }],
    ['../workspace-mode', { isRocketbrainDesktop: () => false }],
    ['./spring', { registerSpringFeatures: () => ({ runtime: {}, dispose() {} }) }],
    ['./debug', { registerJavaDebugger: () => { events.push('debugger-error'); throw Error('debugger registration failed'); } }],
    ['./null-checks', { resolveNullChecks: () => ({ profile: 'default' }) }],
    ['./startup', startup],
    ['./gradle-runtime-compat', { resolveGradleImportJdk: () => ({ javaHome: 'C:\\jdk', selectedAutomatically: false }) }],
    ['vscode-languageclient/node', { LanguageClient, ErrorAction: { Continue: 1 }, CloseAction: { DoNotRestart: 1 } }],
  ]);
  const source = fs.readFileSync(path.join(__dirname, '../src/java/index.js'), 'utf8');
  const module = { exports: {} };
  vm.runInNewContext('(function(require,module,exports){' + source + '\n})', {})(
    name => imports.get(name) || {}, module, module.exports);
  assert.throws(() => module.exports.registerJavaFeatures({ workspaceState: {} }, vscode),
    /debugger registration failed/u);
  assert.deepEqual(events, ['definition', 'debugger-error']);
  const document = { version: 1, isClosed: false, languageId: 'java', uri: { scheme: 'file' } };
  const result = await nativeDefinition(document, { line: 1, character: 8 }, { isCancellationRequested: false });
  assert.equal(result, target);
});
