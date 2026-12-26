'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { reviewEclipseWorkspace } = require('../src/java/project-import');
const { reviewEclipseIsolatedModel, createEclipseIsolatedModel,
  hasEclipseMetadata, validEclipseIsolatedModel } = require('../src/java/eclipse-isolated-model');
const { registerProjectImport, EXISTING_SOURCES_CHOICE_COMMAND } =
  require('../src/java/project-import-vscode');

function fixture(t, { customBuilder = false } = {}) {
  const base = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'rb-eclipse-product-')));
  t.after(() => {
    assert.equal(path.dirname(base), fs.realpathSync.native(os.tmpdir()));
    assert.match(path.basename(base), /^rb-eclipse-product-/);
    fs.rmSync(base, { recursive: true, force: true });
  });
  const workspace = path.join(base, 'original');
  const project = path.join(workspace, 'app');
  fs.mkdirSync(path.join(project, 'src', 'example'), { recursive: true });
  const projectFile = path.join(project, '.project');
  const classpathFile = path.join(project, '.classpath');
  fs.writeFileSync(projectFile, '<projectDescription><name>app</name><comment></comment>' +
    '<projects></projects><buildSpec><buildCommand><name>' +
    (customBuilder ? 'example.CustomBuilder' : 'org.eclipse.jdt.core.javabuilder') +
    '</name><arguments></arguments></buildCommand></buildSpec>' +
    '<natures><nature>org.eclipse.jdt.core.javanature</nature></natures></projectDescription>');
  fs.writeFileSync(classpathFile, '<classpath><classpathentry kind="src" path="src"/>' +
    '<classpathentry kind="con" path="org.eclipse.jdt.launching.JRE_CONTAINER"/>' +
    '<classpathentry kind="output" path="bin"/></classpath>');
  fs.writeFileSync(path.join(project, 'src', 'example', 'Helper.java'),
    'package example; class Helper { static int answer() { return 42; } }\n');
  return { base, workspace, project, projectFile, classpathFile };
}

test('separate Eclipse model is valid only for the reviewed original and app storage', t => {
  const f = fixture(t);
  const before = [f.projectFile, f.classpathFile].map(file => fs.readFileSync(file));
  const plan = reviewEclipseIsolatedModel(reviewEclipseWorkspace(f.workspace), 'app');
  const storage = path.join(f.base, 'app-data');
  const record = { ...createEclipseIsolatedModel(plan, storage), root: f.project, mode: 'isolated' };
  assert.equal(hasEclipseMetadata([f.project]), true);
  assert.equal(hasEclipseMetadata([f.workspace]), true);
  fs.writeFileSync(path.join(f.project, 'pom.xml'), '<project/>');
  assert.equal(hasEclipseMetadata([f.project]), true,
    'a build descriptor does not prove the Eclipse metadata can be changed safely');
  fs.rmSync(path.join(f.project, 'pom.xml'));
  assert.equal(validEclipseIsolatedModel(record, storage, [f.project]), true);
  assert.equal(validEclipseIsolatedModel(record, storage, [f.workspace]), false);
  for (const [index, file] of [f.projectFile, f.classpathFile].entries()) {
    assert.deepEqual(fs.readFileSync(file), before[index]);
  }
  fs.appendFileSync(path.join(record.projectRoot, '.classpath'), '<!-- changed after review -->');
  assert.equal(validEclipseIsolatedModel(record, storage, [f.project]), false);
  fs.writeFileSync(f.classpathFile, '<classpath/>');
  assert.equal(validEclipseIsolatedModel(record, storage, [f.project]), false);
});

