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

const projectXml = '<projectDescription><name>fixture</name><buildSpec>' +
  '<buildCommand><name>org.eclipse.jdt.core.javabuilder</name></buildCommand>' +
  '<buildCommand><name>org.eclipse.m2e.core.maven2Builder</name></buildCommand>' +
  '</buildSpec><natures><nature>org.eclipse.jdt.core.javanature</nature>' +
  '<nature>org.eclipse.m2e.core.maven2Nature</nature></natures></projectDescription>';
const classpathXml = '<classpath><classpathentry kind="src" path="src/main/java">' +
  '<attributes><attribute name="maven.pomderived" value="true"/></attributes>' +
  '</classpathentry></classpath>';

test('Desktop Java reopens its own JDT-generated Maven metadata but reviews an existing Eclipse project', async t => {
  const base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-jdt-engine-')));
  t.after(() => {
    assert.equal(path.dirname(base), fs.realpathSync.native(os.tmpdir()));
    assert.match(path.basename(base), /^rb-jdt-engine-/);
    fs.rmSync(base, { recursive: true, force: true });
  });
  const root = path.join(base, 'maven');
  fs.mkdirSync(path.join(root, 'src', 'main', 'java'), { recursive: true });
  fs.writeFileSync(path.join(root, 'pom.xml'), '<project/>');
  function fakeJdk(major) {
    const home = path.join(base, 'jdk-' + major);
    fs.mkdirSync(path.join(home, 'bin'), { recursive: true });
    fs.writeFileSync(path.join(home, 'bin', process.platform === 'win32' ? 'java.exe' : 'java'), '');
    fs.writeFileSync(path.join(home, 'release'), 'JAVA_VERSION="' + major + '.0.1"\n');
    return home;
  }
  const engineHome = fakeJdk(25), projectHome = fakeJdk(21);
  const configValues = new Map(), launchOptions = [];
  let pomCreated;
  const saved = new Map();
  const uri = fsPath => ({ scheme: 'file', fsPath, toString: () => pathToFileURL(fsPath).href });
  const disposable = () => ({ dispose() {}, refresh() {}, check() {}, async stop() {},
    async stopSessions() {}, hasActiveSessions: () => false, hasActiveRunsOrTasks: () => false });
  let launches = 0, validationCalls = 0, metadataChanged, suppressReadyForRoot, unsafeRoot,
    engineStatus,
    unsafeWithMarkerRoot;
  const vscode = {
    Uri: { file: uri }, StatusBarAlignment: { Left: 1, Right: 2 }, env: {},
    debug: { activeDebugSession: undefined },
    window: { createOutputChannel: () => ({ appendLine() {}, dispose() {} }),
      createStatusBarItem(_alignment, priority) {
        const item = { show() {}, hide() {}, dispose() {} };
        if (priority === 29) engineStatus = item;
        return item;
      } },
    workspace: { isTrusted: true, workspaceFolders: [{ uri: uri(root), name: 'maven', index: 0 }],
      textDocuments: [], getConfiguration: () => ({ get(key, fallback) { return configValues.get(key) ?? fallback; } }),
      createFileSystemWatcher: pattern => pattern.includes('.settings')
        ? { ...disposable(), onDidChange(listener) { metadataChanged = listener; return disposable(); } }
        : { ...disposable(), onDidCreate(listener) { pomCreated = listener; return disposable(); } }, onDidChangeWorkspaceFolders: disposable,
      onDidOpenTextDocument: disposable, onDidGrantWorkspaceTrust: disposable,
      onDidChangeConfiguration: disposable, onDidCloseTextDocument: disposable },
    commands: { executeCommand: async () => {}, registerCommand: disposable },
    languages: { registerDefinitionProvider: disposable }
  };
  class LanguageClient {
    constructor() { launches++; this.notifications = new Map(); }
    getFeature() { return { getProvider: () => ({ provideDefinition: async () => [] }) }; }
    onNotification(name, callback) { this.notifications.set(name, callback); }
    async start() {
      if (launches === 1) {
        fs.writeFileSync(path.join(root, '.project'), projectXml);
        fs.writeFileSync(path.join(root, '.classpath'), classpathXml);
      }
      if (vscode.workspace.workspaceFolders[0].uri.fsPath !== suppressReadyForRoot) {
        this.notifications.get('language/status')?.({ type: 'ServiceReady', message: 'ready' });
      }
    }
    async sendNotification() {}
    async stop() {}
    isRunning() { return true; }
  }
  const imports = new Map([
    ['node:path', path], ['node:fs', fs], ['node:crypto', require('node:crypto')],
    ['node:worker_threads', { Worker: class {} }],
    ['node:os', require('node:os')], ['../project-model-changes', require('../src/project-model-changes')],
    ...['processor-start', 'processor-failure', 'rename-guard', 'open-file-problems', 'iml-classpath-vscode'].map(name => ['./' + name, require('../src/java/' + name)]),
    ['../project-files-vscode', require('../src/project-files-vscode')],
    ['./local-storage', { resolveJavaStorage: () => ({ globalPath: path.join(base, 'global'),
      workspacePath: path.join(base, 'cache'), hasWorkspaceStorage: false }) }],
    ['./runtime', { resolveLaunch(options) {
      launchOptions.push(options);
      return { command: 'java', args: [], options: {}, bundles: [],
        serverPath: 'C:\\fixture-jdt', javaHome: options.javaHome, identity: 'fixture', data: 'fixture',
        annotationProcessing: { gradle: false } };
    }, serverSettings: () => ({ java: { compile: {},
      import: { gradle: { enabled: true }, maven: { enabled: true } } } }) }],
    ['./desktop-runtime', { inspectDesktopRuntime: () => ({ jdk: { path: engineHome },
      serverPath: 'C:\\fixture-jdt', debugBundlePath: '', problems: [] }),
      discoverDesktopJdk: () => ({ path: 'C:\\fixture-jdk' }), updateManagedDebugger: async () => '' }],
    ['./project-sdks', { createSdkTable: () => ({ list: () => [], update() {} }) }],
    ['./source-root-start', { triggerFiles: async () => [], addTestFolders: async () => {} }],
    ['./project-sdk-banner', { registerProjectSdkBanner: () => ({ ...disposable(), refresh() {}, publishBanner() {} }) }],
    ['../workspace-mode', { isRocketbrainDesktop: () => true }],
    ['./startup', { ...startup, registerJavaAutostart: () => disposable() }],
    ['./bundled-engine', { bundledEngine: () => undefined }],
    ['./auto-import', require('../src/java/auto-import')],
    ['./auto-import-vscode', { excludedNames: () => [], registerAutoImport: disposable }],
    ['./project-analysis-core', projectAnalysis],
    ['./workbench-model', require('../src/java/workbench-model')],
    ['./definition-feedback', definitionFeedback],
    ['./eclipse-isolated-model', { ...eclipseModel, validJdtGeneratedMetadata(...args) {
      validationCalls++;
      return eclipseModel.validJdtGeneratedMetadata(...args);
    }, inspectEclipseMetadata(roots) {
      return roots[0] === unsafeRoot || roots[0] === unsafeWithMarkerRoot
        ? { present: roots[0] === unsafeWithMarkerRoot, projectFiles: 1,
          incomplete: true, unsafe: true, reason: 'Directory scan could not finish' }
        : eclipseModel.inspectEclipseMetadata(roots);
    } }],
    ['./spring', { registerSpringFeatures: () => ({ runtime: {}, dispose() {} }) }],
    ['./debug', { registerJavaDebugger: disposable }],
    ['./gradle-runtime-compat', { resolveGradleImportJdk: () => ({
      javaHome: 'C:\\fixture-jdk', selectedAutomatically: false }) }],
    ['./maven-importer-runtime', require('../src/java/maven-importer-runtime')],
    ['./maven-import-settings', require('../src/java/maven-import-settings')],
    ['./null-checks', { resolveNullChecks: () => ({ profile: 'off', enabled: false }), nullCheckUpdates: () => [] }],
    ['./engine-client', require('../src/java/engine-client')],
    ['vscode-languageclient/node', { LanguageClient, ErrorAction: { Continue: 1 },
      CloseAction: { DoNotRestart: 1 }, RevealOutputChannelOn: { Never: 4 } }]
  ]);
  const source = fs.readFileSync(path.join(__dirname, '../src/java/index.js'), 'utf8');
  const loaded = { exports: {} };
  const generic = new Proxy({}, { get(_target, name) {
    return String(name).startsWith('register') ? () => disposable() : undefined;
  } });
  vm.runInNewContext('(function(require,module,exports){' + source + '\n})', { process, setTimeout })(
    name => imports.get(name) || generic, loaded, loaded.exports);
  const context = { workspaceState: { get: key => saved.get(key),
    async update(key, value) { saved.set(key, value); } },
  globalState: { get: key => saved.get(key), async update(key, value) { saved.set(key, value); } } };
  const first = loaded.exports.registerJavaFeatures(context, vscode);
  first.setWorkspaceMode('intellij');
  try {
    assert.equal((await first.start()).state, 'running');
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(launches, 1);
    const stored = saved.get(eclipseModel.jdtMetadataKey([root]));
    assert.equal(eclipseModel.validJdtGeneratedMetadata(stored, [root], true), true);
    assert.deepEqual([...first.generatedMetadataForDirectory(root)].sort(), ['.classpath', '.project']);
  } finally { await first.dispose(); }
  const reopened = loaded.exports.registerJavaFeatures(context, vscode);
  reopened.setWorkspaceMode('intellij');
  try {
    assert.equal((await reopened.start()).state, 'running');
    assert.equal(launches, 2);
    assert.equal(engineStatus.command, 'rocketbrain.java.engineProblem');
    assert.deepEqual([...reopened.generatedMetadataForDirectory(root)].sort(), ['.classpath', '.project']);
  } finally { await reopened.dispose(); }
  const foreign = path.join(base, 'external-eclipse');
  fs.mkdirSync(foreign);
  fs.writeFileSync(path.join(foreign, '.project'), projectXml);
  fs.writeFileSync(path.join(foreign, '.classpath'), classpathXml);
  vscode.workspace.workspaceFolders = [{ uri: uri(foreign), name: 'external-eclipse', index: 0 }];
  const external = loaded.exports.registerJavaFeatures(context, vscode);
  external.setWorkspaceMode('intellij');
  try {
    assert.equal((await external.start()).state, 'eclipse-review-required');
    assert.equal(launches, 2, 'pre-existing Eclipse metadata must not start the main JDT');
    assert.equal(engineStatus.command.command, 'rocketbrain.java.projectFromExistingSources');
    assert.equal(engineStatus.command.arguments[0].uri.fsPath, foreign);
    vscode.workspace.workspaceFolders.push({ uri: uri(root), name: 'maven', index: 1 });
    assert.equal((await external.start()).state, 'eclipse-review-required');
    assert.equal(engineStatus.command, 'rocketbrain.java.projectFromExistingSources',
      'multiple workspace roots must ask which project to review');
    vscode.workspace.workspaceFolders.pop();
    assert.deepEqual([...external.generatedMetadataForDirectory(foreign)], []);
  } finally { await external.dispose(); }
  const late = path.join(base, 'late-maven');
  fs.mkdirSync(late);
  fs.writeFileSync(path.join(late, 'pom.xml'), '<project/>');
  vscode.workspace.workspaceFolders = [{ uri: uri(late), name: 'late-maven', index: 0 }];
  const lateFirst = loaded.exports.registerJavaFeatures(context, vscode);
  lateFirst.setWorkspaceMode('intellij');
  assert.equal((await lateFirst.start()).state, 'running');
  assert.equal(launches, 3);
  fs.writeFileSync(path.join(late, '.project'), projectXml);
  fs.writeFileSync(path.join(late, '.classpath'), classpathXml);
  await lateFirst.dispose();
  assert.equal(eclipseModel.validJdtGeneratedMetadata(
    saved.get(eclipseModel.jdtMetadataKey([late])), [late], true), true,
  'metadata created after ServiceReady is recorded when the JDT session stops');
  const lateReopened = loaded.exports.registerJavaFeatures(context, vscode);
  lateReopened.setWorkspaceMode('intellij');
  try {
    assert.equal((await lateReopened.start()).state, 'running');
    assert.equal(launches, 4);
  } finally { await lateReopened.dispose(); }
  const live = path.join(base, 'live-maven');
  fs.mkdirSync(live);
  fs.writeFileSync(path.join(live, 'pom.xml'), '<project/>');
  vscode.workspace.workspaceFolders = [{ uri: uri(live), name: 'live-maven', index: 0 }];
  const liveFirst = loaded.exports.registerJavaFeatures(context, vscode);
  liveFirst.setWorkspaceMode('intellij');
  try {
    assert.equal((await liveFirst.start()).state, 'running');
    fs.writeFileSync(path.join(live, '.project'), projectXml);
    fs.writeFileSync(path.join(live, '.classpath'), classpathXml);
    liveFirst.generatedMetadataForDirectory(live);
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual([...liveFirst.generatedMetadataForDirectory(live)].sort(), ['.classpath', '.project'],
      'the Project tree can verify late JDT output while the Java session is active');
    const beforeRepeatedReads = validationCalls;
    for (let index = 0; index < 6; index++) liveFirst.generatedMetadataForDirectory(live);
    assert.equal(validationCalls, beforeRepeatedReads,
      'one Project tree refresh does not repeatedly hash every module');
    fs.appendFileSync(path.join(live, '.classpath'), '<!-- user edit -->');
    metadataChanged();
    assert.deepEqual([...liveFirst.generatedMetadataForDirectory(live)], [],
      'a metadata watcher event invalidates the display cache before the next tree read');
  } finally { await liveFirst.dispose(); }
  const unready = path.join(base, 'unready-maven');
  fs.mkdirSync(unready);
  fs.writeFileSync(path.join(unready, 'pom.xml'), '<project/>');
  vscode.workspace.workspaceFolders = [{ uri: uri(unready), name: 'unready-maven', index: 0 }];
  suppressReadyForRoot = unready;
  const unreadyFirst = loaded.exports.registerJavaFeatures(context, vscode);
  unreadyFirst.setWorkspaceMode('intellij');
  assert.equal((await unreadyFirst.start()).state, 'running');
  fs.writeFileSync(path.join(unready, '.project'), projectXml);
  fs.writeFileSync(path.join(unready, '.classpath'), classpathXml);
  await unreadyFirst.dispose();
  assert.notEqual(saved.get(eclipseModel.jdtMetadataKey([unready]))?.phase, 'verified',
    'stopping before ServiceReady must not bless external marker files');
  suppressReadyForRoot = undefined;
  const unreadyReopened = loaded.exports.registerJavaFeatures(context, vscode);
  unreadyReopened.setWorkspaceMode('intellij');
  try { assert.equal((await unreadyReopened.start()).state, 'eclipse-review-required'); }
  finally { await unreadyReopened.dispose(); }
  const switched = path.join(base, 'switched-maven'), otherRoot = path.join(base, 'other-workspace');
  fs.mkdirSync(switched);
  fs.mkdirSync(otherRoot);
  fs.writeFileSync(path.join(switched, 'pom.xml'), '<project/>');
  vscode.workspace.workspaceFolders = [{ uri: uri(switched), name: 'switched-maven', index: 0 }];
  const switchedFirst = loaded.exports.registerJavaFeatures(context, vscode);
  switchedFirst.setWorkspaceMode('intellij');
  assert.equal((await switchedFirst.start()).state, 'running');
  fs.writeFileSync(path.join(switched, '.project'), projectXml);
  fs.writeFileSync(path.join(switched, '.classpath'), classpathXml);
  vscode.workspace.workspaceFolders = [{ uri: uri(otherRoot), name: 'other-workspace', index: 0 }];
  await switchedFirst.dispose();
  assert.notEqual(saved.get(eclipseModel.jdtMetadataKey([switched]))?.phase, 'verified',
    'a changed workspace cannot bless metadata from the previous workspace');
  vscode.workspace.workspaceFolders = [{ uri: uri(switched), name: 'switched-maven', index: 0 }];
  const switchedReopened = loaded.exports.registerJavaFeatures(context, vscode);
  switchedReopened.setWorkspaceMode('intellij');
  try { assert.equal((await switchedReopened.start()).state, 'eclipse-review-required'); }
  finally { await switchedReopened.dispose(); }
  unsafeRoot = path.join(base, 'unreadable-maven');
  fs.mkdirSync(unsafeRoot);
  fs.writeFileSync(path.join(unsafeRoot, 'pom.xml'), '<project/>');
  vscode.workspace.workspaceFolders = [{ uri: uri(unsafeRoot), name: 'unreadable-maven', index: 0 }];
  const beforeUnsafeLaunch = launches;
  const unsafe = loaded.exports.registerJavaFeatures(context, vscode);
  unsafe.setWorkspaceMode('intellij');
  try {
    assert.equal((await unsafe.start()).state, 'eclipse-scan-incomplete');
    assert.equal(launches, beforeUnsafeLaunch, 'unknown nested metadata must pause JDT import');
  } finally { await unsafe.dispose(); }
  unsafeWithMarkerRoot = path.join(base, 'partly-scanned-eclipse');
  fs.mkdirSync(unsafeWithMarkerRoot);
  fs.writeFileSync(path.join(unsafeWithMarkerRoot, '.project'), projectXml);
  vscode.workspace.workspaceFolders = [{ uri: uri(unsafeWithMarkerRoot),
    name: 'partly-scanned-eclipse', index: 0 }];
  const priorConsentKey = 'rocketbrain.eclipseIsolated.v1.' + require('node:crypto')
    .createHash('sha256').update(path.resolve(unsafeWithMarkerRoot).toLowerCase()).digest('hex');
  saved.set(priorConsentKey, { version: 1, mode: 'original', root: unsafeWithMarkerRoot });
  const partlyScanned = loaded.exports.registerJavaFeatures(context, vscode);
  partlyScanned.setWorkspaceMode('intellij');
  try {
    assert.equal((await partlyScanned.start()).state, 'eclipse-scan-incomplete');
    assert.equal(launches, beforeUnsafeLaunch,
      'prior original-model consent cannot bypass an incomplete metadata scan');
  } finally { await partlyScanned.dispose(); }
  const settingsOnly = path.join(base, 'settings-only-maven');
  fs.mkdirSync(path.join(settingsOnly, '.settings'), { recursive: true });
  fs.writeFileSync(path.join(settingsOnly, 'pom.xml'), '<project/>');
  fs.writeFileSync(path.join(settingsOnly, '.classpath'), '<classpath/>');
  fs.writeFileSync(path.join(settingsOnly, '.settings', 'user.prefs'), 'user=true\n');
  vscode.workspace.workspaceFolders = [{ uri: uri(settingsOnly), name: 'settings-only-maven', index: 0 }];
  const beforeSettingsLaunch = launches;
  const settingsProject = loaded.exports.registerJavaFeatures(context, vscode);
  settingsProject.setWorkspaceMode('intellij');
  try {
    assert.equal((await settingsProject.start()).state, 'eclipse-review-required');
    assert.equal(launches, beforeSettingsLaunch,
      'JDT must not overwrite existing Eclipse settings even without .project or .classpath');
    const oldOriginalKey = 'rocketbrain.eclipseIsolated.v1.' + require('node:crypto')
      .createHash('sha256').update(path.resolve(settingsOnly).toLowerCase()).digest('hex');
    saved.set(oldOriginalKey, { version: 1, mode: 'original', root: settingsOnly });
    assert.equal((await settingsProject.start()).state, 'eclipse-review-required',
      'an old original-Eclipse consent cannot bypass the settings-only backup');
    saved.delete(oldOriginalKey);
    vscode.workspace.isTrusted = false;
    const prepared = await settingsProject.prepareSettingsOnlyMaven(settingsOnly);
    assert.equal(prepared.status, 'prepared');
    assert.equal(fs.readFileSync(path.join(prepared.backupRoot, '.settings', 'user.prefs'), 'utf8'),
      'user=true\n');
    assert.equal(fs.readFileSync(path.join(prepared.backupRoot, '.classpath'), 'utf8'),
      '<classpath/>');
    assert.equal((await settingsProject.start()).state, 'restricted',
      'backing up a chosen project in Restricted Mode never starts JDT');
    vscode.workspace.isTrusted = true;
    assert.equal((await settingsProject.start()).state, 'running',
      'explicit reviewed backup lets Maven import proceed');
    const classpathFile = path.join(settingsOnly, '.classpath');
    const previousMtime = fs.statSync(classpathFile).mtimeMs;
    const touchedAt = new Date(previousMtime + 60_000);
    fs.utimesSync(classpathFile, touchedAt, touchedAt);
    assert.notEqual(fs.statSync(classpathFile).mtimeMs, previousMtime);
  } finally { await settingsProject.dispose(); }
  const touchedSettings = loaded.exports.registerJavaFeatures(context, vscode);
  touchedSettings.setWorkspaceMode('intellij');
  try {
    assert.equal((await touchedSettings.start()).state, 'running',
      'a metadata timestamp change with identical contents must retain Maven import approval');
    fs.writeFileSync(path.join(settingsOnly, '.settings', 'user.prefs'), 'user=changed\n');
  } finally { await touchedSettings.dispose(); }
  const changedSettings = loaded.exports.registerJavaFeatures(context, vscode);
  changedSettings.setWorkspaceMode('intellij');
  try {
    assert.equal((await changedSettings.start()).state, 'eclipse-review-required',
      'later user edits to protected settings require a fresh review');
  } finally { await changedSettings.dispose(); }
  const nestedOriginal = path.join(base, 'nested-original');
  fs.mkdirSync(path.join(nestedOriginal, '.settings'), { recursive: true });
  fs.mkdirSync(path.join(nestedOriginal, 'child'));
  fs.writeFileSync(path.join(nestedOriginal, 'pom.xml'), '<project/>');
  fs.writeFileSync(path.join(nestedOriginal, '.settings', 'user.prefs'), 'user=true\n');
  fs.writeFileSync(path.join(nestedOriginal, 'child', '.project'), projectXml);
  const nestedOriginalKey = 'rocketbrain.eclipseIsolated.v1.' + require('node:crypto')
    .createHash('sha256').update(path.resolve(nestedOriginal).toLowerCase()).digest('hex');
  saved.set(nestedOriginalKey, { version: 1, mode: 'original', root: nestedOriginal });
  vscode.workspace.workspaceFolders = [{ uri: uri(nestedOriginal), name: 'nested-original', index: 0 }];
  const nested = loaded.exports.registerJavaFeatures(context, vscode);
  nested.setWorkspaceMode('intellij');
  try {
    assert.equal((await nested.start()).state, 'eclipse-review-required',
      'a nested .project does not extend old original-model consent to root settings');
  } finally { await nested.dispose(); }

  await t.test('only Maven workspaces adopt m2e JVM options, including a POM added after startup', async () => {
    const plain = path.join(base, 'plain-java'), gradle = path.join(base, 'gradle-only');
    const maven = path.join(base, 'reactor'), module = path.join(maven, 'nested');
    for (const directory of [plain, gradle, module]) fs.mkdirSync(directory, { recursive: true });
    fs.writeFileSync(path.join(gradle, 'build.gradle'), 'plugins { id "java" }');
    fs.writeFileSync(path.join(module, 'pom.xml'), '<project/>');
    for (const location of ['src/test/resources', 'build/example', 'target/test-classes']) {
      const ignored = path.join(gradle, location);
      fs.mkdirSync(ignored, { recursive: true }); fs.writeFileSync(path.join(ignored, 'pom.xml'), '<project/>');
    }
    configValues.set('projectJdks', [{ name: 'JavaSE-21', path: projectHome, default: true }]);
    const setFolders = folders => {
      vscode.workspace.workspaceFolders = folders.map((folder, index) => ({ uri: uri(folder), name: path.basename(folder), index }));
    };
    for (const [folders, needsMaven] of [[[plain], false], [[gradle], false],
      [[module], true], [[maven], true], [[gradle, maven], true]]) {
      setFolders(folders);
      configValues.set('maven.importerJdkSource', 'project-default');
      configValues.set('maven.importerVmOptions', '-Xmxwrong');
      configValues.set('maven.userSettings', path.join(base, 'missing-settings.xml'));
      const engine = loaded.exports.registerJavaFeatures(context, vscode);
      engine.setWorkspaceMode('intellij');
      const before = launches;
      try {
        if (needsMaven) {
          await assert.rejects(engine.start(), /JDK 25 or newer/);
          configValues.set('maven.importerJdkSource', 'engine');
          await assert.rejects(engine.start(), /VM option/);
          configValues.set('maven.importerVmOptions', '-Xmx768m');
          await assert.rejects(engine.start(), /settings|ENOENT/);
          assert.equal(launches, before);
          configValues.delete('maven.userSettings');
        }
        assert.equal((await engine.start()).state, 'running');
        const launch = launchOptions.at(-1);
        assert.equal(launch.javaHome, engineHome);
        assert.deepEqual(launch.vmOptions, needsMaven ? ['-Xmx768m'] : undefined);
        assert.equal(Object.hasOwn(launch.cacheContext, 'mavenImporterJdkSource'), needsMaven);
        assert.equal(launches, before + 1);
      } finally { await engine.dispose(); }
    }
    setFolders([plain]);
    configValues.set('maven.importerJdkSource', 'project-default');
    const engine = loaded.exports.registerJavaFeatures(context, vscode);
    engine.setWorkspaceMode('intellij');
    try {
      assert.equal((await engine.start()).state, 'running');
      const before = launches, pom = path.join(plain, 'pom.xml');
      fs.writeFileSync(pom, '<project/>');
      pomCreated(uri(pom));
      await assert.rejects(engine.ensureMavenImportRuntime(plain), /JDK 25 or newer/);
      assert.equal(engine.getState().state, 'running');
      assert.equal(launches, before);
      configValues.set('maven.importerJdkSource', 'engine');
      pomCreated(uri(pom));
      await engine.ensureMavenImportRuntime(plain);
      assert.equal(engine.getState().state, 'running');
      assert.equal(launches, before + 1);
      assert.deepEqual(launchOptions.at(-1).vmOptions, ['-Xmx768m']);
    } finally { await engine.dispose(); }
  });
});
