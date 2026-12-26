'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { pathToFileURL } = require('node:url');
const { registerProjectImport: registerProjectImportHost } = require('../src/java/project-import-vscode');
const { reviewProjectSelection, verifyProjectReview } = require('../src/java/project-import');

const generatedFixtureEntries = new Set([
  '.classpath', '.project', '.settings', '.idea', '.gradle', 'target', 'build', 'bin'
]);
function cleanImportFixture(t, ...relativePath) {
  const source = path.join(__dirname, 'fixtures', ...relativePath);
  const parent = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-clean-import-fixture-')));
  const root = path.join(parent, path.basename(source));
  fs.cpSync(source, root, { recursive: true,
    filter: entry => entry === source || !generatedFixtureEntries.has(path.basename(entry)) });
  t.after(() => {
    assert.equal(path.dirname(parent), fs.realpathSync.native(os.tmpdir()));
    assert.match(path.basename(parent), /^rb-clean-import-fixture-/);
    fs.rmSync(parent, { recursive: true, force: true });
  });
  return root;
}

test('Project from Existing Sources requires reviewed backup before settings-only Maven import', async t => {
  const base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-settings-import-')));
  t.after(() => {
    assert.equal(path.dirname(base), fs.realpathSync.native(os.tmpdir()));
    assert.match(path.basename(base), /^rb-settings-import-/);
    fs.rmSync(base, { recursive: true, force: true });
  });
  const root = path.join(base, 'project'), source = path.join(root, 'src', 'main', 'java');
  fs.mkdirSync(source, { recursive: true });
  fs.mkdirSync(path.join(root, '.settings'));
  fs.writeFileSync(path.join(root, '.settings', 'user.prefs'), 'user=true\n');
  fs.writeFileSync(path.join(root, 'pom.xml'),
    '<project><modelVersion>4.0.0</modelVersion><groupId>example</groupId>' +
    '<artifactId>app</artifactId><version>1.0</version></project>');
  fs.writeFileSync(path.join(source, 'App.java'), 'class App {}');
  const review = reviewProjectSelection(root), maven = review.available.find(item => item.model === 'maven');
  assert.ok(maven);
  let approve = false, backupFails = false, prepared = 0, imported = 0;
  let openRoots = [root];
  const metadataDialogs = [];
  const vscode = {
    Uri: { file: fsPath => ({ fsPath, scheme: 'file' }) },
    ProgressLocation: { Notification: 1 }, workspace: { isTrusted: true },
    commands: { registerCommand: () => ({ dispose() {} }), async executeCommand(command) {
      if (command === 'rocketbrain.desktop.existingSourcesChoiceDialog') {
        return { branch: 'external', file: maven.file, model: 'maven' };
      }
      return undefined;
    } },
    window: {
      async showWarningMessage(message, options, ...actions) {
        if (message.startsWith('Protect existing Eclipse metadata')) metadataDialogs.push(options.detail);
        return approve && actions.includes('Back Up Metadata and Import')
          ? 'Back Up Metadata and Import' : actions.includes('Continue') ? 'Continue' : undefined;
      },
      async showInformationMessage() {}, async showQuickPick() { throw Error('Unexpected picker'); },
      async withProgress(_options, run) { return run({}, { isCancellationRequested: false }); }
    }
  };
  const importer = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'running', javaHome: 'fixture JDK' }),
      async prepareSettingsOnlyMaven(candidate) {
        assert.equal(candidate, root);
        prepared++;
        if (backupFails) throw Error('Backup verification failed');
        return { status: 'prepared', backupRoot: path.join(base, 'backup'), previous: undefined };
      }, async restoreSettingsOnlyMaven() { throw Error('A successful import must retain the backup.'); } },
    workspaceRoots: () => openRoots, configuredJdks: () => [], autoResume: false,
    async resyncProject(options) {
      assert.equal(prepared, imported + 2, 'verified backup must precede every Java import request');
      assert.equal(options.expectedModel, 'maven');
      imported++;
      return { projects: [{ root, natures: ['org.eclipse.m2e.core.maven2Nature'],
        sourceRoots: [{ path: source, name: 'src/main/java' }] }] };
    }
  });
  try {
    assert.equal((await importer.projectFromExistingSources({ uri: root })).status, 'cancelled');
    assert.equal(prepared, 0);
    assert.equal(imported, 0);
    assert.match(metadataDialogs[0], /\.settings[\\/]user\.prefs/,
      'the approval shows the exact affected file');
    for (let index = 0; index < 14; index++) {
      fs.writeFileSync(path.join(root, '.settings', `extra-${index}.prefs`), 'review=true\n');
    }
    approve = true;
    backupFails = true;
    await assert.rejects(importer.projectFromExistingSources({ uri: root }),
      /Backup verification failed/);
    assert.match(metadataDialogs.at(-1), /and 3 more files/,
      'a long file list is bounded and states the omitted count');
    assert.equal(imported, 0, 'backup failure must leave JDT import unstarted');
    backupFails = false;
    const result = await importer.projectFromExistingSources({ uri: root });
    assert.equal(result.status, 'imported');
    assert.equal(result.settingsBackup, path.join(base, 'backup'));
    assert.equal(prepared, 2);
    assert.equal(imported, 1);
    assert.equal((await importer.importProject({ uri: vscode.Uri.file(root) })).status, 'imported',
      'standard Import Project routes through the metadata review');
    assert.equal((await importer.openProject({ uri: vscode.Uri.file(root) })).status, 'imported',
      'Open Project routes through the same metadata review');
    assert.equal(prepared, 4);
    assert.equal(imported, 3);
    const safeImport = await importer.importProject({ uri: vscode.Uri.file(root), safeMode: true });
    assert.equal(safeImport.safeMode, true);
    const safeOpen = await importer.openProject({ uri: vscode.Uri.file(root), safeMode: true });
    assert.equal(safeOpen.safeMode, true);
    assert.equal(prepared, 4, 'Safe Mode never prepares metadata for JDT');
    assert.equal(imported, 3, 'Safe Mode never runs Java import');
    openRoots = [base];
    assert.equal((await importer.importProject({ uri: vscode.Uri.file(root),
      workspaceRoot: base })).status, 'imported',
    'a nested Maven project retains its repository workspace root through the review route');
    assert.equal(prepared, 5);
    assert.equal(imported, 4);
    openRoots = [root];
    fs.writeFileSync(path.join(root, '.classpath'), '<classpath/>');
    assert.equal((await importer.openProject({ uri: vscode.Uri.file(root) })).status, 'imported',
      'a settings-only Maven project remains reviewable after a classpath appears');
    assert.equal(prepared, 6);
    assert.equal(imported, 5);
    const nestedEclipse = path.join(root, 'modules', 'child');
    fs.mkdirSync(nestedEclipse, { recursive: true });
    fs.writeFileSync(path.join(nestedEclipse, '.project'), '<projectDescription><name>child</name></projectDescription>');
    assert.equal((await importer.openProject({ uri: vscode.Uri.file(root) })).status, 'imported',
      'Maven aggregator with settings and a nested .project stays on the reviewed Maven route');
    assert.equal((await importer.importProject({ uri: vscode.Uri.file(root) })).status, 'imported');
    assert.equal(prepared, 8);
    assert.equal(imported, 7);
  } finally { importer.dispose(); }
});

// These legacy host fixtures do not provide the standalone Desktop import dialog.
function registerProjectImport(vscode, options) {
  const execute = vscode.commands.executeCommand;
  if (typeof execute === 'function') {
    vscode.commands.executeCommand = (name, ...args) => {
      if (name === 'rocketbrain.desktop.buildImportSettingsDialog') {
        throw Error(`command '${name}' not found`);
      }
      return execute.call(vscode.commands, name, ...args);
    };
  }
  return registerProjectImportHost(vscode, options);
}

