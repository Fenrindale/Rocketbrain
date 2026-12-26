'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL, fileURLToPath } = require('node:url');
const { reviewProjectSelection, verifyProjectReview, reviewNestedBuilds,
  reviewExistingSourcesConfiguration, reviewEclipseWorkspace,
  verifyEclipseWorkspaceReview, reviewEclipseWorkspaceSelection } = require('./project-import');
const { registerProjectImport: registerProjectImportHost, IMPORT_COMMAND, CANCEL_PENDING_COMMAND,
  EXISTING_SOURCES_COMMAND,
  EXISTING_SOURCES_CHOICE_COMMAND, EXISTING_SOURCES_CONFIGURATION_COMMAND,
  EXISTING_SOURCES_PICK_SDK_COMMAND,
  ROOTS_COMMAND, EDIT_ROOTS_COMMAND,
  MODULES_COMMAND } = require('./project-import-vscode');
const { registerJavaWorkbench } = require('./workbench');
const { buildFingerprint, hash, mavenReactorMembers, gradleStaticMembers,
  collectProjects } = require('./workbench-model');
const workbenchFixture = require('../../test/java-workbench-fixture');

// The older import fixtures exercise the explicit original-files path. The
// isolated model has separate product tests with a real reviewed shadow.
function registerProjectImport(vscode, options) {
  return registerProjectImportHost(vscode, { ...options,
    java: { ...options.java, prepareOriginalEclipseModel: options.java?.prepareOriginalEclipseModel ||
      (async root => ({ status: 'prepared', root })) } });
}

function fixture(t, files = ['pom.xml'], { conventionalSources = true, tempRoot = os.tmpdir() } = {}) {
  // CI may expose its temporary directory through a junction. Import reviews
  // intentionally return the physical path, so fixtures must use that path too.
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(tempRoot, 'rocketbrain-project-import-')));
  t.after(() => {
    assert.ok(path.resolve(root).startsWith(fs.realpathSync.native(os.tmpdir()) + path.sep));
    fs.rmSync(root, { recursive: true, force: true });
  });
  for (const file of files) fs.writeFileSync(path.join(root, file), file === 'pom.xml' ?
    '<project><modelVersion>4.0.0</modelVersion><groupId>fixture</groupId><artifactId>app</artifactId><version>1</version></project>' :
    file === '.project' ? '<projectDescription><name>app</name></projectDescription>' :
    file === 'build.xml' ? '<project name="app"><target name="compile"/></project>' :
    'plugins { id "java" }');
  if (conventionalSources) {
    fs.mkdirSync(path.join(root, 'src', 'main', 'java'), { recursive: true });
    fs.mkdirSync(path.join(root, 'src', 'test', 'resources'), { recursive: true });
  }
  return root;
}

function fakeVscode(root, options = {}) {
  const commands = new Map(), calls = [], project = {
    id: 'project-id', uri: pathToFileURL(root).href, root, name: path.basename(root), tool: 'maven',
    natures: ['org.eclipse.m2e.core.maven2Nature'],
    sourceRoots: [{ path: path.join(root, 'src', 'main', 'java'), name: 'src/main/java', scope: 'main', packages: [] }]
  };
  const trustListeners = new Set(), folderListeners = new Set();
  const vscode = {
    Uri: { file: file => ({ fsPath: file, scheme: 'file' }) },
    ProgressLocation: { Notification: 15 },
    workspace: { isTrusted: options.trusted !== false,
      getConfiguration(section) { return { get(key, fallback) {
        return section === 'rocketbrain.java' && key === 'openProjectIn'
          ? options.openProjectIn || fallback : fallback;
      } }; },
      async openTextDocument(uri) { calls.push(['openTextDocument', uri.fsPath]); return { uri }; },
      onDidGrantWorkspaceTrust(listener) { trustListeners.add(listener); return { dispose() { trustListeners.delete(listener); } }; },
      onDidChangeWorkspaceFolders(listener) { folderListeners.add(listener); return { dispose() { folderListeners.delete(listener); } }; } },
    commands: { registerCommand(id, fn) { commands.set(id, fn); return { dispose() { commands.delete(id); } }; },
      async executeCommand(...args) { calls.push(args); return args[0] === EXISTING_SOURCES_CONFIGURATION_COMMAND
        ? options.configure?.(...args) : options.executeCommand?.(...args); } },
    window: {
      async showOpenDialog(config) { return options.openDialog ? options.openDialog(config) : [vscode.Uri.file(root)]; },
      async showQuickPick(items, config) {
        if (config?.title === 'Eclipse Project Files' && !options.isolatedEclipse) {
          return items.find(item => item.kind === 'original');
        }
        return options.quickPick === undefined ? items[0] : options.quickPick(items, config);
      },
      async showWarningMessage(_text, _opts, ...actions) {
        calls.push(['warning', _text]);
        return options.warning ? options.warning(_text, actions) : actions.includes('Continue') ? 'Continue' : undefined;
      },
      async showInformationMessage(...args) {
        calls.push(['information', ...args]);
        return options.information ? options.information(...args) :
          args.includes('Open as Project') ? 'Open as Project' : undefined;
      },
      async showTextDocument(document) { calls.push(['showTextDocument', document.uri.fsPath]); },
      async showErrorMessage(message) { calls.push(['error', message]); },
      async withProgress(_opts, operation) { return operation({}, options.cancellation || { isCancellationRequested: false }); }
    }
  };
  return { vscode, commands, calls, project,
    grantTrust() { vscode.workspace.isTrusted = true; for (const listener of trustListeners) listener(); },
    changeFolders() { for (const listener of folderListeners) listener(); } };
}

test('an aliased temporary folder yields the physical path used by import review', t => {
  const parent = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rocketbrain-import-alias-')));
  t.after(() => {
    assert.ok(parent.startsWith(fs.realpathSync.native(os.tmpdir()) + path.sep));
    fs.rmSync(parent, { recursive: true, force: true });
  });
  const physical = path.join(parent, 'physical'), alias = path.join(parent, 'alias');
  fs.mkdirSync(physical);
  fs.symlinkSync(physical, alias, process.platform === 'win32' ? 'junction' : 'dir');
  const root = fixture(t, ['pom.xml'], { tempRoot: alias });
  assert.equal(root, fs.realpathSync.native(root));
  assert.equal(reviewProjectSelection(path.join(alias, path.basename(root))).root, root);
});

function pendingState() {
  const values = new Map();
  return { get: key => values.get(key), async update(key, value) {
    if (value === undefined) values.delete(key); else values.set(key, value);
  }, values };
}

function eclipseWorkspaceFixture(t) {
  const root = fixture(t, [], { conventionalSources: false });
  for (const name of ['alpha', 'beta']) {
    const directory = path.join(root, name);
    fs.mkdirSync(path.join(directory, 'src'), { recursive: true });
    fs.mkdirSync(path.join(directory, 'test'), { recursive: true });
    fs.mkdirSync(path.join(directory, 'lib'), { recursive: true });
    fs.writeFileSync(path.join(directory, 'lib', 'local.jar'), 'local fixture archive');
    fs.writeFileSync(path.join(directory, '.project'),
      `<projectDescription><name>${name}</name><natures>` +
      '<nature>org.eclipse.jdt.core.javanature</nature></natures></projectDescription>');
    fs.writeFileSync(path.join(directory, '.classpath'), '<classpath>' +
      '<classpathentry kind="src" path="src"/>' +
      '<classpathentry kind="src" path="test"><attributes>' +
      '<attribute name="test" value="true"/></attributes></classpathentry>' +
      (name === 'beta' ? '<classpathentry kind="src" path="/alpha"/>' : '') +
      '<classpathentry kind="lib" path="lib/local.jar"/>' +
      '<classpathentry kind="con" path="org.eclipse.jdt.launching.JRE_CONTAINER"/>' +
      '<classpathentry kind="output" path="bin"/></classpath>');
  }
  return root;
}

test('reviews Eclipse workspace Java source, test, local library and project reference metadata', t => {
  const root = eclipseWorkspaceFixture(t);
  const reviewed = reviewEclipseWorkspace(root);
  assert.deepEqual(reviewed.projects.map(item => item.name), ['alpha', 'beta']);
  assert.deepEqual(reviewed.projects[0].sourceRoots.map(item => item.role), ['main source', 'test source']);
  assert.deepEqual(reviewed.projects[0].libraries, [{ relative: 'lib/local.jar', kind: 'file' }]);
  assert.deepEqual(reviewed.projects[1].projectReferences, ['alpha']);
  assert.deepEqual(reviewEclipseWorkspaceSelection(reviewed, ['alpha', 'beta']).projects
    .map(item => item.name), ['alpha', 'beta']);
  assert.throws(() => reviewEclipseWorkspaceSelection(reviewed, ['beta']), /unselected Eclipse projects/);
  fs.writeFileSync(path.join(root, 'alpha', '.classpath'), '<classpath/>');
  assert.throws(() => verifyEclipseWorkspaceReview(reviewed), /changed/);
});

test('Maven first-import settings stay staged when the choice of a window is cancelled', async t => {
  const root = fixture(t), elsewhere = fixture(t), userSettings = path.join(root, 'settings.xml');
  fs.writeFileSync(userSettings, '<settings/>');
  const selected = fakeVscode(root, { executeCommand: (id, request) => {
    if (id === 'rocketbrain.desktop.projectTrustDialog') return { status: 'trusted', path: root };
    if (id === 'rocketbrain.desktop.buildImportSettingsDialog') {
      assert.equal(request.model, 'maven');
      return { status: 'continue', userSettings };
    }
  }, quickPick: (_items, options) => { assert.match(options.title, /^Open /); return null; } });
  selected.vscode.workspace.getConfiguration = () => ({ get: (key, fallback) =>
    key === 'maven.showSettingsDialogForNewProjects' ? true : fallback });
  let writes = 0;
  const api = registerProjectImport(selected.vscode, {
    java: { getState: () => ({ state: 'stopped' }),
      configureImportSettings: async () => { writes++; } },
    workspaceRoots: () => [elsewhere], configuredJdks: () => [], pendingState: pendingState(), autoResume: false
  });
  t.after(() => api.dispose());
  const result = await api.importProject({ uri: root });
  assert.deepEqual({ status: result.status, step: result.step }, { status: 'cancelled', step: 'window' });
  assert.equal(writes, 0);
});

test('Maven first-import settings reach the JDT sync only after approval', async t => {
  const root = fixture(t), userSettings = path.join(root, 'settings.xml');
  const localRepository = path.join(root, 'local-repository');
  fs.mkdirSync(localRepository);
  fs.writeFileSync(userSettings, '<settings/>');
  const selected = fakeVscode(root, { executeCommand: (id, request) => {
    if (id === 'rocketbrain.desktop.projectTrustDialog') return { status: 'trusted', path: root };
    if (id === 'rocketbrain.desktop.buildImportSettingsDialog') {
      assert.equal(request.model, 'maven');
      return { status: 'continue', userSettings, localRepository };
    }
  } });
  const settings = new Map([['maven.showSettingsDialogForNewProjects', true], ['maven.userSettings', '']]);
  selected.vscode.workspace.getConfiguration = () => ({ get: (key, fallback) => settings.has(key) ? settings.get(key) : fallback });
  const sequence = [];
  const api = registerProjectImport(selected.vscode, {
    java: { getState: () => ({ state: 'running', javaHome: 'configured' }),
      configureImportSettings: async values => {
        sequence.push('configure');
        assert.deepEqual(values, { 'maven.userSettings': userSettings,
          'maven.localRepository': localRepository });
        for (const [key, value] of Object.entries(values)) settings.set(key, value);
      } },
    workspaceRoots: () => [root], configuredJdks: () => [], autoResume: false,
    resyncProject: async options => {
      sequence.push('sync');
      assert.equal(settings.get('maven.userSettings'), userSettings);
      assert.equal(settings.get('maven.localRepository'), localRepository);
      assert.equal(options.expectedModel, 'maven');
      return { projects: [selected.project] };
    }, chooseProject: async () => selected.project,
    getSnapshot: () => ({ projects: [selected.project] }), refresh: async () => {}
  });
  t.after(() => api.dispose());
  const result = await api.importProject({ uri: root });
  assert.equal(result.status, 'imported');
  assert.deepEqual(sequence, ['configure', 'sync']);
});

test('Back from Gradle settings returns to model choice before any import settings are saved', async t => {
  const root = fixture(t, ['pom.xml', 'build.gradle']);
  let modelPicks = 0, settingsCalls = 0, writes = 0;
  const selected = fakeVscode(root, { quickPick: items => {
    modelPicks++;
    return items.find(item => item.item?.model === (modelPicks === 1 ? 'gradle' : 'maven'));
  }, executeCommand: (id, request) => {
    if (id === 'rocketbrain.desktop.projectTrustDialog') return { status: 'trusted', path: root };
    if (id === 'rocketbrain.desktop.buildImportSettingsDialog') {
      settingsCalls++;
      assert.equal(request.model, 'gradle');
      return { status: 'back' };
    }
  } });
  selected.vscode.workspace.getConfiguration = () => ({ get: (_key, fallback) => fallback });
  const api = registerProjectImport(selected.vscode, {
    java: { getState: () => ({ state: 'running', javaHome: 'configured' }),
      configureImportSettings: async () => { writes++; } },
    workspaceRoots: () => [root], configuredJdks: () => [], autoResume: false,
    resyncProject: async options => {
      assert.equal(options.expectedModel, 'maven');
      return { projects: [selected.project] };
    }, chooseProject: async () => selected.project,
    getSnapshot: () => ({ projects: [selected.project] }), refresh: async () => {}
  });
  t.after(() => api.dispose());
  const result = await api.importProject({ uri: root });
  assert.equal(result.status, 'imported');
  assert.equal(modelPicks, 2);
  assert.equal(settingsCalls, 1);
  assert.equal(writes, 0);
});

test('Gradle first-import distribution and JVM are applied before JDT synchronizes', async t => {
  const root = fixture(t, ['build.gradle']);
  const gradleHome = path.join(root, 'tools', 'gradle-8.14');
  const javaHome = path.join(root, 'tools', 'jdk-21');
  const userHome = path.join(root, 'tools', 'gradle-cache');
  fs.mkdirSync(userHome, { recursive: true });
  fs.mkdirSync(path.join(gradleHome, 'lib'), { recursive: true });
  fs.writeFileSync(path.join(gradleHome, 'lib', 'gradle-launcher-8.14.jar'), 'fixture');
  fs.mkdirSync(path.join(javaHome, 'bin'), { recursive: true });
  fs.writeFileSync(path.join(javaHome, 'bin', process.platform === 'win32' ? 'java.exe' : 'java'), 'fixture');
  fs.writeFileSync(path.join(javaHome, 'bin', process.platform === 'win32' ? 'javac.exe' : 'javac'), 'fixture');
  fs.writeFileSync(path.join(javaHome, 'release'), 'JAVA_VERSION="21.0.5"\n');
  const selected = fakeVscode(root, { executeCommand: id => {
    if (id === 'rocketbrain.desktop.projectTrustDialog') return { status: 'trusted', path: root };
    if (id === 'rocketbrain.desktop.buildImportSettingsDialog') {
      return { status: 'continue', distribution: 'local', gradleHome, javaHome, userHome };
    }
  } });
  selected.project.tool = 'gradle';
  selected.project.natures = ['org.eclipse.buildship.core.gradleprojectnature'];
  const settings = new Map(), sequence = [];
  selected.vscode.workspace.getConfiguration = () => ({ get: (key, fallback) => settings.has(key) ? settings.get(key) : fallback });
  const api = registerProjectImport(selected.vscode, {
    java: { getState: () => ({ state: 'running', javaHome: 'configured' }),
      configureImportSettings: async values => {
        sequence.push('configure');
        for (const [key, value] of Object.entries(values)) settings.set(key, value);
      } },
    workspaceRoots: () => [root], configuredJdks: () => [], autoResume: false,
    resyncProject: async options => {
      sequence.push('sync');
      assert.equal(settings.get('gradleDistribution'), 'local');
      assert.equal(settings.get('gradleImportHome'), gradleHome);
      assert.equal(settings.get('gradleJavaHome'), javaHome);
      assert.equal(settings.get('gradleUserHome'), userHome);
      assert.equal(options.expectedModel, 'gradle');
      return { projects: [selected.project] };
    }, chooseProject: async () => selected.project,
    getSnapshot: () => ({ projects: [selected.project] }), refresh: async () => {}
  });
  t.after(() => api.dispose());
  const result = await api.importProject({ uri: root });
  assert.equal(result.status, 'imported');
  assert.deepEqual(sequence, ['configure', 'sync']);
});

test('Gradle user home is saved before a new-window import continuation', async t => {
  const root = fixture(t, ['build.gradle']), outside = fixture(t);
  const userHome = path.join(root, 'gradle-cache'); fs.mkdirSync(userHome);
  const state = pendingState(), settings = new Map(), sequence = [];
  const selected = fakeVscode(root, { executeCommand: id => {
    if (id === 'rocketbrain.desktop.projectTrustDialog') return { status: 'trusted', path: root };
    if (id === 'rocketbrain.desktop.buildImportSettingsDialog') {
      return { status: 'continue', distribution: 'wrapper', gradleHome: '', javaHome: '', userHome };
    }
    if (id === 'vscode.openFolder') { sequence.push('open-folder'); return true; }
  } });
  selected.vscode.workspace.getConfiguration = () => ({ get: (key, fallback) =>
    settings.has(key) ? settings.get(key) : fallback });
  const api = registerProjectImport(selected.vscode, {
    java: { getState: () => ({ state: 'stopped' }), configureImportSettings: async values => {
      sequence.push('configure');
      for (const [key, value] of Object.entries(values)) settings.set(key, value);
    } },
    workspaceRoots: () => [outside], configuredJdks: () => [], pendingState: state, autoResume: false
  });
  t.after(() => api.dispose());
  const result = await api.importProject({ uri: root, openInNewWindow: true });
  assert.equal(result.status, 'opened');
  assert.deepEqual(sequence, ['configure', 'open-folder']);
  assert.equal(settings.get('gradleUserHome'), userHome);
  assert.equal(state.values.size, 1, 'the approved model remains queued for the new window');
});

test('cancelling new-window opening restores Gradle import settings and clears continuation', async t => {
  const root = fixture(t, ['build.gradle']), outside = fixture(t);
  const userHome = path.join(root, 'gradle-cache'); fs.mkdirSync(userHome);
  const state = pendingState(), settings = new Map(), sequence = [];
  const selected = fakeVscode(root, { executeCommand: id => {
    if (id === 'rocketbrain.desktop.projectTrustDialog') return { status: 'trusted', path: root };
    if (id === 'rocketbrain.desktop.buildImportSettingsDialog') {
      return { status: 'continue', distribution: 'wrapper', gradleHome: '', javaHome: '', userHome };
    }
    if (id === 'vscode.openFolder') { sequence.push('open-folder'); return false; }
  } });
  selected.vscode.workspace.getConfiguration = () => ({ get: (key, fallback) =>
    settings.has(key) ? settings.get(key) : fallback });
  const api = registerProjectImport(selected.vscode, {
    java: { getState: () => ({ state: 'stopped' }), configureImportSettings: async values => {
      sequence.push('configure');
      for (const [key, value] of Object.entries(values)) settings.set(key, value);
    } },
    workspaceRoots: () => [outside], configuredJdks: () => [], pendingState: state, autoResume: false
  });
  t.after(() => api.dispose());
  const result = await api.importProject({ uri: root, openInNewWindow: true });
  assert.deepEqual({ status: result.status, step: result.step },
    { status: 'cancelled', step: 'open-folder' });
  assert.deepEqual(sequence, ['configure', 'open-folder', 'configure']);
  assert.equal(settings.get('gradleUserHome'), '');
  assert.equal(state.values.size, 0);
});

test('Invalid Gradle distribution path returns to settings without changing the Java engine', async t => {
  const root = fixture(t, ['build.gradle']);
  let settingsPrompts = 0, writes = 0;
  const selected = fakeVscode(root, { executeCommand: id => {
    if (id === 'rocketbrain.desktop.projectTrustDialog') return { status: 'trusted', path: root };
    if (id === 'rocketbrain.desktop.buildImportSettingsDialog') {
      settingsPrompts++;
      return settingsPrompts === 1
        ? { status: 'continue', distribution: 'local', gradleHome: path.join(root, 'missing'), javaHome: '' }
        : { status: 'cancelled' };
    }
  } });
  const api = registerProjectImport(selected.vscode, {
    java: { getState: () => ({ state: 'stopped' }),
      configureImportSettings: async () => { writes++; } },
    workspaceRoots: () => [root], configuredJdks: () => [], autoResume: false
  });
  t.after(() => api.dispose());
  const result = await api.importProject({ uri: root });
  assert.deepEqual({ status: result.status, step: result.step },
    { status: 'cancelled', step: 'build-settings' });
  assert.equal(settingsPrompts, 2);
  assert.equal(writes, 0);
  assert.ok(selected.calls.some(call => call[0] === 'error' && /Build import settings/.test(call[1])));
});

