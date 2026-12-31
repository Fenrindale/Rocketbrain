'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { desktopJavaHome, desktopJdkLabel, discoverDesktopJdk, discoverDesktopJdks, inspectDesktopRuntime } = require('../src/java/desktop-runtime');
const { registerProjectSdkBanner } = require('../src/java/project-sdk-banner');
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

test('a project without a JDK shows the Project JDK banner, and Setup SDK chooses, adds or downloads one', async t => {
  const root = fixture(t), found = jdk(path.join(root, 'temurin'));
  let has = false, trusted = true;
  const contexts = [], saved = [], installs = [], dialogs = [];
  const vscode = {
    workspace: { get isTrusted() { return trusted; }, workspaceFolders: [{}], getConfiguration: () => ({ get: (_key, fallback) => fallback }) },
    window: { async showOpenDialog(options) { dialogs.push(options); return [{ scheme: 'file', fsPath: found }]; } },
    commands: { async executeCommand(id, key, value) { if (id === 'setContext') contexts.push([key, value]); } }
  };
  const banner = registerProjectSdkBanner(vscode, { hasProjectJdk: () => has, discoverJdks: () => [desktopJavaHome(found)], describeJdk: desktopJdkLabel,
    output: { appendLine: assert.fail },
    async install(choice) { installs.push([choice, contexts.at(-1)[1]]); if (!choice) return undefined; has = true; return found; }, async save(home) { saved.push(home); } });
  t.after(() => banner.dispose());
  assert.equal(banner.publishBanner(), 'jdk');
  assert.deepEqual(contexts, [['rocketbrain.java.sdkBanner', 'jdk']]);
  assert.deepEqual(banner.sdkChoices(), { jdks: [{ label: '25 Eclipse Temurin 25.0.5', path: found }] });
  await banner.useJdk(found);
  await banner.addJdkFromDisk();
  assert.deepEqual(saved, [found, found]);
  assert.equal(dialogs[0].title, 'Select Home Directory for JDK');
  assert.equal(dialogs[0].canSelectFolders, true);
  await assert.rejects(banner.useJdk(''), /Choose a JDK/);
  assert.equal(banner.publishBanner(), 'jdk', 'a refused choice leaves the banner');
  await banner.install(); assert.equal(saved.length, 2, 'a cancelled download changes nothing'); assert.equal(banner.publishBanner(), 'jdk');
  await banner.install({ id: 'one', folder: 'x' });
  assert.deepEqual(installs, [[undefined, ''], [{ id: 'one', folder: 'x' }, '']], 'the banner hides while the JDK downloads'); assert.deepEqual(saved.splice(2), [found], 'the project uses the new JDK');
  assert.equal(banner.publishBanner(), '');
  // An untrusted workspace cannot run Java yet, so it shows nothing.
  has = false; trusted = false;
  assert.equal(banner.publishBanner(), '');
  await banner.useJdk(found);
  assert.equal(saved.length, 2, 'nothing is saved in an untrusted workspace');
});
