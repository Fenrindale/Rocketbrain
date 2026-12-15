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
const eclipseModel = require('../src/java/eclipse-isolated-model');
const { reviewEclipseWorkspace } = require('../src/java/project-import');

test('an open Eclipse project never reaches the main JDT before review; the shadow restores Ctrl+click', async t => {
  const base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-eclipse-engine-')));
  t.after(() => {
    assert.equal(path.dirname(base), fs.realpathSync.native(os.tmpdir()));
    assert.match(path.basename(base), /^rb-eclipse-engine-/);
    fs.rmSync(base, { recursive: true, force: true });
  });
  const workspace = path.join(base, 'workspace');
  const root = path.join(workspace, 'app');
  const javaRoot = path.join(root, 'src', 'example');
  fs.mkdirSync(javaRoot, { recursive: true });
  const projectFile = path.join(root, '.project');
  const classpathFile = path.join(root, '.classpath');
  fs.writeFileSync(projectFile, '<projectDescription><name>app</name><comment></comment>' +
    '<projects></projects><buildSpec><buildCommand><name>org.eclipse.jdt.core.javabuilder</name>' +
    '<arguments></arguments></buildCommand></buildSpec>' +
    '<natures><nature>org.eclipse.jdt.core.javanature</nature></natures></projectDescription>');
  fs.writeFileSync(classpathFile, '<classpath><classpathentry kind="src" path="src"/>' +
    '<classpathentry kind="con" path="org.eclipse.jdt.launching.JRE_CONTAINER"/>' +
    '<classpathentry kind="output" path="bin"/></classpath>');
  const original = [projectFile, classpathFile].map(file => fs.readFileSync(file));
  const saved = new Map();
  const disposable = () => ({ dispose() {}, refresh() {}, async stop() {},
    async stopSessions() {}, hasActiveSessions: () => false, hasActiveRunsOrTasks: () => false });
  const uri = fsPath => ({ scheme: 'file', fsPath, toString: () => pathToFileURL(fsPath).href });
  let definition, librarySourceRead, mainStarts = 0, shadows = 0, stops = 0, requests = 0;
  const target = [{ uri: uri(path.join(javaRoot, 'Helper.java')) }];
  const vscode = {
    Uri: { file: uri }, StatusBarAlignment: { Left: 1, Right: 2 }, env: {},
    debug: { activeDebugSession: undefined },
    window: { createOutputChannel: () => ({ appendLine() {}, dispose() {} }),
      createStatusBarItem: () => ({ show() {}, hide() {}, dispose() {} }) },
    workspace: { isTrusted: true, workspaceFolders: [{ uri: uri(root), name: 'app', index: 0 }],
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
    languages: { registerDefinitionProvider(_selector, provider) {
      definition = provider.provideDefinition.bind(provider);
      return disposable();
    } }
  };
  const imports = new Map([
    ['node:path', path], ['node:crypto', require('node:crypto')],
    ['node:worker_threads', { Worker: class {} }],
    ['../project-files-vscode', require('../src/project-files-vscode')],
    ['./project-sdks', { createSdkTable: () => ({ list: () => [], update() {} }) }],
    ['./source-root-start', { triggerFiles: async () => [], addTestFolders: async () => {} }],
    ['./local-storage', { resolveJavaStorage: () => ({ globalPath: path.join(base, 'global'),
      workspacePath: path.join(base, 'cache'), hasWorkspaceStorage: false }) }],
    ['../workspace-mode', { isRocketbrainDesktop: () => false }],
    ['./startup', { ...startup, registerJavaAutostart: () => disposable() }],
    ['./project-analysis-core', projectAnalysis],
    ['./definition-feedback', definitionFeedback],
    ['./eclipse-isolated-model', eclipseModel],
    ['./library-source-vscode', { registerLibrarySources(_vscode, options) {
      librarySourceRead = options.readContent;
      return disposable();
    } }],
    ['./spring', { registerSpringFeatures: () => ({ runtime: {}, dispose() {} }) }],
    ['./debug', { registerJavaDebugger: disposable }],
    ['./gradle-source-fallback-client', { createGradleSourceFallbackClient: options => {
      assert.equal(options.record.root, root);
      assert.equal(options.allowLibraryDefinitions, true);
      assert.equal(eclipseModel.validEclipseIsolatedModel(options.record,
        path.join(base, 'global', 'eclipse-isolated'), [root]), true);
      shadows++;
      return { async start() { return { status: 'ready' }; },
        async definition() { requests++; return target; },
        async classFileContents(uri) { return `isolated:${uri.toString()}`; },
        async stop() { stops++; } };
    } }],
    ['vscode-languageclient/node', { LanguageClient: class {
      constructor() { mainStarts++; throw Error('Original Eclipse metadata reached main JDT.'); }
    } }]
  ]);
  const source = fs.readFileSync(path.join(__dirname, '../src/java/index.js'), 'utf8');
  const loaded = { exports: {} };
  const generic = new Proxy({}, { get(_target, name) {
    return String(name).startsWith('register') ? () => disposable() : undefined;
  } });
  vm.runInNewContext('(function(require,module,exports){' + source + '\n})', { process })(
    name => imports.get(name) || generic, loaded, loaded.exports);
  const context = { workspaceState: { get: key => saved.get(key),
    async update(key, value) { if (value === undefined) saved.delete(key); else saved.set(key, value); } },
    globalState: { get: key => saved.get(key),
      async update(key, value) { if (value === undefined) saved.delete(key); else saved.set(key, value); } } };
  const java = loaded.exports.registerJavaFeatures(context, vscode);
  try {
    assert.equal((await java.start()).state, 'eclipse-review-required');
    assert.equal(mainStarts, 0);
    assert.equal(shadows, 0);
    const plain = path.join(base, 'plain');
    fs.mkdirSync(plain);
    vscode.workspace.workspaceFolders.push({ uri: uri(plain), name: 'plain', index: 1 });
    assert.equal((await java.start()).state, 'eclipse-review-required');
    assert.equal(mainStarts, 0, 'a second workspace root cannot bypass Eclipse metadata review');
    vscode.workspace.workspaceFolders.pop();
    const plan = eclipseModel.reviewEclipseIsolatedModel(reviewEclipseWorkspace(workspace), 'app');
    assert.equal((await java.prepareEclipseIsolatedModel(plan, root)).status, 'prepared');
    assert.equal(java.getState().state, 'eclipse-isolated');
    assert.equal(java.getState().ready, true);
    const document = { languageId: 'java', uri: uri(path.join(javaRoot, 'Usage.java')),
      version: 1, isClosed: false };
    assert.equal(await definition(document, { line: 0, character: 0 },
      { isCancellationRequested: false }), target);
    assert.equal(requests, 1);
    const virtualClass = { toString: () => 'jdt://contents/java.base/java.lang/String.java?=Eclipse' };
    assert.equal(await librarySourceRead(virtualClass), `isolated:${virtualClass}`);
    const isolatedChoice = await java.prepareEclipseIsolatedModel(plan, root);
    assert.equal(isolatedChoice.previous.mode, 'isolated');
    await java.restoreEclipseModel(root, isolatedChoice.previous);
    assert.equal(java.getState().state, 'eclipse-isolated');
    const originalChoice = await java.prepareOriginalEclipseModel(root);
    assert.equal(originalChoice.previous.mode, 'isolated');
    assert.equal(java.getState().state, 'stopped');
    await java.restoreEclipseModel(root, originalChoice.previous);
    assert.equal(java.getState().state, 'eclipse-isolated');
    assert.equal(mainStarts, 0);
    assert.equal((await java.restart()).state, 'eclipse-isolated');
    assert.equal(shadows, 5);
    assert.equal(stops, 4);
    assert.equal(mainStarts, 0);
    for (const [index, file] of [projectFile, classpathFile].entries()) {
      assert.deepEqual(fs.readFileSync(file), original[index]);
    }
  } finally { await java.dispose(); }
  const reopened = loaded.exports.registerJavaFeatures(context, vscode);
  try {
    assert.equal((await reopened.start()).state, 'eclipse-isolated');
    assert.equal(shadows, 6);
    assert.equal(mainStarts, 0);
    const document = { languageId: 'java', uri: uri(path.join(javaRoot, 'Usage.java')),
      version: 1, isClosed: false };
    assert.equal(await definition(document, { line: 0, character: 0 },
      { isCancellationRequested: false }), target);
    const record = [...saved.values()].find(value => value?.mode === 'isolated');
    const shadowProject = path.join(record.projectRoot, '.project');
    const declared = pathToFileURL(path.join(root, 'src')).href;
    const outside = pathToFileURL(base).href;
    assert.notEqual(declared, outside);
    const shadowText = fs.readFileSync(shadowProject, 'utf8');
    assert.ok(shadowText.includes(declared));
    fs.writeFileSync(shadowProject, shadowText.replace(declared, outside));
    assert.equal((await reopened.restart()).state, 'eclipse-review-required');
    assert.equal(shadows, 6, 'changed linked resources must stop before another JDT launch');
    assert.equal(mainStarts, 0);
    for (const [index, file] of [projectFile, classpathFile].entries()) {
      assert.deepEqual(fs.readFileSync(file), original[index]);
    }
  } finally { await reopened.dispose(); }
});