test('rejects unsupported Eclipse classpath variables and incomplete project metadata', t => {
  const root = eclipseWorkspaceFixture(t);
  fs.appendFileSync(path.join(root, 'alpha', '.classpath'), '\n');
  fs.writeFileSync(path.join(root, 'alpha', '.classpath'),
    '<classpath><classpathentry kind="var" path="M2_REPO/unstable.jar"/></classpath>');
  fs.rmSync(path.join(root, 'beta', '.classpath'));
  const review = reviewEclipseWorkspace(root);
  assert.deepEqual(review.problems.map(item => item.directory), ['beta']);
  assert.throws(() => reviewEclipseWorkspaceSelection(review, ['alpha']), /unsupported Eclipse classpath/);
});

test('Eclipse workspace review stops at the Java engine 30-project model limit', t => {
  const root = fixture(t, [], { conventionalSources: false });
  const create = index => {
    const name = 'project' + String(index).padStart(2, '0');
    const directory = path.join(root, name);
    fs.mkdirSync(directory);
    fs.writeFileSync(path.join(directory, '.project'),
      `<projectDescription><name>${name}</name><natures>` +
      '<nature>org.eclipse.jdt.core.javanature</nature></natures></projectDescription>');
    fs.writeFileSync(path.join(directory, '.classpath'), '<classpath/>');
  };
  for (let index = 0; index < 30; index++) create(index);
  const reviewed = reviewEclipseWorkspace(root);
  assert.equal(reviewed.projects.length, 30);
  assert.equal(reviewEclipseWorkspaceSelection(reviewed,
    reviewed.projects.map(project => project.relative)).projects.length, 30);
  create(30);
  assert.throws(() => reviewEclipseWorkspace(root), /at most 30 Eclipse projects/);
});

test('Eclipse workspace preflight counts sibling build models before selected import', async t => {
  const root = fixture(t, [], { conventionalSources: false });
  for (let index = 0; index < 30; index++) {
    const name = 'eclipse' + String(index).padStart(2, '0');
    const directory = path.join(root, name);
    fs.mkdirSync(directory);
    fs.writeFileSync(path.join(directory, '.project'),
      `<projectDescription><name>${name}</name><natures>` +
      '<nature>org.eclipse.jdt.core.javanature</nature></natures></projectDescription>');
    fs.writeFileSync(path.join(directory, '.classpath'), '<classpath/>');
  }
  const reviewed = reviewEclipseWorkspace(root);
  assert.equal(reviewed.observedModelRoots, 30);
  const extra = path.join(root, 'maven-extra');
  fs.mkdirSync(extra);
  fs.writeFileSync(path.join(extra, 'pom.xml'),
    '<project><modelVersion>4.0.0</modelVersion><groupId>fixture</groupId>' +
    '<artifactId>extra</artifactId><version>1</version></project>');
  assert.throws(() => reviewEclipseWorkspace(root), /more than 30 Java project roots/);
  assert.throws(() => verifyEclipseWorkspaceReview(reviewed), /more than 30 Java project roots/);
  const { vscode, calls } = fakeVscode(root);
  let synced = 0;
  const controller = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'running' }) }, workspaceRoots: () => [],
    configuredJdks: () => [], pendingState: pendingState(), autoResume: false,
    output: { appendLine() {} }, resyncProject: async () => { synced++; return { projects: [] }; }
  });
  t.after(() => controller.dispose());
  await assert.rejects(controller.openProject({ uri: root }), /more than 30 Java project roots/);
  assert.equal(synced, 0);
  assert.equal(calls.some(call => call[0] === 'vscode.openFolder'), false);
});

test('new sibling build metadata invalidates an Eclipse workspace review below the project limit', t => {
  const root = eclipseWorkspaceFixture(t);
  const reviewed = reviewEclipseWorkspace(root);
  assert.equal(reviewed.observedModelRoots, 2);
  const extra = path.join(root, 'gradle-extra');
  fs.mkdirSync(extra);
  fs.writeFileSync(path.join(extra, 'build.gradle'), 'plugins { id "java" }');
  const changed = reviewEclipseWorkspace(root);
  assert.equal(changed.observedModelRoots, 3);
  assert.throws(() => verifyEclipseWorkspaceReview(reviewed), /changed/);
});

test('opens an Eclipse workspace, resumes selected project imports and confirms JDT source roots', async t => {
  const root = eclipseWorkspaceFixture(t);
  const before = ['alpha', 'beta'].map(name =>
    fs.readFileSync(path.join(root, name, '.classpath')));
  const state = pendingState();
  let roots = [];
  const sync = [], observed = [];
  const { vscode, calls } = fakeVscode(root, {
    quickPick: (items, config) => config?.canPickMany ? items : items[0],
    executeCommand: name => name === 'vscode.openFolder' ? true : undefined
  });
  const controller = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'running' }) }, workspaceRoots: () => roots,
    configuredJdks: () => [], pendingState: state, autoResume: false,
    output: { appendLine() {} },
    resyncProject: async options => {
      sync.push(options);
      const projectRoot = fileURLToPath(options.projectUri);
      const projectName = path.basename(projectRoot);
      const snapshot = await collectProjects({ folders: [root], request: async command => {
        if (command === 'java.project.getAll') return [options.projectUri];
        if (command === 'java.project.getSettings') return {
          'org.eclipse.jdt.ls.core.sourcePaths': ['src', 'test'].map(relative =>
            path.join(projectRoot, relative)),
          'org.eclipse.jdt.ls.core.natureIds': ['org.eclipse.jdt.core.javanature'],
          'org.eclipse.jdt.ls.core.classpathEntries': [
            { kind: 3, path: `/${projectName}/src`, attributes: { test: 'false' } },
            { kind: 3, path: `/${projectName}/test`, attributes: { test: 'true' } }
          ]
        };
        if (command === 'java.project.getClasspaths') return { classpaths: [], modulepaths: [] };
        throw Error('Unexpected JDT request: ' + command);
      } });
      observed.push(snapshot);
      return snapshot;
    }
  });
  t.after(() => controller.dispose());
  const opened = await controller.openProject({ uri: root, openInNewWindow: true });
  assert.equal(opened.status, 'opened');
  assert.equal(opened.requiresContinuation, true);
  assert.equal(sync.length, 0);
  assert.ok(calls.some(call => call[0] === 'vscode.openFolder' && call[1].fsPath === root));
  roots = [root];
  const result = await controller.resumeEclipseWorkspaceImport();
  assert.equal(result.status, 'imported', result.message);
  assert.deepEqual(result.selected, ['alpha', 'beta']);
  assert.deepEqual(sync.map(item => item.expectedModel), ['eclipse', 'eclipse']);
  assert.deepEqual(sync.map(item => path.dirname(item.configurationFile)),
    ['alpha', 'beta'].map(name => path.join(root, name)));
  assert.deepEqual(observed.map(item => item.projects[0].sourceRoots.map(source => source.scope)),
    [['main', 'test'], ['main', 'test']]);
  assert.equal(state.values.size, 0);
  assert.deepEqual(['alpha', 'beta'].map(name => fs.readFileSync(path.join(root, name, '.classpath'))), before);
});

// The engine takes a project in and writes its .project anew, with a filter of its own.
function takeIn(directory, { nature = 'org.eclipse.jdt.core.javanature' } = {}) {
  const file = path.join(directory, '.project'), name = /<name>([^<]*)</.exec(fs.readFileSync(file, 'utf8'))[1];
  fs.writeFileSync(file, ['<?xml version="1.0" encoding="UTF-8"?>', '<projectDescription>', `\t<name>${name}</name>`, '\t<comment></comment>',
    '\t<projects>', '\t</projects>', '\t<buildSpec>', '\t</buildSpec>', '\t<natures>', `\t\t<nature>${nature}</nature>`, '\t</natures>',
    '\t<filteredResources>', '\t\t<filter>', '\t\t\t<id>1798081200000</id>', '\t\t\t<name></name>', '\t\t\t<type>30</type>', '\t\t\t<matcher>',
    '\t\t\t\t<id>org.eclipse.core.resources.regexFilterMatcher</id>',
    '\t\t\t\t<arguments>node_modules|\\.git|__CREATED_BY_JAVA_LANGUAGE_SERVER__</arguments>',
    '\t\t\t</matcher>', '\t\t</filter>', '\t</filteredResources>', '</projectDescription>', ''].join('\n'));
}

test('the filter that the engine writes into a .project is no change of the reviewed project, anything else is', t => {
  const root = eclipseWorkspaceFixture(t), alpha = path.join(root, 'alpha'), file = path.join(alpha, '.project');
  const workspace = reviewEclipseWorkspace(root), single = reviewProjectSelection(file);
  takeIn(alpha);
  assert.equal(verifyEclipseWorkspaceReview(workspace).reviewId, workspace.reviewId);
  assert.equal(verifyProjectReview(single).reviewId, single.reviewId);
  const written = fs.readFileSync(file, 'utf8');
  for (const other of [written.replace('node_modules|', 'src|'), written.replace('<type>30', '<type>6'),
    written.replace('<name>alpha<', '<name>gamma<'), written.replace('</natures>', '<nature>org.example.other</nature></natures>')]) {
    assert.notEqual(other, written);
    fs.writeFileSync(file, other);
    assert.throws(() => verifyEclipseWorkspaceReview(workspace), /changed/);
    assert.throws(() => verifyProjectReview(single), /changed/);
  }
});

test('an Eclipse workspace is imported although the engine writes into each .project that it takes in', async t => {
  const root = eclipseWorkspaceFixture(t), state = pendingState(), taken = [];
  const { vscode } = fakeVscode(root, { quickPick: (items, config) => config?.canPickMany ? items : items[0] });
  const controller = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'running' }) }, workspaceRoots: () => [root],
    configuredJdks: () => [], pendingState: state, autoResume: false, output: { appendLine() {} },
    resyncProject: async options => {
      const projectRoot = fileURLToPath(options.projectUri);
      takeIn(projectRoot); taken.push(path.basename(projectRoot));
      return { projects: [{ root: projectRoot, uri: options.projectUri, sourceRoots: ['src', 'test'].map(relative => ({
        path: path.join(projectRoot, relative), scope: relative === 'test' ? 'test' : 'main' })) }] };
    }
  });
  t.after(() => controller.dispose());
  const result = await controller.openProject({ uri: root });
  assert.equal(result.status, 'imported', result.message);
  assert.deepEqual(taken, ['alpha', 'beta']);
});

test('stale Eclipse workspace review stops before Java configuration', async t => {
  const root = eclipseWorkspaceFixture(t);
  const state = pendingState();
  let roots = [], synced = 0;
  const { vscode } = fakeVscode(root, {
    quickPick: (items, config) => config?.canPickMany ? items : items[0],
    executeCommand: name => name === 'vscode.openFolder' ? true : undefined
  });
  const controller = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'running' }) }, workspaceRoots: () => roots,
    configuredJdks: () => [], pendingState: state, autoResume: false,
    output: { appendLine() {} }, resyncProject: async () => { synced++; return { projects: [] }; }
  });
  t.after(() => controller.dispose());
  assert.equal((await controller.openProject({ uri: root, openInNewWindow: true })).status, 'opened');
  fs.writeFileSync(path.join(root, 'alpha', '.classpath'), '<classpath/>');
  roots = [root];
  const result = await controller.resumeEclipseWorkspaceImport();
  assert.equal(result.status, 'error');
  assert.match(result.message, /workspace changed/);
  assert.equal(synced, 0);
});

test('Project from Existing Sources selects an Eclipse workspace subset and imports only its chosen project', async t => {
  const root = eclipseWorkspaceFixture(t);
  const state = pendingState(), sync = [];
  const { vscode } = fakeVscode(root, {
    quickPick: (items, config) => config?.canPickMany ? [items[0]] : items[0]
  });
  const controller = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'running' }) }, workspaceRoots: () => [root],
    configuredJdks: () => [], pendingState: state, autoResume: false,
    output: { appendLine() {} },
    resyncProject: async options => {
      sync.push(options);
      const projectRoot = fileURLToPath(options.projectUri);
      return { projects: [{ root: projectRoot, uri: options.projectUri,
        sourceRoots: ['src', 'test'].map(relative => ({
          path: path.join(projectRoot, relative), scope: relative === 'test' ? 'test' : 'main'
        })) }] };
    }
  });
  t.after(() => controller.dispose());
  const result = await controller.projectFromExistingSources({ uri: root });
  assert.equal(result.status, 'imported', result.message);
  assert.deepEqual(result.selected, ['alpha']);
  assert.equal(sync.length, 1);
  assert.equal(fileURLToPath(sync[0].projectUri), path.join(root, 'alpha'));
});

test('Eclipse workspace retry preserves each confirmed project and does not reconfigure it', async t => {
  const root = eclipseWorkspaceFixture(t);
  const state = pendingState(), sync = [];
  let failBeta = true;
  const { vscode } = fakeVscode(root, {
    quickPick: (items, config) => config?.canPickMany ? items : items[0],
    warning: (_text, actions) => actions.includes('Resume Import') ? 'Resume Import' :
      actions.includes('Continue') ? 'Continue' : undefined
  });
  const controller = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'running' }) }, workspaceRoots: () => [root],
    configuredJdks: () => [], pendingState: state, autoResume: false,
    output: { appendLine() {} },
    resyncProject: async options => {
      const projectRoot = fileURLToPath(options.projectUri);
      sync.push(projectRoot);
      if (path.basename(projectRoot) === 'beta' && failBeta) throw Error('Synthetic beta failure');
      return { projects: [{ root: projectRoot, uri: options.projectUri,
        sourceRoots: ['src', 'test'].map(relative => ({
          path: path.join(projectRoot, relative), scope: relative === 'test' ? 'test' : 'main'
        })) }] };
    }
  });
  t.after(() => controller.dispose());
  const first = await controller.openProject({ uri: root });
  assert.equal(first.status, 'error');
  assert.equal(first.completed, 1);
  assert.equal([...state.values.values()][0].sourceRootsObserved, 2);
  failBeta = false;
  const resumed = await controller.openProject({ uri: root });
  assert.equal(resumed.status, 'imported', resumed.message);
  assert.equal(resumed.sourceRootsObserved, 4);
  assert.deepEqual(sync.map(item => path.basename(item)), ['alpha', 'beta', 'beta']);
});

test('Eclipse workspace Safe Mode opens without persisting or starting Java import', async t => {
  const root = eclipseWorkspaceFixture(t);
  const state = pendingState();
  let roots = [], synced = 0;
  const { vscode } = fakeVscode(root, {
    quickPick: (items, config) => config?.canPickMany ? [items[0]] : items[0],
    executeCommand: name => name === 'rocketbrain.desktop.projectTrustDialog'
      ? { status: 'safe-mode', path: root } : name === 'vscode.openFolder' ? true : undefined
  });
  const controller = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'running' }) }, workspaceRoots: () => roots,
    configuredJdks: () => [], pendingState: state, autoResume: false,
    output: { appendLine() {} }, resyncProject: async () => { synced++; return { projects: [] }; }
  });
  t.after(() => controller.dispose());
  const opened = await controller.openProject({ uri: root, openInNewWindow: true });
  assert.deepEqual({ status: opened.status, safeMode: opened.safeMode,
    requiresContinuation: opened.requiresContinuation },
  { status: 'opened', safeMode: true, requiresContinuation: false });
  roots = [root];
  assert.equal((await controller.resumeEclipseWorkspaceImport()).status, 'none');
  assert.equal(state.values.size, 0);
  assert.equal(synced, 0);
});

test('reviews model candidates and conventional source roots without executing build files', t => {
  const root = fixture(t, ['pom.xml', 'build.gradle']);
  const review = reviewProjectSelection(root);
  assert.deepEqual(review.available.map(item => item.model), ['maven', 'gradle']);
  assert.deepEqual(review.sourceRoots.map(item => item.role), ['main source', 'test resources']);
  const byFile = reviewProjectSelection(path.join(root, 'build.gradle'));
  assert.deepEqual(byFile.available.map(item => item.model), ['gradle']);
});

test('NetBeans Ant sources open for Java review while preserving NetBeans metadata', async t => {
  const root = fixture(t, ['build.xml'], { conventionalSources: false });
  fs.mkdirSync(path.join(root, '.nbproject'));
  fs.mkdirSync(path.join(root, 'src'));
  fs.writeFileSync(path.join(root, 'src', 'App.java'), 'public class App { public static void main(String[] args) {} }');
  const antBefore = fs.readFileSync(path.join(root, 'build.xml'));
  const projectBefore = fs.readdirSync(root).sort();
  const review = reviewProjectSelection(root);
  assert.equal(review.netBeansAnt, true);
  assert.equal(review.existingSources.nestedBuildFile, 'build.xml');
  assert.deepEqual(review.sourceRoots.map(item => item.relative), ['src']);
  const { vscode, calls } = fakeVscode(root, {
    executeCommand: id => id === 'rocketbrain.desktop.projectTrustDialog' ?
      { status: 'trusted', path: root } : id === 'vscode.openFolder' ? true : undefined
  });
  const pending = pendingState();
  const controller = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'stopped' }) }, workspaceRoots: () => [],
    configuredJdks: () => [], pendingState: pending, output: { appendLine() {} }, autoResume: false
  });
  t.after(() => controller.dispose());
  const opened = await controller.openProject({ uri: root, openInNewWindow: true });
  assert.equal(opened.status, 'opened');
  assert.equal(opened.requiresContinuation, true);
  assert.equal([...pending.values.values()][0].model.model, 'sources');
  assert.ok(calls.some(call => call[0] === 'vscode.openFolder' && call[1].fsPath === root));
  assert.deepEqual(fs.readdirSync(root).sort(), projectBefore);
  assert.equal(fs.readFileSync(path.join(root, 'build.xml')).equals(antBefore), true);
});

test('changed NetBeans Ant sources can be reviewed again after cloned-folder handoff', async t => {
  const root = fixture(t, ['build.xml'], { conventionalSources: false });
  fs.mkdirSync(path.join(root, '.nbproject'));
  fs.mkdirSync(path.join(root, 'src'));
  fs.writeFileSync(path.join(root, 'src', 'App.java'), 'class App {}');
  const pending = pendingState();
  const first = fakeVscode(root, { executeCommand: id =>
    id === 'rocketbrain.desktop.projectTrustDialog' ? { status: 'trusted', path: root } :
      id === 'vscode.openFolder' ? true : undefined });
  const oldWindow = registerProjectImport(first.vscode, {
    java: { getState: () => ({ state: 'stopped' }) }, workspaceRoots: () => [],
    configuredJdks: () => [], pendingState: pending, autoResume: false
  });
  assert.equal((await oldWindow.openProject({ uri: root, origin: 'clone', openInNewWindow: true })).status, 'opened');
  oldWindow.dispose();
  fs.appendFileSync(path.join(root, 'src', 'App.java'), '\nclass AddedAfterReview {}\n');
  const next = fakeVscode(root, { executeCommand: id =>
    id === 'rocketbrain.desktop.projectTrustDialog' ? { status: 'trusted', path: root } : undefined });
  next.project.tool = 'java';
  next.project.natures = ['org.eclipse.jdt.core.javanature'];
  next.project.sourceRoots = [{ path: path.join(root, 'src'), name: 'src', scope: 'main', packages: [] }];
  const current = registerProjectImport(next.vscode, {
    java: { getState: () => ({ state: 'running' }) }, workspaceRoots: () => [root],
    configuredJdks: () => [], pendingState: pending, autoResume: false,
    refresh: async () => ({ projects: [next.project] }), sourceDiscoveryMs: 0
  });
  t.after(() => current.dispose());
  assert.equal((await current.resumePendingImport()).status, 'error');
  assert.equal([...pending.values.values()][0].reason, 'model');
  const result = await current.reviewPendingModel();
  assert.equal(result.status, 'observed-sources');
  assert.equal(pending.values.size, 0);
  assert.equal(fs.existsSync(path.join(root, '.project')), false);
});

test('an unrelated Ant build file does not imply a NetBeans project', async t => {
  const root = fixture(t, ['build.xml']);
  fs.writeFileSync(path.join(root, 'src', 'main', 'java', 'App.java'), 'class App {}');
  const review = reviewProjectSelection(root);
  assert.equal(review.netBeansAnt, false);
  const { vscode } = fakeVscode(root);
  const controller = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'running' }) }, workspaceRoots: () => [root],
    configuredJdks: () => [], output: { appendLine() {} }, autoResume: false
  });
  t.after(() => controller.dispose());
  assert.equal((await controller.importProject({ uri: root })).status, 'unsupported');
});

