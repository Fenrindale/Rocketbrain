'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, execFileSync } = require('node:child_process');
const { test } = require('node:test');
const bundledEngine = require('../src/java/bundled-engine');
const { discoverProjectJdks, inspectDesktopRuntime, projectJdk, projectRuntimes } = require('../src/java/desktop-runtime');
const { resolveLaunch, serverSettings } = require('../src/java/runtime');
const { testJavaHome, LAUNCHER_RELEASE } = require('../src/java/testing/provision');
const { gradleWrapper, lombok, notice, parseArgs } = require('../scripts/java-engine-bundle');
const { lombokJar, sha256 } = require('./helpers/lombok-fixture');
const lock = require('../desktop/java-engine.json');

const exe = name => name + (process.platform === 'win32' ? '.exe' : '');

function folder(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'rocketbrain-bundled-engine-')));
  t.after(() => { bundledEngine.useBundledEngine(undefined); fs.rmSync(root, { recursive: true, force: true }); });
  return root;
}

function jdk(home, version, { vendor = 'Eclipse Adoptium', tools = ['java', 'javac', 'jar'] } = {}) {
  fs.mkdirSync(path.join(home, 'bin'), { recursive: true });
  fs.writeFileSync(path.join(home, 'release'), `JAVA_VERSION="${version}"\nIMPLEMENTOR="${vendor}"\n`);
  for (const name of tools) fs.writeFileSync(path.join(home, 'bin', exe(name)), 'fixture');
  return fs.realpathSync(home);
}

function engine(root, change = value => value) {
  const base = path.join(root, 'extension', bundledEngine.FOLDER);
  jdk(path.join(base, 'jdk'), '25.0.5.1');
  fs.mkdirSync(path.join(base, 'jdtls'), { recursive: true });
  fs.mkdirSync(path.join(base, 'java-debug'), { recursive: true });
  fs.writeFileSync(path.join(base, 'java-debug', 'debug.jar'), 'fixture');
  fs.writeFileSync(path.join(base, bundledEngine.MANIFEST), JSON.stringify(change({ schemaVersion: 1,
    jdk: { path: 'jdk', version: '25.0.5.1' }, server: { path: 'jdtls', version: '1.63.0' }, debugger: { path: 'java-debug/debug.jar' },
    testing: { version: '0.9.0', launcherSha256: 'a', ...Object.fromEntries(bundledEngine.TESTING_FILES.map(name => [name, `java-testing/${name}.jar`])) } })));
  return path.join(root, 'extension');
}

const settings = values => ({ get: (key, fallback) => key in values ? values[key] : fallback });
const vscodeWith = values => ({ workspace: { getConfiguration: () => settings(values) } });

test('the engine inside the app is used without any setup', t => {
  const root = folder(t), extension = engine(root), managed = path.join(root, 'java-engine');
  assert.equal(bundledEngine.useBundledEngine(path.join(root, 'plain-extension')), undefined);
  assert.equal(inspectDesktopRuntime(settings({}), managed, () => undefined).jdk, undefined);

  const found = bundledEngine.useBundledEngine(extension);
  const runtime = inspectDesktopRuntime(settings({}), managed, () => assert.fail('no JDK is looked for'));
  assert.deepEqual([runtime.bundled, runtime.jdk, runtime.serverPath, runtime.problems],
    [true, { path: found.javaHome, version: '25.0.5.1' }, found.serverPath, []]);
  assert.equal(runtime.debugBundlePath, found.debugBundlePath);
  assert.equal(path.relative(found.root, found.testing.junitJar), path.join('java-testing', 'junitJar.jar'));
});

test('the paths an earlier version downloaded give way, a hand-picked language server does not', t => {
  const root = folder(t), managed = path.join(root, 'java-engine');
  bundledEngine.useBundledEngine(engine(root));
  const old = jdk(path.join(managed, 'temurin-25', 'jdk'), '25.0.1');
  const earlier = { javaHome: old, serverPath: path.join(managed, 'jdtls-1.63.0'), debugBundlePath: path.join(managed, 'debug.jar') };
  assert.equal(inspectDesktopRuntime(settings(earlier), managed).bundled, true);
  const own = inspectDesktopRuntime(settings({ ...earlier, serverPath: path.join(root, 'my-jdtls') }), managed);
  assert.equal(own.bundled, undefined);
  assert.equal(own.jdk.path, old);
});