test('failed Gradle import offers reviewed source-only index without writing the original project', async t => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-gradle-import-fallback-'));
  t.after(() => {
    assert.equal(path.dirname(fs.realpathSync.native(base)), fs.realpathSync.native(os.tmpdir()));
    assert.ok(path.basename(base).startsWith('rb-gradle-import-fallback-'));
    fs.rmSync(base, { recursive: true, force: true });
  });
  const root = path.join(base, 'project');
  fs.mkdirSync(path.join(root, 'app/src/main/java/example'), { recursive: true });
  fs.writeFileSync(path.join(root, 'build.gradle'), 'plugins { id "java" }\n');
  fs.writeFileSync(path.join(root, 'settings.gradle'), "include ':app'\n");
  fs.writeFileSync(path.join(root, 'app/build.gradle'), 'plugins { id "java" }\n');
  fs.writeFileSync(path.join(root, 'app/src/main/java/example/App.java'), 'package example; class App {}\n');
  const before = fs.readdirSync(root).sort();
  // CI can expose os.tmpdir() through an 8.3 alias while project review
  // resolves the same directory to its long physical path.
  const openWorkspaceRoot = fs.realpathSync.native(root);
  const warnings = [], selected = [];
  const vscode = {
    Uri: { file: fsPath => ({ fsPath }) },
    workspace: { isTrusted: true }, ProgressLocation: { Notification: 1 },
    window: {
      async showWarningMessage(title, detail) {
        warnings.push([title, detail]);
        return title === 'Review Java project import' ? 'Continue' :
          title === 'Gradle model import did not complete.' ? 'Index Java Sources' : undefined;
      },
      async showInformationMessage() {},
      async showQuickPick() { throw Error('An already open project must not request a window choice.'); },
      async withProgress(_options, run) { return run(undefined, { isCancellationRequested: false }); },
    },
    commands: { registerCommand() { return { dispose() {} }; } },
  };
  const importer = registerProjectImport(vscode, {
    java: {
      getState: () => ({ state: 'running', javaHome: 'fixture JDK' }),
      getSourceFallback: () => null,
      async activateSourceFallback(plan) {
        selected.push(plan);
        return { status: 'source-indexed', root, sourceRoots: plan.sourceRoots.length };
      }
    },
    workspaceRoots: () => [openWorkspaceRoot], configuredJdks: () => [], autoResume: false,
    async resyncProject() { throw Error('Gradle project model failed'); }
  });
  try {
    const result = await importer.importProject({ uri: vscode.Uri.file(root) });
    assert.equal(result.status, 'source-indexed');
    assert.equal(selected.length, 1);
    assert.equal(selected[0].sourceRoots.length, 1);
    assert.equal(warnings.at(-1)[0], 'Gradle model import did not complete.');
    assert.match(warnings.at(-1)[1].detail, /separate JDT source index/);
    assert.deepEqual(fs.readdirSync(root).sort(), before);
  } finally { importer.dispose(); }
});

test('Gradle component without a reviewed Java source root stays under status review', async t => {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-gradle-source-observation-')));
  t.after(() => {
    assert.equal(path.dirname(root), fs.realpathSync.native(os.tmpdir()));
    assert.match(path.basename(root), /^rb-gradle-source-observation-/);
    fs.rmSync(root, { recursive: true, force: true });
  });
  const javaRoot = path.join(root, 'src/main/java');
  fs.mkdirSync(javaRoot, { recursive: true });
  fs.writeFileSync(path.join(root, 'build.gradle'), 'plugins { id "java" }\n');
  fs.writeFileSync(path.join(javaRoot, 'App.java'), 'class App {}\n');
  const key = 'rocketbrain.java.pendingProjectImport.v1.' + createHash('sha256')
    .update(path.resolve(root).toLowerCase()).digest('hex');
  const pending = new Map(), warnings = [];
  const pendingState = { get: name => pending.get(name), async update(name, value) {
    if (value === undefined) pending.delete(name);
    else pending.set(name, value);
  } };
  const project = sourceObserved => ({ root, uri: pathToFileURL(root).href,
    natures: ['org.eclipse.buildship.core.gradleprojectnature'],
    sourceRoots: sourceObserved ? [{ path: javaRoot, scope: 'main', unavailable: false }] : [] });
  let sourceObserved = false, resyncs = 0;
  const vscode = {
    Uri: { file: fsPath => ({ fsPath }) }, workspace: { isTrusted: true },
    ProgressLocation: { Notification: 1 },
    window: {
      async showWarningMessage(title) {
        warnings.push(title);
        return title === 'Review Java project import' ? 'Continue' : undefined;
      },
      async showInformationMessage() {},
      async withProgress(_options, run) { return run(undefined, { isCancellationRequested: false }); }
    },
    commands: { registerCommand() { return { dispose() {} }; },
      async executeCommand(name) {
        if (name === 'rocketbrain.desktop.projectTrustDialog') return { status: 'trusted', path: root };
        throw Error('Unexpected command ' + name);
      } }
  };
  const importer = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'running', javaHome: 'fixture JDK' }) },
    workspaceRoots: () => [root], configuredJdks: () => [], pendingState, autoResume: false,
    async resyncProject() { resyncs++; return { projects: [project(false)] }; },
    async refresh() { return { projects: [project(sourceObserved)] }; }
  });
  try {
    const first = await importer.importProject({ uri: vscode.Uri.file(root) });
    assert.deepEqual({ status: first.status, reason: first.reason, expectedJavaRoots: first.expectedJavaRoots },
      { status: 'review-required', reason: 'source-roots-unobserved', expectedJavaRoots: 1 });
    assert.equal(first.tool, 'gradle');
    assert.equal(pending.get(key).reason, 'indeterminate');
    assert.match(warnings.at(-1), /Java navigation is not confirmed/);
    assert.equal((await importer.resumePendingImport({ manual: true })).status, 'review-required');
    assert.equal(pending.get(key).reason, 'indeterminate');
    assert.equal(resyncs, 1, 'status checks must not replay Gradle configuration');
    sourceObserved = true;
    const completed = await importer.resumePendingImport({ manual: true });
    assert.equal(completed.status, 'observed-after-timeout');
    assert.equal(completed.sourceRoots, 1);
    assert.equal(pending.size, 0);
    assert.equal(resyncs, 1);
  } finally { importer.dispose(); }
});