test('NetBeans Ant project can reach reviewed source configuration without replacing its build', async t => {
  const root = fixture(t, ['build.xml'], { conventionalSources: false });
  fs.mkdirSync(path.join(root, '.nbproject'));
  fs.mkdirSync(path.join(root, 'src'));
  fs.writeFileSync(path.join(root, 'src', 'App.java'), 'class App {}');
  const before = fs.readFileSync(path.join(root, 'build.xml'));
  let configurationRequest;
  const { vscode } = fakeVscode(root, {
    executeCommand: id => id === EXISTING_SOURCES_CHOICE_COMMAND ?
      { status: 'selected', branch: 'sources' } : undefined,
    configure: (_id, request) => {
      configurationRequest = request;
      return { status: 'selected', name: 'App', location: root,
        format: 'directory', sourceRoots: ['src'], create: false };
    }
  });
  const controller = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'stopped' }) }, workspaceRoots: () => [],
    configuredJdks: () => [], output: { appendLine() {} }, autoResume: false
  });
  t.after(() => controller.dispose());
  const result = await controller.projectFromExistingSources({ uri: root });
  assert.equal(result.status, 'awaiting-configuration');
  assert.deepEqual(result.configuration.sourceRoots, ['src']);
  assert.equal(configurationRequest.creationBlocker, undefined);
  assert.equal(fs.readFileSync(path.join(root, 'build.xml')).equals(before), true);
  assert.equal(fs.existsSync(path.join(root, '.project')), false);
});

test('Project from Existing Sources opens a reviewed external model and retains plain-source configuration', async t => {
  for (const [files, expected] of [
    [['pom.xml'], 'maven'], [['build.gradle'], 'gradle'], [['.project'], 'eclipse'], [[], 'sources']
  ]) {
    const root = fixture(t, files);
    const before = fs.readdirSync(root).sort();
    const pending = pendingState();
    const { vscode, commands, calls } = fakeVscode(root, {
      openDialog: options => {
        assert.equal(options.canSelectFolders, true);
        assert.equal(options.canSelectFiles, false);
        return [{ fsPath: root, scheme: 'file' }];
      },
      executeCommand: (id, request) => {
        if (id === 'rocketbrain.desktop.projectTrustDialog') return { status: 'trusted', path: root };
        if (id === 'rocketbrain.desktop.buildImportSettingsDialog') {
          assert.equal(request.model, 'gradle');
          return { status: 'continue', distribution: 'wrapper', gradleHome: '', javaHome: '' };
        }
        if (id === 'vscode.openFolder') return true;
        assert.equal(id, EXISTING_SOURCES_CHOICE_COMMAND);
        assert.equal(request.path, root);
        assert.equal(request.models[0]?.model || 'sources', expected);
        return expected === 'sources' ? { status: 'selected', branch: 'sources' } :
          { status: 'selected', branch: 'external', file: request.models[0].file, model: expected };
      }
    });
    const controller = registerProjectImport(vscode, {
      java: { getState: () => ({ state: 'stopped' }) },
      workspaceRoots: () => [], configuredJdks: () => [],
      pendingState: pending,
      resyncProject: async () => { throw Error('The first wizard step must not import.'); },
      output: { appendLine() {} }, autoResume: false
    });
    t.after(() => controller.dispose());
    const result = await commands.get(EXISTING_SOURCES_COMMAND)();
    assert.equal(result.status, expected === 'sources' ? 'awaiting-configuration' : 'opened', JSON.stringify(result));
    assert.equal(result.root, root);
    assert.equal(result.branch, expected === 'sources' ? 'sources' : 'external');
    if (expected === 'sources') {
      assert.equal(result.reviewId, result.review.reviewId);
      assert.equal(verifyProjectReview(result.review).reviewId, result.reviewId);
      assert.equal(calls.some(call => call[0] === 'vscode.openFolder'), false);
    } else {
      assert.equal(result.model, expected);
      assert.equal(result.requiresContinuation, true);
      assert.equal([...pending.values.values()][0].model.model, expected);
      assert.ok(calls.some(call => call[0] === 'vscode.openFolder' && call[1].fsPath === root));
    }
    assert.deepEqual(fs.readdirSync(root).sort(), before);
    assert.equal(calls.some(call => call[0] === 'openTextDocument'), false);
  }
});

test('Project from Existing Sources imports the selected Gradle model when Maven is also present', async t => {
  const root = fixture(t, ['pom.xml', 'build.gradle']);
  const { vscode, commands, calls, project } = fakeVscode(root, {
    executeCommand: (id, request) => {
      if (id === EXISTING_SOURCES_CHOICE_COMMAND) {
        assert.deepEqual(request.models.map(item => item.model), ['maven', 'gradle']);
        return { status: 'selected', branch: 'external', file: 'build.gradle', model: 'gradle' };
      }
      if (id === 'rocketbrain.desktop.projectTrustDialog') return { status: 'trusted', path: root };
      if (id === 'rocketbrain.desktop.buildImportSettingsDialog') {
        assert.equal(request.model, 'gradle');
        return { status: 'continue', distribution: 'wrapper', gradleHome: '', javaHome: '' };
      }
      throw Error('Unexpected project command: ' + id);
    }
  });
  const controller = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'running', javaHome: 'test JDK' }) },
    workspaceRoots: () => [root], configuredJdks: () => [],
    resyncProject: async options => {
      assert.equal(options.expectedModel, 'gradle');
      assert.equal(options.configurationFile, path.join(root, 'build.gradle'));
      assert.equal(options.expectedDescriptorDigest, reviewProjectSelection(root).available[1].digest);
      return { projects: [{ ...project, tool: 'gradle',
        natures: ['org.eclipse.buildship.core.gradleprojectnature'] }] };
    },
    output: { appendLine() {} }, autoResume: false
  });
  t.after(() => controller.dispose());
  const result = await commands.get(EXISTING_SOURCES_COMMAND)({ uri: root });
  assert.equal(result.status, 'imported', JSON.stringify(result));
  assert.equal(result.branch, 'external');
  assert.equal(result.model, 'gradle');
  assert.equal(calls.some(call => call[0] === 'warning'), false, 'who trusted the folder is not asked again');
  assert.equal(calls.some(call => call[0] === 'vscode.openFolder'), false);
});

test('Project from Existing Sources can choose plain sources in a folder with a build model', async t => {
  const root = fixture(t, ['pom.xml']);
  const { vscode, commands } = fakeVscode(root, {
    executeCommand: () => ({ status: 'selected', branch: 'sources' })
  });
  const controller = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'stopped' }) }, workspaceRoots: () => [],
    configuredJdks: () => [], output: { appendLine() {} }, autoResume: false
  });
  t.after(() => controller.dispose());
  const result = await commands.get(EXISTING_SOURCES_COMMAND)({ uri: root });
  assert.equal(result.branch, 'sources');
  assert.equal(result.model, undefined);
  assert.equal(result.review.available[0].model, 'maven');
});

test('plain-source configuration retains a reviewed name, output format and selected source roots without creating files', async t => {
  const root = fixture(t, []);
  const output = path.join(root, 'new-project');
  const before = fs.readdirSync(root).sort();
  const { vscode, commands, calls } = fakeVscode(root, {
    executeCommand: () => ({ status: 'selected', branch: 'sources' }),
    configure: (id, request) => {
      assert.equal(id, EXISTING_SOURCES_CONFIGURATION_COMMAND);
      assert.equal(request.path, root);
      assert.deepEqual(request.sourceRoots.map(item => item.relative), ['src/main/java', 'src/test/resources']);
      return { status: 'selected', name: 'Standalone', location: output,
        format: 'directory', sourceRoots: ['src/main/java'] };
    }
  });
  const controller = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'stopped' }) }, workspaceRoots: () => [],
    configuredJdks: () => [], output: { appendLine() {} }, autoResume: false
  });
  t.after(() => controller.dispose());
  const result = await commands.get(EXISTING_SOURCES_COMMAND)({ uri: root });
  assert.equal(result.status, 'awaiting-configuration');
  assert.deepEqual(result.configuration.sourceRoots, ['src/main/java']);
  assert.equal(result.configuration.location, output);
  assert.equal(result.configuration.nextStep, 'libraries');
  assert.equal(result.configuration.reviewId, result.reviewId);
  assert.deepEqual(fs.readdirSync(root).sort(), before);
  assert.equal(calls.some(call => call[0] === 'vscode.openFolder' || call[0] === 'openTextDocument'), false);
});

test('plain-source Create writes a reviewed JDT project and hands its descriptor to import', async t => {
  const root = fixture(t, []);
  fs.writeFileSync(path.join(root, 'src/main/java/Example.java'), 'class Example {}\n');
  const jdk = fs.mkdtempSync(path.join(os.tmpdir(), 'rocketbrain-import-jdk-'));
  t.after(() => {
    assert.ok(path.resolve(jdk).startsWith(path.resolve(os.tmpdir()) + path.sep));
    fs.rmSync(jdk, { recursive: true, force: true });
  });
  fs.mkdirSync(path.join(jdk, 'bin'));
  fs.writeFileSync(path.join(jdk, 'release'), 'JAVA_VERSION="25.0.5"\n');
  for (const tool of ['java', 'javac']) {
    fs.writeFileSync(path.join(jdk, 'bin', tool + (process.platform === 'win32' ? '.exe' : '')), 'fixture');
  }
  const { vscode, commands, calls } = fakeVscode(root, {
    executeCommand: (id, request) => id === EXISTING_SOURCES_CHOICE_COMMAND
      ? { status: 'selected', branch: 'sources' } : id === 'vscode.openFolder' ? true : undefined,
    configure: (id, request) => {
      assert.equal(id, EXISTING_SOURCES_CONFIGURATION_COMMAND);
      assert.equal(request.creation, true);
      assert.deepEqual(request.sdkChoices, [{ name: 'JavaSE-25', path: fs.realpathSync.native(jdk) }]);
      return { status: 'selected', create: true, name: 'Standalone', location: root,
        format: 'directory', sourceRoots: ['src/main/java'], libraries: [],
        moduleName: 'Core', sdk: request.sdkChoices[0], frameworks: [] };
    }
  });
  const controller = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'stopped' }) }, workspaceRoots: () => [],
    configuredJdks: () => [{ name: 'JavaSE-25', path: jdk }],
    pendingState: pendingState(), output: { appendLine() {} }, autoResume: false
  });
  t.after(() => controller.dispose());
  const result = await commands.get(EXISTING_SOURCES_COMMAND)({ uri: root });
  assert.equal(result.status, 'created');
  assert.equal(result.handoff.status, 'opened');
  assert.equal(result.handoff.requiresContinuation, true);
  assert.ok(calls.some(call => call[0] === 'vscode.openFolder' && call[1].fsPath === root));
  assert.match(fs.readFileSync(path.join(root, '.project'), 'utf8'), /<name>Core<\/name>/);
  assert.match(fs.readFileSync(path.join(root, '.classpath'), 'utf8'), /JavaSE-25/);
  assert.equal(fs.readFileSync(path.join(root, 'src/main/java/Example.java'), 'utf8'), 'class Example {}\n');
});

test('plain-source Create offers detected Spring support and persists it through import handoff', async t => {
  const root = fixture(t, []);
  fs.writeFileSync(path.join(root, 'src/main/java/SpringConfig.java'),
    'import org.springframework.context.annotation.Configuration;\n' +
    '@Configuration public class SpringConfig {}\n');
  const jdk = fs.mkdtempSync(path.join(os.tmpdir(), 'rocketbrain-import-spring-jdk-'));
  t.after(() => fs.rmSync(jdk, { recursive: true, force: true }));
  fs.mkdirSync(path.join(jdk, 'bin'));
  fs.writeFileSync(path.join(jdk, 'release'), 'JAVA_VERSION="25.0.5"\n');
  for (const tool of ['java', 'javac']) fs.writeFileSync(path.join(jdk, 'bin',
    tool + (process.platform === 'win32' ? '.exe' : '')), 'fixture');
  let refreshes = 0;
  const { vscode, commands } = fakeVscode(root, {
    executeCommand: id => id === EXISTING_SOURCES_CHOICE_COMMAND
      ? { status: 'selected', branch: 'sources' } : id === 'vscode.openFolder' ? true : undefined,
    configure: (_id, request) => {
      assert.equal(request.frameworkScanIncomplete, false);
      assert.deepEqual(request.frameworkCandidates.map(item => item.id), ['spring']);
      assert.deepEqual(request.frameworkCandidates[0].files.map(item => item.relative),
        ['src/main/java/SpringConfig.java']);
      return { status: 'selected', create: true, name: 'Standalone', location: root,
        format: 'directory', sourceRoots: ['src/main/java'], libraries: [],
        moduleName: 'Core', sdk: request.sdkChoices[0], frameworks: ['spring'] };
    }
  });
  const controller = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'stopped' }), spring: { async refresh() { refreshes++; } } },
    workspaceRoots: () => [], configuredJdks: () => [{ name: 'JavaSE-25', path: jdk }],
    pendingState: pendingState(), output: { appendLine() {} }, autoResume: false
  });
  t.after(() => controller.dispose());
  const result = await commands.get(EXISTING_SOURCES_COMMAND)({ uri: root });
  assert.equal(result.status, 'created');
  assert.equal(refreshes, 0, 'the new workspace refreshes its own Spring model after opening');
  assert.deepEqual(JSON.parse(fs.readFileSync(result.metadataPath, 'utf8')).frameworks, ['spring']);
});

test('source import passes an incomplete framework scan to the configuration wizard', async t => {
  const root = fixture(t, []);
  for (let index = 0; index < 513; index++) {
    fs.writeFileSync(path.join(root, 'src/main/java',
      `Plain${String(index).padStart(3, '0')}.java`), `class Plain${index} {}\n`);
  }
  const { vscode, commands } = fakeVscode(root, {
    executeCommand: id => id === EXISTING_SOURCES_CHOICE_COMMAND
      ? { status: 'selected', branch: 'sources' } : undefined,
    configure: (id, request) => {
      assert.equal(id, EXISTING_SOURCES_CONFIGURATION_COMMAND);
      assert.equal(request.frameworkScanIncomplete, true);
      assert.deepEqual(request.frameworkCandidates, []);
      return { status: 'cancelled' };
    }
  });
  const controller = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'stopped' }) }, workspaceRoots: () => [],
    configuredJdks: () => [], output: { appendLine() {} }, autoResume: false
  });
  t.after(() => controller.dispose());
  const result = await commands.get(EXISTING_SOURCES_COMMAND)({ uri: root });
  assert.equal(result.status, 'cancelled');
  assert.equal(result.step, 'configuration');
});

test('plain-source Add SDK accepts a newly reviewed physical JDK and creates the selected output path', async t => {
  const root = fixture(t, []);
  fs.writeFileSync(path.join(root, 'src/main/java/Example.java'), 'class Example {}\n');
  const jdk = fs.mkdtempSync(path.join(os.tmpdir(), 'rocketbrain-import-added-jdk-'));
  t.after(() => {
    assert.ok(path.relative(os.tmpdir(), jdk).startsWith('rocketbrain-import-added-jdk-'));
    fs.rmSync(jdk, { recursive: true, force: true });
  });
  fs.mkdirSync(path.join(jdk, 'bin'));
  fs.writeFileSync(path.join(jdk, 'release'), 'JAVA_VERSION="25.0.5"\n');
  for (const tool of ['java', 'javac']) fs.writeFileSync(path.join(jdk, 'bin',
    tool + (process.platform === 'win32' ? '.exe' : '')), 'fixture');
  let host;
  host = fakeVscode(root, {
    openDialog: () => [{ fsPath: jdk }],
    executeCommand: id => id === EXISTING_SOURCES_CHOICE_COMMAND
      ? { status: 'selected', branch: 'sources' } : id === 'vscode.openFolder' ? true : undefined,
    configure: async (_id, request) => {
      assert.deepEqual(request.sdkChoices, []);
      const sdk = await host.commands.get(EXISTING_SOURCES_PICK_SDK_COMMAND)({
        reviewId: request.reviewId });
      assert.equal(sdk.name, 'JavaSE-25');
      return { status: 'selected', create: true, name: 'Standalone', location: root,
        format: 'directory', sourceRoots: ['src/main/java'], libraries: [],
        moduleName: 'Core', output: 'target/classes', sdk, frameworks: [] };
    }
  });
  let registeredJdks = [];
  host.vscode.ConfigurationTarget = { Global: 1 };
  host.vscode.workspace.getConfiguration = () => ({
    get: key => key === 'projectJdks' ? registeredJdks : undefined,
    update: async (key, value, target) => {
      assert.equal(key, 'projectJdks');
      assert.equal(target, 1);
      registeredJdks = value;
    }
  });
  const controller = registerProjectImport(host.vscode, {
    java: { getState: () => ({ state: 'stopped' }) }, workspaceRoots: () => [],
    configuredJdks: () => [], pendingState: pendingState(), output: { appendLine() {} }, autoResume: false
  });
  t.after(() => controller.dispose());
  const result = await host.commands.get(EXISTING_SOURCES_COMMAND)({ uri: root });
  assert.equal(result.status, 'created');
  assert.match(fs.readFileSync(path.join(root, '.classpath'), 'utf8'),
    /kind="output" path="target\/classes"/);
  assert.deepEqual(registeredJdks.map(item => item.name), ['JavaSE-25']);
});

test('plain-source multi-module creation opens the repository root and continues through its first JDT module', async t => {
  const root = fixture(t, []);
  const modulePaths = ['api', 'worker'];
  for (const name of modulePaths) {
    const source = path.join(root, name, 'src/main/java');
    fs.mkdirSync(source, { recursive: true });
    fs.writeFileSync(path.join(source, 'Example.java'), 'class Example {}\n');
  }
  const jdk = fs.mkdtempSync(path.join(os.tmpdir(), 'rocketbrain-import-multi-jdk-'));
  t.after(() => {
    assert.ok(path.relative(os.tmpdir(), jdk).startsWith('rocketbrain-import-multi-jdk-'));
    fs.rmSync(jdk, { recursive: true, force: true });
  });
  fs.mkdirSync(path.join(jdk, 'bin'));
  fs.writeFileSync(path.join(jdk, 'release'), 'JAVA_VERSION="25.0.5"\n');
  for (const tool of ['java', 'javac']) fs.writeFileSync(path.join(jdk, 'bin',
    tool + (process.platform === 'win32' ? '.exe' : '')), 'fixture');
  const { vscode, commands, calls } = fakeVscode(root, {
    executeCommand: id => id === EXISTING_SOURCES_CHOICE_COMMAND
      ? { status: 'selected', branch: 'sources' } : id === 'vscode.openFolder' ? true : undefined,
    configure: (_id, request) => {
      assert.deepEqual(request.sourceRoots.filter(item => item.moduleRoot !== '.')
        .map(item => item.moduleRoot), modulePaths);
      return { status: 'selected', create: true, name: 'Multi', location: root,
        format: 'directory', sourceRoots: modulePaths.map(name => name + '/src/main/java'),
        libraries: [], moduleName: 'Merged', sdk: request.sdkChoices[0], frameworks: [],
        modules: modulePaths.map(name => ({ root: name, name,
          sourceRoots: [name + '/src/main/java'], output: '.rocketbrain-out' })) };
    }
  });
  const controller = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'stopped' }) }, workspaceRoots: () => [],
    configuredJdks: () => [{ name: 'JavaSE-25', path: jdk }],
    pendingState: pendingState(), output: { appendLine() {} }, autoResume: false
  });
  t.after(() => controller.dispose());
  const result = await commands.get(EXISTING_SOURCES_COMMAND)({ uri: root });
  assert.equal(result.status, 'created');
  assert.equal(result.handoff.status, 'opened');
  assert.equal(result.handoff.root, root);
  assert.equal(result.handoff.projectRoot, path.join(root, 'api'));
  assert.ok(calls.some(call => call[0] === 'vscode.openFolder' && call[1].fsPath === root));
  assert.equal(fs.existsSync(path.join(root, 'api', '.project')), true);
  assert.equal(fs.existsSync(path.join(root, 'worker', '.project')), true);
});

test('plain-source configuration Back returns to method choice and Cancel leaves the project untouched', async t => {
  const root = fixture(t, []);
  const before = fs.readdirSync(root).sort();
  let choices = 0, configurations = 0;
  const { vscode, commands, calls } = fakeVscode(root, {
    executeCommand: () => { choices++; return { status: 'selected', branch: 'sources' }; },
    configure: () => ++configurations === 1 ? { status: 'back' } : { status: 'cancelled' }
  });
  const controller = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'stopped' }) }, workspaceRoots: () => [],
    configuredJdks: () => [], output: { appendLine() {} }, autoResume: false
  });
  t.after(() => controller.dispose());
  const result = await commands.get(EXISTING_SOURCES_COMMAND)({ uri: root });
  assert.equal(result.status, 'cancelled');
  assert.equal(result.step, 'configuration');
  assert.equal(choices, 2);
  assert.equal(configurations, 2);
  assert.deepEqual(fs.readdirSync(root).sort(), before);
  assert.equal(calls.some(call => call[0] === 'vscode.openFolder'), false);
});

