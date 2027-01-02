'use strict';

// The Git extension tells the Git window of every saved file. The window starts Git again only for what Git itself has changed, and the menu,
// the branch widget and the editor banner still follow each stash, merge, cherry-pick and rebase, also those of another program.

const assert = require('node:assert/strict');
const childProcess = require('node:child_process');
const { watch: watchFolder } = require('node:fs');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { promisify } = require('node:util');
const { test } = require('node:test');

// The real Git answers the window. What it was asked is written down, and it can be out of reach.
const asked = [], { spawn } = childProcess; let isAway = false;
childProcess.spawn = (command, args, options) => { asked.push(args.slice(2).join(' ')); return spawn(isAway ? 'rocketbrain-no-git' : command, args, options); };
const { registerGitWindow, CHANGED } = require('../src/vcs/git-window-vscode');
const { fakeVscode } = require('./helpers/git-window-page');

const run = promisify(childProcess.execFile), env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^GIT_/i.test(name)));
const gitIn = root => (...args) => run('git', ['-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false', '-c', 'user.name=Rocketbrain fixture', '-c', 'user.email=fixture@example.invalid', ...args], { cwd: root, windowsHide: true, timeout: 20000, env: { ...env, GIT_EDITOR: 'true' } });
const NOTHING = { hasStashes: false, merging: false, rebasingBranch: '', rebasing: false, cherryPicking: false, reverting: false, conflicts: false, conflictFiles: [] };

