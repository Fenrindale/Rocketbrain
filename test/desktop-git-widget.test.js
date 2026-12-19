'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { setTimeout: delay } = require('node:timers/promises');
const { registerDesktopGitWidget, commandId, refreshCommandId, remotesKey, trackedKey, tabsKey, filesCommandId, untrackedKey, addedKey, changedKey, changesKey } = require('../src/desktop-git-widget');

function event() {
  const listeners = new Set();
  return {
    on(listener) { listeners.add(listener); return { dispose: () => listeners.delete(listener) }; },
    fire(value) { for (const listener of listeners) listener(value); },
  };
}

function host({ active = true, activationFails = false, getRepositoryThrows = false,
  roots = [], folders = [], editor, tabs, above, trusted = false } = {}) {
  const commands = new Map();
  const notifications = [];
  // What the widget tells the menus, apart from the refreshes it asks for.
  const contexts = [];
  const files = [];
  const opened = event();
  const closed = event();
  const editorChanged = event();
  const foldersChanged = event();
  const tabsChanged = event();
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
    askedToOpen: [],
    async openRepository(uri) { this.askedToOpen.push(uri.fsPath); },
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
    Uri: { file: fsPath => ({ scheme: 'file', fsPath }) },
    workspace: { isTrusted: trusted, workspaceFolders: folders.map(path => ({ uri: { scheme: 'file', fsPath: path } })),
      onDidChangeWorkspaceFolders: foldersChanged.on },
    window: { activeTextEditor: editor && { document: { uri: { scheme: 'file', fsPath: editor } } },
      onDidChangeActiveTextEditor: editorChanged.on,
      // Tabs of files, of a diff (no uri) and of a console that is no file.
      ...tabs && { tabGroups: { all: [{ tabs: tabs.map(file => ({ input: typeof file === 'string' ? { uri: { scheme: 'file', fsPath: file, toString: () => 'file:///' + file.replace(/\\/g, '/') } } : file })) }], onDidChangeTabs: tabsChanged.on } } },
    commands: { registerCommand(id, action) {
      commands.set(id, action);
      return { dispose: () => commands.delete(id) };
    }, async executeCommand(id, ...args) { if (id === 'setContext') { contexts.push(args); return undefined; } if (id === filesCommandId) { files.push(args[0]); return true; } notifications.push(id); return commands.get(id)?.(); } }
  };
  const registration = registerDesktopGitWidget(vscode, above && { above });
  return { vscode, api, registration, repositories, commands, notifications, contexts, files,
    open(path, branch) { const repo = createRepository(path, branch); repositories.push(repo); opened.fire(repo); return repo; },
    close(repo) { repositories.splice(repositories.indexOf(repo), 1); closed.fire(repo); },
    changeBranch(repo, name) { repo.state.HEAD = name ? { name } : undefined; repo.changed.fire(); },
    tabsChanged,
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

test('a project folder inside a repository opens it once, in a trusted project only', async () => {
  const asked = [], above = async folder => { asked.push(folder); return folder === 'C:\\work\\repo\\app' ? 'C:\\work\\repo' : undefined; };
  const fixture = host({ folders: ['C:\\work\\repo\\app', 'C:\\other'], above, trusted: true });
  await fixture.read(); await fixture.read(); await delay(5);
  assert.deepEqual(asked, ['C:\\work\\repo\\app', 'C:\\other']);
  assert.deepEqual(fixture.api.askedToOpen, ['C:\\work\\repo']);
  fixture.registration.dispose();
  const closed = host({ folders: ['C:\\work\\repo\\app'], above: () => assert.fail('an untrusted project runs no Git') });
  await closed.read(); await delay(5);
  assert.deepEqual(closed.api.askedToOpen, []);
  closed.registration.dispose();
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

test('the Git menu learns whether a repository has a remote, for Fetch', async () => {
  const fixture = host({ roots: [['C:\\work\\repo', 'main']], folders: ['C:\\work\\repo'] });
  const contexts = () => fixture.contexts.filter(([key]) => key === remotesKey);
  await fixture.read(); assert.deepEqual(contexts(), []);
  fixture.repositories[0].state.remotes = [{ name: 'origin' }];
  await fixture.read(); await fixture.read();
  assert.deepEqual(contexts(), [[remotesKey, true]]);
  const other = fixture.open('C:\\work\\other', 'main'); other.state.remotes = [];
  await delay(10); await fixture.read();
  fixture.repositories[0].state.remotes = [];
  await fixture.read();
  assert.deepEqual(contexts(), [[remotesKey, true], [remotesKey, false]]);
  fixture.registration.dispose();
});

test('the Git menu learns whether Git tracks the file of the editor, for the Current File rows', async () => {
  const fixture = host({ roots: [['C:\\work\\repo', 'main']], folders: ['C:\\work\\repo'], editor: 'C:\\work\\repo\\Main.java' });
  const status = (file, code) => ({ uri: { fsPath: file }, status: code }), contexts = () => fixture.contexts.filter(([key]) => key === trackedKey);
  await fixture.read(); assert.deepEqual(contexts(), [[trackedKey, true]]);
  // A new file is untracked; a changed one (status 5) is still tracked; a file outside every repository is not.
  fixture.repositories[0].state.workingTreeChanges = [status('C:\\work\\repo\\Main.java', 7)];
  await fixture.read(); fixture.repositories[0].state.workingTreeChanges = [status('C:\\work\\repo\\Main.java', 5)];
  await fixture.read(); fixture.repositories[0].state.untrackedChanges = [status('C:\\work\\repo\\Main.java', 7)];
  await fixture.read(); fixture.repositories[0].state.untrackedChanges = [];
  await fixture.read(); fixture.setEditor('C:\\elsewhere\\Notes.java');
  await fixture.read();
  assert.deepEqual(contexts(), [[trackedKey, true], [trackedKey, false], [trackedKey, true], [trackedKey, false], [trackedKey, true], [trackedKey, false]]);
  fixture.registration.dispose();
});

test('the tab menu learns which open tabs hold a file that Git tracks', async () => {
  const fixture = host({ roots: [['C:\\work\\repo', 'main']], folders: ['C:\\work\\repo'],
    tabs: ['C:\\work\\repo\\Main.java', 'C:\\work\\repo\\New.java', 'C:\\elsewhere\\Notes.sql', {}, { uri: { scheme: 'rocketbrain-console', fsPath: 'console' } }] });
  fixture.repositories[0].state.untrackedChanges = [{ uri: { fsPath: 'C:\\work\\repo\\New.java' } }];
  const contexts = () => fixture.contexts.filter(([key]) => key === tabsKey);
  await fixture.read(); await fixture.read();
  assert.deepEqual(contexts(), [[tabsKey, ['file:///C:/work/repo/Main.java']]], 'told once, and again only when it changes');
  fixture.repositories[0].state.untrackedChanges = [];
  await fixture.read();
  assert.deepEqual(contexts().at(-1), [tabsKey, ['file:///C:/work/repo/Main.java', 'file:///C:/work/repo/New.java']]);
  // A tab that opens or closes asks for the header to be read again.
  const before = fixture.notifications.length; fixture.tabsChanged.fire(); await delay(10);
  assert.equal(fixture.notifications.slice(before).filter(id => id === refreshCommandId).length, 1);
  fixture.registration.dispose();
});

test('the Project and Files tool windows learn the roots of the repositories and the files Git does not track', async () => {
  const fixture = host({ roots: [['C:\\work\\repo', 'main']], folders: ['C:\\work\\repo'] });
  const file = fsPath => ({ scheme: 'file', fsPath, toString: () => 'file:///' + fsPath.replace(/\\/g, '/') });
  fixture.repositories[0].state.untrackedChanges = [{ uri: file('C:\\work\\repo\\New.java') }];
  fixture.repositories[0].state.workingTreeChanges = [{ uri: file('C:\\work\\repo\\Other.java'), status: 7 }, { uri: file('C:\\work\\repo\\Main.java'), status: 5 }];
  await fixture.read(); await fixture.read();
  assert.deepEqual(fixture.files, [{ roots: ['C:\\work\\repo'], untracked: ['file:///C:/work/repo/New.java', 'file:///C:/work/repo/Other.java'], added: [],
    changed: ['file:///C:/work/repo/Main.java'] }], 'told once, and again only when it changes');
  // Show Current Revision and Rollback… learn that the project has changes Git tracks (docs/desktop-03730-git-revision-rollback.md).
  assert.deepEqual(fixture.contexts.filter(([key]) => key === changesKey), [[changesKey, true]]);
  fixture.repositories[0].state.untrackedChanges = [];
  // A file added but not committed (Git's status 1 in the index) is neither untracked nor tracked.
  fixture.repositories[0].state.indexChanges = [{ uri: file('C:\\work\\repo\\New.java'), status: 1 }, { uri: file('C:\\work\\repo\\Main.java'), status: 0 }];
  await fixture.read();
  assert.deepEqual(fixture.files.at(-1), { roots: ['C:\\work\\repo'], untracked: ['file:///C:/work/repo/Other.java'], added: ['file:///C:/work/repo/New.java'],
    changed: ['file:///C:/work/repo/Main.java'] });
  fixture.registration.dispose();
});

test('Add and Add to .gitignore learn whether the file of the editor is untracked, added or tracked', async () => {
  for (const [state, expected] of [['untracked', [[untrackedKey, true]]], ['added', [[addedKey, true]]], ['tracked', [[trackedKey, true]]], ['changed', [[changedKey, true], [trackedKey, true]]]]) {
    const fixture = host({ roots: [['C:\\work\\repo', 'main']], folders: ['C:\\work\\repo'], editor: 'C:\\work\\repo\\New.java' });
    const uri = { scheme: 'file', fsPath: 'C:\\work\\repo\\New.java', toString: () => 'file:///C:/work/repo/New.java' };
    if (state === 'untracked') fixture.repositories[0].state.untrackedChanges = [{ uri }];
    if (state === 'added') fixture.repositories[0].state.indexChanges = [{ uri, status: 1 }];
    if (state === 'changed') fixture.repositories[0].state.workingTreeChanges = [{ uri, status: 5 }];
    await fixture.read(); await fixture.read();
    assert.deepEqual(fixture.contexts.filter(([key]) => [trackedKey, untrackedKey, addedKey, changedKey].includes(key)), expected, state);
    fixture.registration.dispose();
  }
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

// IntelliJ IDEA 2026.3 shows an arrow after the branch name while the branch has commits its remote branch has not, and counts them
// in the tooltip (docs/desktop-03860-git-branch-arrows.md).
test('the branch carries the commits ahead of and behind its remote branch', async () => {
  const fixture = host({ roots: [['C:\\work\\repo', 'main']], folders: ['C:\\work\\repo'] });
  Object.assign(fixture.repositories[0].state.HEAD, { ahead: 3, behind: 0 });
  assert.deepEqual(await fixture.read(), { label: 'main', available: true, ahead: 3 });
  Object.assign(fixture.repositories[0].state.HEAD, { ahead: 1, behind: 2 });
  assert.deepEqual(await fixture.read(), { label: 'main', available: true, ahead: 1, behind: 2 });
});