test('Maven reactor sources in child modules keep clone import pending until JDT exposes them', async t => {
  const parent = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-maven-reactor-source-')));
  t.after(() => {
    assert.equal(path.dirname(parent), fs.realpathSync.native(os.tmpdir()));
    assert.match(path.basename(parent), /^rb-maven-reactor-source-/);
    fs.rmSync(parent, { recursive: true, force: true });
  });
  const root = path.join(parent, 'reactor');
  fs.cpSync(path.join(__dirname, 'fixtures', 'refactoring-v24-maven'), root,
    { recursive: true, filter: entry => !generatedFixtureEntries.has(path.basename(entry)) });
  const review = reviewProjectSelection(root);
  const model = review.available.find(item => item.model === 'maven');
  assert.equal(model.moduleGraph.members.length, 3);
  const modules = model.moduleGraph.members;
  const key = 'rocketbrain.java.pendingProjectImport.v1.' + createHash('sha256')
    .update(path.resolve(root).toLowerCase()).digest('hex');
  const pending = new Map();
  const pendingState = { get: name => pending.get(name), async update(name, value) {
    if (value === undefined) pending.delete(name);
    else pending.set(name, value);
  } };
  let rootsObserved = false;
  const projects = () => modules.map(member => ({ root: member, uri: pathToFileURL(member).href,
    natures: ['org.eclipse.m2e.core.maven2Nature'], sourceRoots: rootsObserved
      ? [{ path: path.join(member, 'src/main/java'), scope: 'main', unavailable: false }] : [] }));
  const vscode = { Uri: { file: fsPath => ({ fsPath }) }, workspace: { isTrusted: true },
    ProgressLocation: { Notification: 1 },
    window: { async showWarningMessage(title) {
      return title === 'Review Java project import' ? 'Continue' : undefined;
    }, async showInformationMessage() {},
    async withProgress(_options, run) { return run(undefined, { isCancellationRequested: false }); } },
    commands: { registerCommand() { return { dispose() {} }; },
      async executeCommand(name) {
        if (name === 'rocketbrain.desktop.projectTrustDialog') return { status: 'trusted', path: root };
        throw Error('Unexpected command ' + name);
      } } };
  const importer = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'running', javaHome: 'fixture JDK' }) },
    workspaceRoots: () => [root], configuredJdks: () => [], pendingState, autoResume: false,
    async resyncProject() { return { projects: projects() }; },
    async refresh() { return { projects: projects() }; }
  });
  try {
    const first = await importer.importProject({ uri: vscode.Uri.file(root) }, undefined, { origin: 'clone' });
    assert.deepEqual({ status: first.status, tool: first.tool, reason: first.reason,
      expectedJavaRoots: first.expectedJavaRoots },
    { status: 'review-required', tool: 'maven', reason: 'source-roots-unobserved',
      expectedJavaRoots: 3 });
    assert.equal(pending.get(key).origin, 'clone');
    assert.equal((await importer.resumePendingImport({ manual: true })).status, 'review-required');
    rootsObserved = true;
    const completed = await importer.resumePendingImport({ manual: true });
    assert.deepEqual({ status: completed.status, components: completed.components,
      sourceRoots: completed.sourceRoots },
    { status: 'observed-after-timeout', components: 3, sourceRoots: 3 });
    assert.equal(pending.size, 0);
  } finally { importer.dispose(); }
});

for (const model of ['maven', 'gradle']) {
  test(`${model} clone import waits for every reviewed module of the selected model`, async t => {
    const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), `rb-${model}-modules-`)));
    t.after(() => {
      assert.equal(path.dirname(root), fs.realpathSync.native(os.tmpdir()));
      assert.match(path.basename(root), new RegExp(`^rb-${model}-modules-`));
      fs.rmSync(root, { recursive: true, force: true });
    });
    const members = ['app', 'library'].map(name => path.join(root, name));
    if (model === 'maven') {
      fs.writeFileSync(path.join(root, 'pom.xml'),
        '<project><modelVersion>4.0.0</modelVersion><groupId>fixture</groupId>' +
        '<artifactId>parent</artifactId><version>1.0.0</version><packaging>pom</packaging>' +
        '<modules><module>app</module><module>library</module></modules></project>');
    } else {
      fs.writeFileSync(path.join(root, 'build.gradle'), 'plugins { id "base" }\n');
      fs.writeFileSync(path.join(root, 'settings.gradle'), "include ':app', ':library'\n");
    }
    for (const member of members) {
      const javaRoot = path.join(member, 'src/main/java');
      fs.mkdirSync(javaRoot, { recursive: true });
      fs.writeFileSync(path.join(member, model === 'maven' ? 'pom.xml' : 'build.gradle'),
        model === 'maven' ? '<project><modelVersion>4.0.0</modelVersion>' +
          '<parent><groupId>fixture</groupId><artifactId>parent</artifactId>' +
          '<version>1.0.0</version></parent>' +
          `<artifactId>${path.basename(member)}</artifactId></project>` :
          'plugins { id "java" }\n');
      fs.writeFileSync(path.join(javaRoot, 'App.java'), 'class App {}\n');
    }
    assert.deepEqual(reviewProjectSelection(root).available[0].moduleGraph.members, members);
    const key = 'rocketbrain.java.pendingProjectImport.v1.' + createHash('sha256')
      .update(path.resolve(root).toLowerCase()).digest('hex');
    const pending = new Map(), notices = [];
    const pendingState = { get: name => pending.get(name), async update(name, value) {
      if (value === undefined) pending.delete(name);
      else pending.set(name, value);
    } };
    const project = member => ({ root: member, uri: pathToFileURL(member).href,
      natures: [model === 'maven' ? 'org.eclipse.m2e.core.maven2Nature' :
        'org.eclipse.buildship.core.gradleprojectnature'],
      sourceRoots: [{ path: path.join(member, 'src/main/java'), scope: 'main', unavailable: false }] });
    const oppositeNature = model === 'maven' ? 'org.eclipse.buildship.core.gradleprojectnature' :
      'org.eclipse.m2e.core.maven2Nature';
    const wrongModel = { ...project(members[1]), natures: [oppositeNature] };
    let allObserved = false, resyncs = 0;
    const vscode = { Uri: { file: fsPath => ({ fsPath }) },
      workspace: { isTrusted: true }, ProgressLocation: { Notification: 1 },
      window: { async showWarningMessage(title) {
        notices.push(title);
        return title === 'Review Java project import' ? 'Continue' : undefined;
      }, async showInformationMessage(title) { notices.push(title); },
      async withProgress(_options, run) { return run(undefined, { isCancellationRequested: false }); } },
      commands: { registerCommand() { return { dispose() {} }; },
        async executeCommand(name) {
          if (name === 'rocketbrain.desktop.projectTrustDialog') return { status: 'trusted', path: root };
          throw Error('Unexpected command ' + name);
        } }
    };
    const importer = registerProjectImport(vscode, {
      java: { getState: () => ({ state: 'running', javaHome: 'fixture JDK' }) },
      workspaceRoots: () => [root], configuredJdks: () => [], pendingState, autoResume: false,
      async resyncProject() { resyncs++; return { projects: [project(members[0]), wrongModel] }; },
      async refresh() { return { projects: allObserved ? members.map(project) : [project(members[0]), wrongModel] }; }
    });
    try {
      const first = await importer.importProject({ uri: vscode.Uri.file(root) }, undefined,
        { origin: 'clone' });
      assert.equal(first.status, 'review-required');
      assert.equal(first.reason, 'modules-unobserved');
      assert.equal(first.observedModules, 1);
      assert.equal(first.unobservedReviewedModules, 1);
      assert.equal(pending.get(key).reason, 'indeterminate');
      assert.equal(pending.get(key).origin, 'clone');
      assert.equal(resyncs, 1);
      assert.equal((await importer.resumePendingImport({ manual: true })).status, 'review-required');
      allObserved = true;
      const completed = await importer.resumePendingImport({ manual: true });
      assert.equal(completed.status, 'observed-after-timeout');
      assert.equal(completed.components, 2);
      assert.equal(pending.size, 0);
      assert.equal(resyncs, 1, 'status checks must not reexecute the build');
      assert.ok(notices.some(title => /module/i.test(title)));
    } finally { importer.dispose(); }
  });
}

