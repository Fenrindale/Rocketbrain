'use strict';

// A real, local Git clone followed by the same Java handoff and new-window
// continuation used by Enterprise Clone. No network, GUI, or Java process.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const { registerCloneRepository } = require('../src/git/clone-vscode');
const { registerProjectImport } = require('../src/java/project-import-vscode');

function git(cwd, ...args) {
  const result = spawnSync('git', args, { cwd, windowsHide: true, encoding: 'utf8', timeout: 30000 });
  assert.equal(result.status, 0, 'The owned local Git fixture command must succeed.');
}

function host(root, commands) {
  return {
    Uri: { file: fsPath => ({ fsPath, scheme: 'file' }) },
    workspace: { isTrusted: true, async openTextDocument(uri) { return { uri }; } },
    ProgressLocation: { Notification: 1 },
    window: {
      async showWarningMessage(message) {
        return message === 'Review Java project import' ? 'Continue' : undefined;
      },
      async showInformationMessage() {},
      async showTextDocument() {},
      async withProgress(_options, run) {
        return run(undefined, { isCancellationRequested: false });
      },
      async showQuickPick() { throw Error('The fixture has exactly one Java build model.'); }
    },
    commands: {
      registerCommand(name, action) {
        commands.set(name, action);
        return { dispose() { commands.delete(name); } };
      },
      async executeCommand(name, argument) {
        if (commands.has(name)) return commands.get(name)(argument);
        if (name === 'rocketbrain.desktop.projectTrustDialog') {
          assert.equal(argument.path, root);
          return { status: 'trusted', path: root };
        }
        if (name === 'rocketbrain.desktop.buildImportSettingsDialog') return undefined;
        if (name === 'vscode.openFolder') {
          assert.equal(argument.fsPath, root);
          return true;
        }
        throw Error('Unexpected Java import handoff command.');
      }
    }
  };
}

test('fresh local Git clone opens Maven project and resumes Java import in its new window', async t => {
  const temp = fs.realpathSync.native(os.tmpdir());
  const owned = fs.mkdtempSync(path.join(temp, 'rb-fresh-clone-import-'));
  t.after(() => {
    assert.equal(path.dirname(owned), temp);
    assert.match(path.basename(owned), /^rb-fresh-clone-import-/);
    fs.rmSync(owned, { recursive: true, force: true });
  });
  const source = path.join(owned, 'source');
  const remote = path.join(owned, 'remote.git');
  const cloned = path.join(owned, 'cloned');
  const javaFolder = path.join(source, 'src', 'main', 'java', 'fixture');
  fs.mkdirSync(javaFolder, { recursive: true });
  fs.writeFileSync(path.join(source, 'pom.xml'),
    '<project><modelVersion>4.0.0</modelVersion><groupId>fixture</groupId>' +
    '<artifactId>sample</artifactId><version>1.0</version></project>');
  fs.writeFileSync(path.join(javaFolder, 'App.java'),
    'package fixture; public class App { public int value() { return 1; } }\n');
  git(source, 'init');
  git(source, 'add', '.');
  git(source, '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
    'commit', '-m', 'fixture');
  git(owned, 'clone', '--bare', source, remote);

  const values = new Map();
  const pendingState = { get: key => values.get(key), async update(key, value) {
    if (value === undefined) values.delete(key);
    else values.set(key, value);
  } };
  const firstCommands = new Map();
  const firstHost = host(cloned, firstCommands);
  const firstImporter = registerProjectImport(firstHost, {
    java: { getState: () => ({ state: 'running', javaHome: 'fixture JDK' }) },
    workspaceRoots: () => [], configuredJdks: () => [], pendingState, autoResume: false
  });
  const clone = registerCloneRepository({ globalState: pendingState }, firstHost);
  t.after(() => { clone.dispose(); firstImporter.dispose(); });
  const result = await firstHost.commands.executeCommand('rocketbrain.cloneRepository', {
    provider: 'url', url: remote, destination: cloned, recurseSubmodules: false
  });
  assert.equal(result.status, 'cloned');
  assert.equal(result.destination, cloned);
  assert.equal(fs.existsSync(path.join(cloned, '.git')), true);
  const opened = await firstHost.commands.executeCommand('rocketbrain.openClonedProject', {
    path: cloned, productMode: 'intellij', openInNewWindow: true
  });
  assert.equal(opened.status, 'opening');
  assert.equal(opened.requiresContinuation, true);
  assert.equal(values.size, 1);
  assert.equal([...values.values()][0].origin, 'clone');

  firstImporter.dispose();
  const secondCommands = new Map();
  const secondHost = host(cloned, secondCommands);
  const observed = { root: cloned, uri: pathToFileURL(cloned).href,
    natures: ['org.eclipse.m2e.core.maven2Nature'], buildOnly: false,
    sourceRoots: [{ path: path.join(cloned, 'src', 'main', 'java'), scope: 'main',
      unavailable: false }] };
  let configurations = 0;
  const secondImporter = registerProjectImport(secondHost, {
    java: { getState: () => ({ state: 'running', javaHome: 'fixture JDK' }) },
    workspaceRoots: () => [cloned], configuredJdks: () => [], pendingState,
    autoResume: false,
    async resyncProject() { configurations++; return { projects: [observed] }; },
    async refresh() { return { projects: [observed] }; }
  });
  t.after(() => secondImporter.dispose());
  const imported = await secondImporter.resumePendingImport({ manual: true });
  assert.equal(imported.status, 'imported');
  assert.equal(configurations, 1);
  assert.equal(values.size, 0);
  assert.equal(fs.existsSync(path.join(cloned, 'src', 'main', 'java', 'fixture', 'App.java')), true);
});

