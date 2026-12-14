'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { test } = require('node:test');
const model = require('../src/vcs/git-tool-window-model');
const { registerGitToolWindows } = require('../src/vcs/git-tool-windows-vscode');

const run = promisify(execFile);
async function fixture() {
  const parent = await fs.realpath(os.tmpdir());
  const root = await fs.mkdtemp(path.join(parent, 'rocketbrain-git-tools-'));
  const git = (...args) => run('git', ['-c', 'commit.gpgsign=false', ...args],
    { cwd: root, windowsHide: true, timeout: 10000, env: Object.fromEntries(Object.entries(process.env)
      .filter(([name]) => !/^GIT_/i.test(name))) });
  const close = async () => {
    const resolved = await fs.realpath(root);
    if (path.dirname(resolved) !== parent || !path.basename(resolved).startsWith('rocketbrain-git-tools-')) {
      throw Error('Unexpected temporary Git fixture path.');
    }
    await fs.rm(resolved, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  };
  try {
    await git('init', '--initial-branch=main');
    await git('config', 'user.name', 'Rocketbrain fixture');
    await git('config', 'user.email', 'fixture@example.invalid');
    await fs.writeFile(path.join(root, 'First.java'), 'class First {}\n');
    await git('add', '--', 'First.java');
    await git('commit', '-m', 'Initial fixture');
    await fs.writeFile(path.join(root, 'First.java'), 'class First { int value; }\n');
    await fs.writeFile(path.join(root, 'Second.java'), 'class Second {}\n');
    return { root, git, close, folder: { uri: { scheme: 'file', fsPath: root } } };
  } catch (error) { await close(); throw error; }
}

test('Commit stages only an observed file, refuses stale state, and commits reviewed index', async () => {
  const item = await fixture();
  try {
    const [repo] = await model.workspaceRepositories([item.folder]);
    const before = await model.commitSnapshot(repo);
    assert.equal(before.staged.length, 0);
    assert.deepEqual(before.unstaged.map(file => file.path).sort(), ['First.java', 'Second.java']);
    const staged = await model.stageFile(repo, [item.folder], before, 'First.java');
    assert.deepEqual(staged.staged.map(file => file.path), ['First.java']);
    assert.ok(staged.unstaged.some(file => file.path === 'Second.java'));
    await assert.rejects(model.stageFile(repo, [item.folder], before, 'Second.java'), /changed after this view/);
    assert.match(await model.workingFileDiff(repo, staged, 'First.java', true), /int value/);
    const unstage = await model.unstageFile(repo, [item.folder], staged, 'First.java');
    assert.equal(unstage.staged.length, 0);
    const stagedAgain = await model.stageFile(repo, [item.folder], unstage, 'First.java');
    const committed = await model.commitStaged(repo, [item.folder], stagedAgain, 'Add first value');
    assert.notEqual(committed.head, stagedAgain.head);
    assert.equal(committed.snapshot.staged.length, 0);
    assert.ok(committed.snapshot.unstaged.some(file => file.path === 'Second.java'));
    assert.equal((await item.git('log', '-1', '--format=%s')).stdout.trim(), 'Add first value');
  } finally { await item.close(); }
});

// The Commit window over the fixture, with what it needs of VS Code.
function commitWindow(item, options) {
  const registrations = new Map(), commands = new Map(), state = new Map(), answers = { warning: 'Commit' };
  const vscode = { workspace: { isTrusted: true, workspaceFolders: [item.folder], onDidChangeWorkspaceFolders: () => ({ dispose() {} }), openTextDocument: async input => input },
    window: { registerWebviewViewProvider: (id, provider) => { registrations.set(id, provider); return { dispose() {} }; },
      showInformationMessage: async () => undefined, showWarningMessage: async () => answers.warning, showTextDocument: async () => undefined },
    commands: { registerCommand: (id, callback) => { commands.set(id, callback); return { dispose() {} }; }, executeCommand: async id => id },
    Uri: { file: fsPath => ({ scheme: 'file', fsPath }) } };
  const api = registerGitToolWindows({ workspaceState: { get: key => state.get(key), update: async (key, value) => { state.set(key, value); } } }, vscode, options);
  const view = { webview: { html: '', onDidReceiveMessage: () => ({ dispose() {} }) }, onDidDispose: () => ({ dispose() {} }) };
  assert.deepEqual([...registrations.keys()], ['rocketbrain.gitCommit']);
  registrations.get('rocketbrain.gitCommit').resolveWebviewView(view);
  return { api, view, commands, answers };
}

test('the Commit window commits what it showed and rejects what changed meanwhile', async () => {
  const item = await fixture();
  try {
    const { api, view, commands } = commitWindow(item);
    await api.refresh();
    assert.match(view.webview.html, /Staged/); assert.match(view.webview.html, /Commit message/);
    const old = api.getState().changes;
    await item.git('add', '--', 'First.java');
    await api.handle({ action: 'stage', file: 'Second.java' });
    assert.match(api.getState().error, /changed after this view/);
    assert.equal(old.fingerprint, api.getState().changes.fingerprint);
    await api.refresh();
    assert.equal(api.getState().error, null);
    await api.handle({ action: 'stage', file: 'Second.java' });
    assert.deepEqual(api.getState().changes.staged.map(file => file.path).sort(), ['First.java', 'Second.java']);
    // Undo Commit, Fixup and Squash Into of the Git window bring a message along.
    await commands.get('rocketbrain.vcs.commit.show')({ message: 'Commit through tool window' });
    assert.match(view.webview.html, />Commit through tool window</);
    await api.handle({ action: 'commitStaged', message: 'Commit through tool window' });
    assert.equal(api.getState().error, null);
    assert.equal(api.getState().changes.staged.length, 0);
    assert.equal((await item.git('log', '-1', '--format=%s')).stdout.trim(), 'Commit through tool window');
    api.dispose();
  } finally { await item.close(); }
});

test('None and Remove of Directory Mappings hide the repository in Java mode and not in Database mode', async () => {
  const item = await fixture();
  try {
    const [repo] = await model.workspaceRepositories([item.folder], [item.root]);
    assert.ok(repo);
    assert.deepEqual(await model.workspaceRepositories([item.folder], []), []);
    await assert.rejects(model.currentRepository(repo, [item.folder], []), /no longer mapped/);
    let mode = 'intellij', mappedRoots = null, told = 0;
    const { api, commands } = commitWindow(item, { getMode: () => mode, getMappedGitRoots: () => mappedRoots, onMappingsChanged: () => { told++; } });
    await api.refresh();
    assert.equal(api.getState().repositories.length, 1, 'a project without mappings finds its repository by itself');
    mappedRoots = [];
    await commands.get('rocketbrain.vcs.mappingsChanged')();
    assert.deepEqual([api.getState().repositories, api.getState().changes, told], [[], null, 1]);
    mappedRoots = [item.root];
    await commands.get('rocketbrain.vcs.mappingsChanged')();
    assert.equal(api.getState().repositories.length, 1);
    mode = 'datagrip'; mappedRoots = [];
    await api.refresh();
    assert.equal(api.getState().repositories.length, 1);
    api.dispose();
  } finally { await item.close(); }
});

test('a junction workspace accepts a canonical mapped Git root and current actions', async () => {
  const item = await fixture();
  const parent = await fs.realpath(os.tmpdir());
  const aliasBase = await fs.mkdtemp(path.join(parent, 'rocketbrain-git-alias-'));
  try {
    const alias = path.join(aliasBase, 'workspace');
    await fs.symlink(item.root, alias, process.platform === 'win32' ? 'junction' : 'dir');
    const folder = { uri: { scheme: 'file', fsPath: alias } };
    const [repo] = await model.workspaceRepositories([folder], [item.root]);
    assert.ok(repo, 'the real root remains inside the aliased workspace');
    assert.equal((await model.currentRepository(repo, [folder], [item.root])).root, repo.root);
    if (process.platform === 'win32') {
      assert.equal((await model.currentRepository(repo, [folder], [item.root.toUpperCase()])).root, repo.root);
    }
  } finally {
    const resolved = await fs.realpath(aliasBase);
    if (path.dirname(resolved) !== parent || !path.basename(resolved).startsWith('rocketbrain-git-alias-')) {
      throw Error('Unexpected temporary junction fixture path.');
    }
    await fs.rm(resolved, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    await item.close();
  }
});

test('a moved mapped directory does not hide another healthy Git repository', async () => {
  const item = await fixture();
  try {
    const missing = path.join(item.root, 'moved-away');
    const repos = await model.workspaceRepositories([item.folder], [missing, item.root]);
    assert.equal(repos.length, 1);
    assert.equal((await model.currentRepository(repos[0], [item.folder], [missing, item.root])).root, repos[0].root);
    await assert.rejects(model.currentRepository(repos[0], [item.folder], [missing]), /no longer mapped/);
  } finally { await item.close(); }
});