test('incomplete Gradle review keeps an observed subset pending until every existing module appears', async t => {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-partial-gradle-members-')));
  t.after(() => {
    assert.equal(path.dirname(root), fs.realpathSync.native(os.tmpdir()));
    assert.match(path.basename(root), /^rb-partial-gradle-members-/);
    fs.rmSync(root, { recursive: true, force: true });
  });
  fs.writeFileSync(path.join(root, 'settings.gradle'), "include ':app', ':library', ':unavailable'\n");
  fs.writeFileSync(path.join(root, 'build.gradle'), 'plugins { id "base" }\n');
  for (const name of ['app', 'library']) {
    const module = path.join(root, name), javaRoot = path.join(module, 'src/main/java');
    fs.mkdirSync(javaRoot, { recursive: true });
    fs.writeFileSync(path.join(module, 'build.gradle'), 'plugins { id "java" }\n');
    fs.writeFileSync(path.join(javaRoot, 'App.java'), 'class App {}\n');
  }
  const review = reviewProjectSelection(root);
  const selected = review.available.find(item => item.model === 'gradle');
  assert.equal(selected.moduleGraph, undefined);
  assert.equal(selected.moduleReview.complete, false);
  assert.equal(selected.moduleReview.members.length, 2);
  assert.equal(selected.moduleReview.missing.length, 1);
  const members = selected.moduleReview.members;
  const key = 'rocketbrain.java.pendingProjectImport.v1.' + createHash('sha256')
    .update(path.resolve(root).toLowerCase()).digest('hex');
  const pending = new Map(), warnings = [];
  const pendingState = { get: name => pending.get(name), async update(name, value) {
    if (value === undefined) pending.delete(name);
    else pending.set(name, value);
  } };
  const project = member => ({ root: member.root, uri: pathToFileURL(member.root).href,
    natures: ['org.eclipse.buildship.core.gradleprojectnature'],
    sourceRoots: [{ path: path.join(root, ...member.sourceRoots[0].relative.split('/')),
      scope: 'main', unavailable: false }] });
  let allObserved = false, resyncs = 0;
  const vscode = { Uri: { file: fsPath => ({ fsPath }) }, workspace: { isTrusted: true },
    ProgressLocation: { Notification: 1 },
    window: { async showWarningMessage(title) {
      warnings.push(title);
      return title === 'Review Java project import' ? 'Continue' : undefined;
    }, async showInformationMessage() {},
    async withProgress(_options, run) { return run(undefined, { isCancellationRequested: false }); } },
    commands: { registerCommand() { return { dispose() {} }; },
      async executeCommand(name) {
        if (name === 'rocketbrain.desktop.projectTrustDialog') return { status: 'trusted', path: root };
        throw Error('Unexpected command ' + name);
      } }
  };
  const importer = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'running', javaHome: 'fixture JDK' }) },
    workspaceRoots: () => [root], configuredJdks: () => [], pendingState, autoResume: false,
    async resyncProject() { resyncs++; return { projects: (allObserved ? members : members.slice(0, 1)).map(project) }; },
    async refresh() { return { projects: (allObserved ? members : members.slice(0, 1)).map(project) }; }
  });
  try {
    const first = await importer.importProject({ uri: vscode.Uri.file(root) }, undefined,
      { origin: 'clone' });
    assert.equal(first.status, 'review-required');
    assert.equal(first.reason, 'modules-unobserved');
    assert.equal(first.completeness, 'partial');
    assert.equal(first.reviewedModules, 2);
    assert.equal(first.observedModules, 1);
    assert.equal(first.unavailableDeclarations, 1);
    assert.equal(pending.get(key).reason, 'indeterminate');
    assert.equal(pending.get(key).origin, 'clone');
    assert.equal((await importer.resumePendingImport({ manual: true })).status, 'review-required');
    allObserved = true;
    const completed = await importer.resumePendingImport({ manual: true });
    assert.equal(completed.status, 'observed-after-timeout');
    assert.equal(completed.completeness, 'partial');
    assert.equal(completed.observedModules, 2);
    assert.equal(pending.size, 0);
    assert.equal(resyncs, 1, 'status checks must not rerun Gradle');
    assert.ok(warnings.some(message => /module/i.test(message)));
    const direct = await importer.importProject({ uri: vscode.Uri.file(root) }, undefined,
      { origin: 'clone' });
    assert.equal(direct.status, 'imported');
    assert.equal(direct.completeness, 'partial',
      'all observed reviewed modules do not prove the unresolved Gradle declarations');
  } finally { importer.dispose(); }
});

test('a project root reported only under the opposite build model is not imported', async t => {
  for (const model of ['maven', 'gradle']) {
    const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), `rb-${model}-wrong-model-`)));
    t.after(() => {
      assert.equal(path.dirname(root), fs.realpathSync.native(os.tmpdir()));
      assert.match(path.basename(root), new RegExp(`^rb-${model}-wrong-model-`));
      fs.rmSync(root, { recursive: true, force: true });
    });
    const javaRoot = path.join(root, 'src/main/java');
    fs.mkdirSync(javaRoot, { recursive: true });
    fs.writeFileSync(path.join(root, model === 'maven' ? 'pom.xml' : 'build.gradle'),
      model === 'maven' ? '<project><modelVersion>4.0.0</modelVersion></project>' :
        'plugins { id "java" }\n');
    fs.writeFileSync(path.join(javaRoot, 'App.java'), 'class App {}\n');
    const oppositeNature = model === 'maven' ? 'org.eclipse.buildship.core.gradleprojectnature' :
      'org.eclipse.m2e.core.maven2Nature';
    const vscode = { Uri: { file: fsPath => ({ fsPath }) }, workspace: { isTrusted: true },
      ProgressLocation: { Notification: 1 },
      window: { async showWarningMessage(title) {
        return title === 'Review Java project import' ? 'Continue' : undefined;
      }, async withProgress(_options, run) {
        return run(undefined, { isCancellationRequested: false });
      } },
      commands: { registerCommand() { return { dispose() {} }; },
        async executeCommand(name) {
          if (name === 'rocketbrain.desktop.projectTrustDialog') return { status: 'trusted', path: root };
          throw Error('Unexpected command ' + name);
        } }
    };
    const importer = registerProjectImport(vscode, {
      java: { getState: () => ({ state: 'running', javaHome: 'fixture JDK' }) },
      workspaceRoots: () => [root], configuredJdks: () => [], autoResume: false,
      async resyncProject() { return { projects: [{ root, uri: pathToFileURL(root).href,
        natures: [oppositeNature], sourceRoots: [{ path: javaRoot, scope: 'main' }] }] }; }
    });
    try {
      await assert.rejects(importer.importProject({ uri: vscode.Uri.file(root) }),
        /did not report the reviewed project or its modules/);
    } finally { importer.dispose(); }
  }
});

test('Gradle build-only root with no reviewed Java source remains a valid model import', async t => {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-gradle-build-only-')));
  t.after(() => {
    assert.equal(path.dirname(root), fs.realpathSync.native(os.tmpdir()));
    assert.match(path.basename(root), /^rb-gradle-build-only-/);
    fs.rmSync(root, { recursive: true, force: true });
  });
  fs.writeFileSync(path.join(root, 'build.gradle'), 'plugins { id "base" }\n');
  const vscode = { Uri: { file: fsPath => ({ fsPath }) },
    workspace: { isTrusted: true }, ProgressLocation: { Notification: 1 },
    window: { async showWarningMessage(title) {
      return title === 'Review Java project import' ? 'Continue' : undefined;
    }, async showInformationMessage() {},
    async withProgress(_options, run) { return run(undefined, { isCancellationRequested: false }); } },
    commands: { registerCommand() { return { dispose() {} }; },
      async executeCommand(name) {
        if (name === 'rocketbrain.desktop.projectTrustDialog') return { status: 'trusted', path: root };
        throw Error('Unexpected command ' + name);
      } }
  };
  const importer = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'running', javaHome: 'fixture JDK' }) },
    workspaceRoots: () => [root], configuredJdks: () => [], autoResume: false,
    async resyncProject() { return { projects: [{ root, uri: pathToFileURL(root).href,
      natures: ['org.eclipse.buildship.core.gradleprojectnature'], sourceRoots: [] }] }; }
  });
  try {
    const result = await importer.importProject({ uri: vscode.Uri.file(root) });
    assert.equal(result.status, 'imported');
    assert.equal(result.sourceRoots.length, 0);
  } finally { importer.dispose(); }
});

