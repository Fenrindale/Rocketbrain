'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const projectAnalysis = require('../src/java/project-analysis-core');

test('empty desktop Home hides Java status and restores it for a project or active Java editor', async () => {
  const callbacks = { folders: [], opened: [], closed: [], active: [] };
  const commands = new Map();
  const bars = [];
  const disposable = () => ({ dispose() {}, refresh() {}, async stop() {},
    async stopSessions() {}, hasActiveSessions: () => false, hasActiveRunsOrTasks: () => false });
  const on = key => callback => { callbacks[key].push(callback); return disposable(); };
  const output = { appendLine() {}, dispose() {} };
  const vscode = {
    StatusBarAlignment: { Left: 1, Right: 2 }, env: {},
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
      getConfiguration: () => ({ get(_key, fallback) { return fallback; } }),
      createFileSystemWatcher: disposable,
      onDidChangeWorkspaceFolders: on('folders'),
      onDidOpenTextDocument: on('opened'),
      onDidCloseTextDocument: on('closed'),
      onDidGrantWorkspaceTrust: disposable,
      onDidChangeConfiguration: disposable
    },
    commands: {
      executeCommand: async () => {},
      registerCommand(id, handler) { commands.set(id, handler); return disposable(); }
    }
  };
  const setup = { ...disposable(), openCalls: 0, open() { this.openCalls++; },
    refresh() {}, publishBanner() {} };
  const imports = new Map([
    ['node:path', path],
    ['node:worker_threads', { Worker: class {} }],
    ['./local-storage', { resolveJavaStorage: () => ({ globalPath: 'C:\\fixture-global',
      workspacePath: 'C:\\fixture-workspace' }) }],
    ['../workspace-mode', { isRocketbrainDesktop: () => true }],
    ['./desktop-runtime', { desktopJavaHome: () => undefined,
      discoverDesktopJdk: () => undefined, inspectDesktopRuntime: () => ({}) }],
    ['./desktop-setup-vscode', { registerDesktopJavaSetup: () => setup }],
    ['./spring', { registerSpringFeatures: () => ({ runtime: {}, dispose() {} }) }],
    ['./debug', { registerJavaDebugger: disposable }],
    ['./startup', {
      javaEngineAllowed: (_desktop, mode) => mode === 'intellij',
      registerJavaAutostart: () => ({ ...disposable(), check() {} }),
      registerJavaDefinitionStartup: disposable,
      createProjectModelRefresh: () => ({ cancelAll() {} }),
      definitionUnavailableReason: () => undefined,
      javaDocumentSelector: []
    }],
    ['./project-analysis-core', projectAnalysis],
    ['./local-definition', { registerLocalDefinitionHover: disposable }]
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
    java.setWorkspaceMode('intellij');
    assert.equal(engineStatus.visible, false, 'empty Home has no Java engine status');
    assert.equal(analysisStatus.visible, false);
    assert.equal(typeof commands.get('rocketbrain.java.setup'), 'function');
    commands.get('rocketbrain.java.setup')();
    assert.equal(setup.openCalls, 1, 'Java Setup remains available without a status bar entry');

    vscode.workspace.workspaceFolders.push({ uri: { fsPath: 'C:\\fixture-project' } });
    emit('folders');
    assert.equal(engineStatus.visible, true, 'opening a project restores Java engine status');
    assert.match(engineStatus.text, /Rocketbrain Java.*stopped/);

    vscode.workspace.workspaceFolders.pop();
    emit('folders');
    assert.equal(engineStatus.visible, false, 'closing the project returns to the clean Home');

    const javaEditor = { document: { languageId: 'java', uri: { scheme: 'file' } } };
    vscode.window.activeTextEditor = javaEditor;
    emit('active');
    assert.equal(engineStatus.visible, true, 'a standalone active Java file shows engine status');

    vscode.workspace.textDocuments.push(javaEditor.document);
    vscode.window.activeTextEditor = { document: { languageId: 'sql', uri: { scheme: 'file' } } };
    emit('active');
    assert.equal(engineStatus.visible, false, 'a background Java document does not pollute Home status');

    vscode.window.activeTextEditor = javaEditor;
    emit('active');
    assert.equal(engineStatus.visible, true);
    vscode.window.activeTextEditor = undefined;
    emit('active');
    assert.equal(engineStatus.visible, false, 'leaving the Java editor hides the status again');
  } finally { await java.dispose(); }
});
