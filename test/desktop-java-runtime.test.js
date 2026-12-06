'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { desktopJavaHome, discoverDesktopJdk, inspectDesktopRuntime } = require('../src/java/desktop-runtime');
const { registerDesktopJavaSetup } = require('../src/java/desktop-setup-vscode');
const { JDT_VERSION } = require('../src/java/runtime');

const executable = name => name + (process.platform === 'win32' ? '.exe' : '');

function jdk(home, { version = '25.0.5', vendor = 'Eclipse Adoptium', tools = true } = {}) {
  fs.mkdirSync(path.join(home, 'bin'), { recursive: true });
  fs.writeFileSync(path.join(home, 'release'), `JAVA_VERSION="${version}"\nIMPLEMENTOR="${vendor}"\n`);
  for (const name of tools ? ['java', 'javac', 'jar'] : ['java']) fs.writeFileSync(path.join(home, 'bin', executable(name)), 'fixture');
  return fs.realpathSync(home);
}

function fixture(testContext) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rocketbrain-desktop-jdk-'));
  testContext.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}

test('desktop setup accepts a full independent JDK and falls back past obsolete and embedded runtimes', t => {
  const root = fixture(t);
  const old = jdk(path.join(root, 'old'), { version: '21.0.1' });
  const embedded = jdk(path.join(root, 'embedded'), { vendor: 'JetBrains' });
  const jre = jdk(path.join(root, 'jre'), { tools: false });
  const compatible = jdk(path.join(root, 'compatible'));
  assert.throws(() => desktopJavaHome(old), /JDK 25/);
  assert.throws(() => desktopJavaHome(embedded), /independent general-purpose JDK/);
  assert.throws(() => desktopJavaHome(jre), /full JDK/);
  const env = { JDK_HOME: embedded, JAVA_HOME: old, PATH: [path.join(jre, 'bin'), path.join(compatible, 'bin')].join(path.delimiter) };
  assert.deepEqual(discoverDesktopJdk(path.join(root, 'managed'), { env, home: root }), { path: compatible, version: '25.0.5' });
});

test('desktop setup uses validated profile-managed assets while keeping explicit settings authoritative', t => {
  const root = fixture(t);
  const target = path.join(root, 'java-engine');
  const automatic = jdk(path.join(root, 'detected'));
  const explicit = jdk(path.join(root, 'chosen'));
  const server = path.join(target, `jdtls-${JDT_VERSION}`);
  const configuration = process.platform === 'win32' ? 'config_win' :
    (process.platform === 'darwin' ? 'config_mac' : 'config_linux') + (process.arch === 'arm64' ? '_arm' : '');
  fs.mkdirSync(path.join(server, 'plugins'), { recursive: true });
  fs.mkdirSync(path.join(server, configuration), { recursive: true });
  fs.writeFileSync(path.join(server, 'plugins', 'org.eclipse.equinox.launcher_fixture.jar'), 'fixture');
  fs.writeFileSync(path.join(server, configuration, 'config.ini'), 'fixture');
  fs.writeFileSync(path.join(server, '.rocketbrain-install-complete'), 'complete\n');
  const config = new Map();
  const inspect = () => inspectDesktopRuntime(config, target, () => desktopJavaHome(automatic));
  assert.equal(inspect().jdk.path, automatic);
  assert.equal(inspect().serverPath, fs.realpathSync(server));
  assert.deepEqual(inspect().problems, []);
  fs.unlinkSync(path.join(server, '.rocketbrain-install-complete'));
  assert.equal(inspect().serverPath, undefined);
  assert.match(inspect().problems[0], /installation is incomplete/);
  fs.writeFileSync(path.join(target, 'rocketbrain-java-runtime.json'), JSON.stringify({ javaHome: automatic, serverPath: server }));
  assert.equal(inspect().serverPath, fs.realpathSync(server));
  config.set('javaHome', explicit);
  assert.equal(inspect().jdk.path, explicit);
  config.set('serverPath', path.join(target, 'missing'));
  assert.equal(inspect().serverPath, undefined);
  assert.match(inspect().problems[0], /Java language engine/);
  config.set('javaHome', path.join(target, 'missing'));
  assert.equal(inspect().jdk, undefined);
  assert.match(inspect().problems[0], /JDK/);
});

test('desktop JDK discovery ignores an unfinished managed extraction', t => {
  const root = fixture(t);
  const target = path.join(root, 'java-engine');
  const managed = path.join(target, 'temurin-25.0.5');
  const javaHome = jdk(path.join(managed, 'jdk-25.0.5'));
  const options = { env: { PATH: '' }, home: root };
  assert.equal(discoverDesktopJdk(target, options), undefined);
  fs.writeFileSync(path.join(managed, '.rocketbrain-install-complete'), 'complete\n');
  assert.equal(discoverDesktopJdk(target, options).path, javaHome);
});