test('cloned Maven project stays under review until JDT reports its Java source root', async t => {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-maven-clone-source-')));
  t.after(() => {
    assert.equal(path.dirname(root), fs.realpathSync.native(os.tmpdir()));
    assert.match(path.basename(root), /^rb-maven-clone-source-/);
    fs.rmSync(root, { recursive: true, force: true });
  });
  const source = path.join(root, 'src/main/java');
  fs.mkdirSync(source, { recursive: true });
  fs.writeFileSync(path.join(root, 'pom.xml'), '<project><modelVersion>4.0.0</modelVersion></project>');
  fs.writeFileSync(path.join(source, 'App.java'), 'class App {}\n');
  const key = 'rocketbrain.java.pendingProjectImport.v1.' + createHash('sha256')
    .update(path.resolve(root).toLowerCase()).digest('hex');
  const pending = new Map(), states = [], warnings = [];
  const pendingState = { get: name => pending.get(name), async update(name, value) {
    if (value === undefined) pending.delete(name);
    else pending.set(name, value);
  } };
  let sourceObserved = false, resyncs = 0;
  const project = () => ({ root, uri: pathToFileURL(root).href,
    natures: ['org.eclipse.m2e.core.maven2Nature'],
    sourceRoots: sourceObserved ? [{ path: source, scope: 'main', unavailable: false }] : [] });
  const vscode = { Uri: { file: fsPath => ({ fsPath }) },
    workspace: { isTrusted: true }, ProgressLocation: { Notification: 1 },
    window: { async showWarningMessage(title) {
      warnings.push(title);
      return title === 'Review Java project import' ? 'Continue' : undefined;
    }, async showInformationMessage() {},
    async withProgress(_options, run) { return run(undefined, { isCancellationRequested: false }); } },
    commands: { registerCommand() { return { dispose() {} }; },
      async executeCommand(name) {
        if (name === 'rocketbrain.desktop.projectTrustDialog') return { status: 'trusted', path: root };
        throw Error('Unexpected command ' + name);
      } }
  };
  const importer = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'running', javaHome: 'fixture JDK' }) },
    workspaceRoots: () => [root], configuredJdks: () => [], pendingState, autoResume: false,
    onContinuationState: state => states.push(state),
    async resyncProject() { resyncs++; return { projects: [project()] }; },
    async refresh() { return { projects: [project()] }; }
  });
  try {
    const first = await importer.importProject({ uri: vscode.Uri.file(root) }, undefined, { origin: 'clone' });
    assert.deepEqual({ status: first.status, reason: first.reason, expectedJavaRoots: first.expectedJavaRoots },
      { status: 'review-required', reason: 'source-roots-unobserved', expectedJavaRoots: 1 });
    assert.equal(first.tool, 'maven');
    assert.equal(pending.get(key).origin, 'clone', 'the Clone continuation must survive a status review');
    assert.equal(states.at(-1).origin, 'clone');
    assert.match(warnings.at(-1), /Java navigation is not confirmed/);
    assert.equal((await importer.resumePendingImport({ manual: true })).status, 'review-required');
    assert.equal(resyncs, 1, 'status checks must not replay Maven configuration');
    sourceObserved = true;
    const completed = await importer.resumePendingImport({ manual: true });
    assert.equal(completed.status, 'observed-after-timeout');
    assert.equal(completed.sourceRoots, 1);
    assert.equal(pending.size, 0);
    assert.equal(states.at(-1), null);
  } finally { importer.dispose(); }
});

test('Home Open requests the observed Windows project chooser and cancel leaves the window unchanged', async () => {
  const dialogs = [];
  const vscode = {
    window: { async showOpenDialog(options) { dialogs.push(options); return undefined; } },
    commands: { registerCommand() { return { dispose() {} }; } }
  };
  const importer = registerProjectImport(vscode, {
    java: { getState: () => ({}) }, workspaceRoots: () => [], configuredJdks: () => []
  });
  try {
    assert.deepEqual(await importer.openProject(), { status: 'cancelled', step: 'selection' });
    assert.deepEqual(dialogs, [{ title: 'Open File or Project', openLabel: 'Select Folder',
      canSelectFiles: true, canSelectFolders: true, canSelectMany: false }]);
  } finally { importer.dispose(); }
});

test('Java File Open starts in the saved project directory and ignores stale or relative defaults', async t => {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-open-default-'));
  t.after(() => {
    assert.equal(path.dirname(fs.realpathSync.native(parent)), fs.realpathSync.native(os.tmpdir()));
    assert.match(path.basename(parent), /^rb-open-default-/);
    fs.rmSync(parent, { recursive: true, force: true });
  });
  let configured = parent;
  const dialogs = [];
  const vscode = {
    Uri: { file: fsPath => ({ scheme: 'file', fsPath }) },
    workspace: { getConfiguration: section => {
      assert.equal(section, 'rocketbrain.java.newProject');
      return { get: key => key === 'defaultParent' ? configured : undefined };
    } },
    window: { async showOpenDialog(options) { dialogs.push(options); return undefined; } },
    commands: { registerCommand() { return { dispose() {} }; } }
  };
  const importer = registerProjectImport(vscode, {
    java: { getState: () => ({}) }, workspaceRoots: () => [], configuredJdks: () => []
  });
  try {
    assert.equal((await importer.openProject()).status, 'cancelled');
    assert.equal(dialogs.at(-1).defaultUri.fsPath, parent);
    configured = 'relative/projects';
    assert.equal((await importer.openProject()).status, 'cancelled');
    assert.equal('defaultUri' in dialogs.at(-1), false);
    configured = path.join(parent, 'not-created');
    assert.equal((await importer.openProject()).status, 'cancelled');
    assert.equal('defaultUri' in dialogs.at(-1), false);
  } finally { importer.dispose(); }
});

test('Project tree context item opens its Java import review from resourceUri', async t => {
  const root = cleanImportFixture(t, 'refactoring-v24-maven');
  const dialogs = [];
  const vscode = {
    window: {
      async showOpenDialog() { throw Error('Context item must not open the file picker.'); },
      async showWarningMessage(title, options) {
        dialogs.push({ title, options });
        return undefined;
      }
    },
    commands: { registerCommand() { return { dispose() {} }; } }
  };
  const importer = registerProjectImport(vscode, {
    java: { getState: () => ({ javaHome: 'test JDK' }) },
    workspaceRoots: () => [], configuredJdks: () => [],
    resyncProject() { throw Error('Cancelled review must not start import.'); }
  });
  try {
    const result = await importer.importProject({
      contextValue: 'rocketbrain.project.directory',
      resourceUri: { scheme: 'file', fsPath: root }
    });
    assert.deepEqual(result, { status: 'cancelled', step: 'review' });
    assert.equal(dialogs.length, 1);
    assert.equal(dialogs[0].title, 'Review Java project import');
    assert.match(dialogs[0].options.detail, /Maven/);
    assert.match(dialogs[0].options.detail, /3 local declared modules/);
  } finally {
    importer.dispose();
  }
});

