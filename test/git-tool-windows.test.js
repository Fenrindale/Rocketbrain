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

test('Git Tags creates, views, rejects stale and unsafe operations, pushes to a disposable bare remote, and deletes', async () => {
  const item = await fixture();
  try {
    const [repo] = await model.workspaceRepositories([item.folder]);
    const original = (await model.logSnapshot(repo)).commits[0].id;
    await assert.rejects(model.createTag(repo, [item.folder], null,
      { name: '-bad', revision: original }), /valid Git tag name/);
    await model.createTag(repo, [item.folder], null,
      { name: 'v1.0', revision: original, message: 'Release fixture' });
    let snapshot = await model.logSnapshot(repo);
    const annotated = snapshot.tags.find(tag => tag.name === 'v1.0');
    assert.equal(annotated.kind, 'tag');
    assert.equal(annotated.target, original);
    assert.deepEqual((await model.commitDetails(repo, annotated.target)).id, original);
    await assert.rejects(model.createTag(repo, [item.folder], null,
      { name: 'v1.0', revision: original }), /already exists/);
    await assert.rejects(model.deleteTag(repo, [item.folder], [], annotated), /no longer mapped/);
    await assert.rejects(model.deleteTag(repo, [item.folder], null,
      { ...annotated, object: '0'.repeat(40) }), /changed/);

    await item.git('add', '--', 'First.java');
    await item.git('commit', '-m', 'Second fixture');
    const second = (await model.logSnapshot(repo)).commits[0].id;
    await model.createTag(repo, [item.folder], null,
      { name: 'v1.0', revision: second, force: true, expectedObject: annotated.object });
    snapshot = await model.logSnapshot(repo);
    const replacement = snapshot.tags.find(tag => tag.name === 'v1.0');
    assert.equal(replacement.target, second);
    assert.notEqual(replacement.object, annotated.object);
    await assert.rejects(model.deleteTag(repo, [item.folder], null, annotated), /changed/);

    await item.git('init', '--bare', 'remote.git');
    await item.git('remote', 'add', 'origin', './remote.git');
    const remoteUrl = await model.remotePushUrl(repo, 'origin');
    await assert.rejects(model.pushTag(repo, [item.folder], null, replacement,
      'origin', './wrong-remote.git'), /remote changed/);
    await model.pushTag(repo, [item.folder], null, replacement, 'origin', remoteUrl);
    const { stdout: pushed } = await item.git('ls-remote', 'origin', replacement.ref);
    assert.match(pushed, new RegExp('^' + replacement.object));
    await model.createTag(repo, [item.folder], null,
      { name: 'v1.0', revision: original, force: true, expectedObject: replacement.object });
    const moved = (await model.logSnapshot(repo)).tags.find(tag => tag.name === 'v1.0');
    await assert.rejects(model.pushTag(repo, [item.folder], null, moved, 'origin', remoteUrl), /could not push/);
    await model.deleteTag(repo, [item.folder], null, moved);
    assert.equal((await model.logSnapshot(repo)).tags.length, 0);
  } finally { await item.close(); }
});

