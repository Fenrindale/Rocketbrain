'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { reviewImlModule, readRecordedModules, recordImlModule,
  displayedRecordedModules } = require('../src/java/existing-iml-module');
const { registerModuleFromExisting, COMMAND } = require('../src/java/module-from-existing-vscode');
const { planImlJdtBridge, createImlJdtBridge, observedImlJdtBridge } =
  require('../src/java/iml-jdt-bridge');

function fixture(t) {
  const workspace = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-existing-iml-')));
  t.after(() => {
    const tempRoot = fs.realpathSync.native(os.tmpdir());
    assert.match(path.relative(tempRoot, workspace), /^rb-existing-iml-[^\\/]+$/);
    fs.rmSync(workspace, { recursive: true, force: true });
  });
  const root = path.join(workspace, 'current-project');
  const module = path.join(workspace, 'external-module');
  const source = path.join(module, 'src', 'main', 'java');
  fs.mkdirSync(root); fs.mkdirSync(source, { recursive: true });
  const file = path.join(module, 'external-module.iml');
  const xml = '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<module type="JAVA_MODULE" version="4"><component name="NewModuleRootManager">' +
    '<content url="file://$MODULE_DIR$"><sourceFolder url="file://$MODULE_DIR$/src/main/java" ' +
    'isTestSource="false"/></content></component></module>';
  fs.writeFileSync(file, xml);
  const project = { id: 'current', uri: pathToFileURL(root).href, root, name: 'current-project',
    tool: 'java', buildFingerprint: 'one', natures: [], sourceRoots: [] };
  return { workspace, root, module, source, file, xml, project };
}

function host(f, options = {}) {
  const commands = new Map(), notices = [];
  const folderListeners = new Set();
  const workspaceFolders = [{ uri: { scheme: 'file', fsPath: options.separateWorkspace ? f.root : f.workspace } }];
  const workspaceFile = path.join(f.workspace, 'fixture.code-workspace');
  if (options.separateWorkspace && !options.unsavedWorkspace) fs.writeFileSync(workspaceFile, '{}');
  let refreshes = 0;
  const vscode = {
    Uri: { file: fsPath => ({ scheme: 'file', fsPath }) },
    workspace: { isTrusted: true, workspaceFolders,
      workspaceFile: options.separateWorkspace && !options.unsavedWorkspace
        ? { scheme: 'file', fsPath: workspaceFile } : undefined,
      onDidChangeWorkspaceFolders(listener) { folderListeners.add(listener);
        return { dispose() { folderListeners.delete(listener); } }; },
      updateWorkspaceFolders(index, deleteCount, ...added) {
        workspaceFolders.splice(index, deleteCount, ...added);
        for (const listener of folderListeners) listener({});
        return true;
      } },
    window: {
      async showOpenDialog() { return options.pick === false ? undefined : [{ scheme: 'file', fsPath: f.file }]; },
      async showWarningMessage(message, _config, action) {
        notices.push(message);
        options.onReview?.();
        return options.accept === false ? undefined : action;
      },
      async showInformationMessage(message) { notices.push(message); },
      async showErrorMessage(message) { notices.push(message); }
    },
    commands: { registerCommand(name, handler) { commands.set(name, handler);
      return { dispose() { commands.delete(name); } }; } }
  };
  const registration = registerModuleFromExisting(vscode, {
    workspaceRoots: () => workspaceFolders.map(folder => folder.uri.fsPath),
    chooseProject: async () => options.projectChoice === false ? null : f.project,
    refresh: async () => { refreshes++; return { projects: [{ ...f.project,
      buildFingerprint: options.staleAfterReview && refreshes > 1 ? 'two' : f.project.buildFingerprint }] }; },
    configuredJdks: () => [], java: { getState: () => ({ state: 'running' }),
      requestWorkspaceCommand: async () => null }, awaitWorkspaceReset: async () => true,
    resyncProject: async () => {
      options.onResync?.();
      if (options.failResync) throw Error('JDT import failed');
      return { projects: [f.project, { ...f.project, uri: pathToFileURL(f.module).href,
        root: f.module, name: 'external-module', tool: 'eclipse',
        natures: ['org.eclipse.jdt.core.javanature'], sourceRoots: [{ path: f.source }], libraries: [] }] };
    }
  });
  return { registration, commands, vscode, notices, workspaceFolders };
}