test('a record that points outside the engine folder is refused', t => {
  const root = folder(t);
  const extension = engine(root, record => ({ ...record, server: { path: '../elsewhere', version: '1' } }));
  assert.throws(() => bundledEngine.readBundledEngine(extension), /record is invalid/);
  fs.rmSync(path.join(extension, bundledEngine.FOLDER, bundledEngine.MANIFEST));
  assert.equal(bundledEngine.readBundledEngine(extension), undefined);
});

test('tools run on the bundled JDK, project builds on the project JDK', t => {
  const root = folder(t), own = path.join(root, 'jdk-17');
  const { toolJavaHome, projectJavaHome } = bundledEngine;
  assert.equal(toolJavaHome(vscodeWith({ javaHome: own })), own);
  assert.equal(projectJavaHome(vscodeWith({}), '/started'), '/started');
  const { javaHome } = bundledEngine.useBundledEngine(engine(root));
  assert.equal(toolJavaHome(vscodeWith({ javaHome: own }), '/started'), javaHome);
  assert.equal(projectJavaHome(vscodeWith({ javaHome: own }), '/started'), own);
  assert.equal(projectJavaHome(vscodeWith({})), javaHome);
});

test('project JDKs from Java 8 on are found, IDE runtimes and JREs are not', t => {
  const root = folder(t), jdks = path.join(root, '.jdks');
  jdk(path.join(jdks, 'corretto-8'), '1.8.0_402');
  jdk(path.join(jdks, 'temurin-17'), '17.0.12');
  jdk(path.join(jdks, 'jbr-21'), '21.0.4', { vendor: 'JetBrains s.r.o.' });
  jdk(path.join(jdks, 'jre-21'), '21.0.4', { tools: ['java'] });
  const found = discoverProjectJdks(path.join(root, 'none'), { env: { PATH: '' }, home: root });
  assert.deepEqual(found.map(item => item.major).sort((a, b) => a - b), [8, 17]);
  assert.throws(() => projectJdk(root), /JDK 8 or later/);
  assert.throws(() => projectJdk(path.join(jdks, 'jbr-21')), /installed IDE/);
});

test('the language server gets the configured, chosen and found JDKs with one default', t => {
  const root = folder(t);
  const [eight, seventeen, twenty] = [['8', '1.8.0_402'], ['17', '17.0.12'], ['20', '20.0.2']]
    .map(([name, version]) => projectJdk(jdk(path.join(root, name), version)));
  const names = value => value.map(item => [item.name, path.basename(item.path), Boolean(item.default)]);
  assert.deepEqual(names(projectRuntimes({ detected: [twenty, eight] })), [['JavaSE-20', '20', true], ['JavaSE-1.8', '8', false]]);
  assert.deepEqual(names(projectRuntimes({ chosen: seventeen, detected: [twenty] })), [['JavaSE-17', '17', true], ['JavaSE-20', '20', false]]);
  const configured = [{ name: 'JavaSE-17', path: path.join(root, 'own-17'), default: true }];
  assert.deepEqual(names(projectRuntimes({ configured, detected: [seventeen, twenty] })),
    [['JavaSE-17', 'own-17', true], ['JavaSE-20', '20', false]]);
  assert.deepEqual(names(projectRuntimes({ configured, chosen: twenty })), [['JavaSE-17', 'own-17', false], ['JavaSE-20', '20', true]]);
  assert.deepEqual(configured[0].default, true, 'the stored setting is not changed');
  assert.deepEqual(projectRuntimes({}), []);
  assert.deepEqual(serverSettings(projectRuntimes({ detected: [twenty, eight] })).java.configuration.runtimes.map(item => item.default), [true, false]);
});

test('tests run on the project JDK, or on the bundled one where the project is older than the runner', t => {
  const root = folder(t);
  const tools = { javaHome: path.join(root, 'tools'), version: '25.0.5.1' };
  const seventeen = jdk(path.join(root, '17'), '17.0.12', { tools: ['java'] });
  assert.deepEqual([testJavaHome(seventeen, tools).javaHome, testJavaHome(seventeen, tools).jdkNotice], [seventeen, undefined]);
  const older = testJavaHome(jdk(path.join(root, '8'), '1.8.0_402'), tools);
  assert.equal(older.javaHome, tools.javaHome);
  assert.match(older.jdkNotice, /uses JDK 1\.8\.0_402.*run on JDK 25\.0\.5\.1/);
  assert.throws(() => testJavaHome(path.join(root, '8')), new RegExp(`JDK ${LAUNCHER_RELEASE} or newer`));
});

