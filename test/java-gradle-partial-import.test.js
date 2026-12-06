'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const M = require('../src/java/workbench-model');
const { reviewProjectSelection } = require('../src/java/project-import');
const { registerJavaWorkbench } = require('../src/java/workbench');
const { registerProjectImport } = require('../src/java/project-import-vscode');
const F = require('./java-workbench-fixture');

function project(t, { present = ['alpha', 'beta'], absent = ['absent'], testSources = false } = {}) {
  const fixture = F.fixture(t, { tool: 'gradle' });
  const modules = present.map(name => {
    const root = path.join(fixture.root, name);
    const source = path.join(root, 'src', 'main', 'java');
    fs.mkdirSync(source, { recursive: true });
    fs.writeFileSync(path.join(root, 'build.gradle'), "plugins { id 'java' }\n");
    fs.writeFileSync(path.join(source, name + '.java'), `class ${name} {}`);
    if (testSources) fs.mkdirSync(path.join(root, 'src', 'test', 'java'), { recursive: true });
    return { root, source, uri: pathToFileURL(root).href };
  });
  fs.writeFileSync(path.join(fixture.root, 'settings.gradle'),
    "rootProject.name = 'partial'\ninclude " + [...present, ...absent]
      .map(name => `':${name}'`).join(', ') + '\n');
  const review = reviewProjectSelection(fixture.root);
  const model = review.available.find(item => item.model === 'gradle');
  assert.equal(model.moduleGraph, undefined);
  assert.equal(model.moduleReview.members.length, present.length);
  assert.equal(model.moduleReview.missing.length, absent.length);
  const approval = { projectUri: fixture.uri, configurationFile: model.path,
    expectedDescriptorDigest: model.digest, expectedFingerprint: review.fingerprint,
    expectedModuleReviewFingerprint: model.moduleReview.fingerprint,
    expectedModel: 'gradle', allowProjectExecution: true };
  return { ...fixture, modules, review, model, approval };
}

function javaEngine(fixture, options = {}) {
  const state = F.fakeVscode(fixture);
  const base = state.java.requestWorkspaceCommand;
  let imported = false, mutations = 0, mutationArgs;
  state.java.requestWorkspaceCommand = async (name, args, token) => {
    if (name === 'java.project.getAll') {
      if (!imported) return options.initialObserved?.(fixture) || [];
      return options.observed?.(fixture, token) || fixture.modules.map(item => item.uri);
    }
    if (name === 'java.project.changeImportedProjects') {
      mutations++;
      mutationArgs = args;
      imported = true;
      await options.onChange?.(fixture);
      return null;
    }
    if (name === 'java.project.getSettings') {
      const module = fixture.modules.find(item => item.uri === args[0]);
      assert.ok(module, 'metadata is requested only for observed reviewed members');
      return { 'org.eclipse.jdt.ls.core.sourcePaths': [module.source],
        'org.eclipse.jdt.ls.core.natureIds': ['org.eclipse.buildship.core.gradleprojectnature'],
        'org.eclipse.jdt.ls.core.vm.location': fixture.javaHome,
        'org.eclipse.jdt.ls.core.outputPath': path.join(module.root, 'build', 'classes') };
    }
    if (name === 'java.project.getClasspaths') return { classpaths: [], modulepaths: [] };
    return base(name, args, token);
  };
  return { state, get mutations() { return mutations; }, get mutationArgs() { return mutationArgs; } };
}

test('child-only JDT result imports observed reviewed Gradle members without claiming absent declarations', async t => {
  const fixture = project(t), engine = javaEngine(fixture, {
    observed: f => [f.modules[0].uri]
  });
  const api = registerJavaWorkbench(engine.state.context, engine.state.vscode,
    engine.state.java, engine.state.output, { runner: engine.state.runner });
  t.after(() => api.dispose());
  const result = await api.resyncProject(fixture.approval);
  assert.deepEqual(result.projects.map(item => item.root), [fixture.modules[0].root]);
  assert.equal(result.projects[0].tool, 'gradle');
  assert.equal(engine.mutations, 1);
  assert.deepEqual(engine.mutationArgs, [[pathToFileURL(fixture.model.path).href], [], []]);
});

