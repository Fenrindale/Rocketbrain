'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');
const startup = require('../src/java/startup');
const projectAnalysis = require('../src/java/project-analysis-core');
const definitionFeedback = require('../src/java/definition-feedback');
const mavenImportSettings = require('../src/java/maven-import-settings');
const sourceFallback = require('../src/java/gradle-source-fallback');
const eclipseIsolated = require('../src/java/eclipse-isolated-model');

for (const failureCause of ['missing cache classpath', 'changed Gradle descriptor', 'source-only engine fails']) {
test(`saved source index (${failureCause}) preserves or restores ordinary import`, async t => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-source-recovery-'));
  t.after(() => {
    assert.equal(path.dirname(fs.realpathSync.native(base)), fs.realpathSync.native(os.tmpdir()));
    assert.ok(path.basename(base).startsWith('rb-source-recovery-'));
    fs.rmSync(base, { recursive: true, force: true });
  });
  const root = path.join(base, 'project');
  const javaRoot = path.join(root, 'app/src/main/java/example');
  fs.mkdirSync(javaRoot, { recursive: true });
  const buildFile = path.join(root, 'build.gradle');
  const buildText = 'plugins { id "java" }\n';
  fs.writeFileSync(buildFile, buildText);
  fs.writeFileSync(path.join(root, 'settings.gradle'), "include ':app'\n");
  fs.writeFileSync(path.join(root, 'app/build.gradle'), 'plugins { id "java" }\n');
  fs.writeFileSync(path.join(javaRoot, 'App.java'), 'package example; class App {}\n');
  const plan = sourceFallback.reviewGradleSourceFallback(buildFile);
  const imports = [], outputLines = [], saved = new Map();
  const stale = sourceFallback.createGradleSourceShadow(plan, path.join(base, 'cache', 'source-fallback'));
  if (failureCause === 'missing cache classpath') fs.rmSync(path.join(stale.projectRoot, '.classpath'));
  else if (failureCause === 'changed Gradle descriptor') {
    fs.writeFileSync(buildFile, buildText + '// changed after source index review\n');
    assert.equal(sourceFallback.validGradleSourceShadow(stale,
      path.join(base, 'cache', 'source-fallback'), [root]), true,
    'the cache can be intact while its saved Gradle review is obsolete');
  }
  saved.set('rocketbrain.gradleSourceFallback', stale);
  let fallbackStarts = 0, failFallbackStart = true, fallbackDefinitions = 0, mainMiddleware;
  const disposable = () => ({ dispose() {}, refresh() {}, async stop() {},
    async stopSessions() {}, hasActiveSessions: () => false,
    hasActiveRunsOrTasks: () => false });
  const uri = fsPath => ({ scheme: 'file', fsPath,
    toString: () => pathToFileURL(fsPath).href });
  const output = { appendLine: line => outputLines.push(String(line)), dispose() {} };
  const vscode = {
    Uri: { file: uri }, StatusBarAlignment: { Left: 1, Right: 2 }, env: {},
    debug: { activeDebugSession: undefined },
    window: { createOutputChannel: () => output,
      createStatusBarItem: () => ({ show() {}, hide() {}, dispose() {} }) },
    workspace: { isTrusted: true, workspaceFolders: [{ uri: uri(root), name: 'fixture', index: 0 }],
      textDocuments: [], getConfiguration: () => ({ get(key, fallback) {
        if (key === 'enabled') return true;
        if (key === 'javaHome') return 'C:\\fixture-jdk';
        if (key === 'serverPath') return 'C:\\fixture-jdt';
        return fallback;
      } }),
      createFileSystemWatcher: disposable, onDidChangeWorkspaceFolders: disposable,
      onDidOpenTextDocument: disposable, onDidGrantWorkspaceTrust: disposable,
      onDidChangeConfiguration: disposable, onDidCloseTextDocument: disposable },
    commands: { executeCommand: async () => {}, registerCommand: disposable },
    languages: { registerDefinitionProvider: disposable }
  };
  class MainLanguageClient {
    constructor(_id, _name, _server, options) {
      mainMiddleware = options.middleware;
      imports.push({ gradle: options.initializationOptions.settings.java.import.gradle.enabled,
        maven: options.initializationOptions.settings.java.import.maven.enabled });
    }
    getFeature() { return { getProvider: () => ({ provideDefinition: async () => [] }) }; }
    onNotification() {}
    async start() {}
    async sendNotification() {}
    async stop() {}
    isRunning() { return true; }
  }
  const importsMap = new Map([
    ['node:path', path],
    ['node:crypto', require('node:crypto')],
    ['node:worker_threads', { Worker: class {} }],
    ['node:os', require('node:os')], ['../project-model-changes', require('../src/project-model-changes')],
    ...['processor-start', 'processor-failure', 'rename-guard', 'open-file-problems', 'iml-classpath-vscode'].map(name => ['./' + name, require('../src/java/' + name)]),
    ['./bundled-engine', { bundledEngine: () => undefined }],
    ['./auto-import', require('../src/java/auto-import')],
    ['../project-files-vscode', require('../src/project-files-vscode')],
    ['./project-sdks', { createSdkTable: () => ({ list: () => [], update() {} }) }],
    ['./source-root-start', { triggerFiles: async () => [], addTestFolders: async () => {} }],
    ['./local-storage', { resolveJavaStorage: () => ({ globalPath: path.join(base, 'global'),
      workspacePath: path.join(base, 'cache'), hasWorkspaceStorage: false }) }],
    ['./runtime', { resolveLaunch: () => ({ command: 'java', args: [], options: {},
      bundles: [], serverPath: 'C:\\fixture-jdt', javaHome: 'C:\\fixture-jdk',
      identity: 'fixture', data: 'fixture', annotationProcessing: { gradle: false } }),
    serverSettings: () => ({ java: { import: { gradle: { enabled: true },
      maven: { enabled: true } }, compile: {} } }) }],
    ['./maven-import-settings', mavenImportSettings],
    ['./maven-importer-runtime', { resolveMavenImporterRuntime: ({ engineJavaHome }) =>
      ({ javaHome: engineJavaHome, vmOptions: [] }) }],
    ['../workspace-mode', { isRocketbrainDesktop: () => false }],
    ['./spring', { registerSpringFeatures: () => ({ runtime: {}, dispose() {} }) }],
    ['./debug', { registerJavaDebugger: disposable }],
    ['./null-checks', { resolveNullChecks: () => ({ profile: 'default' }) }],
    ['./startup', { ...startup, registerJavaAutostart: () => disposable() }],
    ['./project-analysis-core', projectAnalysis],
    ['./definition-feedback', definitionFeedback],
    ['./gradle-runtime-compat', { resolveGradleImportJdk: () => ({
      javaHome: 'C:\\fixture-jdk', selectedAutomatically: false }) }],
    ['./gradle-source-fallback', sourceFallback],
    ['./eclipse-isolated-model', eclipseIsolated],
    ['./gradle-source-fallback-client', { createGradleSourceFallbackClient: () => ({
      async start() {
        fallbackStarts++;
        if (failFallbackStart) throw Error('Fixture shadow JDT startup failed');
        return { status: 'ready' };
      },
      async definition() { fallbackDefinitions++; return [{ kind: 'source-index-definition' }]; },
      async stop() {}
    }) }],
    ['./engine-client', require('../src/java/engine-client')],
    ['vscode-languageclient/node', { LanguageClient: MainLanguageClient,
      ErrorAction: { Continue: 1 }, CloseAction: { DoNotRestart: 1 }, RevealOutputChannelOn: { Never: 4 } }]
  ]);
  const source = fs.readFileSync(path.join(__dirname, '../src/java/index.js'), 'utf8');
  const loaded = { exports: {} };
  const generic = new Proxy({}, { get(_target, name) {
    return String(name).startsWith('register') ? () => disposable() : undefined;
  } });
  vm.runInNewContext('(function(require,module,exports){' + source + '\n})', {})(
    name => importsMap.get(name) || generic, loaded, loaded.exports);
  const context = { workspaceState: { get: key => saved.get(key),
    update: async (key, value) => { if (value === undefined) saved.delete(key); else saved.set(key, value); } } };
  const java = loaded.exports.registerJavaFeatures(context, vscode);
  try {
    assert.equal((await java.start()).state, 'running');
    if (failureCause === 'source-only engine fails') {
      assert.deepEqual(imports[0], { gradle: false, maven: false });
      const deadline = Date.now() + 3000;
      while (imports.length < 2 && Date.now() < deadline) await new Promise(done => setTimeout(done, 10));
      assert.deepEqual(imports[1], { gradle: true, maven: true },
        'a failed saved source-only engine must restart the main Java session with imports enabled');
      assert.ok(outputLines.some(line => line.includes('normal Gradle/Maven project import restored')));
      assert.equal(saved.size, 0);
    } else {
      assert.deepEqual(imports, [{ gradle: true, maven: true }],
        'an obsolete saved index must not disable ordinary Gradle/Maven project import');
      assert.ok(outputLines.some(line => line.includes('automatic Gradle/Maven import remains enabled')));
      assert.equal((await java.stopSourceFallback()).status, 'detached');
      assert.deepEqual(imports, [{ gradle: true, maven: true }, { gradle: true, maven: true }]);
    }
    if (failureCause === 'changed Gradle descriptor') fs.writeFileSync(buildFile, buildText);
    await assert.rejects(java.activateSourceFallback(plan), /Fixture shadow JDT startup failed/);
    await new Promise(done => setImmediate(done));
    assert.equal(fallbackStarts, failureCause === 'source-only engine fails' ? 2 : 1);
    assert.deepEqual(imports, [
      { gradle: failureCause !== 'source-only engine fails',
        maven: failureCause !== 'source-only engine fails' },
      { gradle: true, maven: true },
      { gradle: false, maven: false },
      { gradle: true, maven: true }
    ]);
    assert.equal(java.getState().state, 'running');
    assert.equal(java.getSourceFallback(), null);
    assert.equal(saved.size, 0);
    assert.ok(outputLines.some(line => line.includes('normal Gradle/Maven project import restored')));
    if (process.platform === 'win32') {
      failFallbackStart = false;
      assert.equal((await java.activateSourceFallback(plan)).status, 'source-indexed');
      const alias = path.toNamespacedPath(path.join(javaRoot, 'App.java'));
      assert.notEqual(alias, path.join(javaRoot, 'App.java'));
      const document = { uri: uri(alias), languageId: 'java', version: 1, isClosed: false };
      const result = await mainMiddleware.provideDefinition(document,
        { line: 0, character: 20 }, { isCancellationRequested: false }, async () => []);
      assert.equal(result[0].kind, 'source-index-definition');
      assert.equal(fallbackDefinitions, 1,
        'an alias path must reach the physical source index before the main JDT provider');
    }
  } finally { await java.dispose(); }
});
}
