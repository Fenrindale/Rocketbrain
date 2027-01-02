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

// The workbench draws the window over the view (desktop/workbench/rocketbrainGitBranches.ts, test/desktop-git-window.test.js).
test('Commit… opens the Commit view and gives the window its message; Refresh and Directory Mappings go on to the windows', async () => {
  const trees = [], commands = new Map(), ran = [];
  const vscode = { window: { registerTreeDataProvider: (id, provider) => { trees.push([id, provider.getChildren()]); return { dispose() {} }; } },
    commands: { registerCommand: (id, callback) => { commands.set(id, callback); return { dispose: () => commands.delete(id) }; }, executeCommand: async (...args) => { ran.push(args); } } };
  let told = 0;
  const api = registerGitToolWindows({}, vscode, { onMappingsChanged: () => { told++; } });
  assert.deepEqual(trees, [['rocketbrain.gitCommit', []], ['rocketbrain.gitChanges', []], ['rocketbrain.gitRepositories', []]], 'the views hold nothing of their own');
  await commands.get('rocketbrain.vcs.commit.show')();
  await commands.get('rocketbrain.vcs.commit.show')({ message: 'Undone commit' });
  await commands.get('rocketbrain.vcs.commit.refresh')();
  await commands.get('rocketbrain.vcs.mappingsChanged')();
  assert.deepEqual(ran, [['rocketbrain.gitCommit.focus'], ['rocketbrain.desktop.git', 'commitWindow', undefined], ['rocketbrain.gitCommit.focus'],
    ['rocketbrain.desktop.git', 'commitWindow', { message: 'Undone commit' }], ['rocketbrain.desktop.git', 'commitRefresh']]);
  assert.equal(told, 1);
  api.dispose();
  assert.equal(commands.size, 0);
});

test('None and Remove of Directory Mappings hide the repository', async () => {
  const item = await fixture();
  try {
    const [repo] = await model.workspaceRepositories([item.folder], [item.root]);
    assert.ok(repo);
    assert.deepEqual(await model.workspaceRepositories([item.folder], []), []);
    await assert.rejects(model.currentRepository(repo, [item.folder], []), /no longer mapped/);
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

test('a repository with stashes turns on Unstash Changes…, and the Commit window hears when the stashes change', async () => {
  const { registerGitWindow, CHANGED } = require('../src/vcs/git-window-vscode');
  const { fakeVscode } = require('./helpers/git-window-page');
  const item = await fixture(), calls = [], vscode = fakeVscode(item.root, calls), listeners = [];
  const repo = { rootUri: { scheme: 'file', fsPath: item.root }, state: { HEAD: { name: 'main' }, remotes: [], indexChanges: [], workingTreeChanges: [], untrackedChanges: [],
    onDidChange: listener => { listeners.push(listener); return { dispose() {} }; } } };
  const gitApi = async () => ({ repositories: [repo], onDidOpenRepository: () => ({ dispose() {} }), onDidCloseRepository: () => ({ dispose() {} }) });
  const window = registerGitWindow({ workspaceState: { get: () => undefined, update: async () => {} } }, vscode, { gitApi });
  const contexts = () => calls.filter(call => call[0] === 'setContext' && call[1] === 'rocketbrain.git.hasStashes').map(call => call[2]);
  const heard = () => calls.filter(call => call[0] === CHANGED && call[1]?.what === 'changes').length;
  const until = async done => { for (let tries = 0; tries < 200 && !done(); tries++) await new Promise(resolve => setTimeout(resolve, 50)); };
  try {
    await until(() => contexts().length === 1);
    assert.deepEqual(contexts(), [false]);
    await fs.writeFile(path.join(item.root, 'README.md'), 'changed\n'); await item.git('stash', 'push', '-m', 'Later');
    const before = heard(); for (const listener of listeners) listener();
    await until(() => contexts().length === 2);
    assert.deepEqual(contexts(), [false, true]);
    assert.ok(heard() > before, 'the Commit window reads the stashes again');
    await item.git('stash', 'drop'); for (const listener of listeners) listener();
    await until(() => contexts().length === 3);
    assert.deepEqual(contexts(), [false, true, false]);
  } finally { window.dispose(); await item.close(); }
});

test('the TODO window hears of the active changelist: its name, its files that are there, and what each file is to Git', async () => {
  const { registerGitWindow } = require('../src/vcs/git-window-vscode'), { fakeVscode } = require('./helpers/git-window-page');
  const item = await fixture(), vscode = fakeVscode(item.root, []), never = () => ({ dispose() {} }), repo = { rootUri: { scheme: 'file', fsPath: item.root }, state: { HEAD: { name: 'main' }, remotes: [], indexChanges: [], workingTreeChanges: [], untrackedChanges: [], onDidChange: never } };
  const window = registerGitWindow({ workspaceState: { get: () => undefined, update: async () => {} } }, vscode, { gitApi: async () => ({ repositories: [repo], onDidOpenRepository: never, onDidCloseRepository: never }) });
  let told = 0; const drop = window.onDidChange(() => { told++; }), at = name => path.join(item.root, name), read = async () => { const now = await window.activeChanges(); return now && { name: now.name, files: now.files.sort(), states: Object.fromEntries(now.states.map(([file, state]) => [path.basename(file), state])) }; };
  const change = async (how, more) => { const answer = await vscode.commands.executeCommand('rocketbrain.gitWindow.request', { op: 'changelist', key: (await vscode.commands.executeCommand('rocketbrain.gitWindow.request', { op: 'open' })).value.key, how, ...more }); assert.equal(answer.error, undefined); return answer.value; };
  try {
    window.changed(); assert.ok(told > 0);
    await fs.writeFile(at('Third.java'), 'class Third {}\n'); await item.git('add', '--', 'Third.java'); await item.git('commit', '-m', 'Third', '--', 'Third.java'); await fs.rm(at('Third.java')); await fs.writeFile(at('Fourth.java'), 'class Fourth {}\n'); await item.git('add', '--', 'Fourth.java');
    assert.deepEqual(await read(), { name: 'Changes', files: [at('First.java'), at('Fourth.java')], states: { 'First.java': 'M', 'Fourth.java': 'A', 'Third.java': 'D', 'Second.java': '?' } });
    // The files of another list are not in the active one, and their state is told all the same.
    const before = told, { id } = await change('create', { name: 'Later', active: true }); assert.ok(told > before, 'a change of the lists is told');
    assert.deepEqual([(await read()).name, (await read()).files], ['Later', []]); await change('move', { id, paths: ['Fourth.java'] });
    const now = await read(); assert.deepEqual([now.files, now.states['First.java']], [[at('Fourth.java')], 'M']);
    drop.dispose(); const last = told; window.changed(); assert.equal(told, last);
  } finally { window.dispose(); await item.close(); }
});