test('Project from Existing Sources opens one Eclipse project with separate files', async t => {
  const f = fixture(t);
  const before = [f.projectFile, f.classpathFile].map(file => fs.readFileSync(file));
  const commands = new Map(), opened = [], prepared = [];
  const vscode = {
    Uri: { file: fsPath => ({ scheme: 'file', fsPath }) },
    workspace: { isTrusted: true, getConfiguration: () => ({ get: (_key, fallback) => fallback }) },
    window: {
      async showQuickPick(items, options) {
        assert.equal(options.title, 'Eclipse Project Files');
        return items.find(item => item.kind === 'isolated');
      },
      async showWarningMessage(message) { throw Error('Unexpected warning: ' + message); },
      async showErrorMessage(message) { throw Error('Unexpected error: ' + message); }
    },
    commands: {
      registerCommand(name, action) { commands.set(name, action); return { dispose() { commands.delete(name); } }; },
      async executeCommand(name, value) {
        if (name === EXISTING_SOURCES_CHOICE_COMMAND) {
          return { branch: 'external', file: '.project', model: 'eclipse' };
        }
        if (name === 'rocketbrain.desktop.projectTrustDialog') {
          return { status: 'trusted', path: f.project };
        }
        if (name === 'vscode.openFolder') { opened.push(value.fsPath); return true; }
        throw Error('Unexpected command: ' + name);
      }
    }
  };
  const importer = registerProjectImport(vscode, {
    java: { async prepareEclipseIsolatedModel(plan, root) {
      assert.equal(root, f.project);
      const record = { ...createEclipseIsolatedModel(plan, path.join(f.base, 'app-data')),
        root, mode: 'isolated' };
      assert.equal(validEclipseIsolatedModel(record, path.join(f.base, 'app-data'), [root]), true);
      prepared.push(record);
      return { sourceRoots: record.sourceRoots.length, libraries: record.libraryPaths.length };
    } },
    workspaceRoots: () => [], configuredJdks: () => [], autoResume: false,
    async resyncProject() { throw Error('The original Eclipse project must not be synchronized.'); }
  });
  t.after(() => importer.dispose());
  const result = await importer.projectFromExistingSources({ uri: vscode.Uri.file(f.project) });
  assert.equal(result.status, 'opened');
  assert.equal(result.model, 'eclipse-isolated');
  assert.deepEqual(opened, [f.project]);
  assert.equal(prepared.length, 1);
  const fromDescriptor = await importer.openProject({ uri: vscode.Uri.file(f.projectFile) });
  assert.equal(fromDescriptor.status, 'opened');
  assert.equal(fromDescriptor.model, 'eclipse-isolated');
  assert.deepEqual(opened, [f.project, f.project]);
  assert.equal(prepared.length, 2);
  const fromFolder = await importer.openProject({ uri: vscode.Uri.file(f.project) });
  assert.equal(fromFolder.status, 'opened');
  assert.equal(fromFolder.model, 'eclipse-isolated');
  const fromImportCommand = await importer.importProject({ uri: vscode.Uri.file(f.projectFile) });
  assert.equal(fromImportCommand.status, 'opened');
  assert.equal(fromImportCommand.model, 'eclipse-isolated');
  assert.deepEqual(opened, [f.project, f.project, f.project, f.project]);
  assert.equal(prepared.length, 4);
  for (const [index, file] of [f.projectFile, f.classpathFile].entries()) {
    assert.deepEqual(fs.readFileSync(file), before[index]);
  }
});

test('unsupported Eclipse builder stops before creating the shadow or opening the project', async t => {
  const f = fixture(t, { customBuilder: true });
  const actions = [];
  const vscode = {
    Uri: { file: fsPath => ({ scheme: 'file', fsPath }) },
    workspace: { isTrusted: true },
    window: { async showQuickPick(items) { return items[0]; },
      async showWarningMessage(message) { actions.push(message); } },
    commands: { registerCommand() { return { dispose() {} }; },
      async executeCommand(name) {
        if (name === EXISTING_SOURCES_CHOICE_COMMAND) {
          return { branch: 'external', file: '.project', model: 'eclipse' };
        }
        throw Error('No project should open: ' + name);
      } }
  };
  const importer = registerProjectImport(vscode, {
    java: { async prepareEclipseIsolatedModel() { throw Error('The shadow must not be created.'); } },
    workspaceRoots: () => [], configuredJdks: () => [], autoResume: false,
    async resyncProject() { throw Error('JDT must not see the original Eclipse project.'); }
  });
  t.after(() => importer.dispose());
  const result = await importer.projectFromExistingSources({ uri: vscode.Uri.file(f.project) });
  assert.equal(result.status, 'unsupported');
  assert.equal(result.step, 'eclipse-isolated-model');
  assert.match(actions[0], /Custom Eclipse builders/);
});