test('plain-source configuration rejects changed input and invalid output before the next page', t => {
  const root = fixture(t, []);
  const review = reviewProjectSelection(root);
  const valid = { name: 'Standalone', location: path.join(root, 'new-project'),
    format: 'directory', sourceRoots: ['src/main/java'] };
  assert.equal(reviewExistingSourcesConfiguration(review, valid).nextStep, 'libraries');
  assert.throws(() => reviewExistingSourcesConfiguration(review, { ...valid, name: '../other' }), /name/);
  assert.throws(() => reviewExistingSourcesConfiguration(review, { ...valid, location: 'relative' }), /absolute/);
  assert.throws(() => reviewExistingSourcesConfiguration(review, { ...valid,
    sourceRoots: ['src/main/java', 'src/main/java'] }), /source roots/);
  assert.throws(() => reviewExistingSourcesConfiguration(review, { ...valid,
    sourceRoots: ['src/unknown'] }), /source roots/);
  fs.writeFileSync(valid.location, 'a file cannot be a project folder');
  assert.throws(() => reviewExistingSourcesConfiguration(review, valid), /physical project directory/);
  fs.unlinkSync(valid.location);
  fs.rmdirSync(path.join(root, 'src', 'main', 'java'));
  assert.throws(() => reviewExistingSourcesConfiguration(review, valid), /changed/);
});

test('Project from Existing Sources cancel and stale review leave the workspace unchanged', async t => {
  const root = fixture(t, ['pom.xml']);
  const before = fs.readFileSync(path.join(root, 'pom.xml'), 'utf8');
  for (const options of [
    { openDialog: () => undefined },
    { openDialog: () => [{ fsPath: root, scheme: 'file' }],
      executeCommand: () => ({ status: 'cancelled' }) }
  ]) {
    const { vscode, commands, calls } = fakeVscode(root, options);
    const controller = registerProjectImport(vscode, {
      java: { getState: () => ({ state: 'stopped' }) }, workspaceRoots: () => [],
      configuredJdks: () => [], output: { appendLine() {} }, autoResume: false
    });
    t.after(() => controller.dispose());
    const result = await commands.get(EXISTING_SOURCES_COMMAND)();
    assert.equal(result.status, 'cancelled');
    assert.equal(calls.some(call => call[0] === 'vscode.openFolder'), false);
    assert.equal(fs.readFileSync(path.join(root, 'pom.xml'), 'utf8'), before);
  }
  const { vscode, commands, calls } = fakeVscode(root, {
    openDialog: () => [{ fsPath: root, scheme: 'file' }],
    executeCommand: (_id, request) => {
      fs.writeFileSync(path.join(root, 'pom.xml'), '<project>changed during review</project>');
      return { status: 'selected', branch: 'external', file: request.models[0].file, model: 'maven' };
    }
  });
  const controller = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'stopped' }) }, workspaceRoots: () => [],
    configuredJdks: () => [], output: { appendLine() {} }, autoResume: false
  });
  t.after(() => controller.dispose());
  const result = await commands.get(EXISTING_SOURCES_COMMAND)();
  assert.equal(result.status, 'error');
  assert.match(result.message, /changed/);
  assert.equal(calls.some(call => call[0] === 'vscode.openFolder'), false);
});

test('Project from Existing Sources invalidates a changed plain Java source before continuing', async t => {
  const root = fixture(t, []);
  const source = path.join(root, 'src', 'main', 'java', 'Example.java');
  fs.writeFileSync(source, 'class Example {}');
  const { vscode, commands, calls } = fakeVscode(root, {
    executeCommand: () => {
      fs.writeFileSync(source, 'class Example { int value; }');
      return { status: 'selected', branch: 'sources' };
    }
  });
  const controller = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'stopped' }) }, workspaceRoots: () => [],
    configuredJdks: () => [], output: { appendLine() {} }, autoResume: false
  });
  t.after(() => controller.dispose());
  const result = await commands.get(EXISTING_SOURCES_COMMAND)({ uri: root });
  assert.equal(result.status, 'error');
  assert.match(result.message, /changed/);
  assert.equal(calls.some(call => call[0] === 'vscode.openFolder' || call[0] === 'openTextDocument'), false);
});

test('Open Project routes a selected Maven descriptor through the question about trust to the Java import', async t => {
  const root = fixture(t, ['pom.xml']);
  const { vscode, calls, project } = fakeVscode(root);
  let synced = 0;
  const controller = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'running', javaHome: 'test JDK' }) },
    workspaceRoots: () => [root], configuredJdks: () => [],
    resyncProject: async options => { synced++; assert.equal(options.expectedModel, 'maven');
      return { projects: [project] }; },
    chooseProject: async () => project, getSnapshot: () => ({ projects: [project] }),
    refresh: async () => ({ projects: [project] }), output: { appendLine() {} }
  });
  t.after(() => controller.dispose());
  const result = await controller.openProject({ uri: path.join(root, 'pom.xml') });
  assert.equal(result.status, 'imported');
  assert.equal(synced, 1);
  assert.ok(calls.some(call => call[0] === 'information' && call.includes('Open as Project')));
  assert.ok(calls.findIndex(call => call[0] === 'information' && call.includes('Open as Project')) <
    calls.findIndex(call => call[0] === 'rocketbrain.desktop.projectTrustDialog'));
  assert.equal(calls.some(call => call[0] === 'warning'), false, 'the folder is open and trusted');
  assert.equal(calls.some(call => call[0] === 'vscode.openFolder'), false);
});

test('a Maven root whose modules are not proven is imported with the projects that the engine made of it', async t => {
  const root = fixture(t, ['pom.xml']), core = path.join(root, 'core'), own = '<groupId>demo</groupId><artifactId>all</artifactId><version>1</version>';
  fs.mkdirSync(path.join(core, 'src', 'main', 'java'), { recursive: true });
  fs.writeFileSync(path.join(root, 'pom.xml'), `<project>${own}<packaging>pom</packaging><modules><module>core</module><module>away</module></modules></project>`);
  fs.writeFileSync(path.join(core, 'pom.xml'), `<project><parent>${own}</parent><artifactId>core</artifactId></project>`);
  const { vscode, calls, project } = fakeVscode(root), uriOf = folder => pathToFileURL(folder).href;
  // As the list of projects has them: the root is there without natures (workbench-model.js), the module as a project of Java.
  const projects = [{ ...project, id: 'root', uri: uriOf(root), root, natures: [], tool: 'maven', buildOnly: true, packaging: 'pom', sourceRoots: [], libraries: [] },
    { ...project, id: 'core', uri: uriOf(core), root: core, name: 'core', sourceRoots: [{ path: path.join(core, 'src', 'main', 'java'), packages: [] }] }];
  const answer = found => registerProjectImport(vscode, { java: { getState: () => ({ state: 'running', javaHome: 'test JDK' }) }, workspaceRoots: () => [root], configuredJdks: () => [],
    resyncProject: async () => ({ projects: found }), chooseProject: async () => project, getSnapshot: () => ({ projects: found }), refresh: async () => ({ projects: found }), output: { appendLine() {} }, autoResume: false });
  const service = answer(projects); t.after(() => service.dispose());
  assert.equal((await service.importProject({ uri: root })).status, 'imported');
  assert.ok(calls.some(call => call[0] === 'information' && / imported\. 1 project components and 1 source roots /u.test(call[1])), JSON.stringify(calls));
  service.dispose(); const empty = answer([]); t.after(() => empty.dispose());
  assert.match((await empty.importProject({ uri: root }).catch(error => error)).message, /did not report the reviewed project/u);
});

test('Open Project can open only pom.xml without importing the Maven project', async t => {
  const root = fixture(t, ['pom.xml']), pom = path.join(root, 'pom.xml');
  const { vscode, calls } = fakeVscode(root, {
    information: (_message, _options, ...actions) => {
      assert.deepEqual(actions, ['Open as Project', 'Open as File']);
      return 'Open as File';
    }
  });
  const controller = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'stopped' }) },
    workspaceRoots: () => [], configuredJdks: () => [],
    resyncProject: async () => { throw Error('Open as File must not import Maven.'); }
  });
  t.after(() => controller.dispose());
  assert.deepEqual(await controller.openProject({ uri: pom }), { status: 'opened-file', path: pom });
  assert.deepEqual(calls.filter(call => call[0] === 'vscode.open').map(call => call[1].fsPath), [pom]);
  assert.equal(calls.some(call => call[0] === 'warning' || call[0] === 'vscode.openFolder'), false);
});

test('cancelling pom.xml Open as Project leaves the current project untouched', async t => {
  const root = fixture(t, ['pom.xml']), pom = path.join(root, 'pom.xml');
  const { vscode, calls } = fakeVscode(root, { information: () => undefined });
  const controller = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'running' }) },
    workspaceRoots: () => [root], configuredJdks: () => [],
    resyncProject: async () => { throw Error('Cancel must not import Maven.'); }
  });
  t.after(() => controller.dispose());
  assert.deepEqual(await controller.openProject({ uri: pom }),
    { status: 'cancelled', step: 'open-as-project', path: pom });
  assert.equal(calls.some(call => ['warning', 'vscode.open', 'vscode.openFolder',
    'openTextDocument'].includes(call[0])), false);
});

test('Home Open opens an ordinary file as a file without starting Java import', async t => {
  const root = fixture(t, [], { conventionalSources: false });
  const file = path.join(root, 'notes.txt');
  fs.writeFileSync(file, 'A standalone note');
  const { vscode, calls } = fakeVscode(root, { openDialog: () => [vscode.Uri.file(file)] });
  const controller = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'stopped' }) },
    workspaceRoots: () => [], configuredJdks: () => [],
    resyncProject: async () => { throw Error('A standalone file must not start Java import.'); }
  });
  t.after(() => controller.dispose());
  assert.deepEqual(await controller.openProject(), { status: 'opened-file', path: file });
  assert.deepEqual(calls.filter(call => call[0] === 'vscode.open').map(call => call[1].fsPath), [file]);
  assert.equal(calls.some(call => call[0] === 'vscode.openFolder' || call[0] === 'warning'), false);
});

test('Home Open rejects a nonlocal file URI before opening an editor or project', async t => {
  const root = fixture(t, [], { conventionalSources: false });
  const { vscode, calls } = fakeVscode(root, {
    openDialog: () => [{ scheme: 'remote', fsPath: path.join(root, 'notes.txt') }]
  });
  const controller = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'stopped' }) },
    workspaceRoots: () => [], configuredJdks: () => []
  });
  t.after(() => controller.dispose());
  await assert.rejects(controller.openProject(), /local file or project directory/);
  assert.equal(calls.some(call => call[0] === 'vscode.open' || call[0] === 'vscode.openFolder'), false);
});

test('missing local recent project enters a folder-only locator without opening or changing the old path', async t => {
  const root = fixture(t, [], { conventionalSources: false });
  const missing = path.join(path.dirname(root), 'moved-project-' + path.basename(root));
  const pickerOptions = [];
  const { vscode, calls } = fakeVscode(root, {
    openDialog: options => { pickerOptions.push(options); return [vscode.Uri.file(root)]; }
  });
  const controller = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'stopped' }) },
    workspaceRoots: () => [], configuredJdks: () => [],
    resyncProject: async () => { throw Error('A plain folder must not import Java.'); }
  });
  t.after(() => controller.dispose());
  assert.deepEqual(await controller.openProject({ uri: missing, origin: 'recent' }),
    { status: 'missing', root: missing });
  assert.equal(calls.some(call => call[0] === 'vscode.openFolder'), false);
  const repaired = await controller.openProject({ repairMissingRecent: true });
  assert.equal(repaired.status, 'opened');
  assert.equal(repaired.root, root);
  assert.equal(pickerOptions[0].title, 'Locate Recent Project');
  assert.equal(pickerOptions[0].canSelectFiles, false);
  assert.equal(pickerOptions[0].canSelectFolders, true);
  assert.equal(calls.filter(call => call[0] === 'vscode.openFolder').length, 1);
});

test('cancelled recent-project locator never opens a folder', async t => {
  const root = fixture(t, [], { conventionalSources: false });
  const { vscode, calls } = fakeVscode(root, { openDialog: () => undefined });
  const controller = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'stopped' }) },
    workspaceRoots: () => [], configuredJdks: () => []
  });
  t.after(() => controller.dispose());
  assert.deepEqual(await controller.openProject({ repairMissingRecent: true }),
    { status: 'cancelled', step: 'selection' });
  assert.equal(calls.some(call => call[0] === 'vscode.openFolder'), false);
});

test('Open Project opens an ordinary folder in the chosen window without Java import', async t => {
  const root = fixture(t, []);
  const other = path.dirname(root);
  const { vscode, calls } = fakeVscode(root, { quickPick: items => items[1] });
  const controller = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'stopped' }) },
    workspaceRoots: () => [other], configuredJdks: () => [],
    resyncProject: async () => { throw Error('A plain folder must not execute Java import.'); },
    output: { appendLine() {} }
  });
  t.after(() => controller.dispose());
  const result = await controller.openProject();
  assert.deepEqual(result, { status: 'opened', root, model: 'folder' });
  assert.equal(calls.filter(call => call[0] === 'vscode.openFolder').length, 1);
  assert.equal(calls.find(call => call[0] === 'vscode.openFolder')[2].forceNewWindow, true);
});

test('Java Open project in setting applies to plain folders and reviewed Maven imports', async t => {
  const other = fixture(t, [], { conventionalSources: false });
  for (const [openProjectIn, newWindow] of [['newWindow', true], ['thisWindow', false]]) {
    for (const files of [[], ['pom.xml']]) {
      const root = fixture(t, files, { conventionalSources: false });
      const { vscode, calls } = fakeVscode(root, {
        openProjectIn, quickPick: () => { throw Error('The saved window policy must avoid prompting.'); }
      });
      const controller = registerProjectImport(vscode, {
        java: { getState: () => ({ state: 'stopped' }) },
        workspaceRoots: () => [other], configuredJdks: () => [],
        pendingState: pendingState(), autoResume: false
      });
      t.after(() => controller.dispose());
      const result = await controller.openProject({ uri: root });
      assert.equal(result.status, 'opened');
      const open = calls.find(call => call[0] === 'vscode.openFolder');
      assert.equal(open[2].forceNewWindow, newWindow);
    }
  }
});

test('Open Project reviews a nested Maven module and resumes its import under the repository root', async t => {
  const root = fixture(t, []);
  fs.writeFileSync(path.join(root, 'src', 'main', 'java', 'Example.java'), 'class Example {}');
  const nested = path.join(root, 'service');
  fs.mkdirSync(nested);
  fs.writeFileSync(path.join(nested, 'pom.xml'), '<project/>');
  const stored = pendingState();
  const { vscode, calls } = fakeVscode(root);
  const controller = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'stopped' }) },
    workspaceRoots: () => [], configuredJdks: () => [],
    resyncProject: async () => { throw Error('A nested build must not import the repository root.'); },
    pendingState: stored, autoResume: false, output: { appendLine() {} }
  });
  t.after(() => controller.dispose());
  const result = await controller.openProject({ uri: root, openInNewWindow: false });
  assert.deepEqual(result, { status: 'opened', root, projectRoot: nested, requiresContinuation: true });
  assert.equal(calls.filter(call => call[0] === 'vscode.openFolder').length, 1);
  assert.equal(calls.find(call => call[0] === 'vscode.openFolder')[1].fsPath, root);
  assert.equal(stored.values.size, 1);
  const pending = [...stored.values.values()][0];
  assert.equal(pending.root, root);
  assert.equal(pending.projectRoot, nested);
  assert.equal(pending.selected, path.join(nested, 'pom.xml'));

  const next = fakeVscode(root);
  const imported = { ...next.project, root: nested, uri: pathToFileURL(nested).href,
    sourceRoots: [{ path: path.join(nested, 'src', 'main', 'java'), scope: 'main' }] };
  let synced = 0;
  const continuationStates = [];
  const resumed = registerProjectImport(next.vscode, {
    java: { getState: () => ({ state: 'running' }) },
    workspaceRoots: () => [root], configuredJdks: () => [],
    resyncProject: async options => {
      synced++;
      assert.equal(options.projectUri, pathToFileURL(nested).href);
      assert.equal(options.configurationFile, path.join(nested, 'pom.xml'));
      return { projects: [imported] };
    },
    pendingState: stored, autoResume: false,
    onContinuationState: value => continuationStates.push(value),
    output: { appendLine() {} }
  });
  t.after(() => resumed.dispose());
  assert.equal((await resumed.resumePendingImport()).status, 'imported');
  assert.equal(synced, 1);
  assert.equal(stored.values.size, 0);
  assert.ok(continuationStates.some(value => value?.root === root && value.projectRoot === nested &&
    value.state === 'syncing'));
  assert.equal(continuationStates.at(-1), null);
});

test('Open Project keeps a repository root open when bounded Java discovery exceeds its depth limit', async t => {
  const root = fixture(t, []);
  let deep = root;
  for (let depth = 0; depth < 34; depth++) {
    deep = path.join(deep, 's' + depth);
    fs.mkdirSync(deep);
  }
  fs.writeFileSync(path.join(deep, 'Deep.java'), 'class Deep {}');
  assert.throws(() => reviewProjectSelection(root), /no deeper than 32 levels/);
  const { vscode, calls } = fakeVscode(root);
  const controller = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'stopped' }) },
    workspaceRoots: () => [], configuredJdks: () => [],
    resyncProject: async () => { throw Error('Bounded discovery must not start Java import.'); },
    output: { appendLine() {} }
  });
  t.after(() => controller.dispose());
  const result = await controller.openProject({ uri: root, openInNewWindow: false });
  assert.deepEqual(result, { status: 'opened', root, model: 'folder' });
  assert.equal(calls.filter(call => call[0] === 'vscode.openFolder').length, 1);
  assert.ok(calls.some(call => call[0] === 'information' && /bounded nested build scan was incomplete/.test(call[1])));
});

test('nested model review is bounded and rejects a descriptor changed during selection', async t => {
  const root = fixture(t, []);
  const nested = path.join(root, 'apps', 'service');
  fs.mkdirSync(nested, { recursive: true });
  const pom = path.join(nested, 'pom.xml');
  fs.writeFileSync(pom, '<project/>');
  const gradle = path.join(root, 'tools', 'build.gradle');
  fs.mkdirSync(path.dirname(gradle));
  fs.writeFileSync(gradle, 'plugins { id "java" }');
  fs.mkdirSync(path.join(root, 'target'));
  fs.writeFileSync(path.join(root, 'target', 'pom.xml'), '<project/>');
  const reviewed = reviewNestedBuilds(root);
  assert.deepEqual(reviewed.candidates.map(item => item.file),
    [path.join('apps', 'service', 'pom.xml'), path.join('tools', 'build.gradle')]);
  assert.equal(reviewed.truncated, false);
  const { vscode, calls } = fakeVscode(root, { quickPick: rows => {
    fs.writeFileSync(pom, '<project>changed</project>');
    return rows[0];
  } });
  const controller = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'running' }) },
    workspaceRoots: () => [root], configuredJdks: () => [],
    resyncProject: async () => { throw Error('A stale nested model must not sync.'); },
    output: { appendLine() {} }
  });
  t.after(() => controller.dispose());
  await assert.rejects(controller.openProject({ uri: root }), /nested project list changed/i);
  assert.equal(calls.some(call => call[0] === 'vscode.openFolder'), false);
});

test('nested Gradle selection imports only the chosen module and cancellation leaves the repository unopened', async t => {
  const root = fixture(t, []);
  const maven = path.join(root, 'backend');
  const gradle = path.join(root, 'frontend');
  fs.mkdirSync(maven);
  fs.mkdirSync(gradle);
  fs.writeFileSync(path.join(maven, 'pom.xml'), '<project/>');
  fs.writeFileSync(path.join(gradle, 'build.gradle'), 'plugins { id "java" }');
  const cancelled = fakeVscode(root, { quickPick: () => undefined });
  const first = registerProjectImport(cancelled.vscode, {
    java: { getState: () => ({ state: 'running' }) }, workspaceRoots: () => [root],
    configuredJdks: () => [], output: { appendLine() {} }
  });
  t.after(() => first.dispose());
  assert.deepEqual(await first.openProject({ uri: root }),
    { status: 'cancelled', step: 'nested-model', root });
  assert.equal(cancelled.calls.some(call => call[0] === 'vscode.openFolder' || call[0] === 'warning'), false);

  const selected = fakeVscode(root, { quickPick: rows => rows.find(row => row.descriptor?.model === 'gradle') });
  const project = { ...selected.project, root: gradle, uri: pathToFileURL(gradle).href, tool: 'gradle',
    natures: ['org.eclipse.buildship.core.gradleprojectnature'] };
  let synced = 0;
  const second = registerProjectImport(selected.vscode, {
    java: { getState: () => ({ state: 'running', javaHome: 'fixture JDK' }) },
    workspaceRoots: () => [root], configuredJdks: () => [],
    resyncProject: async options => {
      synced++;
      assert.equal(options.projectUri, pathToFileURL(gradle).href);
      assert.equal(options.configurationFile, path.join(gradle, 'build.gradle'));
      assert.equal(options.expectedModel, 'gradle');
      return { projects: [project] };
    }, output: { appendLine() {} }
  });
  t.after(() => second.dispose());
  const imported = await second.openProject({ uri: root });
  assert.equal(imported.status, 'imported');
  assert.equal(imported.tool, 'gradle');
  assert.equal(synced, 1);
  assert.equal(selected.calls.some(call => call[0] === 'vscode.openFolder'), false);
});