test('single-model Maven Open and Import ask project trust before Java execution, and nothing after it', async t => {
  const root = cleanImportFixture(t, 'java', 'maven');
  for (const status of ['cancelled', 'safe-mode', 'trusted']) {
    const events = [], stored = new Map();
    const vscode = {
      Uri: { file: fsPath => ({ fsPath }) },
      workspace: { isTrusted: false },
      window: {
        async showWarningMessage(title) { events.push(['warning', title]); return undefined; },
        async showQuickPick() { throw Error('A single Maven model must not show a model picker.'); },
      },
      commands: {
        registerCommand() { return { dispose() {} }; },
        async executeCommand(command, ...args) {
          events.push([command, ...args]);
          if (command === 'rocketbrain.desktop.projectTrustDialog') {
            return { status, path: root };
          }
          if (command === 'vscode.openFolder') return true;
          throw Error('Unexpected command ' + command);
        },
      },
    };
    const importer = registerProjectImport(vscode, {
      java: { getState: () => ({ javaHome: 'test JDK' }),
        async start() { throw Error('Trust decision must precede Java engine startup.'); } },
      workspaceRoots: () => [], configuredJdks: () => [], autoResume: false,
      pendingState: { get: key => stored.get(key), async update(key, value) { if (value) stored.set(key, value); else stored.delete(key); } },
      resyncProject() { throw Error('Trust decision must precede project import.'); },
    });
    try {
      const result = await importer.openProject({ uri: { scheme: 'file', fsPath: root } });
      assert.equal(events[0][0], 'rocketbrain.desktop.projectTrustDialog');
      assert.equal(events[0][1].path, root);
      if (status === 'cancelled') {
        assert.deepEqual(result, { status: 'cancelled', step: 'trust', root });
        assert.equal(events.length, 1);
      } else if (status === 'safe-mode') {
        assert.equal(result.status, 'opened');
        assert.equal(result.safeMode, true);
        assert.equal(result.requiresContinuation, false);
        assert.deepEqual(events.map(item => item[0]), [
          'rocketbrain.desktop.projectTrustDialog', 'vscode.openFolder'
        ]);
      } else {
        // The new window imports it, and nothing else is asked.
        assert.deepEqual(result, { status: 'opened', root, requiresContinuation: true });
        assert.deepEqual(events.map(item => item[0]), [
          'rocketbrain.desktop.projectTrustDialog', 'vscode.openFolder'
        ]);
        assert.equal(stored.size, 1);
      }
    } finally {
      importer.dispose();
    }
  }
});

test('Safe Mode preview retains Maven and Gradle import until the workspace is trusted', async t => {
  for (const tool of ['maven', 'gradle']) await t.test(tool, async t => {
    const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-safe-import-')));
    t.after(() => {
      assert.equal(path.dirname(root), fs.realpathSync.native(os.tmpdir()));
      assert.match(path.basename(root), /^rb-safe-import-/);
      fs.rmSync(root, { recursive: true, force: true });
    });
    const javaRoot = path.join(root, 'src', 'main', 'java');
    fs.mkdirSync(javaRoot, { recursive: true });
    fs.writeFileSync(path.join(javaRoot, 'Main.java'), 'class Main {}\n');
    fs.writeFileSync(path.join(root, tool === 'maven' ? 'pom.xml' : 'build.gradle'),
      tool === 'maven' ? '<project><modelVersion>4.0.0</modelVersion></project>' :
        "plugins { id 'java' }");
    const pending = new Map(), events = [], commands = new Map();
    let trusted = false, workspaceRoots = [path.dirname(root)], imports = 0;
    let onTrustGranted, allowOpen = false;
    const state = { get: key => pending.get(key), async update(key, value) {
      if (value === undefined) pending.delete(key);
      else pending.set(key, value);
    } };
    const vscode = {
      Uri: { file: fsPath => ({ scheme: 'file', fsPath }) },
      workspace: {
        get isTrusted() { return trusted; },
        onDidGrantWorkspaceTrust(listener) {
          onTrustGranted = listener;
          return { dispose() {} };
        }
      },
      ProgressLocation: { Notification: 1 },
      window: {
        async showWarningMessage(message) {
          events.push(['warning', message]);
          return message === 'Review Java project import' ? 'Continue' : undefined;
        },
        async showInformationMessage() {},
        async showQuickPick() { throw Error('A single model needs no picker.'); },
        async withProgress(_options, run) { return run(undefined, { isCancellationRequested: false }); }
      },
      commands: {
        registerCommand(name, fn) { commands.set(name, fn); return { dispose() { commands.delete(name); } }; },
        async executeCommand(name, argument) {
          events.push(['command', name]);
          if (commands.has(name)) return commands.get(name)(argument);
          if (name === 'rocketbrain.desktop.projectTrustDialog') return { status: 'safe-mode', path: root };
          if (name === 'rocketbrain.desktop.buildImportSettingsDialog') return undefined;
          if (name === 'vscode.openFolder') {
            if (!allowOpen) return false;
            workspaceRoots = [root];
            return true;
          }
          throw Error('Unexpected command ' + name);
        }
      }
    };
    const importer = registerProjectImportHost(vscode, {
      java: { getState: () => ({ state: 'running', javaHome: 'fixture JDK' }),
        async start() { throw Error('Safe Mode must not start Java.'); } },
      workspaceRoots: () => workspaceRoots, configuredJdks: () => [],
      pendingState: state, autoResume: false,
      async resyncProject() {
        imports++;
        return { projects: [{ root, uri: pathToFileURL(root).href, buildOnly: false,
          natures: [tool === 'maven' ? 'org.eclipse.m2e.core.maven2Nature' :
            'org.eclipse.buildship.core.gradleprojectnature'],
          sourceRoots: [{ path: javaRoot, scope: 'main', unavailable: false }] }] };
      }
    });
    t.after(() => importer.dispose());
    const request = { uri: vscode.Uri.file(root), openInNewWindow: false,
      ...(tool === 'gradle' && { safeMode: true }) };
    const cancelled = await importer.openProject(request);
    assert.equal(cancelled.status, 'cancelled');
    assert.equal(cancelled.step, 'open-folder');
    assert.equal(pending.size, 0);
    allowOpen = true;
    const opened = await importer.openProject(request);
    assert.equal(opened.status, 'opened');
    assert.equal(opened.safeMode, true);
    assert.equal(imports, 0);
    assert.equal(pending.size, 1);
    assert.equal([...pending.values()][0].reason, 'trust');
    assert.equal((await importer.resumePendingImport()).status, 'trust-needed');
    assert.equal(imports, 0);
    trusted = true;
    assert.equal(typeof onTrustGranted, 'function');
    onTrustGranted();
    for (let attempt = 0; attempt < 100 && (imports !== 1 || pending.size); attempt++) {
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    assert.equal(imports, 1);
    assert.equal(pending.size, 0);
    assert.equal(events.filter(item => item[1] === 'rocketbrain.desktop.projectTrustDialog').length,
      tool === 'gradle' ? 0 : 2);
    assert.equal(events.some(item => item[0] === 'warning'), false, 'the trust that was granted is the answer');
  });
});

test('plain folder Open asks trust before opening and preserves Safe Mode without import', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'rb-plain-open-'));
  t.after(() => {
    assert.ok(root.startsWith(os.tmpdir() + path.sep));
    fs.rmSync(root, { recursive: true, force: true });
  });
  fs.writeFileSync(path.join(root, 'README.md'), 'plain project');
  const events = [];
  const vscode = {
    Uri: { file: fsPath => ({ fsPath }) },
    window: {
      async showQuickPick() { throw Error('No window picker is needed without an open workspace.'); },
      async showInformationMessage(message) { events.push(['information', message]); },
    },
    commands: {
      registerCommand() { return { dispose() {} }; },
      async executeCommand(command, ...args) {
        events.push([command, ...args]);
        if (command === 'rocketbrain.desktop.projectTrustDialog') return { status: 'safe-mode', path: root };
        if (command === 'vscode.openFolder') return true;
        throw Error('Unexpected command ' + command);
      },
    },
  };
  const importer = registerProjectImport(vscode, {
    workspaceRoots: () => [], configuredJdks: () => [], java: { getState: () => ({}) },
  });
  try {
    const result = await importer.openProject({ uri: { scheme: 'file', fsPath: root } });
    assert.equal(result.status, 'opened');
    assert.equal(result.safeMode, true);
    assert.deepEqual(events.slice(0, 2).map(item => item[0]),
      ['rocketbrain.desktop.projectTrustDialog', 'vscode.openFolder']);
  } finally {
    importer.dispose();
  }
});