test('Java Setup opens or imports a project before the Java engine is configured', async () => {
  let receive, state;
  const calls = [];
  const workspace = {
    isTrusted: true,
    getConfiguration: () => ({ get: (_key, fallback) => fallback }),
  };
  const panel = {
    webview: {
      postMessage(message) { state = message; },
      onDidReceiveMessage(listener) {
        receive = listener;
        return { dispose() {} };
      },
    },
    onDidDispose() {},
  };
  const setup = registerDesktopJavaSetup({
    workspace,
    window: { createWebviewPanel: () => panel },
    commands: { executeCommand(...args) { calls.push(args); } },
    ViewColumn: { Active: -1 },
  }, {
    runtime: () => ({ problems: [] }),
    getState: () => ({ state: 'idle' }),
    output: { appendLine: assert.fail },
  });

  setup.open();
  assert.match(panel.webview.html, /data-action="open-project" hidden>Open Project…/);
  assert.match(panel.webview.html, /data-action="import-project" hidden>Import Project…/);
  await receive({ action: 'requestState' });
  assert.equal(state.status, 'Open or import a Java project');
  assert.ok(state.available.includes('open-project'));
  assert.ok(state.available.includes('import-project'));
  await receive({ action: 'import-project' });
  await receive({ action: 'open-project' });

  workspace.workspaceFolders = [{}];
  setup.refresh();
  assert.ok(!state.available.includes('open-project'));
  assert.ok(!state.available.includes('import-project'));
  await receive({ action: 'open-project' });
  await receive({ action: 'import-project' });
  assert.deepEqual(calls, [['rocketbrain.java.importProject'], ['rocketbrain.java.openProject']]);
});

test('automatic Java Setup opens once per workspace and leaves restored editors alone after restart', async () => {
  const saved = new Map();
  const state = values => ({
    get: key => values.get(key),
    async update(key, value) { values.set(key, value); }
  });
  let panels = 0;
  const vscode = {
    workspace: { isTrusted: true, workspaceFolders: [{}], getConfiguration: () => ({ get: (_key, fallback) => fallback }) },
    window: { createWebviewPanel() {
      panels++;
      return { webview: { onDidReceiveMessage: () => ({ dispose() {} }) }, onDidDispose() {}, dispose() {} };
    } },
    ViewColumn: { Active: -1 }
  };
  const options = workspaceState => ({ workspaceState, runtime: () => ({ problems: [] }),
    getState: () => ({ state: 'configuration-required' }), output: { appendLine: assert.fail } });

  const first = registerDesktopJavaSetup(vscode, options(state(saved)));
  assert.equal(await first.openAutomatic(), true);
  assert.equal(panels, 1);
  assert.equal(await first.openAutomatic(), false);
  first.dispose();

  const restarted = registerDesktopJavaSetup(vscode, options(state(saved)));
  assert.equal(await restarted.openAutomatic(), false);
  assert.equal(panels, 1, 'Restart must not replace the restored editor with Java Setup');
  restarted.open();
  assert.equal(panels, 2, 'The user can still open Java Setup manually');
  restarted.dispose();

  const anotherWorkspace = registerDesktopJavaSetup(vscode, options(state(new Map())));
  assert.equal(await anotherWorkspace.openAutomatic(), true);
  assert.equal(panels, 3, 'A new workspace receives its own first setup session');
  anotherWorkspace.dispose();
});

test('configured Java project advertises automatic startup and exposes restart only after startup', async () => {
  let receive, state;
  let engineState = { state: 'stopped' };
  const workspace = { isTrusted: true, workspaceFolders: [{}],
    getConfiguration: () => ({ get: (_key, fallback) => fallback }) };
  const panel = { webview: { postMessage(message) { state = message; },
    onDidReceiveMessage(listener) { receive = listener; return { dispose() {} }; } }, onDidDispose() {} };
  const setup = registerDesktopJavaSetup({ workspace,
    window: { createWebviewPanel: () => panel }, commands: { executeCommand() {} }, ViewColumn: { Active: -1 }
  }, { runtime: () => ({ jdk: { version: '25', path: 'C:\\jdk' }, serverPath: 'C:\\jdtls', problems: [] }),
    getState: () => engineState, canStart: () => true, output: { appendLine: assert.fail } });

  setup.open();
  await receive({ action: 'requestState' });
  assert.equal(state.status, 'Java engine is configured');
  assert.match(state.detail, /starts automatically/);
  assert.equal(state.available.includes('restart'), false);
  assert.deepEqual(state.completedSteps, ['project', 'jdk', 'engine']);
  engineState = { state: 'running', ready: true };
  setup.refresh();
  assert.equal(state.status, 'Java is ready');
  assert.equal(state.available.includes('restart'), true);
  assert.ok(state.completedSteps.includes('ready'));
  engineState = { state: 'running', ready: true, definitionProblem: 'Java project indexing has not finished.' };
  setup.refresh();
  assert.equal(state.problem, 'Java project indexing has not finished.');
});

test('Java Setup can cancel a managed download and offers a retry', async () => {
  let receive, state, installSignal;
  const panel = { webview: { postMessage(message) { state = message; },
    onDidReceiveMessage(listener) { receive = listener; return { dispose() {} }; } }, onDidDispose() {} };
  const setup = registerDesktopJavaSetup({
    workspace: { isTrusted: true, workspaceFolders: [{}], getConfiguration: () => ({ get: (_key, fallback) => fallback }) },
    window: { createWebviewPanel: () => panel }, commands: { executeCommand() {} }, ViewColumn: { Active: -1 }
  }, { runtime: () => ({ problems: [] }), detectJdk: () => undefined,
    getState: () => ({ state: 'configuration-required' }),
    install: (_jdk, progress, signal) => new Promise((_resolve, reject) => {
      installSignal = signal;
      progress('Downloading JDT LS.');
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    }), output: { appendLine: assert.fail } });

  setup.open();
  const pending = receive({ action: 'download' });
  assert.equal(state.status, 'Installing Java Engine');
  assert.ok(state.available.includes('cancel'));
  await receive({ action: 'cancel' });
  await pending;
  assert.equal(installSignal.aborted, true);
  assert.equal(state.available.includes('download'), true);
  assert.match(state.detail, /Java setup stopped/);
  assert.equal(state.problem, '');
});
