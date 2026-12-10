'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { desktopJavaHome, desktopJdkLabel, discoverDesktopJdk, discoverDesktopJdks, inspectDesktopRuntime } = require('../src/java/desktop-runtime');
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
  // Setup SDK lists every compatible JDK once, in the same order.
  const another = jdk(path.join(root, '.jdks', 'temurin-26'), { version: '26.0.1', vendor: 'Eclipse Adoptium' });
  const listed = discoverDesktopJdks(path.join(root, 'managed'), { env: { ...env, JAVA_HOME: compatible }, home: root });
  assert.deepEqual(listed.map(item => item.path), [compatible, another]);
  assert.deepEqual(listed.map(desktopJdkLabel), ['25 Eclipse Temurin 25.0.5', '26 Eclipse Temurin 26.0.1']);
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

test('a missing JDK shows the Project JDK banner instead of opening Java Setup, and Setup SDK sets or installs one', async t => {
  const root = fixture(t);
  const found = jdk(path.join(root, 'temurin'));
  let engine = { problems: [] }, trusted = true, panels = 0;
  const contexts = [], saved = [], installs = [], dialogs = [];
  const vscode = {
    workspace: { get isTrusted() { return trusted; }, workspaceFolders: [{}], getConfiguration: () => ({ get: (_key, fallback) => fallback }) },
    window: {
      createWebviewPanel() { panels++; return { webview: { onDidReceiveMessage: () => ({ dispose() {} }) }, onDidDispose() {}, dispose() {} }; },
      async showOpenDialog(options) { dialogs.push(options); return [{ scheme: 'file', fsPath: found }]; }
    },
    commands: { async executeCommand(id, key, value) { if (id === 'setContext') contexts.push([key, value]); } },
    ViewColumn: { Active: -1 }
  };
  const setup = registerDesktopJavaSetup(vscode, { runtime: () => engine, getState: () => ({ state: 'configuration-required' }),
    canStart: () => true, detectJdk: () => undefined, discoverJdks: () => [desktopJavaHome(found)], describeJdk: desktopJdkLabel,
    downloadLocation: path.join(root, 'java-engine'), output: { appendLine: assert.fail },
    async install(javaHome) { installs.push([javaHome, setup.publishBanner()]); },
    async save(key, value) { saved.push([key, value]); } });
  t.after(() => setup.dispose());
  assert.equal(setup.publishBanner(), 'jdk');
  assert.deepEqual(contexts, [['rocketbrain.java.sdkBanner', 'jdk']]);
  assert.equal(panels, 0, 'Java Setup no longer opens by itself');
  assert.deepEqual(setup.sdkChoices(), { jdks: [{ label: '25 Eclipse Temurin 25.0.5', path: found }],
    download: { version: '25', vendor: 'Eclipse Temurin', location: path.join(root, 'java-engine') } });
  await setup.useJdk(found);
  await setup.addJdkFromDisk();
  assert.deepEqual(saved, [['javaHome', found], ['javaHome', found]]);
  assert.equal(dialogs[0].title, 'Select Home Directory for JDK');
  assert.equal(dialogs[0].canSelectFolders, true);
  // With a JDK and without the language engine, the banner offers the engine.
  engine = { problems: [], jdk: { path: found, version: '25.0.5' } };
  assert.equal(setup.publishBanner(), 'engine');
  await setup.installFromBanner();
  assert.deepEqual(installs, [[found, '']], 'the banner hides while the engine installs, and the JDK is reused');
  assert.equal(setup.publishBanner(), 'engine');
  engine = { ...engine, serverPath: path.join(root, 'jdtls') };
  assert.equal(setup.publishBanner(), '');
  assert.deepEqual(contexts.map(([, value]) => value), ['jdk', 'engine', '', 'engine', '']);
  // An untrusted workspace cannot run Java yet, so it shows nothing.
  engine = { problems: [] }; trusted = false;
  assert.equal(setup.publishBanner(), '');
  await setup.useJdk(found);
  assert.equal(saved.length, 2, 'nothing is saved in an untrusted workspace');
  setup.open();
  assert.equal(panels, 1, 'Java Setup still opens on request');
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