/** A repository whose branches main, side and other each changed the same line. `how`: the options of git init. */
async function repository(t, how = []) {
  const folder = await fs.realpath(await fs.mkdtemp(path.join(await fs.realpath(os.tmpdir()), 'rocketbrain-git-kept-'))), root = path.join(folder, 'work'), git = gitIn(root);
  t.after(() => fs.rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
  await fs.mkdir(root); await git('init', '--initial-branch=main', ...how.map(option => option.replace('<folder>', folder)));
  const commit = async text => { await fs.writeFile(path.join(root, 'First.java'), `class First { ${text} }\n`); await git('add', '.'); await git('commit', '-m', text || 'Start'); };
  await commit(''); await git('branch', 'side'); await git('branch', 'other');
  for (const branch of ['side', 'other', 'main']) { await git('checkout', '-q', branch); await commit(`int ${branch};`); }
  return { folder, root, git };
}

/** The Git window over repositories the Git extension has open. `saved()`: what the extension does after a file was saved or Git did something. */
async function opened(t, ...roots) { return over(t, roots); }
/** `change(vscode)`: what the editor has besides. */
async function over(t, roots, change = () => {}) {
  const calls = [], listeners = [], closed = [], vscode = fakeVscode(roots[0], calls); change(vscode);
  const repositories = roots.map(root => ({ rootUri: { scheme: 'file', fsPath: root }, state: { HEAD: { name: 'main' }, remotes: [], onDidChange: listener => { listeners.push(listener); return { dispose() {} }; } } }));
  const window = registerGitWindow({}, vscode, { gitApi: async () => ({ repositories, onDidOpenRepository: () => ({ dispose() {} }), onDidCloseRepository: run => { closed.push(run); return { dispose() {} }; } }) });
  t.after(() => window.dispose());
  const shown = () => Object.fromEntries(calls.filter(([id]) => id === 'setContext').map(([, key, value]) => [key.replace('rocketbrain.git.', ''), value]));
  const until = async done => { for (let tries = 0; tries < 1200 && !done(); tries++) await new Promise(resolve => setTimeout(resolve, 25)); };
  return { until, window, close: repo => { for (const run of closed) run(repo); }, repositories, told: what => calls.filter(([id, event]) => id === CHANGED && event.what === what).length, saved: () => { for (const listener of listeners) listener(); },
    async shows(state) { await until(() => JSON.stringify(Object.entries(shown()).sort()) === JSON.stringify(Object.entries(state).sort())); assert.deepEqual(shown(), state); } };
}

test('saved files start no Git, and a stash asks only for what it can have changed', async t => {
  const { root, git } = await repository(t), window = await opened(t, root), file = path.join(root, 'First.java');
  await window.shows(NOTHING); asked.length = 0;
  for (let count = 0; count < 20; count++) { await fs.writeFile(file, `class First { int saved${count}; }\n`); window.saved(); await new Promise(resolve => setTimeout(resolve, 5)); }
  await git('stash', 'push', '-m', 'Later'); window.saved();
  await window.shows({ ...NOTHING, hasStashes: true });
  assert.deepEqual(asked, ['rev-parse -q --verify refs/stash', 'ls-files -u -z']);
});

const places = {
  'a folder .git': t => repository(t),
  // As a submodule has it, in a project that is opened through a link.
  async 'a .git file that names a folder beside it'(t) {
    const { folder, root } = await repository(t, ['--separate-git-dir=<folder>/kept']), link = path.join(folder, 'one', 'two', 'link');
    await fs.rm(path.join(root, '.git')); await fs.writeFile(path.join(root, '.git'), 'gitdir: ../kept\n'); await fs.mkdir(path.dirname(link), { recursive: true }); await fs.symlink(root, link, process.platform === 'win32' ? 'junction' : 'dir');
    return { root: link, git: gitIn(link) };
  },
  async 'a linked worktree'(t) { const { folder, git } = await repository(t), root = path.join(folder, 'linked'); await git('checkout', '-q', '--detach'); await git('worktree', 'add', root, 'main'); return { root, git: gitIn(root) }; },
  'references in tables': t => repository(t, ['--ref-format=reftable'])
};
for (const [name, make] of Object.entries(places)) test(`what another program does with Git shows at the next word of the Git extension: ${name}`, async t => {
  const made = await make(t).catch(error => { if (/ref-format/.test(error.stderr)) return undefined; throw error; });
  if (!made) { t.skip('This Git has no tables.'); return; }
  const { root, git } = made, window = await opened(t, root), file = path.join(root, 'First.java'), stopped = { conflicts: true, conflictFiles: [`/${file.replace(/\\/g, '/').replace(/^\/+/, '')}`.toLowerCase()] };
  // Git ends with an error where it stops at a conflict.
  const outside = async (...args) => { await git(...args).catch(() => {}); window.saved(); };
  await window.shows(NOTHING);
  await fs.writeFile(file, 'class First { int later; }\n'); await outside('stash', 'push', '-m', 'Later'); const stashed = { ...NOTHING, hasStashes: true };
  await window.shows(stashed);
  await outside('pack-refs', '--all');
  await outside('merge', 'side'); await window.shows({ ...stashed, merging: true, ...stopped });
  await outside('add', '.'); await window.shows({ ...stashed, merging: true });
  await outside('commit', '-m', 'Merged'); await window.shows(stashed);
  await outside('cherry-pick', 'other'); await window.shows({ ...stashed, cherryPicking: true, ...stopped });
  await outside('cherry-pick', '--abort'); await window.shows(stashed);
  // The two kinds of rebase keep their state in folders of different names.
  for (const how of ['--merge', '--apply']) {
    await outside('rebase', how, 'other'); await window.shows({ ...stashed, rebasing: true, rebasingBranch: 'main', ...stopped });
    await outside('rebase', '--abort'); await window.shows(stashed);
  }
  await outside('stash', 'drop'); await window.shows(NOTHING);
});

test('an answer that Git did not give is asked for again, and so is everything where the files of Git cannot be found', async t => {
  const { folder, root, git } = await repository(t), bare = path.join(folder, 'bare.git');
  await fs.writeFile(path.join(root, 'First.java'), 'class First { int later; }\n'); await git('stash', 'push', '-m', 'Later');
  isAway = true; t.after(() => { isAway = false; });
  const window = await opened(t, root); await window.shows(NOTHING);
  isAway = false; window.saved(); await window.shows({ ...NOTHING, hasStashes: true });

  await git('clone', '-q', '--bare', root, bare); const other = await opened(t, bare); await other.shows(NOTHING);
  await gitIn(bare)('update-ref', 'refs/stash', 'HEAD'); other.saved(); await other.shows({ ...NOTHING, hasStashes: true });
});

// The Git extension watches the first level of .git only. The folders of the references are watched for real here, as the editor does it.
const watching = open => vscode => {
  vscode.RelativePattern = class { constructor(base, pattern) { Object.assign(this, { base: base.fsPath, pattern }); } };
  vscode.workspace.createFileSystemWatcher = ({ base, pattern }) => {
    const heard = new Set(), on = run => { heard.add(run); return { dispose: () => heard.delete(run) }; }, watcher = watchFolder(base, (_, name) => { if (name === pattern) for (const run of [...heard]) run(); }); open.add(watcher);
    return { onDidCreate: on, onDidChange: on, onDidDelete: () => ({ dispose() {} }), dispose() { open.delete(watcher); watcher.close(); } };
  };
};
for (const name of ['a folder .git', 'a linked worktree']) test(`a stash that another program drops goes from the menu and the Stash tab at once: ${name}`, async t => {
  const { root, git } = await places[name](t), file = path.join(root, 'First.java'), stash = async text => { await fs.writeFile(file, `class First { int ${text}; }\n`); await git('stash', 'push', '-m', text); };
  await stash('first'); const open = new Set(), window = await over(t, [root], watching(open)), stashed = { ...NOTHING, hasStashes: true }; await window.shows(stashed); await window.until(() => open.size === 2);
  // Nobody tells of a saved file here.
  await stash('second'); await window.until(() => window.told('changes') > 0); assert.ok(window.told('changes') > 0); await new Promise(resolve => setTimeout(resolve, 600));
  let told = window.told('changes'); await git('stash', 'drop', 'stash@{1}'); await window.until(() => window.told('changes') > told); assert.ok(window.told('changes') > told, 'the list has one less, and the newest is the same');
  await new Promise(resolve => setTimeout(resolve, 600)); told = window.told('changes'); await git('stash', 'drop'); await window.shows(NOTHING); assert.ok(window.told('changes') > told);
  window.close({ rootUri: { fsPath: root } }); assert.equal(open.size, 0);
});

test('the Commit window hears of every changed file and of a file that is only in conflict, and of nothing when the lists are the same', async t => {
  const { root } = await repository(t), window = await opened(t, root), [{ state }] = window.repositories; await window.shows(NOTHING);
  const lists = (count, last, mergeChanges = []) => Object.assign(state, { indexChanges: [], untrackedChanges: [], mergeChanges, workingTreeChanges: Array.from({ length: count }, (_, index) => ({ status: 5, uri: { path: `/work/File${index === count - 1 ? last : index}.java` } })) });
  const heard = change => { const before = window.told('changes'); change(); window.saved(); return window.told('changes') - before; };
  assert.equal(heard(() => lists(3000, 'A')), 1); assert.equal(heard(() => lists(3000, 'A')), 0, 'the Git extension makes the lists anew after every save');
  assert.equal(heard(() => lists(3000, 'B')), 1); assert.equal(heard(() => { state.workingTreeChanges.at(-1).status = 6; }), 1);
  assert.equal(heard(() => lists(3000, 'B', [{ status: 18, uri: { path: '/work/Both.java' } }])), 1);
  assert.equal(window.told('repository'), 1, 'the branch is the same');
});