test('bounded .iml review records only physical local source paths', t => {
  const f = fixture(t);
  const review = reviewImlModule(f.file);
  assert.equal(review.name, 'external-module');
  assert.deepEqual(review.contentRoots, [f.module]);
  assert.deepEqual(review.sourceRoots, [{ path: f.source, scope: 'main' }]);
  fs.writeFileSync(f.file, f.xml.replace('src/main/java', '../outside'));
  assert.throws(() => reviewImlModule(f.file), /unsupported content path/);
  fs.writeFileSync(f.file, f.xml.replace('<module ', '<!DOCTYPE module [<!ENTITY x "file:///secret">]><module '));
  assert.throws(() => reviewImlModule(f.file), /XML entities/);
  fs.writeFileSync(f.file, f.xml.replace('</component>',
    '<orderEntry type="library" name="unresolved" level="project"/></component>'));
  assert.throws(() => reviewImlModule(f.file), /separate import path/);
  fs.writeFileSync(f.file, f.xml.replace('</content>',
    '<excludeFolder url="file://$MODULE_DIR$/generated"/></content>'));
  assert.throws(() => reviewImlModule(f.file), /source exclusions/);
  fs.writeFileSync(f.file, f.xml.replace('name="NewModuleRootManager"',
    'name="NewModuleRootManager" inherit-compiler-output="false"'));
  assert.throws(() => reviewImlModule(f.file), /custom compiler output/);
  fs.writeFileSync(f.file, f.xml.replace('<content ',
    '<output url="file://$MODULE_DIR$/out"/><content '));
  assert.throws(() => reviewImlModule(f.file), /output paths/);
});

test('File > New .iml review keeps cancellation local and imports an indexed module without moving files', async t => {
  const f = fixture(t), cancelledSelection = host(f, { pick: false });
  assert.deepEqual(await cancelledSelection.registration.attach(), { status: 'cancelled', step: 'selection' });
  cancelledSelection.registration.dispose();
  const cancelledReview = host(f, { accept: false });
  assert.deepEqual(await cancelledReview.registration.attach(), { status: 'cancelled', step: 'review' });
  assert.equal(fs.existsSync(path.join(f.root, '.rocketbrain')), false);
  assert.equal(fs.existsSync(path.join(f.module, '.project')), false);
  assert.equal(fs.existsSync(path.join(f.module, '.classpath')), false);
  cancelledReview.registration.dispose();

  const app = host(f);
  assert.ok(app.commands.has(COMMAND));
  const result = await app.commands.get(COMMAND)();
  assert.deepEqual({ status: result.status, indexedByJavaEngine: result.indexedByJavaEngine },
    { status: 'imported', indexedByJavaEngine: true });
  assert.equal(fs.readFileSync(f.file, 'utf8'), f.xml);
  assert.equal(fs.existsSync(f.source), true);
  assert.equal(fs.existsSync(path.join(f.module, '.project')), true);
  assert.equal(fs.existsSync(path.join(f.module, '.classpath')), true);
  assert.equal(readRecordedModules(f.root).rows[0].file, f.file);
  assert.equal(displayedRecordedModules(f.root)[0].state, 'descriptor-current');
  await assert.rejects(app.registration.attach(), /already recorded/);
  fs.writeFileSync(f.file, f.xml.replace('isTestSource="false"', 'isTestSource="true"'));
  assert.equal(displayedRecordedModules(f.root)[0].state, 'descriptor-changed');
  app.registration.dispose();
  assert.equal(app.commands.size, 0);
});

test('failed Java engine import removes only unchanged metadata created for this attempt', async t => {
  const f = fixture(t), app = host(f, { failResync: true });
  await assert.rejects(app.registration.attach(), /JDT import failed/);
  assert.equal(fs.existsSync(path.join(f.module, '.project')), false);
  assert.equal(fs.existsSync(path.join(f.module, '.classpath')), false);
  assert.equal(fs.existsSync(f.file), true);
  assert.deepEqual(readRecordedModules(f.root).rows, []);
  app.registration.dispose();
});

test('failed import keeps an unexpectedly changed generated project file for review', async t => {
  const f = fixture(t), app = host(f, { failResync: true,
    onResync: () => fs.appendFileSync(path.join(f.module, '.project'), '<!-- external change -->\n') });
  await assert.rejects(app.registration.attach(), /left for review/);
  assert.equal(fs.existsSync(path.join(f.module, '.project')), true);
  assert.equal(fs.existsSync(path.join(f.module, '.classpath')), false);
  assert.deepEqual(readRecordedModules(f.root).rows, []);
  app.registration.dispose();
});