test('17 declarations with 15 physical modules remain a bounded partial JDT import', async t => {
  const present = Array.from({ length: 15 }, (_, index) => 'm' + String(index + 1).padStart(2, '0'));
  const fixture = project(t, { present, absent: ['m16', 'm17'], testSources: true });
  assert.equal(fixture.model.moduleReview.declaredCount, 17);
  assert.equal(fixture.model.moduleReview.sourceRootCount, 30);
  assert.equal(fixture.review.sourceRoots.length + fixture.model.moduleReview.sourceRootCount, 31);
  const engine = javaEngine(fixture);
  const api = registerJavaWorkbench(engine.state.context, engine.state.vscode,
    engine.state.java, engine.state.output, { runner: engine.state.runner });
  t.after(() => api.dispose());
  const result = await api.resyncProject(fixture.approval);
  assert.equal(result.projects.length, 15);
  assert.equal(result.projects.every(item => item.tool === 'gradle'), true);
  assert.equal(engine.mutations, 1);
});

test('31 reviewed Gradle modules reach distinct Java source files after one import', async t => {
  const present = Array.from({ length: 31 }, (_, index) => 'm' + String(index + 1).padStart(2, '0'));
  const fixture = project(t, { present, absent: ['unavailable'] });
  const engine = javaEngine(fixture, { observed: f =>
    [...f.modules.map(item => item.uri), f.modules[0].uri] });
  const api = registerJavaWorkbench(engine.state.context, engine.state.vscode,
    engine.state.java, engine.state.output, { runner: engine.state.runner });
  t.after(() => api.dispose());
  const result = await api.resyncProject(fixture.approval);
  assert.equal(result.projects.length, present.length);
  assert.equal(new Set(result.projects.map(item => item.id)).size, present.length);
  assert.equal(result.projects.every(item => item.sourceRoots.length === 1), true);
  assert.equal(engine.mutations, 1);
  const nodes = [...api.getTreeChildren()];
  let lastFile;
  for (let cursor = 0; cursor < nodes.length; cursor++) {
    const node = nodes[cursor];
    if (node.kind === 'file' && node.path.endsWith(path.join('m31', 'src', 'main', 'java', 'm31.java'))) {
      lastFile = node;
      break;
    }
    nodes.push(...api.getTreeChildren(node.id));
  }
  assert.ok(lastFile, 'The final imported module must expose its Java editor file.');
  const document = await engine.state.commands.get('rocketbrain.java.workbench.openSource')(lastFile.id);
  assert.match(document.getText(), /class m31/u);
});

test('one pre-existing child still submits the reviewed root descriptor for import', async t => {
  const fixture = project(t), engine = javaEngine(fixture, {
    initialObserved: f => [f.modules[0].uri],
    observed: f => [f.modules[0].uri]
  });
  const api = registerJavaWorkbench(engine.state.context, engine.state.vscode,
    engine.state.java, engine.state.output, { runner: engine.state.runner });
  t.after(() => api.dispose());
  const result = await api.resyncProject(fixture.approval);
  assert.equal(result.projects.length, 1);
  assert.deepEqual(engine.mutationArgs, [[pathToFileURL(fixture.model.path).href], [], []]);
  assert.equal(result.importObservation.rootDescriptorSubmitted, true);
  assert.deepEqual(result.importObservation.newlyObservedRoots, []);
});

test('partial Gradle import keeps outside and symlink JDT paths out of observed components', async t => {
  const fixture = project(t), outside = path.join(fixture.parent, 'outside'),
    linked = path.join(fixture.root, 'linked');
  fs.mkdirSync(outside);
  fs.symlinkSync(outside, linked, process.platform === 'win32' ? 'junction' : 'dir');
  const engine = javaEngine(fixture, { observed: f => [f.modules[0].uri,
    pathToFileURL(linked).href, pathToFileURL(outside).href] });
  const api = registerJavaWorkbench(engine.state.context, engine.state.vscode,
    engine.state.java, engine.state.output, { runner: engine.state.runner });
  t.after(() => api.dispose());
  const result = await api.resyncProject(fixture.approval);
  assert.deepEqual(result.projects.map(item => item.root), [fixture.modules[0].root]);
});

test('partial Gradle import stops on a changed child descriptor', async t => {
  const fixture = project(t), engine = javaEngine(fixture, { onChange: f =>
    fs.appendFileSync(path.join(f.modules[0].root, 'build.gradle'), '\n// changed') });
  const api = registerJavaWorkbench(engine.state.context, engine.state.vscode,
    engine.state.java, engine.state.output, { runner: engine.state.runner });
  t.after(() => api.dispose());
  await assert.rejects(api.resyncProject(fixture.approval), /module declarations changed during import/);
  assert.equal(engine.mutations, 1);
});