test('Eclipse original location does not persist before the window is chosen or in Safe Mode', async t => {
  for (const trustStatus of ['trusted', 'safe-mode']) {
    const f = fixture(t);
    const opened = [];
    let prepared = 0;
    const vscode = {
      Uri: { file: fsPath => ({ scheme: 'file', fsPath }) },
      workspace: { isTrusted: trustStatus === 'trusted',
        getConfiguration: () => ({ get: (_key, fallback) => fallback }) },
      window: {
        async showQuickPick(items, options) {
          if (options.title === 'Eclipse Project Files') return items.find(item => item.kind === 'original');
          assert.match(options.title, /^Open /);
          return trustStatus === 'trusted' ? undefined : items[0];
        },
        async showWarningMessage(message) { throw Error('Unexpected warning: ' + message); }
      },
      commands: {
        registerCommand() { return { dispose() {} }; },
        async executeCommand(name, value) {
          if (name === EXISTING_SOURCES_CHOICE_COMMAND) {
            return { branch: 'external', file: '.project', model: 'eclipse' };
          }
          if (name === 'rocketbrain.desktop.projectTrustDialog') {
            return { status: trustStatus, path: f.project };
          }
          if (name === 'vscode.openFolder') { opened.push(value.fsPath); return true; }
          throw Error('Unexpected command: ' + name);
        }
      }
    };
    const importer = registerProjectImport(vscode, {
      java: { getState: () => ({ state: 'stopped', javaHome: null }),
        async prepareOriginalEclipseModel() { prepared++; return { status: 'prepared' }; },
        async start() { throw Error('Java must not start before the project is open.'); } },
      workspaceRoots: () => [path.dirname(__dirname)], configuredJdks: () => [], autoResume: false,
      async resyncProject() { throw Error('Java import must not run.'); }
    });
    t.after(() => importer.dispose());
    const result = await importer.projectFromExistingSources({ uri: vscode.Uri.file(f.project) });
    assert.equal(result.status, trustStatus === 'trusted' ? 'cancelled' : 'opened');
    if (trustStatus === 'safe-mode') assert.equal(result.safeMode, true);
    assert.equal(prepared, 0);
    assert.deepEqual(opened, trustStatus === 'trusted' ? [] : [f.project]);
  }
});