test('Git Tag dialog and delete confirmation cancellation leave the repository unchanged', async () => {
  const item = await fixture();
  try {
    const registrations = new Map(), commands = new Map();
    let answer, pickedRemote;
    const vscode = {
      workspace: { isTrusted: true, workspaceFolders: [item.folder],
        onDidChangeWorkspaceFolders: () => ({ dispose() {} }) },
      window: { registerWebviewViewProvider: (id, provider) => {
        registrations.set(id, provider); return { dispose() {} };
      }, showWarningMessage: async () => answer, showInformationMessage: async () => undefined,
      showQuickPick: async () => pickedRemote },
      commands: { registerCommand: (id, callback) => {
        commands.set(id, callback); return { dispose() {} };
      }, executeCommand: async () => undefined }
    };
    const api = registerGitToolWindows({ workspaceState: { get: () => undefined,
      update: async () => undefined } }, vscode);
    const view = { webview: { html: '', onDidReceiveMessage: () => ({ dispose() {} }) },
      onDidDispose: () => ({ dispose() {} }) };
    registrations.get('rocketbrain.gitLog').resolveWebviewView(view);
    await api.refresh('log');
    await commands.get('rocketbrain.vcs.tag.new')();
    assert.match(view.webview.html, /role="dialog" aria-modal="true" aria-label="New Tag"/);
    await api.handle('log', { action: 'tagCancel' });
    assert.equal(api.getState().tagDialog, null);
    assert.equal((await model.logSnapshot(api.getState().repositories[0])).tags.length, 0);
    await api.handle('log', { action: 'tagNew' });
    await api.handle('log', { action: 'tagCreate', name: 'cancel-check', revision: 'HEAD', message: '', force: false });
    const tag = api.getState().log.tags[0];
    assert.equal(tag.name, 'cancel-check');
    await item.git('init', '--bare', 'remote.git');
    await item.git('remote', 'add', 'origin', './remote.git');
    await api.refresh('log');
    pickedRemote = 'origin';
    await api.handle('log', { action: 'tagPush', tag: tag.name, object: tag.object });
    assert.equal((await item.git('ls-remote', 'origin', tag.ref)).stdout.trim(), '');
    answer = 'Push Tag';
    await api.handle('log', { action: 'tagPush', tag: tag.name, object: tag.object });
    assert.match((await item.git('ls-remote', 'origin', tag.ref)).stdout, new RegExp('^' + tag.object));
    answer = undefined;
    await api.handle('log', { action: 'tagDelete', tag: tag.name, object: tag.object });
    assert.equal(api.getState().log.tags.length, 1);
    answer = 'Delete Tag';
    await api.handle('log', { action: 'tagDelete', tag: tag.name, object: tag.object });
    assert.equal(api.getState().log.tags.length, 0);
    api.dispose();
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
    // A commit that is asked for while the window is being opened is selected once it has read the Log.
    const opened = registerGitToolWindows(context, vscode), next = makeView();
    vscode.commands.executeCommand = async id => { setTimeout(() => registrations.get('rocketbrain.gitLog').resolveWebviewView(next), 5); return id; };
    await commands.get('rocketbrain.vcs.log.show')({ root: item.root, commit: current.id });
    assert.deepEqual([opened.getState().error, opened.getState().details?.id], [null, current.id]);
    opened.dispose();
  } finally { await item.close(); }
});

test('IntelliJ None and Remove mapping hide Git Log and Commit repositories without changing DataGrip discovery', async () => {
  const item = await fixture();
  try {
    const [repo] = await model.workspaceRepositories([item.folder], [item.root]);
    assert.ok(repo);
    assert.deepEqual(await model.workspaceRepositories([item.folder], []), []);
    await assert.rejects(model.currentRepository(repo, [item.folder], []), /no longer mapped/);
    let mode = 'intellij', mappedRoots = null;
    const registrations = new Map(), commands = new Map();
    const vscode = {
      workspace: { isTrusted: true, workspaceFolders: [item.folder],
        onDidChangeWorkspaceFolders: () => ({ dispose() {} }) },
      window: { registerWebviewViewProvider: (id, provider) => {
        registrations.set(id, provider); return { dispose() {} };
      } },
      commands: { registerCommand: (id, action) => {
        commands.set(id, action); return { dispose() {} };
      }, executeCommand: async id => id }
    };
    const context = { workspaceState: { get: () => undefined, update: async () => undefined } };
    const api = registerGitToolWindows(context, vscode, {
      getMode: () => mode, getMappedGitRoots: () => mappedRoots
    });
    const view = () => ({ webview: { html: '', onDidReceiveMessage: () => ({ dispose() {} }) },
      onDidDispose: () => ({ dispose() {} }) });
    registrations.get('rocketbrain.gitLog').resolveWebviewView(view());
    registrations.get('rocketbrain.gitCommit').resolveWebviewView(view());
    await api.refreshBoth();
    assert.equal(api.getState().repositories.length, 1,
      'an existing Java project keeps automatic Git discovery before the first mapping edit');
    mappedRoots = [];
    await commands.get('rocketbrain.vcs.mappingsChanged')();
    assert.deepEqual(api.getState().repositories, []);
    assert.equal(api.getState().log, null);
    assert.equal(api.getState().changes, null);
    mappedRoots = [item.root];
    await commands.get('rocketbrain.vcs.mappingsChanged')();
    assert.equal(api.getState().repositories.length, 1);
    mode = 'datagrip';
    mappedRoots = [];
    await api.refreshBoth();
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