test('new Gradle projects get the wrapper of the engine folder, and an older folder has none', t => {
  const root = folder(t), extension = engine(root, record => ({ ...record, gradleWrapper: { path: 'gradle-wrapper', version: '9.9.4' } }));
  assert.equal(bundledEngine.readBundledEngine(extension).gradleWrapper, undefined);
  const wrapper = path.join(extension, bundledEngine.FOLDER, 'gradle-wrapper'); fs.mkdirSync(wrapper);
  for (const name of ['gradlew', 'gradlew.bat', 'gradle-wrapper.jar']) fs.writeFileSync(path.join(wrapper, name), 'fixture');
  assert.equal(bundledEngine.readBundledEngine(extension).gradleWrapper, wrapper);
  assert.equal(bundledEngine.readBundledEngine(engine(folder(t))).gradleWrapper, undefined);
  const outside = engine(folder(t), record => ({ ...record, gradleWrapper: { path: '../wrapper' } }));
  assert.throws(() => bundledEngine.readBundledEngine(outside), /record is invalid/);
});

test('the Gradle wrapper is pinned, and its batch file gets Windows line ends', async t => {
  assert.deepEqual(lock.gradleWrapper.files.map(file => file.name), ['gradlew', 'gradlew.bat', 'gradle-wrapper.jar', 'LICENSE']);
  for (const file of lock.gradleWrapper.files) {
    assert.match(file.sha256, /^[0-9a-f]{64}$/u);
    assert.ok(file.url.startsWith(`https://raw.githubusercontent.com/gradle/gradle/v${lock.gradleWrapper.version}/`), file.url);
  }
  // Files already in the cache with the pinned SHA-256 are not downloaded again: here they are made to match by a stand-in lock.
  const root = folder(t), cache = path.join(root, 'cache'), kept = path.join(cache, `gradle-wrapper-${lock.gradleWrapper.version}`), out = path.join(root, 'out');
  fs.mkdirSync(kept, { recursive: true });
  const texts = { gradlew: '#!/bin/sh\necho run\n', 'gradlew.bat': '@rem start\r\n@echo off\ngoto end\n:end\n', 'gradle-wrapper.jar': 'PK fixture', LICENSE: 'Apache License\n' };
  const saved = lock.gradleWrapper.files;
  lock.gradleWrapper.files = saved.map(file => { fs.writeFileSync(path.join(kept, file.name), texts[file.name]);
    return { ...file, sha256: require('node:crypto').createHash('sha256').update(texts[file.name]).digest('hex') }; });
  t.after(() => { lock.gradleWrapper.files = saved; });
  await gradleWrapper(cache, out, () => undefined);
  assert.equal(fs.readFileSync(path.join(out, 'gradlew.bat'), 'utf8'), '@rem start\r\n@echo off\r\ngoto end\r\n:end\r\n');
  assert.equal(fs.readFileSync(path.join(out, 'gradlew'), 'utf8'), texts.gradlew);
  assert.equal(fs.readFileSync(path.join(out, 'gradle-wrapper.jar'), 'utf8'), texts['gradle-wrapper.jar']);
});

test('an engine folder names its Lombok only when the jar is there', t => {
  const file = 'lombok/lombok-1.18.90.jar', sum = 'a'.repeat(64), read = record => {
    const extension = engine(folder(t), before => ({ ...before, lombok: record })), place = path.join(extension, bundledEngine.FOLDER, 'lombok');
    fs.mkdirSync(place); fs.writeFileSync(path.join(place, 'lombok-1.18.90.jar'), 'fixture'); return bundledEngine.readBundledEngine(extension);
  };
  const found = read({ path: file, version: '1.18.90', sha256: sum }); assert.deepEqual({ ...found.lombok }, { path: path.join(found.root, 'lombok', 'lombok-1.18.90.jar'), version: '1.18.90', sha256: sum });
  for (const record of [undefined, { path: 'lombok/none.jar', version: '1', sha256: sum }, { path: file, version: '1.18.90', sha256: 'x' }]) { const other = read(record); assert.ok(other.javaHome); assert.equal(other.lombok, undefined); }
  assert.throws(() => read({ path: '../lombok.jar', version: '1', sha256: sum }), /record is invalid/u);
});