function independentNestedBuilds(t, { betaGradle = false } = {}) {
  const root = fixture(t, [], { conventionalSources: false });
  for (const name of ['alpha', 'beta']) {
    const directory = path.join(root, name);
    fs.mkdirSync(path.join(directory, 'src', 'main', 'java'), { recursive: true });
    if (name === 'beta' && betaGradle) {
      fs.writeFileSync(path.join(directory, 'build.gradle'), 'plugins { id "java" }');
    } else {
      fs.writeFileSync(path.join(directory, 'pom.xml'),
        `<project><modelVersion>4.0.0</modelVersion><groupId>fixture</groupId>` +
        `<artifactId>${name}</artifactId><version>1</version></project>`);
    }
    fs.writeFileSync(path.join(directory, 'src', 'main', 'java', name + '.java'),
      `class ${name} {}`);
  }
  return root;
}

function nestedBuildObservation(options) {
  const projectRoot = fileURLToPath(options.projectUri);
  return { projects: [{ id: projectRoot, uri: options.projectUri, root: projectRoot,
    name: path.basename(projectRoot), tool: options.expectedModel,
    natures: [options.expectedModel === 'gradle'
      ? 'org.eclipse.buildship.core.gradleprojectnature' : 'org.eclipse.m2e.core.maven2Nature'],
    sourceRoots: [{ path: path.join(projectRoot, 'src', 'main', 'java'),
      name: 'src/main/java', scope: 'main', packages: [] }] }] };
}

test('imports selected independent nested roots after opening one repository window', async t => {
  const root = independentNestedBuilds(t, { betaGradle: true }), state = pendingState(), sync = [];
  let roots = [];
  const firstWindow = fakeVscode(root, {
    quickPick: (items, config) => config?.canPickMany ? items.filter(item => item.descriptor) : items[0],
    executeCommand: name => name === 'vscode.openFolder' ? true : undefined
  });
  const first = registerProjectImport(firstWindow.vscode, {
    java: { getState: () => ({ state: 'stopped' }) }, workspaceRoots: () => roots,
    configuredJdks: () => [], pendingState: state, autoResume: false,
    output: { appendLine() {} }
  });
  t.after(() => first.dispose());
  const opened = await first.openProject({ uri: root, openInNewWindow: true, origin: 'clone' });
  assert.equal(opened.status, 'opened');
  assert.equal(opened.requiresContinuation, true);
  assert.equal(opened.selected, 2);
  assert.equal(firstWindow.calls.filter(call => call[0] === 'vscode.openFolder').length, 1);
  assert.equal(state.values.size, 1);
  const queued = [...state.values.values()][0];
  assert.equal(queued.fingerprint, reviewNestedBuilds(root).fingerprint);
  assert.deepEqual(queued.selected.map(item => item.file),
    [path.join('alpha', 'pom.xml'), path.join('beta', 'build.gradle')]);

  roots = [root];
  const nextWindow = fakeVscode(root);
  const resumed = registerProjectImport(nextWindow.vscode, {
    java: { getState: () => ({ state: 'running', javaHome: 'fixture JDK' }) },
    workspaceRoots: () => roots, configuredJdks: () => [], pendingState: state,
    autoResume: false, output: { appendLine() {} },
    resyncProject: async options => { sync.push(options); return nestedBuildObservation(options); }
  });
  t.after(() => resumed.dispose());
  const result = await resumed.resumeNestedBuildImport();
  assert.equal(result.status, 'imported', result.message);
  assert.equal(result.completed, 2);
  assert.deepEqual(result.outcomes.map(item => item.file),
    [path.join('alpha', 'pom.xml'), path.join('beta', 'build.gradle')]);
  assert.deepEqual(sync.map(item => item.configurationFile),
    [path.join(root, 'alpha', 'pom.xml'), path.join(root, 'beta', 'build.gradle')]);
  assert.equal(state.values.size, 0);
});

test('nested import stops on a failed root and resumes only that root', async t => {
  const root = independentNestedBuilds(t), state = pendingState(), synced = [];
  let failBeta = true;
  const { vscode, commands } = fakeVscode(root, {
    quickPick: (items, config) => config?.canPickMany ? items.filter(item => item.descriptor) : items[0]
  });
  const controller = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'running', javaHome: 'fixture JDK' }) },
    workspaceRoots: () => [root], configuredJdks: () => [], pendingState: state,
    autoResume: false, output: { appendLine() {} },
    resyncProject: async options => {
      const name = path.basename(fileURLToPath(options.projectUri));
      synced.push(name);
      if (name === 'beta' && failBeta) { failBeta = false; throw Error('Temporary build failure'); }
      return nestedBuildObservation(options);
    }
  });
  t.after(() => controller.dispose());
  const first = await controller.openProject({ uri: root });
  assert.equal(first.status, 'error');
  assert.equal([...state.values.values()][0].completed, 1);
  assert.deepEqual(synced, ['alpha', 'beta']);
  const resumed = await commands.get(IMPORT_COMMAND)();
  assert.equal(resumed.status, 'imported', resumed.message);
  assert.deepEqual(synced, ['alpha', 'beta', 'beta']);
  assert.equal(state.values.size, 0);
});

test('nested Safe Mode holds both roots until an explicit trusted import', async t => {
  const root = independentNestedBuilds(t), state = pendingState(), synced = [];
  const firstWindow = fakeVscode(root, {
    quickPick: (items, config) => config?.canPickMany ? items.filter(item => item.descriptor) : items[0]
  });
  const first = registerProjectImport(firstWindow.vscode, {
    java: { getState: () => ({ state: 'stopped' }) }, workspaceRoots: () => [],
    configuredJdks: () => [], pendingState: state, autoResume: false,
    output: { appendLine() {} }
  });
  t.after(() => first.dispose());
  const opened = await first.openProject({ uri: root, safeMode: true, openInNewWindow: true });
  assert.equal(opened.status, 'opened');
  assert.equal(opened.safeMode, true);

  const secondWindow = fakeVscode(root);
  const resumed = registerProjectImport(secondWindow.vscode, {
    java: { getState: () => ({ state: 'running', javaHome: 'fixture JDK' }) },
    workspaceRoots: () => [root], configuredJdks: () => [], pendingState: state,
    autoResume: false, output: { appendLine() {} },
    resyncProject: async options => { synced.push(options); return nestedBuildObservation(options); }
  });
  t.after(() => resumed.dispose());
  assert.equal((await resumed.resumeNestedBuildImport()).status, 'trust-needed');
  assert.equal(synced.length, 0);
  assert.equal((await secondWindow.commands.get(IMPORT_COMMAND)()).status, 'imported');
  assert.equal(synced.length, 2);
  assert.equal(state.values.size, 0);
});

test('nested import preserves completed outcomes when a later build descriptor changes', async t => {
  const root = independentNestedBuilds(t), state = pendingState(), synced = [];
  const writeState = state.update;
  state.update = async (key, value) => {
    await writeState(key, value);
    if (value?.completed === 1) {
      fs.writeFileSync(path.join(root, 'beta', 'pom.xml'), '<project>changed</project>');
    }
  };
  const { vscode, commands } = fakeVscode(root, {
    quickPick: (items, config) => config?.canPickMany ? items.filter(item => item.descriptor) : items[0],
    warning: (_message, actions) => actions.includes('Stop Import') ? 'Stop Import' : 'Continue'
  });
  const controller = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'running', javaHome: 'fixture JDK' }) },
    workspaceRoots: () => [root], configuredJdks: () => [], pendingState: state,
    autoResume: false, output: { appendLine() {} },
    resyncProject: async options => {
      synced.push(path.basename(fileURLToPath(options.projectUri)));
      return nestedBuildObservation(options);
    }
  });
  t.after(() => controller.dispose());
  const result = await controller.openProject({ uri: root });
  assert.equal(result.status, 'error');
  assert.match(result.message, /nested build list changed/i);
  assert.deepEqual(synced, ['alpha']);
  const record = [...state.values.values()][0];
  assert.equal(record.completed, 1);
  assert.equal(record.outcomes.length, 1);
  assert.equal(record.reason, 'model');
  const stopped = await commands.get(CANCEL_PENDING_COMMAND)();
  assert.equal(stopped.status, 'stopped');
  assert.equal(stopped.completed, 1);
  assert.equal(state.values.size, 0);
  assert.equal(fs.existsSync(path.join(root, 'alpha', 'pom.xml')), true);
});

test('one nested directory with two descriptors retains one-model selection', async t => {
  const root = fixture(t, [], { conventionalSources: false });
  const nested = path.join(root, 'service');
  fs.mkdirSync(nested);
  fs.writeFileSync(path.join(nested, 'build.gradle'), 'plugins { id "java" }');
  fs.writeFileSync(path.join(nested, 'build.gradle.kts'), 'plugins { java }');
  let canPickMany;
  const { vscode } = fakeVscode(root, { quickPick: (_items, config) => {
    canPickMany = config?.canPickMany; return undefined;
  } });
  const controller = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'stopped' }) },
    workspaceRoots: () => [], configuredJdks: () => [], output: { appendLine() {} }
  });
  t.after(() => controller.dispose());
  assert.equal((await controller.openProject({ uri: root })).status, 'cancelled');
  assert.equal(canPickMany, undefined);
});

test('a nested Maven reactor offers its parent as one project model', async t => {
  const root = fixture(t, [], { conventionalSources: false });
  const parent = path.join(root, 'service'), child = path.join(parent, 'api');
  fs.mkdirSync(child, { recursive: true });
  const gav = '<groupId>fixture</groupId><artifactId>service</artifactId><version>1</version>';
  fs.writeFileSync(path.join(parent, 'pom.xml'),
    `<project>${gav}<packaging>pom</packaging><modules><module>api</module></modules></project>`);
  fs.writeFileSync(path.join(child, 'pom.xml'),
    `<project><parent>${gav}</parent><artifactId>api</artifactId></project>`);
  assert.equal(reviewNestedBuilds(root).candidates.length, 2);
  let choices, canPickMany;
  const { vscode } = fakeVscode(root, { quickPick: (items, config) => {
    choices = items.filter(item => item.descriptor).map(item => item.descriptor.file);
    canPickMany = config?.canPickMany;
    return undefined;
  } });
  const controller = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'stopped' }) },
    workspaceRoots: () => [], configuredJdks: () => [], output: { appendLine() {} }
  });
  t.after(() => controller.dispose());
  assert.equal((await controller.openProject({ uri: root })).status, 'cancelled');
  assert.deepEqual(choices, [path.join('service', 'pom.xml')]);
  assert.equal(canPickMany, undefined);
});

test('a repository root build keeps the existing root import flow', async t => {
  const root = fixture(t, ['build.gradle'], { conventionalSources: false });
  for (const name of ['alpha', 'beta']) {
    const directory = path.join(root, name);
    fs.mkdirSync(directory);
    fs.writeFileSync(path.join(directory, 'build.gradle'), 'plugins { id "java" }');
  }
  let nestedChoice = false;
  const state = pendingState();
  const { vscode } = fakeVscode(root, { quickPick: (_items, config) => {
    if (config?.title?.includes('Nested Java Projects')) nestedChoice = true;
    return undefined;
  } });
  const controller = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'stopped' }) },
    workspaceRoots: () => [root], configuredJdks: () => [], pendingState: state,
    autoResume: false, output: { appendLine() {} }
  });
  t.after(() => controller.dispose());
  const result = await controller.openProject({ uri: root, safeMode: true });
  assert.equal(result.status, 'opened');
  assert.equal(result.safeMode, true);
  assert.equal(nestedChoice, false);
  assert.equal(state.values.size, 1);
});

test('a changed nested descriptor holds the queued repository for model review', async t => {
  const root = fixture(t, []);
  const nested = path.join(root, 'service');
  fs.mkdirSync(nested);
  const pom = path.join(nested, 'pom.xml');
  fs.writeFileSync(pom, '<project/>');
  const stored = pendingState();
  const firstWindow = fakeVscode(root);
  const first = registerProjectImport(firstWindow.vscode, {
    java: { getState: () => ({ state: 'stopped' }) },
    workspaceRoots: () => [], configuredJdks: () => [],
    pendingState: stored, autoResume: false, output: { appendLine() {} }
  });
  t.after(() => first.dispose());
  assert.equal((await first.openProject({ uri: root, openInNewWindow: true })).requiresContinuation, true);
  assert.equal(stored.values.size, 1);
  fs.writeFileSync(pom, '<project>changed</project>');
  let synced = 0;
  const nextWindow = fakeVscode(root);
  const resumed = registerProjectImport(nextWindow.vscode, {
    java: { getState: () => ({ state: 'running' }) },
    workspaceRoots: () => [root], configuredJdks: () => [],
    resyncProject: async () => { synced++; return { projects: [] }; },
    pendingState: stored, autoResume: false, output: { appendLine() {} }
  });
  t.after(() => resumed.dispose());
  assert.equal((await resumed.resumePendingImport()).status, 'error');
  assert.equal(synced, 0);
  assert.equal(stored.values.size, 1);
  assert.equal([...stored.values.values()][0].reason, 'model');
});

test('offers the observed Maven and Eclipse models for one folder', t => {
  const root = fixture(t, ['pom.xml', '.project']);
  const directory = reviewProjectSelection(root);
  assert.deepEqual(directory.available.map(item => item.model), ['maven', 'eclipse']);
  assert.equal(directory.ambiguous, true);
  const eclipse = reviewProjectSelection(path.join(root, '.project'));
  assert.deepEqual(eclipse.available.map(item => item.model), ['eclipse']);
  assert.equal(eclipse.ambiguous, true);
});

test('rejects unsupported selected files and stale build reviews', t => {
  const root = fixture(t);
  fs.writeFileSync(path.join(root, 'notes.txt'), 'notes');
  assert.throws(() => reviewProjectSelection(path.join(root, 'notes.txt')), /Maven, Gradle or Eclipse/);
  const reviewed = reviewProjectSelection(root);
  fs.writeFileSync(path.join(root, 'pom.xml'), '<project>changed</project>');
  assert.throws(() => verifyProjectReview(reviewed), /changed/);
});

test('rejects an edited Eclipse descriptor before executing import', t => {
  const root = fixture(t, ['.project']);
  const reviewed = reviewProjectSelection(root);
  fs.writeFileSync(path.join(root, '.project'), '<projectDescription><name>other</name></projectDescription>');
  assert.throws(() => verifyProjectReview(reviewed), /changed/);
});

test('reviews a physical existing Java source folder and invalidates changed source evidence', t => {
  const root = fixture(t, []);
  const javaFile = path.join(root, 'src', 'main', 'java', 'Example.java');
  fs.writeFileSync(javaFile, 'class Example {}');
  const review = reviewProjectSelection(root);
  assert.equal(review.available.length, 0);
  assert.equal(review.existingSources.triggerFile, javaFile);
  assert.equal(review.existingSources.javaFiles, 1);
  verifyProjectReview(review);
  fs.writeFileSync(javaFile, 'class Changed {}');
  assert.throws(() => verifyProjectReview(review), /changed/);
});

test('nested build files prevent unmanaged source import', async t => {
  const root = fixture(t, []);
  fs.writeFileSync(path.join(root, 'src', 'main', 'java', 'Example.java'), 'class Example {}');
  const nested = path.join(root, 'module');
  fs.mkdirSync(nested);
  fs.writeFileSync(path.join(nested, 'pom.xml'), '<project/>');
  const { vscode, project } = fakeVscode(root);
  let synced = 0, refreshed = 0;
  const controller = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'running' }), start: async () => ({ state: 'running' }) },
    workspaceRoots: () => [root], resyncProject: async () => { synced++; return { projects: [project] }; },
    chooseProject: async () => project, getSnapshot: () => ({ projects: [project] }),
    refresh: async () => { refreshed++; return { projects: [project] }; },
    configuredJdks: () => [], output: { appendLine() {} }
  });
  assert.equal((await controller.importProject({ uri: root })).status, 'unsupported');
  assert.equal(synced, 0);
  assert.equal(refreshed, 0);
  controller.dispose();
});

test('imports a reviewed project only after confirmation and shows observed source roots', async t => {
  const root = fixture(t), { vscode, commands, project } = fakeVscode(root);
  const sync = [];
  const controller = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'running', javaHome: path.join(root, 'jdk') }), start: async () => ({ state: 'running' }) },
    workspaceRoots: () => [root], resyncProject: async options => { sync.push(options); return { projects: [project] }; },
    chooseProject: async () => project, getSnapshot: () => ({ projects: [project] }), refresh: async () => {},
    configuredJdks: () => [], output: { appendLine() {} }
  });
  assert.ok(commands.has(IMPORT_COMMAND));
  assert.ok(commands.has(ROOTS_COMMAND));
  const result = await controller.importProject({ uri: root });
  assert.equal(result.status, 'imported');
  assert.equal(sync.length, 1);
  assert.equal(sync[0].configurationFile, path.join(root, 'pom.xml'));
  assert.equal(sync[0].expectedDescriptorDigest, reviewProjectSelection(root).available[0].digest);
  assert.equal(sync[0].allowProjectExecution, true);
  assert.equal(sync[0].expectedFingerprint, reviewProjectSelection(root).fingerprint);
  assert.equal((await controller.reviewSourceRoots({ projectUri: project.uri })).count, 1);
  controller.dispose();
  assert.equal(commands.size, 0);
});

test('starts an already configured engine after trust instead of requiring setup from a stopped status', async t => {
  const root = fixture(t), { vscode, project } = fakeVscode(root);
  let engineState = 'stopped', starts = 0, syncs = 0;
  const controller = registerProjectImport(vscode, {
    java: { getState: () => ({ state: engineState, ...(engineState === 'running' && { javaHome: 'configured' }) }),
      async start() { starts++; engineState = 'running'; return { state: 'running', javaHome: 'configured' }; } },
    workspaceRoots: () => [root], resyncProject: async () => { syncs++; return { projects: [project] }; },
    chooseProject: async () => project, getSnapshot: () => ({ projects: [project] }), refresh: async () => {},
    configuredJdks: () => [], output: { appendLine() {} }
  });
  assert.equal((await controller.importProject({ uri: root })).status, 'imported');
  assert.equal(starts, 1);
  assert.equal(syncs, 1);
  controller.dispose();
});

test('project import waits for an already starting Java engine before deciding setup is required', async t => {
  const root = fixture(t), { vscode, calls, project } = fakeVscode(root);
  let engineState = 'starting', starts = 0, syncs = 0;
  const controller = registerProjectImport(vscode, {
    java: { getState: () => ({ state: engineState }),
      async start() { starts++; setTimeout(() => { engineState = 'running'; }, 20);
        return { state: 'starting' }; } },
    workspaceRoots: () => [root], resyncProject: async () => { syncs++; return { projects: [project] }; },
    configuredJdks: () => [], output: { appendLine() {} }
  });
  assert.equal((await controller.importProject({ uri: root })).status, 'imported');
  assert.equal(starts, 1);
  assert.equal(syncs, 1);
  assert.equal(calls.some(call => call[0] === 'warning' &&
    call[1].includes('Java language engine is not ready')), false);
  controller.dispose();
});

test('new-window import waits for Java mode admission during extension activation', async t => {
  const root = fixture(t), { vscode, project } = fakeVscode(root);
  let admitted = false, starts = 0, syncs = 0;
  setTimeout(() => { admitted = true; }, 20);
  const controller = registerProjectImport(vscode, {
    java: { getState: () => ({ state: admitted ? 'running' : 'stopped' }),
      async start() { starts++; return admitted ? { state: 'running' } :
        { state: 'stopped', message: 'Switch to Java mode to start the Java engine.' }; } },
    workspaceRoots: () => [root], resyncProject: async () => { syncs++; return { projects: [project] }; },
    configuredJdks: () => [], output: { appendLine() {} }
  });
  assert.equal((await controller.importProject({ uri: root })).status, 'imported');
  assert.ok(starts >= 2);
  assert.equal(syncs, 1);
  controller.dispose();
});