test('fresh local Git clone inside an open workspace recognizes Java-only sources', async t => {
  const temp = fs.realpathSync.native(os.tmpdir());
  const owned = fs.mkdtempSync(path.join(temp, 'rb-fresh-java-source-clone-'));
  t.after(() => {
    assert.equal(path.dirname(owned), temp);
    assert.match(path.basename(owned), /^rb-fresh-java-source-clone-/);
    fs.rmSync(owned, { recursive: true, force: true });
  });
  const source = path.join(owned, 'source');
  const remote = path.join(owned, 'remote.git');
  const cloned = path.join(owned, 'cloned');
  const javaRoot = path.join(source, 'src', 'main', 'java', 'fixture');
  fs.mkdirSync(javaRoot, { recursive: true });
  fs.writeFileSync(path.join(javaRoot, 'App.java'),
    'package fixture; public class App { public int value() { return 1; } }\n');
  git(source, 'init');
  git(source, 'add', '.');
  git(source, '-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
    'commit', '-m', 'fixture');
  git(owned, 'clone', '--bare', source, remote);

  const commands = new Map();
  const vscode = host(cloned, commands);
  const observed = { root: cloned, uri: pathToFileURL(cloned).href,
    natures: ['org.eclipse.jdt.core.javanature'], buildOnly: false,
    sourceRoots: [{ path: path.join(cloned, 'src', 'main', 'java'), scope: 'main',
      unavailable: false }] };
  const importer = registerProjectImport(vscode, {
    java: { getState: () => ({ state: 'running', javaHome: 'fixture JDK' }) },
    workspaceRoots: () => [owned], configuredJdks: () => [], autoResume: false,
    async refresh() { return { projects: [observed] }; }
  });
  const clone = registerCloneRepository({}, vscode);
  t.after(() => { clone.dispose(); importer.dispose(); });
  const result = await vscode.commands.executeCommand('rocketbrain.cloneRepository', {
    provider: 'url', url: remote, destination: cloned, recurseSubmodules: false
  });
  assert.equal(result.status, 'cloned');
  const opened = await vscode.commands.executeCommand('rocketbrain.openClonedProject', {
    path: cloned, productMode: 'intellij', openInNewWindow: false
  });
  assert.deepEqual(opened, { status: 'observed-sources', path: cloned });
  assert.equal(fs.existsSync(path.join(cloned, 'src', 'main', 'java', 'fixture', 'App.java')), true);
});