test('external .iml module joins the same workspace and rolls its folder back on failed indexing', async t => {
  const f = fixture(t), app = host(f, { separateWorkspace: true });
  const result = await app.registration.attach();
  assert.equal(result.status, 'imported');
  assert.deepEqual(app.workspaceFolders.map(folder => folder.uri.fsPath), [f.root, f.module]);
  app.registration.dispose();

  const other = fixture(t), failed = host(other, { separateWorkspace: true, failResync: true });
  await assert.rejects(failed.registration.attach(), /JDT import failed/);
  assert.deepEqual(failed.workspaceFolders.map(folder => folder.uri.fsPath), [other.root]);
  assert.equal(fs.existsSync(path.join(other.module, '.project')), false);
  assert.equal(fs.existsSync(path.join(other.module, '.classpath')), false);
  failed.registration.dispose();
});

test('external module requires a saved workspace so the JDT folder survives reopening', async t => {
  const f = fixture(t), app = host(f, { separateWorkspace: true, unsavedWorkspace: true });
  await assert.rejects(app.registration.attach(), /Save the current workspace/);
  assert.equal(fs.existsSync(path.join(f.module, '.project')), false);
  assert.deepEqual(app.workspaceFolders.map(folder => folder.uri.fsPath), [f.root]);
  app.registration.dispose();
});

test('module model or descriptor changes during confirmation leave no recorded module', async t => {
  const f = fixture(t), changedModel = host(f, { staleAfterReview: true });
  await assert.rejects(changedModel.registration.attach(), /project or workspace changed during review/);
  assert.deepEqual(readRecordedModules(f.root).rows, []);
  assert.equal(fs.existsSync(path.join(f.root, '.rocketbrain')), false);
  changedModel.registration.dispose();

  const changedFile = host(f, { onReview: () => fs.writeFileSync(f.file,
    f.xml.replace('isTestSource="false"', 'isTestSource="true"')) });
  await assert.rejects(changedFile.registration.attach(), /\.iml changed after review/);
  assert.deepEqual(readRecordedModules(f.root).rows, []);
  assert.equal(fs.existsSync(path.join(f.root, '.rocketbrain')), false);
  changedFile.registration.dispose();
});

test('recording refuses a stale module list and an already indexed Java module name', t => {
  const f = fixture(t), descriptor = reviewImlModule(f.file);
  const before = readRecordedModules(f.root);
  recordImlModule(f.project, descriptor, before.revision, [f.project]);
  assert.throws(() => recordImlModule(f.project, descriptor, before.revision, [f.project]),
    /module list changed after review/);
  const another = path.join(f.module, 'other.iml');
  fs.writeFileSync(another, f.xml);
  const candidate = reviewImlModule(another);
  assert.throws(() => recordImlModule(f.project, candidate, readRecordedModules(f.root).revision,
    [f.project, { name: 'other', root: path.join(f.workspace, 'different') }]), /already reports/);
  recordImlModule(f.project, candidate, readRecordedModules(f.root).revision, [f.project]);
  assert.deepEqual(readRecordedModules(f.root).rows.map(row => row.name), ['external-module', 'other']);
});

test('reviewed .iml bridge creates only new Eclipse metadata and requires an observed JDT model', t => {
  const f = fixture(t), original = fs.readFileSync(f.file);
  const descriptor = reviewImlModule(f.file);
  const plan = planImlJdtBridge(descriptor, [f.project]);
  assert.match(plan.classpathXml, /kind="src" path="src\/main\/java"/);
  assert.equal(fs.existsSync(path.join(f.module, '.project')), false);
  assert.equal(fs.existsSync(path.join(f.module, '.classpath')), false);
  createImlJdtBridge(plan);
  assert.deepEqual(fs.readFileSync(f.file), original);
  assert.equal(fs.existsSync(f.source), true);
  assert.match(fs.readFileSync(path.join(f.module, '.project'), 'utf8'), /org\.eclipse\.jdt\.core\.javanature/);
  assert.equal(observedImlJdtBridge(plan, [f.project]), null);
  assert.equal(observedImlJdtBridge(plan, [{ ...f.project, root: f.module, tool: 'eclipse',
    natures: ['org.eclipse.jdt.core.javanature'], sourceRoots: [{ path: f.source }], libraries: [] }]).root,
  f.module);
});