test('opens an existing Java file and reports only source roots observed by the Java engine', async t => {
  const root = fixture(t, []), { vscode, calls, project } = fakeVscode(root);
  const javaFile = path.join(root, 'src', 'main', 'java', 'Example.java');
  fs.writeFileSync(javaFile, 'class Example {}');
  project.tool = 'java';
  project.natures = ['org.eclipse.jdt.core.javanature'];
  let syncs = 0, refreshes = 0;
  const controller = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'running', javaHome: 'configured' }), start: async () => ({ state: 'running' }) },
    workspaceRoots: () => [root], resyncProject: async () => { syncs++; return { projects: [project] }; },
    chooseProject: async () => project, getSnapshot: () => ({ projects: [project] }),
    refresh: async () => { refreshes++; return { projects: [project] }; },
    configuredJdks: () => [], output: { appendLine() {} }
  });
  const result = await controller.importProject({ uri: root });
  assert.equal(result.status, 'observed-sources');
  assert.equal(result.sourceRoot, path.join(root, 'src', 'main', 'java'));
  assert.ok(calls.some(call => call[0] === 'showTextDocument' && call[1] === javaFile));
  assert.equal(syncs, 0);
  assert.equal(refreshes, 1);
  controller.dispose();
});

test('existing sources are reported as undiscovered when JDT has no matching source model', async t => {
  const root = fixture(t, []), { vscode, calls, project } = fakeVscode(root);
  fs.writeFileSync(path.join(root, 'src', 'main', 'java', 'Example.java'), 'class Example {}');
  let syncs = 0;
  const controller = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'running' }), start: async () => ({ state: 'running' }) },
    workspaceRoots: () => [root], resyncProject: async () => { syncs++; return { projects: [project] }; },
    chooseProject: async () => project, getSnapshot: () => ({ projects: [] }),
    refresh: async () => ({ projects: [] }), configuredJdks: () => [],
    sourceDiscoveryMs: 0, output: { appendLine() {} }
  });
  assert.equal((await controller.importProject({ uri: root })).status, 'not-discovered');
  assert.equal(syncs, 0);
  assert.ok(calls.some(call => call[0] === 'warning' && call[1].includes('did not recognize')));
  controller.dispose();
});

test('a nested source folder recognized by its workspace parent is not claimed as a separate project', async t => {
  const root = fixture(t, []), { vscode, project } = fakeVscode(root);
  const selected = path.join(root, 'src', 'main', 'java');
  fs.writeFileSync(path.join(selected, 'Example.java'), 'class Example {}');
  const controller = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'running' }), start: async () => ({ state: 'running' }) },
    workspaceRoots: () => [root], resyncProject: async () => { throw Error('No build import expected'); },
    chooseProject: async () => project, getSnapshot: () => ({ projects: [project] }),
    refresh: async () => ({ projects: [project] }), configuredJdks: () => [], output: { appendLine() {} }
  });
  const result = await controller.importProject({ uri: selected });
  assert.equal(result.status, 'observed-in-parent');
  assert.equal(result.projectRoot, root);
  controller.dispose();
});

test('cancelling source discovery does not report a failed import', async t => {
  const root = fixture(t, []), token = { isCancellationRequested: false };
  fs.writeFileSync(path.join(root, 'src', 'main', 'java', 'Example.java'), 'class Example {}');
  const { vscode, calls, project } = fakeVscode(root, { cancellation: token });
  const controller = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'running' }), start: async () => ({ state: 'running' }) },
    workspaceRoots: () => [root], resyncProject: async () => { throw Error('No build import expected'); },
    chooseProject: async () => project, getSnapshot: () => ({ projects: [] }),
    refresh: async () => { token.isCancellationRequested = true; throw Error('Java project operation cancelled.'); },
    configuredJdks: () => [], output: { appendLine() {} }
  });
  assert.equal((await controller.importProject({ uri: root })).status, 'cancelled');
  assert.equal(calls.some(call => call[0] === 'error'), false);
  controller.dispose();
});

test('a general Java project can mark and unmark a physical Sources Root through JDT', async t => {
  const root = fixture(t, []), extra = path.join(root, 'src', 'test', 'java');
  fs.mkdirSync(extra, { recursive: true });
  const { vscode, commands, project } = fakeVscode(root, {
    openDialog: () => [{ fsPath: extra }],
    quickPick: items => items.find(item => item.kind === 'edit' || item.kind === 'add') || items[0],
    warning: (_text, actions) => actions[0]
  });
  project.tool = 'java';
  project.natures = ['org.eclipse.jdt.core.javanature'];
  const requests = [];
  const java = { getState: () => ({ state: 'running' }),
    async requestWorkspaceCommand(name, args) {
      requests.push({ name, args });
      if (name === 'java.project.getSettings') return {
        'org.eclipse.jdt.ls.core.sourcePaths': project.sourceRoots.map(root => root.path),
        'org.eclipse.jdt.ls.core.natureIds': ['org.eclipse.jdt.core.javanature']
      };
      if (name === 'java.project.addToSourcePath') {
        project.sourceRoots.push({ path: extra, name: 'src/test/java', scope: 'main', packages: [] });
      }
      return { status: true, message: 'accepted' };
    } };
  const controller = registerProjectImport(vscode, {
    java, workspaceRoots: () => [root], resyncProject: async () => { throw Error('No build import expected'); },
    chooseProject: async () => project, getSnapshot: () => ({ projects: [project] }),
    refresh: async () => ({ projects: [project] }), configuredJdks: () => [], output: { appendLine() {} }
  });
  assert.ok(commands.has(EDIT_ROOTS_COMMAND));
  assert.ok(commands.has(MODULES_COMMAND));
  assert.equal((await controller.reviewSourceRoots({ projectUri: project.uri })).status, 'edited');
  assert.deepEqual(requests.find(item => item.name === 'java.project.addToSourcePath'),
    { name: 'java.project.addToSourcePath', args: [pathToFileURL(extra).href] });
  controller.dispose();

  const second = fakeVscode(root, {
    quickPick: items => items.find(item => item.kind === 'remove') ||
      items.find(item => item.path === extra) || items[0],
    warning: (_text, actions) => actions[0]
  });
  const removing = registerProjectImport(second.vscode, {
    java: { getState: () => ({ state: 'running' }),
      async requestWorkspaceCommand(name, args) {
        requests.push({ name, args });
        if (name === 'java.project.getSettings') return {
          'org.eclipse.jdt.ls.core.sourcePaths': project.sourceRoots.map(root => root.path),
          'org.eclipse.jdt.ls.core.natureIds': ['org.eclipse.jdt.core.javanature']
        };
        project.sourceRoots = project.sourceRoots.filter(item => item.path !== extra);
        return { status: true, message: 'accepted' };
      } },
    workspaceRoots: () => [root], resyncProject: async () => { throw Error('No build import expected'); },
    chooseProject: async () => project, getSnapshot: () => ({ projects: [project] }),
    refresh: async () => ({ projects: [project] }), configuredJdks: () => [], output: { appendLine() {} }
  });
  const removed = await removing.editSourceRoots({ projectUri: project.uri });
  assert.equal(removed.status, 'edited');
  assert.equal(removed.action, 'remove');
  assert.equal(requests.at(-1).name, 'java.project.removeFromSourcePath');
  removing.dispose();
});

test('build-managed source roots and unconfirmed JDT edits are never reported as edited', async t => {
  const root = fixture(t), { vscode, project } = fakeVscode(root);
  let mutations = 0;
  const controller = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'running' }), async requestWorkspaceCommand() { mutations++; } },
    workspaceRoots: () => [root], resyncProject: async () => {}, chooseProject: async () => project,
    getSnapshot: () => ({ projects: [project] }), refresh: async () => ({ projects: [project] }),
    configuredJdks: () => [], output: { appendLine() {} }
  });
  assert.equal((await controller.editSourceRoots({ projectUri: project.uri })).status, 'build-managed');
  assert.equal(mutations, 0);
  controller.dispose();

  const plain = fixture(t, []), target = path.join(plain, 'src', 'test', 'java');
  fs.mkdirSync(target, { recursive: true });
  const second = fakeVscode(plain, {
    openDialog: () => [{ fsPath: target }],
    quickPick: items => items[0], warning: (_text, actions) => actions[0]
  });
  second.project.tool = 'java';
  second.project.natures = ['org.eclipse.jdt.core.javanature'];
  const failed = registerProjectImport(second.vscode, {
    java: { getState: () => ({ state: 'running' }), async requestWorkspaceCommand(name) {
      if (name === 'java.project.getSettings') return {
        'org.eclipse.jdt.ls.core.sourcePaths': second.project.sourceRoots.map(root => root.path),
        'org.eclipse.jdt.ls.core.natureIds': ['org.eclipse.jdt.core.javanature']
      };
      mutations++;
      return { status: true, message: 'accepted' };
    } },
    workspaceRoots: () => [plain], resyncProject: async () => {},
    chooseProject: async () => second.project, getSnapshot: () => ({ projects: [second.project] }),
    refresh: async () => ({ projects: [second.project] }), configuredJdks: () => [], output: { appendLine() {} }
  });
  assert.equal((await failed.editSourceRoots({ projectUri: second.project.uri })).status, 'not-confirmed');
  assert.equal(mutations, 1);
  failed.dispose();
});

test('source-root edit stops when live JDT provider differs from the reviewed general project', async t => {
  const root = fixture(t, []), target = path.join(root, 'other-sources');
  fs.mkdirSync(target);
  const { vscode, commands, calls, project } = fakeVscode(root, {
    openDialog: () => [{ fsPath: target }], quickPick: items => items[0],
    warning: (_text, actions) => actions[0]
  });
  project.tool = 'java';
  project.natures = ['org.eclipse.jdt.core.javanature'];
  const names = [];
  const controller = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'running' }), async requestWorkspaceCommand(name) {
      names.push(name);
      return { 'org.eclipse.jdt.ls.core.sourcePaths': project.sourceRoots.map(root => root.path),
        'org.eclipse.jdt.ls.core.natureIds': ['org.eclipse.m2e.core.maven2Nature'] };
    } },
    workspaceRoots: () => [root], resyncProject: async () => {},
    chooseProject: async () => project, getSnapshot: () => ({ projects: [project] }),
    refresh: async () => ({ projects: [project] }), configuredJdks: () => [], output: { appendLine() {} }
  });
  assert.equal((await commands.get(EDIT_ROOTS_COMMAND)({ projectUri: project.uri })).status, 'error');
  assert.deepEqual(names, ['java.project.getSettings']);
  assert.ok(calls.some(call => call[0] === 'error'));
  controller.dispose();
});

test('Maven module review separates verified local reactor members from JDT observations', async t => {
  const root = fixture(t, ['pom.xml']), first = path.join(root, 'first'), second = path.join(root, 'second');
  fs.mkdirSync(first);
  fs.mkdirSync(second);
  const gav = '<groupId>fixture</groupId><artifactId>parent</artifactId><version>1</version>';
  fs.writeFileSync(path.join(root, 'pom.xml'),
    `<project>${gav}<packaging>pom</packaging><modules><module>first</module><module>second</module></modules></project>`);
  for (const [folder, name] of [[first, 'first'], [second, 'second']]) {
    fs.writeFileSync(path.join(folder, 'pom.xml'),
      `<project><parent>${gav}</parent><artifactId>${name}</artifactId></project>`);
  }
  const { vscode, project } = fakeVscode(root, {
    quickPick: items => items.find(item => item.kind === 'modules') || items[0]
  });
  const module = { ...project, id: 'first-project', root: first, uri: pathToFileURL(first).href,
    name: 'first', sourceRoots: [] };
  const observed = [project, module];
  const controller = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'running' }) }, workspaceRoots: () => [root],
    resyncProject: async () => {}, chooseProject: async () => module,
    getSnapshot: () => ({ projects: observed }), refresh: async () => ({ projects: observed }),
    configuredJdks: () => [], output: { appendLine() {} }
  });
  const result = await controller.reviewSourceRoots({ projectUri: module.uri });
  assert.equal(result.status, 'incomplete-observation');
  assert.equal(result.modelRoot, root);
  assert.equal(result.verifiedMavenMembers, 2);
  assert.deepEqual(result.missing, [second]);
  assert.equal(result.observed.length, 2);
  controller.dispose();
});

test('nested Maven reactors bind the import review to every declared POM', async t => {
  const root = fixture(t), parent = path.join(root, 'parent'), leaf = path.join(parent, 'leaf');
  fs.mkdirSync(leaf, { recursive: true });
  const rootGav = '<groupId>fixture</groupId><artifactId>app</artifactId><version>1</version>';
  const parentGav = '<groupId>fixture</groupId><artifactId>parent</artifactId><version>1</version>';
  fs.writeFileSync(path.join(root, 'pom.xml'),
    `<project>${rootGav}<packaging>pom</packaging><modules><module>parent</module></modules></project>`);
  fs.writeFileSync(path.join(parent, 'pom.xml'),
    `<project><parent>${rootGav}</parent><artifactId>parent</artifactId><packaging>pom</packaging><modules><module>leaf</module></modules></project>`);
  fs.writeFileSync(path.join(leaf, 'pom.xml'),
    `<project><parent>${parentGav}</parent><artifactId>leaf</artifactId></project>`);
  assert.deepEqual(mavenReactorMembers(root, [root]), [parent, leaf]);
  const review = reviewProjectSelection(root);
  assert.deepEqual(review.available[0].moduleGraph.members, [parent, leaf]);
  fs.appendFileSync(path.join(parent, 'pom.xml'), '\n<!-- changed after review -->');
  assert.throws(() => verifyProjectReview(review), /project files or source directories changed/);
});

test('bounded static Gradle modules are reviewed but dynamic settings are left to JDT', t => {
  const root = fixture(t, ['build.gradle']), app = path.join(root, 'app'), lib = path.join(root, 'lib');
  fs.mkdirSync(app);
  fs.mkdirSync(lib);
  fs.writeFileSync(path.join(app, 'build.gradle'), 'plugins { id "java" }');
  fs.writeFileSync(path.join(lib, 'build.gradle.kts'), 'plugins { java }');
  fs.writeFileSync(path.join(root, 'settings.gradle'),
    'rootProject.name = "sample"\ninclude ":app", ":lib" // local modules\n');
  assert.deepEqual(gradleStaticMembers(root, [root]), [app, lib]);
  const review = reviewProjectSelection(root);
  assert.deepEqual(review.available[0].moduleGraph.members, [app, lib]);
  fs.writeFileSync(path.join(root, 'settings.gradle'), 'if (System.getenv("APP")) include ":app"\n');
  assert.equal(gradleStaticMembers(root, [root]), undefined);
  assert.throws(() => verifyProjectReview(review), /project files or source directories changed/);
});

test('aggregate import reports JDT observed child components when the root is build only', async t => {
  const root = fixture(t), child = path.join(root, 'child');
  fs.mkdirSync(child);
  const gav = '<groupId>fixture</groupId><artifactId>app</artifactId><version>1</version>';
  fs.writeFileSync(path.join(root, 'pom.xml'),
    `<project>${gav}<packaging>pom</packaging><modules><module>child</module></modules></project>`);
  fs.writeFileSync(path.join(child, 'pom.xml'),
    `<project><parent>${gav}</parent><artifactId>child</artifactId></project>`);
  const { vscode, project } = fakeVscode(root);
  const observed = { ...project, id: 'child', root: child, uri: pathToFileURL(child).href,
    name: 'child', sourceRoots: [{ path: path.join(child, 'src/main/java'), scope: 'main' }] };
  let sync;
  const controller = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'running', javaHome: 'configured' }) },
    workspaceRoots: () => [root],
    resyncProject: async options => { sync = options; return { projects: [observed] }; },
    chooseProject: async () => observed, getSnapshot: () => ({ projects: [observed] }),
    refresh: async () => ({ projects: [observed] }), configuredJdks: () => [],
    output: { appendLine() {} }
  });
  const imported = await controller.importProject({ uri: root });
  assert.equal(imported.status, 'imported');
  assert.deepEqual(imported.components, [child]);
  assert.equal(sync.expectedModel, 'maven');
  assert.equal(sync.expectedModuleFingerprint, reviewProjectSelection(root).available[0].moduleGraph.fingerprint);
  controller.dispose();
});

test('Gradle module review reconciles a bounded static include with JDT observations', async t => {
  const root = fixture(t, []), app = path.join(root, 'app');
  fs.writeFileSync(path.join(root, 'settings.gradle'), "include ':app'");
  fs.mkdirSync(app);
  fs.writeFileSync(path.join(app, 'build.gradle'), 'plugins { id "java" }');
  const { vscode, project } = fakeVscode(root);
  const module = { ...project, id: 'gradle-app', root: app, uri: pathToFileURL(app).href,
    name: 'app', tool: 'gradle', sourceRoots: [] };
  const controller = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'running' }) }, workspaceRoots: () => [root],
    resyncProject: async () => {}, chooseProject: async () => module,
    getSnapshot: () => ({ projects: [module] }), refresh: async () => ({ projects: [module] }),
    configuredJdks: () => [], output: { appendLine() {} }
  });
  const result = await controller.reviewProjectModules({ projectUri: module.uri });
  assert.equal(result.status, 'reviewed');
  assert.equal(result.modelRoot, root);
  assert.equal(result.verifiedMavenMembers, null);
  assert.equal(result.verifiedGradleMembers, 1);
  assert.deepEqual(result.observed.map(item => item.root), [app]);
  controller.dispose();
});

test('cancellation, untrusted workspaces and unopened folders do not execute import', async t => {
  const root = fixture(t), outside = fixture(t);
  for (const [label, options, workspaceRoots, expected] of [
    ['cancel', { executeCommand: id => id === 'rocketbrain.desktop.projectTrustDialog' && { status: 'cancelled', path: root } }, () => [root], 'cancelled'],
    ['trust', { trusted: false }, () => [root], 'trust-needed'],
    ['outside', {}, () => [outside], 'opened']
  ]) {
    const { vscode, calls, project } = fakeVscode(root, options);
    let executed = 0;
    const controller = registerProjectImport(vscode, {
      java: { getState: () => ({ state: 'running', javaHome: 'configured' }), start: async () => ({ state: 'running' }) },
      workspaceRoots, resyncProject: async () => { executed++; return { projects: [project] }; },
      chooseProject: async () => project, getSnapshot: () => ({ projects: [project] }), refresh: async () => {},
      configuredJdks: () => [], output: { appendLine() {} }, pendingState: pendingState()
    });
    const result = await controller.importProject({ uri: root });
    assert.equal(result.status, expected, label);
    assert.equal(executed, 0, label);
    if (label === 'outside') assert.ok(calls.some(call => call[0] === 'vscode.openFolder'));
    controller.dispose();
  }
});

test('an approved external Gradle import resumes once in the opened workspace without another model prompt', async t => {
  const root = fixture(t, ['pom.xml', 'build.gradle']), outside = fixture(t);
  const state = pendingState();
  let picks = 0;
  const first = fakeVscode(root, { quickPick: items => {
    picks++;
    return items.find(item => item.item?.model === 'gradle');
  } });
  const oldWindow = registerProjectImport(first.vscode, {
    java: { getState: () => ({ state: 'stopped' }) }, workspaceRoots: () => [outside],
    configuredJdks: () => [], pendingState: state, autoResume: false
  });
  const opened = await oldWindow.importProject({ uri: root, openInNewWindow: true });
  assert.equal(opened.status, 'opened');
  assert.equal(picks, 1, 'the explicit window choice does not request a second quick pick');
  assert.deepEqual(first.calls.find(call => call[0] === 'vscode.openFolder')?.[2], { forceNewWindow: true });
  assert.equal(state.values.size, 1);
  oldWindow.dispose();

  const next = fakeVscode(root, { quickPick: () => { throw Error('model should not be chosen again'); },
    warning: () => { throw Error('review should not be repeated'); } });
  next.vscode.window.showInformationMessage = () => new Promise(() => {});
  next.project.tool = 'gradle';
  next.project.natures = ['org.eclipse.buildship.core.gradleprojectnature'];
  const sync = [];
  const newWindow = registerProjectImport(next.vscode, {
    java: { getState: () => ({ state: 'running', javaHome: 'configured' }) },
    workspaceRoots: () => [root], resyncProject: async options => {
      sync.push(options); await new Promise(resolve => setImmediate(resolve));
      return { projects: [next.project] };
    }, chooseProject: async () => next.project, getSnapshot: () => ({ projects: [next.project] }),
    refresh: async () => {}, configuredJdks: () => [], pendingState: state, autoResume: false
  });
  let noticeTimer;
  const resumed = Promise.all([newWindow.resumePendingImport(), newWindow.resumePendingImport()]);
  const [firstResume, duplicateResume] = await Promise.race([resumed,
    new Promise((_, reject) => { noticeTimer = setTimeout(() => reject(Error('Import waited for a notification to be dismissed.')), 2000); })
  ]).finally(() => clearTimeout(noticeTimer));
  assert.equal(firstResume.status, 'imported');
  assert.equal(duplicateResume.status, 'imported');
  assert.equal(sync.length, 1);
  assert.equal(sync[0].configurationFile, path.join(root, 'build.gradle'));
  assert.equal(sync[0].expectedModel, 'gradle');
  assert.equal(state.values.size, 0);
  newWindow.dispose();
});