test('the inspections get the Lombok of the engine folder or the jar of the settings, and none when it is off', t => {
  const { inspectorEngine } = require('../src/inspections/java-inspector'), sum = 'a'.repeat(64), storage = path.join(os.tmpdir(), 'rb-none'), ask = values => inspectorEngine(vscodeWith(values), storage);
  bundledEngine.useBundledEngine(undefined); assert.equal(ask({}), undefined);
  const extension = engine(folder(t), before => ({ ...before, lombok: { path: 'lombok/lombok-1.18.90.jar', version: '1.18.90', sha256: sum } })), jar = path.join(extension, bundledEngine.FOLDER, 'lombok', 'lombok-1.18.90.jar');
  fs.mkdirSync(path.dirname(jar)); fs.writeFileSync(jar, 'fixture'); const found = bundledEngine.useBundledEngine(extension), places = [path.join(os.homedir(), '.rocketbrain-desktop'), storage];
  const usual = ask({}); assert.equal(usual.javaHome, found.javaHome); assert.deepEqual({ ...usual.lombok, bundled: { ...usual.lombok.bundled } }, { override: undefined, bundled: { path: jar, version: '1.18.90', sha256: sum }, places });
  assert.equal(ask({ 'annotationProcessing.lombokJar': 'D:\\mine.jar' }).lombok.override, 'D:\\mine.jar'); assert.equal('lombok' in ask({ 'annotationProcessing.lombok': 'off' }), false);
});

test('the lock names the Lombok that the installer carries', () => {
  assert.deepEqual(lock.lombok, { name: 'Project Lombok', version: '1.18.48', url: 'https://repo1.maven.org/maven2/org/projectlombok/lombok/1.18.48/lombok-1.18.48.jar',
    sha256: '85477a4655ebb2c074a9099cfb749be454449fee564d4282610df1b85f7c508b', license: 'MIT' });
});

test('Lombok comes into the folder with its license and its line in the notices, when the lock names it', async t => {
  const root = folder(t), cache = path.join(root, 'cache'), out = path.join(root, 'lombok'), saved = lock.lombok, bytes = lombokJar('1.18.90'); fs.mkdirSync(cache);
  t.after(() => { if (saved) lock.lombok = saved; else delete lock.lombok; });
  const write = () => notice({ debuggerSource: { upstream: {} }, testing: { artifacts: [] } });
  delete lock.lombok; assert.doesNotMatch(write(), /Lombok/u);
  // The jar in the cache matches the stand-in lock, so nothing is downloaded.
  lock.lombok = { name: 'Project Lombok', version: '1.18.90', url: 'https://repo.example.invalid/lombok-1.18.90.jar', sha256: sha256(bytes), license: 'MIT' };
  fs.writeFileSync(path.join(cache, 'lombok-1.18.90.jar'), bytes);
  assert.equal(await lombok(cache, out, () => {}), path.join(out, 'lombok-1.18.90.jar'));
  assert.deepEqual(fs.readdirSync(out).sort(), ['LICENSE', 'lombok-1.18.90.jar']); assert.equal(sha256(fs.readFileSync(path.join(out, 'lombok-1.18.90.jar'))), lock.lombok.sha256);
  assert.match(write(), /Project Lombok 1\.18\.90: MIT\. The license text is lombok\/LICENSE\./u);
  const other = lombokJar('1.18.80'); fs.writeFileSync(path.join(cache, 'lombok-1.18.90.jar'), other); lock.lombok.sha256 = sha256(other);
  await assert.rejects(lombok(cache, out, () => {}), /is not Lombok 1\.18\.90/u);
});

test('the bundle script takes a new folder named java-engine', () => {
  const at = name => path.resolve(os.tmpdir(), name);
  assert.deepEqual(parseArgs(['--output', at('java-engine'), '--cache', at('cache')]), { output: at('java-engine'), cache: at('cache') });
  assert.throws(() => parseArgs(['--output', at('other'), '--cache', at('cache')]), /named java-engine/);
  assert.throws(() => parseArgs(['--output', 'java-engine', '--cache', at('cache')]), /Usage/);
});