test('project trust bridge refuses a choice for a different folder', async t => {
  const root = cleanImportFixture(t, 'java', 'maven');
  let opened = false;
  const vscode = {
    Uri: { file: fsPath => ({ fsPath }) },
    window: {
      async showWarningMessage() { throw Error('Wrong project trust must stop before review.'); },
      async showQuickPick() { throw Error('Wrong project trust must stop before model selection.'); },
    },
    commands: {
      registerCommand() { return { dispose() {} }; },
      async executeCommand(command) {
        if (command === 'rocketbrain.desktop.projectTrustDialog')
          return { status: 'trusted', path: path.join(root, 'other') };
        if (command === 'vscode.openFolder') opened = true;
      },
    },
  };
  const importer = registerProjectImport(vscode, {
    java: { getState: () => ({}) }, workspaceRoots: () => [], configuredJdks: () => [],
  });
  try {
    await assert.rejects(importer.openProject({ uri: { scheme: 'file', fsPath: root } }),
      /trust choice does not match/);
    assert.equal(opened, false);
  } finally { importer.dispose(); }
});

test('JDT Eclipse metadata does not invalidate an unchanged Maven import review', t => {
  const parent = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-import-review-')));
  t.after(() => {
    assert.ok(parent.startsWith(fs.realpathSync.native(os.tmpdir()) + path.sep));
    fs.rmSync(parent, { recursive: true, force: true });
  });
  const root = path.join(parent, 'maven-spring');
  fs.cpSync(path.join(__dirname, 'fixtures', 'refactoring-v24-maven'), root, { recursive: true });
  const review = reviewProjectSelection(root);
  fs.writeFileSync(path.join(root, '.project'), '<projectDescription><name>generated</name></projectDescription>');
  assert.equal(verifyProjectReview(review).root, root);
  const sourceDirectory = path.join(root, 'src', 'main', 'java');
  fs.mkdirSync(sourceDirectory, { recursive: true });
  assert.throws(() => verifyProjectReview(review), /changed/);
  fs.rmSync(path.join(root, 'src'), { recursive: true, force: true });
  assert.equal(verifyProjectReview(review).root, root);
  const modulePom = path.join(root, 'rb24-app', 'pom.xml');
  const originalModulePom = fs.readFileSync(modulePom);
  fs.appendFileSync(modulePom, '\n<!-- changed child module -->\n');
  assert.throws(() => verifyProjectReview(review), /changed/);
  fs.writeFileSync(modulePom, originalModulePom);
  assert.equal(verifyProjectReview(review).root, root);
  const rootPom = path.join(root, 'pom.xml');
  const originalRootPom = fs.readFileSync(rootPom);
  fs.appendFileSync(rootPom, '\n<!-- changed after review -->\n');
  assert.throws(() => verifyProjectReview(review), /changed/);
  fs.writeFileSync(rootPom, originalRootPom);
  assert.equal(verifyProjectReview(review).root, root);
});

test('Gradle settings changes remain rejected after a review', t => {
  const parent = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-gradle-review-')));
  t.after(() => {
    assert.ok(parent.startsWith(fs.realpathSync.native(os.tmpdir()) + path.sep));
    fs.rmSync(parent, { recursive: true, force: true });
  });
  const root = path.join(parent, 'gradle-spring');
  fs.cpSync(path.join(__dirname, 'fixtures', 'refactoring-multi'), root, {
    recursive: true, filter: source => !['.gradle', 'build', 'target'].includes(path.basename(source))
  });
  const review = reviewProjectSelection(root);
  fs.writeFileSync(path.join(root, '.project'), '<projectDescription><name>generated</name></projectDescription>');
  assert.equal(verifyProjectReview(review).root, root);
  fs.appendFileSync(path.join(root, 'settings.gradle'), '\n// changed after review\n');
  assert.throws(() => verifyProjectReview(review), /changed/);
});

function pendingCloneFixture(t) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-clone-continuation-')));
  t.after(() => {
    assert.equal(path.dirname(root), fs.realpathSync.native(os.tmpdir()));
    assert.match(path.basename(root), /^rb-clone-continuation-/);
    fs.rmSync(root, { recursive: true, force: true });
  });
  fs.writeFileSync(path.join(root, 'pom.xml'), '<project><modelVersion>4.0.0</modelVersion></project>');
  fs.writeFileSync(path.join(root, 'build.gradle'), "plugins { id 'java' }");
  const review = reviewProjectSelection(root), model = review.available.find(item => item.model === 'maven');
  const key = 'rocketbrain.java.pendingProjectImport.v1.' + createHash('sha256')
    .update(path.resolve(root).toLowerCase()).digest('hex');
  const pending = new Map([[key, { version: 1, root, origin: 'clone', selected: review.selected,
    reviewId: review.reviewId, model: { model: model.model, file: model.file, digest: model.digest },
    createdAt: Date.now(), state: 'open-requested' }]]);
  const pendingState = { get: name => pending.get(name), async update(name, value) {
    if (value === undefined) pending.delete(name);
    else pending.set(name, value);
  } };
  return { root, key, pending, pendingState };
}

test('source-only clone continuation remains incomplete and becomes retryable after detach', async t => {
  const { root, key, pending, pendingState } = pendingCloneFixture(t);
  pending.set(key, { ...pending.get(key), state: 'retry-required', reason: 'source-indexed' });
  const states = [], commands = new Map();
  const importer = registerProjectImport({
    workspace: { isTrusted: true },
    window: {},
    commands: { registerCommand(name, handler) { commands.set(name, handler); return { dispose() {} }; } }
  }, {
    java: { getState: () => ({}), getSourceFallback: () => ({ root }) },
    resyncProject() { throw Error('An active source index must not resync Gradle.'); },
    workspaceRoots: () => [root],
    configuredJdks: () => [], pendingState, autoResume: false,
    onContinuationState: state => states.push(state)
  });
  try {
    assert.equal((await importer.resumePendingImport()).status, 'source-indexed');
    assert.equal((await importer.resumePendingImport({ manual: true })).status, 'source-indexed');
    assert.equal((await commands.get('rocketbrain.java.importProject')()).status, 'source-indexed');
    assert.equal((await commands.get('rocketbrain.java.reviewPendingImportModel')()).status, 'source-indexed');
    assert.equal(pending.get(key).reason, 'source-indexed');
    assert.equal(states.at(-1).state, 'source-indexed');
    assert.equal((await importer.sourceFallbackDetached()).status, 'retry-required');
    assert.equal(pending.get(key).reason, 'import');
    assert.equal(states.at(-1).state, 'retry-required');
  } finally { importer.dispose(); }
});

test('stale source-only continuation becomes retryable when the saved index is gone', async t => {
  const { root, key, pending, pendingState } = pendingCloneFixture(t);
  pending.set(key, { ...pending.get(key), state: 'retry-required', reason: 'source-indexed' });
  const states = [];
  const importer = registerProjectImport({
    workspace: { isTrusted: true }, window: {},
    commands: { registerCommand() { return { dispose() {} }; } }
  }, {
    java: { getState: () => ({}), getSourceFallback: () => null },
    resyncProject() { throw Error('A stale index record must not replay a build.'); },
    workspaceRoots: () => [root], configuredJdks: () => [],
    pendingState, autoResume: false, onContinuationState: state => states.push(state)
  });
  try {
    assert.equal((await importer.resumePendingImport()).status, 'retry-required');
    assert.equal(pending.get(key).reason, 'import');
    assert.equal(states.at(-1).state, 'retry-required');
  } finally { importer.dispose(); }
});