test('partial Gradle import retains the JDT project cap and cancellation boundary', async t => {
  const fixture = project(t), engine = javaEngine(fixture, {
    observed: f => Array(M.LIMITS.projects + 1).fill(f.modules[0].uri)
  });
  const api = registerJavaWorkbench(engine.state.context, engine.state.vscode,
    engine.state.java, engine.state.output, { runner: engine.state.runner });
  t.after(() => api.dispose());
  await assert.rejects(api.resyncProject(fixture.approval),
    new RegExp(`at most ${M.LIMITS.projects} imported`));
  assert.equal(engine.mutations, 1);
  const abort = new AbortController();
  abort.abort();
  await assert.rejects(api.resyncProject({ ...fixture.approval, cancellation: abort.signal }), /cancelled/);
  assert.equal(engine.mutations, 1);
});

test('cancelling child-only JDT observation does not replay Gradle configuration', async t => {
  const fixture = project(t), abort = new AbortController();
  let observed;
  const observing = new Promise(resolve => { observed = resolve; });
  const engine = javaEngine(fixture, { observed: () => {
    observed();
    return new Promise(() => {});
  } });
  const api = registerJavaWorkbench(engine.state.context, engine.state.vscode,
    engine.state.java, engine.state.output, { runner: engine.state.runner });
  t.after(() => api.dispose());
  const pending = api.resyncProject({ ...fixture.approval, cancellation: abort.signal });
  const rejection = assert.rejects(pending, /wait cancelled.*may still be running/u);
  await observing;
  abort.abort();
  await rejection;
  assert.equal(engine.mutations, 1);
});

test('import UI shows partial observation and passes exact module review fingerprint', async t => {
  const fixture = project(t), warnings = [], calls = [];
  let moduleRows;
  const observedProject = { id: 'alpha', root: fixture.modules[0].root,
    uri: fixture.modules[0].uri, name: 'alpha', tool: 'gradle',
    natures: ['org.eclipse.buildship.core.gradleprojectnature'],
    sourceRoots: [{ path: fixture.modules[0].source, scope: 'main' }] };
  const vscode = { workspace: { isTrusted: true }, ProgressLocation: { Notification: 1 },
    window: { async showWarningMessage(message, ...args) {
      warnings.push(message);
      return message === 'Review Java project import' ? 'Continue' : undefined;
    }, async showInformationMessage() {},
    async showQuickPick(rows) {
      moduleRows = rows;
      return rows.find(item => item.label === 'absent');
    },
    async withProgress(_options, callback) {
      return callback(undefined, { isCancellationRequested: false });
    } }, commands: { registerCommand() { return { dispose() {} }; } } };
  const importer = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'running', javaHome: fixture.javaHome }) },
    workspaceRoots: () => [fixture.root], configuredJdks: () => [], autoResume: false,
    refresh: async () => ({ projects: [observedProject] }),
    chooseProject: async () => observedProject,
    async resyncProject(options) {
      calls.push(options);
      return { projects: [observedProject] };
    }
  });
  t.after(() => importer.dispose());
  const result = await importer.importProject({ uri: { fsPath: fixture.root } });
  assert.equal(calls[0].expectedModuleReviewFingerprint, fixture.model.moduleReview.fingerprint);
  assert.equal(result.status, 'review-required');
  assert.equal(result.reason, 'modules-unobserved');
  assert.equal(result.completeness, 'partial');
  assert.equal(result.unresolvedDeclarations, 1);
  assert.equal(result.observedModules, 1);
  assert.equal(result.unobservedReviewedModules, 1);
  assert.equal(result.unavailableDeclarations, 1);
  assert.ok(warnings.some(message => /1 of 2 existing statically reviewed Gradle modules/u.test(message)));
  assert.ok(warnings.some(message => /1 existing modules are not yet observed/u.test(message)));
  assert.ok(warnings.some(message => /1 declarations lack a directory or build file/u.test(message)));
  const moduleReview = await importer.reviewProjectModules({ projectUri: observedProject.uri });
  assert.equal(moduleReview.status, 'incomplete-observation');
  assert.equal(moduleReview.verifiedGradleMembers, null);
  assert.equal(moduleReview.missingDeclaredModules.length, 1);
  assert.ok(moduleRows.some(item => item.label === 'beta' && /not observed by JDT/u.test(item.description)));
  assert.ok(moduleRows.some(item => item.label === 'absent' && /directory missing/u.test(item.description)));
});