// The checks below need the real folder. CI builds it, names its parent here and has older JDKs at hand.
const host = process.env.ROCKETBRAIN_JAVA_ENGINE_HOST;
const real = { skip: host ? false : 'set ROCKETBRAIN_JAVA_ENGINE_HOST to the folder that holds java-engine', timeout: 180000 };

test('the folder holds the inspections and the layout compiled for its engine and these sources', real, async t => {
  const { INSPECTOR_FOLDER, prepareInspector } = require('../src/inspections/java-inspector'), { LAYOUT_FOLDER, prepareLayout } = require('../src/java/java-layout'), found = bundledEngine.readBundledEngine(path.resolve(host)), own = folder(t);
  for (const [prepare, name, main] of [[prepareInspector, INSPECTOR_FOLDER, 'Inspector.class'], [prepareLayout, LAYOUT_FOLDER, 'JavaLayout.class']]) {
    const classes = (await prepare(found, own)).at(-1); assert.equal(path.dirname(classes), path.join(found.root, name)); assert.ok(fs.existsSync(path.join(classes, main)));
  }
  assert.deepEqual(fs.readdirSync(own), [], 'nothing is compiled a second time');
});

test('the language server in the folder starts and answers', real, async t => {
  const root = folder(t), found = bundledEngine.readBundledEngine(path.resolve(host));
  const launch = resolveLaunch({ javaHome: found.javaHome, serverPath: found.serverPath, debugBundlePath: found.debugBundlePath, storagePath: root });
  const child = spawn(launch.command, launch.args, launch.options);
  const closed = new Promise(resolve => child.once('close', resolve));
  const answer = new Promise((resolve, reject) => {
    let text = '', errors = '';
    child.stderr.on('data', data => { errors += data; });
    child.stdout.on('data', data => {
      text += data;
      if (/"id":1,"result":\{"capabilities":/.test(text)) resolve(text);
    });
    child.once('exit', code => reject(Error(`The language server ended (${code}). ${errors}`)));
  });
  const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { processId: process.pid, rootUri: null, capabilities: {},
    initializationOptions: { bundles: launch.bundles, settings: serverSettings() } } });
  child.stdin.write(`Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`);
  // The folder can only be removed once the server is gone.
  try { assert.match(await answer, /definitionProvider/); }
  finally { child.kill(); await closed; }
});

for (const [variable, major] of [['JAVA_HOME_17_X64', 17], ['JAVA_HOME_21_X64', 21], ['JAVA_HOME_11_X64', 11]]) {
  const own = process.env[variable];
  test(`a JUnit test of a Java ${major} project runs on ${major < LAUNCHER_RELEASE ? 'the bundled JDK' : 'its own JDK'}`,
    { ...real, skip: real.skip || (own ? false : `${variable} is not set`) }, async t => {
      const root = folder(t), found = bundledEngine.readBundledEngine(path.resolve(host));
      const source = path.join(root, 'SampleTest.java'), classes = path.join(root, 'classes');
      fs.writeFileSync(source, `import org.junit.jupiter.api.Test; import static org.junit.jupiter.api.Assertions.*;
class SampleTest { @Test void adds() { System.out.println("ran on " + System.getProperty("java.specification.version")); assertEquals(4, 2 + 2); }
  @Test void fails() { fail("expected"); } }`);
      fs.mkdirSync(classes);
      // JUnit 6 itself is Java 17, so the bundled compiler builds the sample for a Java 11 project.
      execFileSync(path.join(found.javaHome, 'bin', exe('javac')), ['--release', String(Math.max(major, 17)), '-cp', found.testing.junitJar, '-d', classes, source]);
      const { runTests } = require('../src/java/testing');
      let output = '';
      const result = await runTests({ workspace: root, javaHome: own, toolsJavaHome: found.javaHome, runtime: found.testing,
        classPath: [classes], testClassPaths: [classes], outputRoot: path.join(root, 'runs') }, { onOutput: text => { output += text; }, coverage: false });
      assert.equal(result.state, 'completed', output);
      assert.match(output, new RegExp(`ran on ${major < LAUNCHER_RELEASE ? 25 : major}`));
      assert.equal(/needs Java 17 or later/.test(output), major < LAUNCHER_RELEASE);
      assert.deepEqual([result.summary.testsSucceeded, result.summary.testsFailed], [1, 1], JSON.stringify(result.summary));
    });
}
