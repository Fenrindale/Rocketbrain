'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { setTimeout: delay } = require('node:timers/promises');
const { registerDesktopGitWidget, commandId, refreshCommandId } = require('../src/desktop-git-widget');

function event() {
  const listeners = new Set();
  return {
    on(listener) { listeners.add(listener); return { dispose: () => listeners.delete(listener) }; },
    fire(value) { for (const listener of listeners) listener(value); },
  };
}

function host({ active = true, activationFails = false, getRepositoryThrows = false,
  roots = [], folders = [], editor } = {}) {
  const commands = new Map();
  const notifications = [];
  const opened = event();
  const closed = event();
  const editorChanged = event();
  const foldersChanged = event();
  let isActive = active;
  let activationCount = 0;
  const createRepository = (path, branch) => {
    const changed = event();
    return {
      rootUri: { scheme: 'file', fsPath: path, toString: () => path },
      state: { HEAD: branch ? { name: branch } : undefined, onDidChange: changed.on },
      changed,
    };
  };
  const repositories = roots.map(([path, branch]) => createRepository(path, branch));
  const api = {
    repositories,
    onDidOpenRepository: opened.on,
    onDidCloseRepository: closed.on,
    getRepository(uri) {
      if (getRepositoryThrows) throw Error('Git repository lookup failed');
      return repositories.find(item => uri.fsPath === item.rootUri.fsPath ||
        uri.fsPath.startsWith(item.rootUri.fsPath + '\\')) || null;
    },
  };
  const vscode = {
    extensions: { getExtension: id => id === 'vscode.git' ? {
      get isActive() { return isActive; },
      async activate() {
        activationCount++;
        if (activationFails) throw Error('Git activation failed');
        isActive = true;
      },
      exports: { getAPI: version => {
        assert.equal(version, 1);
        return api;
      } }
    } : undefined },
    workspace: { workspaceFolders: folders.map(path => ({ uri: { scheme: 'file', fsPath: path } })),
      onDidChangeWorkspaceFolders: foldersChanged.on },
    window: { activeTextEditor: editor && { document: { uri: { scheme: 'file', fsPath: editor } } },
      onDidChangeActiveTextEditor: editorChanged.on },
    commands: { registerCommand(id, action) {
      commands.set(id, action);
      return { dispose: () => commands.delete(id) };
    }, async executeCommand(id) { notifications.push(id); return commands.get(id)?.(); } }
  };
  const registration = registerDesktopGitWidget(vscode);
  return { vscode, registration, repositories, commands, notifications,
    open(path, branch) { const repo = createRepository(path, branch); repositories.push(repo); opened.fire(repo); return repo; },
    close(repo) { repositories.splice(repositories.indexOf(repo), 1); closed.fire(repo); },
    changeBranch(repo, name) { repo.state.HEAD = name ? { name } : undefined; repo.changed.fire(); },
    setEditor(path) { vscode.window.activeTextEditor = path && { document: { uri: { scheme:'file', fsPath:path } } }; editorChanged.fire(); },
    get activationCount() { return activationCount; },
    read: () => commands.get(commandId)() };
}

test('branch follows the repository containing the active editor', async () => {
  const fixture = host({ roots: [['C:\\work\\alpha', 'main'], ['C:\\work\\beta', 'develop']],
    folders: ['C:\\work\\alpha', 'C:\\work\\beta'], editor: 'C:\\work\\beta\\src\\Main.java' });
  assert.deepEqual(await fixture.read(), { label: 'develop', available: true });
  assert.equal(fixture.registration.label, 'develop');
  fixture.repositories[1].state.HEAD.name = 'release';
  assert.deepEqual(await fixture.read(), { label: 'release', available: true });
  assert.deepEqual([...fixture.commands.keys()], [commandId]);
  fixture.registration.dispose();
  assert.equal(fixture.commands.size, 0);
});

test('single workspace repository is used without an active editor', async () => {
  const fixture = host({ roots: [['C:\\work\\repo', 'main']], folders: ['C:\\work\\repo'] });
  assert.deepEqual(await fixture.read(), { label: 'main', available: true });
});

test('inactive built-in Git activates on demand before reading the branch', async () => {
  const fixture = host({ active: false, roots: [['C:\\work\\repo', 'main']], folders: ['C:\\work\\repo'] });
  assert.deepEqual(await fixture.read(), { label: 'main', available: true });
  assert.equal(fixture.activationCount, 1);
  assert.deepEqual(await fixture.read(), { label: 'main', available: true });
  assert.equal(fixture.activationCount, 1);
});

test('missing or failed Git, unrelated editor, multiple repositories and detached HEAD remain unavailable', async () => {
  const missing = host({ roots: [['C:\\work\\repo', 'main']], folders: ['C:\\work\\repo'] });
  missing.vscode.extensions.getExtension = () => undefined;
  assert.deepEqual(await missing.read(), { label: 'Git', available: false });
  const failed = host({ active: false, activationFails: true, roots: [['C:\\work\\repo', 'main']], folders: ['C:\\work\\repo'] });
  assert.deepEqual(await failed.read(), { label: 'Git', available: false });
  const multiple = host({ roots: [['C:\\work\\alpha', 'main'], ['C:\\work\\beta', 'develop']],
    folders: ['C:\\work\\alpha', 'C:\\work\\beta'], editor: 'C:\\outside\\file.java' });
  assert.deepEqual(await multiple.read(), { label: 'Git', available: false });
  const detached = host({ roots: [['C:\\work\\repo', null]], folders: ['C:\\work\\repo'] });
  assert.deepEqual(await detached.read(), { label: 'Git', available: false });
});

test('repository discovery and HEAD changes ask the workbench to refresh the branch widget', async () => {
  const fixture = host({ folders: ['C:\\work\\repo'], editor: 'C:\\work\\repo\\Main.java' });
  assert.deepEqual(await fixture.read(), { label: 'Git', available: false });
  const repo = fixture.open('C:\\work\\repo', 'main');
  await delay(10);
  assert.deepEqual(fixture.notifications, [refreshCommandId]);
  assert.deepEqual(await fixture.read(), { label: 'main', available: true });
  fixture.changeBranch(repo, 'develop');
  await delay(10);
  assert.deepEqual(fixture.notifications, [refreshCommandId, refreshCommandId]);
  assert.deepEqual(await fixture.read(), { label: 'develop', available: true });
  fixture.close(repo);
  await delay(10);
  assert.deepEqual(fixture.notifications, [refreshCommandId, refreshCommandId, refreshCommandId]);
  assert.deepEqual(await fixture.read(), { label: 'Git', available: false });
  fixture.registration.dispose();
  fixture.open('C:\\work\\repo', 'release');
  await delay(10);
  assert.equal(fixture.notifications.length, 3);
});

test('the branch widget falls back to scanned repositories when Git URI lookup throws', async () => {
  const fixture = host({ getRepositoryThrows: true,
    roots: [['C:\\work\\repo', 'main']], folders: ['C:\\work\\repo'], editor: 'C:\\work\\repo\\Main.java' });
  assert.deepEqual(await fixture.read(), { label: 'main', available: true });
  fixture.changeBranch(fixture.repositories[0], 'release');
  await delay(10);
  assert.deepEqual(await fixture.read(), { label: 'release', available: true });
  assert.deepEqual(fixture.notifications, [refreshCommandId]);
});
