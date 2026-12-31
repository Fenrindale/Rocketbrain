'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const projectAnalysis = require('../src/java/project-analysis-core');
const { applyDesktopExtensionProfile } = require('../desktop/extension-profile.cjs');

test('the desktop status bar shows Java only while something is wrong or going on', async () => {
  const callbacks = { folders: [], opened: [], closed: [], active: [] };
  const commands = new Map();
  const bars = [], engineStates = [], enabled = [true];
  const disposable = () => ({ dispose() {}, refresh() {}, async stop() {},
    async stopSessions() {}, hasActiveSessions: () => false, hasActiveRunsOrTasks: () => false });
  const on = key => callback => { callbacks[key].push(callback); return disposable(); };
  let logs = 0, report, autostart, published = 0, eclipse = {}, bundled; const read = [];
  const output = { appendLine() {}, show() { logs++; }, dispose() {} };
  const vscode = {
    StatusBarAlignment: { Left: 1, Right: 2 }, env: {}, Uri: { file: fsPath => ({ fsPath }) },
    window: {
      activeTextEditor: undefined,
      createOutputChannel: () => output,
      createStatusBarItem() {
        const bar = { visible: false, text: '', show() { this.visible = true; },
          hide() { this.visible = false; }, dispose() {} };
        bars.push(bar);
        return bar;
      },
      onDidChangeActiveTextEditor: on('active')
    },
    workspace: {
      isTrusted: true, workspaceFolders: [], textDocuments: [],
      getConfiguration: () => ({ get(key, fallback) { return key === 'enabled' ? enabled[0] : fallback; } }),
      createFileSystemWatcher: disposable,
      onDidChangeWorkspaceFolders: on('folders'),
      onDidOpenTextDocument: on('opened'),
      onDidCloseTextDocument: on('closed'),
      onDidGrantWorkspaceTrust: disposable,
      onDidChangeConfiguration: disposable
    },
    commands: {
      executeCommand: async (id, key, value) => { if (id === 'setContext' && key === 'rocketbrain.javaEngineState') engineStates.push(value); },
      registerCommand(id, handler) { commands.set(id, handler); return disposable(); }
    }
  };
  const banner = { ...disposable(), refresh() {}, publishBanner() { published++; } };
  const imports = new Map([
    ['node:path', path],
    ['node:worker_threads', { Worker: class {} }],
    ['node:os', require('node:os')], ['../project-model-changes', require('../src/project-model-changes')],
    ...['processor-start', 'processor-failure', 'rename-guard', 'open-file-problems', 'iml-classpath-vscode'].map(name => ['./' + name, require('../src/java/' + name)]),
    ['../project-files-vscode', require('../src/project-files-vscode')],
    ['./local-storage', { resolveJavaStorage: () => ({ globalPath: 'C:\\fixture-global',
      workspacePath: 'C:\\fixture-workspace' }) }],
    ['../workspace-mode', { isRocketbrainDesktop: () => true }],
    ['./desktop-runtime', { desktopJavaHome: () => undefined,
      discoverDesktopJdk: () => undefined, inspectDesktopRuntime: () => ({ problems: [] }) }],
    ['./project-sdks', { createSdkTable: () => ({ list: () => [], update() {} }) }],
    ['./source-root-start', { triggerFiles: async () => [], addTestFolders: async () => {} }],
    ['./project-sdk-banner', { registerProjectSdkBanner: () => banner }],
    ['./spring', { registerSpringFeatures: () => ({ runtime: {}, dispose() {} }) }],
    ['./debug', { registerJavaDebugger: disposable }],
    ['./startup', {
      javaEngineAllowed: (_desktop, mode) => mode === 'intellij',
      registerJavaAutostart: (_vscode, start) => { autostart = start; return { ...disposable(), check() {} }; },
      registerJavaDefinitionStartup: (_vscode, options) => { report = options.onAttempt; return disposable(); },
      createProjectModelRefresh: () => ({ cancelAll() {} }),
      definitionUnavailableReason: () => undefined,
      javaDocumentSelector: []
    }],
    ['./bundled-engine', { bundledEngine: () => bundled }],
    ['./eclipse-isolated-model', { inspectEclipseMetadata: () => eclipse, jdtMetadataKey: () => undefined, validJdtGeneratedMetadata: () => false }],
    ['./project-analysis-core', projectAnalysis],
    ['./definition-feedback', require('../src/java/definition-feedback')],
    ['./local-definition', { registerLocalDefinitionHover: disposable }],
    ['./inheritance-marks-vscode', { registerInheritanceMarks: (_vscode, { mode }) => ({ refresh() { read.push(mode()); }, dispose() {} }) }]
  ]);
  const source = fs.readFileSync(path.join(__dirname, '../src/java/index.js'), 'utf8');
  const loaded = { exports: {} };
  const generic = new Proxy({}, { get(_target, name) {
    return String(name).startsWith('register') ? () => disposable() : undefined;
  } });
  vm.runInNewContext('(function(require,module,exports){' + source + '\n})', { process })(
    name => imports.get(name) || generic, loaded, loaded.exports);
  const java = loaded.exports.registerJavaFeatures({ workspaceState: {} }, vscode);
  const emit = key => callbacks[key].forEach(callback => callback());
  const engineStatus = bars[0];
  const analysisStatus = bars[1];
  try {
    assert.deepEqual([await autostart(), published], [false, 1], 'each automatic start ends with the Project JDK banner of that moment');
    java.setWorkspaceMode('datagrip'); java.setWorkspaceMode('intellij');
    assert.deepEqual(read, ['datagrip', 'intellij'], 'the marks beside the text are read again once the new mode counts here');
    assert.equal(engineStatus.visible, false, 'empty Home has no Java engine status');
    assert.equal(analysisStatus.visible, false);
    assert.equal(commands.has('rocketbrain.java.setup'), false, 'the engine is inside the app: there is no setup');
    commands.get('rocketbrain.java.engineProblem')();
    assert.equal(logs, 1, 'a Java problem opens the log');

    vscode.workspace.workspaceFolders.push({ uri: { fsPath: 'C:\\fixture-project' } });
    emit('folders');
    assert.equal(engineStatus.visible, false, 'an engine that waits for its first Java file is not news');
    report('startup-error');
    assert.equal(engineStatus.visible, true, 'a failure shows');
    assert.equal(engineStatus.text, '$(warning) Java · Definition error');
    assert.equal(engineStatus.command, 'rocketbrain.java.navigationDiagnostics');

    vscode.workspace.workspaceFolders.pop();
    emit('folders');
    assert.equal(engineStatus.visible, false, 'closing the project returns to the clean Home');

    const javaEditor = { document: { languageId: 'java', uri: { scheme: 'file' } } };
    vscode.window.activeTextEditor = javaEditor;
    emit('active');
    assert.equal(engineStatus.visible, true, 'a standalone active Java file shows what went wrong');

    vscode.workspace.textDocuments.push(javaEditor.document);
    vscode.window.activeTextEditor = { document: { languageId: 'sql', uri: { scheme: 'file' } } };
    emit('active');
    assert.equal(engineStatus.visible, false, 'a background Java document does not pollute Home status');
    vscode.window.activeTextEditor = undefined;
    emit('active');
    assert.equal(engineStatus.visible, false);
    report('request');
    vscode.window.activeTextEditor = javaEditor;
    emit('active');
    assert.equal(engineStatus.visible, false, 'a new attempt clears the failure');

    // Java Projects is empty in all of these states, and says why with what the desktop app has left of its texts.
    const stateOf = async change => { change(); await java.start(); return engineStates.at(-1); };
    vscode.workspace.workspaceFolders.push({ uri: { fsPath: 'C:\\fixture-project' } });
    assert.deepEqual([await stateOf(() => { eclipse = { present: true }; }), await stateOf(() => { eclipse = { unsafe: true }; }), await stateOf(() => { eclipse = {}; }), await stateOf(() => { enabled[0] = false; }), await stateOf(() => { vscode.workspace.isTrusted = false; enabled[0] = true; })],
      ['eclipse-review-required', 'eclipse-scan-incomplete', 'setup-required', 'disabled', 'restricted']);
    // Show Java Log of the folder that could not be looked through opens the log, also of a project without an SDK.
    vscode.workspace.isTrusted = true; eclipse = { unsafe: true }; await java.start(); logs = 0; bundled = {}; await commands.get('rocketbrain.java.engineProblem')(); bundled = undefined;
    assert.deepEqual([engineStates.at(-1), logs], ['eclipse-scan-incomplete', 1]);
    const texts = applyDesktopExtensionProfile(require('../package.json')).contributes.viewsWelcome.filter(entry => entry.view === 'rocketbrain.javaProjects');
    const holds = (when, state) => new Function('state', 'return ' + when.replace(/[A-Za-z][\w.-]*/gu, word => `state[${JSON.stringify(word)}]`).replace(/([!=])= state\[("[^"]+")\]/gu, '$1== $2'))(state);
    for (const name of new Set([...engineStates, ...[...source.matchAll(/\bupdate\('([\w-]+)'/gu)].map(([, name]) => name).filter(name => !['running', 'configuration-required'].includes(name))])) {
      const said = texts.filter(({ when }) => holds(when, { 'rocketbrain.javaEngineState': name, isWorkspaceTrusted: name !== 'restricted', workspaceFolderCount: 1 }));
      assert.equal(said.length, 1, `${name}: ${said.map(entry => entry.contents).join(' | ')}`);
      for (const [, id] of said[0].contents.matchAll(/\(command:([^?)]+)/gu)) assert.ok(id.startsWith('workbench.') || id.startsWith('rocketbrain.java.project') || commands.has(id), id);
    }
  } finally { await java.dispose(); }
});