test('cancelled or failed Eclipse folder opening restores the prior model choice', async t => {
  for (const location of ['original', 'isolated']) {
    for (const opening of ['cancel', 'error', 'success']) {
      const f = fixture(t);
      const prior = { version: 1, mode: location === 'original' ? 'isolated' : 'original',
        root: f.project, marker: `${location}-${opening}` };
      let current = prior, restores = 0, prepares = 0;
      const stored = new Map();
      const pendingState = { get: key => stored.get(key),
        async update(key, value) { if (value === undefined) stored.delete(key);
          else stored.set(key, value); } };
      const vscode = {
        Uri: { file: fsPath => ({ scheme: 'file', fsPath }) },
        workspace: { isTrusted: true,
          getConfiguration: () => ({ get: (_key, fallback) => fallback }) },
        window: {
          async showQuickPick(items, options) {
            if (options.title === 'Eclipse Project Files') {
              return items.find(item => item.kind === location);
            }
            return items[0];
          },
          async showWarningMessage(message) {
            if (message === 'Review Eclipse workspace import') return 'Continue';
            throw Error('Unexpected warning: ' + message);
          }
        },
        commands: {
          registerCommand() { return { dispose() {} }; },
          async executeCommand(name) {
            if (name === 'rocketbrain.desktop.projectTrustDialog') {
              return { status: 'trusted', path: f.project };
            }
            if (name === 'vscode.openFolder') {
              if (opening === 'cancel') return false;
              if (opening === 'error') throw Error('Folder opening failed');
              return true;
            }
            throw Error('Unexpected command: ' + name);
          }
        }
      };
      const java = {
        async prepareOriginalEclipseModel(root) {
          assert.equal(root, f.project);
          prepares++;
          current = { version: 1, mode: 'original', root };
          return { status: 'prepared', root, previous: prior };
        },
        async prepareEclipseIsolatedModel(_plan, root) {
          assert.equal(root, f.project);
          prepares++;
          current = { version: 1, mode: 'isolated', root };
          return { status: 'prepared', root, previous: prior,
            sourceRoots: 1, libraries: 0 };
        },
        async restoreEclipseModel(root, previous) {
          assert.equal(root, f.project);
          assert.strictEqual(previous, prior);
          restores++;
          current = previous;
        }
      };
      const importer = registerProjectImport(vscode, { java,
        workspaceRoots: () => [], configuredJdks: () => [], pendingState,
        autoResume: false, async resyncProject() {
          throw Error('Folder opening must finish before Java synchronization.');
        } });
      t.after(() => importer.dispose());
      const operation = importer.openProject({ uri: vscode.Uri.file(f.projectFile) });
      if (opening === 'error') await assert.rejects(operation, /Folder opening failed/);
      else {
        const result = await operation;
        assert.equal(result.status, opening === 'cancel' ? 'cancelled' : 'opened');
      }
      assert.equal(prepares, 1);
      assert.equal(restores, opening === 'success' ? 0 : 1);
      if (opening === 'success') assert.equal(current.mode, location);
      else {
        assert.strictEqual(current, prior);
        assert.equal(stored.size, 0);
      }
    }
  }
});

test('a project is imported with separate files although the storage of Rocketbrain lies beside it', async t => {
  const f = fixture(t), storage = path.join(f.workspace, 'app-data'), opened = [], records = [], warnings = [];
  const vscode = {
    Uri: { file: fsPath => ({ scheme: 'file', fsPath }) }, workspace: { isTrusted: true, getConfiguration: () => ({ get: (_key, fallback) => fallback }) },
    window: { showQuickPick: async items => items.find(item => item.kind === 'isolated'), showWarningMessage: async message => { warnings.push(message); }, showErrorMessage: async message => { warnings.push(message); } },
    commands: { registerCommand: () => ({ dispose() {} }),
      async executeCommand(name, value) {
        if (name === EXISTING_SOURCES_CHOICE_COMMAND) return { branch: 'external', file: '.project', model: 'eclipse' };
        if (name === 'rocketbrain.desktop.projectTrustDialog') return { status: 'trusted', path: f.project };
        if (name === 'vscode.openFolder') { opened.push(value.fsPath); return true; }
        throw Error('Unexpected command: ' + name);
      } }
  };
  const importer = registerProjectImport(vscode, { java: { async prepareEclipseIsolatedModel(plan, root) {
    const record = { ...createEclipseIsolatedModel(plan, storage), root, mode: 'isolated' }; records.push(record);
    return { sourceRoots: record.sourceRoots.length, libraries: record.libraryPaths.length };
  } }, workspaceRoots: () => [], configuredJdks: () => [], autoResume: false });
  t.after(() => importer.dispose());
  const result = await importer.projectFromExistingSources({ uri: vscode.Uri.file(f.project) });
  assert.deepEqual([result.status, opened, warnings, records.length], ['opened', [f.project], [], 1]);
  // It stays valid whatever happens in the folders beside the project.
  fs.mkdirSync(path.join(f.workspace, 'other')); fs.copyFileSync(f.projectFile, path.join(f.workspace, 'other', '.project')); fs.copyFileSync(f.classpathFile, path.join(f.workspace, 'other', '.classpath'));
  assert.equal(validEclipseIsolatedModel(records[0], storage, [f.project]), true);
  // The project itself is no place for it.
  const plan = reviewEclipseIsolatedModel(reviewEclipseWorkspace(f.project), '');
  assert.throws(() => createEclipseIsolatedModel(plan, path.join(f.project, 'cache')), /outside the original workspace/u);
});
