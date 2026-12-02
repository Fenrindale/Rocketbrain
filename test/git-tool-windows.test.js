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

test('Git Log exposes branches, commits, changed files and exact diff for one local worktree', async () => {
  const item = await fixture();
  try {
    const [repo] = await model.workspaceRepositories([item.folder]);
    assert.ok(repo);
    const log = await model.logSnapshot(repo);
    assert.ok(log.refs.some(ref => ref.ref === 'refs/heads/main'));
    assert.equal(log.commits[0].subject, 'Initial fixture');
    const details = await model.commitDetails(repo, log.commits[0].id);
    assert.deepEqual(details.files.map(file => file.path), ['First.java']);
    assert.match(await model.commitFileDiff(repo, details.id, 'First.java'), /class First/);
    await assert.rejects(model.commitFileDiff(repo, details.id, 'Second.java'), /no longer in/);
    await assert.rejects(model.logSnapshot(repo, 'refs/heads/missing'), /no longer available/);
  } finally { await item.close(); }
});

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
    const log = await model.logSnapshot(repo);
    assert.equal(log.commits[0].subject, 'Add first value');
  } finally { await item.close(); }
});

test('Git tool window registers separate Log/Commit panes and rejects stale webview actions', async () => {
  const item = await fixture();
  try {
    const registrations = new Map(), commands = new Map();
    const workspaceState = new Map();
    const vscode = {
      workspace: { isTrusted: true, workspaceFolders: [item.folder],
        onDidChangeWorkspaceFolders: () => ({ dispose() {} }),
        openTextDocument: async input => input },
      window: {
        registerWebviewViewProvider: (id, provider) => { registrations.set(id, provider); return { dispose() {} }; },
        showInformationMessage: async () => undefined,
        showWarningMessage: async () => 'Commit',
        showTextDocument: async () => undefined
      },
      commands: { registerCommand: (id, callback) => { commands.set(id, callback); return { dispose() {} }; },
        executeCommand: async id => id },
      Uri: { file: fsPath => ({ scheme: 'file', fsPath }) }
    };
    const context = { workspaceState: { get: key => workspaceState.get(key),
      update: async (key, value) => { workspaceState.set(key, value); } } };
    const api = registerGitToolWindows(context, vscode);
    const makeView = () => ({ webview: { html: '', onDidReceiveMessage: () => ({ dispose() {} }) },
      onDidDispose: () => ({ dispose() {} }) });
    const logView = makeView(), commitView = makeView();
    registrations.get('rocketbrain.gitLog').resolveWebviewView(logView);
    registrations.get('rocketbrain.gitCommit').resolveWebviewView(commitView);
    await api.refreshBoth();
    assert.match(logView.webview.html, /Branches/);
    assert.match(logView.webview.html, /Commits/);
    assert.match(commitView.webview.html, /Staged/);
    assert.match(commitView.webview.html, /Commit message/);
    assert.ok(commands.has('rocketbrain.vcs.log.show'));
    assert.ok(commands.has('rocketbrain.vcs.commit.show'));
    const old = api.getState().changes;
    await item.git('add', '--', 'First.java');
    await api.handle('commit', { action: 'stage', file: 'Second.java' });
    assert.match(api.getState().error, /changed after this view/);
    assert.equal(old.fingerprint, api.getState().changes.fingerprint);
    await api.refresh('commit');
    assert.equal(api.getState().error, null);
    await api.handle('commit', { action: 'stage', file: 'Second.java' });
    assert.deepEqual(api.getState().changes.staged.map(file => file.path).sort(), ['First.java', 'Second.java']);
    await api.handle('commit', { action: 'commitStaged', message: 'Commit through tool window' });
    assert.equal(api.getState().error, null);
    assert.equal(api.getState().changes.staged.length, 0);
    const current = api.getState().log.commits[0];
    await api.handle('log', { action: 'commit', id: current.id });
    assert.equal(api.getState().details.id, current.id);
    assert.match(logView.webview.html, /Changed Files/);
    api.dispose();
  } finally { await item.close(); }
});