test('all reviewed Gradle modules still need each reviewed Java root before import is reported', async t => {
  const fixture = project(t), warnings = [];
  const observed = fixture.modules.map((module, index) => ({ root: module.root, uri: module.uri,
    natures: ['org.eclipse.buildship.core.gradleprojectnature'], buildOnly: false,
    sourceRoots: index === 0 ? [{ path: module.source, scope: 'main' }] : [] }));
  const vscode = { workspace: { isTrusted: true }, ProgressLocation: { Notification: 1 },
    window: { async showWarningMessage(message) {
      warnings.push(message); return message === 'Review Java project import' ? 'Continue' : undefined;
    }, async showInformationMessage() {},
    async withProgress(_options, callback) {
      return callback(undefined, { isCancellationRequested: false });
    } }, commands: { registerCommand() { return { dispose() {} }; } } };
  const importer = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'running', javaHome: fixture.javaHome }) },
    workspaceRoots: () => [fixture.root], configuredJdks: () => [], autoResume: false,
    async resyncProject() { return { projects: observed }; }
  });
  t.after(() => importer.dispose());
  const result = await importer.importProject({ uri: { fsPath: fixture.root } });
  assert.equal(result.status, 'review-required');
  assert.equal(result.reason, 'source-roots-unobserved');
  assert.equal(result.reviewedModules, 2);
  assert.equal(result.observedModules, 2);
  assert.equal(result.expectedJavaRoots, 3);
  assert.equal(result.observedJavaRoots, 1);
  assert.equal(result.unobservedJavaRoots, 2);
  assert.ok(warnings.some(message => /not reported 2 of 3 reviewed Java source roots/u.test(message)));
});

test('pre-existing child alone leaves an indeterminate review state and does not replay import', async t => {
  const fixture = project(t), saved = new Map(), commands = new Map(), warnings = [];
  let imports = 0;
  const observed = { id: 'alpha', root: fixture.modules[0].root,
    uri: fixture.modules[0].uri, name: 'alpha', tool: 'gradle',
    natures: ['org.eclipse.buildship.core.gradleprojectnature'], sourceRoots: [] };
  const vscode = { workspace: { isTrusted: true }, ProgressLocation: { Notification: 1 },
    window: { async showWarningMessage(message) {
      warnings.push(message);
      return message === 'Review Java project import' ? 'Continue' : undefined;
    }, async showInformationMessage() {},
    async withProgress(_options, callback) {
      return callback(undefined, { isCancellationRequested: false });
    } }, commands: { registerCommand(name, callback) {
      commands.set(name, callback);
      return { dispose() { commands.delete(name); } };
    } } };
  const importer = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'running', javaHome: fixture.javaHome }) },
    workspaceRoots: () => [fixture.root], configuredJdks: () => [], autoResume: false,
    pendingState: { get: key => saved.get(key), async update(key, value) {
      if (value === undefined) saved.delete(key); else saved.set(key, value);
    } }, refresh: async () => ({ projects: [observed] }),
    async resyncProject() {
      imports++;
      return { projects: [observed], importObservation: {
        rootDescriptorSubmitted: true, preexistingRoots: [observed.root],
        confirmedRoots: [observed.root], newlyObservedRoots: [] } };
    }
  });
  t.after(() => importer.dispose());
  const outcome = await importer.importProject({ uri: { fsPath: fixture.root } });
  assert.equal(outcome.status, 'existing-observation');
  assert.equal(outcome.reason, 'source-roots-unobserved');
  assert.deepEqual(outcome.priorObservedRoots, [observed.root]);
  assert.equal(outcome.unobservedReviewedModules, 1);
  assert.equal([...saved.values()][0].reason, 'indeterminate');
  assert.deepEqual([...saved.values()][0].priorObservedRoots, [observed.root]);
  assert.ok(warnings.some(message => /none of \d+ reviewed Java source roots/u.test(message)));
  assert.ok(warnings.some(message => /no new component/u.test(message)));
  const again = await commands.get('rocketbrain.java.importProject')({ uri: { fsPath: fixture.root } });
  assert.equal(again.status, 'review-required');
  assert.equal(imports, 1);
});