test('cloned project keeps its import origin and retry state after a failed new-window sync', async t => {
  const root = fixture(t), outside = fixture(t), state = pendingState();
  const first = fakeVscode(root, { executeCommand: (id, request) => {
    if (id === 'rocketbrain.desktop.projectTrustDialog') return { status: 'trusted', path: root };
    if (id === 'vscode.openFolder') return true;
    throw Error('Unexpected project command: ' + id);
  } });
  const oldWindow = registerProjectImport(first.vscode, {
    java: { getState: () => ({ state: 'stopped' }) }, workspaceRoots: () => [outside],
    configuredJdks: () => [], pendingState: state, autoResume: false
  });
  const opened = await oldWindow.openProject({ uri: root, origin: 'clone', openInNewWindow: true });
  assert.equal(opened.status, 'opened');
  assert.equal(opened.requiresContinuation, true);
  assert.equal([...state.values.values()][0].origin, 'clone');
  oldWindow.dispose();

  const next = fakeVscode(root);
  const statuses = [];
  const newWindow = registerProjectImport(next.vscode, {
    java: { getState: () => ({ state: 'running' }) }, workspaceRoots: () => [root],
    resyncProject: async () => { throw Error('Synthetic sync failure'); },
    configuredJdks: () => [], pendingState: state, autoResume: false,
    onContinuationState: value => statuses.push(value)
  });
  t.after(() => newWindow.dispose());
  const result = await newWindow.resumePendingImport();
  assert.equal(result.status, 'error');
  assert.equal(statuses.at(-1).origin, 'clone');
  assert.equal(statuses.at(-1).state, 'retry-required');
  assert.equal([...state.values.values()][0].origin, 'clone');
});

test('pending import waits in Restricted Mode and resumes after trust is granted', async t => {
  const root = fixture(t), outside = fixture(t), state = pendingState();
  const first = fakeVscode(root);
  const oldWindow = registerProjectImport(first.vscode, {
    java: { getState: () => ({ state: 'stopped' }) }, workspaceRoots: () => [outside],
    configuredJdks: () => [], pendingState: state, autoResume: false
  });
  assert.equal((await oldWindow.importProject({ uri: root, openInNewWindow: false })).status, 'opened');
  oldWindow.dispose();

  const next = fakeVscode(root, { trusted: false });
  let starts = 0, syncs = 0;
  const continuationStates = [];
  const newWindow = registerProjectImport(next.vscode, {
    java: { getState: () => ({ state: 'stopped' }), start: async () => {
      starts++; return { state: 'running' };
    } }, workspaceRoots: () => [root], resyncProject: async () => {
      syncs++; return { projects: [next.project] };
    }, chooseProject: async () => next.project, getSnapshot: () => ({ projects: [next.project] }),
    refresh: async () => {}, configuredJdks: () => [], pendingState: state, autoResume: false,
    onContinuationState: value => continuationStates.push(value)
  });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(continuationStates.at(-1).state, 'trust-needed');
  assert.equal((await newWindow.resumePendingImport()).status, 'trust-needed');
  assert.equal(starts, 0);
  assert.equal(syncs, 0);
  assert.equal(state.values.size, 1);
  next.grantTrust();
  assert.equal((await newWindow.resumePendingImport()).status, 'imported');
  assert.equal(starts, 1);
  assert.equal(syncs, 1);
  assert.equal(state.values.size, 0);
  assert.ok(continuationStates.some(value => value?.state === 'syncing'));
  assert.equal(continuationStates.at(-1), null);
  newWindow.dispose();
});

test('cancelling pending import in Restricted Mode prevents a later trust event from starting it', async t => {
  const root = fixture(t), outside = fixture(t), state = pendingState();
  const first = fakeVscode(root);
  const oldWindow = registerProjectImport(first.vscode, {
    java: { getState: () => ({ state: 'stopped' }) }, workspaceRoots: () => [outside],
    configuredJdks: () => [], pendingState: state, autoResume: false
  });
  assert.equal((await oldWindow.importProject({ uri: root, openInNewWindow: false })).status, 'opened');
  oldWindow.dispose();
  const next = fakeVscode(root, { trusted: false,
    warning: (_text, actions) => actions.includes('Cancel Import') ? 'Cancel Import' : undefined });
  let starts = 0, syncs = 0;
  const newWindow = registerProjectImport(next.vscode, {
    java: { getState: () => ({ state: 'stopped' }), start: async () => {
      starts++; return { state: 'running' };
    } }, workspaceRoots: () => [root], resyncProject: async () => {
      syncs++; return { projects: [next.project] };
    }, configuredJdks: () => [], pendingState: state, autoResume: false
  });
  assert.equal((await next.commands.get(IMPORT_COMMAND)()).status, 'cancelled');
  assert.equal(state.values.size, 0);
  next.grantTrust();
  assert.equal((await newWindow.resumePendingImport()).status, 'none');
  assert.equal(starts, 0);
  assert.equal(syncs, 0);
  newWindow.dispose();
});

test('a changed build descriptor holds pending import for model review before the engine runs', async t => {
  const root = fixture(t), outside = fixture(t), state = pendingState();
  const first = fakeVscode(root);
  const oldWindow = registerProjectImport(first.vscode, {
    java: { getState: () => ({ state: 'stopped' }) }, workspaceRoots: () => [outside],
    configuredJdks: () => [], pendingState: state, autoResume: false
  });
  assert.equal((await oldWindow.importProject({ uri: root, openInNewWindow: true })).status, 'opened');
  oldWindow.dispose();
  fs.writeFileSync(path.join(root, 'pom.xml'), '<project>changed after review</project>');
  const next = fakeVscode(root);
  let starts = 0, syncs = 0;
  const newWindow = registerProjectImport(next.vscode, {
    java: { getState: () => ({ state: 'stopped' }), start: async () => {
      starts++; return { state: 'running' };
    } }, workspaceRoots: () => [root], resyncProject: async () => {
      syncs++; return { projects: [next.project] };
    }, configuredJdks: () => [], pendingState: state, autoResume: false
  });
  assert.equal((await newWindow.resumePendingImport()).status, 'error');
  assert.equal(starts, 0);
  assert.equal(syncs, 0);
  assert.equal(state.values.size, 1);
  assert.equal([...state.values.values()][0].reason, 'model');
  newWindow.dispose();
});

test('engine failure holds pending import for an explicit retry and ignores unrelated workspaces', async t => {
  const root = fixture(t), outside = fixture(t), state = pendingState();
  const first = fakeVscode(root);
  const oldWindow = registerProjectImport(first.vscode, {
    java: { getState: () => ({ state: 'stopped' }) }, workspaceRoots: () => [outside],
    configuredJdks: () => [], pendingState: state, autoResume: false
  });
  assert.equal((await oldWindow.importProject({ uri: root, openInNewWindow: true })).status, 'opened');
  oldWindow.dispose();
  const unrelated = fakeVscode(outside);
  const otherWindow = registerProjectImport(unrelated.vscode, {
    java: { getState: () => ({ state: 'stopped' }) }, workspaceRoots: () => [outside],
    pendingState: state, autoResume: false
  });
  assert.equal((await otherWindow.resumePendingImport()).status, 'none');
  assert.equal(state.values.size, 1);
  otherWindow.dispose();

  const next = fakeVscode(root);
  next.vscode.window.showWarningMessage = () => new Promise(() => {});
  let ready = false, syncs = 0;
  const continuationStates = [];
  const newWindow = registerProjectImport(next.vscode, {
    java: { getState: () => ({ state: ready ? 'running' : 'stopped' }),
      start: async () => ({ state: ready ? 'running' : 'stopped' }) },
    workspaceRoots: () => [root], resyncProject: async () => {
      syncs++; return { projects: [next.project] };
    }, chooseProject: async () => next.project, getSnapshot: () => ({ projects: [next.project] }),
    refresh: async () => {}, configuredJdks: () => [], pendingState: state, autoResume: false,
    onContinuationState: value => continuationStates.push(value)
  });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(continuationStates.at(-1), { root, model: 'maven', state: 'pending' });
  assert.equal((await newWindow.resumePendingImport()).status, 'engine-not-ready');
  assert.equal(continuationStates.at(-1).state, 'setup-needed');
  assert.equal((await newWindow.resumePendingImport()).status, 'retry-required');
  assert.equal(continuationStates.at(-1).state, 'setup-needed');
  assert.equal(syncs, 0);
  ready = true;
  assert.equal((await next.commands.get(IMPORT_COMMAND)()).status, 'imported');
  assert.equal(syncs, 1);
  assert.equal(state.values.size, 0);
  assert.ok(continuationStates.some(value => value?.state === 'syncing'));
  assert.equal(continuationStates.at(-1), null);
  newWindow.dispose();
});

test('unmanaged Java sources remain visibly undiscovered until an explicit discovery retry succeeds', async t => {
  const root = fixture(t, []), outside = fixture(t), state = pendingState();
  fs.writeFileSync(path.join(root, 'src', 'main', 'java', 'Example.java'), 'class Example {}');
  const first = fakeVscode(root);
  const oldWindow = registerProjectImport(first.vscode, {
    java: { getState: () => ({ state: 'stopped' }) }, workspaceRoots: () => [outside],
    configuredJdks: () => [], pendingState: state, autoResume: false
  });
  assert.equal((await oldWindow.importProject({ uri: root, openInNewWindow: true })).status, 'opened');
  oldWindow.dispose();
  const next = fakeVscode(root);
  let visible = false;
  const statuses = [];
  const newWindow = registerProjectImport(next.vscode, {
    java: { getState: () => ({ state: 'running' }) }, workspaceRoots: () => [root],
    refresh: async () => ({ projects: visible ? [next.project] : [] }),
    configuredJdks: () => [], pendingState: state, autoResume: false, sourceDiscoveryMs: 0,
    onContinuationState: value => statuses.push(value)
  });
  assert.equal((await newWindow.resumePendingImport()).status, 'not-discovered');
  assert.equal(statuses.at(-1).state, 'not-discovered');
  assert.equal(state.values.size, 1, 'the failed discovery remains actionable in the opened workspace');
  assert.equal((await newWindow.resumePendingImport()).status, 'retry-required');
  visible = true;
  assert.equal((await next.commands.get(IMPORT_COMMAND)()).status, 'observed-sources');
  assert.equal(state.values.size, 0);
  assert.equal(statuses.at(-1), null);
  newWindow.dispose();
});

test('failed Java synchronization stays retryable while its error notice remains open', async t => {
  const root = fixture(t), outside = fixture(t), state = pendingState();
  const first = fakeVscode(root);
  const oldWindow = registerProjectImport(first.vscode, {
    java: { getState: () => ({ state: 'stopped' }) }, workspaceRoots: () => [outside],
    configuredJdks: () => [], pendingState: state, autoResume: false
  });
  assert.equal((await oldWindow.importProject({ uri: root, openInNewWindow: true })).status, 'opened');
  oldWindow.dispose();
  const next = fakeVscode(root);
  next.vscode.window.showErrorMessage = () => new Promise(() => {});
  let fail = true, syncs = 0;
  const statuses = [];
  const newWindow = registerProjectImport(next.vscode, {
    java: { getState: () => ({ state: 'running' }) }, workspaceRoots: () => [root],
    resyncProject: async () => { syncs++; if (fail) throw Error('Fixture sync failure');
      return { projects: [next.project] }; },
    configuredJdks: () => [], pendingState: state, autoResume: false,
    onContinuationState: value => statuses.push(value)
  });
  let timer;
  try {
    const failed = await Promise.race([newWindow.resumePendingImport(), new Promise((_, reject) => {
      timer = setTimeout(() => reject(Error('Error notice blocked Java import status.')), 2000);
    })]);
    assert.equal(failed.status, 'error');
  } finally { clearTimeout(timer); }
  assert.equal(statuses.at(-1).state, 'retry-required');
  assert.equal(syncs, 1);
  fail = false;
  assert.equal((await next.commands.get(IMPORT_COMMAND)()).status, 'imported');
  assert.equal(syncs, 2);
  assert.equal(state.values.size, 0);
  newWindow.dispose();
});

test('an indeterminate import timeout checks JDT metadata without dispatching the build again', async t => {
  const root = fixture(t), outside = fixture(t), state = pendingState();
  const first = fakeVscode(root);
  const oldWindow = registerProjectImport(first.vscode, {
    java: { getState: () => ({ state: 'stopped' }) }, workspaceRoots: () => [outside],
    configuredJdks: () => [], pendingState: state, autoResume: false
  });
  assert.equal((await oldWindow.importProject({ uri: root, openInNewWindow: true })).status, 'opened');
  oldWindow.dispose();
  const next = fakeVscode(root);
  next.project.natures = ['org.eclipse.m2e.core.maven2Nature'];
  let dispatched = 0, metadataReads = 0, observed = false;
  const statuses = [];
  const newWindow = registerProjectImport(next.vscode, {
    java: { getState: () => ({ state: 'running' }) }, workspaceRoots: () => [root],
    resyncProject: async () => { dispatched++; throw Error('Java project configuration exceeded its 180-second limit. Its job may still be running.'); },
    refresh: async () => { metadataReads++; return { projects: observed ? [next.project] : [] }; },
    configuredJdks: () => [], pendingState: state, autoResume: false,
    onContinuationState: value => statuses.push(value)
  });
  assert.equal((await newWindow.resumePendingImport()).status, 'error');
  assert.equal(dispatched, 1);
  assert.equal(statuses.at(-1).state, 'review-required');
  assert.equal((await next.commands.get(IMPORT_COMMAND)()).status, 'review-required');
  assert.equal(dispatched, 1, 'checking the outcome cannot replay an uncertain build import');
  assert.equal(metadataReads, 1);
  assert.ok(next.calls.some(call => call[0] === 'warning' &&
    call[1].includes('earlier import may still be running')));
  observed = true;
  const checked = await next.commands.get(IMPORT_COMMAND)();
  assert.equal(checked.status, 'observed-after-timeout');
  assert.equal(checked.sourceRoots, 1);
  assert.equal(dispatched, 1);
  assert.equal(state.values.size, 0);
  assert.equal(statuses.at(-1), null);
  newWindow.dispose();
});

test('indeterminate nested import ignores the repository project and a different JDT model', async t => {
  const root = fixture(t, []), outside = fixture(t), state = pendingState();
  const nested = path.join(root, 'service');
  fs.mkdirSync(nested);
  fs.writeFileSync(path.join(nested, 'pom.xml'), '<project/>');
  const first = fakeVscode(root);
  const oldWindow = registerProjectImport(first.vscode, {
    java: { getState: () => ({ state: 'stopped' }) }, workspaceRoots: () => [outside],
    configuredJdks: () => [], pendingState: state, autoResume: false
  });
  assert.equal((await oldWindow.openProject({ uri: root, openInNewWindow: true })).status, 'opened');
  assert.equal([...state.values.values()][0].projectRoot, nested);
  oldWindow.dispose();

  const next = fakeVscode(root);
  next.project.natures = ['org.eclipse.m2e.core.maven2Nature'];
  const selected = { ...next.project, root: nested, uri: pathToFileURL(nested).href,
    natures: ['org.eclipse.buildship.core.gradleprojectnature'], sourceRoots: [] };
  let projects = [next.project], dispatched = 0;
  const newWindow = registerProjectImport(next.vscode, {
    java: { getState: () => ({ state: 'running' }) }, workspaceRoots: () => [root],
    resyncProject: async () => { dispatched++; throw Error('Java project configuration exceeded its 180-second limit. Its job may still be running.'); },
    refresh: async () => ({ projects }), configuredJdks: () => [],
    pendingState: state, autoResume: false, output: { appendLine() {} }
  });
  t.after(() => newWindow.dispose());
  assert.equal((await newWindow.resumePendingImport()).status, 'error');
  assert.equal((await next.commands.get(IMPORT_COMMAND)()).status, 'review-required');
  assert.equal(state.values.size, 1, 'an unrelated repository project cannot clear the nested import');
  projects = [next.project, selected];
  assert.equal((await next.commands.get(IMPORT_COMMAND)()).status, 'review-required');
  assert.equal(state.values.size, 1, 'the nested folder with another build model is not the selected import');
  selected.natures = ['org.eclipse.m2e.core.maven2Nature'];
  const checked = await next.commands.get(IMPORT_COMMAND)();
  assert.equal(checked.status, 'observed-after-timeout');
  assert.equal(checked.components, 1);
  assert.equal(state.values.size, 0);
  assert.equal(dispatched, 1, 'checking JDT metadata does not replay the uncertain import');
});

test('a newly activated trusted window automatically resumes the pending import', async t => {
  const root = fixture(t), outside = fixture(t), state = pendingState();
  const first = fakeVscode(root);
  const oldWindow = registerProjectImport(first.vscode, {
    java: { getState: () => ({ state: 'stopped' }) }, workspaceRoots: () => [outside],
    configuredJdks: () => [], pendingState: state, autoResume: false
  });
  assert.equal((await oldWindow.importProject({ uri: root, openInNewWindow: true })).status, 'opened');
  oldWindow.dispose();
  const next = fakeVscode(root);
  let syncs = 0;
  const newWindow = registerProjectImport(next.vscode, {
    java: { getState: () => ({ state: 'running' }) }, workspaceRoots: () => [root],
    resyncProject: async () => { syncs++; return { projects: [next.project] }; },
    chooseProject: async () => next.project, getSnapshot: () => ({ projects: [next.project] }),
    refresh: async () => {}, configuredJdks: () => [], pendingState: state
  });
  const deadline = Date.now() + 1000;
  while (state.values.size && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(syncs, 1);
  assert.equal(state.values.size, 0);
  newWindow.dispose();
});

test('cancelled folder opening and expired approval do not run the Java engine', async t => {
  const root = fixture(t), outside = fixture(t), state = pendingState();
  const cancelled = fakeVscode(root, { executeCommand: command => command === 'vscode.openFolder' ? false : undefined });
  const first = registerProjectImport(cancelled.vscode, {
    java: { getState: () => ({ state: 'stopped' }) }, workspaceRoots: () => [outside],
    configuredJdks: () => [], pendingState: state, autoResume: false
  });
  assert.equal((await first.importProject({ uri: root, openInNewWindow: true })).status, 'cancelled');
  assert.equal(state.values.size, 0);
  first.dispose();

  const regular = fakeVscode(root);
  const approved = registerProjectImport(regular.vscode, {
    java: { getState: () => ({ state: 'stopped' }) }, workspaceRoots: () => [outside],
    configuredJdks: () => [], pendingState: state, autoResume: false, now: () => 1000
  });
  assert.equal((await approved.importProject({ uri: root, openInNewWindow: true })).status, 'opened');
  approved.dispose();
  const next = fakeVscode(root);
  let starts = 0, syncs = 0;
  const expired = registerProjectImport(next.vscode, {
    java: { getState: () => ({ state: 'stopped' }), start: async () => {
      starts++; return { state: 'running' };
    } }, workspaceRoots: () => [root], resyncProject: async () => {
      syncs++; return { projects: [next.project] };
    }, pendingState: state, autoResume: false, now: () => 1000 + 2 * 60 * 60 * 1000 + 1
  });
  assert.equal((await expired.resumePendingImport()).status, 'none');
  assert.equal(state.values.size, 0);
  assert.equal(starts, 0);
  assert.equal(syncs, 0);
  expired.dispose();
});

test('multiple build models import the explicitly selected Gradle descriptor', async t => {
  const root = fixture(t, ['pom.xml', 'build.gradle']);
  const { vscode, project } = fakeVscode(root, {
    quickPick: items => items.find(item => item.item?.model === 'gradle') || items[0]
  });
  project.tool = 'gradle';
  project.natures = ['org.eclipse.buildship.core.gradleprojectnature'];
  const sync = [];
  const controller = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'running', javaHome: 'configured' }), start: async () => ({ state: 'running' }) },
    workspaceRoots: () => [root], resyncProject: async options => { sync.push(options); return { projects: [project] }; },
    chooseProject: async () => project, getSnapshot: () => ({ projects: [project] }), refresh: async () => {},
    configuredJdks: () => [], output: { appendLine() {} }
  });
  assert.equal((await controller.importProject({ uri: root })).status, 'imported');
  assert.equal(sync.length, 1);
  assert.equal(sync[0].configurationFile, path.join(root, 'build.gradle'));
  assert.equal(sync[0].expectedModel, 'gradle');
  assert.equal(sync[0].allowProjectExecution, true);
  controller.dispose();
});