test('clone folder opening persists Java continuation across a new window without claiming import success', async t => {
  const { root, key, pending, pendingState } = pendingCloneFixture(t);
  const openedFolders = [];
  const firstWindow = {
    Uri: { file: fsPath => ({ fsPath }) }, workspace: { isTrusted: true },
    window: { async showWarningMessage() { return 'Continue'; } },
    commands: {
      registerCommand() { return { dispose() {} }; },
      async executeCommand(name, value) {
        if (name === 'rocketbrain.desktop.projectModelDialog') {
          const model = value.models.find(item => item.model === 'maven');
          return { status: 'selected', file: model.file, model: model.model };
        }
        if (name === 'rocketbrain.desktop.projectTrustDialog') return { status: 'trusted', path: root };
        if (name === 'vscode.openFolder') { openedFolders.push(value.fsPath); return true; }
        throw Error('Unexpected command ' + name);
      },
    },
  };
  const original = registerProjectImport(firstWindow, {
    java: { getState: () => ({ javaHome: 'fixture JDK' }) },
    workspaceRoots: () => [], configuredJdks: () => [], pendingState, autoResume: false,
  });
  const opened = await original.importProject({ uri: firstWindow.Uri.file(root), openInNewWindow: true },
    undefined, { origin: 'clone' });
  original.dispose();
  assert.deepEqual(openedFolders, [root]);
  assert.deepEqual({ status: opened.status, requiresContinuation: opened.requiresContinuation },
    { status: 'opened', requiresContinuation: true });
  assert.equal(pending.get(key).origin, 'clone');

  const states = [];
  let engineReady = false, engineStarts = 0, imports = 0;
  const newWindow = {
    Uri: firstWindow.Uri, workspace: { isTrusted: true },
    ProgressLocation: { Notification: 1 },
    window: { async showWarningMessage() {}, async showErrorMessage() {},
      async showInformationMessage() {},
      async withProgress(_options, run) { return run(undefined, { isCancellationRequested: false }); } },
    commands: { registerCommand() { return { dispose() {} }; } },
  };
  const resumed = registerProjectImport(newWindow, {
    java: { getState: () => ({ state: engineReady ? 'running' : 'configuration-required' }),
      async start() { engineStarts++; return this.getState(); } },
    workspaceRoots: () => [root], configuredJdks: () => [], pendingState, autoResume: false,
    onContinuationState: state => states.push(state),
    getSnapshot: () => ({ projects: [{}] }),
    async resyncProject() {
      assert.equal(pending.get(key).reason, 'indeterminate',
        'a restart during Java configuration must not automatically replay the build');
      imports++;
      return { projects: [{ root, uri: pathToFileURL(root).href,
        natures: ['org.eclipse.m2e.core.maven2Nature'], sourceRoots: [] }] };
    },
  });
  t.after(() => resumed.dispose());
  const result = await resumed.resumePendingImport({ manual: true });
  assert.equal(result.status, 'engine-not-ready');
  assert.equal(pending.get(key).reason, 'engine');
  assert.equal(states.at(-1).state, 'setup-needed');
  assert.equal(engineStarts, 1);
  assert.equal(imports, 0);
  engineReady = true;
  const imported = await resumed.resumePendingImport({ manual: true });
  assert.equal(imported.status, 'imported');
  assert.equal(imports, 1);
  assert.equal(pending.size, 0);
  assert.equal(states.at(-1), null);
});

test('opened clone keeps a changed model pending until a fresh model review imports it', async t => {
  const { root, key, pending, pendingState } = pendingCloneFixture(t);
  fs.appendFileSync(path.join(root, 'pom.xml'), '\n<!-- descriptor changed after opening -->\n');
  const commands = new Map(), states = [], resyncs = [], events = [];
  const vscode = {
    Uri: { file: fsPath => ({ fsPath }) },
    workspace: { isTrusted: true }, ProgressLocation: { Notification: 1 },
    window: {
      async showWarningMessage(title) { events.push(title); return title === 'Review Java project import' ? 'Continue' : undefined; },
      async showInformationMessage() {}, async showErrorMessage() {},
      async withProgress(_options, run) { return run(undefined, { isCancellationRequested: false }); },
    },
    commands: {
      registerCommand(name, fn) { commands.set(name, fn); return { dispose() { commands.delete(name); } }; },
      async executeCommand(name, request) {
        if (name === 'rocketbrain.desktop.projectModelDialog') {
          events.push('model-choice');
          const model = request.models.find(item => item.model === 'gradle');
          return { status: 'selected', file: model.file, model: model.model };
        }
        if (name === 'rocketbrain.desktop.projectTrustDialog') { events.push('trust'); return { status: 'trusted', path: root }; }
        throw Error('Unexpected command ' + name);
      },
    },
  };
  const importer = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'running', javaHome: 'fixture JDK' }) },
    workspaceRoots: () => [root], configuredJdks: () => [], pendingState, autoResume: false,
    onContinuationState: state => states.push(state),
    getSnapshot: () => ({ projects: [{}] }),
    async resyncProject(options) {
      assert.equal(pending.get(key).reason, 'indeterminate');
      assert.equal(pending.get(key).model.model, 'gradle');
      resyncs.push(options);
      return { projects: [{ root, uri: pathToFileURL(root).href,
        natures: ['org.eclipse.buildship.core.gradleprojectnature'], sourceRoots: [] }] };
    },
  });
  t.after(() => importer.dispose());
  await new Promise(resolve => setImmediate(resolve));
  const stale = await importer.resumePendingImport({ manual: true });
  assert.equal(stale.status, 'error');
  assert.equal(pending.get(key).reason, 'model');
  assert.equal(states.at(-1).state, 'model-review');
  assert.equal(resyncs.length, 0, 'stale model must not execute build configuration');
  const result = await commands.get('rocketbrain.java.reviewPendingImportModel')({ root });
  assert.equal(result.status, 'imported');
  assert.equal(result.tool, 'gradle');
  assert.equal(resyncs.length, 1);
  assert.equal(path.basename(resyncs[0].configurationFile), 'build.gradle');
  assert.deepEqual(events, ['model-choice', 'trust'], 'the new model is chosen, and the folder is known as trusted');
  assert.equal(pending.size, 0);
  assert.equal(states.at(-1), null);
});

test('stop pending clone import needs confirmation and leaves cloned files intact', async t => {
  const { root, key, pending, pendingState } = pendingCloneFixture(t);
  const commands = new Map();
  let answer;
  const vscode = {
    workspace: { isTrusted: false },
    window: { async showWarningMessage() { return answer; }, async showErrorMessage() {} },
    commands: { registerCommand(name, fn) { commands.set(name, fn); return { dispose() {} }; } },
  };
  const importer = registerProjectImport(vscode, {
    java: { getState: () => ({}) }, workspaceRoots: () => [root],
    configuredJdks: () => [], pendingState, autoResume: false,
  });
  t.after(() => importer.dispose());
  assert.equal((await commands.get('rocketbrain.java.cancelPendingImport')({ root: path.dirname(root) })).status, 'none');
  assert.equal((await commands.get('rocketbrain.java.cancelPendingImport')({ root })).status, 'cancelled');
  assert.ok(pending.has(key));
  answer = 'Stop Import';
  assert.equal((await commands.get('rocketbrain.java.cancelPendingImport')({ root })).status, 'stopped');
  assert.equal(pending.size, 0);
  assert.ok(fs.existsSync(path.join(root, 'pom.xml')));
});