test('mixed Maven and Eclipse folder uses the central model choice and submits the selected Eclipse descriptor', async t => {
  const root = fixture(t, ['pom.xml', '.project']);
  const choices = [], sync = [];
  const { vscode, project } = fakeVscode(root, {
    executeCommand: (command, request) => {
      if (command !== 'rocketbrain.desktop.projectModelDialog') return undefined;
      choices.push(request);
      return { status: 'selected', file: '.project', model: 'eclipse' };
    },
    quickPick: () => { throw Error('The standalone model choice must use the central dialog.'); }
  });
  project.tool = 'eclipse';
  const controller = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'running', javaHome: 'configured' }) },
    workspaceRoots: () => [root], resyncProject: async options => { sync.push(options); return { projects: [project] }; },
    chooseProject: async () => project, getSnapshot: () => ({ projects: [project] }), refresh: async () => {},
    configuredJdks: () => [], output: { appendLine() {} }
  });
  t.after(() => controller.dispose());
  const result = await controller.importProject({ uri: root });
  assert.equal(result.status, 'imported');
  assert.deepEqual(choices[0].models.map(item => item.label), ['Maven project', 'Eclipse project']);
  assert.equal(sync.length, 1);
  assert.equal(sync[0].configurationFile, path.join(root, '.project'));
  assert.equal(sync[0].expectedModel, 'eclipse');
});

test('central model choice cancellation and an unknown descriptor cannot start import', async t => {
  const root = fixture(t, ['pom.xml', '.project']);
  for (const choice of [{ status: 'cancelled' },
    { status: 'selected', file: 'other.xml', model: 'eclipse' }]) {
    const { vscode } = fakeVscode(root, { executeCommand: command =>
      command === 'rocketbrain.desktop.projectModelDialog' ? choice : undefined });
    let syncs = 0;
    const controller = registerProjectImport(vscode, {
      java: { getState: () => ({ state: 'running' }) }, workspaceRoots: () => [root],
      resyncProject: async () => { syncs++; }, configuredJdks: () => []
    });
    if (choice.status === 'cancelled') {
      assert.deepEqual(await controller.importProject({ uri: root }),
        { status: 'cancelled', step: 'model' });
    } else {
      await assert.rejects(controller.importProject({ uri: root }),
        /model choice did not match/);
    }
    assert.equal(syncs, 0);
    controller.dispose();
  }
});

test('cancelling a Maven/Gradle model choice leaves the build untouched', async t => {
  const root = fixture(t, ['pom.xml', 'build.gradle']);
  const { vscode, project } = fakeVscode(root, { quickPick: () => undefined });
  let synced = 0;
  const controller = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'running' }), start: async () => ({ state: 'running' }) },
    workspaceRoots: () => [root], resyncProject: async () => { synced++; return { projects: [project] }; },
    chooseProject: async () => project, getSnapshot: () => ({ projects: [project] }), refresh: async () => {},
    configuredJdks: () => [], output: { appendLine() {} }
  });
  assert.deepEqual(await controller.importProject({ uri: root }), { status: 'cancelled', step: 'model' });
  assert.equal(synced, 0);
  controller.dispose();
});

test('dual Gradle script variants remain review only and rejected sync is reported', async t => {
  const root = fixture(t, ['pom.xml', 'build.gradle', 'build.gradle.kts']);
  const { vscode, project } = fakeVscode(root, {
    quickPick: items => items.find(item => item.item?.model === 'gradle') || items[0]
  });
  let executed = 0;
  const controller = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'running', javaHome: 'configured' }), start: async () => ({ state: 'running' }) },
    workspaceRoots: () => [root], resyncProject: async () => { executed++; return { projects: [project] }; },
    chooseProject: async () => project, getSnapshot: () => ({ projects: [project] }), refresh: async () => {},
    configuredJdks: () => [], output: { appendLine() {} }
  });
  assert.equal((await controller.importProject({ uri: root })).status, 'descriptor-ambiguous');
  assert.equal(executed, 0);
  controller.dispose();

  fs.rmSync(path.join(root, 'build.gradle'));
  fs.rmSync(path.join(root, 'build.gradle.kts'));
  const second = fakeVscode(root);
  const failed = registerProjectImport(second.vscode, {
    java: { getState: () => ({ state: 'running', javaHome: 'configured' }), start: async () => ({ state: 'running' }) },
    workspaceRoots: () => [root], resyncProject: async () => { throw Error('project sync failed'); },
    chooseProject: async () => second.project, getSnapshot: () => ({ projects: [second.project] }), refresh: async () => {},
    configuredJdks: () => [], output: { appendLine() {} }
  });
  assert.deepEqual(await second.commands.get(IMPORT_COMMAND)({ uri: root }),
    { status: 'error', message: 'project sync failed' });
  assert.ok(second.calls.some(call => call[0] === 'error' && call[1].includes('project sync failed')));
  failed.dispose();
});

test('JDT switches a reviewed single-module project from Gradle to Maven without deleting source files', async t => {
  const f = workbenchFixture.fixture(t), s = workbenchFixture.fakeVscode(f);
  fs.writeFileSync(path.join(f.root, 'build.gradle'), 'plugins { id "java" }');
  const pom = path.join(f.root, 'pom.xml');
  const natureKey = 'org.eclipse.jdt.ls.core.natureIds';
  let nature = 'org.eclipse.buildship.core.gradleprojectnature';
  const original = s.java.requestWorkspaceCommand;
  s.java.requestWorkspaceCommand = async (name, args, token) => {
    if (name === 'java.project.getSettings') {
      return { ...await original(name, args, token), [natureKey]: [nature] };
    }
    if (name === 'java.project.changeImportedProjects') nature = 'org.eclipse.m2e.core.maven2Nature';
    return original(name, args, token);
  };
  const api = registerJavaWorkbench(s.context, s.vscode, s.java, s.output, { runner: s.runner });
  t.after(() => api.dispose());
  const result = await api.resyncProject({ projectUri: f.uri, configurationFile: pom,
    expectedDescriptorDigest: hash(fs.readFileSync(pom, 'utf8')), expectedFingerprint: buildFingerprint(f.root),
    expectedModel: 'maven', allowProjectExecution: true });
  const mutation = s.requests.find(item => item.name === 'java.project.changeImportedProjects');
  assert.deepEqual(mutation.args, [[pathToFileURL(fs.realpathSync.native(pom)).href], [], [f.uri]]);
  assert.equal(result.projects.find(item => item.root === f.root).tool, 'maven');
  assert.ok(fs.existsSync(path.join(f.root, 'src', 'main', 'java', 'demo', 'Main.java')));
});

test('JDT confirms a selected Eclipse project when Maven metadata also exists', async t => {
  const f = workbenchFixture.fixture(t), s = workbenchFixture.fakeVscode(f);
  const eclipseFile = path.join(f.root, '.project');
  fs.writeFileSync(eclipseFile, '<projectDescription><name>sample</name></projectDescription>');
  const natureKey = 'org.eclipse.jdt.ls.core.natureIds';
  let nature = 'org.eclipse.m2e.core.maven2Nature';
  const original = s.java.requestWorkspaceCommand;
  s.java.requestWorkspaceCommand = async (name, args, token) => {
    if (name === 'java.project.getSettings') {
      return { ...await original(name, args, token), [natureKey]: [nature] };
    }
    if (name === 'java.project.changeImportedProjects') nature = 'org.eclipse.jdt.core.javanature';
    return original(name, args, token);
  };
  const api = registerJavaWorkbench(s.context, s.vscode, s.java, s.output, { runner: s.runner });
  t.after(() => api.dispose());
  const result = await api.resyncProject({ projectUri: f.uri, configurationFile: eclipseFile,
    expectedDescriptorDigest: hash(fs.readFileSync(eclipseFile, 'utf8')),
    expectedFingerprint: buildFingerprint(f.root), expectedModel: 'eclipse', allowProjectExecution: true });
  const mutation = s.requests.find(item => item.name === 'java.project.changeImportedProjects');
  assert.deepEqual(mutation.args,
    [[pathToFileURL(fs.realpathSync.native(eclipseFile)).href], [], [f.uri]]);
  assert.equal(result.projects.find(item => item.root === f.root).tool, 'eclipse');
});

test('the first import of an Eclipse project stands the filter that the engine writes, and no other change', async t => {
  const f = workbenchFixture.fixture(t), s = workbenchFixture.fakeVscode(f), file = path.join(f.root, '.project');
  fs.rmSync(path.join(f.root, 'pom.xml'), { force: true });
  fs.writeFileSync(file, '<projectDescription><name>sample</name><natures><nature>org.eclipse.jdt.core.javanature</nature></natures></projectDescription>');
  const original = s.java.requestWorkspaceCommand;
  let write = () => takeIn(f.root);
  s.java.requestWorkspaceCommand = async (name, args, token) => {
    if (name === 'java.project.getSettings') return { ...await original(name, args, token), 'org.eclipse.jdt.ls.core.natureIds': ['org.eclipse.jdt.core.javanature'] };
    if (name === 'java.project.changeImportedProjects') write();
    return original(name, args, token);
  };
  const api = registerJavaWorkbench(s.context, s.vscode, s.java, s.output, { runner: s.runner });
  t.after(() => api.dispose());
  const importOnce = () => {
    const [descriptor] = reviewProjectSelection(file).available;
    return api.resyncProject({ projectUri: f.uri, configurationFile: file, expectedDescriptorDigest: descriptor.digest,
      expectedFingerprint: buildFingerprint(f.root), expectedModel: 'eclipse', allowProjectExecution: true });
  };
  assert.equal((await importOnce()).projects.find(item => item.root === f.root).tool, 'eclipse');
  assert.match(fs.readFileSync(file, 'utf8'), /regexFilterMatcher/);
  write = () => takeIn(f.root, { nature: 'org.example.other' });
  await assert.rejects(importOnce(), /descriptor changed during import/);
});

test('matching Maven model updates in place and rejects an unreviewed mismatched descriptor', async t => {
  const f = workbenchFixture.fixture(t), s = workbenchFixture.fakeVscode(f);
  fs.writeFileSync(path.join(f.root, 'build.gradle'), 'plugins { id "java" }');
  const pom = path.join(f.root, 'pom.xml'), gradle = path.join(f.root, 'build.gradle');
  const original = s.java.requestWorkspaceCommand;
  s.java.requestWorkspaceCommand = async (name, args, token) => name === 'java.project.getSettings'
    ? { ...await original(name, args, token), 'org.eclipse.jdt.ls.core.natureIds': ['org.eclipse.m2e.core.maven2Nature'] }
    : original(name, args, token);
  const api = registerJavaWorkbench(s.context, s.vscode, s.java, s.output, { runner: s.runner });
  t.after(() => api.dispose());
  const expectedFingerprint = buildFingerprint(f.root);
  await assert.rejects(api.resyncProject({ projectUri: f.uri, configurationFile: gradle,
    expectedDescriptorDigest: hash(fs.readFileSync(gradle, 'utf8')), expectedFingerprint,
    expectedModel: 'maven', allowProjectExecution: true }), /exact Maven or Gradle/);
  await api.resyncProject({ projectUri: f.uri, configurationFile: pom,
    expectedDescriptorDigest: hash(fs.readFileSync(pom, 'utf8')), expectedFingerprint,
    expectedModel: 'maven', allowProjectExecution: true });
  const mutation = s.requests.find(item => item.name === 'java.project.changeImportedProjects');
  assert.deepEqual(mutation.args, [[], [f.uri], []]);
});

test('changing an already imported model with nested Java components requires separate review', async t => {
  const f = workbenchFixture.fixture(t), s = workbenchFixture.fakeVscode(f);
  fs.writeFileSync(path.join(f.root, 'build.gradle'), 'plugins { id "java" }');
  const child = path.join(f.root, 'child');
  fs.mkdirSync(child);
  const original = s.java.requestWorkspaceCommand;
  s.java.requestWorkspaceCommand = async (name, args, token) => {
    if (name === 'java.project.getAll') return [f.uri, pathToFileURL(child).href];
    if (name === 'java.project.getSettings') {
      return { ...await original(name, args, token),
        'org.eclipse.jdt.ls.core.natureIds': ['org.eclipse.buildship.core.gradleprojectnature'] };
    }
    return original(name, args, token);
  };
  const api = registerJavaWorkbench(s.context, s.vscode, s.java, s.output, { runner: s.runner });
  t.after(() => api.dispose());
  const pom = path.join(f.root, 'pom.xml');
  await assert.rejects(api.resyncProject({ projectUri: f.uri, configurationFile: pom,
    expectedDescriptorDigest: hash(fs.readFileSync(pom, 'utf8')), expectedFingerprint: buildFingerprint(f.root),
    expectedModel: 'maven', allowProjectExecution: true }), /multi-module/);
  assert.equal(s.requests.filter(item => item.name === 'java.project.changeImportedProjects').length, 0);
});

test('JDT resync updates observed multi-module components and rejects a stale child build', async t => {
  for (const model of ['maven', 'gradle']) {
    const f = workbenchFixture.fixture(t, { tool: model }), s = workbenchFixture.fakeVscode(f);
    const childNames = ['app', 'core'];
    const childRoots = childNames.map(name => path.join(f.root, name));
    const parentGav = '<groupId>fixture</groupId><artifactId>reactor</artifactId><version>1</version>';
    if (model === 'maven') {
      fs.writeFileSync(path.join(f.root, 'pom.xml'),
        `<project>${parentGav}<packaging>pom</packaging><modules><module>app</module><module>core</module></modules></project>`);
    } else {
      fs.writeFileSync(path.join(f.root, 'settings.gradle'),
        'rootProject.name = "reactor"\ninclude(":app", ":core")\n');
    }
    for (const [index, child] of childRoots.entries()) {
      const source = path.join(child, 'src/main/java/fixture');
      fs.mkdirSync(source, { recursive: true });
      fs.writeFileSync(path.join(source, `Child${index}.java`),
        `package fixture; public class Child${index} {}\n`);
      fs.writeFileSync(path.join(child, model === 'maven' ? 'pom.xml' : 'build.gradle'),
        model === 'maven'
          ? `<project><parent>${parentGav}</parent><artifactId>${childNames[index]}</artifactId></project>`
          : "plugins { id 'java' }\n");
    }
    const childUris = childRoots.map(root => pathToFileURL(root).href);
    const original = s.java.requestWorkspaceCommand;
    s.java.requestWorkspaceCommand = async (name, args, token) => {
      if (name === 'java.project.getAll') return childUris;
      if (name === 'java.project.getSettings') {
        const root = fileURLToPath(args[0]);
        return {
          'org.eclipse.jdt.ls.core.sourcePaths': [path.join(root, 'src/main/java')],
          'org.eclipse.jdt.ls.core.vm.location': f.javaHome,
          'org.eclipse.jdt.ls.core.outputPath': path.join(root, 'target/classes'),
          'org.eclipse.jdt.ls.core.natureIds': [model === 'maven'
            ? 'org.eclipse.m2e.core.maven2Nature' : 'org.eclipse.buildship.core.gradleprojectnature'],
          'org.eclipse.jdt.core.compiler.compliance': '25'
        };
      }
      if (name === 'java.project.getClasspaths') return { projectRoot: args[0], classpaths: [], modulepaths: [] };
      return original(name, args, token);
    };
    const api = registerJavaWorkbench(s.context, s.vscode, s.java, s.output, { runner: s.runner });
    t.after(() => api.dispose());
    const review = reviewProjectSelection(f.root);
    const descriptor = review.available[0];
    assert.deepEqual(descriptor.moduleGraph.members, childRoots);
    const options = {
      projectUri: f.uri, configurationFile: descriptor.path,
      expectedDescriptorDigest: descriptor.digest,
      expectedFingerprint: review.fingerprint,
      expectedModuleFingerprint: descriptor.moduleGraph.fingerprint,
      expectedModel: model, allowProjectExecution: true
    };
    const result = await api.resyncProject(options);
    assert.deepEqual(result.projects.filter(project => childRoots.includes(project.root))
      .map(project => project.root).sort(), childRoots.sort());
    const mutation = s.requests.find(item => item.name === 'java.project.changeImportedProjects');
    assert.deepEqual(mutation.args, [[], childUris, []]);
    fs.appendFileSync(path.join(childRoots[0], model === 'maven' ? 'pom.xml' : 'build.gradle'),
      '\n// changed after the import review\n');
    await assert.rejects(api.resyncProject(options), /reviewed project module graph changed/i);
    assert.equal(s.requests.filter(item => item.name === 'java.project.changeImportedProjects').length, 1);
  }
});

test('31 Maven reactor members remain a reviewed import and expose the last Java source', async t => {
  const f = workbenchFixture.fixture(t, { tool: 'maven' });
  const s = workbenchFixture.fakeVscode(f);
  const parentGav = '<groupId>fixture</groupId><artifactId>reactor</artifactId><version>1</version>';
  const names = Array.from({ length: 31 }, (_, index) => 'm' + String(index + 1).padStart(2, '0'));
  const children = names.map(name => path.join(f.root, name));
  fs.writeFileSync(path.join(f.root, 'pom.xml'),
    `<project>${parentGav}<packaging>pom</packaging><modules>${names.map(name =>
      `<module>${name}</module>`).join('')}</modules></project>`);
  for (const [index, child] of children.entries()) {
    const source = path.join(child, 'src', 'main', 'java');
    fs.mkdirSync(source, { recursive: true });
    fs.writeFileSync(path.join(child, 'pom.xml'),
      `<project><parent>${parentGav}</parent><artifactId>${names[index]}</artifactId></project>`);
    fs.writeFileSync(path.join(source, `Member${index}.java`), `class Member${index} {}`);
  }
  const review = reviewProjectSelection(f.root), descriptor = review.available[0];
  assert.equal(descriptor.moduleGraph?.members.length, 31);
  const childUris = children.map(child => pathToFileURL(child).href);
  const original = s.java.requestWorkspaceCommand;
  s.java.requestWorkspaceCommand = async (name, args, token) => {
    if (name === 'java.project.getAll') return childUris;
    if (name === 'java.project.getSettings') {
      const child = fileURLToPath(args[0]);
      assert.ok(children.includes(child));
      return { 'org.eclipse.jdt.ls.core.sourcePaths': [path.join(child, 'src', 'main', 'java')],
        'org.eclipse.jdt.ls.core.natureIds': ['org.eclipse.m2e.core.maven2Nature'],
        'org.eclipse.jdt.ls.core.vm.location': f.javaHome,
        'org.eclipse.jdt.ls.core.outputPath': path.join(child, 'target', 'classes') };
    }
    if (name === 'java.project.getClasspaths') return { classpaths: [], modulepaths: [] };
    return original(name, args, token);
  };
  const api = registerJavaWorkbench(s.context, s.vscode, s.java, s.output, { runner: s.runner });
  t.after(() => api.dispose());
  const result = await api.resyncProject({ projectUri: f.uri, configurationFile: descriptor.path,
    expectedDescriptorDigest: descriptor.digest, expectedFingerprint: review.fingerprint,
    expectedModuleFingerprint: descriptor.moduleGraph.fingerprint,
    expectedModel: 'maven', allowProjectExecution: true });
  assert.equal(result.projects.filter(project => children.includes(project.root)).length, 31);
  assert.equal(result.projects.find(project => project.root === f.root)?.buildOnly, true);
  assert.equal(new Set(result.projects.map(project => project.id)).size, 32);
  const nodes = [...api.getTreeChildren()];
  let lastFile;
  for (let cursor = 0; cursor < nodes.length; cursor++) {
    const node = nodes[cursor];
    if (node.kind === 'file' && node.path.endsWith(path.join('m31', 'src', 'main', 'java', 'Member30.java'))) {
      lastFile = node;
      break;
    }
    nodes.push(...api.getTreeChildren(node.id));
  }
  assert.ok(lastFile);
  const document = await s.commands.get('rocketbrain.java.workbench.openSource')(lastFile.id);
  assert.match(document.getText(), /class Member30/u);
});

test('Maven reactor review accepts 64 total projects and refuses a 65th', t => {
  const f = workbenchFixture.fixture(t, { tool: 'maven' });
  const parentGav = '<groupId>fixture</groupId><artifactId>reactor</artifactId><version>1</version>';
  const names = Array.from({ length: 64 }, (_, index) => 'm' + String(index + 1).padStart(2, '0'));
  const writeRoot = count => fs.writeFileSync(path.join(f.root, 'pom.xml'),
    `<project>${parentGav}<packaging>pom</packaging><modules>${names.slice(0, count).map(name =>
      `<module>${name}</module>`).join('')}</modules></project>`);
  for (const name of names) {
    const child = path.join(f.root, name);
    fs.mkdirSync(child);
    fs.writeFileSync(path.join(child, 'pom.xml'),
      `<project><parent>${parentGav}</parent><artifactId>${name}</artifactId></project>`);
  }
  writeRoot(63);
  assert.equal(reviewProjectSelection(f.root).available[0].moduleGraph?.members.length, 63);
  writeRoot(64);
  assert.equal(reviewProjectSelection(f.root).available[0].moduleGraph, undefined);
});
